import * as THREE from 'three';

export type StealthState = 'SILENT' | 'SEARCHING' | 'HUNTED';

export interface GhostShotRecord {
  launchPos: THREE.Vector3;
  launchedAt: number;
  hitConfirmed: boolean;
  hitAt: number;
  awarded: boolean;
}

const GHOST_BONUS_COINS = 150;
const GHOST_CLEAR_DIST_M = 48;
const GHOST_MIN_DEPTH_M = 20;
const GHOST_WINDOW_SEC = 18.0;

export function createStealthSystem() {
  let state: StealthState = 'SILENT';
  let lastStateChange = 0;
  let ghostStrikeCount = 0;
  const lastKnownPos = new THREE.Vector3();
  let hasLastKnown = false;

  // Pre-allocated shot tracker (zero per-frame allocations)
  const shots: GhostShotRecord[] = Array.from({ length: 6 }, () => ({
    launchPos: new THREE.Vector3(),
    launchedAt: -999,
    hitConfirmed: false,
    hitAt: -999,
    awarded: true,
  }));
  let shotCur = 0;

  function reset(): void {
    state = 'SILENT';
    lastStateChange = 0;
    ghostStrikeCount = 0;
    hasLastKnown = false;
    lastKnownPos.set(0, 0, 0);
    for (let i = 0; i < shots.length; i++) {
      shots[i].launchedAt = -999;
      shots[i].hitConfirmed = false;
      shots[i].awarded = true;
    }
    shotCur = 0;
  }

  /** Syncs the 3-state stealth label from enemyAI alertLevel ('clear' | 'search' | 'hunted'). */
  function syncFromAlert(alertLevel: string, elapsed: number, subPos?: THREE.Vector3): StealthState {
    const next: StealthState = alertLevel === 'hunted' ? 'HUNTED' : alertLevel === 'search' ? 'SEARCHING' : 'SILENT';
    if (next !== state) {
      state = next;
      lastStateChange = elapsed;
    }
    if ((state === 'SEARCHING' || state === 'HUNTED') && subPos && !hasLastKnown) {
      lastKnownPos.copy(subPos);
      hasLastKnown = true;
    }
    if (state === 'SILENT') hasLastKnown = false;
    return state;
  }

  function recordDatum(x: number, y: number, z: number): void {
    lastKnownPos.set(x, y, z);
    hasLastKnown = true;
  }

  /** Records a torpedo/missile launched while submerged; eligible for GHOST STRIKE +150 if fired from SILENT. */
  function recordLaunch(subPos: THREE.Vector3, elapsed: number): void {
    recordDatum(subPos.x, subPos.y, subPos.z);
    if (state !== 'SILENT') return;
    const rec = shots[shotCur];
    shotCur = (shotCur + 1) % shots.length;
    rec.launchPos.copy(subPos);
    rec.launchedAt = elapsed;
    rec.hitConfirmed = false;
    rec.hitAt = -999;
    rec.awarded = false;
  }

  /** Marks the oldest pending silent shot as having hit an enemy warship. */
  function recordWarshipHit(elapsed: number): void {
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      if (!s.awarded && !s.hitConfirmed && elapsed - s.launchedAt <= GHOST_WINDOW_SEC) {
        s.hitConfirmed = true;
        s.hitAt = elapsed;
        return;
      }
    }
  }

  /** Checks if the player executed a clean shoot-and-scoot escape after a SILENT hit. Returns bonus coins or 0. */
  function tickGhostStrike(subPos: THREE.Vector3, depthM: number, elapsed: number): number {
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      if (s.awarded) continue;
      if (elapsed - s.launchedAt > GHOST_WINDOW_SEC) { s.awarded = true; continue; }
      if (!s.hitConfirmed) continue;
      const dist = Math.hypot(subPos.x - s.launchPos.x, subPos.z - s.launchPos.z);
      if (depthM >= GHOST_MIN_DEPTH_M && dist >= GHOST_CLEAR_DIST_M) {
        s.awarded = true;
        ghostStrikeCount += 1;
        return GHOST_BONUS_COINS;
      }
    }
    return 0;
  }

  function getPillStyle(): { label: StealthState; className: string } {
    if (state === 'HUNTED') {
      return { label: 'HUNTED', className: 'bg-rose-500/24 text-rose-200 border-rose-400/60 animate-pulse' };
    }
    if (state === 'SEARCHING') {
      return { label: 'SEARCHING', className: 'bg-amber-500/20 text-amber-200 border-amber-400/50' };
    }
    return { label: 'SILENT', className: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45' };
  }

  return {
    reset,
    syncFromAlert,
    recordDatum,
    recordLaunch,
    recordWarshipHit,
    tickGhostStrike,
    getPillStyle,
    getState: () => state,
    getLastKnownPos: () => lastKnownPos,
    getGhostStrikeCount: () => ghostStrikeCount,
    getStateElapsed: (now: number) => Math.max(0, now - lastStateChange),
  };
}
