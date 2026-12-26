import * as THREE from 'three';
import { SKY_VERT, SKY_FRAG, OCEAN_VERT, OCEAN_FRAG } from '../graphics/oceanShader.ts';
import { getWaveHeight as gerstnerWaveHeight, HORIZON_FOG_HEX } from '../graphics/oceanMath.ts';
import { getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { attachUnderwaterCaustics } from './hullCaustics.js';

export const SUN_DIRECTION = new THREE.Vector3(0.42, 0.56, -0.71).normalize();
const OCEAN_SIZE = 2200;
const SEABED_Y = -76;

/** Shared Gerstner wave height matching oceanShader.ts. */
export function getWaveHeight(x, z, t, tier = 2) {
  return gerstnerWaveHeight(x, z, t, tier);
}

/**
 * Builds seamless sky dome (always inside camera.far, renderOrder=-100),
 * 3-tier Gerstner ocean mesh, caustics-lit seabed boulders, and buoys.
 */
export function createOceanSystem(scene, seabedTexture, initialQuality = 'low', waterNormalMap = null) {
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const neutralTex = track(new THREE.DataTexture(new Uint8Array([128, 0, 128, 255]), 1, 1));
  neutralTex.needsUpdate = true;

  const isDetailed = (q) => q !== 'low';
  const initPreset = getGraphicsPreset(initialQuality);
  const skyHorizon = new THREE.Color(HORIZON_FOG_HEX);

  const skyMat = track(new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() },
      uHorizonColor: { value: skyHorizon.clone() },
      uTime: { value: 0 },
      uSubmerge: { value: 0 },
      uQuality: { value: initPreset.oceanTier },
      uHdrLinear: { value: 0.0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  }));
  // Radius 950 fits cleanly inside camera.far on all presets (min far=1450) — zero far-plane clipping
  const skyDome = new THREE.Mesh(track(new THREE.SphereGeometry(950, 32, 20)), skyMat);
  skyDome.renderOrder = -100;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  const oceanMat = track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uQuality: { value: initPreset.oceanTier },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uFogColor: { value: skyHorizon.clone() },
      uFogNear: { value: initPreset.fogNear },
      uFogFar: { value: initPreset.fogFar },
      uNormalMap: { value: waterNormalMap || neutralTex },
      uRippleTex: { value: neutralTex },
      uRippleCenter: { value: new THREE.Vector2() },
      uRippleSpan: { value: 128.0 },
      uUseRipple: { value: 0.0 },
      uReflTex: { value: neutralTex },
      uReflMatrix: { value: new THREE.Matrix4() },
      uUseRefl: { value: 0.0 },
      uHdrLinear: { value: 0.0 },
    },
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    fog: false,
  }));

  let currentSegs = initPreset.oceanSegs;
  const makeOceanGeo = (segs) => {
    const geo = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    return geo;
  };
  const oceanMesh = new THREE.Mesh(makeOceanGeo(currentSegs), oceanMat);
  oceanMesh.renderOrder = 2;
  scene.add(oceanMesh);

  const seabedGeo = track(new THREE.PlaneGeometry(1500, 1500, 1, 1));
  seabedGeo.rotateX(-Math.PI / 2);
  const seabedMat = track(attachUnderwaterCaustics(new THREE.MeshStandardMaterial({
    map: seabedTexture, color: 0x165266, roughness: 0.92, metalness: 0.05,
  })));
  const seabed = new THREE.Mesh(seabedGeo, seabedMat);
  seabed.position.y = SEABED_Y;
  scene.add(seabed);

  const rockGeo = track(new THREE.DodecahedronGeometry(6.5, 1));
  const rockMat = track(attachUnderwaterCaustics(new THREE.MeshStandardMaterial({
    color: 0x173e4c, roughness: 0.92, metalness: 0.08,
  })));
  const ROCK_COUNT = 44;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
  const dummy = new THREE.Object3D();
  const rCol = new THREE.Color();
  const rockCoords = [];
  for (let i = 0; i < ROCK_COUNT; i++) {
    const ang = (i / ROCK_COUNT) * Math.PI * 2 + (i % 5) * 0.37;
    const rad = 45 + ((i * 73) % 340);
    const sx = 0.8 + ((i * 29) % 100) / 55;
    const sy = 0.45 + ((i * 41) % 100) / 85;
    const sz = 0.8 + ((i * 53) % 100) / 55;
    const rx = Math.cos(ang) * rad, rz = Math.sin(ang) * rad - 80;
    rockCoords.push([rx, rz]);
    dummy.position.set(rx, SEABED_Y + sy * 2.1, rz);
    dummy.rotation.set(0.1 * i, ang, 0.05 * i);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    rCol.setHSL(0.54, 0.42, 0.14 + (i % 4) * 0.025);
    rocks.setColorAt(i, rCol);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);

  const bHullMat = track(new THREE.MeshStandardMaterial({ color: 0xe86a24, roughness: 0.42, metalness: 0.18 }));
  const bStripeMat = track(new THREE.MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.38, metalness: 0.12 }));
  const bDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x24323f, roughness: 0.5, metalness: 0.55 }));
  const bBeaconMat = track(new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  const bBaseGeo = track(new THREE.CylinderGeometry(1.15, 1.35, 2.4, 14));
  const bBandGeo = track(new THREE.CylinderGeometry(1.18, 1.18, 0.55, 14));
  const bTowerGeo = track(new THREE.CylinderGeometry(0.18, 0.72, 2.8, 8));
  const bBeaconGeo = track(new THREE.SphereGeometry(0.32, 10, 8));

  const buoyCoords = [[-46, -82], [54, -95], [-86, -210], [92, -230], [-130, 58], [118, 65]];
  const buoys = buoyCoords.map(([bx, bz], i) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(bBaseGeo, bHullMat); base.position.y = 0.4;
    const band = new THREE.Mesh(bBandGeo, bStripeMat); band.position.y = 0.85;
    const tower = new THREE.Mesh(bTowerGeo, bDarkMat); tower.position.y = 2.6;
    const beacon = new THREE.Mesh(bBeaconGeo, bBeaconMat); beacon.position.y = 4.15;
    g.add(base, band, tower, beacon);
    g.position.set(bx, 0, bz);
    scene.add(g);
    return { mesh: g, x: bx, z: bz, phase: i * 1.1 };
  });

  function setQuality(quality) {
    const preset = getGraphicsPreset(quality);
    const det = isDetailed(quality);
    const targetSegs = preset.oceanSegs;
    oceanMat.uniforms.uQuality.value = preset.oceanTier;
    oceanMat.uniforms.uFogNear.value = preset.fogNear;
    oceanMat.uniforms.uFogFar.value = preset.fogFar;
    skyMat.uniforms.uQuality.value = preset.oceanTier;
    rocks.visible = det;
    if (targetSegs !== currentSegs) {
      currentSegs = targetSegs;
      oceanMesh.geometry.dispose();
      oceanMesh.geometry = makeOceanGeo(currentSegs);
    }
  }

  function setWaterExtras(opts) {
    oceanMat.uniforms.uUseRipple.value = opts.useRipple ? 1.0 : 0.0;
    if (opts.rippleTex) oceanMat.uniforms.uRippleTex.value = opts.rippleTex;
    if (opts.rippleCenter) oceanMat.uniforms.uRippleCenter.value.copy(opts.rippleCenter);
    if (opts.rippleSpan) oceanMat.uniforms.uRippleSpan.value = opts.rippleSpan;
    oceanMat.uniforms.uUseRefl.value = opts.useRefl ? 1.0 : 0.0;
    if (opts.reflTex) oceanMat.uniforms.uReflTex.value = opts.reflTex;
    if (opts.reflMatrix) oceanMat.uniforms.uReflMatrix.value.copy(opts.reflMatrix);
    if (typeof opts.hdrLinear === 'boolean') {
      const v = opts.hdrLinear ? 1.0 : 0.0;
      oceanMat.uniforms.uHdrLinear.value = v;
      skyMat.uniforms.uHdrLinear.value = v;
    }
  }

  function update(time, focusPos, fogColor, fogNearOrDensity, submergeFactor, camPos = focusPos, fogFar = 1000) {
    const cell = OCEAN_SIZE / currentSegs;
    oceanMesh.position.set(Math.round(focusPos.x / cell) * cell, 0, Math.round(focusPos.z / cell) * cell);
    skyDome.position.copy(camPos);
    seabed.position.set(Math.round(focusPos.x / 50) * 50, SEABED_Y, Math.round(focusPos.z / 50) * 50);

    oceanMat.uniforms.uTime.value = time;
    oceanMat.uniforms.uFogColor.value.copy(fogColor);
    oceanMat.uniforms.uFogNear.value = fogNearOrDensity;
    oceanMat.uniforms.uFogFar.value = fogFar;
    skyMat.uniforms.uHorizonColor.value.copy(fogColor);
    skyMat.uniforms.uTime.value = time;
    skyMat.uniforms.uSubmerge.value = submergeFactor;

    const qTier = oceanMat.uniforms.uQuality.value;
    for (let i = 0; i < buoys.length; i++) {
      const b = buoys[i];
      b.mesh.position.y = getWaveHeight(b.x, b.z, time, qTier) - 0.15;
      b.mesh.rotation.set(Math.cos(time * 1.15 + b.phase) * 0.06, 0, Math.sin(time * 1.4 + b.phase) * 0.08);
    }
  }

  function dispose() {
    scene.remove(skyDome, oceanMesh, seabed, rocks);
    for (const b of buoys) scene.remove(b.mesh);
    oceanMesh.geometry.dispose();
    for (const d of disposables) d.dispose();
  }

  return { oceanMesh, update, setQuality, setWaterExtras, dispose, SEABED_Y, obstacles: { buoys: buoyCoords, rocks: rockCoords } };
}
