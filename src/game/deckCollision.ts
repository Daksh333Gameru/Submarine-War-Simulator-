import type * as THREE from 'three';

const DECK_Y = 3.48;

export const DECK_CRATE_SLOTS: readonly [number, number][] = [
  [-2.0, 14.5], [1.9, 13.8], [-1.7, 8.2], [2.1, 7.6], [-1.9, 2.2], [1.8, 1.8],
];

interface HitRec { t: number; nx: number; ny: number; nz: number; }
const _best: HitRec = { t: 0, nx: 0, ny: 1, nz: 0 };

/** Exact slab intersection returning hit distance and outward face normal (zero allocations). */
function hitAabb(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number,
  rec: HitRec
): void {
  let tMin = 0.25, tMax = rec.t;
  let nx = 0, ny = 0, nz = 0;

  if (Math.abs(dx) < 1e-6) { if (ox < minX || ox > maxX) return; }
  else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv, t2 = (maxX - ox) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; nx = s; ny = 0; nz = 0; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return;
  }
  if (Math.abs(dy) < 1e-6) { if (oy < minY || oy > maxY) return; }
  else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv, t2 = (maxY - oy) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; nx = 0; ny = s; nz = 0; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return;
  }
  if (Math.abs(dz) < 1e-6) { if (oz < minZ || oz > maxZ) return; }
  else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv, t2 = (maxZ - oz) * inv, s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; nx = 0; ny = 0; nz = s; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return;
  }
  if (tMin >= 0.25 && tMin < rec.t && (nx !== 0 || ny !== 0 || nz !== 0)) {
    rec.t = tMin; rec.nx = nx; rec.ny = ny; rec.nz = nz;
  }
}

/** Exact vertical cylinder intersection matched strictly to visible funnel/cap geometry. */
function hitCylinderY(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cz: number, r: number, minY: number, maxY: number,
  rec: HitRec
): void {
  const rx = ox - cx, rz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-6) return;
  const b = 2 * (rx * dx + rz * dz);
  const c = rx * rx + rz * rz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return;
  const sq = Math.sqrt(disc);
  const inv = 1 / (2 * a);
  const t1 = (-b - sq) * inv;
  if (t1 >= 0.25 && t1 < rec.t) {
    const hy = oy + dy * t1;
    if (hy >= minY && hy <= maxY) {
      const invR = 1 / r;
      rec.t = t1; rec.nx = (ox + dx * t1 - cx) * invR; rec.ny = 0; rec.nz = (oz + dz * t1 - cz) * invR;
      return;
    }
  }
  const t2 = (-b + sq) * inv;
  if (t2 >= 0.25 && t2 < rec.t) {
    const hy = oy + dy * t2;
    if (hy >= minY && hy <= maxY) {
      const invR = 1 / r;
      rec.t = t2; rec.nx = (ox + dx * t2 - cx) * invR; rec.ny = 0; rec.nz = (oz + dz * t2 - cz) * invR;
    }
  }
}

/**
 * Tight analytical deck obstacle raycast matching 1:1 with visible 3D meshes in
 * targetShip.js, warshipBridge.ts, and deckHijack.ts. Eliminates ALL phantom
 * mid-air hit planes beside the smokestack, above the deckhouse/crates, and on deck edges.
 */
export function raycastDeckObstacle(
  localOrig: THREE.Vector3,
  localDir: THREE.Vector3,
  maxDist: number,
  doorOpen: boolean,
  outLocalPt: THREE.Vector3,
  outNormal?: THREE.Vector3
): number | null {
  const ox = localOrig.x, oy = localOrig.y, oz = localOrig.z;
  const dx = localDir.x, dy = localDir.y, dz = localDir.z;
  _best.t = maxDist; _best.nx = 0; _best.ny = 1; _best.nz = 0;

  // 6 cover crates: exact BoxGeometry(1.18, 1.08, 0.88) seated flush at DECK_Y
  for (let i = 0; i < DECK_CRATE_SLOTS.length; i++) {
    const cx = DECK_CRATE_SLOTS[i][0], cz = DECK_CRATE_SLOTS[i][1];
    hitAabb(ox, oy, oz, dx, dy, dz, cx - 0.59, cx + 0.59, DECK_Y, DECK_Y + 1.08, cz - 0.44, cz + 0.44, _best);
  }
  // Orange smokestack funnel (targetShip.js: CylinderGeometry(1.12, 1.44, 5.1) at y=5.6, z=4.4 -> top 8.15; cap 7.825..8.575, r=1.16)
  // Split into 2 tight stacked cylinders matching the actual taper (no 1.62m/12.2m air wall!)
  hitCylinderY(ox, oy, oz, dx, dy, dz, 0, 4.4, 1.38, DECK_Y, 5.8, _best);
  hitCylinderY(ox, oy, oz, dx, dy, dz, 0, 4.4, 1.18, 5.8, 8.56, _best);
  // Aft deckhouse (targetShip.js: BoxGeometry(2.6, 1.55, 3.0) at y=4.1, z=11.2 -> top y=4.875!)
  hitAabb(ox, oy, oz, dx, dy, dz, -1.30, 1.30, DECK_Y, 4.875, 9.70, 12.70, _best);
  // Bridge aft solid bulkhead walls (warshipBridge.ts: z=-1.6, doorway x:[-0.95, 0.95], height 2.8)
  hitAabb(ox, oy, oz, dx, dy, dz, -2.9, -0.95, DECK_Y, DECK_Y + 2.8, -1.71, -1.49, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, 0.95, 2.9, DECK_Y, DECK_Y + 2.8, -1.71, -1.49, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, -0.95, 0.95, DECK_Y + 2.28, DECK_Y + 2.8, -1.71, -1.49, _best);
  // Bridge lower steel side bulwarks only (upper portion is open transparent glass)
  hitAabb(ox, oy, oz, dx, dy, dz, -3.0, -2.8, DECK_Y, DECK_Y + 0.94, -8.6, -1.6, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, 2.8, 3.0, DECK_Y, DECK_Y + 0.94, -8.6, -1.6, _best);
  if (!doorOpen) {
    hitAabb(ox, oy, oz, dx, dy, dz, -0.94, 0.94, DECK_Y, DECK_Y + 2.24, -1.65, -1.53, _best);
  }
  // Deck floor plane (clamped strictly to ship deck footprint)
  if (dy < -1e-4) {
    const tf = (DECK_Y - oy) / dy;
    if (tf >= 0.25 && tf < _best.t) {
      const fx = ox + dx * tf, fz = oz + dz * tf;
      if (Math.abs(fx) <= 3.3 && fz >= -8.5 && fz <= 21.0) {
        _best.t = tf; _best.nx = 0; _best.ny = 1; _best.nz = 0;
      }
    }
  }

  if (_best.t < maxDist) {
    outLocalPt.set(ox + dx * _best.t, oy + dy * _best.t, oz + dz * _best.t);
    if (outNormal) outNormal.set(_best.nx, _best.ny, _best.nz);
    return _best.t;
  }
  return null;
}

function pushCircleOutAabb(pos: [number, number], minX: number, maxX: number, minZ: number, maxZ: number, rad: number): void {
  const cx = pos[0] < minX ? minX : pos[0] > maxX ? maxX : pos[0];
  const cz = pos[1] < minZ ? minZ : pos[1] > maxZ ? maxZ : pos[1];
  const dx = pos[0] - cx, dz = pos[1] - cz, d2 = dx * dx + dz * dz;
  if (d2 >= rad * rad) return;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2), push = rad - d;
    pos[0] += (dx / d) * push; pos[1] += (dz / d) * push;
    return;
  }
  const dL = pos[0] - minX, dR = maxX - pos[0], dF = pos[1] - minZ, dB = maxZ - pos[1];
  const m = Math.min(dL, dR, dF, dB);
  if (m === dL) pos[0] = minX - rad;
  else if (m === dR) pos[0] = maxX + rad;
  else if (m === dF) pos[1] = minZ - rad;
  else pos[1] = maxZ + rad;
}

const _posBuf: [number, number] = [0, 0];

/** Solid circle-vs-AABB sliding around smokestack, aft deckhouse, all 6 crates, bridge bulkhead & railings. */
export function pushOutDeckProps(px: number, pz: number, radius = 0.34): [number, number] {
  _posBuf[0] = px; _posBuf[1] = pz;
  if (pz <= -1.0) return [_posBuf[0], _posBuf[1]];
  for (let iter = 0; iter < 2; iter++) {
    // Smokestack funnel (r=1.38 at (0, 4.4))
    const fx = _posBuf[0], fz = _posBuf[1] - 4.4, fd = Math.hypot(fx, fz), minF = 1.44 + radius;
    if (fd < minF) { const k = minF / Math.max(0.01, fd); _posBuf[0] = fx * k; _posBuf[1] = 4.4 + fz * k; }
    // Aft deckhouse ([-1.30, 1.30] x [9.70, 12.70])
    pushCircleOutAabb(_posBuf, -1.30, 1.30, 9.70, 12.70, radius);
    // 6 cover crates (cx ± 0.59, cz ± 0.44)
    for (let i = 0; i < DECK_CRATE_SLOTS.length; i++) {
      const cx = DECK_CRATE_SLOTS[i][0], cz = DECK_CRATE_SLOTS[i][1];
      pushCircleOutAabb(_posBuf, cx - 0.59, cx + 0.59, cz - 0.44, cz + 0.44, radius);
    }
    // Bridge aft solid bulkhead flanks (doorway x:[-0.95, 0.95] clear)
    pushCircleOutAabb(_posBuf, -2.95, -0.95, -1.72, -1.48, radius);
    pushCircleOutAabb(_posBuf, 0.95, 2.95, -1.72, -1.48, radius);
    // Deck railings clamp
    const maxX = Math.max(0.5, 2.85 - Math.max(0, radius - 0.34));
    if (_posBuf[0] < -maxX) _posBuf[0] = -maxX; else if (_posBuf[0] > maxX) _posBuf[0] = maxX;
    if (_posBuf[1] > 19.3) _posBuf[1] = 19.3;
  }
  return [_posBuf[0], _posBuf[1]];
}
