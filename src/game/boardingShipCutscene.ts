import * as THREE from 'three';
import { createFpsArmRig, type FpsArmRig } from '../models/fpsArmRig.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const B1 = 1.10, B2 = 2.00, B3 = 3.60, DUR = 4.00;
const RUNGS = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, BUB_N = 24;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _hL = new THREE.Vector3(), _hR = new THREE.Vector3(), _off = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 4-Beat Warship Boarding Cutscene (~4.0s, SKIP-safe, idempotent):
 * 1) Intact upright-buoyant pod opens canopy -> allied crewmate (NO scuba tanks/fins) exits.
 * 2) Real alternating bent-elbow swim strokes -> left hand wraps rung[0].
 * 3) Camera 0.62m back pitched down (-14°); both bent hands lock directly OVER exact rungs[0..5].
 * 4) Top rail vault, immediately clears callout & hands off straight into Deck Hijack.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void, onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void,
) {
  let active = false, transitioned = false, time = 0, ship: any = null, beatIdx = 0;
  let lastClang = -1, didHatch = false, didVault = false, savedNear = 0.5;
  let ladderGroup: THREE.Group | null = null, podRig: EscapeCapsuleModel | null = null;
  let crewRig: SoldierRig | null = null, armL: FpsArmRig | null = null, armR: FpsArmRig | null = null;
  let bubs: THREE.Sprite[] = [], bubMat: THREE.SpriteMaterial | null = null, softTex: THREE.CanvasTexture | null = null;
  const disposables: Array<{ dispose: () => void }> = [];
  const rungLocal = Array.from({ length: RUNGS }, (_, i) => new THREE.Vector3(0, RUNG_Y0 + i * RUNG_STEP, 0.04));
  const rungWorld = Array.from({ length: RUNGS }, () => new THREE.Vector3());
  const crewAnim: SoldierAnimState = { crouchBlend: 0.25, moveSpeed: 2.2, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: 0 };

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x566575, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8); rungGeo.rotateZ(Math.PI * 0.5);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 8);
    ladderGroup = new THREE.Group(); ladderGroup.name = 'boarding_cutscene_ladder';
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.35, 1.95, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.35, 1.95, 0);
    ladderGroup.add(rL, rR);
    for (let i = 0; i < RUNGS; i++) { const rung = new THREE.Mesh(rungGeo, steelMat); rung.position.copy(rungLocal[i]); ladderGroup.add(rung); }
    ladderGroup.position.set(LADDER_X, 0.0, LADDER_Z); ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    // Intact solid Escape Pod hovering buoyantly right beside waterline (never sliced or submerged)
    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.85, -0.30, LADDER_Z);
    podRig.root.rotation.set(0.24, -Math.PI * 0.5, 0.14);
    podRig.setStatus('armed'); podRig.setDoorOpen(0);
    ship.parts.root.add(podRig.root);

    // Tactical navy crewmate (soldierModel allied rig — ZERO scuba tanks, ZERO scuba fins)
    crewRig = createSoldierRig('allied');
    crewRig.weaponGroup.visible = false;
    crewRig.root.position.set(6.55, 0.02, LADDER_Z);
    crewRig.root.rotation.set(-0.22, -Math.PI * 0.5, 0);
    crewRig.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    ship.parts.root.add(crewRig.root);

    // Bent-elbow first-person arms attached to camera
    armL = createFpsArmRig(-1); armR = createFpsArmRig(1);
    armL.root.visible = false; armR.root.visible = false;
    camera.add(armL.root, armR.root);

    softTex = acquireSoftParticleTex();
    bubMat = new THREE.SpriteMaterial({ map: softTex, color: 0xdff6ff, transparent: true, opacity: 0.48, depthWrite: false });
    bubs = [];
    for (let i = 0; i < BUB_N; i++) {
      const sp = new THREE.Sprite(bubMat); sp.scale.set(0.32, 0.32, 1); sp.frustumCulled = false; sp.visible = false;
      scene.add(sp); bubs.push(sp);
    }
    disposables.push(steelMat, railMat, rungGeo, railGeo, bubMat);
  }

  function hideRadome(targetShip: any) {
    targetShip?.parts?.root?.traverse((o: any) => { if (o.name === 'Radome_Sphere') o.visible = false; });
    targetShip?.parts?.stern?.traverse((o: any) => {
      if (o.isMesh && o.geometry?.type === 'SphereGeometry' && Math.abs(o.position.z - 11.2) < 2.0) o.visible = false;
    });
  }

  function start(targetShip: any) {
    cleanup(); active = true; transitioned = false; time = 0; ship = targetShip; beatIdx = 1;
    lastClang = -1; didHatch = false; didVault = false; hideRadome(ship);
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.04; camera.fov = 60; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 6.2, ship.z + 17.5, 4.2, 0.65);
    onCallout?.('Canopy open — exiting pod!');
  }

  function lockHand(arm: FpsArmRig, worldPt: THREE.Vector3, pitchX: number, yawY: number, elPitch: number, elYaw: number) {
    _off.copy(worldPt); camera.worldToLocal(_off);
    arm.root.position.copy(_off); arm.root.rotation.set(pitchX, yawY, 0);
    arm.setElbow(elPitch, elYaw, 0);
  }

  function update(dt: number): boolean {
    if (!active || !ship || transitioned) return false;
    time += Math.min(0.05, Math.max(0.001, dt));
    ship.parts.root.updateMatrixWorld(true);
    const mw = ship.parts.root.matrixWorld;
    if (ladderGroup) for (let i = 0; i < RUNGS; i++) rungWorld[i].copy(rungLocal[i]).applyMatrix4(ladderGroup.matrixWorld);

    if (time < B1) {
      // Beat 1: ~3.1m exterior 3/4 shot of intact upright capsule hinging canopy open; allied crew exits
      const u = THREE.MathUtils.smoothstep(time / B1, 0, 1);
      if (!didHatch && time > 0.12) { didHatch = true; onSound?.('hatch'); onSound?.('softBubble', true); }
      if (podRig) podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.08, 0.58));
      if (crewRig) {
        const ex = THREE.MathUtils.smoothstep(time, 0.30, 1.05);
        crewRig.root.visible = true;
        crewRig.root.position.set(THREE.MathUtils.lerp(6.48, 5.18, ex), -0.02 + Math.sin(ex * Math.PI) * 0.36, LADDER_Z);
        crewRig.root.rotation.set(-0.24 - ex * 0.18, -Math.PI * 0.5, 0);
        crewAnim.crouchBlend = 0.25 - ex * 0.15; crewAnim.moveSpeed = 3.2; updateSoldierAnim(crewRig, crewAnim, dt, time * 1.4);
      }
      _pos.set(THREE.MathUtils.lerp(9.1, 8.2, u), THREE.MathUtils.lerp(1.65, 1.35, u), LADDER_Z + THREE.MathUtils.lerp(2.95, 2.35, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(6.35, 5.3, u), 0.72, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) { armL.root.visible = false; armR.root.visible = false; }
    } else if (time < B2) {
      // Beat 2: Alternating breaststroke/forward swim pulls with bent elbows -> left hand locks rung[0]
      if (beatIdx < 2) { beatIdx = 2; onCallout?.('Grabbing hull ladder!'); }
      if (crewRig) crewRig.root.visible = false;
      const u = (time - B1) / (B2 - B1), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      const sw = u * Math.PI * 2.0, bob = Math.sin(sw * 1.5) * 0.042 * (1 - u * 0.55);
      _pos.set(THREE.MathUtils.lerp(5.48, 4.66, ease), THREE.MathUtils.lerp(0.46, 0.96, ease) + bob, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X - 0.12, THREE.MathUtils.lerp(0.44, 0.72, ease), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.rotation.z += Math.sin(sw) * 0.035 * (1 - u); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const grabU = THREE.MathUtils.smoothstep(u, 0.56, 1.0);
        const pL = Math.sin(sw), pR = Math.sin(sw + Math.PI);
        armL.setPose(grabU > 0.62 ? 'GRIP_RUNG' : 'SWIM_OPEN', grabU > 0.62 ? 0.94 : 0.14);
        armR.setPose('SWIM_OPEN', 0.16);
        _hL.set(rungWorld[0].x + 0.025, rungWorld[0].y + 0.015, rungWorld[0].z + 0.16);
        _v.set(-0.18 - Math.max(0, -pL) * 0.14, -0.17 + pL * 0.055, -0.34 - Math.max(0, pL) * 0.12).applyMatrix4(camera.matrixWorld).lerp(_hL, grabU);
        lockHand(armL, _v, THREE.MathUtils.lerp(0.18, 0.34, grabU), -0.18 + grabU * 0.08, 0.78 - pL * 0.18, -0.44);
        armR.root.position.set(0.18 + Math.max(0, -pR) * 0.14, -0.17 + pR * 0.055, -0.34 - Math.max(0, pR) * 0.12);
        armR.root.rotation.set(0.18, 0.18 - Math.max(0, -pR) * 0.28, -0.16 * pR);
        armR.setElbow(0.78 - pR * 0.22, 0.44, 0);
        if (u > 0.86 && lastClang < 0) { lastClang = 0; onSound?.('ladderClang'); }
      }
    } else if (time < B3) {
      // Beat 3: Camera ~0.62m back pitched down (-14°); BOTH bent palms wrap OVER exact rungs[0..5]
      if (beatIdx < 3) { beatIdx = 3; onCallout?.('Climbing aboard!'); }
      const u = THREE.MathUtils.clamp((time - B2) / (B3 - B2), 0, 1);
      const stepF = u * (RUNGS - 1), base = Math.min(RUNGS - 2, Math.floor(stepF));
      const frac = stepF - base, moveR = base % 2 === 0, next = Math.min(RUNGS - 1, base + 1);
      if (frac > 0.82 && next > lastClang) { lastClang = next; onSound?.('ladderClang'); if (next === 2) onSound?.('waterDrip'); }
      const camY = THREE.MathUtils.lerp(rungLocal[0].y + 0.28, rungLocal[RUNGS - 1].y + 0.28, u);
      _pos.set(4.64 - u * 0.04, camY + Math.sin(stepF * Math.PI) * 0.022, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X, camY - 0.24, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const arc = Math.sin(frac * Math.PI) * 0.075, rU = THREE.MathUtils.smoothstep(frac, 0.08, 0.84);
        const hold = rungWorld[base], nxt = rungWorld[next], gCurl = rU > 0.82 ? 0.94 : 0.42;
        if (moveR) {
          armL.setPose('GRIP_RUNG'); armR.setPose('GRIP_RUNG', gCurl);
          _hL.set(hold.x + 0.025, hold.y + 0.015, hold.z + 0.16);
          lockHand(armL, _hL, 0.34, -0.08, 0.84, -0.44);
          _hR.set(THREE.MathUtils.lerp(hold.x, nxt.x, rU) + arc + 0.025, THREE.MathUtils.lerp(hold.y, nxt.y, rU) + 0.015, nxt.z - 0.16);
          lockHand(armR, _hR, 0.30, 0.08, 0.80 - arc * 1.4, 0.44);
        } else {
          armR.setPose('GRIP_RUNG'); armL.setPose('GRIP_RUNG', gCurl);
          _hR.set(hold.x + 0.025, hold.y + 0.015, hold.z - 0.16);
          lockHand(armR, _hR, 0.34, 0.08, 0.84, 0.44);
          _hL.set(THREE.MathUtils.lerp(hold.x, nxt.x, rU) + arc + 0.025, THREE.MathUtils.lerp(hold.y, nxt.y, rU) + 0.015, nxt.z + 0.16);
          lockHand(armL, _hL, 0.30, -0.08, 0.80 - arc * 1.4, -0.44);
        }
      }
    } else {
      // Beat 4: Quick top rail vault, clears subtitle immediately, zero-pause handoff to Deck Hijack
      if (!didVault) { didVault = true; onCallout?.(''); onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      const u = THREE.MathUtils.smoothstep((time - B3) / (DUR - B3), 0, 1);
      _pos.set(THREE.MathUtils.lerp(4.60, 0.0, u), THREE.MathUtils.lerp(rungLocal[RUNGS - 1].y + 0.28, 5.13, u) + Math.sin(u * Math.PI) * 0.24, THREE.MathUtils.lerp(LADDER_Z, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.2, 0.0, u), THREE.MathUtils.lerp(4.65, 5.05, u), THREE.MathUtils.lerp(16.0, 2.0, u)).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        const show = u < 0.55; armL.root.visible = show; armR.root.visible = show;
        if (show) {
          const top = rungWorld[RUNGS - 1];
          armL.setPose('GRIP_RUNG'); armR.setPose('GRIP_RUNG');
          _hL.set(top.x + 0.025, top.y + 0.06, top.z + 0.18); lockHand(armL, _hL, 0.36, -0.08, 0.82, -0.42);
          _hR.set(top.x + 0.025, top.y + 0.06, top.z - 0.18); lockHand(armR, _hR, 0.36, 0.08, 0.82, 0.42);
        }
      }
    }

    for (let i = 0; i < bubs.length; i++) {
      const sp = bubs[i];
      if (time < 2.2) {
        const p = (time * 1.35 + i / bubs.length) % 1;
        const bx = time < 1.25 ? 6.5 + Math.sin(i * 2.7) * 0.52 : 4.2 + Math.sin(i * 3.1) * 0.42;
        _v.set(bx, -0.10 + p * 2.0, LADDER_Z - 0.6 + (i % 7) * 0.20).applyMatrix4(mw);
        sp.position.copy(_v); sp.visible = true; sp.scale.setScalar(0.22 + (1 - p) * 0.34);
      } else sp.visible = false;
    }

    if (time >= DUR && !transitioned) { transitioned = true; onCallout?.(''); return true; }
    return false;
  }

  function cleanup() {
    active = false; transitioned = false; time = 0; beatIdx = 0; lastClang = -1; didHatch = false; didVault = false;
    try { if (armL) { camera.remove(armL.root); armL.dispose(); } } catch { /* ignore */ } armL = null;
    try { if (armR) { camera.remove(armR.root); armR.dispose(); } } catch { /* ignore */ } armR = null;
    if (crewRig && ship?.parts?.root) ship.parts.root.remove(crewRig.root);
    try { crewRig?.dispose(); } catch { /* ignore */ } crewRig = null;
    if (podRig && ship?.parts?.root) ship.parts.root.remove(podRig.root);
    try { podRig?.dispose(); } catch { /* ignore */ } podRig = null;
    if (ladderGroup && ship?.parts?.root) ship.parts.root.remove(ladderGroup); ladderGroup = null;
    for (const sp of bubs) scene.remove(sp); bubs.length = 0;
    if (softTex) { releaseSoftParticleTex(); softTex = null; } bubMat = null;
    for (const d of disposables) { try { d.dispose(); } catch { /* ignore */ } } disposables.length = 0;
    if (ship) { camera.near = savedNear || 0.5; camera.fov = 52; camera.updateProjectionMatrix(); }
    ship = null;
  }

  return { start, update, cleanup, isActive: () => active, dispose: () => { cleanup(); } };
}
