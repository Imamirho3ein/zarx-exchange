import os

EXCHANGE_API_URL = os.getenv("EXCHANGE_API_URL", "http://localhost:8080").rstrip("/")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "").strip()
MCP_MAX_ORDER_USDT = os.getenv("MCP_MAX_ORDER_USDT", "25000")
ASSISTANT_TIMEOUT_SECONDS = float(os.getenv("ASSISTANT_TIMEOUT_SECONDS", "55"))


def llm_configured() -> bool:
    return bool(OPENAI_API_KEY and OPENAI_MODEL)
