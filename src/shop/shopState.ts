import { safeStorage } from '../utils/safeStorage.js';
import { addCoins, getCoins } from '../game/economy.ts';
import {
  CREW_TRAIN_COSTS, MAX_LEVEL, PARTIAL_REWARDS, SUBMARINES, SUB_MAP, SUPPLY_DROP_CD_MS,
  UPGRADES, UPGRADE_COSTS, getSubById,
  type CrewRoleKey, type SubDef, type SubId, type UpgradeId,
} from './shopData.ts';

const KEY_OWNED_SUBS = 'sws_owned_subs', KEY_EQ_SUB = 'sws_equipped_sub', KEY_TRIAL_SUB = 'sws_trial_sub';
const KEY_UPGRADES = 'sws_upgrades', KEY_CREW_TRAIN = 'sws_crew_train';
const KEY_MATCHES = 'sws_matches_played', KEY_SUPPLY_AT = 'sws_supply_drop_at';

export interface NextUnlockTarget {
  kind: 'sub' | 'upgrade'; name: string; cost: number; current: number; remaining: number; pct: number;
}
export interface FleetPerks {
  subId: SubId; subMaxHp: number; subTurnMult: number; subDiveMult: number;
  detectRateMult: number; reloadMult: number; missileSpeedMult: number; splashMult: number;
  sonarCdMult: number; decoyCharges: number; emergencyPatch: boolean;
  escapeSpeedMult: number; depthChargeDmgMult: number;
  magBonus: number; adsReloadMult: number; headshotMult: number;
  playerMaxHp: number; fieldRecovery: boolean;
  bridgeCdMult: number; extraSalvo: number; coinMult: number;
  crewTrain: Record<CrewRoleKey, number>; reviveSpeedMult: number;
}

let loaded = false, equippedSub: SubId = 'type_vii', trialSub: SubId | null = null;
let ownedSubs = new Set<SubId>(['type_vii']);
let matchesPlayed = 0, supplyDropAt = 0, supplyUsedThisMatch = false;
const upgLv: Record<UpgradeId, number> = {
  sub_armor: 0, torpedo_bay: 0, sonar_decoys: 0, escape_pods: 0,
  rifle_kit: 0, body_armor: 0, bridge_overclock: 0,
};
const crewTrain: Record<CrewRoleKey, number> = { helmsman: 0, sonar: 0, torpedo: 0 };
const partial = { hits: 0, kills: 0, bridge: false };
const subs = new Set<() => void>();

// Pre-allocated perks object mutated in place on change (zero per-frame allocations)
const _perks: FleetPerks = {
  subId: 'type_vii', subMaxHp: 100, subTurnMult: 1, subDiveMult: 1, detectRateMult: 1,
  reloadMult: 1, missileSpeedMult: 1, splashMult: 1, sonarCdMult: 1, decoyCharges: 1,
  emergencyPatch: false, escapeSpeedMult: 1, depthChargeDmgMult: 1, magBonus: 0,
  adsReloadMult: 1, headshotMult: 1, playerMaxHp: 100, fieldRecovery: false,
  bridgeCdMult: 1, extraSalvo: 0, coinMult: 1, crewTrain: { helmsman: 0, sonar: 0, torpedo: 0 },
  reviveSpeedMult: 1,
};

function recomputePerks() {
  const s = getSubById(trialSub || equippedSub);
  const armor = upgLv.sub_armor, torp = upgLv.torpedo_bay, sonar = upgLv.sonar_decoys;
  const pods = upgLv.escape_pods, rifle = upgLv.rifle_kit, body = upgLv.body_armor, br = upgLv.bridge_overclock;
  _perks.subId = s.id;
  _perks.subMaxHp = Math.round(100 * s.maxHpMult * (1 + armor * 0.15));
  _perks.subTurnMult = s.turnMult * (1 + crewTrain.helmsman * 0.04);
  _perks.subDiveMult = s.diveMult * (1 + crewTrain.helmsman * 0.04);
  _perks.detectRateMult = s.detectRateMult;
  _perks.reloadMult = s.reloadMult * Math.pow(0.93, torp) * Math.pow(0.95, crewTrain.torpedo);
  _perks.missileSpeedMult = 1 + torp * 0.07;
  _perks.splashMult = s.splashMult * (torp >= MAX_LEVEL ? 1.25 : 1.0);
  _perks.sonarCdMult = s.sonarCdMult * Math.pow(0.90, sonar) * Math.pow(0.95, crewTrain.sonar);
  _perks.decoyCharges = sonar >= MAX_LEVEL ? 2 : 1;
  _perks.emergencyPatch = armor >= MAX_LEVEL;
  _perks.escapeSpeedMult = 1 + pods * 0.08;
  _perks.depthChargeDmgMult = pods >= MAX_LEVEL ? 0.60 : 1.0;
  _perks.magBonus = rifle * 4;
  _perks.adsReloadMult = Math.pow(0.94, rifle);
  _perks.headshotMult = rifle >= MAX_LEVEL ? 1.25 : 1.0;
  _perks.playerMaxHp = 100 + body * 12;
  _perks.fieldRecovery = body >= MAX_LEVEL;
  _perks.bridgeCdMult = Math.pow(0.93, br);
  _perks.extraSalvo = br >= MAX_LEVEL ? 1 : 0;
  _perks.coinMult = s.coinMult;
  _perks.crewTrain.helmsman = crewTrain.helmsman;
  _perks.crewTrain.sonar = crewTrain.sonar;
  _perks.crewTrain.torpedo = crewTrain.torpedo;
  _perks.reviveSpeedMult = 1 + (crewTrain.helmsman + crewTrain.sonar + crewTrain.torpedo) * 0.04;
}

function persist() {
  safeStorage.setItem(KEY_OWNED_SUBS, JSON.stringify(Array.from(ownedSubs)));
  safeStorage.setItem(KEY_EQ_SUB, equippedSub);
  if (trialSub) safeStorage.setItem(KEY_TRIAL_SUB, trialSub); else safeStorage.removeItem(KEY_TRIAL_SUB);
  safeStorage.setItem(KEY_UPGRADES, JSON.stringify(upgLv));
  safeStorage.setItem(KEY_CREW_TRAIN, JSON.stringify(crewTrain));
  safeStorage.setItem(KEY_MATCHES, String(matchesPlayed));
  safeStorage.setItem(KEY_SUPPLY_AT, String(supplyDropAt));
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const nextSubs = new Set<SubId>(['type_vii']);
  try {
    const raw = JSON.parse(safeStorage.getItem(KEY_OWNED_SUBS) || '[]');
    if (Array.isArray(raw)) for (const id of raw) if (SUB_MAP.has(id)) nextSubs.add(id as SubId);
  } catch { /* default */ }
  ownedSubs = nextSubs;
  const eq = safeStorage.getItem(KEY_EQ_SUB) as SubId | null;
  equippedSub = eq && ownedSubs.has(eq) ? eq : 'type_vii';
  const tr = safeStorage.getItem(KEY_TRIAL_SUB) as SubId | null;
  trialSub = tr && SUB_MAP.has(tr) && !ownedSubs.has(tr) ? tr : null;
  try {
    const raw = JSON.parse(safeStorage.getItem(KEY_UPGRADES) || '{}');
    if (raw && typeof raw === 'object') {
      for (const u of UPGRADES) upgLv[u.id] = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(raw[u.id]) || 0)));
    }
  } catch { /* default */ }
  try {
    const raw = JSON.parse(safeStorage.getItem(KEY_CREW_TRAIN) || '{}');
    if (raw && typeof raw === 'object') {
      for (const r of ['helmsman', 'sonar', 'torpedo'] as CrewRoleKey[]) {
        crewTrain[r] = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(raw[r]) || 0)));
      }
    }
  } catch { /* default */ }
  matchesPlayed = Math.max(0, Math.floor(Number(safeStorage.getItem(KEY_MATCHES) || '0') || 0));
  supplyDropAt = Math.max(0, Math.floor(Number(safeStorage.getItem(KEY_SUPPLY_AT) || '0') || 0));
  recomputePerks();
}

const notify = () => { recomputePerks(); persist(); subs.forEach((fn) => fn()); };

export const subscribeShopChange = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
export const getFleetPerks = (): FleetPerks => { ensureLoaded(); return _perks; };
export const getActiveSubId = (): SubId => { ensureLoaded(); return trialSub || equippedSub; };
export const getActiveSub = (): SubDef => getSubById(getActiveSubId());
export const getEquippedSubId = (): SubId => { ensureLoaded(); return equippedSub; };
export const getTrialSubId = (): SubId | null => { ensureLoaded(); return trialSub; };
export const isSubOwned = (id: string): boolean => { ensureLoaded(); return ownedSubs.has(id as SubId); };
export const getUpgradeLevel = (id: UpgradeId): number => { ensureLoaded(); return upgLv[id] || 0; };
export const getUpgradeCost = (id: UpgradeId): number => UPGRADE_COSTS[getUpgradeLevel(id)] ?? 0;
export const getCrewTrainLevel = (r: CrewRoleKey): number => { ensureLoaded(); return crewTrain[r] || 0; };
export const getCrewTrainCost = (r: CrewRoleKey): number => CREW_TRAIN_COSTS[getCrewTrainLevel(r)] ?? 0;
export const getMatchesPlayed = (): number => { ensureLoaded(); return matchesPlayed; };

export function buySub(id: string): { ok: boolean; coins: number } {
  ensureLoaded();
  const def = SUB_MAP.get(id);
  if (!def || ownedSubs.has(def.id)) return { ok: false, coins: getCoins() };
  if (getCoins() < def.cost) return { ok: false, coins: getCoins() };
  const bal = addCoins(-def.cost);
  ownedSubs.add(def.id); equippedSub = def.id; if (trialSub === def.id) trialSub = null;
  notify(); return { ok: true, coins: bal };
}
export function equipSub(id: string): boolean {
  ensureLoaded();
  const def = SUB_MAP.get(id);
  if (!def || !ownedSubs.has(def.id)) return false;
  equippedSub = def.id; trialSub = null; notify(); return true;
}
export function activateSubTrial(id: string): boolean {
  ensureLoaded();
  const def = SUB_MAP.get(id);
  if (!def || ownedSubs.has(def.id)) return false;
  trialSub = def.id; notify(); return true;
}
export function consumeSubTrial(): void { ensureLoaded(); if (trialSub) { trialSub = null; notify(); } }

export function buyUpgrade(id: UpgradeId): { ok: boolean; level: number; coins: number } {
  ensureLoaded();
  const cur = upgLv[id];
  if (cur >= MAX_LEVEL) return { ok: false, level: cur, coins: getCoins() };
  const cost = UPGRADE_COSTS[cur];
  if (getCoins() < cost) return { ok: false, level: cur, coins: getCoins() };
  const bal = addCoins(-cost); upgLv[id] = cur + 1; notify();
  return { ok: true, level: upgLv[id], coins: bal };
}
export function buyCrewTraining(role: CrewRoleKey): { ok: boolean; level: number; coins: number } {
  ensureLoaded();
  const cur = crewTrain[role];
  if (cur >= MAX_LEVEL) return { ok: false, level: cur, coins: getCoins() };
  const cost = CREW_TRAIN_COSTS[cur];
  if (getCoins() < cost) return { ok: false, level: cur, coins: getCoins() };
  const bal = addCoins(-cost); crewTrain[role] = cur + 1; notify();
  return { ok: true, level: crewTrain[role], coins: bal };
}

export function resetPartialMatch(): void { partial.hits = 0; partial.kills = 0; partial.bridge = false; }
export function recordPartialEvent(kind: 'hit' | 'kill' | 'bridge'): void {
  if (kind === 'hit') partial.hits += 1;
  else if (kind === 'kill') partial.kills += 1;
  else partial.bridge = true;
}
export function getPartialLossCoins(): { coins: number; hits: number; kills: number; bridge: boolean } {
  return {
    hits: partial.hits, kills: partial.kills, bridge: partial.bridge,
    coins: partial.hits * PARTIAL_REWARDS.hit + partial.kills * PARTIAL_REWARDS.kill + (partial.bridge ? PARTIAL_REWARDS.bridge : 0),
  };
}

export function noteMatchStarted(): void { ensureLoaded(); matchesPlayed += 1; supplyUsedThisMatch = false; resetPartialMatch(); persist(); }
export function getSupplyDropCooldownMs(): number {
  ensureLoaded();
  const now = Date.now();
  if (supplyDropAt > now) { supplyDropAt = now; persist(); }
  const left = supplyDropAt > 0 ? Math.max(0, supplyDropAt + SUPPLY_DROP_CD_MS - now) : 0;
  return left > 0 ? left : (supplyUsedThisMatch ? SUPPLY_DROP_CD_MS : 0);
}
export const canClaimSupplyDrop = (): boolean => getSupplyDropCooldownMs() <= 0;
export function markSupplyDropClaimed(): void { ensureLoaded(); supplyDropAt = Date.now(); supplyUsedThisMatch = true; persist(); }

export function getNextUnlockTarget(balance: number): NextUnlockTarget | null {
  ensureLoaded();
  let best: { kind: 'sub' | 'upgrade'; name: string; cost: number } | null = null;
  for (const s of SUBMARINES) if (!ownedSubs.has(s.id) && (!best || s.cost < best.cost)) best = { kind: 'sub', name: s.name, cost: s.cost };
  for (const u of UPGRADES) {
    const lv = upgLv[u.id];
    if (lv < MAX_LEVEL) { const c = UPGRADE_COSTS[lv]; if (!best || c < best.cost) best = { kind: 'upgrade', name: `${u.name} Lv ${lv + 1}`, cost: c }; }
  }
  if (!best) return null;
  const cur = Math.max(0, Math.floor(balance)), rem = Math.max(0, best.cost - cur);
  return { ...best, current: cur, remaining: rem, pct: Math.min(100, Math.round((cur / Math.max(1, best.cost)) * 100)) };
}

export function hasAffordableOrClaimable(balance: number, claimableCount: number): boolean {
  ensureLoaded();
  if (claimableCount > 0) return true;
  if (SUBMARINES.some((s) => !ownedSubs.has(s.id) && balance >= s.cost)) return true;
  if (UPGRADES.some((u) => upgLv[u.id] < MAX_LEVEL && balance >= UPGRADE_COSTS[upgLv[u.id]])) return true;
  return (['helmsman', 'sonar', 'torpedo'] as CrewRoleKey[]).some((r) => crewTrain[r] < MAX_LEVEL && balance >= CREW_TRAIN_COSTS[crewTrain[r]]);
}
