/**
 * Difficulty scaling profiles for enemy warship missile & depth-charge combat.
 * Keeps Easy fair for learning, Normal reactive near periscope depth, and Hard tight/coordinated.
 */
export interface EnemyCombatDifficulty {
  key: 'easy' | 'normal' | 'hard';
  scatterMin: number;
  scatterMax: number;
  leadFactor: number;
  fireCooldownSec: number;
  missileSpeed: number;
  missileDamage: number;
  splashRadius: number;
  arcHeight: number;
  burstCount: number;
  detectRange: number;
  shallowReactMult: number;
  coordinatedWindowSec: number;
}

export const ENEMY_COMBAT_DIFF: Record<'easy' | 'normal' | 'hard', EnemyCombatDifficulty> = {
  easy: {
    key: 'easy',
    scatterMin: 18,
    scatterMax: 26,
    leadFactor: 0.35,
    fireCooldownSec: 9.5,
    missileSpeed: 42,
    missileDamage: 14,
    splashRadius: 34,
    arcHeight: 28,
    burstCount: 1,
    detectRange: 300,
    shallowReactMult: 1.0,
    coordinatedWindowSec: 0,
  },
  normal: {
    key: 'normal',
    scatterMin: 8,
    scatterMax: 14,
    leadFactor: 0.72,
    fireCooldownSec: 6.4,
    missileSpeed: 54,
    missileDamage: 20,
    splashRadius: 38,
    arcHeight: 34,
    burstCount: 1,
    detectRange: 380,
    shallowReactMult: 1.35,
    coordinatedWindowSec: 3.5,
  },
  hard: {
    key: 'hard',
    scatterMin: 3,
    scatterMax: 7,
    leadFactor: 0.96,
    fireCooldownSec: 4.4,
    missileSpeed: 68,
    missileDamage: 26,
    splashRadius: 42,
    arcHeight: 40,
    burstCount: 2,
    detectRange: 470,
    shallowReactMult: 1.6,
    coordinatedWindowSec: 6.0,
  },
};

export function getEnemyCombatDiff(diff: string): EnemyCombatDifficulty {
  if (diff === 'easy') return ENEMY_COMBAT_DIFF.easy;
  if (diff === 'hard') return ENEMY_COMBAT_DIFF.hard;
  return ENEMY_COMBAT_DIFF.normal;
}
