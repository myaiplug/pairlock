#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> PAIRLOCK / Liminal Edge installer"
echo "    repo: $(pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required (18+). Install from https://nodejs.org"
  exit 1
fi

echo "==> npm install"
npm install

if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "Created .env.local – add KALSHI_KEY_ID / KALSHI_PRIVATE_KEY_PEM for live (demo) trading"
fi

echo "==> starting Next.js (http://localhost:3000)"
echo "    Open the LIMINAL tab after boot."
npm run dev
