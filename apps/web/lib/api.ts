export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type ErrorBody = {
  error?: { code?: string; message?: string } | string;
  detail?: string;
  message?: string;
};

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: init.cache ?? "no-store",
  });

  const raw = await response.text();
  let body: unknown = null;

  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      body = raw;
    }
  }

  if (!response.ok) {
    const parsed = (body ?? {}) as ErrorBody;
    let message = `Request failed (${response.status})`;
    let code: string | undefined;

    if (typeof parsed.error === "string") {
      message = parsed.error;
    } else if (parsed.error && typeof parsed.error === "object") {
      message = parsed.error.message ?? message;
      code = parsed.error.code;
    } else if (typeof parsed.detail === "string") {
      message = parsed.detail;
    } else if (typeof parsed.message === "string") {
      message = parsed.message;
    }

    throw new ApiError(response.status, message, code);
  }

  return body as T;
}
