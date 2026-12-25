/**
 * Physically synced ocean-surface submarine wake shaders (Low / High / Ultra):
 * - Exact same wave + GPU 2D ripple height displacement as OCEAN_VERT so foam
 *   rides flush on every 3D swell and ripple crest without ever clipping under.
 * - Speed-advected outward-parting breaking bow wave & ragged waterline froth
 *   (zero rigid static lines glued to the hull).
 * - World-locked arc-length churning propeller slipstream + expanding Kelvin
 *   chevron V-waves + lacy dissolving seafoam webbing that quietly fades at rest.
 */
const SHARED_WAVE_GLSL = `
uniform float uTime;
uniform float uWaveDetail;
uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter;
uniform float uRippleSpan;
uniform float uUseRipple;

float oceanSurfY(vec2 p, float t) {
  float h = sin(p.x * 0.048 + p.y * 0.032 + t * 1.15) * 0.42;
  h += sin(p.x * -0.078 + p.y * 0.061 + t * 1.65) * 0.24;
  h += cos(p.x * 0.13 - p.y * 0.11 + t * 2.15) * 0.12 * uWaveDetail;
  h += sin(p.x * 0.24 + p.y * 0.19 - t * 2.85) * 0.05 * uWaveDetail;
  if (uUseRipple > 0.5) {
    vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x)
                 * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      h += (texture2D(uRippleTex, ruv).r - 0.5) * 2.15 * edge;
    }
  }
  return h;
}`;

const SHARED_NOISE_GLSL = `
float h21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm3(vec2 p, float det) {
  float v = vn(p) * 0.54 + vn(p * 2.15 + vec2(3.7, 1.9)) * 0.30;
  if (det > 0.5) v += vn(p * 4.5 - vec2(1.3, 5.1)) * 0.16;
  return v;
}
float cellularLace(vec2 p, float det) {
  float r1 = 1.0 - abs(vn(p) * 2.0 - 1.0);
  float r2 = 1.0 - abs(vn(p * 2.1 + vec2(5.2, -3.1)) * 2.0 - 1.0);
  float c = pow(clamp(r1 * 0.62 + r2 * 0.38, 0.0, 1.0), 2.3);
  if (det > 0.5) c = mix(c, pow(clamp(1.0 - abs(vn(p * 4.3 + vec2(-2.4, 6.1)) * 2.0 - 1.0), 0.0, 1.0), 2.2), 0.28);
  return c;
}`;

export const HULL_WAKE_VERT = `
${SHARED_WAVE_GLSL}
varying vec2 vUv;
varying vec2 vLocalXZ;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vLocalXZ = position.xz;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y = oceanSurfY(wp.xz, uTime) + 0.28;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const HULL_WAKE_FRAG = `
uniform float uTime;
uniform float uFlow;
uniform float uIntensity;
uniform float uDetail;
uniform float uHdrLinear;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying vec2 vUv;
varying vec2 vLocalXZ;
varying vec3 vWorldPos;
${SHARED_NOISE_GLSL}

void main() {
  if (uIntensity < 0.01) discard;
  float lx = vLocalXZ.x;                // meters port/starboard (-9.5..+9.5)
  float ax = abs(lx);
  float y = clamp((vLocalXZ.y + 26.0) / 50.0, 0.0, 1.0); // 0 = ahead of bow, 1 = stern
  float sgn = lx < 0.0 ? -1.0 : 1.0;

  // True fluid advection: water crashes at bow, parts outward & rushes AFT at submarine speed!
  vec2 flowUv = vec2(lx * 0.34 - sgn * uFlow * 0.14, vLocalXZ.y * 0.24 - uFlow * 0.56);
  vec2 warp = vec2(vn(flowUv * 0.75 + uTime * 0.28), vn(flowUv * 0.75 - uTime * 0.22 + 4.1)) - 0.5;
  float turb = fbm3(flowUv + warp * 1.15, uDetail);
  float fine = fbm3(flowUv * 2.25 - warp * 0.8 + vec2(0.0, -uFlow * 0.32), uDetail);
  float lace = cellularLace(flowUv * 1.35 + warp * 0.7, uDetail);

  // Dynamic ragged hull waterline profile (heavily distorted by wave turbulence — zero straight lines!)
  float hullR = mix(0.6, 3.05, sin(clamp(y, 0.0, 1.0) * 3.14159));
  float ragged = (turb - 0.5) * 2.4 + (fine - 0.5) * 1.25;

  // 1. Surging breaking bow wave & flaring V-shoulder crests peeling outward off the bow
  float bowSurge = smoothstep(5.4, 0.2, length(vec2(ax * 0.85, (vLocalXZ.y + 21.5) * 0.55)) - ragged * 0.85);
  float flareDist = abs(ax - (1.8 + y * 5.8 + ragged * 0.75));
  float bowFlare = smoothstep(2.45, 0.15, flareDist) * smoothstep(0.03, 0.18, y) * smoothstep(0.95, 0.24, y);
  float crestWave = sin(ax * 1.45 - y * 5.2 - uFlow * 1.15 + turb * 3.2) * 0.5 + 0.5;
  bowFlare *= (0.45 + 0.55 * crestWave);

  // 2. Broken irregular waterline wash (ONLY appears where turbulence breaks — zero solid painted rails!)
  float flankZone = smoothstep(2.5, 0.0, abs(ax - (hullR + 0.55 + ragged * 0.55))) * smoothstep(0.06, 0.22, y) * smoothstep(0.98, 0.78, y);
  float flankBreak = flankZone * smoothstep(0.44, 0.80, turb * 0.52 + fine * 0.48);

  // 3. Swirling aerated stern propeller boil handing off smoothly into the curved wake ribbon
  float sternBoil = smoothstep(4.6, 0.4, length(vec2(ax * 0.9, (vLocalXZ.y - 19.5) * 0.58)) - ragged * 0.7);
  float sternFroth = sternBoil * smoothstep(0.24, 0.76, turb * 0.5 + fine * 0.5 + lace * 0.35);

  float outerFade = smoothstep(9.5, 6.2, ax) * smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.91, y);
  float foamField = (bowSurge * smoothstep(0.26, 0.76, turb * 0.48 + fine * 0.52 + lace * 0.32) * 1.15
                  + bowFlare * smoothstep(0.38, 0.82, turb * 0.5 + lace * 0.65) * 0.88
                  + flankBreak * 0.72
                  + sternFroth * 1.05) * outerFade * uIntensity;
  float aeroField = clamp((bowSurge * 0.72 + bowFlare * 0.48 + flankZone * 0.32 * turb + sternBoil * 0.88) * outerFade * uIntensity, 0.0, 0.78);

  float white = clamp(foamField, 0.0, 0.94);
  float alpha = clamp(max(aeroField * 0.62, white), 0.0, 0.92);
  if (alpha < 0.018) discard;

  vec3 col = mix(vec3(0.09, 0.48, 0.55), vec3(0.94, 0.98, 1.0), clamp(white / max(alpha, 0.001), 0.0, 1.0));
  float dist = length(cameraPosition - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
  if (uHdrLinear > 0.5) col = pow(max(col, 0.0), vec3(2.2));
  gl_FragColor = vec4(col, alpha * (1.0 - fogAmt * 0.65));
}`;

export const WAKE_VERT = `
${SHARED_WAVE_GLSL}
attribute float aAge;
attribute float aStrength;
attribute float aArc;
varying float vAcross;
varying float vAge;
varying float vStrength;
varying float vArc;
varying vec3 vWorldPos;

void main() {
  vAcross = uv.x;
  vAge = aAge;
  vStrength = aStrength;
  vArc = aArc;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y = oceanSurfY(wp.xz, uTime) + 0.26;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const WAKE_FRAG = `
uniform float uTime;
uniform float uHeadArc;
uniform float uDetail;
uniform float uHdrLinear;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying float vAcross;
varying float vAge;
varying float vStrength;
varying float vArc;
varying vec3 vWorldPos;
${SHARED_NOISE_GLSL}

void main() {
  if (vStrength < 0.012 || vAge >= 0.995) discard;
  float across = abs(vAcross - 0.5) * 2.0; // 0 = center propeller scar, 1 = outer wake edge
  float distAstern = max(0.0, uHeadArc - vArc); // true physical meters behind stern

  float headIn = smoothstep(0.0, 3.8, distAstern);
  float tailOut = smoothstep(168.0, 118.0, distAstern);
  float ageFade = smoothstep(1.0, 0.0, vAge);
  float edgeFade = smoothstep(1.0, 0.72, across);
  float life = headIn * tailOut * ageFade * edgeFade * vStrength;
  if (life < 0.012) discard;

  // World-locked arc-length coordinates (zero sliding!) with real outward fluid expansion + boiling turbulence
  float latSpread = across * (3.6 + pow(distAstern * 0.06, 0.85) * 4.4) - uTime * 0.85;
  vec2 flowP = vec2((vAcross - 0.5) * 7.2, vArc * 0.24);
  vec2 wPos = vWorldPos.xz;
  vec2 warp = vec2(vn(wPos * 0.19 + uTime * 0.22), vn(wPos * 0.19 - uTime * 0.18 + 5.7)) - 0.5;

  float boil1 = fbm3(flowP * vec2(1.0, 1.15) + warp * 1.45 + vec2(0.0, uTime * 0.55), uDetail);
  float boil2 = fbm3(wPos * 0.52 - warp * 1.1 + vec2(uTime * 0.28, -uTime * 0.24), uDetail);
  float lace = cellularLace(wPos * 0.44 + warp * 1.1 + vec2(-uTime * 0.16, uTime * 0.14), uDetail);

  // 1. Violent churning twin-vortex propeller slipstream core widening and breaking into lacy foam
  float coreW = mix(0.42, 0.62, clamp(distAstern / 95.0, 0.0, 1.0));
  float propCore = smoothstep(coreW, 0.0, across + (boil1 - 0.5) * 0.22);
  float swirlStreak = smoothstep(mix(0.24, 0.58, vAge), 0.78, boil1 * 0.42 + boil2 * 0.36 + lace * 0.52);
  float propFoam = propCore * swirlStreak * (1.18 - 0.35 * vAge);

  // 2. Physically propagating Kelvin diverging chevron V-waves sweeping outward along the curved path
  float armPos = mix(0.42, 0.86, clamp(pow(distAstern / 115.0, 0.68), 0.0, 1.0));
  float chevron = sin(latSpread * 1.55 - distAstern * 0.46 + boil1 * 2.4) * 0.5 + 0.5;
  float vArm = smoothstep(mix(0.22, 0.28, vAge), 0.02, abs(across - armPos + (boil2 - 0.5) * 0.14));
  float vFoam = vArm * (0.45 + 0.55 * chevron) * smoothstep(mix(0.30, 0.56, vAge), 0.82, boil2 * 0.46 + lace * 0.72) * 0.88;

  // 3. Milky turquoise aerated subsurface bubble plume beneath the white froth
  float aeroPlume = clamp((propCore * 0.92 + vArm * 0.45) * (0.45 + 0.55 * boil1) * life, 0.0, 0.82);
  float whiteFoam = clamp((propFoam + vFoam) * life, 0.0, 0.94);

  float alpha = clamp(max(aeroPlume * 0.74, whiteFoam), 0.0, 0.92);
  if (alpha < 0.015) discard;

  vec3 aeroCol = mix(vec3(0.06, 0.36, 0.46), vec3(0.16, 0.58, 0.64), smoothstep(0.65, 0.0, vAge));
  vec3 col = mix(aeroCol, vec3(0.94, 0.98, 1.0), clamp(whiteFoam / max(alpha, 0.001), 0.0, 1.0));
  float dist = length(cameraPosition - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
  if (uHdrLinear > 0.5) col = pow(max(col, 0.0), vec3(2.2));
  gl_FragColor = vec4(col, alpha * (1.0 - fogAmt * 0.65));
}`;
