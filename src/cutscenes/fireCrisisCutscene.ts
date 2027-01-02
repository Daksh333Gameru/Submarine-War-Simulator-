import * as THREE from 'three';
import { acquireCutsceneSprites } from './cutsceneSprites.ts';
import { getVfxTierConfig } from '../fx/vfxQuality.ts';

const FLAME_COUNT = 18;
const SMOKE_COUNT = 16;
const SPARK_COUNT = 24;

// Strictly anchored on Control Room side consoles & lower pipes (ZERO ceiling/periscope clipping)
const FLAME_ANCHORS: ReadonlyArray<[number, number, number]> = [
  [-1.62, 1.04, -4.75], [1.56, 1.04, -4.75], [-2.22, 1.08, -2.05], [-2.22, 1.08, -0.75],
  [2.22, 1.04, -1.95], [2.22, 1.04, -0.80], [-2.28, 1.62, -3.15], [2.28, 1.62, -2.65],
];

/**
 * Live 0%-hull Emergency Fire-Spread Crisis inside the REAL Submarine Control Room.
 * Uses pre-allocated soft feathered puff/smoke/spark sprites respecting vfxQuality budgets
 * (zero pointed almond stickers, zero runtime scene.add/remove(light), zero per-frame allocs).
 */
export function createFireCrisisCutscene(
  interiorScene: THREE.Scene,
  onSound: (kind: string, arg?: any) => void
) {
  const sprites = acquireCutsceneSprites();
  const root = new THREE.Group();
  root.name = 'fire_crisis_fx';
  root.visible = false;

  const flames: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; anchor: number; phase: number; baseScale: number }> = [];
  const smokes: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; anchor: number; phase: number; side: number }> = [];
  const sparks: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; life: number; vx: number; vy: number; vz: number; origin: number }> = [];

  for (let i = 0; i < FLAME_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: sprites.foam, color: i % 3 === 0 ? 0xffd07a : 0xff7722, transparent: true, opacity: 0.62,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sp = new THREE.Sprite(mat);
    const a = FLAME_ANCHORS[i % FLAME_ANCHORS.length];
    sp.position.set(a[0], a[1], a[2]);
    sp.frustumCulled = false;
    root.add(sp);
    flames.push({ sp, mat, anchor: i % FLAME_ANCHORS.length, phase: i * 1.73, baseScale: 0.42 + (i % 4) * 0.14 });
  }

  for (let i = 0; i < SMOKE_COUNT; i++) {
    const isSteam = i % 3 === 0;
    const mat = new THREE.SpriteMaterial({
      map: isSteam ? sprites.foam : sprites.smoke, color: isSteam ? 0xdbeafe : 0x202226, transparent: true, opacity: 0.34,
      depthWrite: false, fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.frustumCulled = false;
    root.add(sp);
    const a = FLAME_ANCHORS[i % FLAME_ANCHORS.length];
    smokes.push({ sp, mat, anchor: i % FLAME_ANCHORS.length, phase: i / SMOKE_COUNT, side: a[0] < 0 ? 1 : -1 });
  }

  for (let i = 0; i < SPARK_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: sprites.spark, color: 0xffe49e, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.11, 0.11, 1);
    sp.frustumCulled = false;
    root.add(sp);
    sparks.push({ sp, mat, life: -1, vx: 0, vy: 0, vz: 0, origin: i % FLAME_ANCHORS.length });
  }

  // Subtle crimson emergency wash plane (emissive additive, zero extra Light nodes)
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xff3b1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.6), glowMat);
  glowPlane.position.set(0, 2.1, -2.2);
  glowPlane.frustumCulled = false;
  root.add(glowPlane);

  interiorScene.add(root);

  let active = false, time = 0, nextSparkAt = 0.2, nextCreakAt = 0.9, lastTickSec = 6;
  const savedLights: Array<{ l: THREE.Light; color: number; intensity: number }> = [];
  let cachedLights: THREE.Light[] = [];

  function snapshotLights() {
    savedLights.length = 0;
    cachedLights = [];
    interiorScene.traverse((o: any) => {
      if (o.isPointLight || o.isHemisphereLight || o.isSpotLight) {
        cachedLights.push(o);
        savedLights.push({ l: o, color: o.color.getHex(), intensity: o.intensity });
      }
    });
  }

  function restoreLights() {
    for (let i = 0; i < savedLights.length; i++) {
      const s = savedLights[i];
      s.l.color.setHex(s.color);
      s.l.intensity = s.intensity;
    }
    savedLights.length = 0;
    cachedLights.length = 0;
  }

  function burstSparks(idxBase: number) {
    const a = FLAME_ANCHORS[idxBase % FLAME_ANCHORS.length];
    const dirX = a[0] > 0 ? -1 : 1;
    for (let k = 0; k < 6; k++) {
      const s = sparks[(idxBase * 6 + k) % SPARK_COUNT];
      s.sp.position.set(a[0] * 0.92, a[1], a[2]);
      s.vx = dirX * (0.9 + Math.random() * 2.1);
      s.vy = Math.random() * 1.4 - 0.35;
      s.vz = (Math.random() - 0.5) * 1.8;
      s.life = 0.38 + Math.random() * 0.32;
      s.mat.opacity = 1;
    }
    onSound('sparkZap');
  }

  function start() {
    if (active) return;
    active = true; time = 0; nextSparkAt = 0.18; nextCreakAt = 0.65; lastTickSec = 6;
    snapshotLights();
    root.visible = true;
    onSound('fireStart', 0.28);
    onSound('klaxon');
    onSound('voice', { speaker: 'Sonar', text: 'Hull failing — abandon submarine or surrender!', dur: 3.0 });
    burstSparks(4);
  }

  function update(dt: number, elapsed: number, secLeft: number, camera: THREE.PerspectiveCamera | null, subState: any) {
    if (!active) return;
    time += dt;
    const cfg = getVfxTierConfig();
    const spread = Math.min(1, 0.32 + time * 0.16);
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * (secLeft < 2 ? 11.5 : 6.8));

    const tickSec = Math.ceil(secLeft);
    if (tickSec < lastTickSec && tickSec >= 1 && tickSec <= 5) {
      lastTickSec = tickSec;
      onSound('countdownTick', tickSec <= 2);
    }

    if (time >= nextSparkAt) {
      nextSparkAt = time + 0.62 + Math.random() * 0.65;
      burstSparks(Math.floor(Math.random() * FLAME_ANCHORS.length));
    }
    if (time >= nextCreakAt) {
      nextCreakAt = time + 1.5 + Math.random() * 0.9;
      onSound('hullCreak');
    }

    for (let i = 0; i < cachedLights.length; i++) {
      const l = cachedLights[i];
      const base = savedLights[i]?.intensity ?? 1;
      if ((l as any).isHemisphereLight) {
        l.color.setHex(0xff3b28);
        l.intensity = Math.max(0.18, base * (0.55 + pulse * 0.45));
      } else {
        l.color.setHex(i % 2 === 0 ? 0xff2f1f : 0xff7b28);
        l.intensity = base * (0.48 + pulse * 0.52 + Math.sin(elapsed * 21 + i) * 0.08);
      }
    }
    glowMat.opacity = 0.05 + pulse * 0.08;

    const maxFlames = Math.max(4, Math.round(flames.length * cfg.poolRatio * spread));
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i], visible = i < maxFlames;
      f.sp.visible = visible; if (!visible) continue;
      const a = FLAME_ANCHORS[f.anchor], p = (elapsed * 1.4 + f.phase) % 1;
      const flick = 0.78 + Math.sin(elapsed * (14 + (i % 4) * 2.2) + f.phase) * 0.22;
      f.mat.color.setHex(p < 0.28 ? 0xffd27a : p < 0.65 ? 0xff7b22 : 0xb83610);
      f.sp.position.set(a[0] + Math.sin(elapsed * 6 + f.phase) * 0.06, a[1] + 0.06 + p * 0.46, a[2] + Math.cos(elapsed * 7 + f.phase) * 0.06);
      const sz = f.baseScale * (0.65 + p * 0.85) * flick;
      f.sp.scale.set(sz, sz, 1);
      f.mat.opacity = Math.sin(p * Math.PI) * 0.52 * cfg.emissiveScale;
    }

    const maxSmokes = Math.max(4, Math.round(smokes.length * cfg.poolRatio));
    for (let i = 0; i < smokes.length; i++) {
      const sm = smokes[i], vis = i < maxSmokes;
      sm.sp.visible = vis; if (!vis) continue;
      const isSteam = i % 3 === 0, p = (elapsed * (isSteam ? 0.92 : 0.36) + sm.phase) % 1;
      const a = FLAME_ANCHORS[sm.anchor];
      sm.sp.position.set(a[0] + (isSteam ? sm.side * p * 1.35 : Math.sin(elapsed * 1.2 + i) * 0.24), a[1] + 0.14 + p * (isSteam ? 0.55 : 1.25), a[2] + Math.cos(i * 2.3) * 0.18);
      const sc = (isSteam ? 0.45 : 0.80) + p * (isSteam ? 0.95 : 1.15);
      sm.sp.scale.set(sc, sc, 1);
      sm.mat.opacity = Math.sin(p * Math.PI) * (isSteam ? 0.24 : 0.34) * spread;
    }

    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      if (s.life <= 0) { s.sp.visible = false; continue; }
      s.sp.visible = true;
      s.life -= dt;
      s.vy -= 5.8 * dt;
      s.sp.position.x += s.vx * dt;
      s.sp.position.y += s.vy * dt;
      s.sp.position.z += s.vz * dt;
      s.mat.opacity = Math.max(0, Math.min(1, s.life * 2.6));
      const sc = 0.09 + s.life * 0.18;
      s.sp.scale.set(sc, sc, 1);
    }

    // Crippled list & subtle intense camera tremor inside Control Room
    if (subState) {
      subState.roll = Math.sin(elapsed * 4.8) * 0.075 + 0.13 + (1 - Math.min(1, secLeft / 5)) * 0.05;
      subState.pitch = -0.06 - (1 - Math.min(1, secLeft / 5)) * 0.08;
    }
    if (camera) {
      const amp = (secLeft < 2 ? 0.058 : 0.032) + Math.sin(elapsed * 32) * 0.008;
      camera.position.set(
        Math.sin(elapsed * 41) * amp,
        1.64 + Math.cos(elapsed * 37) * amp * 0.7,
        1.48 + Math.sin(elapsed * 29) * amp * 0.5
      );
      camera.lookAt(Math.sin(elapsed * 2.1) * 0.18, 1.48, -3.1);
      camera.rotation.z = (subState?.roll ?? 0.14) * 0.62 + Math.sin(elapsed * 19) * 0.015;
    }
  }

  function stop() {
    if (!active) return;
    active = false;
    root.visible = false;
    restoreLights();
    onSound('fireStop', 150);
  }

  function dispose() {
    stop();
    interiorScene.remove(root);
    flames.forEach((f) => f.mat.dispose());
    smokes.forEach((s) => s.mat.dispose());
    sparks.forEach((s) => s.mat.dispose());
    glowPlane.geometry.dispose();
    glowMat.dispose();
    sprites.dispose();
  }

  return { start, update, stop, isActive: () => active, dispose };
}
