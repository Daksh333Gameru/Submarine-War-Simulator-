import * as THREE from 'three';
import { createResourceTracker } from './resourceTracker.ts';
import { BRIDGE_DECK_Y, BRIDGE_Z_AFT, type createWarshipBridge } from './warshipBridge.ts';
import type { CrewActor, createDeckCrewAI } from './deckCrewAI.ts';
import type { LightPool } from './lightPool.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const DUR_B2 = 0.90, DUR_B3 = 2.70, DUR_ALL = 4.20, SHOTS = [1.42, 1.54, 1.66], PT_N = 18;
const _camL = new THREE.Vector3(), _lookL = new THREE.Vector3(), _camW = new THREE.Vector3(), _lookW = new THREE.Vector3();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _dir = new THREE.Vector3(), _upY = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4();
const c01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm = (v: number) => { const t = c01(v); return t * t * (3 - 2 * t); };
const lerpA = (a: number, b: number, t: number) => a + ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * t;
const B3_TGT = [{ x: -0.52, z: -3.65 }, { x: 1.12, z: -3.85 }, { x: -1.18, z: -4.15 }];

export interface BridgeBreachOpts { onSound?: (k: string, a?: any) => void; onCallout?: (t: string) => void; onComplete: () => void; lightPool?: LightPool; }
interface Pt { spr: THREE.Sprite; mat: THREE.SpriteMaterial; vx: number; vy: number; vz: number; age: number; life: number; s0: number; s1: number; grav: number; active: boolean; }
interface Tracer { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number; active: boolean; }

/**
 * 3-beat tactical Bridge Door Breach cutscene (Beat 2 Kick -> Beat 3 Real Bridge Clear -> Beat 4 Take Stations).
 * Zero per-frame allocations, softParticleTex bursts, PG-13 hit puffs, idempotent `transitioned` guard.
 */
export function createBridgeBreachCutscene(
  _scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  bridge: ReturnType<typeof createWarshipBridge>, crewAI: ReturnType<typeof createDeckCrewAI>, opts: BridgeBreachOpts
) {
  const rt = createResourceTracker();
  let active = false, transitioned = false, t = 0, ship: any = null, bGroup: THREE.Group | null = null;
  let kicked = false, beat3 = false, beat4 = false, shotIdx = 0, shakeT = 0, savedFov = 52;
  let fxRoot: THREE.Group | null = null, backing: THREE.Mesh | null = null, doorPivot: THREE.Group | null = null, bootPivot: THREE.Group | null = null;
  let officer: SoldierRig | null = null, officerMats: THREE.MeshStandardMaterial[] = [], pTex: THREE.CanvasTexture | null = null;
  const savedParents: Array<{ obj: THREE.Object3D; parent: THREE.Object3D | null }> = [];
  const startPos = [{ x: -1.18, z: -0.78, yaw: 2.2 }, { x: 1.18, z: -0.78, yaw: -2.2 }, { x: -1.32, z: 0.35, yaw: 2.55 }];
  const offAnim: SoldierAnimState = { crouchBlend: 0, moveSpeed: 0, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: 0.4 };
  const pts: Pt[] = [], tracers: Tracer[] = [];

  function buildStageAssets(root: THREE.Group) {
    fxRoot = new THREE.Group(); fxRoot.name = 'bridge_breach_fx'; root.add(fxRoot);
    // Dark recessed doorway backing behind hinged steel door so Beat 2 kick never looks hollow
    backing = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.92, 2.26, 0.06)), rt.track(new THREE.MeshBasicMaterial({ color: 0x05080d })));
    backing.position.set(0, BRIDGE_DECK_Y + 1.13, BRIDGE_Z_AFT - 0.16); fxRoot.add(backing);

    // Hinged steel blast door anchored at port jamb (-0.94); +rotY swings starboard edge inward (-Z)
    doorPivot = new THREE.Group(); doorPivot.position.set(-0.94, BRIDGE_DECK_Y + 1.12, BRIDGE_Z_AFT + 0.02);
    const doorMesh = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.88, 2.24, 0.11)), rt.track(new THREE.MeshStandardMaterial({ color: 0x4b5c6e, roughness: 0.46, metalness: 0.68 })));
    doorMesh.position.x = 0.94;
    const barMesh = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.6, 0.12, 0.13)), rt.track(new THREE.MeshBasicMaterial({ color: 0xfbbf24 })));
    barMesh.position.set(0.94, -0.05, 0); doorPivot.add(doorMesh, barMesh); fxRoot.add(doorPivot);

    // Combat boot rig for Beat 2 latch kick
    bootPivot = new THREE.Group(); bootPivot.position.set(0.18, BRIDGE_DECK_Y + 0.95, BRIDGE_Z_AFT + 1.18);
    const shin = new THREE.Mesh(rt.track(new THREE.CapsuleGeometry(0.062, 0.36, 4, 8)), rt.track(new THREE.MeshStandardMaterial({ color: 0x1a2d45, roughness: 0.80, metalness: 0.08 })));
    shin.rotation.x = Math.PI * 0.42; shin.position.set(0, 0.04, 0.24);
    const boot = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.13, 0.11, 0.28)), rt.track(new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.72, metalness: 0.18 })));
    boot.position.set(0, -0.02, -0.04); bootPivot.add(shin, boot); fxRoot.add(bootPivot);

    // Enemy Bridge Officer/Helmsman at center Helm_Wheel (peaked cap + gold shoulder stripes)
    officer = createSoldierRig('enemy');
    const capMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x1f2826, roughness: 0.65, metalness: 0.2, transparent: true, opacity: 1 }));
    const goldMat = rt.track(new THREE.MeshStandardMaterial({ color: 0xd4a942, roughness: 0.35, metalness: 0.72, transparent: true, opacity: 1 }));
    const crown = new THREE.Mesh(rt.track(new THREE.CylinderGeometry(0.135, 0.12, 0.08, 12)), capMat); crown.position.set(0, 0.255, 0);
    const brim = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.16, 0.018, 0.12)), capMat); brim.position.set(0, 0.22, 0.115); brim.rotation.x = 0.12;
    const band = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.122, 0.01, 5, 14)), goldMat); band.rotation.x = Math.PI / 2; band.position.set(0, 0.228, 0);
    const sGeo = rt.track(new THREE.BoxGeometry(0.08, 0.02, 0.09));
    const sL = new THREE.Mesh(sGeo, goldMat); sL.position.set(-0.22, 0.44, 0);
    const sR = new THREE.Mesh(sGeo, goldMat); sR.position.set(0.22, 0.44, 0);
    officer.head.add(crown, brim, band); officer.torso.add(sL, sR); officerMats = [capMat, goldMat];
    officer.root.position.set(0, BRIDGE_DECK_Y, -6.48); officer.root.rotation.set(0, Math.PI, 0);
    officer.root.visible = false; officer.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    fxRoot.add(officer.root);

    pTex = acquireSoftParticleTex(); pts.length = 0; tracers.length = 0;
    for (let i = 0; i < PT_N; i++) {
      const mat = rt.track(new THREE.SpriteMaterial({ map: pTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      const spr = new THREE.Sprite(mat); spr.visible = false; fxRoot.add(spr);
      pts.push({ spr, mat, vx: 0, vy: 0, vz: 0, age: 0, life: 0.4, s0: 0.12, s1: 0.5, grav: 0, active: false });
    }
    const tGeo = rt.track(new THREE.CylinderGeometry(0.012, 0.012, 1, 4));
    for (let i = 0; i < 4; i++) {
      const mat = rt.track(new THREE.MeshBasicMaterial({ color: 0xffe49e, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const mesh = new THREE.Mesh(tGeo, mat); mesh.visible = false; fxRoot.add(mesh);
      tracers.push({ mesh, mat, age: 0, active: false });
    }
  }

  function spawnPt(x: number, y: number, z: number, vx: number, vy: number, vz: number, col: number, s0: number, s1: number, life: number, grav: number, add = false) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.active) continue;
      p.active = true; p.age = 0; p.life = life; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.grav = grav;
      p.mat.color.setHex(col); p.mat.opacity = 0.9; p.mat.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
      p.spr.position.set(x, y, z); p.spr.scale.setScalar(s0); p.spr.visible = true; return;
    }
  }

  function spawnTracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    for (let i = 0; i < tracers.length; i++) {
      const tr = tracers[i]; if (tr.active) continue;
      _vA.set(ax, ay, az); _vB.set(bx, by, bz); const len = _vA.distanceTo(_vB); if (len < 0.1) return;
      _dir.subVectors(_vB, _vA).normalize(); _q.setFromUnitVectors(_upY, _dir);
      tr.mesh.position.copy(_vA).addScaledVector(_dir, len * 0.5); tr.mesh.quaternion.copy(_q);
      tr.mesh.scale.set(1, len, 1); tr.mat.opacity = 0.92; tr.age = 0; tr.active = true; tr.mesh.visible = true; return;
    }
  }

  function stepFx(dt: number) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (!p.active) continue;
      p.age += dt; if (p.age >= p.life) { p.active = false; p.spr.visible = false; continue; }
      const u = p.age / p.life; p.vy -= p.grav * dt;
      p.spr.position.x += p.vx * dt; p.spr.position.y += p.vy * dt; p.spr.position.z += p.vz * dt;
      p.spr.scale.setScalar(p.s0 + (p.s1 - p.s0) * u); p.mat.opacity = (1 - u) * (1 - u) * 0.85;
    }
    for (let i = 0; i < tracers.length; i++) {
      const tr = tracers[i]; if (!tr.active) continue;
      tr.age += dt; if (tr.age >= 0.085) { tr.active = false; tr.mesh.visible = false; continue; }
      tr.mat.opacity = (1 - tr.age / 0.085) * 0.92;
    }
  }

  function start(targetShip: any) {
    cleanup(); active = true; transitioned = false; t = 0; ship = targetShip; kicked = false; beat3 = false; beat4 = false; shotIdx = 0; shakeT = 0;
    savedFov = camera.fov || 52; camera.fov = 56; camera.near = 0.05; camera.updateProjectionMatrix();
    bGroup = bridge.getGroup(); if (!bGroup) { finish(); return; }
    const model = bridge.getModel(); if (model) model.doorLeaf.visible = false;
    bridge.setDoorOpen(false); buildStageAssets(bGroup); savedParents.length = 0;
    const actors = crewAI.getActors();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]; savedParents.push({ obj: a.member.root, parent: a.member.root.parent });
      startPos[i].x = a.member.root.position.x; startPos[i].z = a.member.root.position.z; startPos[i].yaw = a.member.root.rotation.y;
      bGroup.add(a.member.root); a.member.root.visible = true; a.gunGroup.visible = true; a.muzzleMat.opacity = 0;
    }
  }

  function finish() {
    if (!active || transitioned) return;
    transitioned = true;
    const grp = bGroup, slots = bridge.getConsoleSlots();
    bridge.snapDoorOpen(); if (grp) crewAI.assignToBridge(grp, slots);
    cleanup(); opts.onComplete();
  }

  function update(rawDt: number): boolean {
    if (!active || transitioned || !ship || !bGroup) return false;
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); t += dt; shakeT = Math.max(0, shakeT - dt);
    const actors: CrewActor[] = crewAI.getActors(), slots = bridge.getConsoleSlots();
    if (opts.lightPool && opts.lightPool.muzzleFlash.intensity > 0) opts.lightPool.muzzleFlash.intensity = Math.max(0, opts.lightPool.muzzleFlash.intensity - dt * 28);

    if (t < DUR_B2) {
      const bootU = t < 0.24 ? sm(t / 0.24) : 1 - sm((t - 0.24) / 0.28);
      if (bootPivot) { bootPivot.position.z = BRIDGE_Z_AFT + 1.18 - bootU * 0.98; bootPivot.rotation.x = -0.18 + bootU * 0.28; }
      if (!kicked && t >= 0.24) {
        kicked = true; shakeT = 0.26; opts.onSound?.('hatch'); opts.onSound?.('steelHit'); opts.onSound?.('bootStep');
        for (let i = 0; i < 8; i++) spawnPt((Math.random() - 0.5) * 0.9, BRIDGE_DECK_Y + 0.8 + Math.random() * 0.6, BRIDGE_Z_AFT + 0.14, (Math.random() - 0.5) * 1.1, 0.35 + Math.random() * 0.8, 0.9 + Math.random() * 0.9, 0x9aa5b1, 0.18, 0.68, 0.55, 0.6);
        for (let i = 0; i < 6; i++) spawnPt(0.18 + (Math.random() - 0.5) * 0.2, BRIDGE_DECK_Y + 0.98, BRIDGE_Z_AFT + 0.12, (Math.random() - 0.5) * 2.8, 0.8 + Math.random() * 1.6, 1.5 + Math.random() * 1.6, 0xffd166, 0.08, 0.02, 0.28, 4.8, true);
      }
      if (doorPivot && t >= 0.24) doorPivot.rotation.y = sm((t - 0.24) / 0.30) * 1.72 - Math.sin(c01((t - 0.50) / 0.32) * Math.PI) * 0.08;
      const pull = sm((t - 0.28) / 0.62);
      _camL.set(THREE.MathUtils.lerp(0.36, -0.88, pull), THREE.MathUtils.lerp(BRIDGE_DECK_Y + 1.48, BRIDGE_DECK_Y + 1.62, pull), THREE.MathUtils.lerp(0.85, 1.88, pull));
      _lookL.set(0, BRIDGE_DECK_Y + 1.14, THREE.MathUtils.lerp(-1.65, -2.15, pull));
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], sp = startPos[i], lg = i === 0 ? sm((t - 0.34) / 0.52) : sm((t - 0.48) / 0.42);
        a.member.root.position.set(THREE.MathUtils.lerp(sp.x, i === 0 ? -0.14 : i === 1 ? 0.58 : -0.62, lg), BRIDGE_DECK_Y, THREE.MathUtils.lerp(sp.z, -1.52 + i * 0.28, lg));
        a.member.root.rotation.y = lerpA(sp.yaw, Math.PI, lg); crewAI.poseForBreach(a, 0.16, 0, lg > 0.05 ? 4.2 : 0, t, i);
      }
    } else if (t < DUR_B3) {
      if (!beat3) {
        beat3 = true; if (backing) backing.visible = false; if (doorPivot) doorPivot.visible = false; if (bootPivot) bootPivot.visible = false;
        const model = bridge.getModel(); if (model) model.doorLeaf.visible = true;
        bridge.snapDoorOpen(); if (officer) officer.root.visible = true;
      }
      const u = (t - DUR_B2) / (DUR_B3 - DUR_B2);
      _camL.set(THREE.MathUtils.lerp(0.58, 0.44, u), BRIDGE_DECK_Y + 1.56, THREE.MathUtils.lerp(BRIDGE_Z_AFT - 0.36, BRIDGE_Z_AFT - 0.72, u));
      _lookL.set(0, BRIDGE_DECK_Y + 1.18, -6.85);
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], trg = B3_TGT[i], mv = sm(u / 0.42);
        const ax = THREE.MathUtils.lerp(i === 0 ? -0.14 : i === 1 ? 0.58 : -0.62, trg.x, mv), az = THREE.MathUtils.lerp(-1.25, trg.z, mv);
        a.member.root.position.set(ax, BRIDGE_DECK_Y, az); a.member.root.rotation.y = Math.atan2(-ax, -6.48 - az);
        const rec = shotIdx > 0 && t - SHOTS[shotIdx - 1] < 0.09 ? 1 - (t - SHOTS[shotIdx - 1]) / 0.09 : 0;
        a.muzzleMat.opacity = rec > 0.25 && i < 2 ? 0.95 : 0;
        crewAI.poseForBreach(a, 0.14, i < 2 ? rec : 0, mv < 0.96 ? 4.4 : 0, t, i);
      }
      if (shotIdx < SHOTS.length && t >= SHOTS[shotIdx]) {
        const sh = actors[shotIdx % Math.min(2, actors.length)]; shotIdx++; shakeT = 0.07; opts.onSound?.('smg');
        const sx = sh ? sh.member.root.position.x + 0.08 : -0.4, sz = sh ? sh.member.root.position.z - 0.45 : -3.9;
        spawnTracer(sx, BRIDGE_DECK_Y + 1.24, sz, (Math.random() - 0.5) * 0.22, BRIDGE_DECK_Y + 1.18 + (Math.random() - 0.5) * 0.18, -6.38);
        if (opts.lightPool) { _vA.set(sx, BRIDGE_DECK_Y + 1.3, sz).applyMatrix4(ship.parts.root.matrixWorld); opts.lightPool.muzzleFlash.position.copy(_vA); opts.lightPool.muzzleFlash.intensity = 2.6; }
        for (let i = 0; i < 3; i++) spawnPt((Math.random() - 0.5) * 0.3, BRIDGE_DECK_Y + 1.18 + (Math.random() - 0.5) * 0.25, -6.28, (Math.random() - 0.5) * 1.4, 0.2 + Math.random() * 0.9, 0.4 + Math.random() * 0.6, 0x4ade80, 0.12, 0.52, 0.38, 0.5);
      }
      if (officer) {
        const spin = sm((t - DUR_B2) / 0.42), hitT = c01((t - 1.50) / 0.88), fade = 1 - sm((t - 2.25) / 0.40);
        officer.root.rotation.y = lerpA(Math.PI, 0, spin); officer.root.position.set(hitT * 0.58, BRIDGE_DECK_Y, -6.48 + hitT * 0.36);
        offAnim.flinch = t > 1.38 && t < 1.72 ? 0.85 : spin > 0.2 && t < 1.42 ? 0.35 : 0; offAnim.defeatT = hitT;
        updateSoldierAnim(officer, offAnim, dt, t);
        for (const m of officer.bodyMats) m.opacity = fade; for (const m of officerMats) m.opacity = fade;
        officer.visorMat.opacity = fade; if (fade <= 0.01) officer.root.visible = false;
      }
    } else {
      if (!beat4) { beat4 = true; if (officer) officer.root.visible = false; opts.onCallout?.('Bridge clear! Helm secured!'); for (const a of actors) { a.gunGroup.visible = false; a.muzzleMat.opacity = 0; } }
      const u = c01((t - DUR_B3) / (DUR_ALL - DUR_B3)), gl = sm(u);
      _camL.set(THREE.MathUtils.lerp(0.44, 0, gl), THREE.MathUtils.lerp(BRIDGE_DECK_Y + 1.56, BRIDGE_DECK_Y + 1.66, gl), THREE.MathUtils.lerp(BRIDGE_Z_AFT - 0.72, -5.63, gl));
      _lookL.set(0, THREE.MathUtils.lerp(BRIDGE_DECK_Y + 1.18, BRIDGE_DECK_Y + 1.52, gl), THREE.MathUtils.lerp(-6.85, -10.5, gl));
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], slot = slots.find((s) => s.role === a.role) || slots[i], from = B3_TGT[i], mv = sm(u / 0.65);
        a.member.root.position.set(THREE.MathUtils.lerp(from.x, slot.x, mv), BRIDGE_DECK_Y, THREE.MathUtils.lerp(from.z, slot.z, mv));
        a.member.root.rotation.y = lerpA(Math.atan2(-from.x, -6.48 - from.z), slot.rotY, mv);
        if (mv < 0.96) crewAI.poseForBreach(a, 0.05, 0, 3.6, t, i); else crewAI.poseConsoleFor(a, t, i);
      }
    }
    stepFx(dt); bridge.update(dt, t, false, false, t > DUR_B3 ? Math.sin(t * 2) * 0.08 : 0, 0.35);
    ship.parts.root.updateMatrixWorld(true); _m4.copy(ship.parts.root.matrixWorld);
    _camW.copy(_camL).applyMatrix4(_m4); _lookW.copy(_lookL).applyMatrix4(_m4);
    const sh = shakeT > 0 ? shakeT * shakeT * 0.42 : 0;
    camera.position.set(_camW.x + (Math.random() - 0.5) * sh, _camW.y + (Math.random() - 0.5) * sh, _camW.z);
    camera.lookAt(_lookW);
    if (t >= DUR_ALL) { finish(); return true; }
    return false;
  }

  function cleanup() {
    if (opts.lightPool) opts.lightPool.muzzleFlash.intensity = 0;
    if (active) { camera.fov = savedFov; camera.updateProjectionMatrix(); }
    const model = bridge.getModel(); if (model) model.doorLeaf.visible = true;
    if (!transitioned) for (const s of savedParents) if (s.parent) s.parent.add(s.obj);
    savedParents.length = 0;
    if (officer) { officer.dispose(); officer = null; }
    officerMats = [];
    if (fxRoot && fxRoot.parent) fxRoot.parent.remove(fxRoot);
    fxRoot = null; backing = null; doorPivot = null; bootPivot = null; pts.length = 0; tracers.length = 0;
    if (pTex) { releaseSoftParticleTex(); pTex = null; }
    rt.disposeAll(); active = false; ship = null; bGroup = null;
  }

  return { start, update, finish, cleanup, isActive: () => active, dispose: cleanup };
}
