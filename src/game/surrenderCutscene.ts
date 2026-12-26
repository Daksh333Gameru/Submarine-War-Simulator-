import * as THREE from 'three';
import { getWaveHeight } from '../graphics/oceanMath.ts';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';

const TOTAL_DUR = 4.5;
const RAFT_START_OFF = 7.8;
const RAFT_END_OFF = 18.5;
const SMOKE_N = 14;
const FIRE_N = 8;

const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _look = new THREE.Vector3();
const _raftStart = new THREE.Vector3(), _raftEnd = new THREE.Vector3();

/**
 * Polished 4.5s 2-beat Surrender Cutscene:
 * - Rescue raft floats directly on the REAL ocean surface (`getWaveHeight`) 7.8-18.5m clear
 *   beside the burning sub, pitching & rolling gently with the waves (never hovering on hull).
 * - All 4 real crewmates actively raise arms / wave white surrender flags with subtle idle sway.
 * - Soft feathered translucent smoke/steam plumes (zero giant polka dots).
 */
export function createSurrenderCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, sub: any,
  warmup: { acquire: (q: string) => any },
  opts: { lightPool?: LightPool; onSound?: (k: string, a?: any) => void; onSplash?: (x: number, z: number, r: number, s: number) => void; onComplete?: () => void } = {}
) {
  const sprites = acquireCutsceneSprites();
  const fxRoot = new THREE.Group(); fxRoot.name = 'surrender_fx'; fxRoot.visible = false; scene.add(fxRoot);

  const smokeList = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x2a2f36, transparent: true, opacity: 0.34, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / SMOKE_N, offZ: (i % 5 - 2) * 3.1 };
  });
  const fireList = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.flame, color: 0xffa63a, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i * 1.6, offZ: (i % 4 - 1.5) * 3.4 };
  });
  const steamList = Array.from({ length: 6 }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xdff2fb, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / 6 };
  });

  let active = false, time = 0, quality = 'high', cached: any = null, ship: any = null;
  let boatYaw = 0, didSplash = false, didHorn = false, savedSubVis = true;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubDepth = 0, savedAlarmHex = 0xef4444;
  let savedShipX = 0, savedShipZ = 0, savedShipValid = false, subH = 0;
  const subOrigin = new THREE.Vector3(), bayWorld = new THREE.Vector3();
  const crewSlice: any[] = [];
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];

  function setCrewPose(member: any, mode: 'seated' | 'waveFlag', t: number, idx: number) {
    if (!member?.joints) return;
    const j = member.joints;
    const sway = Math.sin(t * 2.2 + idx * 1.35);
    j.hips.position.y = mode === 'seated' ? 0.50 : 0.78;
    j.hips.rotation.set(0, 0, sway * 0.04);
    j.spine.rotation.set(mode === 'seated' ? 0.20 + sway * 0.04 : 0.06 + Math.sin(t * 1.8 + idx) * 0.05, sway * 0.07, sway * 0.04);
    j.head.rotation.set(mode === 'seated' ? -0.14 : -0.06, Math.sin(t * 1.5 + idx * 0.9) * 0.14, 0);
    j.leftLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.14; j.leftLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.20;
    j.rightLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.14; j.rightLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.20;
    if (mode === 'waveFlag') {
      const wave = Math.sin(t * 4.4 + idx * 1.2) * 0.22, side = idx % 2 === 0 ? -1 : 1;
      j.leftArm.shoulder.rotation.set(side < 0 ? -2.2 + wave : -2.65 + wave * 0.4, 0, -0.22 + wave * 0.35);
      j.leftArm.elbow.rotation.x = side < 0 ? -0.35 : -0.22;
      j.rightArm.shoulder.rotation.set(side > 0 ? -2.2 + wave : -2.65 + wave * 0.4, 0, 0.22 - wave * 0.35);
      j.rightArm.elbow.rotation.x = side > 0 ? -0.35 : -0.22;
    } else {
      const reach = Math.sin(t * 3.0 + idx) * 0.08;
      j.leftArm.shoulder.rotation.set(-1.35 + reach, 0.15, -0.1); j.leftArm.elbow.rotation.x = -0.52;
      j.rightArm.shoulder.rotation.set(-1.35 - reach, -0.15, 0.1); j.rightArm.elbow.rotation.x = -0.52;
    }
  }

  function applyWaveBuoyancy(obj: THREE.Object3D, x: number, z: number, yaw: number, elapsed: number) {
    const tier: 0 | 1 | 2 = quality === 'low' ? 0 : quality === 'ultra' ? 2 : 1;
    const hC = getWaveHeight(x, z, elapsed, tier);
    const fx = -Math.sin(yaw) * 1.8, fz = -Math.cos(yaw) * 1.8;
    const rx = Math.cos(yaw) * 0.9, rz = -Math.sin(yaw) * 0.9;
    const hF = getWaveHeight(x + fx, z + fz, elapsed, tier);
    const hR = getWaveHeight(x + rx, z + rz, elapsed, tier);
    obj.position.set(x, hC + 0.06, z);
    obj.rotation.order = 'YXZ';
    obj.rotation.set(Math.atan2(hF - hC, 1.8) * 0.65, yaw, -Math.atan2(hR - hC, 0.9) * 0.55);
  }

  function start(targetShip: any, nextQuality: string) {
    cleanup();
    active = true; time = 0; quality = nextQuality || 'high'; ship = targetShip; didSplash = false; didHorn = false;
    cached = warmup.acquire(quality);
    const pack = cached?.surrenderPack;
    if (!pack || !cached?.crew?.length) { finish(); return; }
    if (opts.lightPool) savedAlarmHex = opts.lightPool.alarmGlow.color.getHex();
    savedSubVis = sub.parts.root.visible; savedSubDepth = sub.state.depth || 0;
    savedSubPosY = Math.max(-0.5, sub.parts.root.position.y);
    savedSubRotX = sub.parts.root.rotation.x; savedSubRotZ = sub.parts.root.rotation.z;
    sub.parts.root.position.y = savedSubPosY;
    subOrigin.set(sub.state.position.x, savedSubPosY, sub.state.position.z); subH = sub.state.heading || 0;
    savedShipValid = Boolean(ship && ship.parts?.root);
    if (savedShipValid) { savedShipX = ship.x; savedShipZ = ship.z; }

    pack.bay.reset(); pack.bay.setVisible(false); sub.parts.escapeBay?.reset?.();
    pack.boat.reset(); pack.boat.setVisible(true); pack.flags.setVisible(true); pack.wreck.reset(); fxRoot.visible = true;

    crewSlice.length = 0; savedParents.length = 0;
    for (let i = 0; i < 4; i++) {
      const m = cached.crew[i]; if (!m) continue;
      savedParents.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      pack.boat.root.add(m.root); m.root.position.copy(pack.boat.anchors[i]); m.root.rotation.set(0, Math.PI, 0); m.root.visible = true;
      crewSlice.push(m);
    }

    sub.parts.root.updateMatrixWorld(true);
    bayWorld.set(0, 3.6, 2.8).applyMatrix4(sub.parts.root.matrixWorld);
    const rX = Math.cos(subH), rZ = -Math.sin(subH);
    // Start raft ALREADY floating cleanly on the ocean beside the sub (never hovering in mid-air)
    _raftStart.set(subOrigin.x + rX * RAFT_START_OFF, 0, subOrigin.z + rZ * RAFT_START_OFF);
    _raftEnd.set(subOrigin.x + rX * RAFT_END_OFF, 0, subOrigin.z + rZ * RAFT_END_OFF);
    boatYaw = ship ? Math.atan2(-(ship.x - _raftEnd.x), -(ship.z - _raftEnd.z)) : subH;
    applyWaveBuoyancy(pack.boat.root, _raftStart.x, _raftStart.z, boatYaw, 0);

    if (cached.surrenderBubbles) cached.surrenderBubbles.visible = false;
    if (cached.uwSurface) cached.uwSurface.visible = false;
    if (cached.surrenderBeam) { cached.surrenderBeam.visible = false; cached.surrenderBeamMat.opacity = 0; }
    if (cached.surrenderSpot) cached.surrenderSpot.intensity = 0;

    camera.position.set(_raftStart.x + rX * 10.5 - Math.sin(subH) * 5.2, 4.2, _raftStart.z + rZ * 10.5 - Math.cos(subH) * 5.2);
    camera.lookAt(subOrigin.x + rX * 3.5, 1.5, subOrigin.z + rZ * 3.5);
    camera.fov = 50; camera.updateProjectionMatrix();
    opts.onSound?.('escapeBay'); opts.onSound?.('fireStart', 0.24);
  }

  function finish() { if (!active) return; const cb = opts.onComplete; cleanup(); cb?.(); }

  function update(dt: number, elapsed: number): { active: boolean; beat: number; radioText: string; fade: number } {
    if (!active || !cached?.surrenderPack) return { active: false, beat: 0, radioText: '', fade: 0 };
    time += dt;
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 2, radioText: '', fade: 0 }; }

    const pack = cached.surrenderPack, boat = pack.boat;
    boat.propL.rotation.z += dt * 8; boat.propR.rotation.z -= dt * 8;
    pack.flags.update(elapsed);

    const listU = THREE.MathUtils.smoothstep(time / TOTAL_DUR, 0, 1);
    sub.state.roll = THREE.MathUtils.lerp(0.08, 0.22, listU);
    sub.state.pitch = THREE.MathUtils.lerp(-0.04, -0.14, listU);
    sub.parts.root.position.y = savedSubPosY - listU * 0.9;
    sub.parts.root.rotation.order = 'YXZ'; sub.parts.root.rotation.set(sub.state.pitch, subH, sub.state.roll);

    if (opts.lightPool) {
      const flick = 0.84 + Math.sin(elapsed * 19) * 0.16;
      opts.lightPool.alarmGlow.color.setHex(0xff7b24);
      opts.lightPool.alarmGlow.position.set(subOrigin.x, 4.4, subOrigin.z);
      opts.lightPool.alarmGlow.intensity = 11.5 * flick;
    }

    const fwdX = -Math.sin(subH), fwdZ = -Math.cos(subH);
    for (let i = 0; i < SMOKE_N; i++) {
      const sm = smokeList[i], p = (elapsed * 0.34 + sm.phase) % 1;
      sm.sp.position.set(subOrigin.x + fwdX * sm.offZ + Math.sin(elapsed * 0.9 + i) * 1.1 + p * 3.8, 2.6 + p * 11.5, subOrigin.z + fwdZ * sm.offZ + p * 1.5);
      const sc = 2.8 + p * 6.8; sm.sp.scale.set(sc, sc, 1); sm.mat.opacity = Math.sin(p * Math.PI) * 0.34;
    }
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireList[i], flick = 0.8 + Math.sin(elapsed * 18 + f.phase) * 0.2;
      f.sp.position.set(subOrigin.x + fwdX * f.offZ, 3.0 + Math.sin(elapsed * 11 + f.phase) * 0.18, subOrigin.z + fwdZ * f.offZ);
      f.sp.scale.set(1.65 * flick, 3.2 * flick, 1); f.mat.opacity = 0.72 * flick;
    }

    const driftU = THREE.MathUtils.smoothstep(time / TOTAL_DUR, 0, 1);
    const rx = THREE.MathUtils.lerp(_raftStart.x, _raftEnd.x, driftU);
    const rz = THREE.MathUtils.lerp(_raftStart.z, _raftEnd.z, driftU);
    applyWaveBuoyancy(boat.root, rx, rz, boatYaw, elapsed);
    for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], time > 0.4 ? 'waveFlag' : 'seated', elapsed, i);

    let beat = 1, radioText = '', fade = 0;
    if (time < 2.2) {
      beat = 1;
      const doorU = THREE.MathUtils.smoothstep(time / 0.75, 0, 1);
      sub.parts.escapeBay?.setDoorOpen?.(doorU);
      if (time > 0.35 && !didSplash) { didSplash = true; opts.onSplash?.(_raftStart.x, _raftStart.z, 5.2, 0.7); opts.onSound?.('spray'); }
      for (let i = 0; i < steamList.length; i++) {
        const st = steamList[i], sp = (time * 0.85 + st.phase) % 1;
        st.sp.position.set(bayWorld.x + Math.sin(i * 3.1) * 0.9, bayWorld.y + sp * 2.8, bayWorld.z + Math.cos(i * 2.4) * 1.1);
        const sc = 1.6 + sp * 2.8; st.sp.scale.set(sc, sc, 1); st.mat.opacity = doorU * Math.sin(sp * Math.PI) * 0.28;
      }
      _vA.set(rx + Math.cos(subH) * 11.2 - Math.sin(subH) * (5.2 - driftU * 2.5), 3.9, rz - Math.sin(subH) * 11.2 - Math.cos(subH) * (5.2 - driftU * 2.5));
      _look.lerpVectors(boat.root.position, subOrigin, 0.38); _look.y = 1.6;
      camera.position.lerp(_vA, Math.min(1, dt * 3.4)); camera.lookAt(_look);
    } else {
      beat = 2;
      const u = THREE.MathUtils.smoothstep((time - 2.2) / 2.3, 0, 1);
      if (!didHorn) { didHorn = true; opts.onSound?.('surrender'); }
      for (let i = 0; i < steamList.length; i++) steamList[i].mat.opacity = Math.max(0, 0.16 * (1 - u));
      if (savedShipValid) {
        const dx = _raftEnd.x - savedShipX, dz = _raftEnd.z - savedShipZ, k = u * 0.22;
        ship.parts.root.position.set(savedShipX + dx * k, ship.parts.root.position.y, savedShipZ + dz * k);
      }
      _vB.subVectors(_raftEnd, subOrigin).setY(0).normalize();
      _vA.set(rx + _vB.x * THREE.MathUtils.lerp(11.0, 21.5, u) + _vB.z * 8.2, THREE.MathUtils.lerp(3.8, 7.2, u), rz + _vB.z * THREE.MathUtils.lerp(11.0, 21.5, u) - _vB.x * 8.2);
      _look.lerpVectors(boat.root.position, subOrigin, 0.42); _look.y = 1.9;
      camera.position.lerp(_vA, Math.min(1, dt * 2.8)); camera.lookAt(_look);
      radioText = 'Enemy ship: Cease fire — white flag spotted.';
      if (time > 3.85) fade = THREE.MathUtils.clamp((time - 3.85) / 0.65, 0, 1);
    }
    return { active: true, beat, radioText, fade };
  }

  function cleanup() {
    if (sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis;
      if (active) { sub.state.depth = savedSubDepth; sub.parts.root.position.y = savedSubPosY; sub.parts.root.rotation.x = savedSubRotX; sub.parts.root.rotation.z = savedSubRotZ; }
    }
    if (savedShipValid && ship?.parts?.root) { ship.parts.root.position.x = savedShipX; ship.parts.root.position.z = savedShipZ; }
    if (opts.lightPool) { opts.lightPool.alarmGlow.intensity = 0; opts.lightPool.alarmGlow.color.setHex(savedAlarmHex); opts.lightPool.surrenderSpot.intensity = 0; }
    active = false; ship = null; didSplash = false; didHorn = false; savedShipValid = false; fxRoot.visible = false;
    const pack = cached?.surrenderPack;
    if (pack) { pack.bay.reset(); pack.boat.reset(); pack.flags.setVisible(false); pack.wreck.reset(); }
    sub?.parts?.escapeBay?.reset?.();
    if (cached?.surrenderBubbles) cached.surrenderBubbles.visible = false;
    if (cached?.surrenderBeam) { cached.surrenderBeam.visible = false; cached.surrenderBeamMat.opacity = 0; }
    if (cached?.surrenderSpot) cached.surrenderSpot.intensity = 0;
    for (const s of savedParents) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedParents.length = 0; crewSlice.length = 0;
    opts.onSound?.('stopAllCutscene', 150);
  }

  return {
    start, update, finish, cleanup, isActive: () => active,
    dispose() {
      cleanup(); scene.remove(fxRoot);
      smokeList.forEach((s) => s.mat.dispose()); fireList.forEach((f) => f.mat.dispose()); steamList.forEach((s) => s.mat.dispose());
      sprites.dispose();
    },
  };
}
