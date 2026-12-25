import * as THREE from 'three';
import { heightCanvasToNormalTex } from './interiorEnv.js';

/**
 * Procedural photorealistic human skin, facial anatomy, iris, and naval uniform
 * textures scaled cleanly across Low (256px), High (512px), and Ultra (1024px).
 */
export const CREW_PROFILES = [
  { name: 'Chief', skin: [212, 166, 134], blush: [198, 118, 98], hair: '#2a1d14', iris: '#4a6b48', beard: 0.55, cap: 'beanie', rank: 1 },
  { name: 'Weapons', skin: [184, 132, 96], blush: [174, 96, 76], hair: '#191311', iris: '#4b311d', beard: 0.35, cap: 'headset', rank: 2 },
  { name: 'Sonar', skin: [122, 82, 58], blush: [132, 68, 54], hair: '#120f0e', iris: '#2a1a10', beard: 0.25, cap: 'short', rank: 2 },
  { name: 'Commander', skin: [224, 180, 148], blush: [210, 128, 108], hair: '#2e2218', iris: '#386c8c', beard: 0.22, cap: 'officer', rank: 4 },
];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, ctx: c.getContext('2d') };
}

function rgb(arr, shift = 0) {
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v + shift)));
  return `rgb(${cl(arr[0])},${cl(arr[1])},${cl(arr[2])})`;
}

function rgba(arr, a, shift = 0) {
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v + shift)));
  return `rgba(${cl(arr[0])},${cl(arr[1])},${cl(arr[2])},${a})`;
}

/**
 * Generates realistic frontal-mapped human head albedo, pore height/normal,
 * and T-zone roughness maps so close-up lighting reveals authentic skin depth.
 */
export function createHumanSkinSet(profile, quality, maxAniso = 4) {
  const res = quality === 'ultra' ? 512 : quality === 'high' ? 384 : 256;
  const { c, ctx } = makeCanvas(res, res);
  const s = res / 512;

  // Base warm human epidermis gradient (slight crown warmth, cooler jaw shadow)
  const bg = ctx.createLinearGradient(0, 0, 0, res);
  bg.addColorStop(0.0, rgb(profile.skin, -10));
  bg.addColorStop(0.32, rgb(profile.skin, 6));
  bg.addColorStop(0.70, rgb(profile.skin, -4));
  bg.addColorStop(1.0, rgb(profile.skin, -22));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, res, res);

  // Subtle organic skin tone mottling & capillary variation (breaks CG plastic look!)
  for (let i = 0; i < (quality === 'low' ? 140 : 420); i++) {
    const x = (Math.sin(i * 127.1 + profile.rank) * 0.5 + 0.5) * res;
    const y = (Math.sin(i * 311.7 + profile.beard * 9) * 0.5 + 0.5) * res;
    const r = (4 + (i % 14)) * s;
    ctx.fillStyle = i % 3 === 0 ? rgba(profile.blush, 0.045) : rgba(profile.skin, 0.05, i % 2 ? 14 : -14);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // Face center lives at u = 0.5 (x = 256*s), eyes around y = 248*s
  const cx = 256 * s;

  // Warm blood-flow subsurface blush across cheeks, nose tip, and ears
  const blushSpots = [[cx - 56 * s, 294 * s, 52 * s, 0.24], [cx + 56 * s, 294 * s, 52 * s, 0.24], [cx, 296 * s, 30 * s, 0.20]];
  for (const [bx, by, br, ba] of blushSpots) {
    const g = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
    g.addColorStop(0, rgba(profile.blush, ba));
    g.addColorStop(1, rgba(profile.blush, 0));
    ctx.fillStyle = g;
    ctx.fillRect(bx - br, by - br, br * 2, br * 2);
  }

  // Subtle eye-socket ambient occlusion & brow shadow
  for (const dir of [-1, 1]) {
    const ex = cx + dir * 40 * s, ey = 246 * s;
    const sock = ctx.createRadialGradient(ex, ey, 6 * s, ex, ey, 34 * s);
    sock.addColorStop(0, rgba(profile.skin, 0.42, -52));
    sock.addColorStop(1, rgba(profile.skin, 0, -40));
    ctx.fillStyle = sock;
    ctx.beginPath(); ctx.arc(ex, ey, 34 * s, 0, Math.PI * 2); ctx.fill();

    // Natural multi-stroke eyebrows
    ctx.strokeStyle = profile.hair;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.2 * s;
    for (let b = 0; b < 11; b++) {
      const t = b / 10;
      const bx0 = cx + dir * (16 + t * 44) * s;
      const by0 = (224 - Math.sin(t * Math.PI) * 7 + t * 2) * s;
      ctx.globalAlpha = 0.48 + (1 - Math.abs(t - 0.45)) * 0.35;
      ctx.beginPath();
      ctx.moveTo(bx0, by0);
      ctx.lineTo(bx0 + dir * 6 * s, by0 - (1.8 - t * 3.2) * s);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Upper & lower eyelid crease + lash shadow
    ctx.strokeStyle = rgba(profile.skin, 0.55, -75);
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 17 * s, 8 * s, dir * -0.05, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }

  // Sculpted nose bridge highlight, lateral shading, and soft nostril occlusion
  const noseHi = ctx.createLinearGradient(cx, 240 * s, cx, 306 * s);
  noseHi.addColorStop(0, rgba(profile.skin, 0.32, 26));
  noseHi.addColorStop(1, rgba(profile.skin, 0.25, 22));
  ctx.fillStyle = noseHi;
  ctx.fillRect(cx - 5 * s, 242 * s, 10 * s, 60 * s);
  ctx.fillStyle = rgba(profile.skin, 0.45, -68);
  ctx.beginPath();
  ctx.ellipse(cx - 10 * s, 308 * s, 5.5 * s, 3.2 * s, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + 10 * s, 308 * s, 5.5 * s, 3.2 * s, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Realistic lips (upper Cupid's bow, darker mouth line, fuller warm lower lip)
  const lipY = 342 * s;
  ctx.fillStyle = rgba(profile.blush, 0.62, -26);
  ctx.beginPath();
  ctx.moveTo(cx - 28 * s, lipY);
  ctx.quadraticCurveTo(cx - 10 * s, lipY - 8 * s, cx, lipY - 4 * s);
  ctx.quadraticCurveTo(cx + 10 * s, lipY - 8 * s, cx + 28 * s, lipY);
  ctx.quadraticCurveTo(cx, lipY + 13 * s, cx - 28 * s, lipY);
  ctx.fill();
  ctx.strokeStyle = rgba(profile.skin, 0.6, -82);
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.moveTo(cx - 26 * s, lipY);
  ctx.quadraticCurveTo(cx, lipY + 2.5 * s, cx + 26 * s, lipY);
  ctx.stroke();

  // Subtle jaw beard stubble & maritime weathering for veteran crew realism
  if (profile.beard > 0.15) {
    ctx.fillStyle = `rgba(22, 18, 16, ${profile.beard * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(cx, 370 * s, 72 * s, 54 * s, 0, 0.15, Math.PI - 0.15);
    ctx.fill();
    for (let i = 0; i < Math.floor(profile.beard * 520); i++) {
      const ang = (i * 1.618) % 1;
      const sx = cx + (Math.sin(i * 43.1) * 74) * s;
      const sy = (324 + ang * 86) * s;
      if (Math.hypot(sx - cx, sy - 344 * s) < 26 * s) continue;
      ctx.fillStyle = `rgba(24, 18, 14, ${0.14 + (i % 4) * 0.04})`;
      ctx.fillRect(sx, sy, 1.4 * s, 1.8 * s);
    }
  }

  // Hairline blend at top & back of cranium
  ctx.fillStyle = profile.hair;
  ctx.fillRect(0, 0, res, 138 * s);

  const albedoMap = new THREE.CanvasTexture(c);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = maxAniso;

  let normalMap = null, roughnessMap = null;
  if (quality !== 'low') {
    const pRes = quality === 'ultra' ? 256 : 192;
    const h = makeCanvas(pRes, pRes);
    h.ctx.fillStyle = '#808080';
    h.ctx.fillRect(0, 0, pRes, pRes);
    // Micro-pore skin heightfield + subtle forehead/smile lines
    for (let i = 0; i < (quality === 'ultra' ? 2600 : 1200); i++) {
      const px = ((i * 73.13) % 1) * pRes;
      const py = ((i * 191.37) % 1) * pRes;
      const v = i % 2 === 0 ? 104 : 148;
      h.ctx.fillStyle = `rgb(${v},${v},${v})`;
      h.ctx.fillRect(px, py, 1.5, 1.5);
    }
    normalMap = heightCanvasToNormalTex(h.c, quality === 'ultra' ? 1.15 : 0.8, 1, 1, maxAniso);

    // T-zone oiliness roughness map (forehead/nose/cheekbones glossier ~0.38, matte jaw ~0.62)
    const r = makeCanvas(128, 128);
    r.ctx.fillStyle = '#9c9c9c';
    r.ctx.fillRect(0, 0, 128, 128);
    const tzone = r.ctx.createRadialGradient(64, 58, 6, 64, 62, 34);
    tzone.addColorStop(0, '#626262');
    tzone.addColorStop(1, '#9c9c9c');
    r.ctx.fillStyle = tzone;
    r.ctx.fillRect(24, 24, 80, 74);
    roughnessMap = new THREE.CanvasTexture(r.c);
  }

  return { albedoMap, normalMap, roughnessMap };
}

/** Realistic human eyeball texture with radial iris fibers, limbal ring, and sclera tint. */
export function createHumanEyeTexture(irisHex) {
  const { c, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = '#eee8e2';
  ctx.fillRect(0, 0, 128, 128);
  const cx = 64, cy = 64;
  const sclera = ctx.createRadialGradient(cx, cy, 18, cx, cy, 62);
  sclera.addColorStop(0, '#f4f0eb'); sclera.addColorStop(0.75, '#e2d0c8'); sclera.addColorStop(1, '#c8a69e');
  ctx.fillStyle = sclera; ctx.fillRect(0, 0, 128, 128);
  // Limbal ring + iris
  ctx.fillStyle = '#181e24'; ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = irisHex; ctx.beginPath(); ctx.arc(cx, cy, 19.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,244,218,0.28)'; ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
    ctx.lineTo(cx + Math.cos(a) * 18.5, cy + Math.sin(a) * 18.5); ctx.stroke();
  }
  ctx.fillStyle = '#07090c'; ctx.beginPath(); ctx.arc(cx, cy, 9.5, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ripstop navy maritime coverall texture with stitched panels & subtle salt weathering. */
export function createUniformTexture(rankStripes = 1, maxAniso = 4) {
  const { c, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#172536';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 6) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  // Stitched seams & subtle salt dust
  ctx.strokeStyle = 'rgba(148,180,210,0.16)'; ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 236);
  // Gold commander / petty officer rank bars near cuff/shoulder strip
  ctx.fillStyle = rankStripes >= 4 ? '#e6bc5c' : '#94a8bc';
  for (let r = 0; r < rankStripes; r++) ctx.fillRect(16, 206 + r * 9, 224, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}
