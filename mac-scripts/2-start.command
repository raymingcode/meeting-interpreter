#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
clear 2>/dev/null || true
printf '=== Meeting Interpreter：啟動本機口譯伺服器 ===\n\n'
if [[ ! -f .env ]]; then
  printf '找不到 .env。請先執行 mac-scripts/1-setup.command。\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  printf '請先安裝 Node.js 20 以上：https://nodejs.org/\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
if [[ ! -d node_modules/ws ]]; then
  printf '尚未安裝依賴，執行 npm install...\n'
  npm install --no-audit --no-fund
fi
printf 'Mac 本機網址：http://127.0.0.1:3131\n'
printf '若手機要跨網路連線，請另執行 mac-scripts/3-enable-private-https.command。\n'
printf '請保持本視窗開啟、Mac 與 Tailscale 維持連線；按 Control+C 可停止。\n\n'
if command -v caffeinate >/dev/null 2>&1; then
  # Prevent idle system sleep while Node is running. Closing the Mac laptop lid can still sleep.
  caffeinate -i npm start
else
  npm start
fi
read -r -p '伺服器已結束，按 Enter 關閉視窗... ' _
