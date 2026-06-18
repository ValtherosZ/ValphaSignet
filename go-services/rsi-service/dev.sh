#!/usr/bin/env bash
# Convenience script: loads .env and starts the Go RSI service.
# Usage:  cp .env.example .env  →  edit .env  →  ./dev.sh
set -a
source "$(dirname "$0")/.env"
set +a
echo "Starting RSI service on :${PORT:-8787}..."
exec go run ./cmd/server
