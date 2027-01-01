import * as THREE from 'three';
import { safeStorage } from '../utils/safeStorage.js';
import { addCoins, getCoins } from '../game/economy.ts';

export type GunSkinId = 'standard' | 'arctic_ghost' | 'deep_carbon' | 'hazard' | 'crimson_kraken' | 'admirals_brass';
export type GunSkinRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type ReticleShape = 'dot' | 'chevron' | 'ring-dot';

export interface GunSkinPerks {
  recoilMult: number; swayMult: number; adsReloadMult: number;
  magBonus: number; staggerBonus: number; headshotMult: number; coinBonusMult: number;
}
export interface GunSkinDef {
  id: GunSkinId; name: string; rarity: GunSkinRarity; rarityLabel: string;
  rarityColor: string; rarityHex: number; costCoins: number; milestoneRaids?: number;
  reticleShape: ReticleShape; reticleName: string; reticleColor: string; reticleHex: number;
  perkLabel: string; swatchCss: string; perks: GunSkinPerks;
}
export interface GunSkinMatSet {
  bodyMat: THREE.MeshStandardMaterial; accentMat: THREE.MeshStandardMaterial;
  magMat: THREE.MeshStandardMaterial; gripMat: THREE.MeshStandardMaterial;
  ventMat: THREE.MeshStandardMaterial | null;
}

const KEY_OWNED = 'sws_owned_skins', KEY_EQUIPPED = 'sws_equipped_skin', KEY_RAIDS = 'sws_raids_repelled';
const BASE_PERKS: GunSkinPerks = { recoilMult: 1, swayMult: 1, adsReloadMult: 1, magBonus: 0, staggerBonus: 0, headshotMult: 1, coinBonusMult: 1 };

export const GUN_SKINS: readonly GunSkinDef[] = [
  { id: 'standard', name: 'Standard Issue', rarity: 'common', rarityLabel: 'STARTER', rarityColor: '#94a3b8', rarityHex: 0x94a3b8, costCoins: 0, reticleShape: 'dot', reticleName: 'Red Dot', reticleColor: '#ff2b2b', reticleHex: 0xff2b2b, perkLabel: 'Balanced baseline', swatchCss: 'linear-gradient(135deg,#2d333b 0%,#526070 55%,#1f252c 100%)', perks: BASE_PERKS },
  { id: 'arctic_ghost', name: 'Arctic Ghost', rarity: 'rare', rarityLabel: 'RARE', rarityColor: '#38f2ff', rarityHex: 0x38f2ff, costCoins: 1800, reticleShape: 'dot', reticleName: 'Ice-Cyan Dot', reticleColor: '#38f2ff', reticleHex: 0x38f2ff, perkLabel: '-15% Recoil & Sway', swatchCss: 'linear-gradient(135deg,#f1f5f9 0%,#cbd5e1 38%,#64748b 68%,#1e293b 100%)', perks: { ...BASE_PERKS, recoilMult: 0.85, swayMult: 0.85 } },
  { id: 'deep_carbon', name: 'Deep-Sea Carbon', rarity: 'rare', rarityLabel: 'RARE', rarityColor: '#2dff7a', rarityHex: 0x2dff7a, costCoins: 3500, reticleShape: 'dot', reticleName: 'Emerald Dot', reticleColor: '#2dff7a', reticleHex: 0x2dff7a, perkLabel: '+20% Faster Aim & Reload', swatchCss: 'repeating-linear-gradient(45deg,#111824 0 6px,#2d3a4b 6px 12px)', perks: { ...BASE_PERKS, adsReloadMult: 0.8 } },
  { id: 'hazard', name: 'Hazard Industrial', rarity: 'epic', rarityLabel: 'EPIC', rarityColor: '#ffb82e', rarityHex: 0xffb82e, costCoins: 5500, reticleShape: 'chevron', reticleName: 'Amber Chevron', reticleColor: '#ffb82e', reticleHex: 0xffb82e, perkLabel: '+5 Mag (29 rds) · Hit Stagger', swatchCss: 'repeating-linear-gradient(-45deg,#f5be18 0 10px,#15181c 10px 20px)', perks: { ...BASE_PERKS, magBonus: 5, staggerBonus: 0.45 } },
  { id: 'crimson_kraken', name: 'Crimson Kraken', rarity: 'legendary', rarityLabel: 'LEGENDARY', rarityColor: '#ff3b3b', rarityHex: 0xff3b3b, costCoins: 9500, milestoneRaids: 5, reticleShape: 'ring-dot', reticleName: 'Crimson Ring-Dot', reticleColor: '#ff2a3c', reticleHex: 0xff2a3c, perkLabel: '+20% Headshot · Faster Aim', swatchCss: 'linear-gradient(135deg,#0f1014 0%,#3a0f14 48%,#dc2626 76%,#ff6a1a 100%)', perks: { ...BASE_PERKS, adsReloadMult: 0.88, headshotMult: 1.2 } },
  { id: 'admirals_brass', name: "Admiral's Brass", rarity: 'mythic', rarityLabel: 'MYTHIC', rarityColor: '#ffd75e', rarityHex: 0xffd75e, costCoins: 16000, reticleShape: 'dot', reticleName: 'Gold Precision Dot', reticleColor: '#ffd75e', reticleHex: 0xffd75e, perkLabel: '+15% Bonus Coins', swatchCss: 'linear-gradient(135deg,#18202a 0%,#334155 40%,#f2c14e 72%,#9b6d16 100%)', perks: { ...BASE_PERKS, coinBonusMult: 1.15 } },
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

function makePatternTex(draw: (ctx: CanvasRenderingContext2D, s: number) => void, rx = 1, ry = 1): THREE.CanvasTexture {
  const s = 256, c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry); tex.needsUpdate = true; texCache.push(tex);
  return tex;
}

const stdMat = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

/** Lazy cached PBR materials balanced (metalness 0.12-0.58) for bold Low/High/Ultra readability. */
export function getSkinMaterialSet(id: string): GunSkinMatSet {
  const key: GunSkinId = SKIN_MAP.has(id) ? (id as GunSkinId) : 'standard';
  const hit = matCache.get(key);
  if (hit) return hit;

  let set: GunSkinMatSet;
  if (key === 'arctic_ghost') {
    const camo = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#edf3f8'; ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#a3b3c4';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(136, 0); ctx.lineTo(78, 120); ctx.lineTo(0, 90); ctx.fill();
      ctx.beginPath(); ctx.moveTo(154, 118); ctx.lineTo(256, 86); ctx.lineTo(256, 210); ctx.lineTo(128, 256); ctx.fill();
      ctx.fillStyle = '#3f4f61';
      ctx.beginPath(); ctx.moveTo(168, 26); ctx.lineTo(256, 0); ctx.lineTo(256, 70); ctx.lineTo(192, 92); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 148); ctx.lineTo(96, 174); ctx.lineTo(68, 256); ctx.lineTo(0, 256); ctx.fill();
      ctx.fillStyle = '#f8fbff';
      ctx.beginPath(); ctx.moveTo(96, 48); ctx.lineTo(176, 82); ctx.lineTo(134, 168); ctx.lineTo(64, 134); ctx.fill();
    }, 1.2, 1.0);
    set = { bodyMat: stdMat({ map: camo, roughness: 0.52, metalness: 0.14 }), accentMat: stdMat({ color: 0x1a212a, roughness: 0.44, metalness: 0.44 }), magMat: stdMat({ map: camo, color: 0xd9e4ee, roughness: 0.5, metalness: 0.18 }), gripMat: stdMat({ color: 0x1d252e, roughness: 0.78, metalness: 0.1 }), ventMat: null };
  } else if (key === 'deep_carbon') {
    const weave = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#111720'; ctx.fillRect(0, 0, s, s);
      ctx.save(); ctx.translate(s * 0.5, s * 0.5); ctx.rotate(Math.PI / 4); ctx.translate(-s, -s);
      for (let y = 0; y < s * 2; y += 14) for (let x = 0; x < s * 2; x += 14) {
        const alt = ((x + y) / 14) % 2 === 0;
        ctx.fillStyle = alt ? '#2e3c4f' : '#121822'; ctx.fillRect(x, y, 12, 6);
        ctx.fillStyle = alt ? '#1b2430' : '#40536b'; ctx.fillRect(x, y + 6, 12, 6);
      }
      ctx.restore();
    }, 1.8, 1.4);
    set = { bodyMat: stdMat({ map: weave, roughness: 0.28, metalness: 0.36 }), accentMat: stdMat({ color: 0xc2d2e0, roughness: 0.24, metalness: 0.56 }), magMat: stdMat({ map: weave, color: 0xd8e2ec, roughness: 0.32, metalness: 0.4 }), gripMat: stdMat({ color: 0x171e26, roughness: 0.74, metalness: 0.14 }), ventMat: null };
  } else if (key === 'hazard') {
    const stripes = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#f5be18'; ctx.fillRect(0, 0, s, s); ctx.fillStyle = '#16191e';
      for (let i = -s; i < s * 2; i += 52) { ctx.beginPath(); ctx.moveTo(i, s); ctx.lineTo(i + 26, s); ctx.lineTo(i + 26 + s, 0); ctx.lineTo(i + s, 0); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(20,24,28,0.22)'; ctx.fillRect(18, 28, 72, 10); ctx.fillRect(140, 178, 86, 12); ctx.fillRect(42, 198, 54, 8);
      ctx.fillStyle = 'rgba(255,236,153,0.18)'; ctx.fillRect(92, 84, 62, 6);
    }, 1.25, 1.0);
    set = { bodyMat: stdMat({ map: stripes, roughness: 0.46, metalness: 0.22 }), accentMat: stdMat({ color: 0x2c3239, roughness: 0.44, metalness: 0.44 }), magMat: stdMat({ map: stripes, roughness: 0.48, metalness: 0.24 }), gripMat: stdMat({ color: 0x181b20, roughness: 0.8, metalness: 0.1 }), ventMat: null };
  } else if (key === 'crimson_kraken') {
    const scaleTex = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#141216'; ctx.fillRect(0, 0, s, s);
      for (let row = 0; row < 10; row++) {
        const y = row * 28, off = (row % 2) * 18;
        for (let col = -1; col < 9; col++) {
          ctx.beginPath(); ctx.arc(col * 36 + off, y, 19, 0.15, Math.PI - 0.15);
          ctx.strokeStyle = row % 3 === 0 ? '#ff3a1e' : '#7f1d1d'; ctx.lineWidth = row % 3 === 0 ? 3 : 2; ctx.stroke();
        }
      }
      ctx.strokeStyle = '#ff5a1f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 62); ctx.lineTo(74, 98); ctx.lineTo(148, 52); ctx.lineTo(256, 92); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(28, 256); ctx.lineTo(118, 174); ctx.lineTo(222, 206); ctx.stroke();
    }, 1.3, 1.0);
    const ventMat = stdMat({ color: 0xff5a1f, emissive: 0xff340a, emissiveIntensity: 1.85, roughness: 0.2, metalness: 0.12 });
    const body = stdMat({ map: scaleTex, emissiveMap: scaleTex, emissive: 0xff260d, emissiveIntensity: 0.72, roughness: 0.36, metalness: 0.42 });
    set = { bodyMat: body, accentMat: stdMat({ color: 0x261518, roughness: 0.34, metalness: 0.48 }), magMat: body, gripMat: stdMat({ color: 0x191214, roughness: 0.76, metalness: 0.14 }), ventMat };
  } else if (key === 'admirals_brass') {
    const damascus = makePatternTex((ctx, s) => {
      ctx.fillStyle = '#18202a'; ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 16) {
        ctx.strokeStyle = y % 32 === 0 ? '#6e849e' : '#3d4f63'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(64, y - 16, 160, y + 18, s, y); ctx.stroke();
        ctx.strokeStyle = '#92a8c2'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, y + 5); ctx.bezierCurveTo(84, y - 8, 176, y + 14, s, y + 5); ctx.stroke();
      }
    }, 1.4, 1.1);
    const gold = stdMat({ color: 0xf2c14e, emissive: 0x3b2605, emissiveIntensity: 0.18, roughness: 0.24, metalness: 0.58 });
    set = { bodyMat: stdMat({ map: damascus, roughness: 0.28, metalness: 0.48 }), accentMat: gold, magMat: stdMat({ map: damascus, color: 0xe6d3a3, roughness: 0.3, metalness: 0.5 }), gripMat: stdMat({ color: 0x2c2018, roughness: 0.68, metalness: 0.14 }), ventMat: null };
  } else {
    set = { bodyMat: stdMat({ color: 0x37414d, roughness: 0.44, metalness: 0.42 }), accentMat: stdMat({ color: 0x6c7d90, roughness: 0.32, metalness: 0.52 }), magMat: stdMat({ color: 0x2d333b, roughness: 0.48, metalness: 0.38 }), gripMat: stdMat({ color: 0x1a2027, roughness: 0.82, metalness: 0.1 }), ventMat: null };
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

export function recordRaidRepelled(): { raids: number; unlockedKraken: boolean } {
  ensureLoaded();
  raidsRepelled += 1;
  let unlockedKraken = false;
  if (raidsRepelled >= 5 && !owned.has('crimson_kraken')) { owned.add('crimson_kraken'); unlockedKraken = true; }
  persist();
  return { raids: raidsRepelled, unlockedKraken };
}

export function disposeGunSkins(): void {
  const uniq = new Set<THREE.Material>();
  matCache.forEach((s) => { uniq.add(s.bodyMat); uniq.add(s.accentMat); uniq.add(s.magMat); uniq.add(s.gripMat); if (s.ventMat) uniq.add(s.ventMat); });
  uniq.forEach((m) => m.dispose());
  matCache.clear();
  for (const t of texCache) t.dispose();
  texCache.length = 0;
}
