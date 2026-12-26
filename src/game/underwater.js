import * as THREE from 'three';
import { getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { HORIZON_FOG_HEX, UNDERWATER_FOG_HEX, UNDERWATER_FOG_NEAR, UNDERWATER_FOG_FAR } from '../graphics/oceanConfig.ts';

const SURFACE_FOG_COLOR = new THREE.Color(HORIZON_FOG_HEX);
const SHALLOW_UW_COLOR = new THREE.Color(UNDERWATER_FOG_HEX);
const DEEP_UW_COLOR = new THREE.Color(0x031f33);
const SUN_SURFACE_COLOR = new THREE.Color(0xfff5d6);
const SUN_UW_COLOR = new THREE.Color(0x52c7dc);
const HEMI_SKY_SURFACE = new THREE.Color(0x88c9f2);
const HEMI_SKY_UW = new THREE.Color(0x1e8ba3);
const HEMI_GND_SURFACE = new THREE.Color(0x164a61);
const HEMI_GND_UW = new THREE.Color(0x031824);

const _fogCol = new THREE.Color();
const _uwTarget = new THREE.Color();
const _propWorld = new THREE.Vector3();

const BEAM_VERT = `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const BEAM_FRAG = `
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDir;
void main() {
  float edge = pow(abs(dot(vNormalV, vViewDir)), 1.65);
  float vertical = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  float shimmer = 0.8 + 0.2 * sin(vUv.x * 18.0 + uTime * 1.4);
  float alpha = edge * vertical * shimmer * uOpacity;
  gl_FragColor = vec4(0.46, 0.90, 0.96, alpha);
}`;

/**
 * Manages seamless surface-to-underwater teal fog, sunbeams, ocean motes,
 * and trailing propeller cavitation bubbles.
 */
export function createUnderwaterSystem(scene, particleTex, lights, initialQuality = 'high') {
  // 1. Volumetric descending sunbeam shafts
  const beamGroup = new THREE.Group();
  const beamMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const beamGeo = new THREE.CylinderGeometry(1.6, 10.5, 72, 12, 1, true);
  const beamSeeds = [];
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.22;
    const dist = 14 + (i % 5) * 16;
    const mesh = new THREE.Mesh(beamGeo, beamMat);
    mesh.position.set(Math.cos(angle) * dist, -34, Math.sin(angle) * dist);
    mesh.rotation.set(0.26, 0, -0.2);
    beamGroup.add(mesh);
    beamSeeds.push({ mesh, bx: Math.cos(angle) * dist, bz: Math.sin(angle) * dist, p: i * 0.72 });
  }
  beamGroup.visible = false;
  scene.add(beamGroup);

  // 2. Suspended underwater marine motes (toroidal wrap around camera)
  const MAX_MOTES = 420;
  const MOTE_SPAN = 90;
  const motePos = new Float32Array(MAX_MOTES * 3);
  for (let i = 0; i < MAX_MOTES; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * MOTE_SPAN;
    motePos[i * 3 + 1] = -Math.random() * 55;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * MOTE_SPAN;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: particleTex, color: 0xbaf6ff, size: 0.44,
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  scene.add(motes);

  // 3. Propeller cavitation bubble pool
  const MAX_BUBBLES = 220;
  const bubblePos = new Float32Array(MAX_BUBBLES * 3);
  const bubbleVel = new Float32Array(MAX_BUBBLES * 3);
  const bubbleLife = new Float32Array(MAX_BUBBLES);
  for (let i = 0; i < MAX_BUBBLES; i++) {
    bubblePos[i * 3 + 1] = -9999;
    bubbleLife[i] = 0;
  }
  const bubbleGeo = new THREE.BufferGeometry();
  bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePos, 3));
  const bubbleMat = new THREE.PointsMaterial({
    map: particleTex, color: 0xe6fbff, size: 0.74,
    transparent: true, opacity: 0.78, depthWrite: false,
  });
  const bubbles = new THREE.Points(bubbleGeo, bubbleMat);
  bubbles.frustumCulled = false;
  scene.add(bubbles);

  let activeMotes = Math.round(MAX_MOTES * getGraphicsPreset(initialQuality).particleBudget);
  let activeBubbles = Math.round(MAX_BUBBLES * getGraphicsPreset(initialQuality).particleBudget);
  let bubbleCursor = 0, emitCarry = 0;
  let highQuality = initialQuality !== 'low';
  let surfaceFogNear = getGraphicsPreset(initialQuality).fogNear;
  let surfaceFogFar = getGraphicsPreset(initialQuality).fogFar;
  let surfaceFogDensity = getGraphicsPreset(initialQuality).fogDensity;

  moteGeo.setDrawRange(0, activeMotes);
  bubbleGeo.setDrawRange(0, activeBubbles);

  function setQuality(quality) {
    const preset = getGraphicsPreset(quality);
    highQuality = quality !== 'low';
    surfaceFogNear = preset.fogNear;
    surfaceFogFar = preset.fogFar;
    surfaceFogDensity = preset.fogDensity;
    activeMotes = Math.max(24, Math.round(MAX_MOTES * preset.particleBudget));
    activeBubbles = Math.max(24, Math.round(MAX_BUBBLES * preset.particleBudget));
    bubbleCursor %= activeBubbles;
    moteGeo.setDrawRange(0, activeMotes);
    bubbleGeo.setDrawRange(0, activeBubbles);
    for (let i = 0; i < beamSeeds.length; i++) beamSeeds[i].mesh.visible = highQuality || i < 8;
  }
  setQuality(initialQuality);

  function update(dt, time, camera, waterHeightAtCam, subState, propOriginObj) {
    const camSubDepth = waterHeightAtCam - camera.position.y;
    const submerge = THREE.MathUtils.clamp(camSubDepth / 2.2, 0, 1);
    const depthRatio = THREE.MathUtils.clamp(Math.max(0, camSubDepth) / 55, 0, 1);

    // Blend fog & lighting seamlessly between clear ocean-horizon blue and deep pelagic teal
    _uwTarget.copy(SHALLOW_UW_COLOR).lerp(DEEP_UW_COLOR, depthRatio);
    _fogCol.copy(SURFACE_FOG_COLOR).lerp(_uwTarget, submerge);
    const fogNear = THREE.MathUtils.lerp(surfaceFogNear, UNDERWATER_FOG_NEAR, submerge);
    const fogFar = THREE.MathUtils.lerp(surfaceFogFar, UNDERWATER_FOG_FAR, submerge);
    const fogDensity = THREE.MathUtils.lerp(surfaceFogDensity, 0.0085 + depthRatio * 0.006, submerge);

    scene.fog.color.copy(_fogCol);
    if (scene.fog.isFog) { scene.fog.near = fogNear; scene.fog.far = fogFar; }
    else scene.fog.density = fogDensity;
    scene.background.copy(_fogCol);

    lights.sun.color.copy(SUN_SURFACE_COLOR).lerp(SUN_UW_COLOR, submerge);
    lights.sun.intensity = THREE.MathUtils.lerp(2.45, 1.65 * (1 - depthRatio * 0.35), submerge);
    lights.hemi.color.copy(HEMI_SKY_SURFACE).lerp(HEMI_SKY_UW, submerge);
    lights.hemi.groundColor.copy(HEMI_GND_SURFACE).lerp(HEMI_GND_UW, submerge);
    lights.hemi.intensity = THREE.MathUtils.lerp(1.18, 1.12 * (1 - depthRatio * 0.28), submerge);
    if (lights.fill) lights.fill.intensity = THREE.MathUtils.lerp(0.45, 0.95 * (1 - depthRatio * 0.3), submerge);

    // Sunbeams visibility & gentle drift
    const beamAlpha = submerge * (1 - depthRatio * 0.72) * (highQuality ? 0.16 : 0.09);
    beamGroup.visible = beamAlpha > 0.004;
    if (beamGroup.visible) {
      beamGroup.position.set(subState.position.x, 0, subState.position.z);
      beamMat.uniforms.uTime.value = time;
      beamMat.uniforms.uOpacity.value = beamAlpha;
      for (let i = 0; i < beamSeeds.length; i++) {
        const s = beamSeeds[i];
        s.mesh.position.x = s.bx + Math.sin(time * 0.35 + s.p) * 3.2;
        s.mesh.position.z = s.bz + Math.cos(time * 0.3 + s.p) * 3.2;
      }
    }

    // Wrap underwater motes around camera when submerged
    moteMat.opacity = submerge * 0.52;
    motes.visible = submerge > 0.02;
    if (motes.visible) {
      const half = MOTE_SPAN * 0.5;
      const cx = camera.position.x;
      const cy = Math.min(-6, camera.position.y);
      const cz = camera.position.z;
      for (let i = 0; i < activeMotes; i++) {
        const idx = i * 3;
        motePos[idx + 1] += 0.18 * dt;
        let dx = motePos[idx] - cx;
        let dy = motePos[idx + 1] - cy;
        let dz = motePos[idx + 2] - cz;
        if (dx > half) motePos[idx] -= MOTE_SPAN;
        else if (dx < -half) motePos[idx] += MOTE_SPAN;
        if (dy > 26) motePos[idx + 1] -= 52;
        else if (dy < -26) motePos[idx + 1] += 52;
        if (dz > half) motePos[idx + 2] -= MOTE_SPAN;
        else if (dz < -half) motePos[idx + 2] += MOTE_SPAN;
        if (motePos[idx + 1] > -0.4) motePos[idx + 1] = -28;
      }
      moteGeo.attributes.position.needsUpdate = true;
    }

    // Emit and update cavitation bubbles behind spinning propeller
    const rpmAbs = Math.abs(subState.propRpm);
    if (rpmAbs > 0.12 && propOriginObj) {
      propOriginObj.getWorldPosition(_propWorld);
      const rate = rpmAbs * (highQuality ? 48 : 22);
      emitCarry += rate * dt;
      while (emitCarry >= 1) {
        emitCarry -= 1;
        const idx = bubbleCursor * 3;
        bubblePos[idx] = _propWorld.x + (Math.random() - 0.5) * 1.1;
        bubblePos[idx + 1] = Math.min(-0.15, _propWorld.y + (Math.random() - 0.5) * 1.1);
        bubblePos[idx + 2] = _propWorld.z + (Math.random() - 0.5) * 1.1;
        bubbleVel[idx] = (Math.random() - 0.5) * 0.9;
        bubbleVel[idx + 1] = 0.55 + Math.random() * 0.65;
        bubbleVel[idx + 2] = (Math.random() - 0.5) * 0.9;
        bubbleLife[bubbleCursor] = 1.6 + Math.random() * 1.4;
        bubbleCursor = (bubbleCursor + 1) % activeBubbles;
      }
    }

    for (let i = 0; i < activeBubbles; i++) {
      if (bubbleLife[i] <= 0) continue;
      bubbleLife[i] -= dt;
      const idx = i * 3;
      if (bubbleLife[i] <= 0 || bubblePos[idx + 1] > 0.15) {
        bubbleLife[i] = 0;
        bubblePos[idx + 1] = -9999;
      } else {
        bubblePos[idx] += bubbleVel[idx] * dt;
        bubblePos[idx + 1] += bubbleVel[idx + 1] * dt;
        bubblePos[idx + 2] += bubbleVel[idx + 2] * dt;
      }
    }
    bubbleGeo.attributes.position.needsUpdate = true;

    return { fogColor: _fogCol, fogDensity, fogNear, fogFar, submerge };
  }

  function dispose() {
    beamGeo.dispose(); beamMat.dispose(); moteGeo.dispose();
    moteMat.dispose(); bubbleGeo.dispose(); bubbleMat.dispose();
  }
  return { update, setQuality, dispose };
}
