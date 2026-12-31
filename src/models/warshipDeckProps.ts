import * as THREE from 'three';
import { getDeckMetalMat, getDiamondPlateMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import { buildWarshipSuperstructure } from './warshipSuperstructure.ts';
import { attachDeckDetailPolish } from '../interior/envDetailPass.ts';

export interface WarshipDeckProps {
  root: THREE.Group;
  hideOrangeBoats: (ship: any) => Array<{ obj: THREE.Object3D; vis: boolean }>;
  dispose: () => void;
}

function makeBevelBox(w: number, h: number, d: number, bevel = 0.022): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - bevel, hh = h * 0.5 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.01, d - bevel * 2),
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  g.center();
  return g;
}

function buildAmmoCrate(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  bodyMat: THREE.Material, trimMat: THREE.Material, claspMat: THREE.Material, stripeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); g.add(m); return m;
  };
  // Beveled main crate body flush with DECK_CRATE_SLOTS collider (1.18 x 1.08 x 0.88)
  add(makeBevelBox(1.16, 0.94, 0.84, 0.026), bodyMat, 0, 0.47, 0);
  // Overhanging beveled lid & recessed shadow seam
  add(makeBevelBox(1.19, 0.13, 0.88, 0.022), trimMat, 0, 1.01, 0);
  // Corner reinforcement bumpers
  const bumperGeo = makeBevelBox(0.09, 0.98, 0.09, 0.014);
  for (const sx of [-0.555, 0.555]) for (const sz of [-0.395, 0.395]) {
    add(bumperGeo, trimMat, sx, 0.49, sz);
  }
  // Recessed panel ribbing & tactical stencil stripe
  add(new THREE.BoxGeometry(0.92, 0.07, 0.85), stripeMat, 0, 0.56, 0);
  for (const cx of [-0.30, 0.30]) {
    add(makeBevelBox(0.08, 0.14, 0.04, 0.008), claspMat, cx, 0.90, 0.435);
    add(makeBevelBox(0.08, 0.14, 0.04, 0.008), claspMat, cx, 0.90, -0.435);
  }
  for (const hx of [-0.40, 0.40]) {
    add(makeBevelBox(0.035, 0.04, 0.24, 0.008), claspMat, hx, 1.085, 0);
  }
  return g;
}

function buildArmoredBulkhead(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  plateMat: THREE.Material, darkMat: THREE.Material, boltMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); g.add(m); return m;
  };
  // Angled waist-high armored steel shield matching collider bounds (1.18 x 1.08 x 0.88)
  const s = new THREE.Shape();
  s.moveTo(-0.42, 0); s.lineTo(0.42, 0); s.lineTo(0.36, 0.96);
  s.lineTo(0.18, 1.08); s.lineTo(-0.18, 1.08); s.lineTo(-0.34, 0.72); s.closePath();
  const shieldGeo = new THREE.ExtrudeGeometry(s, {
    depth: 1.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2,
  });
  shieldGeo.translate(0, 0, -0.56); shieldGeo.rotateY(Math.PI / 2);
  add(shieldGeo, plateMat, 0, 0, 0);
  // Top armor brow & diamond-plate base plinth
  add(makeBevelBox(1.18, 0.08, 0.86, 0.015), darkMat, 0, 0.04, 0);
  add(makeBevelBox(1.18, 0.14, 0.42, 0.018), darkMat, 0, 1.01, 0.08);
  // Armored bolt studs along front face
  for (let i = -2; i <= 2; i++) {
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.035, 6).rotateX(Math.PI / 2), boltMat, i * 0.22, 0.78, 0.37);
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.035, 6).rotateX(Math.PI / 2), boltMat, i * 0.22, 0.26, 0.41);
  }
  return g;
}

function buildBollardLathe(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.14, 0.05), new THREE.Vector2(0.105, 0.09),
    new THREE.Vector2(0.105, 0.28), new THREE.Vector2(0.145, 0.33),
    new THREE.Vector2(0.145, 0.38), new THREE.Vector2(0.09, 0.41), new THREE.Vector2(0.0, 0.41),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

function buildNavalRhib(
  trk: <T extends { dispose: () => void }>(x: T) => T,
  hullMat: THREE.Material, tubeMat: THREE.Material, darkMat: THREE.Material, steelMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m;
  };
  // Curved fiberglass hull footprint extruded upward with soft bevel
  const hs = new THREE.Shape();
  hs.moveTo(-0.56, -1.15); hs.quadraticCurveTo(-0.62, 0.35, -0.34, 1.38);
  hs.quadraticCurveTo(0, 1.88, 0.34, 1.38);
  hs.quadraticCurveTo(0.62, 0.35, 0.56, -1.15); hs.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hs, {
    depth: 0.34, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  add(hullGeo, hullMat, 0, 0.20, 0);

  // Continuous dark rubber sponson tube wrapping around the hull perimeter
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.58, 0.22, 1.18), new THREE.Vector3(-0.62, 0.22, -0.10),
    new THREE.Vector3(-0.48, 0.26, -1.25), new THREE.Vector3(0, 0.32, -1.86),
    new THREE.Vector3(0.48, 0.26, -1.25), new THREE.Vector3(0.62, 0.22, -0.10),
    new THREE.Vector3(0.58, 0.22, 1.18),
  ]);
  add(new THREE.TubeGeometry(curve, 24, 0.175, 10, false), tubeMat, 0, 0, 0);
  add(makeBevelBox(1.16, 0.24, 0.22, 0.04), tubeMat, 0, 0.22, 1.24);

  // Mini helm console, angled windscreen & outboard motor block
  add(makeBevelBox(0.46, 0.44, 0.38, 0.03), hullMat, 0, 0.38, -0.12);
  add(makeBevelBox(0.44, 0.22, 0.04, 0.008), darkMat, 0, 0.66, -0.24, -0.24);
  add(makeBevelBox(0.28, 0.38, 0.22, 0.02), darkMat, 0, 0.24, 1.38);

  // Beveled steel davit cradles beneath the RHIB
  for (const dz of [-0.85, 0.85]) {
    add(makeBevelBox(1.24, 0.12, 0.16, 0.016), steelMat, 0, -0.22, dz);
    add(makeBevelBox(0.12, 0.60, 0.14, 0.016), steelMat, -0.66, -0.02, dz);
    add(makeBevelBox(0.12, 0.60, 0.14, 0.016), steelMat, 0.66, -0.02, dz);
  }
  return g;
}

/**
 * Builds beveled naval steel ammo crates, angled armored cover bulkheads,
 * turned LatheGeometry bollards, armored deck vents, and grey/off-white RHIB
 * rescue boats wrapped in shared navalPbr.ts materials.
 */
export function buildWarshipDeckProps(deckY: number, crateSlots: readonly [number, number][]): WarshipDeckProps {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.name = 'warship_deck_props';

  const oliveMat = getHullSteelMat({ color: 0x515b4d, roughness: 0.72, metalness: 0.28, normalScale: 0.65 });
  const deckMat = getDeckMetalMat({ color: 0x525f6c, roughness: 0.68, metalness: 0.40, normalScale: 0.62 });
  const darkMat = getDiamondPlateMat({ color: 0x2c343e, roughness: 0.58, metalness: 0.58, normalScale: 0.70 });
  const claspMat = getGunmetalMat({ color: 0x8a99a8, roughness: 0.30, metalness: 0.86, normalScale: 0.40 });
  const stripeMat = getHullSteelMat({ color: 0xa69454, roughness: 0.72, metalness: 0.16, normalScale: 0.35 });
  const rhibHullMat = getHullSteelMat({ color: 0xa4aeb8, roughness: 0.52, metalness: 0.20, normalScale: 0.35 });
  const rhibTubeMat = getDeckMetalMat({ color: 0x2d353e, roughness: 0.86, metalness: 0.08, normalScale: 0.45 });

  // 1. Beveled cover crates & angled armored bulkheads matching DECK_CRATE_SLOTS
  crateSlots.forEach(([x, z], i) => {
    const prop = i % 2 === 0
      ? buildAmmoCrate(trk, i === 0 ? oliveMat : deckMat, darkMat, claspMat, stripeMat)
      : buildArmoredBulkhead(trk, deckMat, darkMat, claspMat);
    prop.position.set(x, deckY, z);
    root.add(prop);
  });

  // 2. Turned LatheGeometry twin mooring bollards & beveled deck vents
  const bollardGeo = trk(buildBollardLathe());
  const baseGeo = trk(makeBevelBox(0.36, 0.08, 0.60, 0.014));
  for (const bz of [4.8, 10.6, 16.4]) {
    for (const bx of [-3.35, 3.35]) {
      const base = new THREE.Mesh(baseGeo, darkMat); base.position.set(bx, deckY + 0.04, bz);
      const b1 = new THREE.Mesh(bollardGeo, claspMat); b1.position.set(bx, deckY + 0.06, bz - 0.15);
      const b2 = new THREE.Mesh(bollardGeo, claspMat); b2.position.set(bx, deckY + 0.06, bz + 0.15);
      root.add(base, b1, b2);
    }
  }
  const ventBodyGeo = trk(makeBevelBox(0.56, 0.62, 0.92, 0.024));
  const ventCapGeo = trk(makeBevelBox(0.64, 0.10, 1.00, 0.018));
  for (const sx of [-3.15, 3.15]) {
    const vent = new THREE.Mesh(ventBodyGeo, deckMat); vent.position.set(sx, deckY + 0.31, 0.4);
    const cap = new THREE.Mesh(ventCapGeo, darkMat); cap.position.set(sx, deckY + 0.64, 0.4);
    root.add(vent, cap);
  }

  // 3. Curved-hull naval RHIB rescue boats replacing the orange capsule lifeboats
  for (const side of [-1, 1]) {
    const rhib = buildNavalRhib(trk, rhibHullMat, rhibTubeMat, darkMat, deckMat);
    rhib.position.set(side * 3.65, 4.2, 4.4);
    root.add(rhib);
  }

  // 4. Perimeter safety railings, deckhouse portholes/doors/pipes & smokestack louvers/ladder/soot
  const superDetail = buildWarshipSuperstructure(deckY);
  root.add(superDetail.root);
  const deckPolish = attachDeckDetailPolish(root, crateSlots, deckY);

  function hideOrangeBoats(ship: any): Array<{ obj: THREE.Object3D; vis: boolean }> {
    const saved: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    const stern = ship?.parts?.stern;
    if (!stern) return saved;
    stern.traverse((o: any) => {
      if (!o.isMesh || o.geometry?.type !== 'CapsuleGeometry') return;
      if (Math.abs(Math.abs(o.position.x) - 3.65) < 0.85 && Math.abs(o.position.z - 4.4) < 1.2) {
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
      deckPolish.dispose();
      superDetail.dispose();
      if (root.parent) root.parent.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
