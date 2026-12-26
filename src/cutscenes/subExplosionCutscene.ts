import * as THREE from 'three';
import { acquireCutsceneSprites } from './cutsceneSprites.ts';
import type { LightPool } from '../game/lightPool.ts';

const BEAT_1_END = 1.3;
const TOTAL_DUR = 4.0;
const FIRE_N = 16;
const SMOKE_N = 18;
const FOAM_N = 20;
const DEBRIS_N = 14;

const _v = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

/**
 * Time's Up (0.0s) — 4.0s Submarine Explosion & Sinking Cutscene (PG-13, skippable):
 * - Beat 1 (0.0-1.3s): Real Control Room stays BRIGHTLY LIT with erupting flame/steam bursts,
 *   violent tremor, and escalating hot orange-white flash (never dark/empty!).
 * - Beat 2 (1.3-4.0s): Exterior ocean detonation -> fireball, wispy smoke, debris, foamy eruption,
 *   and broken smoking hull visibly tilting ~32° downward and sinking deep beneath the waves.
 */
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

  // Interior blast FX so Beat 1 stays brightly lit with erupting flames & steam
  const intRoot = new THREE.Group(); intRoot.name = 'sub_explosion_interior_fx'; intRoot.visible = false;
  const intFlames: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; y: number; z: number; ph: number }> = [];
  const intSteam: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; y: number; z: number; ph: number }> = [];
  for (let i = 0; i < 10; i++) {
    const fMat = new THREE.SpriteMaterial({ map: sprites.flame, color: i % 2 === 0 ? 0xffd268 : 0xff7b1c, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const f = new THREE.Sprite(fMat); f.frustumCulled = false; intRoot.add(f);
    intFlames.push({ sp: f, mat: fMat, x: (i % 2 === 0 ? -1.45 : 1.45), y: 1.15 + (i % 3) * 0.65, z: -3.2 + (i % 5) * 0.95, ph: i * 1.3 });
    const sMat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xffe4c4, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
    const s = new THREE.Sprite(sMat); s.frustumCulled = false; intRoot.add(s);
    intSteam.push({ sp: s, mat: sMat, x: (i % 2 === 0 ? -1.2 : 1.2), y: 1.8 + (i % 3) * 0.4, z: -2.8 + (i % 4) * 1.1, ph: i / 10 });
  }
  const intWashMat = new THREE.MeshBasicMaterial({ color: 0xff6b24, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const intWash = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 5.0), intWashMat);
  intWash.position.set(0, 2.2, -2.0); intWash.frustumCulled = false; intRoot.add(intWash);
  (opts.interiorScene || scene).add(intRoot);

  const fireSprites = Array.from({ length: FIRE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.flame, color: i % 3 === 0 ? 0xfff0b0 : 0xff7a1c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / FIRE_N) * Math.PI * 2 + (i % 3) * 0.4, spd: 2.2 + (i % 5) * 1.4, up: 3.4 + (i % 4) * 2.1, base: 4.2 + (i % 4) * 2.0 };
  });
  const smokeSprites = Array.from({ length: SMOKE_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x22262b, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / SMOKE_N) * Math.PI * 2, drift: 1.5 + (i % 5) * 0.85, phase: i / SMOKE_N };
  });
  const foamSprites = Array.from({ length: FOAM_N }, (_, i) => {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xe6f6ff, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    return { sp, mat, ang: (i / FOAM_N) * Math.PI * 2, spd: 2.8 + (i % 6) * 1.25, up: 5.8 + (i % 5) * 2.1 };
  });

  const debrisGeo = new THREE.BoxGeometry(0.95, 0.34, 1.35);
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x1d252e, roughness: 0.78, metalness: 0.55 });
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_N); debris.frustumCulled = false; root.add(debris);
  const debrisSeeds = Array.from({ length: DEBRIS_N }, (_, i) => ({
    vx: Math.cos(i * 2.17) * (4.5 + (i % 4) * 2.0), vy: 8.2 + (i % 5) * 2.2, vz: Math.sin(i * 2.17) * (4.5 + (i % 4) * 2.0),
    rx: (i % 2 === 0 ? 1 : -1) * (2.4 + (i % 3) * 1.2), ry: (i % 3 === 0 ? 1 : -1) * 2.8,
  }));

  let active = false, time = 0, didDetonate = false, flashAlpha = 0;
  let originX = 0, originY = 0, originZ = 0, heading = 0;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubVis = true;

  function start() {
    if (active) return;
    active = true; time = 0; didDetonate = false; flashAlpha = 0;
    const sp = sub.state.position;
    originX = sp.x; originY = Math.max(-0.8, sp.y); originZ = sp.z; heading = sub.state.heading || 0;
    savedSubPosY = sub.parts.root.position.y; savedSubRotX = sub.parts.root.rotation.x; savedSubRotZ = sub.parts.root.rotation.z; savedSubVis = sub.parts.root.visible;
    sub.parts.root.visible = true;
    root.visible = true;
    intRoot.visible = true;
    opts.onSound('fireStart', 0.36); opts.onSound('hullCreak');
  }

  function update(dt: number, interiorCam: THREE.PerspectiveCamera | null): { active: boolean; beat: 1 | 2; flash: number; fade: number } {
    if (!active) return { active: false, beat: 1, flash: 0, fade: 0 };
    time += Math.min(0.05, Math.max(0.001, dt));
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 2, flash: 0, fade: 1 }; }

    if (time < BEAT_1_END) {
      // Beat 1: Keep Control Room brightly lit with erupting flames, steam & violent tremor
      const u = time / BEAT_1_END;
      intRoot.visible = true;
      intWashMat.opacity = 0.22 + u * 0.52 + Math.sin(time * 48) * 0.08;
      for (let i = 0; i < intFlames.length; i++) {
        const f = intFlames[i], sc = (0.95 + u * 1.65) * (0.85 + Math.sin(time * 28 + f.ph) * 0.2);
        f.sp.position.set(f.x * (1 - u * 0.28), f.y + u * 0.35, f.z);
        f.sp.scale.set(sc * 0.72, sc * 1.65, 1);
      }
      for (let i = 0; i < intSteam.length; i++) {
        const s = intSteam[i], p = (time * 1.5 + s.ph) % 1;
        s.sp.position.set(s.x * (1 - p * 0.4), s.y + p * 1.4, s.z);
        const sc = 1.6 + p * 2.8; s.sp.scale.set(sc, sc, 1); s.mat.opacity = (1 - p * 0.4) * 0.42;
      }
      const shake = 0.05 + u * u * 0.26;
      if (interiorCam) {
        interiorCam.position.set(Math.sin(time * 68) * shake * 0.85, 1.62 + Math.cos(time * 61) * shake * 0.7, 1.42 + Math.sin(time * 53) * shake * 0.6);
        interiorCam.lookAt(Math.sin(time * 17) * 0.35, 1.48, -3.2);
        interiorCam.rotation.z = 0.16 + u * 0.2 + Math.sin(time * 43) * shake * 0.35;
      }
      flashAlpha = u > 0.62 ? Math.min(1, (u - 0.62) / 0.35) : 0;
      return { active: true, beat: 1, flash: flashAlpha, fade: 0 };
    }

    // Beat 2: Wide exterior detonation + visible downward ~32° tilt & sink beneath waves
    intRoot.visible = false;
    const tb = time - BEAT_1_END;
    const u = Math.min(1, tb / (TOTAL_DUR - BEAT_1_END));
    if (!didDetonate) { didDetonate = true; opts.onSound('subExplosion'); opts.onSplash?.(originX, originZ, 16.0, 1.65); }
    flashAlpha = Math.max(0, 1 - tb / 0.36) * 0.9;
    const rightX = Math.cos(heading), rightZ = -Math.sin(heading), fwdX = -Math.sin(heading), fwdZ = -Math.cos(heading);
    const camShake = Math.max(0, 1 - tb / 1.0) * 0.6;
    const dist = 36 + u * 18;
    camera.position.set(originX + rightX * dist - fwdX * (10 + u * 6) + Math.sin(time * 47) * camShake, Math.max(5.5, 12.0 + u * 6.0) + Math.cos(time * 41) * camShake * 0.5, originZ + rightZ * dist - fwdZ * (10 + u * 6));
    camera.lookAt(originX, Math.max(-2.0, originY + 2.6 - u * 2.4), originZ);
    camera.fov = 52; camera.updateProjectionMatrix();

    if (opts.lightPool) { opts.lightPool.alarmGlow.color.setHex(0xff8c2a); opts.lightPool.alarmGlow.position.set(originX, Math.max(3.5, originY + 6.0), originZ); opts.lightPool.alarmGlow.intensity = Math.max(0, (1 - u * 1.25) * 18.0); }

    // Visibly tilt bow downward ~32° (-0.56 rad) and sink deep beneath the waves
    const sinkU = THREE.MathUtils.smoothstep(u, 0.08, 1.0);
    sub.parts.root.position.y = originY - sinkU * sinkU * 19.5;
    sub.parts.root.rotation.order = 'YXZ';
    sub.parts.root.rotation.set(-sinkU * 0.56, heading, 0.14 + sinkU * 0.34);

    for (let i = 0; i < FIRE_N; i++) {
      const f = fireSprites[i], life = Math.max(0, 1 - tb / (1.35 + (i % 4) * 0.25)), sp = Math.pow(tb, 0.62);
      f.sp.position.set(originX + Math.cos(f.ang) * f.spd * sp, Math.max(0.4, originY + 2.0 + f.up * sp - tb * tb * 0.4), originZ + Math.sin(f.ang) * f.spd * sp);
      const sc = f.base * (0.65 + sp * 1.65); f.sp.scale.set(sc * 0.72, sc * 1.45, 1); f.mat.opacity = life * 0.88;
    }
    for (let i = 0; i < SMOKE_N; i++) {
      const s = smokeSprites[i], p = Math.min(1, tb * 0.52 + s.phase * 0.45);
      s.sp.position.set(originX + Math.cos(s.ang) * (s.drift * p * 3.8) + tb * 1.4, Math.max(0.8, originY + 2.5 + p * 20.0), originZ + Math.sin(s.ang) * (s.drift * p * 3.8));
      const sc = 4.5 + p * 10.5; s.sp.scale.set(sc, sc, 1); s.mat.opacity = Math.min(0.46, tb * 0.65) * (1 - p * 0.45);
    }
    for (let i = 0; i < FOAM_N; i++) {
      const fm = foamSprites[i], t = Math.max(0, tb - 0.05);
      fm.sp.position.set(originX + Math.cos(fm.ang) * fm.spd * t * 1.35, Math.max(0.15, 0.35 + fm.up * t - 4.8 * t * t), originZ + Math.sin(fm.ang) * fm.spd * t * 1.35);
      const sc = 3.2 + t * 5.0; fm.sp.scale.set(sc, sc, 1); fm.mat.opacity = Math.max(0, 1 - t / 2.2) * 0.46;
    }
    for (let i = 0; i < DEBRIS_N; i++) {
      const d = debrisSeeds[i];
      _v.set(originX + d.vx * tb, Math.max(-2.5, originY + 2.4 + d.vy * tb - 5.2 * tb * tb), originZ + d.vz * tb);
      _e.set(d.rx * tb, d.ry * tb, (d.rx + d.ry) * 0.4 * tb); _q.setFromEuler(_e);
      _s.setScalar(tb > 2.3 ? Math.max(0.01, 1 - (tb - 2.3) * 2) : 1);
      _m4.compose(_v, _q, _s); debris.setMatrixAt(i, _m4);
    }
    debris.instanceMatrix.needsUpdate = true;
    return { active: true, beat: 2, flash: flashAlpha, fade: u > 0.78 ? (u - 0.78) / 0.22 : 0 };
  }

  function finish() { if (!active) return; cleanup(); opts.onComplete(); }

  function cleanup() {
    if (active && sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubPosY;
      sub.parts.root.rotation.x = savedSubRotX; sub.parts.root.rotation.z = savedSubRotZ;
    }
    active = false; time = 0; didDetonate = false; flashAlpha = 0;
    root.visible = false; intRoot.visible = false; intWashMat.opacity = 0;
    if (opts.lightPool) opts.lightPool.alarmGlow.intensity = 0;
    opts.onSound('stopAllCutscene', 150);
  }

  function dispose() {
    cleanup(); scene.remove(root); (intRoot.parent || scene).remove(intRoot);
    intFlames.forEach((f) => f.mat.dispose()); intSteam.forEach((s) => s.mat.dispose()); intWash.geometry.dispose(); intWashMat.dispose();
    fireSprites.forEach((f) => f.mat.dispose()); smokeSprites.forEach((s) => s.mat.dispose()); foamSprites.forEach((f) => f.mat.dispose());
    debrisGeo.dispose(); debrisMat.dispose(); debris.dispose(); sprites.dispose();
  }

  return { start, update, finish, cleanup, isActive: () => active, dispose };
}
