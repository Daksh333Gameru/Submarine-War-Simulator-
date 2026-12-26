export const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0));
}`;

export const SKY_FRAG = `
uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform float uTime;
uniform float uSubmerge;
uniform float uQuality;
uniform float uHdrLinear;
varying vec3 vWorldDir;

float h21(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.52; mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { v += a * vn(p); p = r * p * 2.04; a *= 0.48; }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 sun = normalize(uSunDir);
  float h = clamp(dir.y, 0.0, 1.0);
  float sunAmt = max(dot(dir, sun), 0.0);

  // Smooth natural blue-sky gradient matching uHorizonColor seamlessly at the horizon
  vec3 zenith = uQuality > 1.5 ? vec3(0.06, 0.28, 0.62) : vec3(0.11, 0.36, 0.68);
  vec3 midSky = vec3(0.24, 0.52, 0.78);
  vec3 sky = mix(uHorizonColor, midSky, smoothstep(0.0, 0.28, h));
  sky = mix(sky, zenith, pow(h, 0.78));

  // Small crisp realistic sun disc + warm subtle halo (no giant white wash)
  sky += vec3(1.0, 0.90, 0.72) * pow(sunAmt, 16.0) * 0.22;
  sky += vec3(1.0, 0.95, 0.84) * pow(sunAmt, 120.0) * 0.55;
  sky += vec3(2.2, 2.08, 1.82) * smoothstep(0.9988, 0.9997, sunAmt);

  // Soft subtle cloud wisps on High & Ultra
  if (dir.y > 0.025 && uQuality > 0.5 && uSubmerge < 0.95) {
    vec2 uv1 = dir.xz / (dir.y + 0.16) * 0.9 + vec2(uTime * 0.005, uTime * 0.0025);
    float n1 = fbm(uv1);
    float cov = smoothstep(0.54, 0.80, n1) * smoothstep(0.025, 0.18, dir.y) * smoothstep(0.98, 0.42, dir.y);
    vec3 cLit = vec3(0.96, 0.97, 0.99);
    vec3 cShade = mix(vec3(0.62, 0.74, 0.86), cLit, clamp(0.55 + (n1 - fbm(uv1 + sun.xz * 0.06)) * 1.6, 0.0, 1.0));
    sky = mix(sky, cShade, cov * (uQuality > 1.5 ? 0.56 : 0.36));
  }

  // Below horizon blends cleanly into fog color so zero seam ever appears
  sky = mix(uHorizonColor, sky, smoothstep(-0.04, 0.015, dir.y));
  vec3 outC = mix(sky, vec3(0.015, 0.13, 0.21), uSubmerge);
  if (uHdrLinear > 0.5) outC = pow(max(outC, 0.0), vec3(2.2));
  gl_FragColor = vec4(outC, 1.0);
}`;

export const OCEAN_VERT = `
uniform float uTime;
uniform float uQuality;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
uniform mat4 uReflMatrix;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying float vCrest;
varying vec4 vReflPos;

void addWave(vec2 p, float t, vec2 d, float amp, float freq, float spd, float stp, inout vec3 off, inout vec3 tx, inout vec3 tz, inout float c) {
  float ph = dot(p, d) * freq + t * spd;
  float s = sin(ph), cs = cos(ph), k = stp * amp;
  off.x += d.x * k * cs;
  off.z += d.y * k * cs;
  off.y += amp * s;
  float df = amp * freq * cs;
  tx.y += d.x * df; tz.y += d.y * df;
  tx.x -= d.x * d.x * stp * amp * freq * s;
  tz.z -= d.y * d.y * stp * amp * freq * s;
  c += max(0.0, s) * stp * (amp * 2.2);
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  vec3 off = vec3(0.0), tx = vec3(1.0, 0.0, 0.0), tz = vec3(0.0, 0.0, 1.0);
  float crest = 0.0;

  // LOW: 2 rolling waves | HIGH: 4 Gerstner waves | ULTRA: 6 Gerstner waves
  addWave(p, uTime, vec2(0.85, 0.52), 0.44, 0.056, 1.18, 0.34, off, tx, tz, crest);
  addWave(p, uTime, vec2(-0.62, 0.78), 0.28, 0.094, 1.54, 0.30, off, tx, tz, crest);
  if (uQuality > 0.5) {
    addWave(p, uTime, vec2(0.38, -0.92), 0.17, 0.148, 1.98, 0.26, off, tx, tz, crest);
    addWave(p, uTime, vec2(-0.94, -0.34), 0.11, 0.225, 2.42, 0.22, off, tx, tz, crest);
  }
  if (uQuality > 1.5) {
    addWave(p, uTime, vec2(0.72, -0.69), 0.065, 0.345, 2.95, 0.18, off, tx, tz, crest);
    addWave(p, uTime, vec2(-0.24, 0.97), 0.042, 0.495, 3.45, 0.16, off, tx, tz, crest);
  }

  wp.xyz += off;
  if (uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x) * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      wp.y += (texture2D(uRippleTex, ruv).r - 0.5) * 1.9 * edge;
    }
  }
  vNormalW = normalize(cross(tz, tx));
  vWorldPos = wp.xyz;
  vWaveH = wp.y;
  vCrest = crest;
  vReflPos = uReflMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const OCEAN_FRAG = `
uniform float uTime;
uniform float uQuality;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform sampler2D uNormalMap;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
uniform sampler2D uReflTex;
uniform float uUseRefl;
uniform float uHdrLinear;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying float vCrest;
varying vec4 vReflPos;

float h21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float laceFbm(vec2 p) {
  float r1 = 1.0 - abs(vn(p) * 2.0 - 1.0);
  float r2 = 1.0 - abs(vn(p * 2.15 + vec2(4.1, -2.3)) * 2.0 - 1.0);
  float r3 = 1.0 - abs(vn(p * 4.4 - vec2(1.7, 5.6)) * 2.0 - 1.0);
  return pow(clamp(r1 * 0.52 + r2 * 0.32 + r3 * 0.16, 0.0, 1.0), 2.1);
}

void main() {
  vec2 p = vWorldPos.xz;
  float dist = length(cameraPosition - vWorldPos);
  float dFade = clamp(1.0 - dist / (uQuality > 1.5 ? 780.0 : 520.0), 0.15, 1.0);
  vec3 N = normalize(vNormalW);
  float physFoam = 0.0;

  if (uQuality > 0.5) {
    vec2 n1 = texture2D(uNormalMap, p * 0.025 + vec2(uTime * 0.032, uTime * 0.019)).rgb * 2.0 - 1.0;
    vec2 n2 = texture2D(uNormalMap, p * 0.062 + vec2(-uTime * 0.041, uTime * 0.028)).rgb * 2.0 - 1.0;
    vec2 rip = (n1 * 0.56 + n2 * 0.44) * (uQuality > 1.5 ? 0.65 : 0.44) * dFade;
    if (uQuality > 1.5) rip += (texture2D(uNormalMap, p * 0.14 + vec2(uTime * 0.06, -uTime * 0.045)).rgb * 2.0 - 1.0).xy * 0.25 * dFade;
    if (uUseRipple > 0.5) {
      vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
      if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
        float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x) * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
        float e = uQuality > 1.5 ? 0.0045 : 0.008;
        rip += vec2(-(texture2D(uRippleTex, ruv + vec2(e, 0.0)).r - texture2D(uRippleTex, ruv - vec2(e, 0.0)).r),
                    -(texture2D(uRippleTex, ruv + vec2(0.0, e)).r - texture2D(uRippleTex, ruv - vec2(0.0, e)).r)) * 4.6 * edge;
        physFoam = smoothstep(0.14, 0.52, abs((texture2D(uRippleTex, ruv).r - 0.5) * 2.0)) * edge;
      }
    }
    N = normalize(N + vec3(rip.x, 0.0, rip.y));
  }

  vec3 V = normalize(cameraPosition - vWorldPos), L = normalize(uSunDir);
  if (gl_FrontFacing) {
    float ndv = max(dot(N, V), 0.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, uQuality > 1.5 ? 4.2 : 3.5);
    vec3 deepCol = vec3(0.008, 0.055, 0.145);
    vec3 midCol = vec3(0.018, 0.165, 0.31);
    vec3 body = mix(deepCol, midCol, smoothstep(-0.5, 0.65, vWaveH));
    vec3 col;
    if (uQuality < 0.5) {
      // LOW: rich deep navy-to-ocean-blue, subtle sky sheen & sun glint (NEVER flat grey)
      vec3 skyTint = mix(uFogColor, vec3(0.12, 0.38, 0.68), 0.55);
      col = mix(body, skyTint, fresnel * 0.42);
      col += vec3(1.0, 0.95, 0.80) * pow(max(dot(N, normalize(L + V)), 0.0), 72.0) * 0.55;
    } else {
      // HIGH & ULTRA: subsurface turquoise scattering + Fresnel + sun glitter + lacy foam
      float sss = pow(max(dot(V, -L + N * 0.5), 0.0), 3.0) * smoothstep(-0.1, 0.62, vWaveH);
      body += vec3(0.04, 0.52, 0.50) * sss * (uQuality > 1.5 ? 0.68 : 0.34);
      vec3 R = reflect(-V, N);
      vec3 skyR = mix(uFogColor * 0.92, vec3(0.06, 0.28, 0.62), pow(clamp(R.y, 0.0, 1.0), 0.58));
      skyR += vec3(1.0, 0.88, 0.66) * pow(max(dot(R, L), 0.0), 18.0) * 0.38;
      float rB = clamp(fresnel * (uQuality > 1.5 ? 0.72 : 0.64), 0.06, 0.78);
      if (uQuality > 1.5 && uUseRefl > 0.5 && vReflPos.w > 0.05) {
        vec2 rUv = (vReflPos.xy / vReflPos.w) * 0.5 + 0.5;
        vec2 dUv = clamp(rUv + N.xz * (0.048 / (1.0 + dist * 0.01)), vec2(0.003), vec2(0.997));
        vec3 mir = pow(max(texture2D(uReflTex, dUv).rgb, 0.0), vec3(0.4545));
        float eM = smoothstep(0.0, 0.05, rUv.x) * smoothstep(1.0, 0.95, rUv.x) * smoothstep(0.0, 0.05, rUv.y) * smoothstep(1.0, 0.95, rUv.y);
        skyR = mix(skyR, mix(body, mir, 0.78), eM * 0.85);
      }
      col = mix(body, skyR, rB);
      float ndh = max(dot(N, normalize(L + V)), 0.0);
      col += vec3(1.0, 0.96, 0.84) * (pow(ndh, uQuality > 1.5 ? 640.0 : 260.0) * (uQuality > 1.5 ? 6.2 : 2.6) + pow(ndh, 96.0) * (uQuality > 1.5 ? 0.62 : 0.28));
      // Lacy multi-octave sea foam on steepest Gerstner wave crests
      vec2 drift = vec2(uTime * 0.26, -uTime * 0.14);
      float lace = laceFbm(p * 0.32 + drift);
      float crestZone = smoothstep(0.32, 0.68, vCrest + (vn(p * 0.08 + drift * 0.25) - 0.5) * 0.28);
      float streak = uQuality > 1.5 ? smoothstep(0.56, 0.84, vn(p * vec2(0.025, 0.09) + drift * 0.08)) * smoothstep(0.35, 0.78, lace) * 0.42 : 0.0;
      float foam = clamp((crestZone * smoothstep(0.28, 0.76, lace) * (uQuality > 1.5 ? 0.84 : 0.46) + streak + physFoam * lace * 0.95) * dFade, 0.0, 0.84);
      col = mix(col, vec3(0.92, 0.97, 1.0), foam);
    }
    float fogAmt = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
    col = mix(col, uFogColor, fogAmt);
    if (uHdrLinear > 0.5) col = pow(max(min(col, vec3(1.0)), 0.0), vec3(2.2)) + max(col - vec3(1.0), vec3(0.0)) * 0.75;
    gl_FragColor = vec4(col, 1.0);
  } else {
    float upDot = max(dot(V, vec3(0.0, -1.0, 0.0)), 0.0);
    vec3 uw = mix(vec3(0.012, 0.12, 0.19), vec3(0.56, 0.84, 0.94), smoothstep(0.46, 0.80, upDot + N.x * 0.22) * 0.82);
    float uwFog = clamp((dist - 12.0) / 140.0, 0.0, 1.0);
    uw = mix(uw, uFogColor, uwFog);
    if (uHdrLinear > 0.5) uw = pow(max(uw, 0.0), vec3(2.2));
    gl_FragColor = vec4(uw, 0.94);
  }
}`;
