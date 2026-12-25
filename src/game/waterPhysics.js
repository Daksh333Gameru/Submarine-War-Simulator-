import * as THREE from 'three';

const SIM_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Universal mobile+PC 8-bit safe 2D wave equation solver:
// R = physical expanding 3D wave displacement (0.5 = flat calm)
// G = gentle persistent wake turbulence mask
const SIM_FRAG = `
uniform sampler2D tCurr;
uniform sampler2D tPrev;
uniform vec2 uTexel;
uniform vec2 uShift;
uniform float uDamping;
uniform vec4 uDrops[5]; // xy = uv, z = radius, w = signed impulse
varying vec2 vUv;

float readH(sampler2D tex, vec2 uv) {
  if (uv.x < 0.005 || uv.x > 0.995 || uv.y < 0.005 || uv.y > 0.995) return 0.0;
  return (texture2D(tex, uv).r - 0.5) * 2.0;
}

void main() {
  vec2 suv = vUv + uShift;
  float edge = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x)
             * smoothstep(0.0, 0.09, vUv.y) * smoothstep(1.0, 0.91, vUv.y);

  float hL = readH(tCurr, suv - vec2(uTexel.x, 0.0));
  float hR = readH(tCurr, suv + vec2(uTexel.x, 0.0));
  float hD = readH(tCurr, suv - vec2(0.0, uTexel.y));
  float hU = readH(tCurr, suv + vec2(0.0, uTexel.y));
  float hPrev = readH(tPrev, suv);

  float nextH = ((hL + hR + hD + hU) * 0.5 - hPrev) * uDamping * edge;
  for (int i = 0; i < 5; i++) {
    vec4 d = uDrops[i];
    if (abs(d.w) > 0.0001) {
      float dist = length(vUv - d.xy);
      float m = smoothstep(d.z, 0.0, dist);
      nextH += m * m * d.w;
    }
  }
  nextH = clamp(nextH, -0.96, 0.96);
  gl_FragColor = vec4(nextH * 0.5 + 0.5, 0.0, 0.5, 1.0);
}`;

const SPAN = 144.0;

/**
 * Rock-solid universal GPU 2D wave-equation physics simulator (128px High,
 * 256px Ultra, off on Low) using UnsignedByteType so LinearFilter works in
 * both vertex & fragment shaders on every Android, iOS, and desktop GPU.
 * Generates genuine 3D expanding bow crests, V-shoulder wakes, breach rings,
 * and explosive blast shockwaves that physically bend water & reflections.
 */
export function createWaterPhysics(renderer, initialQuality = 'high') {
  let quality = initialQuality;
  let simRes = initialQuality === 'ultra' ? 256 : 128;
  let targets = [];

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const drops = Array.from({ length: 5 }, () => new THREE.Vector4());
  const simMat = new THREE.ShaderMaterial({
    uniforms: {
      tCurr: { value: null }, tPrev: { value: null },
      uTexel: { value: new THREE.Vector2(1 / simRes, 1 / simRes) },
      uShift: { value: new THREE.Vector2(0, 0) },
      uDamping: { value: 0.985 },
      uDrops: { value: drops },
    },
    vertexShader: SIM_VERT, fragmentShader: SIM_FRAG,
    depthTest: false, depthWrite: false,
  });
  simScene.add(new THREE.Mesh(quadGeo, simMat));

  function buildTargets(res) {
    for (const rt of targets) rt.dispose();
    const opts = {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false, stencilBuffer: false,
    };
    targets = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(res, res, opts));
    const prevClear = new THREE.Color(); renderer.getClearColor(prevClear);
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(new THREE.Color().setRGB(0.5, 0.0, 0.5, THREE.LinearSRGBColorSpace), 1);
    for (const rt of targets) { renderer.setRenderTarget(rt); renderer.clear(true, false, false); }
    renderer.setRenderTarget(null); renderer.setClearColor(prevClear, prevAlpha);
    simMat.uniforms.uTexel.value.set(1 / res, 1 / res);
  }
  buildTargets(simRes);

  const center = new THREE.Vector2(0, 0);
  const pendingSplashes = [];
  let idxPrev = 0, idxCurr = 1, idxNext = 2;
  let stepAccum = 0, prevDepth = 0, initialized = false;

  function addSplash(worldX, worldZ, radiusMeters = 8.5, strength = 0.82) {
    if (quality === 'low') return;
    pendingSplashes.push({
      x: worldX, z: worldZ, r: radiusMeters / SPAN, s: THREE.MathUtils.clamp(strength, -0.95, 0.95),
    });
    if (pendingSplashes.length > 6) pendingSplashes.shift();
  }

  function setQuality(nextQuality) {
    quality = nextQuality;
    const nextRes = quality === 'ultra' ? 256 : 128;
    if (quality !== 'low' && nextRes !== simRes) {
      simRes = nextRes; buildTargets(simRes);
      idxPrev = 0; idxCurr = 1; idxNext = 2;
    }
  }

  function stepOnce(shiftX, shiftZ, dropList) {
    for (let i = 0; i < 5; i++) {
      const d = dropList[i];
      if (d) drops[i].set(d.u, d.v, d.r, d.s); else drops[i].set(0, 0, 0, 0);
    }
    simMat.uniforms.tPrev.value = targets[idxPrev].texture;
    simMat.uniforms.tCurr.value = targets[idxCurr].texture;
    simMat.uniforms.uShift.value.set(shiftX, shiftZ);

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(targets[idxNext]);
    renderer.render(simScene, simCam);
    renderer.setRenderTarget(prevTarget);

    const tmp = idxPrev; idxPrev = idxCurr; idxCurr = idxNext; idxNext = tmp;
  }

  function update(dt, subState) {
    if (quality === 'low') return;
    const sp = subState.position;
    if (!initialized) { center.set(sp.x, sp.z); prevDepth = subState.depth; initialized = true; }

    stepAccum += dt;
    const stepDt = 1 / 50;
    if (stepAccum < stepDt) return;
    stepAccum = Math.min(stepAccum - stepDt, stepDt);

    const dx = sp.x - center.x, dz = sp.z - center.z;
    center.set(sp.x, sp.z);

    const dropList = [];
    const surf = THREE.MathUtils.clamp(1 - subState.depth / 5.2, 0, 1);
    const spd = Math.abs(subState.speed);
    const sinH = Math.sin(subState.heading), cosH = Math.cos(subState.heading);
    const fwdX = -sinH, fwdZ = -cosH, sideX = cosH, sideZ = -sinH;

    if (surf > 0.04 && spd > 0.25) {
      const spdN = THREE.MathUtils.clamp(spd / 11.5, 0, 1);
      const amp = (0.18 + spdN * 0.52) * surf;
      const bowX = fwdX * 20.5, bowZ = fwdZ * 20.5;
      const midX = fwdX * 4.0, midZ = fwdZ * 4.0;
      const sternX = -fwdX * 23.0, sternZ = -fwdZ * 23.0;
      dropList.push({ u: 0.5 + bowX / SPAN, v: 0.5 + bowZ / SPAN, r: 0.04, s: amp });
      dropList.push({ u: 0.5 + (midX + sideX * 3.8) / SPAN, v: 0.5 + (midZ + sideZ * 3.8) / SPAN, r: 0.035, s: amp * 0.55 });
      dropList.push({ u: 0.5 + (midX - sideX * 3.8) / SPAN, v: 0.5 + (midZ - sideZ * 3.8) / SPAN, r: 0.035, s: amp * 0.55 });
      dropList.push({ u: 0.5 + sternX / SPAN, v: 0.5 + sternZ / SPAN, r: 0.046, s: -amp * 0.72 });
    }

    const depthDelta = subState.depth - prevDepth;
    prevDepth = subState.depth;
    if (subState.depth < 5.0 && Math.abs(depthDelta) > 0.03) {
      dropList.push({ u: 0.5, v: 0.5, r: 0.072, s: THREE.MathUtils.clamp(-depthDelta * 3.0, -0.72, 0.72) });
    }

    while (dropList.length < 5 && pendingSplashes.length > 0) {
      const p = pendingSplashes.shift();
      const u = 0.5 + (p.x - center.x) / SPAN, v = 0.5 + (p.z - center.z) / SPAN;
      if (u > 0.04 && u < 0.96 && v > 0.04 && v < 0.96) dropList.push({ u, v, r: p.r, s: p.s });
    }

    stepOnce(dx / SPAN, dz / SPAN, dropList);
  }

  function dispose() {
    for (const rt of targets) rt.dispose();
    quadGeo.dispose(); simMat.dispose();
  }

  return { update, setQuality, addSplash, getTexture: () => targets[idxCurr].texture, getCenter: () => center, SPAN, dispose };
}
