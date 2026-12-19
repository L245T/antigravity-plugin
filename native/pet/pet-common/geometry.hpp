#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace agpet {

constexpr float PI = 3.14159265358979323846f;

struct Vec2 { float x = 0, y = 0; };
struct Vec3 { float x = 0, y = 0, z = 0; };
struct Vec4 { float x = 0, y = 0, z = 0, w = 0; };

struct alignas(16) MeshVertex {
    float pos[3];
    float _pad0 = 0.0f;
    float norm[3];
    float _pad1 = 0.0f;
    float attr[4];
};
static_assert(sizeof(MeshVertex) == 48, "MeshVertex must be 48 bytes");

struct MeshData {
    std::vector<MeshVertex> vertices;
    std::vector<uint32_t> indices;
    size_t triangle_count() const { return indices.size() / 3; }
};

inline float clampf(float x, float lo, float hi) {
    return std::max(lo, std::min(hi, x));
}

inline float smoothstep(float e0, float e1, float x) {
    float t = clampf((x - e0) / (e1 - e0), 0.0f, 1.0f);
    return t * t * (3.0f - 2.0f * t);
}

/// Column-major 4x4 matrix stored as 16 floats (m[col*4 + row])
using Mat4 = std::array<float, 16>;

/// Perspective matrix: depth_zero_to_one = true for D3D11/Metal, false for OpenGL ES [-1, 1]
inline Mat4 mat4_perspective(float fov_rad, float aspect, float near_z, float far_z, bool depth_zero_to_one) {
    float f = 1.0f / std::tan(fov_rad * 0.5f);
    float nf = 1.0f / (near_z - far_z);
    Mat4 m{};
    m[0] = f / aspect;
    m[5] = f;
    m[11] = -1.0f;
    if (depth_zero_to_one) {
        m[10] = far_z * nf;
        m[14] = far_z * near_z * nf;
    } else {
        m[10] = (far_z + near_z) * nf;
        m[14] = 2.0f * far_z * near_z * nf;
    }
    return m;
}

struct TurntableTransform {
    Mat4 model;
    float norm_c0[4];
    float norm_c1[4];
    float norm_c2[4];
    float top_align;
};

inline TurntableTransform build_turntable_mat(
    float rx, float ry, float rz, float tx, float ty, float tz, float scale, float z_scale = 1.0f
) {
    float sx = std::sin(rx), cx = std::cos(rx);
    float s_spin = std::sin(ry), c_spin = std::cos(ry);
    float sz = std::sin(rz), cz = std::cos(rz);

    float a00 = c_spin, a01 = -s_spin, a02 = 0.0f;
    float a10 = cx * s_spin, a11 = cx * c_spin, a12 = -sx;
    float a20 = sx * s_spin, a21 = sx * c_spin, a22 = cx;

    float m00 = cz * a00 - sz * a10;
    float m01 = cz * a01 - sz * a11;
    float m02 = cz * a02 - sz * a12;
    float m10 = sz * a00 + cz * a10;
    float m11 = sz * a01 + cz * a11;
    float m12 = sz * a02 + cz * a12;
    float m20 = a20, m21 = a21, m22 = a22;

    TurntableTransform tr{};
    tr.model = {
        m00 * scale, m10 * scale, m20 * scale * z_scale, 0.0f,
        m01 * scale, m11 * scale, m21 * scale * z_scale, 0.0f,
        m02 * scale, m12 * scale, m22 * scale * z_scale, 0.0f,
        tx,          ty,          tz,                    1.0f
    };
    tr.norm_c0[0] = m00; tr.norm_c0[1] = m10; tr.norm_c0[2] = m20; tr.norm_c0[3] = 0.0f;
    tr.norm_c1[0] = m01; tr.norm_c1[1] = m11; tr.norm_c1[2] = m21; tr.norm_c1[3] = 0.0f;
    tr.norm_c2[0] = m02; tr.norm_c2[1] = m12; tr.norm_c2[2] = m22; tr.norm_c2[3] = 0.0f;
    tr.top_align = std::fabs(m22);
    return tr;
}

inline Vec2 cubic_bezier(Vec2 p0, Vec2 p1, Vec2 p2, Vec2 p3, float t) {
    float mt = 1.0f - t;
    float mt2 = mt * mt;
    float t2 = t * t;
    return {
        mt2 * mt * p0.x + 3.0f * mt2 * t * p1.x + 3.0f * mt * t2 * p2.x + t2 * t * p3.x,
        mt2 * mt * p0.y + 3.0f * mt2 * t * p1.y + 3.0f * mt * t2 * p2.y + t2 * t * p3.y
    };
}

inline float sample_lut(const std::vector<Vec2>& lut, float x) {
    float xc = clampf(x, 0.0f, 1.0f);
    for (size_t i = 0; i + 1 < lut.size(); ++i) {
        if (xc >= lut[i].x && xc <= lut[i + 1].x) {
            float d = lut[i + 1].x - lut[i].x;
            float f = std::fabs(d) > 1e-6f ? (xc - lut[i].x) / d : 0.0f;
            return lut[i].y * (1.0f - f) + lut[i + 1].y * f;
        }
    }
    return lut.empty() ? 0.0f : lut.back().y;
}

inline float star_radius(float theta) {
    constexpr float p = 0.49f;
    constexpr float eps = 0.036f;
    float ca = std::fabs(std::cos(theta));
    float sa = std::fabs(std::sin(theta));
    auto term = [](float v) { return std::pow(v * v + eps * eps, p * 0.5f); };
    float raw = std::pow(term(ca) + term(sa), -1.0f / p);
    float norm = std::pow(term(1.0f) + term(0.0f), -1.0f / p);
    return raw / norm;
}

/// Pet #1: 星拱灵 (Official antigravity.svg Dual-Bezier 4-Paw Star Shell)
inline MeshData build_prism_mesh(size_t r_steps, size_t a_steps) {
    constexpr float CX = 55.8659f, Y_TOP = 18.445f, Y_BOT = 95.35f;
    std::vector<Vec2> foot_cap;
    foot_cap.reserve(41);
    float max_foot_x = 94.9492f;
    size_t max_foot_idx = 0;
    for (size_t i = 0; i <= 40; ++i) {
        Vec2 pt = cubic_bezier(
            {89.6992f, 93.695f}, {94.3659f, 97.195f},
            {101.366f, 94.8617f}, {94.9492f, 88.445f},
            static_cast<float>(i) / 40.0f
        );
        if (pt.x > max_foot_x) { max_foot_x = pt.x; max_foot_idx = i; }
        foot_cap.push_back(pt);
    }

    float half_w = max_foot_x - CX;
    float mid_y = (Y_TOP + Y_BOT) * 0.5f;
    float half_h = (Y_BOT - Y_TOP) * 0.5f;

    std::vector<Vec2> outer_lut, inner_lut;
    outer_lut.reserve(145);
    inner_lut.reserve(145);
    for (size_t i = 0; i <= 100; ++i) {
        float t = static_cast<float>(i) / 100.0f;
        Vec2 o = cubic_bezier(
            {55.8659f, 18.445f}, {79.7825f, 18.445f},
            {75.6992f, 69.7783f}, {94.9492f, 88.445f}, t
        );
        outer_lut.push_back({(o.x - CX) / half_w, (mid_y - o.y) / half_h});
        Vec2 inn = cubic_bezier(
            {55.8659f, 59.8617f}, {72.7825f, 59.8617f},
            {71.6159f, 81.445f}, {89.6992f, 93.695f}, t
        );
        inner_lut.push_back({(inn.x - CX) / half_w, (mid_y - inn.y) / half_h});
    }
    for (size_t i = 1; i <= max_foot_idx; ++i) {
        inner_lut.push_back({(foot_cap[i].x - CX) / half_w, (mid_y - foot_cap[i].y) / half_h});
    }
    for (size_t i = foot_cap.size() - 2; i >= max_foot_idx; --i) {
        outer_lut.push_back({(foot_cap[i].x - CX) / half_w, (mid_y - foot_cap[i].y) / half_h});
        if (i == max_foot_idx) break;
    }

    float scale_z = 0.7071f * (half_h / half_w) * 1.06f;
    size_t half_count = (r_steps + 1) * (a_steps + 1);
    size_t stride_a = a_steps + 1;

    MeshData md;
    md.vertices.reserve(half_count * 2);
    md.indices.reserve(r_steps * a_steps * 12);

    for (float side : {1.0f, -1.0f}) {
        uint32_t base = static_cast<uint32_t>(md.vertices.size());
        for (size_t ir = 0; ir <= r_steps; ++ir) {
            float s = std::sin((static_cast<float>(ir) / static_cast<float>(r_steps)) * PI * 0.5f);
            for (size_t ia = 0; ia <= a_steps; ++ia) {
                float theta = (static_cast<float>(ia) / static_cast<float>(a_steps)) * PI * 2.0f;
                float r_max = star_radius(theta);
                float u = s * r_max * std::cos(theta);
                float v = s * r_max * std::sin(theta);

                float r = std::min(1.0f, std::hypot(u, v));
                float r_outer = std::min(1.0f, r * (1.05f - 0.05f * r));
                float z_top = sample_lut(outer_lut, r_outer) * scale_z;
                float bterm = std::max(0.0f, 1.0f - r * 1.35f);
                float belly_lift = 0.11f * scale_z * bterm * bterm;
                float z_bot = std::min(z_top - 0.008f, sample_lut(inner_lut, r) * scale_z + belly_lift);
                float z_mid = 0.5f * (z_top + z_bot);
                float half_t = std::max(0.002f, 0.5f * (z_top - z_bot));

                float paw_tip_mix = smoothstep(0.58f, 0.92f, r);
                float bevel_pow = 7.0f * (1.0f - paw_tip_mix) + 2.0f * paw_tip_mix;
                float rim = (ir == r_steps) ? 0.0f : std::pow(std::max(0.0f, 1.0f - std::pow(s, bevel_pow)), 0.46f);
                float z = z_mid + side * half_t * rim;

                MeshVertex mv{};
                mv.pos[0] = u; mv.pos[1] = v; mv.pos[2] = z;
                mv.attr[0] = u; mv.attr[1] = v; mv.attr[2] = side; mv.attr[3] = s;
                md.vertices.push_back(mv);
            }
        }
        for (size_t ir = 0; ir < r_steps; ++ir) {
            for (size_t ia = 0; ia < a_steps; ++ia) {
                uint32_t i00 = base + static_cast<uint32_t>(ir * stride_a + ia);
                uint32_t i10 = base + static_cast<uint32_t>((ir + 1) * stride_a + ia);
                uint32_t i01 = base + static_cast<uint32_t>(ir * stride_a + ia + 1);
                uint32_t i11 = base + static_cast<uint32_t>((ir + 1) * stride_a + ia + 1);
                if (side > 0.0f) {
                    md.indices.insert(md.indices.end(), {i00, i10, i11, i00, i11, i01});
                } else {
                    md.indices.insert(md.indices.end(), {i00, i11, i10, i00, i01, i11});
                }
            }
        }
    }

    // Smooth vertex normals + weld poles, azimuthal seams & rim seam
    for (size_t i = 0; i + 2 < md.indices.size(); i += 3) {
        size_t a = md.indices[i], b = md.indices[i + 1], c = md.indices[i + 2];
        const auto& pa = md.vertices[a].pos;
        const auto& pb = md.vertices[b].pos;
        const auto& pc = md.vertices[c].pos;
        float abx = pb[0] - pa[0], aby = pb[1] - pa[1], abz = pb[2] - pa[2];
        float acx = pc[0] - pa[0], acy = pc[1] - pa[1], acz = pc[2] - pa[2];
        float nx = aby * acz - abz * acy;
        float ny = abz * acx - abx * acz;
        float nz = abx * acy - aby * acx;
        for (size_t idx : {a, b, c}) {
            md.vertices[idx].norm[0] += nx;
            md.vertices[idx].norm[1] += ny;
            md.vertices[idx].norm[2] += nz;
        }
    }

    for (size_t half = 0; half < 2; ++half) {
        size_t off = half * half_count;
        float sx = 0, sy = 0, sz = 0;
        for (size_t ia = 0; ia <= a_steps; ++ia) {
            sx += md.vertices[off + ia].norm[0];
            sy += md.vertices[off + ia].norm[1];
            sz += md.vertices[off + ia].norm[2];
        }
        for (size_t ia = 0; ia <= a_steps; ++ia) {
            md.vertices[off + ia].norm[0] = sx;
            md.vertices[off + ia].norm[1] = sy;
            md.vertices[off + ia].norm[2] = sz;
        }
        for (size_t ir = 0; ir <= r_steps; ++ir) {
            size_t k0 = off + ir * stride_a;
            size_t k1 = k0 + a_steps;
            for (int m = 0; m < 3; ++m) {
                float sum = md.vertices[k0].norm[m] + md.vertices[k1].norm[m];
                md.vertices[k0].norm[m] = sum;
                md.vertices[k1].norm[m] = sum;
            }
        }
    }
    for (size_t ia = 0; ia <= a_steps; ++ia) {
        size_t kt = r_steps * stride_a + ia;
        size_t kb = half_count + r_steps * stride_a + ia;
        for (int m = 0; m < 3; ++m) {
            float sum = md.vertices[kt].norm[m] + md.vertices[kb].norm[m];
            md.vertices[kt].norm[m] = sum;
            md.vertices[kb].norm[m] = sum;
        }
    }
    for (auto& v : md.vertices) {
        float l = std::sqrt(v.norm[0] * v.norm[0] + v.norm[1] * v.norm[1] + v.norm[2] * v.norm[2]);
        if (l > 1e-6f) { v.norm[0] /= l; v.norm[1] /= l; v.norm[2] /= l; }
    }
    return md;
}

/// Pet #2: 流光灵珠 (CCW Outward UV-Sphere)
inline MeshData build_ferro_mesh(size_t rings, size_t segs) {
    MeshData md;
    md.vertices.reserve((rings + 1) * (segs + 1));
    md.indices.reserve(rings * segs * 6);
    for (size_t r = 0; r <= rings; ++r) {
        float phi = (static_cast<float>(r) / static_cast<float>(rings)) * PI;
        float sp = std::sin(phi), cp = std::cos(phi);
        for (size_t s = 0; s <= segs; ++s) {
            float th = (static_cast<float>(s) / static_cast<float>(segs)) * PI * 2.0f;
            float nx = sp * std::cos(th), ny = cp, nz = sp * std::sin(th);
            MeshVertex mv{};
            mv.pos[0] = nx; mv.pos[1] = ny; mv.pos[2] = nz;
            mv.norm[0] = nx; mv.norm[1] = ny; mv.norm[2] = nz;
            mv.attr[0] = static_cast<float>(s) / static_cast<float>(segs);
            mv.attr[1] = static_cast<float>(r) / static_cast<float>(rings);
            md.vertices.push_back(mv);
        }
    }
    size_t stride_s = segs + 1;
    for (size_t r = 0; r < rings; ++r) {
        for (size_t s = 0; s < segs; ++s) {
            uint32_t i00 = static_cast<uint32_t>(r * stride_s + s);
            uint32_t i10 = static_cast<uint32_t>((r + 1) * stride_s + s);
            uint32_t i01 = static_cast<uint32_t>(r * stride_s + s + 1);
            uint32_t i11 = static_cast<uint32_t>((r + 1) * stride_s + s + 1);
            md.indices.insert(md.indices.end(), {i00, i11, i10, i00, i01, i11});
        }
    }
    return md;
}

/// Pet #3: 莫比乌斯环 (Trefoil Ribbon + Levitating Core Pearl)
inline MeshData build_mobius_mesh(size_t u_steps, size_t v_steps, size_t core_rings, size_t core_segs) {
    auto knot_pos = [](float u) -> Vec3 {
        return {
            (std::sin(u) + 2.0f * std::sin(2.0f * u)) * 0.30f,
            (std::cos(u) - 2.0f * std::cos(2.0f * u)) * 0.30f,
            -std::sin(3.0f * u) * 0.34f
        };
    };

    MeshData md;
    md.vertices.reserve((u_steps + 1) * (v_steps + 1) + (core_rings + 1) * (core_segs + 1));
    md.indices.reserve((u_steps * v_steps + core_rings * core_segs) * 6);

    for (size_t iu = 0; iu <= u_steps; ++iu) {
        float u = (static_cast<float>(iu) / static_cast<float>(u_steps)) * PI * 2.0f;
        Vec3 p = knot_pos(u), pn = knot_pos(u + 0.01f), pp = knot_pos(u - 0.01f);
        float tx = pn.x - pp.x, ty = pn.y - pp.y, tz = pn.z - pp.z;
        float tl = std::max(1e-6f, std::sqrt(tx * tx + ty * ty + tz * tz));
        tx /= tl; ty /= tl; tz /= tl;

        float ux = (std::fabs(tz) > 0.92f) ? 1.0f : 0.0f;
        float uy = 0.0f;
        float uz = (std::fabs(tz) > 0.92f) ? 0.0f : 1.0f;
        float bx = ty * uz - tz * uy, by = tz * ux - tx * uz, bz = tx * uy - ty * ux;
        float bl = std::max(1e-6f, std::sqrt(bx * bx + by * by + bz * bz));
        bx /= bl; by /= bl; bz /= bl;
        float nx0 = by * tz - bz * ty, ny0 = bz * tx - bx * tz, nz0 = bx * ty - by * tx;

        float ct = std::cos(u * 1.5f), st = std::sin(u * 1.5f);
        float r1x = nx0 * ct + bx * st, r1y = ny0 * ct + by * st, r1z = nz0 * ct + bz * st;
        float r2x = -nx0 * st + bx * ct, r2y = -ny0 * st + by * ct, r2z = -nz0 * st + bz * ct;

        for (size_t iv = 0; iv <= v_steps; ++iv) {
            float v = (static_cast<float>(iv) / static_cast<float>(v_steps)) * PI * 2.0f;
            float cv = std::cos(v), sv = std::sin(v);
            constexpr float rx = 0.165f, ry = 0.062f;
            MeshVertex mv{};
            mv.pos[0] = p.x + r1x * cv * rx + r2x * sv * ry;
            mv.pos[1] = p.y + r1y * cv * rx + r2y * sv * ry;
            mv.pos[2] = p.z + r1z * cv * rx + r2z * sv * ry;
            float nnx = r1x * cv / rx + r2x * sv / ry;
            float nny = r1y * cv / rx + r2y * sv / ry;
            float nnz = r1z * cv / rx + r2z * sv / ry;
            float nl = std::max(1e-6f, std::sqrt(nnx * nnx + nny * nny + nnz * nnz));
            mv.norm[0] = nnx / nl; mv.norm[1] = nny / nl; mv.norm[2] = nnz / nl;
            mv.attr[0] = static_cast<float>(iu) / static_cast<float>(u_steps);
            mv.attr[1] = static_cast<float>(iv) / static_cast<float>(v_steps);
            mv.attr[2] = 0.0f;
            md.vertices.push_back(mv);
        }
    }
    size_t stride_v = v_steps + 1;
    for (size_t iu = 0; iu < u_steps; ++iu) {
        for (size_t iv = 0; iv < v_steps; ++iv) {
            uint32_t i00 = static_cast<uint32_t>(iu * stride_v + iv);
            uint32_t i10 = static_cast<uint32_t>((iu + 1) * stride_v + iv);
            uint32_t i01 = static_cast<uint32_t>(iu * stride_v + iv + 1);
            uint32_t i11 = static_cast<uint32_t>((iu + 1) * stride_v + iv + 1);
            md.indices.insert(md.indices.end(), {i00, i10, i11, i00, i11, i01});
        }
    }

    uint32_t base = static_cast<uint32_t>(md.vertices.size());
    constexpr float radius = 0.21f;
    for (size_t r = 0; r <= core_rings; ++r) {
        float phi = (static_cast<float>(r) / static_cast<float>(core_rings)) * PI;
        float sp = std::sin(phi), cp = std::cos(phi);
        for (size_t s = 0; s <= core_segs; ++s) {
            float th = (static_cast<float>(s) / static_cast<float>(core_segs)) * PI * 2.0f;
            float nx = sp * std::cos(th), ny = sp * std::sin(th), nz = cp;
            MeshVertex mv{};
            mv.pos[0] = nx * radius; mv.pos[1] = ny * radius; mv.pos[2] = nz * radius;
            mv.norm[0] = nx; mv.norm[1] = ny; mv.norm[2] = nz;
            mv.attr[0] = static_cast<float>(s) / static_cast<float>(core_segs);
            mv.attr[1] = static_cast<float>(r) / static_cast<float>(core_rings);
            mv.attr[2] = 1.0f;
            md.vertices.push_back(mv);
        }
    }
    size_t stride_c = core_segs + 1;
    for (size_t r = 0; r < core_rings; ++r) {
        for (size_t s = 0; s < core_segs; ++s) {
            uint32_t i00 = base + static_cast<uint32_t>(r * stride_c + s);
            uint32_t i10 = base + static_cast<uint32_t>((r + 1) * stride_c + s);
            uint32_t i01 = base + static_cast<uint32_t>(r * stride_c + s + 1);
            uint32_t i11 = base + static_cast<uint32_t>((r + 1) * stride_c + s + 1);
            md.indices.insert(md.indices.end(), {i00, i10, i11, i00, i11, i01});
        }
    }
    return md;
}

inline float gemini_spark_radius(float theta) {
    // Rounded 4-pointed superellipse matching Google Gemini Agent's plump gummy spark silhouette
    constexpr float p = 0.52f;
    constexpr float eps = 0.074f;
    float ca = std::fabs(std::cos(theta));
    float sa = std::fabs(std::sin(theta));
    auto term = [](float v) { return std::pow(v * v + eps * eps, p * 0.5f); };
    float raw = std::pow(term(ca) + term(sa), -1.0f / p);
    float norm = std::pow(term(1.0f) + term(0.0f), -1.0f / p);
    return raw / norm;
}

/// Pet #4: 双子星芒 / Gemini Spark (Plump 3D Glazed-Gummy 4-Point Spark)
inline MeshData build_gemini_mesh(size_t r_steps, size_t a_steps) {
    MeshData md;
    const size_t half_count = (r_steps + 1) * (a_steps + 1);
    const size_t stride_a = a_steps + 1;
    md.vertices.reserve(half_count * 2);
    md.indices.reserve(r_steps * a_steps * 12);

    constexpr float max_half_depth = 0.34f;
    const float sides[2] = {1.0f, -1.0f};
    for (float side : sides) {
        const uint32_t base = static_cast<uint32_t>(md.vertices.size());
        for (size_t ir = 0; ir <= r_steps; ++ir) {
            float t = static_cast<float>(ir) / static_cast<float>(r_steps);
            float s = std::sin(t * PI * 0.5f);
            float radial_blend = smoothstep(0.12f, 0.72f, s);
            for (size_t ia = 0; ia <= a_steps; ++ia) {
                float theta = (static_cast<float>(ia) / static_cast<float>(a_steps)) * PI * 2.0f;
                float r_max = gemini_spark_radius(theta);
                float u = s * r_max * std::cos(theta);
                float v = s * r_max * std::sin(theta);
                float r = std::min(1.0f, std::hypot(u, v));

                float edge_rem = std::max(0.0f, 1.0f - s * s);
                float dome = (ir == r_steps) ? 0.0f : std::pow(edge_rem, 0.44f);
                float arm_keep = 1.0f + radial_blend * (0.14f * smoothstep(0.38f, 0.94f, r_max) - 0.06f);
                float center_pillow = 0.84f + 0.16f * std::exp(-r * r * 1.35f);
                float z = side * max_half_depth * dome * arm_keep * center_pillow;

                MeshVertex mv{};
                mv.pos[0] = u; mv.pos[1] = v; mv.pos[2] = z;
                mv.norm[0] = 0.0f; mv.norm[1] = 0.0f; mv.norm[2] = 0.0f;
                mv.attr[0] = u; mv.attr[1] = v; mv.attr[2] = side; mv.attr[3] = 1.0f - s;
                md.vertices.push_back(mv);
            }
        }
        for (size_t ir = 0; ir < r_steps; ++ir) {
            for (size_t ia = 0; ia < a_steps; ++ia) {
                uint32_t i00 = base + static_cast<uint32_t>(ir * stride_a + ia);
                uint32_t i10 = base + static_cast<uint32_t>((ir + 1) * stride_a + ia);
                uint32_t i01 = base + static_cast<uint32_t>(ir * stride_a + ia + 1);
                uint32_t i11 = base + static_cast<uint32_t>((ir + 1) * stride_a + ia + 1);
                if (side > 0.0f) {
                    md.indices.insert(md.indices.end(), {i00, i10, i11, i00, i11, i01});
                } else {
                    md.indices.insert(md.indices.end(), {i00, i11, i10, i00, i01, i11});
                }
            }
        }
    }

    // Smooth vertex normals + weld center poles, azimuthal seams & rim seam
    for (size_t i = 0; i < md.indices.size(); i += 3) {
        size_t a = md.indices[i], b = md.indices[i + 1], c = md.indices[i + 2];
        float abx = md.vertices[b].pos[0] - md.vertices[a].pos[0];
        float aby = md.vertices[b].pos[1] - md.vertices[a].pos[1];
        float abz = md.vertices[b].pos[2] - md.vertices[a].pos[2];
        float acx = md.vertices[c].pos[0] - md.vertices[a].pos[0];
        float acy = md.vertices[c].pos[1] - md.vertices[a].pos[1];
        float acz = md.vertices[c].pos[2] - md.vertices[a].pos[2];
        float nx = aby * acz - abz * acy;
        float ny = abz * acx - abx * acz;
        float nz = abx * acy - aby * acx;
        for (size_t idx : {a, b, c}) {
            md.vertices[idx].norm[0] += nx;
            md.vertices[idx].norm[1] += ny;
            md.vertices[idx].norm[2] += nz;
        }
    }
    for (size_t half = 0; half < 2; ++half) {
        size_t off = half * half_count;
        float sx = 0.0f, sy = 0.0f, sz = 0.0f;
        for (size_t ia = 0; ia <= a_steps; ++ia) {
            sx += md.vertices[off + ia].norm[0];
            sy += md.vertices[off + ia].norm[1];
            sz += md.vertices[off + ia].norm[2];
        }
        for (size_t ia = 0; ia <= a_steps; ++ia) {
            md.vertices[off + ia].norm[0] = sx;
            md.vertices[off + ia].norm[1] = sy;
            md.vertices[off + ia].norm[2] = sz;
        }
        for (size_t ir = 0; ir <= r_steps; ++ir) {
            size_t k0 = off + ir * stride_a;
            size_t k1 = k0 + a_steps;
            for (int c = 0; c < 3; ++c) {
                float s = md.vertices[k0].norm[c] + md.vertices[k1].norm[c];
                md.vertices[k0].norm[c] = s;
                md.vertices[k1].norm[c] = s;
            }
        }
    }
    for (size_t ia = 0; ia <= a_steps; ++ia) {
        size_t kt = r_steps * stride_a + ia;
        size_t kb = half_count + r_steps * stride_a + ia;
        for (int c = 0; c < 3; ++c) {
            float s = md.vertices[kt].norm[c] + md.vertices[kb].norm[c];
            md.vertices[kt].norm[c] = s;
            md.vertices[kb].norm[c] = s;
        }
    }
    for (auto& v : md.vertices) {
        float l = std::sqrt(v.norm[0] * v.norm[0] + v.norm[1] * v.norm[1] + v.norm[2] * v.norm[2]);
        if (l > 1e-6f) {
            v.norm[0] /= l; v.norm[1] /= l; v.norm[2] /= l;
        }
    }
    return md;
}

} // namespace agpet
