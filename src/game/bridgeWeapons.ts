import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';

export const VLS_SPEED = 78.0;
export const SHELL_SPEED = 148.0;
const MSL_MAX_RANGE = 880, MSL_MAX_LIFE = 12.0;

interface BridgeProjectile {
  kind: 'vls' | 'shell';
  mesh: THREE.Group;
  trail: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetId: string | null;
  dist: number;
  age: number;
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _aim = new THREE.Vector3();

/**
 * Manages live Stage 4 warship weapons projectiles with pre-allocated geometries/materials:
 * - VLS Anti-Ship Missiles: rise vertically out of the bow VLS hatch cells then arc onto target
 * - Main Bow Deck Cannon: high-velocity tracer shell fired directly from the rotating bow turret
 * - CIWS / Chaff Countermeasures: defensive flare burst intercepting/deflecting incoming missiles
 */
export function createBridgeWeaponsSystem(scene: THREE.Scene) {
  const mBodyGeo = new THREE.CylinderGeometry(0.20, 0.26, 2.8, 7); mBodyGeo.rotateX(Math.PI / 2);
  const mConeGeo = new THREE.ConeGeometry(0.22, 0.78, 7); mConeGeo.rotateX(Math.PI / 2);
  const mTrailGeo = new THREE.CylinderGeometry(0.10, 0.30, 11.0, 6); mTrailGeo.rotateX(Math.PI / 2);
  const shellGeo = new THREE.CylinderGeometry(0.10, 0.14, 1.9, 6); shellGeo.rotateX(Math.PI / 2);
  const shellTrailGeo = new THREE.CylinderGeometry(0.05, 0.10, 7.5, 5); shellTrailGeo.rotateX(Math.PI / 2);
  const chaffGeo = new THREE.OctahedronGeometry(0.45, 0);

  const mBodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.65 });
  const mConeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const mTrailMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.72, depthWrite: false });
  const shellMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const shellTrailMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.78, depthWrite: false });
  const chaffMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

  const list: BridgeProjectile[] = [];
  const chaffBurst: Array<{ m: THREE.Mesh; vel: THREE.Vector3; age: number }> = [];

  function spawnVls(origin: THREE.Vector3, targetHeading: number, targetId: string | null) {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(mBodyGeo, mBodyMat);
    const cone = new THREE.Mesh(mConeGeo, mConeMat); cone.position.z = 1.75;
    mesh.add(body, cone);
    mesh.position.copy(origin);
    const trail = new THREE.Mesh(mTrailGeo, mTrailMat);
    trail.position.copy(origin);
    // Start vertically climbing straight out of the bow VLS hatch cell
    const vel = new THREE.Vector3(-Math.sin(targetHeading) * 6.0, 42.0, -Math.cos(targetHeading) * 6.0);
    _aim.copy(origin).add(vel); mesh.lookAt(_aim); trail.lookAt(_aim);
    scene.add(mesh, trail);
    list.push({ kind: 'vls', mesh, trail, pos: origin.clone(), vel, targetId, dist: 0, age: 0 });
  }

  function spawnShell(origin: THREE.Vector3, heading: number, elevRad: number) {
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(shellGeo, shellMat));
    mesh.position.copy(origin);
    const trail = new THREE.Mesh(shellTrailGeo, shellTrailMat);
    const ch = Math.cos(elevRad), sh = Math.sin(elevRad);
    const vel = new THREE.Vector3(-Math.sin(heading) * ch * SHELL_SPEED, sh * SHELL_SPEED, -Math.cos(heading) * ch * SHELL_SPEED);
    _aim.copy(origin).add(vel); mesh.lookAt(_aim); trail.lookAt(_aim);
    trail.position.copy(origin).addScaledVector(_d.copy(vel).normalize(), -4.0);
    scene.add(mesh, trail);
    list.push({ kind: 'shell', mesh, trail, pos: origin.clone(), vel, targetId: null, dist: 0, age: 0 });
  }

  function spawnCiwsBurst(shipPos: THREE.Vector3) {
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(chaffGeo, chaffMat);
      const ang = (i / 14) * Math.PI * 2;
      m.position.set(shipPos.x + Math.cos(ang) * 4, 8.5, shipPos.z + Math.sin(ang) * 4);
      scene.add(m);
      chaffBurst.push({
        m,
        vel: new THREE.Vector3(Math.cos(ang) * (16 + (i % 3) * 6), 8 + (i % 4) * 3, Math.sin(ang) * (16 + (i % 3) * 6)),
        age: 0,
      });
    }
  }

  function update(
    dt: number,
    elapsed: number,
    enemies: any[],
    onHit: (enemy: any, impactPos: THREE.Vector3, kind: 'vls' | 'shell') => void,
    onMiss: (impactPos: THREE.Vector3) => void
  ) {
    for (let i = chaffBurst.length - 1; i >= 0; i--) {
      const cb = chaffBurst[i]; cb.age += dt;
      cb.m.position.addScaledVector(cb.vel, dt);
      cb.m.scale.setScalar(Math.max(0.05, 1.3 - cb.age * 1.1));
      if (cb.age >= 1.15) { scene.remove(cb.m); chaffBurst.splice(i, 1); }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      pr.age += dt;
      if (pr.kind === 'vls') {
        // Vertical climb for 0.65s, then smooth pitch-over homing cruise
        if (pr.age > 0.65) {
          const tgt = pr.targetId ? enemies.find((e) => e.id === pr.targetId) : null;
          if (tgt) {
            _d.set(tgt.x - pr.pos.x, 3.2 - pr.pos.y, tgt.z - pr.pos.z).normalize().multiplyScalar(VLS_SPEED);
          } else {
            _d.copy(pr.vel).setY(-1.5).normalize().multiplyScalar(VLS_SPEED);
          }
          pr.vel.lerp(_d, Math.min(1, dt * 4.8));
        } else {
          pr.vel.y = Math.max(12, pr.vel.y - dt * 18);
        }
      } else {
        pr.vel.y -= 9.2 * dt; // subtle ballistic gravity drop
      }
      _p.copy(pr.vel).multiplyScalar(dt);
      pr.pos.add(_p);
      pr.dist += _p.length();
      pr.mesh.position.copy(pr.pos);
      _aim.copy(pr.pos).add(pr.vel);
      pr.mesh.lookAt(_aim);
      pr.trail.position.copy(pr.pos).addScaledVector(_d.copy(pr.vel).normalize(), pr.kind === 'vls' ? -5.8 : -4.0);
      pr.trail.lookAt(_aim);

      if (!Number.isFinite(pr.pos.x) || !Number.isFinite(pr.pos.y) || !Number.isFinite(pr.pos.z)) {
        scene.remove(pr.mesh, pr.trail); list.splice(i, 1); continue;
      }
      let hitEnemy: any = null;
      const hitRad = pr.kind === 'vls' ? 21 : 18;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (Math.hypot(pr.pos.x - e.x, pr.pos.z - e.z) < hitRad && pr.pos.y > -4 && pr.pos.y < 16) {
          hitEnemy = e; break;
        }
      }
      if (hitEnemy) {
        _p.set(hitEnemy.x, 3.2, hitEnemy.z);
        scene.remove(pr.mesh, pr.trail); list.splice(i, 1);
        onHit(hitEnemy, _p, pr.kind);
      } else if (pr.age >= MSL_MAX_LIFE || pr.dist >= MSL_MAX_RANGE || (pr.age > 0.8 && pr.pos.y <= getWaveHeight(pr.pos.x, pr.pos.z, elapsed) - 0.4)) {
        _p.copy(pr.pos);
        scene.remove(pr.mesh, pr.trail); list.splice(i, 1);
        onMiss(_p);
      }
    }
  }

  function clear() {
    for (const pr of list) scene.remove(pr.mesh, pr.trail);
    list.length = 0;
    for (const cb of chaffBurst) scene.remove(cb.m);
    chaffBurst.length = 0;
  }

  return {
    spawnVls, spawnShell, spawnCiwsBurst, update, clear,
    dispose() {
      clear();
      mBodyGeo.dispose(); mConeGeo.dispose(); mTrailGeo.dispose(); shellGeo.dispose(); shellTrailGeo.dispose(); chaffGeo.dispose();
      mBodyMat.dispose(); mConeMat.dispose(); mTrailMat.dispose(); shellMat.dispose(); shellTrailMat.dispose(); chaffMat.dispose();
    },
  };
}
