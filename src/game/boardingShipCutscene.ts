import * as THREE from 'three';
import { createFirstPersonArmsRig } from './playerViewmodel.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const BEAT1_END = 1.0, BEAT2_END = 1.9, CLIMB_END = 3.05, DURATION = 3.5;
const RUNG_COUNT = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, BUBBLE_COUNT = 22;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _handL = new THREE.Vector3(), _handR = new THREE.Vector3(), _gripOff = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 3-Beat First-Person Warship Boarding Cutscene (~3.5s, SKIP-safe & idempotent):
 * 1) 0.00-1.00s: Escape Pod halts beside hull waterline; curved canopy hinges open with feathered bubbles.
 * 2) 1.00-1.90s: Push out of open pod, short swim toward ladder, lock hand onto exact bottom rung[0].
 * 3) 1.90-3.50s: Alternating hands mathematically lock onto exact 3D rungWorld[0..5], then vault over rail.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void,
  onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void,
) {
  let active = false, transitioned = false, time = 0, ship: any = null;
  let lastClangIdx = -1, didHatch = false, didVault = false, savedNear = 0.5;
  let ladderGroup: THREE.Group | null = null, podRig: EscapeCapsuleModel | null = null;
  let handsRig: ReturnType<typeof createFirstPersonArmsRig> | null = null;
  let bubbleSprites: THREE.Sprite[] = [], bubbleMat: THREE.SpriteMaterial | null = null, softTex: THREE.CanvasTexture | null = null;
  const disposables: Array<{ dispose: () => void }> = [];
  const rungLocal = Array.from({ length: RUNG_COUNT }, (_, i) => new THREE.Vector3(0, RUNG_Y0 + i * RUNG_STEP, 0.04));
  const rungWorld = Array.from({ length: RUNG_COUNT }, () => new THREE.Vector3());

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a3745, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.64, 6); rungGeo.rotateZ(Math.PI * 0.5);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 6);

    ladderGroup = new THREE.Group(); ladderGroup.name = 'boarding_cutscene_ladder';
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.34, 1.95, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.34, 1.95, 0);
    ladderGroup.add(rL, rR);
    for (let i = 0; i < RUNG_COUNT; i++) {
      const rung = new THREE.Mesh(rungGeo, steelMat);
      rung.position.copy(rungLocal[i]);
      ladderGroup.add(rung);
    }
    ladderGroup.position.set(LADDER_X, 0.0, LADDER_Z);
    ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    // Docked pressurized Escape Pod beside the boarding ladder waterline
    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.75, -0.35, LADDER_Z + 0.15);
    podRig.root.rotation.set(0, -Math.PI * 0.5, -Math.PI * 0.48);
    podRig.setStatus('armed'); podRig.setDoorOpen(0);
    ship.parts.root.add(podRig.root);

    handsRig = createFirstPersonArmsRig('ladder'); handsRig.root.visible = false;
    camera.add(handsRig.root);

    // Feathered soft bubbles/spray (zero opaque grey polka dots)
    softTex = acquireSoftParticleTex();
    bubbleMat = new THREE.SpriteMaterial({ map: softTex, color: 0xdff6ff, transparent: true, opacity: 0.42, depthWrite: false });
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
    active = true; transitioned = false; time = 0; ship = targetShip;
    lastClangIdx = -1; didHatch = false; didVault = false;
    hideRadome(ship);
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.05; camera.fov = 60; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 5.6, ship.z + 17.2, 4.2, 0.68);
    onCallout?.('Helm: Canopy blown — grab the ladder!');
  }

  function lockHand(hand: THREE.Group, worldPt: THREE.Vector3, pitchX: number) {
    _gripOff.copy(worldPt); camera.worldToLocal(_gripOff);
    hand.position.copy(_gripOff); hand.rotation.set(pitchX, 0, 0);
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
      // Beat 1: Pod halts beside hull waterline & canopy hinges open with bubble burst
      const u = THREE.MathUtils.smoothstep(time / BEAT1_END, 0, 1);
      if (!didHatch && time > 0.14) { didHatch = true; onSound?.('hatch'); onSound?.('softBubble', true); }
      if (podRig) {
        podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.12, 0.72));
        podRig.root.position.set(THREE.MathUtils.lerp(7.6, 6.75, u), -0.35 + Math.sin(time * 2.2) * 0.04, LADDER_Z + 0.15);
      }
      _pos.set(THREE.MathUtils.lerp(7.45, 6.55, u), THREE.MathUtils.lerp(-0.18, 0.12, u), LADDER_Z + 0.15).applyMatrix4(mw);
      _look.set(LADDER_X - 0.1, THREE.MathUtils.lerp(0.55, 1.05, u), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (handsRig) handsRig.root.visible = false;
    } else if (time < BEAT2_END) {
      // Beat 2: Short swim out of open pod to ladder waterline, reach & lock onto bottom rung[0]
      const u = (time - BEAT1_END) / (BEAT2_END - BEAT1_END), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      const bob = Math.sin(u * Math.PI * 3.0) * 0.055 * (1 - u * 0.6);
      _pos.set(THREE.MathUtils.lerp(6.55, 4.72, ease), THREE.MathUtils.lerp(0.12, 0.92, ease) + bob, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X - 0.15, THREE.MathUtils.lerp(1.05, 1.45, ease), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (handsRig) {
        const reach = THREE.MathUtils.smoothstep(u, 0.35, 1.0);
        handsRig.root.visible = reach > 0.02;
        if (handsRig.root.visible) {
          _handR.set(rungWorld[0].x, rungWorld[0].y, rungWorld[0].z + 0.16);
          _v.set(0.26, -0.30, -0.26).applyMatrix4(camera.matrixWorld).lerp(_handR, reach);
          lockHand(handsRig.right, _v, 0.85);
          _handL.set(rungWorld[0].x, rungWorld[0].y, rungWorld[0].z - 0.16);
          _v.set(-0.26, -0.30, -0.26).applyMatrix4(camera.matrixWorld).lerp(_handL, reach * 0.82);
          lockHand(handsRig.left, _v, 0.82);
        }
        if (u > 0.90 && lastClangIdx < 0) { lastClangIdx = 0; onSound?.('ladderClang'); }
      }
    } else if (time < CLIMB_END) {
      // Beat 3a: Exact rung-by-rung climb (0 -> 5), zero skipped rungs, exact world-to-local lock
      const u = THREE.MathUtils.clamp((time - BEAT2_END) / (CLIMB_END - BEAT2_END), 0, 1);
      const stepFloat = u * (RUNG_COUNT - 1), baseIdx = Math.min(RUNG_COUNT - 2, Math.floor(stepFloat));
      const frac = stepFloat - baseIdx, moveLeft = baseIdx % 2 === 0, nextIdx = Math.min(RUNG_COUNT - 1, baseIdx + 1);
      if (frac > 0.82 && nextIdx > lastClangIdx) {
        lastClangIdx = nextIdx; onSound?.('ladderClang');
        if (nextIdx === 2) onSound?.('waterDrip');
      }
      const camY = THREE.MathUtils.lerp(rungLocal[0].y + 0.36, rungLocal[RUNG_COUNT - 1].y + 0.44, u);
      _pos.set(4.56 - u * 0.12, camY + Math.sin(stepFloat * Math.PI) * 0.032, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X - 0.18, camY + 0.38, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (handsRig) {
        handsRig.root.visible = true;
        const arc = Math.sin(frac * Math.PI) * 0.09, reachU = THREE.MathUtils.smoothstep(frac, 0.08, 0.84);
        const hold = rungWorld[baseIdx], next = rungWorld[nextIdx];
        if (moveLeft) {
          _handR.set(hold.x, hold.y, hold.z + 0.16); lockHand(handsRig.right, _handR, 0.92);
          _handL.set(THREE.MathUtils.lerp(hold.x, next.x, reachU) + arc, THREE.MathUtils.lerp(hold.y, next.y, reachU), next.z - 0.16);
          lockHand(handsRig.left, _handL, 0.95);
        } else {
          _handL.set(hold.x, hold.y, hold.z - 0.16); lockHand(handsRig.left, _handL, 0.92);
          _handR.set(THREE.MathUtils.lerp(hold.x, next.x, reachU) + arc, THREE.MathUtils.lerp(hold.y, next.y, reachU), next.z + 0.16);
          lockHand(handsRig.right, _handR, 0.95);
        }
      }
    } else {
      // Beat 3b: Crisp vault over top deck railing onto aft weather deck
      if (!didVault) { didVault = true; onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      const u = THREE.MathUtils.smoothstep((time - CLIMB_END) / (DURATION - CLIMB_END), 0, 1);
      _pos.set(THREE.MathUtils.lerp(4.44, 0.0, u), THREE.MathUtils.lerp(rungLocal[RUNG_COUNT - 1].y + 0.44, 5.13, u) + Math.sin(u * Math.PI) * 0.34, THREE.MathUtils.lerp(LADDER_Z, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.2, 0.0, u), THREE.MathUtils.lerp(5.2, 5.05, u), THREE.MathUtils.lerp(16.0, 2.0, u)).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      if (handsRig) {
        handsRig.root.visible = u < 0.55;
        if (handsRig.root.visible) {
          const top = rungWorld[RUNG_COUNT - 1];
          _handL.set(top.x, top.y + 0.06, top.z - 0.18); lockHand(handsRig.left, _handL, 0.72);
          _handR.set(top.x, top.y + 0.06, top.z + 0.18); lockHand(handsRig.right, _handR, 0.72);
        }
      }
    }

    for (let i = 0; i < bubbleSprites.length; i++) {
      const sp = bubbleSprites[i];
      if (time < 2.2) {
        const p = (time * 1.35 + i / bubbleSprites.length) % 1;
        const bx = time < 1.25 ? 6.2 + Math.sin(i * 2.7) * 0.55 : 4.2 + Math.sin(i * 3.1) * 0.45;
        _v.set(bx, -0.25 + p * 2.1, LADDER_Z - 0.65 + (i % 7) * 0.24).applyMatrix4(mw);
        sp.position.copy(_v); sp.visible = true;
        const sc = 0.24 + (1 - p) * 0.42; sp.scale.set(sc, sc, 1);
      } else sp.visible = false;
    }

    if (time >= DURATION && !transitioned) { transitioned = true; return true; }
    return false;
  }

  function cleanup() {
    active = false; transitioned = false; time = 0; lastClangIdx = -1; didHatch = false; didVault = false;
    try { if (handsRig) { camera.remove(handsRig.root); handsRig.dispose(); } } catch { /* ignore */ } handsRig = null;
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
