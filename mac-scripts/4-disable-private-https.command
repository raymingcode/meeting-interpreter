#!/bin/bash
set -euo pipefail
printf '=== 停止 Tailscale Serve 私人 HTTPS 分享 ===\n\n'
if command -v tailscale >/dev/null 2>&1; then
  TS_BIN="$(command -v tailscale)"
elif [[ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]]; then
  TS_BIN='/Applications/Tailscale.app/Contents/MacOS/Tailscale'
else
  printf '找不到 Tailscale 指令。\n'
  read -r -p '按 Enter 結束... ' _
  exit 1
fi
printf '將停止 Tailscale Serve 的 HTTPS 443 連接埠分享（不會關閉 Tailscale VPN 本身）。\n'
TAILSCALE_BE_CLI=1 "$TS_BIN" serve --https=443 off
TAILSCALE_BE_CLI=1 "$TS_BIN" serve status || true
printf '\n已要求停止 HTTPS 分享。Mac 的本機服務需在 2-start.command 視窗按 Control+C 結束。\n'
read -r -p '按 Enter 結束... ' _
