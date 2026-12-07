import os
from decimal import Decimal, InvalidOperation


def _decimal_env(name: str, default: str) -> Decimal:
    try:
        return Decimal(os.getenv(name, default))
    except (InvalidOperation, TypeError):
        return Decimal(default)


EXCHANGE_API_URL = os.getenv("EXCHANGE_API_URL", "http://localhost:8080").rstrip("/")
HTTP_TIMEOUT_SECONDS = float(os.getenv("MCP_HTTP_TIMEOUT_SECONDS", "6"))
MAX_ORDER_USDT = _decimal_env("MCP_MAX_ORDER_USDT", "25000")
