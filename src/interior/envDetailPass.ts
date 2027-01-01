import * as THREE from 'three';
import { getGunmetalMat } from '../materials/navalPbr.ts';

/** Purely visual polish: 5 Sub rooms, Warship Deck props & Bridge micro-detail. Zero colliders, zero lights. */
function makePlaqueTex(text: string, bg = '#101822', fg = '#f1f5f9', border = '#c89542'): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 56); ctx.strokeStyle = border; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 248, 48);
    ctx.fillStyle = fg; ctx.font = 'bold 24px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 30);
    ctx.fillStyle = '#94a3b8';
    for (const [rx, ry] of [[13, 13], [243, 13], [13, 43], [243, 43]]) { ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, Math.PI * 2); ctx.fill(); }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; return tex;
}

function makeCompassBarTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#091119'; ctx.fillRect(0, 0, 512, 64); ctx.strokeStyle = '#c89542'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 508, 60);
    ctx.strokeStyle = '#38bdf8'; ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 20px monospace'; ctx.textAlign = 'center';
    for (let i = 0; i < 40; i++) { const x = 16 + i * 12.2; ctx.beginPath(); ctx.moveTo(x, i % 8 === 0 ? 44 : 50); ctx.lineTo(x, 60); ctx.stroke(); }
    ['300', '330', 'N 000', '030', '060'].forEach((lbl, i) => ctx.fillText(lbl, 56 + i * 100, 30));
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(256, 40); ctx.lineTo(250, 54); ctx.lineTo(262, 54); ctx.closePath(); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; return tex;
}

const _dummy = new THREE.Object3D();

export function attachSubInteriorPolish(root: THREE.Group) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const grp = new THREE.Group(); grp.name = 'sub_env_detail_pass'; root.add(grp);

  const aoMat = trk(new THREE.MeshBasicMaterial({ color: 0x03070c, transparent: true, opacity: 0.44, depthWrite: false }));
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89542, roughness: 0.24, metalness: 0.92 }));
  const copperMat = trk(new THREE.MeshStandardMaterial({ color: 0xb86f43, roughness: 0.28, metalness: 0.88 }));
  const darkClampMat = getGunmetalMat({ color: 0x202933, roughness: 0.44, metalness: 0.80 });
  const ledCyanMat = trk(new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.9, roughness: 0.22 }));
  const ledAmberMat = trk(new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.85, roughness: 0.22 }));
  const gaugeBezelMat = getGunmetalMat({ color: 0x455464, roughness: 0.30, metalness: 0.88 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); grp.add(m); return m;
  };

  // 1. Matte-dark crevice AO strips along hull, console, bunk & diesel deck seams (grounds Low tier too)
  const aoStrips: Array<[number, number, number, number]> = [
    [0.42, 29.0, -2.55, -1.0], [0.42, 29.0, 2.55, -1.0], [0.32, 3.4, -1.94, -1.3], [0.32, 3.4, 1.94, -1.3],
    [0.30, 2.45, -1.72, 6.2], [0.30, 2.05, 1.62, 6.2], [0.34, 4.2, -1.18, 11.2], [0.34, 4.2, 1.18, 11.2],
  ];
  for (const [w, len, x, z] of aoStrips) add(new THREE.PlaneGeometry(w, len), aoMat, x, 0.008, z, -Math.PI / 2);

  // 2. Instanced bolted steel pipe clamps along all 4 overhead runs
  const clampGeo = trk(new THREE.TorusGeometry(0.082, 0.015, 6, 12));
  const pipeCoords: Array<[number, number]> = [[-2.35, 3.15], [-2.18, 3.32], [2.35, 3.15], [2.18, 3.32]];
  const zClamps: number[] = []; for (let z = -14.2; z <= 12.8; z += 2.25) zClamps.push(z);
  const clampInst = new THREE.InstancedMesh(clampGeo, darkClampMat, pipeCoords.length * zClamps.length);
  let ci = 0;
  for (const z of zClamps) for (const [px, py] of pipeCoords) {
    _dummy.position.set(px, py, z); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1); _dummy.updateMatrix();
    clampInst.setMatrixAt(ci++, _dummy.matrix);
  }
  clampInst.instanceMatrix.needsUpdate = true; grp.add(clampInst);

  // 3. Instanced recessed walkway guide LEDs (cyan fwd/CIC/quarters, amber engine/escape bay)
  const ledGeo = trk(new THREE.BoxGeometry(0.06, 0.018, 0.24));
  const cyanPos: Array<[number, number]> = [], amberPos: Array<[number, number]> = [];
  for (let z = -14.4; z <= -7.2; z += 1.8) cyanPos.push([-1.36, z], [1.36, z]);
  for (let z = -3.0; z <= 3.4; z += 1.6) cyanPos.push([-1.52, z], [1.52, z]);
  for (let z = 5.0; z <= 8.0; z += 1.5) cyanPos.push([-1.42, z], [1.42, z]);
  for (let z = 9.5; z <= 13.0; z += 1.75) amberPos.push([-1.06, z], [1.06, z]);
  for (let z = 15.0; z <= 18.8; z += 1.9) amberPos.push([-1.52, z], [1.52, z]);
  const makeLedInst = (pts: Array<[number, number]>, mat: THREE.Material) => {
    const im = new THREE.InstancedMesh(ledGeo, mat, pts.length);
    for (let i = 0; i < pts.length; i++) {
      _dummy.position.set(pts[i][0], 0.012, pts[i][1]); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1); _dummy.updateMatrix();
      im.setMatrixAt(i, _dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true; grp.add(im);
  };
  makeLedInst(cyanPos, ledCyanMat); makeLedInst(amberPos, ledAmberMat);

  // 4. Stenciled compartment bulkhead plaques clear of doorways (y = 2.52)
  const plaques: Array<[string, number, number, string]> = [
    ['TORPEDO BAY', -6.035, 0, '#102030'], ['CONTROL', -6.365, Math.PI, '#101c28'],
    ['QUARTERS · ENGINE', 4.035, Math.PI, '#181c24'], ['CONTROL', 4.365, 0, '#101c28'], ['ESCAPE BAY', 14.035, Math.PI, '#24180c'],
  ];
  for (const [label, z, ry, bg] of plaques) {
    const mat = trk(new THREE.MeshBasicMaterial({ map: trk(makePlaqueTex(label, bg)) }));
    add(new THREE.PlaneGeometry(1.42, 0.30), mat, 0, 2.52, z, 0, ry);
  }

  // 5. Storytelling room micro-details strictly outside walk paths
  for (const [tx, ty] of [[-0.78, 1.78], [0.78, 1.78], [-0.78, 0.95], [0.78, 0.95]]) {
    add(new THREE.BoxGeometry(0.11, 0.045, 0.06), brassMat, tx + 0.23, ty, -15.20);
    add(new THREE.BoxGeometry(0.04, 0.09, 0.05), darkClampMat, tx - 0.23, ty, -15.21);
  }
  for (const [cx, w] of [[1.56, 1.28], [-1.62, 1.02]]) {
    add(new THREE.BoxGeometry(w, 0.035, 0.05), gaugeBezelMat, cx, 1.54, -5.08, -0.22);
    add(new THREE.BoxGeometry(w, 0.035, 0.05), gaugeBezelMat, cx, 1.02, -4.96, -0.22);
  }
  add(new THREE.CylinderGeometry(0.016, 0.016, 2.95, 8), brassMat, 1.94, 0.99, -1.3, Math.PI / 2);
  for (const lx of [-1.96, 1.96]) for (let vy = 1.48; vy <= 1.72; vy += 0.08) add(new THREE.BoxGeometry(0.025, 0.022, 0.38), gaugeBezelMat, lx, vy, 7.82);
  for (const by of [0.85, 1.59, 2.33]) add(new THREE.CylinderGeometry(0.028, 0.035, 0.08, 8), brassMat, -2.56, by, 5.38, 0, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.026, 0.026, 3.65, 8), copperMat, side * 1.48, 1.62, 11.2, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 14), brassMat, side * 1.38, 1.98, 9.22, Math.PI / 2);
    add(new THREE.CircleGeometry(0.072, 12), ledAmberMat, side * 1.38, 1.98, 9.185, 0, Math.PI);
  }
  add(new THREE.CylinderGeometry(0.018, 0.018, 2.25, 8), brassMat, 1.94, 0.50, 16.9, Math.PI / 2);

  return {
    setQualityTier(quality: string) {
      const ultra = quality === 'ultra';
      ledCyanMat.emissiveIntensity = ultra ? 1.95 : 0.85; ledAmberMat.emissiveIntensity = ultra ? 1.85 : 0.80;
    },
    dispose() { if (grp.parent) grp.parent.remove(grp); disposables.forEach((d) => d.dispose()); },
  };
}

export function attachDeckDetailPolish(deckRoot: THREE.Group, crateSlots: readonly [number, number][], deckY: number) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const grp = new THREE.Group(); grp.name = 'deck_detail_pass'; deckRoot.add(grp);

  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89a46, roughness: 0.28, metalness: 0.88 }));
  const ropeMat = trk(new THREE.MeshStandardMaterial({ color: 0x7c6a4d, roughness: 0.94, metalness: 0.04 }));
  const ringOrangeMat = trk(new THREE.MeshStandardMaterial({ color: 0xd94826, roughness: 0.58, metalness: 0.08 }));
  const ringWhiteMat = trk(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.62, metalness: 0.06 }));
  const aoMat = trk(new THREE.MeshBasicMaterial({ color: 0x05090e, transparent: true, opacity: 0.36, depthWrite: false }));
  const rivetMat = getGunmetalMat({ color: 0x9aa9b8, roughness: 0.32, metalness: 0.86 });

  // Instanced corner rivet studs, brass latches & AO contact pads under crates
  const rivetGeo = trk(new THREE.SphereGeometry(0.018, 6, 5));
  const rivetInst = new THREE.InstancedMesh(rivetGeo, rivetMat, crateSlots.length * 8);
  const aoGeo = trk(new THREE.PlaneGeometry(1.36, 1.06)), latchGeo = trk(new THREE.BoxGeometry(0.09, 0.045, 0.03));
  let ri = 0;
  for (const [cx, cz] of crateSlots) {
    const pad = new THREE.Mesh(aoGeo, aoMat); pad.rotation.x = -Math.PI / 2; pad.position.set(cx, deckY + 0.012, cz); grp.add(pad);
    const l1 = new THREE.Mesh(latchGeo, brassMat); l1.position.set(cx - 0.30, deckY + 0.86, cz + 0.448);
    const l2 = new THREE.Mesh(latchGeo, brassMat); l2.position.set(cx + 0.30, deckY + 0.86, cz + 0.448); grp.add(l1, l2);
    for (const sx of [-0.555, 0.555]) for (const sz of [-0.395, 0.395]) for (const sy of [0.16, 0.86]) {
      _dummy.position.set(cx + sx, deckY + sy, cz + sz * 1.08); _dummy.rotation.set(0, 0, 0); _dummy.scale.setScalar(1); _dummy.updateMatrix();
      rivetInst.setMatrixAt(ri++, _dummy.matrix);
    }
  }
  rivetInst.instanceMatrix.needsUpdate = true; grp.add(rivetInst);

  // Coiled hawser mooring ropes beside bollards + weathered rescue life-rings on perimeter railings
  const ropeGeo = trk(new THREE.TorusGeometry(0.18, 0.038, 7, 16));
  for (const bz of [4.8, 10.6, 16.4]) for (const side of [-1, 1]) for (let layer = 0; layer < 2; layer++) {
    const c = new THREE.Mesh(ropeGeo, ropeMat); c.rotation.x = Math.PI / 2; c.scale.setScalar(1 - layer * 0.24);
    c.position.set(side * 3.0, deckY + 0.038 + layer * 0.055, bz + 0.45); grp.add(c);
  }
  const ringGeo = trk(new THREE.TorusGeometry(0.28, 0.068, 8, 18)), bandGeo = trk(new THREE.TorusGeometry(0.28, 0.072, 6, 8, 0.42));
  for (const rz of [2.6, 9.8, 15.2]) for (const side of [-1, 1]) {
    const lr = new THREE.Group(); lr.position.set(side * 3.68, deckY + 0.72, rz); lr.rotation.y = Math.PI / 2;
    lr.add(new THREE.Mesh(ringGeo, ringOrangeMat));
    for (let b = 0; b < 4; b++) { const band = new THREE.Mesh(bandGeo, ringWhiteMat); band.rotation.z = b * (Math.PI / 2) - 0.21; lr.add(band); }
    grp.add(lr);
  }
  return { dispose() { if (grp.parent) grp.parent.remove(grp); disposables.forEach((d) => d.dispose()); } };
}

export function attachBridgeDetailPolish(bridgeRoot: THREE.Group, spec: { deckY: number; zFwd: number; halfW: number }) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const grp = new THREE.Group(); grp.name = 'bridge_detail_pass'; bridgeRoot.add(grp);

  const darkMat = getGunmetalMat({ color: 0x161d26, roughness: 0.48, metalness: 0.74 });
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89a46, roughness: 0.24, metalness: 0.90 }));
  const lubberMat = trk(new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 1.1, roughness: 0.16 }));
  const compassMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeCompassBarTex()) }));

  // Exterior windshield wipers, overhead heading compass bar, binnacle bezel & console corner trim
  for (const wx of [-1.2, 0.0, 1.2]) {
    const base = new THREE.Mesh(trk(new THREE.BoxGeometry(0.06, 0.05, 0.06)), darkMat); base.position.set(wx, spec.deckY + 0.92, spec.zFwd - 0.05);
    const arm = new THREE.Mesh(trk(new THREE.BoxGeometry(0.018, 0.52, 0.018)), darkMat); arm.position.set(wx + 0.09, spec.deckY + 1.18, spec.zFwd - 0.055); arm.rotation.z = -0.34;
    grp.add(base, arm);
  }
  const headerBar = new THREE.Mesh(trk(new THREE.PlaneGeometry(1.75, 0.18)), compassMat); headerBar.position.set(0, 6.18, spec.zFwd + 0.125); grp.add(headerBar);
  const bezel = new THREE.Mesh(trk(new THREE.TorusGeometry(0.082, 0.012, 8, 18)), brassMat); bezel.rotation.x = Math.PI / 2; bezel.position.set(-0.24, spec.deckY + 1.018, -7.28);
  const lubber = new THREE.Mesh(trk(new THREE.BoxGeometry(0.012, 0.008, 0.06)), lubberMat); lubber.position.set(-0.24, spec.deckY + 1.022, -7.31);
  grp.add(bezel, lubber);
  const brGeo = trk(new THREE.BoxGeometry(0.055, 0.58, 0.10));
  for (const side of [-1, 1]) {
    const b1 = new THREE.Mesh(brGeo, brassMat); b1.position.set(side * 2.08 - 0.58, spec.deckY + 1.02, -7.80); b1.rotation.set(-0.26, -side * 0.24, 0);
    const b2 = new THREE.Mesh(brGeo, brassMat); b2.position.set(side * 2.08 + 0.58, spec.deckY + 1.02, -7.80); b2.rotation.set(-0.26, -side * 0.24, 0); grp.add(b1, b2);
  }
  return {
    setQualityTier(quality: string) {
      lubberMat.emissiveIntensity = quality === 'ultra' ? 1.9 : quality !== 'low' ? 1.1 : 0.7;
      brassMat.roughness = quality !== 'low' ? 0.22 : 0.42;
    },
    dispose() { if (grp.parent) grp.parent.remove(grp); disposables.forEach((d) => d.dispose()); },
  };
}
