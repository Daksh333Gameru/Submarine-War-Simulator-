import * as THREE from 'three';

/** Procedural 256x256 2x2 ragged cloud sprite sheet (alpha reaches 0 well before tile edges). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRaggedCloudTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, tileSize: number, seed: number): void {
  const rng = mulberry32(seed), cx = ox + tileSize * 0.5, cy = oy + tileSize * 0.5, maxReach = tileSize * 0.41;
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, tileSize, tileSize); ctx.clip();
  const lobes = 14 + Math.floor(rng() * 6);
  for (let i = 0; i < lobes; i++) {
    const a = rng() * Math.PI * 2, dist = Math.pow(rng(), 0.72) * (maxReach * 0.52);
    const lx = cx + Math.cos(a) * dist, ly = cy + Math.sin(a) * dist;
    const rad = Math.min(tileSize * (0.14 + rng() * 0.16), maxReach - Math.hypot(lx - cx, ly - cy));
    if (rad <= 4) continue;
    const g = ctx.createRadialGradient(lx, ly, rad * 0.08, lx, ly, rad), pk = 0.22 + rng() * 0.22;
    g.addColorStop(0, `rgba(255,255,255,${pk.toFixed(3)})`);
    g.addColorStop(0.45, `rgba(246,248,250,${(pk * 0.55).toFixed(3)})`);
    g.addColorStop(0.82, `rgba(232,236,240,${(pk * 0.12).toFixed(3)})`);
    g.addColorStop(1, 'rgba(225,230,235,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, rad, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.7;
    const tx = cx + Math.cos(a) * maxReach * (0.36 + rng() * 0.20), ty = cy + Math.sin(a) * maxReach * (0.36 + rng() * 0.20);
    const tr = Math.min(tileSize * (0.09 + rng() * 0.08), maxReach - Math.hypot(tx - cx, ty - cy));
    if (tr <= 3) continue;
    const g = ctx.createRadialGradient(tx, ty, 1, tx, ty, tr);
    g.addColorStop(0, 'rgba(255,255,255,0.20)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(tx, ty, tr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function buildCloudSheetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    drawRaggedCloudTile(ctx, 0, 0, 128, 1013); drawRaggedCloudTile(ctx, 128, 0, 128, 2087);
    drawRaggedCloudTile(ctx, 0, 128, 128, 3191); drawRaggedCloudTile(ctx, 128, 128, 128, 4273);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

export function makeScorchTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(8,9,11,0.92)'); g.addColorStop(0.5, 'rgba(18,16,15,0.62)'); g.addColorStop(1, 'rgba(10,10,10,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeFoamRingTex(spokes = 48): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, r = 42 + Math.sin(a * 7) * 4, pr = 6 + (i % 4) * 2.5;
    const g = ctx.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, pr);
    g.addColorStop(0, 'rgba(244,251,255,0.85)'); g.addColorStop(0.52, 'rgba(205,236,252,0.34)'); g.addColorStop(1, 'rgba(182,224,248,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, pr, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
