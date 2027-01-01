import * as THREE from 'three';

export interface PbrMapSet {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}
export interface ProceduralPbrPack {
  navalSteel: PbrMapSet;
  interiorWall: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  interiorFloor: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  waterNormalMap: THREE.DataTexture;
  smokeSpriteTex: THREE.CanvasTexture;
  dispose: () => void;
}

const makeCanvas = (s: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  return [c, c.getContext('2d')!];
};
function cfgTex(t: THREE.Texture, rx: number, ry: number, aniso: number, srgb: boolean): void {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
}

function buildNavalSteel(aniso: number): PbrMapSet {
  const S = 512, [ac, actx] = makeCanvas(S), [bc, bctx] = makeCanvas(S), [rc, rctx] = makeCanvas(S);
  const hullGrad = actx.createLinearGradient(0, 0, 0, S);
  hullGrad.addColorStop(0.0, '#728394'); hullGrad.addColorStop(0.55, '#5a6b7c');
  hullGrad.addColorStop(0.82, '#3d4c5b'); hullGrad.addColorStop(1.0, '#2a3540');
  actx.fillStyle = hullGrad; actx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#969696'; bctx.fillRect(0, 0, S, S);
  // Roughness: upper weathered matte, lower hull wetter & glossier (darker)
  const rGrad = rctx.createLinearGradient(0, 0, 0, S);
  rGrad.addColorStop(0.0, '#b8b8b8'); rGrad.addColorStop(0.6, '#909090'); rGrad.addColorStop(1.0, '#444444');
  rctx.fillStyle = rGrad; rctx.fillRect(0, 0, S, S);

  const pH = 64, pW = 128;
  for (let row = 0; row < S / pH; row++) {
    const y = row * pH, xOff = (row % 2) * (pW * 0.5);
    for (let col = -1; col <= S / pW; col++) {
      const x = col * pW + xOff, h = Math.sin(row * 37.3 + col * 91.7) * 43758.5;
      const d = (h - Math.floor(h)) * 18 - 9;
      actx.fillStyle = d > 0 ? `rgba(210,225,240,${(d / 220).toFixed(3)})` : `rgba(12,20,28,${(-d / 180).toFixed(3)})`;
      actx.fillRect(x + 2, y + 2, pW - 4, pH - 4);
      rctx.fillStyle = d > 0 ? 'rgba(200,200,200,0.12)' : 'rgba(60,60,60,0.14)';
      rctx.fillRect(x + 2, y + 2, pW - 4, pH - 4);
      actx.fillStyle = 'rgba(14,22,30,0.58)'; actx.fillRect(x, y, 2, pH);
      bctx.fillStyle = '#323232'; bctx.fillRect(x, y, 3, pH);
      rctx.fillStyle = 'rgba(230,230,230,0.4)'; rctx.fillRect(x, y, 3, pH);
    }
    actx.fillStyle = 'rgba(12,18,26,0.62)'; actx.fillRect(0, y, S, 2);
    actx.fillStyle = 'rgba(198,218,236,0.16)'; actx.fillRect(0, y + 2, S, 1.5);
    bctx.fillStyle = '#282828'; bctx.fillRect(0, y, S, 3);
    for (let rx = 8; rx < S; rx += 16) {
      actx.fillStyle = 'rgba(18,26,34,0.48)'; actx.fillRect(rx, y + 6, 2.5, 2.5); actx.fillRect(rx, y + pH - 8, 2.5, 2.5);
      bctx.fillStyle = '#e4e4e4'; bctx.fillRect(rx, y + 6, 2.5, 2.5); bctx.fillRect(rx, y + pH - 8, 2.5, 2.5);
    }
  }
  for (let i = 0; i < 42; i++) {
    const sx = (i * 47 + 13) % S, sy = (i * 64) % S, h = 48 + (i % 5) * 26;
    const g = actx.createLinearGradient(sx, sy, sx, sy + h), rust = i % 4 === 0;
    g.addColorStop(0, rust ? 'rgba(116,58,30,0.28)' : 'rgba(190,214,228,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = g; actx.fillRect(sx, sy, rust ? 3 : 5, h);
  }
  const albedoMap = new THREE.CanvasTexture(ac), bumpMap = new THREE.CanvasTexture(bc), roughnessMap = new THREE.CanvasTexture(rc);
  cfgTex(albedoMap, 2, 1, aniso, true); cfgTex(bumpMap, 2, 1, aniso, false); cfgTex(roughnessMap, 2, 1, aniso, false);
  return { albedoMap, bumpMap, roughnessMap };
}

function buildInteriorSteel(aniso: number) {
  const S = 256, [bc, bctx] = makeCanvas(S), [rc, rctx] = makeCanvas(S);
  bctx.fillStyle = '#7e7e7e'; bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#9a9a9a'; rctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 64) {
    bctx.fillStyle = '#1e1e1e'; bctx.fillRect(0, y, S, 4);
    bctx.fillStyle = '#bababa'; bctx.fillRect(0, y + 4, S, 3);
    rctx.fillStyle = '#d4d4d4'; rctx.fillRect(0, y, S, 5);
    for (let x = 10; x < S; x += 20) {
      bctx.fillStyle = '#f2f2f2';
      bctx.beginPath(); bctx.arc(x, y + 12, 2.2, 0, Math.PI * 2); bctx.fill();
      bctx.beginPath(); bctx.arc(x, y + 52, 2.2, 0, Math.PI * 2); bctx.fill();
      rctx.fillStyle = '#484848'; rctx.fillRect(x - 2, y + 10, 4, 4);
    }
  }
  const bumpMap = new THREE.CanvasTexture(bc), roughnessMap = new THREE.CanvasTexture(rc);
  cfgTex(bumpMap, 4, 8, aniso, false); cfgTex(roughnessMap, 4, 8, aniso, false);
  return { bumpMap, roughnessMap };
}

function buildInteriorFloor(aniso: number) {
  const S = 256, [bc, bctx] = makeCanvas(S), [rc, rctx] = makeCanvas(S);
  bctx.fillStyle = '#424242'; bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#b4b4b4'; rctx.fillRect(0, 0, S, S);
  for (let y = 16; y < S; y += 32) {
    for (let x = 16; x < S; x += 32) {
      const rot = (((x + y) / 32) % 2 === 0 ? 1 : -1) * Math.PI * 0.25;
      bctx.save(); bctx.translate(x, y); bctx.rotate(rot); bctx.fillStyle = '#f0f0f0'; bctx.fillRect(-8, -2.5, 16, 5); bctx.restore();
      rctx.save(); rctx.translate(x, y); rctx.rotate(rot); rctx.fillStyle = '#3c3c3c'; rctx.fillRect(-7, -2, 14, 4); rctx.restore();
    }
  }
  const bumpMap = new THREE.CanvasTexture(bc), roughnessMap = new THREE.CanvasTexture(rc);
  cfgTex(bumpMap, 3, 16, aniso, false); cfgTex(roughnessMap, 3, 16, aniso, false);
  return { bumpMap, roughnessMap };
}

/** Seamless periodic 256x256 tangent-space water normal DataTexture. */
function buildWaterNormalMap(aniso: number): THREE.DataTexture {
  const S = 256, h = new Float32Array(S * S), tau = Math.PI * 2;
  const waves: Array<[number, number, number, number]> = [
    [2, 1, 0.36, 0.2], [-1, 3, 0.26, 1.4], [4, -2, 0.2, 2.7], [3, 5, 0.14, 0.8],
    [-6, 3, 0.1, 3.9], [7, 4, 0.08, 1.9], [-5, -7, 0.065, 2.3], [11, -3, 0.045, 0.5], [9, 10, 0.038, 4.1],
  ];
  for (let y = 0; y < S; y++) {
    const v = (y / S) * tau;
    for (let x = 0; x < S; x++) {
      const u = (x / S) * tau; let val = 0;
      for (let i = 0; i < waves.length; i++) {
        const [kx, ky, amp, ph] = waves[i], s = Math.sin(u * kx + v * ky + ph);
        val += amp * (s + 0.22 * s * Math.abs(s));
      }
      h[y * S + x] = val;
    }
  }
  const out = new Uint8Array(S * S * 4), str = 2.8;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S, yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const dx = (h[y * S + xp] - h[y * S + xm]) * str, dy = (h[yp * S + x] - h[ym * S + x]) * str;
      const inv = 1 / Math.hypot(dx, dy, 1), idx = (y * S + x) * 4;
      out[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255); out[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255); out[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, aniso); tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  return tex;
}

/** Soft feathered radial-gradient cloud puff sprite (replaces harsh dots). */
function buildSmokeSpriteTex(): THREE.CanvasTexture {
  const S = 128, [c, ctx] = makeCanvas(S); ctx.clearRect(0, 0, S, S);
  const lobes: Array<[number, number, number, number]> = [
    [64, 64, 58, 0.52], [50, 56, 38, 0.34], [78, 58, 36, 0.32],
    [58, 76, 36, 0.3], [74, 72, 34, 0.28], [64, 48, 32, 0.24],
  ];
  for (const [cx, cy, r, a] of lobes) {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0.0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(232,240,248,${(a * 0.56).toFixed(3)})`);
    g.addColorStop(0.8, `rgba(210,224,236,${(a * 0.16).toFixed(3)})`); g.addColorStop(1.0, 'rgba(200,218,232,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

let cachedPack: ProceduralPbrPack | null = null;
export function createProceduralPbr(maxAniso = 4): ProceduralPbrPack {
  if (cachedPack) return cachedPack;
  let _naval: PbrMapSet | null = null;
  let _wall: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
  let _floor: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } | null = null;
  let _water: THREE.DataTexture | null = null;
  let _smoke: THREE.CanvasTexture | null = null;
  cachedPack = {
    get navalSteel() { return _naval || (_naval = buildNavalSteel(maxAniso)); },
    get interiorWall() { return _wall || (_wall = buildInteriorSteel(maxAniso)); },
    get interiorFloor() { return _floor || (_floor = buildInteriorFloor(maxAniso)); },
    get waterNormalMap() { return _water || (_water = buildWaterNormalMap(maxAniso)); },
    get smokeSpriteTex() { return _smoke || (_smoke = buildSmokeSpriteTex()); },
    dispose() {
      if (_naval) { _naval.albedoMap.dispose(); _naval.bumpMap.dispose(); _naval.roughnessMap.dispose(); _naval = null; }
      if (_wall) { _wall.bumpMap.dispose(); _wall.roughnessMap.dispose(); _wall = null; }
      if (_floor) { _floor.bumpMap.dispose(); _floor.roughnessMap.dispose(); _floor = null; }
      if (_water) { _water.dispose(); _water = null; }
      if (_smoke) { _smoke.dispose(); _smoke = null; }
      cachedPack = null;
    },
  };
  return cachedPack;
}
