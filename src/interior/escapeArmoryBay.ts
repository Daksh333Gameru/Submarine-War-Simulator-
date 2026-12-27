import * as THREE from 'three';
import { createEscapeCapsuleModel, type CapsuleStatus, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';

export const POD_X_POSITIONS = [-1.62, -0.54, 0.54, 1.62] as const;
export const POD_Z_POS = 20.15;
export const RACK_RIFLE_POSITIONS: ReadonlyArray<[number, number, number]> = [
  [-2.14, 1.38, 16.05],
  [-2.14, 1.38, 16.65],
  [-2.14, 1.38, 17.25],
  [-2.14, 1.38, 17.85],
];

export interface EscapeArmoryBay {
  root: THREE.Group;
  rackRifles: THREE.Group[];
  capsules: EscapeCapsuleModel[];
  setRackRifleVisible: (idx: number, visible: boolean) => void;
  setPodDoorOpen: (idx: number, open01: number) => void;
  setPodStatus: (idx: number, status: CapsuleStatus) => void;
  setAlertMode: (redAlert: boolean) => void;
  resetBay: () => void;
  dispose: () => void;
}

function makeLabelTexture(text: string, bg: string, fg: string, border = '#f0b429'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = border; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = fg; ctx.font = 'bold 30px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeHazardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eab308'; ctx.fillRect(0, 0, 256, 32);
    ctx.fillStyle = '#18181b';
    for (let x = -32; x < 288; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x + 16, 32); ctx.lineTo(x + 32, 0); ctx.lineTo(x + 16, 0); ctx.closePath(); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(3, 1); tex.needsUpdate = true;
  return tex;
}

function buildWallRifle(trk: <T extends { dispose: () => void }>(x: T) => T, gunMat: THREE.Material, stockMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(trk(new THREE.BoxGeometry(0.055, 0.11, 0.44)), gunMat);
  const barrel = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.016, 0.018, 0.34, 8)), gunMat);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.34);
  const stock = new THREE.Mesh(trk(new THREE.BoxGeometry(0.048, 0.12, 0.24)), stockMat);
  stock.position.set(0, -0.02, 0.31);
  const mag = new THREE.Mesh(trk(new THREE.BoxGeometry(0.036, 0.16, 0.075)), stockMat);
  mag.position.set(0, -0.10, -0.04); mag.rotation.x = 0.2;
  const optic = new THREE.Mesh(trk(new THREE.BoxGeometry(0.04, 0.05, 0.12)), stockMat);
  optic.position.set(0, 0.08, 0.02);
  g.add(body, barrel, stock, mag, optic);
  // Orient vertically hanging on the steel rack hooks
  g.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  return g;
}

/**
 * Builds the walkable Armory & 4-Capsule Emergency Escape Bay extending aft of
 * the Engine Room (Z: +14.2 to +21.8). Features bolted wall-mounted gun rack
 * with 4 individually toggleable rifles, ammo crates/helmets, and 4 side-by-side
 * numbered pressurized launch pods (`POD 01` - `POD 04`).
 */
export function createEscapeArmoryBay(textures: any): EscapeArmoryBay {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'escape_armory_bay';

  const hullMat = trk(new THREE.MeshStandardMaterial({
    map: textures.wallMap, normalMap: textures.wallNormal, normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: textures.wallRoughness, color: 0x9aa9b6, roughness: 0.72, metalness: 0.54, side: THREE.BackSide,
  }));
  const deckMat = trk(new THREE.MeshPhysicalMaterial({
    map: textures.deckMap, normalMap: textures.deckNormal, normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: textures.deckRoughness, roughness: 0.65, metalness: 0.72, clearcoat: 0.4, clearcoatRoughness: 0.24,
  }));
  const steelMat = trk(new THREE.MeshStandardMaterial({ color: 0x5c6c7a, roughness: 0.48, metalness: 0.68 }));
  const darkMat = trk(new THREE.MeshStandardMaterial({ color: 0x222c36, roughness: 0.5, metalness: 0.72 }));
  const gunMat = trk(new THREE.MeshStandardMaterial({ color: 0x394552, roughness: 0.28, metalness: 0.88 }));
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89542, roughness: 0.24, metalness: 0.9 }));
  const crateMat = trk(new THREE.MeshStandardMaterial({ color: 0x3f4f3c, roughness: 0.78, metalness: 0.2 }));
  const pipeRedMat = trk(new THREE.MeshStandardMaterial({ color: 0x992b26, roughness: 0.36, metalness: 0.48 }));
  const pipeYellowMat = trk(new THREE.MeshStandardMaterial({ color: 0xb88620, roughness: 0.36, metalness: 0.46 }));
  const stripMat = trk(new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xffe4b8, emissiveIntensity: 2.1, roughness: 0.16,
  }));
  const hazardMat = trk(new THREE.MeshStandardMaterial({ map: trk(makeHazardTexture()), roughness: 0.55, metalness: 0.18 }));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, shadow = true) => {
    const m = new THREE.Mesh(trk(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = shadow; m.receiveShadow = shadow;
    root.add(m); return m;
  };

  // 1. Cylindrical Pressure Hull Extension (Z: 14.2 -> 21.8, length 7.6m)
  add(new THREE.CylinderGeometry(3.25, 3.25, 7.8, 36, 1, true), hullMat, 0, 1.55, 18.0, Math.PI / 2, 0, 0, false);
  add(new THREE.BoxGeometry(5.6, 0.16, 7.8), deckMat, 0, -0.08, 18.0, 0, 0, 0, false);
  add(new THREE.CircleGeometry(3.3, 28), steelMat, 0, 1.55, 21.8, 0, Math.PI, 0, true);

  // Structural ribs, overhead emergency strip lights & red/yellow piping
  const ribGeo = trk(new THREE.TorusGeometry(3.16, 0.11, 10, 28, Math.PI * 1.45));
  for (const rz of [15.6, 18.0, 20.4]) {
    const rib = new THREE.Mesh(ribGeo, darkMat);
    rib.position.set(0, 1.55, rz); rib.rotation.z = -Math.PI * 0.225;
    root.add(rib);
    add(new THREE.BoxGeometry(0.42, 0.1, 1.5), darkMat, 0, 4.46, rz, 0, 0, 0, false);
    add(new THREE.BoxGeometry(0.28, 0.05, 1.32), stripMat, 0, 4.41, rz, 0, 0, 0, false);
  }
  add(new THREE.CylinderGeometry(0.06, 0.06, 7.5, 10), pipeRedMat, -2.35, 3.15, 18.0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.05, 0.05, 7.5, 10), pipeYellowMat, -2.18, 3.32, 18.0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.06, 0.06, 7.5, 10), gunMat, 2.35, 3.15, 18.0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.05, 0.05, 7.5, 10), pipeYellowMat, 2.18, 3.32, 18.0, Math.PI / 2);

  // Doorway header sign inside Escape Bay & Armory wall sign
  const baySignMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeLabelTexture('ESCAPE BAY', '#111827', '#facc15')) }));
  add(new THREE.PlaneGeometry(1.5, 0.36), baySignMat, 0, 2.52, 14.38, 0, 0, 0, false);
  const armorySignMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeLabelTexture('ARMORY', '#1f2937', '#fbbf24')) }));
  add(new THREE.PlaneGeometry(1.35, 0.32), armorySignMat, -2.36, 2.28, 16.95, 0, Math.PI / 2, 0, false);

  // 2. Wall-Mounted Armory Gun Rack (Port wall X = -2.32, Z = 15.6..18.3)
  add(new THREE.BoxGeometry(0.18, 1.55, 2.65), darkMat, -2.34, 1.25, 16.95);
  add(new THREE.BoxGeometry(0.46, 0.08, 2.65), steelMat, -2.18, 0.72, 16.95);
  add(new THREE.BoxGeometry(0.12, 0.08, 2.62), brassMat, -2.23, 1.68, 16.95);
  const rackRifles: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const [rx, ry, rz] = RACK_RIFLE_POSITIONS[i];
    const rifle = buildWallRifle(trk, gunMat, darkMat);
    rifle.position.set(rx, ry, rz);
    root.add(rifle);
    rackRifles.push(rifle);
    // Steel gun hook peg
    add(new THREE.BoxGeometry(0.12, 0.04, 0.04), brassMat, -2.24, 1.62, rz, 0, 0, 0, false);
  }
  // Ammo crates & tactical helmets on lower shelf
  for (let i = 0; i < 3; i++) {
    add(new THREE.BoxGeometry(0.42, 0.28, 0.62), crateMat, -2.12, 0.14, 16.0 + i * 0.92);
    add(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), gunMat, -2.12, 0.78, 16.1 + i * 0.85);
  }

  // 3. 4 Side-by-Side Recessed Launch Bays + Emergency Escape Capsules (POD 01..04)
  add(new THREE.BoxGeometry(4.65, 0.12, 0.22), hazardMat, 0, 0.06, 19.38, 0, 0, 0, false);
  add(new THREE.BoxGeometry(4.65, 0.22, 1.45), darkMat, 0, 0.11, 20.22);
  add(new THREE.BoxGeometry(4.75, 0.26, 0.45), steelMat, 0, 2.52, 19.72);
  for (const dx of [-2.22, -1.08, 0, 1.08, 2.22]) {
    add(new THREE.BoxGeometry(0.12, 2.45, 0.95), darkMat, dx, 1.28, 20.25);
  }

  const capsules: EscapeCapsuleModel[] = [];
  for (let i = 0; i < 4; i++) {
    const px = POD_X_POSITIONS[i];
    const cap = createEscapeCapsuleModel(0.96);
    cap.root.position.set(px, 0.18, POD_Z_POS);
    cap.root.rotation.y = Math.PI; // Face forward (-Z) into the room & camera
    cap.setDoorOpen(1.0); // Open standby awaiting crew
    cap.setStatus('standby');
    root.add(cap.root);
    capsules.push(cap);

    const lblMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeLabelTexture(`POD 0${i + 1}`, '#111827', '#f8fafc', '#eab308')) }));
    add(new THREE.PlaneGeometry(0.84, 0.22), lblMat, px, 2.52, 19.48, 0, Math.PI, 0, false);
  }

  // Starboard emergency gear bench & spare O2 tanks
  add(new THREE.BoxGeometry(0.58, 0.48, 2.3), steelMat, 2.24, 0.24, 16.9);
  for (let i = 0; i < 3; i++) {
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.95, 10), pipeYellowMat, 2.24, 0.95, 16.2 + i * 0.72);
  }

  const resetBay = () => {
    for (let i = 0; i < 4; i++) {
      rackRifles[i].visible = true;
      capsules[i].setDoorOpen(1.0);
      capsules[i].setStatus('standby');
    }
  };

  return {
    root,
    rackRifles,
    capsules,
    setRackRifleVisible: (idx, vis) => { if (rackRifles[idx]) rackRifles[idx].visible = vis; },
    setPodDoorOpen: (idx, open01) => { capsules[idx]?.setDoorOpen(open01); },
    setPodStatus: (idx, status) => { capsules[idx]?.setStatus(status); },
    setAlertMode: (redAlert) => {
      stripMat.emissive.setHex(redAlert ? 0xff2a20 : 0xffe4b8);
      stripMat.emissiveIntensity = redAlert ? 2.6 : 2.1;
    },
    resetBay,
    dispose() {
      capsules.forEach((c) => c.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}
