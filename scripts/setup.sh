#!/usr/bin/env bash
# Creates a local .env with strong random secrets for ZarX Exchange.
# Refuses to overwrite an existing .env.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_PATH="$ROOT/.env"
TEMPLATE="$ROOT/.env.example"

if [[ -f "$ENV_PATH" ]]; then
  echo ".env already exists at $ENV_PATH — leaving it untouched."
  exit 0
fi

if [[ ! -f "$TEMPLATE" ]]; then
  echo "ERROR: .env.example not found at $TEMPLATE" >&2
  exit 1
fi

random_hex() {
  local bytes="$1"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import secrets,sys; sys.stdout.write(secrets.token_hex($bytes))"
  else
    echo "ERROR: openssl or python3 is required to generate secrets." >&2
    exit 1
  fi
}

POSTGRES_PASSWORD="$(random_hex 24)"
JWT_SECRET="$(random_hex 48)"

sed \
  -e "s/REPLACE_WITH_LONG_RANDOM_PASSWORD/${POSTGRES_PASSWORD}/" \
  -e "s/REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS/${JWT_SECRET}/" \
  "$TEMPLATE" > "$ENV_PATH"

chmod 600 "$ENV_PATH" 2>/dev/null || true

echo "Created $ENV_PATH with fresh random secrets."
echo "Next: docker compose up --build"
