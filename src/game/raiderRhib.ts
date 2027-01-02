import * as THREE from 'three';
import { onWarshipSunk } from './warshipDamageState.ts';
import { getWaveHeight } from './ocean.js';
import { getHullSteelMat, getGunmetalMat } from '../materials/navalPbr.ts';
import { getRelativeSide, type RelativeSide } from '../ui/plainLabels.ts';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';

export type RhibPhase = 'IDLE' | 'APPROACHING' | 'SEARCHING' | 'DISENGAGED' | 'CLAMPED';
export interface RhibStatus {
  phase: RhibPhase; distM: number; bearingDeg: number; relDeg: number; sideLabel: RelativeSide;
  searchTimeLeft: number; shipId: string; evadeProgress01: number;
}
export interface RaiderRhibCallbacks {
  canLaunch?: () => boolean;
  onLaunch?: (shipId: string, x: number, z: number) => void;
  onSearchStart?: () => void;
  onRelock?: () => void;
  onDisengaged?: () => void;
  onClamp?: () => void;
}
export const RHIB_DEEP_EVADE_DEPTH = 12.0;
const RHIB_RELOCK_DEPTH = 10.0;
const RHIB_RELOCK_DIST = 350.0;
const RHIB_DISENGAGE_DIST = 550.0;
const RHIB_SEARCH_SEC = 28.0;
const RHIB_SPEED = 24.5, RHIB_CLAMP_DIST = 26.0, RHIB_SPAWN_OFFSET = 22.0;
const _vFwd = new THREE.Vector3();
const _wakeMat = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });

function buildRhibMesh() {
  const disposables: Array<{ dispose: () => void }> = [];
  const rigs: SoldierRig[] = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const root = new THREE.Group(); root.name = 'enemy_raider_rhib'; root.visible = false;
  const tubeMat = trk(new THREE.MeshStandardMaterial({ color: 0x2a3136, roughness: 0.82, metalness: 0.14 }));
  const hullMat = getHullSteelMat({ color: 0x454f56, roughness: 0.66, metalness: 0.56 });
  const gunMat = getGunmetalMat({ color: 0x20272e, roughness: 0.46, metalness: 0.78 });
  const accentMat = trk(new THREE.MeshStandardMaterial({ color: 0x9b2f2a, roughness: 0.56, metalness: 0.22 }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(trk(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); root.add(m); return m;
  };
  add(new THREE.BoxGeometry(2.15, 0.48, 5.4), hullMat, 0, 0.18, 0.3);
  add(new THREE.ConeGeometry(1.15, 2.0, 4), hullMat, 0, 0.25, -3.15, -Math.PI / 2, Math.PI / 4, 0);
  add(new THREE.CylinderGeometry(0.42, 0.42, 5.6, 10), tubeMat, -1.25, 0.42, 0.35, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.42, 0.42, 5.6, 10), tubeMat, 1.25, 0.42, 0.35, Math.PI / 2);
  add(new THREE.TorusGeometry(1.25, 0.40, 8, 14, Math.PI), tubeMat, 0, 0.42, -2.4, Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.14, 0.22, 2.4), accentMat, -1.64, 0.48, 0.6);
  add(new THREE.BoxGeometry(0.14, 0.22, 2.4), accentMat, 1.64, 0.48, 0.6);
  add(new THREE.BoxGeometry(0.68, 0.85, 0.68), gunMat, 0, 0.72, 3.15);
  add(new THREE.BoxGeometry(0.85, 0.92, 0.55), gunMat, 0, 0.86, 0.2);
  for (const [sx, sz, sYaw] of [[-0.58, -1.1, -0.18], [0.58, -1.1, 0.18], [-0.58, 1.25, -0.1], [0.58, 1.25, 0.1]] as const) {
    const r = createSoldierRig('enemy');
    r.leftThigh.visible = false; r.rightThigh.visible = false;
    r.torso.rotation.x = 0.12;
    r.rightArm.rotation.set(-0.72, -0.18, 0.16); r.rightForearm.rotation.x = -0.82;
    r.leftArm.rotation.set(-0.82, 0.34, -0.2); r.leftForearm.rotation.x = -0.74;
    r.muzzleMat.opacity = 0;
    r.root.scale.setScalar(0.86);
    r.root.position.set(sx, -0.18, sz);
    r.root.rotation.set(0, Math.PI + sYaw, 0);
    root.add(r.root); rigs.push(r);
  }
  const wakeGeo = trk(new THREE.PlaneGeometry(3.2, 13.5)); wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(wakeGeo, _wakeMat); wake.position.set(0, 0.06, 9.2); root.add(wake);
  return { root, wake, dispose: () => { rigs.forEach((r) => r.dispose()); disposables.forEach((d) => d.dispose()); } };
}

/**
 * Persistent 3-state Enemy Boarding RHIB (APPROACHING -> SEARCHING -> DISENGAGED).
 * Vector points sub -> boat to match Periscope compass bearing exactly (000 deg ahead).
 */
export function createRaiderRhib(scene: THREE.Scene, cb: RaiderRhibCallbacks = {}) {
  const model = buildRhibMesh(); scene.add(model.root);
  let phase: RhibPhase = 'IDLE', shipId = '', rx = 0, rz = 0, heading = 0;
  let lastKnownX = 0, lastKnownZ = 0, searchTimer = 0, circleAngle = 0, circleDir = 1;
  let suppressAutoLaunch = false, clampedOnce = false;
  const status: RhibStatus = { phase: 'IDLE', distM: 999, bearingDeg: 0, relDeg: 0, sideLabel: 'Front', searchTimeLeft: 0, shipId: '', evadeProgress01: 0 };

  function launchFrom(x: number, z: number, id: string, subPos?: { x: number; z: number }): boolean {
    if ((phase !== 'IDLE' && phase !== 'DISENGAGED') || clampedOnce || (cb.canLaunch && !cb.canLaunch())) return false;
    const dx = subPos ? subPos.x - x : 1, dz = subPos ? subPos.z - z : 0;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    rx = x + (dx / len) * RHIB_SPAWN_OFFSET; rz = z + (dz / len) * RHIB_SPAWN_OFFSET;
    lastKnownX = subPos ? subPos.x : rx; lastKnownZ = subPos ? subPos.z : rz;
    heading = Math.atan2(-dx, -dz); shipId = id; phase = 'APPROACHING'; searchTimer = 0;
    circleDir = Math.random() < 0.5 ? 1 : -1;
    model.root.visible = true; model.root.position.set(rx, 0.05, rz); model.root.rotation.set(0, heading, 0);
    cb.onLaunch?.(shipId, rx, rz); return true;
  }

  const unsubSunk = onWarshipSunk((pos, id) => { if (!suppressAutoLaunch) launchFrom(pos.x, pos.z, id); });

  function steerToward(tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - rx, dz = tz - rz;
    let dYaw = Math.atan2(-dx, -dz) - heading;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2; while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    heading += THREE.MathUtils.clamp(dYaw, -dt * 2.2, dt * 2.2);
    _vFwd.set(-Math.sin(heading), 0, -Math.cos(heading));
    rx += _vFwd.x * speed * dt; rz += _vFwd.z * speed * dt;
  }

  function update(dt: number, elapsed: number, subState: any, allowChase = true): RhibStatus {
    if (phase === 'IDLE' || phase === 'DISENGAGED') {
      status.phase = phase; status.distM = 999; status.searchTimeLeft = 0; status.evadeProgress01 = 0; status.shipId = '';
      return status;
    }
    const sp = subState.position, depth = subState.depth || 0, subHeading = subState.heading || 0;
    // Direction FROM submarine TO enemy boat (matches Periscope bearing convention: 000 = North, 090 = East)
    const toBoatX = rx - sp.x, toBoatZ = rz - sp.z;
    const dist = Math.hypot(toBoatX, toBoatZ);
    const compassDeg = ((THREE.MathUtils.radToDeg(Math.atan2(toBoatX, -toBoatZ)) % 360) + 360) % 360;
    // Relative to submarine bow (0 = Front, 90 = Right, 180 = Behind, 270 = Left)
    const relDeg = ((THREE.MathUtils.radToDeg(Math.atan2(toBoatX, -toBoatZ) + subHeading) % 360) + 360) % 360;

    if (phase === 'APPROACHING') {
      lastKnownX = sp.x; lastKnownZ = sp.z;
      if (!allowChase || dist > RHIB_DISENGAGE_DIST + 160) {
        phase = 'DISENGAGED'; model.root.visible = false; cb.onDisengaged?.();
      } else if (depth >= RHIB_DEEP_EVADE_DEPTH) {
        phase = 'SEARCHING'; searchTimer = RHIB_SEARCH_SEC;
        circleAngle = Math.atan2(rz - lastKnownZ, rx - lastKnownX);
        cb.onSearchStart?.();
      } else if (dist <= RHIB_CLAMP_DIST) {
        phase = 'CLAMPED'; clampedOnce = true; cb.onClamp?.();
      } else {
        const spd = dist > 90 ? RHIB_SPEED : THREE.MathUtils.lerp(RHIB_SPEED * 0.65, RHIB_SPEED, (dist - RHIB_CLAMP_DIST) / 64);
        steerToward(sp.x, sp.z, spd, dt);
        model.wake.scale.y = THREE.MathUtils.lerp(0.65, 1.25, spd / RHIB_SPEED); model.wake.visible = true;
      }
    } else if (phase === 'SEARCHING') {
      searchTimer = Math.max(0, searchTimer - dt);
      if (depth < RHIB_RELOCK_DEPTH && dist < RHIB_RELOCK_DIST && allowChase) {
        phase = 'APPROACHING'; lastKnownX = sp.x; lastKnownZ = sp.z; cb.onRelock?.();
      } else if (searchTimer <= 0 || dist > RHIB_DISENGAGE_DIST || !allowChase) {
        phase = 'DISENGAGED'; shipId = ''; model.root.visible = false; cb.onDisengaged?.();
      } else {
        // Circle persistently around last known submarine position until timer expires or relock
        circleAngle += circleDir * 0.42 * dt;
        const orbX = lastKnownX + Math.cos(circleAngle) * 42;
        const orbZ = lastKnownZ + Math.sin(circleAngle) * 42;
        steerToward(orbX, orbZ, 11.5, dt);
        model.wake.scale.y = 0.62; model.wake.visible = true;
      }
    } else if (phase === 'CLAMPED') {
      rx = sp.x + Math.cos(subHeading) * 5.4; rz = sp.z - Math.sin(subHeading) * 5.4;
      heading = subHeading; model.wake.visible = false;
    }

    if (phase !== 'DISENGAGED') {
      const waveY = getWaveHeight(rx, rz, elapsed);
      model.root.position.set(rx, Math.max(-0.2, waveY + 0.06 + Math.sin(elapsed * 3.1) * 0.08), rz);
      model.root.rotation.order = 'YXZ';
      model.root.rotation.set(Math.sin(elapsed * 2.4) * 0.05, heading, Math.cos(elapsed * 2.1) * 0.06);
    }
    status.phase = phase; status.distM = Math.round(dist);
    status.bearingDeg = Math.round(compassDeg) % 360;
    status.relDeg = Math.round(relDeg) % 360;
    status.sideLabel = getRelativeSide(relDeg);
    status.searchTimeLeft = searchTimer;
    status.shipId = shipId;
    status.evadeProgress01 = Math.min(1, depth / RHIB_DEEP_EVADE_DEPTH);
    return status;
  }

  function releaseClamp() { if (phase === 'CLAMPED') { phase = 'IDLE'; shipId = ''; model.root.visible = false; } }
  function reset() {
    phase = 'IDLE'; shipId = ''; searchTimer = 0; clampedOnce = false; suppressAutoLaunch = false;
    model.root.visible = false; status.phase = 'IDLE'; status.distM = 999; status.searchTimeLeft = 0; status.evadeProgress01 = 0;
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
