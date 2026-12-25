import * as THREE from 'three';
import { getActiveHelmsman, getActiveSonar, getActiveTorpedo } from './crewRoster.ts';

export type HelmTask = 'manual' | 'evade' | 'chase';
export type SonarTask = 'track' | 'earlyWarn';
export type WeaponsTask = 'manual' | 'autoFire';

export interface CrewTaskState {
  helm: HelmTask;
  sonar: SonarTask;
  weapons: WeaponsTask;
}

export interface IncomingThreat {
  id: string;
  x: number;
  z: number;
  y?: number;
  kind?: string;
}

/**
 * Executes live crew task modes for the captured warship bridge, reading
 * active stats directly from src/game/crewRoster.ts.
 */
export function computeHelmRudder(
  task: HelmTask,
  manualRudder: number,
  ship: any,
  enemies: any[],
  threats: IncomingThreat[],
  evadePhase: number
): number {
  if (task === 'manual') return manualRudder;
  const helm = getActiveHelmsman();
  if (task === 'chase' && enemies.length > 0) {
    let best = enemies[0], bd = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - ship.x, e.z - ship.z);
      if (d < bd) { bd = d; best = e; }
    }
    const want = Math.atan2(-(best.x - ship.x), -(best.z - ship.z));
    const diff = Math.atan2(Math.sin(want - ship.heading), Math.cos(want - ship.heading));
    return THREE.MathUtils.clamp(diff * 1.45 * helm.turnRateMult, -1, 1);
  }
  // Auto-Evade: steer away from closest incoming missile drop-zone, or weave lightly
  let nearThreat: IncomingThreat | null = null, bestD = 115;
  for (const t of threats) {
    if (!t) continue;
    const d = Math.hypot(t.x - ship.x, t.z - ship.z);
    if (d < bestD) { bestD = d; nearThreat = t; }
  }
  if (nearThreat) {
    const awayH = Math.atan2(-(ship.x - nearThreat.x), -(ship.z - nearThreat.z));
    const perpH = awayH + (Math.sin(evadePhase * 0.6) >= 0 ? Math.PI * 0.35 : -Math.PI * 0.35);
    const diff = Math.atan2(Math.sin(perpH - ship.heading), Math.cos(perpH - ship.heading));
    return THREE.MathUtils.clamp(diff * (1.2 + helm.evadeChance) * helm.turnRateMult, -1, 1);
  }
  return Math.sin(evadePhase) * (0.55 + helm.evadeChance * 0.45);
}

export function evaluateIncomingAlert(
  sonarTask: SonarTask,
  ship: any,
  threats: IncomingThreat[]
): { active: boolean; dirLabel: string; distM: number } {
  if (!ship || threats.length === 0) return { active: false, dirLabel: '', distM: 0 };
  const sonar = getActiveSonar();
  const maxDetect = (sonarTask === 'earlyWarn' ? 320 : 140) * sonar.rangeMult;
  let closest: IncomingThreat | null = null, bd = maxDetect;
  for (const t of threats) {
    if (!t) continue;
    const d = Math.hypot(t.x - ship.x, t.z - ship.z);
    if (d < bd) { bd = d; closest = t; }
  }
  if (!closest) return { active: false, dirLabel: '', distM: 0 };
  const brg = Math.atan2(-(closest.x - ship.x), -(closest.z - ship.z));
  const rel = Math.atan2(Math.sin(brg - ship.heading), Math.cos(brg - ship.heading));
  const dirLabel = Math.abs(rel) < 0.55 ? 'AHEAD' : Math.abs(rel) > 2.55 ? 'ASTERN' : rel > 0 ? 'PORT' : 'STBD';
  return { active: true, dirLabel, distM: Math.round(bd) };
}

export function findAutoFireTarget(
  weaponsTask: WeaponsTask,
  ship: any,
  enemies: any[],
  reloadLeft: number
): { heading: number; dist: number } | null {
  if (weaponsTask !== 'autoFire' || reloadLeft > 0 || !ship || enemies.length === 0) return null;
  const maxRange = 720 * getActiveSonar().rangeMult;
  let best: any = null, bestD = maxRange;
  for (const e of enemies) {
    const d = Math.hypot(e.x - ship.x, e.z - ship.z);
    if (d < bestD) { bestD = d; best = e; }
  }
  if (!best) return null;
  const spd = best.ai && Number.isFinite(best.ai.speed) ? best.ai.speed : 0;
  const tInt = bestD / 72.0;
  const tx = best.x - Math.sin(best.heading) * spd * tInt;
  const tz = best.z - Math.cos(best.heading) * spd * tInt;
  const heading = Math.atan2(-(tx - ship.x), -(tz - ship.z));
  return { heading, dist: Math.round(bestD) };
}

export function getEffectiveReloadSec(baseReload: number): number {
  return baseReload * getActiveTorpedo().reloadSecMult;
}
