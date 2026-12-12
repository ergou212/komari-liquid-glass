/**
 * WebGL2 着色器 —— 由 Dinggao 01/03/07/09/11（液态玻璃镜片）与 06（灵动岛融球）合并、参数化。
 *
 * 与原作的差异：
 * 1. 原作每个组件一份着色器、背景不透明；这里合并为一份可参数化镜片（u_coreMag / u_rim / u_bezel），
 *    并支持透明背景（输出预乘 alpha），以便叠在任意页面背景上。
 * 2. 法线改用 SDF 中心差分（原 06 的做法），从而单一 / 双形状（smooth-min 融球）共用一套光照。
 * 3. 增加 u_dark：深色模式下降低白色高光、提高阴影密度。
 * 光学参数（RGB 色散 1.12/1.00/0.88、Fresnel 方向、rim 幂次、阴影偏移）与原作保持一致。
 */

export const FULLSCREEN_VS = `#version 300 es
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

export const LENS_FS = `#version 300 es
precision highp float;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_center;
uniform vec2 u_half;
uniform float u_radius;
uniform vec4 u_second;        // xy = 中心, zw = 半尺寸
uniform float u_secondRadius;
uniform float u_smoothK;
uniform float u_hasSecond;
uniform float u_vel;
uniform float u_scale;
uniform float u_coreMag;
uniform float u_rim;
uniform float u_bezel;
uniform float u_dark;
uniform float u_aura;

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// 多项式 smooth-min：液体表面张力桥接（Dinggao 06 / 07 / 11）
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 1e-4);
  return min(a, b) - h * h * k * 0.25;
}

float mapScene(vec2 px) {
  float d = sdRoundedBox(px - u_center, u_half, u_radius);
  if (u_hasSecond > 0.5) {
    float d2 = sdRoundedBox(px - u_second.xy, u_second.zw, u_secondRadius);
    d = smin(d, d2, u_smoothK);
  }
  return d;
}

// 背景采样 + 镜片后方的冷蓝环境光晕（只作用于亮面，保证暗色文字可读）
vec4 sampleScene(vec2 uv) {
  vec4 base = texture(u_tex, clamp(uv, vec2(0.001), vec2(0.999)));
  vec2 px = uv * u_res;
  vec2 rel = (px - u_center) / vec2(u_half.x * 1.9, u_half.y * 2.5);
  float aura = exp(-dot(rel, rel) * 1.15) * u_aura;
  vec3 sky = mix(vec3(0.376, 0.647, 0.980), vec3(0.220, 0.741, 0.973), 0.55);
  float lum = dot(base.rgb, vec3(0.299, 0.587, 0.114));
  float gate = mix(smoothstep(0.18, 0.88, lum), 0.6, u_dark);
  base.rgb = mix(base.rgb, mix(base.rgb, sky, 0.24), aura * gate);
  return base;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / u_res;
  float d = mapScene(px);
  vec4 bg = sampleScene(uv);

  // 偏移柔和投影 + 接触阴影（随速度抬升）
  float speed = clamp(abs(u_vel), 0.0, 1.0);
  vec2 shadowShift = vec2(2.0, -10.0 - speed * 4.5) * u_scale;
  float dS = mapScene(px - shadowShift) + min(u_half.x, u_half.y) * 0.05;
  float soft = 1.0 - smoothstep(-6.0 * u_scale, (28.0 + speed * 10.0) * u_scale, dS);
  float contact = 1.0 - smoothstep(-2.0 * u_scale, 9.0 * u_scale, dS + 3.0 * u_scale);
  float shadowAmt = (soft * 0.34 + contact * 0.14) * mix(1.0, 1.35, u_dark);
  vec3 shadeTint = mix(vec3(0.76, 0.85, 0.95), vec3(0.5), u_dark);
  vec3 tinted = mix(bg.rgb, bg.rgb * shadeTint, shadowAmt);
  vec3 shadeCol = mix(vec3(0.15, 0.2, 0.32), vec3(0.0), u_dark);
  float shadowA = shadowAmt * 0.5;
  float outA = bg.a + shadowA * (1.0 - bg.a);
  vec3 outRgb = (tinted * bg.a + shadeCol * shadowA * (1.0 - bg.a)) / max(outA, 1e-4);

  float aa = 1.15 * u_scale;
  float inside = 1.0 - smoothstep(-aa, aa, d);
  if (inside <= 0.001) {
    outColor = vec4(outRgb * outA, outA);
    return;
  }

  float eps = max(0.85 * u_scale, 0.5);
  vec2 grad = normalize(vec2(
    mapScene(px + vec2(eps, 0.0)) - mapScene(px - vec2(eps, 0.0)),
    mapScene(px + vec2(0.0, eps)) - mapScene(px - vec2(0.0, eps))
  ) + vec2(1e-5));

  float rr = min(u_half.x, u_half.y);
  float bezelW = rr * u_bezel;
  float edgeT = clamp(1.0 + d / bezelW, 0.0, 1.0);

  // 凸透镜：边缘强折射 + 中心轻微放大
  float rimProfile = pow(edgeT, 2.05);
  vec2 p = px - u_center;
  // 小尺寸控件上 rim 折射量按镜片短边封顶，避免把镜片下的文字/图标拉成彩虹
  float rimPx = min(u_rim * u_scale, rr * 0.42);
  vec2 rimDisp = -grad * rimProfile * rimPx / u_res;
  vec2 coreDisp = -p * u_coreMag / u_res;

  // RGB 色散 1.12 / 1.00 / 0.88（只作用于边缘折射，中心放大区保持无色差、文字清晰）
  vec4 sR = sampleScene(uv + coreDisp + rimDisp * 1.12);
  vec4 sG = sampleScene(uv + coreDisp + rimDisp * 1.00);
  vec4 sB = sampleScene(uv + coreDisp + rimDisp * 0.88);
  vec3 body = mix(vec3(0.972, 0.980, 0.992), vec3(0.125, 0.13, 0.15), u_dark);
  vec3 refr = vec3(mix(body.r, sR.r, sR.a), mix(body.g, sG.g, sG.a), mix(body.b, sB.b, sB.a));

  // 冷调玻璃体色 + 顶部穹顶高光
  vec3 glass = mix(refr, refr * vec3(0.95, 0.99, 1.03) + vec3(0.015, 0.045, 0.075), 0.28);
  vec2 normP = p / max(u_half, vec2(1.0));
  float topSheen = smoothstep(0.85, -0.55, normP.x * 0.35 - normP.y * 0.95) * (1.0 - edgeT * 0.45);
  glass = mix(glass, vec3(1.0), topSheen * mix(0.19, 0.07, u_dark));

  // 底部冷蓝焦散
  float lowerRim = pow(edgeT, 2.4) * max(0.0, -grad.y);
  glass += vec3(0.22, 0.74, 0.97) * lowerRim * 0.16;

  // 双向 Fresnel 边缘高光
  float rimBand = pow(edgeT, 3.2);
  vec2 dirA = normalize(vec2(-0.60, 0.80));
  vec2 dirB = normalize(vec2(0.60, -0.80));
  float fA = pow(max(0.0, dot(grad, dirA)), 1.45) * rimBand;
  float fB = pow(max(0.0, dot(grad, dirB)), 1.75) * rimBand;
  glass = mix(glass, vec3(0.99, 0.995, 1.0), clamp(fA * mix(0.94, 0.5, u_dark), 0.0, 1.0));
  glass += vec3(0.220, 0.741, 0.973) * fB * 0.58;

  // 光学轮廓
  float strokeBand = smoothstep(0.90, 0.99, edgeT);
  float lightBias = clamp(dot(grad, dirA) * 0.5 + 0.5, 0.0, 1.0);
  vec3 cLo = mix(vec3(0.58, 0.74, 0.92), vec3(0.22, 0.3, 0.42), u_dark);
  vec3 cHi = mix(vec3(1.0), vec3(0.72, 0.84, 1.0), u_dark);
  glass = mix(glass, mix(cLo, cHi, lightBias), strokeBand * 0.58);
  glass = clamp(glass, 0.0, 1.0);

  vec3 col = mix(outRgb, glass, inside);
  float a = mix(outA, 1.0, inside);
  outColor = vec4(col * a, a);
}
`;

/** Dinggao 06 灵动岛：黑曜石融球主体 + 卫星环，透明背景 + 冷蓝外缘光 */
export const ISLAND_FS = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2 u_res;
uniform vec2 u_mainCenter;
uniform vec2 u_mainHalf;
uniform vec2 u_satCenter;
uniform float u_satRadius;
uniform float u_smoothK;
uniform float u_scale;
uniform float u_glow;   // 0..1 事件高亮
uniform vec3 u_accent;  // 外缘光颜色（正常冷蓝 / 告警橙 / 异常红）

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 1e-4);
  return min(a, b) - h * h * k * 0.25;
}
float mapScene(vec2 px) {
  float dMain = sdRoundedBox(px - u_mainCenter, u_mainHalf, u_mainHalf.y);
  float dSat = length(px - u_satCenter) - u_satRadius;
  return smin(dMain, dSat, u_smoothK);
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float d = mapScene(px);

  float outerGlow = exp(-max(d, 0.0) / (10.0 * u_scale)) * (0.18 + 0.32 * u_glow);
  float aa = 1.15 * u_scale;
  float inside = 1.0 - smoothstep(-aa, aa, d);

  vec3 glowCol = u_accent;
  if (inside <= 0.001) {
    float a = outerGlow * 0.55;
    outColor = vec4(glowCol * a, a);
    return;
  }

  float eps = max(0.85 * u_scale, 0.5);
  vec2 grad = normalize(vec2(
    mapScene(px + vec2(eps, 0.0)) - mapScene(px - vec2(eps, 0.0)),
    mapScene(px + vec2(0.0, eps)) - mapScene(px - vec2(0.0, eps))
  ) + vec2(1e-5));

  vec3 body = vec3(0.043, 0.055, 0.078);
  float innerDepth = clamp(-d / (u_mainHalf.y * 0.95), 0.0, 1.0);
  body = mix(vec3(0.068, 0.086, 0.120), body, smoothstep(0.0, 0.75, innerDepth));
  float topSheen = clamp((px.y - u_mainCenter.y) / max(u_mainHalf.y, 1.0), 0.0, 1.0);
  body += vec3(0.16, 0.24, 0.36) * pow(topSheen, 2.2) * 0.14;

  float rimLine = exp(-abs(d + 0.65 * u_scale) / (1.35 * u_scale));
  vec2 lightDir = normalize(vec2(-0.35, 0.93));
  float dirWeight = 0.45 + 0.55 * clamp(dot(grad, lightDir) * 0.5 + 0.5, 0.0, 1.0);
  vec3 fresnelCol = mix(vec3(0.580, 0.773, 1.000), u_accent, 0.35 * u_glow);
  body += fresnelCol * rimLine * (0.28 + 0.24 * dirWeight);

  vec3 col = mix(glowCol, body, inside);
  float a = mix(outerGlow * 0.55, 1.0, inside);
  outColor = vec4(col * a, a);
}
`;
