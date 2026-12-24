import AppKit
import Darwin
import IOKit.ps

final class PetPanel: NSPanel {
    // Never steal keyboard focus from the user's active app/editor; clicks, drags & context menus
    // still work cleanly via .nonactivatingPanel + acceptsFirstMouse.
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var panel: PetPanel!
    private var petView: MetalPetView!
    private var powerRunLoopSource: CFRunLoopSource?
    private var hiddenForFullscreen = false
    private var fullscreenRecheckWorkItems: [DispatchWorkItem] = []
    private var fullscreenTimer: Timer?
    private var savePosWorkItem: DispatchWorkItem?

    private static let sizePresets: [(CGFloat, CGFloat)] = [
        (96, 112),
        (118, 134),
        (144, 162),
    ]

    private func petWindowStateURL() -> URL {
        let home = FileManager.default.homeDirectoryForCurrentUser
        return home
            .appendingPathComponent("Library/Application Support/antigravity-plugin", isDirectory: true)
            .appendingPathComponent("pet-window.json", isDirectory: false)
    }

    private func loadSavedWindowState() -> (x: CGFloat, y: CGFloat, sizeIndex: Int)? {
        let url = petWindowStateURL()
        guard let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let x = obj["x"] as? Double,
              let y = obj["y"] as? Double,
              x.isFinite, y.isFinite else {
            return nil
        }
        let rawSize = (obj["size"] as? Int) ?? 1
        let clampedSize = max(0, min(Self.sizePresets.count - 1, rawSize))
        return (CGFloat(x), CGFloat(y), clampedSize)
    }

    private func clampedOrigin(x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat) -> NSPoint {
        let center = NSPoint(x: x + w * 0.5, y: y + h * 0.5)
        let screen = NSScreen.screens.first(where: { $0.frame.contains(center) })
            ?? NSScreen.main
            ?? NSScreen.screens.first
        let vf = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let maxX = max(vf.minX, vf.maxX - w)
        let maxY = max(vf.minY, vf.maxY - h)
        let cx = min(max(x, vf.minX), maxX)
        let cy = min(max(y, vf.minY), maxY)
        return NSPoint(x: cx, y: cy)
    }

    private func saveWindowStateNow() {
        savePosWorkItem?.cancel()
        savePosWorkItem = nil
        guard panel != nil, petView != nil else { return }
        let frame = panel.frame
        let payload: [String: Any] = [
            "x": Double(frame.origin.x),
            "y": Double(frame.origin.y),
            "size": petView.currentSizeIndex,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: []) else { return }
        let url = petWindowStateURL()
        let dir = url.deletingLastPathComponent()
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try? data.write(to: url, options: .atomic)
    }

    private func scheduleSaveWindowState() {
        savePosWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            self?.saveWindowStateNow()
        }
        savePosWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: item)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        let saved = loadSavedWindowState()
        let initialSizeIdx = saved?.sizeIndex ?? 1
        let (w, h) = Self.sizePresets[initialSizeIdx]
        let origin: NSPoint
        if let s = saved {
            origin = clampedOrigin(x: s.x, y: s.y, w: w, h: h)
        } else {
            let screen = NSScreen.main ?? NSScreen.screens.first
            let visible = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
            origin = NSPoint(x: visible.maxX - w - 24, y: visible.minY + 28)
        }

        panel = PetPanel(
            contentRect: NSRect(origin: origin, size: NSSize(width: w, height: h)),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.level = .floating
        // Omit .fullScreenAuxiliary so macOS WindowServer natively hides the pet on fullscreen Spaces (video/games/keynote).
        panel.collectionBehavior = [.canJoinAllSpaces, .ignoresCycle]
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = false
        panel.delegate = self

        guard let view = MetalPetView(metalFrame: NSRect(x: 0, y: 0, width: w, height: h)) else {
            fputs("[antigravity-pet] Failed to initialize MetalPetView; exiting cleanly for host retry.\n", stderr)
            fflush(stderr)
            exit(2)
        }
        petView = view
        petView.restoreSizeIndex(initialSizeIdx)
        petView.onWindowStateChanged = { [weak self] in
            self?.saveWindowStateNow()
        }
        petView.state.powerTier = detectMacOnBattery() ? .battery : .ac
        petView.state.dark = detectMacDarkMode()
        parseCliArgs()
        petView.state.syncPixelMorphImmediate()

        panel.contentView = petView
        petView.refreshScreenRate()
        panel.orderFrontRegardless()

        installEventDrivenPowerMonitor()
        installFullscreenAvoidance()
        startStdinIpcReader()

        emitIpcEvent([
            "event": "ready",
            "platform": "macos",
            "arch": archName(),
            "engine": "swift-metal",
            "power_tier": petView.state.powerTier.rawValue,
        ])

        petView.state.showTempBubble(petView.state.powerHintBubble(), duration: 2.0)
        petView.wake()
    }

    func applicationWillTerminate(_ notification: Notification) {
        saveWindowStateNow()
    }

    func windowDidChangeScreen(_ notification: Notification) {
        petView.refreshScreenRate()
        refreshFullscreenAvoidance()
        scheduleSaveWindowState()
    }

    func windowDidMove(_ notification: Notification) {
        petView.onWindowMoved(origin: panel.frame.origin)
        petView.refreshScreenRate()
        scheduleSaveWindowState()
    }

    /// Fullscreen avoidance: native Fullscreen Spaces + Chrome/Safari/IINA HTML5 & borderless fullscreen
    /// (supports MacBook notch safeAreaInsets, multi-monitor, and same-app fullscreen transitions).
    private func installFullscreenAvoidance() {
        let ws = NSWorkspace.shared.notificationCenter
        ws.addObserver(self, selector: #selector(onFullscreenContextChanged(_:)), name: NSWorkspace.activeSpaceDidChangeNotification, object: nil)
        ws.addObserver(self, selector: #selector(onFullscreenContextChanged(_:)), name: NSWorkspace.didActivateApplicationNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(onFullscreenContextChanged(_:)), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        let timer = Timer(timeInterval: 0.75, repeats: true) { [weak self] _ in
            self?.refreshFullscreenAvoidance()
        }
        timer.tolerance = 0.25
        RunLoop.main.add(timer, forMode: .common)
        fullscreenTimer = timer
        refreshFullscreenAvoidance()
    }

    @objc private func onFullscreenContextChanged(_ notification: Notification) {
        refreshFullscreenAvoidance()
        for item in fullscreenRecheckWorkItems { item.cancel() }
        fullscreenRecheckWorkItems.removeAll()
        for delay in [0.35, 0.95] {
            let item = DispatchWorkItem { [weak self] in
                self?.refreshFullscreenAvoidance()
            }
            fullscreenRecheckWorkItems.append(item)
            DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: item)
        }
    }

    /// Resolve the screen where the pet lives, even while panel is hidden via orderOut(nil).
    private func petScreen() -> NSScreen? {
        let center = NSPoint(x: panel.frame.midX, y: panel.frame.midY)
        if let matched = NSScreen.screens.first(where: { $0.frame.contains(center) }) {
            return matched
        }
        return panel.screen ?? NSScreen.main ?? NSScreen.screens.first
    }

    private func isFullscreenActiveOnPetScreen() -> Bool {
        guard let screen = petScreen() else { return false }
        let sf = screen.frame
        let vf = screen.visibleFrame
        let primaryH = NSScreen.screens.first?.frame.height ?? sf.height
        let cgScreenMinX = sf.minX
        let cgScreenMaxX = sf.maxX
        let cgScreenMinY = primaryH - sf.maxY
        let cgScreenMaxY = primaryH - sf.minY
        let cgVisMinY = primaryH - vf.maxY
        let myPid = ProcessInfo.processInfo.processIdentifier

        var notchTop: CGFloat = 0
        if #available(macOS 12.0, *) {
            notchTop = max(0, screen.safeAreaInsets.top)
        }
        let visibleTopInset = max(0, cgVisMinY - cgScreenMinY)
        let allowedTopInset = max(notchTop, visibleTopInset)
        let notchAllowance = notchTop > 0 ? max(allowedTopInset, 44.0) : allowedTopInset

        // Include desktop elements so we can distinguish a regular Desktop Space
        // (which has Dock / Wallpaper / Finder desktop windows on-screen) from a native Fullscreen Space.
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else {
            return false
        }

        let desktopElementBundles: Set<String> = [
            "com.apple.dock",
            "com.apple.wallpaper.agent",
        ]
        var bundleCache: [Int32: String] = [:]
        var regularPolicyCache: [Int32: Bool] = [:]

        func resolveProcess(_ pid: Int32) -> (bundle: String, isRegular: Bool) {
            if let cachedBundle = bundleCache[pid], let cachedReg = regularPolicyCache[pid] {
                return (cachedBundle, cachedReg)
            }
            let app = NSRunningApplication(processIdentifier: pid)
            let b = app?.bundleIdentifier ?? ""
            let reg = (app?.activationPolicy == .regular)
            bundleCache[pid] = b
            regularPolicyCache[pid] = reg
            return (b, reg)
        }

        var hasDesktopOnScreen = false
        var hasExactFullFrameApp = false
        var hasBelowNotchFullApp = false
        var hasDockCoveringApp = false

        for info in list {
            guard let layer = info[kCGWindowLayer as String] as? Int else { continue }
            guard let pid = info[kCGWindowOwnerPID as String] as? Int32, pid != myPid else { continue }
            if let alpha = info[kCGWindowAlpha as String] as? Double, alpha <= 0.01 { continue }
            guard let boundsDict = info[kCGWindowBounds as String] as? NSDictionary else { continue }
            var rect = CGRect.zero
            guard CGRectMakeWithDictionaryRepresentation(boundsDict, &rect) else { continue }
            let cx = rect.midX
            let cy = rect.midY
            guard cx >= cgScreenMinX && cx <= cgScreenMaxX && cy >= cgScreenMinY && cy <= cgScreenMaxY else { continue }

            let proc = resolveProcess(pid)

            // Detect regular Desktop Space elements on this screen (absent on native Fullscreen Spaces).
            if desktopElementBundles.contains(proc.bundle) && (layer == 20 || layer < 0) {
                hasDesktopOnScreen = true
                continue
            }
            if proc.bundle == "com.apple.finder" && layer < 0 {
                hasDesktopOnScreen = true
                continue
            }

            // Only real foreground user apps (.regular activation policy) on normal/overlay layers
            // can trigger fullscreen avoidance — language-agnostically excludes Dock ("程序坞"),
            // NotificationCenter ("通知中心"), Wallpaper ("墙纸"), WindowManager, MenuBarAgent, etc.
            guard proc.isRegular, layer >= 0, layer <= 1000 else { continue }

            // 1) Exact physical full-screen frame (covers menu bar / notch too, e.g. games / borderless fullscreen)
            if rect.width >= sf.width - 4.0 && rect.height >= sf.height - 4.0 {
                hasExactFullFrameApp = true
            }

            // 2) Full-width & full below-notch height reaching the bottom edge (e.g. Chrome/Safari native fullscreen on notched MacBooks)
            if rect.width >= sf.width - 4.0
                && rect.maxY >= cgScreenMaxY - 4.0
                && rect.height >= sf.height - notchAllowance - 4.0
            {
                hasBelowNotchFullApp = true
                if rect.height > vf.height + 4.0 || rect.width > vf.width + 4.0 {
                    hasDockCoveringApp = true
                }
            }
        }

        if hasExactFullFrameApp || hasDockCoveringApp {
            return true
        }
        // Native Fullscreen Space: no Desktop Space elements (Dock/Wallpaper/Finder desktop) on this screen,
        // and a regular user app spans the full display below the notch/menu bar.
        if hasBelowNotchFullApp && !hasDesktopOnScreen {
            return true
        }
        return false
    }

    private func refreshFullscreenAvoidance() {
        autoreleasepool {
            let fullscreenActive = isFullscreenActiveOnPetScreen()
            if fullscreenActive {
                if !hiddenForFullscreen {
                    hiddenForFullscreen = true
                    panel.orderOut(nil)
                }
                petView.setFullscreenSuspended(true)
                return
            }
            if hiddenForFullscreen {
                hiddenForFullscreen = false
                panel.orderFrontRegardless()
            }
            // When user switches to a native macOS Fullscreen Space, macOS hides the panel (isOnActiveSpace == false);
            // pause Metal rendering immediately for 0 Draw/s power savings and resume when back on a desktop Space.
            let onDesktopSpace = panel.isOnActiveSpace
            petView.setFullscreenSuspended(!onDesktopSpace)
        }
    }

    /// Event-driven macOS IOKit power-source notification (ZERO polling timers, ZERO subprocess forks!)
    private func installEventDrivenPowerMonitor() {
        let ctx = Unmanaged.passUnretained(self).toOpaque()
        if let src = IOPSNotificationCreateRunLoopSource({ userInfo in
            guard let info = userInfo else { return }
            let delegate = Unmanaged<AppDelegate>.fromOpaque(info).takeUnretainedValue()
            DispatchQueue.main.async {
                delegate.onSystemPowerChanged()
            }
        }, ctx)?.takeRetainedValue() {
            CFRunLoopAddSource(CFRunLoopGetMain(), src, .defaultMode)
            powerRunLoopSource = src
        }
    }

    private func onSystemPowerChanged() {
        guard !petView.state.powerManual else { return }
        let next: PowerTier = detectMacOnBattery() ? .battery : .ac
        guard next != petView.state.powerTier else { return }
        petView.state.powerTier = next
        emitIpcEvent(["event": "power_changed", "tier": next.rawValue])
        petView.state.showTempBubble(petView.state.powerHintBubble(), duration: 1.8)
        petView.wake()
    }

    private func parseCliArgs() {
        let args = CommandLine.arguments
        var i = 1
        while i < args.count {
            switch args[i] {
            case "--pet" where i + 1 < args.count:
                if let p = PetId(rawValue: args[i + 1]) { petView.state.switchToPet(p, immediate: true) }
                i += 2
            case "--state" where i + 1 < args.count:
                if let s = AgentState(rawValue: args[i + 1]) { petView.state.setState(s) }
                i += 2
            case "--subagents" where i + 1 < args.count:
                if let n = Int(args[i + 1]) { petView.state.subagents = min(10, max(0, n)) }
                i += 2
            case "--power" where i + 1 < args.count:
                let mode = args[i + 1]
                if mode == "auto" {
                    petView.state.powerManual = false
                    petView.state.powerTier = detectMacOnBattery() ? .battery : .ac
                } else if mode == "ac" || mode == "battery" {
                    petView.state.powerManual = true
                    petView.state.powerTier = (mode == "ac") ? .ac : .battery
                }
                i += 2
            case "--locale" where i + 1 < args.count:
                petView.state.locale = PetLocale.parse(args[i + 1])
                i += 2
            case "--custom-sprites-dir" where i + 1 < args.count:
                petView.customSpritesDir = args[i + 1]
                i += 2
            case "--dev-mode":
                petView.state.devMode = true
                i += 1
            default:
                i += 1
            }
        }
        if !petView.state.devMode && petView.state.pet.isDevPet {
            petView.state.switchToPet(.prism, immediate: true)
        }
    }

    private func startStdinIpcReader() {
        let stdinIsPipe = (isatty(STDIN_FILENO) == 0)
        DispatchQueue.global(qos: .utility).async { [weak self] in
            while let line = readLine(strippingNewline: true) {
                let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if trimmed.isEmpty { continue }
                guard let data = trimmed.data(using: .utf8),
                      let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let cmd = obj["cmd"] as? String else { continue }
                DispatchQueue.main.async {
                    self?.handleIpc(cmd: cmd, obj: obj)
                }
            }
            // When launched via a host pipe (daemon/bridge), EOF means the host exited or crashed.
            if stdinIsPipe {
                DispatchQueue.main.async {
                    NSApp.terminate(nil)
                }
            }
        }
    }

    private func handleIpc(cmd: String, obj: [String: Any]) {
        switch cmd {
        case "set_dev_mode":
            if let enabled = obj["enabled"] as? Bool {
                petView.state.devMode = enabled
                if !enabled && petView.state.pet.isDevPet {
                    petView.state.switchToPet(.prism, immediate: false)
                    petView.state.showTempBubble(PetId.prism.displayName(petView.state.locale), duration: 1.4)
                    petView.wake()
                }
            }
        case "set_pet":
            if let raw = obj["pet"] as? String, let parsed = PetId(rawValue: raw) {
                let target: PetId = (!petView.state.devMode && parsed.isDevPet) ? .prism : parsed
                if petView.state.pet != target {
                    petView.state.switchToPet(target, immediate: false)
                    petView.state.showTempBubble(target.displayName(petView.state.locale), duration: 1.4)
                    petView.wake()
                }
            }
        case "set_state":
            if let raw = obj["state"] as? String, let s = AgentState(rawValue: raw) {
                petView.state.setState(s, customBubble: obj["bubble"] as? String)
                petView.wake()
            }
        case "set_subagents":
            if let n = obj["count"] as? Int { petView.state.subagents = min(10, max(0, n)); petView.wake() }
        case "set_tok_per_sec":
            if let v = obj["tok_per_sec"] as? Double {
                petView.state.tokPerSec = Float(max(5, min(200, v)))
                petView.wakeIfPaused()
            }
        case "set_power":
            if let raw = obj["tier"] as? String {
                if raw == "auto" {
                    petView.state.powerManual = false
                    petView.state.powerTier = detectMacOnBattery() ? .battery : .ac
                    emitIpcEvent(["event": "power_changed", "tier": petView.state.powerTier.rawValue, "mode": "auto"])
                    petView.wake()
                } else if let t = PowerTier(rawValue: raw) {
                    petView.state.powerManual = true
                    petView.state.powerTier = t
                    emitIpcEvent(["event": "power_changed", "tier": t.rawValue])
                    petView.wake()
                }
            }
        case "set_locale":
            if let raw = obj["locale"] as? String {
                let next = PetLocale.parse(raw)
                if next != petView.state.locale {
                    petView.state.locale = next
                    petView.state.tempBubble = nil
                    petView.wake()
                }
            }
        case "set_custom_sprite":
            if let raw = obj["pet"] as? String, let p = PetId(rawValue: raw) {
                petView.setCustomSpritePath(obj["path"] as? String, for: p)
            }
        case "set_view":
            if let gem = obj["gemini"] as? Bool {
                petView.state.geminiView = gem
                guard petView.state.pet == .prism && petView.state.powerTier != .battery else { break }
                let resolved: AnglePreset = gem ? .gemini : .paws
                if resolved != petView.state.anglePreset {
                    petView.state.setAnglePreset(resolved)
                    if !petView.state.state.isPersistentBubble {
                        petView.state.showTempBubble(petView.state.angleBubble(resolved), duration: 1.6)
                    }
                    petView.wake()
                }
            }
        case "set_dark":
            if let d = obj["dark"] as? Bool { petView.state.dark = d; petView.wake() }
        case "pat":
            let nx = Float((obj["nx"] as? NSNumber)?.doubleValue ?? 0.0)
            let ny = Float((obj["ny"] as? NSNumber)?.doubleValue ?? 0.0)
            petView.state.triggerPat(nx: nx, ny: ny, showBubble: true)
            petView.wake()
        case "quit":
            NSApp.terminate(nil)
        default:
            break
        }
    }

    private func archName() -> String {
        #if arch(arm64)
        return "arm64"
        #elseif arch(x86_64)
        return "x86_64"
        #else
        return "unknown"
        #endif
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
