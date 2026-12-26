import * as THREE from 'three';
import { SURRENDER_BUBBLES } from './cutsceneWarmup.ts';
import type { LightPool } from './lightPool.ts';

const TOTAL_DUR = 7.5;
const CLEAR_OFFSET = 20.5;
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _look = new THREE.Vector3(), _boatStart = new THREE.Vector3();
const _uwFog = new THREE.Color(0x074b60), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s3 = new THREE.Vector3();

/**
 * 4-beat (~7.5s) Surrender Cutscene with Escape Bay launch, silent 4-crew ascent,
 * waving white flags, midsection explosion into 3 burning slow-sinking wreck sections,
 * enemy cease-fire spotlight, and bulletproof cleanup restoring intact submarine.
 */
export function createSurrenderCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, sub: any,
  warmup: { acquire: (q: string) => any },
  opts: { lightPool?: LightPool; onSound?: (k: string) => void; onSplash?: (x: number, z: number, r: number, s: number) => void; onComplete?: () => void } = {}
) {
  let active = false, time = 0, quality = 'high', cached: any = null, ship: any = null;
  let boatYaw = 0, didSplash = false, didBlast = false, didSpot = false, savedSubVis = true;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubDepth = 0, savedAlarmHex = 0xef4444;
  let savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  const subOrigin = new THREE.Vector3();
  const bayExitWorld = new THREE.Vector3(), boatSurface = new THREE.Vector3();
  let subH = 0;
  const crewSlice: any[] = [];
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];

  function setCrewPose(member: any, mode: 'seated' | 'waveFlag', t: number, idx: number) {
    if (!member) return;
    const j = member.joints;
    j.hips.position.y = mode === 'seated' ? 0.50 : 0.78;
    j.hips.rotation.set(0, 0, 0);
    j.spine.rotation.set(mode === 'seated' ? 0.24 : 0.04, 0, 0);
    j.head.rotation.set(mode === 'seated' ? -0.18 : -0.05, Math.sin(t * 1.1 + idx) * 0.08, 0);
    j.leftLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.18;
    j.leftLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.24;
    j.rightLeg.hip.rotation.x = mode === 'seated' ? -0.92 : -0.18;
    j.rightLeg.knee.rotation.x = mode === 'seated' ? 1.25 : 0.24;
    if (mode === 'waveFlag') {
      const wave = Math.sin(t * 3.8 + idx * 1.1) * 0.14;
      const side = idx % 2 === 0 ? -1 : 1;
      j.leftArm.shoulder.rotation.set(side < 0 ? -2.05 + wave : -2.65, 0, -0.18 + wave * 0.4);
      j.leftArm.elbow.rotation.x = side < 0 ? -0.45 : -0.22;
      j.rightArm.shoulder.rotation.set(side > 0 ? -2.05 + wave : -2.65, 0, 0.18 - wave * 0.4);
      j.rightArm.elbow.rotation.x = side > 0 ? -0.45 : -0.22;
    } else {
      j.leftArm.shoulder.rotation.set(-1.12, 0.18, -0.08); j.leftArm.elbow.rotation.x = -0.58;
      j.rightArm.shoulder.rotation.set(-1.12, -0.18, 0.08); j.rightArm.elbow.rotation.x = -0.58;
    }
  }

  function start(targetShip: any, nextQuality: string) {
    cleanup();
    active = true; time = 0; quality = nextQuality || 'high'; ship = targetShip;
    didSplash = false; didBlast = false; didSpot = false;
    cached = warmup.acquire(quality);
    const pack = cached?.surrenderPack;
    if (!pack || !cached?.crew?.length) { finish(); return; }

    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (opts.lightPool) savedAlarmHex = opts.lightPool.alarmGlow.color.getHex();

    savedSubVis = sub.parts.root.visible;
    savedSubDepth = sub.state.depth || 0;
    savedSubPosY = sub.parts.root.position.y;
    savedSubRotX = sub.parts.root.rotation.x;
    savedSubRotZ = sub.parts.root.rotation.z;
    subOrigin.copy(sub.state.position);
    subH = sub.state.heading || 0;

    // Use permanent Aft Escape Bay mounted on submarine hull (zero pop-in)
    pack.bay.reset(); pack.bay.setVisible(false); sub.parts.escapeBay?.reset?.();
    pack.boat.reset(); pack.boat.setVisible(true);
    pack.flags.setVisible(false);
    pack.wreck.reset();

    // Seat ALL 4 crewmates (3 equipped crew + Commander player Captain at slot 3) inside the boat
    crewSlice.length = 0; savedParents.length = 0;
    for (let i = 0; i < 4; i++) {
      const m = cached.crew[i];
      if (!m) continue;
      savedParents.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      pack.boat.root.add(m.root);
      m.root.position.copy(pack.boat.anchors[i]);
      m.root.rotation.set(0, Math.PI, 0);
      m.root.visible = true;
      crewSlice.push(m);
    }

    sub.parts.root.updateMatrixWorld(true);
    _boatStart.set(0, 3.68, 2.8).applyMatrix4(sub.parts.root.matrixWorld);
    bayExitWorld.set(0, 5.45, 9.8).applyMatrix4(sub.parts.root.matrixWorld);
    boatSurface.set(subOrigin.x + Math.cos(subH) * CLEAR_OFFSET, 0.25, subOrigin.z - Math.sin(subH) * CLEAR_OFFSET);
    boatYaw = ship ? Math.atan2(-(ship.x - boatSurface.x), -(ship.z - boatSurface.z)) : subH;
    pack.boat.root.position.copy(_boatStart);
    pack.boat.root.rotation.set(0, subH, 0);

    if (cached.surrenderBubbles) cached.surrenderBubbles.visible = true;
    if (cached.uwSurface) { cached.uwSurface.position.set(subOrigin.x, 0.05, subOrigin.z); cached.uwSurface.visible = subOrigin.y < -1.2; }
    if (cached.surrenderBeam) { cached.surrenderBeam.visible = false; cached.surrenderBeamMat.opacity = 0; }
    if (cached.surrenderSpot) { cached.surrenderSpot.target.position.copy(boatSurface); cached.surrenderSpot.target.updateMatrixWorld(); cached.surrenderSpot.intensity = 0; }

    camera.position.set(_boatStart.x + Math.cos(subH) * 9.5 - Math.sin(subH) * 5.0, Math.max(0.8, _boatStart.y + 3.4), _boatStart.z - Math.sin(subH) * 9.5 - Math.cos(subH) * 5.0);
    camera.lookAt(_boatStart); camera.fov = 52; camera.updateProjectionMatrix();
    if (opts.onSound) opts.onSound('escapeBay');
  }

  function finish() {
    if (!active) return;
    const cb = opts.onComplete;
    cleanup();
    if (cb) cb();
  }

  function update(dt: number, elapsed: number): { active: boolean; beat: number; radioText: string; fade: number } {
    if (!active || !cached?.surrenderPack) return { active: false, beat: 0, radioText: '', fade: 0 };
    time += dt;
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 4, radioText: '', fade: 0 }; }

    const pack = cached.surrenderPack, boat = pack.boat;
    boat.propL.rotation.z += dt * 10; boat.propR.rotation.z -= dt * 10;
    pack.flags.update(elapsed);

    // Subtle damaged list before rupture explosion
    if (!pack.wreck.splitDone()) {
      const preU = THREE.MathUtils.smoothstep(time / 4.3, 0, 1);
      sub.state.roll = THREE.MathUtils.lerp(0.06, 0.16, preU);
      sub.state.pitch = THREE.MathUtils.clamp(-THREE.MathUtils.lerp(0.08, 0.22, preU), -0.35, -0.06);
      sub.parts.root.position.y = Math.min(savedSubPosY, savedSubPosY - preU * 0.85);
      sub.parts.root.rotation.order = 'YXZ';
      sub.parts.root.rotation.set(sub.state.pitch, subH, sub.state.roll);
    }

    let beat = 1, radioText = '', fade = 0;
    if (time < 2.2) {
      // Beat 1: Escape Bay armored doors slide open, 4-seat boat launches straight aft/up along rails
      beat = 1;
      const doorU = THREE.MathUtils.smoothstep(time / 0.72, 0, 1);
      const launchU = THREE.MathUtils.smoothstep(time, 0.45, 2.2);
      pack.bay.setDoorOpen(doorU);
      if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(0xffc068); opts.lightPool.alarmGlow.position.set(_boatStart.x, _boatStart.y + 1.0, _boatStart.z); opts.lightPool.alarmGlow.intensity = doorU * 2.8; }
      boat.root.position.lerpVectors(_boatStart, bayExitWorld, launchU);
      boat.root.rotation.set(THREE.MathUtils.lerp(0, -0.22, launchU), subH, 0);
      for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], 'seated', elapsed, i);
      _vA.set(boat.root.position.x + Math.cos(subH) * 10.5 - Math.sin(subH) * 3.5, Math.max(1.2, boat.root.position.y + 3.2), boat.root.position.z - Math.sin(subH) * 10.5 - Math.cos(subH) * 3.5);
      camera.position.lerp(_vA, Math.min(1, dt * 4.2)); camera.lookAt(boat.root.position.x, boat.root.position.y + 0.6, boat.root.position.z);
    } else if (time < 4.2) {
      // Beat 2: Silent calm ascent >=18m clear, breach surface, all 4 crew wave white flags
      beat = 2;
      const u = THREE.MathUtils.smoothstep((time - 2.2) / 2.0, 0, 1);
      if (opts.lightPool) opts.lightPool.alarmGlow.intensity = 0;
      if (u > 0.35 && !didSplash) {
        didSplash = true;
        if (cached.uwSurface) cached.uwSurface.visible = false;
        if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; }
        if (savedBg && scene.background instanceof THREE.Color) scene.background.copy(savedBg);
        if (opts.onSplash) opts.onSplash(boatSurface.x, boatSurface.z, 5.2, 0.72);
      }
      boat.root.position.lerpVectors(bayExitWorld, _vB.set(boatSurface.x, 0.25 + Math.sin(elapsed * 2.1) * 0.11, boatSurface.z), u);
      boat.root.rotation.set(Math.sin(elapsed * 1.5) * 0.03, THREE.MathUtils.lerp(subH, boatYaw, u), Math.cos(elapsed * 1.4) * 0.035);
      pack.flags.setVisible(u >= 0.45);
      for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], u >= 0.42 ? 'waveFlag' : 'seated', elapsed, i);
      const ang = boatYaw + THREE.MathUtils.lerp(0.85, 0.38, u);
      _vA.set(boat.root.position.x + Math.sin(ang) * 9.8, THREE.MathUtils.lerp(2.8, 3.6, u), boat.root.position.z + Math.cos(ang) * 9.8);
      camera.position.lerp(_vA, Math.min(1, dt * 4.0)); camera.lookAt(boat.root.position.x, boat.root.position.y + 1.3, boat.root.position.z);
    } else {
      // Beat 3 (4.2-6.4s): Submarine midsection blast -> 3 burning slow-sinking wreck pieces
      // Beat 4 (6.4-7.5s): Enemy cease fire spotlight + radio subtitle + smooth fade out
      beat = time < 6.4 ? 3 : 4;
      boat.root.position.set(boatSurface.x, 0.25 + Math.sin(elapsed * 2.1) * 0.11, boatSurface.z);
      boat.root.rotation.set(Math.sin(elapsed * 1.5) * 0.03, boatYaw, Math.cos(elapsed * 1.4) * 0.035);
      pack.flags.setVisible(true);
      for (let i = 0; i < crewSlice.length; i++) setCrewPose(crewSlice[i], 'waveFlag', elapsed, i);

      if (time >= 4.42 && !didBlast) {
        didBlast = true;
        pack.bay.setVisible(false);
        sub.parts.root.visible = false;
        pack.wreck.triggerSplit(sub.parts.root.position, subH, sub.state.pitch, sub.state.roll);
        if (opts.onSplash) opts.onSplash(subOrigin.x, subOrigin.z, 11.5, 1.3);
        if (opts.onSound) opts.onSound('wreckBlast');
      }
      if (didBlast) {
        const tb = time - 4.42;
        pack.wreck.update(dt, elapsed, tb);
        if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(0xff9b38); opts.lightPool.alarmGlow.position.set(subOrigin.x, Math.max(2.0, subOrigin.y + 5.0), subOrigin.z); opts.lightPool.alarmGlow.intensity = Math.max(0, (1 - tb / 0.65) * 9.5); }
      }
      // Frame 4 waving crewmates in foreground with the burning 3-piece wreck behind them
      _vB.subVectors(boatSurface, subOrigin).setY(0).normalize();
      const camPull = THREE.MathUtils.smoothstep((time - 4.2) / 1.4, 0, 1);
      _vA.set(boatSurface.x + _vB.x * THREE.MathUtils.lerp(9.2, 13.8, camPull) + _vB.z * 5.8, THREE.MathUtils.lerp(3.6, 5.2, camPull), boatSurface.z + _vB.z * THREE.MathUtils.lerp(9.2, 13.8, camPull) - _vB.x * 5.8);
      _look.lerpVectors(boatSurface, subOrigin, 0.38); _look.y = 1.65;
      camera.position.lerp(_vA, Math.min(1, dt * 3.0)); camera.lookAt(_look);

      if (time >= 6.4) {
        radioText = 'Enemy ship: Cease fire — white flag spotted.';
        if (!didSpot) { didSpot = true; if (opts.onSound) opts.onSound('surrender'); }
        if (ship && cached.surrenderBeam && cached.surrenderBeamMat && cached.surrenderSpot) {
          _vB.set(ship.x, 8.2, ship.z);
          cached.surrenderBeam.position.copy(_vB); cached.surrenderBeam.lookAt(boatSurface);
          cached.surrenderBeam.scale.set(1, 1, Math.max(8, _vB.distanceTo(boatSurface)) / 48);
          cached.surrenderBeam.visible = true; cached.surrenderBeamMat.opacity = Math.min(0.22, (time - 6.4) * 0.55);
          cached.surrenderSpot.position.copy(_vB); cached.surrenderSpot.target.position.copy(boatSurface); cached.surrenderSpot.target.updateMatrixWorld(); cached.surrenderSpot.intensity = 4.6;
        }
      }
      if (time > 6.85) fade = THREE.MathUtils.clamp((time - 6.85) / 0.65, 0, 1);
    }

    if (cached.surrenderBubbles) {
      _q.identity();
      for (let i = 0; i < SURRENDER_BUBBLES; i++) {
        if (time < 2.65) {
          const p = (time * 1.25 + i / SURRENDER_BUBBLES) % 1;
          const b = i % 2 === 0 ? _boatStart : boat.root.position;
          _vB.set(b.x + Math.sin(i * 4.3) * 1.7, b.y + p * 3.2, b.z + Math.cos(i * 3.1) * 1.7);
          _s3.setScalar(0.55 + (1 - p) * 0.9);
        } else { _vB.set(0, -999, 0); _s3.setScalar(0.001); }
        _m4.compose(_vB, _q, _s3); cached.surrenderBubbles.setMatrixAt(i, _m4);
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
    if (opts.lightPool) { opts.lightPool.alarmGlow.intensity = 0; opts.lightPool.alarmGlow.color.setHex(savedAlarmHex); opts.lightPool.surrenderSpot.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    active = false; ship = null; didSplash = false; didBlast = false; didSpot = false;
    const pack = cached?.surrenderPack;
    if (pack) { pack.bay.reset(); pack.boat.reset(); pack.flags.setVisible(false); pack.wreck.reset(); } sub.parts?.escapeBay?.reset?.();
    if (cached?.uwSurface) cached.uwSurface.visible = false;
    if (cached?.surrenderBubbles) cached.surrenderBubbles.visible = false;
    if (cached?.surrenderBeam) { cached.surrenderBeam.visible = false; cached.surrenderBeamMat.opacity = 0; }
    if (cached?.surrenderSpot) cached.surrenderSpot.intensity = 0;
    for (const s of savedParents) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedParents.length = 0; crewSlice.length = 0;
  }

  return { start, update, finish, cleanup, isActive: () => active, dispose: cleanup };
}
