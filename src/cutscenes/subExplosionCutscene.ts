import * as THREE from 'three';
import { acquireCutsceneSprites } from './cutsceneSprites.ts';
import type { LightPool } from '../game/lightPool.ts';

const BEAT_1_END = 1.3;
const TOTAL_DUR = 4.0;
const FIRE_N = 18;
const SMOKE_N = 22;
const FOAM_N = 24;
const DEBRIS_N = 14;

const _v = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

/**
 * Time's Up (0.0s) — 4.0s Submarine Explosion & Crew Lost Cutscene (PG-13, skippable):
 * - Beat 1 (0.0-1.3s): Escalating tremor inside real Control Room + flame jets + blinding flash.
 * - Beat 2 (1.3-4.0s): Wide exterior ocean detonation with feathered fireball, smoke column,
 *   tumbling debris, and foamy water eruption as the smoking sub tilts and sinks beneath the waves.
 */
export function createSubExplosionCutscene(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  sub: any,
  opts: {
    lightPool?: LightPool;
    onSound: (kind: string, arg?: any) => void;
    onSplash?: (x: number, z: number, r: number, s: number) => void;
    onComplete: () => void;
  }
) {
  const sprites = acquireCutsceneSprites();
  const root = new THREE.Group();
  root.name = 'sub_explosion_fx';
  root.visible = false;

  const fireSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; ang: number; spd: number; up: number; base: number }> = [];
  const smokeSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; ang: number; drift: number; phase: number }> = [];
  const foamSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; ang: number; spd: number; up: number }> = [];

  for (let i = 0; i < FIRE_N; i++) {
    const mat = new THREE.SpriteMaterial({ map: sprites.flame, color: i % 3 === 0 ? 0xfff0b0 : 0xff7a1c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    fireSprites.push({ sp, mat, ang: (i / FIRE_N) * Math.PI * 2 + (i % 3) * 0.4, spd: 2.5 + (i % 5) * 1.6, up: 3.5 + (i % 4) * 2.2, base: 4.5 + (i % 4) * 2.1 });
  }
  for (let i = 0; i < SMOKE_N; i++) {
    const mat = new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x22262b, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    smokeSprites.push({ sp, mat, ang: (i / SMOKE_N) * Math.PI * 2, drift: 1.5 + (i % 5) * 0.9, phase: i / SMOKE_N });
  }
  for (let i = 0; i < FOAM_N; i++) {
    const mat = new THREE.SpriteMaterial({ map: sprites.foam, color: 0xe6f6ff, transparent: true, opacity: 0, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.frustumCulled = false; root.add(sp);
    foamSprites.push({ sp, mat, ang: (i / FOAM_N) * Math.PI * 2, spd: 3.2 + (i % 6) * 1.35, up: 6.5 + (i % 5) * 2.4 });
  }

  const debrisGeo = new THREE.BoxGeometry(0.95, 0.34, 1.35);
  const debrisMat = new THREE.MeshStandardMaterial({ color: 0x1d252e, roughness: 0.78, metalness: 0.55 });
  const debris = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_N);
  debris.frustumCulled = false;
  root.add(debris);
  const debrisSeeds = Array.from({ length: DEBRIS_N }, (_, i) => ({
    vx: Math.cos(i * 2.17) * (4.5 + (i % 4) * 2.1),
    vy: 8.5 + (i % 5) * 2.3,
    vz: Math.sin(i * 2.17) * (4.5 + (i % 4) * 2.1),
    rx: (i % 2 === 0 ? 1 : -1) * (2.5 + (i % 3) * 1.2),
    ry: (i % 3 === 0 ? 1 : -1) * 2.8,
  }));

  scene.add(root);

  let active = false, time = 0, didDetonate = false, flashAlpha = 0;
  let originX = 0, originY = 0, originZ = 0, heading = 0;
  let savedSubPosY = 0, savedSubRotX = 0, savedSubRotZ = 0, savedSubVis = true;

  function start() {
    if (active) return;
    active = true; time = 0; didDetonate = false; flashAlpha = 0;
    const sp = sub.state.position;
    originX = sp.x; originY = Math.max(-2.5, sp.y); originZ = sp.z;
    heading = sub.state.heading || 0;
    savedSubPosY = sub.parts.root.position.y;
    savedSubRotX = sub.parts.root.rotation.x;
    savedSubRotZ = sub.parts.root.rotation.z;
    savedSubVis = sub.parts.root.visible;
    sub.parts.root.visible = true;
    root.visible = true;
    opts.onSound('fireStart', 0.36);
    opts.onSound('hullCreak');
  }

  function update(dt: number, interiorCam: THREE.PerspectiveCamera | null): { active: boolean; beat: 1 | 2; flash: number; fade: number } {
    if (!active) return { active: false, beat: 1, flash: 0, fade: 0 };
    time += Math.min(0.05, Math.max(0.001, dt));
    if (time >= TOTAL_DUR) { finish(); return { active: false, beat: 2, flash: 0, fade: 1 }; }

    if (time < BEAT_1_END) {
      // Beat 1: Escalating tremor inside burning Control Room -> blinding hot shockwave flash
      const u = time / BEAT_1_END;
      const shake = 0.04 + u * u * 0.24;
      if (interiorCam) {
        interiorCam.position.set(
          (Math.sin(time * 68) * shake) * 0.85,
          1.62 + Math.cos(time * 61) * shake * 0.7,
          1.42 + Math.sin(time * 53) * shake * 0.6
        );
        interiorCam.lookAt(Math.sin(time * 17) * 0.35, 1.48, -3.2);
        interiorCam.rotation.z = 0.16 + u * 0.2 + Math.sin(time * 43) * shake * 0.35;
      }
      flashAlpha = u > 0.7 ? Math.min(1, (u - 0.7) / 0.28) : 0;
      return { active: true, beat: 1, flash: flashAlpha, fade: 0 };
    }

    // Beat 2: Exterior ocean detonation & sinking
    const tb = time - BEAT_1_END;
    const u = Math.min(1, tb / (TOTAL_DUR - BEAT_1_END));
    if (!didDetonate) {
      didDetonate = true;
      opts.onSound('subExplosion');
      opts.onSplash?.(originX, originZ, 16.0, 1.65);
    }

    flashAlpha = Math.max(0, 1 - tb / 0.38) * 0.92;
    const rightX = Math.cos(heading), rightZ = -Math.sin(heading);
    const fwdX = -Math.sin(heading), fwdZ = -Math.cos(heading);

    // Wide cinematic exterior framing with decaying blast shake
    const camShake = Math.max(0, 1 - tb / 1.1) * 0.65;
    const dist = 34 + u * 18;
    camera.position.set(
      originX + rightX * dist - fwdX * (12 + u * 6) + Math.sin(time * 47) * camShake,
      Math.max(4.5, 11.5 + u * 6.5) + Math.cos(time * 41) * camShake * 0.6,
      originZ + rightZ * dist - fwdZ * (12 + u * 6)
    );
    camera.lookAt(originX, Math.max(-1.0, originY + 3.2 - u * 1.4), originZ);
    camera.fov = 52;
    camera.updateProjectionMatrix();

    // Animate existing pooled light (no scene.add/remove)
    if (opts.lightPool) {
      opts.lightPool.alarmGlow.color.setHex(0xff8c2a);
      opts.lightPool.alarmGlow.position.set(originX, Math.max(3.5, originY + 6.0), originZ);
      opts.lightPool.alarmGlow.intensity = Math.max(0, (1 - u * 1.25) * 18.0);
    }

    // Broken smoking sub tilts downward & slowly sinks beneath the waves
    sub.parts.root.position.y = Math.max(-14, originY - u * u * 11.5);
    sub.parts.root.rotation.order = 'YXZ';
    sub.parts.root.rotation.set(-u * 0.48, heading, 0.16 + u * 0.32);

    // Expanding soft feathered fireball core
    for (let i = 0; i < FIRE_N; i++) {
      const f = fireSprites[i];
      const life = Math.max(0, 1 - tb / (1.35 + (i % 4) * 0.25));
      const spread = Math.pow(tb, 0.62);
      f.sp.position.set(
        originX + Math.cos(f.ang) * f.spd * spread,
        Math.max(0.4, originY + 2.2 + f.up * spread * 1.15 - tb * tb * 0.4),
        originZ + Math.sin(f.ang) * f.spd * spread
      );
      const sc = f.base * (0.65 + spread * 1.85);
      f.sp.scale.set(sc, sc, 1);
      f.mat.opacity = life * 0.92;
    }

    // Billowing dark smoke column
    for (let i = 0; i < SMOKE_N; i++) {
      const s = smokeSprites[i];
      const p = Math.min(1, tb * 0.55 + s.phase * 0.45);
      s.sp.position.set(
        originX + Math.cos(s.ang) * (s.drift * p * 3.8) + tb * 1.4,
        Math.max(0.8, originY + 2.5 + p * 22.0),
        originZ + Math.sin(s.ang) * (s.drift * p * 3.8)
      );
      const sc = 4.5 + p * 11.5;
      s.sp.scale.set(sc, sc, 1);
      s.mat.opacity = Math.min(0.68, tb * 0.85) * (1 - p * 0.42);
    }

    // Huge feathered foamy water eruption
    for (let i = 0; i < FOAM_N; i++) {
      const fm = foamSprites[i];
      const t = Math.max(0, tb - 0.06);
      const y = Math.max(0.1, 0.4 + fm.up * t - 4.8 * t * t);
      fm.sp.position.set(
        originX + Math.cos(fm.ang) * fm.spd * t * 1.35,
        y,
        originZ + Math.sin(fm.ang) * fm.spd * t * 1.35
      );
      const sc = 3.2 + t * 5.2;
      fm.sp.scale.set(sc, sc, 1);
      fm.mat.opacity = Math.max(0, 1 - t / 2.2) * 0.72;
    }

    // Tumbling steel hull debris
    for (let i = 0; i < DEBRIS_N; i++) {
      const d = debrisSeeds[i];
      _v.set(originX + d.vx * tb, Math.max(-2.5, originY + 2.4 + d.vy * tb - 5.2 * tb * tb), originZ + d.vz * tb);
      _e.set(d.rx * tb, d.ry * tb, (d.rx + d.ry) * 0.4 * tb);
      _q.setFromEuler(_e);
      _s.setScalar(tb > 2.3 ? Math.max(0.01, 1 - (tb - 2.3) * 2) : 1);
      _m4.compose(_v, _q, _s);
      debris.setMatrixAt(i, _m4);
    }
    debris.instanceMatrix.needsUpdate = true;

    const fade = u > 0.78 ? (u - 0.78) / 0.22 : 0;
    return { active: true, beat: 2, flash: flashAlpha, fade };
  }

  function finish() {
    if (!active) return;
    cleanup();
    opts.onComplete();
  }

  function cleanup() {
    if (active && sub?.parts?.root) {
      sub.parts.root.visible = savedSubVis;
      sub.parts.root.position.y = savedSubPosY;
      sub.parts.root.rotation.x = savedSubRotX;
      sub.parts.root.rotation.z = savedSubRotZ;
    }
    active = false; time = 0; didDetonate = false; flashAlpha = 0;
    root.visible = false;
    if (opts.lightPool) opts.lightPool.alarmGlow.intensity = 0;
    opts.onSound('stopAllCutscene', 150);
  }

  function dispose() {
    cleanup();
    scene.remove(root);
    fireSprites.forEach((f) => f.mat.dispose());
    smokeSprites.forEach((s) => s.mat.dispose());
    foamSprites.forEach((f) => f.mat.dispose());
    debrisGeo.dispose(); debrisMat.dispose(); debris.dispose();
    sprites.dispose();
  }

  return { start, update, finish, cleanup, isActive: () => active, dispose };
}
