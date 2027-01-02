import * as THREE from 'three';
import { createTacticalCarbineRig, type SmgRig } from './playerViewmodel.ts';
import { createBulletFx } from './bulletFx.ts';
import { createAdsController, ADS_HIP_FOV } from '../weapons/adsController.ts';
import { createSubBoarderPool, DOOR_ZS, type SquadTarget } from './subBoarderAi.ts';
import { STATIONS } from './crewPoses.js';
import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts';
import type { HealthBarSystem } from '../ui/healthBarSystem.ts';
import { buildSubDefenseProps, collectInteriorObstacles, createInitialDoors, isEffectivelyVisible } from './subInteriorGeo.ts';
import type { MedicalSystem } from './medicalSystem.ts'; import type { SquadReviveAi, EnemyLite } from './squadReviveAi.ts';
import { getEquippedSkinId, subscribeGunSkinChange } from '../weapons/gunSkins.ts'; import { applySkinToFpsCarbine, getActiveSkinPerks } from '../weapons/skinApplier.ts'; import { getFleetPerks, recordPartialEvent } from '../shop/shopState.ts'; import { trackContractEvent } from '../shop/contracts.ts';
const getPerks = () => { const s = getActiveSkinPerks(), f = getFleetPerks(); return { ...s, magSize: s.magSize + f.magBonus, adsReloadMult: s.adsReloadMult * f.adsReloadMult, headshotMult: s.headshotMult * f.headshotMult }; };
export interface SquadMemberHealth { id: 'player' | 'helmsman' | 'sonar' | 'torpedo'; name: string; hp: number; maxHp: number; downed: boolean; }
/** Exported Part 4 hook: synced live from shared MedicalSystem. */
export const subSquadHealth: SquadMemberHealth[] = [
  { id: 'player', name: 'Captain', hp: 100, maxHp: 100, downed: false }, { id: 'helmsman', name: 'Helmsman', hp: 100, maxHp: 100, downed: false },
  { id: 'sonar', name: 'Sonar Op', hp: 100, maxHp: 100, downed: false }, { id: 'torpedo', name: 'Torpedo Mate', hp: 100, maxHp: 100, downed: false },
];
export function resetSubSquadHealth() { for (const m of subSquadHealth) { m.hp = m.maxHp; m.downed = false; } }
export interface SubCombatHudState {
  ammo: number; magSize: number; reloading: boolean; crouched: boolean; adsActive: boolean; adsWeight: number;
  hitFlash: number; hitHeadshot: boolean; hurtFlash: number; raidersAlive: number; raidersTotal: number;
  nearDoorIdx: number; nearDoorSealed: boolean; playerHp: number;
}
const RELOAD_SEC = 1.2, EYE_STAND = 1.66, EYE_CROUCH = 1.06, EYE_CRAWL = 0.55;
const _ray = new THREE.Raycaster(), _wOrig = new THREE.Vector3(), _wDir = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _muz = new THREE.Vector3(), _ej = new THREE.Vector3();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vNorm = new THREE.Vector3(), _hitPt = new THREE.Vector3(), _matN = new THREE.Matrix3(), _headPos = new THREE.Vector3();

/** Inside-submarine 5-room FPS gunplay, lockable bulkhead doors, strict ballistic occlusion & allied crew defense. */
export function createSubInteriorCombat(
  interiorScene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement,
  onSound?: (k: string, a?: any) => void, onShake?: (amt: number) => void,
  medical?: MedicalSystem, reviveAi?: SquadReviveAi,
) {
  const fxGroup = new THREE.Group(); fxGroup.name = 'sub_defense_fx'; interiorScene.add(fxGroup);
  const obstacles = collectInteriorObstacles(interiorScene), doors = createInitialDoors();
  const props = buildSubDefenseProps(fxGroup, doors, obstacles), { doorMeshes, hatchLid, hatchGlow, hatchPatch, allyGuns } = props;
  const fxPool = createBulletFx(fxGroup, interiorScene, camera, 0.0), ads = createAdsController();
  let perks = getPerks(), carbine: SmgRig | null = null, equipped = false, raidActive = false, baseFov = camera.fov || 64, baseNear = camera.near || 0.08;
  let ammo = perks.magSize, reloadTimer = 0, reloadStage = 0, fireCd = 0, muzzleLightT = 0;
  let crouched = false, eyeHeight = EYE_STAND, recoil = 0, recoilPitch = 0, recoilYaw = 0, spreadBloom = 0;
  let hitFlash = 0, hitHeadshot = false, hurtFlash = 0, bobPhase = 0, bandageDip = 0, fireMouse = false, fireTouch = false, fireKey = false;
  let allyFireCd = 0.7, smokeTick = 0, listenersOn = false, raidersAlive = 0, raidersTotal = 0;
  const closedZsBuf: number[] = [], enemyBuf: EnemyLite[] = Array.from({ length: 6 }, () => ({ x: 0, z: 0, alive: false }));
  const unsubSkin = subscribeGunSkinChange((id) => { perks = getPerks(); if (ammo > perks.magSize) ammo = perks.magSize; applySkinToFpsCarbine(carbine?.root, id); for (let i = 0; i < allyGuns.length; i++) applySkinToFpsCarbine(allyGuns[i].root, id); });
  const targetsBuf: SquadTarget[] = [
    { id: 'player', x: 0, z: 1.4, hp: 100, maxHp: 100, downed: false, stationary: false },
    { id: 'helmsman', x: STATIONS.helmSeated.x, z: STATIONS.helmSeated.z, hp: 100, maxHp: 100, downed: false, stationary: true },
    { id: 'sonar', x: STATIONS.sonar.x, z: STATIONS.sonar.z, hp: 100, maxHp: 100, downed: false, stationary: true },
    { id: 'torpedo', x: STATIONS.torpedo.x, z: STATIONS.torpedo.z, hp: 100, maxHp: 100, downed: false, stationary: true },
  ];
  const isPlayerKnocked = () => Boolean(medical && (medical.squad[0].downed || medical.squad[0].bledOut));
  const hasDownedCrew = () => Boolean(medical?.squad.some((m, i) => i >= 1 && m.downed && !m.bledOut));

  function raycastObstacles(ax: number, ay: number, az: number, bx: number, by: number, bz: number, maxD: number, outPt?: THREE.Vector3, outNorm?: THREE.Vector3) {
    _vA.set(ax, ay, az); _vB.set(bx, by, bz).sub(_vA).normalize();
    _ray.set(_vA, _vB); _ray.near = 0.06; _ray.far = maxD;
    const hits = _ray.intersectObjects(obstacles, false);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i], di = h.object.userData.doorIdx;
      if ((typeof di === 'number' && !doors[di].sealed) || !isEffectivelyVisible(h.object)) continue;
      if (outPt) outPt.copy(h.point);
      if (outNorm) { if (h.face) { _matN.getNormalMatrix(h.object.matrixWorld); outNorm.copy(h.face.normal).applyMatrix3(_matN).normalize(); } else outNorm.copy(_vB).negate(); }
      return { dist: h.distance, surface: (h.object.userData.fxSurface as 'steel' | 'console' | 'pipe') || 'steel' };
    }
    return null;
  }
  const isLosBlocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) =>
    raycastObstacles(ax, ay, az, bx, by, bz, Math.max(0.05, Math.hypot(bx - ax, by - ay, bz - az) - 0.16)) !== null;
  const boarders = createSubBoarderPool(fxGroup, isLosBlocked);

  const toggleCrouch = () => { if (equipped && !isPlayerKnocked()) crouched = !crouched; };
  const toggleAds = () => { if (equipped && !isPlayerKnocked() && reloadTimer <= 0) ads.toggle(); };
  const setAds = (on: boolean) => { if (equipped && (!on || (!isPlayerKnocked() && reloadTimer <= 0))) ads.setTarget(on); };
  const triggerReload = () => { if (equipped && !isPlayerKnocked() && reloadTimer <= 0 && ammo < perks.magSize) { medical?.cancelBandage(); medical?.cancelPlayerRevive(); ads.unscope(); reloadTimer = RELOAD_SEC * perks.adsReloadMult; reloadStage = 0; onSound?.('reload', 0); } };
  const applyLookDelta = (dx: number, dy: number, isTouch = false, onApply?: (dY: number, dP: number) => void) => {
    const m = (isTouch ? 1.0 : getMouseSensitivity()) * ads.getSensitivityMul();
    onApply?.(-THREE.MathUtils.clamp(dx, -48, 48) * (isTouch ? 0.0056 : 0.0028) * m, -THREE.MathUtils.clamp(dy, -48, 48) * (isTouch ? 0.0044 : 0.0024) * m);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!equipped || isTypingTarget(e.target)) return;
    if (e.code === 'KeyR') triggerReload();
    else if ((e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') && !e.repeat) toggleCrouch();
    else if (e.code === 'KeyV' && !e.repeat) toggleAds();
    else if (e.code === 'KeyF') fireKey = true;
  };
  const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'KeyF') fireKey = false; };
  const onMouseDown = (e: MouseEvent) => { if (!equipped || e.target !== domEl) return; if (e.button === 2) setAds(true); else if (e.button === 0) fireMouse = true; };
  const onMouseUp = (e: MouseEvent) => { if (e.button === 2) setAds(false); else fireMouse = false; };
  const onBlur = () => { fireMouse = false; fireTouch = false; fireKey = false; ads.unscope(); };

  function bindListeners(on: boolean) {
    if (on === listenersOn) return; listenersOn = on;
    const fn = on ? 'addEventListener' : 'removeEventListener';
    window[fn]('keydown', onKeyDown as EventListener); window[fn]('keyup', onKeyUp as EventListener); window[fn]('blur', onBlur);
    domEl[fn]('mousedown', onMouseDown as EventListener); window[fn]('mouseup', onMouseUp as EventListener);
  }
  function equipCarbine() {
    if (equipped) return;
    if (!camera.parent) interiorScene.add(camera);
    baseNear = camera.near || 0.08; camera.near = 0.04; camera.updateProjectionMatrix();
    if (!carbine) { carbine = createTacticalCarbineRig(); carbine.root.traverse((o) => { o.frustumCulled = false; o.layers.set(0); }); camera.add(carbine.root); }
    perks = getPerks(); applySkinToFpsCarbine(carbine.root, getEquippedSkinId());
    carbine.root.visible = true; camera.updateMatrixWorld(true);
    equipped = true; ammo = perks.magSize; reloadTimer = 0; crouched = false; eyeHeight = EYE_STAND; ads.reset(camera, ADS_HIP_FOV); bindListeners(true);
  }
  function stowCarbine() {
    medical?.cancelBandage(); equipped = false; fireMouse = false; fireTouch = false; fireKey = false; crouched = false;
    camera.near = baseNear; ads.reset(camera, baseFov); bindListeners(false);
    if (carbine) carbine.root.visible = false;
    if (camera.parent === interiorScene) interiorScene.remove(camera);
  }
  function setHatchBrokenVisual(broken: boolean, patched = false) {
    hatchLid.rotation.x = broken ? -1.48 : 0;
    hatchLid.position.set(0, broken ? 4.48 : 4.02, broken ? -2.06 : -1.4);
    hatchGlow.visible = broken;
    hatchPatch.visible = !broken && patched;
    if (broken) { _vA.set(0, 3.85, -1.4); fxPool.spawnSpark(_vA, 14); fxPool.spawnSmoke(_vA, 5, 0.35, 0.65); }
  }
  function toggleDoor(idx: number): boolean {
    const d = doors[idx]; if (!d) return false;
    d.sealed = !d.sealed; d.hits = 0; doorMeshes[idx].visible = true;
    const bar = doorMeshes[idx].userData.lockBar; if (bar) bar.visible = d.sealed;
    onSound?.('hatch'); return d.sealed;
  }
  const getNearbyDoor = (px: number, pz: number) => { for (let i = 0; i < DOOR_ZS.length; i++) if (Math.abs(px) < 1.25 && Math.abs(pz - DOOR_ZS[i]) < 1.65) return i; return -1; };
  function tryShoot() {
    if (!equipped || isPlayerKnocked() || reloadTimer > 0 || fireCd > 0 || medical?.isBandaging()) return;
    medical?.cancelPlayerRevive();
    if (ammo <= 0) { triggerReload(); return; }
    const crMul = ads.getSpreadRecoilMul(crouched), rMul = crMul * perks.recoilMult, sMul = crMul * perks.swayMult;
    ammo--; fireCd = 0.115; recoil = 1.0 * rMul; recoilPitch = Math.min(0.11, recoilPitch + 0.011 * rMul);
    recoilYaw = THREE.MathUtils.clamp(recoilYaw + (Math.random() - 0.5) * 0.01 * rMul, -0.03, 0.03);
    const spread = (0.001 + spreadBloom) * sMul; spreadBloom = Math.min(0.032, spreadBloom + 0.005 * sMul); muzzleLightT = 0.045; onSound?.('smg');
    camera.updateMatrixWorld(true); camera.getWorldPosition(_wOrig); camera.getWorldDirection(_wDir); boarders.notifySound(_wOrig.x, _wOrig.z, 10.0);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion); _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _wDir.addScaledVector(_right, (Math.random() - 0.5) * spread).addScaledVector(_up, (Math.random() - 0.5) * spread).normalize();
    if (carbine) { carbine.triggerMuzzleFlash(Math.random() * Math.PI * 2, 0.9); carbine.getMuzzleWorldPos(_muz); carbine.getEjectWorldPos(_ej); fxPool.spawnSmoke(_muz, 1, 0.65, 0.18); fxPool.spawnCasing(_ej, _right, _up); }
    else _muz.copy(_wOrig).addScaledVector(_wDir, 0.45);
    _vB.copy(_wOrig).addScaledVector(_wDir, 40);
    const obs = raycastObstacles(_wOrig.x, _wOrig.y, _wOrig.z, _vB.x, _vB.y, _vB.z, 40, _hitPt, _vNorm);
    let bestIdx = -1, bestT = obs ? obs.dist : 40, isHead = false;
    for (let i = 0; i < boarders.pool.length; i++) {
      const b = boarders.pool[i]; if (!b.spawned || !b.alive) continue;
      const gTop = 1.62 - b.crouchBlend * 0.6, t = (b.x - _wOrig.x) * _wDir.x + (b.y + gTop * 0.58 - _wOrig.y) * _wDir.y + (b.z - _wOrig.z) * _wDir.z;
      if (t < 0.25 || t >= bestT) continue;
      const px = _wOrig.x + _wDir.x * t, py = _wOrig.y + _wDir.y * t, pz = _wOrig.z + _wDir.z * t, hD = Math.hypot(px - b.x, pz - b.z);
      const head = hD <= 0.26 && Math.abs(py - (b.y + gTop - 0.12)) <= 0.23;
      if (head || (hD <= 0.44 && py >= b.y && py <= b.y + gTop)) { bestIdx = i; bestT = t; isHead = head; }
    }
    if (bestIdx >= 0) {
      _vA.copy(_wOrig).addScaledVector(_wDir, bestT); fxPool.spawnTracer(_muz, _vA); fxPool.spawnGreenPuff(_vA, isHead);
      const wasAlive = Boolean(boarders.pool[bestIdx]?.alive);
      boarders.applyDamage(bestIdx, Math.round(isHead ? 44 * perks.headshotMult : 28), _wOrig.x, _wOrig.z);
      if (isHead) trackContractEvent('headshot', 1);
      if (wasAlive && !boarders.pool[bestIdx]?.alive) recordPartialEvent('kill');
      if (perks.staggerBonus > 0 && boarders.pool[bestIdx]) { boarders.pool[bestIdx].flinch = 1.0; boarders.pool[bestIdx].fireCd = Math.max(boarders.pool[bestIdx].fireCd, perks.staggerBonus); }
      hitFlash = 1.0; hitHeadshot = isHead; onSound?.('hitmarker', isHead);
    } else if (obs) {
      fxPool.spawnTracer(_muz, _hitPt);
      if (obs.surface === 'console') fxPool.spawnConsoleHit(_hitPt, _vNorm, _wDir); else if (obs.surface === 'pipe') fxPool.spawnPipeHit(_hitPt, _vNorm); else fxPool.spawnSteelHit(_hitPt, _vNorm, _wDir);
      onSound?.('steelHit');
    } else fxPool.spawnTracer(_muz, _vB);
    if (ammo === 0) triggerReload();
  }
  function update(dt: number, elapsed: number, px: number, pz: number, moving: boolean, inScope: boolean): { cleared: boolean; crewLost: boolean; hud: SubCombatHudState } {
    if (hatchGlow.visible) { smokeTick -= dt; if (smokeTick <= 0) { smokeTick = 0.42; _vA.set(0, 3.88, -1.4); fxPool.spawnSmoke(_vA, 1, -0.35, 0.55); } }
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i]; d.openT = THREE.MathUtils.damp(d.openT, d.sealed ? 0 : 1, 11, dt);
      doorMeshes[i].position.x = d.openT * 1.52; doorMeshes[i].visible = d.openT < 0.92 || d.sealed;
      const bar = doorMeshes[i].userData.lockBar; if (bar) bar.visible = d.sealed;
    }
    if (muzzleLightT > 0) muzzleLightT -= dt; if (fireCd > 0) fireCd -= dt;
    const knocked = isPlayerKnocked(), reloadDur = RELOAD_SEC * perks.adsReloadMult;
    if (knocked) { ads.unscope(); reloadTimer = 0; }
    if (reloadTimer > 0) { reloadTimer -= dt; if (reloadStage === 0 && reloadTimer <= reloadDur * 0.52) { reloadStage = 1; onSound?.('reload', 1); } if (reloadTimer <= 0) { ammo = perks.magSize; reloadTimer = 0; reloadStage = 0; onSound?.('reload', 2); } }
    recoil = Math.max(0, recoil - dt * 10); recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 8, dt); recoilYaw = THREE.MathUtils.damp(recoilYaw, 0, 9, dt); spreadBloom = THREE.MathUtils.damp(spreadBloom, 0, 5.2, dt);
    hitFlash = Math.max(0, hitFlash - dt * 8.2); hurtFlash = Math.max(0, hurtFlash - dt * 3.0);
    eyeHeight = THREE.MathUtils.damp(eyeHeight, knocked ? EYE_CRAWL : crouched ? EYE_CROUCH : EYE_STAND, knocked ? 8 : 14, dt);
    bobPhase += moving ? dt * (knocked ? 4.2 : crouched ? 6.5 : 9.8) : dt * 1.3;
    bandageDip = THREE.MathUtils.damp(bandageDip, medical?.isBandaging() ? 1 : 0, 12, dt);
    if (moving && !crouched && raidActive) boarders.notifySound(px, pz, 10.0);
    if (equipped && !inScope && !knocked && (fireMouse || fireTouch || fireKey)) tryShoot();
    const adsW = equipped && !inScope && !knocked && !medical?.isBandaging() ? ads.update(dt / perks.adsReloadMult, camera, reloadTimer > 0) : 0;
    if (carbine) {
      carbine.root.visible = equipped && !inScope && !knocked;
      if (carbine.root.visible) { carbine.root.position.set(bandageDip * 0.14, -bandageDip * 0.24, 0); carbine.root.rotation.set(-bandageDip * 0.44, -bandageDip * 0.26, -bandageDip * 0.36); carbine.setRecoil(recoil, reloadTimer > 0 ? 1 - reloadTimer / reloadDur : 0, Math.cos(bobPhase * 0.5) * (moving ? 0.01 : 0.002) * perks.swayMult, Math.abs(Math.sin(bobPhase)) * (moving ? 0.012 : 0.003) * perks.swayMult - (crouched ? 0.04 * (1 - adsW) : 0), muzzleLightT > 0, adsW); }
    }
    if (medical) { const u = (hurtFlash > 0.05 || !crouched || knocked) ? 0 : (Number((globalThis as any).__swsSubUnhit || 0) + dt); (globalThis as any).__swsSubUnhit = u; if (u >= 3 && getFleetPerks().fieldRecovery && medical.squad[0].hp < medical.squad[0].maxHp) medical.squad[0].hp = Math.min(medical.squad[0].maxHp, medical.squad[0].hp + 4 * dt); medical.syncToSubSquad(subSquadHealth); }
    let cleared = false, crewLost = false;
    if (raidActive || hasDownedCrew()) {
      for (let i = 0; i < boarders.pool.length && i < 6; i++) { const b = boarders.pool[i]; enemyBuf[i].x = b.x; enemyBuf[i].z = b.z; enemyBuf[i].alive = raidActive && b.spawned && b.alive; }
      reviveAi?.update(dt, px, pz, enemyBuf, isLosBlocked, (di) => { if (doors[di]?.sealed) toggleDoor(di); }, raidActive);
      targetsBuf[0].x = px; targetsBuf[0].z = pz; targetsBuf[0].hp = subSquadHealth[0].hp; targetsBuf[0].downed = subSquadHealth[0].downed;
      for (let i = 1; i < 4; i++) {
        const rs = reviveAi?.states[i - 1];
        if (rs) { targetsBuf[i].x = rs.x; targetsBuf[i].z = rs.z; targetsBuf[i].stationary = rs.pose === 'idle'; allyGuns[i - 1].root.position.set(rs.x + Math.sin(rs.yaw) * 0.25, 1.15, rs.z + Math.cos(rs.yaw) * 0.25); allyGuns[i - 1].root.rotation.y = rs.yaw; }
        targetsBuf[i].hp = subSquadHealth[i].hp; targetsBuf[i].downed = subSquadHealth[i].downed;
        allyGuns[i - 1].root.visible = raidActive && !subSquadHealth[i].downed && (!rs || (rs.pose !== 'reviving' && rs.pose !== 'downed'));
        if (raidActive && rs?.wantsShot) { _vA.set(rs.x, 1.22, rs.z); _vB.set(rs.shotX, 1.2, rs.shotZ); fxPool.spawnTracer(_vA, _vB); onSound?.('enemySmg', 9); }
      }
    } else reviveAi?.update(dt, px, pz, enemyBuf, isLosBlocked, undefined, false);
    if (raidActive) {
      const bRes = boarders.update(dt, elapsed, targetsBuf, doors); raidersAlive = bRes.aliveCount; raidersTotal = bRes.total; const stats = boarders.getHitStats();
      for (let i = 0; i < boarders.pool.length; i++) {
        const b = boarders.pool[i]; if (!b.active || !b.alive || !b.spawned) continue;
        if (b.wantsDoorHit >= 0) { const d = doors[b.wantsDoorHit]; d.hits++; onSound?.('steelHit'); onShake?.(0.22); _vA.set(0, 1.1, d.z); fxPool.spawnSpark(_vA, 6); if (d.hits >= 3) { d.sealed = false; d.hits = 0; onSound?.('hatch'); } }
        if (b.wantsFire) {
          const ti = b.targetId === 'player' ? 0 : b.targetId === 'helmsman' ? 1 : b.targetId === 'sonar' ? 2 : 3, m = subSquadHealth[ti], tgt = targetsBuf[ti];
          _vA.set(b.x, 1.28, b.z); _vB.set(tgt.x, ti === 0 && crouched ? 0.92 : 1.25, tgt.z); fxPool.spawnTracer(_vA, _vB); onSound?.('enemySmg', Math.hypot(tgt.x - b.x, tgt.z - b.z));
          if (!m.downed && Math.random() < stats.acc) { if (medical) { medical.applyDamage(ti, stats.dmg); medical.syncToSubSquad(subSquadHealth); } else { m.hp = Math.max(0, m.hp - stats.dmg); if (m.hp <= 0) m.downed = true; } if (ti === 0) hurtFlash = 1.0; }
        }
      }
      allyFireCd -= dt;
      if (allyFireCd <= 0) {
        allyFireCd = 0.56;
        for (let ai = 1; ai < 4; ai++) {
          const rs = reviveAi?.states[ai - 1]; if (subSquadHealth[ai].downed || rs?.pose === 'reviving') continue; const at = targetsBuf[ai];
          for (let bi = 0; bi < boarders.pool.length; bi++) {
            const b = boarders.pool[bi]; if (!b.spawned || !b.alive || isLosBlocked(at.x, 1.25, at.z, b.x, 1.2, b.z)) continue;
            if (rs) rs.yaw = Math.atan2(b.x - at.x, b.z - at.z); _vA.set(at.x, 1.22, at.z); _vB.set(b.x, 1.2, b.z);
            fxPool.spawnTracer(_vA, _vB); fxPool.spawnSpark(_vA, 2);
            if (Math.random() < 0.72) { boarders.applyDamage(bi, 14, at.x, at.z); fxPool.spawnGreenPuff(_vB, false); } onSound?.('enemySmg', 9); break;
          }
        }
      }
      if (medical ? medical.isTrueWipe() : subSquadHealth.every((m) => m.downed || m.hp <= 0)) { crewLost = true; raidActive = false; }
      else if (raidersAlive === 0) { cleared = true; raidActive = false; for (const g of allyGuns) g.root.visible = false; }
    }
    fxPool.update(dt); const nd = getNearbyDoor(px, pz);
    return { cleared, crewLost, hud: { ammo, magSize: perks.magSize, reloading: reloadTimer > 0, crouched, adsActive: ads.isActive(), adsWeight: adsW, hitFlash, hitHeadshot, hurtFlash, raidersAlive, raidersTotal, nearDoorIdx: nd, nearDoorSealed: nd >= 0 ? doors[nd].sealed : false, playerHp: subSquadHealth[0].hp } };
  }
  function pushHealthBars(hbs: HealthBarSystem, cam: THREE.Camera) {
    if (!raidActive && !hasDownedCrew()) return; cam.getWorldPosition(_wOrig);
    if (raidActive) for (let i = 0; i < boarders.pool.length; i++) { const b = boarders.pool[i]; if (!b.spawned || !b.alive) continue; _headPos.set(b.x, b.y + 1.66 - b.crouchBlend * 0.5 + 0.35, b.z); hbs.pushWorldBar(_headPos, cam, b.hp / b.maxHp, 'enemy', isLosBlocked(_wOrig.x, _wOrig.y, _wOrig.z, _headPos.x, _headPos.y - 0.25, _headPos.z)); }
    for (let i = 1; i < 4; i++) {
      const mm = medical?.squad[i], m = subSquadHealth[i], t = targetsBuf[i]; if (mm?.bledOut) continue;
      _headPos.set(t.x, (mm?.downed ? 0.92 : i === 3 ? 1.62 : 1.48) + 0.35, t.z);
      const occ = isLosBlocked(_wOrig.x, _wOrig.y, _wOrig.z, _headPos.x, _headPos.y - 0.2, _headPos.z);
      if (mm?.downed) hbs.pushDownedBadge(_headPos, cam, mm.bleedoutSec, occ); else if (m.hp < 99.9 && m.hp > 0) hbs.pushWorldBar(_headPos, cam, m.hp / m.maxHp, 'ally', occ);
    }
  }
  const getClosedDoorZs = () => { closedZsBuf.length = 0; for (let i = 0; i < doors.length; i++) if (doors[i].sealed) closedZsBuf.push(doors[i].z); return closedZsBuf; };
  function startRaid(diff: string, isCoop: boolean) { raidActive = true; reviveAi?.setMode('sub'); setHatchBrokenVisual(true, false); boarders.startRaid(diff, isCoop); }
  function reset() { raidActive = false; stowCarbine(); boarders.reset(); fxPool.reset(); resetSubSquadHealth(); reviveAi?.reset(); setHatchBrokenVisual(false, false); for (const d of doors) { d.sealed = false; d.hits = 0; d.openT = 1; } for (const dm of doorMeshes) { dm.visible = false; if (dm.userData.lockBar) dm.userData.lockBar.visible = false; } for (const g of allyGuns) g.root.visible = false; }
  function dispose() { unsubSkin(); reset(); boarders.dispose(); fxPool.dispose(); if (carbine) { camera.remove(carbine.root); carbine.dispose(); carbine = null; } props.dispose(); interiorScene.remove(fxGroup); }
  return { equipCarbine, stowCarbine, setHatchBrokenVisual, startRaid, toggleDoor, getNearbyDoor, getClosedDoorZs, applyLookDelta, triggerReload, toggleCrouch, toggleAds, setAds, update, pushHealthBars, reset, dispose, setTouchFire: (on: boolean) => { fireTouch = on; }, isEquipped: () => equipped, isRaidActive: () => raidActive, needsCrewPoses: () => raidActive || hasDownedCrew(), getEyeOffset: () => eyeHeight - EYE_STAND, getRecoilOffsets: () => ({ pitch: recoilPitch + recoil * 0.014, yaw: recoilYaw }), spawnPatchSparks: () => { _vA.set(0, 3.85, -1.4); fxPool.spawnSpark(_vA, 4); } };
}
