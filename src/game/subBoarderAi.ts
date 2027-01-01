import * as THREE from 'three';
import { createSoldierRig, type SoldierRig } from '../models/soldierModel.ts';
import { updateSoldierAnim, type SoldierAnimState } from '../models/soldierAnim.ts';
import { resolveInteriorMove } from './interiorCollision.js';

export type RoomId = 0 | 1 | 2 | 3 | 4;
export interface SquadTarget { id: 'player' | 'helmsman' | 'sonar' | 'torpedo'; x: number; z: number; hp: number; maxHp: number; downed: boolean; stationary: boolean; }
export interface DoorState { idx: number; z: number; sealed: boolean; hits: number; breachTimer: number; openT: number; }
export interface BoarderEntity {
  idx: number; active: boolean; spawned: boolean; alive: boolean;
  root: THREE.Group; rig: SoldierRig; anim: SoldierAnimState;
  x: number; y: number; z: number; yaw: number; targetYaw: number; hp: number; maxHp: number;
  state: 'WAITING' | 'DROP' | 'MOVE' | 'BREACH_DOOR' | 'COVER' | 'FIRE';
  timer: number; burstLeft: number; fireCd: number; crouchBlend: number;
  flinch: number; recoil: number; knockAge: number; targetId: SquadTarget['id'];
  doorIdx: number; wantsFire: boolean; wantsDoorHit: number;
  alertTimer: number; threatX: number; threatZ: number; flankDir: number; campTimer: number; lastPx: number; lastPz: number;
}
export const BOARDER_POOL_SIZE = 6;
export const DOOR_ZS = [-6.2, 4.2, 14.2] as const;
const LADDER_FLOOR_X = 0.0, LADDER_FLOOR_Z = -0.35;
const MIN_SEP_RAIDER = 0.92, MIN_SEP_PLAYER = 1.25;
const CONSOLE_CLEAR: ReadonlyArray<[number, number, number]> = [
  [0, -1.4, 0.92], [1.56, -4.4, 0.95], [-1.62, -4.85, 0.9], [-2.35, -1.3, 0.95], [2.35, -1.3, 0.95],
];
export const getRoomFromZ = (z: number): RoomId => (z < -6.2 ? 0 : z <= 4.2 ? 1 : z <= 8.4 ? 2 : z <= 14.2 ? 3 : 4);
const getDoorBetween = (zA: number, zB: number): number => {
  for (let i = 0; i < DOOR_ZS.length; i++) {
    const dz = DOOR_ZS[i]; if ((zA < dz && zB >= dz) || (zA > dz && zB <= dz)) return i;
  }
  return -1;
};
const wrapPi = (a: number) => { let r = a; while (r > Math.PI) r -= Math.PI * 2; while (r < -Math.PI) r += Math.PI * 2; return r; };

/** Pooled tactical raiders with instant damage/sound awareness (~0.25s snap), cover-duck, 3-4 round bursts & flanking. */
export function createSubBoarderPool(parent: THREE.Group, isLosBlocked: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean) {
  const pool: BoarderEntity[] = [], closedBuf: number[] = [];
  let difficulty: 'easy' | 'normal' | 'hard' = 'normal';
  let spawnTotal = 4, spawnedCount = 0, spawnTimer = 0, active = false, hitDmg = 7, hitAcc = 0.42;

  for (let i = 0; i < BOARDER_POOL_SIZE; i++) {
    const rig = createSoldierRig('enemy');
    rig.root.visible = false;
    rig.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    parent.add(rig.root);
    pool.push({
      idx: i, active: false, spawned: false, alive: false, root: rig.root, rig,
      anim: { crouchBlend: 0, moveSpeed: 0, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: i * 1.4 },
      x: LADDER_FLOOR_X, y: 0, z: LADDER_FLOOR_Z, yaw: 0, targetYaw: 0, hp: 75, maxHp: 75,
      state: 'WAITING', timer: 0, burstLeft: 0, fireCd: 0, crouchBlend: 0,
      flinch: 0, recoil: 0, knockAge: 0, targetId: 'player', doorIdx: -1, wantsFire: false, wantsDoorHit: -1,
      alertTimer: 0, threatX: 0, threatZ: 0, flankDir: i % 2 === 0 ? 1 : -1, campTimer: 0, lastPx: 0, lastPz: 0,
    });
  }

  function startRaid(diff: string, isCoop: boolean) {
    difficulty = diff === 'easy' || diff === 'hard' ? diff : 'normal';
    const base = difficulty === 'easy' ? 3 : difficulty === 'hard' ? 5 : 4;
    spawnTotal = isCoop ? Math.min(6, base + 1) : base;
    const maxHp = difficulty === 'easy' ? 58 : difficulty === 'hard' ? 90 : 74;
    hitDmg = difficulty === 'easy' ? 5 : difficulty === 'hard' ? 9 : 7;
    hitAcc = difficulty === 'easy' ? 0.34 : difficulty === 'hard' ? 0.56 : 0.45;
    spawnedCount = 0; spawnTimer = 0.35; active = true;
    for (let i = 0; i < pool.length; i++) {
      const b = pool[i];
      b.active = i < spawnTotal; b.spawned = false; b.alive = b.active;
      b.hp = maxHp; b.maxHp = maxHp; b.knockAge = 0; b.state = 'WAITING';
      b.crouchBlend = 0; b.flinch = 0; b.recoil = 0; b.wantsFire = false; b.wantsDoorHit = -1;
      b.alertTimer = 0; b.campTimer = 0; b.root.visible = false;
      for (const m of b.rig.bodyMats) m.opacity = 1;
      b.rig.visorMat.opacity = 1;
    }
  }

  function pushSeparation(b: BoarderEntity, px: number, pz: number, prevX = b.x, prevZ = b.z) {
    for (let c = 0; c < CONSOLE_CLEAR.length; c++) {
      const [cx, cz, rad] = CONSOLE_CLEAR[c], dx = b.x - cx, dz = b.z - cz, d = Math.hypot(dx, dz);
      if (d < rad) { const k = rad / Math.max(0.01, d); b.x = cx + (d > 0.01 ? dx * k : rad); b.z = cz + (d > 0.01 ? dz * k : 0); }
    }
    for (let j = 0; j < spawnTotal; j++) {
      const o = pool[j]; if (o === b || !o.spawned || !o.alive) continue;
      const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz);
      if (d < MIN_SEP_RAIDER) {
        const push = (MIN_SEP_RAIDER - d) * 0.5, nx = d > 0.01 ? dx / d : (b.idx < o.idx ? -1 : 1), nz = d > 0.01 ? dz / d : 0;
        b.x += nx * push; b.z += nz * push; o.x -= nx * push; o.z -= nz * push;
      }
    }
    const pdx = b.x - px, pdz = b.z - pz, pd = Math.hypot(pdx, pdz);
    if (pd < MIN_SEP_PLAYER) {
      const k = MIN_SEP_PLAYER / Math.max(0.01, pd);
      b.x = px + (pd > 0.01 ? pdx * k : 0); b.z = pz + (pd > 0.01 ? pdz * k : MIN_SEP_PLAYER);
    }
    const cl = resolveInteriorMove(prevX, prevZ, b.x, b.z, closedBuf); b.x = cl.x; b.z = cl.z;
  }

  function pickBestTarget(b: BoarderEntity, targets: readonly SquadTarget[]): SquadTarget | null {
    let best: SquadTarget | null = null, bestScore = 9999;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]; if (t.downed || t.hp <= 0) continue;
      const dist = Math.hypot(t.x - b.x, t.z - b.z), los = !isLosBlocked(b.x, 1.32, b.z, t.x, 1.25, t.z);
      let score = dist + (los ? -9.0 : 6.0) - (t.stationary ? 2.0 : 0) - (t.hp < t.maxHp * 0.55 ? 2.5 : 0);
      if (b.alertTimer > 0 && t.id === 'player') score -= 4.5;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  function computeWaypoint(b: BoarderEntity, tx: number, tz: number, doors: readonly DoorState[]): [number, number, number] {
    const rB = getRoomFromZ(b.z), rT = getRoomFromZ(tz);
    if (rB !== rT) {
      const stepDir = rT > rB ? 1 : -1;
      const doorIdx = stepDir > 0 ? (rB === 0 ? 0 : rB === 1 ? 1 : 2) : (rB === 4 ? 2 : rB >= 2 ? 1 : 0);
      const dz = DOOR_ZS[doorIdx];
      if (rB === 3 && Math.abs(b.x) < 0.5 && b.z > 9.6 && b.z < 13.4) return [b.idx % 2 === 0 ? -0.86 : 0.86, dz, -1];
      if (doors[doorIdx]?.sealed) return [0, dz + (stepDir > 0 ? -0.78 : 0.78), doorIdx];
      if (Math.abs(b.z - dz) > 0.4 && ((b.z < dz && stepDir > 0) || (b.z > dz && stepDir < 0))) return [0, dz + stepDir * 0.75, -1];
    }
    if (b.campTimer > 2.2) return [THREE.MathUtils.clamp(tx + b.flankDir * 1.45, -1.75, 1.75), tz, -1];
    return [tx, tz, -1];
  }

  function notifySound(sx: number, sz: number, radius = 10.0) {
    if (!active) return;
    for (let i = 0; i < spawnTotal; i++) {
      const b = pool[i]; if (!b.spawned || !b.alive) continue;
      if (Math.hypot(sx - b.x, sz - b.z) <= radius) {
        b.alertTimer = 4.0; b.threatX = sx; b.threatZ = sz;
        b.targetYaw = Math.atan2(sx - b.x, sz - b.z);
        if (b.state === 'COVER' && b.timer > 0.35) b.timer = 0.25;
      }
    }
  }

  function applyDamage(idx: number, dmg: number, attackerX?: number, attackerZ?: number): { killed: boolean; hp: number } {
    const b = pool[idx]; if (!b || !b.alive || !b.spawned) return { killed: false, hp: 0 };
    b.hp = Math.max(0, b.hp - dmg); b.flinch = 1.0;
    const dAtk = typeof attackerX === 'number' && typeof attackerZ === 'number' ? Math.hypot(attackerX - b.x, attackerZ - b.z) : 99;
    if (typeof attackerX === 'number' && typeof attackerZ === 'number') {
      b.alertTimer = 5.0; b.threatX = attackerX; b.threatZ = attackerZ;
      b.targetYaw = Math.atan2(attackerX - b.x, attackerZ - b.z);
    }
    if (b.hp <= 0) { b.alive = false; return { killed: true, hp: 0 }; }
    if (dAtk >= 6.0 && b.hp < b.maxHp * 0.5 && b.state === 'FIRE') { b.state = 'COVER'; b.timer = 0.72; b.crouchBlend = 0.85; }
    return { killed: false, hp: b.hp };
  }

  function update(dt: number, elapsed: number, targets: readonly SquadTarget[], doors: readonly DoorState[]) {
    if (!active) return { aliveCount: 0, total: spawnTotal };
    const px = targets[0]?.x ?? 0, pz = targets[0]?.z ?? 1.4;
    closedBuf.length = 0;
    for (let i = 0; i < doors.length; i++) if (doors[i].sealed) closedBuf.push(doors[i].z);
    if (spawnedCount < spawnTotal) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const b = pool[spawnedCount];
        b.spawned = true; b.x = LADDER_FLOOR_X + (spawnedCount % 2 === 0 ? -0.22 : 0.22); b.z = LADDER_FLOOR_Z; b.y = 3.2;
        b.lastPx = px; b.lastPz = pz; pushSeparation(b, px, pz, LADDER_FLOOR_X, LADDER_FLOOR_Z);
        b.state = 'DROP'; b.timer = 0.75; b.root.visible = true; b.root.position.set(b.x, b.y, b.z);
        spawnedCount++; spawnTimer = 1.42;
      }
    }
    let aliveCount = 0;
    for (let i = 0; i < spawnTotal; i++) {
      const b = pool[i]; if (!b.active) continue;
      b.wantsFire = false; b.wantsDoorHit = -1;
      if (!b.spawned) { aliveCount++; continue; }
      if (!b.alive) {
        if (b.knockAge < 0.78) {
          b.knockAge += dt; const t = b.knockAge / 0.78, a = Math.max(0, 1 - t);
          b.anim.defeatT = t; updateSoldierAnim(b.rig, b.anim, dt, elapsed);
          for (const m of b.rig.bodyMats) m.opacity = a; b.rig.visorMat.opacity = a;
          if (b.knockAge >= 0.78) b.root.visible = false;
        }
        continue;
      }
      aliveCount++;
      const prevX = b.x, prevZ = b.z;
      b.flinch = Math.max(0, b.flinch - dt * 5.5); b.recoil = Math.max(0, b.recoil - dt * 6.0);
      b.fireCd = Math.max(0, b.fireCd - dt); b.alertTimer = Math.max(0, b.alertTimer - dt);
      b.rig.muzzleMat.opacity = Math.max(0, b.rig.muzzleMat.opacity - dt * 9);
      if (Math.hypot(px - b.lastPx, pz - b.lastPz) < 0.55) b.campTimer += dt;
      else { b.campTimer = 0; b.lastPx = px; b.lastPz = pz; }
      if (b.state === 'DROP') {
        b.y = Math.max(0, b.y - 6.8 * dt); b.anim.crouchBlend = 0.65; b.anim.moveSpeed = 0;
        if (b.y <= 0.01) { b.y = 0; b.state = 'MOVE'; b.timer = 0.35; }
        pushSeparation(b, px, pz, prevX, prevZ); b.root.position.set(b.x, b.y, b.z); updateSoldierAnim(b.rig, b.anim, dt, elapsed); continue;
      }
      const tgt = pickBestTarget(b, targets), lowHp = b.hp < b.maxHp * 0.5;
      let moveSpd = 0, snapRate = 12;
      if (tgt) {
        b.targetId = tgt.id; b.targetYaw = Math.atan2(tgt.x - b.x, tgt.z - b.z);
        const dist = Math.hypot(tgt.x - b.x, tgt.z - b.z), blockedDoor = getDoorBetween(b.z, tgt.z);
        const los = !(blockedDoor >= 0 && doors[blockedDoor]?.sealed) && !isLosBlocked(b.x, 1.32, b.z, tgt.x, 1.25, tgt.z);
        const closeFight = los && dist < 6.0;
        if (closeFight) snapRate = 16;
        const tx = !los && b.alertTimer > 0 && b.targetId === 'player' ? b.threatX : tgt.x;
        const tz = !los && b.alertTimer > 0 && b.targetId === 'player' ? b.threatZ : tgt.z;
        if (b.state === 'BREACH_DOOR') {
          const d = doors[b.doorIdx];
          if (!d || !d.sealed) b.state = 'MOVE';
          else { b.targetYaw = Math.atan2(-b.x, d.z - b.z); b.timer -= dt; if (b.timer <= 0) { b.timer = 1.48; b.wantsDoorHit = b.doorIdx; b.recoil = 0.7; } }
        } else if (los && dist < 14.5) {
          b.timer -= dt;
          if (closeFight && b.state !== 'FIRE') { b.state = 'FIRE'; b.burstLeft = 3 + (Math.random() < 0.5 ? 1 : 0); b.timer = 0.2; }
          else if (b.state === 'MOVE' || b.state === 'COVER') {
            b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, lowHp || b.state === 'COVER' ? 0.85 : 0.45, 8, dt);
            if (b.timer <= 0) { b.state = 'FIRE'; b.burstLeft = 3 + (Math.random() < 0.5 ? 1 : 0); b.timer = 0.2; }
          } else if (b.state === 'FIRE') {
            b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, closeFight ? 0.12 : (lowHp ? 0.65 : 0.14), 8, dt);
            if (b.fireCd <= 0 && b.burstLeft > 0) { b.wantsFire = true; b.burstLeft--; b.fireCd = difficulty === 'hard' ? 0.15 : 0.2; b.recoil = 0.78; b.rig.muzzleMat.opacity = 0.95; }
            if (b.burstLeft <= 0) {
              if (closeFight) { b.burstLeft = 3; b.fireCd = 0.42; }
              else { b.state = 'COVER'; b.timer = (lowHp ? 1.2 : 0.85) + Math.random() * 0.4; }
            }
          }
        } else {
          b.state = 'MOVE'; b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, 0, 8, dt);
          const [wx, wz, sealIdx] = computeWaypoint(b, tx, tz, doors);
          const dx = wx - b.x, dz = wz - b.z, dLen = Math.hypot(dx, dz);
          if (sealIdx >= 0 && dLen < 0.45) { b.state = 'BREACH_DOOR'; b.doorIdx = sealIdx; b.timer = 1.25; }
          else if (dLen > 0.2) {
            const step = (b.campTimer > 2.2 ? 3.15 : 2.75) * dt;
            const res = resolveInteriorMove(b.x, b.z, b.x + (dx / dLen) * Math.min(dLen, step), b.z + (dz / dLen) * Math.min(dLen, step), closedBuf);
            moveSpd = Math.hypot(res.x - b.x, res.z - b.z) / Math.max(0.001, dt); b.x = res.x; b.z = res.z;
          }
        }
      }
      b.yaw = wrapPi(b.yaw + wrapPi(b.targetYaw - b.yaw) * Math.min(1, dt * snapRate));
      pushSeparation(b, px, pz, prevX, prevZ);
      b.root.position.set(b.x, 0, b.z); b.root.rotation.set(0, b.yaw, 0);
      b.anim.crouchBlend = b.crouchBlend; b.anim.moveSpeed = moveSpd;
      b.anim.peekLean = b.state === 'FIRE' ? 0.5 : 0; b.anim.recoil = b.recoil; b.anim.flinch = b.flinch; b.anim.defeatT = 0;
      updateSoldierAnim(b.rig, b.anim, dt, elapsed);
    }
    return { aliveCount, total: spawnTotal };
  }

  function reset() { active = false; spawnedCount = 0; for (const b of pool) { b.active = false; b.spawned = false; b.alive = false; b.alertTimer = 0; b.root.visible = false; } }
  function dispose() { reset(); for (const b of pool) { parent.remove(b.root); b.rig.dispose(); } }
  return { pool, startRaid, applyDamage, notifySound, update, reset, dispose, getHitStats: () => ({ dmg: hitDmg, acc: hitAcc }), getSpawnTotal: () => spawnTotal, isActive: () => active };
}
