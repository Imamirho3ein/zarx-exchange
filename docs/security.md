# Security

ZarX is a security-focused MVP, not a certified exchange. This document states
what is implemented, what is deliberately out of scope, and what must change
before any real deployment.

## Threat model

| Actor | Goal | Primary controls |
| --- | --- | --- |
| Anonymous internet | Brute force, credential stuffing, scraping | Argon2id, auth rate limit, generic errors, no user enumeration |
| Malicious browser page | CSRF, session riding | `SameSite=Lax` cookie, `Origin` allow-list, same-origin proxy |
| Authenticated user | Steal another user's orders/funds | Gateway-derived `X-User-Id`, per-user engine ownership checks |
| Prompt injector | Make the AI execute trades or leak secrets | Read-only MCP tools, no trading credentials in the AI path, untrusted-output instructions |
| Network attacker (local) | Reach internal services | Internal Docker network, loopback-only published ports |
| Container escape / privilege abuse | Host compromise | Capability drop, `no-new-privileges`, read-only filesystems, non-root users |
| Abusive client | Exhaust CPU/memory/connections | Body limits, token buckets, Argon2 concurrency cap, slow-consumer eviction, server timeouts |

## Implemented controls

### Authentication and sessions

- Argon2id with 64 MiB memory, 3 iterations, 2 lanes, 16-byte salt, 32-byte key.
- Constant-time hash comparison.
- Maximum four concurrent Argon2 computations; excess requests wait or time out.
- Unknown-email logins verify against a dummy hash to reduce timing leakage.
- Password length 12–128 characters; email normalization and strict parsing.
- JWT HS256, issuer validation, expiry required, minimum 32-character secret.
- Session token stored in an `HttpOnly`, `SameSite=Lax` cookie; `Secure` is
  controlled by `COOKIE_SECURE` and must be `true` behind HTTPS.
- Login and registration rate limited to a burst of 5 with one request per
  12 seconds per IP; general traffic allows a burst of 60 with 20 req/s refill.
- Audit events for registration, login success/failure, and order actions.

### Request security

- State-changing requests with a browser `Origin` must match `FRONTEND_ORIGIN`.
- No wildcard CORS headers are emitted.
- JSON bodies use `DisallowUnknownFields`, are size-limited (16 KiB auth,
  64 KiB orders), and must contain exactly one object.
- Symbols are validated against `^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$`; order IDs must
  be UUIDs.
- Engine endpoints require an `X-User-Id` header that only the gateway can set;
  engine ports are not published.
- Internal HTTP clients time out; engine responses are capped at 2 MiB.
- Panic recovery prevents process crashes from malformed requests.
- Security headers: `nosniff`, `DENY` framing, no-referrer, restrictive
  permissions policy, CSP, HSTS when cookies are secure.

### Data

- PostgreSQL is reachable only on `127.0.0.1:5432` in the default Compose file.
- Email uniqueness is enforced case-insensitively at the database level.
- Audit metadata is JSONB and constrained to an object; table access is revoked
  from `PUBLIC`.
- No card data, KYC documents, private keys, or real balances exist.
- Secrets are read from environment variables, never logged, and `.env` is
  git-ignored.

### AI and MCP

- The MCP server exposes five read-only tools; there is no execution tool.
- `preview_limit_order` always returns `execution_supported_by_mcp: false`.
- The AI receives no session cookie, JWT, or database credentials.
- Tool results are capped and treated as untrusted data in the system prompt.
- A deterministic fallback works without any LLM provider.
- MCP Streamable HTTP binds to loopback in the default deployment and has no
  write capability.
- The Next.js AI proxy enforces a per-IP limit of 8 requests/minute and validates
  message length and symbol format.

### Containers

- All application containers: `no-new-privileges`, `cap_drop: ALL`.
- Engine, gateway, MCP, and AI run with read-only root filesystems and a tmpfs
  `/tmp`.
- Gateway/engine/AI/MCP images run as non-root users.
- Published ports bind to `127.0.0.1` only.
- Postgres uses a named volume and a healthcheck.

## Known gaps

These are acceptable for a local paper-trading demo, but **not** for production:

1. **No persistence of trading state.** A restart resets books and paper
   balances.
2. **No MFA, device binding, or session revocation list.** JWTs remain valid
   until expiry (12 hours).
3. **In-memory rate limiting.** Limits reset on restart and are per instance.
4. **No shared cache or distributed lock.** Engine is a single writer.
5. **No CSRF token.** Origin checking plus `SameSite=Lax` is the current CSRF
   defense; a token would add defence in depth.
6. **CSP allows inline scripts/styles** because Next.js injects bootstrap code.
   Production should adopt nonces/hashes.
7. **MCP HTTP has no authentication.** It is loopback-only and read-only.
8. **No TLS in Compose.** Local HTTP only; production must terminate TLS at a
   hardened edge.
9. **No WAF or DDoS scrubbing.** Application-level limits only.
10. **No withdrawal/deposit logic, no KYC/AML, no sanctions screening.** By
    design—this is not a real exchange.

## Production checklist

- [ ] Terminate TLS 1.2+ with HSTS preload; redirect all HTTP.
- [ ] Move secrets to a managed secret store; rotate JWT and database credentials.
- [ ] Add CSRF tokens and session revocation/refresh.
- [ ] Add MFA and anomaly detection for logins.
- [ ] Replace in-memory limits with Redis or edge rate limiting.
- [ ] Add WAF, bot management, and DDoS protection.
- [ ] Persist and reconcile orders, fills, and balances; test replay.
- [ ] Add backups, point-in-time recovery, and restore drills.
- [ ] Add OpenTelemetry traces, metrics, and centralized audit export.
- [ ] Run dependency and container image scanning in CI.
- [ ] Commission an independent penetration test and code audit.
- [ ] Add legal, KYC/AML, sanctions, and market-conduct controls before any real
      asset is involved.

## Incident response

- Preserve gateway logs (`request_id`, IP, status, latency) and `audit_events`.
- Rotate `JWT_SECRET` to invalidate all sessions.
- Rotate `POSTGRES_PASSWORD` and restart the gateway/pool.
- If MCP is suspected compromised, stop the `mcp` and `ai` services; trading is
  unaffected.
- If the engine is compromised, stop it and rebuild from a known image. Because
  state is in memory, a restart is also a full reset.

Report vulnerabilities privately as described in [`../SECURITY.md`](../SECURITY.md).
