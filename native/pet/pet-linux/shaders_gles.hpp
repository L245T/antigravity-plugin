#pragma once

namespace agpet {

// Embedded OpenGL ES 3.00 shaders for Linux (x86_64 & aarch64) — 1:1 parity with macOS Metal & Windows D3D11
// Unified Glazed-Gummy optical pipeline (OKLab chroma-preserving dye, Beer-Lambert syrup SSS,
// studio tapered softbox reflections, spring jelly vertex deformation, 3-stage orb switch morph,
// and 4-point starburst subagent orbiters).

#define AGPET_GLES_VS_COMMON \
  "vec2 rot2(vec2 v, float a) {\n" \
  "  float c = cos(a), s = sin(a);\n" \
  "  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);\n" \
  "}\n" \
  "vec3 rotate_about(vec3 v, vec3 k, float angle) {\n" \
  "  float c = cos(angle);\n" \
  "  return v * c + cross(k, v) * sin(angle) + k * (dot(k, v) * (1.0 - c));\n" \
  "}\n" \
  "void apply_jelly_vertex(inout vec3 p, inout vec3 n, vec2 wiggle, vec2 whip, float flex_gain) {\n" \
  "  float r2 = dot(p.xy, p.xy);\n" \
  "  float w_mag = length(wiggle);\n" \
  "  if (w_mag > 1e-4) {\n" \
  "    float arm_w = (0.35 + 0.65 * clamp(r2, 0.0, 1.25)) * flex_gain;\n" \
  "    vec3 axis = normalize(vec3(-wiggle.y, wiggle.x, 0.18 * (wiggle.x - wiggle.y)));\n" \
  "    float ang = clamp(w_mag * 0.28 * arm_w, -0.52, 0.52);\n" \
  "    p = rotate_about(p, axis, ang);\n" \
  "    n = normalize(rotate_about(n, axis, ang));\n" \
  "    float sq = clamp(w_mag * 0.08 * flex_gain, 0.0, 0.14);\n" \
  "    p.xy *= (1.0 + sq * 0.45);\n" \
  "    p.z *= (1.0 - sq * 0.55);\n" \
  "    n = normalize(vec3(n.xy / (1.0 + sq * 0.45), n.z / (1.0 - sq * 0.55)));\n" \
  "  }\n" \
  "  float whip_mag = length(whip);\n" \
  "  if (whip_mag > 1e-4) {\n" \
  "    vec2 wdir = whip / whip_mag;\n" \
  "    float bend = clamp(whip_mag * 0.22 * flex_gain, 0.0, 0.34);\n" \
  "    float w_trail = clamp(r2 * 0.72 + 0.18, 0.0, 1.0);\n" \
  "    p.xy += wdir * (bend * w_trail);\n" \
  "    float df = bend * 0.75 * w_trail;\n" \
  "    n = normalize(n - vec3(wdir * (df * n.z), 0.0));\n" \
  "  }\n" \
  "}\n" \
  "void apply_sphere_morph(inout vec3 p, inout vec3 n, float ball_amt, float ball_r) {\n" \
  "  if (ball_amt < 0.001 || ball_r < 0.001) return;\n" \
  "  float len = length(p);\n" \
  "  vec3 dir = (len > 1e-4) ? (p / len) : normalize(n);\n" \
  "  vec3 sp = dir * ball_r;\n" \
  "  p = mix(p, sp, ball_amt);\n" \
  "  n = normalize(mix(n, dir, ball_amt));\n" \
  "}\n"

#define AGPET_GLES_PALETTE_COMMON \
  "vec2 rot2(vec2 v, float a) {\n" \
  "  float c = cos(a), s = sin(a);\n" \
  "  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);\n" \
  "}\n" \
  "vec3 srgb_to_linear(vec3 c) {\n" \
  "  c = clamp(c, 0.0, 1.0);\n" \
  "  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));\n" \
  "}\n" \
  "vec3 linear_to_srgb(vec3 c) {\n" \
  "  c = clamp(c, 0.0, 1.0);\n" \
  "  return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-7)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));\n" \
  "}\n" \
  "vec3 oklab_to_linear(vec3 c) {\n" \
  "  float l_ = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;\n" \
  "  float m_ = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;\n" \
  "  float s_ = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;\n" \
  "  float l = l_ * l_ * l_;\n" \
  "  float m = m_ * m_ * m_;\n" \
  "  float s = s_ * s_ * s_;\n" \
  "  return max(vec3(\n" \
  "    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,\n" \
  "    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,\n" \
  "    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s\n" \
  "  ), vec3(0.0));\n" \
  "}\n" \
  "vec3 linear_to_oklab(vec3 c) {\n" \
  "  c = max(c, vec3(1e-7));\n" \
  "  float l = pow(max(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 1e-7), 1.0 / 3.0);\n" \
  "  float m = pow(max(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 1e-7), 1.0 / 3.0);\n" \
  "  float s = pow(max(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 1e-7), 1.0 / 3.0);\n" \
  "  return vec3(\n" \
  "    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,\n" \
  "    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,\n" \
  "    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s\n" \
  "  );\n" \
  "}\n" \
  "vec3 oklab_mix_chroma(vec3 a_lin, vec3 b_lin, float t) {\n" \
  "  t = clamp(t, 0.0, 1.0);\n" \
  "  vec3 la = linear_to_oklab(max(a_lin, vec3(1e-5)));\n" \
  "  vec3 lb = linear_to_oklab(max(b_lin, vec3(1e-5)));\n" \
  "  vec3 lm = mix(la, lb, t);\n" \
  "  float c_target = mix(length(la.yz), length(lb.yz), t);\n" \
  "  float c_now = length(lm.yz);\n" \
  "  if (c_now > 1e-4) lm.yz *= mix(1.0, c_target / c_now, 0.52);\n" \
  "  return oklab_to_linear(lm);\n" \
  "}\n" \
  "vec3 sample_gummy_dye_4(\n" \
  "  vec2 p,\n" \
  "  vec2 pos_red, float k_red, float w_red,\n" \
  "  vec2 pos_yel, float k_yel, float w_yel,\n" \
  "  vec2 pos_grn, float k_grn, float w_grn,\n" \
  "  vec2 pos_blu, float k_blu, float w_blu,\n" \
  "  vec2 pos_core, float k_core, float w_core\n" \
  ") {\n" \
  "  vec4 lab_core = vec4(0.847, -0.088,  0.045, 0.099);\n" \
  "  vec4 lab_red  = vec4(0.639,  0.208,  0.098, 0.230);\n" \
  "  vec4 lab_yel  = vec4(0.860,  0.007,  0.171, 0.171);\n" \
  "  vec4 lab_grn  = vec4(0.798, -0.202,  0.160, 0.258);\n" \
  "  vec4 lab_blu  = vec4(0.552, -0.032, -0.240, 0.242);\n" \
  "\n" \
  "  float wc = w_core * exp(-dot(p - pos_core, p - pos_core) * k_core);\n" \
  "  float wr = w_red  * exp(-dot(p - pos_red,  p - pos_red)  * k_red);\n" \
  "  float wy = w_yel  * exp(-dot(p - pos_yel,  p - pos_yel)  * k_yel);\n" \
  "  float wg = w_grn  * exp(-dot(p - pos_grn,  p - pos_grn)  * k_grn);\n" \
  "  float wb = w_blu  * exp(-dot(p - pos_blu,  p - pos_blu)  * k_blu);\n" \
  "\n" \
  "  wc = pow(max(wc, 1e-6), 1.38);\n" \
  "  wr = pow(max(wr, 1e-6), 1.38);\n" \
  "  wy = pow(max(wy, 1e-6), 1.38);\n" \
  "  wg = pow(max(wg, 1e-6), 1.38);\n" \
  "  wb = pow(max(wb, 1e-6), 1.38) + 0.16;\n" \
  "\n" \
  "  vec4 acc = lab_core * wc + lab_red * wr + lab_yel * wy + lab_grn * wg + lab_blu * wb;\n" \
  "  float w_sum = max(wc + wr + wy + wg + wb, 1e-5);\n" \
  "  acc /= w_sum;\n" \
  "\n" \
  "  float cv = length(acc.yz);\n" \
  "  float keep = 0.58 * smoothstep(0.0, 0.085, cv);\n" \
  "  float cf = pow(max(cv, 1e-6), 1.0 - keep) * pow(max(acc.w, 1e-6), keep);\n" \
  "  vec2 ab = (cv > 1e-6 ? acc.yz * (cf / cv) : acc.yz) * 1.13;\n" \
  "  vec3 lin = oklab_to_linear(vec3(clamp(acc.x * 1.02, 0.0, 1.0), ab));\n" \
  "  return linear_to_srgb(lin);\n" \
  "}\n" \
  "vec3 switch_orb_palette(vec3 view_n, float unused_t) {\n" \
  "  vec2 rp = view_n.xy * 0.85;\n" \
  "  return sample_gummy_dye_4(\n" \
  "    rp,\n" \
  "    vec2( 0.52,  0.44), 4.8, 2.85,\n" \
  "    vec2(-0.34,  0.58), 5.2, 3.05,\n" \
  "    vec2(-0.62, -0.06), 5.0, 2.60,\n" \
  "    vec2( 0.14, -0.26), 2.3, 3.55,\n" \
  "    vec2(-0.36, -0.44), 3.4, 0.45\n" \
  "  );\n" \
  "}\n" \
  "vec3 antigravity_palette(vec2 p, float phase) {\n" \
  "  float sh = sin(phase) * 0.032;\n" \
  "  return sample_gummy_dye_4(\n" \
  "    p,\n" \
  "    vec2( 0.42 - sh,  0.46), 5.6, 2.75,\n" \
  "    vec2(-0.14 + sh,  0.66), 6.2, 3.05,\n" \
  "    vec2(-0.56 + sh, -0.02), 5.8, 2.55,\n" \
  "    vec2( 0.12,      -0.30), 2.3, 3.65,\n" \
  "    vec2(-0.48,      -0.52), 4.2, 0.42\n" \
  "  );\n" \
  "}\n" \
  "vec3 gemini_palette(vec2 p, float phase) {\n" \
  "  float fl = phase * 0.65;\n" \
  "  vec2 q = rot2(p, 0.08 * sin(fl * 0.62));\n" \
  "  return sample_gummy_dye_4(\n" \
  "    q,\n" \
  "    vec2(-0.46 + 0.04 * sin(fl * 0.90),  0.76 + 0.03 * cos(fl * 0.80)), 5.4, 2.85,\n" \
  "    vec2(-0.96 + 0.04 * cos(fl * 0.85), -0.04 + 0.03 * sin(fl * 0.95)), 6.2, 3.05,\n" \
  "    vec2(-0.48 + 0.04 * sin(fl * 1.00), -0.62 + 0.04 * cos(fl * 0.88)), 6.0, 2.45,\n" \
  "    vec2( 0.28 + 0.04 * cos(fl * 0.78), -0.02 + 0.03 * sin(fl * 0.86)), 2.8, 3.55,\n" \
  "    vec2( 0.08,                         -0.66),                         3.4, 0.45\n" \
  "  );\n" \
  "}\n" \
  "vec3 google_aurora(vec3 p, float t, float ry) {\n" \
  "  vec3 q = p;\n" \
  "  vec2 qxz = rot2(q.xz, t * 0.34 + ry * 0.50);\n" \
  "  q = vec3(qxz.x, q.y, qxz.y);\n" \
  "  vec2 qxy = rot2(q.xy, t * 0.18);\n" \
  "  q = vec3(qxy.x, qxy.y, q.z);\n" \
  "  float a = t * 0.36 + ry * 0.35;\n" \
  "  vec2 pos2 = p.xy + 0.07 * vec2(sin(q.z * 2.6 + t), cos(q.x * 2.4 - t));\n" \
  "  vec2 rp = rot2(pos2, a);\n" \
  "  return sample_gummy_dye_4(\n" \
  "    rp,\n" \
  "    vec2( 0.52,  0.42), 5.2, 2.85,\n" \
  "    vec2(-0.18,  0.64), 5.6, 3.05,\n" \
  "    vec2(-0.62,  0.04), 5.4, 2.60,\n" \
  "    vec2( 0.08, -0.32), 2.3, 3.55,\n" \
  "    vec2(-0.42, -0.44), 3.6, 0.45\n" \
  "  );\n" \
  "}\n" \
  "vec3 antigravity_loop_spectrum(float t) {\n" \
  "  float ang = fract(t) * 6.2831853;\n" \
  "  vec2 circle_p = vec2(cos(ang), sin(ang)) * 0.68;\n" \
  "  return sample_gummy_dye_4(\n" \
  "    circle_p,\n" \
  "    vec2( 0.66,  0.18), 4.8, 2.85,\n" \
  "    vec2( 0.10,  0.68), 5.2, 3.05,\n" \
  "    vec2(-0.64,  0.22), 5.0, 2.65,\n" \
  "    vec2(-0.08, -0.56), 2.5, 3.55,\n" \
  "    vec2( 0.00,  0.00), 3.2, 0.40\n" \
  "  );\n" \
  "}\n"

#define AGPET_GLES_GUMMY_SHADE_COMMON \
  "vec2 hash22(vec2 p) {\n" \
  "  vec2 p2 = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));\n" \
  "  return fract(sin(p2) * 43758.5453123);\n" \
  "}\n" \
  "float glazed_softbox(vec3 R, vec3 w, float hu, float hv, float r, float soft) {\n" \
  "  float t = dot(R, w);\n" \
  "  if (t <= 0.02) return 0.0;\n" \
  "  float horizon = smoothstep(0.02, 0.26, t);\n" \
  "  vec3 u = cross(w, vec3(0.0, 0.0, 1.0));\n" \
  "  float ul = length(u);\n" \
  "  u = (ul > 1e-3) ? (u / ul) : vec3(1.0, 0.0, 0.0);\n" \
  "  vec3 v = cross(u, w);\n" \
  "  vec2 p = vec2(dot(R, u), dot(R, v)) / t;\n" \
  "  vec2 q = abs(p) - vec2(hu, hv) + vec2(r);\n" \
  "  float d = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;\n" \
  "  return (1.0 - smoothstep(-soft, soft, d)) * horizon;\n" \
  "}\n" \
  "float glazed_taper_stroke(vec3 R, vec3 w, float hu, float hv, float soft, float skew, float inset_offset, float tip_flare) {\n" \
  "  float t = dot(R, w);\n" \
  "  if (t <= 0.02) return 0.0;\n" \
  "  float horizon = smoothstep(0.03, 0.44, t);\n" \
  "  vec3 u = cross(w, vec3(0.0, 0.0, 1.0));\n" \
  "  float ul = length(u);\n" \
  "  u = (ul > 1e-3) ? (u / ul) : vec3(1.0, 0.0, 0.0);\n" \
  "  vec3 v = cross(u, w);\n" \
  "  vec2 p = vec2(dot(R, u), dot(R, v)) / t;\n" \
  "  float x = p.x / hu;\n" \
  "  float xs = x + skew * (1.0 - x * x);\n" \
  "  float half_w = hv * pow(max(1.0 - xs * xs, 1e-6), 0.55);\n" \
  "  float se = soft * (1.0 + tip_flare * x * x);\n" \
  "  float across = 1.0 - smoothstep(-se, se, abs(p.y - inset_offset) - half_w);\n" \
  "  float along = 1.0 - smoothstep(0.55, 1.0, abs(x));\n" \
  "  return across * along * horizon;\n" \
  "}\n" \
  "vec3 glazed_gummy_shade(\n" \
  "  vec3 base_srgb, vec3 N, vec3 V, vec2 p_gel, float edge_e,\n" \
  "  float dark, float glow_boost, vec2 gaze_xy, float morph, float crest_glow, vec2 frag_xy\n" \
  ") {\n" \
  "  vec3 base_lin = max(srgb_to_linear(clamp(base_srgb, 0.0, 1.0)), vec3(0.002));\n" \
  "  float cos_v = clamp(dot(N, V), 0.0, 1.0);\n" \
  "  float graze = 1.0 - cos_v;\n" \
  "  float e_norm = 1.0 - sqrt(max(0.0, 1.0 - cos_v * cos_v));\n" \
  "  float e = clamp(mix(edge_e, e_norm, 0.48), 0.0, 1.0);\n" \
  "\n" \
  "  float syrup = mix(0.76, 0.84, dark);\n" \
  "  float milk = mix(0.12, 0.09, dark);\n" \
  "  vec3 sss_floor = vec3(0.014, 0.024, 0.042) * milk;\n" \
  "  vec3 key_tint = vec3(1.00, 0.990, 0.970);\n" \
  "\n" \
  "  float r_view = length(p_gel);\n" \
  "  float soak = 1.06 * (0.74 * p_gel.y + 0.26 * N.y) + 0.36 * (0.74 * p_gel.x + 0.26 * N.x);\n" \
  "  float thin = 1.0 - smoothstep(0.02, 0.78, e);\n" \
  "  float lit = smoothstep(-0.68, 0.74, soak);\n" \
  "  float belly = exp(-pow((p_gel.y + 0.42) / 0.38, 2.0)) * (1.0 - smoothstep(0.66, 0.96, r_view));\n" \
  "  float p_raw = max(0.08, 1.0 - 0.68 * lit * (0.38 + 0.62 * thin) - 0.14 * pow(max(thin, 1e-6), 1.32) + 0.38 * belly);\n" \
  "\n" \
  "  vec3 pure_c = clamp((base_lin - sss_floor * 0.45) / key_tint, vec3(0.010), vec3(0.992));\n" \
  "  vec3 sigma = -log(pure_c);\n" \
  "  vec3 sss_body = key_tint * exp(-sigma * (syrup * mix(0.32, 1.02, clamp(p_raw * 0.86, 0.0, 1.25)))) + sss_floor;\n" \
  "  vec3 body = oklab_mix_chroma(sss_body, base_lin * mix(0.92, 1.06, clamp(p_raw, 0.0, 1.0)) + sss_floor * 0.36, 0.54);\n" \
  "\n" \
  "  float tip_mask = smoothstep(0.58, 0.98, r_view) * (0.55 + 0.45 * thin);\n" \
  "  vec3 tip_pastel = clamp(body * 1.16 + vec3(0.032), vec3(0.0), vec3(0.985));\n" \
  "  body = mix(body, tip_pastel, clamp(tip_mask * mix(0.18, 0.12, dark), 0.0, 0.22));\n" \
  "\n" \
  "  float norm_deriv = length(fwidth(N));\n" \
  "  float spec_aa = 1.0 - smoothstep(0.14, 0.42, norm_deriv);\n" \
  "\n" \
  "  float fresnel_rim = pow(max(graze, 1e-6), 3.6) * (0.35 + 0.65 * thin) * (0.45 + 0.55 * spec_aa);\n" \
  "  vec3 rim_pearl = clamp(body * 1.28 + vec3(0.06, 0.075, 0.095), vec3(0.0), vec3(0.98));\n" \
  "  body = mix(body, rim_pearl, clamp(fresnel_rim * mix(0.42, 0.56, dark) * (1.0 - morph * 0.5), 0.0, 0.62));\n" \
  "\n" \
  "  vec3 R = reflect(-V, N);\n" \
  "  float gx = clamp(gaze_xy.x, -1.0, 1.0) * 0.22;\n" \
  "  float gy = clamp(gaze_xy.y, -1.0, 1.0) * 0.22;\n" \
  "  vec3 L_rim = normalize(vec3(0.54 + gx, 0.72 + gy, -0.18));\n" \
  "  vec3 L_dome = normalize(vec3(-0.62 - gx * 0.7, 0.58 - gy * 0.6, 0.34));\n" \
  "  vec3 L_card = normalize(vec3(-0.34 + gx * 0.4, -0.62, 0.64));\n" \
  "\n" \
  "  float s_rim = glazed_taper_stroke(R, L_rim, 0.48, 0.27, 0.112, 0.12, 0.36, 1.48);\n" \
  "  float s_dome = glazed_taper_stroke(R, L_dome, 0.42, 0.20, 0.106, -0.14, 0.28, 1.42);\n" \
  "  float s_card = glazed_softbox(R, L_card, 0.21, 0.095, 0.055, 0.105) * 0.26;\n" \
  "\n" \
  "  float spec_damp = (1.0 - morph * 0.65) * (0.35 + 0.65 * spec_aa);\n" \
  "  float boost = 1.0 + clamp(glow_boost, -0.25, 1.2) * 0.15;\n" \
  "  float w_dome = clamp(max(s_dome, s_card) * 0.62 * boost * spec_damp, 0.0, 0.76);\n" \
  "  float w_rim  = clamp(s_rim * 0.70 * boost * spec_damp, 0.0, 0.82);\n" \
  "\n" \
  "  vec3 spec_col = vec3(1.0, 0.996, 0.990);\n" \
  "  vec3 rim_hi_col = mix(spec_col, min(body * 1.46 + vec3(0.24), vec3(0.995)), 0.22);\n" \
  "  body = mix(body, spec_col, w_dome);\n" \
  "  body = mix(body, rim_hi_col, w_rim);\n" \
  "\n" \
  "  if (crest_glow > 1e-3) {\n" \
  "    body += mix(body, vec3(0.92, 0.97, 1.0), 0.34) * (0.28 * crest_glow * (0.45 + 0.55 * graze));\n" \
  "  }\n" \
  "\n" \
  "  vec3 enc = linear_to_srgb(max(body, vec3(0.0)));\n" \
  "  vec2 dither = hash22(frag_xy);\n" \
  "  enc = clamp(enc + (dither.x + dither.y - 1.0) / 255.0, 0.0, 1.0);\n" \
  "  if (morph > 0.001) {\n" \
  "    enc = mix(enc, floor(enc * 8.0 + 0.5) / 8.0, morph * 0.55);\n" \
  "  }\n" \
  "  return enc;\n" \
  "}\n"

// --- Pet #1: Prism ---
inline constexpr const char* GLES_VS_PRISM =
R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 aAttr;
uniform mat4 uProj;
uniform mat4 uModel;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uNormC2;
uniform vec4 uP3;
uniform vec4 uP4;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out vec2 vExtra;
out vec2 vGelUv;
out float vNdcY;
)GLSL" AGPET_GLES_VS_COMMON R"GLSL(
void main() {
  vec3 pos = aPos;
  vec3 nrm = aNorm;
  float ball_amt = uNormC1.w;
  float ball_r = uNormC2.w;
  apply_sphere_morph(pos, nrm, ball_amt, ball_r);
  apply_jelly_vertex(pos, nrm, uP4.xy, uP4.zw, 0.82 * (1.0 - ball_amt * 0.65));

  vec4 vp = uModel * vec4(pos, 1.0);
  mat3 nmat = mat3(uNormC0.xyz, uNormC1.xyz, uNormC2.xyz);
  vViewPos = vp.xyz;
  vViewNorm = normalize(nmat * nrm);
  vBaseCol = aPos;
  vExtra = vec2(1.0 - aAttr.w, 0.0);
  vGelUv = vec2(vp.x, vp.y) * 1.25;
  vec4 clip = uProj * vp;
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_PRISM =
R"GLSL(#version 300 es
precision highp float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in vec2 vExtra;
in vec2 vGelUv;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP2;
uniform vec4 uP3;
uniform vec4 uP5;
out vec4 fragColor;
)GLSL" AGPET_GLES_PALETTE_COMMON AGPET_GLES_GUMMY_SHADE_COMMON R"GLSL(
void main() {
  float morph = uNormC0.w;
  float meshA = 1.0;
  if (morph > 0.001) {
    float scanY = mix(0.78, -0.78, morph);
    meshA = smoothstep(scanY + 0.07, scanY - 0.07, vNdcY);
    if (meshA < 0.01) discard;
  }
  vec3 N = normalize(vViewNorm);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  float topMix = uP0.x;
  float flowPhase = uP0.y;
  vec3 objP = vBaseCol;
  float diagX = (objP.x - objP.y) * 0.7071;
  vec3 pal;
  if (topMix < 0.01) {
    pal = antigravity_palette(vec2(diagX, objP.z), flowPhase);
  } else if (topMix > 0.99) {
    pal = gemini_palette(vec2(objP.x, objP.y), flowPhase);
  } else {
    vec3 sideLin = srgb_to_linear(antigravity_palette(vec2(diagX, objP.z), flowPhase));
    vec3 topLin  = srgb_to_linear(gemini_palette(vec2(objP.x, objP.y), flowPhase));
    pal = linear_to_srgb(oklab_mix_chroma(sideLin, topLin, topMix));
  }
  vec3 pixBase = mix(pal, uP2.xyz, uP2.w);
  float ballAmt = uNormC1.w;
  if (ballAmt > 0.01) {
    float bm = smoothstep(0.20, 0.90, ballAmt);
    pixBase = mix(pixBase, switch_orb_palette(N, uP3.x), bm);
  }
  vec3 col = glazed_gummy_shade(
    pixBase, N, V, vGelUv, mix(vExtra.x, clamp(N.z, 0.0, 1.0), ballAmt),
    uP0.w, uP0.z + uP1.x * 0.22, uP5.xy, morph, 0.0, gl_FragCoord.xy
  );
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

// --- Pet #2: Ferro ---
inline constexpr const char* GLES_VS_FERRO =
R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uProj;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uNormC2;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP3;
uniform vec4 uP4;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out vec2 vExtra;
out vec2 vGelUv;
out float vNdcY;
)GLSL" AGPET_GLES_VS_COMMON R"GLSL(
vec3 displace_ferro(vec3 n) {
  float time = uP0.x, amp = uP0.y, speed = uP0.z;
  float split = uP1.x, squish = uP1.y, ry = uP1.z, rx = uP1.w;
  vec2 qxz = rot2(n.xz, ry);
  vec3 q1 = vec3(qxz.x, n.y, qxz.y);
  vec2 qyz = rot2(q1.yz, rx);
  vec3 q = vec3(q1.x, qyz.x, qyz.y);
  float t = time * speed;
  float surge = smoothstep(0.085, 0.112, amp);
  float r = 0.68
    + sin(q.x * 3.8 + t * 1.8) * cos(q.y * 3.6 - t * 1.4) * sin(q.z * 3.5 + t * 1.1) * (amp * 1.15)
    + sin((q.x + q.y) * 5.4 - t * 2.1) * (amp * 0.38)
    + sin((q.y - q.z) * 4.8 + t * 1.7) * cos(q.x * 4.4 - t * 1.4) * (amp * 0.11 * surge);
  vec3 p = n * r;
  if (split > 0.01) {
    vec3 budDir = normalize(vec3(0.68, 0.66, 0.24));
    float align = max(0.0, dot(n, budDir));
    float bud = pow(max(align, 1e-6), 6.0) * (0.32 + 0.06 * sin(time * 4.2)) * split;
    float waist = exp(-pow((align - 0.78) / 0.13, 2.0)) * 0.048 * split;
    p += budDir * bud - n * waist;
  }
  p.x *= (1.0 + squish * 0.16);
  p.y *= (1.0 - squish * 0.16);
  p.z *= (1.0 + squish * 0.08);
  return p;
}
void main() {
  vec3 n = normalize(aPos);
  vec3 p = displace_ferro(n);
  vec3 up = abs(n.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t1 = normalize(cross(up, n));
  vec3 t2 = cross(n, t1);
  float eps = 0.012;
  vec3 p1 = displace_ferro(normalize(n + t1 * eps));
  vec3 p2 = displace_ferro(normalize(n + t2 * eps));
  vec3 dNorm = normalize(cross(p1 - p, p2 - p));
  if (dot(dNorm, n) < 0.0) dNorm = -dNorm;

  apply_jelly_vertex(p, dNorm, uP4.xy, uP4.zw, 0.92);

  float morph = uNormC0.w;
  float ballAmt = uNormC1.w;
  float scaleOv = (uNormC2.w > 0.0001) ? uNormC2.w : 1.0;
  float flatF = smoothstep(0.0, 0.62, morph);
  float xyPop = (1.0 + 0.08 * sin(morph * 3.14159265)) * scaleOv;
  vec3 mp = vec3(p.x * xyPop, p.y * xyPop, p.z * mix(1.0, 0.05, flatF) * scaleOv);
  float yOff = mix(-0.06, 0.0, ballAmt);
  vec3 vp = mp + vec3(0.0, uP3.x + yOff, -5.25);
  vViewPos = vp;
  vViewNorm = dNorm;
  vBaseCol = p;
  vExtra = vec2(clamp(dNorm.z, 0.0, 1.0), 0.0);
  vGelUv = p.xy * 1.35;
  vec4 clip = uProj * vec4(vp, 1.0);
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_FERRO =
R"GLSL(#version 300 es
precision highp float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in vec2 vExtra;
in vec2 vGelUv;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP2;
uniform vec4 uP3;
uniform vec4 uP5;
out vec4 fragColor;
)GLSL" AGPET_GLES_PALETTE_COMMON AGPET_GLES_GUMMY_SHADE_COMMON R"GLSL(
void main() {
  float morph = uNormC0.w;
  float meshA = 1.0;
  if (morph > 0.001) {
    float scanY = mix(0.78, -0.78, morph);
    meshA = smoothstep(scanY + 0.07, scanY - 0.07, vNdcY);
    if (meshA < 0.01) discard;
  }
  vec3 N = normalize(vViewNorm);
  vec3 V = normalize(-vViewPos);
  vec3 pixBase = mix(google_aurora(vBaseCol, uP0.x * uP0.z, uP1.z), uP2.xyz, uP2.w);
  float ballAmt = uNormC1.w;
  if (ballAmt > 0.01) {
    float bm = smoothstep(0.20, 0.90, ballAmt);
    pixBase = mix(pixBase, switch_orb_palette(N, uP0.x), bm);
  }
  vec3 col = glazed_gummy_shade(
    pixBase, N, V, vGelUv, vExtra.x,
    uP0.w, 0.35 + uP3.w * 0.25, uP5.xy, morph, 0.0, gl_FragCoord.xy
  );
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

// --- Pet #3: Mobius ---
inline constexpr const char* GLES_VS_MOBIUS =
R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 aAttr;
uniform mat4 uProj;
uniform mat4 uModel;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uNormC2;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP3;
uniform vec4 uP4;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out vec2 vExtra;
out vec2 vGelUv;
out float vNdcY;
)GLSL" AGPET_GLES_VS_COMMON R"GLSL(
void main() {
  vec3 p = aPos;
  vec3 n = aNorm;
  float ballAmt = uNormC1.w;
  float ballR = uNormC2.w;
  if (aAttr.z > 0.5) p.z += uP1.y * (1.0 - ballAmt);
  apply_sphere_morph(p, n, ballAmt, ballR);
  apply_jelly_vertex(p, n, uP4.xy, uP4.zw, 0.75 * (1.0 - ballAmt * 0.65));

  vec4 vp = uModel * vec4(p, 1.0);
  mat3 nmat = mat3(uNormC0.xyz, uNormC1.xyz, uNormC2.xyz);
  vViewPos = vp.xyz;
  vViewNorm = normalize(nmat * n);
  if (aAttr.z > 0.5) {
    vBaseCol = vec3(-1.0, 0.0, 0.0);
    vExtra = vec2(1.0, 0.12);
  } else {
    vBaseCol = vec3(aAttr.x, 0.0, 0.0);
    float pkt = pow(max(0.5 + 0.5 * sin(aAttr.x * 12.5664 - uP0.y * uP1.z), 1e-6), 10.0);
    vExtra = vec2(0.0, pkt * (0.14 + uP1.w * 0.28));
  }
  vGelUv = vp.xy * 1.15;
  vec4 clip = uProj * vp;
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_MOBIUS =
R"GLSL(#version 300 es
precision highp float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in vec2 vExtra;
in vec2 vGelUv;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP2;
uniform vec4 uP3;
uniform vec4 uP5;
out vec4 fragColor;
)GLSL" AGPET_GLES_PALETTE_COMMON AGPET_GLES_GUMMY_SHADE_COMMON R"GLSL(
void main() {
  float morph = uNormC0.w;
  float meshA = 1.0;
  if (morph > 0.001) {
    float scanY = mix(0.78, -0.78, morph);
    meshA = smoothstep(scanY + 0.07, scanY - 0.07, vNdcY);
    if (meshA < 0.01) discard;
  }
  vec3 N = normalize(vViewNorm);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  float edgeE = vExtra.x > 0.5 ? 0.65 : 0.42;
  vec3 pixBase = vExtra.x > 0.5
    ? mix(vec3(0.24, 0.62, 1.00), uP2.xyz, uP2.w)
    : mix(antigravity_loop_spectrum(vBaseCol.x + uP0.y * 0.14), uP2.xyz, uP2.w);
  float ballAmt = uNormC1.w;
  if (ballAmt > 0.01) {
    float bm = smoothstep(0.20, 0.90, ballAmt);
    pixBase = mix(pixBase, switch_orb_palette(N, uP3.x), bm);
  }
  vec3 col = glazed_gummy_shade(
    pixBase, N, V, vGelUv, mix(edgeE, clamp(N.z, 0.0, 1.0), ballAmt),
    uP0.w, 0.25 + uP1.w * 0.25, uP5.xy, morph, vExtra.y * (1.0 - ballAmt), gl_FragCoord.xy
  );
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

// --- Pet #4: Gemini Spark ---
inline constexpr const char* GLES_VS_GEMINI =
R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 aAttr;
uniform mat4 uProj;
uniform mat4 uModel;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uNormC2;
uniform vec4 uP3;
uniform vec4 uP4;
uniform vec4 uP5;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out vec2 vExtra;
out vec2 vGelUv;
out float vNdcY;
)GLSL" AGPET_GLES_VS_COMMON R"GLSL(
void apply_gemini_thinking_wave(inout vec3 pos, inout vec3 nrm, float phase, float amp, out float crest_out) {
  crest_out = 0.0;
  if (amp < 1e-4) return;
  vec2 p = pos.xy;
  float r2 = dot(p, p);
  float r_s = sqrt(r2 + 0.0025);
  float r = max(r_s - 0.04, 0.0);
  vec2 grad_r = p / r_s;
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
  vec2 grad_z = grad_r * ddz_dr;
  vec2 n_xy = (nrm.xy / max(xy_scale, 0.65)) - grad_z * nrm.z;
  nrm = normalize(vec3(n_xy, nrm.z / max(z_thick, 0.65)));

  float tip_rip = clamp(w_fall * max(-delta_p, 0.0), 0.0, 1.0);
  crest_out = clamp((0.38 * center_g + 0.62 * tip_rip) * (amp / 0.145), 0.0, 1.0);
}
void main() {
  vec3 pos = aPos;
  vec3 nrm = aNorm;
  float waveCrest = 0.0;
  float ballAmt = uNormC1.w;
  float ballR = uNormC2.w;
  apply_gemini_thinking_wave(pos, nrm, uP5.z, uP5.w * (1.0 - ballAmt), waveCrest);
  apply_sphere_morph(pos, nrm, ballAmt, ballR);
  apply_jelly_vertex(pos, nrm, uP4.xy, uP4.zw, 1.18 * (1.0 - ballAmt * 0.65));

  vec4 vp = uModel * vec4(pos, 1.0);
  mat3 nmat = mat3(uNormC0.xyz, uNormC1.xyz, uNormC2.xyz);
  vViewPos = vp.xyz;
  vViewNorm = normalize(nmat * nrm);
  vBaseCol = vec3(0.0);
  vExtra = vec2(aAttr.w, waveCrest);
  vGelUv = aAttr.xy;
  vec4 clip = uProj * vp;
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_GEMINI =
R"GLSL(#version 300 es
precision highp float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in vec2 vExtra;
in vec2 vGelUv;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uNormC1;
uniform vec4 uP0;
uniform vec4 uP2;
uniform vec4 uP3;
uniform vec4 uP5;
out vec4 fragColor;
)GLSL" AGPET_GLES_PALETTE_COMMON AGPET_GLES_GUMMY_SHADE_COMMON R"GLSL(
void main() {
  float morph = uNormC0.w;
  float meshA = 1.0;
  if (morph > 0.001) {
    float scanY = mix(0.78, -0.78, morph);
    meshA = smoothstep(scanY + 0.07, scanY - 0.07, vNdcY);
    if (meshA < 0.01) discard;
  }
  vec3 N = normalize(vViewNorm);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  vec3 pixBase = mix(gemini_palette(vGelUv, uP0.y), uP2.xyz, uP2.w);
  float ballAmt = uNormC1.w;
  if (ballAmt > 0.01) {
    float bm = smoothstep(0.20, 0.90, ballAmt);
    pixBase = mix(pixBase, switch_orb_palette(N, uP3.x), bm);
  }
  vec3 col = glazed_gummy_shade(
    pixBase, N, V, vGelUv, mix(vExtra.x, clamp(N.z, 0.0, 1.0), ballAmt),
    uP0.w, uP0.z + 0.15, uP5.xy, morph, vExtra.y * (1.0 - ballAmt), gl_FragCoord.xy
  );
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

// --- Fullscreen Quad + Ambient Shadow & Rings ---
inline constexpr const char* GLES_VS_FULLSCREEN = R"GLSL(#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  const vec2 pos[6] = vec2[6](
    vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
    vec2(-1.0, -1.0), vec2(1.0,  1.0), vec2(-1.0, 1.0)
  );
  gl_Position = vec4(pos[gl_VertexID], 0.0, 1.0);
  vUv = pos[gl_VertexID];
}
)GLSL";

inline constexpr const char* GLES_FS_AMBIENT = R"GLSL(#version 300 es
precision highp float;
in vec2 vUv;
uniform vec4 uA0;
uniform vec4 uA1;
uniform vec4 uA2;
out vec4 fragColor;
void main() {
  float aspect = uA2.x, morph = uA2.y;
  vec2 p = vec2(vUv.x * aspect, vUv.y - uA0.w) * 1.15;
  if (morph > 0.5) {
    float c = 1.84 / 24.0;
    p = (floor(p / c) + 0.5) * c;
  }
  if (abs(p.x) > 0.92 || abs(p.y) > 0.92) discard;

  float t = uA0.x, dark = uA0.y, hover = uA0.z;
  vec3 accumRgb = vec3(0.0);
  float accumA = 0.0;

  float shScale = max(0.58, 1.0 - hover * 0.16);
  vec2 sd = vec2(p.x / (0.44 * shScale), (p.y + 0.56) / (0.095 * shScale));
  float shR2 = dot(sd, sd);
  if (shR2 < 1.0) {
    float sa = (1.0 - shR2) * (1.0 - shR2) * mix(0.17, 0.36, dark);
    float caustic = exp(-shR2 * 4.5);
    vec3 shCol = mix(vec3(0.06, 0.14, 0.30), vec3(0.14, 0.42, 0.88), caustic * mix(0.42, 0.25, dark));
    accumRgb += shCol * sa * (1.0 - accumA);
    accumA += sa * (1.0 - accumA);
  }
  float r = length(p);
  if (uA1.x > 0.5) {
    float phase = fract(t * 0.9);
    float rr = 0.42 + phase * 0.38;
    float ra = exp(-pow((r - rr) / 0.018, 2.0)) * (1.0 - phase) * 0.72;
    accumRgb += vec3(0.96, 0.62, 0.04) * ra * (1.0 - accumA);
    accumA += ra * (1.0 - accumA);
  }
  float patAge = uA1.w;
  if (patAge >= 0.0 && patAge < 0.85) {
    float phase = patAge / 0.85;
    float rr = 0.32 + phase * 0.48;
    float ra = exp(-pow((r - rr) / 0.018, 2.0)) * (1.0 - phase) * 0.62;
    vec3 rc = mix(vec3(0.15, 0.40, 0.92), vec3(0.58, 0.77, 0.99), dark);
    accumRgb += rc * ra * (1.0 - accumA);
    accumA += ra * (1.0 - accumA);
  }
  if (accumA < 0.002) discard;
  fragColor = vec4(accumRgb, clamp(accumA, 0.0, 1.0));
}
)GLSL";

// --- Ultra-Low-Power 2D Pixel Art Sprite + 3D <-> 2D Holographic Scanline Morph ---
inline constexpr const char* GLES_FS_PIXEL2D =
R"GLSL(#version 300 es
precision highp float;
in vec2 vUv;
uniform vec4 uQ0;
uniform vec4 uQ1;
uniform vec4 uQ2;
uniform vec4 uQ3;
out vec4 fragColor;
)GLSL" AGPET_GLES_PALETTE_COMMON R"GLSL(
float gemini_2d_radius(float theta) {
  float p = 0.44;
  float eps = 0.046;
  float ca = abs(cos(theta));
  float sa = abs(sin(theta));
  float t1 = pow(ca * ca + eps * eps, p * 0.5);
  float t2 = pow(sa * sa + eps * eps, p * 0.5);
  float norm = pow(1.0 + eps * eps, p * 0.5) + pow(eps * eps, p * 0.5);
  return pow(max((t1 + t2) / norm, 1e-6), -1.0 / p);
}
float pixel_pet_sdf(vec2 q, int petId, float gem, float qt, int st, float cwAngle, float gemAmp) {
  if (petId == 3) {
    float breathe = 1.0 + 0.022 * sin(qt * 3.0) + gemAmp * 0.12 * sin(qt * 5.2);
    float R = 0.47 * breathe;
    vec2 qc = q - vec2(0.0, 0.04);
    float r = length(qc);
    float th = atan(qc.y, qc.x) + cwAngle;
    return r - R * gemini_2d_radius(th);
  } else if (petId == 0) {
    vec2 qs = (q - vec2(0.0, 0.03)) / 0.88;
    if (gem > 0.5) {
      vec2 a = abs(qs);
      float gScale = (st == 2) ? (1.0 + 0.06 * sin(qt * 14.0))
                   : (st == 1) ? (1.0 + 0.04 * sin(qt * 4.2)) : 1.0;
      a /= gScale;
      return (pow(max(a.x, 1e-6), 0.58) + pow(max(a.y, 1e-6), 0.58) - 0.68) * 0.88;
    }
    vec2 qp = qs;
    if (st == 1) {
      qp = rot2(qs, sin(qt * 2.6) * 0.16);
    } else if (st == 2) {
      float thrust = sin(qt * 13.0) * 0.07;
      qp = rot2(qs, sin(qt * 7.0) * 0.08);
      qp = vec2(qp.x / (1.0 - thrust * 0.65), qp.y / (1.0 + thrust));
    }
    float dArch = 1.0;
    if (qp.y <= 0.50 && qp.y >= -0.48) {
      float t = clamp((0.50 - qp.y) / 0.98, 0.0, 1.0);
      float flare = (st == 2) ? (0.045 * t) : 0.0;
      float outerW = (0.54 + flare) * pow(max(t, 1e-6), 0.60) + 0.04 * sin(t * 3.14159);
      float dOut = abs(qp.x) - outerW;
      float dIn = -1.0;
      if (qp.y < 0.02) {
        float ti = clamp((0.02 - qp.y) / 0.50, 0.0, 1.0);
        dIn = (st == 2 ? 0.36 : 0.33) * pow(max(ti, 1e-6), 0.72) - abs(qp.x);
      }
      dArch = max(dOut, dIn);
    }
    return dArch * 0.88;
  } else if (petId == 1) {
    vec2 qc = q - vec2(0.0, 0.04);
    float ang = atan(qc.y, qc.x);
    float wob = 0.0;
    float baseR = 0.38;
    if (st == 6) {
      wob = 0.0;
    } else if (st == 1) {
      wob = sin(ang * 4.0 + qt * 3.6) * 0.046 + cos(ang * 2.0 - qt * 2.4) * 0.020;
      baseR = 0.375 + 0.020 * sin(qt * 4.2);
    } else if (st == 2) {
      wob = sin(ang * 6.0 - qt * 11.5) * 0.058 + sin(ang * 3.0 + qt * 8.0) * 0.020;
      baseR = 0.385 + 0.020 * sin(qt * 14.0);
    } else {
      wob = sin(ang * 3.0 + qt * 3.0) * 0.022;
    }
    float d = length(qc) - (baseR + wob);
    if (st == 3) d = min(d, length(qc - vec2(0.25, 0.23)) - (0.125 + 0.018 * sin(qt * 5.0)));
    return d;
  } else {
    vec2 qc = q - vec2(0.0, 0.04);
    float coreR = (st == 1) ? (0.086 + 0.012 * sin(qt * 4.8))
                : (st == 2) ? (0.088 + 0.012 * sin(qt * 14.0))
                : 0.078;
    float dCore = length(qc) - coreR;
    float dLoop = 1e6;
    float rot = (st == 6) ? (qt * 0.25)
              : (st == 1) ? (sin(qt * 1.6) * 0.95 + qt * 0.25)
              : (st == 2) ? (qt * 3.65)
              : (qt * 0.75);
    float rMajor = (st == 2) ? 0.268
                 : (st == 1) ? (0.254 + 0.014 * sin(qt * 3.8))
                 : 0.250;
    float rMinor = (st == 2) ? 0.124 : 0.114;
    float tubeR  = (st == 2) ? 0.072 : 0.068;
    for (int i = 0; i < 24; ++i) {
      float a = (float(i) / 24.0) * 6.2831853 + rot;
      vec2 c = vec2(rMajor * cos(a) + rMinor * cos(2.0 * a), rMajor * sin(a) - rMinor * sin(2.0 * a));
      dLoop = min(dLoop, length(qc - c) - tubeR);
    }
    return min(dCore, dLoop);
  }
}
vec3 pixel_pet_color(vec2 q, int petId, float gem, float qt, int st, float cwAngle, float gemFlow) {
  if (petId == 3) {
    vec2 qc = q - vec2(0.0, 0.04);
    float ca = cos(cwAngle), sa = sin(cwAngle);
    vec2 qLocal = vec2(qc.x * ca - qc.y * sa, qc.x * sa + qc.y * ca);
    return gemini_palette(qLocal / 0.47, gemFlow);
  } else if (petId == 0) {
    vec2 qs = (q - vec2(0.0, 0.03)) / 0.88;
    float flow = (st == 2) ? (qt * 2.8) : (st == 1) ? (qt * 1.2) : (qt * 0.6);
    vec3 col = (gem > 0.5)
      ? gemini_palette(qs * 1.45, flow)
      : antigravity_palette(vec2(qs.x * 1.45, qs.y * 1.35), flow);
    if (st == 1) {
      float scanY = -0.46 + fract(qt * 0.65) * 0.96;
      float band = exp(-pow((qs.y - scanY) / 0.085, 2.0));
      col = mix(col, vec3(0.92, 0.98, 1.0), band * 0.52);
    } else if (st == 2) {
      float wave = 0.5 + 0.5 * sin(qs.y * 16.0 - qt * 15.0);
      col = mix(col, vec3(1.0, 0.99, 0.92), smoothstep(0.62, 0.98, wave) * 0.50);
    }
    return col;
  } else if (petId == 1) {
    vec2 qc = q - vec2(0.0, 0.04);
    float flow = (st == 2) ? (qt * 3.4) : (st == 1) ? (qt * 1.45) : (qt * 0.9);
    vec3 col = google_aurora(vec3(qc.x * 1.50, qc.y * 1.50, 0.35), flow, st == 2 ? 0.55 : 0.3);
    if (st == 2) {
      float r = length(qc);
      float ripple = 0.5 + 0.5 * sin(r * 24.0 - qt * 16.0);
      col = mix(col, vec3(1.0, 0.99, 0.92), smoothstep(0.70, 0.98, ripple) * 0.42);
    }
    return col;
  } else {
    vec2 qc = q - vec2(0.0, 0.04);
    float coreLim = (st == 1) ? 0.104 : (st == 2) ? 0.106 : 0.092;
    if (length(qc) < coreLim) {
      if (st == 1) {
        float p = 0.5 + 0.5 * sin(qt * 4.8);
        return mix(vec3(0.46, 0.82, 1.00), vec3(1.0, 0.96, 0.78), p * 0.78);
      }
      if (st == 2) {
        float p = 0.5 + 0.5 * sin(qt * 14.0);
        return mix(vec3(0.75, 0.95, 1.00), vec3(1.0, 1.0, 0.94), 0.55 + 0.45 * p);
      }
      return vec3(0.55, 0.80, 1.00);
    }
    float ang = atan(qc.y, qc.x) / 6.2831853 + 0.5;
    float specSpeed = (st == 2) ? 1.15 : (st == 1) ? 0.32 : 0.18;
    vec3 col = antigravity_loop_spectrum(ang + qt * specSpeed);
    if (st == 1) {
      float da1 = abs(fract(ang - fract(qt * 0.52) + 0.5) - 0.5);
      float da2 = abs(fract(ang + fract(qt * 0.52) + 0.5) - 0.5);
      if (min(da1, da2) < 0.065) col = mix(col, vec3(1.0, 0.99, 0.90), 0.75);
    } else if (st == 2) {
      float tri = fract(ang * 3.0 - qt * 2.2);
      float pulse = smoothstep(0.68, 0.98, tri) + smoothstep(0.18, 0.0, tri);
      col = mix(col, vec3(1.0, 0.99, 0.95), clamp(pulse, 0.0, 1.0) * 0.75);
    } else {
      float da = abs(fract(ang - fract(qt * 0.45) + 0.5) - 0.5);
      if (da < 0.06) col = mix(col, vec3(1.0), 0.65);
    }
    return col;
  }
}
void main() {
  float morph = uQ1.y;
  if (morph < 0.001) discard;
  float t = uQ0.x, dark = uQ0.z, centerY = uQ0.w, aspect = uQ1.x, gem = uQ1.w;
  int petId = int(uQ0.y + 0.5), st = int(uQ2.y + 0.5);
  float bobY = uQ2.x, errMix = uQ2.w;
  float rawPy = vUv.y - centerY;
  float scanY = mix(0.78, -0.78, morph);
  float reveal = (morph >= 0.999) ? 1.0 : smoothstep(scanY - 0.07, scanY + 0.07, rawPy);
  float pop = 1.0 + 0.08 * sin(morph * 3.14159265);
  vec2 p = vec2(vUv.x * aspect, rawPy) / pop;

  float cwAngle = uQ3.x;
  float gemFlow = uQ3.y;
  float gemAmp = uQ3.z;
  float swT = uQ3.w;

  float qt = t;
  float cs = 1.62 / 36.0;
  float hopPx = round(bobY * 16.0) * cs;
  float shakePx = (st == 5) ? round(sin(qt * 28.0)) * cs * 0.85 : 0.0;
  vec2 qRaw = p - vec2(shakePx, hopPx);

  bool swOrbMode = false;
  float swOrbR = 0.0;
  if (swT > 0.001 && swT < 0.999) {
    if (swT < 0.36) {
      float uIn = swT / 0.36;
      float sc = max(0.28, 1.0 - 0.72 * uIn * uIn);
      qRaw /= sc;
    } else if (swT < 0.56) {
      swOrbMode = true;
      float beat = (swT - 0.36) / 0.20;
      swOrbR = 0.145 + 0.025 * sin(beat * 3.14159265);
    } else {
      float vOut = (swT - 0.56) / 0.44;
      float vm1 = vOut - 1.0;
      float back = 1.0 + 2.35 * vm1 * vm1 * vm1 + 1.35 * vm1 * vm1;
      float sc = max(0.26, 0.26 + 0.74 * back);
      qRaw /= sc;
    }
  }

  vec2 cell = floor(qRaw / cs);
  vec2 pc = (cell + 0.5) * cs;
  if (abs(pc.x) > 0.84 || abs(pc.y) > 0.84) discard;

  float d = swOrbMode
    ? (length(pc) - swOrbR)
    : pixel_pet_sdf(pc, petId, gem, qt, st, cwAngle, gemAmp);
  bool inside = (d <= 0.0), border = false;
  if (!inside) {
    float dn = swOrbMode
      ? (min(min(length(pc + vec2(cs, 0.0)), length(pc - vec2(cs, 0.0))),
             min(length(pc + vec2(0.0, cs)), length(pc - vec2(0.0, cs)))) - swOrbR)
      : min(
          min(pixel_pet_sdf(pc + vec2(cs, 0.0), petId, gem, qt, st, cwAngle, gemAmp),
              pixel_pet_sdf(pc - vec2(cs, 0.0), petId, gem, qt, st, cwAngle, gemAmp)),
          min(pixel_pet_sdf(pc + vec2(0.0, cs), petId, gem, qt, st, cwAngle, gemAmp),
              pixel_pet_sdf(pc - vec2(0.0, cs), petId, gem, qt, st, cwAngle, gemAmp))
        );
    border = (dn <= 0.0);
  }
  bool confetti = false;
  vec3 cCol = vec3(1.0);
  bool inSwitch = (swT > 0.001 && swT < 0.999);
  if (st == 4 && !inside && !border && !inSwitch) {
    vec2 c1 = vec2(-10.0, 9.0 + floor(sin(qt * 5.0) + 0.5));
    vec2 c2 = vec2( 10.0, 8.0 + floor(cos(qt * 5.0) + 0.5));
    if (all(equal(cell, c1))) { confetti = true; cCol = vec3(1.00, 0.84, 0.14); }
    else if (all(equal(cell, c2))) { confetti = true; cCol = vec3(0.00, 0.78, 0.45); }
    else if (all(equal(cell, vec2(-7.0, 12.0)))) { confetti = true; cCol = vec3(0.20, 0.55, 1.00); }
    else if (all(equal(cell, vec2( 7.0, 12.0)))) { confetti = true; cCol = vec3(0.99, 0.28, 0.26); }
  }
  float scanBand = (morph > 0.01 && morph < 0.99 && (inside || border))
    ? exp(-pow(abs(rawPy - scanY) / 0.038, 2.0)) * sin(morph * 3.14159265) : 0.0;
  if (!inside && !border && !confetti) discard;
  vec3 col;
  float alpha = reveal;
  if (confetti) {
    col = cCol;
    alpha = reveal * 0.95;
  } else if (inside) {
    col = swOrbMode
      ? google_aurora(vec3(pc.x * 4.5, pc.y * 4.5, 0.45), t * 3.2, t * 2.0)
      : pixel_pet_color(pc, petId, gem, qt, st, cwAngle, gemFlow);
    vec2 pcC = pc - vec2(0.0, petId == 0 ? 0.03 : 0.04);
    float depthT = clamp(-d / (petId == 2 ? 0.08 : 0.19), 0.0, 1.0);
    float rimT = 1.0 - smoothstep(0.0, 0.45, depthT);
    float diag = (-pcC.x * 0.55 + pcC.y * 0.84);
    float lightGain = mix(0.92, 1.13, smoothstep(-0.30, 0.30, diag));
    col = clamp(col * lightGain + vec3(0.06, 0.07, 0.09) * rimT, 0.0, 1.0);
    if (petId == 3) {
      vec2 hUv = rot2(pcC - vec2(-0.085, 0.105), 0.72);
      vec2 hN = hUv / vec2(0.115, 0.036);
      float hlArc = exp(-dot(hN, hN) * 2.2);
      vec2 dN = (pcC - vec2(0.045, 0.165)) / vec2(0.042, 0.042);
      float hlDot = exp(-dot(dN, dN) * 2.4);
      float spec = clamp(max(hlArc * 0.92, hlDot * 0.78), 0.0, 1.0);
      if (spec > 0.46) {
        col = mix(col, vec3(1.0, 0.996, 0.99), smoothstep(0.46, 0.78, spec) * 0.88);
      }
    } else if (petId == 1) {
      vec2 hUv = rot2(pcC - vec2(-0.125, 0.135), 0.72);
      vec2 hN = hUv / vec2(0.11, 0.036);
      float hlArc = exp(-dot(hN, hN) * 2.2);
      vec2 dN = (pcC - vec2(-0.02, 0.21)) / vec2(0.038, 0.038);
      float hlDot = exp(-dot(dN, dN) * 2.4);
      float spec = clamp(max(hlArc * 0.90, hlDot * 0.74), 0.0, 1.0);
      if (spec > 0.48) {
        col = mix(col, vec3(1.0, 0.996, 0.99), smoothstep(0.48, 0.80, spec) * 0.86);
      }
    } else {
      vec2 hl = (petId == 0 && gem < 0.5) ? vec2(-0.08, 0.24) : vec2(-0.12, 0.20);
      vec2 hN = (pcC - hl) / vec2(0.068, 0.044);
      float spec = exp(-dot(hN, hN) * 2.2);
      if (spec > 0.48) {
        col = mix(col, vec3(1.0, 0.996, 0.99), smoothstep(0.48, 0.82, spec) * 0.80);
      }
    }
    col = floor(col * 24.0 + 0.5) / 24.0;
    if (errMix > 0.01) col = mix(col, vec3(1.0, 0.26, 0.24), errMix);
  } else {
    vec3 baseC = pixel_pet_color(pc, petId, gem, qt, st, cwAngle, gemFlow);
    col = clamp(baseC * mix(0.68, 0.82, dark) + mix(vec3(0.02, 0.03, 0.05), vec3(0.06, 0.08, 0.12), dark), 0.0, 1.0);
    if (errMix > 0.01) col = mix(col, vec3(0.75, 0.12, 0.12), errMix);
  }
  if (scanBand > 0.01) {
    col = clamp(col + vec3(0.65, 0.92, 1.0) * scanBand * 1.15, 0.0, 1.0);
    alpha = max(alpha, scanBand * 0.95);
  }
  if (alpha < 0.01) discard;
  fragColor = vec4(col * alpha, alpha);
}
)GLSL";

// --- Instanced Subagent Orbiters (4-Pointed Starburst + Petite Glazed-Gummy Bead Core) ---
inline constexpr const char* GLES_VS_ORBITER = R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec4 iPosSize;
layout(location=1) in vec4 iVelPad;
layout(location=2) in vec4 iColorPad;
out vec2 vLocal;
out vec3 vColor;
out float vAlpha;
out vec2 vTailDir;
out float vSpeed;
out float vPixelMode;
void main() {
  const vec2 c[6] = vec2[6](
    vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
    vec2(-1.0, -1.0), vec2(1.0,  1.0), vec2(-1.0, 1.0)
  );
  vec2 k = c[gl_VertexID];
  float size = iPosSize.z * 2.05, asp = iVelPad.w;
  float cx = iPosSize.x / asp, cy = iPosSize.y + iVelPad.z;
  gl_Position = vec4(cx + (k.x * size) / asp, cy + k.y * size, 0.0, 1.0);
  vLocal = k * 2.05;
  vColor = iColorPad.xyz;
  vAlpha = iPosSize.w;
  vPixelMode = iColorPad.w;
  float vl = length(iVelPad.xy);
  vTailDir = vl > 0.001 ? (iVelPad.xy / vl) : vec2(1.0, 0.0);
  vSpeed = clamp(vl, 0.0, 4.0);
}
)GLSL";

inline constexpr const char* GLES_FS_ORBITER = R"GLSL(#version 300 es
precision highp float;
in vec2 vLocal;
in vec3 vColor;
in float vAlpha;
in vec2 vTailDir;
in float vSpeed;
in float vPixelMode;
out vec4 fragColor;
void main() {
  if (vPixelMode > 0.5) {
    vec2 g = floor(vLocal * 2.2 + 0.5);
    float d1 = abs(g.x) + abs(g.y);
    if (d1 > 1.5) discard;
    bool isCore = (d1 < 0.5);
    vec3 rgb = isCore ? mix(vColor, vec3(1.0), 0.72) : vColor;
    float a = clamp((isCore ? 0.98 : 0.90) * vAlpha, 0.0, 1.0);
    fragColor = vec4(rgb * a, a);
    return;
  }

  vec2 p = vLocal;
  float r = length(p);

  float tailLen = clamp(0.68 + vSpeed * 0.62, 0.68, 1.98);
  float tProj = dot(p, -vTailDir);
  float tPerp = abs(p.x * vTailDir.y - p.y * vTailDir.x);
  float tailW = mix(0.14, 0.032, clamp(tProj / tailLen, 0.0, 1.0));
  float tail = (tProj > 0.12 && tProj < tailLen)
    ? exp(-(tPerp * tPerp) / max(0.0012, tailW * tailW))
      * (1.0 - smoothstep(0.12, tailLen, tProj))
      * clamp(0.20 + vSpeed * 0.18, 0.20, 0.56)
    : 0.0;

  float starMetric = pow(abs(p.x) + 1e-4, 0.52) + pow(abs(p.y) + 1e-4, 0.52);
  float starFlare = 1.0 - smoothstep(0.60, 0.96, starMetric);
  float rayX = exp(-abs(p.y) * 12.5) * exp(-abs(p.x) * 2.15) * (1.0 - smoothstep(0.55, 1.38, abs(p.x)));
  float rayY = exp(-abs(p.x) * 12.5) * exp(-abs(p.y) * 2.15) * (1.0 - smoothstep(0.55, 1.38, abs(p.y)));
  float crossRays = clamp((rayX + rayY) * 0.82, 0.0, 1.0);
  float halo = exp(-r * r * 3.1) * 0.24;

  float glowAlpha = clamp((starFlare * 0.72 + crossRays * 0.68 + tail + halo) * vAlpha, 0.0, 1.0);
  float coreGleam = exp(-r * r * 14.0);
  vec3 starColor = clamp(mix(vColor, vec3(1.0), clamp(coreGleam * 0.72 + crossRays * 0.24, 0.0, 0.82)), 0.0, 1.0);

  float R = 0.34;
  vec2 q = p / R;
  float q2 = dot(q, q);
  float qLen = sqrt(q2);
  float bodyMask = 1.0 - smoothstep(0.88, 1.06, qLen);

  if (bodyMask < 0.002 && glowAlpha < 0.004) discard;

  vec3 bodyRgb = vColor;
  if (bodyMask > 0.001) {
    vec2 qc = (qLen > 0.999) ? (q / qLen * 0.999) : q;
    float nz = sqrt(max(1.0 - dot(qc, qc), 0.001));
    vec3 N = normalize(vec3(qc.x, qc.y, nz));
    vec3 L1 = normalize(vec3(-0.48, 0.62, 0.62));
    float ndl = max(dot(N, L1), 0.0);
    float fresnel = pow(max(1.0 - max(N.z, 0.0), 1e-6), 2.1);

    vec3 deepTone = pow(max(vColor, vec3(0.001)), vec3(1.14)) * 0.88;
    vec3 brightTone = clamp(vColor * 1.15 + vec3(0.08), 0.0, 1.0);
    bodyRgb = mix(deepTone, brightTone, clamp(ndl * 0.68 + 0.38, 0.0, 1.0));
    bodyRgb = mix(bodyRgb, mix(vColor, vec3(1.0), 0.48), fresnel * 0.50);

    vec2 sp = qc - vec2(-0.28, 0.30);
    float spec = exp(-dot(sp, sp) * 14.0);
    bodyRgb = mix(bodyRgb, vec3(1.0), spec * 0.90);
    bodyRgb = clamp(bodyRgb, 0.0, 1.0);
  }

  float bodyA = clamp(bodyMask * 0.96 * vAlpha, 0.0, 1.0);
  vec3 premul = bodyRgb * bodyA + starColor * glowAlpha * (1.0 - bodyA * 0.72);
  float outA = clamp(bodyA + glowAlpha * (1.0 - bodyA), 0.0, 1.0);
  if (outA < 0.004) discard;
  fragColor = vec4(min(premul, vec3(outA)), outA);
}
)GLSL";

// --- 2D Chibi Anime Sprite Pet Renderer ---
inline constexpr const char* GLES_FS_SPRITE2D = R"GLSL(#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec4 s0; // (time, aspect, pet_center_ndc_y, alpha_scale)
uniform vec4 s1; // (cell_col, cell_row, grid_cols, grid_rows)
uniform vec4 s2; // (scale_x, scale_y, tilt_rad, offset_y_ndc)
uniform vec4 s3; // (offset_x_ndc, flip_x, dark, glow_intensity)
uniform vec4 s4; // (tint_r, tint_g, tint_b, tint_mix)
uniform sampler2D uSpriteTex;

void main() {
  float time = s0.x;
  float aspect = max(0.2, s0.y);
  float centerY = s0.z;
  float alphaScale = clamp(s0.w, 0.0, 1.0);
  if (alphaScale < 0.004) discard;

  vec2 p = vUv;
  vec2 q = vec2((p.x - s3.x) * aspect, p.y - centerY - s2.w);

  float dark = s3.z;
  float glowAmt = s3.w;
  vec2 qh = q * vec2(1.15, 1.05);
  float halo = exp(-dot(qh, qh) * 5.2) * (dark * 0.14 + glowAmt * 0.24) * alphaScale;
  vec3 haloCol = mix(vec3(0.55, 0.72, 1.0), s4.rgb, clamp(s4.a * 0.75 + glowAmt * 0.45, 0.0, 1.0));

  float anchorY = -0.56;
  vec2 rel = q - vec2(0.0, anchorY);
  float cs = cos(-s2.z);
  float sn = sin(-s2.z);
  rel = vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs);
  rel.x /= max(0.15, s2.x);
  rel.y /= max(0.15, s2.y);
  vec2 qx = rel + vec2(0.0, anchorY);

  float halfExt = 0.68;
  vec2 cellUv = qx / (halfExt * 2.0) + 0.5;
  cellUv.y = 1.0 - cellUv.y;
  if (s3.y > 0.5) cellUv.x = 1.0 - cellUv.x;

  vec4 texCol = vec4(0.0);
  if (cellUv.x > 0.002 && cellUv.x < 0.998 && cellUv.y > 0.002 && cellUv.y < 0.998) {
    float cols = max(1.0, s1.z);
    float rows = max(1.0, s1.w);
    vec2 inset = clamp(cellUv, vec2(0.008), vec2(0.992));
    vec2 atlasUv = vec2((s1.x + inset.x) / cols, (s1.y + inset.y) / rows);
    texCol = texture(uSpriteTex, atlasUv);
  }

  float spriteA = clamp(texCol.a * alphaScale, 0.0, 1.0);
  vec3 spriteRgb = texCol.rgb;
  if (spriteA > 0.004) {
    float tintMix = clamp(s4.a * 0.22, 0.0, 0.25);
    spriteRgb = mix(spriteRgb, spriteRgb * 0.72 + s4.rgb * 0.42, tintMix);
    if (glowAmt > 0.3) {
      float sweep = exp(-pow((cellUv.x + cellUv.y - fract(time * 0.85) * 2.4 + 0.35), 2.0) * 14.0);
      spriteRgb = clamp(spriteRgb + vec3(0.18, 0.20, 0.24) * sweep * glowAmt, 0.0, 1.0);
    }
  }

  float outA = clamp(spriteA + halo * (1.0 - spriteA), 0.0, 1.0);
  if (outA < 0.004) discard;
  vec3 premul = spriteRgb * spriteA + haloCol * halo * (1.0 - spriteA);
  fragColor = vec4(min(premul, vec3(outA)), outA);
}
)GLSL";

inline constexpr const char* GLES_VS_BUBBLE = R"GLSL(#version 300 es
precision mediump float;
uniform vec4 uRect;
out vec2 vUv;
void main() {
  const vec2 uvs[6] = vec2[6](
    vec2(0.0, 1.0), vec2(1.0, 1.0), vec2(1.0, 0.0),
    vec2(0.0, 1.0), vec2(1.0, 0.0), vec2(0.0, 0.0)
  );
  vUv = uvs[gl_VertexID];
  gl_Position = vec4(mix(uRect.x, uRect.z, vUv.x), mix(uRect.w, uRect.y, vUv.y), 0.0, 1.0);
}
)GLSL";

inline constexpr const char* GLES_FS_BUBBLE = R"GLSL(#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 fragColor;
void main() { fragColor = texture(uTex, vUv); }
)GLSL";

#undef AGPET_GLES_VS_COMMON
#undef AGPET_GLES_PALETTE_COMMON
#undef AGPET_GLES_GUMMY_SHADE_COMMON

} // namespace agpet
