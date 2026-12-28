import * as THREE from 'three';
import { getActiveHelmsman, getActiveSonar } from './crewRoster.ts';
import { getWaveHeight } from './ocean.js';
import { createResourceTracker } from './resourceTracker.ts';
import { computeHelmRudder, evaluateIncomingAlert, findAutoFireTarget, getEffectiveReloadSec, type CrewTaskState, type HelmTask, type IncomingThreat, type SonarTask, type WeaponsTask } from './bridgeAutopilot.ts';
import { BRIDGE_DECK_Y, BRIDGE_Z_FWD, type createWarshipBridge } from './warshipBridge.ts';
import type { createDeckCrewAI } from './deckCrewAI.ts';
import type { BridgePose } from './deckHijack.ts';
import { createFirstPersonArmsRig } from './playerViewmodel.ts';
import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts';

export type ThrottleMode = 'FULL' | 'HALF' | 'STOP' | 'REV';
const THROTTLE_VAL: Record<ThrottleMode, number> = { FULL: 1.0, HALF: 0.5, STOP: 0.0, REV: -0.4 };
const MSL_SPEED = 72.0, BASE_RELOAD = 3.2, MSL_MAX_RANGE = 820, MSL_MAX_LIFE = 12.0, GRACE_SEC = 3.5, SIT_DUR = 0.45, EYE_H = 1.82;
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _chairL = new THREE.Vector3(), _standL = new THREE.Vector3(), _camL = new THREE.Vector3();
const wrapPi = (a: number) => { let r = a; while (r > Math.PI) r -= Math.PI * 2; while (r < -Math.PI) r += Math.PI * 2; return r; };

export interface CapturedHudState {
  hpPct: number; enemiesLeft: number; reloadLeft: number; reloadTotal: number; throttle: ThrottleMode; evadeActive: boolean;
  zoomed: boolean; bannerAlpha: number; hurtFlash: number; callout: string; leadPip: { xPct: number; yPct: number } | null;
  lockedDist: number | null; bearingDeg?: number; seated: boolean; nearChair: boolean; tasks: CrewTaskState; incomingAlert: { active: boolean; dirLabel: string; distM: number };
}
export interface CapturedShipCallbacks {
  getShips: () => any[]; convertToFriendly: (ship: any) => void; bridge: ReturnType<typeof createWarshipBridge>; crewAI: ReturnType<typeof createDeckCrewAI>;
  onLaunchSound: () => void; onHitEnemy: (enemy: any, impactPos: THREE.Vector3) => void;
  onMissBlast: (impactPos: THREE.Vector3) => void; onCallout?: (text: string) => void; onHurtSound?: () => void;
}
interface PlayerMissile { mesh: THREE.Group; trail: THREE.Mesh; pos: THREE.Vector3; dir: THREE.Vector3; dist: number; age: number; }

export function createCapturedShip(scene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement, cb: CapturedShipCallbacks) {
  const rt = createResourceTracker();
  let active = false, ship: any = null, hp = 100, speed = 0, throttleMode: ThrottleMode = 'HALF';
  let rudder = 0, keyRudder = 0, touchRudder = 0, zoomed = false, seated = true, sitBlend = 1;
  let px = 0, pz = -3.8, moveX = 0, moveY = 0, relYaw = 0, tgtYaw = 0, pitch = -0.04, tgtPitch = -0.04, reloadLeft = 0, reloadTotal = BASE_RELOAD;
  let launchKick = 0, blastShake = 0, hurtFlash = 0, bannerTimer = 0, evadePhase = 0, lockedId: string | null = null;
  let callout = '', calloutTimer = 0, sonarTimer = 2.0, hijackBonus = 0, savedNear = 0.5, savedFov = 52, graceSec = 0;
  let dragId: number | null = null, ptrDownT = 0, ptrMoveDist = 0, lastX = 0, lastY = 0, lastAlertDir = '', alertSayCd = 0;
  let tasks: CrewTaskState = { helm: 'manual', sonar: 'track', weapons: 'manual' };
  const keys: Record<string, boolean> = Object.create(null), missiles: PlayerMissile[] = [];
  const chairRig = createFirstPersonArmsRig('chair'); chairRig.root.visible = false;
  const mBodyGeo = new THREE.CylinderGeometry(0.22, 0.28, 3.0, 7); mBodyGeo.rotateX(Math.PI / 2);
  const mConeGeo = new THREE.ConeGeometry(0.24, 0.85, 7); mConeGeo.rotateX(Math.PI / 2);
  const mTrailGeo = new THREE.CylinderGeometry(0.11, 0.34, 14.0, 6); mTrailGeo.rotateX(Math.PI / 2);
  const mBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.65 });
  const mConeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const mTrailMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.72, depthWrite: false });
  const dummyState = { position: new THREE.Vector3(), heading: 0, speed: 0, depth: 0 };

  const say = (txt: string, dur = 3.2) => { callout = txt; calloutTimer = dur; cb.onCallout?.(txt); };
  const getEnemies = () => cb.getShips().filter((s) => s && s.active && s.alive && s.team === 'enemy' && s !== ship);
  function aimAtEnemy(e: any) {
    if (!ship || !e) return; lockedId = e.id;
    const wanted = wrapPi(Math.atan2(-(e.x - ship.x), -(e.z - ship.z)) - ship.heading);
    tgtYaw = seated ? THREE.MathUtils.clamp(wanted, -1.65, 1.65) : wanted;
    say(`Target locked (${Math.round(Math.hypot(e.x - ship.x, e.z - ship.z))}m)`, 1.6);
  }
  function cycleNextTarget() {
    const enemies = getEnemies(); if (!enemies.length) return;
    aimAtEnemy(enemies[(enemies.findIndex((e) => e.id === lockedId) + 1) % enemies.length]);
  }
  const toggleStand = (forceSeated?: boolean) => {
    if (!active) return seated;
    const next = typeof forceSeated === 'boolean' ? forceSeated : !seated; if (next === seated) return seated;
    seated = next;
    if (!seated) { zoomed = false; cb.bridge.setOpticView(false); px = 0; pz = -4.25; }
    else { moveX = 0; moveY = 0; tgtYaw = THREE.MathUtils.clamp(tgtYaw, -1.65, 1.65); }
    return seated;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!active || isTypingTarget(e.target)) return; keys[e.code] = true;
    if (e.code === 'Space' && seated) { e.preventDefault(); fire(); }
    else if ((e.code === 'KeyZ' || e.code === 'KeyQ' || e.code === 'KeyV') && seated) { zoomed = !zoomed; cb.bridge.setOpticView(zoomed); }
    else if (e.code === 'Tab' && seated) { e.preventDefault(); }
    else if ((e.code === 'KeyW' || e.code === 'ArrowUp') && seated && !e.repeat) { const o: ThrottleMode[] = ['REV', 'STOP', 'HALF', 'FULL']; const i = o.indexOf(throttleMode); if (i < 3) throttleMode = o[i + 1]; }
    else if ((e.code === 'KeyS' || e.code === 'ArrowDown') && seated && !e.repeat) { const o: ThrottleMode[] = ['REV', 'STOP', 'HALF', 'FULL']; const i = o.indexOf(throttleMode); if (i > 0) throttleMode = o[i - 1]; }
    else if (e.code === 'KeyE' || e.code === 'KeyF') { if (seated) toggleStand(false); else if (cb.bridge.isNearChair(px, pz)) toggleStand(true); }
  };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false; };
  const onBlur = () => { dragId = null; touchRudder = 0; moveX = 0; moveY = 0; for (const k of Object.keys(keys)) keys[k] = false; };
  const onMouseDown = (e: MouseEvent) => { if (!active || e.target !== domEl) return; if (e.button === 2 && seated) { zoomed = !zoomed; cb.bridge.setOpticView(zoomed); } else if (e.button === 0 && seated && document.pointerLockElement === domEl) fire(); };
  const onMouseMoveLock = (e: MouseEvent) => { if (!active || document.pointerLockElement !== domEl) return; const s = (zoomed ? 0.0014 : 0.0028) * getMouseSensitivity(); tgtYaw = seated ? THREE.MathUtils.clamp(tgtYaw - THREE.MathUtils.clamp(e.movementX, -48, 48) * s, -1.65, 1.65) : tgtYaw - THREE.MathUtils.clamp(e.movementX, -48, 48) * s; tgtPitch = THREE.MathUtils.clamp(tgtPitch - THREE.MathUtils.clamp(e.movementY, -48, 48) * s * 0.72, -0.45, 0.42); };
  const onPtrDown = (e: PointerEvent) => { if (!active || dragId !== null || e.target !== domEl || (e.pointerType === 'mouse' && document.pointerLockElement === domEl)) return; if (e.cancelable) e.preventDefault(); dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; ptrDownT = performance.now(); ptrMoveDist = 0; };
  const onPtrMove = (e: PointerEvent) => { if (!active || dragId !== e.pointerId) return; if (e.cancelable) e.preventDefault(); const dx = THREE.MathUtils.clamp(e.clientX - lastX, -48, 48), dy = THREE.MathUtils.clamp(e.clientY - lastY, -48, 48); ptrMoveDist += Math.hypot(dx, dy); lastX = e.clientX; lastY = e.clientY; const s = (zoomed ? 0.0020 : 0.0044) * (e.pointerType === 'touch' ? 1 : getMouseSensitivity()); tgtYaw = seated ? THREE.MathUtils.clamp(tgtYaw - dx * s, -1.65, 1.65) : tgtYaw - dx * s; tgtPitch = THREE.MathUtils.clamp(tgtPitch - dy * s * 0.72, -0.45, 0.42); };
  const onPtrUp = (e: PointerEvent) => {
    if (dragId !== e.pointerId) return; dragId = null;
    if (seated && ptrMoveDist < 12 && performance.now() - ptrDownT < 220) {
      const rect = domEl.getBoundingClientRect(), tx = ((e.clientX - rect.left) / rect.width) * 2 - 1, ty = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      let hitE: any = null, bestD = 0.22;
      for (const en of getEnemies()) { _d.set(en.x, 3.8, en.z).project(camera); if (_d.z < -1 || _d.z > 1) continue; const dd = Math.hypot(_d.x - tx, _d.y - ty); if (dd < bestD) { bestD = dd; hitE = en; } }
      if (hitE) aimAtEnemy(hitE);
    }
  };
  const clearMissiles = () => { for (const m of missiles) { scene.remove(m.mesh); scene.remove(m.trail); } missiles.length = 0; };

  function start(targetShip: any, bonus: number, pose?: BridgePose) {
    cleanup(); active = true; ship = targetShip; hijackBonus = bonus; hp = 100; speed = 4.5; throttleMode = 'HALF';
    rudder = 0; keyRudder = 0; touchRudder = 0; zoomed = false; lockedId = null; tasks = { helm: 'manual', sonar: 'track', weapons: 'manual' };
    seated = true; sitBlend = pose ? 0 : 1; px = pose ? pose.px : 0; pz = pose ? pose.pz : -4.2;
    relYaw = tgtYaw = pose ? THREE.MathUtils.clamp(pose.yaw, -1.65, 1.65) : 0; pitch = tgtPitch = pose ? pose.pitch : -0.04;
    moveX = 0; moveY = 0; lastAlertDir = ''; alertSayCd = 0; launchKick = 0; blastShake = 0; hurtFlash = 0; bannerTimer = 2.5; sonarTimer = 1.6; graceSec = GRACE_SEC;
    reloadTotal = getEffectiveReloadSec(BASE_RELOAD); reloadLeft = 0;
    if (!camera.parent) scene.add(camera); if (chairRig.root.parent !== camera) camera.add(chairRig.root);
    chairRig.root.visible = seated && sitBlend > 0.35 && !zoomed; savedNear = camera.near; savedFov = camera.fov; camera.near = 0.05; camera.updateProjectionMatrix();
    try { cb.bridge.mount(ship); cb.bridge.setDoorOpen(true); cb.bridge.setOpticView(false); } catch (e) { console.error('[CapturedShip] bridge.mount failed:', e); }
    try { cb.convertToFriendly(ship); } catch (e) { console.error('[CapturedShip] convertToFriendly failed:', e); }
    const enemies = getEnemies();
    if (enemies.length > 0) {
      let best = enemies[0], bd = Infinity;
      for (const e of enemies) { const d = Math.hypot(e.x - ship.x, e.z - ship.z); if (d < bd) { bd = d; best = e; } }
      ship.heading = Math.atan2(-(best.x - ship.x), -(best.z - ship.z)); lockedId = best.id;
    }
    rt.listen(window, 'keydown', onKeyDown as EventListener); rt.listen(window, 'keyup', onKeyUp as EventListener); rt.listen(window, 'blur', onBlur);
    rt.listen(domEl, 'pointerdown', onPtrDown as EventListener, { passive: false }); rt.listen(window, 'pointermove', onPtrMove as EventListener, { passive: false });
    rt.listen(domEl, 'mousedown', onMouseDown as EventListener); rt.listen(window, 'mousemove', onMouseMoveLock as EventListener);
    rt.listen(window, 'pointerup', onPtrUp as EventListener); rt.listen(window, 'pointercancel', onPtrUp as EventListener);
    say('Helm: Captured warship online! All stations ready.', 3.4);
  }

  function fire(overrideHeading?: number): boolean {
    if (!active || !ship || reloadLeft > 0) return false;
    reloadTotal = getEffectiveReloadSec(BASE_RELOAD); reloadLeft = reloadTotal; launchKick = 1.0;
    const locked = getEnemies().find((e) => e.id === lockedId);
    const ox = ship.x - Math.sin(ship.heading) * 14.5, oz = ship.z - Math.cos(ship.heading) * 14.5;
    const origin = new THREE.Vector3(ox, Math.max(4.6, ship.parts.root.position.y + 5.2), oz);
    let h = typeof overrideHeading === 'number' ? overrideHeading : ship.heading + relYaw;
    if (typeof overrideHeading !== 'number' && locked) {
      const dist = Math.hypot(locked.x - ox, locked.z - oz), spd = locked.ai && Number.isFinite(locked.ai.speed) ? locked.ai.speed : 0, tInt = dist / MSL_SPEED;
      h = Math.atan2(-(locked.x - Math.sin(locked.heading) * spd * tInt - ox), -(locked.z - Math.cos(locked.heading) * spd * tInt - oz));
    }
    const dir = new THREE.Vector3(-Math.sin(h), -0.014, -Math.cos(h)).normalize();
    const mesh = new THREE.Group(), c = new THREE.Mesh(mConeGeo, mConeMat); c.position.z = 1.9;
    mesh.add(new THREE.Mesh(mBodyGeo, mBodyMat), c); mesh.position.copy(origin); mesh.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
    const trail = new THREE.Mesh(mTrailGeo, mTrailMat); trail.position.copy(origin).addScaledVector(dir, -7.2); trail.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
    scene.add(mesh, trail); missiles.push({ mesh, trail, pos: origin.clone(), dir, dist: 0, age: 0 }); cb.onLaunchSound(); return true;
  }

  function takeDamage(dmg: number) {
    if (!active || dmg <= 0 || graceSec > 0) return;
    if (tasks.helm === 'evade' && Math.random() < getActiveHelmsman().evadeChance * 0.55) { say('Helm: Evasive turn — shot glanced off!', 2.0); return; }
    const effDmg = tasks.helm === 'evade' ? dmg * 0.62 : dmg;
    hp = Math.max(0, hp - effDmg); hurtFlash = Math.min(1, 0.5 + effDmg / 30); blastShake = Math.min(1.0, blastShake + 0.65); cb.onHurtSound?.();
  }
  const setTask = (role: keyof CrewTaskState, mode: string, ack?: string) => {
    if (role === 'helm') tasks.helm = mode as HelmTask; else if (role === 'sonar') tasks.sonar = mode as SonarTask; else tasks.weapons = mode as WeaponsTask;
    if (ack) say(ack, 2.8);
  };

  function update(rawDt: number, elapsed: number, threats: IncomingThreat[] = []): { outcome: 'ongoing' | 'victory' | 'defeat'; hud: CapturedHudState } {
    const dt = Math.min(0.05, Math.max(0.001, rawDt)), helm = getActiveHelmsman(), sonar = getActiveSonar(), enemies = getEnemies();
    if (!seated) {
      const mx = THREE.MathUtils.clamp(moveX || ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)), -1, 1);
      const my = THREE.MathUtils.clamp(moveY || ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)), -1, 1);
      px += (-Math.sin(relYaw) * my + Math.cos(relYaw) * mx) * 4.4 * dt; pz += (-Math.cos(relYaw) * my - Math.sin(relYaw) * mx) * 4.4 * dt; [px, pz] = cb.bridge.clampPlayer(px, pz);
    }
    keyRudder = seated ? (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) : 0; evadePhase += dt * 1.45;
    rudder = THREE.MathUtils.damp(rudder, computeHelmRudder(tasks.helm, THREE.MathUtils.clamp(touchRudder || keyRudder, -1, 1), ship, enemies, threats, evadePhase), 5.5, dt);
    speed = THREE.MathUtils.damp(speed, THROTTLE_VAL[throttleMode] * 12.2 * helm.maxThrottleMult, 1.4, dt);
    ship.heading += rudder * 0.42 * helm.turnRateMult * dt * (speed < -0.5 ? -0.75 : 1);
    ship.x += -Math.sin(ship.heading) * speed * dt; ship.z += -Math.cos(ship.heading) * speed * dt;
    ship.parts.root.position.set(ship.x, getWaveHeight(ship.x, ship.z, elapsed) - 0.35, ship.z);
    ship.parts.root.rotation.set(Math.sin(elapsed * 0.95) * 0.022, ship.heading, Math.cos(elapsed * 0.8) * 0.032 - rudder * 0.04);

    relYaw = THREE.MathUtils.damp(relYaw, tgtYaw, 14, dt); pitch = THREE.MathUtils.damp(pitch, tgtPitch, 14, dt);
    const aimH = ship.heading + relYaw, fx = -Math.sin(aimH), fz = -Math.cos(aimH);
    let bestE: any = null, bestAng = zoomed ? 0.16 : 0.28;
    for (const e of enemies) {
      const dx = e.x - ship.x, dz = e.z - ship.z, dist = Math.hypot(dx, dz); if (dist < 1 || dist > 950 * sonar.rangeMult) continue;
      const ang = Math.acos(THREE.MathUtils.clamp((dx * fx + dz * fz) / dist, -1, 1)); if (ang < bestAng) { bestAng = ang; bestE = e; }
    }
    if (bestE) {
      lockedId = bestE.id;
      if (seated && dragId === null && bestAng < 0.12) tgtYaw = THREE.MathUtils.damp(tgtYaw, THREE.MathUtils.clamp(wrapPi(Math.atan2(-(bestE.x - ship.x), -(bestE.z - ship.z)) - ship.heading), -1.65, 1.65), 4.5, dt);
    } else if (!enemies.some((e) => e.id === lockedId)) lockedId = null;

    reloadLeft = Math.max(0, reloadLeft - dt); graceSec = Math.max(0, graceSec - dt); bannerTimer = Math.max(0, bannerTimer - dt);
    hurtFlash = Math.max(0, hurtFlash - dt * 2.2); calloutTimer = Math.max(0, calloutTimer - dt); if (calloutTimer <= 0) callout = '';
    launchKick = Math.max(0, launchKick - dt / 0.35); blastShake = Math.max(0, blastShake - dt * 2.2); alertSayCd = Math.max(0, alertSayCd - dt);
    sitBlend = seated ? Math.min(1, sitBlend + dt / SIT_DUR) : Math.max(0, sitBlend - dt / SIT_DUR);
    const ease = sitBlend * sitBlend * (3 - 2 * sitBlend), nearChair = !seated && cb.bridge.isNearChair(px, pz);
    cb.bridge.update(dt, elapsed, false, nearChair, rudder, THROTTLE_VAL[throttleMode]); cb.bridge.setOpticView(zoomed && seated); cb.crewAI.updateBridge(elapsed);
    ship.parts.root.updateMatrixWorld(true);
    if (zoomed && seated) _camL.set(0, BRIDGE_DECK_Y + 1.88, BRIDGE_Z_FWD - 0.32).applyMatrix4(ship.parts.root.matrixWorld);
    else { cb.bridge.getChairCamLocal(_chairL); _standL.set(px, BRIDGE_DECK_Y + EYE_H, pz); _camL.lerpVectors(_standL, _chairL, ease).applyMatrix4(ship.parts.root.matrixWorld); }
    const kickP = launchKick * launchKick * 0.045, kickY = (Math.random() - 0.5) * launchKick * 0.014, bAmp = blastShake * blastShake * 0.028;
    camera.position.set(_camL.x + (Math.random() - 0.5) * bAmp * 8, _camL.y + Math.sin(elapsed * 1.1) * 0.03, _camL.z + (Math.random() - 0.5) * bAmp * 8);
    camera.rotation.order = 'YXZ'; camera.rotation.set(THREE.MathUtils.lerp(pitch, Math.min(0.32, Math.max(-0.34, pitch)), ease) + kickP + (Math.random() - 0.5) * bAmp, ship.heading + relYaw + kickY, -rudder * 0.018 + Math.cos(elapsed * 0.8) * 0.014);
    camera.fov = THREE.MathUtils.damp(camera.fov, zoomed && seated ? 22 : seated ? 58 : 62, 10, dt); camera.updateProjectionMatrix();
    chairRig.root.visible = seated && sitBlend > 0.35 && !zoomed;
    if (chairRig.root.visible) { chairRig.left.position.y = -0.34 - rudder * 0.015; chairRig.right.position.y = -0.34 + rudder * 0.015; }

    const autoTgt = findAutoFireTarget(tasks.weapons, ship, enemies, reloadLeft);
    if (autoTgt) { fire(autoTgt.heading); say(`Torpedo: Auto-firing missile (${autoTgt.dist}m)!`, 1.8); }
    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i], step = MSL_SPEED * dt; m.age += dt; m.pos.addScaledVector(m.dir, step); m.dist += step; m.mesh.position.copy(m.pos); m.trail.position.copy(m.pos).addScaledVector(m.dir, -7.2);
      if (!Number.isFinite(m.pos.x) || !Number.isFinite(m.pos.y) || !Number.isFinite(m.pos.z)) { scene.remove(m.mesh); scene.remove(m.trail); missiles.splice(i, 1); continue; }
      let hitEnemy: any = null; for (const e of enemies) { if (Math.hypot(m.pos.x - e.x, m.pos.z - e.z) < 20 && m.pos.y > -4 && m.pos.y < 15) { hitEnemy = e; break; } }
      if (hitEnemy) { _v.set(hitEnemy.x, 3.2, hitEnemy.z); blastShake = Math.min(1, blastShake + Math.max(0.2, 0.7 - m.pos.distanceTo(camera.position) / 500)); scene.remove(m.mesh); scene.remove(m.trail); missiles.splice(i, 1); cb.onHitEnemy(hitEnemy, _v.clone()); }
      else if (m.age >= MSL_MAX_LIFE || m.dist >= MSL_MAX_RANGE || m.pos.y <= getWaveHeight(m.pos.x, m.pos.z, elapsed) - 0.4) { _v.copy(m.pos); scene.remove(m.mesh); scene.remove(m.trail); missiles.splice(i, 1); cb.onMissBlast(_v.clone()); }
    }
    const lockedObj = bestE || enemies.find((e) => e.id === lockedId) || null;
    let leadPip: { xPct: number; yPct: number } | null = null, lockedDist: number | null = null;
    if (lockedObj && seated) {
      lockedDist = Math.round(Math.hypot(lockedObj.x - ship.x, lockedObj.z - ship.z));
      const spd = lockedObj.ai && Number.isFinite(lockedObj.ai.speed) ? lockedObj.ai.speed : 0, tInt = lockedDist / MSL_SPEED;
      _d.set(lockedObj.x - Math.sin(lockedObj.heading) * spd * tInt, 3.8, lockedObj.z - Math.cos(lockedObj.heading) * spd * tInt).project(camera);
      if (_d.z >= -1 && _d.z <= 1) leadPip = { xPct: (_d.x * 0.5 + 0.5) * 100, yPct: (-_d.y * 0.5 + 0.5) * 100 };
    }
    const incomingAlert = evaluateIncomingAlert(tasks.sonar, ship, threats);
    if (tasks.sonar === 'earlyWarn' && incomingAlert.active && (incomingAlert.dirLabel !== lastAlertDir || alertSayCd <= 0)) { lastAlertDir = incomingAlert.dirLabel; alertSayCd = 4.5; say(`Sonar: Incoming missile ${incomingAlert.dirLabel} (${incomingAlert.distM}m)!`, 2.6); }
    else if (!incomingAlert.active) lastAlertDir = '';
    sonarTimer -= dt;
    if (sonarTimer <= 0 && enemies.length > 0 && bannerTimer <= 0.4 && !incomingAlert.active) { sonarTimer = sonar.clutterReduce ? 6.5 : 8.5; const e0 = enemies[0], deg = Math.round(((-THREE.MathUtils.radToDeg(Math.atan2(-(e0.x - ship.x), -(e0.z - ship.z)))) % 360 + 360) % 360); say(`Sonar: Hostile bearing ${deg}°, ${Math.round(Math.hypot(e0.x - ship.x, e0.z - ship.z))}m.`, 3.0); }
    return { outcome: enemies.length === 0 ? 'victory' : hp <= 0 ? 'defeat' : 'ongoing', hud: { hpPct: hp, enemiesLeft: enemies.length, reloadLeft, reloadTotal, throttle: throttleMode, evadeActive: tasks.helm === 'evade', zoomed, bannerAlpha: Math.min(1, bannerTimer / 1.0), hurtFlash, callout, leadPip, lockedDist, bearingDeg: Math.round(((-THREE.MathUtils.radToDeg(aimH)) % 360 + 360) % 360), seated, nearChair, tasks: { ...tasks }, incomingAlert } };
  }

  function cleanup() {
    cb.bridge.setOpticView(false); rt.disposeAll(); clearMissiles(); chairRig.root.visible = false;
    if (chairRig.root.parent === camera) camera.remove(chairRig.root);
    if (active) { camera.near = savedNear || 0.5; camera.fov = savedFov || 52; camera.updateProjectionMatrix(); }
    active = false; dragId = null; ship = null; moveX = 0; moveY = 0; zoomed = false; lockedId = null;
    bannerTimer = 0; callout = ''; calloutTimer = 0; hurtFlash = 0; blastShake = 0; launchKick = 0;
    for (const k of Object.keys(keys)) keys[k] = false;
  }

  return {
    start, update, fire: () => fire(), takeDamage, cleanup, clearMissiles, setTask, toggleStand, cycleNextTarget,
    setThrottle: (m: ThrottleMode) => { throttleMode = m; }, setTouchRudder: (v: number) => { touchRudder = THREE.MathUtils.clamp(v, -1, 1); }, setTouchMove: (x: number, y: number) => { moveX = x; moveY = y; },
    toggleEvade: () => { const next: HelmTask = tasks.helm === 'evade' ? 'manual' : 'evade'; setTask('helm', next, next === 'evade' ? 'Helm: Switching to Auto-Evade, Captain!' : 'Helm: Holding steady course.'); return next === 'evade'; },
    toggleZoom: () => { zoomed = !zoomed; cb.bridge.setOpticView(zoomed && seated); return zoomed; },
    isActive: () => active, isInGrace: () => active && graceSec > 0, getHijackBonus: () => hijackBonus,
    getTargetRoot: () => (ship ? ship.parts.root : null),
    getTargetState: () => { if (!ship) return null; dummyState.position.set(ship.x, 0, ship.z); dummyState.heading = ship.heading; dummyState.speed = speed; dummyState.depth = 0; return dummyState; },
    addBlastShake: (amt: number) => { blastShake = Math.min(1.0, blastShake + amt); },
    dispose() { cleanup(); chairRig.dispose(); mBodyGeo.dispose(); mConeGeo.dispose(); mTrailGeo.dispose(); mBodyMat.dispose(); mConeMat.dispose(); mTrailMat.dispose(); },
  };
}
