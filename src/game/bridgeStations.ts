import * as THREE from 'three';
import { BRIDGE_DECK_Y, BRIDGE_Z_FWD } from './warshipBridge.ts';

export type BridgeStation = 'walk' | 'helm' | 'weapons' | 'chair';
export type BridgeOrderMode = 'manual' | 'broadside' | 'evade' | 'fullAhead' | 'stop';
export type BridgeWeaponsMode = 'holdFire' | 'manual' | 'fireTarget' | 'autoFire';

export interface BridgeStationSpec {
  id: Exclude<BridgeStation, 'walk'>;
  label: string;
  keyNum: '1' | '2' | '3';
  role: 'captain' | 'helmsman' | 'weapons';
  x: number;
  z: number;
  camX: number;
  camY: number;
  camZ: number;
  defaultYaw: number;
  defaultPitch: number;
  minYaw: number;
  maxYaw: number;
  interactRadius: number;
  fov: number;
}

// Physical coordinates inside Warship Bridge (deckY = 3.48, forward = -Z)
export const BRIDGE_STATIONS: Record<Exclude<BridgeStation, 'walk'>, BridgeStationSpec> = {
  helm: {
    id: 'helm',
    label: 'HELM',
    keyNum: '1',
    role: 'helmsman',
    x: 0,
    z: -6.75,
    camX: 0,
    camY: BRIDGE_DECK_Y + 1.56,
    camZ: -6.48,
    defaultYaw: 0,
    defaultPitch: -0.05,
    minYaw: -1.15,
    maxYaw: 1.15,
    interactRadius: 1.55,
    fov: 62,
  },
  weapons: {
    id: 'weapons',
    label: 'WEAPONS',
    keyNum: '2',
    role: 'weapons',
    x: 2.02,
    z: -6.92,
    camX: 1.98,
    camY: BRIDGE_DECK_Y + 1.50,
    camZ: -6.82,
    defaultYaw: -0.22,
    defaultPitch: -0.14,
    minYaw: -1.25,
    maxYaw: 0.95,
    interactRadius: 1.65,
    fov: 58,
  },
  chair: {
    id: 'chair',
    label: 'CHAIR',
    keyNum: '3',
    role: 'captain',
    x: 0,
    z: -5.55,
    camX: 0,
    camY: BRIDGE_DECK_Y + 1.72,
    camZ: -5.45,
    defaultYaw: 0,
    defaultPitch: -0.04,
    minYaw: -1.65,
    maxYaw: 1.65,
    interactRadius: 1.85,
    fov: 56,
  },
};

export const STATION_ORDER: ReadonlyArray<Exclude<BridgeStation, 'walk'>> = ['helm', 'weapons', 'chair'];

/** Unobstructed mast-mounted Electro-Optical camera position in ship-local space. */
export const MAST_OPTIC_LOCAL = new THREE.Vector3(0, BRIDGE_DECK_Y + 4.95, BRIDGE_Z_FWD + 0.15);

/** Finds the closest interactive bridge station within reach of (px, pz). */
export function findNearbyBridgeStation(px: number, pz: number): Exclude<BridgeStation, 'walk'> | null {
  if (pz > -1.75) return null;
  let best: Exclude<BridgeStation, 'walk'> | null = null;
  let bestD = Infinity;
  for (let i = 0; i < STATION_ORDER.length; i++) {
    const st = BRIDGE_STATIONS[STATION_ORDER[i]];
    const d = Math.hypot(px - st.x, pz - st.z);
    if (d <= st.interactRadius && d < bestD) {
      bestD = d;
      best = st.id;
    }
  }
  return best;
}

/**
 * Returns the camera local target position for any station (or standing player).
 * Zero allocations — writes directly into `out`.
 */
export function getStationCamTarget(
  station: BridgeStation,
  px: number,
  pz: number,
  opticOn: boolean,
  out: THREE.Vector3
): THREE.Vector3 {
  if (opticOn && station === 'weapons') return out.copy(MAST_OPTIC_LOCAL);
  if (opticOn && station === 'chair') return out.set(0, BRIDGE_DECK_Y + 2.02, BRIDGE_Z_FWD - 0.18);
  if (station === 'walk') return out.set(px, BRIDGE_DECK_Y + 1.72, pz);
  const s = BRIDGE_STATIONS[station];
  return out.set(s.camX, s.camY, s.camZ);
}

/** Computes a crisp ~0.2s smooth exponential lerp alpha (clamped for stability). */
export function stationLerpFactor(dt: number, durationSec = 0.2): number {
  const k = 4.6 / Math.max(0.05, durationSec);
  return 1 - Math.exp(-k * Math.min(0.05, Math.max(0.001, dt)));
}
