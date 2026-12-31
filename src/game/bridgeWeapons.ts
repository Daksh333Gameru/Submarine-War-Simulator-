import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

export const VLS_SPEED = 78.0;
export const SHELL_SPEED = 148.0;
const MSL_MAX_RANGE = 880, MSL_MAX_LIFE = 12.0, MAX_SMOKE = 48;

interface BridgeProjectile {
  kind: 'vls' | 'shell';
  mesh: THREE.Group;
  trail: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetId: string | null;
  dist: number;
  age: number;
  smokeTimer: number;
}
interface SmokePuff { spr: THREE.Sprite; mat: THREE.SpriteMaterial; age: number; life: number; s0: number; active: boolean; }

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _aim = new THREE.Vector3();

/**
 * Manages live Stage 4 warship weapons projectiles with pre-allocated geometries/materials:
 * - VLS Anti-Ship Missiles: vertical hatch launch with glowing exhaust flare + feathered smoke trail
 * - Main Bow Deck Cannon: bright glowing high-velocity tracer shell streaking across the sea
 * - CIWS / Chaff Countermeasures: defensive flare burst intercepting/deflecting incoming missiles
 */
export function createBridgeWeaponsSystem(scene: THREE.Scene) {
  const mBodyGeo = new THREE.CylinderGeometry(0.24, 0.30, 3.0, 7); mBodyGeo.rotateX(Math.PI / 2);
  const mConeGeo = new THREE.ConeGeometry(0.26, 0.85, 7); mConeGeo.rotateX(Math.PI / 2);
  const mTrailGeo = new THREE.CylinderGeometry(0.14, 0.44, 13.5, 6); mTrailGeo.rotateX(Math.PI / 2);
  const shellGeo = new THREE.CylinderGeometry(0.16, 0.20, 2.4, 6); shellGeo.rotateX(Math.PI / 2);
  const shellTrailGeo = new THREE.CylinderGeometry(0.08, 0.16, 14.5, 5); shellTrailGeo.rotateX(Math.PI / 2);
  const chaffGeo = new THREE.OctahedronGeometry(0.45, 0);

  const mBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.65 });
  const mConeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const mTrailMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false });
  const shellMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
  const shellTrailMat = new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const chaffMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

  const smokeTex = acquireSoftParticleTex();
  const smokePool: SmokePuff[] = [];
  for (let i = 0; i < MAX_SMOKE; i++) {
    const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0xdbe4ee, transparent: true, opacity: 0, depthWrite: false });
    const spr = new THREE.Sprite(mat); spr.visible = false; spr.frustumCulled = false; scene.add(spr);
    smokePool.push({ spr, mat, age: 0, life: 1.2, s0: 1.4, active: false });
  }
  let smokeCur = 0;
  function spawnSmoke(pos: THREE.Vector3, s0: number, life: number, tint = 0xe2e8f0) {
    const p = smokePool[smokeCur]; smokeCur = (smokeCur + 1) % MAX_SMOKE;
    p.active = true; p.age = 0; p.life = life; p.s0 = s0;
    p.mat.color.setHex(tint); p.mat.opacity = 0.65;
    p.spr.position.copy(pos); p.spr.scale.setScalar(s0); p.spr.visible = true;
  }

  const list: BridgeProjectile[] = [];
  const chaffBurst: Array<{ m: THREE.Mesh; vel: THREE.Vector3; age: number }> = [];

  function spawnVls(origin: THREE.Vector3, targetHeading: number, targetId: string | null) {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(mBodyGeo, mBodyMat);
    const cone = new THREE.Mesh(mConeGeo, mConeMat); cone.position.z = 1.85;
    mesh.add(body, cone); mesh.position.copy(origin);
    const trail = new THREE.Mesh(mTrailGeo, mTrailMat); trail.position.copy(origin);
    const vel = new THREE.Vector3(-Math.sin(targetHeading) * 4.5, 48.0, -Math.cos(targetHeading) * 4.5);
    _aim.copy(origin).add(vel); mesh.lookAt(_aim); trail.lookAt(_aim);
    scene.add(mesh, trail);
    // Bright launch flare + thick hatch ignition smoke puff
    spawnSmoke(origin, 2.8, 1.35, 0xffd27a);
    spawnSmoke(_p.copy(origin).addScaledVector(_d.set(0, 1, 0), 0.8), 3.6, 1.75, 0xcbd5e1);
    list.push({ kind: 'vls', mesh, trail, pos: origin.clone(), vel, targetId, dist: 0, age: 0, smokeTimer: 0.03 });
  }

  function spawnShell(origin: THREE.Vector3, heading: number, elevRad: number) {
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(shellGeo, shellMat)); mesh.position.copy(origin);
    const trail = new THREE.Mesh(shellTrailGeo, shellTrailMat);
    const ch = Math.cos(elevRad), sh = Math.sin(elevRad);
    const vel = new THREE.Vector3(-Math.sin(heading) * ch * SHELL_SPEED, sh * SHELL_SPEED, -Math.cos(heading) * ch * SHELL_SPEED);
    _aim.copy(origin).add(vel); mesh.lookAt(_aim); trail.lookAt(_aim);
    trail.position.copy(origin).addScaledVector(_d.copy(vel).normalize(), -7.4);
    scene.add(mesh, trail);
    spawnSmoke(origin, 2.2, 0.75, 0xffd27a);
    list.push({ kind: 'shell', mesh, trail, pos: origin.clone(), vel, targetId: null, dist: 0, age: 0, smokeTimer: 0.05 });
  }

  function spawnCiwsBurst(shipPos: THREE.Vector3) {
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(chaffGeo, chaffMat);
      const ang = (i / 14) * Math.PI * 2;
      m.position.set(shipPos.x + Math.cos(ang) * 4, 8.5, shipPos.z + Math.sin(ang) * 4);
      scene.add(m);
      chaffBurst.push({ m, vel: new THREE.Vector3(Math.cos(ang) * (16 + (i % 3) * 6), 8 + (i % 4) * 3, Math.sin(ang) * (16 + (i % 3) * 6)), age: 0 });
    }
  }

  function update(
    dt: number, elapsed: number, enemies: any[],
    onHit: (enemy: any, impactPos: THREE.Vector3, kind: 'vls' | 'shell') => void,
    onMiss: (impactPos: THREE.Vector3) => void
  ) {
    for (let i = 0; i < MAX_SMOKE; i++) {
      const s = smokePool[i]; if (!s.active) continue; s.age += dt;
      if (s.age >= s.life) { s.active = false; s.spr.visible = false; continue; }
      const u = s.age / s.life; s.spr.position.y += dt * 2.2;
      s.spr.scale.setScalar(s.s0 * (1 + u * 1.95)); s.mat.opacity = (1 - u) * (1 - u) * 0.62;
    }
    for (let i = chaffBurst.length - 1; i >= 0; i--) {
      const cb = chaffBurst[i]; cb.age += dt;
      cb.m.position.addScaledVector(cb.vel, dt); cb.m.scale.setScalar(Math.max(0.05, 1.3 - cb.age * 1.1));
      if (cb.age >= 1.15) { scene.remove(cb.m); chaffBurst.splice(i, 1); }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i]; pr.age += dt; pr.smokeTimer -= dt;
      if (pr.kind === 'vls') {
        if (pr.age > 0.68) {
          const tgt = pr.targetId ? enemies.find((e) => e.id === pr.targetId) : null;
          if (tgt) _d.set(tgt.x - pr.pos.x, 3.2 - pr.pos.y, tgt.z - pr.pos.z).normalize().multiplyScalar(VLS_SPEED);
          else _d.copy(pr.vel).setY(-1.5).normalize().multiplyScalar(VLS_SPEED);
          pr.vel.lerp(_d, Math.min(1, dt * 4.8));
        } else pr.vel.y = Math.max(14, pr.vel.y - dt * 16);
        if (pr.smokeTimer <= 0 && pr.age < 3.5) { pr.smokeTimer = 0.055; spawnSmoke(pr.pos, 1.65, 1.25, 0xe2e8f0); }
      } else pr.vel.y -= 9.2 * dt;
      _p.copy(pr.vel).multiplyScalar(dt); pr.pos.add(_p); pr.dist += _p.length();
      pr.mesh.position.copy(pr.pos); _aim.copy(pr.pos).add(pr.vel); pr.mesh.lookAt(_aim);
      pr.trail.position.copy(pr.pos).addScaledVector(_d.copy(pr.vel).normalize(), pr.kind === 'vls' ? -6.8 : -7.4);
      pr.trail.lookAt(_aim);
      if (!Number.isFinite(pr.pos.x) || !Number.isFinite(pr.pos.y) || !Number.isFinite(pr.pos.z)) {
        scene.remove(pr.mesh, pr.trail); list.splice(i, 1); continue;
      }
      let hitEnemy: any = null;
      const hitRad = pr.kind === 'vls' ? 21 : 18;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (Math.hypot(pr.pos.x - e.x, pr.pos.z - e.z) < hitRad && pr.pos.y > -4 && pr.pos.y < 16) { hitEnemy = e; break; }
      }
      if (hitEnemy) { _p.set(hitEnemy.x, 3.2, hitEnemy.z); scene.remove(pr.mesh, pr.trail); list.splice(i, 1); onHit(hitEnemy, _p, pr.kind); }
      else if (pr.age >= MSL_MAX_LIFE || pr.dist >= MSL_MAX_RANGE || (pr.age > 0.8 && pr.pos.y <= getWaveHeight(pr.pos.x, pr.pos.z, elapsed) - 0.4)) {
        _p.copy(pr.pos); scene.remove(pr.mesh, pr.trail); list.splice(i, 1); onMiss(_p);
      }
    }
  }

  function clear() {
    for (const pr of list) scene.remove(pr.mesh, pr.trail); list.length = 0;
    for (const cb of chaffBurst) scene.remove(cb.m); chaffBurst.length = 0;
    for (const s of smokePool) { s.active = false; s.spr.visible = false; }
  }

  return {
    spawnVls, spawnShell, spawnCiwsBurst, update, clear,
    dispose() {
      clear();
      for (const s of smokePool) { scene.remove(s.spr); s.mat.dispose(); }
      releaseSoftParticleTex();
      mBodyGeo.dispose(); mConeGeo.dispose(); mTrailGeo.dispose(); shellGeo.dispose(); shellTrailGeo.dispose(); chaffGeo.dispose();
      mBodyMat.dispose(); mConeMat.dispose(); mTrailMat.dispose(); shellMat.dispose(); shellTrailMat.dispose(); chaffMat.dispose();
    },
  };
}
