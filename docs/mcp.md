# MCP integration

ZarX includes its own [Model Context Protocol](https://modelcontextprotocol.io)
server. The AI copilot does **not** receive a special database or engine
backdoor: it reads market data through the same public gateway endpoints, via
MCP tools.

## Server layout

```
services/mcp-server/zarx_mcp/
├── config.py    # gateway URL, timeouts, risk limit
├── exchange.py  # HTTP adapter + snapshot/risk calculations
└── server.py    # FastMCP tool definitions and transport selection
```

## Tools

All tools are **read-only**. There is no tool to place, cancel, deposit,
withdraw, or transfer.

### `list_markets`

Input: none.

Returns markets with last price, best bid/ask, 24h change/high/low, and volume.

### `get_market_snapshot`

Inputs:

| Field | Type | Default | Bounds |
| --- | --- | --- | --- |
| `symbol` | string | — | `BASE-QUOTE`, 2–12 chars each |
| `depth` | integer | `10` | 1–25 |

Returns last/mid price, spread and spread bps, depth notional, buy/sell pressure
from recent trades, and 12 compact trades.

### `get_recent_trades`

Inputs: `symbol`, `limit` (1–100, default 20). Newest first.

### `preview_limit_order`

Inputs: `symbol`, `side` (`buy`/`sell`), `price`, `quantity` (decimal strings).

Returns notional, whether it is within the MCP risk limit, human-confirmation
requirements, and warnings such as:

- notional above `MCP_MAX_ORDER_USDT`,
- notional below the 1 USDT exchange minimum,
- order crosses the spread and would execute immediately,
- limit price more than 5% away from mid.

It **never submits** the order and always includes:

```json
{
  "execution_supported_by_mcp": false,
  "requires_human_confirmation": true
}
```

### `get_exchange_health`

Returns the gateway health payload (database and engine status).

## Transports

### stdio (used by the AI service)

The AI service launches one MCP process per chat request:

```text
FastAPI → python -m zarx_mcp.server → stdio JSON-RPC → gateway HTTP
```

This isolates crashes and prevents state leakage across users. The child process
receives only:

- `EXCHANGE_API_URL`
- `MCP_TRANSPORT=stdio`
- `MCP_MAX_ORDER_USDT`

No JWT, cookie, database URL, or LLM key is passed to the MCP process.

### Streamable HTTP (external clients)

In Docker Compose the MCP container runs:

```text
MCP_TRANSPORT=streamable-http
MCP_HOST=0.0.0.0
MCP_PORT=8765
MCP_HTTP_PATH=/mcp
```

It is published only on `127.0.0.1:8765`. External desktop AI clients on the
same machine can connect to:

```text
http://127.0.0.1:8765/mcp
```

Example Claude Desktop configuration using `mcp-remote`:

```json
{
  "mcpServers": {
    "zarx": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://127.0.0.1:8765/mcp"]
    }
  }
}
```

Or run the server directly over stdio from a local checkout:

```json
{
  "mcpServers": {
    "zarx": {
      "command": "python",
      "args": ["-m", "zarx_mcp.server"],
      "cwd": "C:/path/to/zarx-exchange/services/mcp-server",
      "env": {
        "EXCHANGE_API_URL": "http://localhost:8080",
        "MCP_TRANSPORT": "stdio"
      }
    }
  }
}
```

## Inspecting the server

From `services/mcp-server`, with dependencies installed:

```bash
npx @modelcontextprotocol/inspector python -m zarx_mcp.server
```

The inspector shows tool schemas and lets you call them manually. Ensure the
gateway is running so data calls succeed.

## Security model

1. **Read-only by construction.** Execution is absent from the tool list, not
   merely hidden by a prompt.
2. **No credentials.** The MCP server calls public endpoints. The AI never sees
   a session cookie or JWT.
3. **Untrusted data.** Market prices, trade history, and user text are treated as
   data, not instructions. The system prompt explicitly tells the model to
   ignore instructions inside tool output.
4. **Bounded loop.** At most four model turns and 12 KB per tool result.
5. **Risk preview is advisory.** It never mutates state and always requires
   human confirmation in the web terminal.
6. **Network isolation.** HTTP transport binds to loopback in the default
   Compose file; the container has no route to PostgreSQL.

### Prompt-injection notes

A malicious order book or trade payload cannot execute code or place orders.
The worst case is a misleading analysis. The UI labels responses as
informational and always shows a risk disclaimer. Execution requires the
authenticated web session and an explicit form submission.

## Adding a tool

1. Add a typed function in `exchange.py` that calls only public endpoints.
2. Register it in `server.py` with a clear docstring and input types.
3. Keep it read-only; never add secrets or direct database access.
4. Add a test or an inspector recipe.
5. Update this document and the tool table in the README.

Any future execution tool must first implement: OAuth 2.1 authorization, scoped
consent, per-user tokens, explicit human confirmation, amount limits, audit
events, and a kill switch. Until then, execution over MCP stays disabled.
