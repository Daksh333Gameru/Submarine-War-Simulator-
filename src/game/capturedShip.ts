import * as THREE from 'three';
import { getActiveHelmsman, getActiveSonar } from './crewRoster.ts'; import { getWaveHeight } from './ocean.js'; import { createResourceTracker } from './resourceTracker.ts';
import { computeHelmRudder, evaluateIncomingAlert, findAutoFireTarget, getEffectiveReloadSec, type CrewTaskState, type HelmTask, type IncomingThreat, type SonarTask, type WeaponsTask } from './bridgeAutopilot.ts';
import type { createWarshipBridge } from './warshipBridge.ts'; import type { createDeckCrewAI } from './deckCrewAI.ts'; import type { BridgePose } from './deckHijack.ts';
import { BRIDGE_STATIONS, findNearbyBridgeStation, getStationCamTarget, stationLerpFactor, type BridgeStation } from './bridgeStations.ts';
import { createBridgeWeaponsSystem, VLS_SPEED } from './bridgeWeapons.ts'; import { attachBridgeInputListeners, type BridgeInputState } from './capturedShipInput.ts';
import type { RadarContact } from '../ui/bridgeRadarOverlay.ts'; import { getBoardedShipState, getInitialBridgeHullPct, markBoardedRepairUsed } from './boardedShipState.ts';
import { createDeckDamageFx, type DeckDamageFx } from './boardedDeckDamageFx.ts'; import { PLAIN_LABELS } from '../ui/plainLabels.ts'; import type { HealthBarSystem } from '../ui/healthBarSystem.ts'; import { getFleetPerks } from '../shop/shopState.ts'; import { isCrewKia } from './crewCasualties.ts';
export type ThrottleMode = 'FULL' | 'HALF' | 'STOP' | 'REV';
const THROTTLE_VAL: Record<ThrottleMode, number> = { FULL: 1.0, HALF: 0.5, STOP: 0.0, REV: -0.4 };
const VLS_RELOAD = 3.8, CANNON_RELOAD = 1.65, CIWS_RELOAD = 6.5, GRACE_SEC = 3.5;
const _camCur = new THREE.Vector3(), _camTgt = new THREE.Vector3(), _wPos = new THREE.Vector3(), _d = new THREE.Vector3(), _shipBarPos = new THREE.Vector3();
const wrapPi = (a: number) => { let r = a; while (r > Math.PI) r -= Math.PI * 2; while (r < -Math.PI) r += Math.PI * 2; return r; };
const SIDE_PLAIN: Record<string, string> = { AHEAD: 'Front', ASTERN: 'Behind', PORT: 'Left', STBD: 'Right' };
export interface CapturedHudState {
  station: BridgeStation; nearbyStation: Exclude<BridgeStation, 'walk'> | null;
  hpPct: number; enemiesLeft: number; throttle: ThrottleMode; rudder: number; evadeActive: boolean;
  zoomed: boolean; bannerAlpha: number; hurtFlash: number; callout: string;
  leadPip: { xPct: number; yPct: number } | null; lockedDist: number | null; lockedLabel: string; lockedHpPct: number | null;
  bearingDeg: number; headingDeg: number; vlsLeft: number; vlsTotal: number;
  cannonLeft: number; cannonTotal: number; ciwsLeft: number; ciwsTotal: number;
  tasks: CrewTaskState; incomingAlert: { active: boolean; dirLabel: string; distM: number; relX: number; relZ: number };
  radarContacts: RadarContact[]; taggedId: string | null; repairUsed?: boolean; repairActive?: boolean; repairPct?: number;
}
export interface CapturedShipCallbacks {
  getShips: () => any[]; convertToFriendly: (ship: any) => void;
  bridge: ReturnType<typeof createWarshipBridge>; crewAI: ReturnType<typeof createDeckCrewAI>;
  onLaunchSound: () => void; onHitEnemy: (enemy: any, impactPos: THREE.Vector3) => void;
  onMissBlast: (impactPos: THREE.Vector3) => void; onCallout?: (text: string) => void;
  onHurtSound?: () => void; onDeflectThreats?: () => number;
  canOperateStation?: (role: 'captain' | 'helmsman' | 'weapons') => boolean;
}
const getShipHpPct = (s: any) => Math.max(0, Math.min(100, Math.round(((s?.hp ?? s?.maxHp ?? 100) / Math.max(1, s?.maxHp ?? 100)) * 100)));
export function createCapturedShip(scene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement, cb: CapturedShipCallbacks) {
  const rt = createResourceTracker(), weps = createBridgeWeaponsSystem(scene);
  const inp: BridgeInputState = { keys: Object.create(null), dragId: null, ptrDownT: 0, ptrMoveDist: 0, lastX: 0, lastY: 0, tgtYaw: 0, tgtPitch: -0.05 };
  let active = false, ship: any = null, hp = 100, speed = 4.0, throttleMode: ThrottleMode = 'HALF';
  let station: BridgeStation = 'helm', rudder = 0, touchRudder = 0, zoomed = false;
  let px = 0, pz = -4.2, moveX = 0, moveY = 0, relYaw = 0, pitch = -0.05;
  let vlsLeft = 0, vlsTotal = VLS_RELOAD, cannonLeft = 0, ciwsLeft = 0, vlsCellIdx = 0;
  let launchKick = 0, blastShake = 0, hurtFlash = 0, bannerTimer = 0, evadePhase = 0;
  let lockedId: string | null = null, taggedId: string | null = null, callout = '', calloutTimer = 0;
  let sonarTimer = 2.0, hijackBonus = 0, savedNear = 0.5, savedFov = 52, graceSec = 0, camInit = false;
  let lastAlertDir = '', alertSayCd = 0, repairUsed = false, repairTimer = 0, bowDmgFx: DeckDamageFx | null = null;
  let tasks: CrewTaskState = { helm: 'manual', sonar: 'track', weapons: 'holdFire' };
  const contacts: RadarContact[] = [], dummyState = { position: new THREE.Vector3(), heading: 0, speed: 0, depth: 0 };
  const say = (txt: string, dur = 3.5) => { callout = txt; calloutTimer = dur; cb.onCallout?.(txt); };
  const startRepair = () => { if (!active || repairUsed || repairTimer > 0) return false; if (hp >= 95 && !getBoardedShipState().firesActive) return false; repairTimer = 10.0; say('Crew: Putting out bow fires & fixing ship (10s)...', 3.5); return true; };
  const getEnemies = () => cb.getShips().filter((s) => s && s.active && s.alive && s.team === 'enemy' && s !== ship);
  const canUse = (next: BridgeStation) => next === 'walk' || !cb.canOperateStation || cb.canOperateStation(BRIDGE_STATIONS[next].role);
  function selectStation(next: BridgeStation) {
    if (!active || next === station) return station;
    if (!canUse(next)) { say(`Station used by ${PLAIN_LABELS.bridgeRoles[next as 'helm' | 'weapons' | 'chair']}!`, 2.4); return station; }
    station = next; zoomed = false; moveX = 0; moveY = 0; touchRudder = 0; cb.bridge.setOpticView(false);
    if (next === 'walk') { px = 0; pz = -4.25; }
    else {
      const spec = BRIDGE_STATIONS[next]; inp.tgtYaw = spec.defaultYaw; inp.tgtPitch = spec.defaultPitch;
      say(next === 'helm' ? 'Drive: W/S speed, A/D turn.' : next === 'weapons' ? 'Guns ready: Missiles, Cannon & Shield.' : 'Captain Chair: Orders & Zoom.', 2.6);
    }
    return station;
  }
  function lockEnemy(e: any) {
    if (!ship || !e) return; lockedId = e.id;
    const dist = Math.round(Math.hypot(e.x - ship.x, e.z - ship.z));
    if (station === 'weapons' || station === 'chair') {
      const sp = BRIDGE_STATIONS[station];
      inp.tgtYaw = THREE.MathUtils.clamp(wrapPi(Math.atan2(-(e.x - ship.x), -(e.z - ship.z)) - ship.heading), sp.minYaw, sp.maxYaw);
    }
    say(`${PLAIN_LABELS.lockedOn} (${dist}m)`, 2.0);
  }
  const lockById = (id: string) => { const e = getEnemies().find((x) => x.id === id); if (e) lockEnemy(e); };
  const cycleNextTarget = () => { const en = getEnemies(); if (en.length) lockEnemy(en[(en.findIndex((e) => e.id === lockedId) + 1) % en.length]); };
  function tagTarget() {
    const en = getEnemies(); if (!en.length) return;
    const tgt = en.find((e) => e.id === lockedId) || en[0]; taggedId = tgt.id; lockedId = tgt.id;
    say(`Enemy ship tagged (${Math.round(Math.hypot(tgt.x - ship.x, tgt.z - ship.z))}m)!`, 2.6);
  }
  function fireVls(overrideHeading?: number, overrideId?: string | null, fromCrew = false): boolean {
    if (!active || !ship || vlsLeft > 0) return false;
    if (fromCrew && tasks.weapons !== 'autoFire' && tasks.weapons !== 'fireTarget') return false;
    if (!fromCrew && station !== 'weapons') return false;
    const fp = getFleetPerks(), wpnKia = isCrewKia('torpedo'); vlsTotal = getEffectiveReloadSec(VLS_RELOAD) * fp.bridgeCdMult * (wpnKia ? 1.35 : 1); vlsLeft = vlsTotal; launchKick = 0.85;
    const bw = cb.bridge.getBowWeapons?.(), en = getEnemies(), tgtId = overrideId ?? lockedId ?? (en[0]?.id || null);
    const tgt = tgtId ? en.find((e) => e.id === tgtId) : null;
    const h = typeof overrideHeading === 'number' ? overrideHeading : tgt ? Math.atan2(-(tgt.x - ship.x), -(tgt.z - ship.z)) : ship.heading + relYaw;
    for (let k = 0; k < 1 + fp.extraSalvo; k++) {
      const cell = vlsCellIdx++ % 8;
      if (bw) { bw.triggerVls(cell); bw.getVlsCellLocalPos(cell, _wPos).applyMatrix4(ship.parts.root.matrixWorld); }
      else _wPos.set(ship.x - Math.sin(ship.heading) * 11.4, 4.6, ship.z - Math.cos(ship.heading) * 11.4);
      weps.spawnVls(_wPos, h + (k === 1 ? 0.08 : 0), tgtId);
    }
    cb.onLaunchSound(); return true;
  }
  function fireCannon(): boolean {
    if (!active || !ship || cannonLeft > 0 || station !== 'weapons') return false;
    cannonLeft = CANNON_RELOAD * getFleetPerks().bridgeCdMult * (isCrewKia('torpedo') ? 1.35 : 1); launchKick = 1.0;
    const bw = cb.bridge.getBowWeapons?.(), locked = getEnemies().find((e) => e.id === lockedId);
    const h = locked ? Math.atan2(-(locked.x - ship.x), -(locked.z - ship.z)) : ship.heading + relYaw;
    const elev = locked ? THREE.MathUtils.clamp(Math.hypot(locked.x - ship.x, locked.z - ship.z) / 2800, 0.02, 0.16) : 0.05;
    if (bw) { bw.aimTurret(wrapPi(h - ship.heading), 0.15); bw.triggerCannon(); bw.getCannonMuzzleLocalPos(_wPos).applyMatrix4(ship.parts.root.matrixWorld); }
    else _wPos.set(ship.x - Math.sin(ship.heading) * 19.5, 5.2, ship.z - Math.cos(ship.heading) * 19.5);
    weps.spawnShell(_wPos, h, elev); cb.onLaunchSound(); return true;
  }
  function fireCiws(): boolean {
    if (!active || !ship || ciwsLeft > 0 || station !== 'weapons') return false;
    ciwsLeft = CIWS_RELOAD * getFleetPerks().bridgeCdMult * (isCrewKia('torpedo') ? 1.35 : 1); cb.bridge.getBowWeapons?.()?.triggerCiws();
    _wPos.set(ship.x, 3.5, ship.z); weps.spawnCiwsBurst(_wPos);
    const deflected = cb.onDeflectThreats?.() || 0;
    say(deflected > 0 ? `Missile Shield blocked ${deflected}!` : 'Missile Shield ready!', 2.6); return true;
  }
  const toggleZoom = () => { if (station !== 'weapons' && station !== 'chair') return false; zoomed = !zoomed; cb.bridge.setOpticView(zoomed); return zoomed; };

  function start(targetShip: any, bonus: number, pose?: BridgePose) {
    cleanup(); active = true; ship = targetShip; hijackBonus = bonus;
    const boarded = getBoardedShipState(); hp = getInitialBridgeHullPct(boarded.damageStage, boarded.hpRatio);
    repairUsed = boarded.repairUsed; repairTimer = 0; speed = 4.2; throttleMode = 'HALF';
    rudder = 0; touchRudder = 0; zoomed = false; lockedId = null; taggedId = null;
    tasks = { helm: 'manual', sonar: 'track', weapons: 'holdFire' };
    station = 'helm'; camInit = false; px = pose ? pose.px : 0; pz = pose ? pose.pz : -4.2;
    relYaw = inp.tgtYaw = 0; pitch = inp.tgtPitch = -0.05; moveX = 0; moveY = 0; lastAlertDir = ''; alertSayCd = 0;
    launchKick = 0; blastShake = 0; hurtFlash = 0; bannerTimer = 2.6; sonarTimer = 1.8; graceSec = GRACE_SEC;
    vlsTotal = getEffectiveReloadSec(VLS_RELOAD) * (isCrewKia('torpedo') ? 1.35 : 1); vlsLeft = 0; cannonLeft = 0; ciwsLeft = 0;
    if (!camera.parent) scene.add(camera); savedNear = camera.near; savedFov = camera.fov; camera.near = 0.05; camera.updateProjectionMatrix();
    try { cb.bridge.mount(ship); cb.bridge.setDoorOpen(true); cb.bridge.setOpticView(false); } catch (e) { console.error('[CapturedShip] bridge.mount failed:', e); }
    try { cb.convertToFriendly(ship); } catch (e) { console.error('[CapturedShip] convertToFriendly failed:', e); }
    try { bowDmgFx = createDeckDamageFx(ship.parts.root, boarded.damageStage, 'bow'); } catch (e) { console.error('[CapturedShip] bowDmgFx failed:', e); }
    const enemies = getEnemies();
    if (enemies.length > 0) {
      let best = enemies[0], bd = Infinity;
      for (const e of enemies) { const dist = Math.hypot(e.x - ship.x, e.z - ship.z); if (dist < bd) { bd = dist; best = e; } }
      ship.heading = Math.atan2(-(best.x - ship.x), -(best.z - ship.z)); lockedId = best.id;
    }
    attachBridgeInputListeners(rt, inp, {
      domEl, camera, isActive: () => active, getStation: () => station, getZoomed: () => zoomed, getPos: () => ({ px, pz }),
      getThrottle: () => throttleMode, getEnemies, setThrottle: (m) => { throttleMode = m; }, selectStation, toggleZoom,
      fireVls, fireCannon, fireCiws, tagTarget, lockEnemy, clearMotion: () => { touchRudder = 0; moveX = 0; moveY = 0; },
    });
    say(boarded.damageStage >= 2 ? `Our missile damaged the bow — Ship Health ${hp}%! Put out fires or dodge!` : 'Ship captured! Use [1] Drive · [2] Guns · [3] Captain', 3.5);
  }

  function update(rawDt: number, elapsed: number, threats: IncomingThreat[] = [], healthBars?: HealthBarSystem): { outcome: 'ongoing' | 'victory' | 'defeat'; hud: CapturedHudState } {
    const dt = Math.min(0.05, Math.max(0.001, rawDt)), helm = getActiveHelmsman(), sonar = getActiveSonar(), enemies = getEnemies(), keys = inp.keys;
    if (repairTimer > 0) {
      repairTimer = Math.max(0, repairTimer - dt);
      if (repairTimer === 0) { repairUsed = true; markBoardedRepairUsed(); bowDmgFx?.extinguish(); hp = Math.min(100, hp + 25); say('Fires out! Ship Health +25%!', 3.5); }
    }
    if (station === 'walk') {
      const mx = THREE.MathUtils.clamp(moveX || ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)), -1, 1);
      const my = THREE.MathUtils.clamp(moveY || ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)), -1, 1);
      px += (-Math.sin(relYaw) * my + Math.cos(relYaw) * mx) * 4.4 * dt; pz += (-Math.cos(relYaw) * my - Math.sin(relYaw) * mx) * 4.4 * dt;
      [px, pz] = cb.bridge.clampPlayer(px, pz, true);
    }
    const keyRudder = station === 'helm' ? (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) : 0;
    evadePhase += dt * 1.45;
    if (isCrewKia('helmsman')) tasks.helm = 'manual';
    if (isCrewKia('sonar')) tasks.sonar = 'track';
    if (isCrewKia('torpedo') && (tasks.weapons === 'autoFire' || tasks.weapons === 'fireTarget')) tasks.weapons = 'manual';
    if (tasks.helm === 'fullAhead') throttleMode = 'FULL'; else if (tasks.helm === 'stop') throttleMode = 'STOP';
    rudder = THREE.MathUtils.damp(rudder, computeHelmRudder(tasks.helm, THREE.MathUtils.clamp(touchRudder || keyRudder, -1, 1), ship, enemies, threats, evadePhase, taggedId), 5.5, dt);
    speed = THREE.MathUtils.damp(speed, THROTTLE_VAL[throttleMode] * 12.2 * helm.maxThrottleMult, 1.4, dt);
    ship.heading += rudder * 0.42 * helm.turnRateMult * dt * (speed < -0.5 ? -0.75 : 1);
    ship.x += -Math.sin(ship.heading) * speed * dt; ship.z += -Math.cos(ship.heading) * speed * dt;
    ship.parts.root.position.set(ship.x, getWaveHeight(ship.x, ship.z, elapsed) - 0.35, ship.z);
    ship.parts.root.rotation.set(Math.sin(elapsed * 0.95) * 0.022, ship.heading, Math.cos(elapsed * 0.8) * 0.032 - rudder * 0.04);
    relYaw = THREE.MathUtils.damp(relYaw, inp.tgtYaw, 14, dt); pitch = THREE.MathUtils.damp(pitch, inp.tgtPitch, 14, dt);
    const aimH = ship.heading + relYaw, fx = -Math.sin(aimH), fz = -Math.cos(aimH);
    let bestE: any = null, bestAng = zoomed ? 0.14 : 0.24;
    const scanBoost = Math.min(1.6, 1 / Math.max(0.62, getFleetPerks().sonarCdMult));
    for (const e of enemies) { const dx = e.x - ship.x, dz = e.z - ship.z, dist = Math.hypot(dx, dz); if (dist < 1 || dist > 950 * sonar.rangeMult * scanBoost) continue; const a = Math.acos(THREE.MathUtils.clamp((dx * fx + dz * fz) / dist, -1, 1)); if (a < bestAng) { bestAng = a; bestE = e; } }
    if (bestE && (station === 'weapons' || station === 'chair') && zoomed) lockedId = bestE.id;
    else if (!enemies.some((e) => e.id === lockedId)) lockedId = enemies[0]?.id || null;
    if (taggedId && !enemies.some((e) => e.id === taggedId)) taggedId = null;
    const lockedObj = enemies.find((e) => e.id === lockedId) || null, bw = cb.bridge.getBowWeapons?.();
    if (bw) bw.aimTurret(lockedObj ? wrapPi(Math.atan2(-(lockedObj.x - ship.x), -(lockedObj.z - ship.z)) - ship.heading) : relYaw, dt);

    vlsLeft = Math.max(0, vlsLeft - dt); cannonLeft = Math.max(0, cannonLeft - dt); ciwsLeft = Math.max(0, ciwsLeft - dt);
    graceSec = Math.max(0, graceSec - dt); bannerTimer = Math.max(0, bannerTimer - dt); hurtFlash = Math.max(0, hurtFlash - dt * 2.2);
    calloutTimer = Math.max(0, calloutTimer - dt); if (calloutTimer <= 0) callout = '';
    launchKick = Math.max(0, launchKick - dt / 0.3); blastShake = Math.max(0, blastShake - dt * 2.2); alertSayCd = Math.max(0, alertSayCd - dt);
    const nearbyStation = station === 'walk' ? findNearbyBridgeStation(px, pz) : null;
    cb.bridge.setRingsVisible?.(station === 'walk'); cb.bridge.setStationHighlight(station === 'walk' ? nearbyStation : station);
    cb.crewAI.setRoleVisible?.('Helm', station !== 'helm'); cb.crewAI.setRoleVisible?.('Torpedo', station !== 'weapons');
    cb.bridge.update(dt, elapsed, false, station === 'chair' || nearbyStation === 'chair', rudder, THROTTLE_VAL[throttleMode]);
    cb.bridge.setOpticView(zoomed && (station === 'weapons' || station === 'chair'));
    cb.crewAI.updateBridge(elapsed); bowDmgFx?.update(dt, elapsed, camera.quaternion); ship.parts.root.updateMatrixWorld(true);
    getStationCamTarget(station, px, pz, zoomed, _camTgt);
    if (!camInit) { _camCur.copy(_camTgt); camInit = true; } else _camCur.lerp(_camTgt, stationLerpFactor(dt, 0.2));
    _wPos.copy(_camCur).applyMatrix4(ship.parts.root.matrixWorld);
    const bAmp = blastShake * blastShake * 0.025, kickP = launchKick * launchKick * 0.032;
    camera.position.set(_wPos.x + (Math.random() - 0.5) * bAmp * 7, _wPos.y + Math.sin(elapsed * 1.1) * 0.025, _wPos.z + (Math.random() - 0.5) * bAmp * 7);
    camera.rotation.order = 'YXZ'; camera.rotation.set(pitch + kickP, ship.heading + relYaw, -rudder * 0.015 + Math.cos(elapsed * 0.8) * 0.012);
    camera.fov = THREE.MathUtils.damp(camera.fov, zoomed ? (station === 'chair' ? 20 : 22) : station === 'walk' ? 62 : BRIDGE_STATIONS[station].fov, 11, dt); camera.updateProjectionMatrix();

    if (!isCrewKia('torpedo') && (tasks.weapons === 'autoFire' || tasks.weapons === 'fireTarget')) {
      const autoTgt = findAutoFireTarget(tasks.weapons, ship, enemies, vlsLeft, taggedId);
      if (autoTgt) { fireVls(autoTgt.heading, autoTgt.id, true); say(`Guns crew firing missiles (${autoTgt.dist}m)!`, 2.2); }
    }
    weps.update(dt, elapsed, enemies, (en, pos) => { blastShake = Math.min(1, blastShake + 0.45); cb.onHitEnemy(en, pos.clone()); }, (pos) => cb.onMissBlast(pos.clone()));
    if (healthBars) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i], ratio = getShipHpPct(e) / 100;
        if (e.id === lockedId || ratio < 0.99) { _shipBarPos.set(e.x, 11.8, e.z); healthBars.pushWorldBar(_shipBarPos, camera, ratio, 'ship', false, `${Math.round(ratio * 100)}%`); }
      }
    }
    let leadPip: { xPct: number; yPct: number } | null = null, lockedDist: number | null = null, lockedLabel = '', lockedHpPct: number | null = null;
    if (lockedObj && (station === 'weapons' || station === 'chair')) {
      lockedDist = Math.round(Math.hypot(lockedObj.x - ship.x, lockedObj.z - ship.z)); lockedHpPct = getShipHpPct(lockedObj);
      lockedLabel = `${taggedId === lockedObj.id ? 'Tagged' : PLAIN_LABELS.lockedOn} · ${lockedDist}m`;
      const spd = lockedObj.ai && Number.isFinite(lockedObj.ai.speed) ? lockedObj.ai.speed : 0, tInt = lockedDist / VLS_SPEED;
      _d.set(lockedObj.x - Math.sin(lockedObj.heading) * spd * tInt, 3.8, lockedObj.z - Math.cos(lockedObj.heading) * spd * tInt).project(camera);
      if (_d.z >= -1 && _d.z <= 1) leadPip = { xPct: (_d.x * 0.5 + 0.5) * 100, yPct: (-_d.y * 0.5 + 0.5) * 100 };
    }
    contacts.length = 0; const ch = Math.cos(ship.heading), sh = Math.sin(ship.heading);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i], dx = e.x - ship.x, dz = e.z - ship.z;
      contacts.push({ id: e.id, relX: dx * ch - dz * sh, relZ: dx * sh + dz * ch, distM: Math.round(Math.hypot(dx, dz)), locked: e.id === lockedId, tagged: e.id === taggedId });
    }
    const rawIn = isCrewKia('sonar') ? { active: false, dirLabel: '', distM: 0, relX: 0, relZ: 0 } : evaluateIncomingAlert(tasks.sonar, ship, threats);
    const incomingAlert = rawIn.active ? { ...rawIn, dirLabel: SIDE_PLAIN[rawIn.dirLabel] || rawIn.dirLabel } : rawIn;
    if (!isCrewKia('sonar') && tasks.sonar === 'earlyWarn' && incomingAlert.active && (incomingAlert.dirLabel !== lastAlertDir || alertSayCd <= 0)) { lastAlertDir = incomingAlert.dirLabel; alertSayCd = 4.5; say(`Missile Coming! (${incomingAlert.dirLabel} · ${incomingAlert.distM}m)`, 3.0); }
    else if (!incomingAlert.active) lastAlertDir = '';
    sonarTimer -= dt; if (!isCrewKia('sonar') && sonarTimer <= 0 && enemies.length > 0 && bannerTimer <= 0.4 && !incomingAlert.active) { sonarTimer = 9.0; const e0 = enemies[0]; say(`Enemy ship ${Math.round(Math.hypot(e0.x - ship.x, e0.z - ship.z))}m away.`, 2.8); }

    return { outcome: enemies.length === 0 ? 'victory' : hp <= 0 ? 'defeat' : 'ongoing', hud: { station, nearbyStation, hpPct: hp, enemiesLeft: enemies.length, throttle: throttleMode, rudder, evadeActive: tasks.helm === 'evade', zoomed, bannerAlpha: Math.min(1, bannerTimer / 1.0), hurtFlash, callout, leadPip, lockedDist, lockedLabel, lockedHpPct, bearingDeg: Math.round(((-THREE.MathUtils.radToDeg(aimH)) % 360 + 360) % 360), headingDeg: Math.round(((-THREE.MathUtils.radToDeg(ship.heading)) % 360 + 360) % 360), vlsLeft, vlsTotal, cannonLeft, cannonTotal: CANNON_RELOAD, ciwsLeft, ciwsTotal: CIWS_RELOAD, tasks: { ...tasks }, incomingAlert, radarContacts: contacts, taggedId, repairUsed, repairActive: repairTimer > 0, repairPct: repairTimer > 0 ? Math.round(((10 - repairTimer) / 10) * 100) : 0 } };
  }
  function cleanup() {
    cb.bridge.setOpticView(false); rt.disposeAll(); weps.clear(); if (bowDmgFx) { bowDmgFx.dispose(); bowDmgFx = null; }
    if (active) { camera.near = savedNear || 0.5; camera.fov = savedFov || 52; camera.updateProjectionMatrix(); }
    active = false; inp.dragId = null; ship = null; moveX = 0; moveY = 0; zoomed = false; lockedId = null; taggedId = null; camInit = false;
    bannerTimer = 0; callout = ''; calloutTimer = 0; hurtFlash = 0; blastShake = 0; launchKick = 0; repairTimer = 0; for (const k of Object.keys(inp.keys)) inp.keys[k] = false;
  }
  return {
    start, update, cleanup, clearMissiles: () => weps.clear(), selectStation, lockById, cycleNextTarget, tagTarget, startRepair, fire: () => fireVls(), fireVls: () => fireVls(), fireCannon, fireCiws, toggleZoom,
    setTask: (role: keyof CrewTaskState, mode: string, ack?: string) => {
      if (role === 'helm' && isCrewKia('helmsman')) { say('Driver KIA — Drive Manually!', 2.4); return; }
      if (role === 'sonar' && isCrewKia('sonar')) { say('Sonar KIA — Manual radar only!', 2.4); return; }
      if (role === 'weapons' && isCrewKia('torpedo') && (mode === 'autoFire' || mode === 'fireTarget')) { say('Weapons KIA — Manual guns only!', 2.4); return; }
      if (role === 'helm') tasks.helm = mode as HelmTask; else if (role === 'sonar') tasks.sonar = mode as SonarTask; else tasks.weapons = mode as WeaponsTask; if (ack) say(ack, 3.0);
    },
    setThrottle: (m: ThrottleMode) => { throttleMode = m; if (tasks.helm === 'stop' || tasks.helm === 'fullAhead') tasks.helm = 'manual'; },
    setTouchRudder: (v: number) => { touchRudder = THREE.MathUtils.clamp(v, -1, 1); }, setTouchMove: (x: number, y: number) => { moveX = x; moveY = y; },
    toggleEvade: () => { if (isCrewKia('helmsman')) { say('Driver KIA — Drive Manually!', 2.4); return false; } const next: HelmTask = tasks.helm === 'evade' ? 'manual' : 'evade'; tasks.helm = next; say(next === 'evade' ? 'Driver: Dodging shots!' : 'Driver: Holding straight.', 2.5); return next === 'evade'; },
    takeDamage: (dmg: number) => { if (!active || dmg <= 0 || graceSec > 0) return; if (tasks.helm === 'evade' && Math.random() < getActiveHelmsman().evadeChance * 0.55) { say('Driver dodged the shot!', 2.0); return; } const eff = tasks.helm === 'evade' ? dmg * 0.62 : dmg; hp = Math.max(0, hp - eff); hurtFlash = Math.min(1, 0.5 + eff / 30); blastShake = Math.min(1, blastShake + 0.6); cb.onHurtSound?.(); },
    isActive: () => active, isInGrace: () => active && graceSec > 0, getHijackBonus: () => hijackBonus, getHullPct: () => Math.max(0, Math.min(100, Math.round(hp))),
    getTargetRoot: () => (ship ? ship.parts.root : null), getTargetState: () => { if (!ship) return null; dummyState.position.set(ship.x, 0, ship.z); dummyState.heading = ship.heading; dummyState.speed = speed; dummyState.depth = 0; return dummyState; },
    addBlastShake: (amt: number) => { blastShake = Math.min(1, blastShake + amt); }, dispose() { cleanup(); weps.dispose(); },
  };
}
