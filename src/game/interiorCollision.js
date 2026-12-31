import * as THREE from 'three';

const PLAYER_RADIUS = 0.34;
const HULL_MAX_X = 2.56;
const BOW_WALL_Z = -15.65;
const AFT_WALL_Z = 21.65;

/**
 * Exact solid AABB colliders [minX, maxX, minZ, maxZ] matching every bulkhead,
 * doorway jamb, console, spare torpedo rack, bunk, table, generator, shaft,
 * armory gun rack, and escape pod bay leaving every floor area walkable.
 */
const SOLID_BOXES = [
  // Forward watertight bulkhead at Z = -6.2 (clear central doorway: X in [-0.76, +0.76])
  [-3.0, -0.76, -6.38, -6.02],
  [0.76, 3.0, -6.38, -6.02],

  // Aft watertight bulkhead at Z = +4.2 (clear central doorway: X in [-0.76, +0.76])
  [-3.0, -0.76, 4.02, 4.38],
  [0.76, 3.0, 4.02, 4.38],

  // Escape Bay bulkhead at Z = +14.2 (clear central doorway: X in [-0.76, +0.76])
  [-3.0, -0.76, 14.02, 14.38],
  [0.76, 3.0, 14.02, 14.38],

  // Forward Torpedo Room: bow breech bank + port & starboard spare torpedo cradles
  [-1.18, 1.18, -15.8, -15.18],
  [-2.7, -1.64, -13.87, -8.4],
  [1.64, 2.7, -13.87, -8.4],

  // Control Room (CIC): helm/chairs, ballast desk, port sonar & starboard fire-control consoles
  [0.87, 2.35, -5.24, -3.6],
  [-2.35, -1.01, -5.24, -4.46],
  [-2.8, -1.96, -2.9, 0.3],
  [1.94, 2.8, -2.9, 0.3],

  // Aft Crew Quarters & Engine Room: bunks, mess table, twin diesel generators & clear shaft rail
  [-2.8, -1.77, 5.05, 7.35],
  [1.64, 2.8, 5.22, 7.18],
  [-2.8, -1.22, 9.15, 13.25],
  [1.22, 2.8, 9.15, 13.25],
  [-0.38, 0.38, 10.15, 12.85],

  // Escape Bay & Armory: port gun rack, starboard O2 bench, aft 4-pod launch row (clear of open canopies)
  [-2.7, -1.92, 15.5, 18.4],
  [1.92, 2.7, 15.7, 18.1],
  [-2.6, 2.6, 18.80, 21.8],
];

// Circular solid obstacles [cx, cz, radius]
const SOLID_CIRCLES = [
  [0, -1.4, 0.56], // Central periscope mast & raised optical well
];

function pushOutOfBox(pos, box) {
  const [minX, maxX, minZ, maxZ] = box;
  const cx = THREE.MathUtils.clamp(pos.x, minX, maxX);
  const cz = THREE.MathUtils.clamp(pos.z, minZ, maxZ);
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const distSq = dx * dx + dz * dz;

  if (distSq >= PLAYER_RADIUS * PLAYER_RADIUS) return;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = PLAYER_RADIUS - dist;
    pos.x += (dx / dist) * push;
    pos.z += (dz / dist) * push;
    return;
  }

  // Fallback if center ever overlaps box interior: eject along shortest face normal
  const dLeft = pos.x - minX;
  const dRight = maxX - pos.x;
  const dFront = pos.z - minZ;
  const dBack = maxZ - pos.z;
  const minD = Math.min(dLeft, dRight, dFront, dBack);
  if (minD === dLeft) pos.x = minX - PLAYER_RADIUS;
  else if (minD === dRight) pos.x = maxX + PLAYER_RADIUS;
  else if (minD === dFront) pos.z = minZ - PLAYER_RADIUS;
  else pos.z = maxZ + PLAYER_RADIUS;
}

function pushOutOfCircle(pos, circle) {
  const [cx, cz, rad] = circle;
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const minDist = rad + PLAYER_RADIUS;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    pos.x = cx + (dx / dist) * minDist;
    pos.z = cz + (dz / dist) * minDist;
  } else {
    pos.x = cx + minDist;
  }
}

/**
 * Resolves solid physical movement from (prevX, prevZ) to (targetX, targetZ)
 * using sub-stepped circle-vs-AABB/circle projection so walls block cleanly
 * without doorway teleportation and every open interior space is walkable.
 * @param {number} prevX
 * @param {number} prevZ
 * @param {number} targetX
 * @param {number} targetZ
 * @param {number[] | null} [closedDoorZs]
 */
export function resolveInteriorMove(prevX, prevZ, targetX, targetZ, closedDoorZs = null) {
  const pos = { x: prevX, z: prevZ };
  const moveDist = Math.hypot(targetX - prevX, targetZ - prevZ);
  const steps = Math.max(1, Math.min(4, Math.ceil(moveDist / 0.14)));
  const stepX = (targetX - prevX) / steps;
  const stepZ = (targetZ - prevZ) / steps;
  const maxX = HULL_MAX_X - PLAYER_RADIUS;
  const minZ = BOW_WALL_Z + PLAYER_RADIUS;
  const maxZ = AFT_WALL_Z - PLAYER_RADIUS;

  for (let s = 0; s < steps; s++) {
    pos.x += stepX;
    pos.z += stepZ;
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < SOLID_BOXES.length; i++) pushOutOfBox(pos, SOLID_BOXES[i]);
      if (closedDoorZs) {
        for (let i = 0; i < closedDoorZs.length; i++) {
          const dz = closedDoorZs[i];
          pushOutOfBox(pos, [-0.82, 0.82, dz - 0.16, dz + 0.16]);
        }
      }
      for (let i = 0; i < SOLID_CIRCLES.length; i++) pushOutOfCircle(pos, SOLID_CIRCLES[i]);
      pos.x = THREE.MathUtils.clamp(pos.x, -maxX, maxX);
      pos.z = THREE.MathUtils.clamp(pos.z, minZ, maxZ);
    }
  }

  return pos;
}
