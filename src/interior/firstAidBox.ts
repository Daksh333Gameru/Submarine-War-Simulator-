import * as THREE from 'three';
import { getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';

export const FIRST_AID_WORLD_POS = { x: 2.44, y: 1.44, z: 15.06 } as const;
const INTERACT_RANGE_M = 2.25, DOOR_OPEN_RAD = (95 * Math.PI) / 180;
const MAX_MEDKIT_SLOTS = 3, MAX_BANDAGE_SLOTS = 6;

export interface FirstAidBox {
  root: THREE.Group;
  isOpen: () => boolean;
  isNear: (px: number, pz: number) => boolean;
  setOpen: (open: boolean) => void;
  syncStock: (medkits: number, bandages: number, maxMedkits: number, maxBandages: number) => void;
  update: (dt: number) => void;
  reset: () => void;
  dispose: () => void;
}

function makeBevelBox(w: number, h: number, d: number, bevel = 0.008): THREE.ExtrudeGeometry {
  const hw = Math.max(0.004, w * 0.5 - bevel), hh = Math.max(0.004, h * 0.5 - bevel);
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.004, d - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  g.center(); return g;
}

function makeHeaderLabel(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, 256, 56);
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 50);
    ctx.fillStyle = '#991b1b'; ctx.font = 'bold 28px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('FIRST AID', 128, 30);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; return tex;
}

/**
 * Physical wall-mounted naval First Aid Box for the Escape Bay (Gun Room).
 * Uses brushed off-white steel, rubber gasket, recessed red cross, emissive LED
 * (zero extra lights), swinging hinged door, and live visible 3D shelf stock.
 */
export function createFirstAidBox(): FirstAidBox {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
  const root = new THREE.Group(); root.name = 'escape_bay_first_aid_box';
  root.position.set(FIRST_AID_WORLD_POS.x, FIRST_AID_WORLD_POS.y, FIRST_AID_WORLD_POS.z);
  root.rotation.y = -Math.PI / 2; // Front faces port (-X) toward Escape Bay walkway

  const shellMat = getHullSteelMat({ color: 0xe6ecf2, roughness: 0.36, metalness: 0.38 });
  const innerMat = getHullSteelMat({ color: 0xc8d2dc, roughness: 0.56, metalness: 0.25 });
  const darkMat = getGunmetalMat({ color: 0x26313c, roughness: 0.48, metalness: 0.72 });
  const gasketMat = trk(new THREE.MeshStandardMaterial({ color: 0x161a1f, roughness: 0.92, metalness: 0.04 }));
  const chromeMat = trk(new THREE.MeshStandardMaterial({ color: 0xd0dce6, roughness: 0.2, metalness: 0.92 }));
  const redCrossMat = trk(new THREE.MeshStandardMaterial({ color: 0xc92525, roughness: 0.34, metalness: 0.14 }));
  const whiteMat = trk(new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.62, metalness: 0.05 }));
  const tapeMat = trk(new THREE.MeshStandardMaterial({ color: 0x0ea5a4, roughness: 0.52, metalness: 0.08 }));
  const ledMat = trk(new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.2, roughness: 0.16, metalness: 0.1 }));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = root, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };

  // Floor-to-hull stanchion & backing plate so cabinet is solidly mounted
  add(new THREE.BoxGeometry(0.14, 2.28, 0.08), darkMat, 0, -0.32, -0.05);
  add(new THREE.BoxGeometry(0.62, 0.72, 0.04), darkMat, 0, 0.0, -0.02);
  add(new THREE.BoxGeometry(0.18, 0.05, 0.28), darkMat, 0, -1.42, -0.05);

  // Recessed hollow cabinet shell (W 0.56 x H 0.64 x D 0.24) + inner shelf divider
  add(makeBevelBox(0.56, 0.032, 0.24, 0.006), shellMat, 0, 0.305, 0.12);
  add(makeBevelBox(0.56, 0.032, 0.24, 0.006), shellMat, 0, -0.305, 0.12);
  add(makeBevelBox(0.032, 0.62, 0.24, 0.006), shellMat, -0.265, 0, 0.12);
  add(makeBevelBox(0.032, 0.62, 0.24, 0.006), shellMat, 0.265, 0, 0.12);
  add(new THREE.BoxGeometry(0.52, 0.6, 0.024), innerMat, 0, 0, 0.014);
  add(makeBevelBox(0.50, 0.022, 0.2, 0.004), innerMat, 0, -0.015, 0.115);

  // Dark rubber gasket rim around cabinet mouth
  add(new THREE.BoxGeometry(0.535, 0.016, 0.016), gasketMat, 0, 0.292, 0.232);
  add(new THREE.BoxGeometry(0.535, 0.016, 0.016), gasketMat, 0, -0.292, 0.232);
  add(new THREE.BoxGeometry(0.016, 0.585, 0.016), gasketMat, -0.256, 0, 0.232);
  add(new THREE.BoxGeometry(0.016, 0.585, 0.016), gasketMat, 0.256, 0, 0.232);

  // Header sign + emissive status LED bezel (always visible when open or closed)
  const labelMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeHeaderLabel()) }));
  add(new THREE.PlaneGeometry(0.42, 0.095), labelMat, -0.04, 0.39, 0.18);
  add(new THREE.BoxGeometry(0.056, 0.056, 0.045), darkMat, 0.22, 0.39, 0.17);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.024, 12), ledMat, 0.22, 0.39, 0.198, root, Math.PI / 2);

  // Live visible 3D Medkit cases on upper shelf (up to 3)
  const medkitSlots: THREE.Group[] = [];
  const mkGeo = trk(makeBevelBox(0.135, 0.18, 0.125, 0.008)), mkHandleGeo = trk(new THREE.BoxGeometry(0.06, 0.018, 0.022));
  const mkCrossV = trk(new THREE.BoxGeometry(0.022, 0.078, 0.008)), mkCrossH = trk(new THREE.BoxGeometry(0.078, 0.022, 0.008));
  for (let i = 0; i < MAX_MEDKIT_SLOTS; i++) {
    const g = new THREE.Group(); g.position.set(-0.155 + i * 0.155, 0.092, 0.115);
    const body = new THREE.Mesh(mkGeo, redCrossMat), hnd = new THREE.Mesh(mkHandleGeo, chromeMat); hnd.position.set(0, 0.098, 0);
    const cv = new THREE.Mesh(mkCrossV, whiteMat); cv.position.set(0, 0, 0.064);
    const ch = new THREE.Mesh(mkCrossH, whiteMat); ch.position.set(0, 0, 0.064);
    g.add(body, hnd, cv, ch); root.add(g); medkitSlots.push(g);
  }

  // Live visible 3D rolled Bandage packs on lower shelf (up to 6)
  const bandageSlots: THREE.Group[] = [];
  const bdGeo = trk(new THREE.CylinderGeometry(0.036, 0.036, 0.115, 12)), bdTapeGeo = trk(new THREE.CylinderGeometry(0.038, 0.038, 0.022, 12));
  for (let i = 0; i < MAX_BANDAGE_SLOTS; i++) {
    const g = new THREE.Group();
    g.position.set(-0.15 + (i % 3) * 0.15, -0.22 + Math.floor(i / 3) * 0.088, 0.12); g.rotation.x = Math.PI / 2;
    g.add(new THREE.Mesh(bdGeo, whiteMat), new THREE.Mesh(bdTapeGeo, tapeMat)); root.add(g); bandageSlots.push(g);
  }

  // Hinged beveled swinging door pivoted on +X edge (swings outward cleanly ~95 deg)
  const doorPivot = new THREE.Group(); doorPivot.position.set(0.268, 0, 0.242); root.add(doorPivot);
  add(makeBevelBox(0.556, 0.625, 0.026, 0.007), shellMat, -0.268, 0, 0.01, doorPivot);
  add(new THREE.BoxGeometry(0.24, 0.24, 0.01), innerMat, -0.268, 0.04, 0.024, doorPivot);
  add(makeBevelBox(0.06, 0.185, 0.018, 0.003), redCrossMat, -0.268, 0.04, 0.03, doorPivot);
  add(makeBevelBox(0.185, 0.06, 0.018, 0.003), redCrossMat, -0.268, 0.04, 0.03, doorPivot);
  const hingeGeo = trk(new THREE.CylinderGeometry(0.014, 0.014, 0.068, 8));
  for (const hy of [-0.19, 0.19]) { const h = new THREE.Mesh(hingeGeo, darkMat); h.position.set(0.004, hy, -0.002); doorPivot.add(h); }
  add(new THREE.BoxGeometry(0.032, 0.115, 0.018), darkMat, -0.49, 0, 0.026, doorPivot);
  const latchLever = add(makeBevelBox(0.02, 0.088, 0.026, 0.004), chromeMat, -0.49, 0, 0.042, doorPivot);

  let targetOpen = false, openT = 0;
  function syncStock(medkits: number, bandages: number, maxMedkits: number, maxBandages: number) {
    for (let i = 0; i < MAX_MEDKIT_SLOTS; i++) medkitSlots[i].visible = i < medkits;
    for (let i = 0; i < MAX_BANDAGE_SLOTS; i++) bandageSlots[i].visible = i < bandages;
    const total = medkits + bandages, maxTotal = Math.max(1, maxMedkits + maxBandages);
    if (total <= 0) { ledMat.color.setHex(0x7f1d1d); ledMat.emissive.setHex(0x991b1b); ledMat.emissiveIntensity = 0.55; }
    else if (total < Math.ceil(maxTotal * 0.55) || (medkits <= 1 && maxMedkits >= 2)) { ledMat.color.setHex(0xf59e0b); ledMat.emissive.setHex(0xf59e0b); ledMat.emissiveIntensity = 1.9; }
    else { ledMat.color.setHex(0x22c55e); ledMat.emissive.setHex(0x22c55e); ledMat.emissiveIntensity = 2.2; }
  }
  function update(dt: number) {
    const goal = targetOpen ? 1 : 0;
    if (Math.abs(openT - goal) > 0.001) {
      openT = THREE.MathUtils.damp(openT, goal, 9.5, dt);
      doorPivot.rotation.y = openT * DOOR_OPEN_RAD; latchLever.rotation.z = openT * 0.42;
    }
  }
  function reset() { targetOpen = false; openT = 0; doorPivot.rotation.y = 0; latchLever.rotation.z = 0; }
  return {
    root, isOpen: () => targetOpen,
    isNear: (px: number, pz: number) => Math.hypot(px - FIRST_AID_WORLD_POS.x, pz - FIRST_AID_WORLD_POS.z) <= INTERACT_RANGE_M,
    setOpen: (open: boolean) => { targetOpen = open; }, syncStock, update, reset,
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}
