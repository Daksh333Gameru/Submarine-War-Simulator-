import * as THREE from 'three';
import {
  OCEAN_COLORS,
  OCEAN_SIZE,
  SUN_DIRECTION,
  colorToSrgbVec3,
  hexToSrgbVec3,
} from '../graphics/oceanConfig.ts';
import { getWaveHeight as gerstnerWaveHeight } from '../graphics/oceanMath.ts';
import { OCEAN_VERT, OCEAN_FRAG } from '../graphics/oceanShader.ts';
import { createSkySystem } from '../graphics/skySystem.ts';
import { getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { attachUnderwaterCaustics } from './hullCaustics.js';

export { SUN_DIRECTION };
const SEABED_Y = -76;

/** Shared Gerstner wave height matching oceanShader.ts. */
export function getWaveHeight(x, z, t, tier = 2) {
  return gerstnerWaveHeight(x, z, t, tier);
}

/**
 * Unified 3-tier ocean + sky system:
 * - Large 3200x3200 ocean plane (56 / 96 / 140 segs) snapping to camera grid XZ
 * - Seamless sky dome following camera (radius = camera.far * 0.85, fog: false)
 * - ZERO planar reflection RenderTarget camera
 * - Caustics-lit seabed rocks and floating buoys
 */
export function createOceanSystem(scene, seabedTexture, initialQuality = 'low', waterNormalMap = null, waterBubbleMap = null) {
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const neutralTex = track(new THREE.DataTexture(new Uint8Array([128, 0, 128, 255]), 1, 1));
  neutralTex.needsUpdate = true;

  const isDetailed = (q) => q !== 'low';
  const initPreset = getGraphicsPreset(initialQuality);
  const sky = createSkySystem(scene, initialQuality, initPreset.cameraFar);
  const fogSrgb = hexToSrgbVec3(OCEAN_COLORS.skyHorizon, new THREE.Vector3());

  const oceanMat = track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uQuality: { value: initPreset.oceanTier },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uFogColorSrgb: { value: fogSrgb.clone() },
      uFogNear: { value: initPreset.fogNear },
      uFogFar: { value: initPreset.fogFar },
      uNormalMap: { value: waterNormalMap || neutralTex },
      uBubbleTex: { value: waterBubbleMap || neutralTex },
      uRippleTex: { value: neutralTex },
      uRippleCenter: { value: new THREE.Vector2() },
      uRippleSpan: { value: 128.0 },
      uUseRipple: { value: 0.0 },
      uHdrLinear: { value: 0.0 },
      uSunVis: { value: 1.0 },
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
  oceanMesh.frustumCulled = false;
  scene.add(oceanMesh);

  const seabedGeo = track(new THREE.PlaneGeometry(1800, 1800, 1, 1));
  seabedGeo.rotateX(-Math.PI / 2);
  const seabedMat = track(attachUnderwaterCaustics(new THREE.MeshStandardMaterial({
    map: seabedTexture, color: 0x12485c, roughness: 0.92, metalness: 0.05,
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
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad - 80;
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

  const bHullMat = track(new THREE.MeshStandardMaterial({ color: 0x323d47, roughness: 0.68, metalness: 0.56 }));
  const bStripeMat = track(new THREE.MeshStandardMaterial({ color: 0x4c5864, roughness: 0.62, metalness: 0.48 }));
  const bDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e252c, roughness: 0.58, metalness: 0.68 }));
  const bBeaconMat = track(new THREE.MeshBasicMaterial({ color: 0xb48a3e }));
  const bBaseGeo = track(new THREE.SphereGeometry(1.18, 12, 10));
  const bBandGeo = track(new THREE.TorusGeometry(1.18, 0.08, 6, 14));
  const bHornGeo = track(new THREE.CylinderGeometry(0.06, 0.11, 0.52, 6));
  const bTowerGeo = track(new THREE.CylinderGeometry(0.14, 0.24, 1.35, 8));
  const bBeaconGeo = track(new THREE.SphereGeometry(0.16, 8, 8));

  const buoyCoords = [[-46, -82], [54, -95], [-86, -210], [92, -230], [-130, 58], [118, 65]];
  const buoys = buoyCoords.map(([bx, bz], i) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(bBaseGeo, bHullMat); base.position.y = 0.25;
    const band = new THREE.Mesh(bBandGeo, bStripeMat); band.rotation.x = Math.PI / 2; band.position.y = 0.25;
    for (let h = 0; h < 6; h++) {
      const a = (h / 6) * Math.PI * 2;
      const horn = new THREE.Mesh(bHornGeo, bDarkMat);
      horn.position.set(Math.cos(a) * 1.05, 0.72, Math.sin(a) * 1.05);
      horn.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75);
      g.add(horn);
    }
    const tower = new THREE.Mesh(bTowerGeo, bDarkMat); tower.position.y = 1.65;
    const beacon = new THREE.Mesh(bBeaconGeo, bBeaconMat); beacon.position.y = 2.42;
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
    sky.setQuality(preset.tier, preset.cameraFar);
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
    if (typeof opts.hdrLinear === 'boolean') {
      oceanMat.uniforms.uHdrLinear.value = opts.hdrLinear ? 1.0 : 0.0;
      sky.setHdrLinear(opts.hdrLinear);
    }
  }

  function update(time, focusPos, fogColor, fogNear, submergeFactor, camPos = focusPos, fogFar = 1200, camFar = 2200, forceUw = false, subDepth = 0) {
    const step = OCEAN_SIZE / currentSegs;
    // Snap ocean plane to camera XZ grid every frame (world-space UVs make snapping invisible)
    oceanMesh.position.set(Math.floor(camPos.x / step) * step, 0, Math.floor(camPos.z / step) * step);
    seabed.position.set(Math.floor(camPos.x / 50) * 50, SEABED_Y, Math.floor(camPos.z / 50) * 50);

    sky.update(time, camPos, camFar, forceUw, submergeFactor, subDepth);
    oceanMat.uniforms.uSunVis.value = (forceUw || camPos.y < 0.0 || subDepth > 2.0) ? 0.0 : 1.0;

    oceanMat.uniforms.uTime.value = time;
    colorToSrgbVec3(fogColor, oceanMat.uniforms.uFogColorSrgb.value);
    oceanMat.uniforms.uFogNear.value = fogNear;
    oceanMat.uniforms.uFogFar.value = fogFar;

    const qTier = oceanMat.uniforms.uQuality.value;
    for (let i = 0; i < buoys.length; i++) {
      const b = buoys[i];
      b.mesh.position.y = getWaveHeight(b.x, b.z, time, qTier) - 0.15;
      b.mesh.rotation.set(Math.cos(time * 1.15 + b.phase) * 0.06, 0, Math.sin(time * 1.4 + b.phase) * 0.08);
    }
  }

  function dispose() {
    sky.dispose();
    scene.remove(oceanMesh, seabed, rocks);
    for (const b of buoys) scene.remove(b.mesh);
    oceanMesh.geometry.dispose();
    for (const d of disposables) d.dispose();
  }

  return { oceanMesh, update, setQuality, setWaterExtras, dispose, SEABED_Y, obstacles: { buoys: buoyCoords, rocks: rockCoords } };
}
