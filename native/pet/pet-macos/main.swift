import AppKit
import IOKit.ps

final class PetPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var panel: PetPanel!
    private var petView: MetalPetView!
    private var powerRunLoopSource: CFRunLoopSource?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        let w: CGFloat = 118
        let h: CGFloat = 134
        let screen = NSScreen.main ?? NSScreen.screens.first
        let visible = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let origin = NSPoint(x: visible.maxX - w - 24, y: visible.minY + 28)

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
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = false
        panel.delegate = self

        petView = MetalPetView(frame: NSRect(x: 0, y: 0, width: w, height: h))
        petView.state.powerTier = detectMacOnBattery() ? .battery : .ac
        petView.state.dark = detectMacDarkMode()
        parseCliArgs()
        petView.state.syncPixelMorphImmediate()

        panel.contentView = petView
        petView.refreshScreenRate()
        panel.orderFrontRegardless()

        installEventDrivenPowerMonitor()
        startStdinIpcReader()

        emitIpcEvent([
            "event": "ready",
            "platform": "macos",
            "arch": archName(),
            "engine": "swift-metal",
            "power_tier": petView.state.powerTier.rawValue,
        ])

        let hint = (petView.state.powerTier == .ac)
            ? "⚡外接·3D光影"
            : "🔋离电·像素2D"
        petView.state.showTempBubble(hint, duration: 2.0)
        petView.wake()
    }

    func windowDidChangeScreen(_ notification: Notification) {
        petView.refreshScreenRate()
    }

    func windowDidMove(_ notification: Notification) {
        petView.refreshScreenRate()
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
        petView.state.showTempBubble(
            next == .ac ? "⚡外接·3D光影" : "🔋离电·像素2D",
            duration: 1.8
        )
        petView.wake()
    }

    private func parseCliArgs() {
        let args = CommandLine.arguments
        var i = 1
        while i < args.count {
            switch args[i] {
            case "--pet" where i + 1 < args.count:
                if let p = PetId(rawValue: args[i + 1]) { petView.state.pet = p }
                i += 2
            case "--state" where i + 1 < args.count:
                if let s = AgentState(rawValue: args[i + 1]) { petView.state.setState(s) }
                i += 2
            case "--subagents" where i + 1 < args.count:
                if let n = Int(args[i + 1]) { petView.state.subagents = min(10, max(0, n)) }
                i += 2
            case "--power" where i + 1 < args.count:
                petView.state.powerManual = true
                petView.state.powerTier = (args[i + 1] == "ac") ? .ac : .battery
                i += 2
            default:
                i += 1
            }
        }
    }

    private func startStdinIpcReader() {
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
        }
    }

    private func handleIpc(cmd: String, obj: [String: Any]) {
        switch cmd {
        case "set_pet":
            if let raw = obj["pet"] as? String, let p = PetId(rawValue: raw) { petView.selectPet(p) }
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
        case "set_view":
            if let gem = obj["gemini"] as? Bool {
                let targetPreset: AnglePreset = gem ? .gemini : .paws
                // On celebrate / waiting states, keep Prism on the canonical 3/4 four-paw arch angle
                let lockPaws = (petView.state.state == .celebrate || petView.state.state == .idle || petView.state.state == .attention)
                let resolved: AnglePreset = lockPaws ? .paws : targetPreset
                if resolved != petView.state.anglePreset {
                    petView.state.setAnglePreset(resolved)
                    if !petView.state.state.isPersistentBubble {
                        petView.state.showTempBubble(resolved == .gemini ? "Gemini 四角星" : "四爪星拱视角", duration: 1.6)
                    }
                    petView.wake()
                }
            }
        case "set_dark":
            if let d = obj["dark"] as? Bool { petView.state.dark = d; petView.wake() }
        case "pat":
            petView.state.triggerPat()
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
