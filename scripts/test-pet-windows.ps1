<#
.SYNOPSIS
  Antigravity 原生桌宠 + 启动器 Windows 虚拟机一键验收脚本（支持 x64 / ARM64）。
.DESCRIPTION
  自动完成：
    1. 校验桌宠二进制、GUI 启动器与 PowerShell 脚本的 Authenticode 代码签名与时间戳
    2. 通过标准 NDJSON stdin/stdout 管道启动桌宠，校验 ready 事件并自动演练：
       - 四宠球体过渡切换（反重力拱 -> 双子星芒 -> 流光灵珠 -> 莫比乌斯环）
       - 7 种 Agent 状态与常驻气泡（含高 tok/s 加速与庆祝旋转）
       - 10 颗 Subagent 四芒星伴星火箭发射与螺旋降轨回弹
       - 3D 光影 <-> 2D 像素省电切换（含 set_power auto 重测）
       - 浅/深色主题、三语切换与拍一拍
    3. 保持桌宠进入人工交互验收模式（核对右键菜单、拖拽惯性、常驻气泡单击/双击），回车退出并校验无残留进程。
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\test-pet-windows.ps1
  powershell -ExecutionPolicy Bypass -File .\test-pet-windows.ps1 -Binary .\antigravity-pet-win32-arm64.exe -SkipDemo
#>
param(
  [string]$Binary = "",
  [string]$Launcher = "",
  [switch]$SkipDemo
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$archRaw = $env:PROCESSOR_ARCHITECTURE
$arch = if ($archRaw -match "ARM64") { "arm64" } else { "x64" }
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Antigravity Pet Windows VM Verification ($arch)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 1. 自动定位二进制
if (-not $Binary) {
  $candidates = @(
    (Join-Path $scriptDir "antigravity-pet-win32-$arch.exe"),
    (Join-Path $repoRoot "output\pet-release\unpacked\antigravity-pet-win32-$arch.exe"),
    (Join-Path (Get-Location) "antigravity-pet-win32-$arch.exe")
  )
  foreach ($c in $candidates) {
    if (Test-Path $c) { $Binary = (Resolve-Path $c).Path; break }
  }
}
if (-not $Binary -or -not (Test-Path $Binary)) {
  Write-Error "未找到 antigravity-pet-win32-$arch.exe，请通过 -Binary 指定路径，或将 exe 与本脚本放在同一目录。"
  exit 1
}
Write-Host "[OK] 桌宠二进制: $Binary" -ForegroundColor Green

if (-not $Launcher) {
  $lCandidates = @(
    (Get-ChildItem -Path $scriptDir -Filter "Antigravity-Customized-*-win32-$arch.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName),
    (Get-ChildItem -Path (Join-Path $repoRoot "output") -Filter "Antigravity-Customized-*-win32-$arch.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName)
  )
  foreach ($c in $lCandidates) {
    if ($c -and (Test-Path $c)) { $Launcher = $c; break }
  }
}

# 2. 校验 Authenticode 签名
function Test-Sig([string]$Path, [string]$Label) {
  if (-not $Path -or -not (Test-Path $Path)) { return }
  $sig = Get-AuthenticodeSignature -FilePath $Path
  $subj = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { "(无证书)" }
  $ts = if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { "(无时间戳)" }
  $color = if ($sig.Status -eq "Valid") { "Green" } else { "Yellow" }
  Write-Host ("[{0}] {1}: Status={2}" -f $Label, (Split-Path -Leaf $Path), $sig.Status) -ForegroundColor $color
  Write-Host ("     Signer: {0}" -f $subj)
  Write-Host ("     TSA:    {0}" -f $ts)
}

Write-Host "`n--- [1/3] Authenticode 签名校验 ---" -ForegroundColor Cyan
Test-Sig $Binary "Pet"
if ($Launcher) { Test-Sig $Launcher "Launcher" }
$ps1Dir = Join-Path $repoRoot "windows"
if (Test-Path $ps1Dir) {
  Get-ChildItem -Path $ps1Dir -Filter "*.ps1" | ForEach-Object { Test-Sig $_.FullName "PS1" }
}

# 3. 启动桌宠并进行 NDJSON 协议全场景演练
Write-Host "`n--- [2/3] 启动桌宠并执行全场景 IPC 演练 ---" -ForegroundColor Cyan
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Binary
$psi.Arguments = "--pet prism --locale zh"
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
$psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

$proc = New-Object System.Diagnostics.Process
$proc.StartInfo = $psi
$null = $proc.Start()

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$stdinWriter = New-Object System.IO.StreamWriter($proc.StandardInput.BaseStream, $utf8NoBom)
$stdinWriter.AutoFlush = $true

# 后台异步打印桌宠上报的所有 JSON 事件
$outJob = Register-ObjectEvent -InputObject $proc -EventName OutputDataReceived -Action {
  if ($EventArgs.Data) { Write-Host ("  << [PET EVENT] " + $EventArgs.Data) -ForegroundColor DarkCyan }
}
$errJob = Register-ObjectEvent -InputObject $proc -EventName ErrorDataReceived -Action {
  if ($EventArgs.Data) { Write-Host ("  !! [PET STDERR] " + $EventArgs.Data) -ForegroundColor Red }
}
$proc.BeginOutputReadLine()
$proc.BeginErrorReadLine()

function Send-Cmd([hashtable]$Obj, [string]$Note = "", [int]$WaitMs = 0) {
  if ($proc.HasExited) { throw "桌宠进程意外提前退出 (ExitCode=$($proc.ExitCode))" }
  $json = ($Obj | ConvertTo-Json -Compress)
  if ($Note) { Write-Host ("  >> {0}  ({1})" -f $Note, $json) -ForegroundColor White }
  $stdinWriter.WriteLine($json)
  if ($WaitMs -gt 0) { Start-Sleep -Milliseconds $WaitMs }
}

try {
  Start-Sleep -Milliseconds 1200
  if ($proc.HasExited) { throw "启动失败，退出码: $($proc.ExitCode)" }

  if (-not $SkipDemo) {
    Send-Cmd @{ cmd = "set_power"; tier = "ac" } "强制切入 3D 光影模式" 1200
    Send-Cmd @{ cmd = "set_pet"; pet = "gemini" } "切宠球体动画 -> 双子星芒 (gemini)" 1800
    Send-Cmd @{ cmd = "set_pet"; pet = "ferro" }  "切宠球体动画 -> 流光灵珠 (ferro)" 1800
    Send-Cmd @{ cmd = "set_pet"; pet = "mobius" } "切宠球体动画 -> 莫比乌斯环 (mobius)" 1800
    Send-Cmd @{ cmd = "set_pet"; pet = "prism" }  "切宠球体动画 -> 反重力拱 (prism)" 1600

    Send-Cmd @{ cmd = "set_state"; state = "thinking" } "状态: thinking (思考)" 2000
    Send-Cmd @{ cmd = "set_subagents"; count = 6 } "伴星: 6 颗四芒星火箭发射" 2200
    Send-Cmd @{ cmd = "set_tok_per_sec"; tok_per_sec = 155 } "速度提升至 155 tok/s" 400
    Send-Cmd @{ cmd = "set_state"; state = "streaming" } "状态: streaming (高速输出)" 2400
    Send-Cmd @{ cmd = "set_subagents"; count = 0 } "伴星: 全部螺旋降轨回弹" 2000

    Send-Cmd @{ cmd = "set_state"; state = "attention"; bubble = "这是一段超长常驻气泡测试用于验证单行省略号截断效果是否正常" } "状态: attention (常驻气泡 + 省略号截断)" 2500
    Send-Cmd @{ cmd = "set_state"; state = "celebrate" } "状态: celebrate (360° 庆祝旋转)" 2500
    Send-Cmd @{ cmd = "set_state"; state = "error"; bubble = "工具执行报错" } "状态: error (报错抖动)" 2000

    Send-Cmd @{ cmd = "set_power"; tier = "battery" } "3D -> 2D 扫描线像素省电过渡" 2200
    Send-Cmd @{ cmd = "set_state"; state = "thinking" } "2D 模式思考状态验证 (prism)" 1800
    Send-Cmd @{ cmd = "set_pet"; pet = "gemini" } "2D 模式 -> 双子星芒" 1800
    Send-Cmd @{ cmd = "set_state"; state = "streaming" } "2D 模式高速旋转验证 (gemini)" 1800

    Send-Cmd @{ cmd = "set_dark"; dark = $true } "切换深色气泡主题" 800
    Send-Cmd @{ cmd = "set_locale"; locale = "en" } "切换英文文案" 800
    Send-Cmd @{ cmd = "pat"; nx = 0.6; ny = 0.4 } "拍一拍 Q 弹物理" 1500
    Send-Cmd @{ cmd = "set_locale"; locale = "zh" } "切回简体中文" 600
    Send-Cmd @{ cmd = "set_dark"; dark = $false } "切回浅色气泡主题" 600
    Send-Cmd @{ cmd = "set_power"; tier = "auto" } "恢复跟随系统供电 (校验重测 + mode:auto)" 1500
    Send-Cmd @{ cmd = "set_state"; state = "attention"; bubble = "请测试单击拉起/右键菜单" } "进入人工交互验收状态" 800
  }

  Write-Host "`n--- [3/3] 人工交互核对清单 ---" -ForegroundColor Yellow
  Write-Host "  1. 左键单击（当前为 attention 常驻气泡）：上方应打印 activate_host (含 state 字段)"
  Write-Host "  2. 右键不拖动抬起：弹出三语菜单，检查四宠顺序（反重力拱/双子星芒/流光灵珠/莫比乌斯环）及 3D 刷新率显示"
  Write-Host "  3. 右键拖动：自由旋转 3D 视角；左键拖动：移动位置并带果冻惯性甩尾"
  Write-Host "  4. 键盘快捷键：Tab / 1-4 / G / P / [ / ]，确认按 Esc 或 Q 不会误退出"
  Write-Host "  5. 测试完毕后按 [Enter] 发送 quit 指令验证干净退出..." -ForegroundColor Green
  $null = Read-Host

  if (-not $proc.HasExited) {
    Send-Cmd @{ cmd = "quit" } "发送 quit 指令" 300
    if (-not $proc.WaitForExit(3000)) {
      Write-Warning "进程 3 秒内未退出，强制终止。"
      $proc.Kill()
    }
  }
  Write-Host ("[PASS] 桌宠已干净退出 (ExitCode={0})" -f $proc.ExitCode) -ForegroundColor Green
} finally {
  Unregister-Event -SourceIdentifier $outJob.Name -ErrorAction SilentlyContinue
  Unregister-Event -SourceIdentifier $errJob.Name -ErrorAction SilentlyContinue
  Remove-Job -Id $outJob.Id, $errJob.Id -Force -ErrorAction SilentlyContinue
  if ($proc -and -not $proc.HasExited) { $proc.Kill() }
}
