#!/usr/bin/env bash
# Antigravity 原生桌宠 & 启动器 macOS 一键验签、公证核查与全场景演练脚本
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

BIN="${REPO_ROOT}/output/pet-release/unpacked/antigravity-pet-darwin-universal"
[[ ! -f "$BIN" ]] && BIN="${REPO_ROOT}/native/pet/pet-macos/antigravity-pet-macos"
APP_BUNDLE="${REPO_ROOT}/output/Antigravity (Customized).app"
SKIP_DEMO=0

for arg in "$@"; do
  case "$arg" in
    --skip-demo) SKIP_DEMO=1 ;;
    *) [[ -f "$arg" ]] && BIN="$arg" ;;
  esac
done

echo "============================================================"
echo "  Antigravity Pet macOS Verification ($(uname -m))"
echo "============================================================"

echo "--- [1/3] 代码签名与公证状态检查 ---"
file "$BIN"
codesign --verify --strict --verbose=2 "$BIN"
codesign -dv --verbose=2 "$BIN" 2>&1 | grep -E "^(Identifier|Format|CodeDirectory|Authority|Timestamp|TeamIdentifier)" || true
if [[ -d "$APP_BUNDLE" ]]; then
  echo "--- Launcher App ---"
  codesign --verify --deep --strict --verbose=2 "$APP_BUNDLE"
  spctl --assess --type execute --verbose=2 "$APP_BUNDLE" 2>&1 || true
fi

echo ""
echo "--- [2/3] 启动桌宠并执行全场景 IPC 演练 ---"
FIFO="$(mktemp -u /tmp/agpet-mac-ipc-XXXXXX.fifo)"
mkfifo "$FIFO"
PET_PID=""
cleanup() {
  exec 3>&- 2>/dev/null || true
  if [[ -n "$PET_PID" ]] && kill -0 "$PET_PID" 2>/dev/null; then
    kill "$PET_PID" 2>/dev/null || true
  fi
  rm -f "$FIFO"
}
trap cleanup EXIT

"$BIN" --pet prism --locale zh < "$FIFO" 2> >(sed 's/^/  !! [PET STDERR] /' >&2) \
  > >(sed 's/^/  << [PET EVENT] /') &
PET_PID=$!
exec 3> "$FIFO"

send_cmd() {
  local json="$1"
  local note="$2"
  local delay="${3:-1.5}"
  if ! kill -0 "$PET_PID" 2>/dev/null; then
    echo "ERROR: 桌宠进程提前退出!" >&2
    exit 1
  fi
  echo "  >> ${note}  (${json})"
  printf '%s\n' "$json" >&3
  sleep "$delay"
}

sleep 1.2
if [[ "$SKIP_DEMO" -eq 0 ]]; then
  send_cmd '{"cmd":"set_power","tier":"ac"}' "强制切入 3D 光影模式" 1.2
  send_cmd '{"cmd":"set_pet","pet":"gemini"}' "切宠球体动画 -> 双子星芒" 1.8
  send_cmd '{"cmd":"set_pet","pet":"ferro"}'  "切宠球体动画 -> 流光灵珠" 1.8
  send_cmd '{"cmd":"set_pet","pet":"mobius"}' "切宠球体动画 -> 莫比乌斯环" 1.8
  send_cmd '{"cmd":"set_pet","pet":"prism"}'  "切宠球体动画 -> 反重力拱" 1.6

  send_cmd '{"cmd":"set_state","state":"thinking"}' "状态: thinking" 2.0
  send_cmd '{"cmd":"set_subagents","count":6}' "伴星: 6 颗四芒星火箭发射" 2.2
  send_cmd '{"cmd":"set_tok_per_sec","tok_per_sec":155}' "速度提升至 155 tok/s" 0.4
  send_cmd '{"cmd":"set_state","state":"streaming"}' "状态: streaming" 2.4
  send_cmd '{"cmd":"set_subagents","count":0}' "伴星: 螺旋降轨回弹" 2.0

  send_cmd '{"cmd":"set_state","state":"attention","bubble":"请单击验证拉起主窗口"}' "状态: attention (常驻气泡)" 2.0
  send_cmd '{"cmd":"set_power","tier":"battery"}' "3D -> 2D 扫描线像素省电" 2.0
  send_cmd '{"cmd":"set_power","tier":"auto"}' "恢复跟随系统供电" 1.5
fi

echo ""
echo "--- [3/3] 按 [Enter] 发送 quit 指令结束测试 ---"
read -r || true
if kill -0 "$PET_PID" 2>/dev/null; then
  printf '{"cmd":"quit"}\n' >&3
  exec 3>&-
  wait "$PET_PID" 2>/dev/null || true
fi
echo "[PASS] macOS 桌宠测试完成。"
