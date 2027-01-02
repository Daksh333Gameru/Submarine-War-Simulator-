import { safeStorage } from '../utils/safeStorage.js';
import {
  HELMSMAN_ROSTER, SONAR_ROSTER, TORPEDO_ROSTER, setActiveCrewId,
  type HelmsmanProfile, type SonarProfile, type TorpedoMateProfile,
} from './crewRoster.ts';

export type CrewRole = 'helmsman' | 'sonar' | 'torpedo';
export type DifficultyId = 'easy' | 'normal' | 'hard';
export type AnyCrewProfile = HelmsmanProfile | SonarProfile | TorpedoMateProfile;
export interface MatchPayout {
  difficulty: DifficultyId; sunk: number; sinkRate: number; sinkCoins: number;
  bonusLabel: string; bonusCoins: number; total: number;
}
const KEY_COINS = 'sws_coins', KEY_UNLOCKED = 'sws_unlocked_crew', KEY_EQUIPPED = 'sws_equipped_crew';
const STARTER_IDS: Record<CrewRole, string> = { helmsman: 'starter_helmsman', sonar: 'starter_sonar', torpedo: 'starter_torpedo' };
export const REWARD_RATES: Record<DifficultyId, { sink: number; victory: number }> = {
  easy: { sink: 40, victory: 100 }, normal: { sink: 60, victory: 180 }, hard: { sink: 85, victory: 300 },
};

const DEFEAT_PARTICIPATION_BONUS = 25;

const ROSTER_BY_ROLE: Record<CrewRole, readonly AnyCrewProfile[]> = {
  helmsman: HELMSMAN_ROSTER,
  sonar: SONAR_ROSTER,
  torpedo: TORPEDO_ROSTER,
};

const ALL_PROFILES: readonly AnyCrewProfile[] = [
  ...HELMSMAN_ROSTER,
  ...SONAR_ROSTER,
  ...TORPEDO_ROSTER,
];

const VALID_ID_SET = new Set(ALL_PROFILES.map((p) => p.id));

let coins = 0;
let unlockedSet = new Set<string>(Object.values(STARTER_IDS));
let equipped: Record<CrewRole, string> = { ...STARTER_IDS };
let loaded = false;

function clampCoins(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

function findProfile(id: string): AnyCrewProfile | undefined {
  return ALL_PROFILES.find((p) => p.id === id);
}

function persist(): void {
  safeStorage.setItem(KEY_COINS, String(coins));
  safeStorage.setItem(KEY_UNLOCKED, JSON.stringify(Array.from(unlockedSet)));
  safeStorage.setItem(KEY_EQUIPPED, JSON.stringify(equipped));
}

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;

  coins = clampCoins(safeStorage.getItem(KEY_COINS) ?? '0');

  const nextUnlocked = new Set<string>(Object.values(STARTER_IDS));
  try {
    const raw = safeStorage.getItem(KEY_UNLOCKED);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && VALID_ID_SET.has(item)) nextUnlocked.add(item);
        }
      }
    }
  } catch {
    /* Corrupted JSON falls back cleanly to starter unlocks */
  }
  unlockedSet = nextUnlocked;

  const nextEquipped: Record<CrewRole, string> = { ...STARTER_IDS };
  try {
    const raw = safeStorage.getItem(KEY_EQUIPPED);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const rec = parsed as Record<string, unknown>;
        for (const role of ['helmsman', 'sonar', 'torpedo'] as CrewRole[]) {
          const id = rec[role];
          if (
            typeof id === 'string' &&
            unlockedSet.has(id) &&
            ROSTER_BY_ROLE[role].some((p) => p.id === id)
          ) {
            nextEquipped[role] = id;
          }
        }
      }
    }
  } catch {
    /* Corrupted JSON falls back cleanly to starter equipped crew */
  }
  equipped = nextEquipped;
  syncEquippedCrew();
}

export function syncEquippedCrew(): void {
  setActiveCrewId('helmsman', equipped.helmsman);
  setActiveCrewId('sonar', equipped.sonar);
  setActiveCrewId('torpedo', equipped.torpedo);
}

export function getCoins(): number {
  ensureLoaded();
  return coins;
}

export function addCoins(amount: number): number {
  ensureLoaded();
  const delta = Number.isFinite(amount) ? Math.floor(amount) : 0;
  coins = Math.max(0, coins + delta);
  persist();
  return coins;
}

export function isUnlocked(id: string): boolean {
  ensureLoaded();
  return unlockedSet.has(id);
}

export function getUnlockedIds(): string[] {
  ensureLoaded();
  return Array.from(unlockedSet);
}

export function getEquippedId(role: CrewRole): string {
  ensureLoaded();
  return equipped[role];
}

export function buyCrew(id: string): { ok: boolean; reason?: string; coins: number } {
  ensureLoaded();
  const profile = findProfile(id);
  if (!profile) return { ok: false, reason: 'invalid', coins };
  if (unlockedSet.has(id)) return { ok: true, coins };
  if (coins < profile.costCoins) return { ok: false, reason: 'insufficient', coins };

  coins = Math.max(0, coins - profile.costCoins);
  unlockedSet.add(id);
  persist();
  return { ok: true, coins };
}

export function equipCrew(id: string): boolean {
  ensureLoaded();
  const profile = findProfile(id);
  if (!profile || !unlockedSet.has(id)) return false;
  equipped[profile.role] = id;
  setActiveCrewId(profile.role, id);
  persist();
  return true;
}

export function getSinkReward(difficulty: string): number {
  const diff: DifficultyId = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'normal';
  return REWARD_RATES[diff].sink;
}

const DIFF_MULTS: Record<DifficultyId, number> = { easy: 1.0, normal: 1.4, hard: 2.0 };

export function calculateMatchPayout(params: {
  difficulty: string;
  victory: boolean;
  sunk: number;
  partialCoins?: number;
  extraMult?: number;
}): MatchPayout {
  const diff: DifficultyId =
    params.difficulty === 'easy' || params.difficulty === 'hard' ? params.difficulty : 'normal';
  const rates = REWARD_RATES[diff];
  const dMult = DIFF_MULTS[diff] * (Number(params.extraMult) || 1);
  const sunk = Math.max(0, Math.floor(params.sunk || 0));
  const sinkCoins = Math.round(sunk * rates.sink * dMult);
  const partial = Math.max(0, Math.round(Number(params.partialCoins) || 0));

  let bonusLabel = '';
  let bonusCoins = 0;
  if (params.victory) {
    bonusLabel = `Victory (${DIFF_MULTS[diff].toFixed(1)}×)`;
    bonusCoins = Math.round(rates.victory * dMult);
  } else if (partial > 0) {
    bonusLabel = 'Battle Rewards';
    bonusCoins = Math.round((partial + (sunk > 0 ? DEFEAT_PARTICIPATION_BONUS : 0)) * dMult);
  } else if (sunk > 0) {
    bonusLabel = 'Participation Bonus';
    bonusCoins = Math.round(DEFEAT_PARTICIPATION_BONUS * dMult);
  }

  return {
    difficulty: diff,
    sunk,
    sinkRate: Math.round(rates.sink * dMult),
    sinkCoins,
    bonusLabel,
    bonusCoins,
    total: sinkCoins + bonusCoins,
  };
}

/** Shows a subtle temporary "+40" / "+60" / "+85" coin toast top-center directly below the HULL bar. */
export function showCoinToast(parentEl: HTMLElement | null, amount: number): void {
  if (!parentEl || !Number.isFinite(amount) || amount <= 0) return;
  const toast = document.createElement('div');
  toast.className =
    'fixed top-[max(3.15rem,calc(env(safe-area-inset-top)+2.75rem))] right-[max(0.75rem,env(safe-area-inset-right))] z-[44] pointer-events-none select-none ' +
    'px-2.5 py-0.5 rounded-[3px] bg-[#051523]/92 border border-amber-300/60 ' +
    'font-telemetry text-xs font-bold tracking-wider text-amber-200 shadow-lg ' +
    'transition-all duration-300 opacity-0 translate-y-1.5 whitespace-nowrap';
  toast.textContent = `+${Math.floor(amount)}`;
  parentEl.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.remove('opacity-0', 'translate-y-1.5');
    toast.classList.add('opacity-100', 'translate-y-0');
  });

  window.setTimeout(() => {
    toast.classList.remove('opacity-100', 'translate-y-0');
    toast.classList.add('opacity-0', '-translate-y-3');
    window.setTimeout(() => toast.remove(), 320);
  }, 1450);
}

// Initialize immediately on import so crewRoster reflects saved loadout before first frame
ensureLoaded();
