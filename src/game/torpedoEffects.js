import * as THREE from 'three';
import { createExplosionMeshes } from './explosionFx.js';

/**
 * Quality-scaled pooled particle VFX for torpedo launches, cavitation wakes,
 * ballistic spray plumes, and dark oily explosion/burning-ship smoke.
 * Delegates 3D blast meshes and flying hull debris to explosionFx.js.
 */
export function createTorpedoEffects(scene, particleTex, initialQuality = 'high') {
  let highQuality = initialQuality !== 'low';
  const blastMeshes = createExplosionMeshes(scene);

  function createPool(maxCount, color, size, opacity) {
    const pos = new Float32Array(maxCount * 3);
    const vel = new Float32Array(maxCount * 3);
    const life = new Float32Array(maxCount);
    for (let i = 0; i < maxCount; i++) pos[i * 3 + 1] = -9999;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: particleTex, color, size, transparent: true, opacity, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    return { max: maxCount, limit: maxCount, cursor: 0, pos, vel, life, geo, mat, points };
  }

  const wake = createPool(900, 0xf6fdff, 0.95, 0.68);
  const plume = createPool(420, 0xeef5f8, 2.8, 0.55);
  const smoke = createPool(260, 0x3b444d, 8.2, 0.56);

  function emit(pool, x, y, z, vx, vy, vz, lifeSec) {
    const idx = pool.cursor * 3;
    pool.pos[idx] = x; pool.pos[idx + 1] = y; pool.pos[idx + 2] = z;
    pool.vel[idx] = vx; pool.vel[idx + 1] = vy; pool.vel[idx + 2] = vz;
    pool.life[pool.cursor] = lifeSec;
    pool.cursor = (pool.cursor + 1) % pool.limit;
  }

  function applyLimits() {
    wake.limit = highQuality ? wake.max : 180;
    plume.limit = highQuality ? plume.max : 90;
    smoke.limit = highQuality ? smoke.max : 70;
    wake.cursor %= wake.limit;
    plume.cursor %= plume.limit;
    smoke.cursor %= smoke.limit;
    wake.geo.setDrawRange(0, wake.limit);
    plume.geo.setDrawRange(0, plume.limit);
    smoke.geo.setDrawRange(0, smoke.limit);
    wake.mat.size = highQuality ? 1.05 : 1.25;
    plume.mat.size = highQuality ? 2.8 : 2.2;
    smoke.mat.size = highQuality ? 8.5 : 6.4;
  }
  applyLimits();

  function setQuality(quality) {
    highQuality = quality !== 'low';
    applyLimits();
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

  let smokeEmitCarry = 0;
  function emitShipSmoke(x, y, z, dt) {
    smokeEmitCarry += dt * (highQuality ? 20 : 8);
    while (smokeEmitCarry >= 1) {
      smokeEmitCarry -= 1;
      emit(
        smoke,
        x + (Math.random() - 0.5) * 5.0, y, z + (Math.random() - 0.5) * 5.0,
        (Math.random() - 0.5) * 2.4 + 1.2, 4.5 + Math.random() * 4.5, (Math.random() - 0.5) * 2.4,
        3.2 + Math.random() * 2.0
      );
    }
  }

  function spawnExplosion(pos, isShipHit = false) {
    const mult = isShipHit ? 1.0 : 0.82;
    const sprayCount = Math.round((highQuality ? 72 : 28) * mult);
    for (let i = 0; i < sprayCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * (highQuality ? 7.5 : 5.0) * mult;
      emit(
        plume,
        pos.x + Math.cos(ang) * 2.2, Math.max(-0.5, pos.y), pos.z + Math.sin(ang) * 2.2,
        Math.cos(ang) * rad,
        ((highQuality ? 10 : 7) + Math.random() * (highQuality ? 13 : 9)) * mult,
        Math.sin(ang) * rad,
        (highQuality ? 2.2 : 1.4) + Math.random() * 0.9
      );
    }

    const smokeCount = Math.round((highQuality ? 28 : 10) * mult);
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      emit(
        smoke,
        pos.x + Math.cos(ang) * 3.5, Math.max(1.2, pos.y + 3.0), pos.z + Math.sin(ang) * 3.5,
        Math.cos(ang) * (2 + Math.random() * 5), 6 + Math.random() * 10, Math.sin(ang) * (2 + Math.random() * 5),
        (highQuality ? 3.8 : 2.1) + Math.random() * 1.6
      );
    }

    blastMeshes.spawn(pos, isShipHit, highQuality, mult);
  }

  function update(dt) {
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

    for (let i = 0; i < plume.limit; i++) {
      if (plume.life[i] <= 0) continue;
      plume.life[i] -= dt;
      const idx = i * 3;
      if (plume.life[i] <= 0 || plume.pos[idx + 1] < -4) { plume.life[i] = 0; plume.pos[idx + 1] = -9999; }
      else {
        plume.pos[idx] += plume.vel[idx] * dt;
        plume.pos[idx + 1] += plume.vel[idx + 1] * dt;
        plume.pos[idx + 2] += plume.vel[idx + 2] * dt;
        plume.vel[idx + 1] -= 21.0 * dt;
      }
    }
    plume.geo.attributes.position.needsUpdate = true;

    for (let i = 0; i < smoke.limit; i++) {
      if (smoke.life[i] <= 0) continue;
      smoke.life[i] -= dt;
      const idx = i * 3;
      if (smoke.life[i] <= 0) { smoke.life[i] = 0; smoke.pos[idx + 1] = -9999; }
      else {
        smoke.pos[idx] += smoke.vel[idx] * dt;
        smoke.pos[idx + 1] += smoke.vel[idx + 1] * dt;
        smoke.pos[idx + 2] += smoke.vel[idx + 2] * dt;
        smoke.vel[idx] *= 0.97; smoke.vel[idx + 1] *= 0.985; smoke.vel[idx + 2] *= 0.97;
      }
    }
    smoke.geo.attributes.position.needsUpdate = true;

    blastMeshes.update(dt, highQuality);
  }

  function reset() {
    smokeEmitCarry = 0;
    for (const p of [wake, plume, smoke]) {
      p.life.fill(0);
      p.cursor = 0;
      for (let i = 0; i < p.max; i++) p.pos[i * 3 + 1] = -9999;
      p.geo.attributes.position.needsUpdate = true;
    }
    blastMeshes.reset();
  }

  function dispose() {
    for (const p of [wake, plume, smoke]) {
      scene.remove(p.points);
      p.geo.dispose();
      p.mat.dispose();
    }
    blastMeshes.dispose();
  }

  return { setQuality, spawnLaunchSlug, emitWake, emitShipSmoke, spawnExplosion, update, reset, dispose };
}
