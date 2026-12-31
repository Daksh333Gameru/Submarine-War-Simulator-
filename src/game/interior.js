import * as THREE from 'three';
import { createInteriorEnvTexture, createInteriorLightCones } from './interiorEnv.js';
import { createInteriorTextures } from './interiorTextures.js';
import { buildInteriorModel } from './interiorModel.js';
import { resolveInteriorMove } from './interiorCollision.js';
import { applyMaterialQuality, applyShadowPreset, getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { getMouseSensitivity } from '../input/inputMode.ts';

const EYE_HEIGHT = 1.66, WALK_SPEED = 3.45;
const HELM_CAM = { x: 1.56, y: 1.54, z: -3.48, yaw: 0, pitch: -0.25 };
const HELM_EXIT = { x: 1.18, z: -3.05, yaw: -0.18, pitch: -0.05 };
const SCOPE_EXIT = { x: 0, z: -0.15, yaw: 0, pitch: -0.04 };

/**
 * Isolated photorealistic walkable 3D submarine interior scene with dedicated
 * industrial PMREM reflections, shadow-casting overhead SpotLights on Ultra,
 * moody naval lighting, drifting cabin dust motes, and solid room collisions.
 */
export function createInteriorSystem(domElement, renderer, particleTex, maxAniso, initialQuality = 'high') {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060b10);
  scene.fog = new THREE.FogExp2(0x070e15, 0.032);
  const interiorEnv = createInteriorEnvTexture(renderer);
  scene.environment = interiorEnv;

  const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.08, 65);
  camera.rotation.order = 'YXZ';

  const textures = createInteriorTextures(maxAniso);
  const model = buildInteriorModel(textures);
  scene.add(model.root);

  // Moody Real-Life Lighting Rig (low ambient fill for genuine steel contrast + shadows)
  const hemi = new THREE.HemisphereLight(0x8cb8d8, 0x0b1219, 0.34);
  scene.add(hemi);

  const compLights = [
    new THREE.PointLight(0xd4eeff, 23, 16, 1.5),
    new THREE.PointLight(0xdff2ff, 22, 14, 1.65),
    new THREE.PointLight(0xffdfb8, 16, 12, 1.7),
    new THREE.PointLight(0xffb870, 21, 13, 1.65),
    new THREE.PointLight(0xffe0b2, 22, 14, 1.6),
  ];
  [[-11.0], [-1.2], [6.2], [11.2], [17.8]].forEach(([z], i) => {
    compLights[i].position.set(0, 3.85, z);
    scene.add(compLights[i]);
  });

  // Ultra-mode overhead shadow-casting SpotLights for real dramatic steel shadows
  const spots = [-10.8, -1.4, 11.0].map((z, i) => {
    const sp = new THREE.SpotLight(i === 2 ? 0xffc688 : 0xe4f4ff, 34, 14, Math.PI * 0.42, 0.65, 1.5);
    sp.position.set(0, 4.25, z); sp.target.position.set(0, 0, z);
    sp.castShadow = false; sp.shadow.mapSize.set(1024, 1024);
    sp.shadow.bias = -0.0005; sp.shadow.normalBias = 0.02;
    scene.add(sp, sp.target); return sp;
  });
  const lightCones = createInteriorLightCones(scene, [-10.8, -1.4, 6.2, 11.0]);
  const cicGlow = new THREE.PointLight(0x2ce8d4, 7.5, 6.8, 1.85);
  cicGlow.position.set(0, 1.48, -3.2); scene.add(cicGlow);

  // Subtle floating cabin micro-dust motes illuminated by overhead lights
  const DUST_COUNT = 110;
  const dustPos = new Float32Array(DUST_COUNT * 3);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4.2;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 3.4;
    dustPos[i * 3 + 2] = -14.8 + Math.random() * 27.6;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: particleTex, color: 0xcbe8f8, size: 0.055,
    transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  let active = false, station = 'walk', quality = initialQuality, manualRedAlert = false, autoRedAlert = false, redAlert = false, shake = 0, hitFlicker = 0;
  const addShake = (amount) => { shake = Math.min(1.0, shake + amount * 0.75); };
  const triggerHullHit = (amount = 0.85) => { shake = Math.min(1.0, shake + amount); hitFlicker = 1.15; for (let i = 0; i < DUST_COUNT; i++) dustPos[i * 3 + 1] = Math.max(0.5, dustPos[i * 3 + 1] - Math.random() * 0.45); dustGeo.attributes.position.needsUpdate = true; };
  const player = { x: 0, z: 1.45, vx: 0, vz: 0, yaw: 0, pitch: -0.04, bobPhase: 0, room: 'Control Room' };
  const camPos = new THREE.Vector3(0, EYE_HEIGHT, 1.45);
  let camYaw = 0, camPitch = -0.04, lookPointerId = null, lastLookX = 0, lastLookY = 0;

  const onPointerDown = (e) => {
    if (!active || station !== 'walk' || lookPointerId !== null || e.target !== domElement) return;
    e.preventDefault();
    lookPointerId = e.pointerId;
    try { domElement.setPointerCapture(lookPointerId); } catch { /* ignore */ }
    lastLookX = e.clientX; lastLookY = e.clientY;
  };
  const onPointerMove = (e) => {
    if (!active || station !== 'walk' || e.pointerId !== lookPointerId) return;
    e.preventDefault();
    const dx = THREE.MathUtils.clamp(e.clientX - lastLookX, -60, 60), dy = THREE.MathUtils.clamp(e.clientY - lastLookY, -60, 60);
    lastLookX = e.clientX; lastLookY = e.clientY;
    const sens = e.pointerType === 'touch' ? 0.0052 : 0.0038 * getMouseSensitivity();
    player.yaw -= dx * sens; player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sens, -1.18, 1.18);
  };
  const onMouseMoveLock = (e) => {
    if (!active || station !== 'walk' || document.pointerLockElement !== domElement) return;
    const sens = 0.0028 * getMouseSensitivity();
    player.yaw -= THREE.MathUtils.clamp(e.movementX, -60, 60) * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch - THREE.MathUtils.clamp(e.movementY, -60, 60) * sens, -1.18, 1.18);
  };
  const onPointerUp = (e) => { if (e.pointerId !== lookPointerId) return; try { domElement.releasePointerCapture(e.pointerId); } catch { /* ignore */ } lookPointerId = null; };
  const onBlur = () => { lookPointerId = null; };
  domElement.addEventListener('pointerdown', onPointerDown, { passive: false });
  window.addEventListener('mousemove', onMouseMoveLock);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp); window.addEventListener('pointercancel', onPointerUp); window.addEventListener('blur', onBlur);

  function applyLighting() {
    const detailed = quality !== 'low', isUltra = quality === 'ultra';
    const cols = redAlert ? [0xff3224, 0xff3224, 0xff3224, 0xff3224, 0xff3224] : [0xd2ecff, 0xdff2ff, 0xffdfb6, 0xffb86b, 0xffe0b2];
    hemi.color.setHex(redAlert ? 0xff4638 : 0x8db8d8);
    hemi.groundColor.setHex(redAlert ? 0x1e0608 : 0x0b1219);
    hemi.intensity = redAlert ? (detailed ? 0.24 : 0.65) : (isUltra ? 0.28 : detailed ? 0.42 : 0.96);
    model.lampMat.emissive.setHex(redAlert ? 0xff2a20 : 0xdff4ff);
    model.lampMat.emissiveIntensity = redAlert ? 2.6 : (isUltra ? 2.45 : 1.85);
    model.escapeBay?.setAlertMode(redAlert);
    scene.fog.color.setHex(redAlert ? 0x160506 : 0x070e15);
    scene.background.setHex(redAlert ? 0x120405 : 0x050a0f);
    cicGlow.visible = detailed;
    cicGlow.color.setHex(redAlert ? 0xff3c2c : 0x2ce8d4);
    cicGlow.intensity = redAlert ? 6.0 : 8.0;
    dustPoints.visible = detailed;
    dustMat.color.setHex(redAlert ? 0xff8a7a : 0xcbe8f8);
    for (let i = 0; i < compLights.length; i++) {
      compLights[i].color.setHex(cols[i]);
      compLights[i].visible = detailed || i === 1;
      compLights[i].intensity = (isUltra ? 15 : detailed ? 20 : 25) + (i === 0 ? 5 : 0);
    }
    lightCones.setState(detailed, redAlert);
    model.envPolish?.setQualityTier(quality);
    for (let i = 0; i < spots.length; i++) {
      spots[i].visible = isUltra;
      spots[i].color.setHex(redAlert ? 0xff3828 : (i === 2 ? 0xffc688 : 0xe4f4ff));
    }
  }

  const syncRedState = () => { const n = manualRedAlert || autoRedAlert; if (n !== redAlert) { redAlert = n; applyLighting(); } return redAlert; };
  function setQuality(nextQuality) { quality = nextQuality; applyLighting(); }
  function toggleRedAlert() { manualRedAlert = !manualRedAlert; return syncRedState(); }
  function setAutoRedAlert(on) { autoRedAlert = Boolean(on); return syncRedState(); }
  function resetRedAlert() { manualRedAlert = false; autoRedAlert = false; return syncRedState(); }
  function setActive(nextActive) { active = Boolean(nextActive); lookPointerId = null; }
  function setStation(next) {
    const prev = station; station = next; lookPointerId = null; player.vx = 0; player.vz = 0;
    const exit = next === 'walk' ? (prev === 'helm' ? HELM_EXIT : prev === 'periscope' ? SCOPE_EXIT : null) : null;
    if (exit) {
      Object.assign(player, exit);
      camPos.set(player.x, EYE_HEIGHT, player.z); camYaw = player.yaw; camPitch = player.pitch;
    } else if (next === 'helm') player.room = 'Helm Station';
  }
  function resetToControlRoom() {
    station = 'walk'; Object.assign(player, { x: 0, z: 1.45, vx: 0, vz: 0, yaw: 0, pitch: -0.04, bobPhase: 0, room: 'Control Room' });
    camPos.set(0, EYE_HEIGHT, 1.45); camYaw = 0; camPitch = -0.04; lookPointerId = null;
  }
  function getNearbyStation() {
    if (station !== 'walk') return null;
    const dScope = Math.hypot(player.x, player.z + 1.4), dHelm = Math.hypot(player.x - 1.45, player.z + 3.6);
    return dHelm < 2.05 && dHelm <= dScope ? 'helm' : dScope < 2.45 ? 'periscope' : null;
  }
  const isNearPeriscope = () => getNearbyStation() === 'periscope';
  function resize(width, height) { camera.aspect = Math.max(1, width) / Math.max(1, height); camera.updateProjectionMatrix(); }
  let lastScreenDraw = 0;

  function update(dt, elapsed, walkInput, sub, weaponStatus, closedDoorZs = null, speedScale = 1) {
    if (!active) return;
    if (station === 'walk') {
      const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw), ws = WALK_SPEED * speedScale;
      const inX = walkInput.walkX || 0, inZ = walkInput.walkZ || 0, mag = Math.hypot(inX, inZ);
      const normX = mag > 1 ? inX / mag : inX, normZ = mag > 1 ? inZ / mag : inZ;
      player.vx = THREE.MathUtils.damp(player.vx, (normX * cosY - normZ * sinY) * ws, 11, dt);
      player.vz = THREE.MathUtils.damp(player.vz, (-normX * sinY - normZ * cosY) * ws, 11, dt);
      const prevX = player.x, prevZ = player.z, res = resolveInteriorMove(prevX, prevZ, prevX + player.vx * dt, prevZ + player.vz * dt, closedDoorZs);
      player.x = res.x; player.z = res.z;
      player.room = player.z < -6.2 ? 'Torpedo Room' : player.z <= 4.2 ? 'Control Room' : player.z <= 8.4 ? 'Crew Quarters' : player.z <= 14.2 ? 'Engine Room' : 'Escape Bay';
      const spd = Math.hypot(player.x - prevX, player.z - prevZ) / Math.max(0.001, dt);
      if (spd > 0.2) player.bobPhase += dt * (6.2 + spd * 1.4);
      camPos.set(player.x, EYE_HEIGHT + Math.sin(player.bobPhase) * 0.032 * Math.min(1, spd / WALK_SPEED), player.z);
      camYaw = player.yaw; camPitch = player.pitch;
    } else if (station === 'helm') {
      camPos.set(THREE.MathUtils.damp(camPos.x, HELM_CAM.x, 8.5, dt), THREE.MathUtils.damp(camPos.y, HELM_CAM.y, 8.5, dt), THREE.MathUtils.damp(camPos.z, HELM_CAM.z, 8.5, dt));
      let dYaw = HELM_CAM.yaw - camYaw; while (dYaw > Math.PI) dYaw -= Math.PI * 2; while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      camYaw += dYaw * Math.min(1, dt * 8.5); camPitch = THREE.MathUtils.damp(camPitch, HELM_CAM.pitch, 8.5, dt);
    }
    let sx = 0, sy = 0;
    if (shake > 0.004) {
      const amp = shake * shake * 0.14;
      sx = (Math.random() - 0.5) * amp; sy = (Math.random() - 0.5) * amp;
      shake = Math.max(0, shake - dt * 1.5);
    }
    camera.position.set(camPos.x + sx, camPos.y + sy, camPos.z);
    camera.rotation.set(camPitch + sub.state.pitch * 0.35, camYaw, sub.state.roll * 0.45);
    model.driveShaft.rotation.z -= sub.state.propRpm * 14.5 * dt;
    model.yokeLeft.rotation.z = model.yokeRight.rotation.z = -sub.state.rudder * 0.55;

    if (dustPoints.visible) {
      for (let i = 0; i < DUST_COUNT; i++) {
        dustPos[i * 3 + 1] += Math.sin(elapsed * 0.6 + i) * 0.04 * dt;
        if (dustPos[i * 3 + 1] > 3.9) dustPos[i * 3 + 1] = 0.5;
      }
      dustGeo.attributes.position.needsUpdate = true;
    }

    if (weaponStatus) {
      for (let i = 0; i < model.tubeLeds.length; i++) {
        const ready = i < weaponStatus.ready;
        model.tubeLeds[i].color.setHex(ready ? 0x4ade80 : 0xf59e0b);
        model.tubeLeds[i].emissive.setHex(ready ? 0x22c55e : 0xd97706);
      }
    }

    if (hitFlicker > 0) {
      hitFlicker = Math.max(0, hitFlicker - dt);
      const pulse = Math.sin(elapsed * 38.0) > 0 ? 1.0 : 0.25;
      model.lampMat.emissive.setHex(0xff2a20);
      model.lampMat.emissiveIntensity = 1.2 + pulse * 1.9;
      if (hitFlicker === 0) applyLighting();
    }

    const screenInterval = quality !== 'low' ? 0.1 : 0.25;
    if (elapsed - lastScreenDraw >= screenInterval) {
      lastScreenDraw = elapsed;
      textures.drawSonar(elapsed, sub.getHeadingDegrees());
      textures.drawHelm(sub.getHeadingDegrees(), sub.getSpeedKnots(), sub.state.depth, weaponStatus);
    }
  }

  applyLighting();

  function dispose() {
    domElement.removeEventListener('pointerdown', onPointerDown); window.removeEventListener('mousemove', onMouseMoveLock);
    window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp); window.removeEventListener('blur', onBlur);
    dustGeo.dispose(); dustMat.dispose(); interiorEnv.dispose(); lightCones.dispose();
    for (const sp of spots) if (sp.shadow.map) { sp.shadow.map.dispose(); sp.shadow.map = null; }
    model.dispose(); textures.dispose();
  }

  return {
    scene, camera, escapeBay: model.escapeBay, update, resize, setActive, setStation, resetToControlRoom, getNearbyStation, isNearPeriscope, setQuality, toggleRedAlert, setAutoRedAlert, resetRedAlert, addShake, triggerHullHit,
    applyLookDelta: (dY, dP) => { player.yaw += dY; player.pitch = THREE.MathUtils.clamp(player.pitch + dP, -1.18, 1.18); }, isActive: () => active, isRedAlert: () => redAlert, getRoomName: () => player.room, getPlayerPos: () => ({ x: player.x, z: player.z }), dispose,
  };
}
