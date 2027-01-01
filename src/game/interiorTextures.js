import * as THREE from 'three';
import { heightCanvasToNormalTex } from './interiorEnv.js';

function addMetalGrain(ctx, size, alpha = 0.05, streaks = 260) {
  for (let i = 0; i < streaks; i++) {
    const x = (Math.sin(i * 73.1 + 1.4) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 41.7 + 0.8) * 0.5 + 0.5) * size;
    const len = 28 + (i % 7) * 18;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    ctx.fillRect(x, y, len, 1.5);
  }
}

/**
 * Generates photorealistic procedural PBR textures (albedo + Sobel 3D normal +
 * roughness) for weathered submarine deck grating, riveted steel pressure hull,
 * louvered naval machinery panels, pressure gauges, and live sonar/helm screens.
 */
export function createInteriorTextures(maxAniso = 4) {
  const isMob = typeof navigator !== 'undefined' && (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '') || Math.min(window.innerWidth || 800, window.innerHeight || 600) < 600);
  const S = isMob ? 256 : 512, sc = S / 512;

  // 1. Weathered Steel Diamond-Plate Deck (Albedo + Sobel Normal + Boot-Worn Roughness)
  const deckC = document.createElement('canvas'); deckC.width = S; deckC.height = S;
  const dCtx = deckC.getContext('2d');
  const deckH = document.createElement('canvas'); deckH.width = S; deckH.height = S;
  const dhCtx = deckH.getContext('2d');
  const deckR = document.createElement('canvas'); deckR.width = S; deckR.height = S;
  const drCtx = deckR.getContext('2d');
  dCtx.scale(sc, sc); dhCtx.scale(sc, sc); drCtx.scale(sc, sc);

  dCtx.fillStyle = '#1b232b'; dCtx.fillRect(0, 0, 512, 512);
  dhCtx.fillStyle = '#484848'; dhCtx.fillRect(0, 0, 512, 512);
  drCtx.fillStyle = '#c8c8c8'; drCtx.fillRect(0, 0, 512, 512);
  addMetalGrain(dCtx, 512, 0.045, isMob ? 160 : 320);

  // Oily dark crevices + polished steel center walkway wear
  const wear = drCtx.createLinearGradient(0, 0, 512, 0);
  wear.addColorStop(0.0, 'rgba(215,215,215,0.5)');
  wear.addColorStop(0.5, 'rgba(54,54,54,0.68)');
  wear.addColorStop(1.0, 'rgba(215,215,215,0.5)');
  drCtx.fillStyle = wear; drCtx.fillRect(0, 0, 512, 512);

  dCtx.strokeStyle = '#0c1117'; dCtx.lineWidth = 5;
  dhCtx.strokeStyle = '#101010'; dhCtx.lineWidth = 6;
  for (const p of [0, 256]) {
    dCtx.strokeRect(p + 3, 3, 250, 250); dCtx.strokeRect(p + 3, 259, 250, 250);
    dhCtx.strokeRect(p + 3, 3, 250, 250); dhCtx.strokeRect(p + 3, 259, 250, 250);
  }
  for (let y = 16; y < 512; y += 32) {
    for (let x = 16; x < 512; x += 32) {
      const rot = (((x + y) / 32) % 2 === 0 ? 1 : -1) * Math.PI / 4;
      dCtx.save(); dCtx.translate(x, y); dCtx.rotate(rot);
      dCtx.fillStyle = '#313f4c'; dCtx.fillRect(-9, -2.5, 18, 5);
      dCtx.fillStyle = 'rgba(180,206,226,0.28)'; dCtx.fillRect(-8, -2.2, 16, 1.4);
      dCtx.restore();
      dhCtx.save(); dhCtx.translate(x, y); dhCtx.rotate(rot);
      dhCtx.fillStyle = '#f2f2f2'; dhCtx.fillRect(-9, -2.5, 18, 5);
      dhCtx.restore();
      drCtx.save(); drCtx.translate(x, y); drCtx.rotate(rot);
      drCtx.fillStyle = '#444444'; drCtx.fillRect(-8, -2.2, 16, 4.4);
      drCtx.restore();
    }
  }
  const deckMap = new THREE.CanvasTexture(deckC);
  deckMap.colorSpace = THREE.SRGBColorSpace; deckMap.wrapS = deckMap.wrapT = THREE.RepeatWrapping;
  deckMap.repeat.set(3, 18); deckMap.anisotropy = maxAniso;
  const deckNormal = heightCanvasToNormalTex(deckH, 3.2, 3, 18, maxAniso);
  const deckRoughness = new THREE.CanvasTexture(deckR);
  deckRoughness.wrapS = deckRoughness.wrapT = THREE.RepeatWrapping;
  deckRoughness.repeat.set(3, 18); deckRoughness.anisotropy = maxAniso;

  // 2. Riveted Weathered Naval Pressure-Hull Plating (Albedo + Normal + Roughness)
  const wallC = document.createElement('canvas'); wallC.width = S; wallC.height = S;
  const wCtx = wallC.getContext('2d');
  const wallH = document.createElement('canvas'); wallH.width = S; wallH.height = S;
  const whCtx = wallH.getContext('2d');
  const wallR = document.createElement('canvas'); wallR.width = S; wallR.height = S;
  const wrCtx = wallR.getContext('2d');
  wCtx.scale(sc, sc); whCtx.scale(sc, sc); wrCtx.scale(sc, sc);

  wCtx.fillStyle = '#323f4b'; wCtx.fillRect(0, 0, 512, 512);
  whCtx.fillStyle = '#808080'; whCtx.fillRect(0, 0, 512, 512);
  wrCtx.fillStyle = '#9e9e9e'; wrCtx.fillRect(0, 0, 512, 512);
  addMetalGrain(wCtx, 512, 0.04, isMob ? 190 : 380);
  addMetalGrain(wrCtx, 512, 0.09, isMob ? 130 : 260);

  for (let y = 0; y < 512; y += 128) {
    for (let x = 0; x < 512; x += 256) {
      wCtx.fillStyle = ((x + y) % 256 === 0) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.055)';
      wCtx.fillRect(x, y, 256, 128);
      wCtx.fillStyle = 'rgba(8,14,20,0.62)'; wCtx.fillRect(x, y, 4, 128);
      whCtx.fillStyle = '#1d1d1d'; whCtx.fillRect(x, y, 4, 128);
      wrCtx.fillStyle = '#d4d4d4'; wrCtx.fillRect(x, y, 5, 128);
    }
    wCtx.fillStyle = 'rgba(8,14,20,0.65)'; wCtx.fillRect(0, y, 512, 5);
    wCtx.fillStyle = 'rgba(200,224,242,0.14)'; wCtx.fillRect(0, y + 5, 512, 2);
    whCtx.fillStyle = '#181818'; whCtx.fillRect(0, y, 512, 5);
    for (let x = 18; x < 512; x += 34) {
      for (const ry of [y + 15, y + 113]) {
        wCtx.fillStyle = '#1e2832'; wCtx.beginPath(); wCtx.arc(x, ry, 3.8, 0, Math.PI * 2); wCtx.fill();
        wCtx.fillStyle = 'rgba(210,230,245,0.24)'; wCtx.beginPath(); wCtx.arc(x - 1, ry - 1, 1.5, 0, Math.PI * 2); wCtx.fill();
        whCtx.fillStyle = '#f0f0f0'; whCtx.beginPath(); whCtx.arc(x, ry, 3.8, 0, Math.PI * 2); whCtx.fill();
        wrCtx.fillStyle = '#525252'; wrCtx.beginPath(); wrCtx.arc(x, ry, 3.8, 0, Math.PI * 2); wrCtx.fill();
      }
    }
  }
  // Subtle condensation & industrial rust drip weathering
  for (let i = 0; i < 22; i++) {
    const rx = (i * 59 + 17) % 512, ry = (i * 128) % 512;
    const g = wCtx.createLinearGradient(rx, ry, rx, ry + 78);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(92,48,26,0.28)' : 'rgba(12,20,28,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    wCtx.fillStyle = g; wCtx.fillRect(rx - 2, ry, 5, 78);
  }
  const wallMap = new THREE.CanvasTexture(wallC);
  wallMap.colorSpace = THREE.SRGBColorSpace; wallMap.wrapS = wallMap.wrapT = THREE.RepeatWrapping;
  wallMap.repeat.set(4, 10); wallMap.anisotropy = maxAniso;
  const wallNormal = heightCanvasToNormalTex(wallH, 3.0, 4, 10, maxAniso);
  const wallRoughness = new THREE.CanvasTexture(wallR);
  wallRoughness.wrapS = wallRoughness.wrapT = THREE.RepeatWrapping;
  wallRoughness.repeat.set(4, 10); wallRoughness.anisotropy = maxAniso;

  // 3. Weathered Brushed Naval Steel & Louvered Machinery Texture (eliminates flat plastic boxes!)
  const machC = document.createElement('canvas'); machC.width = 256; machC.height = 256;
  const mCtx = machC.getContext('2d');
  const machH = document.createElement('canvas'); machH.width = 256; machH.height = 256;
  const mhCtx = machH.getContext('2d');
  mCtx.fillStyle = '#3b4854'; mCtx.fillRect(0, 0, 256, 256);
  mhCtx.fillStyle = '#808080'; mhCtx.fillRect(0, 0, 256, 256);
  addMetalGrain(mCtx, 256, 0.05, 220);
  // Recessed service access doors + bolts + edge-wear AO
  mCtx.strokeStyle = 'rgba(10,16,22,0.72)'; mCtx.lineWidth = 4; mCtx.strokeRect(10, 10, 236, 236);
  mhCtx.strokeStyle = '#202020'; mhCtx.lineWidth = 5; mhCtx.strokeRect(10, 10, 236, 236);
  mCtx.strokeStyle = 'rgba(205,225,240,0.16)'; mCtx.lineWidth = 2; mCtx.strokeRect(14, 14, 228, 228);
  for (let ly = 42; ly <= 110; ly += 12) {
    mCtx.fillStyle = 'rgba(8,14,20,0.72)'; mCtx.fillRect(36, ly, 184, 5);
    mhCtx.fillStyle = '#181818'; mhCtx.fillRect(36, ly, 184, 5);
  }
  for (const [bx, by] of [[24, 24], [232, 24], [24, 232], [232, 232], [128, 24], [128, 232]]) {
    mCtx.fillStyle = '#1c252e'; mCtx.beginPath(); mCtx.arc(bx, by, 4, 0, Math.PI * 2); mCtx.fill();
    mhCtx.fillStyle = '#f0f0f0'; mhCtx.beginPath(); mhCtx.arc(bx, by, 4, 0, Math.PI * 2); mhCtx.fill();
  }
  const machMap = new THREE.CanvasTexture(machC);
  machMap.colorSpace = THREE.SRGBColorSpace; machMap.wrapS = machMap.wrapT = THREE.RepeatWrapping;
  machMap.anisotropy = maxAniso;
  const machNormal = heightCanvasToNormalTex(machH, 2.8, 1, 1, maxAniso);

  // 4. Real Analog Pressure Gauge Dial Face
  const gCanvas = document.createElement('canvas'); gCanvas.width = 128; gCanvas.height = 128;
  const gCtx = gCanvas.getContext('2d');
  gCtx.fillStyle = '#e7e2d3'; gCtx.beginPath(); gCtx.arc(64, 64, 62, 0, Math.PI * 2); gCtx.fill();
  gCtx.strokeStyle = '#b91c1c'; gCtx.lineWidth = 7; gCtx.beginPath(); gCtx.arc(64, 64, 48, -0.35, 0.55); gCtx.stroke();
  gCtx.strokeStyle = '#1e293b'; gCtx.lineWidth = 2.5;
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI * 1.2 + (i / 10) * Math.PI * 1.4;
    gCtx.beginPath(); gCtx.moveTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
    gCtx.lineTo(64 + Math.cos(a) * 53, 64 + Math.sin(a) * 53); gCtx.stroke();
  }
  gCtx.strokeStyle = '#dc2626'; gCtx.lineWidth = 3.5;
  gCtx.beginPath(); gCtx.moveTo(64, 64); gCtx.lineTo(94, 42); gCtx.stroke();
  gCtx.fillStyle = '#0f172a'; gCtx.beginPath(); gCtx.arc(64, 64, 7, 0, Math.PI * 2); gCtx.fill();
  const gaugeTex = new THREE.CanvasTexture(gCanvas);
  gaugeTex.colorSpace = THREE.SRGBColorSpace;

  // 5. Live Animated CRT Sonar Scope & Tactical Helm Screen
  const sonarC = document.createElement('canvas'); sonarC.width = 256; sonarC.height = 256;
  const sCtx = sonarC.getContext('2d');
  const sonarTex = new THREE.CanvasTexture(sonarC);
  sonarTex.colorSpace = THREE.SRGBColorSpace; sonarTex.anisotropy = maxAniso;

  function drawSonar(elapsed, subHeadingDeg) {
    sCtx.fillStyle = '#021210'; sCtx.fillRect(0, 0, 256, 256);
    const cx = 128, cy = 128;
    sCtx.strokeStyle = 'rgba(34,211,168,0.34)'; sCtx.lineWidth = 1.4;
    for (const r of [34, 68, 102]) { sCtx.beginPath(); sCtx.arc(cx, cy, r, 0, Math.PI * 2); sCtx.stroke(); }
    sCtx.beginPath(); sCtx.moveTo(cx - 108, cy); sCtx.lineTo(cx + 108, cy); sCtx.moveTo(cx, cy - 108); sCtx.lineTo(cx, cy + 108); sCtx.stroke();
    const sweep = (elapsed * 1.35) % (Math.PI * 2);
    const grad = sCtx.createRadialGradient(cx, cy, 4, cx, cy, 104);
    grad.addColorStop(0, 'rgba(45,252,200,0.52)'); grad.addColorStop(1, 'rgba(16,185,129,0.03)');
    sCtx.fillStyle = grad; sCtx.beginPath(); sCtx.moveTo(cx, cy); sCtx.arc(cx, cy, 104, sweep - 0.62, sweep); sCtx.closePath(); sCtx.fill();
    sCtx.strokeStyle = '#99f6e4'; sCtx.lineWidth = 2.4;
    sCtx.beginPath(); sCtx.moveTo(cx, cy); sCtx.lineTo(cx + Math.cos(sweep) * 104, cy + Math.sin(sweep) * 104); sCtx.stroke();
    for (const [ang, dist] of [[0.9, 54], [2.4, 78], [4.7, 46], [5.4, 88]]) {
      const diff = ((sweep - ang) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const a = Math.max(0.18, 1 - diff / 4.2);
      sCtx.fillStyle = `rgba(140,255,224,${a.toFixed(2)})`;
      sCtx.beginPath(); sCtx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 4.2, 0, Math.PI * 2); sCtx.fill();
    }
    sCtx.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < 256; y += 3) sCtx.fillRect(0, y, 256, 1);
    sCtx.fillStyle = '#a7f3d0'; sCtx.font = 'bold 13px monospace';
    sCtx.fillText(`ACTIVE SONAR  ${String(Math.round(subHeadingDeg) % 360).padStart(3, '0')}°`, 14, 20);
    sonarTex.needsUpdate = true;
  }

  const helmC = document.createElement('canvas'); helmC.width = 512; helmC.height = 192;
  const hCtx = helmC.getContext('2d');
  const helmTex = new THREE.CanvasTexture(helmC);
  helmTex.colorSpace = THREE.SRGBColorSpace; helmTex.anisotropy = maxAniso;

  function drawHelm(headingDeg, speedKt, depthM, weaponStatus) {
    hCtx.fillStyle = '#040e16'; hCtx.fillRect(0, 0, 512, 192);
    hCtx.strokeStyle = '#1e5b78'; hCtx.lineWidth = 3; hCtx.strokeRect(8, 8, 496, 176);
    hCtx.fillStyle = '#38bdf8'; hCtx.font = 'bold 18px monospace'; hCtx.fillText('TACTICAL HELM & DEPTH CONTROL', 22, 34);
    hCtx.fillStyle = '#e2e8f0'; hCtx.font = 'bold 34px monospace'; hCtx.fillText(`DIR ${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, 22, 86);
    hCtx.fillStyle = '#fbbf24'; hCtx.fillText(`Speed ${Math.round(Math.abs(speedKt))}`, 264, 86);
    hCtx.fillStyle = '#22d3ee'; hCtx.fillText(`DEPTH ${depthM.toFixed(1)}m`, 22, 142);
    hCtx.fillStyle = '#0f2536'; hCtx.fillRect(22, 156, 210, 14);
    hCtx.fillStyle = '#06b6d4'; hCtx.fillRect(22, 156, Math.min(210, (depthM / 40) * 210), 14);
    const ready = weaponStatus ? weaponStatus.ready : 4, total = weaponStatus ? weaponStatus.total : 4;
    hCtx.fillStyle = '#94a3b8'; hCtx.font = 'bold 14px monospace'; hCtx.fillText(`TORPEDO TUBES (${ready}/${total})`, 264, 122);
    for (let i = 0; i < total; i++) {
      const ok = i < ready;
      hCtx.fillStyle = ok ? '#14532d' : '#78350f'; hCtx.fillRect(264 + i * 56, 132, 48, 36);
      hCtx.strokeStyle = ok ? '#4ade80' : '#f59e0b'; hCtx.lineWidth = 2; hCtx.strokeRect(264 + i * 56, 132, 48, 36);
      hCtx.fillStyle = ok ? '#86efac' : '#fde68a'; hCtx.font = 'bold 16px monospace'; hCtx.fillText(`T${i + 1}`, 278 + i * 56, 156);
    }
    hCtx.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < 192; y += 3) hCtx.fillRect(0, y, 512, 1);
    helmTex.needsUpdate = true;
  }

  drawSonar(0, 0);
  drawHelm(0, 4.3, 0, { ready: 4, total: 4 });

  function dispose() {
    [deckMap, deckNormal, deckRoughness, wallMap, wallNormal, wallRoughness, machMap, machNormal, gaugeTex, sonarTex, helmTex].forEach((t) => t.dispose());
  }

  return {
    deckMap, deckNormal, deckRoughness, wallMap, wallNormal, wallRoughness,
    machMap, machNormal, gaugeTex, sonarTex, helmTex, drawSonar, drawHelm, dispose,
  };
}
