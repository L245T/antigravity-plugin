#!/usr/bin/env bash
# Antigravity 原生桌宠 Linux 虚拟机一键验收脚本（支持 x86_64 / aarch64）
# 用法：
#   bash test-pet-linux.sh [二进制路径] [--skip-demo]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

BIN=""
SKIP_DEMO=0
for arg in "$@"; do
  case "$arg" in
    --skip-demo) SKIP_DEMO=1 ;;
    *) [[ -z "$BIN" ]] && BIN="$arg" ;;
  esac
done

UNAME_M="$(uname -m)"
ARCH="x64"
[[ "$UNAME_M" == "aarch64" || "$UNAME_M" == "arm64" ]] && ARCH="arm64"

echo "============================================================"
echo "  Antigravity Pet Linux VM Verification (${ARCH})"
echo "============================================================"

if [[ -z "$BIN" ]]; then
  for cand in \
    "${SCRIPT_DIR}/antigravity-pet-linux-${ARCH}" \
    "${REPO_ROOT}/output/pet-release/unpacked/antigravity-pet-linux-${ARCH}" \
    "./antigravity-pet-linux-${ARCH}"; do
    if [[ -f "$cand" ]]; then BIN="$cand"; break; fi
  done
fi

if [[ -z "$BIN" || ! -f "$BIN" ]]; then
  echo "ERROR: 未找到 antigravity-pet-linux-${ARCH}，请传入路径或将其与本脚本放于同目录。" >&2
  exit 1
fi
chmod +x "$BIN"
echo "[OK] 桌宠二进制: $BIN ($(du -h "$BIN" | awk '{print $1}'))"

echo ""
echo "--- [1/3] X11 显示环境与动态库依赖检查 ---"
if [[ -z "${DISPLAY:-}" ]]; then
  echo "ERROR: 未检测到 DISPLAY 环境变量。请在带图形界面的 X11 / XWayland 桌面终端中运行。" >&2
  exit 1
fi
echo "[OK] DISPLAY=${DISPLAY}  XDG_SESSION_TYPE=${XDG_SESSION_TYPE:-unknown}"

if command -v ldd >/dev/null 2>&1; then
  MISSING="$(ldd "$BIN" | grep 'not found' || true)"
  if [[ -n "$MISSING" ]]; then
    echo "ERROR: 缺少运行依赖库:" >&2
    echo "$MISSING" >&2
    echo "Ubuntu/Debian 安装建议: sudo apt install -y libx11-6 libxext6 libxrandr2 libegl1 libgles2 libcairo2 libpango-1.0-0 libpangocairo-1.0-0" >&2
    exit 1
  fi
  echo "[OK] ldd 动态库依赖全部满足"
fi

echo ""
echo "--- [2/3] 启动桌宠并执行全场景 IPC 演练 ---"
FIFO="$(mktemp -u /tmp/agpet-ipc-XXXXXX.fifo)"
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
if ! kill -0 "$PET_PID" 2>/dev/null; then
  echo "ERROR: 桌宠启动失败（请查看上方 STDERR / fallback_recommended 事件）。" >&2
  exit 1
fi

if [[ "$SKIP_DEMO" -eq 0 ]]; then
  send_cmd '{"cmd":"set_power","tier":"ac"}' "强制切入 3D 光影模式" 1.2
  send_cmd '{"cmd":"set_pet","pet":"gemini"}' "切宠球体动画 -> 双子星芒 (gemini)" 1.8
  send_cmd '{"cmd":"set_pet","pet":"ferro"}'  "切宠球体动画 -> 流光灵珠 (ferro)" 1.8
  send_cmd '{"cmd":"set_pet","pet":"mobius"}' "切宠球体动画 -> 莫比乌斯环 (mobius)" 1.8
  send_cmd '{"cmd":"set_pet","pet":"prism"}'  "切宠球体动画 -> 反重力拱 (prism)" 1.6

  send_cmd '{"cmd":"set_state","state":"thinking"}' "状态: thinking (思考)" 2.0
  send_cmd '{"cmd":"set_subagents","count":6}' "伴星: 6 颗四芒星火箭发射" 2.2
  send_cmd '{"cmd":"set_tok_per_sec","tok_per_sec":155}' "速度提升至 155 tok/s" 0.4
  send_cmd '{"cmd":"set_state","state":"streaming"}' "状态: streaming (高速输出)" 2.4
  send_cmd '{"cmd":"set_subagents","count":0}' "伴星: 全部螺旋降轨回弹" 2.0

  send_cmd '{"cmd":"set_state","state":"attention","bubble":"这是一段超长常驻气泡测试用于验证Pango单行省略号截断效果"}' "状态: attention (常驻气泡 + 省略号截断)" 2.5
  send_cmd '{"cmd":"set_state","state":"celebrate"}' "状态: celebrate (360° 庆祝旋转)" 2.5
  send_cmd '{"cmd":"set_state","state":"error","bubble":"工具执行报错"}' "状态: error (报错抖动)" 2.0

  send_cmd '{"cmd":"set_power","tier":"battery"}' "3D -> 2D 扫描线像素省电过渡" 2.2
  send_cmd '{"cmd":"set_state","state":"thinking"}' "2D 模式思考状态验证 (prism)" 1.8
  send_cmd '{"cmd":"set_pet","pet":"gemini"}' "2D 模式 -> 双子星芒" 1.8
  send_cmd '{"cmd":"set_state","state":"streaming"}' "2D 模式高速旋转验证 (gemini)" 1.8

  send_cmd '{"cmd":"set_dark","dark":true}' "切换深色气泡与右键菜单主题" 0.8
  send_cmd '{"cmd":"set_locale","locale":"en"}' "切换英文文案" 0.8
  send_cmd '{"cmd":"pat","nx":0.6,"ny":0.4}' "拍一拍 Q 弹物理" 1.5
  send_cmd '{"cmd":"set_locale","locale":"zh"}' "切回简体中文" 0.6
  send_cmd '{"cmd":"set_dark","dark":false}' "切回浅色主题" 0.6
  send_cmd '{"cmd":"set_power","tier":"auto"}' "恢复跟随系统供电 (校验重测 + mode:auto)" 1.5
  send_cmd '{"cmd":"set_state","state":"attention","bubble":"请测试右键菜单/单击拉起"}' "进入人工交互验收状态" 0.8
fi

echo ""
echo "--- [3/3] Linux 专属人工交互核对清单 ---"
echo "  1. 右键不拖动抬起：弹出纯 X11+Cairo 三语右键菜单（检查四宠顺序、尺寸、渲染模式与刷新率、退出桌宠）"
echo "  2. 点击桌宠后立即在本终端打字：验证 WM_HINTS.input=False 不会抢走终端焦点"
echo "  3. 左键单击（当前为 attention 常驻气泡）：上方应打印 activate_host (含 state 字段)"
echo "  4. 右键拖动旋转 3D 视角；左键拖动移动位置；尝试最大化/全屏其他窗口验证全屏自动隐藏与恢复"
echo "  5. 按 [Enter] 发送 quit 指令（或直接在右键菜单点「退出桌宠」验证 user_quit 事件）..."
read -r || true

if kill -0 "$PET_PID" 2>/dev/null; then
  printf '{"cmd":"quit"}\n' >&3
  exec 3>&-
  wait "$PET_PID" 2>/dev/null || true
fi
echo "[PASS] Linux 桌宠测试完成且进程已干净退出。"
