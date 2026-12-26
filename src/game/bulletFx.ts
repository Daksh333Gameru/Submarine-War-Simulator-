import * as THREE from 'three';
import { makeBulletHoleTex, makeSoftPuffTex, makeInstancedSpriteMat } from './bulletFxTex.ts';

export const HIT_EFFECT_MODE: 'green_puff' | 'sparks' = 'green_puff';

const DECK_Y = 3.48;
const MAX_DECALS = 80, MAX_SPARKS = 48, MAX_PUFFS = 28, MAX_SMOKE = 40;
const MAX_CASINGS = 24, MAX_TRACERS = 16, MAX_FLASH = 10, MAX_SPLASH = 10, MAX_MIST = 24;
const TRACER_SPEED = 115.0;

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _euler = new THREE.Euler();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vC = new THREE.Vector3(), _vD = new THREE.Vector3();
const _s3 = new THREE.Vector3(), _zFwd = new THREE.Vector3(0, 0, 1);

/** Pooled mobile-safe ballistics FX: 80 decals, grazing marks, orange sparks, BGMI green puff, smoke, brass casings, splashes & tracers. */
export function createBulletFx(deckGroup: THREE.Group, worldScene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const decalGeo = trk(new THREE.PlaneGeometry(0.15, 0.15));
  const decalMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeBulletHoleTex()), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, MAX_DECALS); decalMesh.frustumCulled = false; deckGroup.add(decalMesh);

  const spGeo = trk(new THREE.BoxGeometry(0.014, 0.014, 0.24));
  const spMat = trk(new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  const sparkMesh = new THREE.InstancedMesh(spGeo, spMat, MAX_SPARKS); sparkMesh.frustumCulled = false; deckGroup.add(sparkMesh);

  const flGeo = trk(new THREE.OctahedronGeometry(0.12, 0));
  const flMat = trk(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
  const flashMesh = new THREE.InstancedMesh(flGeo, flMat, MAX_FLASH); flashMesh.frustumCulled = false; deckGroup.add(flashMesh);

  const puffGeo = trk(new THREE.PlaneGeometry(0.62, 0.62));
  const puffS = makeInstancedSpriteMat(trk(makeSoftPuffTex(110, 238, 128)), MAX_PUFFS); trk(puffS.mat); puffGeo.setAttribute('aAlpha', puffS.attr);
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffS.mat, MAX_PUFFS); puffMesh.frustumCulled = false; deckGroup.add(puffMesh);

  const smGeo = trk(new THREE.PlaneGeometry(0.54, 0.54));
  const smS = makeInstancedSpriteMat(trk(makeSoftPuffTex(112, 122, 134)), MAX_SMOKE); trk(smS.mat); smGeo.setAttribute('aAlpha', smS.attr);
  const smokeMesh = new THREE.InstancedMesh(smGeo, smS.mat, MAX_SMOKE); smokeMesh.frustumCulled = false; deckGroup.add(smokeMesh);

  const casGeo = trk(new THREE.CylinderGeometry(0.008, 0.008, 0.036, 6)); casGeo.rotateX(Math.PI / 2);
  const casMat = trk(new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.24, metalness: 0.92 }));
  const casMesh = new THREE.InstancedMesh(casGeo, casMat, MAX_CASINGS); casMesh.frustumCulled = false; deckGroup.add(casMesh);

  const trGeo = trk(new THREE.CylinderGeometry(0.002, 0.011, 1.0, 5)); trGeo.rotateX(Math.PI / 2);
  const trMat = trk(new THREE.MeshBasicMaterial({ color: 0xffe6a6, transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false }));
  const tracerMesh = new THREE.InstancedMesh(trGeo, trMat, MAX_TRACERS); tracerMesh.frustumCulled = false; deckGroup.add(tracerMesh);

  const foamRingTex = trk((() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, r = 42 + Math.sin(a * 7) * 3.5, pr = 7 + (i % 3) * 2.5;
      const g = ctx.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, pr);
      g.addColorStop(0, 'rgba(242,250,255,0.82)'); g.addColorStop(0.55, 'rgba(205,236,252,0.34)'); g.addColorStop(1, 'rgba(180,224,248,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, pr, 0, Math.PI * 2); ctx.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })());
  const rngGeo = trk(new THREE.PlaneGeometry(1.9, 1.9)); rngGeo.rotateX(-Math.PI / 2);
  const rngS = makeInstancedSpriteMat(foamRingTex, MAX_SPLASH); trk(rngS.mat); rngGeo.setAttribute('aAlpha', rngS.attr);
  const rngMesh = new THREE.InstancedMesh(rngGeo, rngS.mat, MAX_SPLASH); rngMesh.frustumCulled = false; worldScene.add(rngMesh);

  const mistGeo = trk(new THREE.PlaneGeometry(1.25, 1.25));
  const mistS = makeInstancedSpriteMat(trk(makeSoftPuffTex(232, 248, 255)), MAX_MIST); trk(mistS.mat); mistGeo.setAttribute('aAlpha', mistS.attr);
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistS.mat, MAX_MIST); mistMesh.frustumCulled = false; worldScene.add(mistMesh);

  const sparks = Array.from({ length: MAX_SPARKS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0 }));
  const flashes = Array.from({ length: MAX_FLASH }, () => ({ p: new THREE.Vector3(0, -999, 0), life: 0, max: 0.055 }));
  const puffs = Array.from({ length: MAX_PUFFS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0, max: 0.21, sz: 0.6 }));
  const smokes = Array.from({ length: MAX_SMOKE }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0, max: 0.55, sz: 0.3 }));
  const casings = Array.from({ length: MAX_CASINGS }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), rot: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, bounced: false }));
  const tracers = Array.from({ length: MAX_TRACERS }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), dist: 0, maxDist: 0, active: false }));
  const splashes = Array.from({ length: MAX_SPLASH }, () => ({ p: new THREE.Vector3(0, -999, 0), age: 99, active: false }));
  const mists = Array.from({ length: MAX_MIST }, () => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), life: 0, max: 0.55 }));
  let decalCur = 0, sparkCur = 0, flashCur = 0, puffCur = 0, smokeCur = 0, casCur = 0, trCur = 0, spCur = 0, mistCur = 0;

  function hideAll() {
    _q.identity(); _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3);
    const arr: [THREE.InstancedMesh, number][] = [[decalMesh, MAX_DECALS], [sparkMesh, MAX_SPARKS], [flashMesh, MAX_FLASH], [puffMesh, MAX_PUFFS], [smokeMesh, MAX_SMOKE], [casMesh, MAX_CASINGS], [tracerMesh, MAX_TRACERS], [rngMesh, MAX_SPLASH], [mistMesh, MAX_MIST]];
    for (const [m, n] of arr) { for (let i = 0; i < n; i++) m.setMatrixAt(i, _m4); m.instanceMatrix.needsUpdate = true; }
    puffS.alphas.fill(0); puffS.attr.needsUpdate = true; smS.alphas.fill(0); smS.attr.needsUpdate = true; mistS.alphas.fill(0); mistS.attr.needsUpdate = true; rngS.alphas.fill(0); rngS.attr.needsUpdate = true;
    for (const s of sparks) s.life = 0; for (const f of flashes) f.life = 0; for (const p of puffs) p.life = 0;
    for (const sm of smokes) sm.life = 0; for (const c of casings) c.life = 0; for (const t of tracers) t.active = false;
    for (const sl of splashes) sl.active = false; for (const mi of mists) mi.life = 0;
    decalCur = 0; sparkCur = 0; flashCur = 0; puffCur = 0; smokeCur = 0; casCur = 0; trCur = 0; spCur = 0; mistCur = 0;
  }
  hideAll();

  function spawnDecal(pt: THREE.Vector3, norm: THREE.Vector3, shotDir: THREE.Vector3) {
    _vA.copy(pt).addScaledVector(norm, 0.012); _q.setFromUnitVectors(_zFwd, norm);
    const graze = Math.abs(shotDir.dot(norm)); let stretch = 1.0;
    if (graze < 0.55) {
      _vB.copy(shotDir).addScaledVector(norm, -shotDir.dot(norm));
      if (_vB.lengthSq() > 1e-4) {
        _vB.normalize();
        const refX = _vC.set(1, 0, 0).applyQuaternion(_q), refY = _vD.set(0, 1, 0).applyQuaternion(_q);
        _q2.setFromAxisAngle(_zFwd, Math.atan2(_vB.dot(refY), _vB.dot(refX))); _q.multiply(_q2);
      }
      stretch = 1.15 + (0.55 - graze) * 1.9;
    } else { _q2.setFromAxisAngle(_zFwd, Math.random() * Math.PI * 2); _q.multiply(_q2); }
    const base = 0.85 + Math.random() * 0.35;
    _s3.set(base * stretch, base * (graze < 0.55 ? 0.78 : 1.0), 1);
    _m4.compose(_vA, _q, _s3); decalMesh.setMatrixAt(decalCur, _m4);
    decalMesh.instanceMatrix.needsUpdate = true; decalCur = (decalCur + 1) % MAX_DECALS;
  }

  function spawnSpark(pt: THREE.Vector3, count = 6, norm?: THREE.Vector3) {
    const fl = flashes[flashCur]; flashCur = (flashCur + 1) % MAX_FLASH; fl.p.copy(pt); fl.life = 0.05; fl.max = 0.05;
    for (let i = 0; i < count; i++) {
      const sp = sparks[sparkCur]; sparkCur = (sparkCur + 1) % MAX_SPARKS; sp.p.copy(pt);
      if (norm) { _vB.copy(norm).multiplyScalar(3.8 + Math.random() * 4.4); sp.v.set(_vB.x + (Math.random() - 0.5) * 4.8, _vB.y + 0.8 + Math.random() * 3.4, _vB.z + (Math.random() - 0.5) * 4.8); }
      else sp.v.set((Math.random() - 0.5) * 6.2, 1.4 + Math.random() * 4.0, (Math.random() - 0.5) * 6.2);
      sp.life = 0.22 + Math.random() * 0.14;
    }
  }

  function spawnSmoke(pt: THREE.Vector3, count = 2, rise = 1.6, sz = 0.35) {
    for (let i = 0; i < count; i++) {
      const sm = smokes[smokeCur]; smokeCur = (smokeCur + 1) % MAX_SMOKE;
      sm.p.copy(pt); sm.v.set(0.35 + (Math.random() - 0.5) * 0.65, rise + Math.random() * 0.7, (Math.random() - 0.5) * 0.55);
      sm.max = 0.42 + Math.random() * 0.28; sm.life = sm.max; sm.sz = sz + Math.random() * 0.16;
    }
  }

  function spawnGreenPuff(pt: THREE.Vector3, helmetHit: boolean) {
    if (HIT_EFFECT_MODE === 'sparks') { spawnSpark(pt, helmetHit ? 9 : 6); return; }
    for (let i = 0; i < (helmetHit ? 2 : 3); i++) {
      const pf = puffs[puffCur]; puffCur = (puffCur + 1) % MAX_PUFFS;
      pf.p.set(pt.x + (Math.random() - 0.5) * 0.16, pt.y + (Math.random() - 0.5) * 0.14, pt.z + (Math.random() - 0.5) * 0.16);
      pf.v.set((Math.random() - 0.5) * 0.9, 0.3 + Math.random() * 0.65, (Math.random() - 0.5) * 0.9);
      pf.max = 0.19 + Math.random() * 0.03; pf.life = pf.max; pf.sz = 0.52 + Math.random() * 0.24;
    }
    if (helmetHit) spawnSpark(pt, 7);
  }

  function spawnSteelHit(pt: THREE.Vector3, norm: THREE.Vector3, shotDir: THREE.Vector3) {
    spawnDecal(pt, norm, shotDir); spawnSpark(pt, 8, norm); spawnSmoke(pt, 2, 0.9, 0.28);
  }

  function spawnCasing(localPos: THREE.Vector3, rightDir: THREE.Vector3, upDir: THREE.Vector3) {
    const c = casings[casCur]; casCur = (casCur + 1) % MAX_CASINGS; c.p.copy(localPos); c.bounced = false; c.life = 1.15;
    c.v.copy(rightDir).multiplyScalar(2.4 + Math.random() * 0.9).addScaledVector(upDir, 1.9 + Math.random() * 0.5);
    c.rot.set(Math.random() * 3, Math.random() * 3, 0); c.spin.set(16 + Math.random() * 14, 12 + Math.random() * 12, 8);
  }

  function spawnWaterSplash(worldPt: THREE.Vector3) {
    const sl = splashes[spCur]; spCur = (spCur + 1) % MAX_SPLASH; sl.p.set(worldPt.x, 0.08, worldPt.z); sl.age = 0; sl.active = true;
    for (let i = 0; i < 6; i++) {
      const m = mists[mistCur]; mistCur = (mistCur + 1) % MAX_MIST;
      const a = Math.random() * Math.PI * 2, spd = 0.8 + Math.random() * 1.9;
      m.p.set(worldPt.x + Math.cos(a) * 0.2, 0.25, worldPt.z + Math.sin(a) * 0.2);
      m.v.set(Math.cos(a) * spd, 3.2 + Math.random() * 3.4, Math.sin(a) * spd);
      m.max = 0.48 + Math.random() * 0.28; m.life = m.max;
    }
  }

  function spawnTracer(a: THREE.Vector3, b: THREE.Vector3) {
    const tr = tracers[trCur]; trCur = (trCur + 1) % MAX_TRACERS;
    tr.a.copy(a); tr.b.copy(b); tr.dist = 0; tr.maxDist = Math.max(0.4, a.distanceTo(b)); tr.active = true;
  }

  function update(dt: number) {
    const camQ = camera.quaternion;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (s.life > 0) {
        s.life -= dt; s.v.y -= 13.5 * dt; s.p.addScaledVector(s.v, dt);
        if (s.p.y < DECK_Y + 0.02 && s.v.y < 0) { s.p.y = DECK_Y + 0.02; s.v.y *= -0.35; s.v.x *= 0.6; s.v.z *= 0.6; }
        _vA.copy(s.v).normalize(); _q.setFromUnitVectors(_zFwd, _vA); _s3.set(1, 1, Math.min(1.3, s.life * 4.8)); _m4.compose(s.p, _q, _s3);
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      sparkMesh.setMatrixAt(i, _m4);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;

    _q.identity();
    for (let i = 0; i < MAX_FLASH; i++) {
      const f = flashes[i];
      if (f.life > 0) { f.life -= dt; _s3.setScalar(Math.max(0.01, (f.life / f.max) * 1.4)); _m4.compose(f.p, _q, _s3); }
      else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      flashMesh.setMatrixAt(i, _m4);
    }
    flashMesh.instanceMatrix.needsUpdate = true;

    const updSprites = (arr: { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; sz?: number }[], m: THREE.InstancedMesh, s: ReturnType<typeof makeInstancedSpriteMat>, alphaMul: number, grow: number, grav: number) => {
      for (let i = 0; i < arr.length; i++) {
        const it = arr[i];
        if (it.life > 0) {
          it.life -= dt; it.v.y -= grav * dt; it.p.addScaledVector(it.v, dt); const t = 1 - it.life / it.max;
          _s3.setScalar((it.sz || 0.75) * (0.6 + t * grow)); _m4.compose(it.p, camQ, _s3); s.alphas[i] = Math.max(0, (1 - t) * alphaMul);
        } else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, camQ, _s3); s.alphas[i] = 0; }
        m.setMatrixAt(i, _m4);
      }
      m.instanceMatrix.needsUpdate = true; s.attr.needsUpdate = true;
    };
    updSprites(puffs, puffMesh, puffS, 0.90, 0.95, 0);
    updSprites(smokes, smokeMesh, smS, 0.42, 1.65, 0);
    updSprites(mists, mistMesh, mistS, 0.62, 1.45, 6.5);

    for (let i = 0; i < MAX_CASINGS; i++) {
      const c = casings[i];
      if (c.life > 0) {
        c.life -= dt; c.v.y -= 14.0 * dt; c.p.addScaledVector(c.v, dt); c.rot.addScaledVector(c.spin, dt);
        if (c.p.y <= DECK_Y + 0.015 && c.v.y < 0) { c.p.y = DECK_Y + 0.015; c.v.y = c.bounced ? 0 : -c.v.y * 0.42; c.v.x *= 0.45; c.v.z *= 0.45; c.spin.multiplyScalar(0.3); c.bounced = true; }
        _euler.set(c.rot.x, c.rot.y, c.rot.z); _q.setFromEuler(_euler);
        _s3.setScalar(Math.max(0.01, c.life < 0.25 ? c.life / 0.25 : 1)); _m4.compose(c.p, _q, _s3);
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      casMesh.setMatrixAt(i, _m4);
    }
    casMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < MAX_TRACERS; i++) {
      const tr = tracers[i];
      if (tr.active) {
        tr.dist += TRACER_SPEED * dt;
        if (tr.dist >= tr.maxDist) { tr.active = false; _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q.identity(), _s3); }
        else {
          _vA.lerpVectors(tr.a, tr.b, Math.min(1, tr.dist / tr.maxDist));
          _vB.subVectors(tr.b, tr.a).normalize(); _q.setFromUnitVectors(_zFwd, _vB);
          _s3.set(1, 1, Math.min(2.2, tr.maxDist - tr.dist, Math.max(0.4, tr.dist))); _m4.compose(_vA, _q, _s3);
        }
      } else { _vA.set(0, -999, 0); _q.identity(); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); }
      tracerMesh.setMatrixAt(i, _m4);
    }
    tracerMesh.instanceMatrix.needsUpdate = true;

    _q.identity();
    for (let i = 0; i < MAX_SPLASH; i++) {
      const sl = splashes[i];
      if (sl.active) {
        sl.age += dt; const t = sl.age / 0.65; if (t >= 1) sl.active = false;
        _s3.set(0.45 + t * 2.6, 1, 0.45 + t * 2.6); _m4.compose(sl.p, _q, _s3); rngMesh.setMatrixAt(i, _m4);
        rngS.alphas[i] = Math.max(0, (1 - t) * (1 - t) * 0.78);
      } else { _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, _q, _s3); rngMesh.setMatrixAt(i, _m4); rngS.alphas[i] = 0; }
    }
    rngMesh.instanceMatrix.needsUpdate = true; rngS.attr.needsUpdate = true;
  }

  function dispose() {
    for (const m of [decalMesh, sparkMesh, flashMesh, puffMesh, smokeMesh, casMesh, tracerMesh]) { deckGroup.remove(m); m.dispose(); }
    for (const m of [rngMesh, mistMesh]) { worldScene.remove(m); m.dispose(); }
    for (const d of disposables) d.dispose();
  }

  return { spawnSteelHit, spawnGreenPuff, spawnSpark, spawnSmoke, spawnCasing, spawnWaterSplash, spawnTracer, update, reset: hideAll, dispose };
}
