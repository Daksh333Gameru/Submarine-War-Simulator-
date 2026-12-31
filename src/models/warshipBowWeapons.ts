import * as THREE from 'three';
import { getDeckMetalMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';

export interface WarshipBowWeapons {
  root: THREE.Group;
  turretPivot: THREE.Group;
  getVlsCellLocalPos: (cellIdx: number, out: THREE.Vector3) => THREE.Vector3;
  getCannonMuzzleLocalPos: (out: THREE.Vector3) => THREE.Vector3;
  aimTurret: (localYaw: number, dt: number) => void;
  triggerCannon: () => void;
  triggerVls: (cellIdx: number) => void;
  triggerCiws: () => void;
  update: (dt: number) => void;
  hidePlaceholderTurret: (ship: any) => Array<{ obj: THREE.Object3D; vis: boolean }>;
  dispose: () => void;
}

const VLS_Z = -12.4;
const TURRET_Z = -16.8;

/**
 * Detailed physical bow naval gun turret (rotates to locked bearing, recoils on fire,
 * crisp muzzle flash) and flush 8-cell VLS missile hatch grid with opening hatches
 * directly visible from both Deck Hijack and through the Bridge panoramic windshield.
 */
export function buildWarshipBowWeapons(deckY: number): WarshipBowWeapons {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.name = 'warship_bow_weapons';

  const hullMat = getHullSteelMat({ color: 0x738291, roughness: 0.56, metalness: 0.48, normalScale: 0.55 });
  const deckMat = getDeckMetalMat({ color: 0x3a4652, roughness: 0.70, metalness: 0.42, normalScale: 0.55 });
  const darkMat = getGunmetalMat({ color: 0x1d252e, roughness: 0.48, metalness: 0.72, normalScale: 0.5 });
  const barrelMat = getGunmetalMat({ color: 0x2c3642, roughness: 0.34, metalness: 0.84, normalScale: 0.35 });
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89a48, roughness: 0.28, metalness: 0.88 }));
  const stripeMat = trk(new THREE.MeshStandardMaterial({ color: 0xc8a45c, roughness: 0.65, metalness: 0.2 }));
  const flashMat = trk(new THREE.MeshBasicMaterial({
    color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const vlsGlowMat = trk(new THREE.MeshBasicMaterial({
    color: 0xffb347, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); parent.add(m); return m;
  };

  // 1. Flush 4x2 VLS Missile Hatch Grid (between Bridge z=-8.6 and Bow Turret z=-14.2)
  const vlsBase = new THREE.Group();
  vlsBase.position.set(0, deckY, VLS_Z);
  add(new THREE.BoxGeometry(2.96, 0.22, 1.92), deckMat, 0, 0.11, 0, vlsBase);
  add(new THREE.BoxGeometry(2.74, 0.04, 1.70), stripeMat, 0, 0.225, 0, vlsBase);

  const cellPositions: THREE.Vector3[] = [];
  const hatches: THREE.Group[] = [];
  const hatchTimers = new Float32Array(8);
  const vlsGlows: THREE.Mesh[] = [];
  const lidGeo = trk(new THREE.BoxGeometry(0.52, 0.06, 0.62));
  const glowGeo = trk(new THREE.PlaneGeometry(0.46, 0.56));
  glowGeo.rotateX(-Math.PI / 2);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = -0.96 + col * 0.64;
      const cz = -0.38 + row * 0.76;
      cellPositions.push(new THREE.Vector3(cx, deckY + 0.32, VLS_Z + cz));
      add(new THREE.BoxGeometry(0.56, 0.06, 0.66), darkMat, cx, 0.23, cz, vlsBase);
      const glow = new THREE.Mesh(glowGeo, vlsGlowMat.clone());
      trk(glow.material as THREE.Material);
      glow.position.set(cx, 0.265, cz);
      vlsBase.add(glow);
      vlsGlows.push(glow);

      const hinge = new THREE.Group();
      hinge.position.set(cx, 0.26, cz + 0.31);
      const lid = new THREE.Mesh(lidGeo, hullMat);
      lid.position.set(0, 0.015, -0.31);
      hinge.add(lid);
      vlsBase.add(hinge);
      hatches.push(hinge);
    }
  }
  root.add(vlsBase);

  // 2. Rotating Armored Main Bow Naval Gun Turret (5-inch deck gun)
  const barbette = new THREE.Mesh(trk(new THREE.CylinderGeometry(1.48, 1.56, 0.42, 16)), deckMat);
  barbette.position.set(0, deckY + 0.21, TURRET_Z);
  root.add(barbette);

  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, deckY + 0.42, TURRET_Z);
  add(new THREE.BoxGeometry(2.32, 1.18, 2.52), hullMat, 0, 0.60, 0.14, turretPivot);
  // Sloped armored front cheeks & roof ridge
  const glacis = add(new THREE.BoxGeometry(2.14, 0.78, 0.92), hullMat, 0, 0.54, -1.06, turretPivot);
  glacis.rotation.x = 0.46;
  const roof = add(new THREE.BoxGeometry(1.88, 0.24, 2.18), deckMat, 0, 1.24, 0.18, turretPivot);
  roof.rotation.x = 0.04;
  // Side radar optics blisters & roof hatch
  add(new THREE.BoxGeometry(0.28, 0.42, 0.72), darkMat, -1.24, 0.68, -0.18, turretPivot);
  add(new THREE.BoxGeometry(0.28, 0.42, 0.72), darkMat, 1.24, 0.68, -0.18, turretPivot);
  add(new THREE.CylinderGeometry(0.32, 0.34, 0.10, 12), darkMat, 0.42, 1.38, 0.45, turretPivot);
  add(new THREE.CylinderGeometry(0.14, 0.16, 0.20, 10), brassMat, -0.45, 1.42, -0.15, turretPivot);

  // Recoil-animated gun barrel (points forward along local -Z)
  const barrelSlide = new THREE.Group();
  barrelSlide.position.set(0, 0.68, -1.15);
  const sleeve = add(new THREE.CylinderGeometry(0.24, 0.28, 1.15, 12), darkMat, 0, 0, -0.48, barrelSlide);
  sleeve.rotation.x = Math.PI / 2;
  const tube = add(new THREE.CylinderGeometry(0.14, 0.18, 3.95, 12), barrelMat, 0, 0.08, -2.35, barrelSlide);
  tube.rotation.x = Math.PI / 2 - 0.05;
  const fume = add(new THREE.CylinderGeometry(0.21, 0.21, 0.68, 12), darkMat, 0, 0.05, -1.90, barrelSlide);
  fume.rotation.x = Math.PI / 2 - 0.05;
  const muzzle = add(new THREE.CylinderGeometry(0.19, 0.16, 0.36, 12), brassMat, 0, 0.16, -4.32, barrelSlide);
  muzzle.rotation.x = Math.PI / 2 - 0.05;

  const flashMesh = new THREE.Mesh(trk(new THREE.OctahedronGeometry(1.05, 1)), flashMat);
  flashMesh.position.set(0, 0.20, -4.75);
  barrelSlide.add(flashMesh);
  turretPivot.add(barrelSlide);

  // CIWS mini-dome perched on starboard bridge wing brow
  const ciwsRoot = new THREE.Group();
  ciwsRoot.position.set(2.35, deckY + 2.95, -8.35);
  add(new THREE.CylinderGeometry(0.26, 0.32, 0.42, 10), deckMat, 0, 0.21, 0, ciwsRoot);
  add(new THREE.SphereGeometry(0.24, 10, 8), hullMat, 0, 0.56, 0, ciwsRoot);
  const ciwsFlash = new THREE.Mesh(trk(new THREE.OctahedronGeometry(0.32, 0)), flashMat.clone());
  trk(ciwsFlash.material as THREE.Material);
  ciwsFlash.position.set(0, 0.56, -0.45);
  ciwsRoot.add(ciwsFlash);
  root.add(turretPivot, ciwsRoot);

  let turretYaw = 0, recoil = 0, flashT = 0, ciwsT = 0;
  const _localMuz = new THREE.Vector3();

  function getCannonMuzzleLocalPos(out: THREE.Vector3): THREE.Vector3 {
    _localMuz.set(0, 0.88, -5.65);
    const s = Math.sin(turretYaw), c = Math.cos(turretYaw);
    return out.set(_localMuz.x * c + _localMuz.z * s, turretPivot.position.y + _localMuz.y, TURRET_Z + (-_localMuz.x * s + _localMuz.z * c));
  }

  function update(dt: number) {
    recoil = Math.max(0, recoil - dt * 3.2);
    barrelSlide.position.z = -1.15 + recoil * 0.68;
    flashT = Math.max(0, flashT - dt * 6.0);
    flashMat.opacity = Math.min(1, flashT * 1.6);
    flashMesh.scale.setScalar(0.75 + flashT * 1.25);
    ciwsT = Math.max(0, ciwsT - dt * 5.0);
    (ciwsFlash.material as THREE.MeshBasicMaterial).opacity = ciwsT > 0 ? Math.abs(Math.sin(ciwsT * 38)) * 0.95 : 0;
    for (let i = 0; i < 8; i++) {
      if (hatchTimers[i] > 0) hatchTimers[i] = Math.max(0, hatchTimers[i] - dt);
      const open01 = Math.min(1, hatchTimers[i] / 0.35);
      hatches[i].rotation.x = THREE.MathUtils.damp(hatches[i].rotation.x, -open01 * 1.38, 10, dt);
      const gm = vlsGlows[i].material as THREE.MeshBasicMaterial;
      gm.opacity = hatchTimers[i] > 1.05 ? Math.min(1, (hatchTimers[i] - 1.05) * 1.35) : 0;
    }
  }

  function hidePlaceholderTurret(ship: any): Array<{ obj: THREE.Object3D; vis: boolean }> {
    const saved: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    const bow = ship?.parts?.bow;
    if (!bow) return saved;
    for (const child of bow.children) {
      if (!child.isMesh) continue;
      const p = child.position;
      if ((Math.abs(p.y - 4.0) < 0.35 && Math.abs(p.z + 14.2) < 0.6) || (Math.abs(p.y - 4.3) < 0.45 && Math.abs(p.z + 16.8) < 0.8)) {
        saved.push({ obj: child, vis: child.visible });
        child.visible = false;
      }
    }
    return saved;
  }

  return {
    root, turretPivot,
    getVlsCellLocalPos: (idx, out) => out.copy(cellPositions[((idx % 8) + 8) % 8]),
    getCannonMuzzleLocalPos,
    aimTurret: (localYaw, dt) => {
      const clamped = THREE.MathUtils.clamp(localYaw, -1.92, 1.92);
      turretYaw = THREE.MathUtils.damp(turretYaw, clamped, 7.5, dt);
      turretPivot.rotation.y = turretYaw;
    },
    triggerCannon: () => { recoil = 1.0; flashT = 1.0; },
    triggerVls: (cellIdx) => { hatchTimers[((cellIdx % 8) + 8) % 8] = 2.05; },
    triggerCiws: () => { ciwsT = 0.85; },
    update, hidePlaceholderTurret,
    dispose: () => { if (root.parent) root.parent.remove(root); disposables.forEach((d) => d.dispose()); },
  };
}
