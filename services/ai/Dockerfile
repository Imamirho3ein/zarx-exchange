# syntax=docker/dockerfile:1
# Build context is the repository root because the AI service ships and
# launches the MCP server package over stdio.
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app
WORKDIR /app

RUN addgroup --system app \
    && adduser --system --ingroup app app

COPY services/mcp-server/requirements.txt /tmp/mcp-requirements.txt
COPY services/ai/requirements.txt /tmp/ai-requirements.txt
RUN pip install --no-cache-dir \
    -r /tmp/mcp-requirements.txt \
    -r /tmp/ai-requirements.txt

COPY services/mcp-server/zarx_mcp ./zarx_mcp
COPY services/ai/zarx_ai ./zarx_ai

USER app
EXPOSE 8000
CMD ["uvicorn", "zarx_ai.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header", "--no-access-log"]
