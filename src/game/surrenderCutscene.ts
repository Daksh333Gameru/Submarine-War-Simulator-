import * as THREE from 'three';
import { getWaveHeight } from '../graphics/oceanMath.ts';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import { LADDER_SPEC } from './boardingProps.js';
import { createFpsCutsceneRig } from '../models/fpsCutsceneRig.ts';
import type { LightPool } from './lightPool.ts';
import { isCrewIndexKia } from './crewCasualties.ts';

const B1 = 1.9, B2 = 3.9, TOTAL_DUR = 6.0, RAFT_START_OFF = 7.4, RAFT_END_OFF = 19.5, SMOKE_N = 14, FIRE_N = 8;
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _look = new THREE.Vector3(), _handL = new THREE.Vector3(), _handR = new THREE.Vector3();
const _raftStart = new THREE.Vector3(), _raftEnd = new THREE.Vector3(), _boardStart = new THREE.Vector3(-2.5, 1.5, 0);

function setCrewPose(member: any, mode: 'seated' | 'wave' | 'climb', t: number, idx: number) {
  if (!member?.joints) return;
  const j = member.joints, sway = Math.sin(t * 2.2 + idx * 1.35);
  j.hips.position.y = mode === 'climb' ? 0.78 : 0.22;
  j.hips.rotation.set(0, 0, sway * 0.03);
  j.spine.rotation.set(mode === 'climb' ? 0.14 : 0.20, sway * 0.05, sway * 0.03);
  j.head.rotation.set(mode === 'climb' ? -0.10 : -0.14, Math.sin(t * 1.3 + idx * 0.9) * 0.10, 0);
  if (mode === 'climb') {
    const s = Math.sin(t * 11 + idx * 1.4);
    j.leftLeg.hip.rotation.set(s * 0.50, 0, 0); j.leftLeg.knee.rotation.x = Math.max(0, -s) * 0.55;
    j.rightLeg.hip.rotation.set(-s * 0.50, 0, 0); j.rightLeg.knee.rotation.x = Math.max(0, s) * 0.55;
    j.leftArm.shoulder.rotation.set(-0.9 + s * 0.35, 0, -0.14); j.rightArm.shoulder.rotation.set(-0.9 - s * 0.35, 0, 0.14);
  } else {
    j.leftLeg.hip.rotation.set(-1.28, 0.14, -0.12); j.leftLeg.knee.rotation.x = 1.44;
    j.rightLeg.hip.rotation.set(-1.28, -0.14, 0.12); j.rightLeg.knee.rotation.x = 1.44;
    if (mode === 'seated') {
      j.leftArm.shoulder.rotation.set(-0.76, 0.18, -0.28); j.leftArm.elbow.rotation.x = -0.82;
      j.rightArm.shoulder.rotation.set(-0.76, -0.18, 0.28); j.rightArm.elbow.rotation.x = -0.82;
    } else {
      const w = Math.sin(t * 4.0 + idx * 1.2) * 0.12;
      j.leftArm.shoulder.rotation.set(-2.15 + w, 0.22, -0.24); j.leftArm.elbow.rotation.x = -0.46;
      j.rightArm.shoulder.rotation.set(-0.72, -0.16, 0.28); j.rightArm.elbow.rotation.x = -0.86;
    }
  }
}

/** 6.0s 1st-Person POV Surrender Cutscene (3 beats, zero stray bow sphere/wheel/duplicate flags). */
export function createSurrenderCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, sub: any,
  warmup: { acquire: (q: string) => any },
  opts: { lightPool?: LightPool; onSound?: (k: string, a?: any) => void; onSplash?: (x: number, z: number, r: number, s: number) => void; onComplete?: () => void } = {}
) {
  const sprites = acquireCutsceneSprites();
  const fpsRig = createFpsCutsceneRig();
  const fxRoot = new THREE.Group(); fxRoot.name = 'surrender_fx'; fxRoot.visible = false; scene.add(fxRoot);

  const smokeList = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x2a2f36, transparent: true, opacity: 0.36, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / SMOKE_N, offZ: (i % 5 - 2) * 3.1 };
  });
  const fireList = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xff922b, transparent: true, opacity: 0.54, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i * 1.6, offZ: (i % 4 - 1.5) * 3.4 };
  });

  let active = false, transitioned = false, time = 0, quality = 'high', cached: any = null, ship: any = null;
  let boatYaw = 0, didHatch = false, didSplash = false, didHorn = false, didCapVoice = false, lastRung = -1;
  let savedSubVis = true, savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubDepth = 0, savedAlarmHex = 0xef4444, savedFov = 52;
  let savedShipX = 0, savedShipZ = 0, savedShipValid = false, subH = 0;
  const subOrigin = new THREE.Vector3(), crewSlice: any[] = [];
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];

  function applyWaveBuoyancy(obj: THREE.Object3D, x: number, z: number, yaw: number, elapsed: number) {
    const tier: 0 | 1 | 2 = quality === 'low' ? 0 : quality === 'ultra' ? 2 : 1;
    const hC = getWaveHeight(x, z, elapsed, tier);
    const fx = -Math.sin(yaw) * 1.8, fz = -Math.cos(yaw) * 1.8, rx = Math.cos(yaw) * 0.9, rz = -Math.sin(yaw) * 0.9;
    obj.position.set(x, hC + 0.06, z); obj.rotation.order = 'YXZ';
    obj.rotation.set(Math.atan2(getWaveHeight(x + fx, z + fz, elapsed, tier) - hC, 1.8) * 0.65, yaw, -Math.atan2(getWaveHeight(x + rx, z + rz, elapsed, tier) - hC, 0.9) * 0.55);
  }

  function start(targetShip: any, nextQuality: string) {
    cleanup(); active = true; transitioned = false; time = 0; quality = nextQuality || 'high'; ship = targetShip;
    didHatch = false; didSplash = false; didHorn = false; didCapVoice = false; lastRung = -1;
    cached = warmup.acquire(quality);
    const pack = cached?.surrenderPack; if (!pack || !cached?.crew?.length) { finish(); return; }
    savedFov = camera.fov || 52; fpsRig.attach(camera, 0.04); camera.fov = 58; camera.updateProjectionMatrix();
    if (opts.lightPool) savedAlarmHex = opts.lightPool.alarmGlow.color.getHex();
    savedSubVis = sub.parts.root.visible; savedSubDepth = sub.state.depth || 0; savedSubPosY = Math.max(-0.5, sub.parts.root.position.y);
    savedSubRotX = sub.parts.root.rotation.x; savedSubRotZ = sub.parts.root.rotation.z; sub.parts.root.position.y = savedSubPosY;
    subOrigin.set(sub.state.position.x, savedSubPosY, sub.state.position.z); subH = sub.state.heading || 0;
    savedShipValid = Boolean(ship && ship.parts?.root); if (savedShipValid) { savedShipX = ship.x; savedShipZ = ship.z; }
    if (cached.props) { cached.props.hatchGroup.visible = true; cached.props.rhib.visible = false; cached.props.setHatchState(1.82, 0, 0.35); }
    pack.bay.reset(); pack.bay.setVisible(false); sub.parts.escapeBay?.reset?.();
    pack.boat.reset(); pack.boat.setVisible(true); pack.flags.setVisible(false); pack.wreck.reset(); fxRoot.visible = true;
    crewSlice.length = 0; savedParents.length = 0;
    for (let i = 0; i < 4; i++) {
      const m = cached.crew[i]; if (!m) continue;
      savedParents.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      sub.parts.root.add(m.root); m.root.position.set(0, 3.3, 6.2); m.root.rotation.set(0, Math.PI * 0.5, 0); m.root.visible = false;
      if (i < 3) crewSlice.push(isCrewIndexKia(i + 1) ? null : m);
    }
    const rX = Math.cos(subH), rZ = -Math.sin(subH);
    _raftStart.set(subOrigin.x + rX * RAFT_START_OFF, 0, subOrigin.z + rZ * RAFT_START_OFF);
    _raftEnd.set(subOrigin.x + rX * RAFT_END_OFF, 0, subOrigin.z + rZ * RAFT_END_OFF);
    boatYaw = subH + Math.PI * 0.5;
    pack.boat.root.position.set(subOrigin.x + rX * 3.1, savedSubPosY + 2.5, subOrigin.z + rZ * 3.1);
    pack.boat.root.rotation.set(0, boatYaw, -0.35);
    opts.onSound?.('fireStart', 0.28);
  }

  function finish() { if (!active || transitioned) return; transitioned = true; const cb = opts.onComplete; cleanup(); cb?.(); }

  function update(dt: number, elapsed: number): { active: boolean; beat: number; radioText: string; fade: number } {
    if (!active || transitioned || !cached?.surrenderPack) return { active: false, beat: 0, radioText: '', fade: 0 };
    time += dt; if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 3, radioText: '', fade: 0 }; }
    const pack = cached.surrenderPack, boat = pack.boat, mw = sub.parts.root.matrixWorld;
    boat.propL.rotation.z += dt * 8; boat.propR.rotation.z -= dt * 8;
    const listU = THREE.MathUtils.smoothstep(time / TOTAL_DUR, 0, 1);
    sub.state.roll = THREE.MathUtils.lerp(0.06, 0.20, listU); sub.state.pitch = THREE.MathUtils.lerp(-0.03, -0.10, listU);
    sub.parts.root.position.y = savedSubPosY - listU * 0.78; sub.parts.root.rotation.order = 'YXZ';
    sub.parts.root.rotation.set(sub.state.pitch, subH, sub.state.roll); sub.parts.root.updateMatrixWorld(true);
    if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(time < B1 ? 0xff2b1e : 0xff7b24); opts.lightPool.alarmGlow.position.set(subOrigin.x, 4.4, subOrigin.z); opts.lightPool.alarmGlow.intensity = 10.5 * (0.82 + Math.sin(elapsed * 18) * 0.18); }
    const fwdX = -Math.sin(subH), fwdZ = -Math.cos(subH), rX = Math.cos(subH), rZ = -Math.sin(subH);
    for (let i = 0; i < SMOKE_N; i++) {
      const sm = smokeList[i], p = (elapsed * 0.34 + sm.phase) % 1, sc = 2.6 + p * 6.4;
      sm.sp.position.set(subOrigin.x + fwdX * sm.offZ + Math.sin(elapsed * 0.9 + i) * 1.1 + p * 3.8, 2.6 + p * 11.0, subOrigin.z + fwdZ * sm.offZ + p * 1.5);
      sm.sp.scale.set(sc, sc, 1); sm.mat.opacity = Math.sin(p * Math.PI) * 0.34;
    }
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireList[i], flick = 0.8 + Math.sin(elapsed * 18 + f.phase) * 0.2;
      f.sp.position.set(subOrigin.x + fwdX * f.offZ, 3.0 + Math.sin(elapsed * 11 + f.phase) * 0.18, subOrigin.z + fwdZ * f.offZ);
      f.sp.scale.set(2.0 * flick, 2.0 * flick, 1); f.mat.opacity = 0.52 * flick;
    }

    let beat = 1, fade = 0;
    if (time < B1) {
      cached.props?.setHatchState(1.82, 0, 0.42);
      if (!didHatch && time > 0.16) { didHatch = true; opts.onSound?.('hatch'); opts.onSound?.('escapeBay'); }
      if (!didCapVoice && time > 0.22) { didCapVoice = true; opts.onSound?.('voice', { speaker: 'Captain', text: "We're taking water — drop the rescue raft!", dur: 2.3 }); }
      const cu = THREE.MathUtils.smoothstep(time, 0.42, B1), ri = Math.min(2, Math.floor(cu * 3.0));
      if (cu > 0 && ri !== lastRung) { lastRung = ri; opts.onSound?.('ladderClang'); }
      const camY = THREE.MathUtils.lerp(2.32, 4.96, cu), camZ = THREE.MathUtils.lerp(6.22, 6.45, cu);
      _vA.set(0, camY, camZ).applyMatrix4(mw); _look.set(0, THREE.MathUtils.lerp(camY + 0.35, 4.35, cu), LADDER_SPEC.rungWorldZ).applyMatrix4(mw);
      camera.position.copy(_vA); camera.lookAt(_look);
      const rIdxL = Math.max(0, 4 - ri), rIdxR = Math.max(0, 3 - ri);
      _handL.set(-0.17, LADDER_SPEC.rungYs[rIdxL], LADDER_SPEC.rungWorldZ).applyMatrix4(mw);
      _handR.set(0.17, LADDER_SPEC.rungYs[rIdxR], LADDER_SPEC.rungWorldZ).applyMatrix4(mw);
      fpsRig.placeHandWorld(-1, _handL, camera, 'GRIP_RUNG'); fpsRig.placeHandWorld(1, _handR, camera, 'GRIP_RUNG'); fpsRig.setFlagPole(false, elapsed);
    } else if (time < B2) {
      if (cached.props) cached.props.hatchGroup.visible = false;
      beat = 2; const u = (time - B1) / (B2 - B1), dropU = THREE.MathUtils.clamp(u / 0.44, 0, 1);
      if (dropU < 1) {
        boat.root.position.set(THREE.MathUtils.lerp(subOrigin.x + rX * 3.1, _raftStart.x, dropU), THREE.MathUtils.lerp(savedSubPosY + 2.5, 0.06, dropU * dropU) + Math.sin(dropU * Math.PI) * 1.4, THREE.MathUtils.lerp(subOrigin.z + rZ * 3.1, _raftStart.z, dropU));
        boat.root.rotation.set(0, boatYaw, THREE.MathUtils.lerp(-0.42, 0, dropU));
      } else {
        if (!didSplash) { didSplash = true; opts.onSplash?.(_raftStart.x, _raftStart.z, 6.2, 0.95); opts.onSound?.('spray'); }
        applyWaveBuoyancy(boat.root, _raftStart.x, _raftStart.z, boatYaw, elapsed);
      }
      boat.root.updateMatrixWorld(true);
      for (let i = 0; i < crewSlice.length; i++) {
        const m = crewSlice[i]; if (!m) continue;
        const p = THREE.MathUtils.clamp((u - 0.14 - i * 0.10) / 0.48, 0, 1); m.root.visible = true;
        if (m.root.parent !== boat.root) boat.root.add(m.root);
        if (p < 0.95) { m.root.position.lerpVectors(_boardStart, boat.anchors[i], p); m.root.rotation.set(0, 0, 0); setCrewPose(m, 'climb', elapsed, i); }
        else { m.root.position.copy(boat.anchors[i]); m.root.rotation.set(0, Math.PI, 0); setCrewPose(m, 'seated', elapsed, i); }
      }
      const stepU = THREE.MathUtils.smoothstep(u, 0.35, 1.0);
      _vA.set(0.8, 4.78, 6.2).applyMatrix4(mw);
      _vB.copy(boat.anchors[3]).setY(boat.anchors[3].y + 0.92).applyMatrix4(boat.root.matrixWorld);
      camera.position.lerpVectors(_vA, _vB, stepU);
      _look.lerpVectors(boat.root.position, subOrigin, stepU * 0.65); _look.y = THREE.MathUtils.lerp(1.2, 2.2, stepU);
      camera.lookAt(_look);
      fpsRig.setHandLocal(-1, -0.26, -0.28 + Math.sin(elapsed * 5) * 0.02, -0.38, 0.2, -0.3, -0.15, 'SWIM_OPEN');
      fpsRig.setHandLocal(1, 0.26, -0.28 - Math.sin(elapsed * 5) * 0.02, -0.38, 0.2, 0.3, 0.15, 'SWIM_OPEN');
      fpsRig.setFlagPole(false, elapsed);
    } else {
      if (cached.props) cached.props.hatchGroup.visible = false;
      beat = 3; const u = THREE.MathUtils.smoothstep((time - B2) / (TOTAL_DUR - B2), 0, 1);
      if (!didHorn) { didHorn = true; opts.onSound?.('surrender'); opts.onSound?.('voice', { speaker: 'Enemy', text: 'White flag spotted — hold fire!', dur: 2.2 }); }
      pack.flags.setVisible(false);
      const rx = THREE.MathUtils.lerp(_raftStart.x, _raftEnd.x, u), rz = THREE.MathUtils.lerp(_raftStart.z, _raftEnd.z, u);
      applyWaveBuoyancy(boat.root, rx, rz, boatYaw, elapsed); boat.root.updateMatrixWorld(true);
      for (let i = 0; i < crewSlice.length; i++) {
        const m = crewSlice[i]; if (!m) continue;
        if (m.root.parent !== boat.root) boat.root.add(m.root);
        m.root.position.copy(boat.anchors[i]); m.root.rotation.set(0, Math.PI, 0);
        m.root.visible = true; setCrewPose(m, 'wave', elapsed, i);
      }
      _vB.copy(boat.anchors[3]).setY(boat.anchors[3].y + 0.92).applyMatrix4(boat.root.matrixWorld);
      camera.position.copy(_vB);
      _look.set(subOrigin.x, subOrigin.y + 2.4, subOrigin.z);
      camera.lookAt(_look);
      const wave = Math.sin(elapsed * 5.2);
      fpsRig.setHandLocal(-1, -0.28, -0.04 + wave * 0.02, -0.52, -0.35, -0.18, -0.24, 'SWIM_OPEN', 0.72, -0.32, 0);
      fpsRig.setHandLocal(1, 0.26, -0.22 + wave * 0.02, -0.68, 0.06, 0.08, 0.06 + wave * 0.10, 'HOLD_STICK', 0.85, 0.34, 0);
      fpsRig.setFlagPole(true, elapsed);
      if (time > TOTAL_DUR - 0.50) fade = THREE.MathUtils.clamp((time - (TOTAL_DUR - 0.50)) / 0.50, 0, 1);
    }
    return { active: true, beat, radioText: '', fade };
  }

  function cleanup() {
    fpsRig.detach();
    if (cached?.props) cached.props.setVisible(false);
    if (sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis;
      if (active) { sub.state.depth = savedSubDepth; sub.parts.root.position.y = savedSubPosY; sub.parts.root.rotation.x = savedSubRotX; sub.parts.root.rotation.z = savedSubRotZ; }
    }
    if (savedShipValid && ship?.parts?.root) { ship.parts.root.position.x = savedShipX; ship.parts.root.position.z = savedShipZ; }
    if (opts.lightPool) { opts.lightPool.alarmGlow.intensity = 0; opts.lightPool.alarmGlow.color.setHex(savedAlarmHex); opts.lightPool.surrenderSpot.intensity = 0; }
    if (active) { camera.fov = savedFov; camera.updateProjectionMatrix(); }
    active = false; ship = null; didHatch = false; didSplash = false; didHorn = false; didCapVoice = false; savedShipValid = false; fxRoot.visible = false;
    const pack = cached?.surrenderPack; if (pack) { pack.bay.reset(); pack.boat.reset(); pack.flags.setVisible(false); pack.wreck.reset(); }
    sub?.parts?.escapeBay?.reset?.();
    for (const s of savedParents) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedParents.length = 0; crewSlice.length = 0; opts.onSound?.('stopAllCutscene', 150);
  }

  return {
    start, update, finish, cleanup, isActive: () => active,
    dispose() {
      cleanup(); fpsRig.dispose(); scene.remove(fxRoot);
      smokeList.forEach((s) => s.mat.dispose()); fireList.forEach((f) => f.mat.dispose()); sprites.dispose();
    },
  };
}
