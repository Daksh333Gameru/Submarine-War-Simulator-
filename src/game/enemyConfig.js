/**
 * Difficulty scaling config and per-ship AI state initializer
 * for the fair 4-state enemy warship AI.
 */
export const ARENA_LIMIT = 560;

export const DIFF_CFG = {
  easy: {
    patrolSpeed: 4.8, huntSpeed: 7.4, evadeMult: 1.18, turnRate: 0.28,
    visualRange: 175, noiseBase: 48, noisePerSpd: 10.5, detectRate: 0.24, coolRate: 0.09,
    investigateSec: 8.5, radioCount: 0, radioRange: 260,
    evadeRange: 72, evadeChance: 0.35, evadeDur: 2.8,
    dcCooldown: 9.0, dcBurst: 1, dcDamage: 16,
  },
  normal: {
    patrolSpeed: 6.2, huntSpeed: 9.6, evadeMult: 1.32, turnRate: 0.42,
    visualRange: 255, noiseBase: 66, noisePerSpd: 15.0, detectRate: 0.34, coolRate: 0.075,
    investigateSec: 10.0, radioCount: 1, radioRange: 340,
    evadeRange: 92, evadeChance: 0.6, evadeDur: 3.4,
    dcCooldown: 6.2, dcBurst: 1, dcDamage: 24,
  },
  hard: {
    patrolSpeed: 7.8, huntSpeed: 11.8, evadeMult: 1.46, turnRate: 0.56,
    visualRange: 335, noiseBase: 86, noisePerSpd: 20.0, detectRate: 0.48, coolRate: 0.06,
    investigateSec: 12.0, radioCount: 2, radioRange: 440,
    evadeRange: 115, evadeChance: 0.82, evadeDur: 4.0,
    dcCooldown: 4.4, dcBurst: 2, dcDamage: 30,
  },
};

export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function initShipAI(ship, index) {
  const angle = (index / 6) * Math.PI * 2 + 0.35;
  ship.heading = ship.baseYaw;
  ship.ai = {
    state: 'PATROL',
    meter: 0,
    datumX: ship.x,
    datumZ: ship.z,
    datumDepth: 8,
    investigateTimer: 0,
    orbitDir: index % 2 === 0 ? 1 : -1,
    orbitPhase: angle,
    patrolCx: ship.x * 0.55,
    patrolCz: Math.min(-210, ship.z * 0.78),
    patrolR: 95 + (index % 3) * 32,
    speed: 0,
    dcTimer: 2.5 + (index % 3) * 1.1,
    mslTimer: 3.2 + (index % 3) * 1.6,
    evadeTimer: 0,
    evadeSide: 1,
    evadeCooldown: 0,
    checkedTorps: new Set(),
    radioSent: false,
  };
}
