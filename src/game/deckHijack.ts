import * as THREE from 'three';
import { createSmgViewmodel, buildArmoredGuard, type GuardActor, type SmgViewmodel } from './deckProps.ts';
import { createBulletFx } from './bulletFx.ts';
import { DECK_CRATE_SLOTS, raycastDeckObstacle, pushOutDeckProps } from './deckCollision.ts';
import type { createDeckCrewAI } from './deckCrewAI.ts';
import { BRIDGE_DECK_Y, CHAIR_POS, type createWarshipBridge } from './warshipBridge.ts';
import type { LightPool } from './lightPool.ts';

const DECK_Y = BRIDGE_DECK_Y, EYE_H = 1.65, MAG_SIZE = 24, RELOAD_SEC = 1.2;
const GUARD_SLOTS: readonly [number, number][] = [[-1.6, 10.6], [1.7, 7.4], [-1.5, 2.8], [1.6, 2.4], [0.0, 0.2]];
const DIFF_CFG = {
  easy: { guards: 3, hp: 62, cd: 2.35, acc: 0.36, dmg: 5 },
  normal: { guards: 4, hp: 78, cd: 1.85, acc: 0.48, dmg: 6 },
  hard: { guards: 5, hp: 92, cd: 1.45, acc: 0.58, dmg: 8 },
} as const;
const _m4 = new THREE.Matrix4(), _invShip = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _v3 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s3 = new THREE.Vector3();
const _obsHit = new THREE.Vector3(), _obsNorm = new THREE.Vector3();
const _lOrig = new THREE.Vector3(), _lDir = new THREE.Vector3(), _wOrig = new THREE.Vector3(), _wDir = new THREE.Vector3();
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _muz = new THREE.Vector3(), _ej = new THREE.Vector3();
const _proj = new THREE.Vector3(), _eOrig = new THREE.Vector3(), _eDir = new THREE.Vector3();
export interface HijackHudState { hpPct: number; guardsAlive: number; guardsTotal: number; ammo: number; magSize: number; reloading: boolean; hitFlash: number; hitHeadshot: boolean; hurtFlash: number; bridgeReady: boolean; canCapture: boolean; capturePct: number; wpX: number; wpY: number; wpOnScreen: boolean; wpLabel: string; }
export interface BridgePose { px: number; pz: number; yaw: number; pitch: number; }

export function createDeckHijack(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement,
  bridge: ReturnType<typeof createWarshipBridge>, crewAI: ReturnType<typeof createDeckCrewAI>,
  onSound?: (k: string, a?: any) => void, onCallout?: (text: string) => void, lightPool?: LightPool
) {
  let active = false, ship: any = null, difficulty: 'easy' | 'normal' | 'hard' = 'normal', elapsed = 0, savedNear = 0.5;
  let px = 0, pz = 18.2, yaw = 0, pitch = -0.02, hp = 100, ammo = MAG_SIZE, reloadTimer = 0, fireCd = 0;
  let recoil = 0, recoilPitch = 0, recoilYaw = 0, spreadBloom = 0, hitFlash = 0, hitHeadshot = false, hurtFlash = 0;
  let moveX = 0, moveY = 0, fireTouch = false, fireMouse = false, sitRequested = false, doorAnnounced = false;
  let dragId: number | null = null, lastX = 0, lastY = 0, bobPhase = 0, globalShotGap = 0, reloadStage = 0, muzzleLightT = 0;
  let deckGroup: THREE.Group | null = null, smg: SmgViewmodel | null = null, fxPool: ReturnType<typeof createBulletFx> | null = null;
  let crateMesh: THREE.InstancedMesh | null = null;
  const hiddenObstacles: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  const guards: GuardActor[] = [], disposables: any[] = [], keys = Object.create(null) as Record<string, boolean>;

  const onKeyDown = (e: KeyboardEvent) => { if (!active) return; keys[e.code] = true; if (e.code === 'KeyR') triggerReload(); else if (e.code === 'KeyE' || e.code === 'KeyF') sitRequested = true; };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false; };
  const onMouseDown = (e: MouseEvent) => {
    if (!active || e.target !== domEl || e.button !== 0) return; fireMouse = true;
    if (document.pointerLockElement !== domEl && domEl.requestPointerLock) { try { domEl.requestPointerLock(); } catch { /* drag fallback */ } }
  };
  const onMouseUp = () => { fireMouse = false; };
  const onMouseMove = (e: MouseEvent) => {
    if (!active || document.pointerLockElement !== domEl) return;
    yaw -= THREE.MathUtils.clamp(e.movementX, -48, 48) * 0.0028;
    pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.movementY, -48, 48) * 0.0024, -0.58, 0.52);
  };
  const onBlur = () => { dragId = null; fireMouse = false; fireTouch = false; moveX = 0; moveY = 0; for (const k of Object.keys(keys)) keys[k] = false; };
  const onPtrDown = (e: PointerEvent) => {
    if (!active || dragId !== null || e.target !== domEl) return;
    if (e.pointerType === 'mouse' && document.pointerLockElement === domEl) return;
    if (e.cancelable) e.preventDefault();
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
  };
  const onPtrMove = (e: PointerEvent) => {
    if (!active || dragId !== e.pointerId) return;
    if (e.cancelable) e.preventDefault();
    yaw -= THREE.MathUtils.clamp(e.clientX - lastX, -44, 44) * 0.0056;
    pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.clientY - lastY, -44, 44) * 0.0044, -0.58, 0.52);
    lastX = e.clientX; lastY = e.clientY;
  };
  const onPtrUp = (e: PointerEvent) => { if (dragId === e.pointerId) dragId = null; };
  function triggerReload() { if (active && reloadTimer <= 0 && ammo < MAG_SIZE) { reloadTimer = RELOAD_SEC; reloadStage = 0; if (onSound) onSound('reload', 0); } }

  function hideDeckRadome(targetShip: any) {
    hiddenObstacles.length = 0; const stern = targetShip?.parts?.stern; if (!stern) return;
    stern.traverse((o: any) => { if (o.isMesh && o.geometry?.type === 'SphereGeometry' && Math.abs(o.position.z - 11.2) < 2.0) { hiddenObstacles.push({ obj: o, vis: o.visible }); o.visible = false; } });
  }

  function buildDeck() {
    deckGroup = new THREE.Group();
    const crateGeo = new THREE.BoxGeometry(1.18, 1.08, 0.88);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x455260, roughness: 0.72, metalness: 0.28 });
    crateMesh = new THREE.InstancedMesh(crateGeo, crateMat, DECK_CRATE_SLOTS.length);
    _q.identity(); _s3.set(1, 1, 1);
    DECK_CRATE_SLOTS.forEach(([x, z], i) => { _v3.set(x, DECK_Y + 0.54, z); _m4.compose(_v3, _q, _s3); crateMesh!.setMatrixAt(i, _m4); });
    crateMesh.instanceMatrix.needsUpdate = true; deckGroup.add(crateMesh);
    fxPool = createBulletFx(deckGroup, scene, camera);
    const cfg = DIFF_CFG[difficulty];
    for (let i = 0; i < cfg.guards; i++) {
      const [gx, gz] = GUARD_SLOTS[i] || [0, 3], g = buildArmoredGuard(gx, gz, cfg.hp, i);
      guards.push(g); deckGroup.add(g.root);
    }
    ship.parts.root.add(deckGroup);
    smg = createSmgViewmodel(); camera.add(smg.root);
    disposables.push(crateGeo, crateMat);
  }

  function start(targetShip: any, nextDiff: string, quality = 'high') {
    cleanup(); active = true; ship = targetShip;
    difficulty = nextDiff === 'easy' || nextDiff === 'hard' ? nextDiff : 'normal';
    px = 0; pz = 18.2; yaw = 0; pitch = -0.02; hp = 100; ammo = MAG_SIZE; reloadTimer = 0; fireCd = 0;
    recoil = 0; recoilPitch = 0; recoilYaw = 0; spreadBloom = 0; hitFlash = 0; hitHeadshot = false; hurtFlash = 0;
    elapsed = 0; bobPhase = 0; globalShotGap = 0.8; doorAnnounced = false; sitRequested = false; muzzleLightT = 0;
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.05; camera.fov = 62; camera.updateProjectionMatrix();
    hideDeckRadome(ship); bridge.mount(ship); bridge.setDoorOpen(false); buildDeck();
    if (deckGroup) crewAI.spawn(deckGroup, quality);
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    domEl.addEventListener('mousedown', onMouseDown); window.addEventListener('mouseup', onMouseUp); window.addEventListener('mousemove', onMouseMove);
    domEl.addEventListener('pointerdown', onPtrDown, { passive: false }); window.addEventListener('pointermove', onPtrMove, { passive: false });
    window.addEventListener('pointerup', onPtrUp); window.addEventListener('pointercancel', onPtrUp);
  }

  function tryShoot() {
    if (reloadTimer > 0 || fireCd > 0 || bridge.isInsideBridge(px, pz)) return;
    if (ammo <= 0) { triggerReload(); return; }
    ammo--; fireCd = 0.115; recoil = 1.0; recoilPitch = Math.min(0.11, recoilPitch + 0.0115);
    recoilYaw = THREE.MathUtils.clamp(recoilYaw + (Math.random() - 0.5) * 0.011, -0.032, 0.032);
    const curSpread = 0.001 + spreadBloom; spreadBloom = Math.min(0.036, spreadBloom + 0.0055);
    muzzleLightT = 0.032 + Math.random() * 0.013; if (onSound) onSound('smg');
    ship.parts.root.updateMatrixWorld(true); _invShip.copy(ship.parts.root.matrixWorld).invert();
    camera.getWorldPosition(_wOrig); camera.getWorldDirection(_wDir);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion); _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _wDir.addScaledVector(_right, (Math.random() - 0.5) * curSpread).addScaledVector(_up, (Math.random() - 0.5) * curSpread).normalize();
    _lOrig.copy(_wOrig).applyMatrix4(_invShip); _lDir.copy(_wDir).transformDirection(_invShip).normalize();
    if (smg) {
      smg.triggerMuzzleFlash(Math.random() * Math.PI * 2, 0.88 + Math.random() * 0.34); smg.getMuzzleWorldPos(_muz);
      if (lightPool) { lightPool.muzzleFlash.position.copy(_muz); lightPool.muzzleFlash.intensity = 2.9; }
      _muz.applyMatrix4(_invShip);
      if (fxPool) { fxPool.spawnSmoke(_muz, 1, 1.35, 0.24); smg.getEjectWorldPos(_ej); _ej.applyMatrix4(_invShip); _right.transformDirection(_invShip).normalize(); _up.transformDirection(_invShip).normalize(); fxPool.spawnCasing(_ej, _right, _up); }
    } else _muz.copy(_lOrig).addScaledVector(_lDir, 0.52);
    // Strict cover occlusion FIRST (zero shooting through crates/smokestack/walls)
    const obsDist = raycastDeckObstacle(_lOrig, _lDir, 46, bridge.isDoorOpen(), _obsHit, _obsNorm);
    let best: GuardActor | null = null, bestT = obsDist !== null ? obsDist : 46, isHead = false;
    for (const g of guards) {
      if (!g.alive) continue;
      _v3.set(g.localPos.x - _lOrig.x, (g.localPos.y + 1.05) - _lOrig.y, g.localPos.z - _lOrig.z);
      const t = _v3.dot(_lDir); if (t < 0.5 || t >= bestT) continue;
      _v2.copy(_lDir).multiplyScalar(t).add(_lOrig);
      const horiz = Math.hypot(_v2.x - g.localPos.x, _v2.z - g.localPos.z);
      const headHit = horiz <= (dragId !== null ? 0.34 : 0.27) && Math.abs(_v2.y - (g.localPos.y + 1.56)) <= 0.25;
      const bodyHit = horiz <= (dragId !== null ? 0.56 : 0.42) && Math.abs(_v2.y - (g.localPos.y + 1.02)) <= 0.88;
      if (headHit || bodyHit) { best = g; bestT = t; isHead = headHit; }
    }
    if (best) {
      _v2.copy(_lOrig).addScaledVector(_lDir, bestT);
      if (fxPool) { fxPool.spawnTracer(_muz, _v2); fxPool.spawnGreenPuff(_v2, isHead); }
      best.hp -= isHead ? 44 : 28; best.hitFlash = 1.0; best.recoil = 0.92; hitFlash = 1.0; hitHeadshot = isHead; if (onSound) onSound('hitmarker', isHead);
      if (best.hp <= 0) { best.alive = false; best.hp = 0; }
    } else if (obsDist !== null) {
      if (fxPool) { fxPool.spawnTracer(_muz, _obsHit); fxPool.spawnSteelHit(_obsHit, _obsNorm, _lDir); } if (onSound) onSound('steelHit');
    } else if (_wDir.y < -0.008) {
      const tSea = THREE.MathUtils.clamp(-_wOrig.y / _wDir.y, 1, 140); _v2.copy(_wOrig).addScaledVector(_wDir, tSea); _v2.y = 0;
      if (fxPool) { fxPool.spawnWaterSplash(_v2); _v2.applyMatrix4(_invShip); fxPool.spawnTracer(_muz, _v2); } if (onSound) onSound('waterPlop');
    } else { _v2.copy(_lOrig).addScaledVector(_lDir, 42); _v2.y -= 0.99; if (fxPool) fxPool.spawnTracer(_muz, _v2); }
    if (ammo === 0) triggerReload();
  }

  function update(dt: number): { outcome: 'ongoing' | 'captured' | 'fail'; hud: HijackHudState } {
    elapsed += dt; globalShotGap = Math.max(0, globalShotGap - dt);
    if (muzzleLightT > 0) { muzzleLightT -= dt; if (muzzleLightT <= 0 && lightPool) lightPool.muzzleFlash.intensity = 0; }
    const mx = THREE.MathUtils.clamp(moveX || ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)), -1, 1);
    const my = THREE.MathUtils.clamp(moveY || ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)), -1, 1);
    px += (-Math.sin(yaw) * my + Math.cos(yaw) * mx) * 5.8 * dt; pz += (-Math.cos(yaw) * my - Math.sin(yaw) * mx) * 5.8 * dt;
    [px, pz] = bridge.clampPlayer(px, pz); [px, pz] = pushOutDeckProps(px, pz);
    const moving = Math.hypot(mx, my) > 0.12; bobPhase += moving ? dt * 10.5 : dt * 1.4;
    const bobX = Math.cos(bobPhase * 0.5) * (moving ? 0.011 : 0.002), bobY = Math.abs(Math.sin(bobPhase)) * (moving ? 0.015 : 0.002);

    recoil = Math.max(0, recoil - dt * 10.5); recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 8.0, dt); recoilYaw = THREE.MathUtils.damp(recoilYaw, 0, 9.0, dt); spreadBloom = THREE.MathUtils.damp(spreadBloom, 0, 5.2, dt);
    ship.parts.root.updateMatrixWorld(true); _v3.set(px, DECK_Y + EYE_H + bobY, pz).applyMatrix4(ship.parts.root.matrixWorld);
    camera.position.copy(_v3); camera.rotation.order = 'YXZ'; camera.rotation.set(pitch + recoilPitch + recoil * 0.014, ship.heading + yaw + recoilYaw, ship.parts.root.rotation.z * 0.35);
    if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
    if (reloadTimer > 0) { reloadTimer -= dt; if (reloadStage === 0 && reloadTimer <= RELOAD_SEC * 0.52) { reloadStage = 1; if (onSound) onSound('reload', 1); } if (reloadTimer <= 0) { ammo = MAG_SIZE; reloadTimer = 0; reloadStage = 0; if (onSound) onSound('reload', 2); } }
    if (fireCd > 0) fireCd -= dt; if (fireTouch || fireMouse) tryShoot();
    if (smg) { smg.root.visible = !bridge.isInsideBridge(px, pz); smg.setRecoil(recoil, reloadTimer > 0 ? 1 - reloadTimer / RELOAD_SEC : 0, bobX, bobY, muzzleLightT > 0); }
    const cfg = DIFF_CFG[difficulty]; _invShip.copy(ship.parts.root.matrixWorld).invert(); let guardsAlive = 0;
    for (const g of guards) {
      if (g.alive) {
        guardsAlive++; g.peekPhase += dt * 1.15; g.recoil = Math.max(0, g.recoil - dt * 5.2);
        g.localPos.x = g.baseX + Math.sin(g.peekPhase) * 0.62; g.root.position.set(g.localPos.x, DECK_Y, g.localPos.z - g.recoil * 0.14);
        g.root.rotation.y = Math.atan2(px - g.localPos.x, pz - g.localPos.z); g.torsoPivot.rotation.set(-g.recoil * 0.32, 0, Math.sin(g.peekPhase) * 0.06);
        g.hpBar.scale.x = Math.max(0.01, g.hp / g.maxHp); g.hitFlash = Math.max(0, g.hitFlash - dt * 5.5);
        g.visorMat.color.setHex(g.hitFlash > 0.2 ? 0xffffff : g.telegraphTimer > 0 ? 0xfbbf24 : 0xef4444); g.burstTimer -= dt;
        if (g.burstTimer <= 0.6 && g.telegraphTimer <= 0 && globalShotGap <= 0.3) g.telegraphTimer = 0.6;
        g.muzzleMat.opacity = g.telegraphTimer > 0 ? (g.telegraphTimer -= dt, 0.35 + (1 - g.telegraphTimer / 0.6) * 0.6) : Math.max(0, g.muzzleMat.opacity - dt * 6);
        if (g.burstTimer <= 0 && globalShotGap <= 0) {
          g.burstTimer = cfg.cd; g.telegraphTimer = 0; g.recoil = 0.85; globalShotGap = 0.72;
          _eOrig.set(g.localPos.x, DECK_Y + 1.18, g.localPos.z); _v2.set(px + (Math.random() - 0.5) * 0.65, DECK_Y + 1.28, pz);
          const distG = _eOrig.distanceTo(_v2); _eDir.subVectors(_v2, _eOrig).normalize();
          const eObs = raycastDeckObstacle(_eOrig, _eDir, distG, bridge.isDoorOpen(), _obsHit, _obsNorm);
          if (onSound) onSound('enemySmg', distG);
          if (eObs !== null && eObs < distG - 0.4) { if (fxPool) { fxPool.spawnTracer(_eOrig, _obsHit); fxPool.spawnSteelHit(_obsHit, _obsNorm, _eDir); } if (onSound) onSound('steelHit'); }
          else { if (fxPool) fxPool.spawnTracer(_eOrig, _v2); if (Math.random() < cfg.acc) { hp = Math.max(0, hp - cfg.dmg); hurtFlash = 1.0; } else if (onSound && Math.random() < 0.62) onSound('whiz'); }
        }
      } else if (g.knockAge < 0.75) {
        g.knockAge += dt; const t = g.knockAge / 0.75, ease = t * t, alpha = Math.max(0, 1 - t);
        g.root.rotation.x = -ease * 1.48; g.root.position.y = DECK_Y - ease * 0.12;
        for (const m of g.bodyMats) m.opacity = alpha; g.visorMat.opacity = alpha; g.hpBarMat.opacity = alpha; g.muzzleMat.opacity = 0; if (g.knockAge >= 0.75) g.root.visible = false;
      }
    }
    const bridgeReady = guardsAlive === 0;
    if (bridgeReady && !doorAnnounced) { doorAnnounced = true; bridge.setDoorOpen(true); const bGroup = bridge.getGroup(); if (bGroup) crewAI.assignToBridge(bGroup, bridge.getConsoleSlots()); if (onSound) onSound('hatch'); if (onCallout) onCallout('Helm: Blast door open — enter the bridge!'); }
    const inside = bridge.isInsideBridge(px, pz), canCapture = bridgeReady && bridge.isNearChair(px, pz);
    bridge.update(dt, elapsed, bridgeReady && !inside, canCapture); crewAI.update(dt, elapsed, guards, fxPool); if (fxPool) fxPool.update(dt);
    const tookSeat = canCapture && sitRequested; sitRequested = false; hitFlash = Math.max(0, hitFlash - dt * 8.2); hurtFlash = Math.max(0, hurtFlash - dt * 3.0);
    _proj.set(0, DECK_Y + (inside ? 1.45 : 1.75), inside ? CHAIR_POS.z : -1.5).applyMatrix4(ship.parts.root.matrixWorld).project(camera); const inFront = _proj.z < 1;
    return { outcome: hp <= 0 ? 'fail' : tookSeat ? 'captured' : 'ongoing', hud: { hpPct: hp, guardsAlive, guardsTotal: guards.length, ammo, magSize: MAG_SIZE, reloading: reloadTimer > 0, hitFlash, hitHeadshot, hurtFlash, bridgeReady, canCapture, capturePct: 0, wpX: THREE.MathUtils.clamp((inFront ? _proj.x : -_proj.x) * 0.5 + 0.5, 0.08, 0.92), wpY: THREE.MathUtils.clamp((inFront ? -_proj.y : 0.8) * 0.5 + 0.5, 0.14, 0.82), wpOnScreen: inFront && !canCapture, wpLabel: inside ? 'CAPTAIN CHAIR' : 'ENTER BRIDGE' } };
  }

  function getInitialHud(): HijackHudState {
    return { hpPct: 100, guardsAlive: guards.length, guardsTotal: guards.length, ammo: MAG_SIZE, magSize: MAG_SIZE, reloading: false, hitFlash: 0, hitHeadshot: false, hurtFlash: 0, bridgeReady: false, canCapture: false, capturePct: 0, wpX: 0.5, wpY: 0.4, wpOnScreen: false, wpLabel: 'ENTER BRIDGE' };
  }

  function cleanup() {
    if (lightPool) lightPool.muzzleFlash.intensity = 0;
    if (active) {
      if (document.pointerLockElement === domEl && document.exitPointerLock) { try { document.exitPointerLock(); } catch { /* ignore */ } }
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      domEl.removeEventListener('mousedown', onMouseDown); window.removeEventListener('mouseup', onMouseUp); window.removeEventListener('mousemove', onMouseMove);
      domEl.removeEventListener('pointerdown', onPtrDown); window.removeEventListener('pointermove', onPtrMove);
      window.removeEventListener('pointerup', onPtrUp); window.removeEventListener('pointercancel', onPtrUp);
    }
    for (const h of hiddenObstacles) h.obj.visible = h.vis; hiddenObstacles.length = 0;
    active = false; fireTouch = false; fireMouse = false; sitRequested = false; dragId = null; moveX = 0; moveY = 0;
    recoil = 0; recoilPitch = 0; recoilYaw = 0; spreadBloom = 0; hitFlash = 0; hitHeadshot = false; muzzleLightT = 0;
    for (const k of Object.keys(keys)) keys[k] = false;
    if (smg) { camera.remove(smg.root); smg.dispose(); smg = null; }
    if (fxPool) { fxPool.reset(); fxPool.dispose(); fxPool = null; }
    if (crateMesh) { if (crateMesh.parent) crateMesh.parent.remove(crateMesh); crateMesh.dispose(); crateMesh = null; }
    for (const g of guards) g.dispose(); guards.length = 0;
    if (deckGroup && ship?.parts?.root) ship.parts.root.remove(deckGroup);
    deckGroup = null; ship = null;
    for (const d of disposables) d.dispose(); disposables.length = 0;
    camera.near = savedNear || 0.5; camera.fov = 52; camera.updateProjectionMatrix();
  }

  return { start, update, cleanup, triggerReload, getInitialHud, getBridgePose: (): BridgePose => ({ px, pz, yaw, pitch }), setTouchMove: (x: number, y: number) => { moveX = x; moveY = y; }, setTouchFire: (on: boolean) => { fireTouch = on; }, requestSit: () => { sitRequested = true; }, isActive: () => active, dispose() { cleanup(); } };
}
