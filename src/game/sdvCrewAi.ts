import * as THREE from 'three';

interface CrewUnit {
  id: number;
  root: THREE.Group;
  prop: THREE.Mesh;
  pos: THREE.Vector3;
  yaw: number;
  speed: number;
  laneOffset: number;
  holding: boolean;
  phase: number;
}

export interface SdvCrewAiOptions {
  onFirstAtLadder?: (line: string) => void;
}

export interface SdvCrewAiApi {
  launch: (origin: THREE.Vector3, target: THREE.Vector3, botCount?: number) => void;
  update: (dt: number, elapsed: number, targetPos: THREE.Vector3, playerDistToTarget: number, hazardPos?: THREE.Vector3 | null) => void;
  hideAll: () => void;
  isHolding: () => boolean;
  dispose: () => void;
}

const MAX_BOTS = 3;
const HOLD_DIST = 8.5;
const _dir = new THREE.Vector3();
const _target = new THREE.Vector3();

/**
 * Independent world-space AI crewmates riding compact SDV scooters.
 * Unparented from the player camera: each unit steers autonomously along a
 * staggered flanking lane toward the target warship ladder, swerves around
 * nearby depth charges, and holds in a ready circle beside the ladder.
 */
export function createSdvCrewAi(scene: THREE.Scene, options: SdvCrewAiOptions = {}): SdvCrewAiApi {
  const hullGeo = new THREE.CapsuleGeometry(0.24, 1.15, 4, 8);
  const diverGeo = new THREE.BoxGeometry(0.28, 0.24, 0.56);
  const propGeo = new THREE.BoxGeometry(0.36, 0.06, 0.06);

  const hullMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.42, metalness: 0.35 });
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 });
  const propMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35, metalness: 0.7 });

  const units: CrewUnit[] = [];
  let active = false;
  let announcedLadder = false;

  for (let i = 0; i < MAX_BOTS; i += 1) {
    const root = new THREE.Group();
    root.visible = false;
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.rotation.x = Math.PI * 0.5;
    const diver = new THREE.Mesh(diverGeo, gearMat);
    diver.position.set(0, 0.2, -0.08);
    const prop = new THREE.Mesh(propGeo, propMat);
    prop.position.set(0, 0, -0.78);
    root.add(hull, diver, prop);
    scene.add(root);

    units.push({
      id: i,
      root,
      prop,
      pos: new THREE.Vector3(),
      yaw: 0,
      speed: 5.8 + i * 0.55,
      laneOffset: (i - 1) * 4.5,
      holding: false,
      phase: i * 2.1,
    });
  }

  function launch(origin: THREE.Vector3, target: THREE.Vector3, botCount = MAX_BOTS): void {
    active = true;
    announcedLadder = false;
    const count = Math.max(0, Math.min(MAX_BOTS, botCount));
    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const baseYaw = Math.atan2(dx, dz);

    for (let i = 0; i < MAX_BOTS; i += 1) {
      const u = units[i];
      u.holding = false;
      if (i >= count) {
        u.root.visible = false;
        continue;
      }
      u.pos.set(origin.x + (i - 1) * 2.4, origin.y - 0.8 - i * 0.35, origin.z + (i - 1) * 1.4);
      u.yaw = baseYaw;
      u.root.position.copy(u.pos);
      u.root.rotation.set(0, baseYaw, 0);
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
      if (dist <= HOLD_DIST + 1.5) {
        if (!u.holding) {
          u.holding = true;
          if (!announcedLadder) {
            announcedLadder = true;
            options.onFirstAtLadder?.('Helm: At the hull ladder — holding position for you, Captain!');
          }
        }
      } else if (playerDistToTarget < HOLD_DIST + 3) {
        u.holding = false;
      }

      if (u.holding) {
        // Gentle ready circle beside the boarding ladder
        const ang = elapsed * 0.45 + u.phase;
        _target.set(
          targetPos.x + Math.cos(ang) * HOLD_DIST,
          targetPos.y - 1.4 + Math.sin(elapsed * 1.8 + u.phase) * 0.25,
          targetPos.z + Math.sin(ang) * HOLD_DIST,
        );
      } else {
        // Staggered flanking lane toward the enemy warship ladder
        _target.set(
          targetPos.x + u.laneOffset,
          targetPos.y - 1.8 + Math.sin(elapsed * 1.6 + u.phase) * 0.28,
          targetPos.z,
        );
      }

      _dir.subVectors(_target, u.pos);
      const len = _dir.length() || 1;
      _dir.divideScalar(len);

      // Smoothly swerve away from nearby depth charges / blasts
      if (hazardPos) {
        const hx = u.pos.x - hazardPos.x;
        const hz = u.pos.z - hazardPos.z;
        const hDistSq = hx * hx + hz * hz;
        if (hDistSq < 196 && hDistSq > 0.01) {
          const inv = 1 / Math.sqrt(hDistSq);
          _dir.x += hx * inv * 0.9;
          _dir.z += hz * inv * 0.9;
          _dir.normalize();
        }
      }

      const desiredSpeed = u.holding ? 2.2 : (playerDistToTarget < dist ? u.speed * 1.32 : u.speed);
      const targetYaw = Math.atan2(_dir.x, _dir.z);
      let diff = targetYaw - u.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      u.yaw += diff * Math.min(1, clampedDt * 4.5);

      u.pos.addScaledVector(_dir, desiredSpeed * clampedDt);
      u.root.position.copy(u.pos);
      u.root.rotation.y = u.yaw;
      u.root.rotation.z = THREE.MathUtils.clamp(-diff * 0.45, -0.32, 0.32);
      u.prop.rotation.z += clampedDt * (u.holding ? 9 : 22);
    }
  }

  function hideAll(): void {
    active = false;
    announcedLadder = false;
    for (let i = 0; i < units.length; i += 1) {
      units[i].root.visible = false;
      units[i].holding = false;
    }
  }

  function dispose(): void {
    hideAll();
    for (let i = 0; i < units.length; i += 1) scene.remove(units[i].root);
    hullGeo.dispose(); diverGeo.dispose(); propGeo.dispose();
    hullMat.dispose(); gearMat.dispose(); propMat.dispose();
  }

  return {
    launch,
    update,
    hideAll,
    isHolding: () => units.some((u) => u.root.visible && u.holding),
    dispose,
  };
}
