import * as THREE from 'three';
import { createTacticalCarbineRig, type SmgRig } from './playerViewmodel.ts';
import { createBulletFx } from './bulletFx.ts';
import { createAdsController, ADS_HIP_FOV } from '../weapons/adsController.ts';
import { createThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { createSubBoarderPool, DOOR_ZS, type DoorState, type SquadTarget } from './subBoarderAi.ts';
import { STATIONS } from './crewPoses.js';
import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts';

export interface SquadMemberHealth { id: 'player' | 'helmsman' | 'sonar' | 'torpedo'; name: string; hp: number; maxHp: number; downed: boolean; }
/** Exported Part 4 hook: wire Squad HP Strip, Knocked-crawl/Revive & First Aid Box directly onto this array. */
export const subSquadHealth: SquadMemberHealth[] = [
  { id: 'player', name: 'Captain', hp: 100, maxHp: 100, downed: false },
  { id: 'helmsman', name: 'Helmsman', hp: 100, maxHp: 100, downed: false },
  { id: 'sonar', name: 'Sonar Op', hp: 100, maxHp: 100, downed: false },
  { id: 'torpedo', name: 'Torpedo Mate', hp: 100, maxHp: 100, downed: false },
];
export function resetSubSquadHealth() { for (const m of subSquadHealth) { m.hp = m.maxHp; m.downed = false; } }
export interface SubCombatHudState {
  ammo: number; magSize: number; reloading: boolean; crouched: boolean; adsActive: boolean; adsWeight: number;
  hitFlash: number; hitHeadshot: boolean; hurtFlash: number; raidersAlive: number; raidersTotal: number;
  nearDoorIdx: number; nearDoorSealed: boolean; playerHp: number;
}
const MAG_SIZE = 24, RELOAD_SEC = 1.2, EYE_STAND = 1.66, EYE_CROUCH = 1.06;
const _ray = new THREE.Raycaster(), _wOrig = new THREE.Vector3(), _wDir = new THREE.Vector3();
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _muz = new THREE.Vector3(), _ej = new THREE.Vector3();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vNorm = new THREE.Vector3(), _hitPt = new THREE.Vector3(), _matN = new THREE.Matrix3();

function tagInteriorSurface(obj: THREE.Object3D): 'steel' | 'console' | 'pipe' {
  const p = obj.position, m = (obj as THREE.Mesh).material as any, col = m?.color?.getHex?.() ?? 0;
  if (p.y >= 2.9 && (col === 0x992b26 || col === 0xb88620 || col === 0x45525e)) return 'pipe';
  if (m?.emissiveMap || (col === 0x2c3742 && p.z > -5.5 && p.z < 0.8 && Math.abs(p.x) > 0.9)) return 'console';
  return 'steel';
}

/** Inside-submarine 5-room FPS gunplay, lockable bulkhead doors, strict ballistic occlusion & allied crew defense. */
export function createSubInteriorCombat(
  interiorScene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement,
  onSound?: (k: string, a?: any) => void, onShake?: (amt: number) => void,
) {
  const fxGroup = new THREE.Group(); fxGroup.name = 'sub_defense_fx'; interiorScene.add(fxGroup);
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const obstacles: THREE.Mesh[] = [];
  interiorScene.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as any;
    if (!m.isMesh || !m.geometry || m.name === 'enemy_raider_rhib') return;
    if (mat?.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.5) return;
    if (!m.userData.fxSurface) m.userData.fxSurface = tagInteriorSurface(m);
    obstacles.push(m);
  });

  const doors: DoorState[] = DOOR_ZS.map((z, idx) => ({ idx, z, sealed: false, hits: 0, breachTimer: 0, openT: 1 }));
  const doorMat = trk(new THREE.MeshStandardMaterial({ color: 0x3f4d5b, roughness: 0.44, metalness: 0.78 }));
  const stripeMat = trk(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.25 }));
  const doorGeo = trk(new THREE.BoxGeometry(1.52, 2.08, 0.16));
  const doorMeshes = doors.map((d) => {
    const dm = new THREE.Mesh(doorGeo, doorMat);
    dm.position.set(1.52, 1.08, d.z); dm.userData.fxSurface = 'steel'; dm.visible = false;
    dm.add(new THREE.Mesh(trk(new THREE.BoxGeometry(1.38, 0.14, 0.19)), stripeMat));
    fxGroup.add(dm); obstacles.push(dm); return dm;
  });
  const hatchLid = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 16)), doorMat);
  hatchLid.position.set(0, 4.02, -1.4); hatchLid.userData.fxSurface = 'steel'; fxGroup.add(hatchLid);
  const hatchGlow = new THREE.Mesh(trk(new THREE.CircleGeometry(0.56, 16)), trk(new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, side: THREE.DoubleSide })));
  hatchGlow.rotation.x = Math.PI / 2; hatchGlow.position.set(0, 4.24, -1.4); hatchGlow.visible = false; fxGroup.add(hatchGlow);
  const allyGuns = [STATIONS.helmSeated, STATIONS.sonar, STATIONS.torpedo].map((st) => {
    const c = createThirdPersonCarbine(0.92); c.root.position.set(st.x, 1.15, st.z + (st.z < -10 ? 0.35 : -0.35));
    c.root.visible = false; fxGroup.add(c.root); return c;
  });

  const fxPool = createBulletFx(fxGroup, interiorScene, camera, 0.0), ads = createAdsController();
  let carbine: SmgRig | null = null, equipped = false, raidActive = false, baseFov = camera.fov || 64;
  let ammo = MAG_SIZE, reloadTimer = 0, reloadStage = 0, fireCd = 0, muzzleLightT = 0;
  let crouched = false, eyeHeight = EYE_STAND, recoil = 0, recoilPitch = 0, recoilYaw = 0, spreadBloom = 0;
  let hitFlash = 0, hitHeadshot = false, hurtFlash = 0, bobPhase = 0, fireMouse = false, fireTouch = false, fireKey = false;
  let allyFireCd = 0.7, smokeTick = 0, listenersOn = false, raidersAlive = 0, raidersTotal = 0;
  const closedZsBuf: number[] = [];
  const targetsBuf: SquadTarget[] = [
    { id: 'player', x: 0, z: 1.4, hp: 100, maxHp: 100, downed: false, stationary: false },
    { id: 'helmsman', x: STATIONS.helmSeated.x, z: STATIONS.helmSeated.z, hp: 100, maxHp: 100, downed: false, stationary: true },
    { id: 'sonar', x: STATIONS.sonar.x, z: STATIONS.sonar.z, hp: 100, maxHp: 100, downed: false, stationary: true },
    { id: 'torpedo', x: STATIONS.torpedo.x, z: STATIONS.torpedo.z, hp: 100, maxHp: 100, downed: false, stationary: true },
  ];

  function raycastObstacles(ax: number, ay: number, az: number, bx: number, by: number, bz: number, maxD: number, outPt?: THREE.Vector3, outNorm?: THREE.Vector3) {
    _vA.set(ax, ay, az); _vB.set(bx, by, bz).sub(_vA).normalize();
    _ray.set(_vA, _vB); _ray.near = 0.08; _ray.far = maxD;
    const hits = _ray.intersectObjects(obstacles, false);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]; if (!h.object.visible) continue;
      if (outPt) outPt.copy(h.point);
      if (outNorm) { if (h.face) { _matN.getNormalMatrix(h.object.matrixWorld); outNorm.copy(h.face.normal).applyMatrix3(_matN).normalize(); } else outNorm.copy(_vB).negate(); }
      return { dist: h.distance, surface: (h.object.userData.fxSurface as 'steel' | 'console' | 'pipe') || 'steel' };
    }
    return null;
  }
  const isLosBlocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) =>
    raycastObstacles(ax, ay, az, bx, by, bz, Math.hypot(bx - ax, by - ay, bz - az) - 0.15) !== null;
  const boarders = createSubBoarderPool(fxGroup, isLosBlocked);

  const toggleCrouch = () => { if (equipped) crouched = !crouched; };
  const toggleAds = () => { if (equipped && reloadTimer <= 0) ads.toggle(); };
  const setAds = (on: boolean) => { if (equipped && (!on || reloadTimer <= 0)) ads.setTarget(on); };
  const triggerReload = () => { if (equipped && reloadTimer <= 0 && ammo < MAG_SIZE) { ads.unscope(); reloadTimer = RELOAD_SEC; reloadStage = 0; onSound?.('reload', 0); } };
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
    if (!carbine) { carbine = createTacticalCarbineRig(); camera.add(carbine.root); }
    carbine.root.visible = true; equipped = true; ammo = MAG_SIZE; reloadTimer = 0; crouched = false;
    eyeHeight = EYE_STAND; ads.reset(camera, ADS_HIP_FOV); bindListeners(true);
  }
  function stowCarbine() {
    equipped = false; fireMouse = false; fireTouch = false; fireKey = false; crouched = false;
    ads.reset(camera, baseFov); bindListeners(false); if (carbine) carbine.root.visible = false;
  }
  function setHatchBrokenVisual(broken: boolean) {
    hatchLid.rotation.x = broken ? -1.42 : 0; hatchLid.position.set(0, broken ? 4.46 : 4.02, broken ? -2.02 : -1.4); hatchGlow.visible = broken;
    if (broken) { _vA.set(0, 3.85, -1.4); fxPool.spawnSpark(_vA, 14); fxPool.spawnSmoke(_vA, 5, 0.35, 0.65); }
  }
  function toggleDoor(idx: number): boolean {
    const d = doors[idx]; if (!d) return false;
    d.sealed = !d.sealed; d.hits = 0; doorMeshes[idx].visible = true; onSound?.('hatch'); return d.sealed;
  }
  const getNearbyDoor = (px: number, pz: number) => { for (let i = 0; i < DOOR_ZS.length; i++) if (Math.abs(px) < 1.25 && Math.abs(pz - DOOR_ZS[i]) < 1.65) return i; return -1; };

  function tryShoot() {
    if (!equipped || reloadTimer > 0 || fireCd > 0) return;
    if (ammo <= 0) { triggerReload(); return; }
    const crMul = ads.getSpreadRecoilMul(crouched);
    ammo--; fireCd = 0.115; recoil = 1.0 * crMul; recoilPitch = Math.min(0.11, recoilPitch + 0.011 * crMul);
    recoilYaw = THREE.MathUtils.clamp(recoilYaw + (Math.random() - 0.5) * 0.01 * crMul, -0.03, 0.03);
    const spread = (0.001 + spreadBloom) * crMul; spreadBloom = Math.min(0.032, spreadBloom + 0.005); muzzleLightT = 0.045; onSound?.('smg');
    camera.getWorldPosition(_wOrig); camera.getWorldDirection(_wDir);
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
      if (t < 0.3 || t >= bestT) continue;
      const px = _wOrig.x + _wDir.x * t, py = _wOrig.y + _wDir.y * t, pz = _wOrig.z + _wDir.z * t, hD = Math.hypot(px - b.x, pz - b.z);
      const head = hD <= 0.25 && Math.abs(py - (b.y + gTop - 0.12)) <= 0.22;
      if (head || (hD <= 0.42 && py >= b.y && py <= b.y + gTop)) { bestIdx = i; bestT = t; isHead = head; }
    }
    if (bestIdx >= 0) {
      _vA.copy(_wOrig).addScaledVector(_wDir, bestT); fxPool.spawnTracer(_muz, _vA); fxPool.spawnGreenPuff(_vA, isHead);
      boarders.applyDamage(bestIdx, isHead ? 44 : 28); hitFlash = 1.0; hitHeadshot = isHead; onSound?.('hitmarker', isHead);
    } else if (obs) {
      fxPool.spawnTracer(_muz, _hitPt);
      if (obs.surface === 'console') fxPool.spawnConsoleHit(_hitPt, _vNorm, _wDir);
      else if (obs.surface === 'pipe') fxPool.spawnPipeHit(_hitPt, _vNorm);
      else fxPool.spawnSteelHit(_hitPt, _vNorm, _wDir);
      onSound?.('steelHit');
    } else fxPool.spawnTracer(_muz, _vB);
    if (ammo === 0) triggerReload();
  }

  function update(dt: number, elapsed: number, px: number, pz: number, moving: boolean, inScope: boolean): { cleared: boolean; crewLost: boolean; hud: SubCombatHudState } {
    if (hatchGlow.visible) { smokeTick -= dt; if (smokeTick <= 0) { smokeTick = 0.45; _vA.set(0, 3.88, -1.4); fxPool.spawnSmoke(_vA, 1, -0.35, 0.55); } }
    for (let i = 0; i < doors.length; i++) { const d = doors[i]; d.openT = THREE.MathUtils.damp(d.openT, d.sealed ? 0 : 1, 11, dt); doorMeshes[i].position.x = d.openT * 1.52; doorMeshes[i].visible = d.openT < 0.98 || d.sealed; }
    if (muzzleLightT > 0) muzzleLightT -= dt; if (fireCd > 0) fireCd -= dt;
    if (reloadTimer > 0) { reloadTimer -= dt; if (reloadStage === 0 && reloadTimer <= RELOAD_SEC * 0.52) { reloadStage = 1; onSound?.('reload', 1); } if (reloadTimer <= 0) { ammo = MAG_SIZE; reloadTimer = 0; reloadStage = 0; onSound?.('reload', 2); } }
    recoil = Math.max(0, recoil - dt * 10); recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 8, dt); recoilYaw = THREE.MathUtils.damp(recoilYaw, 0, 9, dt); spreadBloom = THREE.MathUtils.damp(spreadBloom, 0, 5.2, dt);
    hitFlash = Math.max(0, hitFlash - dt * 8.2); hurtFlash = Math.max(0, hurtFlash - dt * 3.0);
    eyeHeight = THREE.MathUtils.damp(eyeHeight, crouched ? EYE_CROUCH : EYE_STAND, 14, dt); bobPhase += moving ? dt * (crouched ? 6.5 : 9.8) : dt * 1.3;
    if (equipped && !inScope && (fireMouse || fireTouch || fireKey)) tryShoot();
    const adsW = equipped && !inScope ? ads.update(dt, camera, reloadTimer > 0) : 0;
    if (carbine) {
      carbine.root.visible = equipped && !inScope;
      if (carbine.root.visible) carbine.setRecoil(recoil, reloadTimer > 0 ? 1 - reloadTimer / RELOAD_SEC : 0, Math.cos(bobPhase * 0.5) * (moving ? 0.01 : 0.002), Math.abs(Math.sin(bobPhase)) * (moving ? 0.012 : 0.003) - (crouched ? 0.04 : 0), muzzleLightT > 0, adsW);
    }
    let cleared = false, crewLost = false;
    if (raidActive) {
      targetsBuf[0].x = px; targetsBuf[0].z = pz; targetsBuf[0].hp = subSquadHealth[0].hp; targetsBuf[0].downed = subSquadHealth[0].downed;
      for (let i = 1; i < 4; i++) { targetsBuf[i].hp = subSquadHealth[i].hp; targetsBuf[i].downed = subSquadHealth[i].downed; allyGuns[i - 1].root.visible = !subSquadHealth[i].downed; }
      const bRes = boarders.update(dt, elapsed, targetsBuf, doors, camera.quaternion); raidersAlive = bRes.aliveCount; raidersTotal = bRes.total;
      const stats = boarders.getHitStats();
      for (let i = 0; i < boarders.pool.length; i++) {
        const b = boarders.pool[i]; if (!b.active || !b.alive || !b.spawned) continue;
        if (b.wantsDoorHit >= 0) { const d = doors[b.wantsDoorHit]; d.hits++; onSound?.('steelHit'); onShake?.(0.22); _vA.set(0, 1.1, d.z); fxPool.spawnSpark(_vA, 6); if (d.hits >= 3) { d.sealed = false; d.hits = 0; onSound?.('hatch'); } }
        if (b.wantsFire) {
          const ti = b.targetId === 'player' ? 0 : b.targetId === 'helmsman' ? 1 : b.targetId === 'sonar' ? 2 : 3;
          const m = subSquadHealth[ti], tgt = targetsBuf[ti];
          _vA.set(b.x, 1.28, b.z); _vB.set(tgt.x, ti === 0 && crouched ? 0.92 : 1.25, tgt.z); fxPool.spawnTracer(_vA, _vB); onSound?.('enemySmg', Math.hypot(tgt.x - b.x, tgt.z - b.z));
          if (!m.downed && Math.random() < stats.acc) { m.hp = Math.max(0, m.hp - stats.dmg); if (ti === 0) hurtFlash = 1.0; if (m.hp <= 0) m.downed = true; }
        }
      }
      allyFireCd -= dt;
      if (allyFireCd <= 0) {
        allyFireCd = 0.85;
        for (let ai = 1; ai < 4; ai++) {
          if (subSquadHealth[ai].downed) continue; const at = targetsBuf[ai];
          for (let bi = 0; bi < boarders.pool.length; bi++) {
            const b = boarders.pool[bi]; if (!b.spawned || !b.alive || isLosBlocked(at.x, 1.25, at.z, b.x, 1.2, b.z)) continue;
            _vA.set(at.x, 1.22, at.z); _vB.set(b.x, 1.2, b.z); fxPool.spawnTracer(_vA, _vB);
            if (Math.random() < 0.55) { boarders.applyDamage(bi, 10); fxPool.spawnGreenPuff(_vB, false); }
            onSound?.('enemySmg', 9); break;
          }
        }
      }
      let standing = 0; for (const m of subSquadHealth) if (!m.downed && m.hp > 0) standing++;
      if (standing === 0) { crewLost = true; raidActive = false; } else if (raidersAlive === 0) { cleared = true; raidActive = false; for (const g of allyGuns) g.root.visible = false; }
    }
    fxPool.update(dt);
    const nd = getNearbyDoor(px, pz);
    return { cleared, crewLost, hud: { ammo, magSize: MAG_SIZE, reloading: reloadTimer > 0, crouched, adsActive: ads.isActive(), adsWeight: adsW, hitFlash, hitHeadshot, hurtFlash, raidersAlive, raidersTotal, nearDoorIdx: nd, nearDoorSealed: nd >= 0 ? doors[nd].sealed : false, playerHp: subSquadHealth[0].hp } };
  }
  const getClosedDoorZs = () => { closedZsBuf.length = 0; for (let i = 0; i < doors.length; i++) if (doors[i].sealed) closedZsBuf.push(doors[i].z); return closedZsBuf; };
  function startRaid(diff: string, isCoop: boolean) { raidActive = true; setHatchBrokenVisual(true); boarders.startRaid(diff, isCoop); }
  function reset() { raidActive = false; stowCarbine(); boarders.reset(); fxPool.reset(); resetSubSquadHealth(); setHatchBrokenVisual(false); for (const d of doors) { d.sealed = false; d.hits = 0; d.openT = 1; } for (const dm of doorMeshes) dm.visible = false; for (const g of allyGuns) g.root.visible = false; }
  function dispose() { reset(); boarders.dispose(); fxPool.dispose(); if (carbine) { camera.remove(carbine.root); carbine.dispose(); carbine = null; } for (const g of allyGuns) g.dispose(); interiorScene.remove(fxGroup); disposables.forEach((d) => d.dispose()); }
  return { equipCarbine, stowCarbine, setHatchBrokenVisual, startRaid, toggleDoor, getNearbyDoor, getClosedDoorZs, applyLookDelta, triggerReload, toggleCrouch, toggleAds, setAds, update, reset, dispose, setTouchFire: (on: boolean) => { fireTouch = on; }, isEquipped: () => equipped, isRaidActive: () => raidActive, getEyeOffset: () => eyeHeight - EYE_STAND, getRecoilOffsets: () => ({ pitch: recoilPitch + recoil * 0.014, yaw: recoilYaw }), spawnPatchSparks: () => { _vA.set(0, 3.85, -1.4); fxPool.spawnSpark(_vA, 4); } };
}
