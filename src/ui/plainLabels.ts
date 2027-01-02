/**
 * Centralized plain-English UI labels and health color helpers (all >= 11px friendly).
 */
export const PLAIN_LABELS = {
  subHealth: 'Sub Health',
  shipHealth: 'Ship Health',
  yourHealth: 'Your Health',
  topDoorHealth: 'Top Door Health',
  enemiesInside: 'Enemies Inside',
  enemyBoatComing: 'Enemy Boat Coming',
  gunRoom: 'Gun Room',
  lockedOn: 'Locked On',
  crouch: 'Crouch',
  reload: 'Reload',
  reloading: 'Reloading...',
  aim: 'Aim',
  drive: 'Drive',
  driveSub: 'Drive Submarine',
  driveShip: 'Drive Ship',
  driverOrders: 'Driver Orders',
  maxSpeed: 'Max Speed',
  nearSurface: 'Near Surface (4m)',
  reverse: 'Reverse',
  circleEnemy: 'Circle Enemy',
  dontShoot: "Don't Shoot",
  autoShoot: 'Auto Shoot',
  missiles: 'Missiles',
  missileShield: 'Missile Shield',
  camera: 'Camera',
  zoom: 'Zoom',
  putOutFiresFix: 'Put Out Fires & Fix',
  bridgeRoles: {
    helm: 'Driver',
    weapons: 'Guns',
    chair: 'Captain',
    walk: 'Walk',
  },
} as const;

export type RelativeSide = 'Front' | 'Right' | 'Behind' | 'Left';

/** Maps relative bow bearing (0 = ahead, 90 = right, 180 = behind, 270 = left) to plain English. */
export function getRelativeSide(relDeg: number): RelativeSide {
  const d = ((relDeg % 360) + 360) % 360;
  if (d < 45 || d >= 315) return 'Front';
  if (d < 135) return 'Right';
  if (d < 225) return 'Behind';
  return 'Left';
}

export function formatCompassDir(deg: number): string {
  const n = ((Math.round(deg) % 360) + 360) % 360;
  return `Direction ${String(n).padStart(3, '0')}°`;
}

export function formatDepthPlain(depthM: number): string {
  const d = Math.max(0, Math.round(Number.isFinite(depthM) ? depthM : 0));
  return d <= 0 ? 'Surface' : `${d}m Deep`;
}

export function formatSpeedPlain(throttle: number): string {
  if (throttle <= -0.05) return 'Reverse';
  if (throttle <= 0.05) return 'Stopped';
  if (throttle < 0.65) return 'Half Speed';
  if (throttle < 0.92) return 'Fast Speed';
  return 'Max Speed';
}

export function formatMissileWarning(side: RelativeSide, distM: number): string {
  const safeD = Math.max(0, Math.round(Number.isFinite(distM) ? distM : 0));
  if (side === 'Behind') return `Missile Behind You! · ${safeD}m`;
  return `Missile Coming! (${side} · ${safeD}m)`;
}

/** Green (>60%) -> Yellow (30-60%) -> Red (<30%). */
export function getHealthBarColor(pct: number): string {
  if (pct > 60) return '#4ade80';
  if (pct >= 30) return '#facc15';
  return '#f87171';
}

export function getHealthTextClass(pct: number): string {
  if (pct > 60) return 'text-emerald-300';
  if (pct >= 30) return 'text-amber-300';
  return 'text-red-300';
}

/** Finds nearest incoming enemy missile threat within maxRangeM and formats plain-English warning. */
export function getNearestMissileWarning(
  threats: ReadonlyArray<{ x: number; z: number } | null | undefined>,
  subState: { position: { x: number; z: number }; heading: number },
  maxRangeM = 340,
): { text: string; distM: number } | null {
  if (!threats || !threats.length || !subState) return null;
  const sx = subState.position.x, sz = subState.position.z, sh = subState.heading || 0;
  let bestD = maxRangeM, bx = 0, bz = 0, found = false;
  for (let i = 0; i < threats.length; i++) {
    const t = threats[i];
    if (!t) continue;
    const d = Math.max(0, Math.hypot(t.x - sx, t.z - sz));
    if (d < bestD) { bestD = d; bx = t.x; bz = t.z; found = true; }
  }
  if (!found) return null;
  const absDeg = Math.atan2(bx - sx, -(bz - sz)) * (180 / Math.PI);
  const relDeg = absDeg + sh * (180 / Math.PI);
  const safeBest = Math.max(0, Math.round(bestD));
  return { text: formatMissileWarning(getRelativeSide(relDeg), safeBest), distM: safeBest };
}

