export type GuardAiState = 'MOVE_TO_COVER' | 'HIDING' | 'PEEK_AIM' | 'FIRING' | 'RELOAD_HIDE';

export interface CoverSpot {
  x: number;
  z: number;
  peekOffsetX: number;
}

export interface GuardAiActor {
  state: GuardAiState; timer: number; burstLeft: number; coverIdx: number; crouchBlend: number;
  x: number; z: number; yaw: number; targetYaw: number; hp: number; maxHp: number;
  flinchCd: number; wantsFire: boolean; alertTimer: number; threatX: number; threatZ: number;
  campTimer: number; lastPx: number; lastPz: number;
}
const wrapPi = (a: number) => { let r = a; while (r > Math.PI) r -= Math.PI * 2; while (r < -Math.PI) r += Math.PI * 2; return r; };

/** Tactical cover-peek-fire-hide AI with instant threat/sound awareness (~0.25s snap), 3-4 round bursts & flanking. */
export function createGuardAiActor(x: number, z: number, hp: number, coverIdx: number): GuardAiActor {
  return {
    state: 'HIDING', timer: 0.45 + (coverIdx % 3) * 0.22, burstLeft: 0, coverIdx, crouchBlend: 1,
    x, z, yaw: 0, targetYaw: 0, hp, maxHp: hp, flinchCd: 0, wantsFire: false,
    alertTimer: 0, threatX: 0, threatZ: 18, campTimer: 0, lastPx: 0, lastPz: 18,
  };
}

export function notifyGuardSound(g: GuardAiActor, sx: number, sz: number, radius = 10.0): void {
  if (Math.hypot(sx - g.x, sz - g.z) <= radius) {
    g.alertTimer = 4.2; g.threatX = sx; g.threatZ = sz;
    g.targetYaw = Math.atan2(sx - g.x, sz - g.z);
    if (g.state === 'HIDING' && g.timer > 0.35) g.timer = 0.25;
  }
}

export function onGuardDamaged(g: GuardAiActor, dmg: number, attackerX?: number, attackerZ?: number): void {
  g.hp = Math.max(0, g.hp - dmg);
  g.flinchCd = 0.22;
  if (typeof attackerX === 'number' && typeof attackerZ === 'number') {
    g.alertTimer = 5.0; g.threatX = attackerX; g.threatZ = attackerZ;
    g.targetYaw = Math.atan2(attackerX - g.x, attackerZ - g.z);
  }
  // Duck back into cover when reloading/low HP (<50%) or taking heavy pressure
  if ((g.state === 'PEEK_AIM' || g.state === 'FIRING') && g.hp > 0 && (dmg >= 14 || g.hp < g.maxHp * 0.5)) {
    g.state = 'HIDING'; g.timer = 0.8 + Math.random() * 0.4; g.wantsFire = false;
  }
}

export function stepGuardAi(
  g: GuardAiActor, dt: number, playerX: number, playerZ: number, covers: readonly CoverSpot[],
): void {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  g.wantsFire = false;
  g.flinchCd = Math.max(0, g.flinchCd - clampedDt);
  g.alertTimer = Math.max(0, g.alertTimer - clampedDt);
  g.timer -= clampedDt;
  if (Math.hypot(playerX - g.lastPx, playerZ - g.lastPz) < 0.65) g.campTimer += clampedDt;
  else { g.campTimer = 0; g.lastPx = playerX; g.lastPz = playerZ; }

  const spot = covers[g.coverIdx % Math.max(1, covers.length)] || { x: g.x, z: g.z, peekOffsetX: 0.55 };
  const distToPlayer = Math.hypot(playerX - g.x, playerZ - g.z), lowHp = g.hp < g.maxHp * 0.5;
  const aimX = g.alertTimer > 0 ? g.threatX : playerX, aimZ = g.alertTimer > 0 ? g.threatZ : playerZ;
  g.targetYaw = Math.atan2((distToPlayer < 16 ? playerX : aimX) - g.x, (distToPlayer < 16 ? playerZ : aimZ) - g.z);
  g.yaw = wrapPi(g.yaw + wrapPi(g.targetYaw - g.yaw) * Math.min(1, clampedDt * 12));

  // Flank/reposition if rushed OR player camps the same spot > 2.6s
  if ((distToPlayer < 4.2 || g.campTimer > 2.6) && g.state !== 'MOVE_TO_COVER' && covers.length > 1) {
    g.campTimer = 0; g.coverIdx = (g.coverIdx + 1) % covers.length; g.state = 'MOVE_TO_COVER'; g.timer = 1.6;
  }

  const targetCrouch = g.state === 'HIDING' || g.state === 'RELOAD_HIDE' || (lowHp && g.state !== 'FIRING') ? 1 : 0;
  g.crouchBlend += (targetCrouch - g.crouchBlend) * Math.min(1, clampedDt * 8.5);

  if (g.state === 'MOVE_TO_COVER') {
    const dx = spot.x - g.x, dz = spot.z - g.z, d = Math.hypot(dx, dz);
    if (d > 0.25) { const spd = 3.3 * clampedDt; g.x += (dx / d) * Math.min(d, spd); g.z += (dz / d) * Math.min(d, spd); }
    else { g.state = 'HIDING'; g.timer = 0.55 + Math.random() * 0.35; }
  } else if (g.state === 'HIDING') {
    if (g.timer <= 0) { g.state = 'PEEK_AIM'; g.timer = 0.28; }
  } else if (g.state === 'PEEK_AIM') {
    g.x += (spot.x + spot.peekOffsetX - g.x) * Math.min(1, clampedDt * 7.5);
    if (g.timer <= 0) { g.state = 'FIRING'; g.burstLeft = 3 + Math.floor(Math.random() * 2); g.timer = 0.14; }
  } else if (g.state === 'FIRING') {
    if (g.timer <= 0 && g.burstLeft > 0) { g.wantsFire = true; g.burstLeft -= 1; g.timer = 0.16; }
    if (g.burstLeft <= 0) { g.state = 'RELOAD_HIDE'; g.timer = (lowHp ? 1.45 : 1.05) + Math.random() * 0.45; }
  } else if (g.state === 'RELOAD_HIDE') {
    g.x += (spot.x - g.x) * Math.min(1, clampedDt * 6.5);
    if (g.timer <= 0) { g.state = 'HIDING'; g.timer = 0.35 + Math.random() * 0.35; }
  }
  if (g.x < -2.85) g.x = -2.85; else if (g.x > 2.85) g.x = 2.85;
  if (g.z < 0.4) g.z = 0.4; else if (g.z > 18.6) g.z = 18.6;
}

export function getGuardHitHeight(g: GuardAiActor): number {
  return 1.62 - g.crouchBlend * 0.62;
}
