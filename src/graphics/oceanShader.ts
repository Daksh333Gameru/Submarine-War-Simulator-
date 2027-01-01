/**
 * Photorealistic 3-tier ocean GLSL shaders (ZERO planar mirror RT):
 * - 3 (Low) / 5 (High) / 6 (Ultra) Gerstner swells evaluated in world-space XZ
 * - 2-layer (Low) / 3-layer (High) / 4-layer domain-warped (Ultra) scrolled 512x512 choppy normal maps
 * - Clearly visible cellular sea-bubbles, lacy whitecaps & wind streaks in ALL 3 tiers
 * - Exact optical palette (#021b33 deep, #06446e mid, #12a8b8 SSS crest, #fff4d2 GGX sun glitter)
 * - Strict anti-grey Fresnel clamp: clamp(fresnel, 0.04, 0.50)
 * - Distance anti-shimmer fade (180m-600m) + DoubleSide Snell's window underside shimmer
 */
export const OCEAN_VERT = `
uniform float uTime;
uniform float uQuality;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying float vCrest;

void addWave(vec2 p, float t, vec2 d, float amp, float freq, float spd, float stp,
             inout vec3 off, inout vec3 tx, inout vec3 tz, inout float crest) {
  float ph = dot(p, d) * freq + t * spd;
  float s = sin(ph), c = cos(ph), k = stp * amp;
  off.x += d.x * k * c; off.z += d.y * k * c; off.y += amp * s;
  float df = amp * freq * c;
  tx.y += d.x * df; tz.y += d.y * df;
  tx.x -= d.x * d.x * stp * amp * freq * s;
  tz.z -= d.y * d.y * stp * amp * freq * s;
  crest += max(0.0, s) * stp * (amp * 2.5);
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  vec3 off = vec3(0.0), tx = vec3(1.0, 0.0, 0.0), tz = vec3(0.0, 0.0, 1.0);
  float crest = 0.0;

  // LOW (uQuality=0): 3 swells | HIGH (uQuality=1): 5 swells | ULTRA (uQuality=2): 6 swells
  addWave(p, uTime, vec2(0.85, 0.52), 0.44, 0.052, 1.14, 0.34, off, tx, tz, crest);
  addWave(p, uTime, vec2(-0.62, 0.78), 0.28, 0.089, 1.49, 0.30, off, tx, tz, crest);
  addWave(p, uTime, vec2(0.38, -0.92), 0.17, 0.145, 1.90, 0.26, off, tx, tz, crest);
  if (uQuality > 0.5) {
    addWave(p, uTime, vec2(-0.94, -0.34), 0.11, 0.220, 2.34, 0.22, off, tx, tz, crest);
    addWave(p, uTime, vec2(0.72, -0.69), 0.065, 0.335, 2.88, 0.18, off, tx, tz, crest);
  }
  if (uQuality > 1.5) {
    addWave(p, uTime, vec2(-0.24, 0.97), 0.042, 0.485, 3.42, 0.16, off, tx, tz, crest);
  }

  wp.xyz += off;
  if (uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      wp.y += (texture2D(uRippleTex, ruv).r - 0.5) * 1.9 * edge;
    }
  }

  vNormalW = normalize(cross(tz, tx));
  vWorldPos = wp.xyz;
  vWaveH = wp.y;
  vCrest = crest;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const OCEAN_FRAG = `
uniform float uTime;
uniform float uQuality;
uniform vec3 uSunDir;
uniform vec3 uFogColorSrgb;
uniform float uFogNear;
uniform float uFogFar;
uniform sampler2D uNormalMap;
uniform sampler2D uBubbleTex;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
uniform float uHdrLinear;
uniform float uSunVis;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying float vCrest;

// Exact optical ocean palette (sRGB 0..1)
const vec3 COL_DEEP_TROUGH = vec3(0.0078, 0.1059, 0.2000); // #021b33
const vec3 COL_MID_WATER   = vec3(0.0235, 0.2667, 0.4314); // #06446e
const vec3 COL_SSS_TEAL    = vec3(0.0706, 0.6588, 0.7216); // #12a8b8
const vec3 COL_SKY_REFLECT = vec3(0.4314, 0.7059, 0.9020); // #6eb4e6
const vec3 COL_SKY_ZENITH  = vec3(0.1137, 0.3725, 0.6392); // #1d5fa3
const vec3 COL_SUN_GLINT   = vec3(1.0000, 0.9569, 0.8235); // #fff4d2
const vec3 COL_FOAM        = vec3(0.9490, 0.9765, 0.9922); // #f2f9fc
const vec3 COL_UW_DEEP     = vec3(0.0196, 0.1725, 0.2784); // #052c47

float ggxD(float ndh, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float d = (ndh * ndh * (a2 - 1.0) + 1.0);
  return a2 / max(0.0005, 3.14159 * d * d);
}

void main() {
  vec2 p = vWorldPos.xz;
  float dist = length(cameraPosition - vWorldPos);
  // Smooth distance anti-shimmer fade (180m -> 600m)
  float detailFade = 1.0 - smoothstep(180.0, 600.0, dist);
  float foamFade = 1.0 - smoothstep(210.0, 640.0, dist);
  vec3 N = normalize(vNormalW);

  // Multi-layer scrolled 512x512 choppy normal map (2 Low / 3 High / 4 domain-warped Ultra)
  vec2 n1 = texture2D(uNormalMap, p * 0.022 + vec2(uTime * 0.032, uTime * 0.019)).rg * 2.0 - 1.0;
  vec2 n2 = texture2D(uNormalMap, p * 0.058 + vec2(-uTime * 0.044, uTime * 0.029)).rg * 2.0 - 1.0;
  vec2 rip = (n1 * 0.56 + n2 * 0.44) * mix(0.24, uQuality > 1.5 ? 0.68 : (uQuality > 0.5 ? 0.56 : 0.44), detailFade);
  if (uQuality > 0.5) {
    vec2 n3 = texture2D(uNormalMap, p * 0.135 + vec2(uTime * 0.068, -uTime * 0.048)).rg * 2.0 - 1.0;
    rip += n3 * (uQuality > 1.5 ? 0.34 : 0.24) * detailFade;
  }
  if (uQuality > 1.5) {
    vec2 warp = (n1 + n2) * 0.012;
    vec2 n4 = texture2D(uNormalMap, p * 0.24 + warp + vec2(-uTime * 0.088, -uTime * 0.054)).rg * 2.0 - 1.0;
    rip += n4 * 0.24 * detailFade;
  }

  float physFoam = 0.0;
  if (uQuality > 0.5 && uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      float e = uQuality > 1.5 ? 0.0045 : 0.008;
      float gx = texture2D(uRippleTex, ruv + vec2(e, 0.0)).r - texture2D(uRippleTex, ruv - vec2(e, 0.0)).r;
      float gz = texture2D(uRippleTex, ruv + vec2(0.0, e)).r - texture2D(uRippleTex, ruv - vec2(0.0, e)).r;
      rip += vec2(-gx, -gz) * 4.2 * edge;
      physFoam = smoothstep(0.10, 0.45, abs((texture2D(uRippleTex, ruv).r - 0.5) * 2.0)) * edge;
    }
  }
  N = normalize(N + vec3(rip.x, 0.0, rip.y));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  if (gl_FrontFacing) {
    // Rich deep ocean optical shading (no flat plastic glare!)
    float hNorm = smoothstep(-0.62, 0.62, vWaveH);
    float ndl = max(dot(N, L), 0.0);
    vec3 body = mix(COL_DEEP_TROUGH, COL_MID_WATER, hNorm) * (0.64 + ndl * 0.36);

    // Translucent turquoise/emerald subsurface scattering glowing through sunlit wave crests
    float sss = pow(max(dot(V, normalize(-L + N * 0.48)), 0.0), 2.8) * smoothstep(-0.12, 0.58, vWaveH);
    float sssStr = uQuality > 1.5 ? 0.82 : (uQuality > 0.5 ? 0.52 : 0.24);
    body = mix(body, COL_SSS_TEAL, clamp(sss * sssStr, 0.0, 0.66));

    // Analytical sky reflection (ZERO planar RT) with strict anti-grey Fresnel clamp [0.04, 0.50]
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(COL_SKY_REFLECT, COL_SKY_ZENITH, pow(clamp(R.y, 0.0, 1.0), 0.6));
    float ndv = max(dot(N, V), 0.0);
    float fresnel = clamp(0.04 + 0.96 * pow(1.0 - ndv, uQuality > 1.5 ? 4.4 : 3.8), 0.04, 0.50);
    vec3 col = mix(body, skyRefl, fresnel);

    // Crisp GGX dual-lobe sun specular (diamond glitter sparkles + warm soft sun sheen)
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float sheen = pow(max(dot(R, L), 0.0), 16.0) * (uQuality > 1.5 ? 0.32 : 0.20);
    if (uQuality < 0.5) {
      col += COL_SUN_GLINT * (pow(ndh, 120.0) * 0.95 + sheen);
    } else {
      float sharp = pow(ndh, 240.0) * (uQuality > 1.5 ? 2.4 : 1.55);
      float micro = min(3.2, ggxD(ndh, uQuality > 1.5 ? 0.065 : 0.095) * 0.045) * detailFade;
      col += COL_SUN_GLINT * (sharp + micro + sheen);
    }

    // Multi-layer cellular sea bubbles, lacy whitecaps & wind streaks (VISIBLE IN ALL 3 TIERS!)
    vec2 drift = vec2(uTime * 0.022, -uTime * 0.013);
    vec2 bWarp = n1 * 0.035;
    vec3 bubA = texture2D(uBubbleTex, p * 0.045 + drift + bWarp).rgb;
    vec3 bubB = texture2D(uBubbleTex, p * 0.12 - drift * 1.4).rgb;

    float crestMask = smoothstep(0.18, 0.54, vCrest + vWaveH * 0.28 + (bubA.g - 0.5) * 0.25);
    float whitecaps = crestMask * smoothstep(0.14, 0.62, bubA.r * 0.65 + bubB.r * 0.35);
    float driftBubbles = smoothstep(0.28, 0.78, bubA.g * 0.62 + bubB.g * 0.38);
    float windStreaks = uQuality > 0.5
      ? smoothstep(0.32, 0.80, bubA.b) * smoothstep(0.20, 0.72, bubB.r)
      : 0.0;

    float foamAmt = (whitecaps * (uQuality > 1.5 ? 0.92 : (uQuality > 0.5 ? 0.72 : 0.50))
                   + driftBubbles * (uQuality > 1.5 ? 0.58 : (uQuality > 0.5 ? 0.42 : 0.30))
                   + windStreaks * (uQuality > 1.5 ? 0.52 : 0.28)
                   + physFoam * (0.45 + bubB.r * 0.75)) * (0.28 + 0.72 * foamFade);
    col = mix(col, COL_FOAM, clamp(foamAmt, 0.0, 0.86));

    // Distance fog with subtle horizon sun haze on Ultra
    float fogAmt = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
    vec3 fogCol = uFogColorSrgb;
    if (uQuality > 1.5) fogCol = mix(fogCol, COL_SUN_GLINT, pow(max(dot(-V, L), 0.0), 8.0) * 0.22);
    col = mix(col, fogCol, fogAmt);
    if (uHdrLinear > 0.5) col = pow(max(min(col, vec3(1.0)), 0.0), vec3(2.2)) + max(col - vec3(1.0), vec3(0.0)) * 0.65;
    gl_FragColor = vec4(col, 1.0);
  } else {
    // Underside Snell's window glow + shimmering sunlit ripple ceiling
    float upDot = max(dot(V, vec3(0.0, -1.0, 0.0)), 0.0);
    float ripLit = 0.5 + 0.5 * (n1.x + n2.y);
    float snell = smoothstep(0.32, 0.82, upDot + (N.x + rip.x) * 0.24);
    vec3 uw = mix(COL_UW_DEEP, vec3(0.38, 0.86, 0.94), snell * (0.72 + 0.28 * ripLit));
    uw += COL_SUN_GLINT * pow(max(dot(V, -L), 0.0), 14.0) * 0.45 * snell * uSunVis;
    uw = mix(uw, COL_UW_DEEP, clamp((dist - 12.0) / 98.0, 0.0, 1.0));
    if (uHdrLinear > 0.5) uw = pow(max(uw, 0.0), vec3(2.2));
    gl_FragColor = vec4(uw, 0.95);
  }
}`;
