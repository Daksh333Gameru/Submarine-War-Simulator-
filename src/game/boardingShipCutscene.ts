import * as THREE from 'three';
import { createFpsArmRig, type FpsArmRig } from '../models/fpsArmRig.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const B1 = 1.10, B2 = 1.98, B3 = 3.05, DUR = 3.18;
const RUNGS = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, BUB_N = 24;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _hL = new THREE.Vector3(), _hR = new THREE.Vector3(), _off = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 4-Beat Warship Boarding Cutscene (~3.45s, SKIP-safe, idempotent):
 * 1) Intact upright pod opens top glass canopy -> crewmate exits UPWARD out of dome (never sideways).
 * 2) Alternating swim strokes with both arms clearly visible -> grips rung[0].
 * 3) Camera 0.90m back; BOTH bent hands lock symmetrically OVER rungs[0..5].
 * 4) Snappy 0.2s vault clears callout immediately -> zero-pause handoff into Deck Hijack.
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

    // Intact upright Escape Pod hovering beside waterline
    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.85, -0.32, LADDER_Z);
    podRig.root.rotation.set(0.06, -Math.PI * 0.5, 0.04);
    podRig.setStatus('armed'); podRig.setDoorOpen(0);
    ship.parts.root.add(podRig.root);

    // Tactical navy crewmate (soldierModel allied rig — properly seated ballistic helmet)
    crewRig = createSoldierRig('allied');
    crewRig.weaponGroup.visible = false;
    crewRig.root.position.set(6.85, 0.42, LADDER_Z);
    crewRig.root.rotation.set(0.0, -Math.PI * 0.5, 0);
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
    savedNear = camera.near; camera.near = 0.04; camera.fov = 62; camera.updateProjectionMatrix();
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
      // Beat 1: Upright pod canopy hinges wide open FIRST, crewmate climbs UPWARD out of the top dome
      const u = THREE.MathUtils.smoothstep(time / B1, 0, 1);
      if (!didHatch && time > 0.10) { didHatch = true; onSound?.('hatch'); onSound?.('softBubble', true); }
      if (podRig) podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.05, 0.44));
      if (crewRig) {
        const upU = THREE.MathUtils.smoothstep(time, 0.28, 0.72);
        const hopU = THREE.MathUtils.smoothstep(time, 0.68, 1.08);
        crewRig.root.visible = true;
        const cx = THREE.MathUtils.lerp(6.85, 5.42, hopU);
        const cy = hopU > 0 ? THREE.MathUtils.lerp(1.55, 0.18, hopU) + Math.sin(hopU * Math.PI) * 0.26 : THREE.MathUtils.lerp(0.32, 1.55, upU);
        crewRig.root.position.set(cx, cy, LADDER_Z);
        crewRig.root.rotation.set(-hopU * 0.35, -Math.PI * 0.5, 0);
        crewAnim.crouchBlend = Math.max(0, 0.35 - upU * 0.25); crewAnim.moveSpeed = 3.0; updateSoldierAnim(crewRig, crewAnim, dt, time * 1.4);
      }
      _pos.set(THREE.MathUtils.lerp(9.4, 8.5, u), THREE.MathUtils.lerp(2.15, 1.65, u), LADDER_Z + THREE.MathUtils.lerp(3.15, 2.45, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(6.6, 5.6, u), 1.05, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) { armL.root.visible = false; armR.root.visible = false; }
    } else if (time < B2) {
      // Beat 2: Both arms clearly visible alternating swim pulls -> grab rung[0]
      if (beatIdx < 2) { beatIdx = 2; onCallout?.('Grabbing hull ladder!'); }
      if (crewRig) crewRig.root.visible = false;
      const u = (time - B1) / (B2 - B1), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      const sw = u * Math.PI * 2.0, bob = Math.sin(sw * 1.5) * 0.036 * (1 - u * 0.55);
      _pos.set(THREE.MathUtils.lerp(5.62, 4.86, ease), THREE.MathUtils.lerp(0.54, 0.98, ease) + bob, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X - 0.12, THREE.MathUtils.lerp(0.48, 0.74, ease), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.rotation.z += Math.sin(sw) * 0.025 * (1 - u); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const pL = Math.sin(sw), pR = Math.sin(sw + Math.PI);
        armL.setPose(u > 0.65 ? 'GRIP_RUNG' : 'SWIM_OPEN', u > 0.65 ? 0.94 : 0.16);
        armR.setPose(u > 0.80 ? 'GRIP_RUNG' : 'SWIM_OPEN', u > 0.80 ? 0.94 : 0.16);
        armL.root.position.set(-0.20, -0.15 + pL * 0.045, -0.36 - Math.max(0, pL) * 0.10);
        armL.root.rotation.set(0.18, -0.12, 0.08 * pL); armL.setElbow(0.76 - pL * 0.18, -0.32, 0);
        armR.root.position.set(0.20, -0.15 + pR * 0.045, -0.36 - Math.max(0, pR) * 0.10);
        armR.root.rotation.set(0.18, 0.12, -0.08 * pR); armR.setElbow(0.76 - pR * 0.18, 0.32, 0);
        if (u > 0.86 && lastClang < 0) { lastClang = 0; onSound?.('ladderClang'); }
      }
    } else if (time < B3) {
      // Beat 3: Camera 0.90m back; BOTH alternating bent palms wrap cleanly OVER exact rungs[0..5]
      if (beatIdx < 3) { beatIdx = 3; onCallout?.('Climbing aboard!'); }
      const u = THREE.MathUtils.clamp((time - B2) / (B3 - B2), 0, 1);
      const stepF = u * (RUNGS - 1), base = Math.min(RUNGS - 2, Math.floor(stepF));
      const frac = stepF - base, moveR = base % 2 === 0, next = Math.min(RUNGS - 1, base + 1);
      if (frac > 0.82 && next > lastClang) { lastClang = next; onSound?.('ladderClang'); if (next === 2) onSound?.('waterDrip'); }
      const camY = THREE.MathUtils.lerp(rungLocal[0].y + 0.30, rungLocal[RUNGS - 1].y + 0.30, u);
      _pos.set(4.86 - u * 0.04, camY + Math.sin(stepF * Math.PI) * 0.02, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X, camY - 0.22, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const arc = Math.sin(frac * Math.PI) * 0.065, rU = THREE.MathUtils.smoothstep(frac, 0.08, 0.84);
        const hold = rungWorld[base], nxt = rungWorld[next], gCurl = rU > 0.82 ? 0.94 : 0.42;
        if (moveR) {
          armL.setPose('GRIP_RUNG'); armR.setPose('GRIP_RUNG', gCurl);
          _hL.set(hold.x + 0.03, hold.y + 0.015, hold.z + 0.20); lockHand(armL, _hL, 0.28, -0.06, 0.78, -0.34);
          _hR.set(THREE.MathUtils.lerp(hold.x, nxt.x, rU) + arc + 0.03, THREE.MathUtils.lerp(hold.y, nxt.y, rU) + 0.015, nxt.z - 0.20); lockHand(armR, _hR, 0.26, 0.06, 0.74, 0.34);
        } else {
          armR.setPose('GRIP_RUNG'); armL.setPose('GRIP_RUNG', gCurl);
          _hR.set(hold.x + 0.03, hold.y + 0.015, hold.z - 0.20); lockHand(armR, _hR, 0.28, 0.06, 0.78, 0.34);
          _hL.set(THREE.MathUtils.lerp(hold.x, nxt.x, rU) + arc + 0.03, THREE.MathUtils.lerp(hold.y, nxt.y, rU) + 0.015, nxt.z + 0.20); lockHand(armL, _hL, 0.26, -0.06, 0.74, -0.34);
        }
      }
    } else {
      // Beat 4: Snappy 0.2s vault clears callout immediately -> zero-pause handoff into Deck Hijack
      if (!didVault) { didVault = true; onCallout?.(''); onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      const u = THREE.MathUtils.smoothstep((time - B3) / (DUR - B3), 0, 1);
      _pos.set(THREE.MathUtils.lerp(4.82, 0.0, u), THREE.MathUtils.lerp(rungLocal[RUNGS - 1].y + 0.30, 5.13, u), THREE.MathUtils.lerp(LADDER_Z, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.2, 0.0, u), THREE.MathUtils.lerp(4.65, 5.05, u), THREE.MathUtils.lerp(16.0, 2.0, u)).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) { armL.root.visible = false; armR.root.visible = false; }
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
