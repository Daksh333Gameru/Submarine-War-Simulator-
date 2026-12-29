import * as THREE from 'three';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts';

interface CrewUnit {
  id: number;
  root: THREE.Group;
  pod: EscapeCapsuleModel;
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
const _dir = new THREE.Vector3(), _target = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

/**
 * Independent world-space AI crewmates piloting pressurized POD 01-04
 * escape capsules with glowing LED rings, thruster plumes, and feathered bubble trails.
 */
export function createSdvCrewAi(scene: THREE.Scene, options: SdvCrewAiOptions = {}): SdvCrewAiApi {
  const bGeo = new THREE.PlaneGeometry(0.28, 0.28);
  const bTex = acquireSoftParticleTex();
  const bMat = new THREE.MeshBasicMaterial({
    map: bTex, color: 0xcffafe, transparent: true, opacity: 0.45,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const ringGeo = new THREE.TorusGeometry(0.46, 0.024, 6, 20);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8, transparent: true, opacity: 0.72,
  });

  const bubbles = new THREE.InstancedMesh(bGeo, bMat, BUBBLES);
  bubbles.frustumCulled = false;
  bubbles.visible = false;
  scene.add(bubbles);

  const units: CrewUnit[] = [];
  const spawnSlots: readonly [number, number, number][] = [
    [-4.6, 6.8, -0.35],
    [4.6, 8.2, -0.15],
    [1.8, 10.4, 0.35],
  ];
  let active = false, announcedLadder = false;

  for (let i = 0; i < MAX_BOTS; i += 1) {
    const root = new THREE.Group();
    root.name = `ai_escape_pod_0${i + 2}`;
    root.visible = false;

    // Orient vertical escapeCapsuleModel horizontally: nose (+Y) -> forward (+Z), thruster (-Y) -> aft (-Z)
    const pod = createEscapeCapsuleModel(1.05);
    pod.setDoorOpen(0);
    pod.setStatus('launch');
    pod.root.rotation.x = Math.PI * 0.5;
    pod.root.position.set(0, 0, -1.05);

    const ledRing = new THREE.Mesh(ringGeo, ringMat);
    ledRing.position.set(0, 0, -0.25);

    root.add(pod.root, ledRing);
    root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    scene.add(root);

    units.push({
      id: i, root, pod, pos: new THREE.Vector3(), yaw: 0,
      speed: 10.6 + i * 0.55, laneOffset: (i - 1) * 4.6, holding: false, phase: i * 2.1,
    });
  }

  function launch(origin: THREE.Vector3, playerYaw: number, target: THREE.Vector3, botCount = MAX_BOTS): void {
    active = true;
    announcedLadder = false;
    bubbles.visible = true;
    const count = Math.max(0, Math.min(MAX_BOTS, botCount));
    const fwdX = -Math.sin(playerYaw), fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw), rightZ = -Math.sin(playerYaw);
    const baseYaw = Math.atan2(target.x - origin.x, target.z - origin.z);

    for (let i = 0; i < MAX_BOTS; i += 1) {
      const u = units[i];
      u.holding = false;
      if (i >= count) { u.root.visible = false; continue; }
      const [rx, fx, dy] = spawnSlots[i];
      u.pos.set(origin.x + rightX * rx + fwdX * fx, origin.y + dy, origin.z + rightZ * rx + fwdZ * fx);
      u.yaw = baseYaw;
      u.root.position.copy(u.pos);
      u.root.rotation.set(0, baseYaw, 0);
      u.pod.setStatus('launch');
      u.pod.setDoorOpen(0);
      u.root.visible = true;
    }
  }

  function update(dt: number, elapsed: number, targetPos: THREE.Vector3, playerDistToTarget: number, hazardPos?: THREE.Vector3 | null): void {
    if (!active) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    for (let i = 0; i < units.length; i += 1) {
      const u = units[i];
      if (!u.root.visible) continue;
      const dist = u.pos.distanceTo(targetPos);
      if (dist <= HOLD_DIST + 2.0) {
        if (!u.holding) {
          u.holding = true;
          u.pod.setStatus('armed');
          if (!announcedLadder) {
            announcedLadder = true;
            options.onFirstAtLadder?.('Helm: At the hull ladder — holding position for you, Captain!');
          }
        }
      } else if (playerDistToTarget < HOLD_DIST + 3) {
        u.holding = false;
        u.pod.setStatus('launch');
      }

      if (u.holding) {
        const ang = elapsed * 0.55 + u.phase;
        _target.set(
          targetPos.x + Math.cos(ang) * HOLD_DIST,
          targetPos.y - 1.4 + Math.sin(elapsed * 1.9 + u.phase) * 0.3,
          targetPos.z + Math.sin(ang) * HOLD_DIST,
        );
      } else {
        _target.set(
          targetPos.x + u.laneOffset,
          targetPos.y - 2.2 + Math.sin(elapsed * 1.7 + u.phase) * 0.35,
          targetPos.z,
        );
      }
      _dir.subVectors(_target, u.pos);
      _dir.divideScalar(_dir.length() || 1);
      if (hazardPos) {
        const hx = u.pos.x - hazardPos.x, hz = u.pos.z - hazardPos.z;
        const hDistSq = hx * hx + hz * hz;
        if (hDistSq < 196 && hDistSq > 0.01) {
          const inv = 1 / Math.sqrt(hDistSq);
          _dir.x += hx * inv * 0.9;
          _dir.z += hz * inv * 0.9;
          _dir.normalize();
        }
      }
      const desiredSpeed = u.holding ? 2.4 : (playerDistToTarget < dist + 2 ? 15.8 : u.speed);
      const targetYaw = Math.atan2(_dir.x, _dir.z);
      let diff = targetYaw - u.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      u.yaw += diff * Math.min(1, clampedDt * 4.5);
      u.pos.addScaledVector(_dir, desiredSpeed * clampedDt);
      u.root.position.copy(u.pos);
      u.root.rotation.y = u.yaw;
      u.root.rotation.z = THREE.MathUtils.clamp(-diff * 0.42, -0.28, 0.28);
      u.root.rotation.x = Math.sin(elapsed * 1.8 + u.phase) * 0.04;
      if (!u.holding) {
        const pulse = 0.68 + Math.sin(elapsed * 14 + u.phase) * 0.22;
        u.pod.thrustMat.opacity = pulse;
        u.pod.thrustPlume.scale.set(0.85, 0.55 + Math.sin(elapsed * 18 + u.phase) * 0.14, 0.85);
      }
    }

    _q.identity();
    for (let i = 0; i < BUBBLES; i += 1) {
      const u = units[i % MAX_BOTS];
      if (!u.root.visible) { _v.set(0, -999, 0); _s.setScalar(0.001); }
      else {
        const p = (elapsed * 1.4 + i / BUBBLES) % 1;
        _v.set(
          u.pos.x - Math.sin(u.yaw) * (1.15 + p * 1.6),
          u.pos.y + Math.sin(p * 3.1 + i) * 0.18 + p * 1.1,
          u.pos.z - Math.cos(u.yaw) * (1.15 + p * 1.6),
        );
        _s.setScalar((1 - p) * 1.6 + 0.35);
      }
      _m4.compose(_v, _q, _s);
      bubbles.setMatrixAt(i, _m4);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  }

  function hideAll(): void {
    active = false;
    announcedLadder = false;
    bubbles.visible = false;
    for (let i = 0; i < units.length; i += 1) {
      units[i].root.visible = false;
      units[i].holding = false;
    }
  }

  function dispose(): void {
    hideAll();
    scene.remove(bubbles);
    bubbles.dispose();
    for (let i = 0; i < units.length; i += 1) {
      scene.remove(units[i].root);
      units[i].pod.dispose();
    }
    releaseSoftParticleTex();
    bGeo.dispose(); bMat.dispose(); ringGeo.dispose(); ringMat.dispose();
  }

  return {
    launch, update, hideAll,
    isHolding: () => units.some((u) => u.root.visible && u.holding),
    dispose,
  };
}
