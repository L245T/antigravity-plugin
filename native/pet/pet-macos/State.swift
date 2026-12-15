import Foundation
import simd

enum PetId: String, CaseIterable {
    case prism, ferro, mobius

    var displayName: String {
        switch self {
        case .prism: return "星拱灵"
        case .ferro: return "流光灵珠"
        case .mobius: return "莫比乌斯环"
        }
    }

    var next: PetId {
        switch self {
        case .prism: return .ferro
        case .ferro: return .mobius
        case .mobius: return .prism
        }
    }
}

enum AgentState: String, CaseIterable {
    case idle, thinking, streaming, attention, celebrate, error, sleep

    var isPersistentBubble: Bool {
        self == .attention || self == .error || self == .celebrate
    }

    var defaultBubble: String {
        switch self {
        case .idle: return "随时待命"
        case .thinking: return "正在思考…"
        case .streaming: return "高速输出中"
        case .attention: return "等你确认一下~"
        case .celebrate: return "任务已完成！"
        case .error: return "工具执行报错"
        case .sleep: return "低功耗休眠中"
        }
    }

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

final class PetAppState {
    var pet: PetId = .prism
    var state: AgentState = .idle
    var powerTier: PowerTier = .battery
    var powerManual: Bool = false
    var dark: Bool = false
    var tokPerSec: Float = 64
    var smoothTokPerSec: Float = 64
    var subagents: Int = 0
    var growthStage: Float = 1
    var anglePreset: AnglePreset = .paws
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

        // Ensure Prism settles into the canonical 3/4 four-paw arch angle on celebrate & waiting states
        if next == .celebrate || next == .idle || next == .attention {
            if !draggingOrbit {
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
            showTempBubble(customBubble ?? next.defaultBubble, duration: 2.0)
        }
    }

    func showTempBubble(_ text: String, duration: Float = 1.8) {
        tempBubble = (text, time + duration)
    }

    func triggerPat() {
        patTime = time
        patCounter += 1
        let lines: [String]
        switch pet {
        case .prism: lines = ["四爪稳稳悬停 ✓", "双击切换双视角", "反重力场在线"]
        case .ferro: lines = ["流光共振中 ✨", "液态Q弹回弹！", "波纹同步完成"]
        case .mobius: lines = ["拓扑零损耗", "引力核已充能", "脉冲轨道畅通"]
        }
        showTempBubble(lines[patCounter % lines.count], duration: 1.8)
    }

    func activeBubble() -> BubbleSpec? {
        if let (text, exp) = tempBubble, time < exp {
            return BubbleSpec(text: text, tone: .normal, dark: dark)
        }
        if state.isPersistentBubble {
            let text = customPersistentBubble ?? state.defaultBubble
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
        if isMorphing { return false }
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
        }
        if draggingOrbit || autoOrbit { return false }
        if subagents > 0 { return false }
        if time - patTime < 0.9 { return false }
        if let (_, exp) = tempBubble, time < exp { return false }
        if abs(targetRotX - rotX) > 0.012 || abs(targetRotY - rotY) > 0.012 { return false }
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
    }

    func computeOrbiters(_ out: inout [OrbiterState]) {
        out.removeAll(keepingCapacity: true)
        let n = min(10, max(0, subagents))
        if n == 0 { return }
        let invN = (Float.pi * 2) / Float(n)
        let baseR: Float = 0.64
        // All orbiters revolve strictly CLOCKWISE along an equatorial belt tilted 6°..15° (0.105..0.262 rad)
        let tilts: [Float] = [0.12, 0.17, 0.21, 0.25, 0.14]    // ~6.9°..14.3° gentle front-dip perspective
        let rolls: [Float] = [-0.22, 0.12, -0.11, 0.25, -0.16] // ±6.3°..±14.3° strictly inside 6°..15°
        for i in 0..<n {
            let shell = i % 3
            let lane = i % tilts.count
            let tilt = tilts[lane]
            let roll = rolls[lane]
            let rScale: Float = 0.88 + Float(shell) * 0.10
            let speed: Float = 1.18 + Float(shell) * 0.16 + Float(i % 2) * 0.08 // strictly positive = clockwise
            let orbitR = baseR * rScale
            let ang = time * speed + Float(i) * invN + Float(shell) * 0.45
            let sa = sin(ang), ca = cos(ang)
            let st = sin(tilt), ct = cos(tilt)
            let sr = sin(roll), cr = cos(roll)

            let lx = ca * orbitR, lz0 = sa * orbitR
            let ly1 = lz0 * st, lz = lz0 * ct
            let x0 = lx * cr - ly1 * sr
            let y0 = lx * sr + ly1 * cr

            let dlx = -sa * orbitR * speed, dlz0 = ca * orbitR * speed
            let dly1 = dlz0 * st
            let vx0 = dlx * cr - dly1 * sr
            let vy0 = dlx * sr + dly1 * cr

            let depthNorm = lz / orbitR
            let persp = 2.6 / (2.6 - depthNorm * 0.72)
            let front = lz >= 0
            let alpha = front ? (0.86 + 0.14 * max(0, depthNorm)) : (0.34 + 0.36 * (1 + depthNorm))
            out.append(OrbiterState(
                x: x0 * persp,
                y: -y0 * persp + 0.02,
                vx: vx0 * persp,
                vy: -vy0 * persp,
                size: 0.135 * persp,
                alpha: alpha,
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
