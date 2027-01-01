import { pushOutDeckProps } from './deckCollision.ts';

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

/** Tactical cover-peek-fire AI with solid collision sliding, aggressive close-range hold (<6m) & ~0.25s aim snap. */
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
    const dAtk = Math.hypot(attackerX - g.x, attackerZ - g.z);
    g.alertTimer = 5.0; g.threatX = attackerX; g.threatZ = attackerZ;
    g.targetYaw = Math.atan2(attackerX - g.x, attackerZ - g.z);
    if (dAtk < 6.0) return; // Stand and fight when rushed up close!
  }
  // Duck back into cover when taking heavy pressure at mid/long range
  if ((g.state === 'PEEK_AIM' || g.state === 'FIRING') && g.hp > 0 && (dmg >= 14 || g.hp < g.maxHp * 0.5)) {
    g.state = 'HIDING'; g.timer = 0.65 + Math.random() * 0.35; g.wantsFire = false;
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
  const closeThreat = distToPlayer < 6.0;
  const aimX = closeThreat || distToPlayer < 16 ? playerX : (g.alertTimer > 0 ? g.threatX : playerX);
  const aimZ = closeThreat || distToPlayer < 16 ? playerZ : (g.alertTimer > 0 ? g.threatZ : playerZ);
  g.targetYaw = Math.atan2(aimX - g.x, aimZ - g.z);
  g.yaw = wrapPi(g.yaw + wrapPi(g.targetYaw - g.yaw) * Math.min(1, clampedDt * (closeThreat ? 16 : 12)));

  // Never turn back and run away up close (<6m); immediately snap-fire aggressive close-range bursts!
  if (closeThreat) {
    g.campTimer = 0;
    if (g.state !== 'FIRING') {
      g.state = 'FIRING'; g.burstLeft = 3 + (Math.random() < 0.5 ? 1 : 0); g.timer = 0.22;
    }
  } else if (g.campTimer > 2.6 && g.state !== 'MOVE_TO_COVER' && covers.length > 1) {
    g.campTimer = 0; g.coverIdx = (g.coverIdx + 1) % covers.length; g.state = 'MOVE_TO_COVER'; g.timer = 1.6;
  }

  const targetCrouch = closeThreat ? 0.12 : (g.state === 'HIDING' || g.state === 'RELOAD_HIDE' || (lowHp && g.state !== 'FIRING') ? 1 : 0);
  g.crouchBlend += (targetCrouch - g.crouchBlend) * Math.min(1, clampedDt * 8.5);

  if (g.state === 'MOVE_TO_COVER') {
    const dx = spot.x - g.x, dz = spot.z - g.z, d = Math.hypot(dx, dz);
    if (d > 0.25) { const spd = 3.3 * clampedDt; g.x += (dx / d) * Math.min(d, spd); g.z += (dz / d) * Math.min(d, spd); }
    else { g.state = 'HIDING'; g.timer = 0.5 + Math.random() * 0.3; }
  } else if (g.state === 'HIDING') {
    if (g.timer <= 0) { g.state = 'PEEK_AIM'; g.timer = 0.26; }
  } else if (g.state === 'PEEK_AIM') {
    g.x += (spot.x + spot.peekOffsetX - g.x) * Math.min(1, clampedDt * 7.5);
    if (g.timer <= 0) { g.state = 'FIRING'; g.burstLeft = 3 + Math.floor(Math.random() * 2); g.timer = 0.14; }
  } else if (g.state === 'FIRING') {
    if (g.timer <= 0 && g.burstLeft > 0) { g.wantsFire = true; g.burstLeft -= 1; g.timer = closeThreat ? 0.15 : 0.17; }
    if (g.burstLeft <= 0) {
      if (closeThreat) { g.burstLeft = 3; g.timer = 0.45; }
      else { g.state = 'RELOAD_HIDE'; g.timer = (lowHp ? 1.35 : 0.95) + Math.random() * 0.4; }
    }
  } else if (g.state === 'RELOAD_HIDE') {
    g.x += (spot.x - g.x) * Math.min(1, clampedDt * 6.5);
    if (g.timer <= 0) { g.state = 'HIDING'; g.timer = 0.32 + Math.random() * 0.3; }
  }
  const [rx, rz] = pushOutDeckProps(g.x, g.z, 0.36);
  g.x = rx < -2.85 ? -2.85 : rx > 2.85 ? 2.85 : rx;
  g.z = rz < 0.4 ? 0.4 : rz > 18.6 ? 18.6 : rz;
}

export function getGuardHitHeight(g: GuardAiActor): number {
  return 1.62 - g.crouchBlend * 0.62;
}
