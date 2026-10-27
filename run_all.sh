#!/usr/bin/env bash
set -euo pipefail
# Builds the frontend into the backend's frontend_dist folder and starts the backend on port 8000
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/glimpse-frontend"
BACKEND_DIR="$ROOT_DIR/glimpse-backend"
PYTHON_CMD="$BACKEND_DIR/.venv/bin/python"
if [ ! -x "$PYTHON_CMD" ]; then
  echo "Create the backend .venv and install requirements.txt first."
  exit 1
fi

echo "Building frontend..."
cd "$FRONTEND_DIR"
npm ci
npm run build

echo "Starting backend on http://127.0.0.1:8000 (no reload)"
cd "$BACKEND_DIR"
# Run without --reload to avoid file-watch reload loops when copying built files
FRONTEND_DIST="$FRONTEND_DIR/dist" FRONTEND_URL="http://127.0.0.1:8000" "$PYTHON_CMD" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
