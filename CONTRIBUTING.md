# Contributing to ZarX

Thanks for taking a look. ZarX is an MVP and the bar for changes is:

1. **Keep the paper-trading boundary.** Never add real-funds, custody, or
   withdrawal functionality.
2. **Keep MCP read-only.** Execution over MCP requires an approved design for
   OAuth scopes and human confirmation first.
3. **Match the existing style.** Go: standard library idioms. Rust: explicit
   domain errors and decimal arithmetic. TypeScript: strict types, no `any`
   unless unavoidable. Python: typed, async, small functions.
4. **Add tests** for matching, auth, or risk changes where practical.

## Local checks

```bash
cd services/matching-engine && cargo test
cd services/api-gateway && go test ./...
cd apps/web && npm run typecheck && npm run build
python -m compileall services/ai/zarx_ai services/mcp-server/zarx_mcp
```

## Pull requests

- Keep changes focused and explain the security impact.
- Do not commit `.env`, generated secrets, `node_modules`, `target`, or build
  artifacts.
- Update docs when behavior or configuration changes.
- By contributing you agree your work is licensed under the MIT License.
