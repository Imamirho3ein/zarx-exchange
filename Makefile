# Convenience targets for Unix-like shells. Windows users can run the
# underlying commands or use ./scripts/setup.ps1.

.PHONY: help setup up down logs ps test test-go test-rust test-web test-python

help:
	@echo "setup        create .env with random secrets"
	@echo "up           build and start the full stack"
	@echo "down         stop the stack"
	@echo "logs         follow service logs"
	@echo "test         run all local checks"
	@echo "test-go      run gateway tests"
	@echo "test-rust    run engine tests"
	@echo "test-web     typecheck and build the web app"
	@echo "test-python  compile AI and MCP packages"

setup:
	bash scripts/setup.sh

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=200

ps:
	docker compose ps

test: test-go test-rust test-web test-python

test-go:
	cd services/api-gateway && go test ./...

test-rust:
	cd services/matching-engine && cargo test

test-web:
	cd apps/web && npm run typecheck && npm run build

test-python:
	python -m compileall services/ai/zarx_ai services/mcp-server/zarx_mcp
