import * as THREE from 'three';
import { getActiveHelmsman, getActiveSonar, getActiveTorpedo } from './crewRoster.ts';

export type HelmTask = 'manual' | 'broadside' | 'evade' | 'chase' | 'fullAhead' | 'stop';
export type SonarTask = 'track' | 'earlyWarn';
export type WeaponsTask = 'holdFire' | 'manual' | 'fireTarget' | 'autoFire';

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
 * Guarantees zero ghost auto-fire when weapons === 'holdFire'.
 */
export function computeHelmRudder(
  task: HelmTask,
  manualRudder: number,
  ship: any,
  enemies: any[],
  threats: IncomingThreat[],
  evadePhase: number,
  taggedId: string | null = null
): number {
  if (task === 'manual' || task === 'fullAhead' || task === 'stop') return manualRudder;
  const helm = getActiveHelmsman();
  const pickTarget = () => {
    if (taggedId) {
      const tagged = enemies.find((e) => e.id === taggedId);
      if (tagged) return tagged;
    }
    let best = enemies[0], bd = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - ship.x, e.z - ship.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  };
  if (task === 'chase' && enemies.length > 0) {
    const best = pickTarget();
    const want = Math.atan2(-(best.x - ship.x), -(best.z - ship.z));
    const diff = Math.atan2(Math.sin(want - ship.heading), Math.cos(want - ship.heading));
    return THREE.MathUtils.clamp(diff * 1.45 * helm.turnRateMult, -1, 1);
  }
  if (task === 'broadside' && enemies.length > 0) {
    const best = pickTarget();
    const toTarget = Math.atan2(-(best.x - ship.x), -(best.z - ship.z));
    const perp = toTarget + Math.PI * 0.5;
    const diff = Math.atan2(Math.sin(perp - ship.heading), Math.cos(perp - ship.heading));
    return THREE.MathUtils.clamp(diff * 1.15 * helm.turnRateMult, -1, 1);
  }
  // Auto-Evade: steer away from closest incoming missile drop-zone, or weave lightly
  let nearThreat: IncomingThreat | null = null, bestD = 125;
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
): { active: boolean; dirLabel: string; distM: number; relX: number; relZ: number } {
  if (!ship || threats.length === 0) return { active: false, dirLabel: '', distM: 0, relX: 0, relZ: 0 };
  const sonar = getActiveSonar();
  const maxDetect = (sonarTask === 'earlyWarn' ? 340 : 180) * sonar.rangeMult;
  let closest: IncomingThreat | null = null, bd = maxDetect;
  for (const t of threats) {
    if (!t) continue;
    const d = Math.hypot(t.x - ship.x, t.z - ship.z);
    if (d < bd) { bd = d; closest = t; }
  }
  if (!closest) return { active: false, dirLabel: '', distM: 0, relX: 0, relZ: 0 };
  const brg = Math.atan2(-(closest.x - ship.x), -(closest.z - ship.z));
  const rel = Math.atan2(Math.sin(brg - ship.heading), Math.cos(brg - ship.heading));
  const dirLabel = Math.abs(rel) < 0.55 ? 'AHEAD' : Math.abs(rel) > 2.55 ? 'ASTERN' : rel > 0 ? 'PORT' : 'STBD';
  const dx = closest.x - ship.x, dz = closest.z - ship.z;
  const ch = Math.cos(ship.heading), sh = Math.sin(ship.heading);
  // Rotate world offset into ship-local coordinates (forward = -Z, right = +X)
  return { active: true, dirLabel, distM: Math.max(0, Math.round(bd)), relX: dx * ch - dz * sh, relZ: dx * sh + dz * ch };
}

export function findAutoFireTarget(
  weaponsTask: WeaponsTask,
  ship: any,
  enemies: any[],
  reloadLeft: number,
  taggedId: string | null = null
): { id: string; heading: number; dist: number } | null {
  // STRICT: Zero ghost auto-fire unless explicitly ordered 'autoFire' or 'fireTarget'
  if ((weaponsTask !== 'autoFire' && weaponsTask !== 'fireTarget') || reloadLeft > 0 || !ship || enemies.length === 0) return null;
  const maxRange = 760 * getActiveSonar().rangeMult;
  let best: any = null, bestD = maxRange;
  if (weaponsTask === 'fireTarget') {
    const tagged = taggedId ? enemies.find((e) => e.id === taggedId) : null;
    if (!tagged) return null;
    const d = Math.hypot(tagged.x - ship.x, tagged.z - ship.z);
    if (d >= maxRange) return null;
    best = tagged; bestD = d;
  } else {
    if (taggedId) {
      const tagged = enemies.find((e) => e.id === taggedId);
      if (tagged) {
        const d = Math.hypot(tagged.x - ship.x, tagged.z - ship.z);
        if (d < maxRange) { best = tagged; bestD = d; }
      }
    }
    if (!best) {
      for (const e of enemies) {
        const d = Math.hypot(e.x - ship.x, e.z - ship.z);
        if (d < bestD) { bestD = d; best = e; }
      }
    }
  }
  if (!best) return null;
  const spd = best.ai && Number.isFinite(best.ai.speed) ? best.ai.speed : 0;
  const tInt = bestD / 72.0;
  const tx = best.x - Math.sin(best.heading) * spd * tInt;
  const tz = best.z - Math.cos(best.heading) * spd * tInt;
  const heading = Math.atan2(-(tx - ship.x), -(tz - ship.z));
  return { id: best.id, heading, dist: Math.round(bestD) };
}

export function getEffectiveReloadSec(baseReload: number): number {
  return baseReload * getActiveTorpedo().reloadSecMult;
}
