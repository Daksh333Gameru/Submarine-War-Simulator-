import * as THREE from 'three';
import { acquireCloudSheetTex, releaseCloudSheetTex, makeAtlasSpriteMat, getVfxTierConfig } from '../fx/vfxQuality.ts';
import { makeScorchTex } from '../fx/vfxTextures.ts';
import type { BoardedDamageStage } from './boardedShipState.ts';

const MAX_PUFFS = 40;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qSpin = new THREE.Quaternion();
const _vA = new THREE.Vector3(), _s3 = new THREE.Vector3(), _zFwd = new THREE.Vector3(0, 0, 1);

/** Strictly safe fire/smoke anchors away from boarding ladder, spawn, crew paths & breach door. */
const DECK_ANCHORS: readonly [number, number, number][] = [
  [0.0, 5.25, 4.8],   // Smokestack base
  [-3.25, 4.45, 7.2], // Port davit flank
  [3.25, 4.45, 7.2],  // Starboard davit flank
  [3.15, 4.15, 13.8], // Aft starboard cargo flank
];

const BOW_ANCHORS: readonly [number, number, number][] = [
  [-2.3, 4.15, -11.5], // Port bow off-center (clear of center crosshair)
  [2.2, 4.05, -13.2],  // Starboard bow off-center
];

interface Puff { p: THREE.Vector3; vx: number; vy: number; vz: number; age: number; max: number; sz0: number; sz1: number; rot: number; spin: number; isFire: boolean; }

export interface DeckDamageFx {
  update: (dt: number, elapsed: number, camQ: THREE.Quaternion) => void;
  setBreachMode?: (on: boolean) => void;
  extinguish: () => void;
  dispose: () => void;
}

/**
 * Reusable pooled fire/smoke/scorch FX for damaged boarded decks (Stage 3)
 * and burning captured warship bows (Stage 4), reusing the 2x2 cloud sheet with zero extra lights.
 */
export function createDeckDamageFx(parent: THREE.Object3D, damageStage: BoardedDamageStage, mode: 'deck' | 'bow' = 'deck'): DeckDamageFx {
  const anchors = mode === 'bow' ? BOW_ANCHORS : DECK_ANCHORS;
  const activeCount = damageStage === 2 ? anchors.length : damageStage === 1 ? (mode === 'bow' ? 1 : 2) : 0;
  let extinguished = activeCount === 0, breachMode = false;
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const cloudTex = acquireCloudSheetTex();

  const scGeo = trk(new THREE.PlaneGeometry(mode === 'bow' ? 4.2 : 2.6, mode === 'bow' ? 4.2 : 2.6));
  scGeo.rotateX(-Math.PI / 2);
  const scMat = trk(new THREE.MeshBasicMaterial({ map: trk(makeScorchTex()), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  const scorchGroup = new THREE.Group();
  for (let i = 0; i < activeCount; i++) {
    const a = anchors[i];
    const m = new THREE.Mesh(scGeo, scMat);
    m.position.set(a[0], mode === 'bow' ? 3.56 : 3.52, a[2]);
    scorchGroup.add(m);
  }
  parent.add(scorchGroup);

  const puffGeo = trk(new THREE.PlaneGeometry(1, 1));
  const puffS = makeAtlasSpriteMat(cloudTex, MAX_PUFFS, false); trk(puffS.mat);
  puffGeo.setAttribute('aAlpha', puffS.alphaAttr); puffGeo.setAttribute('aTile', puffS.tileAttr); puffGeo.setAttribute('aColor', puffS.colorAttr);
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffS.mat, MAX_PUFFS);
  puffMesh.frustumCulled = false;
  parent.add(puffMesh);

  const puffs: Puff[] = Array.from({ length: MAX_PUFFS }, () => ({
    p: new THREE.Vector3(0, -999, 0), vx: 0, vy: 1, vz: 0, age: 99, max: 1, sz0: 0.6, sz1: 2.2, rot: 0, spin: 0, isFire: false,
  }));
  let cur = 0, emitCarry = 0;

  function emitPuff(isFire: boolean, a: readonly [number, number, number]) {
    const i = cur; cur = (cur + 1) % MAX_PUFFS;
    const pf = puffs[i];
    pf.p.set(a[0] + (Math.random() - 0.5) * 0.65, a[1] + (isFire ? 0.1 : 0.45), a[2] + (Math.random() - 0.5) * 0.65);
    pf.vx = (isFire ? 0.12 : 0.45) + (Math.random() - 0.5) * 0.35;
    pf.vy = isFire ? 1.5 + Math.random() * 1.1 : 1.7 + Math.random() * 1.2;
    pf.vz = (Math.random() - 0.5) * 0.35;
    pf.age = 0; pf.max = isFire ? 0.55 + Math.random() * 0.25 : (1.7 + Math.random() * 0.9) * getVfxTierConfig().smokeLifeScale;
    pf.sz0 = isFire ? 0.85 : 1.15; pf.sz1 = isFire ? 1.65 : 3.8;
    pf.rot = Math.random() * Math.PI * 2; pf.spin = (Math.random() - 0.5) * 1.2;
    pf.isFire = isFire;
    puffS.tiles[i] = Math.floor(Math.random() * 4);
    puffS.tileAttr.needsUpdate = true;
  }

  function setBreachMode(on: boolean) {
    breachMode = on;
    if (on) {
      for (let i = 0; i < MAX_PUFFS; i++) if (puffs[i].isFire) puffs[i].age = 99;
    }
  }

  function update(dt: number, _elapsed: number, camQ: THREE.Quaternion) {
    const cfg = getVfxTierConfig();
    if (!extinguished && activeCount > 0) {
      const rate = (breachMode ? 1.8 : damageStage === 2 ? 12 : 4.5) * cfg.poolRatio;
      emitCarry += dt * rate;
      while (emitCarry >= 1) {
        emitCarry -= 1;
        const a = anchors[Math.floor(Math.random() * activeCount)];
        const spawnFire = !breachMode && damageStage === 2 && cfg.ruinFlames && Math.random() < 0.42;
        emitPuff(spawnFire, a);
      }
    }

    for (let i = 0; i < MAX_PUFFS; i++) {
      const pf = puffs[i];
      if (pf.age < pf.max && !(breachMode && pf.isFire)) {
        pf.age += dt;
        const t = Math.min(1, pf.age / pf.max);
        pf.p.x += pf.vx * dt; pf.p.y += pf.vy * dt; pf.p.z += pf.vz * dt;
        pf.rot += pf.spin * dt;
        _qSpin.setFromAxisAngle(_zFwd, pf.rot); _q.copy(camQ).multiply(_qSpin);
        _s3.setScalar(pf.sz0 + (pf.sz1 - pf.sz0) * t);
        _m4.compose(pf.p, _q, _s3);
        const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        puffS.alphas[i] = Math.max(0, fade * (pf.isFire ? 0.86 : breachMode ? 0.24 : damageStage === 2 ? 0.62 : 0.42));
        if (pf.isFire) {
          const boost = cfg.emissiveScale;
          puffS.colors[i * 3] = 1.0 * boost; puffS.colors[i * 3 + 1] = (0.58 - t * 0.35) * boost; puffS.colors[i * 3 + 2] = 0.12 * boost;
        } else {
          const s = damageStage === 2 ? 0.18 : 0.46;
          puffS.colors[i * 3] = s + (cfg.emberTint && damageStage === 2 && t < 0.35 ? 0.18 : 0);
          puffS.colors[i * 3 + 1] = s; puffS.colors[i * 3 + 2] = s + 0.03;
        }
      } else {
        _vA.set(0, -999, 0); _s3.setScalar(0.001); _m4.compose(_vA, camQ, _s3); puffS.alphas[i] = 0;
      }
      puffMesh.setMatrixAt(i, _m4);
    }
    puffMesh.instanceMatrix.needsUpdate = true; puffS.alphaAttr.needsUpdate = true; puffS.colorAttr.needsUpdate = true;
  }

  return {
    update,
    setBreachMode,
    extinguish: () => { extinguished = true; },
    dispose: () => {
      parent.remove(scorchGroup, puffMesh);
      puffMesh.dispose();
      for (const d of disposables) d.dispose();
      releaseCloudSheetTex();
    },
  };
}
