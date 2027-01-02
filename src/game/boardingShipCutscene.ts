import * as THREE from 'three';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createFpsCutsceneRig } from '../models/fpsCutsceneRig.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

const B1 = 1.5, B2 = 2.9, B3 = 5.2, DUR = 6.0;
const RUNGS = 6, LADDER_X = 3.95, LADDER_Z = 17.5, RUNG_Y0 = 0.55, RUNG_STEP = 0.62, RAIL_Y = 4.22, BUB_N = 28;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3(), _handL = new THREE.Vector3(), _handR = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * 6.0s 4-Beat Warship Boarding — TRUE 1st-Person POV:
 * 1) 0.0-1.5s: Inside upright POD 01 beside hull ladder; left bent hand pops canopy dome in bubbles.
 * 2) 1.5-2.9s: 1st-person alternating bent-elbow breaststroke swim to ladder base (zero scuba/flippers).
 * 3) 2.9-5.2s: 0.61m back, -14deg pitch, both hands mathematically locked to rungPositions[0..5] (~0.46s clanks).
 * 4) 5.2-6.0s: Top rail vault raising equipped skinned carbine -> ZERO-pause Deck Hijack handoff.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void, onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void,
) {
  const fpsRig = createFpsCutsceneRig();
  let active = false, transitioned = false, time = 0, ship: any = null;
  let lastClang = -1, didHatch = false, didVault = false, didVoice1 = false, didVoice3 = false, savedNear = 0.5, savedFov = 52;
  let ladderGroup: THREE.Group | null = null, podRig: EscapeCapsuleModel | null = null;
  let bubs: THREE.Sprite[] = [], bubMat: THREE.SpriteMaterial | null = null, softTex: THREE.CanvasTexture | null = null;
  const disposables: Array<{ dispose: () => void }> = [];

  function setRungLocal(idx: number, side: -1 | 1, out: THREE.Vector3, mw: THREE.Matrix4) {
    // Facing -X toward ship hull: climber's left (-1) is +Z, right (+1) is -Z
    return out.set(LADDER_X + 0.04, RUNG_Y0 + THREE.MathUtils.clamp(idx, 0, RUNGS - 1) * RUNG_STEP, LADDER_Z - side * 0.19).applyMatrix4(mw);
  }

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x566575, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8); rungGeo.rotateZ(Math.PI * 0.5);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 8);
    ladderGroup = new THREE.Group(); ladderGroup.name = 'boarding_cutscene_ladder';
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.35, 1.95, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.35, 1.95, 0);
    const topBar = new THREE.Mesh(rungGeo, railMat); topBar.position.set(0, RAIL_Y, 0.04);
    ladderGroup.add(rL, rR, topBar);
    for (let i = 0; i < RUNGS; i++) {
      const rung = new THREE.Mesh(rungGeo, steelMat); rung.position.set(0, RUNG_Y0 + i * RUNG_STEP, 0.04); ladderGroup.add(rung);
    }
    ladderGroup.position.set(LADDER_X, 0.0, LADDER_Z); ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    podRig = createEscapeCapsuleModel(1.0);
    podRig.root.position.set(6.72, -0.18, LADDER_Z); podRig.root.rotation.set(0.04, -Math.PI * 0.5, 0.02);
    podRig.setStatus('armed'); podRig.setDoorOpen(0); ship.parts.root.add(podRig.root);

    softTex = acquireSoftParticleTex();
    bubMat = new THREE.SpriteMaterial({ map: softTex, color: 0xdff6ff, transparent: true, opacity: 0.46, depthWrite: false });
    bubs = [];
    for (let i = 0; i < BUB_N; i++) {
      const sp = new THREE.Sprite(bubMat); sp.scale.set(0.28, 0.28, 1); sp.frustumCulled = false; sp.visible = false; scene.add(sp); bubs.push(sp);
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
    savedNear = camera.near; savedFov = camera.fov; fpsRig.attach(camera, 0.04); camera.fov = 56; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 6.2, ship.z + LADDER_Z, 4.2, 0.65);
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
      if (podRig) podRig.setDoorOpen(THREE.MathUtils.smoothstep(time, 0.10, 0.72));
      _pos.set(THREE.MathUtils.lerp(6.72, 6.22, THREE.MathUtils.smoothstep(u, 0.45, 1)), THREE.MathUtils.lerp(0.96, 1.04, THREE.MathUtils.smoothstep(u, 0.45, 1)), LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X, 1.18, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      const pull = Math.sin(THREE.MathUtils.clamp((u - 0.06) / 0.36, 0, 1) * Math.PI);
      fpsRig.setCarbineVisible(false);
      fpsRig.setHandLocal(-1, -0.22 - pull * 0.05, -0.14 + pull * 0.14, -0.44 - pull * 0.06, 0.18 - pull * 0.3, -0.24, -0.22, 'HOLD_STICK');
      fpsRig.setHandLocal(1, 0.24, -0.28, -0.40, 0.28, 0.32, 0.18, 'HOLD_STICK');
    } else if (time < B2) {
      const u = (time - B1) / (B2 - B1), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      _pos.set(THREE.MathUtils.lerp(6.22, LADDER_X + 0.61, ease), THREE.MathUtils.lerp(1.04, 0.86, ease) + Math.sin(u * Math.PI * 5) * 0.048, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X, THREE.MathUtils.lerp(1.12, RUNG_Y0 + 0.35, ease), LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.rotation.z += Math.sin(u * Math.PI * 5) * 0.042; camera.updateMatrixWorld(true);
      fpsRig.setCarbineVisible(false);
      if (u < 0.80) {
        fpsRig.setBreaststroke(u * Math.PI * 4.0, THREE.MathUtils.smoothstep(u, 0, 0.22));
      } else {
        if (lastClang < 0) { lastClang = 0; onSound?.('ladderClang'); onSound?.('spray'); }
        setRungLocal(0, -1, _handL, mw); fpsRig.placeHandWorld(-1, _handL, camera, 'GRIP_RUNG');
        fpsRig.setArmsVisible(true, false);
      }
    } else if (time < B3) {
      if (!didVoice3 && time > B2 + 0.12) { didVoice3 = true; onSound?.('voice', { speaker: 'Driver', text: 'Going up — stay sharp!', dur: 1.9 }); }
      const u = THREE.MathUtils.clamp((time - B2) / (B3 - B2), 0, 1);
      const stepF = u * (RUNGS - 1), ri = Math.min(RUNGS - 2, Math.floor(stepF)), frac = stepF - ri;
      if (ri > lastClang && ri < RUNGS) { lastClang = ri; onSound?.('ladderClang'); if (ri === 2) onSound?.('waterDrip'); }
      const climbY = THREE.MathUtils.lerp(RUNG_Y0 + 0.25, RUNG_Y0 + (RUNGS - 1) * RUNG_STEP + 0.12, u);
      // Camera strictly 0.61m back from ladder rails, pitched ~-14° so rungs stay centered in lower-middle viewport
      _pos.set(LADDER_X + 0.61, climbY, LADDER_Z).applyMatrix4(mw);
      _look.set(LADDER_X + 0.04, climbY - 0.15, LADDER_Z).applyMatrix4(mw);
      camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
      const movingLeft = ri % 2 === 0;
      const moveA = Math.max(0, ri - 1), moveB = Math.min(RUNGS - 1, ri + 1);
      const moveArc = THREE.MathUtils.smoothstep(frac, 0.15, 0.85);
      if (movingLeft) {
        _handL.lerpVectors(setRungLocal(moveA, -1, _v, mw), setRungLocal(moveB, -1, _handL, mw), moveArc);
        setRungLocal(ri, 1, _handR, mw);
      } else {
        setRungLocal(ri, -1, _handL, mw);
        _handR.lerpVectors(setRungLocal(moveA, 1, _v, mw), setRungLocal(moveB, 1, _handR, mw), moveArc);
      }
      fpsRig.setCarbineVisible(false);
      fpsRig.placeHandWorld(-1, _handL, camera, 'GRIP_RUNG', movingLeft ? (moveArc > 0.78 ? 0.94 : 0.35) : 0.94);
      fpsRig.placeHandWorld(1, _handR, camera, 'GRIP_RUNG', !movingLeft ? (moveArc > 0.78 ? 0.94 : 0.35) : 0.94);
    } else {
      const u = THREE.MathUtils.smoothstep((time - B3) / (DUR - B3), 0, 1);
      if (!didVault) { didVault = true; onCallout?.(''); onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      if (u < 0.42) {
        const k = u / 0.42;
        _pos.set(THREE.MathUtils.lerp(LADDER_X + 0.61, LADDER_X - 0.6, k), THREE.MathUtils.lerp(RUNG_Y0 + (RUNGS - 1) * RUNG_STEP + 0.12, 4.65, k) + Math.sin(k * Math.PI) * 0.25, LADDER_Z).applyMatrix4(mw);
        _look.set(THREE.MathUtils.lerp(LADDER_X, 1.8, k), THREE.MathUtils.lerp(4.0, 4.45, k), THREE.MathUtils.lerp(LADDER_Z, 16.4, k)).applyMatrix4(mw);
        camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
        _handL.set(LADDER_X + 0.04, RAIL_Y, LADDER_Z + 0.24).applyMatrix4(mw);
        _handR.set(LADDER_X + 0.04, RAIL_Y, LADDER_Z - 0.24).applyMatrix4(mw);
        fpsRig.setCarbineVisible(false); fpsRig.placeHandWorld(-1, _handL, camera, 'GRIP_RUNG'); fpsRig.placeHandWorld(1, _handR, camera, 'GRIP_RUNG');
      } else {
        const k = (u - 0.42) / 0.58;
        _pos.set(THREE.MathUtils.lerp(LADDER_X - 0.6, 0.0, k), THREE.MathUtils.lerp(4.65, 5.13, k), THREE.MathUtils.lerp(LADDER_Z, 18.2, k)).applyMatrix4(mw);
        _look.set(THREE.MathUtils.lerp(1.8, 0.0, k), THREE.MathUtils.lerp(4.45, 5.05, k), THREE.MathUtils.lerp(16.4, 2.0, k)).applyMatrix4(mw);
        camera.position.copy(_pos); camera.lookAt(_look); camera.updateMatrixWorld(true);
        fpsRig.setArmsVisible(false, false); fpsRig.setCarbineVisible(true); fpsRig.setCarbinePose(k, 0, Math.sin(k * Math.PI) * 0.015);
      }
    }

    for (let i = 0; i < bubs.length; i++) {
      const sp = bubs[i];
      if (time < 3.2) {
        const p = (time * 1.25 + i / bubs.length) % 1;
        _v.set(time < B1 ? 6.45 + Math.sin(i * 2.7) * 0.46 : 4.45 + Math.sin(i * 3.1) * 0.48, -0.05 + p * 1.9, LADDER_Z - 0.5 + (i % 7) * 0.16).applyMatrix4(mw);
        sp.position.copy(_v); sp.visible = true; sp.scale.setScalar(0.20 + (1 - p) * 0.30);
      } else sp.visible = false;
    }

    if (time >= DUR && !transitioned) { transitioned = true; onCallout?.(''); onSound?.('stopAllCutscene'); return true; }
    return false;
  }

  function cleanup() {
    active = false; transitioned = false; time = 0; lastClang = -1; didHatch = false; didVault = false; didVoice1 = false; didVoice3 = false;
    fpsRig.detach(savedNear || 0.5);
    if (podRig && ship?.parts?.root) ship.parts.root.remove(podRig.root);
    try { podRig?.dispose(); } catch { /* ignore */ } podRig = null;
    if (ladderGroup && ship?.parts?.root) ship.parts.root.remove(ladderGroup); ladderGroup = null;
    for (const sp of bubs) scene.remove(sp); bubs.length = 0;
    if (softTex) { releaseSoftParticleTex(); softTex = null; } bubMat = null;
    for (const d of disposables) { try { d.dispose(); } catch { /* ignore */ } } disposables.length = 0;
    if (ship) { camera.near = savedNear || 0.5; camera.fov = savedFov || 52; camera.updateProjectionMatrix(); }
    ship = null;
  }

  return { start, update, cleanup, isActive: () => active, dispose: () => { cleanup(); fpsRig.dispose(); } };
}
