#pragma once

namespace agpet {

// Embedded OpenGL ES 3.00 shaders for Linux (x86_64 & aarch64) — 1:1 parity with Metal & D3D11

inline constexpr const char* GLES_VS_PRISM = R"GLSL(#version 300 es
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
uniform vec4 uP2;
uniform vec4 uP3;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out float vNdcY;

float blob2(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return exp(-dot(d, d) * 1.45); }
vec3 antigravity_palette(vec2 p, float phase) {
  float sh = sin(phase) * 0.035;
  vec3 cBlue = vec3(0.192, 0.525, 1.000), cSky = vec3(0.420, 0.675, 1.000);
  vec3 cRed = vec3(0.988, 0.255, 0.239), cYellow = vec3(1.000, 0.845, 0.145);
  vec3 cOrange = vec3(0.992, 0.595, 0.080), cGreen = vec3(0.000, 0.725, 0.361);
  vec3 col = cBlue;
  float wSky = blob2(p, vec2(-0.56, -0.47), vec2(0.46, 0.38)) * 0.50 + blob2(p, vec2(0.44, -0.14), vec2(0.44, 0.36)) * 0.24;
  col = mix(col, cSky,    clamp(wSky, 0.0, 0.65));
  col = mix(col, cGreen,  clamp(blob2(p, vec2(-0.46 + sh, 0.05), vec2(0.36, 0.40)) * 0.96, 0.0, 0.94));
  col = mix(col, cYellow, clamp(blob2(p, vec2(-0.18 + sh, 0.51), vec2(0.38, 0.31)) * 0.98, 0.0, 0.95));
  col = mix(col, cOrange, clamp(blob2(p, vec2( 0.05 + sh, 0.56), vec2(0.34, 0.27)) * 0.68, 0.0, 0.68));
  col = mix(col, cRed,    clamp(blob2(p, vec2( 0.32 - sh, 0.38), vec2(0.42, 0.38)) * 0.96, 0.0, 0.95));
  return col;
}
vec3 gemini_palette(vec2 p, float phase) {
  float sh = cos(phase) * 0.045;
  vec3 cBlue = vec3(0.192, 0.525, 1.000), cRed = vec3(0.988, 0.255, 0.239);
  vec3 cYellow = vec3(0.996, 0.765, 0.045), cGreen = vec3(0.000, 0.725, 0.361);
  vec3 col = cBlue;
  col = mix(col, cGreen,  clamp(blob2(p, vec2(-0.08 + sh, -0.78), vec2(0.56, 0.66)) * 0.98, 0.0, 0.96));
  col = mix(col, cYellow, clamp(blob2(p, vec2(-0.78, 0.02 + sh),  vec2(0.66, 0.56)) * 0.98, 0.0, 0.96));
  col = mix(col, cRed,    clamp(blob2(p, vec2(-0.04 - sh, 0.78),  vec2(0.56, 0.68)) * 0.98, 0.0, 0.96));
  col = mix(col, cBlue,   clamp(blob2(p, vec2( 0.46, 0.0),        vec2(0.75, 0.75)) * 0.55, 0.0, 0.55));
  return col;
}
void main() {
  vec4 vp = uModel * vec4(aPos, 1.0);
  mat3 nmat = mat3(uNormC0.xyz, uNormC1.xyz, uNormC2.xyz);
  float topMix = uP0.x, flow = uP0.y;
  float diagX = (aPos.x - aPos.y) * 0.7071;
  vec3 col = topMix < 0.01 ? antigravity_palette(vec2(diagX, aPos.z), flow)
           : topMix > 0.99 ? gemini_palette(aPos.xy, flow)
           : mix(antigravity_palette(vec2(diagX, aPos.z), flow), gemini_palette(aPos.xy, flow), topMix);
  vViewPos = vp.xyz;
  vViewNorm = normalize(nmat * aNorm);
  vBaseCol = mix(col, uP2.xyz, uP2.w);
  vec4 clip = uProj * vp;
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_PRISM = R"GLSL(#version 300 es
precision mediump float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uP0;
uniform vec4 uP1;
out vec4 fragColor;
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
  vec3 L1 = vec3(-0.376, 0.602, 0.710), L2 = vec3(0.684, -0.368, 0.631);
  float diff1 = max(dot(N, L1), 0.0), diff2 = max(dot(N, L2), 0.0);
  float shade = mix(0.84, 0.76, uP0.w) + diff1 * 0.24 + diff2 * 0.09;
  vec3 H1 = normalize(L1 + V);
  float nh = max(dot(N, H1), 0.0);
  float spec = (pow(nh, 42.0) * (0.32 + 0.14 * uP0.z) + pow(nh, 10.0) * 0.08) * (1.0 - morph * 0.65);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  vec3 rimCol = mix(vec3(1.0), vBaseCol * 1.35 + vec3(0.18), 0.55);
  float rimStr = (mix(0.20, 0.42, uP0.w) + uP1.x * 0.14 + uP0.z * 0.16) * (1.0 - morph * 0.5);
  vec3 col = clamp(vBaseCol * shade + vec3(spec) + rimCol * (fresnel * rimStr), 0.0, 1.0);
  if (morph > 0.001) col = mix(col, floor(col * 8.0 + 0.5) / 8.0, morph * 0.55);
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

inline constexpr const char* GLES_VS_FERRO = R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uProj;
uniform vec4 uNormC0;
uniform vec4 uP0;
uniform vec4 uP1;
uniform vec4 uP2;
uniform vec4 uP3;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out float vNdcY;

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float blob2(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return exp(-dot(d, d) * 1.45); }
vec3 google_aurora(vec3 p, float t, float ry) {
  vec3 q = p;
  q.xz *= rot2(t * 0.38 + ry * 0.55);
  q.xy *= rot2(t * 0.22);
  vec3 cBlue = vec3(0.192, 0.525, 1.000), cSky = vec3(0.420, 0.675, 1.000);
  vec3 cRed = vec3(0.988, 0.255, 0.239), cYellow = vec3(1.000, 0.845, 0.145);
  vec3 cOrange = vec3(0.992, 0.595, 0.080), cGreen = vec3(0.000, 0.725, 0.361);
  vec2 rp = rot2(t * 0.42 + ry * 0.40) * (p.xy + 0.08 * vec2(sin(q.z * 2.8 + t), cos(q.x * 2.6 - t)));
  vec3 col = cBlue;
  float wSky = blob2(rp, vec2(-0.46, -0.42), vec2(0.48, 0.44)) * 0.48 + blob2(rp, vec2(0.44, -0.18), vec2(0.46, 0.42)) * 0.24;
  col = mix(col, cSky,    clamp(wSky, 0.0, 0.62));
  col = mix(col, cGreen,  clamp(blob2(rp, vec2(-0.56, 0.06), vec2(0.46, 0.54)) * 0.96, 0.0, 0.95));
  col = mix(col, cYellow, clamp(blob2(rp, vec2(-0.22, 0.54), vec2(0.48, 0.42)) * 0.98, 0.0, 0.95));
  col = mix(col, cOrange, clamp(blob2(rp, vec2( 0.08, 0.58), vec2(0.40, 0.36)) * 0.68, 0.0, 0.68));
  col = mix(col, cRed,    clamp(blob2(rp, vec2( 0.46, 0.38), vec2(0.50, 0.48)) * 0.96, 0.0, 0.95));
  return col;
}
vec3 displace_ferro(vec3 n) {
  vec3 q = n;
  q.xz *= rot2(uP1.z);
  q.yz *= rot2(uP1.w);
  float t = uP0.x * uP0.z;
  float surge = smoothstep(0.085, 0.112, uP0.y);
  float r = 0.68 + sin(q.x * 3.8 + t * 1.8) * cos(q.y * 3.6 - t * 1.4) * sin(q.z * 3.5 + t * 1.1) * (uP0.y * 1.15)
                 + sin((q.x + q.y) * 5.4 - t * 2.1) * (uP0.y * 0.38)
                 + sin((q.y - q.z) * 4.8 + t * 1.7) * cos(q.x * 4.4 - t * 1.4) * (uP0.y * 0.11 * surge);
  vec3 p = n * r;
  if (uP1.x > 0.01) {
    vec3 budDir = normalize(vec3(0.68, 0.66, 0.24));
    float align = max(0.0, dot(n, budDir));
    p += budDir * (pow(align, 6.0) * (0.32 + 0.06 * sin(uP0.x * 4.2)) * uP1.x)
       - n * (exp(-pow((align - 0.78) / 0.13, 2.0)) * 0.048 * uP1.x);
  }
  p.x *= (1.0 + uP1.y * 0.16);
  p.y *= (1.0 - uP1.y * 0.16);
  p.z *= (1.0 + uP1.y * 0.08);
  return p;
}
void main() {
  vec3 n = normalize(aPos);
  vec3 p = displace_ferro(n);
  vec3 up = abs(n.y) < 0.92 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  vec3 t1 = normalize(cross(up, n)), t2 = cross(n, t1);
  vec3 dNorm = normalize(cross(displace_ferro(normalize(n + t1 * 0.012)) - p, displace_ferro(normalize(n + t2 * 0.012)) - p));
  if (dot(dNorm, n) < 0.0) dNorm = -dNorm;
  float morph = uNormC0.w;
  float flatF = smoothstep(0.0, 0.62, morph);
  float xyPop = 1.0 + 0.08 * sin(morph * 3.14159265);
  vec3 mp = vec3(p.x * xyPop, p.y * xyPop, p.z * mix(1.0, 0.05, flatF));
  vec3 vp = mp + vec3(0.0, uP3.x - 0.06, -5.25);
  vViewPos = vp;
  vViewNorm = dNorm;
  vBaseCol = mix(google_aurora(p, uP0.x * uP0.z, uP1.z), uP2.xyz, uP2.w);
  vec4 clip = uProj * vec4(vp, 1.0);
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_FERRO = R"GLSL(#version 300 es
precision mediump float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uP0;
uniform vec4 uP3;
out vec4 fragColor;
void main() {
  float morph = uNormC0.w;
  float meshA = 1.0;
  if (morph > 0.001) {
    float scanY = mix(0.78, -0.78, morph);
    meshA = smoothstep(scanY + 0.07, scanY - 0.07, vNdcY);
    if (meshA < 0.01) discard;
  }
  vec3 N = normalize(vViewNorm), V = normalize(-vViewPos);
  vec3 L1 = vec3(-0.376, 0.602, 0.710), L2 = vec3(0.684, -0.368, 0.631);
  float shade = mix(0.84, 0.76, uP0.w) + max(dot(N, L1), 0.0) * 0.24 + max(dot(N, L2), 0.0) * 0.09;
  float nh = max(dot(N, normalize(L1 + V)), 0.0);
  float spec = (pow(nh, 42.0) * 0.38 + pow(nh, 10.0) * 0.09) * (1.0 - morph * 0.65);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  vec3 rimCol = mix(vec3(1.0), vBaseCol * 1.35 + vec3(0.18), 0.55);
  vec3 col = clamp(vBaseCol * shade + vec3(spec) + rimCol * (fresnel * (mix(0.20, 0.42, uP0.w) + uP3.w * 0.14) * (1.0 - morph * 0.5)), 0.0, 1.0);
  if (morph > 0.001) col = mix(col, floor(col * 8.0 + 0.5) / 8.0, morph * 0.55);
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

inline constexpr const char* GLES_VS_MOBIUS = R"GLSL(#version 300 es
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
uniform vec4 uP2;
uniform vec4 uP3;
out vec3 vViewPos;
out vec3 vViewNorm;
out vec3 vBaseCol;
out vec2 vExtra;
out float vNdcY;

vec3 loop_spectrum(float t) {
  float u = fract(t);
  vec3 col = vec3(0.192, 0.525, 1.000);
  col = mix(col, vec3(0.420, 0.675, 1.000), smoothstep(0.00, 0.14, u));
  col = mix(col, vec3(0.000, 0.725, 0.361), smoothstep(0.14, 0.32, u));
  col = mix(col, vec3(1.000, 0.845, 0.145), smoothstep(0.32, 0.50, u));
  col = mix(col, vec3(0.992, 0.595, 0.080), smoothstep(0.50, 0.60, u));
  col = mix(col, vec3(0.988, 0.255, 0.239), smoothstep(0.60, 0.74, u));
  col = mix(col, vec3(0.192, 0.525, 1.000), smoothstep(0.74, 0.94, u));
  return col;
}
void main() {
  vec3 p = aPos;
  if (aAttr.z > 0.5) p.z += uP1.y;
  vec4 vp = uModel * vec4(p, 1.0);
  mat3 nmat = mat3(uNormC0.xyz, uNormC1.xyz, uNormC2.xyz);
  vViewPos = vp.xyz;
  vViewNorm = normalize(nmat * aNorm);
  if (aAttr.z > 0.5) {
    vBaseCol = mix(vec3(0.38, 0.66, 1.00), uP2.xyz, uP2.w);
    vExtra = vec2(1.0, 0.0);
  } else {
    vBaseCol = mix(loop_spectrum(aAttr.x + uP0.y * 0.14), uP2.xyz, uP2.w);
    float pkt = pow(0.5 + 0.5 * sin(aAttr.x * 12.5664 - uP0.y * uP1.z), 10.0);
    vExtra = vec2(0.0, pkt * (0.06 + uP1.w * 0.14));
  }
  vec4 clip = uProj * vp;
  clip.y += uP3.y * clip.w;
  gl_Position = clip;
  vNdcY = (clip.y / clip.w) - uP3.y;
}
)GLSL";

inline constexpr const char* GLES_FS_MOBIUS = R"GLSL(#version 300 es
precision mediump float;
in vec3 vViewPos;
in vec3 vViewNorm;
in vec3 vBaseCol;
in vec2 vExtra;
in float vNdcY;
uniform vec4 uNormC0;
uniform vec4 uP0;
uniform vec4 uP1;
out vec4 fragColor;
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
  vec3 L1 = vec3(-0.376, 0.602, 0.710), L2 = vec3(0.684, -0.368, 0.631);
  float diff1 = max(dot(N, L1), 0.0), diff2 = max(dot(N, L2), 0.0);
  float shade = mix(0.84, 0.76, uP0.w) + diff1 * 0.24 + diff2 * 0.09;
  float nh = max(dot(N, normalize(L1 + V)), 0.0);
  float spec = pow(nh, 42.0), specB = pow(nh, 10.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  bool isCore = vExtra.x > 0.5;
  vec3 baseCol = isCore ? mix(vBaseCol, vec3(0.72, 0.88, 1.0), diff1 * 0.32) : vBaseCol;
  vec3 rimCol = mix(vec3(1.0), baseCol * 1.35 + vec3(0.18), 0.55);
  float rimStr = (mix(0.20, 0.42, uP0.w) + uP1.x * 0.14 + uP1.w * 0.08) * (1.0 - morph * 0.5);
  vec3 col = clamp(baseCol * (shade + vExtra.y) + vec3((spec * (isCore ? 0.42 : 0.34) + specB * 0.08) * (1.0 - morph * 0.65)) + rimCol * (fresnel * rimStr), 0.0, 1.0);
  if (morph > 0.001) col = mix(col, floor(col * 8.0 + 0.5) / 8.0, morph * 0.55);
  fragColor = vec4(col * meshA, meshA);
}
)GLSL";

inline constexpr const char* GLES_VS_FULLSCREEN = R"GLSL(#version 300 es
precision mediump float;
out vec2 vUv;
void main() {
  const vec2 pos[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
  vUv = pos[gl_VertexID];
  gl_Position = vec4(vUv, 0.0, 1.0);
}
)GLSL";

inline constexpr const char* GLES_FS_AMBIENT = R"GLSL(#version 300 es
precision mediump float;
in vec2 vUv;
uniform vec4 uA0;
uniform vec4 uA1;
uniform vec4 uA2;
out vec4 fragColor;
void main() {
  vec2 p = vec2(vUv.x * uA2.x, vUv.y - uA0.w) * 1.15;
  if (uA2.y > 0.5) {
    float c = 1.84 / 24.0;
    p = (floor(p / c) + 0.5) * c;
  }
  if (abs(p.x) > 0.92 || abs(p.y) > 0.92) discard;
  float t = uA0.x, dark = uA0.y, hover = uA0.z;
  vec3 rgb = vec3(0.0);
  float a = 0.0;
  float shScale = max(0.58, 1.0 - hover * 0.16);
  vec2 sd = vec2(p.x / (0.44 * shScale), (p.y + 0.56) / (0.095 * shScale));
  float sr2 = dot(sd, sd);
  if (sr2 < 1.0) {
    float sa = (1.0 - sr2) * (1.0 - sr2) * mix(0.20, 0.42, dark);
    rgb += vec3(0.04, 0.07, 0.14) * sa * (1.0 - a); a += sa * (1.0 - a);
  }
  float r = length(p);
  if (uA1.x > 0.5) {
    float ph = fract(t * 0.9);
    float ra = exp(-pow((r - (0.42 + ph * 0.38)) / 0.018, 2.0)) * (1.0 - ph) * 0.72;
    rgb += vec3(0.96, 0.62, 0.04) * ra * (1.0 - a); a += ra * (1.0 - a);
  }
  if (uA1.w >= 0.0 && uA1.w < 0.85) {
    float ph = uA1.w / 0.85;
    float ra = exp(-pow((r - (0.32 + ph * 0.48)) / 0.018, 2.0)) * (1.0 - ph) * 0.62;
    vec3 rc = mix(vec3(0.15, 0.40, 0.92), vec3(0.58, 0.77, 0.99), dark);
    rgb += rc * ra * (1.0 - a); a += ra * (1.0 - a);
  }
  if (a < 0.002) discard;
  fragColor = vec4(rgb, clamp(a, 0.0, 1.0));
}
)GLSL";

inline constexpr const char* GLES_FS_PIXEL2D = R"GLSL(#version 300 es
precision highp float;
in vec2 vUv;
uniform vec4 uQ0;
uniform vec4 uQ1;
uniform vec4 uQ2;
out vec4 fragColor;

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float blob2(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return exp(-dot(d, d) * 1.45); }
vec3 antigravity_palette(vec2 p, float phase) {
  float sh = sin(phase) * 0.035;
  vec3 col = vec3(0.192, 0.525, 1.000);
  float wSky = blob2(p, vec2(-0.56, -0.47), vec2(0.46, 0.38)) * 0.50 + blob2(p, vec2(0.44, -0.14), vec2(0.44, 0.36)) * 0.24;
  col = mix(col, vec3(0.420, 0.675, 1.000), clamp(wSky, 0.0, 0.65));
  col = mix(col, vec3(0.000, 0.725, 0.361), clamp(blob2(p, vec2(-0.46 + sh, 0.05), vec2(0.36, 0.40)) * 0.96, 0.0, 0.94));
  col = mix(col, vec3(1.000, 0.845, 0.145), clamp(blob2(p, vec2(-0.18 + sh, 0.51), vec2(0.38, 0.31)) * 0.98, 0.0, 0.95));
  col = mix(col, vec3(0.992, 0.595, 0.080), clamp(blob2(p, vec2( 0.05 + sh, 0.56), vec2(0.34, 0.27)) * 0.68, 0.0, 0.68));
  col = mix(col, vec3(0.988, 0.255, 0.239), clamp(blob2(p, vec2( 0.32 - sh, 0.38), vec2(0.42, 0.38)) * 0.96, 0.0, 0.95));
  return col;
}
vec3 gemini_palette(vec2 p, float phase) {
  float sh = cos(phase) * 0.045;
  vec3 col = vec3(0.192, 0.525, 1.000);
  col = mix(col, vec3(0.000, 0.725, 0.361), clamp(blob2(p, vec2(-0.08 + sh, -0.78), vec2(0.56, 0.66)) * 0.98, 0.0, 0.96));
  col = mix(col, vec3(0.996, 0.765, 0.045), clamp(blob2(p, vec2(-0.78, 0.02 + sh),  vec2(0.66, 0.56)) * 0.98, 0.0, 0.96));
  col = mix(col, vec3(0.988, 0.255, 0.239), clamp(blob2(p, vec2(-0.04 - sh, 0.78),  vec2(0.56, 0.68)) * 0.98, 0.0, 0.96));
  col = mix(col, vec3(0.192, 0.525, 1.000), clamp(blob2(p, vec2( 0.46, 0.0),        vec2(0.75, 0.75)) * 0.55, 0.0, 0.55));
  return col;
}
vec3 google_aurora(vec3 p, float t, float ry) {
  vec3 q = p;
  q.xz *= rot2(t * 0.38 + ry * 0.55);
  q.xy *= rot2(t * 0.22);
  vec2 rp = rot2(t * 0.42 + ry * 0.40) * (p.xy + 0.08 * vec2(sin(q.z * 2.8 + t), cos(q.x * 2.6 - t)));
  vec3 col = vec3(0.192, 0.525, 1.000);
  float wSky = blob2(rp, vec2(-0.46, -0.42), vec2(0.48, 0.44)) * 0.48 + blob2(rp, vec2(0.44, -0.18), vec2(0.46, 0.42)) * 0.24;
  col = mix(col, vec3(0.420, 0.675, 1.000), clamp(wSky, 0.0, 0.62));
  col = mix(col, vec3(0.000, 0.725, 0.361), clamp(blob2(rp, vec2(-0.56, 0.06), vec2(0.46, 0.54)) * 0.96, 0.0, 0.95));
  col = mix(col, vec3(1.000, 0.845, 0.145), clamp(blob2(rp, vec2(-0.22, 0.54), vec2(0.48, 0.42)) * 0.98, 0.0, 0.95));
  col = mix(col, vec3(0.992, 0.595, 0.080), clamp(blob2(rp, vec2( 0.08, 0.58), vec2(0.40, 0.36)) * 0.68, 0.0, 0.68));
  col = mix(col, vec3(0.988, 0.255, 0.239), clamp(blob2(rp, vec2( 0.46, 0.38), vec2(0.50, 0.48)) * 0.96, 0.0, 0.95));
  return col;
}
vec3 loop_spectrum(float t) {
  float u = fract(t);
  vec3 col = vec3(0.192, 0.525, 1.000);
  col = mix(col, vec3(0.420, 0.675, 1.000), smoothstep(0.00, 0.14, u));
  col = mix(col, vec3(0.000, 0.725, 0.361), smoothstep(0.14, 0.32, u));
  col = mix(col, vec3(1.000, 0.845, 0.145), smoothstep(0.32, 0.50, u));
  col = mix(col, vec3(0.992, 0.595, 0.080), smoothstep(0.50, 0.60, u));
  col = mix(col, vec3(0.988, 0.255, 0.239), smoothstep(0.60, 0.74, u));
  col = mix(col, vec3(0.192, 0.525, 1.000), smoothstep(0.74, 0.94, u));
  return col;
}
float pixel_pet_sdf(vec2 q, int petId, float gem, float qt, int stId) {
  if (petId == 0) {
    if (gem > 0.5) { vec2 a = abs(q); return pow(a.x, 0.58) + pow(a.y, 0.58) - 0.68; }
    if (q.y > 0.50 || q.y < -0.48) return 1.0;
    float t = clamp((0.50 - q.y) / 0.98, 0.0, 1.0);
    float dOut = abs(q.x) - (0.54 * pow(t, 0.60) + 0.04 * sin(t * 3.14159));
    float dIn = -1.0;
    if (q.y < 0.02) {
      float ti = clamp((0.02 - q.y) / 0.50, 0.0, 1.0);
      dIn = 0.33 * pow(ti, 0.72) - abs(q.x);
    }
    return max(dOut, dIn);
  } else if (petId == 1) {
    float wob = (stId == 6) ? 0.0 : sin(atan(q.y, q.x) * 3.0 + qt * 3.0) * 0.025;
    float d = length(q) - (0.43 + wob);
    if (stId == 3) d = min(d, length(q - vec2(0.28, 0.26)) - (0.14 + 0.02 * sin(qt * 5.0)));
    return d;
  } else {
    float dCore = length(q) - 0.125;
    float dLoop = 1e6;
    float rot = qt * (stId == 6 ? 0.25 : 0.75);
    for (int i = 0; i < 18; ++i) {
      float a = (float(i) / 18.0) * 6.2831853 + rot;
      vec2 c = vec2(0.30 * cos(a) + 0.14 * cos(2.0 * a), 0.30 * sin(a) - 0.14 * sin(2.0 * a));
      dLoop = min(dLoop, length(q - c) - 0.088);
    }
    return min(dCore, dLoop);
  }
}
vec3 pixel_pet_color(vec2 q, int petId, float gem, float qt) {
  if (petId == 0) return gem > 0.5 ? gemini_palette(q * 1.45, qt * 0.6) : antigravity_palette(vec2(q.x * 1.45, q.y * 1.35), qt * 0.6);
  if (petId == 1) return google_aurora(vec3(q.x * 1.35, q.y * 1.35, 0.35), qt * 0.9, 0.3);
  if (length(q) < 0.145) return vec3(0.55, 0.80, 1.00);
  float ang = atan(q.y, q.x) / 6.2831853 + 0.5;
  vec3 col = loop_spectrum(ang + qt * 0.18);
  float da = abs(fract(ang - fract(qt * 0.45) + 0.5) - 0.5);
  if (da < 0.06) col = mix(col, vec3(1.0), 0.65);
  return col;
}
void main() {
  float morph = uQ1.y;
  if (morph < 0.001) discard;
  float t = uQ0.x, dark = uQ0.z, centerY = uQ0.w, aspect = uQ1.x, gem = uQ1.w;
  int petId = int(uQ0.y + 0.5), stId = int(uQ2.y + 0.5);
  float bobY = uQ2.x, errMix = uQ2.w;
  float rawPy = vUv.y - centerY;
  float scanY = mix(0.78, -0.78, morph);
  float reveal = (morph >= 0.999) ? 1.0 : smoothstep(scanY - 0.07, scanY + 0.07, rawPy);
  float pop = 1.0 + 0.08 * sin(morph * 3.14159265);
  vec2 p = vec2(vUv.x * aspect, rawPy) / pop;
  float qt = (morph >= 0.999) ? (floor(t * 8.0) / 8.0) : t;
  float cs = 1.62 / 24.0;
  float hopPx = floor(bobY * 12.0 + 0.5) * cs;
  float shakePx = (stId == 5) ? floor(sin(qt * 28.0) + 0.5) * cs * 0.85 : 0.0;
  vec2 cell = floor((p - vec2(shakePx, hopPx)) / cs);
  vec2 pc = (cell + 0.5) * cs;
  if (abs(pc.x) > 0.84 || abs(pc.y) > 0.84) discard;
  bool inside = (pixel_pet_sdf(pc, petId, gem, qt, stId) <= 0.0);
  bool border = false;
  if (!inside) {
    float dn = min(
      min(pixel_pet_sdf(pc + vec2(cs, 0.0), petId, gem, qt, stId), pixel_pet_sdf(pc - vec2(cs, 0.0), petId, gem, qt, stId)),
      min(pixel_pet_sdf(pc + vec2(0.0, cs), petId, gem, qt, stId), pixel_pet_sdf(pc - vec2(0.0, cs), petId, gem, qt, stId))
    );
    border = (dn <= 0.0);
  }
  bool confetti = false;
  vec3 cCol = vec3(1.0);
  if (stId == 4 && !inside && !border) {
    if (all(equal(cell, vec2(-7.0, 6.0 + floor(sin(qt * 5.0) + 0.5))))) { confetti = true; cCol = vec3(1.00, 0.84, 0.14); }
    else if (all(equal(cell, vec2(7.0, 5.0 + floor(cos(qt * 5.0) + 0.5))))) { confetti = true; cCol = vec3(0.00, 0.78, 0.45); }
    else if (all(equal(cell, vec2(-5.0, 8.0)))) { confetti = true; cCol = vec3(0.20, 0.55, 1.00); }
    else if (all(equal(cell, vec2( 5.0, 8.0)))) { confetti = true; cCol = vec3(0.99, 0.28, 0.26); }
  }
  float scanBand = (morph > 0.01 && morph < 0.99 && (inside || border))
    ? exp(-pow(abs(rawPy - scanY) / 0.038, 2.0)) * sin(morph * 3.14159265) : 0.0;
  if (!inside && !border && !confetti) discard;
  vec3 col;
  float alpha = reveal;
  if (confetti) { col = cCol; alpha = reveal * 0.95; }
  else if (inside) {
    col = pixel_pet_color(pc, petId, gem, qt);
    float dl = -pc.x * 0.7 + pc.y * 0.9;
    if (dl > 0.14) col = clamp(col * 1.12 + 0.05, 0.0, 1.0);
    else if (dl < -0.18) col *= 0.84;
    vec2 hl = (petId == 0 && gem < 0.5) ? vec2(-0.10, 0.28) : (petId == 1 ? vec2(-0.15, 0.18) : vec2(-0.14, 0.22));
    if (length(pc - hl) < cs * 1.05) col = mix(col, vec3(1.0), 0.78);
    col = floor(col * 12.0 + 0.5) / 12.0;
    if (errMix > 0.01) col = mix(col, vec3(1.0, 0.26, 0.24), errMix);
  } else {
    col = mix(pixel_pet_color(pc, petId, gem, qt) * 0.40, vec3(0.10, 0.14, 0.24), dark > 0.5 ? 0.25 : 0.45);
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

inline constexpr const char* GLES_VS_ORBITER = R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec4 iPosSize;
layout(location=1) in vec4 iVelPad;
layout(location=2) in vec4 iColorPad;
out vec2 vLocal;
out vec3 vColor;
out float vAlpha;
out vec2 vTailDir;
out float vPixelMode;
void main() {
  const vec2 c[6] = vec2[6](vec2(-1,-1), vec2(1,-1), vec2(1,1), vec2(-1,-1), vec2(1,1), vec2(-1,1));
  vec2 k = c[gl_VertexID];
  float size = iPosSize.z * 1.85, asp = iVelPad.w;
  float cx = iPosSize.x / asp, cy = iPosSize.y + iVelPad.z;
  gl_Position = vec4(cx + (k.x * size) / asp, cy + k.y * size, 0.0, 1.0);
  vLocal = k * 1.85;
  vColor = iColorPad.xyz;
  vAlpha = iPosSize.w;
  vPixelMode = iColorPad.w;
  float vl = length(iVelPad.xy);
  vTailDir = vl > 0.001 ? (iVelPad.xy / vl) : vec2(1.0, 0.0);
}
)GLSL";

inline constexpr const char* GLES_FS_ORBITER = R"GLSL(#version 300 es
precision mediump float;
in vec2 vLocal;
in vec3 vColor;
in float vAlpha;
in vec2 vTailDir;
in float vPixelMode;
out vec4 fragColor;
void main() {
  if (vPixelMode > 0.5) {
    vec2 g = floor(vLocal * 2.4 + 0.5);
    float d1 = abs(g.x) + abs(g.y);
    if (d1 > 2.0) discard;
    float core = (d1 < 0.5) ? 0.85 : 0.0;
    float a = clamp((d1 < 1.5 ? 0.96 : 0.58) * vAlpha, 0.0, 1.0);
    fragColor = vec4(clamp(vColor + vec3(core), 0.0, 1.0) * a, a);
    return;
  }
  vec2 p = vLocal;
  float r = length(p);
  float glow = exp(-r * r * 2.4) * 0.42;
  float star = 1.0 - smoothstep(0.62, 0.74, pow(abs(p.x), 0.58) + pow(abs(p.y), 0.58));
  float core = exp(-r * r * 38.0) * 0.92;
  float tp = dot(p, -vTailDir), tperp = abs(p.x * vTailDir.y - p.y * vTailDir.x);
  float tail = (tp > 0.05 && tp < 1.65) ? exp(-tperp * tperp * 90.0) * (1.0 - smoothstep(0.0, 1.55, tp)) * 0.40 : 0.0;
  float a = clamp((glow + star + tail) * vAlpha, 0.0, 1.0);
  if (a < 0.004) discard;
  vec3 rgb = clamp(vColor * (0.95 + glow * 0.3) + vec3(core), 0.0, 1.0);
  fragColor = vec4(rgb * a, a);
}
)GLSL";

inline constexpr const char* GLES_VS_BUBBLE = R"GLSL(#version 300 es
precision mediump float;
uniform vec4 uRect;
out vec2 vUv;
void main() {
  const vec2 uvs[6] = vec2[6](vec2(0,1), vec2(1,1), vec2(1,0), vec2(0,1), vec2(1,0), vec2(0,0));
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

} // namespace agpet
