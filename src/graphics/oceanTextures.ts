import * as THREE from 'three';

function hash2i(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, period, seed);
  const b = hash2i(ix + 1, iy, period, seed);
  const c = hash2i(ix, iy + 1, period, seed);
  const d = hash2i(ix + 1, iy + 1, period, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function periodicFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, p, seed + i * 31) * amp;
    norm += amp;
    p *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Tileable periodic Worley cellular distance (F2 - F1 ridge) for natural sea-bubble clusters. */
function worleyBubble(u: number, v: number, cells: number, seed: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let d1 = 9;
  let d2 = 9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const px = cx + hash2i(cx, cy, cells, seed) * 0.85 + 0.075;
      const py = cy + hash2i(cx, cy, cells, seed + 17) * 0.85 + 0.075;
      const dx = px - gx;
      const dy = py - gy;
      const d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  return Math.max(0, Math.min(1, 1 - (d2 - d1) * 3.1));
}

/**
 * Generates seamless tileable 512x512 choppy water normal map from sharp multi-octave
 * periodic ripples + capillary waves, completely eliminating the smooth plastic look.
 */
function buildChoppyNormalMap(maxAniso: number, S: number): THREE.DataTexture {
  const h = new Float32Array(S * S);
  const twoPi = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // Sharp multi-directional wind chop waves with exact integer frequencies (seamless!)
      const w1 = Math.sin((u * 3 + v * 2) * twoPi) * 0.24;
      const w2 = Math.sin((-u * 5 + v * 4) * twoPi) * 0.16;
      const w3 = Math.cos((u * 7 - v * 6) * twoPi) * 0.11;
      const fbm = periodicFbm(u, v, 8, 5, 11);
      // Sharpen crests slightly (ridged chop) for authentic sunlit sea facets
      const ridge = 1 - Math.abs(periodicFbm(u + 0.17, v - 0.09, 12, 4, 73) * 2 - 1);
      h[y * S + x] = (w1 + w2 + w3) * 0.5 + fbm * 0.55 + ridge * ridge * 0.42;
    }
  }

  const out = new Uint8Array(S * S * 4);
  const strength = 5.4;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (h[y * S + xp] - h[y * S + xm]) * strength;
      const dy = (h[yp * S + x] - h[ym * S + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      out[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless tileable cellular sea-bubble & lacy foam texture:
 * R = fine lacy cellular bubble web, G = random drifting bubble clusters, B = wind foam streaks.
 */
function buildBubbleFoamMap(maxAniso: number, S: number): THREE.DataTexture {
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const web1 = worleyBubble(u, v, 14, 101);
      const web2 = worleyBubble(u, v, 28, 211);
      const fine = periodicNoise(u, v, 48, 307);
      // R: lacy frothy whitecap webbing (never blocky dots)
      const lacy = Math.pow(Math.max(0, web1 * 0.55 + web2 * 0.45), 1.55) * (0.65 + 0.35 * fine);
      // G: scattered organic sea-bubble clusters across open water
      const patch = periodicFbm(u, v, 6, 3, 409);
      const cluster = Math.max(0, (patch - 0.42) / 0.58) * (0.45 + 0.55 * web2);
      // B: elongated wind-blown Langmuir foam streaks
      const streak = periodicFbm(u * 0.5, v * 2.0, 6, 3, 521);
      const lane = Math.max(0, (streak - 0.50) / 0.50) * (0.4 + 0.6 * web1);

      const i = (y * S + x) * 4;
      out[i] = Math.round(Math.min(1, lacy * 1.15) * 255);
      out[i + 1] = Math.round(Math.min(1, cluster * 1.25) * 255);
      out[i + 2] = Math.round(Math.min(1, lane * 1.15) * 255);
      out[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/** Soft feathered radial mist/droplet sprite (128x128) for realistic splashes and foam puffs. */
function buildSoftMistSprite(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, 'rgba(248, 253, 255, 0.95)');
  g.addColorStop(0.28, 'rgba(232, 246, 255, 0.68)');
  g.addColorStop(0.62, 'rgba(205, 234, 248, 0.24)');
  g.addColorStop(1.0, 'rgba(185, 224, 245, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface OceanTexturePack {
  normalMap: THREE.DataTexture;
  bubbleMap: THREE.DataTexture;
  mistSprite: THREE.CanvasTexture;
  dispose: () => void;
}

let cachedPack: OceanTexturePack | null = null;

/** Generates and caches all procedural ocean textures ONCE on startup (zero CDN fetches). */
export function getOceanTextures(maxAniso = 4): OceanTexturePack {
  if (cachedPack) return cachedPack;
  const isMobile = typeof navigator !== 'undefined' && (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '') || Math.min(window.innerWidth || 800, window.innerHeight || 600) < 600);
  const S = isMobile ? 256 : 512;
  const normalMap = buildChoppyNormalMap(maxAniso, S);
  const bubbleMap = buildBubbleFoamMap(maxAniso, isMobile ? 128 : 512);
  const mistSprite = buildSoftMistSprite();
  cachedPack = {
    normalMap,
    bubbleMap,
    mistSprite,
    dispose() {
      normalMap.dispose();
      bubbleMap.dispose();
      mistSprite.dispose();
      cachedPack = null;
    },
  };
  return cachedPack;
}
