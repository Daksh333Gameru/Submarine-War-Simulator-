import * as THREE from 'three';
import { createTacticalCarbineRig, type SmgRig } from './playerViewmodel.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import type { SoldierAnimState } from '../models/soldierAnim.ts';

export type SmgViewmodel = SmgRig;

export interface GuardActor {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  rig: SoldierRig;
  animState: SoldierAnimState;
  visorMat: THREE.MeshBasicMaterial;
  muzzleMat: THREE.MeshBasicMaterial;
  bodyMats: THREE.MeshStandardMaterial[];
  localPos: THREE.Vector3;
  baseX: number;
  baseZ: number;
  prevX: number;
  prevZ: number;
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

/** Articulated low-poly tactical enemy warship guard (olive-slate uniform, dark carrier, crimson trim). */
export function buildArmoredGuard(x: number, z: number, maxHp: number, idx: number): GuardActor {
  const rig = createSoldierRig('enemy');
  const root = rig.root;
  root.position.set(x, 3.48, z);

  const animState: SoldierAnimState = {
    crouchBlend: 1,
    moveSpeed: 0,
    peekLean: 0,
    recoil: 0,
    flinch: 0,
    defeatT: 0,
    phase: idx * 1.65,
  };

  return {
    root,
    torsoPivot: rig.torso,
    rig,
    animState,
    visorMat: rig.visorMat,
    muzzleMat: rig.muzzleMat,
    bodyMats: rig.bodyMats,
    localPos: new THREE.Vector3(x, 3.48, z),
    baseX: x,
    baseZ: z,
    prevX: x,
    prevZ: z,
    hp: maxHp,
    crewChipUsed: 0,
    maxHp,
    alive: true,
    knockAge: 0,
    burstTimer: 1.55 + idx * 0.92,
    telegraphTimer: 0,
    recoil: 0,
    peekPhase: idx * 1.65,
    hitFlash: 0,
    dispose() {
      rig.dispose();
    },
  };
}
