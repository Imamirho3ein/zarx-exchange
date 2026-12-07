import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AI_INTERNAL_URL = (
  process.env.AI_INTERNAL_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

const SYMBOL_PATTERN = /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$/;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_LENGTH = 4000;
const RATE_LIMIT = 8;
const RATE_WINDOW_MS = 60_000;

interface Bucket {
  count: number;
  resetAt: number;
}

// In-memory per-instance limiter. For multi-instance deployments this must
// move to Redis or the edge proxy.
const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function clientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

function allow(key: string): boolean {
  const now = Date.now();

  if (now - lastSweep > 5 * 60_000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(bucketKey);
      }
    }
    lastSweep = now;
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }

  if (bucket.count >= RATE_LIMIT) {
    return false;
  }

  bucket.count += 1;
  return true;
}

class BodyTooLargeError extends Error {}

async function readLimitedJSON(request: NextRequest): Promise<unknown> {
  if (!request.body) {
    throw new Error("Missing body");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (!value) {
      continue;
    }

    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(merged));
}

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!allow(clientKey(request))) {
    return errorResponse(
      429,
      "AI_RATE_LIMITED",
      "Too many assistant requests. Try again in a minute.",
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }

  let body: unknown;
  try {
    body = await readLimitedJSON(request);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
    }
    return errorResponse(400, "BAD_REQUEST", "Invalid JSON body");
  }

  if (!body || typeof body !== "object") {
    return errorResponse(400, "BAD_REQUEST", "Invalid request body");
  }

  const payload = body as { message?: unknown; symbol?: unknown };
  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  const symbol =
    typeof payload.symbol === "string" ? payload.symbol.trim().toUpperCase() : "";

  if (
    message.length === 0 ||
    message.length > MAX_MESSAGE_LENGTH ||
    !SYMBOL_PATTERN.test(symbol)
  ) {
    return errorResponse(400, "VALIDATION_ERROR", "Invalid assistant request");
  }

  try {
    const response = await fetch(`${AI_INTERNAL_URL}/api/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ message, symbol }),
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });

    const raw = await response.text();
    let data: unknown = null;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }

    if (!response.ok) {
      const status = response.status === 504 ? 504 : 503;
      const code = status === 504 ? "AI_TIMEOUT" : "AI_UNAVAILABLE";
      const detail =
        data && typeof data === "object" && "detail" in data
          ? String((data as { detail: unknown }).detail)
          : "";
      return errorResponse(
        status,
        code,
        detail === "assistant_timeout"
          ? "The assistant timed out."
          : "The assistant is unavailable.",
      );
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return errorResponse(
      503,
      "AI_UNAVAILABLE",
      "The assistant is unavailable.",
    );
  }
}
