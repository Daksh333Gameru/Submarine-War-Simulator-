import * as THREE from 'three';
import { createDiverRig, updateDiverAnim, releaseDiverSharedAssets, type DiverRig } from '../models/diverModel.ts';

interface CrewUnit {
  id: number;
  root: THREE.Group;
  prop: THREE.Mesh;
  diver: DiverRig;
  pos: THREE.Vector3;
  yaw: number;
  speed: number;
  laneOffset: number;
  holding: boolean;
  phase: number;
}

export interface SdvCrewAiOptions { onFirstAtLadder?: (line: string) => void; }
export interface SdvCrewAiApi {
  launch: (origin: THREE.Vector3, playerYaw: number, target: THREE.Vector3, botCount?: number) => void;
  update: (dt: number, elapsed: number, targetPos: THREE.Vector3, playerDistToTarget: number, hazardPos?: THREE.Vector3 | null) => void;
  hideAll: () => void;
  isHolding: () => boolean;
  dispose: () => void;
}

const MAX_BOTS = 3, HOLD_DIST = 9.0, BUBBLES = 36;
const _dir = new THREE.Vector3(), _target = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

/**
 * Clearly visible, independent world-space AI crewmates riding lit yellow
 * SDV dive scooters with articulated scuba divers gripping the rear handles.
 */
export function createSdvCrewAi(scene: THREE.Scene, options: SdvCrewAiOptions = {}): SdvCrewAiApi {
  const hullGeo = new THREE.CapsuleGeometry(0.32, 1.45, 5, 8); hullGeo.rotateX(Math.PI * 0.5);
  const handleGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.58, 6); handleGeo.rotateZ(Math.PI * 0.5);
  const lampGeo = new THREE.SphereGeometry(0.14, 8, 6);
  const propGeo = new THREE.BoxGeometry(0.54, 0.09, 0.09);
  const bGeo = new THREE.SphereGeometry(0.065, 5, 4);

  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.25, emissive: 0x92400e, emissiveIntensity: 0.45 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.65 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xe0f7ff });
  const bMat = new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.42, depthWrite: false });

  const bubbles = new THREE.InstancedMesh(bGeo, bMat, BUBBLES);
  bubbles.frustumCulled = false; bubbles.visible = false; scene.add(bubbles);

  const units: CrewUnit[] = [];
  const spawnSlots: readonly [number, number, number][] = [[-4.2, 6.2, -0.35], [4.2, 7.6, -0.15], [1.6, 9.6, 0.35]];
  let active = false, announcedLadder = false;

  for (let i = 0; i < MAX_BOTS; i += 1) {
    const root = new THREE.Group(); root.visible = false;
    const hull = new THREE.Mesh(hullGeo, hullMat);
    const rearHandle = new THREE.Mesh(handleGeo, handleMat); rearHandle.position.set(0, 0.24, -0.68);
    const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(0, 0.08, 1.02);
    const prop = new THREE.Mesh(propGeo, lampMat); prop.position.set(0, 0, -1.02);
    const diver = createDiverRig(0.95);
    diver.root.position.set(0, 0.28, -1.10);
    root.add(hull, rearHandle, lamp, prop, diver.root);
    root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    scene.add(root);

    units.push({ id: i, root, prop, diver, pos: new THREE.Vector3(), yaw: 0, speed: 10.6 + i * 0.55, laneOffset: (i - 1) * 4.4, holding: false, phase: i * 2.1 });
  }

  function launch(origin: THREE.Vector3, playerYaw: number, target: THREE.Vector3, botCount = MAX_BOTS): void {
    active = true; announcedLadder = false; bubbles.visible = true;
    const count = Math.max(0, Math.min(MAX_BOTS, botCount));
    const fwdX = -Math.sin(playerYaw), fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw), rightZ = -Math.sin(playerYaw);
    const baseYaw = Math.atan2(target.x - origin.x, target.z - origin.z);

    for (let i = 0; i < MAX_BOTS; i += 1) {
      const u = units[i]; u.holding = false;
      if (i >= count) { u.root.visible = false; continue; }
      const [rx, fx, dy] = spawnSlots[i];
      u.pos.set(origin.x + rightX * rx + fwdX * fx, origin.y + dy, origin.z + rightZ * rx + fwdZ * fx);
      u.yaw = baseYaw; u.root.position.copy(u.pos); u.root.rotation.set(0, baseYaw, 0); u.root.visible = true;
    }
  }

  function update(dt: number, elapsed: number, targetPos: THREE.Vector3, playerDistToTarget: number, hazardPos?: THREE.Vector3 | null): void {
    if (!active) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    for (let i = 0; i < units.length; i += 1) {
      const u = units[i]; if (!u.root.visible) continue;
      const dist = u.pos.distanceTo(targetPos);
      if (dist <= HOLD_DIST + 2.0) {
        if (!u.holding) {
          u.holding = true;
          if (!announcedLadder) { announcedLadder = true; options.onFirstAtLadder?.('Helm: At the hull ladder — holding position for you, Captain!'); }
        }
      } else if (playerDistToTarget < HOLD_DIST + 3) u.holding = false;

      if (u.holding) {
        const ang = elapsed * 0.55 + u.phase;
        _target.set(targetPos.x + Math.cos(ang) * HOLD_DIST, targetPos.y - 1.4 + Math.sin(elapsed * 1.9 + u.phase) * 0.3, targetPos.z + Math.sin(ang) * HOLD_DIST);
      } else {
        _target.set(targetPos.x + u.laneOffset, targetPos.y - 2.2 + Math.sin(elapsed * 1.7 + u.phase) * 0.35, targetPos.z);
      }
      _dir.subVectors(_target, u.pos); _dir.divideScalar(_dir.length() || 1);
      if (hazardPos) {
        const hx = u.pos.x - hazardPos.x, hz = u.pos.z - hazardPos.z, hDistSq = hx * hx + hz * hz;
        if (hDistSq < 196 && hDistSq > 0.01) { const inv = 1 / Math.sqrt(hDistSq); _dir.x += hx * inv * 0.9; _dir.z += hz * inv * 0.9; _dir.normalize(); }
      }
      // Pace ahead/alongside player so they stay visibly in the water ahead of you
      const desiredSpeed = u.holding ? 2.4 : (playerDistToTarget < dist + 2 ? 15.8 : u.speed);
      const targetYaw = Math.atan2(_dir.x, _dir.z);
      let diff = targetYaw - u.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      u.yaw += diff * Math.min(1, clampedDt * 4.5);
      u.pos.addScaledVector(_dir, desiredSpeed * clampedDt);
      u.root.position.copy(u.pos); u.root.rotation.y = u.yaw;
      u.root.rotation.z = THREE.MathUtils.clamp(-diff * 0.45, -0.32, 0.32);
      u.prop.rotation.z += clampedDt * (u.holding ? 10 : 24);
      updateDiverAnim(u.diver, u.holding ? 0.28 : 1.0, elapsed, u.phase);
    }

    _q.identity();
    for (let i = 0; i < BUBBLES; i += 1) {
      const u = units[i % MAX_BOTS];
      if (!u.root.visible) { _v.set(0, -999, 0); _s.setScalar(0.001); }
      else {
        const p = (elapsed * 1.45 + i / BUBBLES) % 1;
        _v.set(u.pos.x - Math.sin(u.yaw) * (0.78 + p * 1.2), u.pos.y + 0.42 + p * 1.45, u.pos.z - Math.cos(u.yaw) * (0.78 + p * 1.2));
        _s.setScalar((1 - p) * 1.15);
      }
      _m4.compose(_v, _q, _s); bubbles.setMatrixAt(i, _m4);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  }

  function hideAll(): void { active = false; announcedLadder = false; bubbles.visible = false; for (let i = 0; i < units.length; i += 1) { units[i].root.visible = false; units[i].holding = false; } }
  function dispose(): void {
    hideAll(); scene.remove(bubbles); bubbles.dispose();
    for (let i = 0; i < units.length; i += 1) scene.remove(units[i].root);
    releaseDiverSharedAssets();
    hullGeo.dispose(); handleGeo.dispose(); lampGeo.dispose(); propGeo.dispose(); bGeo.dispose();
    hullMat.dispose(); handleMat.dispose(); lampMat.dispose(); bMat.dispose();
  }
  return { launch, update, hideAll, isHolding: () => units.some((u) => u.root.visible && u.holding), dispose };
}
