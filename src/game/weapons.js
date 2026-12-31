import * as THREE from 'three';
import { createTorpedoFactory } from './torpedoModel.js';
import { createTorpedoEffects } from './torpedoEffects.js';
import { createTorpedoTrailSystem } from './torpedoTrail.js';
import { createTargetShipSystem } from './targetShip.js';

const DOOR_OPEN_SEC = 0.14, SLIDE_OUT_SEC = 0.34;
const CRUISE_SPEED = 65.0, MAX_RANGE = 760, MAX_TORP_LIFE = 18.0, ATTACK_DEPTH = -0.65;
const HOMING_RANGE = 180, HOMING_MIN_DOT = 0.966, HOMING_MAX_TURN = 0.22; // ~15° half-angle
const _localPos = new THREE.Vector3(), _worldPos = new THREE.Vector3();
const _fwdDir = new THREE.Vector3(), _quat = new THREE.Quaternion();

/**
 * Manages 4 armored bow torpedo tubes with animated doors, owner/team tracking,
 * safe arming delay, straight gyro guidance (default) or optional narrow-cone
 * acoustic homing (`guidanceMode: 'STRAIGHT' | 'SONAR_HOMING'`), visible trails,
 * and water-column hit detonations.
 */
export function createWeaponSystem(scene, particleTex, seabedY, initialQuality = 'low', callbacks = {}) {
  const { onLaunchSound, onExplosionSound, onBlastShake, onWaterSplash, onShipDestroyed, onNoiseDatum, shipTextures, initialSpawns, smokeTex } = callbacks;
  let quality = initialQuality === 'ultra' ? 'ultra' : initialQuality === 'high' ? 'high' : 'low', reloadSec = 10.0;
  let guidanceMode = callbacks.guidanceMode === 'SONAR_HOMING' ? 'SONAR_HOMING' : 'STRAIGHT';
  let nextTorpId = 1, lastTime = 0, nextTubeCursor = 0;
  const factory = createTorpedoFactory(), fx = createTorpedoEffects(scene, particleTex, quality, smokeTex || null);
  const trail = createTorpedoTrailSystem(scene, particleTex, quality);
  const targets = createTargetShipSystem(scene, initialSpawns || [[0, -138], [-58, -182], [64, -196], [10, -296]], shipTextures);
  const tubes = [0, 0, 0, 0], doorTimers = [0, 0, 0, 0], activeTorpedoes = [];

  function setQuality(nextQuality) {
    quality = nextQuality === 'ultra' ? 'ultra' : nextQuality === 'high' ? 'high' : 'low';
    fx.setQuality(quality); trail.setQuality(quality);
  }

  function findReadyTube() {
    for (let i = 0; i < tubes.length; i++) {
      const idx = (nextTubeCursor + i) % tubes.length;
      if (tubes[idx] <= 0) { nextTubeCursor = (idx + 1) % tubes.length; return idx; }
    }
    return -1;
  }

  function syncInBarrelTransform(torp, zOffset) {
    torp.subRoot.updateMatrixWorld();
    _localPos.copy(torp.muzzleOffset); _localPos.z += zOffset;
    torp.pos.copy(_localPos).applyMatrix4(torp.subRoot.matrixWorld);
    torp.model.group.position.copy(torp.pos);
    torp.model.group.quaternion.copy(torp.subRoot.quaternion);
  }

  function emitLaunchSurfaceRipple(x, z, strength = 0.44) {
    trail.spawnLaunchBoil(x, z, lastTime);
    if (onWaterSplash && quality !== 'low') onWaterSplash(x, z, 5.4, strength);
  }

  function fireTorpedo(subState, subParts, aimHeading = null) {
    const tubeIdx = findReadyTube();
    if (tubeIdx === -1) return { fired: false, ...getStatus() };
    tubes[tubeIdx] = reloadSec; doorTimers[tubeIdx] = 1.65;
    const subRoot = subParts.root, muzzle = subParts.tubeOffsets[tubeIdx];
    subRoot.updateMatrixWorld();
    _worldPos.copy(muzzle).applyMatrix4(subRoot.matrixWorld);
    _fwdDir.set(0, 0, -1).applyQuaternion(subRoot.getWorldQuaternion(_quat)).normalize();
    fx.spawnLaunchSlug(_worldPos, _fwdDir, false);
    const model = factory.createMesh(quality); scene.add(model.group);
    let gyroHeading = null;
    if (typeof aimHeading === 'number' && Number.isFinite(aimHeading)) {
      let rel = aimHeading - subState.heading;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      gyroHeading = subState.heading + THREE.MathUtils.clamp(rel, -1.48, 1.48);
    }
    const torp = {
      id: nextTorpId++, ownerId: 'player', team: 'player', armed: false, rippleTimer: 0,
      model, tubeIdx, muzzleOffset: muzzle, subRoot, subState, gyroHeading,
      pos: _worldPos.clone(), heading: subState.heading, speed: Math.max(9.5, subState.speed + 9.5),
      targetDepth: ATTACK_DEPTH, age: 0, distance: 0, phase: 'opening',
    };
    syncInBarrelTransform(torp, 3.12);
    activeTorpedoes.push(torp);
    if (onLaunchSound) onLaunchSound();
    if (onNoiseDatum) onNoiseDatum(subState.position.x, subState.position.z, 260, subState.depth, 0.42);
    return { fired: true, tubeIndex: tubeIdx, ...getStatus() };
  }

  function detonateTorpedo(index, cameraPos, isShipHit) {
    const torp = activeTorpedoes[index];
    fx.spawnExplosion(torp.pos, isShipHit);
    trail.releaseTrail(torp.id);
    const dist = cameraPos ? torp.pos.distanceTo(cameraPos) : 180;
    if (onExplosionSound) onExplosionSound(dist, isShipHit);
    if (onWaterSplash && torp.pos.y > -16) onWaterSplash(torp.pos.x, torp.pos.z, isShipHit ? 11.5 : 6.5, isShipHit ? 1.45 : 0.85);
    const shakeAtten = Math.max(0, 1.0 - dist / 520);
    if (onBlastShake && shakeAtten > 0.01) onBlastShake((isShipHit ? 1.0 : 0.45) * shakeAtten * shakeAtten);
    if (onNoiseDatum) onNoiseDatum(torp.pos.x, torp.pos.z, isShipHit ? 480 : 340, 8, isShipHit ? 0.72 : 0.45);
    scene.remove(torp.model.group);
    activeTorpedoes.splice(index, 1);
  }

  function updateTubeDoors(dt, tubeDoors) {
    if (!tubeDoors) return;
    for (let i = 0; i < tubeDoors.length; i++) {
      if (doorTimers[i] > 0) doorTimers[i] = Math.max(0, doorTimers[i] - dt);
      const targetOpen = doorTimers[i] > 0 ? 1 : 0, d = tubeDoors[i];
      d.openAmt = THREE.MathUtils.damp(d.openAmt, targetOpen, targetOpen ? 10.5 : 5.2, dt);
      d.pivot.rotation.y = -d.side * d.openAmt * 1.82;
      if (d.glowMat) d.glowMat.opacity = d.openAmt * 0.85;
    }
  }

  function findAcousticTarget(torp) {
    if (torp.team !== 'player' || guidanceMode !== 'SONAR_HOMING') return null;
    const fxDir = -Math.sin(torp.heading), fzDir = -Math.cos(torp.heading);
    let best = null, bestScore = Infinity;
    for (let i = 0; i < targets.ships.length; i++) {
      const s = targets.ships[i];
      if (!s.active || !s.alive || s.id === torp.ownerId) continue;
      const dx = s.x - torp.pos.x, dz = s.z - torp.pos.z, dist = Math.hypot(dx, dz);
      if (dist > HOMING_RANGE || dist < 1) continue;
      const dot = (dx * fxDir + dz * fzDir) / dist;
      if (dot >= HOMING_MIN_DOT) {
        const score = dist * (1.35 - dot);
        if (score < bestScore) { bestScore = score; best = s; }
      }
    }
    return best;
  }

  function update(dt, time, cameraPos, tubeDoors) {
    lastTime = time;
    for (let i = 0; i < tubes.length; i++) if (tubes[i] > 0) tubes[i] = Math.max(0, tubes[i] - dt);
    updateTubeDoors(dt, tubeDoors);
    targets.update(dt, time, fx.emitShipSmoke);

    for (let i = activeTorpedoes.length - 1; i >= 0; i--) {
      const torp = activeTorpedoes[i]; torp.age += dt;
      if (torp.age >= MAX_TORP_LIFE || !Number.isFinite(torp.pos.x) || !Number.isFinite(torp.pos.z) || (torp.phase === 'running' && torp.speed < 1) || (torp.phase !== 'running' && torp.subState && torp.subState.abandoned)) { detonateTorpedo(i, cameraPos, false); continue; }
      if (torp.phase === 'opening') {
        syncInBarrelTransform(torp, 3.12);
        if (torp.age >= DOOR_OPEN_SEC) {
          torp.phase = 'ejecting';
          _worldPos.copy(torp.muzzleOffset).applyMatrix4(torp.subRoot.matrixWorld);
          _fwdDir.set(0, 0, -1).applyQuaternion(torp.subRoot.getWorldQuaternion(_quat)).normalize();
          fx.spawnLaunchSlug(_worldPos, _fwdDir, true);
          emitLaunchSurfaceRipple(_worldPos.x + _fwdDir.x * 2.5, _worldPos.z + _fwdDir.z * 2.5, 0.44);
        }
        continue;
      }
      if (torp.phase === 'ejecting') {
        const slideT = Math.min(1, (torp.age - DOOR_OPEN_SEC) / (SLIDE_OUT_SEC - DOOR_OPEN_SEC));
        const smooth = slideT * slideT * (3 - 2 * slideT);
        syncInBarrelTransform(torp, THREE.MathUtils.lerp(3.12, -3.35, smooth));
        fx.emitWake(torp.pos, false);
        if (slideT >= 1) {
          torp.phase = 'running';
          torp.heading = torp.gyroHeading !== null ? torp.gyroHeading : torp.subState.heading;
          torp.gyroHeading = null; torp.speed = 42.0;
          if (torp.model.nozzleGlow) torp.model.nozzleGlow.visible = true;
        }
        continue;
      }

      const lockedShip = guidanceMode === 'SONAR_HOMING' ? findAcousticTarget(torp) : null;
      if (lockedShip) {
        let diff = Math.atan2(-(lockedShip.x - torp.pos.x), -(lockedShip.z - torp.pos.z)) - torp.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        torp.heading += THREE.MathUtils.clamp(diff, -HOMING_MAX_TURN * dt, HOMING_MAX_TURN * dt);
      }
      torp.targetDepth = ATTACK_DEPTH;

      torp.speed = THREE.MathUtils.damp(torp.speed, CRUISE_SPEED, 5.2, dt);
      const vy = THREE.MathUtils.clamp((torp.targetDepth - torp.pos.y) * 3.2, -7.5, 7.5);
      const horizStep = torp.speed * dt;
      torp.pos.x += -Math.sin(torp.heading) * horizStep;
      torp.pos.z += -Math.cos(torp.heading) * horizStep;
      torp.pos.y = THREE.MathUtils.clamp(torp.pos.y + vy * dt, seabedY + 1.0, -0.35);
      torp.distance += horizStep;
      const minClear = torp.team === 'enemy' ? 30 : 6;
      const minArmAge = torp.team === 'enemy' ? 1.35 : SLIDE_OUT_SEC + 0.15;
      if (!torp.armed && torp.age >= minArmAge && torp.distance >= minClear) torp.armed = true;

      torp.model.group.position.copy(torp.pos);
      torp.model.group.rotation.order = 'YXZ';
      torp.model.group.rotation.set(THREE.MathUtils.clamp(Math.atan2(vy, Math.max(8, torp.speed)), -0.38, 0.38), torp.heading, 0);
      const spin = 38 * dt;
      if (torp.model.propFwd) torp.model.propFwd.rotation.z -= spin;
      if (torp.model.propAft) torp.model.propAft.rotation.z += spin * 1.08;

      fx.emitWake(torp.pos, true);
      trail.updateTorpTrail(torp, time, dt);
      if (quality !== 'low' && torp.pos.y > -12) {
        torp.rippleTimer -= dt;
        if (torp.rippleTimer <= 0) { torp.rippleTimer = 0.2; if (onWaterSplash) onWaterSplash(torp.pos.x, torp.pos.z, 3.6, 0.24); }
      }

      const hitShip = torp.armed ? targets.findHit(torp.pos, { ownerId: torp.ownerId, team: torp.team }) : null;
      if (hitShip) {
        if (torp.team === 'player' && targets.hitShip(hitShip, torp.team) && onShipDestroyed) onShipDestroyed(targets.getCounts());
        torp.pos.set(hitShip.x, 0.2, hitShip.z);
        detonateTorpedo(i, cameraPos, true);
      } else if (torp.distance >= MAX_RANGE || torp.pos.y <= seabedY + 1.1) {
        detonateTorpedo(i, cameraPos, false);
      }
    }
    fx.update(dt); trail.update(dt, time);
  }

  function clearActiveTorpedoes() { for (const torp of activeTorpedoes) { trail.releaseTrail(torp.id); scene.remove(torp.model.group); } activeTorpedoes.length = 0; fx.reset(); trail.reset(); }
  function resetMission(spawns, tubeDoors) {
    clearActiveTorpedoes(); tubes.fill(0); doorTimers.fill(0); nextTubeCursor = 0;
    if (tubeDoors) for (const d of tubeDoors) { d.openAmt = 0; d.pivot.rotation.y = 0; if (d.glowMat) d.glowMat.opacity = 0; }
    targets.setSpawns(spawns);
    return targets.getCounts();
  }

  function getStatus() {
    let ready = 0, minReload = reloadSec;
    for (let i = 0; i < tubes.length; i++) if (tubes[i] <= 0) ready++; else if (tubes[i] < minReload) minReload = tubes[i];
    return { ready, total: tubes.length, reloadSec, nextReload: ready > 0 ? 0 : Math.ceil(minReload), activeCount: activeTorpedoes.length, tubeTimers: tubes.slice() };
  }
  const setReloadDuration = (sec) => { reloadSec = Math.max(2, Number(sec) || 10); };

  function spawnDepthBlast(pos, distToSub) {
    fx.spawnExplosion(pos, false);
    if (onWaterSplash && pos.y > -24) onWaterSplash(pos.x, pos.z, 7.5, 1.05);
    const shakeAtten = Math.max(0, 1.0 - distToSub / 190);
    if (onBlastShake && shakeAtten > 0.01) onBlastShake(shakeAtten * shakeAtten * 0.92);
    if (onExplosionSound) onExplosionSound(distToSub, false);
  }

  function dispose() {
    for (const torp of activeTorpedoes) scene.remove(torp.model.group);
    activeTorpedoes.length = 0;
    targets.dispose(); trail.dispose(); fx.dispose(); factory.dispose();
  }

  const setGuidanceMode = (mode) => { guidanceMode = mode === 'SONAR_HOMING' ? 'SONAR_HOMING' : 'STRAIGHT'; };
  const getGuidanceMode = () => guidanceMode;

  const convertToFriendly = (ship) => targets.convertToFriendly(ship);
  const sinkShip = (ship) => { if (targets.hitShip(ship, 'player') && onShipDestroyed) onShipDestroyed(targets.getCounts()); };
  const spawnShipExplosion = (pos, dist = 80, isHit = true) => { fx.spawnExplosion(pos, isHit); if (onWaterSplash) onWaterSplash(pos.x, pos.z, isHit ? 11.5 : 6.5, isHit ? 1.4 : 0.8); if (onExplosionSound) onExplosionSound(dist, isHit); };
  return { fireTorpedo, update, setQuality, setCameraQuat: fx.setCameraQuat, setReloadDuration, setGuidanceMode, getGuidanceMode, clearActiveTorpedoes, resetMission, getMissionCounts: targets.getCounts, getShips: () => targets.ships, getActiveTorpedoes: () => activeTorpedoes, spawnDepthBlast, convertToFriendly, sinkShip, spawnShipExplosion, getStatus, dispose };
}
