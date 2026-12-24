import Foundation
import simd

enum PetLocale: String {
    case zhHans = "zh"
    case zhHant = "zh-TW"
    case en = "en"

    static func parse(_ raw: String?) -> PetLocale {
        let low = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if low == "zh-tw" || low == "zh-hk" || low == "zh-mo" || low == "zh-hant" || low.contains("hant") {
            return .zhHant
        }
        if low == "zh" || low.hasPrefix("zh-") || low.hasPrefix("zh_") {
            return .zhHans
        }
        return .en
    }

    static func detectSystem() -> PetLocale {
        guard let first = Locale.preferredLanguages.first else { return .en }
        return parse(first)
    }
}

enum PetId: String, CaseIterable {
    case prism
    case gemini
    case ferro
    case mobius
    case geminiChan = "gemini_chan"
    case nekoChan = "neko_chan"
    case shibaChan = "shiba_chan"
    case ghostChan = "ghost_chan"

    var isSpritePet: Bool {
        switch self {
        case .geminiChan, .nekoChan, .shibaChan, .ghostChan: return true
        case .prism, .gemini, .ferro, .mobius: return false
        }
    }

    func displayName(_ loc: PetLocale) -> String {
        switch (self, loc) {
        case (.prism, .zhHans):      return "反重力拱"
        case (.prism, .zhHant):      return "反重力拱"
        case (.prism, .en):          return "Prism"
        case (.ferro, .zhHans):      return "流光灵珠"
        case (.ferro, .zhHant):      return "流光靈珠"
        case (.ferro, .en):          return "Ferro"
        case (.mobius, .zhHans):     return "莫比乌斯环"
        case (.mobius, .zhHant):     return "莫比烏斯環"
        case (.mobius, .en):         return "Mobius"
        case (.gemini, .zhHans):     return "双子星芒"
        case (.gemini, .zhHant):     return "雙子星芒"
        case (.gemini, .en):         return "Gemini Spark"
        case (.geminiChan, .zhHans): return "Gemini娘"
        case (.geminiChan, .zhHant): return "Gemini娘"
        case (.geminiChan, .en):     return "Gemini-chan"
        case (.nekoChan, .zhHans):   return "星糖猫娘"
        case (.nekoChan, .zhHant):   return "星糖貓娘"
        case (.nekoChan, .en):       return "Mochi Neko"
        case (.shibaChan, .zhHans):  return "柴犬团子"
        case (.shibaChan, .zhHant):  return "柴犬糰子"
        case (.shibaChan, .en):      return "Shiba Mochi"
        case (.ghostChan, .zhHans):  return "晴天幽灵"
        case (.ghostChan, .zhHant):  return "晴天幽靈"
        case (.ghostChan, .en):      return "Boo Spirit"
        }
    }

    var displayName: String { displayName(.zhHans) }

    var isDevPet: Bool { isSpritePet }

    var next: PetId {
        return next(devMode: true)
    }

    func next(devMode: Bool) -> PetId {
        let pool: [PetId] = devMode ? PetId.allCases : [.prism, .gemini, .ferro, .mobius]
        guard let idx = pool.firstIndex(of: self) else { return .prism }
        return pool[(idx + 1) % pool.count]
    }
}

enum AgentState: String, CaseIterable {
    case idle, thinking, streaming, attention, celebrate, error, sleep

    var isPersistentBubble: Bool {
        self == .attention || self == .error || self == .celebrate
    }

    func defaultBubble(_ loc: PetLocale) -> String {
        switch (self, loc) {
        case (.idle, .zhHans):      return "随时待命"
        case (.idle, .zhHant):      return "隨時待命"
        case (.idle, .en):          return "Standing by"
        case (.thinking, .zhHans):  return "正在思考…"
        case (.thinking, .zhHant):  return "正在思考…"
        case (.thinking, .en):      return "Thinking…"
        case (.streaming, .zhHans): return "高速输出中"
        case (.streaming, .zhHant): return "高速輸出中"
        case (.streaming, .en):     return "Streaming…"
        case (.attention, .zhHans): return "等你确认一下~"
        case (.attention, .zhHant): return "等你確認一下~"
        case (.attention, .en):     return "Needs your input"
        case (.celebrate, .zhHans): return "任务已完成！"
        case (.celebrate, .zhHant): return "任務已完成！"
        case (.celebrate, .en):     return "Task complete!"
        case (.error, .zhHans):     return "工具执行报错"
        case (.error, .zhHant):     return "工具執行錯誤"
        case (.error, .en):         return "Tool error"
        case (.sleep, .zhHans):     return "低功耗休眠中"
        case (.sleep, .zhHant):     return "低功耗休眠中"
        case (.sleep, .en):         return "Sleeping"
        }
    }

    var defaultBubble: String { defaultBubble(.zhHans) }

    var next: AgentState {
        switch self {
        case .idle: return .thinking
        case .thinking: return .streaming
        case .streaming: return .attention
        case .attention: return .celebrate
        case .celebrate: return .error
        case .error: return .sleep
        case .sleep: return .idle
        }
    }
}

enum PowerTier: String {
    case battery, ac
}

enum AnglePreset {
    case paws, gemini
}

enum BubbleTone: Equatable {
    case normal, attention, celebrate, error
}

struct BubbleSpec: Equatable {
    var text: String
    var tone: BubbleTone
    var dark: Bool
}

enum OrbiterPhase {
    case inactive
    case spawning
    case orbiting
    case returning
}

struct OrbiterSlot {
    var phase: OrbiterPhase = .inactive
    var t: Float = 0                 // 0..1 progress for launch / deorbit
    var delay: Float = 0             // subtle stagger delay when multiple launch/deorbit together
    var splitKicked: Bool = false    // whether launch recoil was applied to host body
    var angle: Float = 0             // continuous clockwise phase integrator (rad)
    var baseSpeed: Float = 1.32      // individual clockwise base angular velocity (rad/s)
    var speedDriftFreq: Float = 0.55 // gentle per-orbiter breathing speed modulation frequency
    var speedDriftPhase: Float = 0   // random phase so each star accelerates/coasts independently
    var orbitR: Float = 0.64         // randomized radius around comfortable base (~0.56..0.75)
    var tilt: Float = 0.24           // pitch tilt (~9°..23° for layered 3D perspective)
    var roll: Float = 0.16           // roll angle (±8°..±22° gentle crossing lanes)
    var sizeScale: Float = 1.0       // subtle organic variation per mini star
    var curRScale: Float = 0.0       // current normalized radius scale (0..1) for seamless transitions
    var retStartRScale: Float = 1.0  // radius scale captured when deorbit begins
    var lastVx: Float = 0            // last projected velocity for impact bounce direction
    var lastVy: Float = 0
}

struct OrbiterState {
    var x: Float
    var y: Float
    var vx: Float
    var vy: Float
    var size: Float
    var alpha: Float
    var color: SIMD3<Float>
    var front: Bool
}

let SUBAGENT_COLORS: [SIMD3<Float>] = [
    SIMD3(0.192, 0.525, 1.000),
    SIMD3(0.000, 0.725, 0.361),
    SIMD3(0.984, 0.737, 0.016),
    SIMD3(0.988, 0.255, 0.239),
    SIMD3(0.455, 0.655, 1.000),
    SIMD3(0.176, 0.831, 0.749),
    SIMD3(1.000, 0.620, 0.173),
    SIMD3(1.000, 0.369, 0.494),
    SIMD3(0.204, 0.827, 0.600),
    SIMD3(0.376, 0.647, 0.980),
]

private func wrapAngle(_ a: Float) -> Float {
    let twoPi = Float.pi * 2
    var r = a.truncatingRemainder(dividingBy: twoPi)
    if r > Float.pi { r -= twoPi }
    if r < -Float.pi { r += twoPi }
    return r
}

private func smoothDampAngle(pos: inout Float, vel: inout Float, target: Float, omega: Float, dt: Float) {
    let err = pos - target
    let e = exp(-omega * dt)
    let c = vel + omega * err
    pos = target + (err + c * dt) * e
    vel = (vel - c * omega * dt) * e
    if abs(pos - target) < 0.0005 && abs(vel) < 0.001 {
        pos = target
        vel = 0
    }
}

/// Critically damped 2nd-order S-curve scalar transition (C1 smooth acceleration + natural coast-down, zero overshoot)
private func smoothDampScalar(val: inout Float, vel: inout Float, target: Float, omegaUp: Float, omegaDown: Float, dt: Float) {
    let omega: Float = (target >= val) ? omegaUp : omegaDown
    let err = val - target
    let e = exp(-omega * dt)
    let c = vel + omega * err
    val = target + (err + c * dt) * e
    vel = (vel - c * omega * dt) * e
    if abs(val - target) < 0.0003 && abs(vel) < 0.0008 {
        val = target
        vel = 0
    }
}

/// Underdamped 2nd-order spring integrator for bouncy glazed-gummy motion
private func stepSpring(pos: inout Float, vel: inout Float, target: Float, omega: Float, zeta: Float, dt: Float) {
    let disp = pos - target
    let acc = -omega * omega * disp - 2.0 * zeta * omega * vel
    vel += acc * dt
    pos += vel * dt
    if abs(pos - target) < 0.0004 && abs(vel) < 0.0008 {
        pos = target
        vel = 0
    }
}

final class PetAppState {
    var pet: PetId = .prism
    var renderedPet: PetId = .prism
    var devMode: Bool = false
    var switchActive: Bool = false
    var switchT: Float = 1.0
    var switchSwapped: Bool = true
    var locale: PetLocale = PetLocale.detectSystem()
    var state: AgentState = .idle
    var powerTier: PowerTier = .battery
    var powerManual: Bool = false
    var dark: Bool = false
    var tokPerSec: Float = 64
    var smoothTokPerSec: Float = 64
    var subagents: Int = 0
    var orbiterSlots: [OrbiterSlot] = Array(repeating: OrbiterSlot(), count: 10)
    var orbiterSpeedMult: Float = 1.0
    var orbiterSpeedAcc: Float = 0.0
    var orbiterSpawnSeq: UInt32 = 1
    var growthStage: Float = 1
    var anglePreset: AnglePreset = .paws
    var geminiView: Bool = false
    var autoOrbit: Bool = false
    var targetRotX: Float = -1.16
    var targetRotY: Float = 0.44
    var rotX: Float = -1.16
    var rotY: Float = 0.44
    var draggingOrbit: Bool = false
    var time: Float = 0
    var stateChangedAt: Float = 0
    var patTime: Float = -10
    var patCounter: Int = 0
    var tempBubble: (String, Float)? = nil
    var customPersistentBubble: String? = nil
    var displayHz: Int = 60
    /// 0.0 = Full 3D (AC power), 1.0 = Flat 2D Pixel Art (Battery low-power)
    var pixelMorph: Float = 0.0
    var morphDir: Float = 1.0

    // Continuous motion integrators & damped trackers (eliminates jumps on tok/s or state changes)
    var animBob: Float = 0
    var animTintMix: Float = 0
    var prismSpinY: Float = 0
    var prismSpinVelY: Float = 0
    var prismSpinAccY: Float = 0
    var prismOffRx: Float = 0
    var prismOffRz: Float = 0
    var prismTx: Float = 0
    var prismTyExtra: Float = 0
    var prismFlowPhase: Float = 0
    var prismFlowRate: Float = 0.25
    var prismFlowAcc: Float = 0
    var prismGlow: Float = 0.25
    var celebrateStartY: Float = 0
    var celebrateDeltaY: Float = Float.pi * 2
    var celebrateStartVelY: Float = 0
    var ferroPhase: Float = 0
    var ferroSpeed: Float = 0.42
    var ferroSpeedAcc: Float = 0
    var ferroSpinY: Float = 0
    var ferroSpinVelY: Float = 0
    var ferroSpinAccY: Float = 0
    var ferroAmp: Float = 0.036
    var ferroAmpVel: Float = 0
    var ferroSplit: Float = 0
    var ferroSplitVel: Float = 0
    var mobiusSpinY: Float = 0
    var mobiusRotRate: Float = 0.24
    var mobiusRotAcc: Float = 0
    var mobiusRz: Float = 0
    var mobiusPulsePhase: Float = 0
    var mobiusPulseRate: Float = 0.85
    var mobiusPulseAcc: Float = 0
    var mobiusPulseBoost: Float = 0.18
    var mobiusAttention: Float = 0

    // Shared glazed-gummy mouse physics (cursor gaze + poke wiggle + drag inertia whip)
    var gazeTargetX: Float = 0
    var gazeTargetY: Float = 0
    var gazeX: Float = 0
    var gazeY: Float = 0
    var gazeVelX: Float = 0
    var gazeVelY: Float = 0

    var wiggleX: Float = 0
    var wiggleY: Float = 0
    var wiggleVelX: Float = 0
    var wiggleVelY: Float = 0

    var whipX: Float = 0
    var whipY: Float = 0
    var whipVelX: Float = 0
    var whipVelY: Float = 0

    // Pet #4: Gemini glazed-gummy spark state
    var geminiFlowTime: Float = 0
    var geminiFlowRate: Float = 0.85
    var geminiFlowAcc: Float = 0
    var geminiThinkPhase: Float = 0
    var geminiThinkAmp: Float = 0
    var geminiThinkAmpVel: Float = 0
    var geminiSpinZ: Float = 0
    var geminiSpinVelZ: Float = 0
    var geminiCwAngle: Float = 0
    var geminiCwVel: Float = 0
    var geminiCwAcc: Float = 0
    var geminiCwStopTarget: Float = 0
    var geminiCwStopping: Bool = false
    var geminiCelebrateSpinY: Float = 0
    var geminiCelebrateVelY: Float = 0

    func syncPixelMorphImmediate() {
        pixelMorph = (powerTier == .battery) ? 1.0 : 0.0
    }

    var easedPixelMorph: Float {
        let m = max(0, min(1, pixelMorph))
        return m * m * (3 - 2 * m)
    }

    var isMorphing: Bool {
        let target: Float = (powerTier == .battery) ? 1.0 : 0.0
        return abs(pixelMorph - target) > 0.001
    }

    func switchToPet(_ next: PetId, immediate: Bool = false) {
        if immediate {
            pet = next
            renderedPet = next
            switchActive = false
            switchT = 1.0
            switchSwapped = true
            return
        }
        if next == pet && !switchActive { return }
        pet = next
        if !switchActive {
            switchActive = true
            switchT = 0.0
            switchSwapped = false
        } else if !switchSwapped {
            // Still collapsing into orb: simply retarget upcoming release seamlessly
        } else {
            // Already expanding new pet: mirror smoothly back into collapse phase
            switchT = max(0.16, min(0.42, 0.90 - switchT))
            switchSwapped = false
        }
    }

    /// Computes seamless mutually-exclusive 3-stage morph-to-orb & bloom-from-orb visuals.
    /// Zero dual-mesh depth fighting: Phase 1 morphs old pet into an exact R_ndc=0.245 sphere,
    /// Phase 2 holds a single crisp glazed-gummy orb beat, Phase 3 morphs new pet directly OUT of that same sphere.
    func petSwitchVisuals() -> (showOrbOnly: Bool, ballAmt: Float, petScale: Float, orbScale: Float) {
        guard switchActive else { return (false, 0.0, 1.0, 0.0) }
        let t = max(0.0, min(1.0, switchT))

        // Phase 1 (0.00 .. 0.42): Old pet organically sphericalizes & contracts into compact orb (R_ndc = 0.245)
        if t < 0.42 {
            let u = t / 0.42
            // Smooth sphericalization of geometry & palette into compact sphere
            let s = u * u * (3.0 - 2.0 * u)
            // Subtle anticipatory inhale at very start, then settles cleanly at 1.0 (sphere radius controlled by ball_r)
            let preScale: Float = (u < 0.22) ? (1.0 + 0.04 * sin((u / 0.22) * Float.pi)) : 1.0
            return (false, s, preScale, 0.0)
        }

        // Phase 2 (0.42 .. 0.54): Single pure glazed-gummy sphere beat (gentle gather & spring charge)
        if t < 0.54 {
            let p = (t - 0.42) / 0.12
            // Base scale 0.472 matches R_ndc = 0.245 exactly; dips to 0.43 then charges up to 0.49
            let pulse = -0.042 * sin(p * Float.pi) + 0.018 * p
            return (true, 1.0, 0.0, 0.472 + pulse)
        }

        // Phase 3 (0.54 .. 1.00): New pet blooms directly OUT of that exact sphere (ballAmt 1 -> 0) with Q-bounce!
        let v = (t - 0.54) / 0.46
        // Smooth deceleration from sphere (1.0) into full pet silhouette (0.0)
        let ballAmt = pow(1.0 - v, 2.2)
        // Elastic bloom overshoot right as limbs/star-tips emerge (peaks at ~1.075 then settles cleanly to 1.0)
        let bloom: Float
        if v < 0.18 {
            bloom = 1.0 + 0.04 * (1.0 - v / 0.18) // matches orb's 0.49 charged radius seamlessly at v=0
        } else {
            let b = (v - 0.18) / 0.82
            bloom = 1.0 + 0.085 * sin(b * Float.pi) * exp(-b * 1.9)
        }
        return (false, ballAmt, bloom, 0.0)
    }

    func setAnglePreset(_ preset: AnglePreset) {
        anglePreset = preset
        autoOrbit = false
        switch preset {
        case .paws:
            targetRotX = -1.16
            targetRotY = 0.44
        case .gemini:
            targetRotX = 0
            targetRotY = 0
        }
    }

    func setState(_ next: AgentState, customBubble: String? = nil) {
        let sameState = (next == state)
        if sameState {
            // Idempotent update: never reset animation timers when the state itself did not change
            if next.isPersistentBubble {
                customPersistentBubble = customBubble
                tempBubble = nil
            } else if let customBubble, !customBubble.isEmpty {
                showTempBubble(customBubble, duration: 2.0)
            }
            return
        }

        let prevState = state
        state = next
        stateChangedAt = time

        // Ensure Prism settles into the canonical 3/4 four-paw arch angle on celebrate & waiting states (AC only, outside standalone Gemini view)
        if next == .celebrate || next == .idle || next == .attention {
            if !draggingOrbit && !geminiView && pet == .prism && powerTier != .battery {
                setAnglePreset(.paws)
            }
        }

        // Preserve angular continuity across state transitions (wrap multiples of 2π invisibly)
        if next == .celebrate {
            let rem = wrapAngle(prismSpinY)
            prismSpinY = rem
            celebrateStartY = rem
            let targetY: Float = (rem <= 0) ? (Float.pi * 2) : (Float.pi * 4)
            celebrateDeltaY = targetY - rem
            celebrateStartVelY = max(0, prismSpinVelY)
        } else if next != .thinking && next != .streaming {
            prismSpinY = wrapAngle(prismSpinY)
            if prevState == .celebrate {
                prismSpinVelY = 0
            }
        }

        if next.isPersistentBubble {
            customPersistentBubble = customBubble
            tempBubble = nil
        } else {
            customPersistentBubble = nil
            // Show bubble on first entry into thinking/streaming, but stay quiet when switching between thinking <-> streaming
            let wasWork = (prevState == .thinking || prevState == .streaming)
            let isWork = (next == .thinking || next == .streaming)
            let hasExplicitBubble = (customBubble != nil && !(customBubble?.isEmpty ?? true))
            if !(wasWork && isWork && !hasExplicitBubble) {
                showTempBubble(customBubble ?? next.defaultBubble(locale), duration: 2.0)
            }
        }
    }

    func showTempBubble(_ text: String, duration: Float = 1.8) {
        tempBubble = (text, time + duration)
    }

    func sizeLabel(_ idx: Int) -> String {
        switch (idx, locale) {
        case (0, .zhHans), (0, .zhHant): return "小尺寸"
        case (0, .en):                   return "Small"
        case (2, .zhHans), (2, .zhHant): return "大尺寸"
        case (2, .en):                   return "Large"
        case (_, .zhHans):               return "标准尺寸"
        case (_, .zhHant):               return "標準尺寸"
        case (_, .en):                   return "Standard"
        }
    }

    func angleBubble(_ preset: AnglePreset) -> String {
        switch (preset, locale) {
        case (.gemini, .zhHans), (.gemini, .zhHant): return "Gemini 四角星"
        case (.gemini, .en):                         return "Gemini Star"
        case (.paws, .zhHans):                       return "侧视角"
        case (.paws, .zhHant):                       return "側視角"
        case (.paws, .en):                           return "Side View"
        }
    }

    func powerBubble(auto: Bool) -> String {
        let isAc = (powerTier == .ac)
        switch (auto, isAc, locale) {
        case (true, true, .zhHans):   return "跟随系统 · 3D光影"
        case (true, true, .zhHant):   return "跟隨系統 · 3D光影"
        case (true, true, .en):       return "System · 3D"
        case (true, false, .zhHans):  return "跟随系统 · 像素2D"
        case (true, false, .zhHant):  return "跟隨系統 · 像素2D"
        case (true, false, .en):      return "System · 2D Pixel"
        case (false, true, .zhHans):  return "⚡3D 光影模式"
        case (false, true, .zhHant):  return "⚡3D 光影模式"
        case (false, true, .en):      return "⚡3D Graphics"
        case (false, false, .zhHans): return "🔋2D 像素省电"
        case (false, false, .zhHant): return "🔋2D 像素省電"
        case (false, false, .en):     return "🔋2D Pixel Saver"
        }
    }

    func powerHintBubble() -> String {
        let isAc = (powerTier == .ac)
        switch (isAc, locale) {
        case (true, .zhHans):  return "⚡外接·3D光影"
        case (true, .zhHant):  return "⚡外接·3D光影"
        case (true, .en):      return "⚡AC · 3D"
        case (false, .zhHans): return "🔋离电·像素2D"
        case (false, .zhHant): return "🔋電池·像素2D"
        case (false, .en):     return "🔋Battery · 2D"
        }
    }

    func updateCursorGaze(nx: Float, ny: Float, active: Bool) {
        if active && !draggingOrbit {
            gazeTargetX = max(-1.0, min(1.0, nx))
            gazeTargetY = max(-1.0, min(1.0, ny))
        } else {
            gazeTargetX = 0
            gazeTargetY = 0
        }
    }

    func injectDragImpulse(dx: Float, dy: Float) {
        let ix = max(-0.85, min(0.85, -dx * 0.014))
        let iy = max(-0.85, min(0.85, -dy * 0.014))
        whipVelX = max(-4.2, min(4.2, whipVelX + ix * 9.0))
        whipVelY = max(-4.2, min(4.2, whipVelY + iy * 9.0))
    }

    func triggerPat(nx: Float = 0, ny: Float = 0, showBubble: Bool = true) {
        patTime = time
        patCounter += 1
        let dirX: Float = abs(nx) > 0.06 ? nx : ((patCounter % 2 == 0) ? 0.55 : -0.55)
        let dirY: Float = abs(ny) > 0.06 ? ny : 0.45
        wiggleVelX += max(-3.8, min(3.8, dirX * 4.6))
        wiggleVelY += max(-3.8, min(3.8, dirY * 4.6))
        whipVelY += 1.6
        guard showBubble else { return }
        let lines: [String]
        switch (pet, locale) {
        case (.prism, .zhHans):  lines = ["四爪稳稳悬停 ✓", "Q弹糖霜果冻！", "双击回到会话"]
        case (.prism, .zhHant):  lines = ["四爪穩穩懸停 ✓", "Q彈糖霜果凍！", "雙擊回到對話"]
        case (.prism, .en):      lines = ["Hovering steady ✓", "Bouncy gummy!", "Double-click to open"]
        case (.ferro, .zhHans):  lines = ["流光共振中 ✨", "液态Q弹回弹！", "波纹同步完成"]
        case (.ferro, .zhHant):  lines = ["流光共振中 ✨", "液態Q彈回彈！", "波紋同步完成"]
        case (.ferro, .en):      lines = ["Aurora resonating ✨", "Bouncy gummy orb!", "Ripples synced"]
        case (.mobius, .zhHans): lines = ["拓扑零损耗", "引力核已充能", "果冻轨道畅通"]
        case (.mobius, .zhHant): lines = ["拓撲零損耗", "引力核已充能", "果凍軌道暢通"]
        case (.mobius, .en):     lines = ["Zero-loss loop", "Core charged", "Pulse orbit clear"]
        case (.gemini, .zhHans):     lines = ["双子星芒Q弹 ✨", "戳我一下会晃哦~", "双击直达状态会话"]
        case (.gemini, .zhHant):     lines = ["雙子星芒Q彈 ✨", "戳我一下會晃喔~", "雙擊直達狀態對話"]
        case (.gemini, .en):         lines = ["Squishy Gemini Spark ✨", "Boing! Feels soft~", "Double-click to jump"]
        case (.geminiChan, .zhHans): lines = ["星芒充能中~ ✦", "呜哇~ 别揉双马尾啦", "你的想法超棒的！"]
        case (.geminiChan, .zhHant): lines = ["星芒充能中~ ✦", "嗚哇~ 別揉雙馬尾啦", "你的想法超棒的！"]
        case (.geminiChan, .en):     lines = ["Starlight charged~ ✦", "Hey~ mind the twin-tails!", "Great idea!"]
        case (.nekoChan, .zhHans):   lines = ["呼噜呼噜~ 🐾", "小鱼干准备好了吗？", "再摸一下耳朵~"]
        case (.nekoChan, .zhHant):   lines = ["呼嚕呼嚕~ 🐾", "小魚乾準備好了嗎？", "再摸一下耳朵~"]
        case (.nekoChan, .en):       lines = ["Purr purr~ 🐾", "Got any fish treats?", "Scratch my ears more~"]
        case (.shibaChan, .zhHans):  lines = ["汪！开心摇尾巴~", "肉垫软乎乎的！", "团子随时待命 🐕"]
        case (.shibaChan, .zhHant):  lines = ["汪！開心搖尾巴~", "肉墊軟乎乎的！", "糰子隨時待命 🐕"]
        case (.shibaChan, .en):      lines = ["Woof! Wagging happily~", "Squishy paw pads!", "Shiba ready to go 🐕"]
        case (.ghostChan, .zhHans):  lines = ["飘呀飘~ 👻", "灯笼亮着陪你呢", "皇冠要掉啦~"]
        case (.ghostChan, .zhHant):  lines = ["飄呀飄~ 👻", "燈籠亮著陪你呢", "皇冠要掉啦~"]
        case (.ghostChan, .en):      lines = ["Floating by~ 👻", "Lantern lit for you", "Whoa, my crown!"]
        }
        showTempBubble(lines[patCounter % lines.count], duration: 1.8)
    }

    func activeBubble() -> BubbleSpec? {
        if let (text, exp) = tempBubble, time < exp {
            return BubbleSpec(text: text, tone: .normal, dark: dark)
        }
        if state.isPersistentBubble {
            let text = customPersistentBubble ?? state.defaultBubble(locale)
            let tone: BubbleTone = (state == .attention) ? .attention
                : (state == .celebrate) ? .celebrate : .error
            return BubbleSpec(text: text, tone: tone, dark: dark)
        }
        return nil
    }

    func stateTint() -> (SIMD3<Float>, Float) {
        if animTintMix > 0.002 {
            return (SIMD3(1.0, 0.26, 0.24), animTintMix)
        }
        return (SIMD3(1, 1, 1), 0)
    }

    func canZeroDrawSleep() -> Bool {
        if isMorphing || switchActive { return false }
        if pet == .prism {
            let celebrateSettled = (state == .celebrate && (time - stateChangedAt) > 2.3)
            let idleCanSleep = (state == .idle && powerTier == .battery)
            if !idleCanSleep && state != .sleep && !celebrateSettled { return false }
            if abs(wrapAngle(prismSpinY)) > 0.015 || abs(prismSpinVelY) > 0.02 { return false }
            if abs(prismOffRx) > 0.015 || abs(prismOffRz) > 0.015 || abs(prismTx) > 0.01 { return false }
        } else if state != .sleep {
            return false
        } else if pet == .ferro {
            if abs(ferroSpinVelY) > 0.015 || abs(ferroAmpVel) > 0.008 { return false }
        } else if pet == .gemini {
            if abs(geminiCwVel) > 0.015 || abs(wrapAngle(geminiCwAngle)) > 0.015 || geminiCwStopping { return false }
        }
        if draggingOrbit || autoOrbit { return false }
        if hasActiveOrbiters { return false }
        if time - patTime < 0.9 { return false }
        if let (_, exp) = tempBubble, time < exp { return false }
        if abs(targetRotX - rotX) > 0.012 || abs(targetRotY - rotY) > 0.012 { return false }
        if abs(gazeX - gazeTargetX) > 0.005 || abs(gazeY - gazeTargetY) > 0.005 { return false }
        if abs(gazeX) > 0.005 || abs(gazeY) > 0.005 { return false }
        if abs(wiggleX) > 0.003 || abs(wiggleY) > 0.003 || abs(wiggleVelX) > 0.005 || abs(wiggleVelY) > 0.005 { return false }
        if abs(whipX) > 0.003 || abs(whipY) > 0.003 || abs(whipVelX) > 0.005 || abs(whipVelY) > 0.005 { return false }
        return true
    }

    func step(_ dt: Float) {
        time += dt
        if let (_, exp) = tempBubble, time >= exp {
            tempBubble = nil
        }
        let targetMorph: Float = (powerTier == .battery) ? 1.0 : 0.0
        if pixelMorph != targetMorph {
            let rate: Float = 1.0 / 0.72
            if pixelMorph < targetMorph {
                morphDir = 1.0
                pixelMorph = min(targetMorph, pixelMorph + dt * rate)
            } else {
                morphDir = -1.0
                pixelMorph = max(targetMorph, pixelMorph - dt * rate)
            }
        }
        if switchActive {
            switchT += dt / 0.56
            if !switchSwapped && switchT >= 0.48 {
                renderedPet = pet
                switchSwapped = true
            }
            // Apply subtle springy jelly bloom kick right when Phase 3 expansion starts
            if switchSwapped && switchT >= 0.54 && (switchT - dt / 0.56) < 0.54 {
                wiggleVelY = max(-3.2, min(3.2, wiggleVelY + 1.35))
                whipVelY = max(-2.6, min(2.6, whipVelY + 0.75))
            }
            if switchT >= 1.0 {
                switchT = 1.0
                switchActive = false
                renderedPet = pet
            }
        }
        if autoOrbit && !draggingOrbit {
            let phase = time * 0.78
            targetRotX = -Float.pi * 0.25 - Float.pi * 0.25 * cos(phase)
            targetRotY = (time * 0.55).truncatingRemainder(dividingBy: Float.pi * 2)
        }
        if !draggingOrbit {
            let k = 1 - exp(-dt * 10.5)
            rotX += (targetRotX - rotX) * k
            rotY += (targetRotY - rotY) * k
            if abs(targetRotX - rotX) <= 0.012 { rotX = targetRotX }
            if abs(targetRotY - rotY) <= 0.012 { rotY = targetRotY }
        }

        // Smooth rates and continuous motion integration (zero snaps across tok/s & state changes)
        let kTok = 1 - exp(-dt * 2.5)
        smoothTokPerSec += (tokPerSec - smoothTokPerSec) * kTok
        let kPose = 1 - exp(-dt * 6.5)
        let kGlow = 1 - exp(-dt * 4.5)

        let staticPose = (pet == .prism) && (
            (state == .idle && powerTier == .battery) ||
            state == .sleep ||
            (state == .celebrate && (time - stateChangedAt) > 1.8)
        )

        let targetBob: Float = staticPose ? 0 : (
            state == .sleep ? sin(time * 1.1) * 0.025 :
            state == .idle ? sin(time * 1.15) * 0.022 :
            state == .attention ? abs(sin(time * 4.5)) * 0.12 :
            sin(time * 2.1) * 0.05
        )
        animBob += (targetBob - animBob) * kPose

        let targetTintMix: Float = (state == .error) ? (0.32 + 0.14 * sin(time * 10)) : 0
        animTintMix += (targetTintMix - animTintMix) * kGlow

        // 1. Prism continuous motion
        let prismSpeedF: Float = (state == .streaming) ? (smoothTokPerSec / 45.0) : 1.0
        var targetOffRx: Float = 0
        var targetOffRz: Float = 0
        var targetTx: Float = 0
        let targetTyExtra: Float = (state == .sleep && !staticPose) ? -0.08 : 0

        if !draggingOrbit && !autoOrbit {
            switch state {
            case .thinking:
                let targetVel: Float = 0.85
                smoothDampScalar(val: &prismSpinVelY, vel: &prismSpinAccY, target: targetVel, omegaUp: 4.0, omegaDown: 2.2, dt: dt)
                prismSpinY += prismSpinVelY * dt
                targetOffRx = sin(time * 1.1) * 0.24
            case .streaming:
                let targetVel: Float = 2.6 + prismSpeedF * 1.15
                smoothDampScalar(val: &prismSpinVelY, vel: &prismSpinAccY, target: targetVel, omegaUp: 4.2, omegaDown: 2.2, dt: dt)
                prismSpinY += prismSpinVelY * dt
                targetOffRz = sin(time * 3.8) * 0.08
            case .celebrate:
                let dur: Float = 1.45
                let cAge = max(0, time - stateChangedAt)
                if cAge < dur {
                    let u = cAge / dur
                    let s0 = min(celebrateStartVelY * dur, celebrateDeltaY * 2.2)
                    let u2 = u * u
                    let u3 = u2 * u
                    let prog = (u3 - 2 * u2 + u) * s0 + (-2 * u3 + 3 * u2) * celebrateDeltaY
                    let deriv = ((3 * u2 - 4 * u + 1) * s0 + (-6 * u2 + 6 * u) * celebrateDeltaY) / dur
                    prismSpinY = celebrateStartY + prog
                    prismSpinVelY = deriv
                    // Gentle cheerful upward nod without flipping away from four-paw arch
                    targetOffRx = sin(u * Float.pi) * 0.26
                } else {
                    prismSpinY = 0
                    prismSpinVelY = 0
                    targetOffRx = 0
                }
            case .idle:
                let targetSpin: Float = staticPose ? 0 : (sin(time * 0.55) * 0.11)
                smoothDampAngle(pos: &prismSpinY, vel: &prismSpinVelY, target: targetSpin, omega: 6.5, dt: dt)
                targetOffRx = staticPose ? 0 : (cos(time * 0.42) * 0.022)
            case .error:
                smoothDampAngle(pos: &prismSpinY, vel: &prismSpinVelY, target: 0, omega: 7.5, dt: dt)
                let ph = (time - stateChangedAt).truncatingRemainder(dividingBy: 2.4)
                targetTx = sin(time * 32) * 0.07 * exp(-abs(ph) * 2.4)
            case .sleep:
                smoothDampAngle(pos: &prismSpinY, vel: &prismSpinVelY, target: 0, omega: 5.5, dt: dt)
                targetOffRx = 0.08
            case .attention:
                smoothDampAngle(pos: &prismSpinY, vel: &prismSpinVelY, target: 0, omega: 7.0, dt: dt)
            }
        } else {
            prismSpinY = wrapAngle(prismSpinY)
            prismSpinVelY = 0
            prismSpinAccY = 0
        }

        prismOffRx += (targetOffRx - prismOffRx) * kPose
        prismOffRz += (targetOffRz - prismOffRz) * kPose
        prismTx += (targetTx - prismTx) * (1 - exp(-dt * 18.0))
        prismTyExtra += (targetTyExtra - prismTyExtra) * kPose

        let targetFlowRate: Float = staticPose ? 0 : (
            state == .streaming ? (2.4 * prismSpeedF) :
            state == .thinking ? 1.2 :
            state == .idle ? 0.25 : 0.45
        )
        smoothDampScalar(val: &prismFlowRate, vel: &prismFlowAcc, target: targetFlowRate, omegaUp: 4.0, omegaDown: 2.1, dt: dt)
        prismFlowPhase += prismFlowRate * dt

        let targetGlow: Float = state == .streaming ? 0.9 : state == .celebrate ? 1.2 : state == .sleep ? -0.25 : 0.25
        prismGlow += (targetGlow - prismGlow) * kGlow

        // 2. Ferro continuous phase, spin & surging deformation with asymmetric S-curve transitions
        let targetFerroSpeed: Float = state == .streaming ? (0.98 + smoothTokPerSec / 42.0) :
            state == .thinking ? 1.35 : state == .sleep ? 0.35 : state == .idle ? 0.42 : 0.85
        let targetFerroSpinY: Float = (state == .streaming && !draggingOrbit && !autoOrbit)
            ? (0.42 + min(0.45, smoothTokPerSec / 160.0)) : 0.0
        let targetFerroAmp: Float = state == .streaming ? min(0.112, 0.104 + max(0, smoothTokPerSec - 60.0) * 0.00012) :
            state == .thinking ? 0.08 :
            state == .error ? 0.105 : state == .sleep ? 0.02 : state == .idle ? 0.036 : 0.05
        let targetFerroSplit: Float = state == .attention ? 1.0 : state == .streaming ? 0.45 : 0.0
        smoothDampScalar(val: &ferroSpeed, vel: &ferroSpeedAcc, target: targetFerroSpeed, omegaUp: 4.0, omegaDown: 2.0, dt: dt)
        ferroPhase += ferroSpeed * dt
        smoothDampScalar(val: &ferroSpinVelY, vel: &ferroSpinAccY, target: targetFerroSpinY, omegaUp: 3.8, omegaDown: 1.9, dt: dt)
        ferroSpinY += ferroSpinVelY * dt
        smoothDampScalar(val: &ferroAmp, vel: &ferroAmpVel, target: targetFerroAmp, omegaUp: 3.6, omegaDown: 1.9, dt: dt)
        smoothDampScalar(val: &ferroSplit, vel: &ferroSplitVel, target: targetFerroSplit, omegaUp: 4.0, omegaDown: 2.2, dt: dt)

        // 3. Mobius continuous rotation & pulse with S-curve transitions
        let mobSpeedF: Float = (state == .streaming) ? (smoothTokPerSec / 40.0) : 1.0
        let targetMobRot: Float = state == .sleep ? 0.14 : state == .idle ? 0.24 : (0.55 * mobSpeedF)
        smoothDampScalar(val: &mobiusRotRate, vel: &mobiusRotAcc, target: targetMobRot, omegaUp: 4.0, omegaDown: 2.1, dt: dt)
        mobiusSpinY += mobiusRotRate * dt
        var targetMobRz: Float = (state == .idle) ? (sin(time * 0.42) * 0.09) : (sin(time * 0.7) * 0.14)
        if state == .error {
            let ph = (time - stateChangedAt).truncatingRemainder(dividingBy: 2.4)
            targetMobRz += sin(time * 30) * 0.15 * exp(-abs(ph) * 2.4)
        }
        mobiusRz += (targetMobRz - mobiusRz) * kPose
        let targetMobPulseRate: Float = state == .streaming ? (3.0 + mobSpeedF * 2.8) :
            state == .thinking ? 3.6 : state == .idle ? 0.85 : 1.5
        smoothDampScalar(val: &mobiusPulseRate, vel: &mobiusPulseAcc, target: targetMobPulseRate, omegaUp: 4.0, omegaDown: 2.1, dt: dt)
        mobiusPulsePhase += mobiusPulseRate * dt
        let targetMobBoost: Float = state == .streaming ? 1.0 : state == .celebrate ? 1.2 : state == .thinking ? 0.65 : 0.18
        mobiusPulseBoost += (targetMobBoost - mobiusPulseBoost) * kGlow
        let targetMobAttn: Float = (state == .attention) ? 0.24 : 0.0
        mobiusAttention += (targetMobAttn - mobiusAttention) * kGlow

        // 4. Shared glazed-gummy mouse & drag spring physics
        stepSpring(pos: &gazeX, vel: &gazeVelX, target: gazeTargetX, omega: 8.5, zeta: 0.78, dt: dt)
        stepSpring(pos: &gazeY, vel: &gazeVelY, target: gazeTargetY, omega: 8.5, zeta: 0.78, dt: dt)
        stepSpring(pos: &wiggleX, vel: &wiggleVelX, target: 0, omega: 15.5, zeta: 0.26, dt: dt)
        stepSpring(pos: &wiggleY, vel: &wiggleVelY, target: 0, omega: 15.5, zeta: 0.26, dt: dt)
        stepSpring(pos: &whipX, vel: &whipVelX, target: 0, omega: 13.5, zeta: 0.34, dt: dt)
        stepSpring(pos: &whipY, vel: &whipVelY, target: 0, omega: 13.5, zeta: 0.34, dt: dt)

        // 5. Gemini glazed-gummy spark continuous motion & thinking wave
        let gemSpeedF: Float = (state == .streaming) ? (1.0 + smoothTokPerSec / 55.0) : 1.0
        let targetGemFlow: Float = state == .sleep ? 0.22 :
            state == .idle ? 0.85 :
            state == .thinking ? 1.45 :
            state == .streaming ? (2.2 * gemSpeedF) :
            state == .celebrate ? 1.85 : 1.15
        smoothDampScalar(val: &geminiFlowRate, vel: &geminiFlowAcc, target: targetGemFlow, omegaUp: 4.0, omegaDown: 2.0, dt: dt)
        geminiFlowTime += geminiFlowRate * dt

        let targetThinkAmp: Float = state == .streaming ? 0.145 :
            state == .thinking ? 0.105 :
            state == .attention ? 0.085 :
            state == .celebrate ? 0.11 : 0.0
        smoothDampScalar(val: &geminiThinkAmp, vel: &geminiThinkAmpVel, target: targetThinkAmp, omegaUp: 4.5, omegaDown: 2.4, dt: dt)
        let thinkRate: Float = state == .streaming ? (4.8 + min(2.4, smoothTokPerSec / 65.0)) :
            state == .thinking ? 3.4 : 2.6
        geminiThinkPhase += thinkRate * dt

        // Clockwise spin driven by token speed: <60 tok/s (thinking / normal) = slow CW, >60 tok/s (streaming) = fast CW
        let twoPi = Float.pi * 2.0
        let geminiSpinActive = !draggingOrbit && (state == .thinking || state == .streaming)
        if geminiSpinActive {
            geminiCwStopping = false
            let isFastCw = (state == .streaming && tokPerSec > 60.0)
            let targetCwVel: Float = isFastCw
                ? (3.4 + min(1.8, max(0, smoothTokPerSec - 60.0) / 100.0))
                : 1.05
            smoothDampScalar(val: &geminiCwVel, vel: &geminiCwAcc, target: targetCwVel, omegaUp: 3.6, omegaDown: 1.8, dt: dt)
            geminiCwAngle += geminiCwVel * dt
            if geminiCwAngle >= twoPi {
                geminiCwAngle = geminiCwAngle.truncatingRemainder(dividingBy: twoPi)
            }
        } else if !draggingOrbit {
            if !geminiCwStopping && (abs(geminiCwAngle) > 0.001 || abs(geminiCwVel) > 0.001) {
                geminiCwStopping = true
                geminiCwAcc = 0
                var normA = geminiCwAngle.truncatingRemainder(dividingBy: twoPi)
                if normA < 0 { normA += twoPi }
                geminiCwAngle = normA
                if normA < 0.12 && geminiCwVel < 0.30 {
                    geminiCwStopTarget = 0
                } else {
                    let extraTurn: Float = (twoPi - normA < geminiCwVel * 0.28) ? twoPi : 0
                    geminiCwStopTarget = twoPi + extraTurn
                }
            }
            if geminiCwStopping {
                smoothDampAngle(pos: &geminiCwAngle, vel: &geminiCwVel, target: geminiCwStopTarget, omega: 3.2, dt: dt)
                if abs(geminiCwAngle - geminiCwStopTarget) < 0.001 && abs(geminiCwVel) < 0.002 {
                    geminiCwAngle = 0
                    geminiCwVel = 0
                    geminiCwAcc = 0
                    geminiCwStopTarget = 0
                    geminiCwStopping = false
                }
            }
        } else {
            geminiCwVel = 0
            geminiCwAcc = 0
            geminiCwStopping = false
        }

        let targetGemSpinZ: Float = geminiSpinActive ? 0.0 :
            state == .error ? (sin(time * 28.0) * 0.12 * exp(-abs((time - stateChangedAt).truncatingRemainder(dividingBy: 2.4)) * 2.4)) :
            (sin(time * 0.65) * 0.035)
        stepSpring(pos: &geminiSpinZ, vel: &geminiSpinVelZ, target: targetGemSpinZ, omega: 7.5, zeta: 0.68, dt: dt)

        if state == .celebrate {
            let cAge = max(0, time - stateChangedAt)
            if cAge < 1.35 {
                let u = cAge / 1.35
                let s = u * u * (3.0 - 2.0 * u)
                geminiCelebrateSpinY = s * Float.pi * 2.0
                geminiCelebrateVelY = 0
            } else {
                smoothDampAngle(pos: &geminiCelebrateSpinY, vel: &geminiCelebrateVelY, target: 0, omega: 7.0, dt: dt)
            }
        } else {
            smoothDampAngle(pos: &geminiCelebrateSpinY, vel: &geminiCelebrateVelY, target: 0, omega: 6.5, dt: dt)
        }

        // 6. Subagent jelly orbiters: split out from body, smooth state-linked speed, arc-fall back with body bounce
        stepOrbiters(dt)
    }

    var hasActiveOrbiters: Bool {
        if subagents > 0 { return true }
        for s in orbiterSlots where s.phase != .inactive { return true }
        return false
    }

    private func orbiterUnitRand(_ salt: UInt32) -> Float {
        // Fast deterministic-feeling hash mixed with spawn sequence & current time
        var h = salt &* 2654435761
        h ^= h >> 13
        h = h &* 1274126177
        h ^= h >> 16
        return Float(h & 0xFFFF) / 65535.0
    }

    private func orbiterInstSpeed(_ s: OrbiterSlot) -> Float {
        // Each orbiter breathes gently around its randomized base speed (±12%) so no two feel locked
        let drift: Float = 1.0 + 0.12 * sin(time * s.speedDriftFreq + s.speedDriftPhase)
        return s.baseSpeed * drift * orbiterSpeedMult
    }

    /// Unified 3D orbital-plane projection supporting radial climb/decay (dr) + angular velocity (dTheta)
    private func orbiterProject(
        _ s: OrbiterSlot,
        rScale: Float,
        drPerSec: Float,
        dThetaPerSec: Float
    ) -> (x: Float, y: Float, z: Float, vx: Float, vy: Float) {
        let r = s.orbitR * rScale
        let sa = sin(s.angle), ca = cos(s.angle)
        let st = sin(s.tilt), ct = cos(s.tilt)
        let sr = sin(s.roll), cr = cos(s.roll)

        let lx = ca * r
        let lz0 = sa * r
        let ly1 = lz0 * st
        let lz = lz0 * ct
        let x0 = lx * cr - ly1 * sr
        let y0 = lx * sr + ly1 * cr

        // Analytical velocity in tilted orbital plane: d/dt(r cosθ, r sinθ)
        let dlx = drPerSec * ca - r * sa * dThetaPerSec
        let dlz0 = drPerSec * sa + r * ca * dThetaPerSec
        let dly1 = dlz0 * st
        let vx0 = dlx * cr - dly1 * sr
        let vy0 = dlx * sr + dly1 * cr
        return (x0, -y0 + 0.02, lz, vx0, -vy0)
    }

    private func orbiter3DPos(_ s: OrbiterSlot, radiusScale: Float = 1.0) -> (x: Float, y: Float, z: Float, vx: Float, vy: Float) {
        return orbiterProject(s, rScale: radiusScale, drPerSec: 0, dThetaPerSec: orbiterInstSpeed(s))
    }

    private func applyOrbiterBodyImpulse(dirX: Float, dirY: Float, strength: Float, isAbsorb: Bool) {
        let len = max(0.001, hypot(dirX, dirY))
        let nx = dirX / len
        let ny = dirY / len
        // Bounce host gummy spring along impact / split direction, clamped so batch returns stay graceful
        let wGain: Float = isAbsorb ? (2.35 * strength) : (1.15 * strength)
        let hGain: Float = isAbsorb ? (1.55 * strength) : (0.75 * strength)
        wiggleVelX = max(-4.4, min(4.4, wiggleVelX + nx * wGain))
        wiggleVelY = max(-4.4, min(4.4, wiggleVelY + (ny - (isAbsorb ? 0.55 : 0.0)) * wGain))
        whipVelX = max(-3.6, min(3.6, whipVelX + nx * hGain))
        whipVelY = max(-3.6, min(3.6, whipVelY + (ny - (isAbsorb ? 0.72 : 0.0)) * hGain))
    }

    private func stepOrbiters(_ dt: Float) {
        let targetCount = min(10, max(0, subagents))
        let twoPi = Float.pi * 2.0

        // Smooth speed multiplier linked to pet state & streaming throughput
        let targetSpeedMult: Float
        switch state {
        case .streaming:
            targetSpeedMult = 1.48 + min(0.72, max(0, smoothTokPerSec - 60.0) / 140.0)
        case .thinking:
            targetSpeedMult = 1.22
        case .celebrate:
            targetSpeedMult = 1.55
        case .sleep:
            targetSpeedMult = 0.78
        default:
            targetSpeedMult = 0.96
        }
        smoothDampScalar(val: &orbiterSpeedMult, vel: &orbiterSpeedAcc, target: targetSpeedMult, omegaUp: 3.4, omegaDown: 1.9, dt: dt)

        // Count currently active (spawning or orbiting) slots
        var activeIdx: [Int] = []
        activeIdx.reserveCapacity(10)
        for i in 0..<orbiterSlots.count {
            if orbiterSlots[i].phase == .spawning || orbiterSlots[i].phase == .orbiting {
                activeIdx.append(i)
            }
        }

        // 1. Need more orbiters -> split new ones out from host body with subtle stagger
        if activeIdx.count < targetCount {
            var need = targetCount - activeIdx.count
            var staggerIdx = 0
            // Prefer inactive slots first, then recycle returning slots if needed
            let candidates = (0..<10).filter { orbiterSlots[$0].phase == .inactive }
                + (0..<10).filter { orbiterSlots[$0].phase == .returning }
            for idx in candidates {
                if need <= 0 { break }
                orbiterSpawnSeq &+= 1
                let seedBase = orbiterSpawnSeq &* 31 &+ UInt32(idx * 97) &+ UInt32(time * 1000)
                let r1 = orbiterUnitRand(seedBase &+ 1)
                let r2 = orbiterUnitRand(seedBase &+ 2)
                let r3 = orbiterUnitRand(seedBase &+ 3)
                let r4 = orbiterUnitRand(seedBase &+ 4)
                let r5 = orbiterUnitRand(seedBase &+ 5)
                let r6 = orbiterUnitRand(seedBase &+ 6)
                let r7 = orbiterUnitRand(seedBase &+ 7)

                var s = orbiterSlots[idx]
                s.phase = .spawning
                s.t = 0
                s.delay = Float(staggerIdx) * 0.06
                s.splitKicked = false
                // Distribute initial angle evenly around ring + gentle organic jitter
                let baseAng = (twoPi / Float(max(1, targetCount))) * Float(idx) + (r1 - 0.5) * 0.55 + time * 0.35
                s.angle = baseAng.truncatingRemainder(dividingBy: twoPi)
                // Comfortable base ~0.64 with randomized radius range [0.56, 0.75]
                s.orbitR = 0.56 + r2 * 0.19
                // Slightly wider 3D tilt (9°..23°) and roll (±8°..±22°) for airy planetary depth
                s.tilt = 0.16 + r3 * 0.24
                let rollSign: Float = ((idx &+ Int(orbiterSpawnSeq)) % 2 == 0) ? 1.0 : -1.0
                s.roll = rollSign * (0.14 + r4 * 0.24)
                // Per-orbiter randomized speed around base (~0.98..1.72 rad/s, slight inner-faster Kepler bias)
                let keplerBias: Float = (0.655 - s.orbitR) * 0.9
                s.baseSpeed = max(0.95, min(1.75, 1.32 + (r5 - 0.5) * 0.66 + keplerBias))
                s.speedDriftFreq = 0.35 + r6 * 0.50
                s.speedDriftPhase = r7 * twoPi
                s.sizeScale = 0.90 + r1 * 0.22
                s.curRScale = 0.14
                s.retStartRScale = 1.0
                orbiterSlots[idx] = s

                need -= 1
                staggerIdx += 1
            }
        } else if activeIdx.count > targetCount {
            // 2. Fewer orbiters needed -> initiate staggered orbital-decay spirals back into host
            var drop = activeIdx.count - targetCount
            var staggerIdx = 0
            for idx in activeIdx.reversed() {
                if drop <= 0 { break }
                var s = orbiterSlots[idx]
                let startScale = (s.phase == .spawning) ? max(0.16, s.curRScale) : 1.0
                s.phase = .returning
                s.t = 0
                s.delay = Float(staggerIdx) * 0.075
                s.retStartRScale = startScale
                s.curRScale = startScale
                orbiterSlots[idx] = s

                drop -= 1
                staggerIdx += 1
            }
        }

        // 3. Advance every active slot (rocket gravity-turn launch -> orbit -> spiral orbital decay)
        let launchDur: Float = 0.72
        let deorbitDur: Float = 0.78
        for i in 0..<orbiterSlots.count {
            var s = orbiterSlots[i]
            switch s.phase {
            case .inactive:
                continue
            case .spawning:
                if s.delay > 0 {
                    s.delay = max(0, s.delay - dt)
                    orbiterSlots[i] = s
                    continue
                }
                if !s.splitKicked {
                    s.splitKicked = true
                    let p0 = orbiter3DPos(s, radiusScale: 0.45)
                    applyOrbiterBodyImpulse(dirX: -p0.x, dirY: -p0.y, strength: 0.62, isAbsorb: false)
                }
                // Rocket gravity-turn: starts climbing radially, curves smoothly into clockwise circular orbit
                let u = max(0, min(1, s.t))
                let turnEase = min(1.0, u / 0.85)
                let turnSmooth = turnEase * turnEase * (3.0 - 2.0 * turnEase)
                let dTheta = orbiterInstSpeed(s) * (0.34 + 0.66 * turnSmooth)
                s.angle += dt * dTheta
                if s.angle >= twoPi { s.angle = s.angle.truncatingRemainder(dividingBy: twoPi) }
                s.t += dt / launchDur
                let uNext = max(0, min(1, s.t))
                let climbEase = 1.0 - pow(1.0 - uNext, 2.35)
                s.curRScale = 0.14 + 0.86 * climbEase
                if s.t >= 1.0 {
                    s.t = 1.0
                    s.curRScale = 1.0
                    s.phase = .orbiting
                }
                orbiterSlots[i] = s
            case .orbiting:
                s.angle += dt * orbiterInstSpeed(s)
                if s.angle >= twoPi { s.angle = s.angle.truncatingRemainder(dividingBy: twoPi) }
                s.curRScale = 1.0
                orbiterSlots[i] = s
            case .returning:
                if s.delay > 0 {
                    s.delay = max(0, s.delay - dt)
                    s.angle += dt * orbiterInstSpeed(s)
                    if s.angle >= twoPi { s.angle = s.angle.truncatingRemainder(dividingBy: twoPi) }
                    orbiterSlots[i] = s
                    continue
                }
                // Satellite orbital decay: spiral inward clockwise, accelerating as radius shrinks (angular momentum)
                let u = max(0, min(1, s.t))
                let dTheta = orbiterInstSpeed(s) * (1.0 + 1.95 * u * u)
                s.angle += dt * dTheta
                if s.angle >= twoPi { s.angle = s.angle.truncatingRemainder(dividingBy: twoPi) }
                let decay = pow(u, 2.05)
                let drPerSec = -s.orbitR * s.retStartRScale * 2.05 * pow(max(u, 0.001), 1.05) / deorbitDur
                let pCur = orbiterProject(s, rScale: max(0.02, s.retStartRScale * (1.0 - decay)), drPerSec: drPerSec, dThetaPerSec: dTheta)
                s.lastVx = pCur.vx
                s.lastVy = pCur.vy

                s.t += dt / deorbitDur
                let uNext = max(0, min(1, s.t))
                s.curRScale = max(0.0, s.retStartRScale * (1.0 - pow(uNext, 2.05)))
                if s.t >= 1.0 {
                    // Re-entry absorption into host body -> gentle directional jelly bounce!
                    applyOrbiterBodyImpulse(dirX: s.lastVx, dirY: s.lastVy, strength: 0.85, isAbsorb: true)
                    s.phase = .inactive
                    s.t = 0
                    s.curRScale = 0
                }
                orbiterSlots[i] = s
            }
        }
    }

    func computeOrbiters(_ out: inout [OrbiterState]) {
        out.removeAll(keepingCapacity: true)
        let launchDur: Float = 0.72
        let deorbitDur: Float = 0.78
        for i in 0..<orbiterSlots.count {
            let s = orbiterSlots[i]
            if s.phase == .inactive { continue }
            if s.phase == .spawning && s.delay > 0 { continue }

            let proj: (x: Float, y: Float, z: Float, vx: Float, vy: Float)
            let sizeFactor: Float
            let fadeFactor: Float

            switch s.phase {
            case .inactive:
                continue
            case .spawning:
                let u = max(0, min(1, s.t))
                // Monotonic rocket climb + gravity-turn into circular orbit (zero hop/overshoot)
                let climbEase = 1.0 - pow(1.0 - u, 2.35)
                let rScale = 0.14 + 0.86 * climbEase
                let drPerSec = s.orbitR * 0.86 * 2.35 * pow(max(1.0 - u, 0.001), 1.35) / launchDur
                let turnEase = min(1.0, u / 0.85)
                let turnSmooth = turnEase * turnEase * (3.0 - 2.0 * turnEase)
                let dTheta = orbiterInstSpeed(s) * (0.34 + 0.66 * turnSmooth)
                proj = orbiterProject(s, rScale: rScale, drPerSec: drPerSec, dThetaPerSec: dTheta)
                sizeFactor = (0.48 + 0.52 * min(1.0, u / 0.45)) * s.sizeScale
                fadeFactor = min(1.0, u / 0.24)
            case .orbiting:
                proj = orbiterProject(s, rScale: 1.0, drPerSec: 0, dThetaPerSec: orbiterInstSpeed(s))
                sizeFactor = s.sizeScale
                fadeFactor = 1.0
            case .returning:
                if s.delay > 0 {
                    proj = orbiterProject(s, rScale: s.retStartRScale, drPerSec: 0, dThetaPerSec: orbiterInstSpeed(s))
                    sizeFactor = s.sizeScale
                    fadeFactor = 1.0
                } else {
                    let u = max(0, min(1, s.t))
                    // Smooth clockwise spiral orbital decay right down into the host core
                    let decay = pow(u, 2.05)
                    let rScale = max(0.0, s.retStartRScale * (1.0 - decay))
                    let drPerSec = -s.orbitR * s.retStartRScale * 2.05 * pow(max(u, 0.001), 1.05) / deorbitDur
                    let dTheta = orbiterInstSpeed(s) * (1.0 + 1.95 * u * u)
                    proj = orbiterProject(s, rScale: rScale, drPerSec: drPerSec, dThetaPerSec: dTheta)
                    // Keep bright during spiral descent, then gently shrink & fade into body in final 32%
                    let mergeT = max(0, (u - 0.68) / 0.32)
                    sizeFactor = (1.0 - 0.55 * mergeT * mergeT) * s.sizeScale
                    fadeFactor = 1.0 - mergeT * mergeT
                }
            }

            let depthNorm = max(-1.0, min(1.0, proj.z / max(0.25, s.orbitR)))
            let persp = 2.6 / (2.6 - depthNorm * 0.72)
            let front = proj.z >= 0
            let baseAlpha = front ? (0.90 + 0.10 * max(0, depthNorm)) : (0.42 + 0.36 * (1 + depthNorm))
            out.append(OrbiterState(
                x: proj.x * persp,
                y: proj.y * persp,
                vx: proj.vx * persp,
                vy: proj.vy * persp,
                size: 0.094 * persp * sizeFactor,
                alpha: baseAlpha * max(0, min(1, fadeFactor)),
                color: SUBAGENT_COLORS[i],
                front: front
            ))
        }
    }
}

func emitIpcEvent(_ dict: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: dict),
          let str = String(data: data, encoding: .utf8) else { return }
    print(str)
    fflush(stdout)
}
