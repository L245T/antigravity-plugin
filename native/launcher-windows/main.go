//go:build windows

// Antigravity (Customized) — Windows Native Self-Installing GUI Launcher
// Cross-compiled on macOS for win32-x64 and win32-arm64 with zero external dependencies.
// Double-clicking installs or updates the embedded plugin runtime (with Certum-signed PowerShell scripts)
// and immediately launches Antigravity with zero console flash.
package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unicode/utf16"
	"unicode/utf8"
	"unsafe"
)

//go:embed payload.zip
var embeddedPayload []byte

//go:embed version.txt
var embeddedVersionRaw string

const (
	mbOK               = 0x00000000
	mbYesNo            = 0x00000004
	mbIconError        = 0x00000010
	mbIconQuestion     = 0x00000020
	mbIconInformation  = 0x00000040
	idYes              = 6
	createNoWindowFlag = 0x08000000
)

var (
	user32                  = syscall.NewLazyDLL("user32.dll")
	kernel32                = syscall.NewLazyDLL("kernel32.dll")
	procMessageBoxW         = user32.NewProc("MessageBoxW")
	procGetUserDefaultUILan = kernel32.NewProc("GetUserDefaultUILanguage")
	procMultiByteToWideChar = kernel32.NewProc("MultiByteToWideChar")
)

type uiLang int

const (
	langEn uiLang = iota
	langZhHans
	langZhHant
)

func detectLang() uiLang {
	r, _, _ := procGetUserDefaultUILan.Call()
	lcid := uint16(r)
	switch lcid {
	case 0x0804, 0x1004:
		return langZhHans
	case 0x0404, 0x0C04, 0x1404:
		return langZhHant
	default:
		if (lcid & 0x03FF) == 0x04 {
			return langZhHans
		}
		return langEn
	}
}

func msgBox(title, body string, flags uintptr) int {
	t, _ := syscall.UTF16PtrFromString(title)
	b, _ := syscall.UTF16PtrFromString(body)
	r, _, _ := procMessageBoxW.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), flags)
	return int(r)
}

func tr(lang uiLang, zhHans, zhHant, en string) string {
	switch lang {
	case langZhHans:
		return zhHans
	case langZhHant:
		return zhHant
	default:
		return en
	}
}

type installRecord struct {
	AppExe string `json:"appExe"`
}

func fileExists(p string) bool {
	if p == "" {
		return false
	}
	st, err := os.Stat(p)
	return err == nil && !st.IsDir()
}

func findOfficialAntigravity(configDir, overrideExe string) string {
	if overrideExe != "" && fileExists(overrideExe) {
		return overrideExe
	}
	// 1. Saved installation.json
	if raw, err := os.ReadFile(filepath.Join(configDir, "installation.json")); err == nil {
		var rec installRecord
		if json.Unmarshal(raw, &rec) == nil && fileExists(rec.AppExe) {
			return rec.AppExe
		}
	}
	// 2. Standard per-user and machine install paths
	candidates := []string{
		filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "Antigravity", "Antigravity.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Antigravity", "Antigravity.exe"),
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Antigravity", "Antigravity.exe"),
	}
	for _, c := range candidates {
		if fileExists(c) {
			return c
		}
	}
	return ""
}

func extractPayload(destDir string) error {
	zr, err := zip.NewReader(bytes.NewReader(embeddedPayload), int64(len(embeddedPayload)))
	if err != nil {
		return fmt.Errorf("read embedded payload: %w", err)
	}
	cleanDest := filepath.Clean(destDir) + string(os.PathSeparator)
	for _, f := range zr.File {
		rel := filepath.FromSlash(f.Name)
		target := filepath.Clean(filepath.Join(destDir, rel))
		if !strings.HasPrefix(target, cleanDest) {
			return fmt.Errorf("invalid payload path: %s", f.Name)
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			rc.Close()
			return err
		}
		_, cpErr := io.Copy(out, rc)
		rc.Close()
		clErr := out.Close()
		if cpErr != nil {
			return cpErr
		}
		if clErr != nil {
			return clErr
		}
	}
	return nil
}

func decodeConsoleOutput(raw []byte) string {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return ""
	}
	if utf8.Valid(trimmed) {
		return string(trimmed)
	}
	// Decode system ANSI code page (e.g. GBK/CP936 on Chinese Windows) to UTF-16 via Win32 API.
	const cpACP = 0
	n, _, _ := procMultiByteToWideChar.Call(
		uintptr(cpACP),
		0,
		uintptr(unsafe.Pointer(&trimmed[0])),
		uintptr(len(trimmed)),
		0,
		0,
	)
	if n == 0 {
		return string(trimmed)
	}
	buf := make([]uint16, n)
	written, _, _ := procMultiByteToWideChar.Call(
		uintptr(cpACP),
		0,
		uintptr(unsafe.Pointer(&trimmed[0])),
		uintptr(len(trimmed)),
		uintptr(unsafe.Pointer(&buf[0])),
		n,
	)
	if written == 0 {
		return string(trimmed)
	}
	return string(utf16.Decode(buf[:written]))
}

func runHidden(exe string, args []string, extraEnv []string) (string, error) {
	cmd := exec.Command(exe, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindowFlag,
	}
	if len(extraEnv) > 0 {
		cmd.Env = append(os.Environ(), extraEnv...)
	}
	out, err := cmd.CombinedOutput()
	return decodeConsoleOutput(out), err
}

func copySelfToRuntime(runtimeDir string) string {
	selfExe, err := os.Executable()
	if err != nil || selfExe == "" {
		return ""
	}
	dstExe := filepath.Join(runtimeDir, "AntigravityCustomized.exe")
	if strings.EqualFold(filepath.Clean(selfExe), filepath.Clean(dstExe)) {
		return dstExe
	}
	srcData, err := os.ReadFile(selfExe)
	if err != nil {
		return ""
	}
	_ = os.MkdirAll(runtimeDir, 0o755)
	if err := os.WriteFile(dstExe, srcData, 0o755); err != nil {
		return ""
	}
	return dstExe
}

func updateShortcutsToExe(psExe, launcherExe, appExe, runtimeDir string) {
	if launcherExe == "" || !fileExists(launcherExe) {
		return
	}
	script := `
$ErrorActionPreference='SilentlyContinue'
$sh = New-Object -ComObject WScript.Shell
$targets = @((Join-Path ([Environment]::GetFolderPath('Programs')) 'Antigravity (customized).lnk'))
$desk = [Environment]::GetFolderPath('Desktop')
if ($desk -and (Test-Path -LiteralPath $desk)) { $targets += (Join-Path $desk 'Antigravity (customized).lnk') }
foreach ($t in $targets) {
  $lnk = $sh.CreateShortcut($t)
  $lnk.TargetPath = $env:AGPA_LNK_TARGET
  $lnk.Arguments = ''
  $lnk.WorkingDirectory = $env:AGPA_LNK_WORKDIR
  $lnk.WindowStyle = 1
  $lnk.IconLocation = $env:AGPA_LNK_ICON
  $lnk.Description = 'AGPA local customization launcher'
  $lnk.Save()
}
`
	extraEnv := []string{
		"AGPA_LNK_TARGET=" + launcherExe,
		"AGPA_LNK_WORKDIR=" + runtimeDir,
		"AGPA_LNK_ICON=" + appExe,
	}
	_, _ = runHidden(psExe, []string{"-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", script}, extraEnv)
}

func clearOwnedExeShortcuts(psExe, runtimeDir string) {
	ownedExe := filepath.Join(runtimeDir, "AntigravityCustomized.exe")
	script := `
$ErrorActionPreference='SilentlyContinue'
$sh = New-Object -ComObject WScript.Shell
$targets = @((Join-Path ([Environment]::GetFolderPath('Programs')) 'Antigravity (customized).lnk'))
$desk = [Environment]::GetFolderPath('Desktop')
if ($desk -and (Test-Path -LiteralPath $desk)) { $targets += (Join-Path $desk 'Antigravity (customized).lnk') }
foreach ($t in $targets) {
  if (!(Test-Path -LiteralPath $t)) { continue }
  $lnk = $sh.CreateShortcut($t)
  if ($lnk.Description -eq 'AGPA local customization launcher' -and $lnk.TargetPath -ieq $env:AGPA_OWNED_EXE) {
    Remove-Item -LiteralPath $t -Force
  }
}
`
	extraEnv := []string{"AGPA_OWNED_EXE=" + ownedExe}
	_, _ = runHidden(psExe, []string{"-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", script}, extraEnv)
}

func needsInstall(runtimeDir, embeddedVer string) bool {
	if !fileExists(filepath.Join(runtimeDir, "windows", "launcher.cjs")) {
		return true
	}
	if !fileExists(filepath.Join(runtimeDir, "common", "daemon.cjs")) {
		return true
	}
	saved, err := os.ReadFile(filepath.Join(runtimeDir, "launcher-version.txt"))
	if err != nil {
		return true
	}
	if strings.TrimSpace(string(saved)) != embeddedVer {
		return true
	}
	// If invoked from an external installer binary whose contents differ from the installed copy,
	// perform an in-place upgrade even when the suite version number is identical.
	selfExe, err := os.Executable()
	if err == nil && selfExe != "" {
		dstExe := filepath.Join(runtimeDir, "AntigravityCustomized.exe")
		if !strings.EqualFold(filepath.Clean(selfExe), filepath.Clean(dstExe)) {
			srcBytes, sErr := os.ReadFile(selfExe)
			dstBytes, dErr := os.ReadFile(dstExe)
			if sErr == nil && (dErr != nil || !bytes.Equal(srcBytes, dstBytes)) {
				return true
			}
		}
	}
	return false
}

func main() {
	lang := detectLang()
	version := strings.TrimSpace(embeddedVersionRaw)

	installOnly := false
	forceInstall := false
	uninstall := false
	overrideExe := ""

	args := os.Args[1:]
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--install-only", "/install":
			installOnly = true
			forceInstall = true
		case "--reinstall", "/reinstall":
			forceInstall = true
		case "--uninstall", "/uninstall":
			uninstall = true
		case "--app-exe":
			if i+1 < len(args) {
				i++
				overrideExe = args[i]
			}
		}
	}

	localAppData := os.Getenv("LOCALAPPDATA")
	appData := os.Getenv("APPDATA")
	if localAppData == "" || appData == "" {
		msgBox(
			tr(lang, "环境异常", "環境異常", "Environment Error"),
			tr(lang, "无法读取 LOCALAPPDATA / APPDATA 路径。", "無法讀取 LOCALAPPDATA / APPDATA 路徑。", "Could not locate LOCALAPPDATA or APPDATA."),
			mbOK|mbIconError,
		)
		os.Exit(1)
	}

	runtimeDir := filepath.Join(localAppData, "antigravity-plugin")
	configDir := filepath.Join(appData, "antigravity-plugin")
	psExe := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")

	if uninstall {
		ans := msgBox(
			tr(lang, "停用 Antigravity 插件", "停用 Antigravity 外掛程式", "Disable Antigravity Plugin"),
			tr(lang, "确认停用并移除 Antigravity 本地定制插件的快捷方式和自启项？官方 Antigravity 应用不会被修改。",
				"確認停用並移除 Antigravity 本地客製外掛程式的捷徑與自啟項？官方 Antigravity 應用不會被修改。",
				"Disable Antigravity local customizations and remove shortcuts/autostart? The official Antigravity app remains untouched."),
			mbYesNo|mbIconQuestion,
		)
		if ans != idYes {
			return
		}
		disablePs := filepath.Join(runtimeDir, "windows", "disable.ps1")
		if fileExists(disablePs) {
			out, err := runHidden(psExe, []string{"-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", disablePs}, nil)
			if err != nil {
				msgBox(tr(lang, "停用失败", "停用失敗", "Disable Failed"), fmt.Sprintf("%v\n\n%s", err, out), mbOK|mbIconError)
				os.Exit(1)
			}
		}
		msgBox(
			tr(lang, "已停用", "已停用", "Disabled"),
			tr(lang, "Antigravity 本地定制插件已停用。", "Antigravity 本地客製外掛程式已停用。", "Antigravity local customizations have been disabled."),
			mbOK|mbIconInformation,
		)
		return
	}

	appExe := findOfficialAntigravity(configDir, overrideExe)
	if appExe == "" {
		msgBox(
			tr(lang, "未找到官方 Antigravity", "找不到官方 Antigravity", "Antigravity Not Found"),
			tr(lang, "请先安装官方 Google Antigravity 桌面端，再双击打开 Antigravity (Customized)。",
				"請先安裝官方 Google Antigravity 桌面端，再雙擊開啟 Antigravity (Customized)。",
				"Please install the official Google Antigravity app first, then reopen Antigravity (Customized)."),
			mbOK|mbIconError,
		)
		os.Exit(1)
	}

	if forceInstall || needsInstall(runtimeDir, version) {
		tmpDir, err := os.MkdirTemp("", "agpa-setup-*")
		if err != nil {
			msgBox(tr(lang, "安装失败", "安裝失敗", "Install Failed"), err.Error(), mbOK|mbIconError)
			os.Exit(1)
		}
		defer os.RemoveAll(tmpDir)

		if err := extractPayload(tmpDir); err != nil {
			msgBox(tr(lang, "解压安装文件失败", "解壓安裝檔案失敗", "Extraction Failed"), err.Error(), mbOK|mbIconError)
			os.Exit(1)
		}

		clearOwnedExeShortcuts(psExe, runtimeDir)
		installPs := filepath.Join(tmpDir, "windows", "install.ps1")
		out, err := runHidden(psExe, []string{
			"-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass",
			"-File", installPs,
			"-AppExe", appExe,
		}, nil)
		if err != nil {
			detail := out
			if detail == "" {
				detail = err.Error()
			}
			msgBox(
				tr(lang, "Antigravity 插件安装失败", "Antigravity 外掛程式安裝失敗", "Antigravity Plugin Install Failed"),
				detail,
				mbOK|mbIconError,
			)
			os.Exit(1)
		}

		installedExe := copySelfToRuntime(runtimeDir)
		updateShortcutsToExe(psExe, installedExe, appExe, runtimeDir)
		_ = os.WriteFile(filepath.Join(runtimeDir, "launcher-version.txt"), []byte(version+"\n"), 0o644)

		if installOnly {
			msgBox(
				tr(lang, "安装完成", "安裝完成", "Installation Complete"),
				tr(lang,
					fmt.Sprintf("Antigravity (Customized) v%s 已安装完成！\n可直接从桌面或开始菜单打开「Antigravity (customized)」。", version),
					fmt.Sprintf("Antigravity (Customized) v%s 已安裝完成！\n可直接從桌面或開始功能表開啟「Antigravity (customized)」。", version),
					fmt.Sprintf("Antigravity (Customized) v%s is installed!\nOpen \"Antigravity (customized)\" from Start or Desktop.", version),
				),
				mbOK|mbIconInformation,
			)
			return
		}

		launchNow := msgBox(
			tr(lang, "安装完成", "安裝完成", "Installation Complete"),
			tr(lang,
				fmt.Sprintf("Antigravity (Customized) v%s 已安装完成！\n\n是否立即启动 Antigravity (Customized)？\n（以后也可直接从桌面或开始菜单打开「Antigravity (customized)」）", version),
				fmt.Sprintf("Antigravity (Customized) v%s 已安裝完成！\n\n是否立即啟動 Antigravity (Customized)？\n（之後也可直接從桌面或開始功能表開啟「Antigravity (customized)」）", version),
				fmt.Sprintf("Antigravity (Customized) v%s has been installed!\n\nLaunch Antigravity (Customized) now?\n(You can also open \"Antigravity (customized)\" from Start or Desktop anytime.)", version),
			),
			mbYesNo|mbIconInformation,
		)
		if launchNow != idYes {
			return
		}
	}

	launcherCjs := filepath.Join(runtimeDir, "windows", "launcher.cjs")
	if !fileExists(launcherCjs) {
		msgBox(
			tr(lang, "启动失败", "啟動失敗", "Launch Failed"),
			errors.New("Missing runtime launcher.cjs; please run with --reinstall.").Error(),
			mbOK|mbIconError,
		)
		os.Exit(1)
	}

	out, err := runHidden(appExe, []string{launcherCjs, "--launch"}, []string{"ELECTRON_RUN_AS_NODE=1"})
	if err != nil {
		detail := out
		if detail == "" {
			detail = err.Error()
		}
		msgBox(tr(lang, "启动 Antigravity 失败", "啟動 Antigravity 失敗", "Failed to Launch Antigravity"), detail, mbOK|mbIconError)
		os.Exit(1)
	}
}
