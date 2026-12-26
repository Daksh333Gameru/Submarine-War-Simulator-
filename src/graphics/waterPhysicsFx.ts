import * as THREE from 'three';
import { getWaveHeight } from './oceanMath.ts';
import type { QualityTier } from './graphicsPresets.ts';

function buildFoamRingTex(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  const cx = S * 0.5, cy = S * 0.5;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const wob = Math.sin(a * 7) * 3.5 + Math.cos(a * 11) * 2.5;
    const rad = 44 + wob;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
    const r = 6 + (i % 4) * 2.4;
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    g.addColorStop(0, 'rgba(242,250,255,0.85)');
    g.addColorStop(0.55, 'rgba(215,240,255,0.38)');
    g.addColorStop(1, 'rgba(195,230,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MAX_SPRAY = 480;
const MAX_DROP = 320;
const MAX_RINGS = 14;
const RING_LIFE = 2.6;

/**
 * Pre-allocated zero-GC water physics VFX:
 * - Bow spray & wave-slam mist for moving submarine & warships
 * - Cascading spray when submarine surfaces or dives
 * - Weapon/explosion water plumes, falling droplet arcs, and lacy expanding foam rings
 * Scaled automatically: minimal on Low, crisp on High, full cinematic on Ultra.
 */
export function createWaterPhysicsFx(scene: THREE.Scene, particleTex: THREE.Texture, initialQuality: QualityTier = 'low') {
  let quality: QualityTier = initialQuality;
  let tierNum: 0 | 1 | 2 = initialQuality === 'ultra' ? 2 : initialQuality === 'high' ? 1 : 0;

  const makePool = (max: number, size: number, opacity: number) => {
    const pos = new Float32Array(max * 3);
    const vel = new Float32Array(max * 3);
    const life = new Float32Array(max);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: particleTex, color: 0xecf8ff, size, transparent: true, opacity, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    scene.add(pts);
    return { max, limit: max, cursor: 0, pos, vel, life, geo, mat, pts };
  };

  const spray = makePool(MAX_SPRAY, 1.5, 0.42);
  const drops = makePool(MAX_DROP, 0.55, 0.72);

  // Expanding lacy surface foam rings
  const ringTex = buildFoamRingTex();
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  ringGeo.rotateX(-Math.PI / 2);
  const rings = Array.from({ length: MAX_RINGS }, () => {
    const mat = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return { mesh, mat, age: RING_LIFE, maxScale: 12, x: 0, z: 0 };
  });
  let ringCursor = 0;
  let lastSubY = -1.65;
  let carrySub = 0;
  let carryShips = 0;

  function applyBudget() {
    const ratio = tierNum === 0 ? 0.25 : tierNum === 1 ? 0.65 : 1.0;
    spray.limit = Math.max(32, Math.round(MAX_SPRAY * ratio));
    drops.limit = Math.max(24, Math.round(MAX_DROP * ratio));
    spray.cursor %= spray.limit;
    drops.cursor %= drops.limit;
    spray.geo.setDrawRange(0, spray.limit);
    drops.geo.setDrawRange(0, drops.limit);
    spray.mat.size = tierNum === 2 ? 1.85 : tierNum === 1 ? 1.45 : 1.15;
    drops.mat.size = tierNum === 2 ? 0.65 : 0.48;
  }
  applyBudget();

  const emitP = (pool: typeof spray, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) => {
    const i = pool.cursor * 3;
    pool.pos[i] = x; pool.pos[i + 1] = y; pool.pos[i + 2] = z;
    pool.vel[i] = vx; pool.vel[i + 1] = vy; pool.vel[i + 2] = vz;
    pool.life[pool.cursor] = life;
    pool.cursor = (pool.cursor + 1) % pool.limit;
  };

  function spawnRing(x: number, z: number, maxScale: number, time: number) {
    const r = rings[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    r.x = x; r.z = z; r.age = 0; r.maxScale = maxScale;
    r.mesh.position.set(x, getWaveHeight(x, z, time, tierNum) + 0.16, z);
    r.mesh.scale.set(1, 1, 1);
    r.mat.opacity = tierNum === 0 ? 0.45 : 0.78;
    r.mesh.visible = true;
  }

  /** Dynamic foaming plume + falling droplet arcs + expanding lacy foam ring on weapon/impact hits. */
  function spawnSplash(x: number, z: number, strength = 1.0, time = 0) {
    const wy = getWaveHeight(x, z, time, tierNum);
    const sprayN = Math.round((tierNum === 2 ? 38 : tierNum === 1 ? 22 : 8) * Math.min(1.6, strength));
    const dropN = Math.round((tierNum === 2 ? 28 : tierNum === 1 ? 14 : 4) * Math.min(1.6, strength));
    for (let i = 0; i < sprayN; i++) {
      const a = Math.random() * Math.PI * 2, rad = Math.random() * 2.2 * strength;
      emitP(spray, x + Math.cos(a) * rad, wy + 0.4, z + Math.sin(a) * rad,
        Math.cos(a) * (1.8 + Math.random() * 4.2) * strength,
        (6.5 + Math.random() * 11.5) * strength,
        Math.sin(a) * (1.8 + Math.random() * 4.2) * strength,
        0.95 + Math.random() * 0.75);
    }
    for (let i = 0; i < dropN; i++) {
      const a = Math.random() * Math.PI * 2, spd = (2.4 + Math.random() * 6.5) * strength;
      emitP(drops, x + Math.cos(a) * 1.2, wy + 0.6, z + Math.sin(a) * 1.2,
        Math.cos(a) * spd, (8.5 + Math.random() * 12.0) * strength, Math.sin(a) * spd,
        1.1 + Math.random() * 0.7);
    }
    spawnRing(x, z, 10 + strength * 9, time);
  }

  function update(dt: number, time: number, subState: { position: THREE.Vector3; heading: number; speed: number; depth: number }, ships: any[]) {
    // 1. Submarine bow spray & dive/surface cascade
    const subSpd = Math.abs(subState.speed || 0);
    const wySub = getWaveHeight(subState.position.x, subState.position.z, time, tierNum);
    const vySub = (subState.position.y - lastSubY) / Math.max(0.001, dt);
    lastSubY = subState.position.y;

    if (subState.depth < 3.2 && subSpd > 2.2) {
      const rate = tierNum === 2 ? 24 : tierNum === 1 ? 12 : 3;
      carrySub += dt * rate * Math.min(1, subSpd / 10);
      const fx = -Math.sin(subState.heading), fz = -Math.cos(subState.heading);
      const bx = subState.position.x + fx * 21.5, bz = subState.position.z + fz * 21.5;
      while (carrySub >= 1) {
        carrySub -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const rx = Math.cos(subState.heading) * side, rz = -Math.sin(subState.heading) * side;
        emitP(spray, bx + rx * 1.3, wySub + 0.35, bz + rz * 1.3,
          rx * (1.8 + Math.random() * 2.2) - fx * 1.2, 2.2 + Math.random() * 2.8, rz * (1.8 + Math.random() * 2.2) - fz * 1.2,
          0.7 + Math.random() * 0.5);
        if (tierNum === 2 && Math.random() < 0.45) {
          emitP(drops, bx + rx * 1.5, wySub + 0.4, bz + rz * 1.5,
            rx * (2.6 + Math.random() * 2.8), 3.6 + Math.random() * 3.8, rz * (2.6 + Math.random() * 2.8), 0.75);
        }
      }
    }
    if (subState.depth < 4.8 && Math.abs(vySub) > 1.35 && tierNum > 0) {
      const bx = subState.position.x + (Math.random() - 0.5) * 8, bz = subState.position.z + (Math.random() - 0.5) * 14;
      emitP(spray, bx, wySub + 0.25, bz, (Math.random() - 0.5) * 2.5, 2.2 + Math.random() * 2.6, (Math.random() - 0.5) * 2.5, 0.85);
    }

    // 2. Enemy warship bow spray (High & Ultra)
    if (tierNum > 0 && ships) {
      carryShips += dt * (tierNum === 2 ? 18 : 7);
      while (carryShips >= 1) {
        carryShips -= 1;
        const s = ships[(Math.random() * ships.length) | 0];
        if (!s || !s.active || !s.alive) continue;
        const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
        const bx = s.x + fx * 20.5, bz = s.z + fz * 20.5;
        const wy = getWaveHeight(bx, bz, time, tierNum);
        const side = Math.random() < 0.5 ? -1 : 1;
        const rx = Math.cos(s.heading) * side, rz = -Math.sin(s.heading) * side;
        emitP(spray, bx + rx * 1.5, wy + 0.5, bz + rz * 1.5,
          rx * (1.8 + Math.random() * 2.4), 2.5 + Math.random() * 3.0, rz * (1.8 + Math.random() * 2.4), 0.85);
      }
    }

    // 3. Step spray & droplet pools (zero allocations)
    for (let i = 0; i < spray.limit; i++) {
      if (spray.life[i] <= 0) continue;
      spray.life[i] -= dt;
      const k = i * 3;
      if (spray.life[i] <= 0) { spray.life[i] = 0; spray.pos[k + 1] = -9999; continue; }
      spray.pos[k] += spray.vel[k] * dt; spray.pos[k + 1] += spray.vel[k + 1] * dt; spray.pos[k + 2] += spray.vel[k + 2] * dt;
      spray.vel[k + 1] -= 9.8 * dt;
    }
    spray.geo.attributes.position.needsUpdate = true;

    for (let i = 0; i < drops.limit; i++) {
      if (drops.life[i] <= 0) continue;
      drops.life[i] -= dt;
      const k = i * 3;
      if (drops.life[i] <= 0 || drops.pos[k + 1] < -1.5) { drops.life[i] = 0; drops.pos[k + 1] = -9999; continue; }
      drops.pos[k] += drops.vel[k] * dt; drops.pos[k + 1] += drops.vel[k + 1] * dt; drops.pos[k + 2] += drops.vel[k + 2] * dt;
      drops.vel[k + 1] -= 18.5 * dt;
    }
    drops.geo.attributes.position.needsUpdate = true;

    for (let i = 0; i < MAX_RINGS; i++) {
      const r = rings[i];
      if (r.age >= RING_LIFE) continue;
      r.age += dt;
      const u = r.age / RING_LIFE;
      if (u >= 1) { r.mesh.visible = false; continue; }
      const sc = 1.5 + u * r.maxScale;
      r.mesh.scale.set(sc, 1, sc);
      r.mesh.position.y = getWaveHeight(r.x, r.z, time, tierNum) + 0.16;
      r.mat.opacity = (1 - u) * (1 - u) * (tierNum === 0 ? 0.45 : 0.78);
    }
  }

  function setQuality(q: QualityTier) {
    quality = q; tierNum = q === 'ultra' ? 2 : q === 'high' ? 1 : 0; applyBudget();
  }

  function dispose() {
    scene.remove(spray.pts, drops.pts);
    spray.geo.dispose(); spray.mat.dispose(); drops.geo.dispose(); drops.mat.dispose();
    for (const r of rings) { scene.remove(r.mesh); r.mat.dispose(); }
    ringGeo.dispose(); ringTex.dispose();
  }

  return { spawnSplash, update, setQuality, dispose };
}
