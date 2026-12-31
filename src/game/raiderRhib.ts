import * as THREE from 'three';
import { onWarshipSunk } from './warshipDamageState.ts';
import { getWaveHeight } from './ocean.js';
import { getHullSteelMat, getGunmetalMat } from '../materials/navalPbr.ts';

export type RhibPhase = 'IDLE' | 'APPROACHING' | 'EVADED_CIRCLE' | 'CLAMPED';
export interface RhibStatus { phase: RhibPhase; distM: number; bearingDeg: number; shipId: string; evadeProgress01: number; }
export interface RaiderRhibCallbacks {
  canLaunch?: () => boolean;
  onLaunch?: (shipId: string, x: number, z: number) => void;
  onEvaded?: () => void;
  onClamp?: () => void;
}
export const RHIB_DEEP_EVADE_DEPTH = 10.5;
const RHIB_SPEED = 24.5, RHIB_CLAMP_DIST = 26.0, RHIB_SPAWN_OFFSET = 22.0;
const RHIB_EVADE_CIRCLE_SEC = 7.5, RHIB_MAX_CHASE_SEC = 55.0;
const _vFwd = new THREE.Vector3();
const _wakeMat = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });

function buildRhibMesh() {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const root = new THREE.Group(); root.name = 'enemy_raider_rhib'; root.visible = false;
  const tubeMat = trk(new THREE.MeshStandardMaterial({ color: 0x2a3136, roughness: 0.82, metalness: 0.14 }));
  const hullMat = getHullSteelMat({ color: 0x454f56, roughness: 0.66, metalness: 0.56 });
  const gunMat = getGunmetalMat({ color: 0x20272e, roughness: 0.46, metalness: 0.78 });
  const raiderMat = trk(new THREE.MeshStandardMaterial({ color: 0x3b443b, roughness: 0.84, metalness: 0.08 }));
  const accentMat = trk(new THREE.MeshStandardMaterial({ color: 0x9b2f2a, roughness: 0.56, metalness: 0.22 }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); root.add(m); return m;
  };
  // Rigid aluminum hull, bow cone, inflatable pontoons, transom motor & helm (forward = -Z)
  add(new THREE.BoxGeometry(2.15, 0.48, 5.4), hullMat, 0, 0.18, 0.3);
  add(new THREE.ConeGeometry(1.15, 2.0, 4), hullMat, 0, 0.25, -3.15, -Math.PI / 2, Math.PI / 4, 0);
  add(new THREE.CylinderGeometry(0.42, 0.42, 5.6, 10), tubeMat, -1.25, 0.42, 0.35, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.42, 0.42, 5.6, 10), tubeMat, 1.25, 0.42, 0.35, Math.PI / 2);
  add(new THREE.TorusGeometry(1.25, 0.40, 8, 14, Math.PI), tubeMat, 0, 0.42, -2.4, Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.14, 0.22, 2.4), accentMat, -1.64, 0.48, 0.6);
  add(new THREE.BoxGeometry(0.14, 0.22, 2.4), accentMat, 1.64, 0.48, 0.6);
  add(new THREE.BoxGeometry(0.68, 0.85, 0.68), gunMat, 0, 0.72, 3.15);
  add(new THREE.BoxGeometry(0.85, 0.92, 0.55), gunMat, 0, 0.86, 0.2);
  for (const [sx, sz] of [[-0.56, -1.1], [0.56, -1.1], [-0.58, 1.25], [0.58, 1.25]] as const) {
    add(new THREE.CapsuleGeometry(0.19, 0.44, 4, 7), raiderMat, sx, 0.86, sz, 0.16);
    add(new THREE.SphereGeometry(0.14, 8, 6), gunMat, sx, 1.26, sz - 0.04);
  }
  const wakeGeo = trk(new THREE.PlaneGeometry(3.2, 13.5)); wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(wakeGeo, _wakeMat); wake.position.set(0, 0.06, 9.2); root.add(wake);
  return { root, wake, dispose: () => disposables.forEach((d) => d.dispose()) };
}

/** Stage 3 sunken-warship Enemy Boarding RHIB pursuit & depth counterplay (max 1 active raid). */
export function createRaiderRhib(scene: THREE.Scene, cb: RaiderRhibCallbacks = {}) {
  const model = buildRhibMesh(); scene.add(model.root);
  let phase: RhibPhase = 'IDLE', shipId = '', rx = 0, rz = 0, heading = 0;
  let age = 0, circleTimer = 0, circleDir = 1, lastDist = 999, lastBearing = 0;
  let suppressAutoLaunch = false, clampedOnce = false;
  const status: RhibStatus = { phase: 'IDLE', distM: 999, bearingDeg: 0, shipId: '', evadeProgress01: 0 };

  function launchFrom(x: number, z: number, id: string, subPos?: { x: number; z: number }): boolean {
    if (phase !== 'IDLE' || clampedOnce || (cb.canLaunch && !cb.canLaunch())) return false;
    const dx = subPos ? subPos.x - x : 1, dz = subPos ? subPos.z - z : 0;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    rx = x + (dx / len) * RHIB_SPAWN_OFFSET; rz = z + (dz / len) * RHIB_SPAWN_OFFSET;
    heading = Math.atan2(-dx, -dz); shipId = id; phase = 'APPROACHING'; age = 0; circleTimer = 0;
    circleDir = Math.random() < 0.5 ? 1 : -1;
    model.root.visible = true; model.root.position.set(rx, 0.05, rz); model.root.rotation.set(0, heading, 0);
    cb.onLaunch?.(shipId, rx, rz); return true;
  }

  const unsubSunk = onWarshipSunk((pos, id) => { if (!suppressAutoLaunch) launchFrom(pos.x, pos.z, id); });

  function update(dt: number, elapsed: number, subState: any, allowChase = true): RhibStatus {
    if (phase === 'IDLE') { status.phase = 'IDLE'; status.distM = 999; status.evadeProgress01 = 0; status.shipId = ''; return status; }
    const sp = subState.position, depth = subState.depth || 0, subHeading = subState.heading || 0;
    const dx = sp.x - rx, dz = sp.z - rz, dist = Math.hypot(dx, dz); lastDist = dist;
    let relDeg = THREE.MathUtils.radToDeg(Math.atan2(dx, -dz) + subHeading) % 360;
    if (relDeg < 0) relDeg += 360; lastBearing = relDeg;

    if (phase === 'APPROACHING') {
      age += dt;
      if (!allowChase || age >= RHIB_MAX_CHASE_SEC) { phase = 'EVADED_CIRCLE'; circleTimer = 0; }
      else if (depth >= RHIB_DEEP_EVADE_DEPTH) { phase = 'EVADED_CIRCLE'; circleTimer = 0; cb.onEvaded?.(); }
      else if (dist <= RHIB_CLAMP_DIST) { phase = 'CLAMPED'; clampedOnce = true; cb.onClamp?.(); }
      else {
        let dYaw = Math.atan2(-dx, -dz) - heading;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2; while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        heading += THREE.MathUtils.clamp(dYaw, -dt * 2.2, dt * 2.2);
        _vFwd.set(-Math.sin(heading), 0, -Math.cos(heading));
        const spd = dist > 90 ? RHIB_SPEED : THREE.MathUtils.lerp(RHIB_SPEED * 0.65, RHIB_SPEED, (dist - RHIB_CLAMP_DIST) / 64);
        rx += _vFwd.x * spd * dt; rz += _vFwd.z * spd * dt;
        model.wake.scale.y = THREE.MathUtils.lerp(0.65, 1.25, spd / RHIB_SPEED); model.wake.visible = true;
      }
    } else if (phase === 'EVADED_CIRCLE') {
      circleTimer += dt; heading += circleDir * 0.72 * dt;
      _vFwd.set(-Math.sin(heading), 0, -Math.cos(heading));
      rx += _vFwd.x * 9.5 * dt; rz += _vFwd.z * 9.5 * dt;
      model.wake.scale.y = 0.55; model.wake.visible = circleTimer < RHIB_EVADE_CIRCLE_SEC * 0.85;
      if (circleTimer >= RHIB_EVADE_CIRCLE_SEC) { phase = 'IDLE'; shipId = ''; model.root.visible = false; }
    } else if (phase === 'CLAMPED') {
      rx = sp.x + Math.cos(subHeading) * 5.4; rz = sp.z - Math.sin(subHeading) * 5.4;
      heading = subHeading; model.wake.visible = false;
    }

    if (phase !== 'IDLE') {
      const waveY = getWaveHeight(rx, rz, elapsed);
      model.root.position.set(rx, Math.max(-0.2, waveY + 0.06 + Math.sin(elapsed * 3.1) * 0.08), rz);
      model.root.rotation.order = 'YXZ';
      model.root.rotation.set(Math.sin(elapsed * 2.4) * 0.05, heading, Math.cos(elapsed * 2.1) * 0.06);
    }
    status.phase = phase; status.distM = Math.round(lastDist); status.bearingDeg = Math.round(lastBearing);
    status.shipId = shipId; status.evadeProgress01 = Math.min(1, depth / RHIB_DEEP_EVADE_DEPTH);
    return status;
  }

  function releaseClamp() { if (phase === 'CLAMPED') { phase = 'IDLE'; shipId = ''; model.root.visible = false; } }
  function reset() {
    phase = 'IDLE'; shipId = ''; age = 0; circleTimer = 0; clampedOnce = false; suppressAutoLaunch = false;
    model.root.visible = false; status.phase = 'IDLE'; status.distM = 999; status.evadeProgress01 = 0;
  }
  function dispose() { unsubSunk(); scene.remove(model.root); model.dispose(); }
  return {
    launchFrom, update, releaseClamp, reset, dispose,
    setSuppressAutoLaunch: (on: boolean) => { suppressAutoLaunch = on; },
    getPhase: () => phase, getStatus: () => status,
    getWorldPos: (out: THREE.Vector3) => out.set(rx, 0, rz),
    allowAnotherRaid: () => { clampedOnce = false; },
  };
}
