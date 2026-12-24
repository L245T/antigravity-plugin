import AppKit
import ImageIO
import IOKit.ps
import Metal
import QuartzCore
import simd

struct PetUniforms {
    var proj: simd_float4x4
    var model: simd_float4x4
    var normC0: SIMD4<Float>
    var normC1: SIMD4<Float>
    var normC2: SIMD4<Float>
    var p0: SIMD4<Float>
    var p1: SIMD4<Float>
    var p2: SIMD4<Float>
    var p3: SIMD4<Float>
    var p4: SIMD4<Float>
    var p5: SIMD4<Float>
}

struct AmbientUniforms {
    var a0: SIMD4<Float>
    var a1: SIMD4<Float>
    var a2: SIMD4<Float>
}

struct PixelUniforms {
    var q0: SIMD4<Float>
    var q1: SIMD4<Float>
    var q2: SIMD4<Float>
    var q3: SIMD4<Float>
}

struct SpriteUniforms {
    var s0: SIMD4<Float>
    var s1: SIMD4<Float>
    var s2: SIMD4<Float>
    var s3: SIMD4<Float>
    var s4: SIMD4<Float>
}

struct SpriteTextureEntry {
    let texture: MTLTexture
    let cols: Int
    let rows: Int
}

struct OrbiterInstance {
    var posSize: SIMD4<Float>
    var velPad: SIMD4<Float>
    var colorPad: SIMD4<Float>
}

struct GpuMesh {
    let vbuf: MTLBuffer
    let ibuf: MTLBuffer
    let indexCount: Int
    let tris: Int
}

final class NativeBubblePillView: NSView {
    private let label = NSTextField(labelWithString: "")
    private var currentSpec: BubbleSpec? = nil

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.masksToBounds = false
        layer?.shadowOffset = CGSize(width: 0, height: -2)
        layer?.shadowRadius = 6
        layer?.shadowOpacity = 0.16

        label.font = NSFont.systemFont(ofSize: 10.5, weight: .semibold)
        label.alignment = .center
        label.lineBreakMode = .byTruncatingTail
        label.maximumNumberOfLines = 1
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 8),
            label.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8),
            label.topAnchor.constraint(equalTo: topAnchor, constant: 3.5),
            label.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -3.5),
        ])
        isHidden = true
    }

    required init?(coder: NSCoder) { fatalError() }

    func update(spec: BubbleSpec?) {
        guard spec != currentSpec else { return }
        currentSpec = spec
        guard let spec = spec else {
            isHidden = true
            return
        }
        isHidden = false
        label.stringValue = spec.text

        let bg: NSColor
        let border: NSColor
        let fg: NSColor
        let borderW: CGFloat = (spec.tone == .normal) ? 1.0 : 1.4
        switch (spec.tone, spec.dark) {
        case (.attention, false):
            bg = NSColor(srgbRed: 1.0, green: 0.98, blue: 0.93, alpha: 0.96)
            border = NSColor(srgbRed: 0.85, green: 0.47, blue: 0.02, alpha: 0.90)
            fg = NSColor(srgbRed: 0.57, green: 0.25, blue: 0.05, alpha: 1.0)
        case (.attention, true):
            bg = NSColor(srgbRed: 0.16, green: 0.12, blue: 0.06, alpha: 0.96)
            border = NSColor(srgbRed: 0.96, green: 0.62, blue: 0.04, alpha: 0.92)
            fg = NSColor(srgbRed: 0.99, green: 0.88, blue: 0.28, alpha: 1.0)
        case (.celebrate, false):
            bg = NSColor(srgbRed: 0.93, green: 0.99, blue: 0.96, alpha: 0.96)
            border = NSColor(srgbRed: 0.05, green: 0.65, blue: 0.42, alpha: 0.90)
            fg = NSColor(srgbRed: 0.03, green: 0.40, blue: 0.26, alpha: 1.0)
        case (.celebrate, true):
            bg = NSColor(srgbRed: 0.06, green: 0.17, blue: 0.12, alpha: 0.96)
            border = NSColor(srgbRed: 0.20, green: 0.83, blue: 0.60, alpha: 0.92)
            fg = NSColor(srgbRed: 0.65, green: 0.95, blue: 0.82, alpha: 1.0)
        case (.error, false):
            bg = NSColor(srgbRed: 1.0, green: 0.95, blue: 0.95, alpha: 0.96)
            border = NSColor(srgbRed: 0.86, green: 0.15, blue: 0.15, alpha: 0.90)
            fg = NSColor(srgbRed: 0.60, green: 0.11, blue: 0.11, alpha: 1.0)
        case (.error, true):
            bg = NSColor(srgbRed: 0.19, green: 0.08, blue: 0.09, alpha: 0.96)
            border = NSColor(srgbRed: 0.97, green: 0.44, blue: 0.44, alpha: 0.92)
            fg = NSColor(srgbRed: 1.0, green: 0.79, blue: 0.79, alpha: 1.0)
        case (.normal, false):
            bg = NSColor(srgbRed: 1.0, green: 1.0, blue: 1.0, alpha: 0.95)
            border = NSColor(srgbRed: 0.82, green: 0.86, blue: 0.92, alpha: 0.95)
            fg = NSColor(srgbRed: 0.09, green: 0.13, blue: 0.20, alpha: 1.0)
        case (.normal, true):
            bg = NSColor(srgbRed: 0.09, green: 0.11, blue: 0.15, alpha: 0.95)
            border = NSColor(srgbRed: 0.27, green: 0.32, blue: 0.42, alpha: 0.95)
            fg = NSColor(srgbRed: 0.93, green: 0.95, blue: 0.99, alpha: 1.0)
        }
        label.textColor = fg
        layer?.backgroundColor = bg.cgColor
        layer?.borderColor = border.cgColor
        layer?.borderWidth = borderW
        layer?.shadowOpacity = spec.dark ? 0.36 : 0.16
        needsLayout = true
    }

    override func layout() {
        super.layout()
        layer?.cornerRadius = bounds.height * 0.5
    }
}

final class MetalPetView: NSView {
    let device: MTLDevice
    let commandQueue: MTLCommandQueue
    let metalLayer = CAMetalLayer()

    private let shaderLib: MTLLibrary
    private var prismPipeline: MTLRenderPipelineState?
    private let ambientPipeline: MTLRenderPipelineState
    private var ferroPipeline: MTLRenderPipelineState?
    private var mobiusPipeline: MTLRenderPipelineState?
    private var geminiPipeline: MTLRenderPipelineState?
    private var orbiterPipeline: MTLRenderPipelineState?
    private var pixel2dPipeline: MTLRenderPipelineState?
    private var sprite2dPipeline: MTLRenderPipelineState?
    private var spriteTextures: [PetId: SpriteTextureEntry] = [:]
    var customSpritesDir: String? = ProcessInfo.processInfo.environment["AGPET_CUSTOM_SPRITES_DIR"]
    var customSpritePaths: [PetId: String] = [:]
    private let depthWriteState: MTLDepthStencilState
    private let depthNoneState: MTLDepthStencilState
    private let metalHostView = NSView()

    private var msaaTexture: MTLTexture?
    private var depthTexture: MTLTexture?
    private var texSize: (Int, Int) = (0, 0)

    // Lazy per-pet / per-tier GPU buffers (only builds the active pet's current tier!)
    private var meshes: [String: GpuMesh] = [:]
    private var orbitersScratch: [OrbiterState] = []
    private var backInsts: [OrbiterInstance] = []
    private var frontInsts: [OrbiterInstance] = []

    let state = PetAppState()
    let bubbleView = NativeBubblePillView()

    private var caDisplayLink: AnyObject? = nil
    private var fallbackTimer: Timer? = nil
    private var isAnimating = false
    private(set) var fullscreenSuspended = false
    private var lastFrameTime: CFTimeInterval = CACurrentMediaTime()
    private var lastDrawTime: CFTimeInterval = 0
    private var lastTargetHz: Int = 0
    private var sizeIndex: Int = 1 // 0: 小(96x112), 1: 标准(118x134), 2: 大(144x162)
    var currentSizeIndex: Int { sizeIndex }
    var onWindowStateChanged: (() -> Void)?
    let sizePresets: [(CGFloat, CGFloat)] = [
        (96, 112),
        (118, 134),
        (144, 162),
    ]

    func restoreSizeIndex(_ idx: Int) {
        sizeIndex = max(0, min(sizePresets.count - 1, idx))
    }

    private var mouseDownPoint: NSPoint? = nil
    private var rightDownPoint: NSPoint? = nil
    private var rightDragged = false
    private var lastClickAt: CFTimeInterval = 0
    private var lastDragPoint: NSPoint = .zero
    private var lastWindowOrigin: NSPoint? = nil
    private var hoverTrackingArea: NSTrackingArea? = nil
    private let petCenterNdcY: Float = -0.15

    override var acceptsFirstResponder: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    private static func compileMetalLibrary(dev: MTLDevice) -> MTLLibrary? {
        if !PRECOMPILED_METALLIB_BYTES.isEmpty {
            let dispatchData = PRECOMPILED_METALLIB_BYTES.withUnsafeBytes { raw in
                DispatchData(bytes: raw)
            }
            do {
                return try dev.makeLibrary(data: dispatchData)
            } catch {
                fputs("[antigravity-pet] Precompiled metallib load failed, falling back to source: \(error)\n", stderr)
                fflush(stderr)
            }
        }
        let delaysUs: [useconds_t] = [0, 150_000, 400_000]
        var lastError: Error?
        for (attempt, delay) in delaysUs.enumerated() {
            if delay > 0 { usleep(delay) }
            do {
                return try dev.makeLibrary(source: METAL_SHADERS_SOURCE, options: nil)
            } catch {
                lastError = error
                fputs("[antigravity-pet] Metal shader compile attempt \(attempt + 1)/\(delaysUs.count) failed: \(error)\n", stderr)
                fflush(stderr)
            }
        }
        if let err = lastError {
            fputs("[antigravity-pet] Exhausted Metal shader compile retries: \(err)\n", stderr)
            fflush(stderr)
        }
        return nil
    }

    init?(metalFrame frame: NSRect) {
        // Prefer an integrated low-power GPU on dual-GPU Intel Macs to avoid waking the discrete GPU
        let preferredDev = MTLCopyAllDevices().first(where: { $0.isLowPower && !$0.isRemovable })
            ?? MTLCreateSystemDefaultDevice()
        guard let dev = preferredDev,
              let q = dev.makeCommandQueue() else {
            fputs("[antigravity-pet] Metal GPU or command queue unavailable\n", stderr)
            fflush(stderr)
            return nil
        }
        guard let lib = MetalPetView.compileMetalLibrary(dev: dev) else {
            return nil
        }
        guard let ambPipe = MetalPetView.makePipeline(dev: dev, lib: lib, vs: "vs_fullscreen", fs: "fs_ambient", blend: true, depth: false) else {
            return nil
        }

        let dsWrite = MTLDepthStencilDescriptor()
        dsWrite.depthCompareFunction = .less
        dsWrite.isDepthWriteEnabled = true
        let dsNone = MTLDepthStencilDescriptor()
        dsNone.depthCompareFunction = .always
        dsNone.isDepthWriteEnabled = false
        guard let dWrite = dev.makeDepthStencilState(descriptor: dsWrite),
              let dNone = dev.makeDepthStencilState(descriptor: dsNone) else {
            fputs("[antigravity-pet] Failed to create Metal depth stencil states\n", stderr)
            fflush(stderr)
            return nil
        }

        self.device = dev
        self.commandQueue = q
        self.shaderLib = lib
        self.ambientPipeline = ambPipe
        self.depthWriteState = dWrite
        self.depthNoneState = dNone

        super.init(frame: frame)

        // Clean root container: metalHostView (pure CAMetalLayer host) + sibling bubbleView (AppKit NSTextField)
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor

        metalLayer.device = dev
        metalLayer.pixelFormat = .bgra8Unorm
        metalLayer.isOpaque = false
        metalLayer.backgroundColor = NSColor.clear.cgColor
        metalLayer.framebufferOnly = true
        metalLayer.maximumDrawableCount = 2
        metalLayer.contentsScale = NSScreen.main?.backingScaleFactor ?? 2.0

        metalHostView.frame = bounds
        metalHostView.autoresizingMask = [.width, .height]
        metalHostView.layer = metalLayer
        metalHostView.wantsLayer = true
        addSubview(metalHostView)

        bubbleView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(bubbleView)
        NSLayoutConstraint.activate([
            bubbleView.topAnchor.constraint(equalTo: topAnchor, constant: 1),
            bubbleView.centerXAnchor.constraint(equalTo: centerXAnchor),
            bubbleView.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -8),
        ])

        setupDisplayLink()
    }

    private static func makePipeline(dev: MTLDevice, lib: MTLLibrary, vs: String, fs: String, blend: Bool, depth: Bool) -> MTLRenderPipelineState? {
        guard let vfn = lib.makeFunction(name: vs),
              let ffn = lib.makeFunction(name: fs) else {
            fputs("[antigravity-pet] Missing Metal shader function: \(vs) / \(fs)\n", stderr)
            fflush(stderr)
            return nil
        }
        let desc = MTLRenderPipelineDescriptor()
        desc.vertexFunction = vfn
        desc.fragmentFunction = ffn
        desc.rasterSampleCount = 4
        desc.depthAttachmentPixelFormat = .depth32Float
        guard let ca = desc.colorAttachments[0] else { return nil }
        ca.pixelFormat = .bgra8Unorm
        ca.isBlendingEnabled = blend
        if blend {
            ca.sourceRGBBlendFactor = .one
            ca.destinationRGBBlendFactor = .oneMinusSourceAlpha
            ca.rgbBlendOperation = .add
            ca.sourceAlphaBlendFactor = .one
            ca.destinationAlphaBlendFactor = .oneMinusSourceAlpha
            ca.alphaBlendOperation = .add
        }
        do {
            return try dev.makeRenderPipelineState(descriptor: desc)
        } catch {
            fputs("[antigravity-pet] Pipeline creation failed (\(vs)/\(fs)): \(error)\n", stderr)
            fflush(stderr)
            return nil
        }
    }

    private func getPrismPipeline() -> MTLRenderPipelineState? {
        if let p = prismPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_prism", fs: "fs_prism", blend: true, depth: true) else { return nil }
        prismPipeline = p
        return p
    }

    private func getFerroPipeline() -> MTLRenderPipelineState? {
        if let p = ferroPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_ferro", fs: "fs_ferro", blend: true, depth: true) else { return nil }
        ferroPipeline = p
        return p
    }

    private func getMobiusPipeline() -> MTLRenderPipelineState? {
        if let p = mobiusPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_mobius", fs: "fs_mobius", blend: true, depth: true) else { return nil }
        mobiusPipeline = p
        return p
    }

    private func getGeminiPipeline() -> MTLRenderPipelineState? {
        if let p = geminiPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_gemini", fs: "fs_gemini", blend: true, depth: true) else { return nil }
        geminiPipeline = p
        return p
    }

    private func getOrbiterPipeline() -> MTLRenderPipelineState? {
        if let p = orbiterPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_orbiter", fs: "fs_orbiter", blend: true, depth: false) else { return nil }
        orbiterPipeline = p
        return p
    }

    private func getPixel2dPipeline() -> MTLRenderPipelineState? {
        if let p = pixel2dPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_fullscreen", fs: "fs_pixel2d", blend: true, depth: false) else { return nil }
        pixel2dPipeline = p
        return p
    }

    private func getSprite2dPipeline() -> MTLRenderPipelineState? {
        if let p = sprite2dPipeline { return p }
        guard let p = MetalPetView.makePipeline(dev: device, lib: shaderLib, vs: "vs_fullscreen", fs: "fs_sprite2d", blend: true, depth: false) else { return nil }
        sprite2dPipeline = p
        return p
    }

    func setCustomSpritePath(_ path: String?, for pet: PetId) {
        if let p = path, !p.isEmpty {
            customSpritePaths[pet] = p
        } else {
            customSpritePaths.removeValue(forKey: pet)
        }
        spriteTextures.removeValue(forKey: pet)
        wake()
    }

    private func decodePngToTexture(_ data: Data) -> SpriteTextureEntry? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let cgImg = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = cgImg.width
        let h = cgImg.height
        guard w > 0 && h > 0 && w <= 4096 && h <= 4096 else { return nil }
        let bytesPerRow = w * 4
        var raw = [UInt8](repeating: 0, count: bytesPerRow * h)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        // CoreGraphics bitmap context requires premultipliedLast; un-premultiply once on load for straight RGBA sampling
        let bitmapInfo = CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue
        guard let ctx = CGContext(
            data: &raw,
            width: w,
            height: h,
            bitsPerComponent: 8,
            bytesPerRow: bytesPerRow,
            space: colorSpace,
            bitmapInfo: bitmapInfo
        ) else { return nil }
        ctx.clear(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.draw(cgImg, in: CGRect(x: 0, y: 0, width: w, height: h))
        for i in stride(from: 0, to: raw.count, by: 4) {
            let a = Int(raw[i + 3])
            if a > 0 && a < 255 {
                raw[i + 0] = UInt8(min(255, (Int(raw[i + 0]) * 255 + a / 2) / a))
                raw[i + 1] = UInt8(min(255, (Int(raw[i + 1]) * 255 + a / 2) / a))
                raw[i + 2] = UInt8(min(255, (Int(raw[i + 2]) * 255 + a / 2) / a))
            }
        }

        let desc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: w, height: h, mipmapped: false)
        desc.usage = [.shaderRead]
        guard let tex = device.makeTexture(descriptor: desc) else { return nil }
        tex.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: raw, bytesPerRow: bytesPerRow)

        // Standard 4x2 atlas has width ~= 2 * height; square/portrait custom image falls back to 1x1 single sprite
        let ratio = Double(w) / Double(max(1, h))
        let isAtlas = (ratio >= 1.65 && ratio <= 2.35)
        return SpriteTextureEntry(texture: tex, cols: isAtlas ? 4 : 1, rows: isAtlas ? 2 : 1)
    }

    private func getSpriteTexture(for pet: PetId) -> SpriteTextureEntry? {
        if let cached = spriteTextures[pet] { return cached }
        // 1. User-supplied custom override path via IPC or AGPET_CUSTOM_SPRITES_DIR/<pet>/atlas.png
        var candidatePaths: [String] = []
        if let p = customSpritePaths[pet], !p.isEmpty { candidatePaths.append(p) }
        if let dir = customSpritesDir, !dir.isEmpty {
            candidatePaths.append((dir as NSString).appendingPathComponent("\(pet.rawValue)/atlas.png"))
            candidatePaths.append((dir as NSString).appendingPathComponent("\(pet.rawValue).png"))
        }
        for path in candidatePaths {
            if FileManager.default.fileExists(atPath: path),
               let fileData = try? Data(contentsOf: URL(fileURLWithPath: path)),
               let entry = decodePngToTexture(fileData) {
                spriteTextures[pet] = entry
                return entry
            }
        }
        // 2. Built-in embedded high-res 4x2 chibi atlas
        if let data = EmbeddedSpriteAssets.pngData(for: pet),
           let entry = decodePngToTexture(data) {
            spriteTextures[pet] = entry
            return entry
        }
        return nil
    }

    /// Pass mouse clicks in empty transparent corners straight through to underlying apps!
    override func hitTest(_ point: NSPoint) -> NSView? {
        let local = convert(point, from: superview)
        if !bubbleView.isHidden && bubbleView.frame.insetBy(dx: -4, dy: -4).contains(local) {
            return self
        }
        let cx = bounds.width * 0.5
        let cy = bounds.height * 0.42
        let hitRadius = min(bounds.width, bounds.height) * 0.38
        if hypot(local.x - cx, local.y - cy) <= hitRadius {
            return self
        }
        return nil
    }

    required init?(coder: NSCoder) { fatalError() }

    deinit {
        stopDisplayLinkIfIdle()
        if #available(macOS 14.0, *), let dl = caDisplayLink as? CADisplayLink {
            dl.invalidate()
        }
        fallbackTimer?.invalidate()
    }

    private func setupDisplayLink() {
        if #available(macOS 14.0, *) {
            let dl = self.displayLink(target: self, selector: #selector(onDisplayLinkTick))
            dl.isPaused = true
            dl.add(to: .main, forMode: .common)
            caDisplayLink = dl
        }
    }

    func refreshScreenRate() {
        let screen = window?.screen ?? NSScreen.main
        if let s = screen {
            let hz = s.maximumFramesPerSecond
            if hz >= 48 && hz <= 360 { state.displayHz = hz }
            metalLayer.contentsScale = s.backingScaleFactor
            updateDisplayLinkRate()
        }
    }

    private func desiredFps() -> Int {
        let hz = max(60, state.displayHz)
        if state.isMorphing || state.switchActive { return min(60, hz) }
        let interactive = state.draggingOrbit
            || abs(state.targetRotX - state.rotX) > 0.01
            || abs(state.targetRotY - state.rotY) > 0.01
        switch state.powerTier {
        case .ac:
            if state.state == .sleep { return 15 }
            if interactive { return hz }
            if state.state == .idle && !state.hasActiveOrbiters { return min(60, hz) }
            return hz > 120 ? (hz / 2) : hz
        case .battery:
            // Steady 2D low-power cadence
            if state.state == .sleep { return 8 }
            if state.pet.isSpritePet {
                if state.state == .streaming || state.state == .celebrate { return 18 }
                if state.state == .attention || state.state == .error || (state.time - state.patTime) < 1.2 { return 15 }
                return 10
            }
            if state.pet == .gemini {
                if state.state == .streaming { return 24 }
                if state.state == .thinking || state.geminiCwStopping { return 16 }
            }
            if state.hasActiveOrbiters { return 18 }
            if state.state == .attention || state.state == .streaming || state.state == .error || (state.time - state.patTime) < 0.7 {
                return 12
            }
            return 8
        }
    }

    private func updateDisplayLinkRate() {
        let fps = desiredFps()
        guard fps != lastTargetHz else { return }
        lastTargetHz = fps
        if #available(macOS 14.0, *), let dl = caDisplayLink as? CADisplayLink {
            let f = max(6, Float(fps))
            dl.preferredFrameRateRange = CAFrameRateRange(minimum: min(f, max(6, f * 0.8)), maximum: f, preferred: f)
        }
    }

    func setFullscreenSuspended(_ suspended: Bool) {
        guard suspended != fullscreenSuspended else { return }
        fullscreenSuspended = suspended
        if suspended {
            stopDisplayLinkIfIdle()
        } else {
            wake()
        }
    }

    func wakeIfPaused() {
        if fullscreenSuspended { return }
        if !isAnimating {
            wake()
        } else {
            updateDisplayLinkRate()
        }
    }

    func wake() {
        if fullscreenSuspended { return }
        updateDisplayLinkRate()
        if !isAnimating {
            isAnimating = true
            lastFrameTime = CACurrentMediaTime()
            if #available(macOS 14.0, *), let dl = caDisplayLink as? CADisplayLink {
                dl.isPaused = false
            } else if fallbackTimer == nil {
                fallbackTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 60.0, repeats: true) { [weak self] _ in
                    self?.onDisplayLinkTick()
                }
            }
            renderFrame(now: CACurrentMediaTime())
        }
    }

    private func stopDisplayLinkIfIdle() {
        if isAnimating {
            isAnimating = false
            if #available(macOS 14.0, *), let dl = caDisplayLink as? CADisplayLink {
                dl.isPaused = true
            }
            fallbackTimer?.invalidate()
            fallbackTimer = nil
        }
    }

    @objc private func onDisplayLinkTick() {
        if fullscreenSuspended {
            stopDisplayLinkIfIdle()
            return
        }
        let now = CACurrentMediaTime()
        if state.canZeroDrawSleep() {
            state.rotX = state.targetRotX
            state.rotY = state.targetRotY
            renderFrame(now: now)
            stopDisplayLinkIfIdle() // True 0.0% CPU / 0 wakeups/s!
            return
        }
        updateDisplayLinkRate()
        renderFrame(now: now)
    }

    override func layout() {
        super.layout()
        let scale = window?.backingScaleFactor ?? NSScreen.main?.backingScaleFactor ?? 2.0
        metalLayer.contentsScale = scale
        metalLayer.drawableSize = CGSize(width: max(1, bounds.width * scale), height: max(1, bounds.height * scale))
        renderFrame(now: CACurrentMediaTime())
    }

    private func ensureMemorylessAttachments(width: Int, height: Int) {
        if texSize.0 == width && texSize.1 == height && msaaTexture != nil && depthTexture != nil {
            return
        }
        texSize = (width, height)
        // Apple Silicon TBDR superpower: .memoryless allocates ZERO bytes of physical RAM/VRAM
        // for 4x MSAA color + 4x MSAA depth buffers! Resolved purely in on-chip tile SRAM!
        let useMemoryless = device.supportsFamily(.apple1)
        let storage: MTLStorageMode = useMemoryless ? .memoryless : .private

        let msaaDesc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: width, height: height, mipmapped: false)
        msaaDesc.textureType = .type2DMultisample
        msaaDesc.sampleCount = 4
        msaaDesc.storageMode = storage
        msaaDesc.usage = .renderTarget
        msaaTexture = device.makeTexture(descriptor: msaaDesc)

        let depthDesc = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .depth32Float, width: width, height: height, mipmapped: false)
        depthDesc.textureType = .type2DMultisample
        depthDesc.sampleCount = 4
        depthDesc.storageMode = storage
        depthDesc.usage = .renderTarget
        depthTexture = device.makeTexture(descriptor: depthDesc)
    }

    func getMesh(pet: PetId, highDetail: Bool) -> GpuMesh? {
        let key = "\(pet.rawValue)_\(highDetail ? "hi" : "lo")"
        if let cached = meshes[key] { return cached }
        let data: MeshData
        switch (pet, highDetail) {
        case (.prism, false): data = buildPrismMesh(rSteps: 28, aSteps: 96)
        case (.prism, true): data = buildPrismMesh(rSteps: 44, aSteps: 144)
        case (.ferro, false): data = buildFerroMesh(rings: 36, segs: 48)
        case (.ferro, true): data = buildFerroMesh(rings: 56, segs: 72)
        case (.mobius, false): data = buildMobiusMesh(uSteps: 108, vSteps: 16, coreRings: 18, coreSegs: 28)
        case (.mobius, true): data = buildMobiusMesh(uSteps: 168, vSteps: 24, coreRings: 24, coreSegs: 36)
        case (.gemini, false): data = buildGeminiMesh(rSteps: 22, aSteps: 112)
        case (.gemini, true): data = buildGeminiMesh(rSteps: 34, aSteps: 176)
        case (.geminiChan, _), (.nekoChan, _), (.shibaChan, _), (.ghostChan, _): return nil
        }
        guard let vbuf = device.makeBuffer(bytes: data.vertices, length: MemoryLayout<MeshVertex>.stride * data.vertices.count, options: .storageModeShared),
              let ibuf = device.makeBuffer(bytes: data.indices, length: MemoryLayout<UInt32>.stride * data.indices.count, options: .storageModeShared) else {
            return nil
        }
        let gpu = GpuMesh(vbuf: vbuf, ibuf: ibuf, indexCount: data.indices.count, tris: data.triangleCount)
        meshes[key] = gpu
        return gpu
    }

    func renderFrame(now: CFTimeInterval) {
        autoreleasepool {
            renderFrameInner(now: now)
        }
    }

    private func sampleCursorGaze() {
        let isPure2D = (state.powerTier == .battery && !state.isMorphing)
        guard let win = window, !fullscreenSuspended, !state.draggingOrbit, !isPure2D else {
            state.updateCursorGaze(nx: 0, ny: 0, active: false)
            return
        }
        let mouse = NSEvent.mouseLocation
        let f = win.frame
        let cx = f.origin.x + f.width * 0.5
        let cy = f.origin.y + f.height * 0.42
        let dx = Float(mouse.x - cx)
        let dy = Float(mouse.y - cy)
        let dist = hypot(dx, dy)
        let radius: Float = 120.0
        if dist < radius {
            let edgeFade = smoothstep(radius, radius * 0.42, dist)
            let nx = max(-1.0, min(1.0, dx / 72.0)) * edgeFade
            let ny = max(-1.0, min(1.0, dy / 72.0)) * edgeFade
            state.updateCursorGaze(nx: nx, ny: ny, active: true)
        } else {
            state.updateCursorGaze(nx: 0, ny: 0, active: false)
        }
    }

    func onWindowMoved(origin: NSPoint) {
        defer { lastWindowOrigin = origin }
        guard let prev = lastWindowOrigin else { return }
        let dx = Float(origin.x - prev.x)
        let dy = Float(origin.y - prev.y)
        if hypot(dx, dy) > 0.5 {
            state.injectDragImpulse(dx: dx, dy: dy)
            wake()
        }
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let old = hoverTrackingArea {
            removeTrackingArea(old)
        }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        hoverTrackingArea = area
    }

    override func mouseEntered(with event: NSEvent) {
        guard state.powerTier == .ac || state.isMorphing else { return }
        sampleCursorGaze()
        wake()
    }

    override func mouseMoved(with event: NSEvent) {
        guard state.powerTier == .ac || state.isMorphing else { return }
        sampleCursorGaze()
        wake()
    }

    override func mouseExited(with event: NSEvent) {
        guard state.powerTier == .ac || state.isMorphing else { return }
        sampleCursorGaze()
        wake()
    }

    private func renderFrameInner(now: CFTimeInterval) {
        let dt = Float(min(0.05, max(0.0, now - lastFrameTime)))
        lastFrameTime = now
        lastDrawTime = now
        sampleCursorGaze()
        state.step(dt)
        bubbleView.update(spec: state.activeBubble())

        let dw = Int(metalLayer.drawableSize.width)
        let dh = Int(metalLayer.drawableSize.height)
        guard dw > 0 && dh > 0 else { return }
        ensureMemorylessAttachments(width: dw, height: dh)

        guard let drawable = metalLayer.nextDrawable(),
              let cmdBuf = commandQueue.makeCommandBuffer(),
              let msaaTex = msaaTexture,
              let depthTex = depthTexture else { return }

        let rpd = MTLRenderPassDescriptor()
        rpd.colorAttachments[0].texture = msaaTex
        rpd.colorAttachments[0].resolveTexture = drawable.texture
        rpd.colorAttachments[0].loadAction = .clear
        rpd.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
        rpd.colorAttachments[0].storeAction = .multisampleResolve

        rpd.depthAttachment.texture = depthTex
        rpd.depthAttachment.loadAction = .clear
        rpd.depthAttachment.clearDepth = 1.0
        rpd.depthAttachment.storeAction = .dontCare

        guard let enc = cmdBuf.makeRenderCommandEncoder(descriptor: rpd) else { return }

        let aspect = max(0.2, Float(dw) / Float(dh))
        let morph = state.easedPixelMorph
        let highDetail = (state.powerTier == .ac || morph < 0.999)
        let staticIdle = state.canZeroDrawSleep()
        let t = state.time
        let patAge = t - state.patTime
        let (tint, tintMix) = state.stateTint()
        let darkF: Float = state.dark ? 1.0 : 0.0
        let growth = state.growthStage / 3.0

        let patHop: Float = (patAge >= 0 && patAge < 0.65)
            ? abs(sin(patAge * Float.pi / 0.325)) * exp(-patAge * 3.5) * 0.16 : 0
        let patWiggle: Float = (patAge >= 0 && patAge < 0.65)
            ? sin(patAge * 20) * exp(-patAge * 4.5) * 0.18 : 0
        let bob: Float = staticIdle ? 0 : state.animBob
        let sw = state.petSwitchVisuals()
        let drawPet = state.renderedPet
        let swPresence: Float = sw.showOrbOnly ? 0.42 : (1.0 - sw.ballAmt * 0.58)
        let swShadowLift: Float = (1.0 - swPresence) * 0.60

        // Pass 1: Ambient shadow / attention pulse / pat ring
        var ambU = AmbientUniforms(
            a0: SIMD4(t, darkF, (bob + patHop) * 3.2 + swShadowLift, petCenterNdcY),
            a1: SIMD4(state.state == .attention ? 1 : 0, 0, 0, patAge),
            a2: SIMD4(aspect, morph, 0, 0)
        )
        enc.setRenderPipelineState(ambientPipeline)
        enc.setDepthStencilState(depthNoneState)
        enc.setFragmentBytes(&ambU, length: MemoryLayout<AmbientUniforms>.stride, index: 0)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6)

        // Pass 2: Back subagent orbiters
        state.computeOrbiters(&orbitersScratch)
        backInsts.removeAll(keepingCapacity: true)
        frontInsts.removeAll(keepingCapacity: true)
        for o in orbitersScratch {
            let inst = OrbiterInstance(
                posSize: SIMD4(o.x, o.y, o.size, o.alpha),
                velPad: SIMD4(o.vx, o.vy, petCenterNdcY, aspect),
                colorPad: SIMD4(o.color.x, o.color.y, o.color.z, morph)
            )
            if o.front { frontInsts.append(inst) } else { backInsts.append(inst) }
        }
        if !backInsts.isEmpty, let orbPipe = getOrbiterPipeline() {
            enc.setRenderPipelineState(orbPipe)
            enc.setDepthStencilState(depthNoneState)
            enc.setVertexBytes(backInsts, length: MemoryLayout<OrbiterInstance>.stride * backInsts.count, index: 0)
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6, instanceCount: backInsts.count)
        }

        // Pass 3: Render either High-DPI 2D Chibi Sprite Pet OR 3D/2D Geometric Pet
        if drawPet.isSpritePet && !sw.showOrbOnly {
            if let spPipe = getSprite2dPipeline(),
               let entry = getSpriteTexture(for: drawPet) {
                var col: Float = 0
                var row: Float = 0
                if entry.cols >= 4 && entry.rows >= 2 {
                    if patAge >= 0 && patAge < 1.15 {
                        col = 1; row = 0 // Happy pat smile
                    } else {
                        switch state.state {
                        case .idle:
                            let blinkPhase = t.truncatingRemainder(dividingBy: 3.8)
                            col = (blinkPhase > 3.64) ? 1 : 0
                            row = 0
                        case .thinking:  col = 2; row = 0
                        case .streaming: col = 3; row = 0
                        case .attention: col = 0; row = 1
                        case .celebrate: col = 1; row = 1
                        case .error:     col = 2; row = 1
                        case .sleep:     col = 3; row = 1
                        }
                    }
                }

                // Procedural squash-and-stretch + tilt + bounce physics
                var sx: Float = 1.0
                var sy: Float = 1.0
                var tilt: Float = 0.0
                var offX: Float = 0.0
                var offY: Float = 0.0
                var glowIntensity: Float = 0.0

                switch state.state {
                case .idle:
                    let br = sin(t * 2.4)
                    sy = 1.0 + 0.024 * br
                    sx = 1.0 - 0.015 * br
                    offY = 0.014 * sin(t * 2.1)
                    tilt = state.gazeX * 0.08
                case .thinking:
                    let br = sin(t * 2.8)
                    sy = 1.0 + 0.022 * br
                    sx = 1.0 - 0.014 * br
                    tilt = sin(t * 2.5) * 0.095 + state.gazeX * 0.04
                    offY = 0.012 * sin(t * 2.5)
                    glowIntensity = 0.22
                case .streaming:
                    let speed = max(0.8, min(1.5, state.smoothTokPerSec / 64.0))
                    let bounce = abs(sin(t * 7.2 * speed))
                    offY = 0.042 * bounce
                    sy = 0.96 + 0.072 * bounce
                    sx = 1.04 - 0.048 * bounce
                    tilt = sin(t * 7.2 * speed) * 0.055
                    glowIntensity = 0.55
                case .attention:
                    let wave = max(0.0, sin(t * 4.4))
                    let hop = wave * wave
                    offY = 0.052 * hop
                    sy = 0.97 + 0.065 * hop
                    sx = 1.03 - 0.042 * hop
                    tilt = sin(t * 4.4) * 0.075
                    glowIntensity = 0.48
                case .celebrate:
                    let bounce = abs(sin(t * 6.2))
                    offY = 0.082 * bounce
                    sy = 0.94 + 0.115 * bounce
                    sx = 1.06 - 0.075 * bounce
                    tilt = sin(t * 6.2) * 0.11
                    glowIntensity = 0.72
                case .error:
                    let burst = exp(-t.truncatingRemainder(dividingBy: 2.2) * 2.6)
                    offX = sin(t * 38.0) * 0.020 * burst
                    sy = 0.97 + 0.015 * sin(t * 3.0)
                    sx = 1.02 - 0.010 * sin(t * 3.0)
                    tilt = sin(t * 24.0) * 0.04 * burst
                    glowIntensity = 0.35
                case .sleep:
                    let br = sin(t * 1.15)
                    sy = 1.0 + 0.032 * br
                    sx = 1.0 - 0.020 * br
                    offY = -0.025
                }

                // Pat jelly recoil overlay
                if patAge >= 0 && patAge < 0.75 {
                    let jelly = sin(patAge * 22.0) * exp(-patAge * 5.0)
                    sy *= (1.0 + 0.14 * jelly)
                    sx *= (1.0 - 0.11 * jelly)
                    offY += max(0.0, sin(patAge * 8.0)) * exp(-patAge * 4.0) * 0.065
                    glowIntensity = max(glowIntensity, 0.50 * exp(-patAge * 2.5))
                }

                // Pet switch zoom/fade envelope
                let swScale: Float = state.switchActive ? max(0.15, (1.0 - sw.ballAmt * 0.72) * sw.petScale) : 1.0
                let swAlpha: Float = state.switchActive ? max(0.0, min(1.0, 1.0 - sw.ballAmt * 0.95)) : 1.0
                sx *= swScale
                sy *= swScale

                var spU = SpriteUniforms(
                    s0: SIMD4(t, aspect, petCenterNdcY, swAlpha),
                    s1: SIMD4(col, row, Float(entry.cols), Float(entry.rows)),
                    s2: SIMD4(sx, sy, tilt, offY),
                    s3: SIMD4(offX, 0.0, darkF, glowIntensity),
                    s4: SIMD4(tint.x, tint.y, tint.z, tintMix)
                )
                enc.setRenderPipelineState(spPipe)
                enc.setDepthStencilState(depthNoneState)
                enc.setCullMode(.none)
                enc.setFragmentBytes(&spU, length: MemoryLayout<SpriteUniforms>.stride, index: 0)
                enc.setFragmentTexture(entry.texture, index: 0)
                enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6)
            }
        } else {
        // Pass 3a: Active 3D Pet Mesh (mutually exclusive with transition orb — zero depth fighting!)
        if morph < 0.999 {
            let flat = smoothstep(0, 0.62, morph)
            let zScale = 1.0 - 0.95 * flat
            let xyPop = 1.0 + 0.08 * sin(morph * Float.pi)
            let p4 = SIMD4<Float>(state.wiggleX, state.wiggleY, state.whipX, state.whipY)
            let p5 = SIMD4<Float>(state.gazeX, state.gazeY, state.geminiThinkPhase, state.geminiThinkAmp)

            if sw.showOrbOnly {
                // Phase 2: Pure glazed-gummy transition orb (exact same center & R_ndc=0.245 as morphed pets)
                if let orbMesh = getMesh(pet: .ferro, highDetail: highDetail),
                   let ferroPipe = getFerroPipeline() {
                    var orbU = PetUniforms(
                        proj: mat4PerspectiveMetal(fovRad: 28 * Float.pi / 180, aspect: aspect, near: 0.5, far: 20),
                        model: matrix_identity_float4x4,
                        normC0: SIMD4(1, 0, 0, morph),
                        normC1: SIMD4(0, 1, 0, 1.0),
                        normC2: SIMD4(0, 0, 1, sw.orbScale * xyPop),
                        p0: SIMD4(t, 0.008, 1.0, darkF),
                        p1: SIMD4(0.0, 0.0, 0.0, 0.0),
                        p2: SIMD4(tint.x, tint.y, tint.z, tintMix * 0.5),
                        p3: SIMD4((bob + patHop) * 0.55, petCenterNdcY, aspect, growth),
                        p4: SIMD4(0, 0, 0, 0),
                        p5: p5
                    )
                    enc.setRenderPipelineState(ferroPipe)
                    enc.setDepthStencilState(depthWriteState)
                    enc.setFrontFacing(.counterClockwise)
                    enc.setCullMode(.back)
                    enc.setVertexBuffer(orbMesh.vbuf, offset: 0, index: 0)
                    enc.setVertexBytes(&orbU, length: MemoryLayout<PetUniforms>.stride, index: 1)
                    enc.setFragmentBytes(&orbU, length: MemoryLayout<PetUniforms>.stride, index: 1)
                    enc.drawIndexedPrimitives(type: .triangle, indexCount: orbMesh.indexCount, indexType: .uint32, indexBuffer: orbMesh.ibuf, indexBufferOffset: 0)
                }
            } else if let mesh = getMesh(pet: drawPet, highDetail: highDetail) {
                // Phase 1 (old pet morphing INTO sphere) or Phase 3 (new pet blooming OUT of sphere) or Steady
                let ba = sw.ballAmt
                var petU: PetUniforms
                var petPipe: MTLRenderPipelineState?
                switch drawPet {
                case .prism:
                    let gazeRx: Float = state.draggingOrbit ? 0 : (-state.gazeY * 0.22)
                    let gazeRy: Float = state.draggingOrbit ? 0 : (state.gazeX * 0.28)
                    var rx = state.rotX + gazeRx + (state.draggingOrbit || state.autoOrbit ? 0 : state.prismOffRx)
                    var ry = state.rotY + gazeRy + (state.draggingOrbit || state.autoOrbit ? 0 : state.prismSpinY)
                    var rz = patWiggle + (state.draggingOrbit || state.autoOrbit ? 0 : state.prismOffRz)
                    let tx: Float = (state.draggingOrbit || state.autoOrbit) ? 0 : state.prismTx * (1.0 - ba)
                    if flat > 0.001 {
                        let canRx: Float = (state.anglePreset == .gemini) ? 0.0 : -Float.pi * 0.5
                        let canRy: Float = (state.anglePreset == .gemini) ? 0.0 : Float.pi * 0.25
                        rx += (canRx - rx) * flat
                        ry += (canRy - ry) * flat
                        rz *= (1.0 - flat)
                    }
                    let ty = (bob + patHop) * 0.7 + state.prismTyExtra * (1.0 - ba)
                    let tr = buildTurntableMat(rx: rx, ry: ry, rz: rz, tx: tx, ty: ty, tz: -11.4, scale: 0.84 * xyPop * sw.petScale, zScale: zScale)
                    let topMix = smoothstep(0.78, 0.95, tr.topAlign)
                    let flowPhase: Float = state.prismFlowPhase
                    let glowBoost: Float = state.prismGlow
                    petU = PetUniforms(
                        proj: mat4PerspectiveMetal(fovRad: 12 * Float.pi / 180, aspect: aspect, near: 1, far: 30),
                        model: tr.model,
                        normC0: SIMD4(tr.normC0.x, tr.normC0.y, tr.normC0.z, morph),
                        normC1: SIMD4(tr.normC1.x, tr.normC1.y, tr.normC1.z, ba),
                        normC2: SIMD4(tr.normC2.x, tr.normC2.y, tr.normC2.z, 0.350),
                        p0: SIMD4(topMix, flowPhase, glowBoost, darkF),
                        p1: SIMD4(growth, 0, 0, 0),
                        p2: SIMD4(tint.x, tint.y, tint.z, tintMix),
                        p3: SIMD4(t, petCenterNdcY, aspect, 0),
                        p4: p4,
                        p5: p5
                    )
                    petPipe = getPrismPipeline()
                    enc.setCullMode(.none)

                case .ferro:
                    let squish: Float = (patAge >= 0 && patAge < 0.75) ? sin(patAge * 17) * exp(-patAge * 4.5) : 0
                    let ferroScale = (1.0 + (0.472 - 1.0) * ba) * sw.petScale
                    let ferroAmpNow = state.ferroAmp * (1.0 - ba * 0.88) + 0.008 * ba
                    petU = PetUniforms(
                        proj: mat4PerspectiveMetal(fovRad: 28 * Float.pi / 180, aspect: aspect, near: 0.5, far: 20),
                        model: matrix_identity_float4x4,
                        normC0: SIMD4(1, 0, 0, morph),
                        normC1: SIMD4(0, 1, 0, ba),
                        normC2: SIMD4(0, 0, 1, ferroScale),
                        p0: SIMD4(state.ferroPhase, ferroAmpNow, 1.0, darkF),
                        p1: SIMD4(state.ferroSplit * (1.0 - ba), squish * (1.0 - ba), state.rotY + state.ferroSpinY + state.gazeX * 0.35, (state.rotX + 1.16) * 0.6 - state.gazeY * 0.25),
                        p2: SIMD4(tint.x, tint.y, tint.z, tintMix),
                        p3: SIMD4((bob + patHop) * 0.55, petCenterNdcY, aspect, growth),
                        p4: p4,
                        p5: p5
                    )
                    petPipe = getFerroPipeline()
                    enc.setFrontFacing(.counterClockwise)
                    enc.setCullMode(.back)

                case .mobius:
                    var rx = state.rotX + 0.55 - (state.draggingOrbit ? 0 : state.gazeY * 0.20)
                    let ry = state.rotY + state.mobiusSpinY + (state.draggingOrbit ? 0 : state.gazeX * 0.26)
                    var rz = state.mobiusRz
                    if flat > 0.001 {
                        rx += (-0.61 - rx) * flat
                        rz *= (1.0 - flat)
                    }
                    let tr = buildTurntableMat(rx: rx, ry: ry, rz: rz, tx: 0, ty: (bob + patHop) * 0.55, tz: -5.8, scale: 0.76 * xyPop * sw.petScale, zScale: zScale)
                    petU = PetUniforms(
                        proj: mat4PerspectiveMetal(fovRad: 24 * Float.pi / 180, aspect: aspect, near: 0.5, far: 25),
                        model: tr.model,
                        normC0: SIMD4(tr.normC0.x, tr.normC0.y, tr.normC0.z, morph),
                        normC1: SIMD4(tr.normC1.x, tr.normC1.y, tr.normC1.z, ba),
                        normC2: SIMD4(tr.normC2.x, tr.normC2.y, tr.normC2.z, 0.397),
                        p0: SIMD4(0, state.mobiusPulsePhase, 0, darkF),
                        p1: SIMD4(growth, state.mobiusAttention, 1.0, state.mobiusPulseBoost),
                        p2: SIMD4(tint.x, tint.y, tint.z, tintMix),
                        p3: SIMD4(t, petCenterNdcY, aspect, 0),
                        p4: p4,
                        p5: p5
                    )
                    petPipe = getMobiusPipeline()
                    enc.setCullMode(.none)

                case .gemini:
                    // Front-facing plump Gemini Spark — blooms cleanly upright directly out of the orb (zero tilt twist!)
                    let userOffX = state.rotX + 1.16
                    let userOffY = state.rotY - 0.44
                    let gazePitch: Float = state.draggingOrbit ? 0 : (-state.gazeY * 0.34)
                    let gazeYaw: Float = state.draggingOrbit ? 0 : (state.gazeX * 0.38)
                    var rx = userOffX + gazePitch
                    var ry = userOffY + gazeYaw + (state.draggingOrbit ? 0 : state.geminiCelebrateSpinY)
                    let baseRz = patWiggle * 0.8 + (state.draggingOrbit ? 0 : state.geminiSpinZ)
                    let cwSpinRz: Float = state.draggingOrbit ? 0 : -state.geminiCwAngle
                    let rz = baseRz * (1.0 - flat) + cwSpinRz
                    if flat > 0.001 {
                        rx *= (1.0 - flat)
                        ry *= (1.0 - flat)
                    }
                    let ty = (bob + patHop) * 0.65
                    let tr = buildTurntableMat(rx: rx, ry: ry, rz: rz, tx: 0, ty: ty, tz: -11.4, scale: 0.64 * xyPop * sw.petScale, zScale: zScale)
                    let glowBoost: Float = state.state == .streaming ? 0.85 : state.state == .celebrate ? 1.05 : 0.25
                    petU = PetUniforms(
                        proj: mat4PerspectiveMetal(fovRad: 12 * Float.pi / 180, aspect: aspect, near: 1, far: 30),
                        model: tr.model,
                        normC0: SIMD4(tr.normC0.x, tr.normC0.y, tr.normC0.z, morph),
                        normC1: SIMD4(tr.normC1.x, tr.normC1.y, tr.normC1.z, ba),
                        normC2: SIMD4(tr.normC2.x, tr.normC2.y, tr.normC2.z, 0.459),
                        p0: SIMD4(1.0, state.geminiFlowTime, glowBoost, darkF),
                        p1: SIMD4(growth, 0, 0, 0),
                        p2: SIMD4(tint.x, tint.y, tint.z, tintMix),
                        p3: SIMD4(t, petCenterNdcY, aspect, 0),
                        p4: p4,
                        p5: p5
                    )
                    petPipe = getGeminiPipeline()
                    enc.setCullMode(.none)

                case .geminiChan, .nekoChan, .shibaChan, .ghostChan:
                    petPipe = nil
                    petU = PetUniforms(
                        proj: matrix_identity_float4x4, model: matrix_identity_float4x4,
                        normC0: .zero, normC1: .zero, normC2: .zero,
                        p0: .zero, p1: .zero, p2: .zero, p3: .zero, p4: .zero, p5: .zero
                    )
                }

                if let pipe = petPipe {
                    enc.setRenderPipelineState(pipe)
                    enc.setDepthStencilState(depthWriteState)
                    enc.setFrontFacing(.counterClockwise)
                    enc.setVertexBuffer(mesh.vbuf, offset: 0, index: 0)
                    enc.setVertexBytes(&petU, length: MemoryLayout<PetUniforms>.stride, index: 1)
                    enc.setFragmentBytes(&petU, length: MemoryLayout<PetUniforms>.stride, index: 1)
                    enc.drawIndexedPrimitives(type: .triangle, indexCount: mesh.indexCount, indexType: .uint32, indexBuffer: mesh.ibuf, indexBufferOffset: 0)
                }
            }
        }

        // Pass 3b: Ultra-low-power 2D Pixel Art Sprite (+ Holographic Scanline during 3D <-> 2D morph)
        if morph > 0.001, let pixPipe = getPixel2dPipeline() {
            let petIdF: Float
            switch drawPet {
            case .prism: petIdF = 0
            case .ferro: petIdF = 1
            case .mobius: petIdF = 2
            case .gemini: petIdF = 3
            case .geminiChan, .nekoChan, .shibaChan, .ghostChan: petIdF = 0
            }
            let stateIdF: Float
            switch state.state {
            case .idle: stateIdF = 0
            case .thinking: stateIdF = 1
            case .streaming: stateIdF = 2
            case .attention: stateIdF = 3
            case .celebrate: stateIdF = 4
            case .error: stateIdF = 5
            case .sleep: stateIdF = 6
            }
            let gemF: Float = (state.anglePreset == .gemini) ? 1.0 : 0.0
            let swTF: Float = state.switchActive ? state.switchT : 0.0
            var pixU = PixelUniforms(
                q0: SIMD4(t, petIdF, darkF, petCenterNdcY),
                q1: SIMD4(aspect, morph, state.morphDir, gemF),
                q2: SIMD4(bob + patHop, stateIdF, patAge, tintMix),
                q3: SIMD4(state.geminiCwAngle, state.geminiFlowTime, state.geminiThinkAmp, swTF)
            )
            enc.setRenderPipelineState(pixPipe)
            enc.setDepthStencilState(depthNoneState)
            enc.setCullMode(.none)
            enc.setFragmentBytes(&pixU, length: MemoryLayout<PixelUniforms>.stride, index: 0)
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6)
        }
        } // end geometric pet else branch

        // Pass 4: Front subagent orbiters
        if !frontInsts.isEmpty, let orbPipe = getOrbiterPipeline() {
            enc.setRenderPipelineState(orbPipe)
            enc.setDepthStencilState(depthNoneState)
            enc.setCullMode(.none)
            enc.setVertexBytes(frontInsts, length: MemoryLayout<OrbiterInstance>.stride * frontInsts.count, index: 0)
            enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6, instanceCount: frontInsts.count)
        }

        enc.endEncoding()
        cmdBuf.present(drawable)
        cmdBuf.commit()
    }

    // MARK: - Mouse & Keyboard Interactions

    override func mouseDown(with event: NSEvent) {
        if event.modifierFlags.contains(.option) {
            state.draggingOrbit = true
            lastDragPoint = event.locationInWindow
            wake()
            return
        }
        mouseDownPoint = event.locationInWindow
        lastDragPoint = event.locationInWindow
    }

    override func mouseDragged(with event: NSEvent) {
        if state.draggingOrbit {
            let cur = event.locationInWindow
            let dx = Float(cur.x - lastDragPoint.x)
            let dy = Float(lastDragPoint.y - cur.y)
            lastDragPoint = cur
            state.autoOrbit = false
            state.targetRotY += dx * 0.014
            state.targetRotX += dy * 0.014
            state.rotY = state.targetRotY
            state.rotX = state.targetRotX
            wake()
            return
        }
        if let down = mouseDownPoint {
            let cur = event.locationInWindow
            if hypot(cur.x - down.x, cur.y - down.y) > 3 {
                mouseDownPoint = nil
                window?.performDrag(with: event)
            }
        }
    }

    override func mouseUp(with event: NSEvent) {
        if state.draggingOrbit {
            state.draggingOrbit = false
            return
        }
        guard let down = mouseDownPoint else { return }
        mouseDownPoint = nil

        let nx = max(-1.0, min(1.0, Float((down.x - bounds.width * 0.5) / max(1, bounds.width * 0.35))))
        let ny = max(-1.0, min(1.0, Float((down.y - bounds.height * 0.42) / max(1, bounds.height * 0.35))))

        let now = CACurrentMediaTime()
        let isDouble = (now - lastClickAt) < 0.34
        lastClickAt = now

        if isDouble {
            // Double-click any pet: bring Antigravity to front & jump to stateful conversation (error / attention / done / active)
            emitIpcEvent(["event": "activate_host", "reason": "double_click", "state": state.state.rawValue])
            activateAntigravityApp()
            state.triggerPat(nx: nx, ny: ny, showBubble: false)
        } else if state.state.isPersistentBubble {
            // Single-click while a persistent alert bubble is active: immediately raise corresponding Antigravity window & clear notice
            emitIpcEvent(["event": "activate_host", "reason": state.state.rawValue, "state": state.state.rawValue])
            activateAntigravityApp()
            state.triggerPat(nx: nx, ny: ny, showBubble: false)
        } else {
            // Single-click: bouncy directional gummy poke
            emitIpcEvent(["event": "pat", "pet": state.pet.rawValue, "state": state.state.rawValue])
            state.triggerPat(nx: nx, ny: ny, showBubble: true)
        }
        wake()
    }

    override func rightMouseDown(with event: NSEvent) {
        rightDownPoint = event.locationInWindow
        lastDragPoint = event.locationInWindow
        rightDragged = false
    }

    override func rightMouseDragged(with event: NSEvent) {
        let cur = event.locationInWindow
        if let down = rightDownPoint, !rightDragged && hypot(cur.x - down.x, cur.y - down.y) > 3 {
            rightDragged = true
            state.draggingOrbit = true
        }
        if rightDragged {
            let dx = Float(cur.x - lastDragPoint.x)
            let dy = Float(lastDragPoint.y - cur.y)
            lastDragPoint = cur
            state.autoOrbit = false
            state.targetRotY += dx * 0.014
            state.targetRotX += dy * 0.014
            state.rotY = state.targetRotY
            state.rotX = state.targetRotX
            wake()
        }
    }

    override func rightMouseUp(with event: NSEvent) {
        state.draggingOrbit = false
        let wasDrag = rightDragged
        rightDownPoint = nil
        rightDragged = false
        if !wasDrag {
            NSMenu.popUpContextMenu(buildContextMenu(), with: event, for: self)
        }
    }

    override func keyDown(with event: NSEvent) {
        // Pet window does not steal focus and never quits on single keys (Esc/Q) to prevent accidental
        // dismissal while typing; quitting is exclusively triggered via the right-click context menu.
        guard let chars = event.charactersIgnoringModifiers else { return }
        if event.keyCode == 48 { // Tab
            selectPet(state.pet.next(devMode: state.devMode))
            return
        }
        switch chars {
        case "1": selectPet(.prism)
        case "2": selectPet(.gemini)
        case "3": selectPet(.ferro)
        case "4": selectPet(.mobius)
        case "5": if state.devMode { selectPet(.geminiChan) }
        case "6": if state.devMode { selectPet(.nekoChan) }
        case "7": if state.devMode { selectPet(.shibaChan) }
        case "8": if state.devMode { selectPet(.ghostChan) }
        case "g", "G": flipPrismAngle()
        case "p", "P": togglePowerTier()
        case "[": applySizePreset(max(0, sizeIndex - 1))
        case "]": applySizePreset(min(sizePresets.count - 1, sizeIndex + 1))
        default: break
        }
    }

    // MARK: - Actions & Native macOS Context Menu

    func selectPet(_ pet: PetId) {
        state.switchToPet(pet, immediate: false)
        state.showTempBubble(pet.displayName(state.locale), duration: 1.4)
        emitIpcEvent(["event": "pet_changed", "pet": pet.rawValue])
        wake()
    }

    func flipPrismAngle() {
        guard state.pet == .prism && state.powerTier != .battery else { return }
        let next: AnglePreset = (state.anglePreset == .gemini) ? .paws : .gemini
        state.setAnglePreset(next)
        state.showTempBubble(state.angleBubble(next), duration: 1.6)
        wake()
    }

    func setPowerMode(_ mode: String) {
        if mode == "auto" {
            state.powerManual = false
            state.powerTier = detectMacOnBattery() ? .battery : .ac
            state.showTempBubble(state.powerBubble(auto: true), duration: 1.8)
            emitIpcEvent(["event": "power_changed", "tier": state.powerTier.rawValue, "mode": "auto", "manual": false])
        } else if mode == "ac" {
            state.powerManual = true
            state.powerTier = .ac
            state.showTempBubble(state.powerBubble(auto: false), duration: 1.8)
            emitIpcEvent(["event": "power_changed", "tier": "ac", "mode": "ac", "manual": true])
        } else {
            state.powerManual = true
            state.powerTier = .battery
            state.showTempBubble(state.powerBubble(auto: false), duration: 1.8)
            emitIpcEvent(["event": "power_changed", "tier": "battery", "mode": "battery", "manual": true])
        }
        wake()
    }

    func togglePowerTier() {
        setPowerMode(state.powerTier == .ac ? "battery" : "ac")
    }

    func applySizePreset(_ idx: Int) {
        sizeIndex = max(0, min(sizePresets.count - 1, idx))
        let (w, h) = sizePresets[sizeIndex]
        if let win = window {
            var frame = win.frame
            let dx = (frame.width - w) * 0.5
            let dy = (frame.height - h) * 0.5
            frame = NSRect(x: frame.origin.x + dx, y: frame.origin.y + dy, width: w, height: h)
            win.setFrame(frame, display: true, animate: false)
        }
        state.showTempBubble(state.sizeLabel(sizeIndex), duration: 1.2)
        onWindowStateChanged?()
        wake()
    }

    private func buildContextMenu() -> NSMenu {
        let loc = state.locale
        let menu = NSMenu()
        let geomPets: [PetId] = [.prism, .gemini, .ferro, .mobius]
        let chibiPets: [PetId] = [.geminiChan, .nekoChan, .shibaChan, .ghostChan]
        for p in geomPets {
            let item = NSMenuItem(title: p.displayName(loc), action: #selector(menuSelectPet(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = p.rawValue
            item.state = (state.pet == p) ? .on : .off
            menu.addItem(item)
        }
        if state.devMode {
            menu.addItem(.separator())
            for p in chibiPets {
                let item = NSMenuItem(title: p.displayName(loc), action: #selector(menuSelectPet(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = p.rawValue
                item.state = (state.pet == p) ? .on : .off
                menu.addItem(item)
            }
        }
        menu.addItem(.separator())

        let sizeMenu = NSMenu()
        for idx in 0..<sizePresets.count {
            let it = NSMenuItem(title: state.sizeLabel(idx), action: #selector(menuSelectSize(_:)), keyEquivalent: "")
            it.target = self
            it.tag = idx
            it.state = (sizeIndex == idx) ? .on : .off
            sizeMenu.addItem(it)
        }
        let sizeRootTitle: String = (loc == .en) ? "Pet Size" : (loc == .zhHant ? "桌寵尺寸" : "桌宠尺寸")
        let sizeRoot = NSMenuItem(title: sizeRootTitle, action: nil, keyEquivalent: "")
        sizeRoot.submenu = sizeMenu
        menu.addItem(sizeRoot)

        let modeMenu = NSMenu()
        let autoCur = (state.powerTier == .ac) ? "3D" : "2D"
        let autoLabel: String
        let acLabel: String
        let batLabel: String
        let modeRootTitle: String
        switch loc {
        case .zhHans:
            autoLabel = "跟随系统（当前 \(autoCur)）"
            acLabel = "3D 光影（\(state.displayHz)Hz）"
            batLabel = "2D 像素省电"
            modeRootTitle = "渲染模式"
        case .zhHant:
            autoLabel = "跟隨系統（目前 \(autoCur)）"
            acLabel = "3D 光影（\(state.displayHz)Hz）"
            batLabel = "2D 像素省電"
            modeRootTitle = "渲染模式"
        case .en:
            autoLabel = "System (\(autoCur))"
            acLabel = "3D Graphics (\(state.displayHz)Hz)"
            batLabel = "2D Pixel Saver"
            modeRootTitle = "Render Mode"
        }
        let modeItems: [(String, String, Bool)] = [
            (autoLabel, "auto", !state.powerManual),
            (acLabel, "ac", state.powerManual && state.powerTier == .ac),
            (batLabel, "battery", state.powerManual && state.powerTier == .battery),
        ]
        for (title, modeKey, checked) in modeItems {
            let it = NSMenuItem(title: title, action: #selector(menuSelectPowerMode(_:)), keyEquivalent: "")
            it.target = self
            it.representedObject = modeKey
            it.state = checked ? .on : .off
            modeMenu.addItem(it)
        }
        let modeRoot = NSMenuItem(title: modeRootTitle, action: nil, keyEquivalent: "")
        modeRoot.submenu = modeMenu
        menu.addItem(modeRoot)

        if state.pet == .prism && state.powerTier != .battery {
            let flipTitle: String = (loc == .en) ? "Switch Side ↔ Gemini View"
                : (loc == .zhHant ? "切換 側視角 ↔ Gemini 視角" : "切换 侧视角 ↔ Gemini 视角")
            let flipItem = NSMenuItem(title: flipTitle, action: #selector(menuFlip), keyEquivalent: "")
            flipItem.target = self
            menu.addItem(flipItem)
        }

        menu.addItem(.separator())
        let openTitle: String = (loc == .en) ? "Open Antigravity" : (loc == .zhHant ? "開啟 Antigravity" : "打开 Antigravity")
        let openHostItem = NSMenuItem(title: openTitle, action: #selector(menuOpenHost), keyEquivalent: "")
        openHostItem.target = self
        menu.addItem(openHostItem)

        let quitTitle: String = (loc == .en) ? "Quit Pet" : (loc == .zhHant ? "結束桌寵" : "退出桌宠")
        let quitItem = NSMenuItem(title: quitTitle, action: #selector(menuQuit), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)
        return menu
    }

    @objc private func menuSelectPet(_ sender: NSMenuItem) {
        if let raw = sender.representedObject as? String, let p = PetId(rawValue: raw) { selectPet(p) }
    }
    @objc private func menuSelectSize(_ sender: NSMenuItem) { applySizePreset(sender.tag) }
    @objc private func menuSelectPowerMode(_ sender: NSMenuItem) {
        if let mode = sender.representedObject as? String { setPowerMode(mode) }
    }
    @objc private func menuFlip() { flipPrismAngle() }
    @objc private func menuOpenHost() {
        emitIpcEvent(["event": "activate_host", "reason": "menu"])
        activateAntigravityApp()
    }
    @objc private func menuQuit() {
        emitIpcEvent(["event": "user_quit"])
        NSApp.terminate(nil)
    }
}

func detectMacOnBattery() -> Bool {
    guard let snap = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
          let kind = IOPSGetProvidingPowerSourceType(snap)?.takeUnretainedValue() as String? else {
        return false
    }
    return kind == kIOPSBatteryPowerValue
}

func detectMacDarkMode() -> Bool {
    UserDefaults.standard.string(forKey: "AppleInterfaceStyle")?.caseInsensitiveCompare("Dark") == .orderedSame
}

func activateAntigravityApp() {
    let ws = NSWorkspace.shared
    if let app = ws.runningApplications.first(where: { $0.localizedName == "Antigravity" }) {
        app.activate(options: [])
    } else if let url = ws.urlForApplication(withBundleIdentifier: "com.google.antigravity") {
        ws.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration(), completionHandler: nil)
    } else {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        task.arguments = ["-a", "Antigravity"]
        try? task.run()
    }
}
