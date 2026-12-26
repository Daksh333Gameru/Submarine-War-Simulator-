/**
 * Brand-new 3-tier anti-grey procedural Ocean GLSL shaders (ZERO planar mirror RT):
 * - World-space Gerstner waves (2 Low / 4 High / 6 Ultra) matching oceanMath.ts
 * - Exact blue ocean palette (#03223f deep, #094e7a body, #169db0 SSS, #6eb4e6 sky, #fff5d6 sparkle)
 * - Strict anti-grey Fresnel clamp: clamp(fresnel, 0.04, 0.52) so >=48% stays rich blue ocean
 * - Multi-octave procedural micro-ripple normals + lacy FBM seafoam webbing
 * - DoubleSide rendering with sunlit teal shimmer overhead when viewed underwater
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
  float s = sin(ph);
  float c = cos(ph);
  float k = stp * amp;
  off.x += d.x * k * c;
  off.z += d.y * k * c;
  off.y += amp * s;
  float df = amp * freq * c;
  tx.y += d.x * df;
  tz.y += d.y * df;
  tx.x -= d.x * d.x * stp * amp * freq * s;
  tz.z -= d.y * d.y * stp * amp * freq * s;
  crest += max(0.0, s) * stp * (amp * 2.15);
}

void main() {
  // Always evaluate waves in world-space XZ so camera grid snapping is 100% invisible
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  vec3 off = vec3(0.0);
  vec3 tx = vec3(1.0, 0.0, 0.0);
  vec3 tz = vec3(0.0, 0.0, 1.0);
  float crest = 0.0;

  // LOW (uQuality=0): 2 swells | HIGH (uQuality=1): 4 swells | ULTRA (uQuality=2): 6 swells
  addWave(p, uTime, vec2(0.85, 0.52), 0.44, 0.052, 1.14, 0.34, off, tx, tz, crest);
  addWave(p, uTime, vec2(-0.62, 0.78), 0.28, 0.089, 1.49, 0.30, off, tx, tz, crest);
  if (uQuality > 0.5) {
    addWave(p, uTime, vec2(0.38, -0.92), 0.17, 0.145, 1.90, 0.26, off, tx, tz, crest);
    addWave(p, uTime, vec2(-0.94, -0.34), 0.11, 0.220, 2.34, 0.22, off, tx, tz, crest);
  }
  if (uQuality > 1.5) {
    addWave(p, uTime, vec2(0.72, -0.69), 0.065, 0.335, 2.88, 0.18, off, tx, tz, crest);
    addWave(p, uTime, vec2(-0.24, 0.97), 0.042, 0.485, 3.42, 0.16, off, tx, tz, crest);
  }

  wp.xyz += off;
  if (uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      wp.y += (texture2D(uRippleTex, ruv).r - 0.5) * 1.85 * edge;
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
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;
uniform float uHdrLinear;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying float vWaveH;
varying float vCrest;

// Exact requested ocean color palette (sRGB 0..1)
const vec3 COL_DEEP_TROUGH = vec3(0.0118, 0.1333, 0.2471); // #03223f
const vec3 COL_BODY_BLUE   = vec3(0.0353, 0.3059, 0.4784); // #094e7a
const vec3 COL_SSS_CREST   = vec3(0.0863, 0.6157, 0.6902); // #169db0
const vec3 COL_SKY_REFLECT = vec3(0.4314, 0.7059, 0.9020); // #6eb4e6
const vec3 COL_SUN_SPARKLE = vec3(1.0000, 0.9608, 0.8392); // #fff5d6
const vec3 COL_SKY_ZENITH  = vec3(0.1137, 0.3725, 0.6392); // #1d5fa3
const vec3 COL_FOAM        = vec3(0.9333, 0.9686, 0.9882); // #eef7fc
const vec3 COL_UW_DEEP     = vec3(0.0196, 0.1725, 0.2784); // #052c47

float h21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
vec2 microGrad(vec2 p, float t) {
  float a = vn(p) - 0.5;
  float b = vn(p + vec2(0.35, 0.0)) - 0.5;
  float c = vn(p + vec2(0.0, 0.35)) - 0.5;
  return vec2(a - b, a - c) * (1.8 + 0.2 * sin(t));
}
float laceFbm(vec2 p) {
  float r1 = 1.0 - abs(vn(p) * 2.0 - 1.0);
  float r2 = 1.0 - abs(vn(p * 2.15 + vec2(4.1, -2.3)) * 2.0 - 1.0);
  float r3 = 1.0 - abs(vn(p * 4.40 - vec2(1.7, 5.6)) * 2.0 - 1.0);
  return pow(clamp(r1 * 0.52 + r2 * 0.32 + r3 * 0.16, 0.0, 1.0), 2.15);
}

void main() {
  vec2 p = vWorldPos.xz;
  float dist = length(cameraPosition - vWorldPos);
  float dFade = clamp(1.0 - dist / (uQuality > 1.5 ? 920.0 : uQuality > 0.5 ? 680.0 : 480.0), 0.14, 1.0);
  vec3 N = normalize(vNormalW);
  float physFoam = 0.0;

  // Multi-octave micro-ripple normal perturbation (1 layer Low / 2 High / 3 Ultra)
  vec2 rip = microGrad(p * 0.16 + vec2(uTime * 0.42, -uTime * 0.28), uTime) * (uQuality < 0.5 ? 0.28 : 0.22) * dFade;
  if (uQuality > 0.5) {
    vec2 n1 = (texture2D(uNormalMap, p * 0.026 + vec2(uTime * 0.032, uTime * 0.019)).rg * 2.0 - 1.0);
    vec2 n2 = (texture2D(uNormalMap, p * 0.068 + vec2(-uTime * 0.044, uTime * 0.030)).rg * 2.0 - 1.0);
    rip += (n1 * 0.55 + n2 * 0.45) * (uQuality > 1.5 ? 0.58 : 0.40) * dFade;
    if (uQuality > 1.5) {
      vec2 n3 = (texture2D(uNormalMap, p * 0.155 + vec2(uTime * 0.064, -uTime * 0.048)).rg * 2.0 - 1.0);
      rip += n3 * 0.28 * dFade;
    }
    if (uUseRipple > 0.5) {
      vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
      if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
        float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                   * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
        float e = uQuality > 1.5 ? 0.0045 : 0.008;
        float gx = texture2D(uRippleTex, ruv + vec2(e, 0.0)).r - texture2D(uRippleTex, ruv - vec2(e, 0.0)).r;
        float gz = texture2D(uRippleTex, ruv + vec2(0.0, e)).r - texture2D(uRippleTex, ruv - vec2(0.0, e)).r;
        rip += vec2(-gx, -gz) * 4.4 * edge;
        physFoam = smoothstep(0.14, 0.52, abs((texture2D(uRippleTex, ruv).r - 0.5) * 2.0)) * edge;
      }
    }
  }
  N = normalize(N + vec3(rip.x, 0.0, rip.y));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  if (gl_FrontFacing) {
    // Rich deep-blue ocean body shading
    float hNorm = smoothstep(-0.62, 0.65, vWaveH);
    float diffuse = max(dot(N, L), 0.0) * 0.35 + 0.65;
    vec3 body = mix(COL_DEEP_TROUGH, COL_BODY_BLUE, hNorm) * diffuse;

    // Backlit subsurface turquoise-emerald glow through wave crests
    float sss = pow(max(dot(V, normalize(-L + N * 0.45)), 0.0), 3.0) * smoothstep(-0.08, 0.60, vWaveH);
    float sssAmt = uQuality > 1.5 ? 0.72 : (uQuality > 0.5 ? 0.36 : 0.12);
    body = mix(body, COL_SSS_CREST, clamp(sss * sssAmt, 0.0, 0.62));

    // Analytical sky reflection (ZERO planar RT)
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(COL_SKY_REFLECT, COL_SKY_ZENITH, pow(clamp(R.y, 0.0, 1.0), 0.62));
    skyRefl += COL_SUN_SPARKLE * pow(max(dot(R, L), 0.0), 18.0) * (uQuality > 0.5 ? 0.28 : 0.14);

    // CRITICAL ANTI-GREY PERISCOPE GUARDRAIL: strictly clamp Schlick Fresnel to [0.04, 0.52]
    float ndv = max(dot(N, V), 0.0);
    float rawFresnel = 0.04 + 0.96 * pow(1.0 - ndv, uQuality > 1.5 ? 4.2 : 3.6);
    float fresnel = clamp(rawFresnel, 0.04, 0.52);
    vec3 col = mix(body, skyRefl, fresnel);

    // Warm sun glitter & sparkling highlight trail
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    if (uQuality < 0.5) {
      col += COL_SUN_SPARKLE * pow(ndh, 64.0) * 0.55;
    } else if (uQuality < 1.5) {
      col += COL_SUN_SPARKLE * (pow(ndh, 240.0) * 1.9 + pow(ndh, 48.0) * 0.28);
    } else {
      float glitter = smoothstep(0.62, 0.96, vn(p * 1.35 + vec2(uTime * 1.2, -uTime * 0.9)));
      col += COL_SUN_SPARKLE * (pow(ndh, 520.0) * (2.6 + glitter * 2.4) + pow(ndh, 72.0) * 0.36);
    }

    // Lacy FBM whitecaps & wind-blown seafoam streaks (High subtle, Ultra rich)
    if (uQuality > 0.5) {
      vec2 drift = vec2(uTime * 0.26, -uTime * 0.14);
      float lace = laceFbm(p * 0.30 + drift);
      float crestZone = smoothstep(0.32, 0.68, vCrest + (vn(p * 0.08 + drift * 0.25) - 0.5) * 0.26);
      float streak = uQuality > 1.5
        ? smoothstep(0.56, 0.84, vn(p * vec2(0.025, 0.09) + drift * 0.08)) * smoothstep(0.35, 0.78, lace) * 0.42
        : 0.0;
      float foamBase = crestZone * smoothstep(0.28, 0.76, lace) * (uQuality > 1.5 ? 0.82 : 0.40);
      float foam = clamp((foamBase + streak + physFoam * lace * 0.9) * dFade, 0.0, 0.82);
      col = mix(col, COL_FOAM, foam);
    }

    float fogAmt = clamp((dist - uFogNear) / max(1.0, uFogFar - uFogNear), 0.0, 1.0);
    col = mix(col, uFogColorSrgb, fogAmt);
    if (uHdrLinear > 0.5) {
      col = pow(max(min(col, vec3(1.0)), 0.0), vec3(2.2)) + max(col - vec3(1.0), vec3(0.0)) * 0.7;
    }
    gl_FragColor = vec4(col, 1.0);
  } else {
    // Underside viewed when diving or during SDV Escape: bright sunlit teal shimmer overhead
    float upDot = max(dot(V, vec3(0.0, -1.0, 0.0)), 0.0);
    float shimmer = smoothstep(0.38, 0.82, upDot + (N.x + rip.x) * 0.22);
    vec3 uw = mix(COL_UW_DEEP, vec3(0.38, 0.82, 0.92), shimmer * 0.85);
    uw += COL_SUN_SPARKLE * pow(max(dot(V, -L), 0.0), 18.0) * 0.45 * shimmer;
    float uwFog = clamp((dist - 12.0) / 98.0, 0.0, 1.0);
    uw = mix(uw, COL_UW_DEEP, uwFog);
    if (uHdrLinear > 0.5) uw = pow(max(uw, 0.0), vec3(2.2));
    gl_FragColor = vec4(uw, 0.95);
  }
}`;
