import Foundation

/// Inline Metal Shading Language (MSL) source compiled once by system Metal runtime.
/// Unified Glazed-Gummy optical pipeline (OKLab chroma-preserving color, Beer-Lambert syrup SSS,
/// studio tapered softbox reflections, spring jelly vertex deformation) across all 4 pets + 10 orbiters.
let METAL_SHADERS_SOURCE = """
#include <metal_stdlib>
using namespace metal;

struct MeshVertex {
    float3 pos;
    float3 norm;
    float4 attr;
};

struct PetUniforms {
    float4x4 proj;
    float4x4 model;
    float4 norm_c0;
    float4 norm_c1;
    float4 norm_c2;
    float4 p0;
    float4 p1;
    float4 p2;
    float4 p3;
    float4 p4; // (wiggleX, wiggleY, whipX, whipY)
    float4 p5; // (gazeX, gazeY, thinkPhase, thinkAmp)
};

struct PetOut {
    float4 clip_pos [[position]];
    float3 view_pos;
    float3 view_norm;
    float3 base_col;
    float2 extra;
    float2 gel_uv;
    float ndc_y;
};

inline float2 rot2(float2 v, float a) {
    float c = cos(a), s = sin(a);
    return float2(c * v.x - s * v.y, s * v.x + c * v.y);
}

inline float blob2(float2 p, float2 c, float2 r) {
    float2 d = (p - c) / r;
    return exp(-dot(d, d) * 1.45);
}

// --- OKLab & sRGB color math for translucent candy-bright Glazed Gummy pigments ---
inline float3 srgb_to_linear(float3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c / 12.92, pow((c + 0.055) / 1.055, float3(2.4)), step(float3(0.04045), c));
}

inline float3 linear_to_srgb(float3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(max(c, float3(1e-7)), float3(1.0 / 2.4)) - 0.055, step(float3(0.0031308), c));
}

inline float3 oklab_to_linear(float3 c) {
    float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
    float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
    float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
    float l = l_ * l_ * l_;
    float m = m_ * m_ * m_;
    float s = s_ * s_ * s_;
    return max(float3(
        +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    ), float3(0.0));
}

inline float3 linear_to_oklab(float3 c) {
    c = max(c, float3(1e-7));
    float l = pow(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1.0 / 3.0);
    float m = pow(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1.0 / 3.0);
    float s = pow(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1.0 / 3.0);
    return float3(
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    );
}

inline float3 oklab_mix_chroma(float3 a_lin, float3 b_lin, float t) {
    t = clamp(t, 0.0, 1.0);
    float3 la = linear_to_oklab(max(a_lin, float3(1e-5)));
    float3 lb = linear_to_oklab(max(b_lin, float3(1e-5)));
    float3 lm = mix(la, lb, t);
    float c_target = mix(length(la.yz), length(lb.yz), t);
    float c_now = length(lm.yz);
    if (c_now > 1e-4) lm.yz *= mix(1.0, c_target / c_now, 0.52);
    return oklab_to_linear(lm);
}

inline float2 hash22(float2 p) {
    float2 p2 = float2(dot(p, float2(127.1, 311.7)), dot(p, float2(269.5, 183.3)));
    return fract(sin(p2) * 43758.5453123);
}

// --- Studio softbox & tapered stroke specular reflections (Glazed Gummy signature sheen) ---
inline float glazed_softbox(float3 R, float3 w, float hu, float hv, float r, float soft) {
    float t = dot(R, w);
    if (t <= 0.02) return 0.0;
    float horizon = smoothstep(0.02, 0.26, t);
    float3 u = cross(w, float3(0.0, 0.0, 1.0));
    float ul = length(u);
    u = (ul > 1e-3) ? (u / ul) : float3(1.0, 0.0, 0.0);
    float3 v = cross(u, w);
    float2 p = float2(dot(R, u), dot(R, v)) / t;
    float2 q = abs(p) - float2(hu, hv) + float2(r);
    float d = length(max(q, float2(0.0))) + min(max(q.x, q.y), 0.0) - r;
    return (1.0 - smoothstep(-soft, soft, d)) * horizon;
}

inline float glazed_taper_stroke(float3 R, float3 w, float hu, float hv, float soft, float skew, float inset_offset, float tip_flare) {
    float t = dot(R, w);
    if (t <= 0.02) return 0.0;
    float horizon = smoothstep(0.03, 0.44, t);
    float3 u = cross(w, float3(0.0, 0.0, 1.0));
    float ul = length(u);
    u = (ul > 1e-3) ? (u / ul) : float3(1.0, 0.0, 0.0);
    float3 v = cross(u, w);
    float2 p = float2(dot(R, u), dot(R, v)) / t;
    float x = p.x / hu;
    float xs = x + skew * (1.0 - x * x);
    float half_w = hv * pow(max(1.0 - xs * xs, 0.0), 0.55);
    float se = soft * (1.0 + tip_flare * x * x);
    float across = 1.0 - smoothstep(-se, se, abs(p.y - inset_offset) - half_w);
    float along = 1.0 - smoothstep(0.55, 1.0, abs(x));
    return across * along * horizon;
}

inline float3 rotate_about(float3 v, float3 k, float angle) {
    float c = cos(angle);
    return v * c + cross(k, v) * sin(angle) + k * (dot(k, v) * (1.0 - c));
}

// --- Shared bouncy Glazed-Gummy vertex deformation (poke wiggle + drag inertia whip) ---
inline void apply_jelly_vertex(thread float3& p, thread float3& n, float2 wiggle, float2 whip, float flex_gain) {
    float r2 = dot(p.xy, p.xy);
    // 1. Directional poke wiggle (outer arms / rim flex more than dense center)
    float w_mag = length(wiggle);
    if (w_mag > 1e-4) {
        float arm_w = (0.35 + 0.65 * clamp(r2, 0.0, 1.25)) * flex_gain;
        float3 axis = normalize(float3(-wiggle.y, wiggle.x, 0.18 * (wiggle.x - wiggle.y)));
        float ang = clamp(w_mag * 0.28 * arm_w, -0.52, 0.52);
        p = rotate_about(p, axis, ang);
        n = normalize(rotate_about(n, axis, ang));
        // Subtle volume-preserving squish pulse
        float sq = clamp(w_mag * 0.08 * flex_gain, 0.0, 0.14);
        p.xy *= (1.0 + sq * 0.45);
        p.z *= (1.0 - sq * 0.55);
        n = normalize(float3(n.xy / (1.0 + sq * 0.45), n.z / (1.0 - sq * 0.55)));
    }
    // 2. Window drag inertia whip (trailing soft-candy pull)
    float whip_mag = length(whip);
    if (whip_mag > 1e-4) {
        float2 wdir = whip / whip_mag;
        float bend = clamp(whip_mag * 0.22 * flex_gain, 0.0, 0.34);
        float w_trail = clamp(r2 * 0.72 + 0.18, 0.0, 1.0);
        p.xy += wdir * (bend * w_trail);
        float df = bend * 0.75 * w_trail;
        n = normalize(n - float3(wdir * (df * n.z), 0.0));
    }
}

// --- Smooth 3D vertex sphericalization for seamless morph-to-orb & bloom-from-orb switching ---
inline void apply_sphere_morph(thread float3& p, thread float3& n, float ball_amt, float ball_r) {
    if (ball_amt < 0.001 || ball_r < 0.001) return;
    float len = length(p);
    float3 dir = (len > 1e-4) ? (p / len) : normalize(n);
    float3 sp = dir * ball_r;
    p = mix(p, sp, ball_amt);
    n = normalize(mix(n, dir, ball_amt));
}

// --- Unified Glazed-Gummy fragment shading (100% identical surface material across all 4 pets) ---
inline float3 glazed_gummy_shade(
    float3 base_srgb,
    float3 N,
    float3 V,
    float2 p_gel,
    float edge_e,
    float dark,
    float glow_boost,
    float2 gaze_xy,
    float morph,
    float crest_glow,
    float2 frag_xy
) {
    float3 base_lin = max(srgb_to_linear(clamp(base_srgb, 0.0, 1.0)), float3(0.002));
    float cos_v = clamp(dot(N, V), 0.0, 1.0);
    float graze = 1.0 - cos_v;
    float e_norm = 1.0 - sqrt(max(0.0, 1.0 - cos_v * cos_v));
    float e = clamp(mix(edge_e, e_norm, 0.48), 0.0, 1.0);

    // Beer-Lambert translucent syrup absorption (juicy deep core, luminous clear rim)
    float syrup = mix(0.76, 0.84, dark);
    float milk = mix(0.12, 0.09, dark);
    float3 sss_floor = float3(0.014, 0.024, 0.042) * milk;
    float3 key_tint = float3(1.00, 0.990, 0.970);

    float r_view = length(p_gel);
    float soak = 1.06 * (0.74 * p_gel.y + 0.26 * N.y) + 0.36 * (0.74 * p_gel.x + 0.26 * N.x);
    float thin = 1.0 - smoothstep(0.02, 0.78, e);
    float lit = smoothstep(-0.68, 0.74, soak);
    float belly = exp(-pow((p_gel.y + 0.42) / 0.38, 2.0)) * (1.0 - smoothstep(0.66, 0.96, r_view));
    float p_raw = max(0.08, 1.0 - 0.68 * lit * (0.38 + 0.62 * thin) - 0.14 * pow(thin, 1.32) + 0.38 * belly);

    float3 pure_c = clamp((base_lin - sss_floor * 0.45) / key_tint, float3(0.010), float3(0.992));
    float3 sigma = -log(pure_c);
    float3 sss_body = key_tint * exp(-sigma * (syrup * mix(0.32, 1.02, clamp(p_raw * 0.86, 0.0, 1.25)))) + sss_floor;
    float3 body = oklab_mix_chroma(sss_body, base_lin * mix(0.92, 1.06, clamp(p_raw, 0.0, 1.0)) + sss_floor * 0.36, 0.54);

    // Subtle juicy tip translucency
    float tip_mask = smoothstep(0.58, 0.98, r_view) * (0.55 + 0.45 * thin);
    float3 tip_pastel = clamp(body * 1.16 + float3(0.032), float3(0.0), float3(0.985));
    body = mix(body, tip_pastel, clamp(tip_mask * mix(0.18, 0.12, dark), 0.0, 0.22));

    // Specular & rim anti-aliasing on sharp tips/thin claws (prevents white needle aliasing)
    float norm_deriv = length(fwidth(N));
    float spec_aa = 1.0 - smoothstep(0.14, 0.42, norm_deriv);

    // Pearlescent translucent Fresnel rim
    float fresnel_rim = pow(max(graze, 1e-6), 3.6) * (0.35 + 0.65 * thin) * (0.45 + 0.55 * spec_aa);
    float3 rim_pearl = clamp(body * 1.28 + float3(0.06, 0.075, 0.095), float3(0.0), float3(0.98));
    body = mix(body, rim_pearl, clamp(fresnel_rim * mix(0.42, 0.56, dark) * (1.0 - morph * 0.5), 0.0, 0.62));

    // Dual studio softbox tapered light ribbons in reflection space (shift subtly with cursor gaze!)
    float3 R = reflect(-V, N);
    float gx = clamp(gaze_xy.x, -1.0, 1.0) * 0.22;
    float gy = clamp(gaze_xy.y, -1.0, 1.0) * 0.22;
    float3 L_rim = normalize(float3(0.54 + gx, 0.72 + gy, -0.18));
    float3 L_dome = normalize(float3(-0.62 - gx * 0.7, 0.58 - gy * 0.6, 0.34));
    float3 L_card = normalize(float3(-0.34 + gx * 0.4, -0.62, 0.64));

    float s_rim = glazed_taper_stroke(R, L_rim, 0.48, 0.27, 0.112, 0.12, 0.36, 1.48);
    float s_dome = glazed_taper_stroke(R, L_dome, 0.42, 0.20, 0.106, -0.14, 0.28, 1.42);
    float s_card = glazed_softbox(R, L_card, 0.21, 0.095, 0.055, 0.105) * 0.26;

    float spec_damp = (1.0 - morph * 0.65) * (0.35 + 0.65 * spec_aa);
    float boost = 1.0 + clamp(glow_boost, -0.25, 1.2) * 0.15;
    float w_dome = clamp(max(s_dome, s_card) * 0.62 * boost * spec_damp, 0.0, 0.76);
    float w_rim  = clamp(s_rim * 0.70 * boost * spec_damp, 0.0, 0.82);

    float3 spec_col = float3(1.0, 0.996, 0.990);
    float3 rim_hi_col = mix(spec_col, min(body * 1.46 + float3(0.24), float3(0.995)), 0.22);
    body = mix(body, spec_col, w_dome);
    body = mix(body, rim_hi_col, w_rim);

    // Optional thinking/streaming subsurface pulse crest glow
    if (crest_glow > 1e-3) {
        body += mix(body, float3(0.92, 0.97, 1.0), 0.34) * (0.28 * crest_glow * (0.45 + 0.55 * graze));
    }

    float3 enc = linear_to_srgb(max(body, float3(0.0)));
    float2 dither = hash22(frag_xy);
    enc = clamp(enc + (dither.x + dither.y - 1.0) / 255.0, 0.0, 1.0);
    if (morph > 0.001) {
        enc = mix(enc, floor(enc * 8.0 + 0.5) / 8.0, morph * 0.55);
    }
    return enc;
}

// --- Unified OKLab Gaussian dye engine (100% shared across all 4 pets: large pure dominant regions, crisp short transitions!) ---
inline float3 sample_gummy_dye_4(
    float2 p,
    float2 pos_red, float k_red, float w_red,
    float2 pos_yel, float k_yel, float w_yel,
    float2 pos_grn, float k_grn, float w_grn,
    float2 pos_blu, float k_blu, float w_blu,
    float2 pos_core, float k_core, float w_core
) {
    // Exact Google Gemini Agent Glazed-Gummy OKLab pigment values
    float4 lab_core = float4(0.847, -0.088,  0.045, 0.099);
    float4 lab_red  = float4(0.639,  0.208,  0.098, 0.230);
    float4 lab_yel  = float4(0.860,  0.007,  0.171, 0.171);
    float4 lab_grn  = float4(0.798, -0.202,  0.160, 0.258);
    float4 lab_blu  = float4(0.552, -0.032, -0.240, 0.242);

    // Higher sharpening exponent produces large pure dominant zones with crisp, clean, minimal transition bands
    float wc = w_core * exp(-dot(p - pos_core, p - pos_core) * k_core);
    float wr = w_red  * exp(-dot(p - pos_red,  p - pos_red)  * k_red);
    float wy = w_yel  * exp(-dot(p - pos_yel,  p - pos_yel)  * k_yel);
    float wg = w_grn  * exp(-dot(p - pos_grn,  p - pos_grn)  * k_grn);
    float wb = w_blu  * exp(-dot(p - pos_blu,  p - pos_blu)  * k_blu);

    // Raise weights to power 1.38 to tighten transition zones & enlarge pure primary color islands
    wc = pow(max(wc, 1e-6), 1.38);
    wr = pow(max(wr, 1e-6), 1.38);
    wy = pow(max(wy, 1e-6), 1.38);
    wg = pow(max(wg, 1e-6), 1.38);
    wb = pow(max(wb, 1e-6), 1.38) + 0.16;

    float4 acc = lab_core * wc + lab_red * wr + lab_yel * wy + lab_grn * wg + lab_blu * wb;
    float w_sum = max(wc + wr + wy + wg + wb, 1e-5);
    acc /= w_sum;

    float cv = length(acc.yz);
    float keep = 0.58 * smoothstep(0.0, 0.085, cv);
    float cf = pow(max(cv, 1e-6), 1.0 - keep) * pow(max(acc.w, 1e-6), keep);
    float2 ab = (cv > 1e-6 ? acc.yz * (cf / cv) : acc.yz) * 1.13;
    float3 lin = oklab_to_linear(float3(clamp(acc.x * 1.02, 0.0, 1.0), ab));
    return linear_to_srgb(lin);
}

// --- Unified 4-color glazed-gummy palette evaluated in view-normal space during orb switch ---
inline float3 switch_orb_palette(float3 view_n, float unused_t) {
    (void)unused_t;
    float2 rp = view_n.xy * 0.85;
    return sample_gummy_dye_4(
        rp,
        float2( 0.52,  0.44), 4.8, 2.85,  // Coral Red (top-right)
        float2(-0.34,  0.58), 5.2, 3.05,  // Sunny Yellow (top-left)
        float2(-0.62, -0.06), 5.0, 2.60,  // Emerald Green (left)
        float2( 0.14, -0.26), 2.3, 3.55,  // Dominant Sapphire Blue (center & bottom-right)
        float2(-0.36, -0.44), 3.4, 0.45
    );
}

// --- Pet #1 (Side Arch): Large pure sapphire blue body, crisp red/yellow/green crown accents ---
inline float3 antigravity_palette(float2 p, float phase) {
    float sh = sin(phase) * 0.032;
    return sample_gummy_dye_4(
        p,
        float2( 0.42 - sh,  0.46), 5.6, 2.75,  // Crisp Coral Red (upper-right crown)
        float2(-0.14 + sh,  0.66), 6.2, 3.05,  // Pure Lemon Yellow (top crown)
        float2(-0.56 + sh, -0.02), 5.8, 2.55,  // Clean Emerald Green (left flank)
        float2( 0.12,      -0.30), 2.3, 3.65,  // Dominant Sapphire Blue (50%+ body & legs)
        float2(-0.48,      -0.52), 4.2, 0.42   // Subtle cyan lift at left foot
    );
}

// --- Pet #1 (Top Gemini View) & Pet #4 (Standalone Gemini Spark): Unified iconic Google layout ---
inline float3 gemini_palette(float2 p, float phase) {
    // Gentle in-place breathing (preserves iconic Google blue-right / red-top / yellow-left / green-bottom layout)
    float fl = phase * 0.65;
    float2 q = rot2(p, 0.08 * sin(fl * 0.62));
    return sample_gummy_dye_4(
        q,
        float2(-0.46 + 0.04 * sin(fl * 0.90),  0.76 + 0.03 * cos(fl * 0.80)), 5.4, 2.85, // Red (top-left arm)
        float2(-0.96 + 0.04 * cos(fl * 0.85), -0.04 + 0.03 * sin(fl * 0.95)), 6.2, 3.05, // Yellow (left arm)
        float2(-0.48 + 0.04 * sin(fl * 1.00), -0.62 + 0.04 * cos(fl * 0.88)), 6.0, 2.45, // Green (bottom arm)
        float2( 0.28 + 0.04 * cos(fl * 0.78), -0.02 + 0.03 * sin(fl * 0.86)), 2.8, 3.55, // Dominant Sapphire Blue (center & right)
        float2( 0.08,                         -0.66),                         3.4, 0.45  // Soft cyan glow
    );
}

inline float3 prism_gemini_palette(float2 p, float phase) {
    return gemini_palette(p, phase);
}

// --- Pet #1: 星拱灵 (Glazed Gummy Edition) ---
vertex PetOut vs_prism(
    const device MeshVertex* verts [[buffer(0)]],
    constant PetUniforms& u [[buffer(1)]],
    uint vid [[vertex_id]]
) {
    MeshVertex in = verts[vid];
    float3 pos = in.pos;
    float3 nrm = in.norm;
    float ball_amt = u.norm_c1.w;
    float ball_r = u.norm_c2.w;
    apply_sphere_morph(pos, nrm, ball_amt, ball_r);
    apply_jelly_vertex(pos, nrm, u.p4.xy, u.p4.zw, 0.82 * (1.0 - ball_amt * 0.65));

    PetOut out;
    float4 vp = u.model * float4(pos, 1.0);
    float3x3 nmat = float3x3(u.norm_c0.xyz, u.norm_c1.xyz, u.norm_c2.xyz);
    out.view_pos = vp.xyz;
    out.view_norm = normalize(nmat * nrm);
    // Pass object-space position in base_col so fs_prism evaluates crisp per-pixel OKLab dye with zero gray interpolation!
    out.base_col = in.pos;
    out.extra = float2(1.0 - in.attr.w, 0.0); // edge_e: 1 at core -> 0 at rim
    out.gel_uv = float2(vp.x, vp.y) * 1.25;
    float4 clip = u.proj * vp;
    clip.y += u.p3.y * clip.w;
    out.clip_pos = clip;
    out.ndc_y = (clip.y / clip.w) - u.p3.y;
    return out;
}

fragment float4 fs_prism(
    PetOut in [[stage_in]],
    constant PetUniforms& u [[buffer(1)]],
    bool ff [[front_facing]]
) {
    float morph = u.norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = mix(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, in.ndc_y);
        if (mesh_a < 0.01) discard_fragment();
    }
    float3 N = normalize(in.view_norm);
    if (!ff) N = -N;
    float3 V = normalize(-in.view_pos);
    float top_mix = u.p0.x;
    float flow_phase = u.p0.y;
    float3 obj_p = in.base_col;
    float diag_x = (obj_p.x - obj_p.y) * 0.7071;
    float3 pal;
    if (top_mix < 0.01) {
        pal = antigravity_palette(float2(diag_x, obj_p.z), flow_phase);
    } else if (top_mix > 0.99) {
        pal = prism_gemini_palette(float2(obj_p.x, obj_p.y), flow_phase);
    } else {
        float3 side_lin = srgb_to_linear(antigravity_palette(float2(diag_x, obj_p.z), flow_phase));
        float3 top_lin  = srgb_to_linear(prism_gemini_palette(float2(obj_p.x, obj_p.y), flow_phase));
        pal = linear_to_srgb(oklab_mix_chroma(side_lin, top_lin, top_mix));
    }
    float3 pix_base = mix(pal, u.p2.xyz, u.p2.w);
    float ball_amt = u.norm_c1.w;
    if (ball_amt > 0.01) {
        float bm = smoothstep(0.20, 0.90, ball_amt);
        pix_base = mix(pix_base, switch_orb_palette(N, u.p3.x), bm);
    }
    float3 color = glazed_gummy_shade(
        pix_base, N, V, in.gel_uv, mix(in.extra.x, clamp(N.z, 0.0, 1.0), ball_amt),
        u.p0.w, u.p0.z + u.p1.x * 0.22, u.p5.xy, morph, 0.0, in.clip_pos.xy
    );
    return float4(color * mesh_a, mesh_a);
}

// --- Pet #2: 流光灵珠 (Glazed Gummy Aurora Orb — shared OKLab dye with bold primary zones) ---
inline float3 google_aurora(float3 p, float t, float ry) {
    float3 q = p;
    float2 qxz = rot2(q.xz, t * 0.34 + ry * 0.50);
    q = float3(qxz.x, q.y, qxz.y);
    float2 qxy = rot2(q.xy, t * 0.18);
    q = float3(qxy.x, qxy.y, q.z);
    float a = t * 0.36 + ry * 0.35;
    float2 pos2 = p.xy + 0.07 * float2(sin(q.z * 2.6 + t), cos(q.x * 2.4 - t));
    float2 rp = rot2(pos2, a);
    return sample_gummy_dye_4(
        rp,
        float2( 0.52,  0.42), 5.2, 2.85,  // Crisp Coral Red
        float2(-0.18,  0.64), 5.6, 3.05,  // Clean Yellow
        float2(-0.62,  0.04), 5.4, 2.60,  // Clean Emerald Green
        float2( 0.08, -0.32), 2.3, 3.55,  // Dominant Sapphire Blue
        float2(-0.42, -0.44), 3.6, 0.45
    );
}

inline float3 displace_ferro(float3 n, constant PetUniforms& u) {
    float time = u.p0.x, amp = u.p0.y, speed = u.p0.z;
    float split = u.p1.x, squish = u.p1.y, ry = u.p1.z, rx = u.p1.w;
    float2 qxz = rot2(n.xz, ry);
    float3 q1 = float3(qxz.x, n.y, qxz.y);
    float2 qyz = rot2(q1.yz, rx);
    float3 q = float3(q1.x, qyz.x, qyz.y);
    float t = time * speed;
    float surge = smoothstep(0.085, 0.112, amp);
    float r = 0.68
        + sin(q.x * 3.8 + t * 1.8) * cos(q.y * 3.6 - t * 1.4) * sin(q.z * 3.5 + t * 1.1) * (amp * 1.15)
        + sin((q.x + q.y) * 5.4 - t * 2.1) * (amp * 0.38)
        + sin((q.y - q.z) * 4.8 + t * 1.7) * cos(q.x * 4.4 - t * 1.4) * (amp * 0.11 * surge);
    float3 p = n * r;
    if (split > 0.01) {
        float3 bud_dir = normalize(float3(0.68, 0.66, 0.24));
        float align = max(0.0, dot(n, bud_dir));
        float bud = pow(align, 6.0) * (0.32 + 0.06 * sin(time * 4.2)) * split;
        float waist = exp(-pow((align - 0.78) / 0.13, 2.0)) * 0.048 * split;
        p += bud_dir * bud - n * waist;
    }
    p.x *= (1.0 + squish * 0.16);
    p.y *= (1.0 - squish * 0.16);
    p.z *= (1.0 + squish * 0.08);
    return p;
}

vertex PetOut vs_ferro(
    const device MeshVertex* verts [[buffer(0)]],
    constant PetUniforms& u [[buffer(1)]],
    uint vid [[vertex_id]]
) {
    float3 n = normalize(verts[vid].pos);
    float3 p = displace_ferro(n, u);
    float3 up = abs(n.y) < 0.92 ? float3(0, 1, 0) : float3(1, 0, 0);
    float3 t1 = normalize(cross(up, n));
    float3 t2 = cross(n, t1);
    float eps = 0.012;
    float3 p1 = displace_ferro(normalize(n + t1 * eps), u);
    float3 p2 = displace_ferro(normalize(n + t2 * eps), u);
    float3 d_norm = normalize(cross(p1 - p, p2 - p));
    if (dot(d_norm, n) < 0.0) d_norm = -d_norm;

    apply_jelly_vertex(p, d_norm, u.p4.xy, u.p4.zw, 0.92);

    float morph = u.norm_c0.w;
    float ball_amt = u.norm_c1.w;
    float scale_ov = (u.norm_c2.w > 0.0001) ? u.norm_c2.w : 1.0;
    float flat = smoothstep(0.0, 0.62, morph);
    float xy_pop = (1.0 + 0.08 * sin(morph * 3.14159265)) * scale_ov;
    float3 mp = float3(p.x * xy_pop, p.y * xy_pop, p.z * mix(1.0, 0.05, flat) * scale_ov);
    float y_off = mix(-0.06, 0.0, ball_amt);
    float3 view_pos = mp + float3(0.0, u.p3.x + y_off, -5.25);
    PetOut out;
    out.view_pos = view_pos;
    out.view_norm = d_norm;
    out.base_col = p;
    out.extra = float2(clamp(d_norm.z, 0.0, 1.0), 0.0);
    out.gel_uv = p.xy * 1.35;
    float4 clip = u.proj * float4(view_pos, 1.0);
    clip.y += u.p3.y * clip.w;
    out.clip_pos = clip;
    out.ndc_y = (clip.y / clip.w) - u.p3.y;
    return out;
}

fragment float4 fs_ferro(
    PetOut in [[stage_in]],
    constant PetUniforms& u [[buffer(1)]]
) {
    float morph = u.norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = mix(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, in.ndc_y);
        if (mesh_a < 0.01) discard_fragment();
    }
    float3 N = normalize(in.view_norm);
    float3 V = normalize(-in.view_pos);
    float3 pix_base = mix(google_aurora(in.base_col, u.p0.x * u.p0.z, u.p1.z), u.p2.xyz, u.p2.w);
    float ball_amt = u.norm_c1.w;
    if (ball_amt > 0.01) {
        float bm = smoothstep(0.20, 0.90, ball_amt);
        pix_base = mix(pix_base, switch_orb_palette(N, u.p0.x), bm);
    }
    float3 col = glazed_gummy_shade(
        pix_base, N, V, in.gel_uv, in.extra.x,
        u.p0.w, 0.35 + u.p3.w * 0.25, u.p5.xy, morph, 0.0, in.clip_pos.xy
    );
    return float4(col * mesh_a, mesh_a);
}

// --- Pet #3: 莫比乌斯环 (Glazed Gummy Ribbon — shared OKLab dye with bold clean segments) ---
inline float3 antigravity_loop_spectrum(float t) {
    float ang = fract(t) * 6.2831853;
    float2 circle_p = float2(cos(ang), sin(ang)) * 0.68;
    return sample_gummy_dye_4(
        circle_p,
        float2( 0.66,  0.18), 4.8, 2.85,  // Red
        float2( 0.10,  0.68), 5.2, 3.05,  // Yellow
        float2(-0.64,  0.22), 5.0, 2.65,  // Green
        float2(-0.08, -0.56), 2.5, 3.55,  // Dominant Sapphire Blue
        float2( 0.00,  0.00), 3.2, 0.40
    );
}

vertex PetOut vs_mobius(
    const device MeshVertex* verts [[buffer(0)]],
    constant PetUniforms& u [[buffer(1)]],
    uint vid [[vertex_id]]
) {
    MeshVertex in = verts[vid];
    float3 p = in.pos;
    float3 n = in.norm;
    float ball_amt = u.norm_c1.w;
    float ball_r = u.norm_c2.w;
    if (in.attr.z > 0.5) p.z += u.p1.y * (1.0 - ball_amt);
    apply_sphere_morph(p, n, ball_amt, ball_r);
    apply_jelly_vertex(p, n, u.p4.xy, u.p4.zw, 0.75 * (1.0 - ball_amt * 0.65));

    float4 vp = u.model * float4(p, 1.0);
    float3x3 nmat = float3x3(u.norm_c0.xyz, u.norm_c1.xyz, u.norm_c2.xyz);
    PetOut out;
    out.view_pos = vp.xyz;
    out.view_norm = normalize(nmat * n);
    if (in.attr.z > 0.5) {
        out.base_col = float3(-1.0, 0.0, 0.0);
        out.extra = float2(1.0, 0.12);
    } else {
        out.base_col = float3(in.attr.x, 0.0, 0.0);
        float pkt = pow(0.5 + 0.5 * sin(in.attr.x * 12.5664 - u.p0.y * u.p1.z), 10.0);
        out.extra = float2(0.0, pkt * (0.14 + u.p1.w * 0.28));
    }
    out.gel_uv = vp.xy * 1.15;
    float4 clip = u.proj * vp;
    clip.y += u.p3.y * clip.w;
    out.clip_pos = clip;
    out.ndc_y = (clip.y / clip.w) - u.p3.y;
    return out;
}

fragment float4 fs_mobius(
    PetOut in [[stage_in]],
    constant PetUniforms& u [[buffer(1)]],
    bool ff [[front_facing]]
) {
    float morph = u.norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = mix(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, in.ndc_y);
        if (mesh_a < 0.01) discard_fragment();
    }
    float3 N = normalize(in.view_norm);
    if (!ff) N = -N;
    float3 V = normalize(-in.view_pos);
    float edge_e = in.extra.x > 0.5 ? 0.65 : 0.42;
    float3 pix_base = in.extra.x > 0.5
        ? mix(float3(0.24, 0.62, 1.00), u.p2.xyz, u.p2.w)
        : mix(antigravity_loop_spectrum(in.base_col.x + u.p0.y * 0.14), u.p2.xyz, u.p2.w);
    float ball_amt = u.norm_c1.w;
    if (ball_amt > 0.01) {
        float bm = smoothstep(0.20, 0.90, ball_amt);
        pix_base = mix(pix_base, switch_orb_palette(N, u.p3.x), bm);
    }
    float3 col = glazed_gummy_shade(
        pix_base, N, V, in.gel_uv, mix(edge_e, clamp(N.z, 0.0, 1.0), ball_amt),
        u.p0.w, 0.25 + u.p1.w * 0.25, u.p5.xy, morph, in.extra.y * (1.0 - ball_amt), in.clip_pos.xy
    );
    return float4(col * mesh_a, mesh_a);
}

// --- Pet #4: 果冻星灵 (Standalone Gemini Agent Glazed Gummy Spark) ---
inline void apply_gemini_thinking_wave(
    thread float3& pos,
    thread float3& nrm,
    float phase,
    float amp,
    thread float& crest_out
) {
    crest_out = 0.0;
    if (amp < 1e-4) return;
    float2 p = pos.xy;
    float r2 = dot(p, p);
    float r_s = sqrt(r2 + 0.0025);
    float r = max(r_s - 0.04, 0.0);
    float2 grad_r = p / r_s;
    float w_fall = pow(max(r, 1e-4), 1.65);
    float dw_dr = 1.65 * pow(max(r, 1e-4), 0.65);
    float tau = 1.85 * (0.35 * r + 0.65 * w_fall);
    float dtau_dr = 1.85 * (0.35 + 0.65 * dw_dr);
    float theta = phase - tau;
    float P0 = sin(phase);
    float Pr = sin(theta) + 0.16 * sin(2.0 * theta - 0.35);
    float dP = cos(theta) + 0.32 * cos(2.0 * theta - 0.35);
    float delta_p = (Pr - P0) * 0.82;
    float dz = amp * w_fall * delta_p;
    float ddz_dr = amp * (dw_dr * delta_p - w_fall * dP * dtau_dr * 0.82);

    float curl = clamp(0.28 * (dz * dz) / (0.14 + dz * dz), 0.0, 0.18);
    float xy_scale = 1.0 - curl * (0.30 + 0.70 * min(w_fall, 1.2));
    float center_g = exp(-2.4 * r2);
    float z_thick = clamp(1.0 + 0.10 * P0 * center_g, 0.86, 1.18);

    pos.xy = p * xy_scale;
    pos.z = pos.z * z_thick + dz;
    float2 grad_z = grad_r * ddz_dr;
    float2 n_xy = (nrm.xy / max(xy_scale, 0.65)) - grad_z * nrm.z;
    nrm = normalize(float3(n_xy, nrm.z / max(z_thick, 0.65)));

    float tip_rip = clamp(w_fall * max(-delta_p, 0.0), 0.0, 1.0);
    crest_out = clamp((0.38 * center_g + 0.62 * tip_rip) * (amp / 0.145), 0.0, 1.0);
}

vertex PetOut vs_gemini(
    const device MeshVertex* verts [[buffer(0)]],
    constant PetUniforms& u [[buffer(1)]],
    uint vid [[vertex_id]]
) {
    MeshVertex in = verts[vid];
    float3 pos = in.pos;
    float3 nrm = in.norm;

    float wave_crest = 0.0;
    float ball_amt = u.norm_c1.w;
    float ball_r = u.norm_c2.w;
    apply_gemini_thinking_wave(pos, nrm, u.p5.z, u.p5.w * (1.0 - ball_amt), wave_crest);
    apply_sphere_morph(pos, nrm, ball_amt, ball_r);
    // Extra bouncy gummy arm wiggle & drag whip for Gemini Spark
    apply_jelly_vertex(pos, nrm, u.p4.xy, u.p4.zw, 1.18 * (1.0 - ball_amt * 0.65));

    float4 vp = u.model * float4(pos, 1.0);
    float3x3 nmat = float3x3(u.norm_c0.xyz, u.norm_c1.xyz, u.norm_c2.xyz);

    PetOut out;
    out.view_pos = vp.xyz;
    out.view_norm = normalize(nmat * nrm);
    out.base_col = mix(gemini_palette(in.attr.xy, u.p0.y), u.p2.xyz, u.p2.w);
    out.extra = float2(in.attr.w, wave_crest); // attr.w = 1 at core -> 0 at rounded rim
    out.gel_uv = in.attr.xy;
    float4 clip = u.proj * vp;
    clip.y += u.p3.y * clip.w;
    out.clip_pos = clip;
    out.ndc_y = (clip.y / clip.w) - u.p3.y;
    return out;
}

fragment float4 fs_gemini(
    PetOut in [[stage_in]],
    constant PetUniforms& u [[buffer(1)]],
    bool ff [[front_facing]]
) {
    float morph = u.norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = mix(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, in.ndc_y);
        if (mesh_a < 0.01) discard_fragment();
    }
    float3 N = normalize(in.view_norm);
    if (!ff) N = -N;
    float3 V = normalize(-in.view_pos);
    // Re-evaluate vivid OKLab dye smoothly per pixel for ultra-crisp candy gradients
    float3 pix_base = mix(gemini_palette(in.gel_uv, u.p0.y), u.p2.xyz, u.p2.w);
    float ball_amt = u.norm_c1.w;
    if (ball_amt > 0.01) {
        float bm = smoothstep(0.20, 0.90, ball_amt);
        pix_base = mix(pix_base, switch_orb_palette(N, u.p3.x), bm);
    }
    float3 color = glazed_gummy_shade(
        pix_base, N, V, in.gel_uv, mix(in.extra.x, clamp(N.z, 0.0, 1.0), ball_amt),
        u.p0.w, u.p0.z + 0.15, u.p5.xy, morph, in.extra.y * (1.0 - ball_amt), in.clip_pos.xy
    );
    return float4(color * mesh_a, mesh_a);
}

// --- Ultra-Low-Power 2D Pixel Art Sprite + 3D<->2D Dimensional Scanline Morph ---
struct QuadOut {
    float4 clip_pos [[position]];
    float2 uv;
};

struct PixelUniforms {
    float4 q0; // (time, pet_id [0=prism,1=ferro,2=mobius,3=gemini], dark, pet_center_y)
    float4 q1; // (aspect, pixel_morph_eased, morph_dir, gemini_mode)
    float4 q2; // (bob_y, state_id [0..6], pat_age, error_tint_mix)
    float4 q3; // (gemini_cw_angle, gemini_flow_time, gemini_think_amp, sw_t)
};

inline float gemini_2d_radius(float theta) {
    // Crisp concave 4-point gummy star silhouette (stays unmistakably star-shaped even at 35°..45° rotation)
    const float p = 0.44;
    const float eps = 0.046;
    float ca = abs(cos(theta));
    float sa = abs(sin(theta));
    float t1 = pow(ca * ca + eps * eps, p * 0.5);
    float t2 = pow(sa * sa + eps * eps, p * 0.5);
    float norm = pow(1.0 + eps * eps, p * 0.5) + pow(eps * eps, p * 0.5);
    return pow((t1 + t2) / norm, -1.0 / p);
}

inline float pixel_pet_sdf(float2 q, int pet_id, float gemini_mode, float qt, int state_id, float cw_angle, float gem_amp) {
    if (pet_id == 3) {
        // Standalone Gemini Spark: hovered cleanly above shadow
        float breathe = 1.0 + 0.022 * sin(qt * 3.0) + gem_amp * 0.12 * sin(qt * 5.2);
        float R = 0.47 * breathe;
        float2 qc = q - float2(0.0, 0.04);
        float r = length(qc);
        float th = atan2(qc.y, qc.x) + cw_angle;
        float r_max = R * gemini_2d_radius(th);
        return r - r_max;
    } else if (pet_id == 0) {
        // Scaled & lifted to match Gemini Spark 2D visual footprint
        float2 qs = (q - float2(0.0, 0.03)) / 0.88;
        if (gemini_mode > 0.5) {
            float2 a = abs(qs);
            float g_scale = (state_id == 2) ? (1.0 + 0.06 * sin(qt * 14.0))
                          : (state_id == 1) ? (1.0 + 0.04 * sin(qt * 4.2)) : 1.0;
            a /= g_scale;
            return (pow(a.x, 0.58) + pow(a.y, 0.58) - 0.68) * 0.88;
        }
        // Iconic Antigravity Arch silhouette: clean body-only motion for thinking (sway) & streaming (thrust stretch)
        float2 qp = qs;
        if (state_id == 1) {
            qp = rot2(qs, sin(qt * 2.6) * 0.16);
        } else if (state_id == 2) {
            float thrust = sin(qt * 13.0) * 0.07;
            qp = rot2(qs, sin(qt * 7.0) * 0.08);
            qp = float2(qp.x / (1.0 - thrust * 0.65), qp.y / (1.0 + thrust));
        }
        float d_arch = 1.0;
        if (qp.y <= 0.50 && qp.y >= -0.48) {
            float t = clamp((0.50 - qp.y) / 0.98, 0.0, 1.0);
            float flare = (state_id == 2) ? (0.045 * t) : 0.0;
            float outer_w = (0.54 + flare) * pow(t, 0.60) + 0.04 * sin(t * 3.14159);
            float d_out = abs(qp.x) - outer_w;
            float d_in = -1.0;
            if (qp.y < 0.02) {
                float ti = clamp((0.02 - qp.y) / 0.50, 0.0, 1.0);
                float inner_w = (state_id == 2 ? 0.36 : 0.33) * pow(ti, 0.72);
                d_in = inner_w - abs(qp.x);
            }
            d_arch = max(d_out, d_in);
        }
        return d_arch * 0.88;
    } else if (pet_id == 1) {
        // Chubby glazed Ferro orb matched to Gemini Spark visual scale
        float2 qc = q - float2(0.0, 0.04);
        float ang = atan2(qc.y, qc.x);
        float wob = 0.0;
        float base_r = 0.38;
        if (state_id == 6) {
            wob = 0.0;
        } else if (state_id == 1) {
            // Deep thinking: rhythmic 4-lobe contemplative pulse
            wob = sin(ang * 4.0 + qt * 3.6) * 0.046 + cos(ang * 2.0 - qt * 2.4) * 0.020;
            base_r = 0.375 + 0.020 * sin(qt * 4.2);
        } else if (state_id == 2) {
            // Streaming turbo: high-energy 6-spike ferrofluid star burst spinning rapidly
            wob = sin(ang * 6.0 - qt * 11.5) * 0.058 + sin(ang * 3.0 + qt * 8.0) * 0.020;
            base_r = 0.385 + 0.020 * sin(qt * 14.0);
        } else {
            wob = sin(ang * 3.0 + qt * 3.0) * 0.022;
        }
        float d = length(qc) - (base_r + wob);
        if (state_id == 3) {
            float bud_r = 0.125 + 0.018 * sin(qt * 5.0);
            d = min(d, length(qc - float2(0.25, 0.23)) - bud_r);
        }
        return d;
    } else {
        // Crisp 2D 3-lobe trefoil ribbon + petite center core matched to Gemini Spark scale
        float2 qc = q - float2(0.0, 0.04);
        float core_r = (state_id == 1) ? (0.086 + 0.012 * sin(qt * 4.8))
                     : (state_id == 2) ? (0.088 + 0.012 * sin(qt * 14.0))
                     : 0.078;
        float d_core = length(qc) - core_r;
        float d_loop = 1e6;
        float rot = (state_id == 6) ? (qt * 0.25)
                  : (state_id == 1) ? (sin(qt * 1.6) * 0.95 + qt * 0.25)
                  : (state_id == 2) ? (qt * 3.65)
                  : (qt * 0.75);
        float r_major = (state_id == 2) ? 0.268
                      : (state_id == 1) ? (0.254 + 0.014 * sin(qt * 3.8))
                      : 0.250;
        float r_minor = (state_id == 2) ? 0.124 : 0.114;
        float tube_r  = (state_id == 2) ? 0.072 : 0.068;
        for (int i = 0; i < 24; ++i) {
            float a = (float(i) / 24.0) * 6.2831853 + rot;
            float2 c = float2(
                r_major * cos(a) + r_minor * cos(2.0 * a),
                r_major * sin(a) - r_minor * sin(2.0 * a)
            );
            d_loop = min(d_loop, length(qc - c) - tube_r);
        }
        return min(d_core, d_loop);
    }
}

inline float3 pixel_pet_color(float2 q, int pet_id, float gemini_mode, float qt, int state_id, float cw_angle, float gem_flow) {
    if (pet_id == 3) {
        // Rotate UV inversely by +cw_angle so the 4-color candy dye sticks to the star arms as it spins CW
        float2 qc = q - float2(0.0, 0.04);
        float ca = cos(cw_angle), sa = sin(cw_angle);
        float2 q_local = float2(qc.x * ca - qc.y * sa, qc.x * sa + qc.y * ca);
        return gemini_palette(q_local / 0.47, gem_flow);
    } else if (pet_id == 0) {
        float2 qs = (q - float2(0.0, 0.03)) / 0.88;
        float flow = (state_id == 2) ? (qt * 2.8) : (state_id == 1) ? (qt * 1.2) : (qt * 0.6);
        float3 col = (gemini_mode > 0.5)
            ? gemini_palette(qs * 1.45, flow)
            : antigravity_palette(float2(qs.x * 1.45, qs.y * 1.35), flow);
        if (state_id == 1) {
            // Calm upward thinking scan sheen across the arch body
            float scan_y = -0.46 + fract(qt * 0.65) * 0.96;
            float band = exp(-pow((qs.y - scan_y) / 0.085, 2.0));
            col = mix(col, float3(0.92, 0.98, 1.0), band * 0.52);
        } else if (state_id == 2) {
            // High-speed upward energy surge stripes racing from legs to apex
            float wave = 0.5 + 0.5 * sin(qs.y * 16.0 - qt * 15.0);
            col = mix(col, float3(1.0, 0.99, 0.92), smoothstep(0.62, 0.98, wave) * 0.50);
        }
        return col;
    } else if (pet_id == 1) {
        float2 qc = q - float2(0.0, 0.04);
        float flow = (state_id == 2) ? (qt * 3.4) : (state_id == 1) ? (qt * 1.45) : (qt * 0.9);
        float3 col = google_aurora(float3(qc.x * 1.50, qc.y * 1.50, 0.35), flow, state_id == 2 ? 0.55 : 0.3);
        if (state_id == 2) {
            // Clean outward energy shimmer without a solid white center blob
            float r = length(qc);
            float ripple = 0.5 + 0.5 * sin(r * 24.0 - qt * 16.0);
            col = mix(col, float3(1.0, 0.99, 0.92), smoothstep(0.70, 0.98, ripple) * 0.42);
        }
        return col;
    } else {
        float2 qc = q - float2(0.0, 0.04);
        float core_lim = (state_id == 1) ? 0.104 : (state_id == 2) ? 0.106 : 0.092;
        if (length(qc) < core_lim) {
            if (state_id == 1) {
                float p = 0.5 + 0.5 * sin(qt * 4.8);
                return mix(float3(0.46, 0.82, 1.00), float3(1.0, 0.96, 0.78), p * 0.78);
            }
            if (state_id == 2) {
                float p = 0.5 + 0.5 * sin(qt * 14.0);
                return mix(float3(0.75, 0.95, 1.00), float3(1.0, 1.0, 0.94), 0.55 + 0.45 * p);
            }
            return float3(0.55, 0.80, 1.00);
        }
        float ang = atan2(qc.y, qc.x) / 6.2831853 + 0.5;
        float spec_speed = (state_id == 2) ? 1.15 : (state_id == 1) ? 0.32 : 0.18;
        float3 col = antigravity_loop_spectrum(ang + qt * spec_speed);
        if (state_id == 1) {
            // Dual counter-sweeping reasoning scanners along the trefoil
            float da1 = abs(fract(ang - fract(qt * 0.52) + 0.5) - 0.5);
            float da2 = abs(fract(ang + fract(qt * 0.52) + 0.5) - 0.5);
            if (min(da1, da2) < 0.065) col = mix(col, float3(1.0, 0.99, 0.90), 0.75);
        } else if (state_id == 2) {
            // Triple high-speed turbo energy pulses racing around all 3 lobes
            float tri = fract(ang * 3.0 - qt * 2.2);
            float pulse = smoothstep(0.68, 0.98, tri) + smoothstep(0.18, 0.0, tri);
            col = mix(col, float3(1.0, 0.99, 0.95), clamp(pulse, 0.0, 1.0) * 0.75);
        } else {
            float pulse_ang = fract(qt * 0.45);
            float da = abs(fract(ang - pulse_ang + 0.5) - 0.5);
            if (da < 0.06) col = mix(col, float3(1.0), 0.65);
        }
        return col;
    }
}

fragment float4 fs_pixel2d(QuadOut in [[stage_in]], constant PixelUniforms& u [[buffer(0)]]) {
    float morph = u.q1.y;
    if (morph < 0.001) discard_fragment();

    float t = u.q0.x;
    int pet_id = int(u.q0.y + 0.5);
    float dark = u.q0.z;
    float center_y = u.q0.w;
    float aspect = u.q1.x;
    float gemini_mode = u.q1.w;
    float bob_y = u.q2.x;
    int state_id = int(u.q2.y + 0.5);
    float error_mix = u.q2.w;

    float raw_py = in.uv.y - center_y;
    float scan_y = mix(0.78, -0.78, morph);
    float reveal = (morph >= 0.999) ? 1.0 : smoothstep(scan_y - 0.07, scan_y + 0.07, raw_py);

    float pop = 1.0 + 0.08 * sin(morph * 3.14159265);
    float2 p = float2(in.uv.x * aspect, raw_py) / pop;

    float cw_angle = u.q3.x;
    float gem_flow = u.q3.y;
    float gem_amp = u.q3.z;
    float sw_t = u.q3.w;

    // Unified crisp 36-cell pixel grid & smooth timing matching Gemini Spark across all 4 pets
    float qt = t;
    float cell_sz = 1.62 / 36.0;

    float hop_px = round(bob_y * 16.0) * cell_sz;
    float shake_px = (state_id == 5) ? round(sin(qt * 28.0)) * cell_sz * 0.85 : 0.0;
    float2 q_raw = p - float2(shake_px, hop_px);

    // 2D pixel pet switch transition: collapse into compact 4-color pixel orb -> elastic bloom
    bool sw_orb_mode = false;
    float sw_orb_r = 0.0;
    if (sw_t > 0.001 && sw_t < 0.999) {
        if (sw_t < 0.36) {
            float u_in = sw_t / 0.36;
            float sc = max(0.28, 1.0 - 0.72 * u_in * u_in);
            q_raw /= sc;
        } else if (sw_t < 0.56) {
            sw_orb_mode = true;
            float beat = (sw_t - 0.36) / 0.20;
            sw_orb_r = 0.145 + 0.025 * sin(beat * 3.14159265);
        } else {
            float v_out = (sw_t - 0.56) / 0.44;
            float vm1 = v_out - 1.0;
            float back = 1.0 + 2.35 * vm1 * vm1 * vm1 + 1.35 * vm1 * vm1;
            float sc = max(0.26, 0.26 + 0.74 * back);
            q_raw /= sc;
        }
    }

    float2 cell = floor(q_raw / cell_sz);
    float2 pc = (cell + 0.5) * cell_sz;
    if (abs(pc.x) > 0.84 || abs(pc.y) > 0.84) discard_fragment();

    float d = sw_orb_mode
        ? (length(pc) - sw_orb_r)
        : pixel_pet_sdf(pc, pet_id, gemini_mode, qt, state_id, cw_angle, gem_amp);
    bool inside = (d <= 0.0);
    bool border = false;
    if (!inside) {
        float dn = sw_orb_mode
            ? (min(min(length(pc + float2(cell_sz, 0.0)), length(pc - float2(cell_sz, 0.0))),
                   min(length(pc + float2(0.0, cell_sz)), length(pc - float2(0.0, cell_sz)))) - sw_orb_r)
            : min(
                min(pixel_pet_sdf(pc + float2(cell_sz, 0.0), pet_id, gemini_mode, qt, state_id, cw_angle, gem_amp),
                    pixel_pet_sdf(pc - float2(cell_sz, 0.0), pet_id, gemini_mode, qt, state_id, cw_angle, gem_amp)),
                min(pixel_pet_sdf(pc + float2(0.0, cell_sz), pet_id, gemini_mode, qt, state_id, cw_angle, gem_amp),
                    pixel_pet_sdf(pc - float2(0.0, cell_sz), pet_id, gemini_mode, qt, state_id, cw_angle, gem_amp))
            );
        border = (dn <= 0.0);
    }

    bool confetti = false;
    float3 confetti_col = float3(1.0);
    bool in_switch = (sw_t > 0.001 && sw_t < 0.999);
    if (state_id == 4 && !inside && !border && !in_switch) {
        float2 c1 = float2(-10.0, 9.0 + floor(sin(qt * 5.0) + 0.5));
        float2 c2 = float2( 10.0, 8.0 + floor(cos(qt * 5.0) + 0.5));
        float2 c3 = float2(-7.0, 12.0);
        float2 c4 = float2( 7.0, 12.0);
        if (all(cell == c1)) { confetti = true; confetti_col = float3(1.00, 0.84, 0.14); }
        else if (all(cell == c2)) { confetti = true; confetti_col = float3(0.00, 0.78, 0.45); }
        else if (all(cell == c3)) { confetti = true; confetti_col = float3(0.20, 0.55, 1.00); }
        else if (all(cell == c4)) { confetti = true; confetti_col = float3(0.99, 0.28, 0.26); }
    }

    float scan_band = 0.0;
    if (morph > 0.01 && morph < 0.99 && (inside || border)) {
        float dist_scan = abs(raw_py - scan_y);
        scan_band = exp(-pow(dist_scan / 0.038, 2.0)) * sin(morph * 3.14159265);
    }

    if (!inside && !border && !confetti) {
        discard_fragment();
    }

    float3 col;
    float alpha = reveal;
    if (confetti) {
        col = confetti_col;
        alpha = reveal * 0.95;
    } else if (inside) {
        col = sw_orb_mode
            ? google_aurora(float3(pc.x * 4.5, pc.y * 4.5, 0.45), t * 3.2, t * 2.0)
            : pixel_pet_color(pc, pet_id, gemini_mode, qt, state_id, cw_angle, gem_flow);
        // Unified glazed-gummy 2D pixel shading across all 4 pets (matching Gemini Spark fidelity)
        float2 pc_c = pc - float2(0.0, pet_id == 0 ? 0.03 : 0.04);
        float depth_t = clamp(-d / (pet_id == 2 ? 0.08 : 0.19), 0.0, 1.0);
        float rim_t = 1.0 - smoothstep(0.0, 0.45, depth_t);
        float diag = (-pc_c.x * 0.55 + pc_c.y * 0.84);
        float light_gain = mix(0.92, 1.13, smoothstep(-0.30, 0.30, diag));
        col = clamp(col * light_gain + float3(0.06, 0.07, 0.09) * rim_t, 0.0, 1.0);
        if (pet_id == 3) {
            float2 h_uv = rot2(pc_c - float2(-0.085, 0.105), 0.72);
            float hl_arc = exp(-dot(h_uv / float2(0.115, 0.036), h_uv / float2(0.115, 0.036)) * 2.2);
            float hl_dot = exp(-dot((pc_c - float2(0.045, 0.165)) / float2(0.042, 0.042), (pc_c - float2(0.045, 0.165)) / float2(0.042, 0.042)) * 2.4);
            float spec = clamp(max(hl_arc * 0.92, hl_dot * 0.78), 0.0, 1.0);
            if (spec > 0.46) {
                col = mix(col, float3(1.0, 0.996, 0.99), smoothstep(0.46, 0.78, spec) * 0.88);
            }
        } else if (pet_id == 1) {
            float2 h_uv = rot2(pc_c - float2(-0.125, 0.135), 0.72);
            float hl_arc = exp(-dot(h_uv / float2(0.11, 0.036), h_uv / float2(0.11, 0.036)) * 2.2);
            float hl_dot = exp(-dot((pc_c - float2(-0.02, 0.21)) / float2(0.038, 0.038), (pc_c - float2(-0.02, 0.21)) / float2(0.038, 0.038)) * 2.4);
            float spec = clamp(max(hl_arc * 0.90, hl_dot * 0.74), 0.0, 1.0);
            if (spec > 0.48) {
                col = mix(col, float3(1.0, 0.996, 0.99), smoothstep(0.48, 0.80, spec) * 0.86);
            }
        } else {
            float2 hl = (pet_id == 0 && gemini_mode < 0.5) ? float2(-0.08, 0.24) : float2(-0.12, 0.20);
            float spec = exp(-dot((pc_c - hl) / float2(0.068, 0.044), (pc_c - hl) / float2(0.068, 0.044)) * 2.2);
            if (spec > 0.48) {
                col = mix(col, float3(1.0, 0.996, 0.99), smoothstep(0.48, 0.82, spec) * 0.80);
            }
        }
        col = floor(col * 24.0 + 0.5) / 24.0;
        if (error_mix > 0.01) col = mix(col, float3(1.0, 0.26, 0.24), error_mix);
    } else {
        float3 base_c = pixel_pet_color(pc, pet_id, gemini_mode, qt, state_id, cw_angle, gem_flow);
        // Clean candy-tinted translucent outline matching Gemini Spark across all 4 pets
        col = clamp(base_c * mix(0.68, 0.82, dark) + mix(float3(0.02, 0.03, 0.05), float3(0.06, 0.08, 0.12), dark), 0.0, 1.0);
        if (error_mix > 0.01) col = mix(col, float3(0.75, 0.12, 0.12), error_mix);
    }

    if (scan_band > 0.01) {
        col = clamp(col + float3(0.65, 0.92, 1.0) * scan_band * 1.15, 0.0, 1.0);
        alpha = max(alpha, scan_band * 0.95);
    }

    if (alpha < 0.01) discard_fragment();
    return float4(col * alpha, alpha);
}

// --- Ambient Backdrop (Ground Shadow + Attention Pulse + Pat Ring) ---
struct AmbientUniforms {
    float4 a0; // (time, dark, hover_lift, pet_center_y)
    float4 a1; // (attention_active, 0, 0, pat_age)
    float4 a2; // (aspect, pixel_morph, 0, 0)
};

vertex QuadOut vs_fullscreen(uint vid [[vertex_id]]) {
    constexpr float2 pos[6] = {
        float2(-1, -1), float2( 1, -1), float2( 1,  1),
        float2(-1, -1), float2( 1,  1), float2(-1,  1)
    };
    QuadOut out;
    out.clip_pos = float4(pos[vid], 0.0, 1.0);
    out.uv = pos[vid];
    return out;
}

fragment float4 fs_ambient(QuadOut in [[stage_in]], constant AmbientUniforms& amb [[buffer(0)]]) {
    float aspect = amb.a2.x;
    float morph = amb.a2.y;
    float2 p = float2(in.uv.x * aspect, in.uv.y - amb.a0.w) * 1.15;
    if (morph > 0.5) {
        float c = 1.84 / 24.0;
        p = (floor(p / c) + 0.5) * c;
    }
    if (abs(p.x) > 0.92 || abs(p.y) > 0.92) discard_fragment();

    float t = amb.a0.x;
    float dark = amb.a0.y;
    float hover = amb.a0.z;

    float3 accum_rgb = float3(0.0);
    float accum_a = 0.0;

    float sh_scale = max(0.58, 1.0 - hover * 0.16);
    float2 sd = float2(p.x / (0.44 * sh_scale), (p.y + 0.56) / (0.095 * sh_scale));
    float sh_r2 = dot(sd, sd);
    if (sh_r2 < 1.0) {
        // Translucent gummy caustic ground shadow (tinted sapphire-slate instead of flat gray)
        float sa = (1.0 - sh_r2) * (1.0 - sh_r2) * mix(0.17, 0.36, dark);
        float caustic = exp(-sh_r2 * 4.5);
        float3 sh_col = mix(float3(0.06, 0.14, 0.30), float3(0.14, 0.42, 0.88), caustic * mix(0.42, 0.25, dark));
        accum_rgb += sh_col * sa * (1.0 - accum_a);
        accum_a += sa * (1.0 - accum_a);
    }

    float r = length(p);

    if (amb.a1.x > 0.5) {
        float phase = fract(t * 0.9);
        float rr = 0.42 + phase * 0.38;
        float ring = exp(-pow((r - rr) / 0.018, 2.0));
        float ra = ring * (1.0 - phase) * 0.72;
        accum_rgb += float3(0.96, 0.62, 0.04) * ra * (1.0 - accum_a);
        accum_a += ra * (1.0 - accum_a);
    }

    float pat_age = amb.a1.w;
    if (pat_age >= 0.0 && pat_age < 0.85) {
        float phase = pat_age / 0.85;
        float rr = 0.32 + phase * 0.48;
        float ring = exp(-pow((r - rr) / 0.018, 2.0));
        float ra = ring * (1.0 - phase) * 0.62;
        float3 rc = mix(float3(0.15, 0.40, 0.92), float3(0.58, 0.77, 0.99), dark);
        accum_rgb += rc * ra * (1.0 - accum_a);
        accum_a += ra * (1.0 - accum_a);
    }

    if (accum_a < 0.002) discard_fragment();
    return float4(accum_rgb, clamp(accum_a, 0.0, 1.0));
}

// --- Subagent Orbiters (Instanced 4-Pointed Gemini Star + Glow + Comet Tail) ---
struct OrbiterInstance {
    float4 pos_size;  // (x, y, size, alpha)
    float4 vel_pad;   // (vx, vy, pet_center_y, aspect)
    float4 color_pad; // (r, g, b, pixel_mode)
};

struct OrbiterOut {
    float4 clip_pos [[position]];
    float2 local;
    float3 color;
    float alpha;
    float2 tail_dir;
    float speed;
    float pixel_mode;
};

vertex OrbiterOut vs_orbiter(
    const device OrbiterInstance* insts [[buffer(0)]],
    uint vid [[vertex_id]],
    uint iid [[instance_id]]
) {
    constexpr float2 corners[6] = {
        float2(-1, -1), float2( 1, -1), float2( 1,  1),
        float2(-1, -1), float2( 1,  1), float2(-1,  1)
    };
    OrbiterInstance inst = insts[iid];
    float2 c = corners[vid];
    float size = inst.pos_size.z * 2.05;
    float aspect = inst.vel_pad.w;
    float cx = inst.pos_size.x / aspect;
    float cy = inst.pos_size.y + inst.vel_pad.z;
    OrbiterOut out;
    out.clip_pos = float4(cx + (c.x * size) / aspect, cy + c.y * size, 0.0, 1.0);
    out.local = c * 2.05;
    out.color = inst.color_pad.xyz;
    out.alpha = inst.pos_size.w;
    out.pixel_mode = inst.color_pad.w;
    float2 v = inst.vel_pad.xy;
    float vl = length(v);
    out.tail_dir = vl > 0.001 ? (v / vl) : float2(1.0, 0.0);
    out.speed = clamp(vl, 0.0, 4.0);
    return out;
}

fragment float4 fs_orbiter(OrbiterOut in [[stage_in]]) {
    if (in.pixel_mode > 0.5) {
        // Petite 2D pixel 4-point sparkle star (5-pixel diamond cross)
        float2 g = floor(in.local * 2.2 + 0.5);
        float d1 = abs(g.x) + abs(g.y);
        if (d1 > 1.5) discard_fragment();
        bool isCore = (d1 < 0.5);
        float3 rgb = isCore ? mix(in.color, float3(1.0), 0.72) : in.color;
        float a = clamp((isCore ? 0.98 : 0.90) * in.alpha, 0.0, 1.0);
        return float4(rgb * a, a);
    }

    float2 p = in.local;
    float r = length(p);

    // 1. Sleek rocket-launch / orbital-reentry stream tail (elongates smoothly with speed)
    float tailLen = clamp(0.68 + in.speed * 0.62, 0.68, 1.98);
    float t_proj = dot(p, -in.tail_dir);
    float t_perp = abs(p.x * in.tail_dir.y - p.y * in.tail_dir.x);
    float tailW = mix(0.14, 0.032, clamp(t_proj / tailLen, 0.0, 1.0));
    float tail = (t_proj > 0.12 && t_proj < tailLen)
        ? exp(-(t_perp * t_perp) / max(0.0012, tailW * tailW))
          * (1.0 - smoothstep(0.12, tailLen, t_proj))
          * clamp(0.20 + in.speed * 0.18, 0.20, 0.56)
        : 0.0;

    // 2. Crisp 4-point starburst gleam (sharp Gemini-like four-pointed diamond + slender axial rays)
    float starMetric = pow(abs(p.x) + 1e-4, 0.52) + pow(abs(p.y) + 1e-4, 0.52);
    float starFlare = 1.0 - smoothstep(0.60, 0.96, starMetric);
    // Slender horizontal & vertical starburst spikes extending gracefully beyond the core
    float rayX = exp(-abs(p.y) * 12.5) * exp(-abs(p.x) * 2.15) * (1.0 - smoothstep(0.55, 1.38, abs(p.x)));
    float rayY = exp(-abs(p.x) * 12.5) * exp(-abs(p.y) * 2.15) * (1.0 - smoothstep(0.55, 1.38, abs(p.y)));
    float crossRays = clamp((rayX + rayY) * 0.82, 0.0, 1.0);
    float halo = exp(-r * r * 3.1) * 0.24;

    float glowAlpha = clamp((starFlare * 0.72 + crossRays * 0.68 + tail + halo) * in.alpha, 0.0, 1.0);
    float coreGleam = exp(-r * r * 14.0);
    float3 starColor = clamp(mix(in.color, float3(1.0), clamp(coreGleam * 0.72 + crossRays * 0.24, 0.0, 0.82)), 0.0, 1.0);

    // 3. Petite glazed-gummy 3D jelly bead core (R = 0.34, unified with main pets)
    const float R = 0.34;
    float2 q = p / R;
    float q2 = dot(q, q);
    float qLen = sqrt(q2);
    float bodyMask = 1.0 - smoothstep(0.88, 1.06, qLen);

    if (bodyMask < 0.002 && glowAlpha < 0.004) discard_fragment();

    float3 bodyRgb = in.color;
    if (bodyMask > 0.001) {
        float2 qc = (qLen > 0.999) ? (q / qLen * 0.999) : q;
        float nz = sqrt(max(1.0 - dot(qc, qc), 0.001));
        float3 N = normalize(float3(qc.x, qc.y, nz));
        float3 L1 = normalize(float3(-0.48, 0.62, 0.62));
        float ndl = max(dot(N, L1), 0.0);
        float fresnel = pow(1.0 - max(N.z, 0.0), 2.1);

        float3 deepTone = pow(max(in.color, float3(0.001)), float3(1.14)) * 0.88;
        float3 brightTone = clamp(in.color * 1.15 + float3(0.08), 0.0, 1.0);
        bodyRgb = mix(deepTone, brightTone, clamp(ndl * 0.68 + 0.38, 0.0, 1.0));
        bodyRgb = mix(bodyRgb, mix(in.color, float3(1.0), 0.48), fresnel * 0.50);

        // Crisp top-left candy specular glint
        float2 sp = qc - float2(-0.28, 0.30);
        float spec = exp(-dot(sp, sp) * 14.0);
        bodyRgb = mix(bodyRgb, float3(1.0), spec * 0.90);
        bodyRgb = clamp(bodyRgb, 0.0, 1.0);
    }

    // Blend petite jelly bead core over 4-point starburst & orbital trail (premultiplied)
    float bodyA = clamp(bodyMask * 0.96 * in.alpha, 0.0, 1.0);
    float3 premul = bodyRgb * bodyA + starColor * glowAlpha * (1.0 - bodyA * 0.72);
    float outA = clamp(bodyA + glowAlpha * (1.0 - bodyA), 0.0, 1.0);
    if (outA < 0.004) discard_fragment();
    return float4(min(premul, float3(outA)), outA);
}

// -----------------------------------------------------------------------------
// 2D Chibi Anime Sprite Pet Renderer (High-DPI Texture Atlas + Jelly Physics)
// -----------------------------------------------------------------------------
struct SpriteUniforms {
    float4 s0; // (time, aspect, pet_center_ndc_y, alpha_scale)
    float4 s1; // (cell_col, cell_row, grid_cols, grid_rows)
    float4 s2; // (scale_x, scale_y, tilt_rad, offset_y_ndc)
    float4 s3; // (offset_x_ndc, flip_x, dark, glow_intensity)
    float4 s4; // (tint_r, tint_g, tint_b, tint_mix)
};

fragment float4 fs_sprite2d(
    QuadOut in [[stage_in]],
    constant SpriteUniforms& u [[buffer(0)]],
    texture2d<float> spriteTex [[texture(0)]]
) {
    constexpr sampler linSampler(filter::linear, mag_filter::linear, min_filter::linear, address::clamp_to_edge);

    float time = u.s0.x;
    float aspect = max(0.2, u.s0.y);
    float centerY = u.s0.z;
    float alphaScale = clamp(u.s0.w, 0.0, 1.0);
    if (alphaScale < 0.004) discard_fragment();

    float2 p = in.uv;
    // Aspect-corrected local space centered at pet origin
    float2 q = float2((p.x - u.s3.x) * aspect, p.y - centerY - u.s2.w);

    // Subtle adaptive halo behind sprite so dark outlines/Zzz stay legible on dark wallpapers
    float dark = u.s3.z;
    float glowAmt = u.s3.w;
    float r2 = dot(q * float2(1.15, 1.05), q * float2(1.15, 1.05));
    float halo = exp(-r2 * 5.2) * (dark * 0.14 + glowAmt * 0.24) * alphaScale;
    float3 haloCol = mix(float3(0.55, 0.72, 1.0), u.s4.rgb, clamp(u.s4.a * 0.75 + glowAmt * 0.45, 0.0, 1.0));

    // Anchor squash/stretch & tilt around character feet (q.y = -0.56)
    float anchorY = -0.56;
    float2 rel = q - float2(0.0, anchorY);
    float cs = cos(-u.s2.z);
    float sn = sin(-u.s2.z);
    rel = float2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs);
    rel.x /= max(0.15, u.s2.x);
    rel.y /= max(0.15, u.s2.y);
    float2 qx = rel + float2(0.0, anchorY);

    // Map sprite quad [-halfExt, +halfExt] to [0, 1] cell UV
    float halfExt = 0.68;
    float2 cellUv = qx / (halfExt * 2.0) + 0.5;
    cellUv.y = 1.0 - cellUv.y; // flip Y for top-left PNG origin
    if (u.s3.y > 0.5) cellUv.x = 1.0 - cellUv.x;

    float4 texCol = float4(0.0);
    if (cellUv.x > 0.002 && cellUv.x < 0.998 && cellUv.y > 0.002 && cellUv.y < 0.998) {
        float cols = max(1.0, u.s1.z);
        float rows = max(1.0, u.s1.w);
        // Inset by 1.5 texels inside cell to eliminate any cross-cell atlas bleeding
        float2 inset = clamp(cellUv, float2(0.008), float2(0.992));
        float2 atlasUv = float2((u.s1.x + inset.x) / cols, (u.s1.y + inset.y) / rows);
        texCol = spriteTex.sample(linSampler, atlasUv);
    }

    float spriteA = clamp(texCol.a * alphaScale, 0.0, 1.0);
    float3 spriteRgb = texCol.rgb;

    // Gentle active shimmer & state tint blend (never overpowers cute anime palette)
    if (spriteA > 0.004) {
        float tintMix = clamp(u.s4.a * 0.22, 0.0, 0.25);
        spriteRgb = mix(spriteRgb, spriteRgb * 0.72 + u.s4.rgb * 0.42, tintMix);
        if (glowAmt > 0.3) {
            float sweep = exp(-pow((cellUv.x + cellUv.y - fract(time * 0.85) * 2.4 + 0.35), 2.0) * 14.0);
            spriteRgb = clamp(spriteRgb + float3(0.18, 0.20, 0.24) * sweep * glowAmt, 0.0, 1.0);
        }
    }

    float outA = clamp(spriteA + halo * (1.0 - spriteA), 0.0, 1.0);
    if (outA < 0.004) discard_fragment();
    float3 premul = spriteRgb * spriteA + haloCol * halo * (1.0 - spriteA);
    return float4(min(premul, float3(outA)), outA);
}
"""
