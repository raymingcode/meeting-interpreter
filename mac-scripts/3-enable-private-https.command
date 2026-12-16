#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
clear 2>/dev/null || true
printf '=== Tailscale Serve：啟用私人 HTTPS 遠端存取 ===\n\n'
if ! curl --max-time 3 --silent --show-error --fail http://127.0.0.1:3131/api/health >/dev/null; then
  printf '本機口譯伺服器未啟動。請先執行 2-start.command 並保持視窗開啟。\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
if command -v tailscale >/dev/null 2>&1; then
  TS_BIN="$(command -v tailscale)"
elif [[ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]]; then
  TS_BIN='/Applications/Tailscale.app/Contents/MacOS/Tailscale'
else
  printf '找不到 Tailscale。請先安裝並登入：https://tailscale.com/download/mac\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
printf '提醒：此指令只分享給自己的 tailnet，並非公開到網際網路。\n'
printf '如提示啟用 HTTPS 憑證，依照 Tailscale 管理頁面指示操作。\n\n'
TAILSCALE_BE_CLI=1 "$TS_BIN" status >/dev/null
TAILSCALE_BE_CLI=1 "$TS_BIN" serve --bg 3131
printf '\n===== 手機要開啟的 HTTPS 網址 =====\n'
TAILSCALE_BE_CLI=1 "$TS_BIN" serve status
printf '\n請在手機安裝 Tailscale、登入同一 tailnet、開啟 VPN，然後用 Safari/Chrome 開啟上方 https://...ts.net 網址。\n'
read -r -p '按 Enter 結束... ' _
