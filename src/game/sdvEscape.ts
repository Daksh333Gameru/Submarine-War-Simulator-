import * as THREE from 'three';
import { createEscapePodCockpit, type EscapePodCockpitRig } from './escapePodCockpit.ts';
import { createSdvCrewAi } from './sdvCrewAi.ts';
import { getMultiplayerState } from '../net/squadNet.ts';
import { createSoftLightShafts, type SoftLightShafts } from '../graphics/underwaterFx.ts';
import type { LightPool } from './lightPool.ts';
import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts';
import { getFleetPerks } from '../shop/shopState.ts';
import { getAliveCrewCount, isCrewKia } from './crewCasualties.ts';

const O2_BY_DIFF: Record<string, number> = { easy: 34, normal: 28, hard: 23 };
const BOARD_DIST_M = 14.5, BUBBLE_COUNT = 54, DEBRIS_COUNT = 3, STREAK_COUNT = 36;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _eu = new THREE.Euler(), _v3 = new THREE.Vector3(), _s3 = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _proj = new THREE.Vector3(), _uwColor = new THREE.Color(0x064457), _shipPos = new THREE.Vector3();

export interface SdvHudState {
  o2Pct: number; hpPct: number; distM: number; depthM: number;
  canBoard: boolean; boosting: boolean; markerX: number; markerY: number; markerOnScreen: boolean; warningPulse: number;
}

export function createSdvEscape(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, domEl: HTMLElement,
  _warmup: { acquire: (q: string) => any } | null,
  onSound?: (k: string, a?: any) => void, onCallout?: (text: string) => void, lightPool?: LightPool
) {
  let active = false, targetShip: any = null, pos = new THREE.Vector3(), yaw = 0, pitch = 0, savedNear = 0.5;
  let hp = 100, o2 = 28, maxO2 = 28, pulseTimer = 0, shake = 0, warningPulse = 0, elapsed = 0, calloutStage = 0;
  let dragId: number | null = null, lastX = 0, lastY = 0, steerX = 0, steerY = 0, boostTouch = false;
  let savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let cockpit: EscapePodCockpitRig | null = null, bubbles: THREE.InstancedMesh | null = null, debris: THREE.InstancedMesh | null = null;
  let streaks: THREE.InstancedMesh | null = null, shafts: THREE.Group | null = null, surfacePlane: THREE.Mesh | null = null;
  let ringMesh: THREE.Mesh | null = null, ladderBeacon: THREE.Group | null = null, ringAge = -1, ringTimer = 2.6, bCursor = 0;
  const crewAi = createSdvCrewAi(scene, { onFirstAtLadder: (line) => onCallout?.(line) });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const ringPos = new THREE.Vector3(), disposables: any[] = [];
  const bubbleData = Array.from({ length: BUBBLE_COUNT }, () => ({ x: 0, y: -999, z: 0, vy: 1.5, life: 0, s: 0.14 }));
  const debrisData = Array.from({ length: DEBRIS_COUNT }, () => ({ x: 0, y: -2, z: 0, vy: -3.2, spin: 1.2 }));
  const streakData = Array.from({ length: STREAK_COUNT }, () => ({ x: (Math.random() - 0.5) * 18, y: (Math.random() - 0.5) * 9, z: -Math.random() * 24 }));
  const keys = Object.create(null) as Record<string, boolean>;
  const onKeyDown = (e: KeyboardEvent) => { if (active && !isTypingTarget(e.target)) keys[e.code] = true; }, onKeyUp = (e: KeyboardEvent) => { keys[e.code] = false; };
  const onBlur = () => { dragId = null; boostTouch = false; steerX = 0; steerY = 0; for (const k of Object.keys(keys)) keys[k] = false; };
  const onPtrDown = (e: PointerEvent) => { if (!active || dragId !== null || e.target !== domEl) return; if (e.pointerType === 'mouse' && document.pointerLockElement === domEl) return; if (e.cancelable) e.preventDefault(); dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; };
  const onPtrMove = (e: PointerEvent) => { if (!active || dragId !== e.pointerId) return; if (e.cancelable) e.preventDefault(); const m = e.pointerType === 'touch' ? 1 : getMouseSensitivity(); yaw -= THREE.MathUtils.clamp(e.clientX - lastX, -48, 48) * 0.0052 * m; pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.clientY - lastY, -48, 48) * 0.0038 * m, -0.55, 0.48); lastX = e.clientX; lastY = e.clientY; };
  const onMouseMoveLock = (e: MouseEvent) => { if (!active || document.pointerLockElement !== domEl) return; const m = getMouseSensitivity(); yaw -= THREE.MathUtils.clamp(e.movementX, -48, 48) * 0.0032 * m; pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.movementY, -48, 48) * 0.0026 * m, -0.55, 0.48); };
  const onPtrUp = (e: PointerEvent) => { if (dragId === e.pointerId) dragId = null; };

  function buildTemporary(_quality: string) {
    cockpit = createEscapePodCockpit();
    cockpit.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    camera.add(cockpit.root);

    const surfG = new THREE.PlaneGeometry(180, 180); surfG.rotateX(Math.PI / 2);
    const surfM = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    surfacePlane = new THREE.Mesh(surfG, surfM); surfacePlane.position.y = 0; scene.add(surfacePlane);
    shafts = createSoftLightShafts(scene, 7, 26, 26) as unknown as THREE.Group;
    (shafts as unknown as SoftLightShafts).setQuality(_quality !== 'low');
    const stGeo = new THREE.BoxGeometry(0.025, 0.025, 1.0), stMat = new THREE.MeshBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.34, depthWrite: false });
    streaks = new THREE.InstancedMesh(stGeo, stMat, STREAK_COUNT); streaks.frustumCulled = false; camera.add(streaks);
    const bGeo = new THREE.SphereGeometry(0.055, 5, 4), bMat = new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.35, depthWrite: false });
    bubbles = new THREE.InstancedMesh(bGeo, bMat, BUBBLE_COUNT); bubbles.frustumCulled = false; scene.add(bubbles);
    const dGeo = new THREE.BoxGeometry(0.85, 0.08, 0.48), dMat = new THREE.MeshStandardMaterial({ color: 0x3b4956, roughness: 0.72, metalness: 0.58 });
    debris = new THREE.InstancedMesh(dGeo, dMat, DEBRIS_COUNT); debris.frustumCulled = false; scene.add(debris);
    const rGeo = new THREE.RingGeometry(4.5, 4.95, 28); rGeo.rotateX(-Math.PI / 2); ringMesh = new THREE.Mesh(rGeo, ringMat); ringMesh.position.set(0, -999, 0); scene.add(ringMesh);
    // Grounded naval boarding ladder sonar beacon near warship hull
    const lbGroup = new THREE.Group();
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 6.2, 6), poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.7 });
    const rungGeo = new THREE.BoxGeometry(0.85, 0.05, 0.05), lampGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.85 });
    const railL = new THREE.Mesh(poleGeo, poleMat); railL.position.set(-0.42, -3.1, 0);
    const railR = new THREE.Mesh(poleGeo, poleMat); railR.position.set(0.42, -3.1, 0);
    const beaconLamp = new THREE.Mesh(lampGeo, lampMat); beaconLamp.position.set(0, -4.6, 0.14);
    lbGroup.add(railL, railR, beaconLamp);
    for (let r = 0; r < 6; r++) { const rung = new THREE.Mesh(rungGeo, poleMat); rung.position.set(0, -0.8 - r * 0.9, 0); lbGroup.add(rung); }
    ladderBeacon = lbGroup; scene.add(ladderBeacon);
    disposables.push(surfG, surfM, stGeo, stMat, bGeo, bMat, dGeo, dMat, rGeo, poleGeo, poleMat, rungGeo, lampGeo, lampMat);
  }

  function spawnDebrisAhead(idx: number) {
    const d = debrisData[idx], t = (idx + 1) * 0.25 + Math.random() * 0.14;
    const tx = targetShip ? targetShip.x : pos.x, tz = targetShip ? targetShip.z : pos.z - 80;
    const side = (idx % 2 === 0 ? 1 : -1) * (2.5 + Math.random() * 4.5), len = Math.max(1, Math.hypot(tx - pos.x, tz - pos.z));
    d.x = THREE.MathUtils.lerp(pos.x, tx, t) - ((tz - pos.z) / len) * side;
    d.z = THREE.MathUtils.lerp(pos.z, tz, t) + ((tx - pos.x) / len) * side;
    d.y = -1.5; d.vy = -(2.4 + Math.random() * 1.4); d.spin = (Math.random() > 0.5 ? 1 : -1) * (0.9 + Math.random() * 0.8);
  }

  function start(subState: any, ship: any, difficulty: string, quality = 'high') {
    cleanup(); active = true; targetShip = ship; elapsed = 0; shake = 0; warningPulse = 0;
    maxO2 = O2_BY_DIFF[difficulty] || 28; o2 = maxO2; hp = 100; pulseTimer = 0.2;
    ringTimer = 2.6; ringAge = -1; steerX = 0; steerY = 0; boostTouch = false; calloutStage = 0;
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.04; camera.updateProjectionMatrix();
    const sx = subState.position.x, sz = subState.position.z, dx = ship.x - sx, dz = ship.z - sz, dist = Math.max(1, Math.hypot(dx, dz));
    const spawnDist = Math.min(dist, 128);
    pos.set(ship.x - (dx / dist) * spawnDist, -10.0, ship.z - (dz / dist) * spawnDist);
    yaw = Math.atan2(-(ship.x - pos.x), -(ship.z - pos.z)); pitch = 0.04;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    buildTemporary(quality);
    for (let i = 0; i < DEBRIS_COUNT; i++) spawnDebrisAhead(i);
    for (const b of bubbleData) { b.life = 0; b.y = -999; }
    const mp = getMultiplayerState(), aliveCount = getAliveCrewCount();
    _shipPos.set(ship.x, -4.0, ship.z); crewAi.launch(pos, yaw, _shipPos, mp.active ? Math.max(0, aliveCount - Math.max(0, mp.players.length - 1)) : aliveCount);
    pulseTimer = 1.2 + Math.random() * 1.1;
    window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('blur', onBlur);
    domEl.addEventListener('pointerdown', onPtrDown, { passive: false }); window.addEventListener('pointermove', onPtrMove, { passive: false }); window.addEventListener('mousemove', onMouseMoveLock);
    window.addEventListener('pointerup', onPtrUp); window.addEventListener('pointercancel', onPtrUp);
    if (onCallout && !isCrewKia('helmsman')) onCallout('Driver: Flanking you — stay sharp, Captain!');
    if (onSound) onSound('hatch');
  }

  function update(rawDt: number): { outcome: 'ongoing' | 'board' | 'fail'; hud: SdvHudState } {
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); elapsed += dt;
    const moveX = THREE.MathUtils.clamp(steerX || ((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0)), -1, 1);
    const keyVert = (keys.Space ? 1 : 0) - (keys.KeyC ? 1 : 0);
    const moveY = THREE.MathUtils.clamp(steerY || keyVert || ((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0)), -1, 1);
    const boosting = boostTouch || Boolean(keys.ShiftLeft || keys.ShiftRight);
    yaw -= moveX * 1.45 * dt;
    const speed = (boosting ? 14.8 : 9.4) * getFleetPerks().escapeSpeedMult;
    _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    pos.x += _fwd.x * speed * dt; pos.z += _fwd.z * speed * dt;
    pos.y = THREE.MathUtils.clamp(pos.y + moveY * 4.4 * dt, -18.0, -3.0);

    if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.022; }
    if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
    if (surfacePlane) surfacePlane.position.set(pos.x, 0, pos.z);
    if (shafts) (shafts as unknown as SoftLightShafts).update(elapsed, pos.x, pos.z, 0.16);

    o2 = Math.max(0, o2 - dt * (boosting ? 1.48 : 1.0));
    pulseTimer -= dt; if (pulseTimer <= 0) { pulseTimer = (boosting ? 0.95 : 1.35) + Math.random() * 1.15; onSound?.('softBubble', boosting); }
    shake = Math.max(0, shake - dt * 2.1);
    const sAmp = shake * shake * 0.42;
    camera.position.set(pos.x + (Math.random() - 0.5) * sAmp, pos.y + (Math.random() - 0.5) * sAmp, pos.z);
    camera.rotation.order = 'YXZ'; camera.rotation.set(pitch + moveY * 0.08 + Math.sin(elapsed * 2.1) * 0.012, yaw, -moveX * 0.14);
    camera.fov = THREE.MathUtils.damp(camera.fov, boosting ? 66 : 56, 6, dt); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    if (targetShip) { _shipPos.set(targetShip.x, -4.0, targetShip.z); crewAi.update(dt, elapsed, _shipPos, Math.hypot(targetShip.x - pos.x, targetShip.z - pos.z), ringAge >= 0 ? ringPos : null); }
    if (lightPool) { lightPool.sdvLamp.position.set(pos.x + _fwd.x * 2.4, pos.y - 0.15, pos.z + _fwd.z * 2.4); lightPool.sdvLamp.intensity = boosting ? 2.4 : 1.7; }

    if (streaks) {
      _q.identity();
      const sp = boosting ? 28 : 11, len = boosting ? 2.1 : 0.75;
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = streakData[i]; s.z += sp * dt;
        if (s.z > 2) { s.z = -24; s.x = (Math.random() - 0.5) * 18; s.y = (Math.random() - 0.5) * 9; }
        _v3.set(s.x, s.y, s.z); _s3.set(1, 1, len); _m4.compose(_v3, _q, _s3); streaks.setMatrixAt(i, _m4);
      }
      streaks.instanceMatrix.needsUpdate = true;
    }

    if (debris) {
      for (let i = 0; i < DEBRIS_COUNT; i++) {
        const d = debrisData[i]; d.y += d.vy * dt; if (d.y < -23) spawnDebrisAhead(i);
        _eu.set(elapsed * d.spin, elapsed * 0.7 * d.spin, 0);
        _q.setFromEuler(_eu);
        _v3.set(d.x, d.y, d.z); _s3.setScalar(1.0 + i * 0.22); _m4.compose(_v3, _q, _s3); debris.setMatrixAt(i, _m4);
        if (Math.hypot(d.x - pos.x, d.y - pos.y, d.z - pos.z) < 2.2) { hp = Math.max(0, hp - 12); o2 = Math.max(0, o2 - 1.6); shake = 0.85; warningPulse = 1.0; spawnDebrisAhead(i); if (onSound) onSound('hullHit'); }
      }
      debris.instanceMatrix.needsUpdate = true;
    }
    if (ladderBeacon && targetShip) {
      ladderBeacon.position.set(targetShip.x, 0, targetShip.z);
      ladderBeacon.rotation.y = Math.atan2(pos.x - targetShip.x, pos.z - targetShip.z);
    }

    ringTimer -= dt;
    if (ringTimer <= 0 && targetShip && Math.hypot(targetShip.x - pos.x, targetShip.z - pos.z) > 22) {
      ringTimer = 4.6; ringAge = 0;
      ringPos.set(pos.x + _fwd.x * 26 + _right.x * (Math.random() - 0.5) * 9, pos.y, pos.z + _fwd.z * 26 + _right.z * (Math.random() - 0.5) * 9);
    }
    if (ringMesh && ringAge >= 0) {
      ringAge += dt; const t = ringAge / 1.85, sc = 0.65 + t * 2.1;
      ringMesh.position.copy(ringPos); ringMesh.scale.set(sc, 1, sc); ringMat.opacity = Math.max(0, (1 - t) * 0.72);
      if (ringAge >= 1.65 && ringAge - dt < 1.65 && Math.hypot(ringPos.x - pos.x, ringPos.z - pos.z) < 10.5) { hp = Math.max(0, hp - Math.round(16 * getFleetPerks().depthChargeDmgMult)); o2 = Math.max(0, o2 - 2.0); shake = 1.0; warningPulse = 1.0; if (onSound) onSound('hullHit'); }
      if (ringAge >= 1.85) { ringAge = -1; ringMat.opacity = 0; }
    }

    if (bubbles) {
      const spawns = boosting ? 3 : 2;
      for (let s = 0; s < spawns; s++) {
        const b = bubbleData[bCursor]; bCursor = (bCursor + 1) % BUBBLE_COUNT;
        const side = (Math.random() > 0.5 ? 1 : -1) * (1.85 + Math.random() * 1.15);
        b.x = pos.x - _fwd.x * 0.4 + _right.x * side; b.y = pos.y - 0.6 - Math.random() * 0.4; b.z = pos.z - _fwd.z * 0.4 + _right.z * side;
        b.vy = 1.1 + Math.random() * 1.3; b.life = 1.25; b.s = 0.65 + Math.random() * 1.25;
      }
      _q.identity();
      for (let i = 0; i < BUBBLE_COUNT; i++) {
        const b = bubbleData[i];
        if (b.life > 0) { b.life -= dt; b.y += b.vy * dt; _v3.set(b.x, b.y, b.z); _s3.setScalar(b.s * Math.min(1, b.life)); }
        else { _v3.set(0, -999, 0); _s3.setScalar(0.001); }
        _m4.compose(_v3, _q, _s3); bubbles.setMatrixAt(i, _m4);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    }

    warningPulse = Math.max(0, warningPulse - dt * 2.2);
    const distM = targetShip ? Math.max(0, Math.hypot(targetShip.x - pos.x, targetShip.z - pos.z) - 8) : 0;
    if (onCallout && calloutStage === 0 && distM <= 42) { calloutStage = 1; if (!isCrewKia('torpedo')) onCallout('Weapons: Hull ladder dead ahead!'); }
    else if (onCallout && calloutStage === 1 && distM <= BOARD_DIST_M) { calloutStage = 2; if (!isCrewKia('sonar')) onCallout('Sonar: Boarding ladder in reach!'); }
    const o2Pct = (o2 / maxO2) * 100;
    if (cockpit) {
      cockpit.setControls(moveX, moveY, boosting);
      cockpit.updateDial(targetShip ? Math.atan2(-(targetShip.x - pos.x), -(targetShip.z - pos.z)) - yaw : 0, distM, o2Pct, elapsed);
    }
    _proj.set(targetShip ? targetShip.x : 0, -2.5, targetShip ? targetShip.z : 0).project(camera);
    const inFront = _proj.z < 1;
    return { outcome: o2 <= 0 || hp <= 0 ? 'fail' : 'ongoing', hud: { o2Pct, hpPct: hp, distM, depthM: -pos.y, canBoard: distM <= BOARD_DIST_M, boosting, markerX: THREE.MathUtils.clamp((inFront ? _proj.x : -_proj.x) * 0.5 + 0.5, 0.08, 0.92), markerY: THREE.MathUtils.clamp((inFront ? -_proj.y : 0.85) * 0.5 + 0.5, 0.14, 0.84), markerOnScreen: inFront, warningPulse } };
  }

  function cleanup() {
    if (active) {
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      domEl.removeEventListener('pointerdown', onPtrDown); window.removeEventListener('pointermove', onPtrMove); window.removeEventListener('mousemove', onMouseMoveLock);
      window.removeEventListener('pointerup', onPtrUp); window.removeEventListener('pointercancel', onPtrUp);
    }
    if (lightPool) lightPool.sdvLamp.intensity = 0;
    active = false; dragId = null; targetShip = null; for (const k of Object.keys(keys)) keys[k] = false;
    crewAi.hideAll();
    if (cockpit) { camera.remove(cockpit.root); cockpit.dispose(); cockpit = null; }
    if (streaks) { camera.remove(streaks); streaks.dispose(); streaks = null; }
    if (bubbles) { scene.remove(bubbles); bubbles.dispose(); bubbles = null; } if (debris) { scene.remove(debris); debris.dispose(); debris = null; }
    if (surfacePlane) { scene.remove(surfacePlane); surfacePlane = null; } if (shafts) { (shafts as unknown as SoftLightShafts).dispose(); shafts = null; }
    if (ringMesh) { scene.remove(ringMesh); ringMesh = null; } if (ladderBeacon) { scene.remove(ladderBeacon); ladderBeacon = null; }
    for (const d of disposables) d.dispose(); disposables.length = 0;
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    camera.near = savedNear || 0.5; camera.fov = 52; camera.updateProjectionMatrix();
  }
  return { start, update, cleanup, setTouchSteer: (x: number, y: number) => { steerX = x; steerY = y; }, setTouchBoost: (on: boolean) => { boostTouch = on; }, isActive: () => active, dispose() { cleanup(); crewAi.dispose(); ringMat.dispose(); } };
}
