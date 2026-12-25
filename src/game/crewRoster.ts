/**
 * Reusable typed crew roster stats (future coin-shop ready).
 * No shop UI or coin economy is implemented yet — active IDs default to starters
 * and all crew math reads directly from the active profile.
 */

export interface HelmsmanProfile {
  id: string;
  role: 'helmsman';
  name: string;
  costCoins: number;
  evadeChance: number;
  turnRateMult: number;
  diveRateMult: number;
  maxThrottleMult: number;
  reactionDelaySec: number;
}

export interface SonarProfile {
  id: string;
  role: 'sonar';
  name: string;
  costCoins: number;
  rangeMult: number;
  clutterReduce: boolean;
}

export interface TorpedoMateProfile {
  id: string;
  role: 'torpedo';
  name: string;
  costCoins: number;
  reloadSecMult: number;
}

export const HELMSMAN_ROSTER: readonly HelmsmanProfile[] = [
  {
    id: 'starter_helmsman',
    role: 'helmsman',
    name: 'Rookie Helm',
    costCoins: 0,
    evadeChance: 0.25,
    turnRateMult: 1.0,
    diveRateMult: 1.0,
    maxThrottleMult: 1.0,
    reactionDelaySec: 1.2,
  },
  {
    id: 'veteran_helmsman',
    role: 'helmsman',
    name: 'Veteran Helm',
    costCoins: 500,
    evadeChance: 0.42,
    turnRateMult: 1.25,
    diveRateMult: 1.25,
    maxThrottleMult: 1.1,
    reactionDelaySec: 0.7,
  },
  {
    id: 'elite_helmsman',
    role: 'helmsman',
    name: 'Ace Helm',
    costCoins: 1200,
    evadeChance: 0.60,
    turnRateMult: 1.5,
    diveRateMult: 1.5,
    maxThrottleMult: 1.2,
    reactionDelaySec: 0.35,
  },
] as const;

export const SONAR_ROSTER: readonly SonarProfile[] = [
  { id: 'starter_sonar', role: 'sonar', name: 'Rookie Sonar', costCoins: 0, rangeMult: 1.0, clutterReduce: false },
  { id: 'veteran_sonar', role: 'sonar', name: 'Veteran Sonar', costCoins: 450, rangeMult: 1.22, clutterReduce: false },
  { id: 'elite_sonar', role: 'sonar', name: 'Ace Sonar', costCoins: 1100, rangeMult: 1.45, clutterReduce: true },
] as const;

export const TORPEDO_ROSTER: readonly TorpedoMateProfile[] = [
  { id: 'starter_torpedo', role: 'torpedo', name: 'Rookie Loader', costCoins: 0, reloadSecMult: 1.0 },
  { id: 'veteran_torpedo', role: 'torpedo', name: 'Veteran Loader', costCoins: 550, reloadSecMult: 0.85 },
  { id: 'elite_torpedo', role: 'torpedo', name: 'Ace Loader', costCoins: 1300, reloadSecMult: 0.70 },
] as const;

// Active loadout IDs (defaults to starters until a future shop unlocks others)
export let activeHelmsmanId = 'starter_helmsman';
export let activeSonarId = 'starter_sonar';
export let activeTorpedoId = 'starter_torpedo';

export function getActiveHelmsman(): HelmsmanProfile {
  return HELMSMAN_ROSTER.find((p) => p.id === activeHelmsmanId) ?? HELMSMAN_ROSTER[0];
}

export function getActiveSonar(): SonarProfile {
  return SONAR_ROSTER.find((p) => p.id === activeSonarId) ?? SONAR_ROSTER[0];
}

export function getActiveTorpedo(): TorpedoMateProfile {
  return TORPEDO_ROSTER.find((p) => p.id === activeTorpedoId) ?? TORPEDO_ROSTER[0];
}

export function setActiveCrewId(role: 'helmsman' | 'sonar' | 'torpedo', id: string): boolean {
  if (role === 'helmsman' && HELMSMAN_ROSTER.some((p) => p.id === id)) { activeHelmsmanId = id; return true; }
  if (role === 'sonar' && SONAR_ROSTER.some((p) => p.id === id)) { activeSonarId = id; return true; }
  if (role === 'torpedo' && TORPEDO_ROSTER.some((p) => p.id === id)) { activeTorpedoId = id; return true; }
  return false;
}
