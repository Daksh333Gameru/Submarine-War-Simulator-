import * as THREE from 'three';
import { createTacticalCarbineRig, type SmgRig } from './playerViewmodel.ts';

export type SmgViewmodel = SmgRig;

export interface GuardActor {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  visorMat: THREE.MeshBasicMaterial;
  muzzleMat: THREE.MeshBasicMaterial;
  hpBar: THREE.Mesh;
  hpBarMat: THREE.MeshBasicMaterial;
  bodyMats: THREE.MeshStandardMaterial[];
  localPos: THREE.Vector3;
  baseX: number;
  baseZ: number;
  hp: number;
  crewChipUsed: number;
  maxHp: number;
  alive: boolean;
  knockAge: number;
  burstTimer: number;
  telegraphTimer: number;
  recoil: number;
  peekPhase: number;
  hitFlash: number;
  dispose: () => void;
}

/** Shared tactical carbine/SMG viewmodel with two navy-sleeved gloved hands & real mag reload. */
export function createSmgViewmodel(): SmgViewmodel {
  return createTacticalCarbineRig();
}

/** PEGI-12 stylized armored tactical soldier with tapered armor, visor strip, rifle & recoil pivot. */
export function buildArmoredGuard(x: number, z: number, maxHp: number, idx: number): GuardActor {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(o: T): T => { disposables.push(o); return o; };

  const suitMat = track(new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.68, metalness: 0.28, transparent: true, opacity: 1 }));
  const armorMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4d60, roughness: 0.42, metalness: 0.62, transparent: true, opacity: 1 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x5c7084, roughness: 0.34, metalness: 0.72, transparent: true, opacity: 1 }));
  const visorMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 1 }));
  const muzzleMat = track(new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const hpBgMat = track(new THREE.MeshBasicMaterial({ color: 0x04121e, transparent: true, opacity: 0.78, side: THREE.DoubleSide }));
  const hpBarMat = track(new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.96, side: THREE.DoubleSide }));

  const root = new THREE.Group();
  root.position.set(x, 3.48, z);

  // Legs with tactical knee guards & boots (bottom flush at y=0)
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.072, 0.78, 8)), suitMat);
    leg.position.set(side * 0.135, 0.40, 0);
    const knee = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.14, 0.11)), armorMat);
    knee.position.set(side * 0.135, 0.42, 0.06);
    const boot = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.10, 0.24)), armorMat);
    boot.position.set(side * 0.135, 0.05, 0.04);
    root.add(leg, knee, boot);
  }
  const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.09, 0.26)), armorMat);
  belt.position.set(0, 0.80, 0); root.add(belt);

  // Upper body pivot for smooth aim/recoil stance
  const torsoPivot = new THREE.Group(); torsoPivot.position.set(0, 0.84, 0); root.add(torsoPivot);
  const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.56, 0.26)), suitMat);
  torso.position.set(0, 0.28, 0);
  const vest = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.40, 0.31)), armorMat);
  vest.position.set(0, 0.31, 0.02);
  const chestPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.24, 0.06)), trimMat);
  chestPlate.position.set(0, 0.34, 0.175);
  const helm = new THREE.Mesh(track(new THREE.SphereGeometry(0.155, 10, 8)), armorMat);
  helm.scale.set(0.95, 1.05, 1.08); helm.position.set(0, 0.72, 0);
  const visor = new THREE.Mesh(track(new THREE.BoxGeometry(0.23, 0.068, 0.06)), visorMat);
  visor.position.set(0, 0.72, 0.138);

  // Shoulder pads + angled arms gripping rifle
  const shGeo = track(new THREE.SphereGeometry(0.105, 8, 6));
  const shL = new THREE.Mesh(shGeo, trimMat); shL.position.set(-0.29, 0.48, 0.02);
  const shR = new THREE.Mesh(shGeo, trimMat); shR.position.set(0.29, 0.48, 0.02);
  const armL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.048, 0.42, 7)), suitMat);
  armL.position.set(-0.18, 0.36, 0.19); armL.rotation.set(1.15, 0, -0.52);
  const armR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.048, 0.38, 7)), suitMat);
  armR.position.set(0.24, 0.36, 0.16); armR.rotation.set(1.22, 0, 0.12);
  const rifle = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.095, 0.64)), suitMat);
  rifle.position.set(0.16, 0.34, 0.38);
  const muzzle = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.08, 0)), muzzleMat);
  muzzle.position.set(0.16, 0.35, 0.72);
  torsoPivot.add(torso, vest, chestPlate, helm, visor, shL, shR, armL, armR, rifle, muzzle);

  const hpBg = new THREE.Mesh(track(new THREE.PlaneGeometry(0.54, 0.075)), hpBgMat);
  hpBg.position.set(0, 1.88, 0);
  const hpBar = new THREE.Mesh(track(new THREE.PlaneGeometry(0.50, 0.048)), hpBarMat);
  hpBar.position.set(0, 1.88, 0.005);
  root.add(hpBg, hpBar);

  return {
    root, torsoPivot, visorMat, muzzleMat, hpBar, hpBarMat,
    bodyMats: [suitMat, armorMat, trimMat],
    localPos: new THREE.Vector3(x, 3.48, z), baseX: x, baseZ: z,
    hp: maxHp, crewChipUsed: 0, maxHp, alive: true, knockAge: 0,
    burstTimer: 1.55 + idx * 0.92, telegraphTimer: 0, recoil: 0, peekPhase: idx * 1.65, hitFlash: 0,
    dispose() { hpBgMat.dispose(); for (const d of disposables) d.dispose(); },
  };
}
