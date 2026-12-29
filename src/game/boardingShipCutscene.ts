import * as THREE from 'three';
import { createFpsArmRig, type FpsArmRig } from '../models/fpsArmRig.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createDiverRig, updateDiverAnim, releaseDiverSharedAssets, type DiverRig } from '../models/diverModel.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const BEAT1_END = 1.10, BEAT2_END = 2.00, BEAT3_END = 3.60, DURATION = 4.00;
const RUNG_COUNT = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, BUBBLE_COUNT = 24;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _handL = new THREE.Vector3(), _handR = new THREE.Vector3(), _gripOff = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 4-Beat Visible Warship Boarding Cutscene (~4.0s, SKIP-safe & idempotent):
 * 1) 0.00-1.10s: Exterior pod-open shot; canopy hinges up, feathered bubbles burst, diver exits seat.
 * 2) 1.10-2.00s: Approach swim with alternating fpsArmRig SWIM_OPEN strokes; left hand grabs rung[0].
 * 3) 2.00-3.60s: Camera 0.68m back pitched slightly down; both hands visibly lock exact 3D rungWorld[0..5].
 * 4) 3.60-4.00s: Top rail vault & immediate zero-pause handoff to Deck Hijack.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void,
  onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void,
) {
  let active = false, transitioned = false, time = 0, ship: any = null, beatIdx = 0;
  let lastClangIdx = -1, didHatch = false, didVault = false, savedNear = 0.5;
  let ladderGroup: THREE.Group | null = null, podRig: EscapeCapsuleModel | null = null;
  let diverRig: DiverRig | null = null, armL: FpsArmRig | null = null, armR: FpsArmRig | null = null;
  let bubbleSprites: THREE.Sprite[] = [], bubbleMat: THREE.SpriteMaterial | null = null, softTex: THREE.CanvasTexture | null = null;
  const disposables: Array<{ dispose: () => void }> = [];
  const rungLocal = Array.from({ length: RUNG_COUNT }, (_, i) => new THREE.Vector3(0, RUNG_Y0 + i * RUNG_STEP, 0.04));
  const rungWorld = Array.from({ length: RUNG_COUNT }, () => new THREE.Vector3());

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x566575, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.68, 6); rungGeo.rotateZ(Math.PI * 0.5);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 6);

    ladderGroup = new THREE.Group(); ladderGroup.name = 'boarding_cutscene_ladder';
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.35, 1.95, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.35, 1.95, 0);
    ladderGroup.add(rL, rR);
    for (let i = 0; i < RUNG_COUNT; i++) {
      const rung = new THREE.Mesh(rungGeo, steelMat);
      rung.position.copy(rungLocal[i]); ladderGroup.add(rung);
    }
    ladderGroup.position.set(LADDER_X, 0.0, LADDER_Z); ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    // Parked Escape Pod beside hull ladder with canopy hatch facing UP (+Y)
    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.75, -0.10, LADDER_Z);
    podRig.root.rotation.set(Math.PI * 0.5, Math.PI, 0);
    podRig.setStatus('armed'); podRig.setDoorOpen(0);
    ship.parts.root.add(podRig.root);

    // Suited character visibly pushing out of open pod seat in Beat 1
    diverRig = createDiverRig(0.95);
    diverRig.root.position.set(6.65, 0.05, LADDER_Z);
    diverRig.root.rotation.set(-0.25, -Math.PI * 0.5, 0);
    ship.parts.root.add(diverRig.root);

    // Shared sculpted realistic first-person arms attached to camera
    armL = createFpsArmRig(-1); armR = createFpsArmRig(1);
    armL.root.visible = false; armR.root.visible = false;
    camera.add(armL.root, armR.root);

    softTex = acquireSoftParticleTex();
    bubbleMat = new THREE.SpriteMaterial({ map: softTex, color: 0xdff6ff, transparent: true, opacity: 0.45, depthWrite: false });
    bubbleSprites = [];
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const sp = new THREE.Sprite(bubbleMat);
      sp.scale.set(0.36, 0.36, 1); sp.frustumCulled = false; sp.visible = false;
      scene.add(sp); bubbleSprites.push(sp);
    }
    disposables.push(steelMat, railMat, rungGeo, railGeo, bubbleMat);
  }

  function hideRadome(targetShip: any) {
    targetShip?.parts?.root?.traverse((o: any) => { if (o.name === 'Radome_Sphere') o.visible = false; });
    targetShip?.parts?.stern?.traverse((o: any) => {
      if (o.isMesh && o.geometry?.type === 'SphereGeometry' && Math.abs(o.position.z - 11.2) < 2.0) o.visible = false;
    });
  }

  function start(targetShip: any) {
    cleanup();
    active = true; transitioned = false; time = 0; ship = targetShip; beatIdx = 1;
    lastClangIdx = -1; didHatch = false; didVault = false;
    hideRadome(ship);
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.05; camera.fov = 60; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 5.8, ship.z + 17.5, 4.2, 0.68);
    onCallout?.('Canopy open — exiting pod!');
  }

  function lockHand(arm: FpsArmRig, worldPt: THREE.Vector3, pitchX: number, yawY = 0) {
    _gripOff.copy(worldPt); camera.worldToLocal(_gripOff);
    arm.root.position.copy(_gripOff); arm.root.rotation.set(pitchX, yawY, 0);
  }

  function update(dt: number): boolean {
    if (!active || !ship || transitioned) return false;
    time += Math.min(0.05, Math.max(0.001, dt));
    ship.parts.root.updateMatrixWorld(true);
    const mw = ship.parts.root.matrixWorld;
    if (ladderGroup) {
      for (let i = 0; i < RUNG_COUNT; i++) rungWorld[i].copy(rungLocal[i]).applyMatrix4(ladderGroup.matrixWorld);
    }

    if (time < BEAT1_END) {
      // Beat 1: Exterior shot ~3.1m side/behind pod; canopy hinges upward, diver pushes out
      const u = THREE.MathUtils.smoothstep(time / BEAT1_END, 0, 1);
      if (!didHatch && time > 0.12) { didHatch = true; onSound?.('hatch'); onSound?.('softBubble', true); }
      if (podRig) podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.10, 0.62));
      if (diverRig) {
        const exitU = THREE.MathUtils.smoothstep(time, 0.34, 1.08);
        diverRig.root.visible = true;
        diverRig.root.position.set(THREE.MathUtils.lerp(6.55, 5.15, exitU), 0.08 + Math.sin(exitU * Math.PI) * 0.38, LADDER_Z);
        diverRig.root.rotation.set(-0.22 - exitU * 0.12, -Math.PI * 0.5, 0);
        updateDiverAnim(diverRig, 0.85, time, 0);
      }
      _pos.set(THREE.MathUtils.lerp(9.1, 8.2, u), THREE.MathUtils.lerp(1.72, 1.38, u), LADDER_Z + THREE.MathUtils.lerp(3.0, 2.35, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(6.1, 5.2, u), 0.32, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) { armL.root.visible = false; armR.root.visible = false; }
    } else if (time < BEAT2_END) {
      // Beat 2: Approach swim with alternating SWIM_OPEN strokes; left hand grabs rung[0]
      if (beatIdx < 2) { beatIdx = 2; onCallout?.('Grabbing hull ladder!'); }
      if (diverRig) diverRig.root.visible = false;
      const u = (time - BEAT1_END) / (BEAT2_END - BEAT1_END), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      const bob = Math.sin(u * Math.PI * 3.0) * 0.045 * (1 - u * 0.5);
      _pos.set(THREE.MathUtils.lerp(5.55, 4.74, ease), THREE.MathUtils.lerp(0.45, 0.96, ease) + bob, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X - 0.14, THREE.MathUtils.lerp(0.42, 0.72, ease), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const grabU = THREE.MathUtils.smoothstep(u, 0.55, 1.0);
        const sL = Math.sin(u * Math.PI * 4.0), sR = -sL;
        armL.setPose(grabU > 0.65 ? 'GRIP_RUNG' : 'SWIM_OPEN', grabU > 0.65 ? 0.94 : undefined);
        armR.setPose('SWIM_OPEN');
        // Left hand finishes reaching & locking onto rungWorld[0]
        _handL.set(rungWorld[0].x, rungWorld[0].y, rungWorld[0].z - 0.16);
        _v.set(-0.20, -0.20 + sL * 0.04, -0.34 - Math.max(0, sL) * 0.08).applyMatrix4(camera.matrixWorld).lerp(_handL, grabU);
        lockHand(armL, _v, THREE.MathUtils.lerp(0.28, 0.72, grabU), -0.08);
        armR.root.position.set(0.20, -0.20 + sR * 0.04, -0.34 - Math.max(0, sR) * 0.08);
        armR.root.rotation.set(0.26, 0.12, 0.08);
        if (u > 0.88 && lastClangIdx < 0) { lastClangIdx = 0; onSound?.('ladderClang'); }
      }
    } else if (time < BEAT3_END) {
      // Beat 3: Camera 0.68m back pitched slightly down (-10°..-18°); BOTH hands visibly lock rungWorld[0..5]
      if (beatIdx < 3) { beatIdx = 3; onCallout?.('Climbing aboard!'); }
      const u = THREE.MathUtils.clamp((time - BEAT2_END) / (BEAT3_END - BEAT2_END), 0, 1);
      const stepFloat = u * (RUNG_COUNT - 1), baseIdx = Math.min(RUNG_COUNT - 2, Math.floor(stepFloat));
      const frac = stepFloat - baseIdx, moveRight = baseIdx % 2 === 0, nextIdx = Math.min(RUNG_COUNT - 1, baseIdx + 1);
      if (frac > 0.82 && nextIdx > lastClangIdx) {
        lastClangIdx = nextIdx; onSound?.('ladderClang');
        if (nextIdx === 2) onSound?.('waterDrip');
      }
      const camY = THREE.MathUtils.lerp(rungLocal[0].y + 0.50, rungLocal[RUNG_COUNT - 1].y + 0.54, u);
      _pos.set(4.68 - u * 0.08, camY + Math.sin(stepFloat * Math.PI) * 0.025, LADDER_Z).applyMatrix4(mw);
      // Slight downward/forward pitch keeps rungs & both gloved hands in center-lower viewport
      _look.set(LADDER_X - 0.12, camY - 0.18, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        armL.root.visible = true; armR.root.visible = true;
        const arc = Math.sin(frac * Math.PI) * 0.075, reachU = THREE.MathUtils.smoothstep(frac, 0.08, 0.84);
        const gripCurl = reachU > 0.82 ? 0.94 : 0.42;
        const hold = rungWorld[baseIdx], next = rungWorld[nextIdx];
        if (moveRight) {
          armL.setPose('GRIP_RUNG'); armR.setPose('GRIP_RUNG', gripCurl);
          _handL.set(hold.x, hold.y, hold.z - 0.16); lockHand(armL, _handL, 0.56, -0.06);
          _handR.set(THREE.MathUtils.lerp(hold.x, next.x, reachU) + arc, THREE.MathUtils.lerp(hold.y, next.y, reachU), next.z + 0.16);
          lockHand(armR, _handR, 0.60, 0.06);
        } else {
          armR.setPose('GRIP_RUNG'); armL.setPose('GRIP_RUNG', gripCurl);
          _handR.set(hold.x, hold.y, hold.z + 0.16); lockHand(armR, _handR, 0.56, 0.06);
          _handL.set(THREE.MathUtils.lerp(hold.x, next.x, reachU) + arc, THREE.MathUtils.lerp(hold.y, next.y, reachU), next.z - 0.16);
          lockHand(armL, _handL, 0.60, -0.06);
        }
      }
    } else {
      // Beat 4: Quick top rail vault & zero-pause instant handoff to Deck Hijack
      if (!didVault) { didVault = true; onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      const u = THREE.MathUtils.smoothstep((time - BEAT3_END) / (DURATION - BEAT3_END), 0, 1);
      _pos.set(THREE.MathUtils.lerp(4.60, 0.0, u), THREE.MathUtils.lerp(rungLocal[RUNG_COUNT - 1].y + 0.54, 5.13, u) + Math.sin(u * Math.PI) * 0.28, THREE.MathUtils.lerp(LADDER_Z, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.2, 0.0, u), THREE.MathUtils.lerp(4.85, 5.05, u), THREE.MathUtils.lerp(16.0, 2.0, u)).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (armL && armR) {
        const show = u < 0.60; armL.root.visible = show; armR.root.visible = show;
        if (show) {
          const top = rungWorld[RUNG_COUNT - 1];
          armL.setPose('GRIP_RUNG'); armR.setPose('GRIP_RUNG');
          _handL.set(top.x, top.y + 0.06, top.z - 0.18); lockHand(armL, _handL, 0.48, -0.08);
          _handR.set(top.x, top.y + 0.06, top.z + 0.18); lockHand(armR, _handR, 0.48, 0.08);
        }
      }
    }

    for (let i = 0; i < bubbleSprites.length; i++) {
      const sp = bubbleSprites[i];
      if (time < 2.2) {
        const p = (time * 1.35 + i / bubbleSprites.length) % 1;
        const bx = time < 1.25 ? 6.4 + Math.sin(i * 2.7) * 0.55 : 4.2 + Math.sin(i * 3.1) * 0.45;
        _v.set(bx, -0.15 + p * 2.0, LADDER_Z - 0.65 + (i % 7) * 0.22).applyMatrix4(mw);
        sp.position.copy(_v); sp.visible = true;
        const sc = 0.24 + (1 - p) * 0.38; sp.scale.set(sc, sc, 1);
      } else sp.visible = false;
    }

    if (time >= DURATION && !transitioned) { transitioned = true; return true; }
    return false;
  }

  function cleanup() {
    active = false; transitioned = false; time = 0; beatIdx = 0; lastClangIdx = -1; didHatch = false; didVault = false;
    try { if (armL) { camera.remove(armL.root); armL.dispose(); } } catch { /* ignore */ } armL = null;
    try { if (armR) { camera.remove(armR.root); armR.dispose(); } } catch { /* ignore */ } armR = null;
    if (diverRig && ship?.parts?.root) ship.parts.root.remove(diverRig.root);
    if (diverRig) { releaseDiverSharedAssets(); diverRig = null; }
    if (podRig && ship?.parts?.root) ship.parts.root.remove(podRig.root);
    try { podRig?.dispose(); } catch { /* ignore */ } podRig = null;
    if (ladderGroup && ship?.parts?.root) ship.parts.root.remove(ladderGroup); ladderGroup = null;
    for (const sp of bubbleSprites) scene.remove(sp); bubbleSprites.length = 0;
    if (softTex) { releaseSoftParticleTex(); softTex = null; } bubbleMat = null;
    for (const d of disposables) { try { d.dispose(); } catch { /* ignore */ } } disposables.length = 0;
    if (ship) { camera.near = savedNear || 0.5; camera.fov = 52; camera.updateProjectionMatrix(); }
    ship = null;
  }

  return { start, update, cleanup, isActive: () => active, dispose: () => { cleanup(); } };
}
