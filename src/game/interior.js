import * as THREE from 'three';
import { buildInteriorRig } from './interiorLazyRig.js';
import { resolveInteriorMove } from './interiorCollision.js';
import { getMouseSensitivity } from '../input/inputMode.ts';

const EYE_HEIGHT = 1.66, WALK_SPEED = 3.45;
const HELM_CAM = { x: 1.56, y: 1.54, z: -3.48, yaw: 0, pitch: -0.25 };
const HELM_EXIT = { x: 1.18, z: -3.05, yaw: -0.18, pitch: -0.05 };
const SCOPE_EXIT = { x: 0, z: -0.15, yaw: 0, pitch: -0.04 };

/**
 * Isolated walkable 3D submarine interior scene with staged lazy construction:
 * keeps cold boot lightweight by deferring PMREM, Sobel normal maps, model meshes,
 * and Escape Bay until idle warmup after Main Menu paint or first gameplay entry.
 */
export function createInteriorSystem(domElement, renderer, particleTex, maxAniso, initialQuality = 'high') {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060b10);
  scene.fog = new THREE.FogExp2(0x070e15, 0.032);

  const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.08, 65);
  camera.rotation.order = 'YXZ';

  let rig = null, idleHandle = 0, idleKind = '';
  let active = false, station = 'walk', quality = initialQuality, manualRedAlert = false, autoRedAlert = false, redAlert = false;
  let shake = 0, hitFlicker = 0, lastScreenDraw = 0, disposed = false;

  const player = { x: 0, z: 1.45, vx: 0, vz: 0, yaw: 0, pitch: -0.04, bobPhase: 0, room: 'Control Room' };
  const camPos = new THREE.Vector3(0, EYE_HEIGHT, 1.45);
  let camYaw = 0, camPitch = -0.04, lookPointerId = null, lastLookX = 0, lastLookY = 0;

  function cancelIdle() {
    if (!idleHandle) return;
    if (idleKind === 'ric' && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleHandle);
    else clearTimeout(idleHandle);
    idleHandle = 0; idleKind = '';
  }

  function ensureBuilt() {
    if (rig || disposed) return rig;
    cancelIdle();
    rig = buildInteriorRig(scene, renderer, particleTex, maxAniso);
    rig.applyLighting(quality, redAlert);
    return rig;
  }

  function scheduleIdleWarmup() {
    if (rig || idleHandle || disposed) return;
    const run = () => { idleHandle = 0; idleKind = ''; if (!disposed && !rig) ensureBuilt(); };
    if (typeof window.requestIdleCallback === 'function') {
      idleKind = 'ric'; idleHandle = window.requestIdleCallback(run, { timeout: 1400 });
    } else {
      idleKind = 'to'; idleHandle = window.setTimeout(run, 380);
    }
  }

  const addShake = (amount) => { shake = Math.min(1.0, shake + amount * 0.75); };
  const triggerHullHit = (amount = 0.85) => {
    shake = Math.min(1.0, shake + amount); hitFlicker = 1.15;
    if (rig) rig.jostleDust();
  };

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

  const syncRedState = () => {
    const n = manualRedAlert || autoRedAlert;
    if (n !== redAlert) { redAlert = n; if (rig) rig.applyLighting(quality, redAlert); }
    return redAlert;
  };
  function setQuality(nextQuality) { quality = nextQuality; if (rig) rig.applyLighting(quality, redAlert); }
  function toggleRedAlert() { manualRedAlert = !manualRedAlert; return syncRedState(); }
  function setAutoRedAlert(on) { autoRedAlert = Boolean(on); return syncRedState(); }
  function resetRedAlert() { manualRedAlert = false; autoRedAlert = false; return syncRedState(); }
  function setActive(nextActive) {
    active = Boolean(nextActive); lookPointerId = null;
    if (active) ensureBuilt();
  }
  function setStation(next) {
    const prev = station; station = next; lookPointerId = null; player.vx = 0; player.vz = 0;
    const exit = next === 'walk' ? (prev === 'helm' ? HELM_EXIT : prev === 'periscope' ? SCOPE_EXIT : null) : null;
    if (exit) {
      Object.assign(player, exit);
      camPos.set(player.x, EYE_HEIGHT, player.z); camYaw = player.yaw; camPitch = player.pitch;
    } else if (next === 'helm') player.room = 'Helm Station';
  }
  function resetToControlRoom(buildNow = false) {
    if (buildNow) ensureBuilt();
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

  function update(dt, elapsed, walkInput, sub, weaponStatus, closedDoorZs = null, speedScale = 1) {
    if (!active) return;
    const built = ensureBuilt();
    if (!built) return;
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
    built.model.driveShaft.rotation.z -= sub.state.propRpm * 14.5 * dt;
    built.model.yokeLeft.rotation.z = built.model.yokeRight.rotation.z = -sub.state.rudder * 0.55;
    built.updateDust(dt, elapsed);

    if (weaponStatus) {
      for (let i = 0; i < built.model.tubeLeds.length; i++) {
        const ready = i < weaponStatus.ready;
        built.model.tubeLeds[i].color.setHex(ready ? 0x4ade80 : 0xf59e0b);
        built.model.tubeLeds[i].emissive.setHex(ready ? 0x22c55e : 0xd97706);
      }
    }
    if (hitFlicker > 0) {
      hitFlicker = Math.max(0, hitFlicker - dt);
      const pulse = Math.sin(elapsed * 38.0) > 0 ? 1.0 : 0.25;
      built.model.lampMat.emissive.setHex(0xff2a20);
      built.model.lampMat.emissiveIntensity = 1.2 + pulse * 1.9;
      if (hitFlicker === 0) built.applyLighting(quality, redAlert);
    }
    const screenInterval = quality !== 'low' ? 0.1 : 0.25;
    if (elapsed - lastScreenDraw >= screenInterval) {
      lastScreenDraw = elapsed;
      built.textures.drawSonar(elapsed, sub.getHeadingDegrees());
      built.textures.drawHelm(sub.getHeadingDegrees(), sub.getSpeedKnots(), sub.state.depth, weaponStatus);
    }
  }

  function dispose() {
    disposed = true; cancelIdle();
    domElement.removeEventListener('pointerdown', onPointerDown); window.removeEventListener('mousemove', onMouseMoveLock);
    window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp); window.removeEventListener('blur', onBlur);
    if (rig) { rig.dispose(); rig = null; }
  }

  return {
    scene, camera,
    get escapeBay() { return rig ? rig.model.escapeBay : null; },
    ensureBuilt, scheduleIdleWarmup, update, resize, setActive, setStation, resetToControlRoom,
    getNearbyStation, isNearPeriscope, setQuality, toggleRedAlert, setAutoRedAlert, resetRedAlert,
    addShake, triggerHullHit,
    applyLookDelta: (dY, dP) => { player.yaw += dY; player.pitch = THREE.MathUtils.clamp(player.pitch + dP, -1.18, 1.18); },
    isActive: () => active, isRedAlert: () => redAlert, getRoomName: () => player.room,
    getPlayerPos: () => ({ x: player.x, z: player.z }), dispose,
  };
}
