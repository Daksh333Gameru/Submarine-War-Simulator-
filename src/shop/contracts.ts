import { safeStorage } from '../utils/safeStorage.js';
import { addCoins } from '../game/economy.ts';

export type ContractEvent = 'sink' | 'deck_win' | 'ghost_strike' | 'repel_raid' | 'headshot' | 'reach_bridge';

export interface ContractDef {
  id: string;
  event: ContractEvent;
  title: string;
  target: number;
  reward: number;
}

export interface ActiveContract {
  id: string;
  progress: number;
}

const KEY_CONTRACTS = 'sws_contracts';
const ACTIVE_SLOTS = 3;

export const CONTRACT_POOL: readonly ContractDef[] = [
  { id: 'sink_2', event: 'sink', title: 'Sink 2 Enemy Ships', target: 2, reward: 400 },
  { id: 'win_deck', event: 'deck_win', title: 'Win a Deck Fight', target: 1, reward: 450 },
  { id: 'ghost_1', event: 'ghost_strike', title: 'Land 1 Ghost Strike', target: 1, reward: 350 },
  { id: 'repel_1', event: 'repel_raid', title: 'Repel 1 Sub Raid', target: 1, reward: 500 },
  { id: 'headshot_5', event: 'headshot', title: 'Get 5 Headshots', target: 5, reward: 350 },
  { id: 'bridge_1', event: 'reach_bridge', title: 'Reach Warship Bridge', target: 1, reward: 400 },
];

const POOL_MAP = new Map<string, ContractDef>(CONTRACT_POOL.map((c) => [c.id, c]));
let loaded = false;
let active: ActiveContract[] = [];
const listeners = new Set<() => void>();

function pickReplacement(exclude: Set<string>): ActiveContract {
  const choices = CONTRACT_POOL.filter((c) => !exclude.has(c.id));
  const src = choices.length ? choices : CONTRACT_POOL;
  const pick = src[Math.floor(Math.random() * src.length)];
  return { id: pick.id, progress: 0 };
}

function fillDefaults() {
  const used = new Set(active.map((a) => a.id));
  while (active.length < ACTIVE_SLOTS) {
    const next = pickReplacement(used);
    used.add(next.id);
    active.push(next);
  }
}

function persist() {
  safeStorage.setItem(KEY_CONTRACTS, JSON.stringify(active));
  listeners.forEach((fn) => fn());
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const next: ActiveContract[] = [];
  const seen = new Set<string>();
  try {
    const raw = JSON.parse(safeStorage.getItem(KEY_CONTRACTS) || '[]');
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (!item || typeof item.id !== 'string' || !POOL_MAP.has(item.id) || seen.has(item.id)) continue;
        const def = POOL_MAP.get(item.id)!;
        const p = Math.max(0, Math.min(def.target, Math.floor(Number(item.progress) || 0)));
        next.push({ id: item.id, progress: p });
        seen.add(item.id);
        if (next.length >= ACTIVE_SLOTS) break;
      }
    }
  } catch { /* default fill */ }
  active = next;
  fillDefaults();
}

export function subscribeContracts(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getActiveContracts(): Array<{ def: ContractDef; progress: number; done: boolean }> {
  ensureLoaded();
  return active.map((a) => {
    const def = POOL_MAP.get(a.id) || CONTRACT_POOL[0];
    return { def, progress: Math.min(def.target, a.progress), done: a.progress >= def.target };
  });
}

export function getClaimableContractCount(): number {
  ensureLoaded();
  let count = 0;
  for (const a of active) {
    const def = POOL_MAP.get(a.id);
    if (def && a.progress >= def.target) count += 1;
  }
  return count;
}

export function trackContractEvent(event: ContractEvent, delta = 1): void {
  ensureLoaded();
  if (delta <= 0) return;
  let changed = false;
  for (const a of active) {
    const def = POOL_MAP.get(a.id);
    if (!def || def.event !== event || a.progress >= def.target) continue;
    a.progress = Math.min(def.target, a.progress + delta);
    changed = true;
  }
  if (changed) persist();
}

export function claimContract(idx: number): { ok: boolean; reward: number; coins: number } {
  ensureLoaded();
  const slot = active[idx];
  if (!slot) return { ok: false, reward: 0, coins: 0 };
  const def = POOL_MAP.get(slot.id);
  if (!def || slot.progress < def.target) return { ok: false, reward: 0, coins: 0 };
  const bal = addCoins(def.reward);
  const used = new Set(active.map((a) => a.id));
  active[idx] = pickReplacement(used);
  persist();
  return { ok: true, reward: def.reward, coins: bal };
}

export function swapContract(idx: number): boolean {
  ensureLoaded();
  if (!active[idx]) return false;
  const used = new Set(active.map((a) => a.id));
  active[idx] = pickReplacement(used);
  persist();
  return true;
}
