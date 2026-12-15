#pragma once

namespace agpet {

// Embedded HLSL Shader Model 5.0 (D3D11) — 1:1 parity with macOS Metal & WebGL2
inline constexpr const char* HLSL_SHADERS_SOURCE = R"HLSL(
cbuffer PetCB : register(b0) {
    column_major float4x4 proj;
    column_major float4x4 model;
    float4 norm_c0;
    float4 norm_c1;
    float4 norm_c2;
    float4 p0;
    float4 p1;
    float4 p2;
    float4 p3;
};

cbuffer AmbientCB : register(b1) {
    float4 a0; // (time, dark, hover_lift, pet_center_y)
    float4 a1; // (attention_active, 0, 0, pat_age)
    float4 a2; // (aspect, pixel_morph, 0, 0)
};

cbuffer BubbleCB : register(b2) {
    float4 rect;   // (left, bottom, right, top) in NDC
    float4 params; // (alpha, 0, 0, 0)
};

cbuffer PixelCB : register(b3) {
    float4 q0; // (time, pet_id, dark, pet_center_y)
    float4 q1; // (aspect, pixel_morph_eased, morph_dir, gemini_mode)
    float4 q2; // (bob_y, state_id, pat_age, error_tint_mix)
};

struct MeshIn {
    float3 pos  : POSITION;
    float3 norm : NORMAL;
    float4 attr : TEXCOORD0;
};

struct PetOut {
    float4 clip_pos  : SV_POSITION;
    float3 view_pos  : TEXCOORD0;
    float3 view_norm : TEXCOORD1;
    float3 base_col  : TEXCOORD2;
    float2 extra     : TEXCOORD3;
    float  ndc_y     : TEXCOORD4;
};

float2 rot2(float2 v, float a) {
    float c = cos(a), s = sin(a);
    return float2(c * v.x - s * v.y, s * v.x + c * v.y);
}

float blob2(float2 p, float2 c, float2 r) {
    float2 d = (p - c) / r;
    return exp(-dot(d, d) * 1.45);
}

float3 antigravity_palette(float2 p, float phase) {
    float sh = sin(phase) * 0.035;
    float3 c_blue   = float3(0.192, 0.525, 1.000);
    float3 c_sky    = float3(0.420, 0.675, 1.000);
    float3 c_red    = float3(0.988, 0.255, 0.239);
    float3 c_yellow = float3(1.000, 0.845, 0.145);
    float3 c_orange = float3(0.992, 0.595, 0.080);
    float3 c_green  = float3(0.000, 0.725, 0.361);
    float3 col = c_blue;
    float w_sky    = blob2(p, float2(-0.56, -0.47), float2(0.46, 0.38)) * 0.50
                   + blob2(p, float2( 0.44, -0.14), float2(0.44, 0.36)) * 0.24;
    float w_green  = blob2(p, float2(-0.46 + sh, 0.05), float2(0.36, 0.40));
    float w_yellow = blob2(p, float2(-0.18 + sh, 0.51), float2(0.38, 0.31));
    float w_orange = blob2(p, float2( 0.05 + sh, 0.56), float2(0.34, 0.27));
    float w_red    = blob2(p, float2( 0.32 - sh, 0.38), float2(0.42, 0.38));
    col = lerp(col, c_sky,    saturate(min(w_sky, 0.65)));
    col = lerp(col, c_green,  saturate(min(w_green  * 0.96, 0.94)));
    col = lerp(col, c_yellow, saturate(min(w_yellow * 0.98, 0.95)));
    col = lerp(col, c_orange, saturate(min(w_orange * 0.68, 0.68)));
    col = lerp(col, c_red,    saturate(min(w_red    * 0.96, 0.95)));
    return col;
}

float3 gemini_palette(float2 p, float phase) {
    float sh = cos(phase) * 0.045;
    float3 c_blue   = float3(0.192, 0.525, 1.000);
    float3 c_red    = float3(0.988, 0.255, 0.239);
    float3 c_yellow = float3(0.996, 0.765, 0.045);
    float3 c_green  = float3(0.000, 0.725, 0.361);
    float3 col = c_blue;
    float w_green  = blob2(p, float2(-0.08 + sh, -0.78), float2(0.56, 0.66));
    float w_yellow = blob2(p, float2(-0.78, 0.02 + sh),  float2(0.66, 0.56));
    float w_red    = blob2(p, float2(-0.04 - sh, 0.78),  float2(0.56, 0.68));
    float w_blue_r = blob2(p, float2( 0.46, 0.0),        float2(0.75, 0.75));
    col = lerp(col, c_green,  saturate(min(w_green  * 0.98, 0.96)));
    col = lerp(col, c_yellow, saturate(min(w_yellow * 0.98, 0.96)));
    col = lerp(col, c_red,    saturate(min(w_red    * 0.98, 0.96)));
    col = lerp(col, c_blue,   saturate(min(w_blue_r * 0.55, 0.55)));
    return col;
}

float3 mul_norm(float3 n) {
    return normalize(norm_c0.xyz * n.x + norm_c1.xyz * n.y + norm_c2.xyz * n.z);
}

// --- Pet #1: Prism ---
PetOut vs_prism(MeshIn input) {
    PetOut o;
    float4 vp = mul(model, float4(input.pos, 1.0));
    float top_mix = p0.x;
    float flow_phase = p0.y;
    float diag_x = (input.pos.x - input.pos.y) * 0.7071;
    float3 col;
    if (top_mix < 0.01) col = antigravity_palette(float2(diag_x, input.pos.z), flow_phase);
    else if (top_mix > 0.99) col = gemini_palette(float2(input.pos.x, input.pos.y), flow_phase);
    else col = lerp(antigravity_palette(float2(diag_x, input.pos.z), flow_phase), gemini_palette(float2(input.pos.x, input.pos.y), flow_phase), top_mix);
    o.view_pos = vp.xyz;
    o.view_norm = mul_norm(input.norm);
    o.base_col = lerp(col, p2.xyz, p2.w);
    o.extra = float2(0.0, 0.0);
    float4 clip = mul(proj, vp);
    clip.y += p3.y * clip.w;
    o.clip_pos = clip;
    o.ndc_y = (clip.y / clip.w) - p3.y;
    return o;
}

float4 ps_prism(PetOut input, bool ff : SV_IsFrontFace) : SV_TARGET {
    float morph = norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = lerp(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, input.ndc_y);
        if (mesh_a < 0.01) discard;
    }
    float3 N = normalize(input.view_norm);
    if (!ff) N = -N;
    float3 V = normalize(-input.view_pos);
    float3 L1 = float3(-0.376, 0.602, 0.710);
    float3 L2 = float3( 0.684, -0.368, 0.631);
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float dark = p0.w, glow_boost = p0.z, growth = p1.x;
    float shade = lerp(0.84, 0.76, dark) + diff1 * 0.24 + diff2 * 0.09;
    float3 color = input.base_col * shade;
    float3 H1 = normalize(L1 + V);
    float nh = max(dot(N, H1), 0.0);
    float spec = (pow(nh, 42.0) * (0.32 + 0.14 * glow_boost) + pow(nh, 10.0) * 0.08) * (1.0 - morph * 0.65);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float3 rim_col = lerp(float3(1, 1, 1), input.base_col * 1.35 + float3(0.18, 0.18, 0.18), 0.55);
    float rim_strength = (lerp(0.20, 0.42, dark) + growth * 0.14 + glow_boost * 0.16) * (1.0 - morph * 0.5);
    color = saturate(color + float3(spec, spec, spec) + rim_col * (fresnel * rim_strength));
    if (morph > 0.001) color = lerp(color, floor(color * 8.0 + 0.5) / 8.0, morph * 0.55);
    return float4(color * mesh_a, mesh_a);
}

// --- Pet #2: Ferro ---
float3 google_aurora(float3 p, float t, float ry) {
    float3 q = p;
    float2 qxz = rot2(q.xz, t * 0.38 + ry * 0.55);
    q = float3(qxz.x, q.y, qxz.y);
    float2 qxy = rot2(q.xy, t * 0.22);
    q = float3(qxy.x, qxy.y, q.z);
    float3 c_blue   = float3(0.192, 0.525, 1.000);
    float3 c_sky    = float3(0.420, 0.675, 1.000);
    float3 c_red    = float3(0.988, 0.255, 0.239);
    float3 c_yellow = float3(1.000, 0.845, 0.145);
    float3 c_orange = float3(0.992, 0.595, 0.080);
    float3 c_green  = float3(0.000, 0.725, 0.361);
    float a = t * 0.42 + ry * 0.40;
    float2 pos2 = p.xy + 0.08 * float2(sin(q.z * 2.8 + t), cos(q.x * 2.6 - t));
    float2 rot_pos = rot2(pos2, a);
    float3 col = c_blue;
    float w_sky    = blob2(rot_pos, float2(-0.46, -0.42), float2(0.48, 0.44)) * 0.48
                   + blob2(rot_pos, float2( 0.44, -0.18), float2(0.46, 0.42)) * 0.24;
    float w_green  = blob2(rot_pos, float2(-0.56, 0.06), float2(0.46, 0.54));
    float w_yellow = blob2(rot_pos, float2(-0.22, 0.54), float2(0.48, 0.42));
    float w_orange = blob2(rot_pos, float2( 0.08, 0.58), float2(0.40, 0.36));
    float w_red    = blob2(rot_pos, float2( 0.46, 0.38), float2(0.50, 0.48));
    col = lerp(col, c_sky,    saturate(min(w_sky, 0.62)));
    col = lerp(col, c_green,  saturate(min(w_green  * 0.96, 0.95)));
    col = lerp(col, c_yellow, saturate(min(w_yellow * 0.98, 0.95)));
    col = lerp(col, c_orange, saturate(min(w_orange * 0.68, 0.68)));
    col = lerp(col, c_red,    saturate(min(w_red    * 0.96, 0.95)));
    return col;
}

float3 displace_ferro(float3 n) {
    float time = p0.x, amp = p0.y, speed = p0.z;
    float split = p1.x, squish = p1.y, ry = p1.z, rx = p1.w;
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

PetOut vs_ferro(MeshIn input) {
    float3 n = normalize(input.pos);
    float3 p = displace_ferro(n);
    float3 up = abs(n.y) < 0.92 ? float3(0, 1, 0) : float3(1, 0, 0);
    float3 t1 = normalize(cross(up, n));
    float3 t2 = cross(n, t1);
    float eps = 0.012;
    float3 p1v = displace_ferro(normalize(n + t1 * eps));
    float3 p2v = displace_ferro(normalize(n + t2 * eps));
    float3 d_norm = normalize(cross(p1v - p, p2v - p));
    if (dot(d_norm, n) < 0.0) d_norm = -d_norm;
    float morph = norm_c0.w;
    float flat = smoothstep(0.0, 0.62, morph);
    float xy_pop = 1.0 + 0.08 * sin(morph * 3.14159265);
    float3 mp = float3(p.x * xy_pop, p.y * xy_pop, p.z * lerp(1.0, 0.05, flat));
    float3 view_pos = mp + float3(0.0, p3.x - 0.06, -5.25);
    PetOut o;
    o.view_pos = view_pos;
    o.view_norm = d_norm;
    o.base_col = lerp(google_aurora(p, p0.x * p0.z, p1.z), p2.xyz, p2.w);
    o.extra = float2(0.0, 0.0);
    float4 clip = mul(proj, float4(view_pos, 1.0));
    clip.y += p3.y * clip.w;
    o.clip_pos = clip;
    o.ndc_y = (clip.y / clip.w) - p3.y;
    return o;
}

float4 ps_ferro(PetOut input) : SV_TARGET {
    float morph = norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = lerp(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, input.ndc_y);
        if (mesh_a < 0.01) discard;
    }
    float3 N = normalize(input.view_norm);
    float3 V = normalize(-input.view_pos);
    float3 L1 = float3(-0.376, 0.602, 0.710);
    float3 L2 = float3( 0.684, -0.368, 0.631);
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float dark = p0.w, growth = p3.w;
    float shade = lerp(0.84, 0.76, dark) + diff1 * 0.24 + diff2 * 0.09;
    float3 col = input.base_col * shade;
    float3 H1 = normalize(L1 + V);
    float nh = max(dot(N, H1), 0.0);
    float spec = (pow(nh, 42.0) * 0.38 + pow(nh, 10.0) * 0.09) * (1.0 - morph * 0.65);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float3 rim_col = lerp(float3(1, 1, 1), input.base_col * 1.35 + float3(0.18, 0.18, 0.18), 0.55);
    float rim_strength = (lerp(0.20, 0.42, dark) + growth * 0.14) * (1.0 - morph * 0.5);
    col = saturate(col + float3(spec, spec, spec) + rim_col * (fresnel * rim_strength));
    if (morph > 0.001) col = lerp(col, floor(col * 8.0 + 0.5) / 8.0, morph * 0.55);
    return float4(col * mesh_a, mesh_a);
}

// --- Pet #3: Mobius ---
float3 antigravity_loop_spectrum(float t) {
    float u_val = frac(t);
    float3 c_blue   = float3(0.192, 0.525, 1.000);
    float3 c_sky    = float3(0.420, 0.675, 1.000);
    float3 c_green  = float3(0.000, 0.725, 0.361);
    float3 c_yellow = float3(1.000, 0.845, 0.145);
    float3 c_orange = float3(0.992, 0.595, 0.080);
    float3 c_red    = float3(0.988, 0.255, 0.239);
    float3 col = c_blue;
    col = lerp(col, c_sky,    smoothstep(0.00, 0.14, u_val));
    col = lerp(col, c_green,  smoothstep(0.14, 0.32, u_val));
    col = lerp(col, c_yellow, smoothstep(0.32, 0.50, u_val));
    col = lerp(col, c_orange, smoothstep(0.50, 0.60, u_val));
    col = lerp(col, c_red,    smoothstep(0.60, 0.74, u_val));
    col = lerp(col, c_blue,   smoothstep(0.74, 0.94, u_val));
    return col;
}

PetOut vs_mobius(MeshIn input) {
    float3 p = input.pos;
    if (input.attr.z > 0.5) p.z += p1.y;
    float4 vp = mul(model, float4(p, 1.0));
    PetOut o;
    o.view_pos = vp.xyz;
    o.view_norm = mul_norm(input.norm);
    if (input.attr.z > 0.5) {
        o.base_col = lerp(float3(0.38, 0.66, 1.00), p2.xyz, p2.w);
        o.extra = float2(1.0, 0.0);
    } else {
        o.base_col = lerp(antigravity_loop_spectrum(input.attr.x + p0.y * 0.14), p2.xyz, p2.w);
        float pkt = pow(0.5 + 0.5 * sin(input.attr.x * 12.5664 - p0.y * p1.z), 10.0);
        o.extra = float2(0.0, pkt * (0.06 + p1.w * 0.14));
    }
    float4 clip = mul(proj, vp);
    clip.y += p3.y * clip.w;
    o.clip_pos = clip;
    o.ndc_y = (clip.y / clip.w) - p3.y;
    return o;
}

float4 ps_mobius(PetOut input, bool ff : SV_IsFrontFace) : SV_TARGET {
    float morph = norm_c0.w;
    float mesh_a = 1.0;
    if (morph > 0.001) {
        float scan_y = lerp(0.78, -0.78, morph);
        mesh_a = smoothstep(scan_y + 0.07, scan_y - 0.07, input.ndc_y);
        if (mesh_a < 0.01) discard;
    }
    float3 N = normalize(input.view_norm);
    if (!ff) N = -N;
    float3 V = normalize(-input.view_pos);
    float3 L1 = float3(-0.376, 0.602, 0.710);
    float3 L2 = float3( 0.684, -0.368, 0.631);
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float dark = p0.w, growth = p1.x, pulse_boost = p1.w;
    bool is_core = input.extra.x > 0.5;
    float v_pulse = input.extra.y;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float3 H1 = normalize(L1 + V);
    float nh = max(dot(N, H1), 0.0);
    float spec = pow(nh, 42.0), spec_broad = pow(nh, 10.0);
    float shade = lerp(0.84, 0.76, dark) + diff1 * 0.24 + diff2 * 0.09;
    float3 base_col = is_core ? lerp(input.base_col, float3(0.72, 0.88, 1.0), diff1 * 0.32) : input.base_col;
    float3 rim_col = lerp(float3(1, 1, 1), base_col * 1.35 + float3(0.18, 0.18, 0.18), 0.55);
    float rim_strength = (lerp(0.20, 0.42, dark) + growth * 0.14 + pulse_boost * 0.08) * (1.0 - morph * 0.5);
    float spec_w = is_core ? 0.42 : 0.34;
    float3 col = saturate(base_col * (shade + v_pulse)
        + float3(1, 1, 1) * ((spec * spec_w + spec_broad * 0.08) * (1.0 - morph * 0.65))
        + rim_col * (fresnel * rim_strength));
    if (morph > 0.001) col = lerp(col, floor(col * 8.0 + 0.5) / 8.0, morph * 0.55);
    return float4(col * mesh_a, mesh_a);
}

// --- Ambient Backdrop ---
struct QuadOut {
    float4 clip_pos : SV_POSITION;
    float2 uv       : TEXCOORD0;
};

QuadOut vs_fullscreen(uint vid : SV_VertexID) {
    static const float2 pos[6] = {
        float2(-1, -1), float2( 1, -1), float2( 1,  1),
        float2(-1, -1), float2( 1,  1), float2(-1,  1)
    };
    QuadOut o;
    o.clip_pos = float4(pos[vid], 0.0, 1.0);
    o.uv = pos[vid];
    return o;
}

float4 ps_ambient(QuadOut input) : SV_TARGET {
    float aspect = a2.x;
    float morph = a2.y;
    float2 p = float2(input.uv.x * aspect, input.uv.y - a0.w) * 1.15;
    if (morph > 0.5) {
        float c = 1.84 / 24.0;
        p = (floor(p / c) + 0.5) * c;
    }
    if (abs(p.x) > 0.92 || abs(p.y) > 0.92) discard;

    float t = a0.x, dark = a0.y, hover = a0.z;
    float3 accum_rgb = float3(0, 0, 0);
    float accum_a = 0.0;

    float sh_scale = max(0.58, 1.0 - hover * 0.16);
    float2 sd = float2(p.x / (0.44 * sh_scale), (p.y + 0.56) / (0.095 * sh_scale));
    float sh_r2 = dot(sd, sd);
    if (sh_r2 < 1.0) {
        float sa = (1.0 - sh_r2) * (1.0 - sh_r2) * lerp(0.20, 0.42, dark);
        accum_rgb += float3(0.04, 0.07, 0.14) * sa * (1.0 - accum_a);
        accum_a += sa * (1.0 - accum_a);
    }

    float r = length(p);
    if (a1.x > 0.5) {
        float phase = frac(t * 0.9);
        float rr = 0.42 + phase * 0.38;
        float ring = exp(-pow((r - rr) / 0.018, 2.0));
        float ra = ring * (1.0 - phase) * 0.72;
        accum_rgb += float3(0.96, 0.62, 0.04) * ra * (1.0 - accum_a);
        accum_a += ra * (1.0 - accum_a);
    }

    float pat_age = a1.w;
    if (pat_age >= 0.0 && pat_age < 0.85) {
        float phase = pat_age / 0.85;
        float rr = 0.32 + phase * 0.48;
        float ring = exp(-pow((r - rr) / 0.018, 2.0));
        float ra = ring * (1.0 - phase) * 0.62;
        float3 rc = lerp(float3(0.15, 0.40, 0.92), float3(0.58, 0.77, 0.99), dark);
        accum_rgb += rc * ra * (1.0 - accum_a);
        accum_a += ra * (1.0 - accum_a);
    }

    if (accum_a < 0.002) discard;
    return float4(accum_rgb, saturate(accum_a));
}

// --- Ultra-Low-Power 2D Pixel Art Sprite + 3D<->2D Scanline Morph ---
float pixel_pet_sdf(float2 q, int pet_id, float gemini_mode, float qt, int state_id) {
    if (pet_id == 0) {
        if (gemini_mode > 0.5) {
            float2 a = abs(q);
            return pow(a.x, 0.58) + pow(a.y, 0.58) - 0.68;
        }
        if (q.y > 0.50 || q.y < -0.48) return 1.0;
        float t = saturate((0.50 - q.y) / 0.98);
        float outer_w = 0.54 * pow(t, 0.60) + 0.04 * sin(t * 3.14159);
        float d_out = abs(q.x) - outer_w;
        float d_in = -1.0;
        if (q.y < 0.02) {
            float ti = saturate((0.02 - q.y) / 0.50);
            float inner_w = 0.33 * pow(ti, 0.72);
            d_in = inner_w - abs(q.x);
        }
        return max(d_out, d_in);
    } else if (pet_id == 1) {
        float wob = (state_id == 6) ? 0.0 : sin(atan2(q.y, q.x) * 3.0 + qt * 3.0) * 0.025;
        float d = length(q) - (0.43 + wob);
        if (state_id == 3) {
            float bud_r = 0.14 + 0.02 * sin(qt * 5.0);
            d = min(d, length(q - float2(0.28, 0.26)) - bud_r);
        }
        return d;
    } else {
        float d_core = length(q) - 0.125;
        float d_loop = 1e6;
        float rot = qt * (state_id == 6 ? 0.25 : 0.75);
        [unroll]
        for (int i = 0; i < 18; ++i) {
            float a = (float(i) / 18.0) * 6.2831853 + rot;
            float2 c = float2(
                0.30 * cos(a) + 0.14 * cos(2.0 * a),
                0.30 * sin(a) - 0.14 * sin(2.0 * a)
            );
            d_loop = min(d_loop, length(q - c) - 0.088);
        }
        return min(d_core, d_loop);
    }
}

float3 pixel_pet_color(float2 q, int pet_id, float gemini_mode, float qt, int state_id) {
    if (pet_id == 0) {
        if (gemini_mode > 0.5) return gemini_palette(q * 1.45, qt * 0.6);
        return antigravity_palette(float2(q.x * 1.45, q.y * 1.35), qt * 0.6);
    } else if (pet_id == 1) {
        return google_aurora(float3(q.x * 1.35, q.y * 1.35, 0.35), qt * 0.9, 0.3);
    } else {
        if (length(q) < 0.145) return float3(0.55, 0.80, 1.00);
        float ang = atan2(q.y, q.x) / 6.2831853 + 0.5;
        float3 col = antigravity_loop_spectrum(ang + qt * 0.18);
        float pulse_ang = frac(qt * 0.45);
        float da = abs(frac(ang - pulse_ang + 0.5) - 0.5);
        if (da < 0.06) col = lerp(col, float3(1, 1, 1), 0.65);
        return col;
    }
}

float4 ps_pixel2d(QuadOut input) : SV_TARGET {
    float morph = q1.y;
    if (morph < 0.001) discard;
    float t = q0.x;
    int pet_id = int(q0.y + 0.5);
    float dark = q0.z;
    float center_y = q0.w;
    float aspect = q1.x;
    float gemini_mode = q1.w;
    float bob_y = q2.x;
    int state_id = int(q2.y + 0.5);
    float error_mix = q2.w;

    float raw_py = input.uv.y - center_y;
    float scan_y = lerp(0.78, -0.78, morph);
    float reveal = (morph >= 0.999) ? 1.0 : smoothstep(scan_y - 0.07, scan_y + 0.07, raw_py);

    float pop = 1.0 + 0.08 * sin(morph * 3.14159265);
    float2 p = float2(input.uv.x * aspect, raw_py) / pop;

    float qt = (morph >= 0.999) ? (floor(t * 8.0) / 8.0) : t;
    float cell_sz = 1.62 / 24.0;

    float hop_px = round(bob_y * 12.0) * cell_sz;
    float shake_px = (state_id == 5) ? round(sin(qt * 28.0)) * cell_sz * 0.85 : 0.0;
    float2 q_raw = p - float2(shake_px, hop_px);

    float2 cell = floor(q_raw / cell_sz);
    float2 pc = (cell + 0.5) * cell_sz;
    if (abs(pc.x) > 0.84 || abs(pc.y) > 0.84) discard;

    float d = pixel_pet_sdf(pc, pet_id, gemini_mode, qt, state_id);
    bool inside = (d <= 0.0);
    bool border = false;
    if (!inside) {
        float dn = min(
            min(pixel_pet_sdf(pc + float2(cell_sz, 0.0), pet_id, gemini_mode, qt, state_id),
                pixel_pet_sdf(pc - float2(cell_sz, 0.0), pet_id, gemini_mode, qt, state_id)),
            min(pixel_pet_sdf(pc + float2(0.0, cell_sz), pet_id, gemini_mode, qt, state_id),
                pixel_pet_sdf(pc - float2(0.0, cell_sz), pet_id, gemini_mode, qt, state_id))
        );
        border = (dn <= 0.0);
    }

    bool confetti = false;
    float3 confetti_col = float3(1, 1, 1);
    if (state_id == 4 && !inside && !border) {
        float2 c1 = float2(-7.0, 6.0 + floor(sin(qt * 5.0) + 0.5));
        float2 c2 = float2( 7.0, 5.0 + floor(cos(qt * 5.0) + 0.5));
        float2 c3 = float2(-5.0, 8.0);
        float2 c4 = float2( 5.0, 8.0);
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

    if (!inside && !border && !confetti) discard;

    float3 col;
    float alpha = reveal;
    if (confetti) {
        col = confetti_col;
        alpha = reveal * 0.95;
    } else if (inside) {
        col = pixel_pet_color(pc, pet_id, gemini_mode, qt, state_id);
        float diag_light = (-pc.x * 0.7 + pc.y * 0.9);
        if (diag_light > 0.14) col = saturate(col * 1.12 + 0.05);
        else if (diag_light < -0.18) col *= 0.84;
        float2 hl = (pet_id == 0 && gemini_mode < 0.5) ? float2(-0.10, 0.28)
                  : (pet_id == 1) ? float2(-0.15, 0.18) : float2(-0.14, 0.22);
        if (length(pc - hl) < cell_sz * 1.05) col = lerp(col, float3(1, 1, 1), 0.78);
        col = floor(col * 12.0 + 0.5) / 12.0;
        if (error_mix > 0.01) col = lerp(col, float3(1.0, 0.26, 0.24), error_mix);
    } else {
        float3 base_c = pixel_pet_color(pc, pet_id, gemini_mode, qt, state_id);
        col = lerp(base_c * 0.40, float3(0.10, 0.14, 0.24), dark > 0.5 ? 0.25 : 0.45);
        if (error_mix > 0.01) col = lerp(col, float3(0.75, 0.12, 0.12), error_mix);
    }

    if (scan_band > 0.01) {
        col = saturate(col + float3(0.65, 0.92, 1.0) * scan_band * 1.15);
        alpha = max(alpha, scan_band * 0.95);
    }

    if (alpha < 0.01) discard;
    return float4(col * alpha, alpha);
}

// --- Instanced Subagent Orbiters ---
struct OrbiterIn {
    float4 pos_size  : TEXCOORD0;
    float4 vel_pad   : TEXCOORD1;
    float4 color_pad : TEXCOORD2;
    uint   vid       : SV_VertexID;
};

struct OrbiterOut {
    float4 clip_pos   : SV_POSITION;
    float2 local      : TEXCOORD0;
    float3 color      : TEXCOORD1;
    float  alpha      : TEXCOORD2;
    float2 tail_dir   : TEXCOORD3;
    float  pixel_mode : TEXCOORD4;
};

OrbiterOut vs_orbiter(OrbiterIn input) {
    static const float2 corners[6] = {
        float2(-1, -1), float2( 1, -1), float2( 1,  1),
        float2(-1, -1), float2( 1,  1), float2(-1,  1)
    };
    float2 c = corners[input.vid];
    float size = input.pos_size.z * 1.85;
    float aspect = input.vel_pad.w;
    float cx = input.pos_size.x / aspect;
    float cy = input.pos_size.y + input.vel_pad.z;
    OrbiterOut o;
    o.clip_pos = float4(cx + (c.x * size) / aspect, cy + c.y * size, 0.0, 1.0);
    o.local = c * 1.85;
    o.color = input.color_pad.xyz;
    o.alpha = input.pos_size.w;
    o.pixel_mode = input.color_pad.w;
    float2 v = input.vel_pad.xy;
    float vl = length(v);
    o.tail_dir = vl > 0.001 ? (v / vl) : float2(1.0, 0.0);
    return o;
}

float4 ps_orbiter(OrbiterOut input) : SV_TARGET {
    if (input.pixel_mode > 0.5) {
        float2 g = floor(input.local * 2.4 + 0.5);
        float d1 = abs(g.x) + abs(g.y);
        if (d1 > 2.0) discard;
        float core = (d1 < 0.5) ? 0.85 : 0.0;
        float a = saturate((d1 < 1.5 ? 0.96 : 0.58) * input.alpha);
        float3 rgb = saturate(input.color + float3(core, core, core));
        return float4(rgb * a, a);
    }
    float2 p = input.local;
    float r = length(p);
    float glow = exp(-r * r * 2.4) * 0.42;
    float star_d = pow(abs(p.x), 0.58) + pow(abs(p.y), 0.58);
    float star = 1.0 - smoothstep(0.62, 0.74, star_d);
    float core = exp(-r * r * 38.0) * 0.92;
    float t_proj = dot(p, -input.tail_dir);
    float t_perp = abs(p.x * input.tail_dir.y - p.y * input.tail_dir.x);
    float tail = (t_proj > 0.05 && t_proj < 1.65)
        ? exp(-t_perp * t_perp * 90.0) * (1.0 - smoothstep(0.0, 1.55, t_proj)) * 0.40 : 0.0;
    float a = saturate((glow + star + tail) * input.alpha);
    if (a < 0.004) discard;
    float3 rgb = saturate(input.color * (0.95 + glow * 0.3) + float3(core, core, core));
    return float4(rgb * a, a);
}

// --- Cached DirectWrite Bubble Quad ---
Texture2D bub_tex : register(t0);
SamplerState bub_samp : register(s0);

struct BubbleOut {
    float4 clip_pos : SV_POSITION;
    float2 uv       : TEXCOORD0;
};

BubbleOut vs_bubble(uint vid : SV_VertexID) {
    static const float2 uvs[6] = {
        float2(0, 1), float2(1, 1), float2(1, 0),
        float2(0, 1), float2(1, 0), float2(0, 0)
    };
    float2 uv = uvs[vid];
    BubbleOut o;
    o.clip_pos = float4(lerp(rect.x, rect.z, uv.x), lerp(rect.w, rect.y, uv.y), 0.0, 1.0);
    o.uv = uv;
    return o;
}

float4 ps_bubble(BubbleOut input) : SV_TARGET {
    float4 c = bub_tex.Sample(bub_samp, input.uv);
    return c * params.x;
}
)HLSL";

} // namespace agpet
