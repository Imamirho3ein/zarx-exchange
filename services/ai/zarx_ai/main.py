from __future__ import annotations

import asyncio
import logging

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from starlette.requests import Request

from .assistant import respond
from .config import ASSISTANT_TIMEOUT_SECONDS, llm_configured

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("zarx_ai")

app = FastAPI(
    title="ZarX AI",
    version="0.1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    symbol: str = Field(
        default="BTC-USDT",
        min_length=3,
        max_length=32,
        pattern=r"^[A-Za-z0-9]{2,12}-[A-Za-z0-9]{2,12}$",
    )


class ChatResponse(BaseModel):
    reply: str
    model: str
    tools_used: list[str]


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "zarx-ai",
        "version": "0.1.0",
        "llm_configured": llm_configured(),
        "transport": "mcp-stdio",
    }


@app.post("/api/v1/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest) -> ChatResponse:
    try:
        result = await asyncio.wait_for(
            respond(payload.message, payload.symbol.upper()),
            timeout=ASSISTANT_TIMEOUT_SECONDS,
        )
    except TimeoutError as exc:
        logger.warning("assistant timed out")
        raise HTTPException(status_code=504, detail="assistant_timeout") from exc
    except Exception as exc:  # noqa: BLE001
        logger.exception("assistant failed")
        raise HTTPException(status_code=503, detail="assistant_unavailable") from exc

    return ChatResponse(
        reply=result.reply,
        model=result.model,
        tools_used=result.tools_used,
    )
