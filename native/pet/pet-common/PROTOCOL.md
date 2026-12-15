# Antigravity 独立原生桌宠跨平台规范与IPC协议

三端纯原生实现共用完全一致的 **NDJSON over stdin/stdout** 协议、`3`款原创Google四色3D宠物、`10`颗全顺时针`6°~15°`赤道伴星、三档尺寸(`96×112` / `118×134` / `144×162`)、两级供电分级与空闲零重绘机制。

## 1. 三端六架构产物矩阵

| 平台-架构 | 源码目录 | 原生图形/窗口技术栈 | CI产出压缩包 |
| --- | --- | --- | --- |
| `darwin-arm64` + `darwin-x64` | `pet-macos/` | Swift + Metal(`.memoryless` 4×MSAA) + `NSPanel` + `CADisplayLink` + `NSTextField` + `IOKit` | `darwin-universal-binary.tar.gz` |
| `win32-x64` | `pet-windows/` | C++20 + Win32 + D3D11(4×MSAA) + DirectComposition + DirectWrite + 静态CRT(`/MT`) | `win32-x64-binary.zip` |
| `win32-arm64` | `pet-windows/` | 同上（Visual Studio `ARM64` 交叉编译） | `win32-arm64-binary.zip` |
| `linux-x64` | `pet-linux/` | C++20 + X11(32位ARGB + `XShape`) + EGL + GLES 3.0 + Cairo/Pango + `poll()` | `linux-x64-binary.tar.gz` |
| `linux-arm64` | `pet-linux/` | 同上（`ubuntu-22.04-arm` 原生编译） | `linux-arm64-binary.tar.gz` |

> Windows 与 Linux 共享 `pet-common/geometry.hpp` 与 `pet-common/state.hpp`，保证与 `pet-macos/` 的3D几何算法、面数档位、轨道角度与状态机完全 1:1 一致。

## 2. 标准输入指令（宿主 → 桌宠，每行一条JSON）

```json
{"cmd":"set_pet","pet":"prism"}
{"cmd":"set_state","state":"attention","bubble":"等你确认一下~"}
{"cmd":"set_subagents","count":6}
{"cmd":"set_tok_per_sec","tok_per_sec":84}
{"cmd":"set_power","tier":"ac"}
{"cmd":"set_view","gemini":true}
{"cmd":"set_dark","dark":true}
{"cmd":"pat"}
{"cmd":"quit"}
```

- `pet`：`prism`（星拱灵）| `ferro`（流光灵珠）| `mobius`（莫比乌斯环）
- `state`：`idle` | `thinking` | `streaming` | `attention`（气泡常驻）| `celebrate`（气泡常驻）| `error`（气泡常驻）| `sleep`
- `tier`：`ac`（高细分3D光影网格 + 原生高刷自适应）| `battery`（3D→2D扫描线降维动画 + 零3D网格开销2D像素精灵 / 空闲`0 Draw/s`）

## 3. 标准输出事件（桌宠 → 宿主，每行一条JSON）

```json
{"event":"ready","platform":"macos","arch":"arm64","engine":"swift-metal","power_tier":"battery"}
{"event":"pat","pet":"prism","state":"idle"}
{"event":"pet_changed","pet":"ferro"}
{"event":"activate_host","reason":"attention"}
{"event":"power_changed","tier":"ac","manual":true}
{"event":"user_quit"}
{"event":"fallback_recommended","reason":"no_argb_visual"}
```

- 当收到 `fallback_recommended` 或进程异常退出时，宿主（`antigravity-plugin/common/daemon.cjs`）可无缝降级回内置WebGL2挂件。
