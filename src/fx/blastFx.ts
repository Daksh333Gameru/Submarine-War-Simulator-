import * as THREE from 'three';
import { getWaveHeight } from '../game/ocean.js';
import { acquireCloudSheetTex, releaseCloudSheetTex, makeAtlasSpriteMat, getVfxTierConfig, isExteriorVfxVisible, sampleFireSmokeColor } from './vfxQuality.ts';
import { makeScorchTex, makeFoamRingTex } from './vfxTextures.ts';

const MAX_PUFFS = 180, MAX_DEBRIS = 64, MAX_SPARKS = 96, MAX_RINGS = 14, MAX_SCORCH = 20, MAX_FLASH = 10;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qSpin = new THREE.Quaternion();
const _vA = new THREE.Vector3(), _s3 = new THREE.Vector3(), _zFwd = new THREE.Vector3(0, 0, 1);
const _euler = new THREE.Euler(), _col = new THREE.Color(), _cSpark = new THREE.Color();

interface Puff { p: THREE.Vector3; v: THREE.Vector3; age: number; max: number; sz0: number; sz1: number; rot: number; spin: number; mode: 0 | 1 | 2; alpha: number; }
interface Debris { p: THREE.Vector3; v: THREE.Vector3; rot: THREE.Vector3; spin: THREE.Vector3; age: number; max: number; sz: number; splashed: boolean; }
interface Spark { p: THREE.Vector3; v: THREE.Vector3; age: number; max: number; }
interface Ring { p: THREE.Vector3; age: number; max: number; s0: number; s1: number; alpha: number; }
interface Flash { p: THREE.Vector3; age: number; max: number; s1: number; }

/**
 * Centralized pre-allocated 4-layer heavy-impact VFX manager for missiles, torpedoes,
 * depth charges, and submarine exterior hits. Zero per-frame allocations & zero runtime add/remove(light).
 */
export function createBlastFx(scene: THREE.Scene) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const cloudTex = acquireCloudSheetTex();

  const blastLight = new THREE.PointLight(0xffb868, 0, 210, 1.55); scene.add(blastLight);
  let blastLightIntensity = 0;

  const puffGeo = trk(new THREE.PlaneGeometry(1, 1));
  const puffS = makeAtlasSpriteMat(cloudTex, MAX_PUFFS, false); trk(puffS.mat);
  puffGeo.setAttribute('aAlpha', puffS.alphaAttr); puffGeo.setAttribute('aTile', puffS.tileAttr); puffGeo.setAttribute('aColor', puffS.colorAttr);
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffS.mat, MAX_PUFFS); puffMesh.frustumCulled = false; scene.add(puffMesh);

  const debGeo = trk(new THREE.BoxGeometry(0.95, 0.24, 1.25));
  const debMat = trk(new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.86, metalness: 0.45 }));
  const debMesh = new THREE.InstancedMesh(debGeo, debMat, MAX_DEBRIS); debMesh.frustumCulled = false; scene.add(debMesh);

  const spGeo = trk(new THREE.BoxGeometry(0.14, 0.14, 0.65));
  const spMat = trk(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false }));
  const spMesh = new THREE.InstancedMesh(spGeo, spMat, MAX_SPARKS); spMesh.frustumCulled = false; scene.add(spMesh);

  const ringGeo = trk(new THREE.PlaneGeometry(1, 1)); ringGeo.rotateX(-Math.PI / 2);
  const ringMat = trk(new THREE.ShaderMaterial({
    uniforms: { uMap: { value: trk(makeFoamRingTex(48)) } },
    vertexShader: `attribute float aAlpha; varying vec2 vUv; varying float vAlpha; void main(){ vUv=uv; vAlpha=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vAlpha; void main(){ vec4 t=texture2D(uMap,vUv); float a=t.a*vAlpha; if(a<0.01) discard; gl_FragColor=vec4(t.rgb,a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  const ringAlphas = new Float32Array(MAX_RINGS), ringAttr = new THREE.InstancedBufferAttribute(ringAlphas, 1);
  ringGeo.setAttribute('aAlpha', ringAttr);
  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, MAX_RINGS); ringMesh.frustumCulled = false; scene.add(ringMesh);

  const scGeo = trk(new THREE.PlaneGeometry(7.2, 7.2)); scGeo.rotateX(-Math.PI / 2);
  const scMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeScorchTex()), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  const scMesh = new THREE.InstancedMesh(scGeo, scMat, MAX_SCORCH); scMesh.frustumCulled = false; scene.add(scMesh);

  const flGeo = trk(new THREE.SphereGeometry(2.4, 12, 10));
  const flMat = trk(new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
  const flMesh = new THREE.InstancedMesh(flGeo, flMat, MAX_FLASH); flMesh.frustumCulled = false; scene.add(flMesh);

  const puffs: Puff[] = Array.from({ length: MAX_PUFFS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), age: 99, max: 1, sz0: 1, sz1: 2, rot: 0, spin: 0, mode: 0, alpha: 0 }));
  const debris: Debris[] = Array.from({ length: MAX_DEBRIS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), rot: new THREE.Vector3(), spin: new THREE.Vector3(), age: 99, max: 1, sz: 1, splashed: false }));
  const sparks: Spark[] = Array.from({ length: MAX_SPARKS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), age: 99, max: 1 }));
  const rings: Ring[] = Array.from({ length: MAX_RINGS }, () => ({ p: new THREE.Vector3(0, -999, 0), age: 99, max: 1, s0: 1, s1: 10, alpha: 0 }));
  const flashes: Flash[] = Array.from({ length: MAX_FLASH }, () => ({ p: new THREE.Vector3(0, -999, 0), age: 99, max: 0.14, s1: 4 }));
  let pCur = 0, dCur = 0, spCur = 0, rCur = 0, scCur = 0, fCur = 0, smokeCarry = 0;

  const pushPuff = (x: number, y: number, z: number, vx: number, vy: number, vz: number, max: number, sz0: number, sz1: number, mode: 0 | 1 | 2, alpha: number) => {
    const i = pCur; pCur = (pCur + 1) % MAX_PUFFS; const pf = puffs[i];
    pf.p.set(x, y, z); pf.v.set(vx, vy, vz); pf.age = 0; pf.max = max; pf.sz0 = sz0; pf.sz1 = sz1;
    pf.rot = Math.random() * Math.PI * 2; pf.spin = (Math.random() - 0.5) * 1.1; pf.mode = mode; pf.alpha = alpha;
    puffS.tiles[i] = Math.floor(Math.random() * 4); puffS.tileAttr.needsUpdate = true;
  };
  const pushRing = (x: number, y: number, z: number, s0: number, s1: number, max: number, alpha: number) => {
    const r = rings[rCur]; rCur = (rCur + 1) % MAX_RINGS; r.p.set(x, y, z); r.age = 0; r.max = max; r.s0 = s0; r.s1 = s1; r.alpha = alpha;
  };
  const pushFlash = (x: number, y: number, z: number, max: number, s1: number) => {
    const f = flashes[fCur]; fCur = (fCur + 1) % MAX_FLASH; f.p.set(x, y, z); f.age = 0; f.max = max; f.s1 = s1;
  };
  const pushScorch = (x: number, y: number, z: number) => {
    _vA.set(x, y, z); _q.identity(); _s3.setScalar(0.9 + Math.random() * 0.45); _m4.compose(_vA, _q, _s3);
    scMesh.setMatrixAt(scCur, _m4); scMesh.instanceMatrix.needsUpdate = true; scCur = (scCur + 1) % MAX_SCORCH;
  };

  function spawnMissileHit(pos: THREE.Vector3, scorchY = 3.55) {
    if (!isExteriorVfxVisible()) return;
    const cfg = getVfxTierConfig();
    pushFlash(pos.x, Math.max(1.8, pos.y + 2.2), pos.z, 0.14, cfg.tier === 'ultra' ? 5.6 : 4.2);
    if (cfg.useShockwave) pushRing(pos.x, Math.max(0.35, pos.y + 0.6), pos.z, 2.5, cfg.tier === 'ultra' ? 42 : 30, 0.55, 0.68);
    pushRing(pos.x, 0.28, pos.z, 3.0, 32, 1.9, 0.58);
    for (let i = 0; i < Math.max(3, Math.round(cfg.missileSmoke * 0.5)); i++) {
      const a = Math.random() * Math.PI * 2, spd = 1.5 + Math.random() * 5.2;
      pushPuff(pos.x + Math.cos(a) * 1.6, Math.max(1.2, pos.y + 1.8), pos.z + Math.sin(a) * 1.6, Math.cos(a) * spd, 2.8 + Math.random() * 5.2, Math.sin(a) * spd, 0.72 + Math.random() * 0.28, 3.8, 11.5, 0, 0.90);
    }
    for (let i = 0; i < cfg.missileDebris; i++) {
      const d = debris[dCur]; dCur = (dCur + 1) % MAX_DEBRIS; const a = Math.random() * Math.PI * 2, spd = 6 + Math.random() * 14;
      d.p.set(pos.x, Math.max(1.5, pos.y + 2.2), pos.z); d.v.set(Math.cos(a) * spd, 9 + Math.random() * 14, Math.sin(a) * spd);
      d.rot.set(Math.random() * 3, Math.random() * 3, 0); d.spin.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 9);
      d.age = 0; d.max = 2.6 + Math.random() * 1.0; d.sz = 0.55 + Math.random() * 0.85; d.splashed = false;
    }
    const boost = cfg.emissiveScale;
    for (let i = 0; i < cfg.missileSparks; i++) {
      const idx = spCur; spCur = (spCur + 1) % MAX_SPARKS; const sp = sparks[idx]; const a = Math.random() * Math.PI * 2, spd = 7 + Math.random() * 16;
      sp.p.set(pos.x, Math.max(1.6, pos.y + 2.4), pos.z); sp.v.set(Math.cos(a) * spd, 6 + Math.random() * 15, Math.sin(a) * spd);
      sp.age = 0; sp.max = 0.55 + Math.random() * 0.55;
      _cSpark.setRGB(boost, (0.48 + Math.random() * 0.28) * boost, 0.14 * boost); spMesh.setColorAt(idx, _cSpark);
    }
    if (spMesh.instanceColor) spMesh.instanceColor.needsUpdate = true;
    for (let i = 0; i < cfg.missileSmoke; i++) {
      const a = Math.random() * Math.PI * 2, spd = 1.4 + Math.random() * 3.8;
      pushPuff(pos.x + Math.cos(a) * 2.4, Math.max(2.0, pos.y + 3.0), pos.z + Math.sin(a) * 2.4, Math.cos(a) * spd + 1.4, 4.2 + Math.random() * 5.8, Math.sin(a) * spd, (2.2 + Math.random() * 1.4) * cfg.smokeLifeScale, 5.2, 16.5, 0, 0.72);
    }
    pushScorch(pos.x, scorchY, pos.z);
    blastLight.position.set(pos.x, Math.max(5.5, pos.y + 7.0), pos.z);
    blastLightIntensity = cfg.tier === 'ultra' ? 28 : cfg.tier === 'high' ? 18 : 0; blastLight.intensity = blastLightIntensity;
  }

  function spawnTorpedoHit(pos: THREE.Vector3) {
    if (!isExteriorVfxVisible()) return;
    const cfg = getVfxTierConfig();
    pushFlash(pos.x, 1.4, pos.z, 0.12, 3.6);
    pushRing(pos.x, 0.26, pos.z, 4.0, cfg.tier === 'ultra' ? 56 : 42, 2.4, 0.85);
    for (let i = 0; i < cfg.waterGeyserPuffs; i++) {
      const h = i / Math.max(1, cfg.waterGeyserPuffs - 1);
      pushPuff(pos.x + (Math.random() - 0.5) * 3.2, 0.8 + h * 3.5, pos.z + (Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 3.2, 11 + h * 15, (Math.random() - 0.5) * 3.2, 1.35 + h * 0.65, 4.5 + h * 2.5, 11.5 + h * 5.0, 1, 0.82);
    }
    for (let i = 0; i < Math.max(3, Math.round(cfg.missileSmoke * 0.7)); i++) {
      pushPuff(pos.x + (Math.random() - 0.5) * 4.5, 3.2 + Math.random() * 2.5, pos.z + (Math.random() - 0.5) * 4.5, 1.8 + (Math.random() - 0.5) * 3.0, 4.5 + Math.random() * 4.2, (Math.random() - 0.5) * 3.0, 2.6 * cfg.smokeLifeScale, 5.5, 15.5, 0, 0.68);
    }
  }

  function spawnSubHitExterior(pos: THREE.Vector3) {
    if (!isExteriorVfxVisible()) return;
    pushRing(pos.x, 0.24, pos.z, 2.5, 22, 1.6, 0.72);
    const n = Math.max(3, Math.round(getVfxTierConfig().waterGeyserPuffs * 0.6));
    for (let i = 0; i < n; i++) pushPuff(pos.x + (Math.random() - 0.5) * 3, 0.4, pos.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 5 + Math.random() * 6, (Math.random() - 0.5) * 3, 1.15, 3.4, 8.2, 1, 0.72);
  }

  function emitRuinSmoke(x: number, y: number, z: number, dt: number) {
    if (!isExteriorVfxVisible()) return;
    const cfg = getVfxTierConfig();
    smokeCarry += dt * (cfg.tier === 'ultra' ? 11 : cfg.tier === 'high' ? 7 : 3.5);
    while (smokeCarry >= 1) {
      smokeCarry -= 1;
      pushPuff(x + (Math.random() - 0.5) * 4.2, y, z + (Math.random() - 0.5) * 4.2, 1.3 + (Math.random() - 0.5) * 1.4, 3.8 + Math.random() * 3.4, (Math.random() - 0.5) * 1.4, (2.6 + Math.random() * 1.2) * cfg.smokeLifeScale, 4.2, 14.0, 2, 0.62);
    }
  }

  function update(dt: number, elapsed: number, camQ: THREE.Quaternion) {
    if (blastLightIntensity > 0.1) { blastLightIntensity *= Math.exp(-7.0 * dt); blastLight.intensity = blastLightIntensity; }
    else { blastLightIntensity = 0; blastLight.intensity = 0; }
    if (!isExteriorVfxVisible()) return;
    const cfg = getVfxTierConfig();
    for (let i = 0; i < MAX_PUFFS; i++) {
      const pf = puffs[i];
      if (pf.age < pf.max) {
        pf.age += dt; const t = Math.min(1, pf.age / pf.max);
        if (pf.mode === 1) pf.v.y -= 18.0 * dt; else pf.v.x += 0.9 * dt;
        pf.p.addScaledVector(pf.v, dt); pf.v.multiplyScalar(pf.mode === 1 ? 0.985 : 0.97); pf.rot += pf.spin * dt;
        _qSpin.setFromAxisAngle(_zFwd, pf.rot); _q.copy(camQ).multiply(_qSpin);
        _s3.setScalar(pf.sz0 + (pf.sz1 - pf.sz0) * t); _m4.compose(pf.p, _q, _s3);
        puffS.alphas[i] = Math.max(0, (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) * pf.alpha);
        if (pf.mode === 1) { puffS.colors[i * 3] = 0.88; puffS.colors[i * 3 + 1] = 0.94; puffS.colors[i * 3 + 2] = 0.98; }
        else if (pf.mode === 2) { const e = cfg.emberTint ? Math.max(0, 1 - t * 2.2) * 0.25 : 0; puffS.colors[i * 3] = 0.14 + e; puffS.colors[i * 3 + 1] = 0.15 + e * 0.4; puffS.colors[i * 3 + 2] = 0.18; }
        else { sampleFireSmokeColor(t, _col, cfg.emberTint); puffS.colors[i * 3] = _col.r; puffS.colors[i * 3 + 1] = _col.g; puffS.colors[i * 3 + 2] = _col.b; }
      } else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, camQ, _s3); puffS.alphas[i] = 0; }
      puffMesh.setMatrixAt(i, _m4);
    }
    puffMesh.instanceMatrix.needsUpdate = true; puffS.alphaAttr.needsUpdate = true; puffS.colorAttr.needsUpdate = true;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = debris[i];
      if (d.age < d.max) {
        d.age += dt; d.v.y -= 24.0 * dt; d.p.addScaledVector(d.v, dt); d.rot.addScaledVector(d.spin, dt);
        const wy = getWaveHeight(d.p.x, d.p.z, elapsed);
        if (!d.splashed && d.p.y <= wy && d.v.y < 0) { d.splashed = true; pushPuff(d.p.x, wy + 0.4, d.p.z, 0, 4.2, 0, 0.55, 1.4, 3.6, 1, 0.65); }
        _euler.set(d.rot.x, d.rot.y, d.rot.z); _q.setFromEuler(_euler); _s3.setScalar(d.sz); _m4.compose(d.p, _q, _s3);
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      debMesh.setMatrixAt(i, _m4);
    }
    debMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = sparks[i];
      if (sp.age < sp.max) {
        sp.age += dt; sp.v.y -= 16.0 * dt; sp.p.addScaledVector(sp.v, dt);
        _vA.copy(sp.v).normalize(); _q.setFromUnitVectors(_zFwd, _vA); _s3.set(1, 1, Math.max(0.2, 1 - sp.age / sp.max)); _m4.compose(sp.p, _q, _s3);
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      spMesh.setMatrixAt(i, _m4);
    }
    spMesh.instanceMatrix.needsUpdate = true; _q.identity();
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = rings[i];
      if (r.age < r.max) { r.age += dt; const t = Math.min(1, r.age / r.max), s = r.s0 + (r.s1 - r.s0) * t; _s3.set(s, 1, s); _m4.compose(r.p, _q, _s3); ringAlphas[i] = Math.max(0, (1 - t) * (1 - t) * r.alpha); }
      else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); ringAlphas[i] = 0; }
      ringMesh.setMatrixAt(i, _m4);
    }
    ringMesh.instanceMatrix.needsUpdate = true; ringAttr.needsUpdate = true;
    for (let i = 0; i < MAX_FLASH; i++) {
      const f = flashes[i];
      if (f.age < f.max) { f.age += dt; _s3.setScalar(Math.max(0.01, (1 - f.age / f.max) * f.s1)); _m4.compose(f.p, _q, _s3); }
      else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      flMesh.setMatrixAt(i, _m4);
    }
    flMesh.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    smokeCarry = 0; blastLightIntensity = 0; blastLight.intensity = 0;
    for (const p of puffs) p.age = 99; for (const d of debris) d.age = 99; for (const s of sparks) s.age = 99;
    for (const r of rings) r.age = 99; for (const f of flashes) f.age = 99;
    _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3);
    for (let i = 0; i < MAX_SCORCH; i++) scMesh.setMatrixAt(i, _m4);
    scMesh.instanceMatrix.needsUpdate = true;
  }
  reset();
  function dispose() {
    for (const m of [puffMesh, debMesh, spMesh, ringMesh, scMesh, flMesh]) { scene.remove(m); m.dispose(); }
    scene.remove(blastLight); blastLight.dispose();
    for (const d of disposables) d.dispose();
    releaseCloudSheetTex();
  }
  return { spawnMissileHit, spawnTorpedoHit, spawnSubHitExterior, emitRuinSmoke, update, reset, dispose };
}
