#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
clear 2>/dev/null || true
printf '=== Meeting Interpreter：Mac 初次設定 ===\n\n'
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  printf '找不到 Node.js/npm。請先安裝 Node.js 20 以上：https://nodejs.org/\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
  printf 'Node.js 版本過舊：'; node --version
  printf '請升級到 Node.js 20 以上。\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
if [[ ! -f .env ]]; then
  cp .env.example .env
  chmod 600 .env
  printf '已建立 .env。請貼上 API Key 與至少 16 字元 APP_PASSWORD 後儲存。\n'
else
  printf '.env 已存在，不會覆蓋原有金鑰或密碼。\n'
fi
printf '\n即將以 Mac 文字編輯開啟 .env...\n'
open -e .env
printf '\n正在安裝程式依賴（需網路）...\n'
npm install --no-audit --no-fund
printf '\n設定完成。儲存 .env 後可執行 mac-scripts/2-start.command。\n'
read -r -p '按 Enter 結束... ' _
