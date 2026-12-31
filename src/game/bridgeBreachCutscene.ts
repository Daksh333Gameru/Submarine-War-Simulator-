import * as THREE from 'three';
import { createResourceTracker } from './resourceTracker.ts';
import { BRIDGE_DECK_Y, BRIDGE_Z_AFT, type createWarshipBridge } from './warshipBridge.ts';
import type { CrewActor, createDeckCrewAI } from './deckCrewAI.ts';
import type { LightPool } from './lightPool.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const B1 = 1.5, B2 = 2.7, B3 = 4.9, DUR = 6.2;
const SHOTS = [3.05, 3.22, 3.39, 3.68, 3.85, 4.02];
const PT_N = 22, OFF_X = 0.52, OFF_Z = -6.55;
const B2_TGT = [{ x: -0.78, z: -3.55 }, { x: 0.16, z: -3.95 }, { x: -0.34, z: -4.45 }];
const _camL = new THREE.Vector3(), _lookL = new THREE.Vector3(), _camW = new THREE.Vector3(), _lookW = new THREE.Vector3();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _dir = new THREE.Vector3(), _upY = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _invM4 = new THREE.Matrix4();
const c01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v), sm = (v: number) => { const t = c01(v); return t * t * (3 - 2 * t); };
const lerpA = (a: number, b: number, t: number) => a + ((((b - a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * t;

export interface BridgeBreachOpts { onSound?: (k: string, a?: any) => void; onCallout?: (t: string) => void; onComplete: () => void; lightPool?: LightPool; }
interface Pt { spr: THREE.Sprite; mat: THREE.SpriteMaterial; vx: number; vy: number; vz: number; age: number; life: number; s0: number; s1: number; grav: number; active: boolean; }
interface Tracer { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number; active: boolean; }

/**
 * 6.2s 4-beat grounded 3rd-person Bridge Door Breach (ZERO detached leg/boot!):
 * 1) 0.0-1.5s: Over-shoulder 3rd-person full player soldier kicks hinged solid steel door ~110° inward.
 * 2) 1.5-2.7s: Player steps aside as all 3 allies rush through doorway (clear of lens).
 * 3) 2.7-4.9s: Wide rear-corner Bridge shot -> 2 lead allies fire 3-round bursts knocking Officer down.
 * 4) 4.9-6.2s: Allies jog cleanly to Helm & side consoles -> Driver voice -> Stage 4 Bridge handoff.
 */
export function createBridgeBreachCutscene(
  _scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  bridge: ReturnType<typeof createWarshipBridge>, crewAI: ReturnType<typeof createDeckCrewAI>, opts: BridgeBreachOpts
) {
  const rt = createResourceTracker();
  let active = false, transitioned = false, t = 0, ship: any = null, bGroup: THREE.Group | null = null;
  let kicked = false, beat2 = false, beat3 = false, beat4 = false, shotIdx = 0, shakeT = 0, savedFov = 52, savedNear = 0.5;
  let fxRoot: THREE.Group | null = null, doorPivot: THREE.Group | null = null, jambGrp: THREE.Group | null = null;
  let breacher: SoldierRig | null = null, breacherGun: ThirdPersonCarbine | null = null;
  let officer: SoldierRig | null = null, officerMats: THREE.MeshStandardMaterial[] = [], pTex: THREE.CanvasTexture | null = null;
  const savedParents: Array<{ obj: THREE.Object3D; parent: THREE.Object3D | null }> = [];
  const startPos = [{ x: -1.18, z: -0.78, yaw: 2.2 }, { x: 1.18, z: -0.78, yaw: -2.2 }, { x: -1.32, z: 0.35, yaw: 2.55 }];
  const crewRec = [0, 0, 0], pts: Pt[] = [], tracers: Tracer[] = [];
  const offAnim: SoldierAnimState = { crouchBlend: 0, moveSpeed: 0, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: 0.4 };
  const brAnim: SoldierAnimState = { crouchBlend: 0, moveSpeed: 0, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: 0 };

  function buildStageAssets(root: THREE.Group) {
    fxRoot = new THREE.Group(); fxRoot.name = 'bridge_breach_fx'; root.add(fxRoot);
    jambGrp = new THREE.Group();
    const trimMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x161d26, roughness: 0.65, metalness: 0.48 }));
    const jL = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.14, 2.30, 0.24)), trimMat); jL.position.set(-0.98, BRIDGE_DECK_Y + 1.15, BRIDGE_Z_AFT - 0.08);
    const jR = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.14, 2.30, 0.24)), trimMat); jR.position.set(0.98, BRIDGE_DECK_Y + 1.15, BRIDGE_Z_AFT - 0.08);
    const jT = new THREE.Mesh(rt.track(new THREE.BoxGeometry(2.10, 0.14, 0.24)), trimMat); jT.position.set(0, BRIDGE_DECK_Y + 2.30, BRIDGE_Z_AFT - 0.08);
    jambGrp.add(jL, jR, jT); fxRoot.add(jambGrp);

    doorPivot = new THREE.Group(); doorPivot.position.set(-0.94, BRIDGE_DECK_Y + 1.12, BRIDGE_Z_AFT + 0.02);
    const doorMesh = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.88, 2.24, 0.11)), rt.track(new THREE.MeshStandardMaterial({ color: 0x4b5c6e, roughness: 0.46, metalness: 0.68 }))); doorMesh.position.x = 0.94;
    const barMesh = new THREE.Mesh(rt.track(new THREE.BoxGeometry(1.6, 0.12, 0.13)), rt.track(new THREE.MeshBasicMaterial({ color: 0xd99b26 }))); barMesh.position.set(0.94, -0.05, 0);
    const latch = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.14, 0.34, 0.15)), trimMat); latch.position.set(1.74, -0.05, 0.02);
    doorPivot.add(doorMesh, barMesh, latch); fxRoot.add(doorPivot);

    // Grounded full-body player breacher soldier carrying equipped gunSkins.ts carbine (ZERO detached leg!)
    breacher = createSoldierRig('allied'); breacher.weaponGroup.visible = false;
    breacherGun = createThirdPersonCarbine(0.98); applySkinToThirdPersonCarbine(breacherGun.root, getEquippedSkinId());
    breacherGun.root.position.set(0.20, 1.04, 0.28); breacher.root.add(breacherGun.root);
    breacher.root.position.set(0.26, BRIDGE_DECK_Y, BRIDGE_Z_AFT + 1.25); breacher.root.rotation.set(0, Math.PI, 0);
    breacher.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; }); fxRoot.add(breacher.root);

    officer = createSoldierRig('enemy');
    const capMat = rt.track(new THREE.MeshStandardMaterial({ color: 0x1f2826, roughness: 0.65, metalness: 0.2, transparent: true, opacity: 1 }));
    const goldMat = rt.track(new THREE.MeshStandardMaterial({ color: 0xd4a942, roughness: 0.35, metalness: 0.72, transparent: true, opacity: 1 }));
    const crown = new THREE.Mesh(rt.track(new THREE.CylinderGeometry(0.135, 0.12, 0.08, 12)), capMat); crown.position.set(0, 0.255, 0);
    const brim = new THREE.Mesh(rt.track(new THREE.BoxGeometry(0.16, 0.018, 0.12)), capMat); brim.position.set(0, 0.22, 0.115); brim.rotation.x = 0.12;
    const band = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.122, 0.01, 5, 14)), goldMat); band.rotation.x = Math.PI / 2; band.position.set(0, 0.228, 0);
    const sGeo = rt.track(new THREE.BoxGeometry(0.08, 0.02, 0.09));
    const sL = new THREE.Mesh(sGeo, goldMat); sL.position.set(-0.22, 0.44, 0); const sR = new THREE.Mesh(sGeo, goldMat); sR.position.set(0.22, 0.44, 0);
    officer.head.add(crown, brim, band); officer.torso.add(sL, sR); officerMats = [capMat, goldMat];
    officer.root.position.set(OFF_X, BRIDGE_DECK_Y, OFF_Z); officer.root.rotation.set(0, Math.PI, 0);
    officer.root.visible = false; officer.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; }); fxRoot.add(officer.root);

    pTex = acquireSoftParticleTex(); pts.length = 0; tracers.length = 0;
    for (let i = 0; i < PT_N; i++) {
      const mat = rt.track(new THREE.SpriteMaterial({ map: pTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      const spr = new THREE.Sprite(mat); spr.visible = false; fxRoot.add(spr);
      pts.push({ spr, mat, vx: 0, vy: 0, vz: 0, age: 0, life: 0.4, s0: 0.12, s1: 0.5, grav: 0, active: false });
    }
    const tGeo = rt.track(new THREE.CylinderGeometry(0.016, 0.016, 1, 5));
    for (let i = 0; i < 6; i++) {
      const mat = rt.track(new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      const mesh = new THREE.Mesh(tGeo, mat); mesh.visible = false; fxRoot.add(mesh); tracers.push({ mesh, mat, age: 0, active: false });
    }
  }

  function spawnPt(x: number, y: number, z: number, vx: number, vy: number, vz: number, col: number, s0: number, s1: number, life: number, grav: number, add = false) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.active) continue;
      p.active = true; p.age = 0; p.life = life; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.grav = grav;
      p.mat.color.setHex(col); p.mat.opacity = add ? 0.88 : 0.38; p.mat.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
      p.spr.position.set(x, y, z); p.spr.scale.setScalar(s0); p.spr.visible = true; return;
    }
  }
  function spawnTracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    for (let i = 0; i < tracers.length; i++) {
      const tr = tracers[i]; if (tr.active) continue;
      _vA.set(ax, ay, az); _vB.set(bx, by, bz); const len = _vA.distanceTo(_vB); if (len < 0.1) return;
      _dir.subVectors(_vB, _vA).normalize(); _q.setFromUnitVectors(_upY, _dir);
      tr.mesh.position.copy(_vA).addScaledVector(_dir, len * 0.5); tr.mesh.quaternion.copy(_q);
      tr.mesh.scale.set(1, len, 1); tr.mat.opacity = 0.95; tr.age = 0; tr.active = true; tr.mesh.visible = true; return;
    }
  }
  function stepFx(dt: number) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (!p.active) continue; p.age += dt; if (p.age >= p.life) { p.active = false; p.spr.visible = false; continue; }
      const u = p.age / p.life; p.vy -= p.grav * dt; p.spr.position.x += p.vx * dt; p.spr.position.y += p.vy * dt; p.spr.position.z += p.vz * dt;
      p.spr.scale.setScalar(p.s0 + (p.s1 - p.s0) * u); p.mat.opacity = (1 - u) * (1 - u) * 0.44;
    }
    for (let i = 0; i < tracers.length; i++) {
      const tr = tracers[i]; if (!tr.active) continue; tr.age += dt; if (tr.age >= 0.11) { tr.active = false; tr.mesh.visible = false; continue; }
      tr.mat.opacity = (1 - tr.age / 0.11) * 0.95;
    }
  }

  function start(targetShip: any) {
    cleanup(); active = true; transitioned = false; t = 0; ship = targetShip; kicked = false; beat2 = false; beat3 = false; beat4 = false; shotIdx = 0; shakeT = 0;
    crewRec[0] = crewRec[1] = crewRec[2] = 0;
    savedFov = camera.fov || 52; savedNear = camera.near || 0.5; camera.fov = 56; camera.near = 0.08; camera.updateProjectionMatrix();
    bGroup = bridge.getGroup(); if (!bGroup) { finish(); return; }
    const model = bridge.getModel(); if (model) model.doorLeaf.visible = false;
    bridge.setRingsVisible?.(false); bridge.setDoorOpen(false); buildStageAssets(bGroup); savedParents.length = 0;
    const actors = crewAI.getActors();
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i]; savedParents.push({ obj: a.member.root, parent: a.member.root.parent });
      startPos[i].x = a.member.root.position.x; startPos[i].z = a.member.root.position.z; startPos[i].yaw = a.member.root.rotation.y;
      bGroup.add(a.member.root); a.member.root.visible = true; a.gunGroup.visible = true; a.muzzleMat.opacity = 0;
    }
    opts.onSound?.('voice', { speaker: 'Captain', text: 'Breaching — MOVE IN!', dur: 1.6 });
  }
  function finish() {
    if (!active || transitioned) return; transitioned = true;
    const grp = bGroup, slots = bridge.getConsoleSlots();
    bridge.snapDoorOpen(); if (grp) crewAI.assignToBridge(grp, slots); opts.onSound?.('stopAllCutscene'); cleanup(); opts.onComplete();
  }

  function update(rawDt: number): boolean {
    if (!active || transitioned || !ship || !bGroup) return false;
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); t += dt; shakeT = Math.max(0, shakeT - dt);
    const actors: CrewActor[] = crewAI.getActors(), slots = bridge.getConsoleSlots();
    for (let i = 0; i < 3; i++) crewRec[i] = Math.max(0, crewRec[i] - dt * 8.5);
    if (opts.lightPool && opts.lightPool.muzzleFlash.intensity > 0) opts.lightPool.muzzleFlash.intensity = Math.max(0, opts.lightPool.muzzleFlash.intensity - dt * 26);

    if (t < B1) {
      const wind = sm(t / 0.55), strike = t >= 0.55 && t < 0.90 ? sm((t - 0.55) / 0.16) - sm((t - 0.78) / 0.20) : 0;
      if (breacher) {
        breacher.root.position.set(0.26, BRIDGE_DECK_Y, BRIDGE_Z_AFT + 1.25 - strike * 0.20);
        brAnim.crouchBlend = 0.08 * wind; brAnim.moveSpeed = 0; updateSoldierAnim(breacher, brAnim, dt, t);
        breacher.rightThigh.rotation.x = THREE.MathUtils.lerp(0.32 * wind, -1.45, Math.max(0, strike));
        breacher.rightShin.rotation.x = THREE.MathUtils.lerp(0.85 * wind, 0.14, Math.max(0, strike));
        breacher.torso.rotation.x = THREE.MathUtils.lerp(-0.08 * wind, -0.22, Math.max(0, strike));
      }
      if (!kicked && t >= 0.70) {
        kicked = true; shakeT = 0.34; opts.onSound?.('hatch'); opts.onSound?.('steelHit'); opts.onSound?.('bootStep');
        for (let i = 0; i < 7; i++) spawnPt((Math.random() - 0.5) * 0.7, BRIDGE_DECK_Y + 0.6 + Math.random() * 0.5, BRIDGE_Z_AFT + 0.14, (Math.random() - 0.5) * 1.1, 0.25 + Math.random() * 0.7, 0.7 + Math.random() * 0.8, i < 3 ? 0xffc86b : 0x5c6874, 0.18, 0.72, 0.45, 0.7, i < 3);
      }
      if (doorPivot && t >= 0.70) doorPivot.rotation.y = sm((t - 0.70) / 0.48) * 1.92;
      _camL.set(1.55, BRIDGE_DECK_Y + 1.56, BRIDGE_Z_AFT + 3.05);
      _lookL.set(0.10, BRIDGE_DECK_Y + 1.08, BRIDGE_Z_AFT + 0.15);
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], sp = startPos[i]; a.member.root.position.set(sp.x, BRIDGE_DECK_Y, sp.z); a.member.root.rotation.y = sp.yaw;
        crewAI.poseForBreach(a, 0.14, 0, 0, t, i);
      }
    } else if (t < B2) {
      if (!beat2) { beat2 = true; }
      const u = (t - B1) / (B2 - B1);
      if (breacher) { breacher.root.position.set(THREE.MathUtils.lerp(0.26, 1.38, sm(u)), BRIDGE_DECK_Y, BRIDGE_Z_AFT + 1.15); breacher.root.rotation.y = lerpA(Math.PI, -2.1, sm(u)); }
      if (doorPivot) doorPivot.rotation.y = 1.92;
      _camL.set(1.92, BRIDGE_DECK_Y + 1.62, BRIDGE_Z_AFT + 2.55); _lookL.set(-0.08, BRIDGE_DECK_Y + 1.16, BRIDGE_Z_AFT - 1.2);
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], sp = startPos[i], mv = sm((u - i * 0.12) / 0.65);
        a.member.root.position.set(THREE.MathUtils.lerp(sp.x, i === 0 ? -0.52 : i === 1 ? 0.24 : -0.34, mv), BRIDGE_DECK_Y, THREE.MathUtils.lerp(sp.z, -2.45 + i * 0.45, mv));
        a.member.root.rotation.y = lerpA(sp.yaw, Math.PI, mv); crewAI.poseForBreach(a, 0.14, 0, mv > 0.05 && mv < 0.96 ? 4.4 : 0, t, i);
      }
    } else if (t < B3) {
      if (!beat3) { beat3 = true; if (breacher) breacher.root.visible = false; if (doorPivot) doorPivot.visible = false; if (jambGrp) jambGrp.visible = false; const m = bridge.getModel(); if (m) m.doorLeaf.visible = true; bridge.snapDoorOpen(); if (officer) officer.root.visible = true; opts.onSound?.('voice', { speaker: 'Weapons', text: 'Enemy at the wheel — clear!', dur: 1.9 }); }
      const u = (t - B2) / (B3 - B2);
      _camL.set(THREE.MathUtils.lerp(2.12, 1.92, u), BRIDGE_DECK_Y + THREE.MathUtils.lerp(1.68, 1.60, u), THREE.MathUtils.lerp(-2.28, -2.85, u));
      _lookL.set(-0.18, BRIDGE_DECK_Y + 1.18, -6.45);
      ship.parts.root.updateMatrixWorld(true); _invM4.copy(bGroup.matrixWorld).invert();
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], trg = B2_TGT[i], mv = sm(u / 0.24);
        const ax = THREE.MathUtils.lerp(i === 0 ? -0.52 : i === 1 ? 0.24 : -0.34, trg.x, mv), az = THREE.MathUtils.lerp(-2.25, trg.z, mv);
        a.member.root.position.set(ax, BRIDGE_DECK_Y, az); a.member.root.rotation.y = Math.atan2(OFF_X - ax, OFF_Z - az);
        a.muzzleMat.opacity = crewRec[i] > 0.25 ? 1.0 : 0; crewAI.poseForBreach(a, 0.14, crewRec[i], mv < 0.95 ? 4.5 : 0, t, i);
      }
      if (shotIdx < SHOTS.length && t >= SHOTS[shotIdx]) {
        const idx = shotIdx % 2, sh = actors[idx]; shotIdx++; shakeT = 0.08; crewRec[idx] = 1.0; opts.onSound?.('smg');
        if (sh) {
          sh.member.root.updateMatrixWorld(true); sh.muzzle.getWorldPosition(_vA); _vA.applyMatrix4(_invM4);
          spawnPt(_vA.x, _vA.y, _vA.z, 0, 0, 0, 0xffd166, 0.42, 0.08, 0.09, 0, true);
          spawnTracer(_vA.x, _vA.y, _vA.z, OFF_X + (Math.random() - 0.5) * 0.22, BRIDGE_DECK_Y + 1.18 + (Math.random() - 0.5) * 0.18, OFF_Z + 0.08);
          if (opts.lightPool) { sh.muzzle.getWorldPosition(_vB); opts.lightPool.muzzleFlash.position.copy(_vB); opts.lightPool.muzzleFlash.intensity = 3.2; }
        }
        for (let i = 0; i < 3; i++) spawnPt(OFF_X + (Math.random() - 0.5) * 0.3, BRIDGE_DECK_Y + 1.2 + (Math.random() - 0.5) * 0.22, OFF_Z + 0.2, (Math.random() - 0.5) * 1.3, 0.3 + Math.random() * 0.8, 0.5 + Math.random() * 0.6, 0x4ade80, 0.14, 0.56, 0.40, 0.5);
      }
      if (officer) {
        const spin = sm((t - B2) / 0.38), hitT = c01((t - 3.35) / 0.95), fade = 1 - sm((t - 4.35) / 0.48);
        officer.root.rotation.y = lerpA(Math.PI, 0.15, spin); officer.root.position.set(OFF_X + hitT * 0.42, BRIDGE_DECK_Y, OFF_Z + hitT * 0.40);
        offAnim.flinch = t > 3.0 && t < 4.1 ? 0.90 : spin > 0.2 ? 0.38 : 0; offAnim.defeatT = hitT;
        updateSoldierAnim(officer, offAnim, dt, t);
        for (const m of officer.bodyMats) m.opacity = fade; for (const m of officerMats) m.opacity = fade;
        officer.visorMat.opacity = fade; if (fade <= 0.01) officer.root.visible = false;
      }
    } else {
      if (!beat4) { beat4 = true; if (officer) officer.root.visible = false; opts.onSound?.('voice', { speaker: 'Driver', text: 'Bridge is ours, Captain!', dur: 1.5 }); for (const a of actors) { a.gunGroup.visible = false; a.muzzleMat.opacity = 0; } }
      const u = c01((t - B3) / (DUR - B3)), gl = sm(u);
      _camL.set(THREE.MathUtils.lerp(1.92, 0, gl), THREE.MathUtils.lerp(BRIDGE_DECK_Y + 1.60, BRIDGE_DECK_Y + 1.66, gl), THREE.MathUtils.lerp(-2.85, -5.63, gl));
      _lookL.set(THREE.MathUtils.lerp(-0.18, 0, gl), THREE.MathUtils.lerp(BRIDGE_DECK_Y + 1.18, BRIDGE_DECK_Y + 1.52, gl), THREE.MathUtils.lerp(-6.45, -10.5, gl));
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i], slot = slots.find((s) => s.role === a.role) || slots[i], from = B2_TGT[i], mv = sm(u / 0.65);
        a.member.root.position.set(THREE.MathUtils.lerp(from.x, slot.x, mv), BRIDGE_DECK_Y, THREE.MathUtils.lerp(from.z, slot.z, mv));
        a.member.root.rotation.y = lerpA(Math.atan2(OFF_X - from.x, OFF_Z - from.z), slot.rotY, mv);
        if (mv < 0.96) crewAI.poseForBreach(a, 0.05, 0, 3.6, t, i); else crewAI.poseConsoleFor(a, t, i);
      }
    }
    stepFx(dt); bridge.update(dt, t, false, false, t > B3 ? Math.sin(t * 2) * 0.08 : 0, 0.35);
    ship.parts.root.updateMatrixWorld(true); _m4.copy(ship.parts.root.matrixWorld);
    _camW.copy(_camL).applyMatrix4(_m4); _lookW.copy(_lookL).applyMatrix4(_m4);
    const sh = shakeT > 0 ? shakeT * shakeT * 0.42 : 0;
    camera.position.set(_camW.x + (Math.random() - 0.5) * sh, _camW.y + (Math.random() - 0.5) * sh, _camW.z);
    camera.lookAt(_lookW); if (t >= DUR) { finish(); return true; } return false;
  }

  function cleanup() {
    if (opts.lightPool) opts.lightPool.muzzleFlash.intensity = 0;
    if (breacherGun) { breacherGun.dispose(); breacherGun = null; }
    if (breacher) { breacher.dispose(); breacher = null; }
    if (active) { camera.fov = savedFov; camera.near = savedNear; camera.updateProjectionMatrix(); }
    const model = bridge.getModel(); if (model) model.doorLeaf.visible = true;
    if (!transitioned) for (const s of savedParents) if (s.parent) s.parent.add(s.obj);
    savedParents.length = 0; if (officer) { officer.dispose(); officer = null; } officerMats = [];
    if (fxRoot && fxRoot.parent) fxRoot.parent.remove(fxRoot);
    fxRoot = null; doorPivot = null; jambGrp = null; pts.length = 0; tracers.length = 0;
    if (pTex) { releaseSoftParticleTex(); pTex = null; } rt.disposeAll(); active = false; ship = null; bGroup = null;
  }
  return { start, update, finish, cleanup, isActive: () => active, dispose: cleanup };
}
