import * as THREE from 'three';
import { SURRENDER_BUBBLES } from './cutsceneWarmup.ts';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';

const TOTAL_DUR = 4.5;
const CLEAR_OFFSET = 19.5;
const SMOKE_N = 14;
const FIRE_N = 10;

const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _look = new THREE.Vector3();
const _boatStart = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s3 = new THREE.Vector3();

/**
 * Polished 4.5s 2-beat Surrender Cutscene:
 * - Real sky & ocean remain visibly lit with warm flickering fire light on hull & waves (no void).
 * - Beat 1 (0.0-2.2s): Slow-dolly along burning deck as recessed Aft Escape Bay slides open with
 *   venting steam, rescue raft deploys cleanly, and 4 crewmates raise hands / white surrender flags.
 * - Beat 2 (2.2-4.5s): Wide pull-back watching raft drift clear while the smoking sub lists and
 *   enemy warship closes on the horizon under a somber cease-fire spotlight.
 */
export function createSurrenderCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, sub: any,
  warmup: { acquire: (q: string) => any },
  opts: { lightPool?: LightPool; onSound?: (k: string, a?: any) => void; onSplash?: (x: number, z: number, r: number, s: number) => void; onComplete?: () => void } = {}
) {
  const sprites = acquireCutsceneSprites();
  const fxRoot = new THREE.Group();
  fxRoot.name = 'surrender_fx';
  fxRoot.visible = false;
  scene.add(fxRoot);

  const smokeList = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x262a30, transparent: true, opacity: 0.45, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / SMOKE_N, offZ: (i % 5 - 2) * 3.1 };
  });
  const fireList = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.flame, color: 0xff8c28, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i * 1.6, offZ: (i % 4 - 1.5) * 3.4 };
  });
  const steamList = Array.from({ length: 8 }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xdff5ff, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; fxRoot.add(sp);
    return { sp, mat, phase: i / 8 };
  });

  let active = false, time = 0, quality = 'high', cached: any = null, ship: any = null;
  let boatYaw = 0, didSplash = false, didHorn = false, savedSubVis = true;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubDepth = 0, savedAlarmHex = 0xef4444;
  let savedShipX = 0, savedShipZ = 0, savedShipValid = false;
  const subOrigin = new THREE.Vector3(), bayExitWorld = new THREE.Vector3(), boatSurface = new THREE.Vector3();
  let subH = 0;
  const crewSlice: any[] = [];
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];

  function setCrewPose(member: any, mode: 'seated' | 'waveFlag', t: number, idx: number) {
    if (!member) return;
    const j = member.joints;
    j.hips.position.y = mode === 'seated' ? 0.50 : 0.78; j.hips.rotation.set(0, 0, 0);
    j.spine.rotation.set(mode === 'seated' ? 0.22 : 0.04, 0, 0);
    j.head.rotation.set(mode === 'seated' ? -0.15 : -0.04, Math.sin(t * 1.2 + idx) * 0.08, 0);
    j.leftLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.16; j.leftLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.22;
    j.rightLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.16; j.rightLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.22;
    if (mode === 'waveFlag') {
      const wave = Math.sin(t * 3.6 + idx * 1.1) * 0.14, side = idx % 2 === 0 ? -1 : 1;
      j.leftArm.shoulder.rotation.set(side < 0 ? -2.1 + wave : -2.7, 0, -0.2 + wave * 0.35); j.leftArm.elbow.rotation.x = side < 0 ? -0.4 : -0.2;
      j.rightArm.shoulder.rotation.set(side > 0 ? -2.1 + wave : -2.7, 0, 0.2 - wave * 0.35); j.rightArm.elbow.rotation.x = side > 0 ? -0.4 : -0.2;
    } else {
      j.leftArm.shoulder.rotation.set(-1.12, 0.18, -0.08); j.leftArm.elbow.rotation.x = -0.58;
      j.rightArm.shoulder.rotation.set(-1.12, -0.18, 0.08); j.rightArm.elbow.rotation.x = -0.58;
    }
  }

  function start(targetShip: any, nextQuality: string) {
    cleanup();
    active = true; time = 0; quality = nextQuality || 'high'; ship = targetShip; didSplash = false; didHorn = false;
    cached = warmup.acquire(quality);
    const pack = cached?.surrenderPack;
    if (!pack || !cached?.crew?.length) { finish(); return; }
    if (opts.lightPool) savedAlarmHex = opts.lightPool.alarmGlow.color.getHex();
    savedSubVis = sub.parts.root.visible; savedSubDepth = sub.state.depth || 0;
    savedSubPosY = Math.max(-0.6, sub.parts.root.position.y);
    savedSubRotX = sub.parts.root.rotation.x; savedSubRotZ = sub.parts.root.rotation.z;
    sub.parts.root.position.y = savedSubPosY;
    subOrigin.set(sub.state.position.x, savedSubPosY, sub.state.position.z); subH = sub.state.heading || 0;
    savedShipValid = Boolean(ship && ship.parts?.root);
    if (savedShipValid) { savedShipX = ship.x; savedShipZ = ship.z; }
    pack.bay.reset(); pack.bay.setVisible(false); sub.parts.escapeBay?.reset?.();
    pack.boat.reset(); pack.boat.setVisible(true); pack.flags.setVisible(false); pack.wreck.reset(); fxRoot.visible = true;

    crewSlice.length = 0; savedParents.length = 0;
    for (let i = 0; i < 4; i++) {
      const m = cached.crew[i]; if (!m) continue;
      savedParents.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      pack.boat.root.add(m.root); m.root.position.copy(pack.boat.anchors[i]); m.root.rotation.set(0, Math.PI, 0); m.root.visible = true;
      crewSlice.push(m);
    }

    sub.parts.root.updateMatrixWorld(true);
    _boatStart.set(0, 3.65, 2.8).applyMatrix4(sub.parts.root.matrixWorld);
    bayExitWorld.set(Math.cos(subH) * 6.8, 0.35, -Math.sin(subH) * 6.8).add(subOrigin);
    boatSurface.set(subOrigin.x + Math.cos(subH) * CLEAR_OFFSET, 0.25, subOrigin.z - Math.sin(subH) * CLEAR_OFFSET);
    boatYaw = ship ? Math.atan2(-(ship.x - boatSurface.x), -(ship.z - boatSurface.z)) : subH;
    pack.boat.root.position.copy(_boatStart); pack.boat.root.rotation.set(0, subH, 0);

    if (cached.surrenderBubbles) cached.surrenderBubbles.visible = true;
    if (cached.uwSurface) cached.uwSurface.visible = false;
    if (cached.surrenderBeam) { cached.surrenderBeam.visible = false; cached.surrenderBeamMat.opacity = 0; }
    if (cached.surrenderSpot) cached.surrenderSpot.intensity = 0;

    camera.position.set(_boatStart.x + Math.cos(subH) * 11.5 - Math.sin(subH) * 4.5, 4.6, _boatStart.z - Math.sin(subH) * 11.5 - Math.cos(subH) * 4.5);
    camera.lookAt(_boatStart); camera.fov = 50; camera.updateProjectionMatrix();
    opts.onSound?.('escapeBay');
    opts.onSound?.('fireStart', 0.24);
  }

  function finish() {
    if (!active) return;
    const cb = opts.onComplete;
    cleanup();
    cb?.();
  }

  function update(dt: number, elapsed: number): { active: boolean; beat: number; radioText: string; fade: number } {
    if (!active || !cached?.surrenderPack) return { active: false, beat: 0, radioText: '', fade: 0 };
    time += dt;
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 2, radioText: '', fade: 0 }; }

    const pack = cached.surrenderPack, boat = pack.boat;
    boat.propL.rotation.z += dt * 9; boat.propR.rotation.z -= dt * 9;
    pack.flags.update(elapsed);

    // Gentle burning list (never submerging into a dark void)
    const listU = THREE.MathUtils.smoothstep(time / TOTAL_DUR, 0, 1);
    sub.state.roll = THREE.MathUtils.lerp(0.08, 0.24, listU);
    sub.state.pitch = THREE.MathUtils.lerp(-0.04, -0.14, listU);
    sub.parts.root.position.y = savedSubPosY - listU * 0.95;
    sub.parts.root.rotation.order = 'YXZ';
    sub.parts.root.rotation.set(sub.state.pitch, subH, sub.state.roll);

    // Warm flickering orange fire light reflecting off smoking hull & nearby ocean waves
    if (opts.lightPool) {
      const flick = 0.85 + Math.sin(elapsed * 19) * 0.15 + Math.sin(elapsed * 31) * 0.08;
      opts.lightPool.alarmGlow.color.setHex(0xff7b24);
      opts.lightPool.alarmGlow.position.set(subOrigin.x, 4.4, subOrigin.z);
      opts.lightPool.alarmGlow.intensity = 12.0 * flick;
    }

    // Feathered smoke & fire plumes along burning sub deck
    const fwdX = -Math.sin(subH), fwdZ = -Math.cos(subH);
    for (let i = 0; i < SMOKE_N; i++) {
      const sm = smokeList[i], p = (elapsed * 0.36 + sm.phase) % 1;
      sm.sp.position.set(subOrigin.x + fwdX * sm.offZ + Math.sin(elapsed + i) * 1.2 + p * 3.8, 2.8 + p * 12.5, subOrigin.z + fwdZ * sm.offZ + p * 1.4);
      const sc = 2.6 + p * 7.8; sm.sp.scale.set(sc, sc, 1); sm.mat.opacity = (1 - p * 0.55) * 0.52;
    }
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireList[i], flick = 0.78 + Math.sin(elapsed * 17 + f.phase) * 0.22;
      f.sp.position.set(subOrigin.x + fwdX * f.offZ, 3.1 + Math.sin(elapsed * 11 + f.phase) * 0.25, subOrigin.z + fwdZ * f.offZ);
      f.sp.scale.set(2.2 * flick, 3.0 * flick, 1); f.mat.opacity = 0.65 * flick;
    }

    let beat = 1, radioText = '', fade = 0;
    if (time < 2.2) {
      // Beat 1: Slow dolly along deck as recessed escape hatch opens with venting steam & raft deploys
      beat = 1;
      const doorU = THREE.MathUtils.smoothstep(time / 0.72, 0, 1);
      const launchU = THREE.MathUtils.smoothstep(time, 0.45, 2.15);
      sub.parts.escapeBay?.setDoorOpen?.(doorU);
      if (launchU > 0.45 && !didSplash) { didSplash = true; opts.onSplash?.(bayExitWorld.x, bayExitWorld.z, 5.4, 0.8); opts.onSound?.('spray'); }
      for (let i = 0; i < steamList.length; i++) {
        const st = steamList[i], sp = (time * 0.95 + st.phase) % 1;
        st.sp.position.set(_boatStart.x + Math.sin(i * 3.1) * 1.2, _boatStart.y + 0.3 + sp * 3.2, _boatStart.z + Math.cos(i * 2.4) * 1.4);
        const sc = 1.4 + sp * 2.6; st.sp.scale.set(sc, sc, 1); st.mat.opacity = doorU * (1 - sp) * 0.55;
      }
      boat.root.position.lerpVectors(_boatStart, bayExitWorld, launchU);
      boat.root.rotation.set(Math.sin(elapsed * 2) * 0.03, THREE.MathUtils.lerp(subH, boatYaw, launchU), Math.cos(elapsed * 1.6) * 0.03);
      pack.flags.setVisible(launchU > 0.55);
      for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], launchU > 0.55 ? 'waveFlag' : 'seated', elapsed, i);
      _vA.set(boat.root.position.x + Math.cos(subH) * 11.8 - Math.sin(subH) * (5.2 - launchU * 2.2), THREE.MathUtils.lerp(4.6, 3.6, launchU), boat.root.position.z - Math.sin(subH) * 11.8 - Math.cos(subH) * (5.2 - launchU * 2.2));
      camera.position.lerp(_vA, Math.min(1, dt * 3.6)); camera.lookAt(boat.root.position.x, boat.root.position.y + 1.1, boat.root.position.z);
    } else {
      // Beat 2: Wide pull-back watching raft drift clear & enemy warship glide closer on horizon
      beat = 2;
      const u = THREE.MathUtils.smoothstep((time - 2.2) / 2.3, 0, 1);
      if (!didHorn) { didHorn = true; opts.onSound?.('surrender'); }
      for (let i = 0; i < steamList.length; i++) steamList[i].mat.opacity = Math.max(0, 0.25 * (1 - u));
      boat.root.position.lerpVectors(bayExitWorld, _vB.set(boatSurface.x, 0.25 + Math.sin(elapsed * 2.1) * 0.11, boatSurface.z), u);
      boat.root.rotation.set(Math.sin(elapsed * 1.5) * 0.03, boatYaw, Math.cos(elapsed * 1.4) * 0.035);
      pack.flags.setVisible(true);
      for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], 'waveFlag', elapsed, i);
      if (savedShipValid) {
        const dx = boatSurface.x - savedShipX, dz = boatSurface.z - savedShipZ;
        const k = u * 0.22;
        ship.parts.root.position.set(savedShipX + dx * k, ship.parts.root.position.y, savedShipZ + dz * k);
      }
      _vB.subVectors(boatSurface, subOrigin).setY(0).normalize();
      _vA.set(boatSurface.x + _vB.x * THREE.MathUtils.lerp(11.0, 22.0, u) + _vB.z * 8.5, THREE.MathUtils.lerp(3.8, 7.6, u), boatSurface.z + _vB.z * THREE.MathUtils.lerp(11.0, 22.0, u) - _vB.x * 8.5);
      _look.lerpVectors(boat.root.position, subOrigin, 0.42); _look.y = 2.0;
      camera.position.lerp(_vA, Math.min(1, dt * 2.8)); camera.lookAt(_look);
      radioText = 'Enemy ship: Cease fire — white flag spotted.';
      if (time > 3.85) fade = THREE.MathUtils.clamp((time - 3.85) / 0.65, 0, 1);
    }

    if (cached.surrenderBubbles) {
      _q.identity();
      for (let i = 0; i < SURRENDER_BUBBLES; i++) {
        _vB.set(boat.root.position.x + Math.sin(i * 4.3) * 1.4, Math.max(0.05, Math.sin(elapsed * 3 + i) * 0.2), boat.root.position.z + Math.cos(i * 3.1) * 1.4);
        _s3.setScalar(time < 2.2 ? 0.5 : 0.001); _m4.compose(_vB, _q, _s3); cached.surrenderBubbles.setMatrixAt(i, _m4);
      }
      cached.surrenderBubbles.instanceMatrix.needsUpdate = true;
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
