import * as THREE from 'three';
import { createTorpedoFactory } from './torpedoModel.js';
import { createTorpedoEffects } from './torpedoEffects.js';
import { createTorpedoTrailSystem } from './torpedoTrail.js';
import { createTargetShipSystem } from './targetShip.js';
import { isCrewKia } from './crewCasualties.ts';

const DOOR_OPEN_SEC = 0.14, SLIDE_OUT_SEC = 0.34, CRUISE_SPEED = 68.0, MSL_SPEED = 118.0, MAX_RANGE = 820, MAX_TORP_LIFE = 18.0, ATTACK_DEPTH = -0.65;
const HOMING_RANGE = 220, HOMING_MIN_DOT = 0.94, HOMING_MAX_TURN = 1.85;
const _localPos = new THREE.Vector3(), _worldPos = new THREE.Vector3(), _fwdDir = new THREE.Vector3(), _quat = new THREE.Quaternion();

/** Bow torpedo tubes + silent guided torpedoes + loud supersonic anti-ship missiles. */
export function createWeaponSystem(scene, particleTex, seabedY, initialQuality = 'low', callbacks = {}) {
  const { onLaunchSound, onExplosionSound, onBlastShake, onWaterSplash, onShipDestroyed, onNoiseDatum, onHitConfirm, shipTextures, initialSpawns, smokeTex } = callbacks;
  let quality = initialQuality === 'ultra' ? 'ultra' : initialQuality === 'high' ? 'high' : 'low', reloadSec = 10.0;
  let mslSpeedMult = 1.0, splashMult = 1.0;
  let guidanceMode = callbacks.guidanceMode === 'SONAR_HOMING' ? 'SONAR_HOMING' : 'STRAIGHT';
  let nextTorpId = 1, lastTime = 0, nextTubeCursor = 0;
  const factory = createTorpedoFactory(), fx = createTorpedoEffects(scene, particleTex, quality, smokeTex || null);
  const trail = createTorpedoTrailSystem(scene, particleTex, quality);
  const targets = createTargetShipSystem(scene, initialSpawns || [[0, -138], [-58, -182], [64, -196], [10, -296]], shipTextures);
  const tubes = [0, 0, 0, 0], doorTimers = [0, 0, 0, 0], activeTorpedoes = [];

  function setQuality(nextQuality) { quality = nextQuality === 'ultra' ? 'ultra' : nextQuality === 'high' ? 'high' : 'low'; fx.setQuality(quality); trail.setQuality(quality); }
  function findReadyTube() {
    for (let i = 0; i < tubes.length; i++) { const idx = (nextTubeCursor + i) % tubes.length; if (tubes[idx] <= 0) { nextTubeCursor = (idx + 1) % tubes.length; return idx; } }
    return -1;
  }
  function syncInBarrelTransform(torp, zOffset) {
    torp.subRoot.updateMatrixWorld(); _localPos.copy(torp.muzzleOffset); _localPos.z += zOffset;
    torp.pos.copy(_localPos).applyMatrix4(torp.subRoot.matrixWorld);
    torp.model.group.position.copy(torp.pos); torp.model.group.quaternion.copy(torp.subRoot.quaternion);
  }
  function emitLaunchSurfaceRipple(x, z, strength = 0.44) { trail.spawnLaunchBoil(x, z, lastTime); if (onWaterSplash && quality !== 'low') onWaterSplash(x, z, 5.4, strength); }

  function launchWeapon(subState, subParts, aimHeading = null, lockedShip = null, isMissile = false) {
    const tubeIdx = findReadyTube(); if (tubeIdx === -1) return { fired: false, ...getStatus() };
    const kiaMul = isCrewKia('torpedo') ? 1.35 : 1;
    tubes[tubeIdx] = (isMissile ? Math.max(4, reloadSec * 0.85) : reloadSec) * kiaMul; doorTimers[tubeIdx] = 1.65;
    const subRoot = subParts.root, muzzle = subParts.tubeOffsets[tubeIdx]; subRoot.updateMatrixWorld();
    _worldPos.copy(muzzle).applyMatrix4(subRoot.matrixWorld);
    _fwdDir.set(0, 0, -1).applyQuaternion(subRoot.getWorldQuaternion(_quat)).normalize();
    fx.spawnLaunchSlug(_worldPos, _fwdDir, false);
    const model = factory.createMesh(quality); if (isMissile && model.group) model.group.scale.set(0.85, 0.85, 1.15);
    scene.add(model.group);
    let gyroHeading = null;
    if (typeof aimHeading === 'number' && Number.isFinite(aimHeading)) {
      let rel = aimHeading - subState.heading; while (rel > Math.PI) rel -= Math.PI * 2; while (rel < -Math.PI) rel += Math.PI * 2;
      gyroHeading = subState.heading + THREE.MathUtils.clamp(rel, -1.48, 1.48);
    }
    const torp = {
      id: nextTorpId++, ownerId: 'player', team: 'player', armed: false, rippleTimer: 0, isMissile,
      lockedTarget: lockedShip && lockedShip.alive ? lockedShip : null,
      model, tubeIdx, muzzleOffset: muzzle, subRoot, subState, gyroHeading,
      pos: _worldPos.clone(), heading: subState.heading, speed: isMissile ? 52.0 : Math.max(9.5, subState.speed + 9.5),
      targetDepth: isMissile ? 2.6 : ATTACK_DEPTH, age: 0, distance: 0, phase: isMissile ? 'running' : 'opening',
    };
    if (isMissile) { torp.heading = gyroHeading !== null ? gyroHeading : subState.heading; torp.pos.y = 1.8; torp.armed = true; if (torp.model.nozzleGlow) torp.model.nozzleGlow.visible = true; }
    else syncInBarrelTransform(torp, 3.12);
    activeTorpedoes.push(torp); if (onLaunchSound) onLaunchSound();
    // Silent torpedo keeps sub Hidden unless close; loud Anti-Ship Missile alerts fleet immediately!
    if (onNoiseDatum) {
      if (isMissile) onNoiseDatum(subState.position.x, subState.position.z, 720, 0, 1.0);
      else if (!lockedShip) onNoiseDatum(subState.position.x, subState.position.z, 120, subState.depth, 0.14);
    }
    return { fired: true, tubeIndex: tubeIdx, isMissile, ...getStatus() };
  }
  const fireTorpedo = (subState, subParts, aimHeading = null, lockedShip = null) => launchWeapon(subState, subParts, aimHeading, lockedShip, false);
  const fireMissile = (subState, subParts, aimHeading = null, lockedShip = null) => launchWeapon(subState, subParts, aimHeading, lockedShip, true);

  function detonateTorpedo(index, cameraPos, isShipHit) {
    const torp = activeTorpedoes[index]; fx.spawnExplosion(torp.pos, isShipHit); trail.releaseTrail(torp.id);
    const dist = cameraPos ? torp.pos.distanceTo(cameraPos) : 180;
    if (onExplosionSound) onExplosionSound(dist, isShipHit);
    if (onWaterSplash && torp.pos.y > -16) onWaterSplash(torp.pos.x, torp.pos.z, isShipHit ? 12.5 : 6.5, isShipHit ? 1.55 : 0.85);
    const shakeAtten = Math.max(0, 1.0 - dist / 520);
    if (onBlastShake && shakeAtten > 0.01) onBlastShake((isShipHit ? 1.0 : 0.45) * shakeAtten * shakeAtten);
    if (onNoiseDatum && (torp.isMissile || isShipHit)) onNoiseDatum(torp.pos.x, torp.pos.z, isShipHit ? 420 : 320, 8, torp.isMissile ? 0.85 : 0.35);
    scene.remove(torp.model.group); activeTorpedoes.splice(index, 1);
  }
  function updateTubeDoors(dt, tubeDoors) {
    if (!tubeDoors) return;
    for (let i = 0; i < tubeDoors.length; i++) {
      if (doorTimers[i] > 0) doorTimers[i] = Math.max(0, doorTimers[i] - dt);
      const targetOpen = doorTimers[i] > 0 ? 1 : 0, d = tubeDoors[i];
      d.openAmt = THREE.MathUtils.damp(d.openAmt, targetOpen, targetOpen ? 10.5 : 5.2, dt);
      d.pivot.rotation.y = -d.side * d.openAmt * 1.82; if (d.glowMat) d.glowMat.opacity = d.openAmt * 0.85;
    }
  }
  function findAcousticTarget(torp) {
    if (torp.lockedTarget && torp.lockedTarget.active && torp.lockedTarget.alive && torp.lockedTarget.team !== 'player') return torp.lockedTarget;
    if (torp.team !== 'player' || guidanceMode !== 'SONAR_HOMING') return null;
    const fxDir = -Math.sin(torp.heading), fzDir = -Math.cos(torp.heading); let best = null, bestScore = Infinity;
    for (let i = 0; i < targets.ships.length; i++) {
      const s = targets.ships[i]; if (!s.active || !s.alive || s.id === torp.ownerId || s.team === 'player') continue;
      const dx = s.x - torp.pos.x, dz = s.z - torp.pos.z, dist = Math.hypot(dx, dz); if (dist > HOMING_RANGE || dist < 1) continue;
      const dot = (dx * fxDir + dz * fzDir) / dist; if (dot >= HOMING_MIN_DOT) { const score = dist * (1.35 - dot); if (score < bestScore) { bestScore = score; best = s; } }
    }
    return best;
  }
  function update(dt, time, cameraPos, tubeDoors) {
    lastTime = time;
    for (let i = 0; i < tubes.length; i++) if (tubes[i] > 0) tubes[i] = Math.max(0, tubes[i] - dt);
    updateTubeDoors(dt, tubeDoors); targets.update(dt, time, fx.emitShipSmoke);
    for (let i = activeTorpedoes.length - 1; i >= 0; i--) {
      const torp = activeTorpedoes[i]; torp.age += dt;
      if (torp.age >= MAX_TORP_LIFE || !Number.isFinite(torp.pos.x) || !Number.isFinite(torp.pos.z) || (torp.phase === 'running' && torp.speed < 1) || (torp.phase !== 'running' && torp.subState && torp.subState.abandoned)) { detonateTorpedo(i, cameraPos, false); continue; }
      if (torp.phase === 'opening') {
        syncInBarrelTransform(torp, 3.12);
        if (torp.age >= DOOR_OPEN_SEC) {
          torp.phase = 'ejecting'; _worldPos.copy(torp.muzzleOffset).applyMatrix4(torp.subRoot.matrixWorld);
          _fwdDir.set(0, 0, -1).applyQuaternion(torp.subRoot.getWorldQuaternion(_quat)).normalize();
          fx.spawnLaunchSlug(_worldPos, _fwdDir, true); emitLaunchSurfaceRipple(_worldPos.x + _fwdDir.x * 2.5, _worldPos.z + _fwdDir.z * 2.5, 0.44);
        }
        continue;
      }
      if (torp.phase === 'ejecting') {
        const slideT = Math.min(1, (torp.age - DOOR_OPEN_SEC) / (SLIDE_OUT_SEC - DOOR_OPEN_SEC)), smooth = slideT * slideT * (3 - 2 * slideT);
        syncInBarrelTransform(torp, THREE.MathUtils.lerp(3.12, -3.35, smooth)); fx.emitWake(torp.pos, false);
        if (slideT >= 1) { torp.phase = 'running'; torp.heading = torp.gyroHeading !== null ? torp.gyroHeading : torp.subState.heading; torp.gyroHeading = null; torp.speed = 42.0; if (torp.model.nozzleGlow) torp.model.nozzleGlow.visible = true; }
        continue;
      }
      const lockedShip = findAcousticTarget(torp);
      if (lockedShip) {
        let diff = Math.atan2(-(lockedShip.x - torp.pos.x), -(lockedShip.z - torp.pos.z)) - torp.heading;
        while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        const turnCap = (torp.isMissile ? 3.4 : HOMING_MAX_TURN) * dt;
        torp.heading += THREE.MathUtils.clamp(diff, -turnCap, turnCap);
      }
      const topSpd = (torp.isMissile ? MSL_SPEED * mslSpeedMult : CRUISE_SPEED);
      torp.targetDepth = torp.isMissile ? (torp.lockedTarget && Math.hypot(torp.lockedTarget.x - torp.pos.x, torp.lockedTarget.z - torp.pos.z) > 85 ? 9.5 : 1.4) : ATTACK_DEPTH;
      torp.speed = THREE.MathUtils.damp(torp.speed, topSpd, 5.8, dt);
      const vy = THREE.MathUtils.clamp((torp.targetDepth - torp.pos.y) * (torp.isMissile ? 4.4 : 3.2), -14, 14);
      const horizStep = torp.speed * dt;
      torp.pos.x += -Math.sin(torp.heading) * horizStep; torp.pos.z += -Math.cos(torp.heading) * horizStep;
      torp.pos.y = torp.isMissile ? THREE.MathUtils.clamp(torp.pos.y + vy * dt, 0.2, 16) : THREE.MathUtils.clamp(torp.pos.y + vy * dt, seabedY + 1.0, -0.35);
      torp.distance += horizStep;
      const minClear = torp.team === 'enemy' ? 30 : 6, minArmAge = torp.team === 'enemy' ? 1.35 : SLIDE_OUT_SEC + 0.15;
      if (!torp.armed && torp.age >= minArmAge && torp.distance >= minClear) torp.armed = true;
      torp.model.group.position.copy(torp.pos); torp.model.group.rotation.order = 'YXZ';
      torp.model.group.rotation.set(THREE.MathUtils.clamp(Math.atan2(vy, Math.max(8, torp.speed)), -0.38, 0.38), torp.heading, 0);
      const spin = 38 * dt; if (torp.model.propFwd) torp.model.propFwd.rotation.z -= spin; if (torp.model.propAft) torp.model.propAft.rotation.z += spin * 1.08;
      fx.emitWake(torp.pos, true); trail.updateTorpTrail(torp, time, dt);
      if (quality !== 'low' && torp.pos.y > -12 && !torp.isMissile) { torp.rippleTimer -= dt; if (torp.rippleTimer <= 0) { torp.rippleTimer = 0.2; if (onWaterSplash) onWaterSplash(torp.pos.x, torp.pos.z, 3.6, 0.24); } }
      const hitShip = torp.armed ? targets.findHit(torp.pos, { ownerId: torp.ownerId, team: torp.team }) : null;
      if (hitShip) {
        if (torp.team === 'player') {
          const prevHp = hitShip.hp ?? hitShip.maxHp ?? 3, maxHp = Math.max(1, hitShip.maxHp ?? 3), dmg = (torp.isMissile ? 2 : 1) * (splashMult > 1.2 ? 1.25 : 1);
          const sunk = targets.hitShip(hitShip, torp.team, dmg);
          const dropPct = Math.round((Math.min(prevHp, dmg) / maxHp) * 100);
          if (onHitConfirm) onHitConfirm(dropPct, Boolean(torp.isMissile), sunk);
          if (sunk && onShipDestroyed) onShipDestroyed(targets.getCounts());
        }
        torp.pos.set(hitShip.x, 0.2, hitShip.z); detonateTorpedo(i, cameraPos, true);
      } else if (torp.distance >= MAX_RANGE || torp.pos.y <= seabedY + 1.1) detonateTorpedo(i, cameraPos, false);
    }
    fx.update(dt); trail.update(dt, time);
  }
  function clearActiveTorpedoes() { for (const torp of activeTorpedoes) { trail.releaseTrail(torp.id); scene.remove(torp.model.group); } activeTorpedoes.length = 0; fx.reset(); trail.reset(); }
  function resetMission(spawns, tubeDoors) {
    clearActiveTorpedoes(); tubes.fill(0); doorTimers.fill(0); nextTubeCursor = 0;
    if (tubeDoors) for (const d of tubeDoors) { d.openAmt = 0; d.pivot.rotation.y = 0; if (d.glowMat) d.glowMat.opacity = 0; }
    targets.setSpawns(spawns); return targets.getCounts();
  }
  function getStatus() {
    let ready = 0, minReload = reloadSec;
    for (let i = 0; i < tubes.length; i++) if (tubes[i] <= 0) ready++; else if (tubes[i] < minReload) minReload = tubes[i];
    return { ready, total: tubes.length, reloadSec, nextReload: ready > 0 ? 0 : Math.ceil(minReload), activeCount: activeTorpedoes.length, tubeTimers: tubes.slice() };
  }
  const setReloadDuration = (sec) => { reloadSec = Math.max(2, Number(sec) || 10); };
  const setPerkMults = (spd = 1, spl = 1) => { mslSpeedMult = Math.max(0.8, Number(spd) || 1); splashMult = Math.max(0.8, Number(spl) || 1); };
  function spawnDepthBlast(pos, distToSub) {
    fx.spawnExplosion(pos, false); if (onWaterSplash && pos.y > -24) onWaterSplash(pos.x, pos.z, 7.5 * splashMult, 1.05 * splashMult);
    const shakeAtten = Math.max(0, 1.0 - distToSub / 190); if (onBlastShake && shakeAtten > 0.01) onBlastShake(shakeAtten * shakeAtten * 0.92);
    if (onExplosionSound) onExplosionSound(distToSub, false);
  }
  function dispose() { for (const torp of activeTorpedoes) scene.remove(torp.model.group); activeTorpedoes.length = 0; targets.dispose(); trail.dispose(); fx.dispose(); factory.dispose(); }
  const setGuidanceMode = (mode) => { guidanceMode = mode === 'SONAR_HOMING' ? 'SONAR_HOMING' : 'STRAIGHT'; };
  const convertToFriendly = (ship) => targets.convertToFriendly(ship);
  const sinkShip = (ship) => { if (targets.hitShip(ship, 'player') && onShipDestroyed) onShipDestroyed(targets.getCounts()); };
  const spawnShipExplosion = (pos, dist = 80, isHit = true) => { fx.spawnExplosion(pos, isHit); if (onWaterSplash) onWaterSplash(pos.x, pos.z, (isHit ? 11.5 : 6.5) * splashMult, (isHit ? 1.4 : 0.8) * splashMult); if (onExplosionSound) onExplosionSound(dist, isHit); };
  return { fireTorpedo, fireMissile, update, setQuality, setCameraQuat: fx.setCameraQuat, setReloadDuration, setPerkMults, setGuidanceMode, getGuidanceMode: () => guidanceMode, clearActiveTorpedoes, resetMission, getMissionCounts: targets.getCounts, getShips: () => targets.ships, getActiveTorpedoes: () => activeTorpedoes, spawnDepthBlast, convertToFriendly, sinkShip, spawnShipExplosion, getStatus, dispose };
}
