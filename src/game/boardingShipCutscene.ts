import * as THREE from 'three';
import { createFirstPersonArmsRig } from './playerViewmodel.ts';

const DURATION = 2.55;
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();

/**
 * Crisp ~2.5s first-person Warship Boarding Cutscene (with SKIP support):
 * - 0.00-0.65s: SDV pulls alongside the warship hull with foam splash spray.
 * - 0.65-1.85s: Camera tilts up climbing 4 metallic hull ladder rungs with clangs & gloved hands.
 * - 1.85-2.55s: Camera vaults cleanly over the railing onto the aft weather deck with bolt-rack click.
 */
export function createBoardingShipCutscene(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  onSound?: (k: string, a?: any) => void,
  onSplash?: (x: number, z: number, r: number, s: number) => void,
  onCallout?: (text: string) => void
) {
  let active = false, time = 0, ship: any = null, rungIdx = 0, didVault = false, savedNear = 0.5;
  let ladderGroup: THREE.Group | null = null;
  let handsRig: ReturnType<typeof createFirstPersonArmsRig> | null = null;
  let splashMesh: THREE.InstancedMesh | null = null;
  const disposables: any[] = [];
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

  function buildTemporary() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a3745, roughness: 0.45, metalness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.68 });
    const rungGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.64, 6); rungGeo.rotateZ(Math.PI / 2);
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.4, 6);

    ladderGroup = new THREE.Group();
    const rL = new THREE.Mesh(railGeo, railMat); rL.position.set(-0.34, 1.85, 0);
    const rR = new THREE.Mesh(railGeo, railMat); rR.position.set(0.34, 1.85, 0);
    ladderGroup.add(rL, rR);
    for (let i = 0; i < 6; i++) {
      const rung = new THREE.Mesh(rungGeo, steelMat);
      rung.position.set(0, 0.45 + i * 0.62, 0.04);
      ladderGroup.add(rung);
    }
    ladderGroup.position.set(3.95, 0.0, 17.5);
    ladderGroup.rotation.y = Math.PI * 0.5;
    ship.parts.root.add(ladderGroup);

    handsRig = createFirstPersonArmsRig('ladder');
    camera.add(handsRig.root);

    const spGeo = new THREE.SphereGeometry(0.11, 5, 4);
    const spMat = new THREE.MeshBasicMaterial({ color: 0xe0f6ff, transparent: true, opacity: 0.45, depthWrite: false });
    splashMesh = new THREE.InstancedMesh(spGeo, spMat, 22);
    splashMesh.frustumCulled = false;
    scene.add(splashMesh);

    disposables.push(steelMat, railMat, rungGeo, railGeo, spGeo, spMat);
  }

  function start(targetShip: any) {
    cleanup();
    active = true; time = 0; ship = targetShip; rungIdx = 0; didVault = false;
    // Hide the stern white radome sphere immediately BEFORE frame 1 renders
    if (ship?.parts?.stern) {
      ship.parts.stern.traverse((o: any) => {
        if (o.isMesh && o.geometry?.type === 'SphereGeometry' && Math.abs(o.position.z - 11.2) < 2.0) o.visible = false;
      });
    }
    if (!camera.parent) scene.add(camera);
    savedNear = camera.near; camera.near = 0.05; camera.fov = 60; camera.updateProjectionMatrix();
    buildTemporary();
    if (onSplash && ship) onSplash(ship.x + 5.5, ship.z + 16, 4.5, 0.72);
    if (onSound) onSound('spray');
    if (onCallout) onCallout('Helm: Boarding ladder — go, go, go!');
  }

  function update(dt: number): boolean {
    if (!active || !ship) return false;
    time += dt;
    ship.parts.root.updateMatrixWorld(true);
    const mw = ship.parts.root.matrixWorld;

    if (time < 0.65) {
      const u = THREE.MathUtils.smoothstep(time / 0.65, 0, 1);
      _pos.set(THREE.MathUtils.lerp(7.6, 5.15, u), THREE.MathUtils.lerp(0.6, 1.35, u), THREE.MathUtils.lerp(18.6, 17.5, u)).applyMatrix4(mw);
      _look.set(3.4, THREE.MathUtils.lerp(1.4, 3.2, u), 17.5).applyMatrix4(mw);
      if (handsRig) handsRig.root.visible = false;
    } else if (time < 1.85) {
      // Strictly latched discrete metallic ladder rung clanks (1 per rung, ~0.38s apart)
      const u = (time - 0.65) / 1.20;
      const rungFloat = u * 3.0;
      const curRung = Math.min(3, Math.floor(rungFloat) + 1);
      if (curRung > rungIdx && (time - (rungIdx === 0 ? 0 : 0.65 + (rungIdx - 1) * 0.40) >= 0.38)) {
        rungIdx = curRung;
        onSound?.('ladderClang');
        if (rungIdx === 2) onSound?.('waterDrip');
      }
      const bob = Math.sin(rungFloat * Math.PI * 2) * 0.055;
      _pos.set(4.92 - u * 0.32, THREE.MathUtils.lerp(1.35, 4.15, u) + bob, 17.5).applyMatrix4(mw);
      _look.set(3.15, THREE.MathUtils.lerp(3.2, 5.35, u), 17.5).applyMatrix4(mw);
      if (handsRig) {
        handsRig.root.visible = true;
        const lPull = Math.sin(rungFloat * Math.PI);
        handsRig.left.position.set(-0.22, -0.18 + Math.max(0, lPull) * 0.28, -0.37 - Math.max(0, lPull) * 0.06);
        handsRig.right.position.set(0.22, -0.18 + Math.max(0, -lPull) * 0.28, -0.37 - Math.max(0, -lPull) * 0.06);
        handsRig.left.rotation.x = 0.72 + Math.max(0, lPull) * 0.38;
        handsRig.right.rotation.x = 0.72 + Math.max(0, -lPull) * 0.38;
      }
    } else {
      if (!didVault) { didVault = true; onSound?.('bootStep'); onSound?.('safetyClick'); onSound?.('boltRack'); }
      const u = THREE.MathUtils.smoothstep((time - 1.85) / 0.7, 0, 1);
      _pos.set(THREE.MathUtils.lerp(4.6, 0.0, u), THREE.MathUtils.lerp(4.15, 5.13, u) + Math.sin(u * Math.PI) * 0.34, THREE.MathUtils.lerp(17.5, 18.2, u)).applyMatrix4(mw);
      _look.set(THREE.MathUtils.lerp(2.2, 0.0, u), THREE.MathUtils.lerp(5.2, 5.05, u), THREE.MathUtils.lerp(16.0, 2.0, u)).applyMatrix4(mw);
      if (handsRig) {
        handsRig.root.visible = u < 0.62;
        handsRig.left.position.set(-0.24, -0.16 - u * 0.32, -0.38);
        handsRig.right.position.set(0.24, -0.16 - u * 0.32, -0.38);
      }
    }

    camera.position.copy(_pos);
    camera.lookAt(_look);

    // Spray foam droplets along hull side
    if (splashMesh) {
      _q.identity();
      for (let i = 0; i < 22; i++) {
        const p = (time * 1.6 + i / 22) % 1;
        if (time < 1.35) {
          _v.set(4.15 + Math.sin(i * 3.1) * 0.5, 0.1 + p * 1.85, 16.0 + (i % 7) * 0.5).applyMatrix4(mw);
          _s.setScalar((1 - p) * 1.25);
        } else { _v.set(0, -999, 0); _s.setScalar(0.001); }
        _m4.compose(_v, _q, _s); splashMesh.setMatrixAt(i, _m4);
      }
      splashMesh.instanceMatrix.needsUpdate = true;
    }

    return time >= DURATION;
  }

  function cleanup() {
    active = false; time = 0; rungIdx = 0; didVault = false;
    if (handsRig) { camera.remove(handsRig.root); handsRig.dispose(); handsRig = null; }
    if (ladderGroup && ship?.parts?.root) ship.parts.root.remove(ladderGroup);
    ladderGroup = null;
    if (splashMesh) { scene.remove(splashMesh); splashMesh.dispose(); splashMesh = null; }
    for (const d of disposables) d.dispose();
    disposables.length = 0;
    if (ship) { camera.near = savedNear || 0.5; camera.updateProjectionMatrix(); }
    ship = null;
  }

  return { start, update, cleanup, isActive: () => active, dispose: cleanup };
}
