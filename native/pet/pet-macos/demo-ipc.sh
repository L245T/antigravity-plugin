#!/usr/bin/env bash
# 演示通过 NDJSON stdin IPC 向 macOS 纯原生 Swift+Metal 桌宠推送实时状态
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
BIN="$DIR/antigravity-pet-macos"
if [[ ! -x "$BIN" ]]; then
  bash "$DIR/build.sh"
fi

(
  sleep 2
  echo '{"cmd":"set_state","state":"streaming"}'
  echo '{"cmd":"set_subagents","count":6}'
  sleep 4
  echo '{"cmd":"set_state","state":"attention","bubble":"等你确认一下~"}'
  sleep 5
  echo '{"cmd":"set_pet","pet":"ferro"}'
  sleep 4
  echo '{"cmd":"set_pet","pet":"mobius"}'
  echo '{"cmd":"set_state","state":"streaming"}'
  sleep 4
  echo '{"cmd":"set_pet","pet":"prism"}'
  echo '{"cmd":"set_subagents","count":0}'
  echo '{"cmd":"set_state","state":"idle"}'
  cat
) | "$BIN"
