#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const UA = 'SubmarineWarSimulator-AssetFetch/1.0';
const OUT_DIR = path.resolve(process.cwd(), 'public/textures');
const TMP_DIR = path.resolve(process.cwd(), '.tmp_tex_fetch');
const SIZE = 512;
const MAX_TOTAL_BYTES = 2.2 * 1024 * 1024;

const SLOTS = [
  {
    key: 'hull_steel',
    prefer: ['painted_metal_shutter', 'rusty_metal_02', 'corrugated_iron_02', 'metal_plate', 'weathered_brown_planks'],
    keywords: ['metal', 'rust', 'painted', 'steel', 'plate', 'iron'],
  },
  {
    key: 'gunmetal',
    prefer: ['dark_iron', 'brushed_metal', 'metal_plate_02', 'blue_metal_plate', 'black_metal'],
    keywords: ['iron', 'brushed', 'dark', 'metal', 'steel'],
  },
  {
    key: 'diamond_plate',
    prefer: ['diamond_plate', 'metal_grate_rusty', 'corrugated_steel', 'corrugated_iron', 'tread_plate'],
    keywords: ['diamond', 'tread', 'grate', 'corrugated', 'plate', 'steel'],
  },
  {
    key: 'deck_metal',
    prefer: ['rough_concrete', 'concrete_floor_worn_001', 'rusty_metal_sheet', 'asphalt_02', 'metal_sheet'],
    keywords: ['worn', 'floor', 'concrete', 'sheet', 'rusty', 'metal'],
  },
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, dest) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
}

function scoreAsset(id, info, slot) {
  const idx = slot.prefer.indexOf(id);
  if (idx >= 0) return 1000 - idx * 10;
  const hay = `${id} ${info?.name || ''} ${(info?.categories || []).join(' ')} ${(info?.tags || []).join(' ')}`.toLowerCase();
  let score = 0;
  for (const kw of slot.keywords) if (hay.includes(kw)) score += 12;
  if ((info?.categories || []).includes('metal')) score += 15;
  if (hay.includes('wood') || hay.includes('fabric') || hay.includes('brick') || hay.includes('rock')) score -= 30;
  return score;
}

function pickMapUrl(files, names, resOrder = ['1k', '2k']) {
  for (const name of names) {
    const entry = files[name];
    if (!entry) continue;
    for (const res of resOrder) {
      const r = entry[res];
      if (!r) continue;
      if (r.jpg?.url) return { url: r.jpg.url, ext: '.jpg', mapName: name };
      if (r.png?.url) return { url: r.png.url, ext: '.png', mapName: name };
    }
  }
  return null;
}

function compressToWebp(srcPath, dstPath, quality, isLinear = false) {
  const py = [
    'import sys',
    'from PIL import Image',
    'src, dst, sz, q, lin = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5] == "1"',
    'im = Image.open(src)',
    'if lin and im.mode in ("RGBA", "LA"):',
    '  im = im.convert("RGB")',
    'elif im.mode != "RGB":',
    '  im = im.convert("RGB")',
    'im = im.resize((sz, sz), Image.Resampling.LANCZOS)',
    'im.save(dst, "WEBP", quality=q, method=6)',
  ].join('\n');
  execFileSync('python3', ['-c', py, srcPath, dstPath, String(SIZE), String(quality), isLinear ? '1' : '0']);
}

function generateProceduralFallback(slotKey, outDir) {
  const py = `
import sys, os, math
from PIL import Image
key, out_dir, sz = sys.argv[1], sys.argv[2], int(sys.argv[3])
def h(x, y):
  n = math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - math.floor(n)
def vnoise(u, v, freq):
  x, y = u * freq, v * freq
  ix, iy = int(math.floor(x)), int(math.floor(y))
  fx, fy = x - ix, y - iy
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
  a = h(ix % freq, iy % freq); b = h((ix + 1) % freq, iy % freq)
  c = h(ix % freq, (iy + 1) % freq); d = h((ix + 1) % freq, (iy + 1) % freq)
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
heights = [[0.0]*sz for _ in range(sz)]
for y in range(sz):
  v = y / sz
  for x in range(sz):
    u = x / sz
    n = 0.5*vnoise(u,v,8) + 0.28*vnoise(u,v,20) + 0.14*vnoise(u,v,48) + 0.08*vnoise(u,v,96)
    if key == "diamond_plate":
      gu, gv = (u*10)%1, (v*10)%1
      d = max(abs(gu-0.5)*1.4 + abs(gv-0.5)*2.4, 0)
      n = n*0.35 + (0.65 if d < 0.34 else 0.18)
    elif key == "hull_steel":
      seam = 1.0 if ((x % 128) < 3 or (y % 128) < 3) else 0.0
      n = n * (0.45 if seam else 1.0)
    heights[y][x] = max(0.0, min(1.0, n))
base = {"hull_steel":(92,106,118),"gunmetal":(58,64,72),"diamond_plate":(86,94,104),"deck_metal":(64,72,80)}[key]
alb = Image.new("RGB", (sz, sz)); nrm = Image.new("RGB", (sz, sz)); rgh = Image.new("RGB", (sz, sz))
pa, pn, pr = alb.load(), nrm.load(), rgh.load()
for y in range(sz):
  for x in range(sz):
    hh = heights[y][x]
    ao = 0.72 + 0.28 * hh
    pa[x, y] = (int(base[0]*ao), int(base[1]*ao), int(base[2]*ao))
    dx = heights[y][(x+1)%sz] - heights[y][(x-1)%sz]
    dy = heights[(y+1)%sz][x] - heights[(y-1)%sz][x]
    nx, ny, nz = -dx*3.2, -dy*3.2, 1.0
    il = 1.0 / math.sqrt(nx*nx+ny*ny+nz*nz)
    pn[x, y] = (int((nx*il*0.5+0.5)*255), int((ny*il*0.5+0.5)*255), int((nz*il*0.5+0.5)*255))
    rv = int(max(40, min(240, (0.85 - hh*0.45)*255)))
    pr[x, y] = (rv, rv, rv)
alb.save(os.path.join(out_dir, f"{key}_albedo.webp"), "WEBP", quality=78, method=6)
nrm.save(os.path.join(out_dir, f"{key}_normal.webp"), "WEBP", quality=78, method=6)
rgh.save(os.path.join(out_dir, f"{key}_rough.webp"), "WEBP", quality=76, method=6)
`;
  execFileSync('python3', ['-c', py, slotKey, outDir, String(SIZE)]);
}

function totalDirBytes(dir) {
  let sum = 0;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.webp')) sum += fs.statSync(path.join(dir, f)).size;
  }
  return sum;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const manifest = { source: 'Poly Haven (CC0)', resolution: `${SIZE}x${SIZE} WebP`, sets: {} };

  try {
    console.log('[fetchTextures] Querying Poly Haven assets...');
    const assets = await fetchJson('https://api.polyhaven.com/assets?t=textures');
    const usedIds = new Set();

    for (const slot of SLOTS) {
      const candidates = Object.entries(assets)
        .filter(([id]) => !usedIds.has(id))
        .map(([id, info]) => ({ id, score: scoreAsset(id, info, slot) }))
        .sort((a, b) => b.score - a.score);

      let chosen = null;
      for (const cand of candidates.slice(0, 12)) {
        try {
          const files = await fetchJson(`https://api.polyhaven.com/files/${cand.id}`);
          const diff = pickMapUrl(files, ['Diffuse', 'albedo', 'col']);
          const norm = pickMapUrl(files, ['nor_gl', 'Normal']);
          const rough = pickMapUrl(files, ['Rough', 'arm', 'rough_ao']);
          if (diff && norm && rough) {
            chosen = { id: cand.id, diff, norm, rough };
            break;
          }
        } catch {
          // try next candidate
        }
      }

      if (!chosen) {
        console.warn(`[fetchTextures] Fallback procedural map for ${slot.key}`);
        generateProceduralFallback(slot.key, OUT_DIR);
        manifest.sets[slot.key] = { id: 'procedural_fallback', source: 'procedural' };
        continue;
      }

      usedIds.add(chosen.id);
      console.log(`[fetchTextures] ${slot.key} <- Poly Haven "${chosen.id}"`);
      const dRaw = path.join(TMP_DIR, `${slot.key}_d${chosen.diff.ext}`);
      const nRaw = path.join(TMP_DIR, `${slot.key}_n${chosen.norm.ext}`);
      const rRaw = path.join(TMP_DIR, `${slot.key}_r${chosen.rough.ext}`);
      await Promise.all([
        downloadFile(chosen.diff.url, dRaw),
        downloadFile(chosen.norm.url, nRaw),
        downloadFile(chosen.rough.url, rRaw),
      ]);

      compressToWebp(dRaw, path.join(OUT_DIR, `${slot.key}_albedo.webp`), 74, false);
      compressToWebp(nRaw, path.join(OUT_DIR, `${slot.key}_normal.webp`), 78, true);
      compressToWebp(rRaw, path.join(OUT_DIR, `${slot.key}_rough.webp`), 72, true);
      manifest.sets[slot.key] = {
        id: chosen.id,
        source: `https://polyhaven.com/a/${chosen.id}`,
        maps: {
          albedo: `${slot.key}_albedo.webp`,
          normal: `${slot.key}_normal.webp`,
          rough: `${slot.key}_rough.webp`,
          roughType: chosen.rough.mapName,
        },
      };
    }

    // Re-compress slightly if total exceeds budget (2.2 MB)
    if (totalDirBytes(OUT_DIR) > MAX_TOTAL_BYTES) {
      console.log('[fetchTextures] Re-compressing WebP quality to stay <= 2.2 MB...');
      for (const slot of SLOTS) {
        const set = manifest.sets[slot.key];
        if (!set || set.source === 'procedural') continue;
        const dRaw = path.join(TMP_DIR, `${slot.key}_d.jpg`);
        const nRaw = path.join(TMP_DIR, `${slot.key}_n.jpg`);
        const rRaw = path.join(TMP_DIR, `${slot.key}_r.jpg`);
        if (fs.existsSync(dRaw)) compressToWebp(dRaw, path.join(OUT_DIR, `${slot.key}_albedo.webp`), 62, false);
        if (fs.existsSync(nRaw)) compressToWebp(nRaw, path.join(OUT_DIR, `${slot.key}_normal.webp`), 66, true);
        if (fs.existsSync(rRaw)) compressToWebp(rRaw, path.join(OUT_DIR, `${slot.key}_rough.webp`), 60, true);
      }
    }
  } catch (err) {
    console.warn(`[fetchTextures] Poly Haven unreachable (${err.message}), using procedural PBR fallback.`);
    for (const slot of SLOTS) {
      if (!fs.existsSync(path.join(OUT_DIR, `${slot.key}_albedo.webp`))) {
        generateProceduralFallback(slot.key, OUT_DIR);
        manifest.sets[slot.key] = { id: 'procedural_fallback', source: 'procedural' };
      }
    }
  } finally {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }

  const totalBytes = totalDirBytes(OUT_DIR);
  manifest.totalBytes = totalBytes;
  manifest.totalMB = Number((totalBytes / (1024 * 1024)).toFixed(3));
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`[fetchTextures] Done. Total public/textures size: ${manifest.totalMB} MB (${totalBytes} bytes).`);
}

main();
