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

/** Exact vertical cylinder intersection (orange smokestack at x=0, z=4.4, r=1.62) with radial normal. */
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
 * Zero-allocation analytical deck obstacle raycast (keeps PowerVR/OPPO A54 smooth
 * with zero triangle Raycaster overhead). Returns exact hit distance, local point,
 * and outward surface normal for flush bullet-hole decals and ricochet reflections.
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

  // 6 cover crates (1.18 x 1.08 x 0.88 seated on DECK_Y)
  for (let i = 0; i < DECK_CRATE_SLOTS.length; i++) {
    const cx = DECK_CRATE_SLOTS[i][0], cz = DECK_CRATE_SLOTS[i][1];
    hitAabb(ox, oy, oz, dx, dy, dz, cx - 0.59, cx + 0.59, DECK_Y, DECK_Y + 1.08, cz - 0.44, cz + 0.44, _best);
  }
  // Orange smokestack funnel cylinder
  hitCylinderY(ox, oy, oz, dx, dy, dz, 0, 4.4, 1.62, DECK_Y, 12.2, _best);
  // Aft deckhouse box
  hitAabb(ox, oy, oz, dx, dy, dz, -1.38, 1.38, DECK_Y, DECK_Y + 2.75, 9.62, 12.78, _best);
  // Bridge aft bulkhead walls (z = -1.6) leaving center doorway open when cleared
  hitAabb(ox, oy, oz, dx, dy, dz, -2.9, -0.95, DECK_Y, DECK_Y + 2.8, -1.72, -1.48, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, 0.95, 2.9, DECK_Y, DECK_Y + 2.8, -1.72, -1.48, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, -0.95, 0.95, DECK_Y + 2.28, DECK_Y + 2.8, -1.72, -1.48, _best);
  // Bridge side bulkheads so crossfire cannot pierce cabin walls
  hitAabb(ox, oy, oz, dx, dy, dz, -3.02, -2.84, DECK_Y, DECK_Y + 2.8, -7.2, -1.6, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, 2.84, 3.02, DECK_Y, DECK_Y + 2.8, -7.2, -1.6, _best);
  if (!doorOpen) {
    hitAabb(ox, oy, oz, dx, dy, dz, -0.95, 0.95, DECK_Y, DECK_Y + 2.26, -1.66, -1.54, _best);
  }
  // Low solid steel deck gunwales/railings (port & starboard flanks)
  hitAabb(ox, oy, oz, dx, dy, dz, -3.32, -3.08, DECK_Y, DECK_Y + 0.95, -1.6, 20.5, _best);
  hitAabb(ox, oy, oz, dx, dy, dz, 3.08, 3.32, DECK_Y, DECK_Y + 0.95, -1.6, 20.5, _best);
  // Deck floor plane (clamped to ship deck footprint so off-side shots hit the ocean)
  if (dy < -1e-4) {
    const tf = (DECK_Y - oy) / dy;
    if (tf >= 0.25 && tf < _best.t) {
      const fx = ox + dx * tf, fz = oz + dz * tf;
      if (Math.abs(fx) <= 3.35 && fz >= -8.0 && fz <= 21.5) {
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

/** Smooth XZ collision pushing the player around smokestack, aft deckhouse & all 6 cover crates. */
export function pushOutDeckProps(px: number, pz: number): [number, number] {
  let x = px, z = pz;
  if (z <= -1.0) return [x, z];
  const fx = x, fz = z - 4.4, fd = Math.hypot(fx, fz);
  if (fd < 1.96) { const k = 1.96 / Math.max(0.01, fd); x = fx * k; z = 4.4 + fz * k; }
  if (Math.abs(x) < 1.72 && Math.abs(z - 11.2) < 1.92) {
    if (Math.abs(x) / 1.72 > Math.abs(z - 11.2) / 1.92) x = Math.sign(x || 1) * 1.72;
    else z = 11.2 + Math.sign(z - 11.2 || 1) * 1.92;
  }
  for (let i = 0; i < DECK_CRATE_SLOTS.length; i++) {
    const cx = DECK_CRATE_SLOTS[i][0], cz = DECK_CRATE_SLOTS[i][1];
    const hx = 0.92, hz = 0.78, dx = x - cx, dz = z - cz;
    if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
      if (hx - Math.abs(dx) < hz - Math.abs(dz)) x = cx + Math.sign(dx || 1) * hx;
      else z = cz + Math.sign(dz || 1) * hz;
    }
  }
  return [x, z];
}
