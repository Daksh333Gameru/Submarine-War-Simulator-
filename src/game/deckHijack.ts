import * as THREE from 'three';
import { createSmgViewmodel, buildArmoredGuard, type GuardActor, type SmgViewmodel } from './deckProps.ts'; import { createBulletFx } from './bulletFx.ts';
import { DECK_CRATE_SLOTS, raycastDeckObstacle, pushOutDeckProps } from './deckCollision.ts'; import { createGuardAiActor, getGuardHitHeight, notifyGuardSound, onGuardDamaged, stepGuardAi, type CoverSpot, type GuardAiActor } from './deckGuardAi.ts'; import type { createDeckCrewAI } from './deckCrewAI.ts'; import { BRIDGE_DECK_Y, type createWarshipBridge } from './warshipBridge.ts'; import type { LightPool } from './lightPool.ts';
import { updateSoldierAnim } from '../models/soldierAnim.ts'; import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts'; import { createAdsController, ADS_HIP_FOV } from '../weapons/adsController.ts'; import { buildWarshipDeckProps, type WarshipDeckProps } from '../models/warshipDeckProps.ts'; import { getBoardedShipState, getScaledHijackGuardsByDamage } from './boardedShipState.ts'; import { createDeckDamageFx, type DeckDamageFx } from './boardedDeckDamageFx.ts'; import type { HealthBarSystem } from '../ui/healthBarSystem.ts';
import type { MedicalSystem } from './medicalSystem.ts'; import { applyCrewMedicalPose, type EnemyLite, type SquadReviveAi } from './squadReviveAi.ts'; import type { SquadMedicalHud } from '../ui/squadMedicalHud.ts'; import { getEquippedSkinId, subscribeGunSkinChange } from '../weapons/gunSkins.ts'; import { applySkinToFpsCarbine, getActiveSkinPerks } from '../weapons/skinApplier.ts'; import { getFleetPerks, recordPartialEvent } from '../shop/shopState.ts'; import { trackContractEvent } from '../shop/contracts.ts';
const DECK_Y = BRIDGE_DECK_Y, EYE_STAND = 1.65, EYE_CROUCH = 1.05, EYE_CRAWL = 0.55, RELOAD_SEC = 1.2;
const getPerks = () => { const s = getActiveSkinPerks(), f = getFleetPerks(); return { ...s, magSize: s.magSize + f.magBonus, adsReloadMult: s.adsReloadMult * f.adsReloadMult, headshotMult: s.headshotMult * f.headshotMult }; };
const COVER_SPOTS: readonly CoverSpot[] = [{ x: -1.9, z: 13.7, peekOffsetX: 0.62 }, { x: 2.0, z: 13.0, peekOffsetX: -0.62 }, { x: -1.7, z: 7.3, peekOffsetX: 0.62 }, { x: 2.1, z: 6.7, peekOffsetX: -0.62 }, { x: -1.9, z: 1.3, peekOffsetX: 0.65 }];
const DIFF_CFG = { easy: { guards: 3, hp: 62, acc: 0.34, dmg: 5 }, normal: { guards: 4, hp: 78, acc: 0.45, dmg: 6 }, hard: { guards: 5, hp: 92, acc: 0.56, dmg: 8 } } as const;
const _dirArrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;
const _invShip = new THREE.Matrix4(), _v3 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _obsHit = new THREE.Vector3(), _obsNorm = new THREE.Vector3(), _lOrig = new THREE.Vector3(), _lDir = new THREE.Vector3(), _wOrig = new THREE.Vector3(), _wDir = new THREE.Vector3();
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _muz = new THREE.Vector3(), _ej = new THREE.Vector3(), _proj = new THREE.Vector3(), _eOrig = new THREE.Vector3(), _eDir = new THREE.Vector3(), _barPos = new THREE.Vector3();

export interface HijackHudState { hpPct: number; guardsAlive: number; guardsTotal: number; ammo: number; magSize: number; reloading: boolean; crouched?: boolean; adsActive?: boolean; adsWeight?: number; hitFlash: number; hitHeadshot: boolean; hurtFlash: number; bridgeReady: boolean; canCapture: boolean; canBreach?: boolean; capturePct: number; wpX: number; wpY: number; wpOnScreen: boolean; wpLabel: string; }
export interface BridgePose { px: number; pz: number; yaw: number; pitch: number; }

export function createDeckHijack(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement,
  bridge: ReturnType<typeof createWarshipBridge>, crewAI: ReturnType<typeof createDeckCrewAI>,
  onSound?: (k: string, a?: any) => void, onCallout?: (text: string) => void, lightPool?: LightPool,
  medical?: MedicalSystem, reviveAi?: SquadReviveAi, squadHud?: SquadMedicalHud, onCallForHelp?: () => void,
) {
  let perks = getPerks(), active = false, ship: any = null, difficulty: 'easy' | 'normal' | 'hard' = 'normal', elapsed = 0, savedNear = 0.5, savedFov = 52;
  let px = 0, pz = 18.2, yaw = 0, pitch = -0.02, hp = 100, ammo = perks.magSize, reloadTimer = 0, fireCd = 0;
  let crouched = false, eyeHeight = EYE_STAND, recoil = 0, recoilPitch = 0, recoilYaw = 0, spreadBloom = 0, hitFlash = 0, hitHeadshot = false, hurtFlash = 0, bandageDip = 0;
  let moveX = 0, moveY = 0, fireTouch = false, fireMouse = false, fireKey = false, sitRequested = false, keyEHeld = false, ctxHold = false, reviveHold = false, eRevive = false, doorAnnounced = false;
  let dragId: number | null = null, lastX = 0, lastY = 0, bobPhase = 0, reloadStage = 0, muzzleLightT = 0;
  let deckGroup: THREE.Group | null = null, smg: SmgViewmodel | null = null, fxPool: ReturnType<typeof createBulletFx> | null = null, deckProps: WarshipDeckProps | null = null, dmgFx: DeckDamageFx | null = null;
  const ads = createAdsController(), hiddenObstacles: Array<{ obj: THREE.Object3D; vis: boolean }> = [], enemyBuf: EnemyLite[] = [];
  const guards: GuardActor[] = [], guardAis: GuardAiActor[] = [], disposables: any[] = [], keys = Object.create(null) as Record<string, boolean>;
  const unsubSkin = subscribeGunSkinChange((id) => { perks = getPerks(); if (ammo > perks.magSize) ammo = perks.magSize; applySkinToFpsCarbine(smg?.root, id); });
  const isKnocked = () => Boolean(medical && (medical.squad[0].downed || medical.squad[0].bledOut));
  const triggerCallHelp = () => { if (!medical?.squad[0].downed) return; onCallForHelp?.(); const n = reviveAi?.callForHelp(); medical.setToast(n ? `${n} is coming to help!` : medical.getTotalMedkits() <= 0 ? 'No Medkits remaining!' : 'No crewmates standing!', 2.2); };
  const toggleCrouch = () => { if (active && !isKnocked()) crouched = !crouched; };
  const toggleAds = () => { if (active && !isKnocked() && reloadTimer <= 0 && !bridge.isInsideBridge(px, pz)) ads.toggle(); };
  const setAds = (on: boolean) => { if (active && (!on || (!isKnocked() && reloadTimer <= 0 && !bridge.isInsideBridge(px, pz)))) ads.setTarget(on); };
  const applyLookDelta = (dx: number, dy: number, isTouch = false) => {
    if (!active) return; const m = (isTouch ? 1.0 : getMouseSensitivity()) * ads.getSensitivityMul();
    yaw -= THREE.MathUtils.clamp(dx, -48, 48) * (isTouch ? 0.0056 : 0.0028) * m;
    pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(dy, -48, 48) * (isTouch ? 0.0044 : 0.0024) * m, -0.58, 0.52);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!active || isTypingTarget(e.target)) return; keys[e.code] = true;
    if (e.code === 'KeyR') triggerReload(); else if ((e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') && !e.repeat) toggleCrouch();
    else if (e.code === 'KeyE') { if (!e.repeat) { const nd = reviveAi && medical && !isKnocked() ? reviveAi.findNearbyDownedAlly(px, pz) : -1; eRevive = nd >= 1; keyEHeld = true; if (isKnocked()) triggerCallHelp(); else if (!eRevive) sitRequested = true; } }
    else if (e.code === 'KeyH' && !e.repeat && medical) { if (medical.startBandage()) ads.unscope(); } else if (e.code === 'KeyF') fireKey = true; else if (e.code === 'KeyV' && !e.repeat) toggleAds();
  };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false; if (e.code === 'KeyF') fireKey = false; if (e.code === 'KeyE') { keyEHeld = false; eRevive = false; } };
  const onMouseDown = (e: MouseEvent) => { if (!active || e.target !== domEl) return; if (e.button === 2) { setAds(true); return; } if (e.button !== 0) return; fireMouse = true; if (document.pointerLockElement !== domEl && domEl.requestPointerLock) { try { domEl.requestPointerLock(); } catch { /* drag fallback */ } } };
  const onMouseUp = (e: MouseEvent) => { if (e.button === 2) setAds(false); else fireMouse = false; }; const onMouseMove = (e: MouseEvent) => { if (active && document.pointerLockElement === domEl) applyLookDelta(e.movementX, e.movementY, false); };
  const onBlur = () => { dragId = null; fireMouse = false; fireKey = false; keyEHeld = false; ctxHold = false; reviveHold = false; eRevive = false; ads.unscope(); fireTouch = false; moveX = 0; moveY = 0; for (const k of Object.keys(keys)) keys[k] = false; };
  const onPtrDown = (e: PointerEvent) => { if (!active || e.pointerType === 'touch' || dragId !== null || e.target !== domEl || (e.pointerType === 'mouse' && document.pointerLockElement === domEl)) return; if (e.cancelable) e.preventDefault(); dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; };
  const onPtrMove = (e: PointerEvent) => { if (!active || dragId !== e.pointerId) return; if (e.cancelable) e.preventDefault(); applyLookDelta(e.clientX - lastX, e.clientY - lastY, false); lastX = e.clientX; lastY = e.clientY; };
  const onPtrUp = (e: PointerEvent) => { if (dragId === e.pointerId) dragId = null; };
  function triggerReload() { if (active && !isKnocked() && reloadTimer <= 0 && ammo < perks.magSize) { medical?.cancelBandage(); medical?.cancelPlayerRevive(); ads.unscope(); reloadTimer = RELOAD_SEC * perks.adsReloadMult; reloadStage = 0; onSound?.('reload', 0); } }
  function hideDeckRadome(targetShip: any) {
    hiddenObstacles.length = 0; const stern = targetShip?.parts?.stern; if (!stern) return;
    stern.traverse((o: any) => { if (o.isMesh && o.geometry?.type === 'SphereGeometry' && Math.abs(o.position.z - 11.2) < 2.0) { hiddenObstacles.push({ obj: o, vis: o.visible }); o.visible = false; } });
  }
  function buildDeck() {
    deckGroup = new THREE.Group(); const boarded = getBoardedShipState();
    try { deckProps = buildWarshipDeckProps(DECK_Y, DECK_CRATE_SLOTS); hiddenObstacles.push(...deckProps.hideOrangeBoats(ship)); deckGroup.add(deckProps.root); } catch (e) { console.error('[DeckHijack] deckProps failed:', e); }
    try { fxPool = createBulletFx(deckGroup, scene, camera); } catch (e) { console.error('[DeckHijack] fxPool failed:', e); }
    try { dmgFx = createDeckDamageFx(deckGroup, boarded.damageStage, 'deck'); } catch (e) { console.error('[DeckHijack] dmgFx failed:', e); }
    const cfg = DIFF_CFG[difficulty], guardTotal = getScaledHijackGuardsByDamage(cfg.guards, boarded.damageStage); guardAis.length = 0; enemyBuf.length = 0;
    for (let i = 0; i < guardTotal; i++) {
      const sp = COVER_SPOTS[i % COVER_SPOTS.length], g = buildArmoredGuard(sp.x, sp.z, cfg.hp, i);
      guards.push(g); guardAis.push(createGuardAiActor(sp.x, sp.z, cfg.hp, i % COVER_SPOTS.length)); enemyBuf.push({ x: sp.x, z: sp.z, alive: true }); deckGroup.add(g.root);
    }
    ship.parts.root.add(deckGroup); ship.parts.root.updateMatrixWorld(true);
    try { smg = createSmgViewmodel(); applySkinToFpsCarbine(smg.root, getEquippedSkinId()); smg.root.visible = true; camera.add(smg.root); } catch (e) { console.error('[DeckHijack] smg viewmodel failed:', e); }
  }
  function start(targetShip: any, nextDiff: string, quality = 'high') {
    cleanup(); active = true; ship = targetShip; difficulty = nextDiff === 'easy' || nextDiff === 'hard' ? nextDiff : 'normal';
    perks = getPerks(); px = 0; pz = 18.2; yaw = 0; pitch = -0.02; hp = 100; ammo = perks.magSize; reloadTimer = 0; fireCd = 0;
    crouched = false; eyeHeight = EYE_STAND; recoil = 0; recoilPitch = 0; recoilYaw = 0; spreadBloom = 0; hitFlash = 0; hitHeadshot = false; hurtFlash = 0; bandageDip = 0;
    elapsed = 0; bobPhase = 0; doorAnnounced = false; sitRequested = false; keyEHeld = false; ctxHold = false; reviveHold = false; eRevive = false; muzzleLightT = 0;
    reviveAi?.setMode('deck');
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; savedFov = camera.fov || 52; camera.near = 0.05; camera.far = Math.max(camera.far || 1200, 1200); ads.reset(camera, ADS_HIP_FOV);
    try { hideDeckRadome(ship); } catch (e) { console.error('[DeckHijack] hideDeckRadome failed:', e); }
    try { bridge.mount(ship); bridge.setDoorOpen(false); } catch (e) { console.error('[DeckHijack] bridge.mount failed:', e); }
    buildDeck();
    if (deckGroup) { try { crewAI.spawn(deckGroup, quality); } catch (e) { console.error('[DeckHijack] crewAI.spawn failed:', e); } }
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    domEl.addEventListener('mousedown', onMouseDown); window.addEventListener('mouseup', onMouseUp); window.addEventListener('mousemove', onMouseMove);
    domEl.addEventListener('pointerdown', onPtrDown, { passive: false }); window.addEventListener('pointermove', onPtrMove, { passive: false });
    window.addEventListener('pointerup', onPtrUp); window.addEventListener('pointercancel', onPtrUp);
  }
  function tryShoot() {
    if (isKnocked() || reloadTimer > 0 || fireCd > 0 || bridge.isInsideBridge(px, pz)) return;
    if (medical?.isBandaging()) medical.cancelBandage();
    medical?.cancelPlayerRevive();
    if (ammo <= 0) { triggerReload(); return; }
    const crMul = ads.getSpreadRecoilMul(crouched), rMul = crMul * perks.recoilMult, sMul = crMul * perks.swayMult;
    ammo--; fireCd = 0.115; recoil = 1.0 * rMul; recoilPitch = Math.min(0.11, recoilPitch + 0.0115 * rMul);
    recoilYaw = THREE.MathUtils.clamp(recoilYaw + (Math.random() - 0.5) * 0.011 * rMul, -0.032, 0.032);
    const curSpread = (0.001 + spreadBloom) * sMul; spreadBloom = Math.min(0.036, spreadBloom + 0.0055 * sMul); muzzleLightT = 0.042 + Math.random() * 0.008; onSound?.('smg');
    ship.parts.root.updateMatrixWorld(true); _invShip.copy(ship.parts.root.matrixWorld).invert();
    for (let i = 0; i < guardAis.length; i++) if (guards[i].alive) notifyGuardSound(guardAis[i], px, pz, 10.0);
    camera.updateMatrixWorld(true); camera.getWorldPosition(_wOrig); camera.getWorldDirection(_wDir);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion); _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _wDir.addScaledVector(_right, (Math.random() - 0.5) * curSpread).addScaledVector(_up, (Math.random() - 0.5) * curSpread).normalize();
    _lOrig.copy(_wOrig).applyMatrix4(_invShip); _lDir.copy(_wDir).transformDirection(_invShip).normalize();
    if (smg) {
      smg.triggerMuzzleFlash(Math.random() * Math.PI * 2, 0.88 + Math.random() * 0.34); smg.getMuzzleWorldPos(_muz);
      if (lightPool) { lightPool.muzzleFlash.position.copy(_muz); lightPool.muzzleFlash.intensity = 2.9; }
      _muz.applyMatrix4(_invShip);
      if (fxPool) { fxPool.spawnSmoke(_muz, 1, 1.35, 0.24); smg.getEjectWorldPos(_ej); _ej.applyMatrix4(_invShip); _right.transformDirection(_invShip).normalize(); _up.transformDirection(_invShip).normalize(); fxPool.spawnCasing(_ej, _right, _up); }
    } else _muz.copy(_lOrig).addScaledVector(_lDir, 0.52);
    const obsDist = raycastDeckObstacle(_lOrig, _lDir, 46, bridge.isDoorOpen(), _obsHit, _obsNorm);
    let best: GuardActor | null = null, bestIdx = -1, bestT = obsDist !== null ? obsDist : 46, isHead = false;
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i], ai = guardAis[i]; if (!g.alive) continue;
      const gTop = getGuardHitHeight(ai), cy = g.localPos.y + gTop * 0.6;
      _v3.set(g.localPos.x - _lOrig.x, cy - _lOrig.y, g.localPos.z - _lOrig.z);
      const t = _v3.dot(_lDir); if (t < 0.5 || t >= bestT) continue;
      _v2.copy(_lDir).multiplyScalar(t).add(_lOrig); const horiz = Math.hypot(_v2.x - g.localPos.x, _v2.z - g.localPos.z);
      const headHit = horiz <= (dragId !== null ? 0.34 : 0.27) && Math.abs(_v2.y - (g.localPos.y + gTop - 0.12)) <= 0.22;
      const bodyHit = horiz <= (dragId !== null ? 0.56 : 0.42) && _v2.y >= g.localPos.y && _v2.y <= g.localPos.y + gTop;
      if (headHit || bodyHit) { best = g; bestIdx = i; bestT = t; isHead = headHit; }
    }
    if (best && bestIdx >= 0) {
      const dmg = Math.round(isHead ? 44 * perks.headshotMult : 28); _v2.copy(_lOrig).addScaledVector(_lDir, bestT); fxPool?.spawnTracer(_muz, _v2); fxPool?.spawnGreenPuff(_v2, isHead);
      best.hp -= dmg; onGuardDamaged(guardAis[bestIdx], dmg, px, pz); best.hitFlash = 1.0; best.recoil = 0.92; hitFlash = 1.0; hitHeadshot = isHead; onSound?.('hitmarker', isHead);
      if (isHead) trackContractEvent('headshot', 1);
      if (best.hp <= 0) { best.alive = false; best.hp = 0; recordPartialEvent('kill'); }
    } else if (obsDist !== null) { fxPool?.spawnTracer(_muz, _obsHit); fxPool?.spawnSteelHit(_obsHit, _obsNorm, _lDir); onSound?.('steelHit'); }
    else if (_wDir.y < -0.008) { const tSea = THREE.MathUtils.clamp(-_wOrig.y / _wDir.y, 1, 140); _v2.copy(_wOrig).addScaledVector(_wDir, tSea); _v2.y = 0; fxPool?.spawnWaterSplash(_v2); _v2.applyMatrix4(_invShip); fxPool?.spawnTracer(_muz, _v2); onSound?.('waterPlop'); }
    else { _v2.copy(_lOrig).addScaledVector(_lDir, 42); _v2.y -= 0.99; fxPool?.spawnTracer(_muz, _v2); }
    if (ammo === 0) triggerReload();
  }
  function update(rawDt: number, healthBars?: HealthBarSystem): { outcome: 'ongoing' | 'breach' | 'captured' | 'fail'; hud: HijackHudState } {
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); elapsed += dt;
    if (muzzleLightT > 0) { muzzleLightT -= dt; if (muzzleLightT <= 0 && lightPool) lightPool.muzzleFlash.intensity = 0; }
    const knocked = isKnocked(), reloadDur = RELOAD_SEC * perks.adsReloadMult; if (knocked) { ads.unscope(); reloadTimer = 0; }
    const mx = THREE.MathUtils.clamp(moveX || ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)), -1, 1);
    const my = THREE.MathUtils.clamp(moveY || ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)), -1, 1);
    const walkSpd = knocked ? 1.55 : crouched ? 3.6 : 5.8;
    px += (-Math.sin(yaw) * my + Math.cos(yaw) * mx) * walkSpd * dt; pz += (-Math.cos(yaw) * my - Math.sin(yaw) * mx) * walkSpd * dt;
    [px, pz] = bridge.clampPlayer(px, pz); [px, pz] = pushOutDeckProps(px, pz);
    eyeHeight = THREE.MathUtils.damp(eyeHeight, knocked ? EYE_CRAWL : crouched ? EYE_CROUCH : EYE_STAND, knocked ? 8 : 14, dt);
    const moving = Math.hypot(mx, my) > 0.12; bobPhase += moving ? dt * (knocked ? 4.2 : crouched ? 7.2 : 10.5) : dt * 1.4;
    const bobX = Math.cos(bobPhase * 0.5) * (moving ? 0.011 : 0.003) * perks.swayMult, bobY = Math.abs(Math.sin(bobPhase)) * (moving ? 0.014 : 0.004) * perks.swayMult;
    recoil = Math.max(0, recoil - dt * 10.5); recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 8.0, dt); recoilYaw = THREE.MathUtils.damp(recoilYaw, 0, 9.0, dt); spreadBloom = THREE.MathUtils.damp(spreadBloom, 0, 5.2, dt);
    bandageDip = THREE.MathUtils.damp(bandageDip, medical?.isBandaging() ? 1 : 0, 12, dt);
    ship.parts.root.updateMatrixWorld(true); _v3.set(px, DECK_Y + eyeHeight + bobY, pz).applyMatrix4(ship.parts.root.matrixWorld);
    camera.position.copy(_v3); camera.rotation.order = 'YXZ'; camera.rotation.set(pitch + recoilPitch + recoil * 0.014, ship.heading + yaw + recoilYaw, ship.parts.root.rotation.z * 0.35);
    const insideNow = bridge.isInsideBridge(px, pz), adsW = !knocked && !medical?.isBandaging() ? ads.update(dt / perks.adsReloadMult, camera, reloadTimer > 0 || insideNow) : 0;
    if (reloadTimer > 0) { reloadTimer -= dt; if (reloadStage === 0 && reloadTimer <= reloadDur * 0.52) { reloadStage = 1; onSound?.('reload', 1); } if (reloadTimer <= 0) { ammo = perks.magSize; reloadTimer = 0; reloadStage = 0; onSound?.('reload', 2); } }
    if (fireCd > 0) fireCd -= dt; if (!knocked && (fireTouch || fireMouse || fireKey)) tryShoot();
    if (smg) { smg.root.visible = !insideNow && !knocked; if (smg.root.visible) { smg.root.position.set(bandageDip * 0.14, -bandageDip * 0.24, 0); smg.root.rotation.set(-bandageDip * 0.44, -bandageDip * 0.26, -bandageDip * 0.36); smg.setRecoil(recoil, reloadTimer > 0 ? 1 - reloadTimer / reloadDur : 0, bobX, bobY - (crouched ? 0.04 * (1 - adsW) : 0), muzzleLightT > 0, adsW); } }
    const nearDownIdx = reviveAi && medical && !knocked ? reviveAi.findNearbyDownedAlly(px, pz) : -1;
    if (medical) { medical.setPlayerReviveHold(nearDownIdx >= 1 && (reviveHold || (keyEHeld && eRevive)) ? nearDownIdx : -1); medical.update(dt); hp = medical.squad[0].hp; }
    const cfg = DIFF_CFG[difficulty]; let guardsAlive = 0;
    const isDeckLosBlocked = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      _lOrig.set(ax, ay, az); _eDir.set(bx - ax, by - ay, bz - az); const d = _eDir.length();
      return d >= 0.15 && (_eDir.divideScalar(d), raycastDeckObstacle(_lOrig, _eDir, d - 0.18, bridge.isDoorOpen(), _obsHit, _obsNorm) !== null);
    };
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i], ai = guardAis[i];
      if (enemyBuf[i]) { enemyBuf[i].x = ai.x; enemyBuf[i].z = ai.z; enemyBuf[i].alive = g.alive; }
      if (g.alive) {
        guardsAlive++; ai.hp = g.hp; g.prevX = ai.x; g.prevZ = ai.z; stepGuardAi(ai, dt, px, pz, COVER_SPOTS);
        for (let j = i + 1; j < guards.length; j++) if (guards[j].alive) {
          const oj = guardAis[j], dx = ai.x - oj.x, dz = ai.z - oj.z, d = Math.hypot(dx, dz);
          if (d < 0.92) { const p = (0.92 - d) * 0.5, nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0; ai.x += nx * p; ai.z += nz * p; oj.x -= nx * p; oj.z -= nz * p; }
        }
        const pdx = ai.x - px, pdz = ai.z - pz, pd = Math.hypot(pdx, pdz);
        if (pd < 1.25) { const k = 1.25 / Math.max(0.01, pd); ai.x = px + (pd > 0.01 ? pdx * k : 0); ai.z = pz + (pd > 0.01 ? pdz * k : -1.25); }
        [ai.x, ai.z] = pushOutDeckProps(ai.x, ai.z, 0.36); [ai.x, ai.z] = bridge.clampPlayer(ai.x, ai.z);
        const moveSpd = Math.hypot(ai.x - g.prevX, ai.z - g.prevZ) / dt;
        g.localPos.set(ai.x, DECK_Y, ai.z); g.recoil = Math.max(0, g.recoil - dt * 5.2); g.hitFlash = Math.max(0, g.hitFlash - dt * 5.5);
        g.root.position.set(ai.x, DECK_Y, ai.z); g.root.rotation.set(0, ai.yaw, 0);
        g.animState.crouchBlend = ai.crouchBlend; g.animState.moveSpeed = moveSpd; g.animState.peekLean = ai.state === 'PEEK_AIM' ? 0.85 : ai.state === 'FIRING' ? 0.5 : 0;
        g.animState.recoil = g.recoil; g.animState.flinch = g.hitFlash; g.animState.defeatT = 0; updateSoldierAnim(g.rig, g.animState, dt, elapsed);
        g.visorMat.color.setHex(g.hitFlash > 0.25 ? 0xdbeafe : ai.state === 'PEEK_AIM' ? 0x6b7c88 : 0x243038);
        g.muzzleMat.opacity = ai.wantsFire ? 0.95 : Math.max(0, g.muzzleMat.opacity - dt * 8);
        if (healthBars) { const headY = DECK_Y + getGuardHitHeight(ai) + 0.35; _barPos.set(ai.x, headY, ai.z).applyMatrix4(ship.parts.root.matrixWorld); healthBars.pushWorldBar(_barPos, camera, g.hp / g.maxHp, 'enemy', isDeckLosBlocked(px, DECK_Y + eyeHeight, pz, ai.x, headY - 0.2, ai.z)); }
        if (ai.wantsFire) {
          const targetAlly = medical && Math.random() < 0.32 ? 1 + (i % 3) : 0;
          const ti = medical && !medical.squad[targetAlly].downed && !medical.squad[targetAlly].bledOut ? targetAlly : 0;
          const tx = ti === 0 ? px : medical!.squad[ti].x, tz = ti === 0 ? pz : medical!.squad[ti].z;
          g.recoil = 0.72; _eOrig.set(ai.x, DECK_Y + getGuardHitHeight(ai) * 0.72, ai.z); _v2.set(tx + (Math.random() - 0.5) * 0.5, DECK_Y + (ti === 0 && crouched ? 0.85 : 1.3), tz);
          const distG = _eOrig.distanceTo(_v2); _eDir.subVectors(_v2, _eOrig).normalize();
          const eObs = raycastDeckObstacle(_eOrig, _eDir, distG, bridge.isDoorOpen(), _obsHit, _obsNorm); onSound?.('enemySmg', distG);
          if (eObs !== null && eObs < distG - 0.35) { fxPool?.spawnTracer(_eOrig, _obsHit); fxPool?.spawnSteelHit(_obsHit, _obsNorm, _eDir); onSound?.('steelHit'); }
          else { fxPool?.spawnTracer(_eOrig, _v2); if (Math.random() < cfg.acc) { if (medical) medical.applyDamage(ti, cfg.dmg); else hp = Math.max(0, hp - cfg.dmg); if (ti === 0) hurtFlash = 1.0; } else if (onSound && Math.random() < 0.62) onSound('whiz'); }
        }
      } else if (g.knockAge < 0.75) {
        g.knockAge += dt; const t = g.knockAge / 0.75, alpha = Math.max(0, 1 - t);
        g.animState.defeatT = t; updateSoldierAnim(g.rig, g.animState, dt, elapsed);
        for (const m of g.bodyMats) m.opacity = alpha; g.visorMat.opacity = alpha; g.muzzleMat.opacity = 0; if (g.knockAge >= 0.75) g.root.visible = false;
      }
    }
    reviveAi?.update(dt, px, pz, enemyBuf, isDeckLosBlocked, undefined, guardsAlive > 0 || Boolean(medical?.squad.some((m) => m.downed)));
    if (healthBars) {
      const allies = crewAI.getActors();
      for (let i = 0; i < allies.length; i++) {
        const a = allies[i]; if (!a.member?.root?.visible) continue; const mm = medical?.squad[i + 1]; if (mm?.bledOut) continue;
        const ax = a.member.root.position.x, az = a.member.root.position.z, ay = DECK_Y + (mm?.downed ? 1.15 : 1.98);
        _barPos.set(ax, ay, az).applyMatrix4(ship.parts.root.matrixWorld); const aOcc = isDeckLosBlocked(px, DECK_Y + eyeHeight, pz, ax, ay - 0.28, az);
        if (mm?.downed) healthBars.pushDownedBadge(_barPos, camera, mm.bleedoutSec, aOcc); else if (mm && mm.hp < 99.9) healthBars.pushWorldBar(_barPos, camera, mm.hp / mm.maxHp, 'ally', aOcc);
      }
    }
    const bridgeReady = guardsAlive === 0;
    if (bridgeReady && !doorAnnounced) { doorAnnounced = true; crewAI.setStackUp(true); trackContractEvent('deck_win', 1); onCallout?.('Deck clear — stack up on the Bridge door!'); }
    const frRec = (hurtFlash > 0.05 || !crouched || knocked) ? 0 : (Number((globalThis as any).__swsDeckUnhit || 0) + dt); (globalThis as any).__swsDeckUnhit = frRec;
    if (frRec >= 3 && medical && getFleetPerks().fieldRecovery && medical.squad[0].hp < medical.squad[0].maxHp) medical.squad[0].hp = Math.min(medical.squad[0].maxHp, medical.squad[0].hp + 4 * dt);
    const nearDoor = bridgeReady && !knocked && Math.hypot(px, pz + 1.6) <= 3.15 && Math.abs(px) <= 2.4, showPrompt = bridgeReady && !nearDoor && Math.hypot(px, pz + 1.6) <= 9.5;
    bridge.update(dt, elapsed, false, false); crewAI.update(dt, elapsed, guards, fxPool, px, pz, reviveAi?.states, applyCrewMedicalPose, isDeckLosBlocked); fxPool?.update(dt); dmgFx?.update(dt, elapsed, camera.quaternion);
    if (squadHud && medical) {
      let ctxMain = '', rescuerText = '', rev01 = 0, revLbl = '', isRevPrompt = false;
      if (nearDownIdx >= 1) { const tm = medical.squad[nearDownIdx]; isRevPrompt = true; ctxMain = medical.getTotalMedkits() > 0 ? `[E] Revive ${tm.label} (Hold)` : `Need Medkit to Revive ${tm.label}`; if (tm.reviveProgress > 0) { rev01 = tm.reviveProgress; revLbl = `Reviving ${tm.label}...`; } }
      if (medical.squad[0].downed && !medical.squad[0].bledOut) {
        const inc = reviveAi?.getIncomingRescuer();
        if (inc) { const ang = Math.atan2(inc.dx, inc.dz) - yaw; const ai = ((Math.round((Math.atan2(-Math.sin(ang), Math.cos(ang)) * 4) / Math.PI) % 8) + 8) % 8; rescuerText = `${_dirArrows[ai]} ${inc.label} coming to help · ${inc.distM}m`; }
        if (medical.squad[0].reviveProgress > 0) { rev01 = medical.squad[0].reviveProgress; revLbl = 'Being revived...'; }
      }
      squadHud.update({ suppressOverlay: false, combatMode: true, squad: medical.squad, beltMedkits: medical.belt.medkits, beltBandages: medical.belt.bandages, bandage01: medical.getBandage01(), revive01: rev01, reviveLabel: revLbl, healPulse: medical.getHealPulse(), toastText: medical.getToast(), contextPrompt: ctxMain, contextSub: '', isRevivePrompt: isRevPrompt, rescuerText, noMedkitsWarn: medical.getTotalMedkits() <= 0 });
    }
    const breachNow = nearDoor && sitRequested; sitRequested = false; hitFlash = Math.max(0, hitFlash - dt * 8.2); hurtFlash = Math.max(0, hurtFlash - dt * 3.0);
    _lOrig.set(px, DECK_Y + eyeHeight, pz); _eDir.set(-px, DECK_Y + 1.85 - _lOrig.y, -1.55 - pz); const dDoor = _eDir.length(); if (dDoor > 0.1) _eDir.divideScalar(dDoor);
    const doorOcc = dDoor > 0.8 && raycastDeckObstacle(_lOrig, _eDir, Math.max(0.1, dDoor - 0.55), bridge.isDoorOpen(), _obsHit, _obsNorm) !== null;
    _proj.set(0, DECK_Y + 2.12, -1.55).applyMatrix4(ship.parts.root.matrixWorld).project(camera);
    const inFront = _proj.z >= -1 && _proj.z <= 1 && Math.abs(_proj.x) <= 0.9 && Math.abs(_proj.y) <= 0.82, wpX = _proj.x * 0.5 + 0.5, wpY = -_proj.y * 0.5 + 0.5, inSquadStrip = wpX < 0.28 && wpY < 0.44;
    const wiped = medical ? medical.isTrueWipe() : hp <= 0; if (wiped || breachNow) ads.unscope();
    return { outcome: wiped ? 'fail' : breachNow ? 'breach' : 'ongoing', hud: { hpPct: medical ? medical.squad[0].hp : hp, guardsAlive, guardsTotal: guards.length, ammo, magSize: perks.magSize, reloading: reloadTimer > 0, crouched, adsActive: ads.isActive(), adsWeight: adsW, hitFlash, hitHeadshot, hurtFlash, bridgeReady, canCapture: nearDoor, canBreach: nearDoor, capturePct: 0, wpX: THREE.MathUtils.clamp(wpX, 0.08, 0.92), wpY: THREE.MathUtils.clamp(wpY, 0.14, 0.82), wpOnScreen: showPrompt && inFront && !doorOcc && !inSquadStrip, wpLabel: 'BREACH DOOR' } };
  }
  const getInitialHud = (): HijackHudState => ({ hpPct: 100, guardsAlive: guards.length, guardsTotal: guards.length, ammo: perks.magSize, magSize: perks.magSize, reloading: false, crouched: false, adsActive: false, adsWeight: 0, hitFlash: 0, hitHeadshot: false, hurtFlash: 0, bridgeReady: false, canCapture: false, canBreach: false, capturePct: 0, wpX: 0.5, wpY: 0.4, wpOnScreen: false, wpLabel: 'BREACH DOOR' });
  function pauseForBreach() {
    medical?.cancelBandage(); medical?.cancelPlayerRevive(); dmgFx?.setBreachMode?.(true); if (lightPool) lightPool.muzzleFlash.intensity = 0; if (document.pointerLockElement === domEl && document.exitPointerLock) { try { document.exitPointerLock(); } catch { /* ignore */ } }
    fireTouch = false; fireMouse = false; fireKey = false; sitRequested = false; keyEHeld = false; ctxHold = false; reviveHold = false; eRevive = false; dragId = null; moveX = 0; moveY = 0; ads.unscope();
    for (const k of Object.keys(keys)) keys[k] = false; if (smg) smg.root.visible = false; for (const g of guards) if (!g.alive) g.root.visible = false;
  }
  function cleanup() {
    pauseForBreach();
    if (active) { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); domEl.removeEventListener('mousedown', onMouseDown); window.removeEventListener('mouseup', onMouseUp); window.removeEventListener('mousemove', onMouseMove); domEl.removeEventListener('pointerdown', onPtrDown); window.removeEventListener('pointermove', onPtrMove); window.removeEventListener('pointerup', onPtrUp); window.removeEventListener('pointercancel', onPtrUp); }
    for (const h of hiddenObstacles) h.obj.visible = h.vis; hiddenObstacles.length = 0;
    active = false; crouched = false; recoil = 0; recoilPitch = 0; recoilYaw = 0; spreadBloom = 0; hitFlash = 0; hitHeadshot = false; muzzleLightT = 0;
    if (smg) { camera.remove(smg.root); smg.dispose(); smg = null; } if (fxPool) { fxPool.reset(); fxPool.dispose(); fxPool = null; }
    if (dmgFx) { dmgFx.dispose(); dmgFx = null; } if (deckProps) { deckProps.dispose(); deckProps = null; }
    for (const g of guards) g.dispose(); guards.length = 0; guardAis.length = 0; if (deckGroup && ship?.parts?.root) ship.parts.root.remove(deckGroup);
    deckGroup = null; ship = null; for (const d of disposables) d.dispose(); disposables.length = 0; camera.near = savedNear || 0.5; ads.reset(camera, savedFov || 52);
  }
  return { start, update, pauseForBreach, cleanup, triggerReload, toggleCrouch, toggleAds, setAds, cancelAds: () => ads.unscope(), applyLookDelta, getInitialHud, triggerCallHelp, setContextHold: (on: boolean) => { ctxHold = on; }, setReviveHold: (on: boolean) => { reviveHold = on; }, getBridgePose: (): BridgePose => ({ px, pz, yaw, pitch }), setTouchMove: (x: number, y: number) => { moveX = x; moveY = y; }, setTouchFire: (on: boolean) => { fireTouch = on; }, requestSit: () => { sitRequested = true; }, isActive: () => active, dispose() { unsubSkin(); cleanup(); } };
}
