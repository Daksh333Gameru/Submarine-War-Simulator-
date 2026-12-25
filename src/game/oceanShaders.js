/**
 * Photorealistic GLSL shaders for volumetric cumulus sky, multi-octave sharp
 * capillary waves, GPU expanding 3D ripple physics, vivid Ultra planar mirror
 * reflections, HDR sun glitter road, realistic open-ocean whitecaps & drifting
 * lacy seafoam patches, and physical underwater Snell's Window.
 */
export const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const SKY_FRAG = `
uniform vec3 uSunDir;
uniform float uTime;
uniform float uSubmerge;
uniform float uDetail;
uniform float uHdrLinear;
varying vec3 vWorldDir;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.52; mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = rot * p * 2.06; a *= 0.48; }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir), sun = normalize(uSunDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 sky = mix(vec3(0.76, 0.88, 0.95), vec3(0.28, 0.58, 0.84), smoothstep(0.0, 0.26, h));
  sky = mix(sky, vec3(0.07, 0.29, 0.64), pow(h, 0.72));
  sky = mix(vec3(0.015, 0.14, 0.22), sky, smoothstep(-0.07, 0.03, dir.y));

  float sunAmt = max(dot(dir, sun), 0.0);
  sky += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 6.0) * 0.26 + vec3(1.0, 0.94, 0.80) * pow(sunAmt, 44.0) * 0.52;
  sky += vec3(1.5, 1.42, 1.25) * smoothstep(0.9978, 0.9995, sunAmt) * 1.85;

  if (dir.y > 0.015 && uDetail > 0.5 && uSubmerge < 0.95) {
    vec2 cloudUv = dir.xz / (dir.y + 0.16) * 0.85 + vec2(uTime * 0.008, uTime * 0.004);
    float n = fbm(cloudUv);
    float cov = smoothstep(0.47, 0.76, n) * smoothstep(0.015, 0.22, dir.y) * smoothstep(0.96, 0.35, dir.y);
    float lightSample = fbm(cloudUv + sun.xz * 0.09);
    vec3 cloudLit = vec3(0.98, 0.97, 0.94) + vec3(0.22, 0.16, 0.09) * pow(sunAmt, 6.0) * 0.45;
    vec3 cloudCol = mix(vec3(0.46, 0.58, 0.70), cloudLit, clamp(0.60 + (n - lightSample) * 1.5, 0.0, 1.0));
    sky = mix(sky, cloudCol, cov * 0.84);
  }
  vec3 finalSky = mix(sky, vec3(0.015, 0.15, 0.22), uSubmerge);
  if (uHdrLinear > 0.5) finalSky = pow(max(finalSky, 0.0), vec3(2.2));
  gl_FragColor = vec4(finalSky, 1.0);
}`;

export const OCEAN_VERT = `
uniform float uTime;
uniform float uDetail;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
uniform mat4 uReflMatrix;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying vec4 vReflPos;

float waveHeight(vec2 p, float t) {
  float h = sin(p.x * 0.048 + p.y * 0.032 + t * 1.15) * 0.42;
  h += sin(p.x * -0.078 + p.y * 0.061 + t * 1.65) * 0.24;
  h += cos(p.x * 0.13 - p.y * 0.11 + t * 2.15) * 0.12 * uDetail;
  h += sin(p.x * 0.24 + p.y * 0.19 - t * 2.85) * 0.05 * uDetail;
  return h;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float h = waveHeight(wp.xz, uTime);
  if (uUseRipple > 0.5) {
    vec2 ruv = (wp.xz - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      h += (texture2D(uRippleTex, ruv).r - 0.5) * 2.15 * edge;
    }
  }
  wp.y = h;
  float eps = 0.55;
  float hx = waveHeight(wp.xz + vec2(eps, 0.0), uTime);
  float hz = waveHeight(wp.xz + vec2(0.0, eps), uTime);
  vNormalW = normalize(vec3(h - hx, eps, h - hz));
  vWorldPos = wp.xyz;
  vWaveH = h;
  vReflPos = uReflMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const OCEAN_FRAG = `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uDetail;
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
varying vec4 vReflPos;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Sharp ridged liquid capillary height field for crisp wave micro-facets
float capillaryH(vec2 p, float t, float detail) {
  float h = (1.0 - abs(vnoise(p * 0.24 + vec2(t * 0.42, t * 0.26)) * 2.0 - 1.0)) * 0.45
          + (1.0 - abs(vnoise(p * 0.56 + vec2(-t * 0.58, t * 0.44)) * 2.0 - 1.0)) * 0.28;
  if (detail > 0.5) {
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
    h += (1.0 - abs(vnoise(q * 1.28 + vec2(t * 0.92, -t * 0.72)) * 2.0 - 1.0)) * 0.18;
    h += (1.0 - abs(vnoise(p * 2.65 + vec2(-t * 1.38, -t * 1.04)) * 2.0 - 1.0)) * 0.11;
    if (uUseRefl > 0.5) h += (1.0 - abs(vnoise(q * 5.2 + vec2(t * 2.1, t * 1.5)) * 2.0 - 1.0)) * 0.065;
  }
  return h;
}

void main() {
  vec2 p = vWorldPos.xz;
  float dist = length(cameraPosition - vWorldPos);
  float distFade = clamp(1.0 - dist / 460.0, 0.12, 1.0);

  float e = mix(0.28, 0.11, step(0.5, uDetail));
  float hC = capillaryH(p, uTime, uDetail);
  float hX = capillaryH(p + vec2(e, 0.0), uTime, uDetail);
  float hZ = capillaryH(p + vec2(0.0, e), uTime, uDetail);
  vec2 rip = vec2(hC - hX, hC - hZ) * (uDetail > 0.5 ? 1.18 : 0.72) * distFade;

  float physCrest = 0.0;
  if (uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      float eps = uUseRefl > 0.5 ? (1.0 / 220.0) : (1.0 / 128.0);
      float rC = (texture2D(uRippleTex, ruv).r - 0.5) * 2.0;
      float rX = texture2D(uRippleTex, ruv + vec2(eps, 0.0)).r - texture2D(uRippleTex, ruv - vec2(eps, 0.0)).r;
      float rZ = texture2D(uRippleTex, ruv + vec2(0.0, eps)).r - texture2D(uRippleTex, ruv - vec2(0.0, eps)).r;
      rip += vec2(-rX, -rZ) * 4.8 * edge;
      physCrest = smoothstep(0.14, 0.52, abs(rC)) * edge;
    }
  }

  vec3 N = normalize(vNormalW + vec3(rip.x, 0.0, rip.y));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  if (gl_FrontFacing) {
    float ndv = max(dot(N, V), 0.0);
    float fresnel = 0.055 + 0.945 * pow(1.0 - ndv, 3.6);

    float sss = pow(max(dot(V, -L + N * 0.5), 0.0), 3.2) * smoothstep(-0.12, 0.58, vWaveH) * (0.35 + 0.65 * uDetail);
    vec3 waterBody = mix(vec3(0.007, 0.055, 0.105), vec3(0.018, 0.18, 0.25), smoothstep(-0.42, 0.58, vWaveH))
                   + vec3(0.05, 0.48, 0.46) * sss * 0.52;

    vec3 R = reflect(-V, N);
    vec3 envRefl = mix(vec3(0.68, 0.84, 0.94), vec3(0.11, 0.34, 0.66), pow(clamp(R.y, 0.0, 1.0), 0.65))
                 + vec3(1.0, 0.90, 0.72) * pow(max(dot(R, L), 0.0), 14.0) * 0.42;

    float reflBlend = clamp(fresnel * 0.96, 0.08, 0.96);
    if (uUseRefl > 0.5 && vReflPos.w > 0.05) {
      vec2 reflUv = (vReflPos.xy / vReflPos.w) * 0.5 + 0.5;
      float distort = 0.058 / (1.0 + dist * 0.011);
      vec2 dUv = clamp(reflUv + N.xz * distort, vec2(0.003), vec2(0.997));
      vec3 rawRefl = texture2D(uReflTex, dUv).rgb;
      vec3 mirrorCol = pow(max(rawRefl, 0.0), vec3(0.4545)) * 1.05;
      float edgeMask = smoothstep(0.0, 0.05, reflUv.x) * smoothstep(1.0, 0.95, reflUv.x)
                     * smoothstep(0.0, 0.05, reflUv.y) * smoothstep(1.0, 0.95, reflUv.y);
      envRefl = mix(envRefl, mirrorCol, edgeMask * 0.95);
      reflBlend = clamp(max(fresnel * 1.08, 0.28), 0.24, 0.96);
    }

    vec3 col = mix(waterBody, envRefl, reflBlend);

    // Blazing liquid sun glitter road (HDR spikes bloom smoothly on Ultra)
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float glint = pow(ndh, 680.0) * (uUseRefl > 0.5 ? 7.2 : 4.2) * (0.45 + 0.55 * uDetail);
    col += vec3(1.0, 0.96, 0.84) * (glint + pow(ndh, 140.0) * 0.95 * uDetail + pow(ndh, 28.0) * 0.24);

    // Realistic Open-Ocean Whitecaps + Wind-Swept Lacy Seafoam Streaks
    vec2 windP = mat2(0.84, 0.54, -0.54, 0.84) * p;
    vec2 drift = vec2(uTime * 0.32, -uTime * 0.16);
    float patchMacro = vnoise(windP * vec2(0.015, 0.068) + drift * 0.05);
    float patchBreak = vnoise(windP * vec2(0.09, 0.22) + drift * 0.22 + patchMacro * 2.4);
    float fineFroth = vnoise(p * 0.62 - drift * 0.42) * 0.60 + vnoise(p * 1.65 + drift * 0.68) * 0.40;
    float laceWeb = pow(clamp(1.0 - abs(vnoise(p * 0.88 + drift * 0.28) * 2.0 - 1.0), 0.0, 1.0), 2.4);

    // 1) Wind-whipped breaking whitecaps on high wave crests
    float whitecapZone = smoothstep(0.34, 0.68, vWaveH + (patchBreak - 0.5) * 0.36);
    float whitecap = whitecapZone * smoothstep(0.36, 0.78, fineFroth + laceWeb * 0.26) * (0.48 + 0.44 * uDetail);
    // 2) Elongated wispy wind-blown seafoam patches & lacy webs across the open sea
    float seaPatchMask = smoothstep(0.62, 0.85, patchMacro * 0.62 + patchBreak * 0.38);
    float seaPatch = seaPatchMask * smoothstep(0.40, 0.82, fineFroth * 0.54 + laceWeb * 0.68) * (0.38 + 0.38 * uDetail);
    // 3) Physical hull-ripple & blast shockwave foam crests
    float ripFoam = physCrest * smoothstep(0.25, 0.75, fineFroth) * 0.65;

    float aeroHalo = clamp((whitecapZone * 0.36 + seaPatchMask * 0.26 + physCrest * 0.4) * distFade, 0.0, 0.42);
    col = mix(col, vec3(0.08, 0.39, 0.45), aeroHalo * 0.48);
    float foam = clamp((whitecap * 0.78 + seaPatch * 0.62 + ripFoam) * distFade, 0.0, 0.82);
    col = mix(col, vec3(0.91, 0.965, 0.99), foam);

    float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
    if (uHdrLinear > 0.5) col = pow(max(min(col, vec3(1.0)), 0.0), vec3(2.2)) + max(col - vec3(1.0), vec3(0.0)) * 0.85;
    float clarityAlpha = uDetail > 0.5 ? mix(0.76, 0.98, clamp(fresnel * 1.15 + foam + fogAmt, 0.0, 1.0)) : 0.94;
    gl_FragColor = vec4(col, clarityAlpha);
  } else {
    // Physical optical underwater Snell's Window + silky Total Internal Reflection
    vec3 Nu = normalize(-N);
    float upDot = max(dot(V, vec3(0.0, -1.0, 0.0)), 0.0);
    float snell = smoothstep(0.46, 0.80, upDot + rip.x * 0.26);
    float sunRefract = pow(max(dot(normalize(V + Nu * 0.35), -L), 0.0), 22.0);
    vec3 tirDark = vec3(0.012, 0.12, 0.18) + vec3(0.04, 0.22, 0.28) * pow(1.0 - upDot, 2.2) * hC;
    vec3 skyWin = mix(vec3(0.28, 0.68, 0.82), vec3(0.84, 0.96, 1.0), smoothstep(0.55, 0.94, upDot));
    vec3 uwSurf = mix(tirDark, skyWin, snell * 0.88) + vec3(1.0, 0.98, 0.90) * sunRefract * snell * 1.15;
    float fogAmt = 1.0 - exp(-pow(dist * (uFogDensity * 1.25), 2.0));
    vec3 uwOut = mix(uwSurf, uFogColor, clamp(fogAmt, 0.0, 1.0));
    if (uHdrLinear > 0.5) uwOut = pow(max(uwOut, 0.0), vec3(2.2));
    gl_FragColor = vec4(uwOut, 0.92);
  }
}`;
