import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';
import { getEnemyCombatDiff } from './enemyDifficulty.ts';

const ARM_GRACE_SEC = 0.35;
const MAX_LIFETIME_SEC = 12.0;
const _start = new THREE.Vector3();
const _liveSub = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Visible ballistic anti-sub missiles fired from enemy warship deck turrets.
 * Always reads live world positions via getWorldPosition(), locks predicted
 * target drop-zone at launch so sharp turns/dives genuinely dodge incoming shots,
 * renders a visible smoke trail + glowing exhaust, and ignores the shooter hull.
 */
export function createEnemyProjectileSystem(scene, particleTex, callbacks = {}) {
  const { onLaunchSound, onBlast, smokeTex } = callbacks;
  const bodyGeo = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 8);
  bodyGeo.rotateX(Math.PI / 2);
  const noseGeo = new THREE.ConeGeometry(0.19, 0.65, 8);
  noseGeo.rotateX(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.65 });
  const noseMat = new THREE.MeshBasicMaterial({ color: 0xff6b35 });
  const glowMat = new THREE.SpriteMaterial({
    map: particleTex, color: 0xff9f43, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const smokeMat = new THREE.SpriteMaterial({
    map: smokeTex || particleTex, color: 0xdbe4ee, transparent: true, opacity: 0.38, depthWrite: false,
  });

  const shots = [];
  const smoke = [];
  let nextId = 1;

  function fireFromShip(ship, subRoot, subState, diffKey, extraDelay = 0) {
    if (!ship || !ship.active || !ship.alive || !subRoot || !subRoot.visible || (subState && subState.abandoned)) return null;
    const cfg = getEnemyCombatDiff(diffKey);

    // Live world positions via getWorldPosition() (never stale offsets)
    ship.parts.root.updateMatrixWorld(true);
    subRoot.updateMatrixWorld(true);
    ship.parts.root.getWorldPosition(_start);
    const fx = -Math.sin(ship.heading), fz = -Math.cos(ship.heading);
    _start.x += fx * 14.0;
    _start.z += fz * 14.0;
    _start.y = Math.max(4.8, _start.y + 5.2);

    subRoot.getWorldPosition(_liveSub);
    const distNow = Math.hypot(_liveSub.x - _start.x, _liveSub.z - _start.z);
    if (!Number.isFinite(distNow) || distNow < 22 || distNow > 760) return null;

    const flightTime = THREE.MathUtils.clamp(distNow / cfg.missileSpeed, 1.3, 6.2);
    const subSpd = Number.isFinite(subState.speed) ? subState.speed : 0;
    const sHdg = Number.isFinite(subState.heading) ? subState.heading : 0;
    const vx = -Math.sin(sHdg) * subSpd;
    const vz = -Math.cos(sHdg) * subSpd;

    // Difficulty-scaled lead prediction + scatter circle (locked at launch!)
    const scatterR = cfg.scatterMin + Math.random() * (cfg.scatterMax - cfg.scatterMin);
    const scatterA = Math.random() * Math.PI * 2;
    const targetX = _liveSub.x + vx * flightTime * cfg.leadFactor + Math.cos(scatterA) * scatterR;
    const targetZ = _liveSub.z + vz * flightTime * cfg.leadFactor + Math.sin(scatterA) * scatterR;
    if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) return null;

    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const nose = new THREE.Mesh(noseGeo, noseMat); nose.position.z = 1.4;
    const glow = new THREE.Sprite(glowMat); glow.scale.set(2.8, 2.8, 1); glow.position.z = -1.3;
    group.add(body, nose, glow);
    group.visible = false;
    scene.add(group);

    const ivx = (targetX - _start.x) / flightTime, ivz = (targetZ - _start.z) / flightTime;
    const shot = {
      id: `msl_${nextId++}`,
      ownerId: ship.id,
      team: 'enemy',
      mesh: group,
      startX: _start.x, startY: _start.y, startZ: _start.z,
      targetX, targetZ,
      x: _start.x, y: _start.y, z: _start.z,
      vx: ivx, vy: 6.0, vz: ivz, freeFly: false,
      arcH: cfg.arcHeight + Math.min(18, distNow * 0.045),
      duration: flightTime,
      age: -extraDelay, totalAge: 0,
      maxDamage: cfg.missileDamage,
      splashRadius: cfg.splashRadius,
      smokeTimer: 0,
      launched: false,
    };
    shots.push(shot);
    return shot;
  }

  function spawnSmoke(x, y, z) {
    if (smoke.length >= 90) return;
    const sp = new THREE.Sprite(smokeMat);
    sp.position.set(x, y, z);
    const s = 1.3 + Math.random() * 0.9;
    sp.scale.set(s, s, 1);
    scene.add(sp);
    smoke.push({ sp, age: 0, maxAge: 1.35, baseScale: s });
  }

  function update(dt, elapsed, subRoot, ships, subAbandoned = false) {
    const safeDt = Math.max(0.0001, dt);
    const tgtValid = Boolean(subRoot && subRoot.visible && !subAbandoned);
    if (tgtValid) { subRoot.updateMatrixWorld(true); subRoot.getWorldPosition(_liveSub); }
    for (let i = shots.length - 1; i >= 0; i--) {
      const m = shots[i];
      m.age += dt; m.totalAge += dt;
      if (m.totalAge >= MAX_LIFETIME_SEC || !Number.isFinite(m.x) || !Number.isFinite(m.y) || !Number.isFinite(m.z) || !Number.isFinite(m.duration) || m.duration <= 0.05) {
        scene.remove(m.mesh); shots.splice(i, 1);
        if (m.launched && onBlast && Number.isFinite(m.x) && Number.isFinite(m.z)) {
          onBlast(new THREE.Vector3(m.x, getWaveHeight(m.x, m.z, elapsed) - 0.5, m.z), 999, 0, { ownerId: m.ownerId, team: 'enemy', isShipHit: false, kind: 'missile' });
        }
        continue;
      }
      if (m.age < 0) { if (!tgtValid) { scene.remove(m.mesh); shots.splice(i, 1); } continue; }
      if (!m.launched) {
        m.launched = true;
        m.mesh.visible = true;
        if (onLaunchSound) onLaunchSound(m.startX, m.startZ);
      }

      const prevX = m.x, prevY = m.y, prevZ = m.z;
      let t = 0, hitWaterOrSub = false;
      if (!tgtValid && !m.freeFly) m.freeFly = true;
      if (m.freeFly) {
        m.vy -= 9.8 * dt;
        m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
        if (Math.hypot(m.vx, m.vy, m.vz) < 1) { scene.remove(m.mesh); shots.splice(i, 1); continue; }
      } else {
        t = Math.min(1, m.age / m.duration);
        m.x = THREE.MathUtils.lerp(m.startX, m.targetX, t);
        m.z = THREE.MathUtils.lerp(m.startZ, m.targetZ, t);
        const w0 = getWaveHeight(m.x, m.z, elapsed);
        m.y = THREE.MathUtils.lerp(m.startY, w0 - 0.5, t) + Math.sin(t * Math.PI) * m.arcH;
        m.vx = (m.x - prevX) / safeDt; m.vy = (m.y - prevY) / safeDt; m.vz = (m.z - prevZ) / safeDt;
      }

      const waveY = getWaveHeight(m.x, m.z, elapsed);
      m.mesh.position.set(m.x, m.y, m.z);
      _dir.set(m.x - prevX, m.y - prevY, m.z - prevZ);
      if (_dir.lengthSq() > 0.0001) m.mesh.lookAt(m.x + _dir.x, m.y + _dir.y, m.z + _dir.z);
      else if (m.age >= 0.5) { scene.remove(m.mesh); shots.splice(i, 1); continue; }
      else m.mesh.up.copy(_up);

      m.smokeTimer -= dt;
      if (m.smokeTimer <= 0) { m.smokeTimer = 0.045; spawnSmoke(m.x, m.y, m.z); }

      hitWaterOrSub = m.age >= ARM_GRACE_SEC && ((!m.freeFly && t >= 1) || m.y <= waveY);
      if (!hitWaterOrSub && m.age >= ARM_GRACE_SEC && tgtValid) {
        const dSub = Math.hypot(m.x - _liveSub.x, m.z - _liveSub.z);
        if (dSub < 12 && Math.abs(m.y - _liveSub.y) < 6.5) hitWaterOrSub = true;
      }
      if (hitWaterOrSub) {
        const blastPos = new THREE.Vector3(m.x, Math.min(waveY - 0.6, m.y), m.z);
        const dist = tgtValid ? blastPos.distanceTo(_liveSub) : 999;
        let dmg = 0;
        if (tgtValid && _liveSub.y > -18) {
          if (dist <= 14) dmg = m.maxDamage;
          else if (dist <= m.splashRadius) dmg = Math.round(m.maxDamage * (1 - (dist - 14) / (m.splashRadius - 14)) * 0.72);
          if (_liveSub.y < -14) dmg = Math.round(dmg * 0.45);
        }
        scene.remove(m.mesh);
        shots.splice(i, 1);
        if (onBlast) onBlast(blastPos, dist, dmg, { ownerId: m.ownerId, team: 'enemy', isShipHit: false, kind: 'missile' });
      }
    }

    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i];
      s.age += dt;
      const life = 1 - s.age / s.maxAge;
      if (life <= 0) { scene.remove(s.sp); smoke.splice(i, 1); continue; }
      s.sp.position.y += 1.4 * dt;
      const sc = s.baseScale * (1 + (1 - life) * 1.9);
      s.sp.scale.set(sc, sc, 1);
    }
    void ships;
  }

  const getActiveThreats = () => shots.filter((m) => m.launched).map((m) => ({
    id: m.id, x: m.targetX, z: m.targetZ, y: m.y, targetY: 0, armed: m.age >= ARM_GRACE_SEC, kind: 'missile',
  }));

  const interceptNear = (x, z, maxRange = 280) => {
    let count = 0;
    for (let i = shots.length - 1; i >= 0; i--) {
      const m = shots[i];
      if (!m.launched) continue;
      if (Math.hypot(m.x - x, m.z - z) <= maxRange) {
        scene.remove(m.mesh);
        shots.splice(i, 1);
        count++;
      }
    }
    return count;
  };

  function reset() {
    for (const m of shots) scene.remove(m.mesh);
    for (const s of smoke) scene.remove(s.sp);
    shots.length = 0; smoke.length = 0;
  }

  function dispose() {
    reset();
    bodyGeo.dispose(); noseGeo.dispose(); bodyMat.dispose(); noseMat.dispose(); glowMat.dispose(); smokeMat.dispose();
  }

  return { fireFromShip, update, getActiveThreats, interceptNear, reset, dispose };
}
