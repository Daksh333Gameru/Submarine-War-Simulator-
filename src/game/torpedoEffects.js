import * as THREE from 'three';
import { getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { createBlastFx } from '../fx/blastFx.ts';
import { syncVfxTier } from '../fx/vfxQuality.ts';

const _defaultCamQ = new THREE.Quaternion();

/**
 * Quality-scaled pooled particle VFX for torpedo launches, cavitation wakes,
 * and 4-layer heavy impacts delegated to blastFx.ts (2x2 cloud sheet + shrapnel + geyser).
 */
export function createTorpedoEffects(scene, particleTex, initialQuality = 'low', _smokeTex = null) {
  let quality = initialQuality;
  let highQuality = quality !== 'low';
  let budget = getGraphicsPreset(quality).particleBudget;
  let elapsed = 0;
  let camQuatRef = _defaultCamQ;
  const blastFx = createBlastFx(scene);
  syncVfxTier(quality);

  function createPool(maxCount, color, size, opacity, tex = particleTex) {
    const pos = new Float32Array(maxCount * 3);
    const vel = new Float32Array(maxCount * 3);
    const life = new Float32Array(maxCount);
    for (let i = 0; i < maxCount; i++) pos[i * 3 + 1] = -9999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: tex, color, size, transparent: true, opacity, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    return { max: maxCount, limit: maxCount, cursor: 0, pos, vel, life, geo, mat, points };
  }

  const wake = createPool(900, 0xf6fdff, 0.95, 0.68, particleTex);

  function emit(pool, x, y, z, vx, vy, vz, lifeSec) {
    const idx = pool.cursor * 3;
    pool.pos[idx] = x; pool.pos[idx + 1] = y; pool.pos[idx + 2] = z;
    pool.vel[idx] = vx; pool.vel[idx + 1] = vy; pool.vel[idx + 2] = vz;
    pool.life[pool.cursor] = lifeSec;
    pool.cursor = (pool.cursor + 1) % pool.limit;
  }

  function applyLimits() {
    wake.limit = Math.max(20, Math.round(wake.max * budget));
    wake.cursor %= wake.limit;
    wake.geo.setDrawRange(0, wake.limit);
    const isUltra = quality === 'ultra';
    wake.mat.size = isUltra ? 1.1 : highQuality ? 1.0 : 1.15;
  }
  applyLimits();

  function setQuality(nextQuality) {
    quality = nextQuality;
    highQuality = quality !== 'low';
    budget = getGraphicsPreset(quality).particleBudget;
    syncVfxTier(quality);
    applyLimits();
  }

  function setCameraQuat(q) {
    if (q) camQuatRef = q;
  }

  function spawnLaunchSlug(pos, dir, intense = true) {
    const count = intense ? (highQuality ? 56 : 16) : (highQuality ? 16 : 5);
    for (let i = 0; i < count; i++) {
      const push = (intense ? 4.2 : 1.8) + Math.random() * (intense ? 7.5 : 2.2);
      emit(
        wake,
        pos.x + (Math.random() - 0.5) * 0.65,
        Math.min(-0.15, pos.y + (Math.random() - 0.5) * 0.65),
        pos.z + (Math.random() - 0.5) * 0.65,
        dir.x * push + (Math.random() - 0.5) * 2.4,
        1.0 + Math.random() * 1.9,
        dir.z * push + (Math.random() - 0.5) * 2.4,
        (intense ? 2.2 : 1.1) + Math.random() * 1.4
      );
    }
  }

  function emitWake(pos, ignited) {
    const count = ignited ? (highQuality ? 5 : 1) : (highQuality ? 2 : 1);
    const jitter = ignited ? 0.35 : 0.18;
    for (let i = 0; i < count; i++) {
      emit(
        wake,
        pos.x + (Math.random() - 0.5) * jitter,
        Math.min(-0.12, pos.y + (Math.random() - 0.5) * jitter),
        pos.z + (Math.random() - 0.5) * jitter,
        (Math.random() - 0.5) * 0.75,
        (ignited ? 0.55 : 0.32) + Math.random() * 0.45,
        (Math.random() - 0.5) * 0.75,
        (highQuality ? 4.2 : 1.7) + Math.random() * 1.4
      );
    }
  }

  function emitShipSmoke(x, y, z, dt) {
    blastFx.emitRuinSmoke(x, y, z, dt);
  }

  function spawnExplosion(pos, isShipHit = false, kind = 'auto') {
    if (kind === 'sub') blastFx.spawnSubHitExterior(pos);
    else if (kind === 'torpedo' || (!isShipHit && pos.y < 1.0)) blastFx.spawnTorpedoHit(pos);
    else if (isShipHit) {
      blastFx.spawnMissileHit(pos, 3.55);
      blastFx.spawnTorpedoHit(pos);
    } else {
      blastFx.spawnSubHitExterior(pos);
    }
  }

  function update(dt) {
    elapsed += dt;
    for (let i = 0; i < wake.limit; i++) {
      if (wake.life[i] <= 0) continue;
      wake.life[i] -= dt;
      const idx = i * 3;
      if (wake.life[i] <= 0) { wake.life[i] = 0; wake.pos[idx + 1] = -9999; }
      else {
        wake.pos[idx] += wake.vel[idx] * dt;
        wake.pos[idx + 1] = Math.min(-0.08, wake.pos[idx + 1] + wake.vel[idx + 1] * dt);
        wake.pos[idx + 2] += wake.vel[idx + 2] * dt;
        wake.vel[idx] *= 0.94; wake.vel[idx + 2] *= 0.94;
      }
    }
    wake.geo.attributes.position.needsUpdate = true;
    blastFx.update(dt, elapsed, camQuatRef);
  }

  function reset() {
    wake.life.fill(0);
    wake.cursor = 0;
    for (let i = 0; i < wake.max; i++) wake.pos[i * 3 + 1] = -9999;
    wake.geo.attributes.position.needsUpdate = true;
    blastFx.reset();
  }

  function dispose() {
    scene.remove(wake.points);
    wake.geo.dispose();
    wake.mat.dispose();
    blastFx.dispose();
  }

  return { setQuality, setCameraQuat, spawnLaunchSlug, emitWake, emitShipSmoke, spawnExplosion, update, reset, dispose };
}
