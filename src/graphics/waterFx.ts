import * as THREE from 'three';
import { OCEAN_TIER_CONFIG, type OceanQualityTier } from './oceanConfig.ts';
import { getWaveHeight } from './oceanMath.ts';

function buildFoamRingTex(): THREE.CanvasTexture {
  const S = 128, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d')!, cx = S * 0.5, cy = S * 0.5;
  ctx.clearRect(0, 0, S, S);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const rad = 44 + Math.sin(a * 7) * 3.5 + Math.cos(a * 11) * 2.5;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad, r = 6 + (i % 4) * 2.4;
    const g = ctx.createRadialGradient(px, py, 1, px, py, r);
    g.addColorStop(0, 'rgba(240,249,255,0.88)');
    g.addColorStop(0.55, 'rgba(205,236,252,0.40)');
    g.addColorStop(1, 'rgba(180,224,248,0)');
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
 * Pre-allocated zero-GC water physics & splash VFX pool:
 * - Scaled strictly to 35% (Low), 70% (High), 100% (Ultra)
 * - Bow spray mist for moving surfaced submarine & warships
 * - Cascading spray when submarine surfaces or dives
 * - Dynamic foaming plumes + flying droplet arcs + expanding lacy foam rings on impacts
 */
export function createWaterFx(scene: THREE.Scene, particleTex: THREE.Texture, initialQuality: OceanQualityTier = 'low') {
  let tierNum: 0 | 1 | 2 = OCEAN_TIER_CONFIG[initialQuality].oceanTier;

  const makePool = (max: number, size: number, opacity: number) => {
    const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), life = new Float32Array(max);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: particleTex, color: 0xeef8ff, size, transparent: true, opacity, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = 4; scene.add(pts);
    return { max, limit: max, cursor: 0, pos, vel, life, geo, mat, pts };
  };

  const spray = makePool(MAX_SPRAY, 1.5, 0.44);
  const drops = makePool(MAX_DROP, 0.56, 0.76);
  const ringTex = buildFoamRingTex();
  const ringGeo = new THREE.PlaneGeometry(2, 2); ringGeo.rotateX(-Math.PI / 2);
  const rings = Array.from({ length: MAX_RINGS }, () => {
    const mat = new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false; mesh.renderOrder = 3; scene.add(mesh);
    return { mesh, mat, age: RING_LIFE, maxScale: 12, x: 0, z: 0 };
  });

  let ringCursor = 0, lastSubY = -1.65, carrySub = 0, carryShips = 0;

  function applyBudget(q: OceanQualityTier) {
    const cfg = OCEAN_TIER_CONFIG[q];
    tierNum = cfg.oceanTier;
    const ratio = cfg.splashPoolRatio; // 0.35 Low / 0.70 High / 1.0 Ultra
    spray.limit = Math.max(24, Math.round(MAX_SPRAY * ratio));
    drops.limit = Math.max(16, Math.round(MAX_DROP * ratio));
    spray.cursor %= spray.limit; drops.cursor %= drops.limit;
    spray.geo.setDrawRange(0, spray.limit); drops.geo.setDrawRange(0, drops.limit);
    spray.mat.size = tierNum === 2 ? 1.85 : tierNum === 1 ? 1.48 : 1.18;
    drops.mat.size = tierNum === 2 ? 0.66 : 0.48;
  }
  applyBudget(initialQuality);

  const emitP = (pool: typeof spray, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) => {
    const i = pool.cursor * 3;
    pool.pos[i] = x; pool.pos[i + 1] = y; pool.pos[i + 2] = z;
    pool.vel[i] = vx; pool.vel[i + 1] = vy; pool.vel[i + 2] = vz;
    pool.life[pool.cursor] = life;
    pool.cursor = (pool.cursor + 1) % pool.limit;
  };

  function stepPool(pool: typeof spray, dt: number, gravity: number, minY: number) {
    for (let i = 0; i < pool.limit; i++) {
      if (pool.life[i] <= 0) continue;
      pool.life[i] -= dt;
      const k = i * 3;
      if (pool.life[i] <= 0 || pool.pos[k + 1] < minY) { pool.life[i] = 0; pool.pos[k + 1] = -9999; continue; }
      pool.pos[k] += pool.vel[k] * dt; pool.pos[k + 1] += pool.vel[k + 1] * dt; pool.pos[k + 2] += pool.vel[k + 2] * dt;
      pool.vel[k + 1] -= gravity * dt;
    }
    pool.geo.attributes.position.needsUpdate = true;
  }

  function spawnRing(x: number, z: number, maxScale: number, time: number) {
    const r = rings[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    r.x = x; r.z = z; r.age = 0; r.maxScale = maxScale;
    r.mesh.position.set(x, getWaveHeight(x, z, time, tierNum) + 0.16, z);
    r.mesh.scale.set(1, 1, 1);
    r.mat.opacity = tierNum === 0 ? 0.48 : 0.82;
    r.mesh.visible = true;
  }

  /** Dynamic foaming plume + flying droplet arcs + expanding lacy foam ring on weapon/impact hits. */
  function spawnSplash(x: number, z: number, strength = 1.0, time = 0) {
    const s = Math.min(1.6, Math.max(0.4, strength));
    const wy = getWaveHeight(x, z, time, tierNum);
    const sprayN = Math.round((tierNum === 2 ? 40 : tierNum === 1 ? 24 : 10) * s);
    const dropN = Math.round((tierNum === 2 ? 30 : tierNum === 1 ? 16 : 6) * s);
    for (let i = 0; i < sprayN; i++) {
      const a = Math.random() * Math.PI * 2, rad = Math.random() * 2.2 * s;
      emitP(spray, x + Math.cos(a) * rad, wy + 0.4, z + Math.sin(a) * rad,
        Math.cos(a) * (1.8 + Math.random() * 4.2) * s, (6.8 + Math.random() * 11.8) * s,
        Math.sin(a) * (1.8 + Math.random() * 4.2) * s, 0.95 + Math.random() * 0.75);
    }
    for (let i = 0; i < dropN; i++) {
      const a = Math.random() * Math.PI * 2, spd = (2.4 + Math.random() * 6.5) * s;
      emitP(drops, x + Math.cos(a) * 1.2, wy + 0.6, z + Math.sin(a) * 1.2,
        Math.cos(a) * spd, (8.8 + Math.random() * 12.2) * s, Math.sin(a) * spd, 1.1 + Math.random() * 0.7);
    }
    spawnRing(x, z, 10 + s * 9.5, time);
  }

  function update(
    dt: number,
    time: number,
    subState: { position: THREE.Vector3; heading: number; speed: number; depth: number },
    ships: Array<{ active?: boolean; alive?: boolean; x: number; z: number; heading: number }>
  ) {
    const subSpd = Math.abs(subState.speed || 0);
    const wySub = getWaveHeight(subState.position.x, subState.position.z, time, tierNum);
    const vySub = (subState.position.y - lastSubY) / Math.max(0.001, dt);
    lastSubY = subState.position.y;

    // 1. Submarine bow spray mist & dive/surface cascade
    if (subState.depth < 3.2 && subSpd > 2.2) {
      carrySub += dt * (tierNum === 2 ? 26 : tierNum === 1 ? 14 : 4) * Math.min(1, subSpd / 10);
      const fx = -Math.sin(subState.heading), fz = -Math.cos(subState.heading);
      const bx = subState.position.x + fx * 21.5, bz = subState.position.z + fz * 21.5;
      while (carrySub >= 1) {
        carrySub -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const rx = Math.cos(subState.heading) * side, rz = -Math.sin(subState.heading) * side;
        emitP(spray, bx + rx * 1.3, wySub + 0.35, bz + rz * 1.3,
          rx * (1.8 + Math.random() * 2.2) - fx * 1.2, 2.2 + Math.random() * 2.8,
          rz * (1.8 + Math.random() * 2.2) - fz * 1.2, 0.7 + Math.random() * 0.5);
        if (tierNum === 2 && Math.random() < 0.48) {
          emitP(drops, bx + rx * 1.5, wySub + 0.4, bz + rz * 1.5,
            rx * (2.6 + Math.random() * 2.8), 3.6 + Math.random() * 3.8, rz * (2.6 + Math.random() * 2.8), 0.75);
        }
      }
    }
    if (subState.depth < 4.8 && Math.abs(vySub) > 1.35 && tierNum > 0) {
      emitP(spray, subState.position.x + (Math.random() - 0.5) * 8, wySub + 0.25, subState.position.z + (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 2.5, 2.2 + Math.random() * 2.6, (Math.random() - 0.5) * 2.5, 0.85);
    }

    // 2. Warship bow spray mist (High & Ultra)
    if (tierNum > 0 && ships && ships.length > 0) {
      carryShips += dt * (tierNum === 2 ? 18 : 8);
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

    // 3. Step pre-allocated pools (zero allocations)
    stepPool(spray, dt, 9.8, -9999);
    stepPool(drops, dt, 18.5, -1.5);
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = rings[i];
      if (r.age >= RING_LIFE) continue;
      r.age += dt;
      const u = r.age / RING_LIFE;
      if (u >= 1) { r.mesh.visible = false; continue; }
      const sc = 1.5 + u * r.maxScale;
      r.mesh.scale.set(sc, 1, sc);
      r.mesh.position.y = getWaveHeight(r.x, r.z, time, tierNum) + 0.16;
      r.mat.opacity = (1 - u) * (1 - u) * (tierNum === 0 ? 0.48 : 0.82);
    }
  }

  function dispose() {
    scene.remove(spray.pts, drops.pts);
    spray.geo.dispose(); spray.mat.dispose(); drops.geo.dispose(); drops.mat.dispose();
    for (const r of rings) { scene.remove(r.mesh); r.mat.dispose(); }
    ringGeo.dispose(); ringTex.dispose();
  }

  return { spawnSplash, update, setQuality: applyBudget, dispose };
}
