import * as THREE from 'three';
import { createEscapeCapsuleModel, type CapsuleStatus, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { getDiamondPlateMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { createFirstAidBox, type FirstAidBox } from './firstAidBox.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';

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
  firstAidBox: FirstAidBox;
  setRackRifleVisible: (idx: number, visible: boolean) => void;
  applyRackSkin: (skinId: string) => void;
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

/**
 * Builds the walkable Armory & 4-Capsule Emergency Escape Bay (Z: +14.2 to +21.8)
 * wrapped in shared navalPbr steel/diamond-plate/gunmetal with 4 toggleable
 * detailed 3rd-person carbines beside POD 01–04.
 */
export function createEscapeArmoryBay(_textures: any): EscapeArmoryBay {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'escape_armory_bay';

  const hullMat = getHullSteelMat({ color: 0x8e9eac, roughness: 0.72, metalness: 0.54, side: THREE.BackSide });
  const deckMat = getDiamondPlateMat({ color: 0x5c6874, roughness: 0.62, metalness: 0.64 });
  const steelMat = getHullSteelMat({ color: 0x5c6c7a, roughness: 0.50, metalness: 0.66 });
  const darkMat = getGunmetalMat({ color: 0x26313c, roughness: 0.50, metalness: 0.72 });
  const gunMat = getGunmetalMat({ color: 0x3b4754, roughness: 0.30, metalness: 0.86 });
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
  add(new THREE.CylinderGeometry(0.06, 0.06, 6.6, 10), pipeRedMat, -2.35, 3.15, 18.2, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.05, 0.05, 6.6, 10), pipeYellowMat, -2.18, 3.32, 18.2, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.06, 0.06, 6.6, 10), gunMat, 2.35, 3.15, 18.2, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.05, 0.05, 6.6, 10), pipeYellowMat, 2.18, 3.32, 18.2, Math.PI / 2);

  // Doorway header sign inside Escape Bay & Armory wall sign
  const baySignMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeLabelTexture('ESCAPE BAY', '#111827', '#facc15')) }));
  add(new THREE.PlaneGeometry(1.5, 0.36), baySignMat, 0, 2.52, 14.38, 0, 0, 0, false);
  const armorySignMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeLabelTexture('GUN ROOM', '#1f2937', '#fbbf24')) }));
  add(new THREE.PlaneGeometry(1.35, 0.32), armorySignMat, -2.36, 2.28, 16.95, 0, Math.PI / 2, 0, false);

  // 2. Wall-Mounted Armory Gun Rack (Port wall X = -2.32, Z = 15.6..18.3)
  add(new THREE.BoxGeometry(0.18, 1.55, 2.65), darkMat, -2.34, 1.25, 16.95);
  add(new THREE.BoxGeometry(0.46, 0.08, 2.65), steelMat, -2.18, 0.72, 16.95);
  add(new THREE.BoxGeometry(0.12, 0.08, 2.62), brassMat, -2.23, 1.68, 16.95);
  const rackRifles: THREE.Group[] = [];
  const rackCarbines: ThirdPersonCarbine[] = [];
  for (let i = 0; i < 4; i++) {
    const [rx, ry, rz] = RACK_RIFLE_POSITIONS[i];
    const c = createThirdPersonCarbine(1.02);
    // -PI/2 points carbine +Z barrel straight UP, clear of the 3 helmets seated at y=0.77
    c.root.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    c.root.position.set(rx, ry + 0.04, rz);
    root.add(c.root);
    rackRifles.push(c.root);
    rackCarbines.push(c);
    add(new THREE.BoxGeometry(0.14, 0.045, 0.05), steelMat, -2.23, 1.62, rz, 0, 0, 0, false);
    add(new THREE.BoxGeometry(0.16, 0.04, 0.08), darkMat, -2.21, 1.18, rz, 0, 0, 0, false);
    add(new THREE.BoxGeometry(0.04, 0.50, 0.04), steelMat, -2.27, 1.40, rz, 0, 0, 0, false);
  }
  // Subtle dark crevice-edge AO trim strips along wall-floor seams (grounds geometry even on Low)
  const aoStripMat = trk(new THREE.MeshBasicMaterial({ color: 0x05090e, transparent: true, opacity: 0.42, depthWrite: false }));
  add(new THREE.PlaneGeometry(0.32, 7.6), aoStripMat, -2.25, 0.008, 18.0, -Math.PI / 2, 0, 0, false);
  add(new THREE.PlaneGeometry(0.32, 7.6), aoStripMat, 2.25, 0.008, 18.0, -Math.PI / 2, 0, 0, false);
  // Ammo crates & sculpted curved ballistic helmets resting neatly on gear shelf
  const helmMat = trk(new THREE.MeshStandardMaterial({ color: 0x2c363e, roughness: 0.62, metalness: 0.28 }));
  const nvgMat = trk(new THREE.MeshStandardMaterial({ color: 0x11161c, roughness: 0.46, metalness: 0.68 }));
  for (let i = 0; i < 3; i++) {
    const hz = 16.0 + i * 0.88;
    add(new THREE.BoxGeometry(0.42, 0.28, 0.62), crateMat, -2.12, 0.14, 16.0 + i * 0.92);
    const hGrp = new THREE.Group();
    hGrp.position.set(-2.12, 0.77, hz);
    hGrp.rotation.y = Math.PI * 0.5 + (i - 1) * 0.18;
    const dome = new THREE.Mesh(trk(new THREE.SphereGeometry(0.135, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.58)), helmMat);
    dome.scale.set(0.95, 1.0, 1.12);
    const brim = new THREE.Mesh(trk(new THREE.TorusGeometry(0.132, 0.015, 7, 16)), darkMat);
    brim.rotation.x = Math.PI / 2; brim.scale.set(0.96, 1.12, 1); brim.position.y = 0.005;
    const nvg = new THREE.Mesh(trk(new THREE.BoxGeometry(0.055, 0.048, 0.032)), nvgMat);
    nvg.position.set(0, 0.055, 0.14);
    const earL = new THREE.Mesh(trk(new THREE.BoxGeometry(0.025, 0.075, 0.095)), darkMat);
    earL.position.set(-0.125, 0.02, -0.02);
    const earR = earL.clone(); earR.position.x = 0.125;
    hGrp.add(dome, brim, nvg, earL, earR);
    root.add(hGrp);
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

  // 4. Wall-Mounted Naval First Aid Box (Starboard side, clear of doorway, O2 bench & POD 01–04)
  const firstAidBox = createFirstAidBox();
  root.add(firstAidBox.root);

  const resetBay = () => {
    for (let i = 0; i < 4; i++) {
      rackRifles[i].visible = true;
      capsules[i].setDoorOpen(1.0);
      capsules[i].setStatus('standby');
    }
    firstAidBox.reset();
  };

  const applyRackSkin = (skinId: string) => {
    for (let i = 0; i < rackCarbines.length; i++) applySkinToThirdPersonCarbine(rackCarbines[i].root, skinId);
  };
  applyRackSkin(getEquippedSkinId());

  return {
    root,
    rackRifles,
    capsules,
    firstAidBox,
    setRackRifleVisible: (idx, vis) => { if (rackRifles[idx]) rackRifles[idx].visible = vis; },
    applyRackSkin,
    setPodDoorOpen: (idx, open01) => { capsules[idx]?.setDoorOpen(open01); },
    setPodStatus: (idx, status) => { capsules[idx]?.setStatus(status); },
    setAlertMode: (redAlert) => {
      stripMat.emissive.setHex(redAlert ? 0xff2a20 : 0xffe4b8);
      stripMat.emissiveIntensity = redAlert ? 2.6 : 2.1;
    },
    resetBay,
    dispose() {
      rackCarbines.forEach((c) => c.dispose());
      capsules.forEach((c) => c.dispose());
      firstAidBox.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
