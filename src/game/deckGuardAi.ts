export type GuardAiState = 'MOVE_TO_COVER' | 'HIDING' | 'PEEK_AIM' | 'FIRING' | 'RELOAD_HIDE';

export interface CoverSpot {
  x: number;
  z: number;
  peekOffsetX: number;
}

export interface GuardAiActor {
  state: GuardAiState;
  timer: number;
  burstLeft: number;
  coverIdx: number;
  crouchBlend: number;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  flinchCd: number;
  wantsFire: boolean;
}

/**
 * Lightweight tactical cover-peek-fire-hide AI state machine for Deck Hijack guards.
 * Zero per-frame allocations; host-authoritative in Multiplayer.
 * - Guards duck low behind cover crates while hiding/reloading (lowering hitbox).
 * - Smoothly lean/stand out for a fair ~0.35s reaction window before firing 3–5 rounds.
 * - Flinch & duck back faster under heavy fire, or reposition if rushed closely.
 */
export function createGuardAiActor(x: number, z: number, hp: number, coverIdx: number): GuardAiActor {
  return {
    state: 'HIDING',
    timer: 0.55 + (coverIdx % 3) * 0.25,
    burstLeft: 0,
    coverIdx,
    crouchBlend: 1,
    x,
    z,
    yaw: 0,
    hp,
    maxHp: hp,
    flinchCd: 0,
    wantsFire: false,
  };
}

export function onGuardDamaged(g: GuardAiActor, dmg: number): void {
  g.hp = Math.max(0, g.hp - dmg);
  g.flinchCd = 0.22;
  // Under heavy pressure while peeking, duck back into cover faster
  if ((g.state === 'PEEK_AIM' || g.state === 'FIRING') && g.hp > 0 && dmg >= 14) {
    g.state = 'HIDING';
    g.timer = 0.9 + Math.random() * 0.5;
    g.wantsFire = false;
  }
}

export function stepGuardAi(
  g: GuardAiActor,
  dt: number,
  playerX: number,
  playerZ: number,
  covers: readonly CoverSpot[],
): void {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  g.wantsFire = false;
  g.flinchCd = Math.max(0, g.flinchCd - clampedDt);
  g.timer -= clampedDt;

  const spot = covers[g.coverIdx % Math.max(1, covers.length)] || { x: g.x, z: g.z, peekOffsetX: 0.55 };
  const distToPlayer = Math.hypot(playerX - g.x, playerZ - g.z);
  g.yaw = Math.atan2(playerX - g.x, playerZ - g.z);

  // Reposition if player rushes right behind the guard's crate
  if (distToPlayer < 4.2 && g.state !== 'MOVE_TO_COVER' && covers.length > 1) {
    g.coverIdx = (g.coverIdx + 1) % covers.length;
    g.state = 'MOVE_TO_COVER';
    g.timer = 1.6;
  }

  const targetCrouch = g.state === 'HIDING' || g.state === 'RELOAD_HIDE' ? 1 : 0;
  g.crouchBlend += (targetCrouch - g.crouchBlend) * Math.min(1, clampedDt * 8.5);

  if (g.state === 'MOVE_TO_COVER') {
    const dx = spot.x - g.x;
    const dz = spot.z - g.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.25) {
      const spd = 3.2 * clampedDt;
      g.x += (dx / d) * Math.min(d, spd);
      g.z += (dz / d) * Math.min(d, spd);
    } else {
      g.state = 'HIDING';
      g.timer = 0.65 + Math.random() * 0.45;
    }
  } else if (g.state === 'HIDING') {
    if (g.timer <= 0) {
      g.state = 'PEEK_AIM';
      g.timer = 0.35; // fair reaction window before firing
    }
  } else if (g.state === 'PEEK_AIM') {
    const px = spot.x + spot.peekOffsetX;
    g.x += (px - g.x) * Math.min(1, clampedDt * 6.5);
    if (g.timer <= 0) {
      g.state = 'FIRING';
      g.burstLeft = 3 + Math.floor(Math.random() * 3); // 3-5 round burst
      g.timer = 0.14;
    }
  } else if (g.state === 'FIRING') {
    if (g.timer <= 0 && g.burstLeft > 0) {
      g.wantsFire = true;
      g.burstLeft -= 1;
      g.timer = 0.16;
    }
    if (g.burstLeft <= 0) {
      g.state = 'RELOAD_HIDE';
      g.timer = 1.25 + Math.random() * 0.55;
    }
  } else if (g.state === 'RELOAD_HIDE') {
    g.x += (spot.x - g.x) * Math.min(1, clampedDt * 6.5);
    if (g.timer <= 0) {
      g.state = 'HIDING';
      g.timer = 0.45 + Math.random() * 0.4;
    }
  }
  // Keep every guard strictly inside warship deck railings (never drifting over water)
  if (g.x < -2.85) g.x = -2.85;
  else if (g.x > 2.85) g.x = 2.85;
  if (g.z < 0.4) g.z = 0.4;
  else if (g.z > 18.6) g.z = 18.6;
}

export function getGuardHitHeight(g: GuardAiActor): number {
  // Lower visual/hitbox height while crouched behind cover
  return 1.62 - g.crouchBlend * 0.62;
}
