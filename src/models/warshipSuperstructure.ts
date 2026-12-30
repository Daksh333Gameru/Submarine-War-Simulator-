import * as THREE from 'three';
import { getDeckMetalMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';

export interface WarshipSuperstructureDetail {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Adds waist-high steel perimeter safety railings, deckhouse recessed portholes,
 * riveted steel hatch doors, vertical utility pipes, and smokestack louver/ladder/soot
 * detailing onto the warship deck (compatible with both Deck Hijack & Bridge views).
 */
export function buildWarshipSuperstructure(deckY: number): WarshipSuperstructureDetail {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.name = 'warship_superstructure_detail';

  const steelMat = getHullSteelMat({ color: 0x62707e, roughness: 0.58, metalness: 0.50, normalScale: 0.5 });
  const darkMat = getGunmetalMat({ color: 0x1d252e, roughness: 0.52, metalness: 0.68, normalScale: 0.45 });
  const railMat = getGunmetalMat({ color: 0x8997a5, roughness: 0.42, metalness: 0.72, normalScale: 0.3 });
  const pipeMat = getDeckMetalMat({ color: 0x45525e, roughness: 0.48, metalness: 0.64, normalScale: 0.35 });
  const glassMat = trk(new THREE.MeshStandardMaterial({ color: 0x0b1f2e, roughness: 0.14, metalness: 0.80 }));
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xb89248, roughness: 0.32, metalness: 0.86 }));
  const sootMat = trk(new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.96, metalness: 0.06 }));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    root.add(m); return m;
  };

  // 1. Waist-high Steel Perimeter Safety Railings along Port & Starboard deck edges + Bow/Stern
  const postGeo = trk(new THREE.CylinderGeometry(0.025, 0.028, 1.02, 6));
  const addRailRun = (x0: number, z0: number, x1: number, z1: number, posts: number) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const p = new THREE.Mesh(postGeo, railMat);
      p.position.set(x0 + dx * t, deckY + 0.51, z0 + dz * t);
      root.add(p);
    }
    const midX = (x0 + x1) * 0.5, midZ = (z0 + z1) * 0.5;
    for (const ry of [0.54, 0.98]) {
      const bar = add(new THREE.BoxGeometry(0.04, 0.04, len), railMat, midX, deckY + ry, midZ, 0, ang, 0);
      bar.castShadow = false;
    }
  };
  for (const sx of [-1, 1]) {
    addRailRun(sx * 3.92, -12.0, sx * 3.92, 18.8, 12);
    addRailRun(sx * 3.92, -12.0, sx * 2.55, -18.0, 3);
  }
  addRailRun(-2.55, -18.0, 2.55, -18.0, 3);
  addRailRun(-3.85, 19.6, 3.85, 19.6, 4);

  // 2. Deckhouse exterior details: recessed portholes, riveted steel hatch doors & vertical utility pipes
  const portRingGeo = trk(new THREE.TorusGeometry(0.22, 0.036, 7, 16));
  const portGlassGeo = trk(new THREE.CircleGeometry(0.20, 14));
  for (const side of [-1, 1]) {
    const wx = side * 2.91;
    // Recessed brass-rimmed portholes along deckhouse flanks
    for (const pz of [-6.8, -4.8, -2.8]) {
      const ring = new THREE.Mesh(portRingGeo, brassMat);
      ring.position.set(wx + side * 0.015, deckY + 1.48, pz);
      ring.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const pane = new THREE.Mesh(portGlassGeo, glassMat);
      pane.position.set(wx + side * 0.01, deckY + 1.48, pz);
      pane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      root.add(ring, pane);
    }
    // Riveted steel watertight side hatch door
    add(new THREE.BoxGeometry(0.08, 1.88, 0.92), steelMat, wx, deckY + 0.94, -3.75);
    add(new THREE.BoxGeometry(0.10, 1.72, 0.78), darkMat, wx + side * 0.01, deckY + 0.94, -3.75);
    add(new THREE.BoxGeometry(0.05, 0.08, 0.22), brassMat, wx + side * 0.06, deckY + 0.98, -3.45);
    // Vertical utility pipes running up the deckhouse sides
    for (const pz of [-7.8, -5.8, -2.15]) {
      add(new THREE.CylinderGeometry(0.055, 0.055, 3.85, 8), pipeMat, wx + side * 0.05, deckY + 1.92, pz);
      for (const fy of [0.85, 2.05, 3.25]) {
        add(new THREE.BoxGeometry(0.14, 0.06, 0.14), darkMat, wx + side * 0.04, deckY + fy, pz);
      }
    }
  }
  // Aft deckhouse face utility pipes flanking the bridge door
  for (const px of [-2.42, -1.58, 1.58, 2.42]) {
    add(new THREE.CylinderGeometry(0.048, 0.048, 3.2, 8), pipeMat, px, deckY + 1.6, -1.48);
  }

  // 3. Smokestack upgrade (funnel centered at 0, y=5.6, z=4.4, r=1.12..1.44, h=5.1)
  const fZ = 4.4;
  // Dark soot weathering band near upper rim
  add(new THREE.CylinderGeometry(1.175, 1.24, 1.15, 18, 1, true), sootMat, 0, 7.62, fZ);
  // Dark recessed exhaust louver grilles on port/starboard/aft sides
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.12, 1.45, 0.96), sootMat, side * 1.26, 6.85, fZ);
    for (let i = 0; i < 6; i++) {
      add(new THREE.BoxGeometry(0.16, 0.05, 0.88), darkMat, side * 1.29, 6.32 + i * 0.21, fZ, 0, 0, side * 0.28);
    }
  }
  add(new THREE.BoxGeometry(0.92, 1.25, 0.12), sootMat, 0, 6.85, fZ + 1.26);
  for (let i = 0; i < 5; i++) {
    add(new THREE.BoxGeometry(0.84, 0.05, 0.16), darkMat, 0, 6.35 + i * 0.22, fZ + 1.29, 0.28, 0, 0);
  }
  // Vertical maintenance ladder climbing aft face of smokestack
  for (const lx of [-0.22, 0.22]) {
    add(new THREE.CylinderGeometry(0.02, 0.02, 4.45, 6), railMat, lx, 5.95, fZ + 1.46);
  }
  const rungGeo = trk(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 6));
  rungGeo.rotateZ(Math.PI / 2);
  for (let ry = 4.05; ry <= 7.85; ry += 0.36) {
    const r = new THREE.Mesh(rungGeo, railMat);
    r.position.set(0, ry, fZ + 1.46);
    root.add(r);
  }
  // Overhead mini radar mast perched above smokestack cap
  add(new THREE.CylinderGeometry(0.06, 0.09, 2.35, 8), darkMat, 0, 9.65, fZ);
  add(new THREE.BoxGeometry(1.65, 0.10, 0.10), railMat, 0, 10.45, fZ);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), railMat, -0.78, 10.75, fZ);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), railMat, 0.78, 10.75, fZ);

  return {
    root,
    dispose: () => { if (root.parent) root.parent.remove(root); disposables.forEach((d) => d.dispose()); },
  };
}
