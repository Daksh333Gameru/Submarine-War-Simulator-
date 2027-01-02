import * as THREE from 'three';

/**
 * Generates high-resolution (1024px) procedural anechoic tile albedo, bump,
 * and wet-steel roughness maps plus sail hull markings & naval warship plating.
 */
export function createHullTextures(maxAnisotropy = 4, quality = 'low') {
  const isMobile = typeof navigator !== 'undefined' && (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '') || Math.min(window.innerWidth || 800, window.innerHeight || 600) < 600);
  const size = isMobile || quality === 'low' ? 512 : 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size; colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  ctx.fillStyle = '#25313e';
  ctx.fillRect(0, 0, size, size);

  const cols = 24, rows = 48;
  const tileW = size / cols, tileH = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hash = Math.sin(r * 127.1 + c * 311.7) * 43758.5453;
      const v = (hash - Math.floor(hash)) * 18 - 9;
      ctx.fillStyle = `rgb(${Math.round(37 + v)}, ${Math.round(49 + v)}, ${Math.round(62 + v)})`;
      ctx.fillRect(c * tileW + 1.5, r * tileH + 1.5, tileW - 3, tileH - 3);
    }
  }

  // Structural pressure-hull weld frames, rivets & micro corrosion weathering
  ctx.strokeStyle = 'rgba(10, 15, 21, 0.78)';
  ctx.lineWidth = 3;
  for (let y = 0; y < size; y += 128) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    ctx.fillStyle = 'rgba(98, 124, 146, 0.28)';
    for (let x = 10; x < size; x += 24) ctx.fillRect(x, y + 4, 3, 3);
  }

  const saltGrad = ctx.createLinearGradient(0, 0, size, 0);
  saltGrad.addColorStop(0, 'rgba(165, 205, 224, 0.0)');
  saltGrad.addColorStop(0.48, 'rgba(175, 215, 232, 0.11)');
  saltGrad.addColorStop(0.54, 'rgba(135, 175, 195, 0.05)');
  saltGrad.addColorStop(1, 'rgba(165, 205, 224, 0.0)');
  ctx.fillStyle = saltGrad;
  ctx.fillRect(0, 0, size, size);

  const albedoMap = new THREE.CanvasTexture(colorCanvas);
  albedoMap.wrapS = albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(3, 6);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = maxAnisotropy;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size; bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#c0c0c0';
  bctx.fillRect(0, 0, size, size);
  bctx.strokeStyle = '#282828';
  bctx.lineWidth = 3;
  for (let r = 0; r <= rows; r++) { bctx.beginPath(); bctx.moveTo(0, r * tileH); bctx.lineTo(size, r * tileH); bctx.stroke(); }
  for (let c = 0; c <= cols; c++) { bctx.beginPath(); bctx.moveTo(c * tileW, 0); bctx.lineTo(c * tileW, size); bctx.stroke(); }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 6);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAnisotropy;

  const rs = size === 512 ? 256 : 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = rs; roughCanvas.height = rs;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#8a8a8a';
  rctx.fillRect(0, 0, rs, rs);
  for (let i = 0; i < 160; i++) {
    const x = (Math.sin(i * 91.3) * 0.5 + 0.5) * rs;
    const y = (Math.cos(i * 47.7) * 0.5 + 0.5) * rs;
    rctx.fillStyle = i % 2 === 0 ? 'rgba(72,72,72,0.34)' : 'rgba(195,195,195,0.24)';
    rctx.fillRect(x, y, rs * 0.09, rs * 0.035);
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 6);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAnisotropy;

  // Crisp naval sail emblem ("S-48") + draft markings
  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = 256; decalCanvas.height = 128;
  const dctx = decalCanvas.getContext('2d');
  dctx.clearRect(0, 0, 256, 128);
  dctx.fillStyle = 'rgba(232, 242, 250, 0.9)';
  dctx.font = 'bold 64px monospace';
  dctx.textAlign = 'center'; dctx.textBaseline = 'middle';
  dctx.fillText('S-48', 128, 56);
  dctx.fillStyle = 'rgba(217, 138, 43, 0.85)';
  dctx.fillRect(46, 94, 164, 7);
  const sailDecal = new THREE.CanvasTexture(decalCanvas);
  sailDecal.colorSpace = THREE.SRGBColorSpace;
  sailDecal.anisotropy = maxAnisotropy;

  // Naval warship weathered steel hull plating texture (for target destroyers)
  const sw = isMobile ? 256 : 512, sh = isMobile ? 128 : 256, sk = sw / 512;
  const shipCanvas = document.createElement('canvas');
  shipCanvas.width = sw; shipCanvas.height = sh;
  const sctx = shipCanvas.getContext('2d');
  sctx.scale(sk, sk);
  sctx.fillStyle = '#5c6e7e';
  sctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y += 32) {
    sctx.fillStyle = 'rgba(22, 32, 42, 0.35)';
    sctx.fillRect(0, y, 512, 2);
    for (let x = 0; x < 512; x += 64) {
      const shade = ((x * 7 + y * 13) % 16) - 8;
      sctx.fillStyle = `rgba(${96 + shade}, ${112 + shade}, ${126 + shade}, 0.4)`;
      sctx.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  // Subtle rust streak drips from deck scuppers
  for (let i = 0; i < 24; i++) {
    const rx = (i * 23) % 500;
    const rg = sctx.createLinearGradient(rx, 0, rx, 95);
    rg.addColorStop(0, 'rgba(130, 62, 32, 0.34)');
    rg.addColorStop(1, 'rgba(130, 62, 32, 0.0)');
    sctx.fillStyle = rg;
    sctx.fillRect(rx, 0, 4 + (i % 4), 85);
  }
  const shipHullMap = new THREE.CanvasTexture(shipCanvas);
  shipHullMap.wrapS = shipHullMap.wrapT = THREE.RepeatWrapping;
  shipHullMap.repeat.set(3, 1);
  shipHullMap.colorSpace = THREE.SRGBColorSpace;
  shipHullMap.anisotropy = maxAnisotropy;

  // Stern Helipad "H" landing deck decal for destroyers
  const hs = isMobile ? 128 : 256;
  const heliCanvas = document.createElement('canvas');
  heliCanvas.width = hs; heliCanvas.height = hs;
  const hctx = heliCanvas.getContext('2d');
  hctx.scale(hs / 256, hs / 256);
  hctx.fillStyle = '#2b353e';
  hctx.fillRect(0, 0, 256, 256);
  hctx.strokeStyle = '#facc15';
  hctx.lineWidth = 8;
  hctx.beginPath(); hctx.arc(128, 128, 86, 0, Math.PI * 2); hctx.stroke();
  hctx.fillStyle = '#f8fafc';
  hctx.font = 'bold 110px sans-serif';
  hctx.textAlign = 'center'; hctx.textBaseline = 'middle';
  hctx.fillText('H', 128, 134);
  const helipadMap = new THREE.CanvasTexture(heliCanvas);
  helipadMap.colorSpace = THREE.SRGBColorSpace;
  helipadMap.anisotropy = maxAnisotropy;

  function dispose() {
    albedoMap.dispose(); bumpMap.dispose(); roughnessMap.dispose();
    sailDecal.dispose(); shipHullMap.dispose(); helipadMap.dispose();
  }

  return { albedoMap, bumpMap, roughnessMap, sailDecal, shipHullMap, helipadMap, maxAnisotropy, dispose };
}

/**
 * Generates a rippled sunlit seafloor sand texture with soft caustic highlights.
 */
export function createSeabedTexture(maxAnisotropy = 4) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c3948';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 6) {
    const wave = Math.sin((y / size) * Math.PI * 10) * 14;
    ctx.strokeStyle = 'rgba(48, 148, 166, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin((x / size) * Math.PI * 4 + wave * 0.1) * 4;
      if (x === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft circular sprite for cavitation bubbles, spray mist, and underwater motes.
 */
export function createSoftParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  g.addColorStop(0.45, 'rgba(215, 248, 255, 0.56)');
  g.addColorStop(1, 'rgba(180, 235, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
