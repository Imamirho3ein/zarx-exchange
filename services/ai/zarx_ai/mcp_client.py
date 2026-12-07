"""Async MCP client that launches the ZarX MCP server over stdio."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from contextlib import AsyncExitStack
from dataclasses import dataclass
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from .config import EXCHANGE_API_URL, MCP_MAX_ORDER_USDT


class MCPToolError(RuntimeError):
    """Raised when an MCP tool returns an error or invalid payload."""


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    description: str
    input_schema: dict[str, Any]


class MCPToolbox:
    """One short-lived MCP session per assistant request.

    A short-lived stdio session keeps the MVP simple and isolates crashes.
    Production can swap this for a shared, authenticated Streamable HTTP session.
    """

    def __init__(self) -> None:
        self._stack: AsyncExitStack | None = None
        self._session: ClientSession | None = None

    async def __aenter__(self) -> "MCPToolbox":
        child_env = {
            **os.environ,
            "EXCHANGE_API_URL": EXCHANGE_API_URL,
            "MCP_TRANSPORT": "stdio",
            "MCP_MAX_ORDER_USDT": MCP_MAX_ORDER_USDT,
        }
        server = StdioServerParameters(
            command=sys.executable,
            args=["-m", "zarx_mcp.server"],
            env=child_env,
        )

        self._stack = AsyncExitStack()
        read_stream, write_stream = await self._stack.enter_async_context(
            stdio_client(server)
        )
        self._session = await self._stack.enter_async_context(
            ClientSession(read_stream, write_stream)
        )
        await self._session.initialize()
        return self

    async def __aexit__(self, exc_type, exc, traceback) -> None:
        if self._stack is not None:
            await self._stack.aclose()
        self._session = None
        self._stack = None

    async def list_tools(self) -> list[ToolDefinition]:
        if self._session is None:
            raise MCPToolError("MCP session is not initialized")

        result = await asyncio.wait_for(self._session.list_tools(), timeout=15)
        tools: list[ToolDefinition] = []
        for tool in result.tools:
            schema = (
                getattr(tool, "inputSchema", None)
                or getattr(tool, "input_schema", None)
                or {"type": "object", "properties": {}}
            )
            tools.append(
                ToolDefinition(
                    name=tool.name,
                    description=tool.description or "",
                    input_schema=schema,
                )
            )
        return tools

    async def call(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        if self._session is None:
            raise MCPToolError("MCP session is not initialized")

        result = await asyncio.wait_for(
            self._session.call_tool(name, arguments),
            timeout=20,
        )

        if getattr(result, "isError", False) or getattr(result, "is_error", False):
            raise MCPToolError(f"MCP tool {name} failed")

        structured = getattr(result, "structuredContent", None)
        if structured is None:
            structured = getattr(result, "structured_content", None)
        if structured:
            return structured

        texts: list[str] = []
        for item in result.content or []:
            text = getattr(item, "text", None)
            if text:
                texts.append(text)

        if len(texts) == 1:
            try:
                decoded = json.loads(texts[0])
                if isinstance(decoded, dict):
                    return decoded
                return {"data": decoded}
            except json.JSONDecodeError:
                return {"text": texts[0]}

        if texts:
            return {"content": texts}

        return {}
