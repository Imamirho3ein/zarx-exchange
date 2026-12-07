# Security Policy

ZarX is an educational paper-trading project. It is **not** a production
exchange and must not custody real funds or real user data.

## Reporting a vulnerability

Please do not open a public issue for security problems. Instead, contact the
maintainers privately with:

- a description of the issue and affected component,
- reproduction steps or a proof of concept,
- the commit/version tested,
- any suggested remediation.

You should receive an acknowledgement within a few days. Please allow time for a
fix before public disclosure.

## Scope

In scope: authentication/session handling, the Go gateway, Rust matching engine,
MCP server and AI tool boundary, PostgreSQL schema, container configuration, and
the Next.js frontend.

Out of scope: denial-of-service testing against infrastructure you do not own,
social engineering, and issues that require a compromised host or browser.

## Hard boundaries

- No real funds, deposits, withdrawals, or custody.
- No order-execution tools over MCP.
- Published ports bind to loopback only in the default Compose file.
- Secrets belong in `.env` and are never committed.

For the full threat model and production checklist, see
[`docs/security.md`](docs/security.md).
