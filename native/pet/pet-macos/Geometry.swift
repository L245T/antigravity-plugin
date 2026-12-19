import Foundation
import simd

struct MeshVertex {
    var pos: SIMD3<Float>
    var norm: SIMD3<Float>
    var attr: SIMD4<Float>
}

struct MeshData {
    var vertices: [MeshVertex]
    var indices: [UInt32]
    var triangleCount: Int { indices.count / 3 }
}

@inline(__always)
func smoothstep(_ e0: Float, _ e1: Float, _ x: Float) -> Float {
    let t = max(0, min(1, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
}

/// Column-major Metal perspective projection matrix (NDC Z in [0, 1], right-handed view space).
func mat4PerspectiveMetal(fovRad: Float, aspect: Float, near: Float, far: Float) -> simd_float4x4 {
    let f = 1.0 / tan(fovRad * 0.5)
    let nf = 1.0 / (near - far)
    return simd_float4x4(columns: (
        SIMD4<Float>(f / aspect, 0, 0, 0),
        SIMD4<Float>(0, f, 0, 0),
        SIMD4<Float>(0, 0, far * nf, -1),
        SIMD4<Float>(0, 0, far * near * nf, 0)
    ))
}

struct TurntableTransform {
    var model: simd_float4x4
    var normC0: SIMD4<Float>
    var normC1: SIMD4<Float>
    var normC2: SIMD4<Float>
    var topAlign: Float
}

func buildTurntableMat(rx: Float, ry: Float, rz: Float, tx: Float, ty: Float, tz: Float, scale: Float, zScale: Float = 1.0) -> TurntableTransform {
    let sx = sin(rx), cx = cos(rx)
    let sSpin = sin(ry), cSpin = cos(ry)
    let sz = sin(rz), cz = cos(rz)

    let a00 = cSpin, a01 = -sSpin, a02: Float = 0
    let a10 = cx * sSpin, a11 = cx * cSpin, a12 = -sx
    let a20 = sx * sSpin, a21 = sx * cSpin, a22 = cx

    let m00 = cz * a00 - sz * a10
    let m01 = cz * a01 - sz * a11
    let m02 = cz * a02 - sz * a12
    let m10 = sz * a00 + cz * a10
    let m11 = sz * a01 + cz * a11
    let m12 = sz * a02 + cz * a12
    let m20 = a20, m21 = a21, m22 = a22

    let model = simd_float4x4(columns: (
        SIMD4<Float>(m00 * scale, m10 * scale, m20 * scale * zScale, 0),
        SIMD4<Float>(m01 * scale, m11 * scale, m21 * scale * zScale, 0),
        SIMD4<Float>(m02 * scale, m12 * scale, m22 * scale * zScale, 0),
        SIMD4<Float>(tx, ty, tz, 1)
    ))
    return TurntableTransform(
        model: model,
        normC0: SIMD4<Float>(m00, m10, m20, 0),
        normC1: SIMD4<Float>(m01, m11, m21, 0),
        normC2: SIMD4<Float>(m02, m12, m22, 0),
        topAlign: abs(m22)
    )
}

@inline(__always)
private func cubic(_ p0: SIMD2<Float>, _ p1: SIMD2<Float>, _ p2: SIMD2<Float>, _ p3: SIMD2<Float>, _ t: Float) -> SIMD2<Float> {
    let mt = 1 - t
    let mt2 = mt * mt
    let t2 = t * t
    return mt2 * mt * p0 + 3 * mt2 * t * p1 + 3 * mt * t2 * p2 + t2 * t * p3
}

private func sampleLUT(_ lut: [SIMD2<Float>], _ x: Float) -> Float {
    let xc = max(0, min(1, x))
    for i in 0..<(lut.count - 1) {
        if xc >= lut[i].x && xc <= lut[i + 1].x {
            let denom = lut[i + 1].x - lut[i].x
            let f = abs(denom) > 1e-6 ? (xc - lut[i].x) / denom : 0
            return lut[i].y * (1 - f) + lut[i + 1].y * f
        }
    }
    return lut.last?.y ?? 0
}

@inline(__always)
private func starRadius(_ theta: Float) -> Float {
    let p: Float = 0.49
    let eps: Float = 0.036
    let ca = abs(cos(theta))
    let sa = abs(sin(theta))
    let term: (Float) -> Float = { pow($0 * $0 + eps * eps, p * 0.5) }
    let raw = pow(term(ca) + term(sa), -1.0 / p)
    let norm = pow(term(1) + term(0), -1.0 / p)
    return raw / norm
}

/// Pet #1: 星拱灵 (Official antigravity.svg Dual-Bezier 4-Paw Star Shell)
func buildPrismMesh(rSteps: Int, aSteps: Int) -> MeshData {
    let cx: Float = 55.8659
    let yTop: Float = 18.445
    let yBot: Float = 95.35

    var footCapPts: [SIMD2<Float>] = []
    footCapPts.reserveCapacity(41)
    var maxFootX: Float = 94.9492
    var maxFootIdx = 0
    for i in 0...40 {
        let pt = cubic(
            SIMD2<Float>(89.6992, 93.695),
            SIMD2<Float>(94.3659, 97.195),
            SIMD2<Float>(101.366, 94.8617),
            SIMD2<Float>(94.9492, 88.445),
            Float(i) / 40.0
        )
        if pt.x > maxFootX {
            maxFootX = pt.x
            maxFootIdx = i
        }
        footCapPts.append(pt)
    }

    let halfW = maxFootX - cx
    let midY = (yTop + yBot) * 0.5
    let halfH = (yBot - yTop) * 0.5

    var outerLUT: [SIMD2<Float>] = []
    var innerLUT: [SIMD2<Float>] = []
    outerLUT.reserveCapacity(145)
    innerLUT.reserveCapacity(145)

    for i in 0...100 {
        let t = Float(i) / 100.0
        let o = cubic(
            SIMD2<Float>(55.8659, 18.445),
            SIMD2<Float>(79.7825, 18.445),
            SIMD2<Float>(75.6992, 69.7783),
            SIMD2<Float>(94.9492, 88.445),
            t
        )
        outerLUT.append(SIMD2<Float>((o.x - cx) / halfW, (midY - o.y) / halfH))
        let inn = cubic(
            SIMD2<Float>(55.8659, 59.8617),
            SIMD2<Float>(72.7825, 59.8617),
            SIMD2<Float>(71.6159, 81.445),
            SIMD2<Float>(89.6992, 93.695),
            t
        )
        innerLUT.append(SIMD2<Float>((inn.x - cx) / halfW, (midY - inn.y) / halfH))
    }
    if maxFootIdx >= 1 {
        for i in 1...maxFootIdx {
            let f = footCapPts[i]
            innerLUT.append(SIMD2<Float>((f.x - cx) / halfW, (midY - f.y) / halfH))
        }
    }
    if footCapPts.count >= 2 && footCapPts.count - 2 >= maxFootIdx {
        for i in stride(from: footCapPts.count - 2, through: maxFootIdx, by: -1) {
            let f = footCapPts[i]
            outerLUT.append(SIMD2<Float>((f.x - cx) / halfW, (midY - f.y) / halfH))
        }
    }

    let scaleZ: Float = 0.7071 * (halfH / halfW) * 1.06
    let halfCount = (rSteps + 1) * (aSteps + 1)
    let strideA = aSteps + 1
    var vertices: [MeshVertex] = []
    var indices: [UInt32] = []
    vertices.reserveCapacity(halfCount * 2)
    indices.reserveCapacity(rSteps * aSteps * 12)

    for side: Float in [1.0, -1.0] {
        let base = UInt32(vertices.count)
        for ir in 0...rSteps {
            let s = sin((Float(ir) / Float(rSteps)) * Float.pi * 0.5)
            for ia in 0...aSteps {
                let theta = (Float(ia) / Float(aSteps)) * Float.pi * 2.0
                let rMax = starRadius(theta)
                let u = s * rMax * cos(theta)
                let v = s * rMax * sin(theta)

                let r = min(1.0, hypot(u, v))
                let rOuter = min(1.0, r * (1.05 - 0.05 * r))
                let zTop = sampleLUT(outerLUT, rOuter) * scaleZ
                let bTerm = max(0, 1 - r * 1.35)
                let bellyLift = 0.11 * scaleZ * bTerm * bTerm
                let zBot = min(zTop - 0.008, sampleLUT(innerLUT, r) * scaleZ + bellyLift)
                let zMid = 0.5 * (zTop + zBot)
                let halfT = max(0.002, 0.5 * (zTop - zBot))

                let pawTipMix = smoothstep(0.58, 0.92, r)
                let bevelPow = 7.0 * (1 - pawTipMix) + 2.0 * pawTipMix
                let rimProfile: Float = (ir == rSteps) ? 0.0 : pow(max(0, 1 - pow(s, bevelPow)), 0.46)
                let z = zMid + side * halfT * rimProfile
                vertices.append(MeshVertex(
                    pos: SIMD3<Float>(u, v, z),
                    norm: .zero,
                    attr: SIMD4<Float>(u, v, side, s)
                ))
            }
        }
        for ir in 0..<rSteps {
            for ia in 0..<aSteps {
                let i00 = base + UInt32(ir * strideA + ia)
                let i10 = base + UInt32((ir + 1) * strideA + ia)
                let i01 = base + UInt32(ir * strideA + ia + 1)
                let i11 = base + UInt32((ir + 1) * strideA + ia + 1)
                if side > 0 {
                    indices.append(contentsOf: [i00, i10, i11, i00, i11, i01])
                } else {
                    indices.append(contentsOf: [i00, i11, i10, i00, i01, i11])
                }
            }
        }
    }

    // Smooth vertex normals + weld poles, azimuthal seams & rim seam
    for i in stride(from: 0, to: indices.count, by: 3) {
        let a = Int(indices[i]), b = Int(indices[i + 1]), c = Int(indices[i + 2])
        let ab = vertices[b].pos - vertices[a].pos
        let ac = vertices[c].pos - vertices[a].pos
        let n = simd_cross(ab, ac)
        vertices[a].norm += n
        vertices[b].norm += n
        vertices[c].norm += n
    }

    for half in 0..<2 {
        let off = half * halfCount
        var sum = SIMD3<Float>.zero
        for ia in 0...aSteps { sum += vertices[off + ia].norm }
        for ia in 0...aSteps { vertices[off + ia].norm = sum }
        for ir in 0...rSteps {
            let k0 = off + ir * strideA
            let k1 = k0 + aSteps
            let s = vertices[k0].norm + vertices[k1].norm
            vertices[k0].norm = s
            vertices[k1].norm = s
        }
    }
    for ia in 0...aSteps {
        let kt = rSteps * strideA + ia
        let kb = halfCount + rSteps * strideA + ia
        let s = vertices[kt].norm + vertices[kb].norm
        vertices[kt].norm = s
        vertices[kb].norm = s
    }
    for i in 0..<vertices.count {
        let l = simd_length(vertices[i].norm)
        if l > 1e-6 { vertices[i].norm /= l }
    }

    return MeshData(vertices: vertices, indices: indices)
}

/// Pet #2: 流光灵珠 (CCW Outward UV-Sphere)
func buildFerroMesh(rings: Int, segs: Int) -> MeshData {
    var vertices: [MeshVertex] = []
    var indices: [UInt32] = []
    vertices.reserveCapacity((rings + 1) * (segs + 1))
    indices.reserveCapacity(rings * segs * 6)

    for r in 0...rings {
        let phi = (Float(r) / Float(rings)) * Float.pi
        let sp = sin(phi), cp = cos(phi)
        for s in 0...segs {
            let th = (Float(s) / Float(segs)) * Float.pi * 2.0
            let n = SIMD3<Float>(sp * cos(th), cp, sp * sin(th))
            vertices.append(MeshVertex(
                pos: n,
                norm: n,
                attr: SIMD4<Float>(Float(s) / Float(segs), Float(r) / Float(rings), 0, 0)
            ))
        }
    }
    let strideS = segs + 1
    for r in 0..<rings {
        for s in 0..<segs {
            let i00 = UInt32(r * strideS + s)
            let i10 = UInt32((r + 1) * strideS + s)
            let i01 = UInt32(r * strideS + s + 1)
            let i11 = UInt32((r + 1) * strideS + s + 1)
            indices.append(contentsOf: [i00, i11, i10, i00, i01, i11])
        }
    }
    return MeshData(vertices: vertices, indices: indices)
}

/// Pet #3: 莫比乌斯环 (Trefoil Ribbon + Levitating Core Pearl)
func buildMobiusMesh(uSteps: Int, vSteps: Int, coreRings: Int, coreSegs: Int) -> MeshData {
    let knotPos: (Float) -> SIMD3<Float> = { u in
        SIMD3<Float>(
            (sin(u) + 2.0 * sin(2.0 * u)) * 0.30,
            (cos(u) - 2.0 * cos(2.0 * u)) * 0.30,
            -sin(3.0 * u) * 0.34
        )
    }

    var vertices: [MeshVertex] = []
    var indices: [UInt32] = []
    vertices.reserveCapacity((uSteps + 1) * (vSteps + 1) + (coreRings + 1) * (coreSegs + 1))
    indices.reserveCapacity((uSteps * vSteps + coreRings * coreSegs) * 6)

    for iu in 0...uSteps {
        let u = (Float(iu) / Float(uSteps)) * Float.pi * 2.0
        let p = knotPos(u)
        let t = simd_normalize(knotPos(u + 0.01) - knotPos(u - 0.01))
        let up = abs(t.z) > 0.92 ? SIMD3<Float>(1, 0, 0) : SIMD3<Float>(0, 0, 1)
        let b = simd_normalize(simd_cross(t, up))
        let n = simd_cross(b, t)

        let ct = cos(u * 1.5), st = sin(u * 1.5)
        let r1 = n * ct + b * st
        let r2 = -n * st + b * ct

        for iv in 0...vSteps {
            let v = (Float(iv) / Float(vSteps)) * Float.pi * 2.0
            let cv = cos(v), sv = sin(v)
            let rx: Float = 0.165, ry: Float = 0.062
            let offset = r1 * (cv * rx) + r2 * (sv * ry)
            let norm = simd_normalize(r1 * (cv / rx) + r2 * (sv / ry))
            vertices.append(MeshVertex(
                pos: p + offset,
                norm: norm,
                attr: SIMD4<Float>(Float(iu) / Float(uSteps), Float(iv) / Float(vSteps), 0, 0)
            ))
        }
    }
    let strideV = vSteps + 1
    for iu in 0..<uSteps {
        for iv in 0..<vSteps {
            let i00 = UInt32(iu * strideV + iv)
            let i10 = UInt32((iu + 1) * strideV + iv)
            let i01 = UInt32(iu * strideV + iv + 1)
            let i11 = UInt32((iu + 1) * strideV + iv + 1)
            indices.append(contentsOf: [i00, i10, i11, i00, i11, i01])
        }
    }

    let base = UInt32(vertices.count)
    let radius: Float = 0.21
    for r in 0...coreRings {
        let phi = (Float(r) / Float(coreRings)) * Float.pi
        let sp = sin(phi), cp = cos(phi)
        for s in 0...coreSegs {
            let th = (Float(s) / Float(coreSegs)) * Float.pi * 2.0
            let n = SIMD3<Float>(sp * cos(th), sp * sin(th), cp)
            vertices.append(MeshVertex(
                pos: n * radius,
                norm: n,
                attr: SIMD4<Float>(Float(s) / Float(coreSegs), Float(r) / Float(coreRings), 1, 0)
            ))
        }
    }
    let strideC = coreSegs + 1
    for r in 0..<coreRings {
        for s in 0..<coreSegs {
            let i00 = base + UInt32(r * strideC + s)
            let i10 = base + UInt32((r + 1) * strideC + s)
            let i01 = base + UInt32(r * strideC + s + 1)
            let i11 = base + UInt32((r + 1) * strideC + s + 1)
            indices.append(contentsOf: [i00, i10, i11, i00, i11, i01])
        }
    }

    return MeshData(vertices: vertices, indices: indices)
}

@inline(__always)
private func geminiSparkRadius(_ theta: Float) -> Float {
    // Rounded 4-pointed superellipse matching Google Gemini Agent's plump gummy spark silhouette
    let p: Float = 0.52
    let eps: Float = 0.074
    let ca = abs(cos(theta))
    let sa = abs(sin(theta))
    let term: (Float) -> Float = { pow($0 * $0 + eps * eps, p * 0.5) }
    let raw = pow(term(ca) + term(sa), -1.0 / p)
    let norm = pow(term(1.0) + term(0.0), -1.0 / p)
    return raw / norm
}

/// Pet #4: 果冻星灵 (Plump 3D Glazed-Gummy Gemini 4-Point Spark)
func buildGeminiMesh(rSteps: Int, aSteps: Int) -> MeshData {
    let halfCount = (rSteps + 1) * (aSteps + 1)
    let strideA = aSteps + 1
    var vertices: [MeshVertex] = []
    var indices: [UInt32] = []
    vertices.reserveCapacity(halfCount * 2)
    indices.reserveCapacity(rSteps * aSteps * 12)

    let maxHalfDepth: Float = 0.34
    for side: Float in [1.0, -1.0] {
        let base = UInt32(vertices.count)
        for ir in 0...rSteps {
            // Smooth radial spacing denser near rounded rim bevel
            let t = Float(ir) / Float(rSteps)
            let s = sin(t * Float.pi * 0.5)
            // C2-smooth radial blend: strictly isotropic dome at center (zero pole pinch!)
            let radialBlend = smoothstep(0.12, 0.72, s)
            for ia in 0...aSteps {
                let theta = (Float(ia) / Float(aSteps)) * Float.pi * 2.0
                let rMax = geminiSparkRadius(theta)
                let u = s * rMax * cos(theta)
                let v = s * rMax * sin(theta)
                let r = min(1.0, hypot(u, v))

                // Plump inflated dome profile + smooth arm-tip volume retention (zero ridge crease)
                let edgeRem = max(0.0, 1.0 - s * s)
                let dome: Float = (ir == rSteps) ? 0.0 : pow(edgeRem, 0.44)
                let armKeep: Float = 1.0 + radialBlend * (0.14 * smoothstep(0.38, 0.94, rMax) - 0.06)
                let centerPillow: Float = 0.84 + 0.16 * exp(-r * r * 1.35)
                let z = side * maxHalfDepth * dome * armKeep * centerPillow

                // attr.xy = intrinsic 2D shape coords, attr.z = side, attr.w = edge proximity (1 center -> 0 rim)
                vertices.append(MeshVertex(
                    pos: SIMD3<Float>(u, v, z),
                    norm: .zero,
                    attr: SIMD4<Float>(u, v, side, 1.0 - s)
                ))
            }
        }
        for ir in 0..<rSteps {
            for ia in 0..<aSteps {
                let i00 = base + UInt32(ir * strideA + ia)
                let i10 = base + UInt32((ir + 1) * strideA + ia)
                let i01 = base + UInt32(ir * strideA + ia + 1)
                let i11 = base + UInt32((ir + 1) * strideA + ia + 1)
                if side > 0 {
                    indices.append(contentsOf: [i00, i10, i11, i00, i11, i01])
                } else {
                    indices.append(contentsOf: [i00, i11, i10, i00, i01, i11])
                }
            }
        }
    }

    // Smooth vertex normals + weld center poles, azimuthal seams & rim seam
    for i in stride(from: 0, to: indices.count, by: 3) {
        let a = Int(indices[i]), b = Int(indices[i + 1]), c = Int(indices[i + 2])
        let ab = vertices[b].pos - vertices[a].pos
        let ac = vertices[c].pos - vertices[a].pos
        let n = simd_cross(ab, ac)
        vertices[a].norm += n
        vertices[b].norm += n
        vertices[c].norm += n
    }
    for half in 0..<2 {
        let off = half * halfCount
        var sum = SIMD3<Float>.zero
        for ia in 0...aSteps { sum += vertices[off + ia].norm }
        for ia in 0...aSteps { vertices[off + ia].norm = sum }
        for ir in 0...rSteps {
            let k0 = off + ir * strideA
            let k1 = k0 + aSteps
            let s = vertices[k0].norm + vertices[k1].norm
            vertices[k0].norm = s
            vertices[k1].norm = s
        }
    }
    for ia in 0...aSteps {
        let kt = rSteps * strideA + ia
        let kb = halfCount + rSteps * strideA + ia
        let s = vertices[kt].norm + vertices[kb].norm
        vertices[kt].norm = s
        vertices[kb].norm = s
    }
    for i in 0..<vertices.count {
        let l = simd_length(vertices[i].norm)
        if l > 1e-6 { vertices[i].norm /= l }
    }
    return MeshData(vertices: vertices, indices: indices)
}
