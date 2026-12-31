export type BoardedDamageStage = 0 | 1 | 2;

export interface BoardedShipSnapshot {
  shipId: string;
  hpRatio: number;
  damageStage: BoardedDamageStage;
  repairUsed: boolean;
  firesActive: boolean;
}

const state: BoardedShipSnapshot = {
  shipId: '',
  hpRatio: 1.0,
  damageStage: 0,
  repairUsed: false,
  firesActive: false,
};

/** Stores the exact damage state of the surviving warship chosen when BOARD SHIP triggers. */
export function setBoardedShipState(ship: any): BoardedShipSnapshot {
  const rawStage = ship?.damageStage ?? 0;
  const stage: BoardedDamageStage = rawStage >= 2 ? 2 : rawStage === 1 ? 1 : 0;
  const rawRatio = typeof ship?.hpRatio === 'number' ? ship.hpRatio : stage === 2 ? 0.34 : stage === 1 ? 0.67 : 1.0;
  state.shipId = String(ship?.id || '');
  state.damageStage = stage;
  state.hpRatio = Math.max(0.35, Math.min(1.0, rawRatio));
  state.repairUsed = false;
  state.firesActive = stage >= 2;
  return state;
}

export function setBoardedShipSnapshot(snap: Partial<BoardedShipSnapshot>): BoardedShipSnapshot {
  if (typeof snap.shipId === 'string') state.shipId = snap.shipId;
  if (typeof snap.damageStage === 'number') state.damageStage = snap.damageStage >= 2 ? 2 : snap.damageStage === 1 ? 1 : 0;
  if (typeof snap.hpRatio === 'number') state.hpRatio = Math.max(0.35, Math.min(1.0, snap.hpRatio));
  if (typeof snap.repairUsed === 'boolean') state.repairUsed = snap.repairUsed;
  if (typeof snap.firesActive === 'boolean') state.firesActive = snap.firesActive;
  return state;
}

export function getBoardedShipState(): Readonly<BoardedShipSnapshot> {
  return state;
}

/** Fair minimum Hull HP floor (35%) when entering Stage 4 Captured Warship Bridge. */
export function getInitialBridgeHullPct(damageStage = state.damageStage, hpRatio = state.hpRatio): number {
  if (damageStage === 0) return 100;
  if (damageStage === 1) return Math.max(55, Math.round(hpRatio * 100));
  return Math.max(35, Math.min(50, Math.round(hpRatio * 100)));
}

/**
 * Scales Stage 3 Deck Hijack guard count based on boarded ship damage.
 * ALWAYS enforces >= 2 guards so the GUARDS > 0 invariant never fails.
 */
export function getScaledHijackGuardsByDamage(baseCount: number, damageStage = state.damageStage): number {
  const reduction = damageStage >= 2 ? 2 : damageStage === 1 ? 1 : 0;
  return Math.max(2, baseCount - reduction);
}

export function markBoardedRepairUsed(): void {
  state.repairUsed = true;
  state.firesActive = false;
}

export function resetBoardedShipState(): void {
  state.shipId = '';
  state.hpRatio = 1.0;
  state.damageStage = 0;
  state.repairUsed = false;
  state.firesActive = false;
}
