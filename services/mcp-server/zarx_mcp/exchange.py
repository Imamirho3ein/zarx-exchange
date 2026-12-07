"""HTTP adapter for the gateway's public market-data and risk endpoints."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx

from .config import EXCHANGE_API_URL, HTTP_TIMEOUT_SECONDS, MAX_ORDER_USDT

SYMBOL_RE = re.compile(r"^[A-Za-z0-9]{2,12}-[A-Za-z0-9]{2,12}$")


class ExchangeError(RuntimeError):
    """Raised when the exchange API cannot serve a request."""


def normalize_symbol(raw: str) -> str:
    symbol = (raw or "").strip().upper()
    if not SYMBOL_RE.fullmatch(symbol):
        raise ValueError("Invalid market symbol")
    return symbol


def _decimal(value: Any) -> Decimal:
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal("0")


def _text(value: Decimal | None, places: int = 2) -> str | None:
    if value is None:
        return None
    quantum = Decimal(1).scaleb(-places)
    return format(value.quantize(quantum), "f")


async def _get(path: str, params: dict[str, Any] | None = None) -> Any:
    try:
        async with httpx.AsyncClient(
            base_url=EXCHANGE_API_URL,
            timeout=HTTP_TIMEOUT_SECONDS,
            headers={"Accept": "application/json"},
        ) as client:
            response = await client.get(path, params=params)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPStatusError as exc:
        raise ExchangeError(
            f"Exchange API returned HTTP {exc.response.status_code}"
        ) from exc
    except httpx.HTTPError as exc:
        raise ExchangeError("Exchange API is unavailable") from exc


async def list_markets() -> dict[str, Any]:
    markets = await _get("/api/v1/markets")
    return {"markets": markets}


async def get_market_snapshot(symbol: str, depth: int = 10) -> dict[str, Any]:
    symbol = normalize_symbol(symbol)
    depth = max(1, min(int(depth), 25))

    markets, book, trades = await asyncio.gather(
        _get("/api/v1/markets"),
        _get(f"/api/v1/orderbook/{symbol}", {"depth": depth}),
        _get(f"/api/v1/trades/{symbol}", {"limit": 30}),
    )

    market = next(
        (item for item in markets if item.get("symbol") == symbol),
        {},
    )
    bids = book.get("bids") or []
    asks = book.get("asks") or []

    best_bid = _decimal(bids[0]["price"]) if bids else None
    best_ask = _decimal(asks[0]["price"]) if asks else None
    mid = (
        (best_bid + best_ask) / Decimal("2")
        if best_bid is not None and best_ask is not None
        else None
    )
    spread = best_ask - best_bid if best_bid is not None and best_ask is not None else None
    spread_bps = (spread / mid * Decimal("10000")) if spread is not None and mid else None

    last_price = _decimal(market["last_price"]) if market.get("last_price") else mid

    bid_notional = sum(
        (_decimal(level["price"]) * _decimal(level["quantity"]) for level in bids),
        Decimal("0"),
    )
    ask_notional = sum(
        (_decimal(level["price"]) * _decimal(level["quantity"]) for level in asks),
        Decimal("0"),
    )

    buy_volume = sum(
        (_decimal(trade["quantity"]) for trade in trades if trade.get("side") == "buy"),
        Decimal("0"),
    )
    sell_volume = sum(
        (_decimal(trade["quantity"]) for trade in trades if trade.get("side") == "sell"),
        Decimal("0"),
    )
    total_volume = buy_volume + sell_volume
    buy_pressure = (buy_volume / total_volume * Decimal("100")) if total_volume else None

    compact_trades = [
        {
            "price": trade.get("price"),
            "quantity": trade.get("quantity"),
            "side": trade.get("side"),
            "timestamp": trade.get("timestamp"),
        }
        for trade in trades[:12]
    ]

    return {
        "symbol": symbol,
        "last_price": _text(last_price),
        "best_bid": _text(best_bid),
        "best_ask": _text(best_ask),
        "mid_price": _text(mid),
        "spread": _text(spread),
        "spread_bps": _text(spread_bps, 2),
        "change_24h_pct": market.get("change_24h"),
        "high_24h": market.get("high_24h"),
        "low_24h": market.get("low_24h"),
        "volume_24h_usdt": market.get("volume_24h"),
        "bid_depth_usdt": _text(bid_notional, 2),
        "ask_depth_usdt": _text(ask_notional, 2),
        "buy_pressure_pct": _text(buy_pressure, 1),
        "sell_pressure_pct": _text(
            (Decimal("100") - buy_pressure) if buy_pressure is not None else None,
            1,
        ),
        "recent_trades": compact_trades,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_source": "zarx-matching-engine",
    }


async def get_recent_trades(symbol: str, limit: int = 20) -> dict[str, Any]:
    symbol = normalize_symbol(symbol)
    limit = max(1, min(int(limit), 100))
    trades = await _get(f"/api/v1/trades/{symbol}", {"limit": limit})
    return {"symbol": symbol, "trades": trades}


async def preview_limit_order(
    symbol: str,
    side: str,
    price: str,
    quantity: str,
) -> dict[str, Any]:
    symbol = normalize_symbol(symbol)
    side = (side or "").strip().lower()
    if side not in {"buy", "sell"}:
        raise ValueError("side must be 'buy' or 'sell'")

    try:
        order_price = Decimal(str(price))
        order_quantity = Decimal(str(quantity))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("price and quantity must be decimal strings") from exc

    if order_price <= 0 or order_quantity <= 0:
        raise ValueError("price and quantity must be positive")

    notional = order_price * order_quantity

    markets, book = await asyncio.gather(
        _get("/api/v1/markets"),
        _get(f"/api/v1/orderbook/{symbol}", {"depth": 5}),
    )
    market = next((item for item in markets if item.get("symbol") == symbol), {})
    bids = book.get("bids") or []
    asks = book.get("asks") or []
    best_bid = _decimal(bids[0]["price"]) if bids else None
    best_ask = _decimal(asks[0]["price"]) if asks else None
    mid = (
        (best_bid + best_ask) / Decimal("2")
        if best_bid is not None and best_ask is not None
        else None
    )

    warnings: list[str] = []
    if notional > MAX_ORDER_USDT:
        warnings.append(
            f"Order notional { _text(notional) } USDT exceeds the MCP risk limit of "
            f"{_text(MAX_ORDER_USDT)} USDT."
        )
    if notional < Decimal("1"):
        warnings.append("Order notional is below the exchange minimum of 1 USDT.")
    if side == "buy" and best_ask is not None and order_price >= best_ask:
        warnings.append("Order would cross the spread and execute immediately.")
    if side == "sell" and best_bid is not None and order_price <= best_bid:
        warnings.append("Order would cross the spread and execute immediately.")
    if mid and abs(order_price - mid) / mid > Decimal("0.05"):
        warnings.append("Limit price is more than 5% away from the mid price.")

    return {
        "symbol": symbol,
        "side": side,
        "price": _text(order_price),
        "quantity": _text(order_quantity, 8),
        "notional_usdt": _text(notional),
        "within_mcp_risk_limit": notional <= MAX_ORDER_USDT,
        "execution_supported_by_mcp": False,
        "requires_human_confirmation": True,
        "warnings": warnings,
        "note": (
            "This is a read-only preview. MCP execution is disabled in the MVP; "
            "orders can only be submitted from the authenticated web terminal."
        ),
    }


async def get_exchange_health() -> dict[str, Any]:
    return await _get("/health")
