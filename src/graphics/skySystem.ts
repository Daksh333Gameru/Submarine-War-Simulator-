import * as THREE from 'three';
import {
  OCEAN_COLORS,
  OCEAN_TIER_CONFIG,
  SUN_DIRECTION,
  UNDERWATER_FOG_FAR,
  UNDERWATER_FOG_NEAR,
  UNDERWATER_SWITCH_Y,
  hexToSrgbVec3,
  type OceanQualityTier,
} from './oceanConfig.ts';

export const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0));
}`;

export const SKY_FRAG = `
uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform vec3 uUnderwaterColor;
uniform float uTime;
uniform float uSubmerge;
uniform float uSunVis;
uniform float uQuality;
uniform float uHdrLinear;
varying vec3 vWorldDir;

const vec3 COL_ZENITH = vec3(0.1137, 0.3725, 0.6392); // #1d5fa3
const vec3 COL_MID    = vec3(0.3569, 0.6078, 0.8353); // #5b9bd5

float h21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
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
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vn(p);
    p = r * p * 2.04;
    a *= 0.48;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 sun = normalize(uSunDir);
  float h = clamp(dir.y, 0.0, 1.0);
  float sunAmt = max(dot(dir, sun), 0.0);

  // Smooth daytime ocean sky gradient: #a8d4f0 horizon -> #5b9bd5 mid -> #1d5fa3 zenith
  vec3 sky = mix(uHorizonColor, COL_MID, smoothstep(0.0, 0.30, h));
  sky = mix(sky, COL_ZENITH, pow(h, 0.78));

  // Soft radial atmospheric sun halo hidden strictly underwater (uSunVis = 0 below surface)
  if (uSunVis > 0.01) {
    float g = (pow(sunAmt, 14.0) * 0.14 + pow(sunAmt, 42.0) * 0.18 + pow(sunAmt, 96.0) * 0.08) * uSunVis;
    sky += vec3(1.0, 0.94, 0.82) * g;
  }

  // Soft procedural wispy clouds on High (uQuality=1) and Ultra (uQuality=2)
  if (dir.y > 0.03 && uQuality > 0.5 && uSubmerge < 0.95) {
    vec2 uv = dir.xz / (dir.y + 0.18) * 0.88 + vec2(uTime * 0.0045, uTime * 0.0022);
    float n = fbm(uv);
    float cov = smoothstep(0.55, 0.82, n) * smoothstep(0.03, 0.20, dir.y) * smoothstep(0.98, 0.42, dir.y);
    float shade = clamp(0.62 + (n - fbm(uv + sun.xz * 0.06)) * 1.4, 0.0, 1.0);
    vec3 cloudCol = mix(vec3(0.70, 0.82, 0.93), vec3(0.97, 0.98, 1.0), shade);
    sky = mix(sky, cloudCol, cov * (uQuality > 1.5 ? 0.52 : 0.32));
  }

  // Seamless horizon band below y=0 matching scene.fog / scene.background identically
  sky = mix(uHorizonColor, sky, smoothstep(-0.04, 0.015, dir.y));
  vec3 outCol = mix(sky, uUnderwaterColor, uSubmerge);
  if (uHdrLinear > 0.5) outCol = pow(max(outCol, 0.0), vec3(2.2));
  gl_FragColor = vec4(outCol, 1.0);
}`;

/**
 * Seamless sky dome + horizon/underwater fog controller.
 * - Radius is always camera.far * 0.85, fog:false, depthWrite:false, renderOrder:-100
 * - Follows camera.position every frame so no edge/half-dome can ever be seen
 * - Smoothly switches fog to #052c47 (near: 12, far: 110) whenever camera.position.y < -0.2
 */
export function createSkySystem(scene: THREE.Scene, initialQuality: OceanQualityTier, initialCamFar: number) {
  const horizonSrgb = hexToSrgbVec3(OCEAN_COLORS.skyHorizon, new THREE.Vector3());
  const uwSrgb = hexToSrgbVec3(OCEAN_COLORS.underwaterFog, new THREE.Vector3());
  const horizonLin = new THREE.Color(OCEAN_COLORS.skyHorizon);
  const uwLin = new THREE.Color(OCEAN_COLORS.underwaterFog);
  const _fogCol = new THREE.Color();

  let currentRadius = Math.max(400, initialCamFar * 0.85);
  let fogNear = OCEAN_TIER_CONFIG[initialQuality].fogNear;
  let fogFar = OCEAN_TIER_CONFIG[initialQuality].fogFar;
  let uwBlend = 0;

  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() },
      uHorizonColor: { value: horizonSrgb.clone() },
      uUnderwaterColor: { value: uwSrgb.clone() },
      uTime: { value: 0 },
      uSubmerge: { value: 0 },
      uSunVis: { value: 1 },
      uQuality: { value: OCEAN_TIER_CONFIG[initialQuality].oceanTier },
      uHdrLinear: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(currentRadius, 32, 20), skyMat);
  skyDome.renderOrder = -100;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  function syncRadius(camFar: number) {
    const target = Math.max(400, camFar * 0.85);
    if (Math.abs(target - currentRadius) < 1) return;
    currentRadius = target;
    skyDome.geometry.dispose();
    skyDome.geometry = new THREE.SphereGeometry(currentRadius, 32, 20);
  }

  function setQuality(quality: OceanQualityTier, camFar?: number) {
    const cfg = OCEAN_TIER_CONFIG[quality];
    skyMat.uniforms.uQuality.value = cfg.oceanTier;
    fogNear = cfg.fogNear;
    fogFar = cfg.fogFar;
    syncRadius(camFar ?? cfg.cameraFar);
  }

  function setHdrLinear(hdrLinear: boolean) {
    skyMat.uniforms.uHdrLinear.value = hdrLinear ? 1.0 : 0.0;
  }

  function update(time: number, camPos: THREE.Vector3, camFar: number, forceUnderwater = false, externalSubmerge?: number, subDepth = 0) {
    syncRadius(camFar);
    skyDome.position.copy(camPos);
    skyMat.uniforms.uTime.value = time;

    const wantUw = forceUnderwater || camPos.y < UNDERWATER_SWITCH_Y;
    const targetSub = typeof externalSubmerge === 'number'
      ? Math.max(externalSubmerge, wantUw ? 1 : 0)
      : (wantUw ? 1 : 0);
    uwBlend += (targetSub - uwBlend) * (wantUw ? 0.28 : 0.18);
    if (Math.abs(targetSub - uwBlend) < 0.005) uwBlend = targetSub;
    skyMat.uniforms.uSubmerge.value = uwBlend;
    const sunVis = (wantUw || camPos.y < 0.0 || subDepth > 2.0) ? 0.0 : Math.max(0.0, 1.0 - uwBlend * 1.4);
    skyMat.uniforms.uSunVis.value = sunVis;

    // Enforce exact horizon/underwater fog on scene.fog and scene.background when underwater switch applies
    if (forceUnderwater || camPos.y < UNDERWATER_SWITCH_Y) {
      _fogCol.copy(horizonLin).lerp(uwLin, uwBlend);
      if (scene.background instanceof THREE.Color) scene.background.copy(_fogCol);
      if (scene.fog && (scene.fog as THREE.Fog).isFog) {
        const f = scene.fog as THREE.Fog;
        f.color.copy(_fogCol);
        f.near = THREE.MathUtils.lerp(fogNear, UNDERWATER_FOG_NEAR, uwBlend);
        f.far = THREE.MathUtils.lerp(fogFar, UNDERWATER_FOG_FAR, uwBlend);
      }
    }
    return uwBlend;
  }

  function dispose() {
    scene.remove(skyDome);
    skyDome.geometry.dispose();
    skyMat.dispose();
  }

  return { skyDome, skyMat, setQuality, setHdrLinear, update, dispose };
}

/** Procedural maritime PMREM sky cubemap for High/Ultra PBR hull reflections (zero external HDRIs). */
export function createSkyEnvMap(renderer: THREE.WebGLRenderer, tier: 'high' | 'ultra'): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const isUltra = tier === 'ultra';
  const domeGeo = new THREE.SphereGeometry(20, isUltra ? 32 : 20, isUltra ? 20 : 12);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        vec3 horizon = vec3(0.6588, 0.8314, 0.9412); // #a8d4f0
        vec3 mid = vec3(0.3569, 0.6078, 0.8353);     // #5b9bd5
        vec3 zenith = vec3(0.1137, 0.3725, 0.6392);  // #1d5fa3
        vec3 up = mix(mix(horizon, mid, smoothstep(0.0, 0.3, max(d.y, 0.0))), zenith, pow(max(d.y, 0.0), 0.72));
        vec3 down = mix(vec3(0.035, 0.25, 0.42), vec3(0.012, 0.13, 0.24), pow(max(-d.y, 0.0), 0.55));
        vec3 col = mix(down, up, smoothstep(-0.08, 0.08, d.y));
        float s = max(dot(d, normalize(vec3(0.42, 0.54, -0.73))), 0.0);
        col += vec3(${isUltra ? '2.8, 2.5, 2.0' : '1.6, 1.5, 1.25'}) * pow(s, ${isUltra ? '96.0' : '48.0'});
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const envTex = pmrem.fromScene(envScene, isUltra ? 0.025 : 0.055).texture;
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envTex;
}
