/**
 * Shared Step 1 mission configuration, obstacle-aware target ship spawner,
 * match timer, kill tracking, and post-kill Victory countdown state.
 */
export const MISSION_CONFIGS = {
  easy: { id: 'easy', label: 'Easy', shipCount: 2, badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
  normal: { id: 'normal', label: 'Normal', shipCount: 4, badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' },
  hard: { id: 'hard', label: 'Hard', shipCount: 6, badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40' },
};

const VICTORY_DELAY_SEC = 1.75;
const MIN_SUB_DIST = 200;
const MAX_SUB_DIST = 520;
const MIN_SHIP_DIST = 140;
const MIN_BUOY_DIST = 34;
const MIN_ROCK_DIST = 24;

// Curated anchor slots facing -Z ahead of submarine (0, 0): 255m–486m range, >=148m apart
const ANCHOR_SLOTS = [
  [0, -255],
  [-145, -295],
  [148, -308],
  [-22, -415],
  [-258, -405],
  [248, -418],
];

export const normalizeDifficulty = (d) => (d === 'easy' || d === 'hard' ? d : 'normal');

export function formatMissionTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isClear(x, z, placed, buoys, rocks, enforceMax = true) {
  const subDist = Math.hypot(x, z);
  if (subDist < MIN_SUB_DIST || (enforceMax && subDist > MAX_SUB_DIST)) return false;
  for (let i = 0; i < placed.length; i++) {
    if (Math.hypot(x - placed[i][0], z - placed[i][1]) < MIN_SHIP_DIST) return false;
  }
  for (let i = 0; i < buoys.length; i++) {
    if (Math.hypot(x - buoys[i][0], z - buoys[i][1]) < MIN_BUOY_DIST) return false;
  }
  for (let i = 0; i < rocks.length; i++) {
    if (Math.hypot(x - rocks[i][0], z - rocks[i][1]) < MIN_ROCK_DIST) return false;
  }
  return true;
}

/**
 * Generates exact ship spawn positions for the given difficulty without
 * overlapping each other, the submarine spawn (0, 0), buoys, or seabed rocks.
 */
export function generateMissionSpawns(difficulty, obstacles = {}) {
  const cfg = MISSION_CONFIGS[normalizeDifficulty(difficulty)];
  const buoys = obstacles.buoys || [];
  const rocks = obstacles.rocks || [];
  const placed = [];

  for (let i = 0; i < cfg.shipCount; i++) {
    const [bx, bz] = ANCHOR_SLOTS[i] || [0, -160 - i * 80];
    if (isClear(bx, bz, placed, buoys, rocks)) {
      placed.push([bx, bz]);
      continue;
    }
    let found = false;
    for (let ring = 1; ring <= 18 && !found; ring++) {
      const r = ring * 18;
      for (let step = 0; step < 12; step++) {
        const ang = (step / 12) * Math.PI * 2;
        const nx = bx + Math.cos(ang) * r;
        const nz = bz + Math.sin(ang) * r;
        if (isClear(nx, nz, placed, buoys, rocks, ring <= 10)) {
          placed.push([Math.round(nx), Math.round(nz)]);
          found = true;
          break;
        }
      }
    }
    if (!found) placed.push([bx, bz]);
  }
  return placed;
}

export function createMissionTracker() {
  let difficulty = 'normal';
  let totalShips = MISSION_CONFIGS.normal.shipCount;
  let remainingShips = totalShips;
  let elapsedSec = 0;
  let active = false;
  let cleared = false;
  let victoryDelay = 0;

  function start(nextDifficulty) {
    difficulty = normalizeDifficulty(nextDifficulty);
    totalShips = MISSION_CONFIGS[difficulty].shipCount;
    remainingShips = totalShips;
    elapsedSec = 0;
    active = true;
    cleared = false;
    victoryDelay = 0;
    return MISSION_CONFIGS[difficulty];
  }

  function resetToIdle() {
    active = false;
    cleared = false;
    victoryDelay = 0;
    elapsedSec = 0;
  }

  function syncCounts(remaining, total) {
    totalShips = total;
    remainingShips = remaining;
    if (active && !cleared && totalShips > 0 && remainingShips === 0) {
      cleared = true;
      victoryDelay = VICTORY_DELAY_SEC;
    }
  }

  function tick(dt, timerRunning, delayRunning) {
    if (!active) return false;
    if (!cleared && timerRunning) elapsedSec += dt;
    if (cleared && victoryDelay > 0 && delayRunning) {
      victoryDelay -= dt;
      if (victoryDelay <= 0) {
        victoryDelay = 0;
        return true;
      }
    }
    return false;
  }

  function getSnapshot() {
    const cfg = MISSION_CONFIGS[difficulty];
    return {
      difficulty,
      label: cfg.label,
      badgeClass: cfg.badgeClass,
      remaining: remainingShips,
      total: totalShips,
      sunk: Math.max(0, totalShips - remainingShips),
      elapsedSec,
      timeText: formatMissionTime(elapsedSec),
      cleared,
    };
  }

  return { start, resetToIdle, syncCounts, tick, getSnapshot, isCleared: () => cleared };
}
