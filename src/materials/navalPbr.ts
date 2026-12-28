import * as THREE from 'three';

export type NavalPbrTier = 'low' | 'high' | 'ultra';
type TexKey = 'hull_steel' | 'gunmetal' | 'diamond_plate' | 'deck_metal';

export interface NavalMatOptions {
  color?: number;
  roughness?: number;
  metalness?: number;
  repeatX?: number;
  repeatY?: number;
  normalScale?: number;
  side?: THREE.Side;
}

interface TexSet {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

interface ManagedMatEntry {
  mat: THREE.MeshStandardMaterial;
  texKey: TexKey | null;
  baseRoughness: number;
  baseMetalness: number;
  normalScale: number;
  baseEnvIntensity: number;
}

const TEX_BASE = './textures';
const loader = new THREE.TextureLoader();
const texCache = new Map<TexKey, TexSet>();
const matCache = new Map<string, ManagedMatEntry>();
let creviceAoTex: THREE.CanvasTexture | null = null;
let fabricTex: THREE.CanvasTexture | null = null;
let activeTier: NavalPbrTier = 'low';

function tierAnisotropy(tier: NavalPbrTier): number {
  return tier === 'ultra' ? 8 : tier === 'high' ? 4 : 1;
}

function tierEnvIntensity(tier: NavalPbrTier): number {
  return tier === 'ultra' ? 1.15 : tier === 'high' ? 0.55 : 0.0;
}

function getBakedCreviceAo(): THREE.CanvasTexture {
  if (creviceAoTex) return creviceAoTex;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(0, 0, s, s);
    // Subtle dark vignette/crevice frame along UV seams so corners look grounded even on Low
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.22, s * 0.5, s * 0.5, s * 0.72);
    g.addColorStop(0.0, 'rgba(255,255,255,0)');
    g.addColorStop(0.75, 'rgba(28,34,42,0.16)');
    g.addColorStop(1.0, 'rgba(10,14,18,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(12,16,22,0.34)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, s - 4, s - 4);
  }
  creviceAoTex = new THREE.CanvasTexture(c);
  creviceAoTex.colorSpace = THREE.NoColorSpace;
  creviceAoTex.wrapS = THREE.RepeatWrapping;
  creviceAoTex.wrapT = THREE.RepeatWrapping;
  creviceAoTex.needsUpdate = true;
  return creviceAoTex;
}

function getFabricWeaveTex(): THREE.CanvasTexture {
  if (fabricTex) return fabricTex;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b4b9be';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 4) {
      for (let x = 0; x < s; x += 4) {
        const dark = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = dark ? 'rgba(24,30,38,0.22)' : 'rgba(245,250,255,0.14)';
        ctx.fillRect(x, y, 2, 4);
      }
    }
  }
  fabricTex = new THREE.CanvasTexture(c);
  fabricTex.colorSpace = THREE.SRGBColorSpace;
  fabricTex.wrapS = THREE.RepeatWrapping;
  fabricTex.wrapT = THREE.RepeatWrapping;
  fabricTex.repeat.set(3, 3);
  fabricTex.needsUpdate = true;
  return fabricTex;
}

function configureTex(tex: THREE.Texture, isSrgb: boolean, rx: number, ry: number): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = tierAnisotropy(activeTier);
  tex.repeat.set(rx, ry);
  tex.needsUpdate = true;
  return tex;
}

function getTexSet(key: TexKey): TexSet {
  const existing = texCache.get(key);
  if (existing) return existing;
  const set: TexSet = {
    albedo: configureTex(loader.load(`${TEX_BASE}/${key}_albedo.webp`), true, 1, 1),
    normal: configureTex(loader.load(`${TEX_BASE}/${key}_normal.webp`), false, 1, 1),
    rough: configureTex(loader.load(`${TEX_BASE}/${key}_rough.webp`), false, 1, 1),
  };
  texCache.set(key, set);
  return set;
}

function applyTierToEntry(e: ManagedMatEntry, tier: NavalPbrTier): void {
  const m = e.mat;
  const detailed = tier !== 'low';
  const aniso = tierAnisotropy(tier);
  m.envMapIntensity = tierEnvIntensity(tier) * e.baseEnvIntensity;
  if (e.texKey) {
    const set = getTexSet(e.texKey);
    if (m.map) m.map.anisotropy = aniso;
    if (detailed) {
      set.normal.anisotropy = aniso;
      set.rough.anisotropy = aniso;
      m.normalMap = set.normal;
      m.normalScale.set(e.normalScale, e.normalScale);
      m.roughnessMap = set.rough;
      m.metalness = tier === 'ultra' ? Math.min(0.96, e.baseMetalness * 1.12) : e.baseMetalness;
      m.roughness = tier === 'ultra' ? Math.max(0.16, e.baseRoughness * 0.90) : e.baseRoughness;
    } else {
      m.normalMap = null;
      m.roughnessMap = null;
      m.metalness = e.baseMetalness * 0.65;
      m.roughness = Math.min(0.92, e.baseRoughness + 0.08);
    }
  }
  m.needsUpdate = true;
}

function buildManaged(
  texKey: TexKey | null,
  defaults: { color: number; roughness: number; metalness: number; normalScale: number; envMul: number },
  opts: NavalMatOptions = {}
): THREE.MeshStandardMaterial {
  const rx = opts.repeatX ?? 1;
  const ry = opts.repeatY ?? 1;
  const color = opts.color ?? defaults.color;
  const roughness = opts.roughness ?? defaults.roughness;
  const metalness = opts.metalness ?? defaults.metalness;
  const normalScale = opts.normalScale ?? defaults.normalScale;
  const side = opts.side ?? THREE.FrontSide;
  const cacheKey = `${texKey ?? 'fabric'}|${color}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${rx}|${ry}|${normalScale.toFixed(2)}|${side}`;

  const hit = matCache.get(cacheKey);
  if (hit) return hit.mat;

  const map = texKey ? getTexSet(texKey).albedo : getFabricWeaveTex();
  if (rx !== 1 || ry !== 1) map.repeat.set(rx, ry);

  const mat = new THREE.MeshStandardMaterial({
    color,
    map,
    aoMap: getBakedCreviceAo(),
    aoMapIntensity: texKey ? 0.55 : 0.40,
    roughness,
    metalness,
    side,
  });
  // Protect against graphicsPresets.ts stripping maps independently
  mat.userData.managedByNavalPbr = true;

  const entry: ManagedMatEntry = {
    mat,
    texKey,
    baseRoughness: roughness,
    baseMetalness: metalness,
    normalScale,
    baseEnvIntensity: defaults.envMul,
  };
  applyTierToEntry(entry, activeTier);
  matCache.set(cacheKey, entry);
  return mat;
}

export const getHullSteelMat = (opts?: NavalMatOptions) =>
  buildManaged('hull_steel', { color: 0x62707e, roughness: 0.62, metalness: 0.52, normalScale: 0.65, envMul: 0.95 }, opts);

export const getGunmetalMat = (opts?: NavalMatOptions) =>
  buildManaged('gunmetal', { color: 0x36414e, roughness: 0.36, metalness: 0.84, normalScale: 0.52, envMul: 1.05 }, opts);

export const getDiamondPlateMat = (opts?: NavalMatOptions) =>
  buildManaged('diamond_plate', { color: 0x5c6874, roughness: 0.58, metalness: 0.60, normalScale: 0.78, envMul: 0.9 }, opts);

export const getDeckMetalMat = (opts?: NavalMatOptions) =>
  buildManaged('deck_metal', { color: 0x545e68, roughness: 0.74, metalness: 0.32, normalScale: 0.60, envMul: 0.8 }, opts);

export const getTacticalFabricMat = (opts?: NavalMatOptions) =>
  buildManaged(null, { color: 0x1d2b3c, roughness: 0.86, metalness: 0.06, normalScale: 0.0, envMul: 0.35 }, opts);

export function syncNavalPbrTier(tier: NavalPbrTier): void {
  activeTier = tier === 'ultra' || tier === 'high' ? tier : 'low';
  const aniso = tierAnisotropy(activeTier);
  texCache.forEach((set) => {
    set.albedo.anisotropy = aniso;
    set.normal.anisotropy = aniso;
    set.rough.anisotropy = aniso;
  });
  matCache.forEach((entry) => applyTierToEntry(entry, activeTier));
}

export function disposeNavalPbr(): void {
  matCache.forEach((e) => e.mat.dispose());
  matCache.clear();
  texCache.forEach((s) => { s.albedo.dispose(); s.normal.dispose(); s.rough.dispose(); });
  texCache.clear();
  if (creviceAoTex) { creviceAoTex.dispose(); creviceAoTex = null; }
  if (fabricTex) { fabricTex.dispose(); fabricTex = null; }
}
