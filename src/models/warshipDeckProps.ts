import * as THREE from 'three';

export interface WarshipDeckProps {
  root: THREE.Group;
  hideOrangeBoats: (ship: any) => Array<{ obj: THREE.Object3D; vis: boolean }>;
  dispose: () => void;
}

function buildAmmoCrate(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  bodyMat: THREE.Material,
  trimMat: THREE.Material,
  claspMat: THREE.Material,
  stripeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); g.add(m); return m;
  };
  // Main crate body matching collider footprint (1.18 x 1.08 x 0.88)
  add(new THREE.BoxGeometry(1.16, 0.96, 0.84), bodyMat, 0, 0.48, 0);
  // Beveled overhanging lid + recessed shadow lip
  add(new THREE.BoxGeometry(1.20, 0.12, 0.88), trimMat, 0, 1.02, 0);
  // Corner reinforcement bumpers
  for (const sx of [-0.57, 0.57]) {
    for (const sz of [-0.41, 0.41]) {
      add(new THREE.BoxGeometry(0.08, 1.02, 0.08), trimMat, sx, 0.51, sz);
    }
  }
  // Metal latch clasps & stencil stripe
  for (const cx of [-0.30, 0.30]) {
    add(new THREE.BoxGeometry(0.08, 0.14, 0.04), claspMat, cx, 0.92, 0.44);
    add(new THREE.BoxGeometry(0.08, 0.14, 0.04), claspMat, cx, 0.92, -0.44);
  }
  add(new THREE.BoxGeometry(0.92, 0.06, 0.86), stripeMat, 0, 0.56, 0);
  // Top carry handles
  for (const hx of [-0.42, 0.42]) {
    add(new THREE.BoxGeometry(0.04, 0.04, 0.24), claspMat, hx, 1.09, 0);
  }
  return g;
}

function buildArmoredBulkhead(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  plateMat: THREE.Material,
  darkMat: THREE.Material,
  boltMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m;
  };
  // Heavy waist-high angled steel cover shield matching collider bounds
  add(new THREE.BoxGeometry(1.18, 0.96, 0.34), plateMat, 0, 0.48, 0.20);
  add(new THREE.BoxGeometry(1.18, 0.22, 0.48), darkMat, 0, 0.97, 0.14);
  // Angled side gusset braces
  for (const sx of [-0.52, 0.52]) {
    add(new THREE.BoxGeometry(0.10, 0.94, 0.52), darkMat, sx, 0.47, -0.10, 0.26);
  }
  // Base mounting plate & bolts
  add(new THREE.BoxGeometry(1.20, 0.08, 0.86), darkMat, 0, 0.04, 0);
  for (let i = -2; i <= 2; i++) {
    add(new THREE.BoxGeometry(0.045, 0.045, 0.04), boltMat, i * 0.22, 0.82, 0.38);
    add(new THREE.BoxGeometry(0.045, 0.045, 0.04), boltMat, i * 0.22, 0.24, 0.38);
  }
  return g;
}

function buildNavalRhib(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  hullMat: THREE.Material,
  tubeMat: THREE.Material,
  darkMat: THREE.Material,
  steelMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m;
  };
  // Rigid weathered grey/off-white fiberglass hull + pointed bow
  add(new THREE.BoxGeometry(1.12, 0.36, 2.35), hullMat, 0, 0.02, 0.15);
  const bow = add(new THREE.ConeGeometry(0.58, 0.95, 4), hullMat, 0, 0.06, -1.48, -Math.PI / 2, Math.PI / 4);
  bow.scale.set(1.36, 1.0, 0.52);
  // Dark rubber inflatable collar / rub-rail along both sides
  const railGeo = trk(new THREE.CapsuleGeometry(0.18, 2.25, 5, 8));
  railGeo.rotateX(Math.PI / 2);
  add(railGeo, tubeMat, -0.58, 0.20, 0.10);
  add(railGeo, tubeMat, 0.58, 0.20, 0.10);
  add(new THREE.BoxGeometry(1.16, 0.24, 0.22), tubeMat, 0, 0.20, 1.28);
  // Small center helm console & windscreen
  add(new THREE.BoxGeometry(0.44, 0.42, 0.38), hullMat, 0, 0.38, -0.10);
  add(new THREE.BoxGeometry(0.42, 0.20, 0.04), darkMat, 0, 0.65, -0.22, -0.22);
  // Steel deck davit cradle arms beneath the RHIB
  for (const dz of [-0.85, 0.85]) {
    add(new THREE.BoxGeometry(1.22, 0.12, 0.16), steelMat, 0, -0.22, dz);
    add(new THREE.BoxGeometry(0.12, 0.58, 0.14), steelMat, -0.66, -0.02, dz);
    add(new THREE.BoxGeometry(0.12, 0.58, 0.14), steelMat, 0.66, -0.02, dz);
  }
  return g;
}

/**
 * Builds weathered steel naval ammo crates, armored cover bulkheads, bollards,
 * vent housings, and grey/off-white RHIB rescue boats replacing the toy orange
 * capsule lifeboats on hijacked warships.
 */
export function buildWarshipDeckProps(deckY: number, crateSlots: readonly [number, number][]): WarshipDeckProps {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.name = 'warship_deck_props';

  const oliveMat = trk(new THREE.MeshStandardMaterial({ color: 0x454d42, roughness: 0.78, metalness: 0.22 }));
  const slateMat = trk(new THREE.MeshStandardMaterial({ color: 0x3f4a56, roughness: 0.70, metalness: 0.42 }));
  const darkMat = trk(new THREE.MeshStandardMaterial({ color: 0x222932, roughness: 0.62, metalness: 0.54 }));
  const claspMat = trk(new THREE.MeshStandardMaterial({ color: 0x8a99a8, roughness: 0.34, metalness: 0.82 }));
  const stripeMat = trk(new THREE.MeshStandardMaterial({ color: 0x9c8b4e, roughness: 0.74, metalness: 0.15 }));
  const rhibHullMat = trk(new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.58, metalness: 0.18 }));
  const rhibTubeMat = trk(new THREE.MeshStandardMaterial({ color: 0x2c343c, roughness: 0.84, metalness: 0.10 }));

  // 1. Replace plain black cover boxes with ammo crates & armored bulkheads matching DECK_CRATE_SLOTS
  crateSlots.forEach(([x, z], i) => {
    const prop = i % 2 === 0
      ? buildAmmoCrate(trk, i === 0 ? oliveMat : slateMat, darkMat, claspMat, stripeMat)
      : buildArmoredBulkhead(trk, slateMat, darkMat, claspMat);
    prop.position.set(x, deckY, z);
    root.add(prop);
  });

  // 2. Outer deck mooring bollards & ventilation housings (outside walk lanes)
  const bollardGeo = trk(new THREE.CylinderGeometry(0.11, 0.13, 0.34, 8));
  for (const bz of [4.8, 10.6, 16.4]) {
    for (const bx of [-3.35, 3.35]) {
      const base = new THREE.Mesh(trk(new THREE.BoxGeometry(0.32, 0.08, 0.56)), darkMat);
      base.position.set(bx, deckY + 0.04, bz);
      const b1 = new THREE.Mesh(bollardGeo, claspMat); b1.position.set(bx, deckY + 0.22, bz - 0.14);
      const b2 = new THREE.Mesh(bollardGeo, claspMat); b2.position.set(bx, deckY + 0.22, bz + 0.14);
      root.add(base, b1, b2);
    }
  }
  // Compact armored vent housings along outer aft deck edges
  for (const sx of [-3.15, 3.15]) {
    const vent = new THREE.Mesh(trk(new THREE.BoxGeometry(0.56, 0.62, 0.92)), slateMat);
    vent.position.set(sx, deckY + 0.31, 0.4);
    const cap = new THREE.Mesh(trk(new THREE.BoxGeometry(0.62, 0.10, 0.98)), darkMat);
    cap.position.set(sx, deckY + 0.64, 0.4);
    root.add(vent, cap);
  }

  // 3. Weathered naval grey/off-white RHIB rescue boats replacing the orange capsule lifeboats
  for (const side of [-1, 1]) {
    const rhib = buildNavalRhib(trk, rhibHullMat, rhibTubeMat, darkMat, slateMat);
    rhib.position.set(side * 3.65, 4.2, 4.4);
    root.add(rhib);
  }

  function hideOrangeBoats(ship: any): Array<{ obj: THREE.Object3D; vis: boolean }> {
    const saved: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    const stern = ship?.parts?.stern;
    if (!stern) return saved;
    stern.traverse((o: any) => {
      if (!o.isMesh || o.geometry?.type !== 'CapsuleGeometry') return;
      if (Math.abs(Math.abs(o.position.x) - 3.65) < 0.35 && Math.abs(o.position.z - 4.4) < 0.6) {
        saved.push({ obj: o, vis: o.visible });
        o.visible = false;
      }
    });
    return saved;
  }

  return {
    root,
    hideOrangeBoats,
    dispose() {
      if (root.parent) root.parent.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
