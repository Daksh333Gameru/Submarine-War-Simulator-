import * as THREE from 'three';

const SINK_SPEED = 7.4;
const DIRECT_RADIUS = 18;
const MED_RADIUS = 38;
const FAR_RADIUS = 56;
const MIN_ARM_SEC = 1.35;
const MIN_CLEAR_DIST = 32;
const MIN_DETONATE_DEPTH = 14;
const MAX_SAFE_DEPTH = 60;

/**
 * Lightweight 3D depth-charge canisters with rising bubble puffs.
 * Tracks ownerId/team, spawns clear of the firing hull's keel, enforces safe
 * arming delay + min clear distance + min detonation depth well below surface
 * hulls, and passes distance to drop/blast callbacks so distant drops stay quiet.
 */
export function createDepthChargeSystem(scene, seabedY, callbacks = {}) {
  const { onDropSound, onBlast } = callbacks;
  const canisterGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.35, 10);
  const bandGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.16, 10);
  const bubbleGeo = new THREE.SphereGeometry(0.24, 6, 6);
  const canisterMat = new THREE.MeshStandardMaterial({ color: 0x354038, roughness: 0.62, metalness: 0.58 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.45, metalness: 0.35 });
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.55, depthWrite: false });

  const charges = [];
  const bubbles = [];
  const pending = [];
  let nextChargeId = 1;

  function spawnCanister(x, z, targetDepth, maxDamage, meta = {}) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(canisterGeo, canisterMat);
    const band = new THREE.Mesh(bandGeo, bandMat); band.position.y = 0.22;
    group.add(body, band);
    // Start well clear beneath the waterline behind the ship stern
    group.position.set(x, -2.2, z);
    group.rotation.set(Math.random() * 0.4, Math.random() * Math.PI, Math.random() * 0.4);
    scene.add(group);
    const maxAllowed = Math.max(MIN_DETONATE_DEPTH + 2, Math.min(MAX_SAFE_DEPTH, Math.abs(seabedY) - 6));
    const clampedTarget = THREE.MathUtils.clamp(targetDepth, MIN_DETONATE_DEPTH, maxAllowed);
    const fuse = THREE.MathUtils.clamp(clampedTarget / SINK_SPEED, 3.0, 4.8);
    charges.push({
      id: `dc_${nextChargeId++}`,
      mesh: group,
      ownerId: meta.ownerId || null,
      team: meta.team || 'enemy',
      spawnX: x, spawnZ: z,
      x, y: -2.2, z,
      targetY: -clampedTarget,
      fuse, age: 0, maxDamage,
      armed: false,
      bubbleTimer: 0,
      spinX: (Math.random() - 0.5) * 1.1,
      spinZ: (Math.random() - 0.5) * 1.1,
    });
    if (onDropSound) onDropSound(x, z);
  }

  function drop(x, z, targetDepth, maxDamage = 24, delaySec = 0, meta = {}) {
    if (delaySec > 0.01) {
      pending.push({ x, z, targetDepth, maxDamage, meta, wait: delaySec });
    } else {
      spawnCanister(x, z, targetDepth, maxDamage, meta);
    }
  }

  function computeSplashDamage(dist, maxDamage) {
    if (dist <= DIRECT_RADIUS) return maxDamage;
    if (dist <= MED_RADIUS) {
      const t = 1 - (dist - DIRECT_RADIUS) / (MED_RADIUS - DIRECT_RADIUS);
      return Math.round(maxDamage * (0.42 + t * 0.48));
    }
    if (dist <= FAR_RADIUS) {
      const t = 1 - (dist - MED_RADIUS) / (FAR_RADIUS - MED_RADIUS);
      return Math.round(maxDamage * t * 0.3);
    }
    return 0;
  }

  function isClearOfShips(c, ships) {
    if (!ships || c.team !== 'enemy') return true;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (!s.active || !s.alive) continue;
      // Check firing ship AND allied ships so blast never triggers right underneath a hull
      const minDist = s.id === c.ownerId ? MIN_CLEAR_DIST : 24;
      if (Math.hypot(c.x - s.x, c.z - s.z) < minDist) return false;
    }
    return true;
  }

  function update(dt, subPos, ships = null) {
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i].wait -= dt;
      if (pending[i].wait <= 0) {
        const p = pending.splice(i, 1)[0];
        spawnCanister(p.x, p.z, p.targetDepth, p.maxDamage, p.meta);
      }
    }

    let nearestDropDist = Infinity;
    for (let i = charges.length - 1; i >= 0; i--) {
      const c = charges[i];
      c.age += dt;
      c.y = Math.max(c.targetY, c.y - SINK_SPEED * dt);
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.x += c.spinX * dt;
      c.mesh.rotation.z += c.spinZ * dt;

      if (!c.armed && c.age >= MIN_ARM_SEC && Math.abs(c.y) >= MIN_DETONATE_DEPTH && isClearOfShips(c, ships)) {
        c.armed = true;
      }

      if (subPos) {
        const d = Math.hypot(c.x - subPos.x, c.z - subPos.z);
        if (d < nearestDropDist) nearestDropDist = d;
      }

      c.bubbleTimer -= dt;
      if (c.bubbleTimer <= 0 && bubbles.length < 70) {
        c.bubbleTimer = 0.16;
        const bm = new THREE.Mesh(bubbleGeo, bubbleMat);
        bm.position.set(c.x + (Math.random() - 0.5) * 0.45, c.y + 0.45, c.z + (Math.random() - 0.5) * 0.45);
        bm.scale.setScalar(0.6 + Math.random() * 0.8);
        scene.add(bm);
        bubbles.push({ mesh: bm, age: 0, maxAge: 1.4 });
      }

      const fuseExpired = c.age >= c.fuse;
      if (fuseExpired && (c.armed || c.age >= c.fuse + 2.4)) {
        const pos = new THREE.Vector3(c.x, Math.min(-MIN_DETONATE_DEPTH, c.y), c.z);
        const dist = subPos ? pos.distanceTo(subPos) : 999;
        // Only damage the player submarine; never emit ship-hit flags for enemy depth charges
        const dmg = c.team === 'enemy' && c.armed ? computeSplashDamage(dist, c.maxDamage) : 0;
        const meta = { ownerId: c.ownerId, team: c.team, isShipHit: false };
        scene.remove(c.mesh);
        charges.splice(i, 1);
        if (onBlast) onBlast(pos, dist, dmg, meta);
      }
    }

    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.age += dt;
      b.mesh.position.y += 2.6 * dt;
      const life = 1 - b.age / b.maxAge;
      b.mesh.scale.setScalar(Math.max(0.1, life * 1.1));
      if (b.age >= b.maxAge || b.mesh.position.y > -0.15) {
        scene.remove(b.mesh);
        bubbles.splice(i, 1);
      }
    }
    return { activeCount: charges.length + pending.length, nearestDist: nearestDropDist };
  }

  function reset() {
    pending.length = 0;
    for (const c of charges) scene.remove(c.mesh);
    for (const b of bubbles) scene.remove(b.mesh);
    charges.length = 0;
    bubbles.length = 0;
  }

  function dispose() {
    reset();
    canisterGeo.dispose(); bandGeo.dispose(); bubbleGeo.dispose();
    canisterMat.dispose(); bandMat.dispose(); bubbleMat.dispose();
  }

  const getActiveCharges = () => charges.map((c) => ({ id: c.id, x: c.x, z: c.z, y: c.y, targetY: c.targetY, armed: c.armed }));

  return { drop, update, getActiveCharges, reset, dispose };
}
