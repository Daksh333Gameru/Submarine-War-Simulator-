export type WarshipDamageStage = 0 | 1 | 2 | 3;

export interface WarshipDamageInfo {
  shipId: string;
  hp: number;
  maxHp: number;
  hpRatio: number;
  damageStage: WarshipDamageStage;
  isSinking: boolean;
}

export const WARSHIP_MAX_HP = 3;

export type WarshipSunkListener = (shipPos: { x: number; z: number }, shipId: string) => void;
const sunkListeners: WarshipSunkListener[] = [];

/** Registers a lightweight hook invoked whenever a warship reaches Stage 3 (ready for Part 3 RHIB raiders). */
export function onWarshipSunk(listener: WarshipSunkListener): () => void {
  sunkListeners.push(listener);
  return () => {
    const idx = sunkListeners.indexOf(listener);
    if (idx >= 0) sunkListeners.splice(idx, 1);
  };
}

export function emitWarshipSunk(x: number, z: number, shipId: string): void {
  for (let i = 0; i < sunkListeners.length; i++) {
    try { sunkListeners[i]({ x, z }, shipId); } catch { /* listener error isolated */ }
  }
}

export function computeDamageStage(hp: number, maxHp = WARSHIP_MAX_HP): WarshipDamageStage {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (hp <= 0 || ratio <= 0) return 3;
  if (ratio <= 0.36) return 2;
  if (ratio <= 0.72) return 1;
  return 0;
}

export function initWarshipDamage(ship: any): WarshipDamageInfo {
  ship.maxHp = WARSHIP_MAX_HP;
  ship.hp = WARSHIP_MAX_HP;
  ship.hpRatio = 1.0;
  ship.damageStage = 0;
  ship.isSinking = false;
  return { shipId: ship.id, hp: WARSHIP_MAX_HP, maxHp: WARSHIP_MAX_HP, hpRatio: 1.0, damageStage: 0, isSinking: false };
}

/**
 * Applies 1 hit to a durable 3-hit enemy warship.
 * Returns { stage, sunk, hpRatio, hp } so callers can drive tiered VFX, audio, and radio alerts.
 */
export function applyWarshipHit(ship: any, dmg = 1): {
  damageStage: WarshipDamageStage;
  sunk: boolean;
  hpRatio: number;
  hp: number;
  prevStage: WarshipDamageStage;
} {
  if (typeof ship.maxHp !== 'number' || ship.maxHp <= 0) initWarshipDamage(ship);
  const prevStage = (ship.damageStage ?? 0) as WarshipDamageStage;
  ship.hp = Math.max(0, (ship.hp ?? ship.maxHp) - dmg);
  ship.hpRatio = ship.hp / ship.maxHp;
  const stage = computeDamageStage(ship.hp, ship.maxHp);
  ship.damageStage = stage;
  const sunk = stage === 3;
  ship.isSinking = sunk;
  return { damageStage: stage, sunk, hpRatio: ship.hpRatio, hp: ship.hp, prevStage };
}

/** List tilt in radians: Stage 0/1 upright, Stage 2 ~9 degrees visible heel. */
export function getShipListTiltRad(stage: number, rollSign = 1): number {
  if (stage === 2) return rollSign * 0.155; // ~8.9 deg
  if (stage === 1) return rollSign * 0.035;
  return 0;
}

/** Speed multiplier by damage stage (burning ships noticeably slow down). */
export function getShipSpeedMult(stage: number): number {
  if (stage >= 3) return 0;
  if (stage === 2) return 0.58;
  if (stage === 1) return 0.85;
  return 1.0;
}

/** Short status tag shown in SDV Escape Pod bearing indicators and bridge HUD. */
export function getShipStatusLabel(stage: number): 'INTACT' | 'DAMAGED' | 'BURNING' | 'SINKING' {
  if (stage >= 3) return 'SINKING';
  if (stage === 2) return 'BURNING';
  if (stage === 1) return 'DAMAGED';
  return 'INTACT';
}

/** True if the enemy warship can still be targeted & boarded in SDV Escape (never Stage 3). */
export function isShipBoardable(ship: any): boolean {
  return Boolean(ship && ship.active && ship.alive && ship.team === 'enemy' && !ship.isSinking && (ship.damageStage ?? 0) < 3);
}
