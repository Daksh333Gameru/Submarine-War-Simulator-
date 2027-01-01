import * as THREE from 'three';
import { safeStorage } from '../utils/safeStorage.js';
import { addCoins, getCoins } from '../game/economy.ts';
import { getGunmetalMat } from '../materials/navalPbr.ts';

export type GunSkinId = 'standard' | 'arctic_ghost' | 'deep_carbon' | 'hazard' | 'crimson_kraken' | 'admirals_brass';
export type ReticleShape = 'dot' | 'chevron' | 'ring-dot';
export interface GunSkinPerks {
  recoilMult: number; swayMult: number; adsReloadMult: number;
  magBonus: number; staggerBonus: number; headshotMult: number; coinBonusMult: number;
}
export interface GunSkinDef {
  id: GunSkinId; name: string; costCoins: number; milestoneRaids?: number;
  reticleShape: ReticleShape; reticleColor: string; reticleHex: number;
  perkLabel: string; swatchCss: string; perks: GunSkinPerks;
}
export interface GunSkinMatSet {
  bodyMat: THREE.MeshStandardMaterial; accentMat: THREE.MeshStandardMaterial;
  boltMat: THREE.MeshStandardMaterial; ventMat: THREE.MeshStandardMaterial | null;
}

const KEY_OWNED = 'sws_owned_skins', KEY_EQUIPPED = 'sws_equipped_skin', KEY_RAIDS = 'sws_raids_repelled';
const BASE_PERKS: GunSkinPerks = { recoilMult: 1, swayMult: 1, adsReloadMult: 1, magBonus: 0, staggerBonus: 0, headshotMult: 1, coinBonusMult: 1 };

export const GUN_SKINS: readonly GunSkinDef[] = [
  { id: 'standard', name: 'Standard Issue', costCoins: 0, reticleShape: 'dot', reticleColor: '#ff2b2b', reticleHex: 0xff2b2b, perkLabel: 'Balanced baseline', swatchCss: 'linear-gradient(135deg,#2d3845 0%,#4b5a69 52%,#1c242e 100%)', perks: BASE_PERKS },
  { id: 'arctic_ghost', name: 'Arctic Ghost', costCoins: 1800, reticleShape: 'dot', reticleColor: '#38bdf8', reticleHex: 0x38bdf8, perkLabel: '-15% Recoil & Sway', swatchCss: 'linear-gradient(135deg,#e2e8f0 0%,#94a3b8 42%,#f8fafc 68%,#334155 100%)', perks: { ...BASE_PERKS, recoilMult: 0.85, swayMult: 0.85 } },
  { id: 'deep_carbon', name: 'Deep-Sea Carbon', costCoins: 3500, reticleShape: 'dot', reticleColor: '#34d399', reticleHex: 0x34d399, perkLabel: '+20% Faster Aim & Reload', swatchCss: 'repeating-linear-gradient(45deg,#111827 0 6px,#1f2937 6px 12px)', perks: { ...BASE_PERKS, adsReloadMult: 0.8 } },
  { id: 'hazard', name: 'Hazard Industrial', costCoins: 5500, reticleShape: 'chevron', reticleColor: '#fbbf24', reticleHex: 0xfbbf24, perkLabel: '+5 Mag (29 rds) · Hit Stagger', swatchCss: 'repeating-linear-gradient(-45deg,#eab308 0 10px,#18181b 10px 20px)', perks: { ...BASE_PERKS, magBonus: 5, staggerBonus: 0.45 } },
  { id: 'crimson_kraken', name: 'Crimson Kraken', costCoins: 9500, milestoneRaids: 5, reticleShape: 'ring-dot', reticleColor: '#ff2e3b', reticleHex: 0xff2e3b, perkLabel: '+20% Headshot · Faster Aim', swatchCss: 'linear-gradient(135deg,#0f1115 0%,#1f1215 48%,#dc2626 76%,#f97316 100%)', perks: { ...BASE_PERKS, adsReloadMult: 0.88, headshotMult: 1.2 } },
  { id: 'admirals_brass', name: "Admiral's Brass", costCoins: 16000, reticleShape: 'dot', reticleColor: '#fbbf24', reticleHex: 0xfbbf24, perkLabel: '+15% Bonus Coins', swatchCss: 'linear-gradient(135deg,#12161c 0%,#262d38 44%,#d4a03a 70%,#785517 100%)', perks: { ...BASE_PERKS, coinBonusMult: 1.15 } },
];

const SKIN_MAP = new Map<string, GunSkinDef>(GUN_SKINS.map((s) => [s.id, s]));
const matCache = new Map<GunSkinId, GunSkinMatSet>();
const texCache: THREE.CanvasTexture[] = [];
const subs = new Set<(id: GunSkinId) => void>();
let loaded = false, owned = new Set<GunSkinId>(['standard']), equipped: GunSkinId = 'standard', raidsRepelled = 0;

function persist() {
  safeStorage.setItem(KEY_OWNED, JSON.stringify(Array.from(owned)));
  safeStorage.setItem(KEY_EQUIPPED, equipped);
  safeStorage.setItem(KEY_RAIDS, String(raidsRepelled));
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  raidsRepelled = Math.max(0, Math.floor(Number(safeStorage.getItem(KEY_RAIDS) || '0') || 0));
  const next = new Set<GunSkinId>(['standard']);
  try {
    const raw = safeStorage.getItem(KEY_OWNED);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) for (const id of arr) if (SKIN_MAP.has(id)) next.add(id as GunSkinId);
    }
  } catch { /* fallback to standard */ }
  if (raidsRepelled >= 5) next.add('crimson_kraken');
  owned = next;
  const eq = safeStorage.getItem(KEY_EQUIPPED) as GunSkinId | null;
  equipped = eq && owned.has(eq) ? eq : 'standard';
}

function makePatternTex(draw: (ctx: CanvasRenderingContext2D, s: number) => void, repeat = 2): THREE.CanvasTexture {
  const s = 128, c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat); tex.needsUpdate = true; texCache.push(tex);
  return tex;
}

/** Lazy cached procedural PBR materials for all 6 weapon skins (zero external URLs). */
export function getSkinMaterialSet(id: string): GunSkinMatSet {
  const key: GunSkinId = SKIN_MAP.has(id) ? (id as GunSkinId) : 'standard';
  const hit = matCache.get(key);
  if (hit) return hit;

  let set: GunSkinMatSet;
  if (key === 'arctic_ghost') {
    const camo = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#d9e2ea'; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#9aa8b6'; ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(54, 0); ctx.lineTo(72, 44); ctx.lineTo(14, 62); ctx.fill();
      ctx.fillStyle = '#eef3f7'; ctx.beginPath(); ctx.moveTo(68, 70); ctx.lineTo(128, 48); ctx.lineTo(128, 108); ctx.lineTo(54, 128); ctx.fill();
      ctx.fillStyle = '#5c6a78'; ctx.fillRect(24, 92, 40, 22); ctx.fillRect(92, 16, 26, 28);
    }, 1.5);
    set = { bodyMat: new THREE.MeshStandardMaterial({ map: camo, roughness: 0.72, metalness: 0.16 }), accentMat: getGunmetalMat({ color: 0x26313d, roughness: 0.42, metalness: 0.78 }), boltMat: getGunmetalMat({ color: 0x9aa8b8, roughness: 0.24, metalness: 0.9 }), ventMat: null };
  } else if (key === 'deep_carbon') {
    const weave = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#12161c'; ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 8) for (let x = 0; x < s; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        ctx.fillStyle = alt ? '#232b36' : '#0f141a'; ctx.fillRect(x, y, 7, 4);
        ctx.fillStyle = alt ? '#1a212b' : '#2d3745'; ctx.fillRect(x, y + 4, 7, 4);
      }
    }, 3);
    set = { bodyMat: new THREE.MeshStandardMaterial({ map: weave, roughness: 0.34, metalness: 0.62 }), accentMat: getGunmetalMat({ color: 0x161d24, roughness: 0.28, metalness: 0.82 }), boltMat: new THREE.MeshStandardMaterial({ color: 0xaab9c7, roughness: 0.18, metalness: 0.94 }), ventMat: null };
  } else if (key === 'hazard') {
    const stripes = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#e5b118'; ctx.fillRect(0, 0, s, s); ctx.fillStyle = '#1b1d21';
      for (let i = -s; i < s * 2; i += 32) { ctx.beginPath(); ctx.moveTo(i, s); ctx.lineTo(i + 15, s); ctx.lineTo(i + 15 + s, 0); ctx.lineTo(i + s, 0); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(70,76,84,0.22)'; ctx.fillRect(10, 14, 34, 6); ctx.fillRect(70, 94, 42, 8);
    }, 1.5);
    set = { bodyMat: new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.56, metalness: 0.42 }), accentMat: getGunmetalMat({ color: 0x2a2f35, roughness: 0.5, metalness: 0.72 }), boltMat: getGunmetalMat({ color: 0xb8c0c8, roughness: 0.3, metalness: 0.88 }), ventMat: null };
  } else if (key === 'crimson_kraken') {
    const forged = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#121318'; ctx.fillRect(0, 0, s, s); ctx.strokeStyle = '#ff3b1f'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(44, 52); ctx.lineTo(92, 26); ctx.lineTo(128, 42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, 128); ctx.lineTo(66, 86); ctx.lineTo(118, 98); ctx.stroke();
    }, 1.4);
    const ventMat = new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff3814, emissiveIntensity: 2.35, roughness: 0.22, metalness: 0.2 });
    set = { bodyMat: new THREE.MeshStandardMaterial({ map: forged, emissiveMap: forged, emissive: 0xff2b10, emissiveIntensity: 0.95, roughness: 0.38, metalness: 0.86 }), accentMat: getGunmetalMat({ color: 0x1a1518, roughness: 0.34, metalness: 0.88 }), boltMat: ventMat, ventMat };
  } else if (key === 'admirals_brass') {
    const damascus = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#141920'; ctx.fillRect(0, 0, s, s); ctx.strokeStyle = '#2d3748'; ctx.lineWidth = 3;
      for (let y = 8; y < s; y += 14) { ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(42, y - 8, 84, y + 8, s, y); ctx.stroke(); }
    }, 1.8);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.22, metalness: 0.94 });
    set = { bodyMat: new THREE.MeshStandardMaterial({ map: damascus, roughness: 0.26, metalness: 0.9 }), accentMat: brass, boltMat: brass, ventMat: null };
  } else {
    set = { bodyMat: getGunmetalMat({ color: 0x2d3845, roughness: 0.36, metalness: 0.84 }), accentMat: getGunmetalMat({ color: 0x5c6d80, roughness: 0.26, metalness: 0.9 }), boltMat: getGunmetalMat({ color: 0x7c8ea2, roughness: 0.24, metalness: 0.92 }), ventMat: null };
  }
  matCache.set(key, set);
  return set;
}

export const getSkinById = (id: string): GunSkinDef => SKIN_MAP.get(id) || GUN_SKINS[0];
export const getEquippedSkinId = (): GunSkinId => { ensureLoaded(); return equipped; };
export const getEquippedSkin = (): GunSkinDef => getSkinById(getEquippedSkinId());
export const getOwnedSkinIds = (): GunSkinId[] => { ensureLoaded(); return Array.from(owned); };
export const getRaidsRepelled = (): number => { ensureLoaded(); return raidsRepelled; };
export const isSkinOwned = (id: string): boolean => { ensureLoaded(); return owned.has(id as GunSkinId); };
export const subscribeGunSkinChange = (fn: (id: GunSkinId) => void): (() => void) => { subs.add(fn); return () => { subs.delete(fn); }; };

export function equipGunSkin(id: string): boolean {
  ensureLoaded();
  const def = SKIN_MAP.get(id);
  if (!def || !owned.has(def.id)) return false;
  equipped = def.id; persist(); subs.forEach((fn) => fn(equipped)); return true;
}

export function buyGunSkin(id: string): { ok: boolean; reason?: 'owned' | 'insufficient' | 'invalid'; coins: number } {
  ensureLoaded();
  const def = SKIN_MAP.get(id);
  if (!def) return { ok: false, reason: 'invalid', coins: getCoins() };
  if (owned.has(def.id)) return { ok: true, reason: 'owned', coins: getCoins() };
  const bal = getCoins();
  if (!Number.isFinite(bal) || def.costCoins <= 0 || bal < def.costCoins) return { ok: false, reason: 'insufficient', coins: bal };
  const next = addCoins(-def.costCoins);
  owned.add(def.id); equipped = def.id; persist(); subs.forEach((fn) => fn(equipped));
  return { ok: true, coins: next };
}

/** Increments repelled sub raids and auto-unlocks Crimson Kraken at milestone 5. */
export function recordRaidRepelled(): { raids: number; unlockedKraken: boolean } {
  ensureLoaded();
  raidsRepelled += 1;
  let unlockedKraken = false;
  if (raidsRepelled >= 5 && !owned.has('crimson_kraken')) { owned.add('crimson_kraken'); unlockedKraken = true; }
  persist();
  return { raids: raidsRepelled, unlockedKraken };
}

export function disposeGunSkins(): void {
  matCache.forEach((s) => {
    if (!s.bodyMat.userData.managedByNavalPbr) s.bodyMat.dispose();
    if (!s.accentMat.userData.managedByNavalPbr) s.accentMat.dispose();
    if (!s.boltMat.userData.managedByNavalPbr && s.boltMat !== s.accentMat) s.boltMat.dispose();
    if (s.ventMat && s.ventMat !== s.boltMat) s.ventMat.dispose();
  });
  matCache.clear();
  for (const t of texCache) t.dispose();
  texCache.length = 0;
}
