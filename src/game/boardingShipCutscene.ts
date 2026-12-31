import * as THREE from 'three';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const B1 = 1.6, B2 = 3.0, B3 = 5.2, DUR = 6.0;
const RUNGS = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, BUB_N = 28;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 6.0s 4-Beat Warship Boarding Cutscene (100% grounded 3rd-person — ZERO detached floating limbs!):
 * 1) 0.0-1.6s: Intact upright pod canopy opens -> navy sailor (equipped skinned rifle slung on back) exits upward.
 * 2) 1.6-3.0s: 3rd-person side/over-shoulder shot showing 3 fluid swim strokes through bubbles to ladder base.
 * 3) 3.0-5.2s: 3rd-person trailing camera climbing rung-by-rung with alternating hands & feet (~0.38s clanks).
 * 4) 5.2-6.0s: Sailor vaults over deck rail swinging equipped carbine forward -> zero-pause Deck Hijack handoff.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void, onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void,
) {
  let active = false, transitioned = false, time = 0, ship: any = null;
  let lastClang = -1, didHatch = false, didVault = false, didVoice1 = false, didVoice3 = false, savedNear = 0.5;
  let ladderGroup: THREE.Group | null = null, podRig: EscapeCapsuleModel | null = null;
  let crewRig: SoldierRig | null = null, slungCarbine: ThirdPersonCarbine | null = null;
  let bubs: THREE.Sprite[] = [], bubMat: THREE.SpriteMaterial | null = null, softTex: THREE.CanvasTexture | null = null;
  const disposables: Array<{ dispose: () => void }> = [];
  const crewAnim: SoldierAnimState = { crouchBlend: 0.1, moveSpeed: 2.2, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: 0 };

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x566575, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8); rungGeo.rotateZ(Math.PI * 0.5);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 8);
    ladderGroup = new THREE.Group(); ladderGroup.name = 'boarding_cutscene_ladder';
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.35, 1.95, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.35, 1.95, 0);
    ladderGroup.add(rL, rR);
    for (let i = 0; i < RUNGS; i++) {
      const rung = new THREE.Mesh(rungGeo, steelMat); rung.position.set(0, RUNG_Y0 + i * RUNG_STEP, 0.04); ladderGroup.add(rung);
    }
    ladderGroup.position.set(LADDER_X, 0.0, LADDER_Z); ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.85, -0.32, LADDER_Z); podRig.root.rotation.set(0.06, -Math.PI * 0.5, 0.04);
    podRig.setStatus('armed'); podRig.setDoorOpen(0); ship.parts.root.add(podRig.root);

    // Full connected allied navy soldier carrying equipped gunSkins.ts carbine (NO scuba tank/flippers)
    crewRig = createSoldierRig('allied');
    crewRig.weaponGroup.visible = false;
    slungCarbine = createThirdPersonCarbine(0.95);
    applySkinToThirdPersonCarbine(slungCarbine.root, getEquippedSkinId());
    slungCarbine.root.position.set(0.05, 0.30, -0.18);
    slungCarbine.root.rotation.set(0.24, Math.PI * 0.5, -0.68);
    crewRig.torso.add(slungCarbine.root);
    crewRig.root.position.set(6.85, 0.42, LADDER_Z); crewRig.root.rotation.set(0.0, -Math.PI * 0.5, 0);
    crewRig.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    ship.parts.root.add(crewRig.root);

    softTex = acquireSoftParticleTex();
    bubMat = new THREE.SpriteMaterial({ map: softTex, color: 0xdff6ff, transparent: true, opacity: 0.48, depthWrite: false });
    bubs = [];
    for (let i = 0; i < BUB_N; i++) {
      const sp = new THREE.Sprite(bubMat); sp.scale.set(0.32, 0.32, 1); sp.frustumCulled = false; sp.visible = false; scene.add(sp); bubs.push(sp);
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
    cleanup(); active = true; transitioned = false; time = 0; ship = targetShip;
    lastClang = -1; didHatch = false; didVault = false; didVoice1 = false; didVoice3 = false; hideRadome(ship);
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.08; camera.fov = 54; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 6.2, ship.z + 17.5, 4.2, 0.65);
  }

  function poseSwim(rig: SoldierRig, t: number) {
    const sw = Math.sin(t * 7.2);
    rig.hips.position.y = 0.85; rig.torso.rotation.set(0.95, sw * 0.14, 0); rig.head.rotation.set(-0.55, 0, 0);
    rig.leftArm.rotation.set(-2.1 + sw * 0.85, 0, -0.35); rig.leftForearm.rotation.x = -0.35 - Math.max(0, -sw) * 0.5;
    rig.rightArm.rotation.set(-2.1 - sw * 0.85, 0, 0.35); rig.rightForearm.rotation.x = -0.35 - Math.max(0, sw) * 0.5;
    rig.leftThigh.rotation.set(sw * 0.45, 0, 0); rig.leftShin.rotation.x = 0.25 + Math.max(0, sw) * 0.35;
    rig.rightThigh.rotation.set(-sw * 0.45, 0, 0); rig.rightShin.rotation.x = 0.25 + Math.max(0, -sw) * 0.35;
  }

  function poseClimb(rig: SoldierRig, stepF: number) {
    const alt = Math.sin(stepF * Math.PI);
    rig.hips.position.y = 0.88; rig.torso.rotation.set(0.14, 0, 0); rig.head.rotation.set(-0.22, 0, 0);
    rig.leftArm.rotation.set(-2.25 + alt * 0.65, 0, -0.22); rig.leftForearm.rotation.x = -0.68 - Math.max(0, alt) * 0.28;
    rig.rightArm.rotation.set(-2.25 - alt * 0.65, 0, 0.22); rig.rightForearm.rotation.x = -0.68 - Math.max(0, -alt) * 0.28;
    rig.leftThigh.rotation.set(-0.62 - alt * 0.42, 0, 0); rig.leftShin.rotation.x = 0.82 + Math.max(0, alt) * 0.36;
    rig.rightThigh.rotation.set(-0.62 + alt * 0.42, 0, 0); rig.rightShin.rotation.x = 0.82 + Math.max(0, -alt) * 0.36;
  }

  function update(dt: number): boolean {
    if (!active || !ship || transitioned) return false;
    time += Math.min(0.05, Math.max(0.001, dt));
    ship.parts.root.updateMatrixWorld(true);
    const mw = ship.parts.root.matrixWorld;

    if (time < B1) {
      const u = THREE.MathUtils.smoothstep(time / B1, 0, 1);
      if (!didHatch && time > 0.14) { didHatch = true; onSound?.('hatch'); onSound?.('softBubble', true); }
      if (!didVoice1 && time > 0.22) { didVoice1 = true; onSound?.('voice', { speaker: 'Captain', text: 'Hatch open — swimming to the ladder!', dur: 2.1 }); }
      if (podRig) podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.08, 0.60));
      if (crewRig) {
        const upU = THREE.MathUtils.smoothstep(time, 0.40, 1.05), hopU = THREE.MathUtils.smoothstep(time, 1.0, 1.56);
        crewRig.root.visible = true;
        crewRig.root.position.set(THREE.MathUtils.lerp(6.85, 5.95, hopU), hopU > 0 ? THREE.MathUtils.lerp(1.55, 0.15, hopU) + Math.sin(hopU * Math.PI) * 0.28 : THREE.MathUtils.lerp(0.32, 1.55, upU), LADDER_Z);
        crewRig.root.rotation.set(-hopU * 0.35, -Math.PI * 0.5, 0);
        crewAnim.crouchBlend = Math.max(0, 0.3 - upU * 0.25); crewAnim.moveSpeed = 2.6; updateSoldierAnim(crewRig, crewAnim, dt, time * 1.4);
      }
      _pos.set(THREE.MathUtils.lerp(9.8, 8.6, u), THREE.MathUtils.lerp(2.35, 1.85, u), LADDER_Z + THREE.MathUtils.lerp(3.4, 2.9, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(6.7, 6.0, u), 1.05, LADDER_Z).applyMatrix4(mw);
    } else if (time < B2) {
      const u = (time - B1) / (B2 - B1), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      if (crewRig) {
        crewRig.root.visible = true;
        crewRig.root.position.set(THREE.MathUtils.lerp(5.95, 4.38, ease), THREE.MathUtils.lerp(0.18, 0.35, ease) + Math.sin(u * Math.PI * 6) * 0.05, LADDER_Z);
        crewRig.root.rotation.set(0.15, -Math.PI * 0.5, 0);
        poseSwim(crewRig, time);
      }
      if (u > 0.85 && lastClang < 0) { lastClang = 0; onSound?.('ladderClang'); onSound?.('spray'); }
      _pos.set(THREE.MathUtils.lerp(7.6, 6.4, ease), THREE.MathUtils.lerp(1.45, 1.35, ease), LADDER_Z + THREE.MathUtils.lerp(3.2, 2.75, ease)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(5.4, 4.3, ease), 0.55, LADDER_Z).applyMatrix4(mw);
    } else if (time < B3) {
      if (!didVoice3 && time > B2 + 0.1) { didVoice3 = true; onSound?.('voice', { speaker: 'Driver', text: 'Going up — stay sharp!', dur: 1.9 }); }
      const u = THREE.MathUtils.clamp((time - B2) / (B3 - B2), 0, 1);
      const stepF = u * (RUNGS - 1), rungIdx = Math.floor(stepF);
      if (rungIdx > lastClang && rungIdx < RUNGS) { lastClang = rungIdx; onSound?.('ladderClang'); if (rungIdx === 2) onSound?.('waterDrip'); }
      const climbY = THREE.MathUtils.lerp(RUNG_Y0 - 0.15, RUNG_Y0 + (RUNGS - 1) * RUNG_STEP - 0.45, u);
      if (crewRig) {
        crewRig.root.visible = true;
        crewRig.root.position.set(4.32, climbY, LADDER_Z); crewRig.root.rotation.set(0, -Math.PI * 0.5, 0);
        poseClimb(crewRig, stepF);
      }
      // Clean trailing 3rd-person camera behind/below the sailor climbing every rung
      _pos.set(THREE.MathUtils.lerp(6.9, 6.4, u), Math.max(0.95, climbY + 0.55), LADDER_Z + 1.85).applyMatrix4(mw);
      _look.set(4.15, climbY + 1.15, LADDER_Z).applyMatrix4(mw);
    } else {
      const u = THREE.MathUtils.smoothstep((time - B3) / (DUR - B3), 0, 1);
      if (!didVault) {
        didVault = true; onCallout?.(''); onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack');
        if (crewRig && slungCarbine) { crewRig.torso.remove(slungCarbine.root); slungCarbine.root.position.set(0.20, 1.05, 0.28); slungCarbine.root.rotation.set(0, 0, 0); crewRig.root.add(slungCarbine.root); }
      }
      if (crewRig) {
        crewRig.root.position.set(THREE.MathUtils.lerp(4.18, 2.2, u), THREE.MathUtils.lerp(3.1, 3.48, u) + Math.sin(u * Math.PI) * 0.55, THREE.MathUtils.lerp(LADDER_Z, 18.0, u));
        crewRig.root.rotation.set(0, THREE.MathUtils.lerp(-Math.PI * 0.5, Math.PI, u), 0);
        crewAnim.crouchBlend = 0.22; crewAnim.moveSpeed = 3.2; updateSoldierAnim(crewRig, crewAnim, dt, time * 1.4);
      }
      _pos.set(THREE.MathUtils.lerp(5.8, 0.0, u), THREE.MathUtils.lerp(4.2, 5.13, u), THREE.MathUtils.lerp(LADDER_Z + 1.6, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.4, 0.0, u), THREE.MathUtils.lerp(4.1, 5.05, u), THREE.MathUtils.lerp(16.2, 2.0, u)).applyMatrix4(mw);
    }
    camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);

    for (let i = 0; i < bubs.length; i++) {
      const sp = bubs[i];
      if (time < 3.4) {
        const p = (time * 1.25 + i / bubs.length) % 1;
        const bx = time < B1 ? 6.5 + Math.sin(i * 2.7) * 0.52 : 4.4 + Math.sin(i * 3.1) * 0.55;
        _v.set(bx, -0.10 + p * 2.0, LADDER_Z - 0.6 + (i % 7) * 0.20).applyMatrix4(mw);
        sp.position.copy(_v); sp.visible = true; sp.scale.setScalar(0.22 + (1 - p) * 0.34);
      } else sp.visible = false;
    }

    if (time >= DUR && !transitioned) { transitioned = true; onCallout?.(''); onSound?.('stopAllCutscene'); return true; }
    return false;
  }

  function cleanup() {
    active = false; transitioned = false; time = 0; lastClang = -1; didHatch = false; didVault = false; didVoice1 = false; didVoice3 = false;
    if (slungCarbine) { if (slungCarbine.root.parent) slungCarbine.root.parent.remove(slungCarbine.root); slungCarbine.dispose(); slungCarbine = null; }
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
