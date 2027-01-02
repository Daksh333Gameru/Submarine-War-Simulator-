import * as THREE from 'three';
import { acquireCutsceneSprites } from './cutsceneSprites.ts';
import { createSubWreckSplit } from '../models/subWreckSplit.ts';
import { getVfxTierConfig } from '../fx/vfxQuality.ts';
import type { LightPool } from '../game/lightPool.ts';

const BEAT_1_END = 1.8;
const TOTAL_DUR = 6.2;
const FIRE_N = 20;
const SMOKE_N = 22;
const FOAM_N = 26;
const DEBRIS_N = 24;

const _v = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const _origin = new THREE.Vector3();

/** Violent 6.2s Submarine Destruction Cutscene using soft radial puffs & vfxQuality budgets. */
export function createSubExplosionCutscene(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  sub: any,
  opts: {
    interiorScene?: THREE.Scene | null;
    lightPool?: LightPool;
    onSound: (kind: string, arg?: any) => void;
    onSplash?: (x: number, z: number, r: number, s: number) => void;
    onComplete: () => void;
  }
) {
  const sprites = acquireCutsceneSprites();
  const root = new THREE.Group(); root.name = 'sub_explosion_fx'; root.visible = false; scene.add(root);
  const wreckSplit = createSubWreckSplit();
  scene.add(wreckSplit.root);

  const makeSoftFireballTex = () => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    const cx = cv.getContext('2d');
    if (cx) {
      const g = cx.createRadialGradient(64, 64, 2, 64, 64, 54);
      g.addColorStop(0.0, 'rgba(255,250,218,0.92)');
      g.addColorStop(0.28, 'rgba(255,182,64,0.76)');
      g.addColorStop(0.60, 'rgba(225,74,16,0.34)');
      g.addColorStop(0.84, 'rgba(110,18,0,0.05)');
      g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
      cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
    }
    const tx = new THREE.CanvasTexture(cv); tx.needsUpdate = true; return tx;
  };
  const fireballTex = makeSoftFireballTex();

  // Beat 1: Feathered console fire puffs, horizontal pipe steam jets & electrical sparks (zero ceiling stickers!)
  const intRoot = new THREE.Group(); intRoot.name = 'sub_explosion_interior_fx'; intRoot.visible = false;
  const intFlames: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; y: number; z: number; ph: number }> = [];
  const intSteam: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; y: number; z: number; ph: number; side: number }> = [];
  const intSparks: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; y: number; z: number; vx: number; vy: number; ph: number }> = [];
  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const fMat = new THREE.SpriteMaterial({ map: fireballTex, color: i % 2 === 0 ? 0xffcf72 : 0xff7b22, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const f = new THREE.Sprite(fMat); f.frustumCulled = false; intRoot.add(f);
    intFlames.push({ sp: f, mat: fMat, x: side * 1.92, y: 1.02 + (i % 3) * 0.24, z: -3.2 + (i % 6) * 0.78, ph: i * 1.3 });
    const sMat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xe6f2ff, transparent: true, opacity: 0.36, depthWrite: false, fog: false });
    const s = new THREE.Sprite(sMat); s.frustumCulled = false; intRoot.add(s);
    intSteam.push({ sp: s, mat: sMat, x: side * 1.98, y: 1.35 + (i % 3) * 0.26, z: -2.8 + (i % 4) * 1.05, ph: i / 12, side: -side });
    const spMat = new THREE.SpriteMaterial({ map: sprites.spark, color: 0xffe49e, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const spk = new THREE.Sprite(spMat); spk.scale.set(0.14, 0.14, 1); spk.frustumCulled = false; intRoot.add(spk);
    intSparks.push({ sp: spk, mat: spMat, x: side * 1.95, y: 1.25 + (i % 3) * 0.22, z: -2.9 + (i % 5) * 0.72, vx: -side * (1.8 + (i % 3) * 0.9), vy: 0.8 - (i % 3) * 0.6, ph: i * 0.45 });
  }
  const intWashMat = new THREE.MeshBasicMaterial({ color: 0xff6b24, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const intWash = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 5.2), intWashMat);
  intWash.position.set(0, 2.2, -2.0); intWash.frustumCulled = false; intRoot.add(intWash);
  (opts.interiorScene || scene).add(intRoot);

  // Beat 2: Soft radial fireball, thick dark smoke & foaming water-eruption sprites
  const fireSprites = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: fireballTex, color: i % 3 === 0 ? 0xfff3c4 : 0xff7418, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / FIRE_N) * Math.PI * 2 + (i % 3) * 0.4, spd: 2.5 + (i % 5) * 1.65, up: 4.5 + (i % 4) * 2.6, base: 5.0 + (i % 4) * 2.2 };
  });
  const smokeSprites = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x1e2228, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / SMOKE_N) * Math.PI * 2, drift: 1.8 + (i % 5) * 1.1, phase: i / SMOKE_N };
  });
  const foamSprites = Array.from({ length: FOAM_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xeaf7ff, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / FOAM_N) * Math.PI * 2, spd: 3.2 + (i % 6) * 1.45, up: 6.8 + (i % 5) * 2.4 };
  });

  // 24 tumbling blackened metal hull debris chunks
  const debrisGeo = new THREE.BoxGeometry(1.05, 0.36, 1.5);
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.85, metalness: 0.45 });
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_N); debris.frustumCulled = false; root.add(debris);
  const debrisSeeds = Array.from({ length: DEBRIS_N }, (_, i) => ({
    vx: Math.cos(i * 2.39) * (5.2 + (i % 5) * 2.4),
    vy: 9.5 + (i % 5) * 2.8,
    vz: Math.sin(i * 2.39) * (5.2 + (i % 5) * 2.4),
    rx: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 3) * 1.4),
    ry: (i % 3 === 0 ? 1 : -1) * 3.1,
  }));

  let active = false, transitioned = false, time = 0, didDetonate = false, flashAlpha = 0;
  let originX = 0, originY = 0, originZ = 0, heading = 0;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubVis = true;

  function start() {
    if (active) return;
    active = true; transitioned = false; time = 0; didDetonate = false; flashAlpha = 0;
    const sp = sub.state.position;
    originX = sp.x; originY = Math.max(-0.6, sp.y); originZ = sp.z; heading = sub.state.heading || 0;
    _origin.set(originX, originY, originZ);
    savedSubPosY = sub.parts.root.position.y; savedSubRotX = sub.parts.root.rotation.x;
    savedSubRotZ = sub.parts.root.rotation.z; savedSubVis = sub.parts.root.visible;
    sub.parts.root.visible = true; wreckSplit.hide(); root.visible = true; intRoot.visible = true;
    opts.onSound('fireStart', 0.42); opts.onSound('hullCreak'); opts.onSound('klaxon');
    opts.onSound('voice', { speaker: 'Driver', text: 'Pressure hull rupturing — brace!', dur: 1.7 });
  }

  function update(dt: number, interiorCam: THREE.PerspectiveCamera | null): { active: boolean; beat: 1 | 2; flash: number; fade: number } {
    if (!active || transitioned) return { active: false, beat: 1, flash: 0, fade: 0 };
    time += Math.min(0.05, Math.max(0.001, dt));
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 2, flash: 0, fade: 1 }; }
    const cfg = getVfxTierConfig();

    if (time < BEAT_1_END) {
      const u = time / BEAT_1_END; intRoot.visible = true;
      intWashMat.opacity = 0.16 + u * 0.42 + Math.sin(time * 48) * 0.06;
      const maxInt = Math.max(4, Math.round(intFlames.length * cfg.poolRatio));
      for (let i = 0; i < intFlames.length; i++) {
        const f = intFlames[i], vis = i < maxInt; f.sp.visible = vis; if (!vis) continue;
        const p = (time * 1.9 + f.ph) % 1, sc = (0.55 + p * 0.85 + u * 0.35) * (0.86 + Math.sin(time * 24 + f.ph) * 0.14);
        f.sp.position.set(f.x * (1 - p * 0.18), f.y + p * 0.58, f.z); f.sp.scale.set(sc, sc, 1);
        f.mat.opacity = Math.sin(p * Math.PI) * 0.68 * cfg.emissiveScale;
      }
      for (let i = 0; i < intSteam.length; i++) {
        const s = intSteam[i], p = (time * 1.9 + s.ph) % 1;
        s.sp.visible = i < maxInt; if (!s.sp.visible) continue;
        s.sp.position.set(s.x + s.side * p * 1.9, s.y + p * 0.45, s.z);
        const sc = 0.72 + p * 1.45; s.sp.scale.set(sc, sc, 1); s.mat.opacity = Math.sin(p * Math.PI) * 0.34;
      }
      for (let i = 0; i < intSparks.length; i++) {
        const k = intSparks[i], p = (time * 2.6 + k.ph) % 1;
        k.sp.position.set(k.x + k.vx * p * 0.65, k.y + k.vy * p * 0.65 - p * p * 0.9, k.z);
        k.mat.opacity = (1 - p) * 0.95; k.sp.scale.setScalar(0.09 + (1 - p) * 0.09);
      }
      const shake = 0.07 + u * u * 0.32;
      if (interiorCam) {
        interiorCam.position.set(Math.sin(time * 74) * shake * 0.9, 1.62 + Math.cos(time * 66) * shake * 0.75, 1.42 + Math.sin(time * 59) * shake * 0.65);
        interiorCam.lookAt(Math.sin(time * 19) * 0.4, 1.48, -3.2);
        interiorCam.rotation.z = 0.16 + u * 0.22 + Math.sin(time * 47) * shake * 0.36;
      }
      flashAlpha = u > 0.62 ? Math.min(1, (u - 0.62) / 0.34) : 0;
      return { active: true, beat: 1, flash: flashAlpha, fade: 0 };
    }

    intRoot.visible = false;
    const tb = time - BEAT_1_END, u = Math.min(1, tb / (TOTAL_DUR - BEAT_1_END));
    if (!didDetonate && tb >= 0.08) {
      didDetonate = true; sub.parts.root.visible = false; wreckSplit.show(_origin, heading);
      opts.onSound('subExplosion'); opts.onSound('wreckBlast'); opts.onSplash?.(originX, originZ, 22.0, 2.0);
    }
    if (didDetonate) wreckSplit.update(tb - 0.08, time);
    flashAlpha = tb < 0.08 ? 0.95 : Math.max(0, 1 - (tb - 0.08) / 0.42) * 0.95;

    const rightX = Math.cos(heading), rightZ = -Math.sin(heading), fwdX = -Math.sin(heading), fwdZ = -Math.cos(heading);
    const camShake = Math.max(0, 1 - tb / 1.2) * 0.75, dist = 42 + u * 22;
    camera.position.set(originX + rightX * dist - fwdX * (10 + u * 8) + Math.sin(time * 49) * camShake, Math.max(6.2, 13.0 + u * 6.5) + Math.cos(time * 43) * camShake * 0.5, originZ + rightZ * dist - fwdZ * (10 + u * 8));
    camera.lookAt(originX, Math.max(-2.5, originY + 3.0 - u * 3.8), originZ);
    camera.fov = 54; camera.updateProjectionMatrix();

    if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(0xff7a1e); opts.lightPool.alarmGlow.position.set(originX, Math.max(3.5, originY + 6.5), originZ); opts.lightPool.alarmGlow.intensity = Math.max(0, (1 - u * 1.15) * 22.0); }

    const maxF = Math.max(6, Math.round(FIRE_N * cfg.poolRatio));
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireSprites[i]; f.sp.visible = i < maxF; if (!f.sp.visible) continue;
      const life = Math.max(0, 1 - tb / (1.65 + (i % 4) * 0.28)), sp = Math.pow(tb, 0.6);
      f.sp.position.set(originX + Math.cos(f.ang) * f.spd * sp, Math.max(0.5, originY + 2.2 + f.up * sp - tb * tb * 0.45), originZ + Math.sin(f.ang) * f.spd * sp);
      const sc = f.base * (0.72 + sp * 1.7); f.sp.scale.set(sc * 1.08, sc * 1.08, 1); f.mat.opacity = life * 0.85 * cfg.emissiveScale;
    }
    for (let i = 0; i < SMOKE_N; i++) {
      const s = smokeSprites[i], p = Math.min(1, tb * 0.44 + s.phase * 0.45);
      s.sp.position.set(originX + Math.cos(s.ang) * (s.drift * p * 4.4) + tb * 1.8, Math.max(0.8, originY + 2.6 + p * 24.0), originZ + Math.sin(s.ang) * (s.drift * p * 4.4));
      const sc = 5.2 + p * 12.5; s.sp.scale.set(sc, sc, 1); s.mat.opacity = Math.min(0.52, tb * 0.72) * (1 - p * 0.38);
    }
    for (let i = 0; i < FOAM_N; i++) {
      const fm = foamSprites[i], t = Math.max(0, tb - 0.04);
      fm.sp.position.set(originX + Math.cos(fm.ang) * fm.spd * t * 1.35, Math.max(0.18, 0.4 + fm.up * t - 4.4 * t * t), originZ + Math.sin(fm.ang) * fm.spd * t * 1.35);
      const sc = 3.8 + t * 5.6; fm.sp.scale.set(sc, sc, 1); fm.mat.opacity = Math.max(0, 1 - t / 2.8) * 0.50;
    }
    for (let i = 0; i < DEBRIS_N; i++) {
      const d = debrisSeeds[i];
      _v.set(originX + d.vx * tb, Math.max(-2.2, originY + 2.5 + d.vy * tb - 5.4 * tb * tb), originZ + d.vz * tb);
      _e.set(d.rx * tb, d.ry * tb, (d.rx + d.ry) * 0.42 * tb); _q.setFromEuler(_e);
      _s.setScalar(tb > 2.9 ? Math.max(0.01, 1 - (tb - 2.9) * 1.4) : 1);
      _m4.compose(_v, _q, _s); debris.setMatrixAt(i, _m4);
    }
    debris.instanceMatrix.needsUpdate = true;
    return { active: true, beat: 2, flash: flashAlpha, fade: u > 0.80 ? (u - 0.80) / 0.20 : 0 };
  }

  function finish() { if (!active || transitioned) return; transitioned = true; cleanup(); opts.onComplete(); }

  function cleanup() {
    wreckSplit.hide();
    if (active && sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubPosY;
      sub.parts.root.rotation.x = savedSubRotX; sub.parts.root.rotation.z = savedSubRotZ;
    }
    active = false; transitioned = false; time = 0; didDetonate = false; flashAlpha = 0;
    root.visible = false; intRoot.visible = false; intWashMat.opacity = 0;
    if (opts.lightPool) opts.lightPool.alarmGlow.intensity = 0;
    opts.onSound('stopAllCutscene', 150);
  }

  function dispose() {
    cleanup(); scene.remove(root); (intRoot.parent || scene).remove(intRoot);
    wreckSplit.dispose();
    intFlames.forEach((f) => f.mat.dispose()); intSteam.forEach((s) => s.mat.dispose()); intSparks.forEach((k) => k.mat.dispose()); intWash.geometry.dispose(); intWashMat.dispose();
    fireSprites.forEach((f) => f.mat.dispose()); smokeSprites.forEach((s) => s.mat.dispose()); foamSprites.forEach((f) => f.mat.dispose());
    debrisGeo.dispose(); debrisMat.dispose(); debris.dispose(); fireballTex.dispose(); sprites.dispose();
  }

  return { start, update, finish, cleanup, isActive: () => active, dispose };
}
