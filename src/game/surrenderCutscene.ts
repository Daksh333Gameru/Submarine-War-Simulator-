import * as THREE from 'three';
import { getWaveHeight } from '../graphics/oceanMath.ts';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';

const BEAT_1_END = 2.0, BEAT_2_END = 4.0, TOTAL_DUR = 6.2, RAFT_START_OFF = 7.6, RAFT_END_OFF = 20.5, SMOKE_N = 14, FIRE_N = 8;
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _look = new THREE.Vector3();
const _raftStart = new THREE.Vector3(), _raftEnd = new THREE.Vector3(), _boardStart = new THREE.Vector3(-2.5, 1.5, 0);

function setCrewPose(member: any, mode: 'climb' | 'seated' | 'waveFlag', t: number, idx: number) {
  if (!member?.joints) return;
  const j = member.joints, sway = Math.sin(t * 2.4 + idx * 1.35);
  j.hips.position.y = mode === 'seated' ? 0.36 : mode === 'waveFlag' ? 0.40 : mode === 'climb' ? 0.80 + Math.abs(Math.sin(t * 10 + idx)) * 0.04 : 0.78;
  j.hips.rotation.set(0, 0, sway * 0.04);
  j.spine.rotation.set(mode === 'seated' ? 0.2 : 0.08 + sway * 0.04, sway * 0.07, sway * 0.04);
  j.head.rotation.set(mode === 'seated' ? -0.14 : -0.06, Math.sin(t * 1.5 + idx * 0.9) * 0.14, 0);
  if (mode === 'climb') {
    const s = Math.sin(t * 12 + idx * 1.4);
    j.leftLeg.hip.rotation.x = s * 0.55; j.leftLeg.knee.rotation.x = Math.max(0, -s) * 0.6;
    j.rightLeg.hip.rotation.x = -s * 0.55; j.rightLeg.knee.rotation.x = Math.max(0, s) * 0.6;
    j.leftArm.shoulder.rotation.set(-0.9 + s * 0.4, 0, -0.14); j.rightArm.shoulder.rotation.set(-0.9 - s * 0.4, 0, 0.14);
  } else {
    j.leftLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.14; j.leftLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.2;
    j.rightLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.14; j.rightLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.2;
    if (mode === 'waveFlag') {
      const w = Math.sin(t * 4.4 + idx * 1.2) * 0.22, side = idx % 2 === 0 ? -1 : 1;
      j.leftArm.shoulder.rotation.set(side < 0 ? -2.2 + w : -2.65 + w * 0.4, 0, -0.22 + w * 0.35);
      j.rightArm.shoulder.rotation.set(side > 0 ? -2.2 + w : -2.65 + w * 0.4, 0, 0.22 - w * 0.35);
    } else { j.leftArm.shoulder.rotation.set(-1.35, 0.15, -0.1); j.rightArm.shoulder.rotation.set(-1.35, -0.15, 0.1); }
  }
}

/** 6.2s 3-beat Surrender Cutscene: hatch open + voice -> Zodiac drop & board -> wave white flag drift + enemy radio. */
export function createSurrenderCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, sub: any,
  warmup: { acquire: (q: string) => any },
  opts: { lightPool?: LightPool; onSound?: (k: string, a?: any) => void; onSplash?: (x: number, z: number, r: number, s: number) => void; onComplete?: () => void } = {}
) {
  const sprites = acquireCutsceneSprites();
  const fxRoot = new THREE.Group(); fxRoot.name = 'surrender_fx'; fxRoot.visible = false; scene.add(fxRoot);
  const hatchPivot = new THREE.Group(); hatchPivot.position.set(-0.62, 3.76, 6.2);
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x3b4e61, roughness: 0.44, metalness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xdca43f, roughness: 0.24, metalness: 0.90 });
  const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.14, 18), lidMat); lidMesh.position.set(0.62, 0.06, 0);
  const wheelGrp = new THREE.Group(); wheelGrp.position.set(0.62, 0.20, 0);
  const wRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 16), goldMat); wRing.rotation.x = Math.PI / 2;
  wheelGrp.add(wRing, new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.04), goldMat), new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.46), goldMat));
  hatchPivot.add(lidMesh, wheelGrp); hatchPivot.visible = false;

  const smokeList = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x2a2f36, transparent: true, opacity: 0.36, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / SMOKE_N, offZ: (i % 5 - 2) * 3.1 };
  });
  const fireList = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.flame, color: 0xffa63a, transparent: true, opacity: 0.80, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i * 1.6, offZ: (i % 4 - 1.5) * 3.4 };
  });
  const steamList = Array.from({ length: 8 }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xdff2fb, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / 8 };
  });

  let active = false, time = 0, quality = 'high', cached: any = null, ship: any = null;
  let boatYaw = 0, didHatch = false, didSplash = false, didHorn = false, didCapVoice = false, savedSubVis = true;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubDepth = 0, savedAlarmHex = 0xef4444;
  let savedShipX = 0, savedShipZ = 0, savedShipValid = false, subH = 0;
  const subOrigin = new THREE.Vector3(), hatchWorld = new THREE.Vector3(), crewSlice: any[] = [];
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];

  function applyWaveBuoyancy(obj: THREE.Object3D, x: number, z: number, yaw: number, elapsed: number) {
    const tier: 0 | 1 | 2 = quality === 'low' ? 0 : quality === 'ultra' ? 2 : 1;
    const hC = getWaveHeight(x, z, elapsed, tier);
    const fx = -Math.sin(yaw) * 1.8, fz = -Math.cos(yaw) * 1.8, rx = Math.cos(yaw) * 0.9, rz = -Math.sin(yaw) * 0.9;
    obj.position.set(x, hC + 0.06, z); obj.rotation.order = 'YXZ';
    obj.rotation.set(Math.atan2(getWaveHeight(x + fx, z + fz, elapsed, tier) - hC, 1.8) * 0.65, yaw, -Math.atan2(getWaveHeight(x + rx, z + rz, elapsed, tier) - hC, 0.9) * 0.55);
  }

  function start(targetShip: any, nextQuality: string) {
    cleanup(); active = true; time = 0; quality = nextQuality || 'high'; ship = targetShip;
    didHatch = false; didSplash = false; didHorn = false; didCapVoice = false; cached = warmup.acquire(quality);
    const pack = cached?.surrenderPack; if (!pack || !cached?.crew?.length) { finish(); return; }
    if (opts.lightPool) savedAlarmHex = opts.lightPool.alarmGlow.color.getHex();
    savedSubVis = sub.parts.root.visible; savedSubDepth = sub.state.depth || 0; savedSubPosY = Math.max(-0.5, sub.parts.root.position.y);
    savedSubRotX = sub.parts.root.rotation.x; savedSubRotZ = sub.parts.root.rotation.z; sub.parts.root.position.y = savedSubPosY;
    subOrigin.set(sub.state.position.x, savedSubPosY, sub.state.position.z); subH = sub.state.heading || 0;
    savedShipValid = Boolean(ship && ship.parts?.root); if (savedShipValid) { savedShipX = ship.x; savedShipZ = ship.z; }
    sub.parts.root.add(hatchPivot); hatchPivot.rotation.z = 0; wheelGrp.rotation.y = 0; hatchPivot.visible = true;
    pack.bay.reset(); pack.bay.setVisible(false); sub.parts.escapeBay?.reset?.();
    pack.boat.reset(); pack.boat.setVisible(true); pack.flags.setVisible(false); pack.wreck.reset(); fxRoot.visible = true;
    crewSlice.length = 0; savedParents.length = 0;
    for (let i = 0; i < 4; i++) {
      const m = cached.crew[i]; if (!m) continue;
      savedParents.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      sub.parts.root.add(m.root); m.root.position.set(0, 2.3, 6.2); m.root.rotation.set(0, Math.PI * 0.5, 0); m.root.visible = false; crewSlice.push(m);
    }
    sub.parts.root.updateMatrixWorld(true); hatchWorld.set(0, 3.85, 6.2).applyMatrix4(sub.parts.root.matrixWorld);
    const rX = Math.cos(subH), rZ = -Math.sin(subH);
    _raftStart.set(subOrigin.x + rX * RAFT_START_OFF, 0, subOrigin.z + rZ * RAFT_START_OFF);
    _raftEnd.set(subOrigin.x + rX * RAFT_END_OFF, 0, subOrigin.z + rZ * RAFT_END_OFF);
    boatYaw = ship ? Math.atan2(-(ship.x - _raftEnd.x), -(ship.z - _raftEnd.z)) : subH;
    pack.boat.root.position.set(subOrigin.x + rX * 3.1, savedSubPosY + 2.5, subOrigin.z + rZ * 3.1); pack.boat.root.rotation.set(0, boatYaw, -0.35);
    camera.position.set(subOrigin.x + rX * 13.5 - Math.sin(subH) * 9.5, 5.2, subOrigin.z + rZ * 13.5 - Math.cos(subH) * 9.5);
    camera.lookAt(hatchWorld); camera.fov = 50; camera.updateProjectionMatrix(); opts.onSound?.('fireStart', 0.28);
  }

  function finish() { if (!active) return; const cb = opts.onComplete; cleanup(); cb?.(); }

  function update(dt: number, elapsed: number): { active: boolean; beat: number; radioText: string; fade: number } {
    if (!active || !cached?.surrenderPack) return { active: false, beat: 0, radioText: '', fade: 0 };
    time += dt; if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 3, radioText: '', fade: 0 }; }
    const pack = cached.surrenderPack, boat = pack.boat;
    boat.propL.rotation.z += dt * 8; boat.propR.rotation.z -= dt * 8; pack.flags.update(elapsed);
    const listU = THREE.MathUtils.smoothstep(time / TOTAL_DUR, 0, 1);
    sub.state.roll = THREE.MathUtils.lerp(0.06, 0.20, listU); sub.state.pitch = THREE.MathUtils.lerp(-0.03, -0.12, listU);
    sub.parts.root.position.y = savedSubPosY - listU * 0.85; sub.parts.root.rotation.order = 'YXZ';
    sub.parts.root.rotation.set(sub.state.pitch, subH, sub.state.roll); sub.parts.root.updateMatrixWorld(true);
    hatchWorld.set(0, 3.85, 6.2).applyMatrix4(sub.parts.root.matrixWorld);
    if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(0xff7b24); opts.lightPool.alarmGlow.position.set(subOrigin.x, 4.4, subOrigin.z); opts.lightPool.alarmGlow.intensity = 11.0 * (0.84 + Math.sin(elapsed * 19) * 0.16); }
    const fwdX = -Math.sin(subH), fwdZ = -Math.cos(subH), rX = Math.cos(subH), rZ = -Math.sin(subH);
    for (let i = 0; i < SMOKE_N; i++) {
      const sm = smokeList[i], p = (elapsed * 0.34 + sm.phase) % 1, sc = 2.8 + p * 6.8;
      sm.sp.position.set(subOrigin.x + fwdX * sm.offZ + Math.sin(elapsed * 0.9 + i) * 1.1 + p * 3.8, 2.6 + p * 11.5, subOrigin.z + fwdZ * sm.offZ + p * 1.5);
      sm.sp.scale.set(sc, sc, 1); sm.mat.opacity = Math.sin(p * Math.PI) * 0.36;
    }
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireList[i], flick = 0.8 + Math.sin(elapsed * 18 + f.phase) * 0.2;
      f.sp.position.set(subOrigin.x + fwdX * f.offZ, 3.0 + Math.sin(elapsed * 11 + f.phase) * 0.18, subOrigin.z + fwdZ * f.offZ);
      f.sp.scale.set(1.65 * flick, 3.2 * flick, 1); f.mat.opacity = 0.72 * flick;
    }
    let beat = 1, fade = 0;
    if (time < BEAT_1_END) {
      const wU = THREE.MathUtils.clamp(time / 0.55, 0, 1), lU = THREE.MathUtils.smoothstep(time, 0.35, 1.05);
      wheelGrp.rotation.y = wU * Math.PI * 2.5; hatchPivot.rotation.z = lU * 2.05;
      if (!didHatch && time > 0.22) { didHatch = true; opts.onSound?.('hatch'); opts.onSound?.('escapeBay'); }
      if (!didCapVoice && time > 0.35) { didCapVoice = true; opts.onSound?.('voice', { speaker: 'Captain', text: "We're taking water — drop the rescue raft!", dur: 2.3 }); }
      for (let i = 0; i < steamList.length; i++) {
        const st = steamList[i], sp = (time * 1.1 + st.phase) % 1, sc = 0.95 + sp * 1.8;
        st.sp.position.set(hatchWorld.x + Math.sin(i * 3.1) * 0.45, hatchWorld.y + sp * 2.4, hatchWorld.z + Math.cos(i * 2.4) * 0.45);
        st.sp.scale.set(sc, sc, 1); st.mat.opacity = lU * Math.sin(sp * Math.PI) * 0.20;
      }
      for (let i = 0; i < crewSlice.length; i++) {
        const m = crewSlice[i], tStart = 0.8 + i * 0.22, p = THREE.MathUtils.clamp((time - tStart) / 0.9, 0, 1);
        m.root.visible = time >= tStart;
        m.root.position.set(0, THREE.MathUtils.lerp(2.2, 3.65, p), 6.2); setCrewPose(m, 'climb', elapsed, i);
      }
      _vA.set(subOrigin.x + rX * 13.5 - fwdX * 8.2, 5.2, subOrigin.z + rZ * 13.5 - fwdZ * 8.2);
      camera.position.lerp(_vA, Math.min(1, dt * 3.0)); camera.lookAt(hatchWorld);
    } else if (time < BEAT_2_END) {
      beat = 2; const u = (time - BEAT_1_END) / (BEAT_2_END - BEAT_1_END);
      const dropU = THREE.MathUtils.clamp(u / 0.45, 0, 1);
      if (dropU < 1) {
        boat.root.position.set(THREE.MathUtils.lerp(subOrigin.x + rX * 3.1, _raftStart.x, dropU), THREE.MathUtils.lerp(savedSubPosY + 2.5, 0.06, dropU * dropU) + Math.sin(dropU * Math.PI) * 1.6, THREE.MathUtils.lerp(subOrigin.z + rZ * 3.1, _raftStart.z, dropU));
        boat.root.rotation.set(0, boatYaw, THREE.MathUtils.lerp(-0.45, 0, dropU));
      } else {
        if (!didSplash) { didSplash = true; opts.onSplash?.(_raftStart.x, _raftStart.z, 6.2, 0.95); opts.onSound?.('spray'); }
        applyWaveBuoyancy(boat.root, _raftStart.x, _raftStart.z, boatYaw, elapsed);
      }
      for (let i = 0; i < crewSlice.length; i++) {
        const m = crewSlice[i], p = THREE.MathUtils.clamp((u - 0.12 - i * 0.10) / 0.55, 0, 1);
        m.root.visible = true;
        if (p < 0.96) {
          if (m.root.parent !== boat.root) boat.root.add(m.root);
          m.root.position.lerpVectors(_boardStart, boat.anchors[i], p); m.root.rotation.set(0, Math.PI, 0); setCrewPose(m, 'climb', elapsed, i);
        } else { if (m.root.parent !== boat.root) boat.root.add(m.root); m.root.position.copy(boat.anchors[i]); m.root.rotation.set(0, Math.PI, 0); setCrewPose(m, 'seated', elapsed, i); }
      }
      _vA.set(subOrigin.x + rX * 14.8 - fwdX * 6.5, 4.7, subOrigin.z + rZ * 14.8 - fwdZ * 6.5);
      _look.lerpVectors(hatchWorld, _raftStart, 0.48); _look.y = 1.9;
      camera.position.lerp(_vA, Math.min(1, dt * 3.0)); camera.lookAt(_look);
    } else {
      beat = 3; const u = THREE.MathUtils.smoothstep((time - BEAT_2_END) / (TOTAL_DUR - BEAT_2_END), 0, 1);
      if (!didHorn) { didHorn = true; opts.onSound?.('surrender'); opts.onSound?.('voice', { speaker: 'Enemy', text: 'White flag spotted — hold fire!', dur: 2.2 }); }
      pack.flags.setVisible(true); for (let i = 0; i < steamList.length; i++) steamList[i].mat.opacity = Math.max(0, 0.16 * (1 - u));
      const rx = THREE.MathUtils.lerp(_raftStart.x, _raftEnd.x, u), rz = THREE.MathUtils.lerp(_raftStart.z, _raftEnd.z, u);
      applyWaveBuoyancy(boat.root, rx, rz, boatYaw, elapsed);
      for (let i = 0; i < crewSlice.length; i++) {
        if (crewSlice[i].root.parent !== boat.root) boat.root.add(crewSlice[i].root);
        crewSlice[i].root.position.copy(boat.anchors[i]); crewSlice[i].root.rotation.set(0, Math.PI, 0); crewSlice[i].root.visible = true; setCrewPose(crewSlice[i], 'waveFlag', elapsed, i);
      }
      if (savedShipValid) ship.parts.root.position.set(savedShipX + (_raftEnd.x - savedShipX) * u * 0.25, ship.parts.root.position.y, savedShipZ + (_raftEnd.z - savedShipZ) * u * 0.25);
      _vB.subVectors(_raftEnd, subOrigin).setY(0).normalize();
      _vA.set(rx + _vB.x * THREE.MathUtils.lerp(11.5, 22.0, u) + _vB.z * 8.4, THREE.MathUtils.lerp(4.0, 7.8, u), rz + _vB.z * THREE.MathUtils.lerp(11.5, 22.0, u) - _vB.x * 8.4);
      _look.lerpVectors(boat.root.position, subOrigin, 0.42); _look.y = 1.9;
      camera.position.lerp(_vA, Math.min(1, dt * 2.8)); camera.lookAt(_look);
      if (time > TOTAL_DUR - 0.55) fade = THREE.MathUtils.clamp((time - (TOTAL_DUR - 0.55)) / 0.55, 0, 1);
    }
    return { active: true, beat, radioText: '', fade };
  }

  function cleanup() {
    if (hatchPivot.parent) hatchPivot.parent.remove(hatchPivot); hatchPivot.visible = false;
    if (sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis;
      if (active) { sub.state.depth = savedSubDepth; sub.parts.root.position.y = savedSubPosY; sub.parts.root.rotation.x = savedSubRotX; sub.parts.root.rotation.z = savedSubRotZ; }
    }
    if (savedShipValid && ship?.parts?.root) { ship.parts.root.position.x = savedShipX; ship.parts.root.position.z = savedShipZ; }
    if (opts.lightPool) { opts.lightPool.alarmGlow.intensity = 0; opts.lightPool.alarmGlow.color.setHex(savedAlarmHex); opts.lightPool.surrenderSpot.intensity = 0; }
    active = false; ship = null; didHatch = false; didSplash = false; didHorn = false; didCapVoice = false; savedShipValid = false; fxRoot.visible = false;
    const pack = cached?.surrenderPack; if (pack) { pack.bay.reset(); pack.boat.reset(); pack.flags.setVisible(false); pack.wreck.reset(); }
    sub?.parts?.escapeBay?.reset?.();
    for (const s of savedParents) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedParents.length = 0; crewSlice.length = 0; opts.onSound?.('stopAllCutscene', 150);
  }

  return {
    start, update, finish, cleanup, isActive: () => active,
    dispose() {
      cleanup(); scene.remove(fxRoot); lidMesh.geometry.dispose(); lidMat.dispose(); goldMat.dispose();
      smokeList.forEach((s) => s.mat.dispose()); fireList.forEach((f) => f.mat.dispose()); steamList.forEach((s) => s.mat.dispose()); sprites.dispose();
    },
  };
}
