import * as THREE from 'three';

export type HullUpgradeKey = 'sub_armor' | 'torpedo_bay' | 'sonar_decoys' | 'escape_pods';
export const HULL_KEYS: readonly HullUpgradeKey[] = ['sub_armor', 'torpedo_bay', 'sonar_decoys', 'escape_pods'];

export interface UpgradeMatPack {
  steelMat: THREE.Material; armorMat: THREE.Material; deckMat: THREE.Material;
  hazardMat: THREE.Material; cyanGlowMat: THREE.Material; amberGlowMat: THREE.Material;
  blueGlowMat: THREE.Material; seamEmissiveMat: THREE.Material;
}

function addBox(grp: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, geoList: THREE.BufferGeometry[], rx = 0, ry = 0, rz = 0): void {
  const g = new THREE.BoxGeometry(w, h, d); geoList.push(g);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = false; m.receiveShadow = true; m.userData.origMat = mat; grp.add(m);
}
function addCyl(grp: THREE.Group, rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material, geoList: THREE.BufferGeometry[], rx = 0): void {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg); geoList.push(g);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  m.userData.origMat = mat; grp.add(m);
}
function addTorus(grp: THREE.Group, r: number, t: number, rs: number, ts: number, x: number, y: number, z: number, mat: THREE.Material, geoList: THREE.BufferGeometry[], rx = 0): void {
  const g = new THREE.TorusGeometry(r, t, rs, ts); geoList.push(g);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z);
  if (rx) m.rotation.x = rx;
  m.userData.origMat = mat; grp.add(m);
}

/** Builds all Lv 1-5 modular bolted-on submarine hull hardware tiers with exact hull seating. */
export function buildAllUpgradeTiers(root: THREE.Group, mp: UpgradeMatPack, geos: THREE.BufferGeometry[]) {
  const tiers: Record<HullUpgradeKey, THREE.Group[]> = { sub_armor: [], torpedo_bay: [], sonar_decoys: [], escape_pods: [] };
  let radarBar: THREE.Group | null = null;
  const mkLvl = (key: HullUpgradeKey): THREE.Group => {
    const g = new THREE.Group(); g.visible = false; tiers[key].push(g); root.add(g); return g;
  };

  // --- SUB ARMOR (Mid-Hull Flanks & Conning Tower Collar) ---
  const sa1 = mkLvl('sub_armor');
  for (const z of [-9.5, -6.5, -3.5]) {
    addBox(sa1, 0.22, 1.55, 0.42, -3.02, 0.55, z, mp.armorMat, geos, 0, 0, -0.18);
    addBox(sa1, 0.22, 1.55, 0.42, 3.02, 0.55, z, mp.armorMat, geos, 0, 0, 0.18);
  }
  const sa2 = mkLvl('sub_armor');
  for (const z of [-0.5, 2.5, 5.0]) {
    addBox(sa2, 0.22, 1.55, 0.42, -3.02, 0.55, z, mp.armorMat, geos, 0, 0, -0.18);
    addBox(sa2, 0.22, 1.55, 0.42, 3.02, 0.55, z, mp.armorMat, geos, 0, 0, 0.18);
  }
  const sa3 = mkLvl('sub_armor');
  addBox(sa3, 0.28, 1.35, 11.2, -3.14, 0.62, -3.8, mp.steelMat, geos, 0, 0, -0.22);
  addBox(sa3, 0.28, 1.35, 11.2, 3.14, 0.62, -3.8, mp.steelMat, geos, 0, 0, 0.22);
  const sa4 = mkLvl('sub_armor');
  addBox(sa4, 2.75, 0.26, 0.34, -2.08, 5.28, -7.12, mp.armorMat, geos);
  addBox(sa4, 2.75, 0.26, 0.34, 2.08, 5.28, -7.12, mp.armorMat, geos);
  addBox(sa4, 0.32, 0.38, 10.6, -3.22, -0.32, -3.8, mp.armorMat, geos);
  addBox(sa4, 0.32, 0.38, 10.6, 3.22, -0.32, -3.8, mp.armorMat, geos);
  const sa5 = mkLvl('sub_armor');
  addBox(sa5, 2.48, 0.72, 7.65, 0, 3.68, -5.8, mp.armorMat, geos);
  addBox(sa5, 0.10, 0.10, 10.8, -3.28, 0.68, -3.8, mp.seamEmissiveMat, geos);
  addBox(sa5, 0.10, 0.10, 10.8, 3.28, 0.68, -3.8, mp.seamEmissiveMat, geos);
  addBox(sa5, 2.54, 0.08, 7.72, 0, 4.02, -5.8, mp.seamEmissiveMat, geos);

  // --- TORPEDO & MISSILE BAY (Bow Nose & Dorsal Deck VLS) ---
  const tb1 = mkLvl('torpedo_bay');
  for (const sx of [-1, 1]) addTorus(tb1, 0.56, 0.085, 8, 16, sx * 1.48, 0.75, -18.35, mp.armorMat, geos);
  const tb2 = mkLvl('torpedo_bay');
  for (const sx of [-1, 1]) addTorus(tb2, 0.56, 0.085, 8, 16, sx * 1.38, -0.45, -18.5, mp.armorMat, geos);
  addBox(tb2, 2.1, 0.24, 2.2, 0, -1.65, -19.2, mp.steelMat, geos, -0.18);
  const tb3 = mkLvl('torpedo_bay');
  addBox(tb3, 1.95, 0.26, 1.75, 0, 3.52, -11.5, mp.armorMat, geos);
  addBox(tb3, 0.72, 0.14, 1.35, -0.46, 3.68, -11.5, mp.deckMat, geos);
  addBox(tb3, 0.72, 0.14, 1.35, 0.46, 3.68, -11.5, mp.deckMat, geos);
  const tb4 = mkLvl('torpedo_bay');
  addBox(tb4, 1.95, 0.26, 1.75, 0, 3.52, -13.55, mp.armorMat, geos);
  addBox(tb4, 0.72, 0.14, 1.35, -0.46, 3.68, -13.55, mp.deckMat, geos);
  addBox(tb4, 0.72, 0.14, 1.35, 0.46, 3.68, -13.55, mp.deckMat, geos);
  const tb5 = mkLvl('torpedo_bay');
  addBox(tb5, 2.26, 0.46, 4.35, 0, 3.66, -12.52, mp.steelMat, geos);
  addBox(tb5, 0.12, 0.10, 4.15, -1.12, 3.84, -12.52, mp.amberGlowMat, geos);
  addBox(tb5, 0.12, 0.10, 4.15, 1.12, 3.84, -12.52, mp.amberGlowMat, geos);

  // --- SONAR & DECOYS (Bow Dome, Mast & Aft Pods) ---
  const sn1 = mkLvl('sonar_decoys');
  addTorus(sn1, 1.30, 0.085, 8, 28, 0, 0, -21.2, mp.armorMat, geos);
  const sn2 = mkLvl('sonar_decoys');
  addBox(sn2, 1.45, 0.14, 0.22, 0, 9.25, -4.1, mp.steelMat, geos);
  addCyl(sn2, 0.08, 0.10, 0.55, 8, -0.68, 9.52, -4.1, mp.armorMat, geos);
  addCyl(sn2, 0.08, 0.10, 0.55, 8, 0.68, 9.52, -4.1, mp.armorMat, geos);
  const sn3 = mkLvl('sonar_decoys');
  for (const sx of [-1, 1]) {
    addCyl(sn3, 0.28, 0.28, 2.15, 10, sx * 2.95, 0.55, 8.6, mp.armorMat, geos, Math.PI / 2);
    addTorus(sn3, 0.30, 0.05, 6, 12, sx * 2.95, 0.55, 7.65, mp.hazardMat, geos);
  }
  const sn4 = mkLvl('sonar_decoys');
  radarBar = new THREE.Group(); radarBar.position.set(-0.32, 10.12, -5.8); sn4.add(radarBar);
  addBox(radarBar, 1.65, 0.16, 0.18, 0, 0, 0, mp.steelMat, geos);
  addBox(radarBar, 0.26, 0.28, 0.26, 0, -0.18, 0, mp.armorMat, geos);
  const sn5 = mkLvl('sonar_decoys');
  for (const sx of [-1, 1]) {
    addBox(sn5, 0.62, 0.18, 2.35, sx * 3.12, -0.35, -14.8, mp.armorMat, geos);
    addBox(sn5, 0.12, 0.22, 2.05, sx * 3.42, -0.35, -14.8, mp.cyanGlowMat, geos);
  }
  addTorus(sn5, 0.29, 0.045, 8, 18, 0.34, 9.65, -5.1, mp.cyanGlowMat, geos, Math.PI / 2);

  // --- ESCAPE POD BOOSTERS (Aft Escape Bay Housing) ---
  const ep1 = mkLvl('escape_pods');
  addBox(ep1, 0.16, 0.52, 5.95, -1.24, 3.62, 2.8, mp.armorMat, geos);
  addBox(ep1, 0.16, 0.52, 5.95, 1.24, 3.62, 2.8, mp.armorMat, geos);
  const ep2 = mkLvl('escape_pods');
  addBox(ep2, 2.66, 0.12, 0.24, 0, 3.86, 0.18, mp.hazardMat, geos);
  addBox(ep2, 2.66, 0.12, 0.24, 0, 3.86, 5.42, mp.hazardMat, geos);
  const ep3 = mkLvl('escape_pods');
  for (const sx of [-1, 1]) addCyl(ep3, 0.34, 0.42, 2.35, 12, sx * 1.48, 3.68, 4.1, mp.steelMat, geos, Math.PI / 2);
  const ep4 = mkLvl('escape_pods');
  for (const sx of [-1, 1]) addBox(ep4, 0.46, 0.28, 1.65, sx * 1.18, 3.55, 3.85, mp.armorMat, geos);
  const ep5 = mkLvl('escape_pods');
  for (const sx of [-1, 1]) {
    addTorus(ep5, 0.38, 0.08, 8, 16, sx * 1.48, 3.68, 5.26, mp.armorMat, geos);
    addCyl(ep5, 0.28, 0.22, 0.28, 12, sx * 1.48, 3.68, 5.38, mp.blueGlowMat, geos, Math.PI / 2);
  }
  return { tiers, radarBar };
}
