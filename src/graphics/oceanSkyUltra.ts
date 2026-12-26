import * as THREE from 'three';

/** Generates procedural sky PMREM env cubemap for High (lightweight) and Ultra (full physical sky). */
export function createSkyEnvMap(renderer: THREE.WebGLRenderer, tier: 'high' | 'ultra'): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), isUltra = tier === 'ultra';
  const domeGeo = new THREE.SphereGeometry(20, isUltra ? 32 : 20, isUltra ? 20 : 12);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        vec3 horizon = ${isUltra ? 'vec3(0.95, 0.89, 0.80)' : 'vec3(0.80, 0.90, 0.98)'};
        vec3 zenith = ${isUltra ? 'vec3(0.08, 0.36, 0.78)' : 'vec3(0.18, 0.48, 0.80)'};
        vec3 up = mix(horizon, zenith, pow(max(d.y, 0.0), 0.52));
        vec3 down = mix(vec3(0.06, 0.24, 0.38), vec3(0.015, 0.09, 0.17), pow(max(-d.y, 0.0), 0.55));
        vec3 col = mix(down, up, smoothstep(-0.08, 0.08, d.y));
        float s = max(dot(d, normalize(vec3(0.42, 0.56, -0.71))), 0.0);
        col += vec3(${isUltra ? '4.2, 3.6, 2.7' : '2.0, 1.85, 1.5'}) * pow(s, ${isUltra ? '64.0' : '32.0'}) + vec3(${isUltra ? '0.95, 0.78, 0.55' : '0.45, 0.42, 0.34'}) * pow(s, 5.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const envTex = pmrem.fromScene(envScene, isUltra ? 0.025 : 0.055).texture;
  domeGeo.dispose(); domeMat.dispose(); pmrem.dispose();
  return envTex;
}

/** Subtle translucent additive volumetric light-cone meshes under overhead interior lamps (Ultra-only). */
export function createInteriorLightCones(parent: THREE.Object3D, lampPositions: number[]) {
  const geo = new THREE.ConeGeometry(1.55, 3.6, 16, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xcceeff) }, uOpacity: { value: 0.075 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() {
      vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { float e = pow(abs(dot(vN, vV)), 1.75), f = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
      gl_FragColor = vec4(uColor, e * f * uOpacity); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const group = new THREE.Group(); group.name = 'interior_volumetric_cones';
  for (let i = 0; i < lampPositions.length; i++) {
    const m = new THREE.Mesh(geo, mat); m.position.set(0, 2.55, lampPositions[i]); group.add(m);
  }
  group.visible = false; parent.add(group);
  return {
    setState(visible: boolean, redAlert: boolean) {
      group.visible = visible;
      mat.uniforms.uColor.value.setHex(redAlert ? 0xff4230 : 0xc8ebff);
      mat.uniforms.uOpacity.value = redAlert ? 0.09 : 0.072;
    },
    dispose() { parent.remove(group); geo.dispose(); mat.dispose(); },
  };
}

export const SKY_VERT = `varying vec3 vWorldDir; void main() {
  vWorldDir = normalize(position); gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0)); }`;

export const SKY_FRAG = `
uniform vec3 uSunDir; uniform float uTime; uniform float uSubmerge; uniform float uTier; uniform float uHdrLinear;
varying vec3 vWorldDir;
float hash21(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.52; mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = rot * p * 2.05; a *= 0.48; } return v; }
void main() {
  vec3 dir = normalize(vWorldDir), sun = normalize(uSunDir), sky;
  float h = clamp(dir.y, 0.0, 1.0), sunAmt = max(dot(dir, sun), 0.0);
  if (uTier < 0.5) {
    sky = mix(vec3(0.70, 0.86, 0.96), vec3(0.18, 0.48, 0.78), pow(h, 0.65));
    sky = mix(vec3(0.02, 0.14, 0.24), sky, smoothstep(-0.06, 0.02, dir.y)) + vec3(1.0, 0.94, 0.80) * pow(sunAmt, 24.0) * 0.45;
  } else if (uTier < 1.5) {
    sky = mix(vec3(0.78, 0.90, 0.96), vec3(0.12, 0.39, 0.74), pow(h, 0.62));
    sky = mix(vec3(0.015, 0.13, 0.22), sky, smoothstep(-0.06, 0.03, dir.y));
    sky += vec3(1.0, 0.88, 0.66) * pow(sunAmt, 8.0) * 0.28 + vec3(1.4, 1.32, 1.15) * smoothstep(0.996, 0.9992, sunAmt);
    if (dir.y > 0.02 && uSubmerge < 0.95) {
      vec2 uv = dir.xz / (dir.y + 0.2) * 0.75 + vec2(uTime * 0.006, uTime * 0.003);
      sky = mix(sky, vec3(0.95, 0.97, 1.0), smoothstep(0.52, 0.78, fbm(uv)) * smoothstep(0.02, 0.2, dir.y) * smoothstep(0.95, 0.4, dir.y) * 0.55);
    }
  } else {
    vec3 hor = mix(vec3(0.84, 0.90, 0.94), vec3(0.99, 0.86, 0.68), pow(sunAmt, 3.0) * 0.72);
    sky = mix(mix(hor, vec3(0.24, 0.55, 0.86), smoothstep(0.0, 0.28, h)), vec3(0.04, 0.22, 0.60), pow(h, 0.78));
    sky = mix(vec3(0.01, 0.11, 0.20), sky, smoothstep(-0.07, 0.03, dir.y));
    sky += vec3(1.0, 0.84, 0.62) * exp(-abs(dir.y) * 9.0) * (0.28 + 0.42 * pow(sunAmt, 4.0)) * 0.35;
    sky += vec3(1.0, 0.88, 0.65) * pow(sunAmt, 10.0) * 0.34 + vec3(1.0, 0.94, 0.80) * pow(sunAmt, 72.0) * 0.7 + vec3(2.2, 2.05, 1.75) * smoothstep(0.9982, 0.9995, sunAmt);
    if (dir.y > 0.012 && uSubmerge < 0.95) {
      vec2 uv1 = dir.xz / (dir.y + 0.14) * 0.82 + vec2(uTime * 0.008, uTime * 0.004), uv2 = dir.xz / (dir.y + 0.28) * 1.45 - vec2(uTime * 0.004, -uTime * 0.006);
      float n1 = fbm(uv1), cov1 = smoothstep(0.46, 0.76, n1) * smoothstep(0.012, 0.22, dir.y) * smoothstep(0.98, 0.35, dir.y);
      vec3 lit = vec3(1.0, 0.98, 0.94) + vec3(0.32, 0.20, 0.08) * pow(sunAmt, 5.0);
      sky = mix(sky, mix(vec3(0.44, 0.56, 0.70), lit, clamp(0.62 + (n1 - fbm(uv1 + sun.xz * 0.09)) * 1.8, 0.0, 1.0)), cov1 * 0.86);
      sky = mix(sky, vec3(0.98, 0.96, 0.94), smoothstep(0.54, 0.84, fbm(uv2)) * smoothstep(0.05, 0.35, dir.y) * 0.38);
    }
  }
  vec3 outC = mix(sky, vec3(0.015, 0.14, 0.22), uSubmerge);
  if (uHdrLinear > 0.5) outC = pow(max(outC, 0.0), vec3(2.2));
  gl_FragColor = vec4(outC, 1.0);
}`;

export const OCEAN_VERT = `
uniform float uTime; uniform float uDetail; uniform sampler2D uRippleTex;
uniform vec2 uRippleCenter; uniform float uRippleSpan; uniform float uUseRipple; uniform mat4 uReflMatrix;
varying vec3 vWorldPos; varying vec3 vNormalW; varying float vWaveH; varying vec4 vReflPos;
float waveHeight(vec2 p, float t) {
  return sin(p.x * 0.048 + p.y * 0.032 + t * 1.15) * 0.42 + sin(p.x * -0.078 + p.y * 0.061 + t * 1.65) * 0.24
    + cos(p.x * 0.13 - p.y * 0.11 + t * 2.15) * 0.12 * uDetail + sin(p.x * 0.24 + p.y * 0.19 - t * 2.85) * 0.05 * uDetail;
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); float h = waveHeight(wp.xz, uTime);
  if (uUseRipple > 0.5) {
    vec2 ruv = (wp.xz - uRippleCenter) / uRippleSpan + 0.5;
    if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
      float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x) * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
      h += (texture2D(uRippleTex, ruv).r - 0.5) * 2.15 * edge;
    }
  }
  wp.y = h;
  vNormalW = normalize(vec3(h - waveHeight(wp.xz + vec2(0.55, 0.0), uTime), 0.55, h - waveHeight(wp.xz + vec2(0.0, 0.55), uTime)));
  vWorldPos = wp.xyz; vWaveH = h; vReflPos = uReflMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const OCEAN_FRAG = `
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uFogColor; uniform float uFogDensity;
uniform float uTier; uniform sampler2D uNormalMap; uniform sampler2D uRippleTex; uniform vec2 uRippleCenter;
uniform float uRippleSpan; uniform float uUseRipple; uniform sampler2D uReflTex; uniform float uUseRefl; uniform float uHdrLinear;
varying vec3 vWorldPos; varying vec3 vNormalW; varying float vWaveH; varying vec4 vReflPos;
void main() {
  vec2 p = vWorldPos.xz; float dist = length(cameraPosition - vWorldPos);
  float distFade = clamp(1.0 - dist / (uTier > 1.5 ? 620.0 : 420.0), 0.14, 1.0), physCrest = 0.0;
  vec3 N = normalize(vNormalW);
  if (uTier > 0.5) {
    vec2 n1 = texture2D(uNormalMap, p * 0.022 + vec2(uTime * 0.028, uTime * 0.017)).rgb * 2.0 - 1.0;
    vec2 n2 = texture2D(uNormalMap, p * 0.049 + vec2(-uTime * 0.036, uTime * 0.024)).rgb * 2.0 - 1.0;
    vec2 rip = (n1 * 0.58 + n2 * 0.42) * (uTier > 1.5 ? 0.62 : 0.46) * distFade;
    if (uTier > 1.5) rip += (texture2D(uNormalMap, p * 0.115 + vec2(uTime * 0.052, -uTime * 0.041)).rgb * 2.0 - 1.0).xy * 0.24 * distFade;
    if (uUseRipple > 0.5) {
      vec2 ruv = (p - uRippleCenter) / uRippleSpan + 0.5;
      if (ruv.x > 0.02 && ruv.x < 0.98 && ruv.y > 0.02 && ruv.y < 0.98) {
        float edge = smoothstep(0.02, 0.14, ruv.x) * smoothstep(0.98, 0.86, ruv.x) * smoothstep(0.02, 0.14, ruv.y) * smoothstep(0.98, 0.86, ruv.y);
        float eps = uTier > 1.5 ? (1.0 / 220.0) : (1.0 / 128.0);
        rip += vec2(-(texture2D(uRippleTex, ruv + vec2(eps, 0.0)).r - texture2D(uRippleTex, ruv - vec2(eps, 0.0)).r),
                    -(texture2D(uRippleTex, ruv + vec2(0.0, eps)).r - texture2D(uRippleTex, ruv - vec2(0.0, eps)).r)) * 4.5 * edge;
        physCrest = smoothstep(0.14, 0.52, abs((texture2D(uRippleTex, ruv).r - 0.5) * 2.0)) * edge;
      }
    }
    N = normalize(N + vec3(rip.x, 0.0, rip.y));
  }
  vec3 V = normalize(cameraPosition - vWorldPos), L = normalize(uSunDir);
  if (gl_FrontFacing) {
    float ndv = max(dot(N, V), 0.0), fresnel = uTier < 0.5 ? (0.1 + 0.55 * pow(1.0 - ndv, 2.6)) : (0.045 + 0.955 * pow(1.0 - ndv, uTier > 1.5 ? 4.0 : 3.4));
    vec3 col;
    if (uTier < 0.5) {
      col = mix(mix(vec3(0.02, 0.16, 0.28), vec3(0.06, 0.30, 0.44), smoothstep(-0.4, 0.5, vWaveH)), vec3(0.55, 0.78, 0.92), fresnel * 0.6);
      col += vec3(1.0, 0.95, 0.82) * pow(max(dot(N, normalize(L + V)), 0.0), 64.0) * 0.65;
    } else {
      float sss = pow(max(dot(V, -L + N * 0.52), 0.0), 3.0) * smoothstep(-0.1, 0.58, vWaveH);
      vec3 body = mix(vec3(0.004, 0.042, 0.095), vec3(0.014, 0.15, 0.24), smoothstep(-0.45, 0.55, vWaveH)) + vec3(0.04, 0.42, 0.44) * sss * (uTier > 1.5 ? 0.58 : 0.36);
      vec3 R = reflect(-V, N), skyR = mix(vec3(0.76, 0.86, 0.94), vec3(0.07, 0.28, 0.64), pow(clamp(R.y, 0.0, 1.0), 0.62)) + vec3(1.0, 0.88, 0.68) * pow(max(dot(R, L), 0.0), 16.0) * 0.42;
      float rB = clamp(fresnel * 0.95, 0.08, 0.95);
      if (uTier > 1.5 && uUseRefl > 0.5 && vReflPos.w > 0.05) {
        vec2 rUv = (vReflPos.xy / vReflPos.w) * 0.5 + 0.5;
        vec3 mir = pow(max(texture2D(uReflTex, clamp(rUv + N.xz * (0.055 / (1.0 + dist * 0.01)), vec2(0.003), vec2(0.997))).rgb, 0.0), vec3(0.4545)) * 1.06;
        float eM = smoothstep(0.0, 0.05, rUv.x) * smoothstep(1.0, 0.95, rUv.x) * smoothstep(0.0, 0.05, rUv.y) * smoothstep(1.0, 0.95, rUv.y);
        skyR = mix(skyR, mir, eM * 0.95); rB = clamp(max(fresnel * 1.1, 0.26), 0.22, 0.96);
      }
      col = mix(body, skyR, rB);
      float ndh = max(dot(N, normalize(L + V)), 0.0);
      col += vec3(1.0, 0.95, 0.82) * (pow(ndh, uTier > 1.5 ? 720.0 : 280.0) * (uTier > 1.5 ? 6.8 : 2.8) + pow(ndh, 90.0) * (uTier > 1.5 ? 0.72 : 0.35));
      col = mix(col, vec3(0.91, 0.96, 0.99), clamp((smoothstep(0.32, 0.64, vWaveH) * (uTier > 1.5 ? 0.56 : 0.38) + physCrest * 0.72) * distFade, 0.0, 0.78));
    }
    float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
    if (uHdrLinear > 0.5) col = pow(max(min(col, vec3(1.0)), 0.0), vec3(2.2)) + max(col - vec3(1.0), vec3(0.0)) * 0.82;
    gl_FragColor = vec4(col, uTier < 0.5 ? 0.96 : mix(0.80, 0.98, clamp(fresnel + fogAmt, 0.0, 1.0)));
  } else {
    float upDot = max(dot(V, vec3(0.0, -1.0, 0.0)), 0.0);
    vec3 uw = mix(vec3(0.012, 0.12, 0.19), vec3(0.72, 0.92, 0.99), smoothstep(0.46, 0.80, upDot + N.x * 0.22) * 0.82);
    uw = mix(uw, uFogColor, clamp(1.0 - exp(-pow(dist * uFogDensity * 1.25, 2.0)), 0.0, 1.0));
    if (uHdrLinear > 0.5) uw = pow(max(uw, 0.0), vec3(2.2));
    gl_FragColor = vec4(uw, 0.92);
  }
}`;
