import { safeStorage } from '../utils/safeStorage.js';
import { addCoins, getCoins } from '../game/economy.ts';
import { isSkinOwned } from '../weapons/gunSkins.ts';
import { getSubById, type SubTheme } from './shopData.ts';

export type HullPaintId = 'naval_steel' | 'arctic_ghost' | 'deep_carbon' | 'crimson_kraken' | 'admirals_brass';

export interface HullPaintDef {
  id: HullPaintId;
  name: string;
  cost: number;
  swatchCss: string;
  rimColor: string;
  theme: SubTheme | null; // null = native submarine chassis theme
}

const KEY_OWNED = 'sws_owned_paints';
const KEY_EQ = 'sws_equipped_paint';

/** Reuses the existing zero-KB gun-skin PBR palette for submarine hull paints. */
export const HULL_PAINTS: readonly HullPaintDef[] = [
  {
    id: 'naval_steel', name: 'Naval Steel', cost: 0, rimColor: '#94a3b8',
    swatchCss: 'linear-gradient(135deg,#38495a 0%,#526478 55%,#26323e 100%)',
    theme: null,
  },
  {
    id: 'arctic_ghost', name: 'Arctic Ghost', cost: 1200, rimColor: '#38f2ff',
    swatchCss: 'linear-gradient(135deg,#f1f5f9 0%,#cbd5e1 40%,#64748b 72%,#1e293b 100%)',
    theme: { hull: 0xcbd5e1, deck: 0x3f4f61, accent: 0x1e293b, keel: 0x334155, roughness: 0.50, metalness: 0.16 },
  },
  {
    id: 'deep_carbon', name: 'Deep-Sea Carbon', cost: 2400, rimColor: '#2dff7a',
    swatchCss: 'repeating-linear-gradient(45deg,#111824 0 6px,#2d3a4b 6px 12px)',
    theme: { hull: 0x1b2430, deck: 0x111720, accent: 0xbcd0e2, keel: 0x121822, roughness: 0.28, metalness: 0.44 },
  },
  {
    id: 'crimson_kraken', name: 'Crimson Kraken', cost: 4500, rimColor: '#ff3b3b',
    swatchCss: 'linear-gradient(135deg,#0f1014 0%,#3a0f14 48%,#dc2626 78%,#ff6a1a 100%)',
    theme: { hull: 0x3d1418, deck: 0x161216, accent: 0xe63a2e, keel: 0x200a0c, roughness: 0.36, metalness: 0.44 },
  },
  {
    id: 'admirals_brass', name: "Admiral's Brass", cost: 6800, rimColor: '#ffd75e',
    swatchCss: 'linear-gradient(135deg,#18202a 0%,#334155 40%,#f2c14e 72%,#9b6d16 100%)',
    theme: { hull: 0x202c3a, deck: 0x18202a, accent: 0xf2c14e, keel: 0x2c2018, roughness: 0.26, metalness: 0.58 },
  },
];

const PAINT_MAP = new Map<string, HullPaintDef>(HULL_PAINTS.map((p) => [p.id, p]));
let loaded = false;
let owned = new Set<HullPaintId>(['naval_steel']);
let equipped: HullPaintId = 'naval_steel';

function persist() {
  safeStorage.setItem(KEY_OWNED, JSON.stringify(Array.from(owned)));
  safeStorage.setItem(KEY_EQ, equipped);
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const next = new Set<HullPaintId>(['naval_steel']);
  try {
    const raw = JSON.parse(safeStorage.getItem(KEY_OWNED) || '[]');
    if (Array.isArray(raw)) {
      for (const id of raw) if (PAINT_MAP.has(id)) next.add(id as HullPaintId);
    }
  } catch { /* default */ }
  owned = next;
  const eq = safeStorage.getItem(KEY_EQ) as HullPaintId | null;
  equipped = eq && PAINT_MAP.has(eq) && isPaintUnlockedInternal(eq) ? eq : 'naval_steel';
}

function isPaintUnlockedInternal(id: HullPaintId): boolean {
  if (owned.has(id)) return true;
  if (id === 'crimson_kraken' && isSkinOwned('crimson_kraken')) return true;
  return false;
}

export const getPaintById = (id: string): HullPaintDef => PAINT_MAP.get(id) || HULL_PAINTS[0];
export const getEquippedPaintId = (): HullPaintId => { ensureLoaded(); return equipped; };
export const isPaintOwned = (id: string): boolean => { ensureLoaded(); return PAINT_MAP.has(id) && isPaintUnlockedInternal(id as HullPaintId); };

export function equipPaint(id: string): boolean {
  ensureLoaded();
  if (!isPaintOwned(id)) return false;
  equipped = id as HullPaintId;
  persist();
  return true;
}

export function buyPaint(id: string): { ok: boolean; coins: number } {
  ensureLoaded();
  const def = PAINT_MAP.get(id);
  if (!def) return { ok: false, coins: getCoins() };
  if (isPaintUnlockedInternal(def.id)) {
    equipped = def.id; persist();
    return { ok: true, coins: getCoins() };
  }
  if (getCoins() < def.cost) return { ok: false, coins: getCoins() };
  const bal = addCoins(-def.cost);
  owned.add(def.id); equipped = def.id; persist();
  return { ok: true, coins: bal };
}

/** Resolves effective submarine PBR theme for a chassis + optional paint swatch override. */
export function resolveHullTheme(subId: string, paintId?: string | null): SubTheme {
  const base = getSubById(subId).theme;
  const paint = getPaintById(paintId || getEquippedPaintId());
  return paint.theme || base;
}
