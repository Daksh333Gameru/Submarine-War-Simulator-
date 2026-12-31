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
  hpBar: THREE.Mesh; hpBarBg: THREE.Mesh; hpBarMat: THREE.MeshBasicMaterial;
  x: number; y: number; z: number; yaw: number; hp: number; maxHp: number;
  state: 'WAITING' | 'DROP' | 'MOVE' | 'BREACH_DOOR' | 'COVER' | 'FIRE';
  timer: number; burstLeft: number; fireCd: number; crouchBlend: number;
  flinch: number; recoil: number; knockAge: number; targetId: SquadTarget['id'];
  coverX: number; coverZ: number; doorIdx: number; wantsFire: boolean; wantsDoorHit: number;
}
export const BOARDER_POOL_SIZE = 6;
export const DOOR_ZS = [-6.2, 4.2, 14.2] as const;
const DROP_OFFSETS: ReadonlyArray<[number, number]> = [[0, -0.52], [-0.88, -1.4], [0.88, -1.4], [0, -2.28], [-0.72, -0.68], [0.72, -0.68]];
const ROOM_COVERS: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [[-1.12, -9.4], [1.12, -12.1], [0, -10.8]],
  [[-1.22, -2.5], [1.22, -2.4], [-1.22, 1.35], [1.22, 1.35]],
  [[-1.08, 6.2], [1.08, 6.2]],
  [[-0.86, 10.6], [0.86, 12.2]],
  [[-1.12, 16.9], [1.12, 16.9]],
];
const _hpBgGeo = new THREE.PlaneGeometry(0.46, 0.06), _hpFgGeo = new THREE.PlaneGeometry(0.42, 0.038);
const _hpBgMat = new THREE.MeshBasicMaterial({ color: 0x050e18, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
export const getRoomFromZ = (z: number): RoomId => (z < -6.2 ? 0 : z <= 4.2 ? 1 : z <= 8.4 ? 2 : z <= 14.2 ? 3 : 4);
const getDoorBetween = (zA: number, zB: number): number => {
  for (let i = 0; i < DOOR_ZS.length; i++) {
    const dz = DOOR_ZS[i];
    if ((zA < dz && zB >= dz) || (zA > dz && zB <= dz)) return i;
  }
  return -1;
};

/** Manages pooled contoured soldier boarders, staggered hatch drops, 5-room waypoints, door breaching & target priority. */
export function createSubBoarderPool(parent: THREE.Group, isLosBlocked: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean) {
  const pool: BoarderEntity[] = [];
  const closedBuf: number[] = [];
  let difficulty: 'easy' | 'normal' | 'hard' = 'normal';
  let spawnTotal = 4;
  let spawnedCount = 0;
  let spawnTimer = 0;
  let active = false;
  let hitDmg = 7;
  let hitAcc = 0.42;

  for (let i = 0; i < BOARDER_POOL_SIZE; i++) {
    const rig = createSoldierRig('enemy');
    rig.root.visible = false;
    const hpBarMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
    const hpBarBg = new THREE.Mesh(_hpBgGeo, _hpBgMat); hpBarBg.position.set(0, 1.9, 0);
    const hpBar = new THREE.Mesh(_hpFgGeo, hpBarMat); hpBar.position.set(0, 1.9, 0.005);
    rig.root.add(hpBarBg, hpBar);
    parent.add(rig.root);
    pool.push({
      idx: i, active: false, spawned: false, alive: false, root: rig.root, rig,
      anim: { crouchBlend: 0, moveSpeed: 0, peekLean: 0, recoil: 0, flinch: 0, defeatT: 0, phase: i * 1.4 },
      hpBar, hpBarBg, hpBarMat, x: 0, y: 0, z: -1.4, yaw: 0, hp: 75, maxHp: 75,
      state: 'WAITING', timer: 0, burstLeft: 0, fireCd: 0, crouchBlend: 0,
      flinch: 0, recoil: 0, knockAge: 0, targetId: 'player', coverX: 0, coverZ: -1.4,
      doorIdx: -1, wantsFire: false, wantsDoorHit: -1,
    });
  }

  function startRaid(diff: string, isCoop: boolean) {
    difficulty = diff === 'easy' || diff === 'hard' ? diff : 'normal';
    const base = difficulty === 'easy' ? 3 : difficulty === 'hard' ? 5 : 4;
    spawnTotal = isCoop ? Math.min(6, base + 1) : base;
    const maxHp = difficulty === 'easy' ? 58 : difficulty === 'hard' ? 90 : 74;
    hitDmg = difficulty === 'easy' ? 5 : difficulty === 'hard' ? 9 : 7;
    hitAcc = difficulty === 'easy' ? 0.34 : difficulty === 'hard' ? 0.54 : 0.44;
    spawnedCount = 0; spawnTimer = 0.2; active = true;
    for (let i = 0; i < pool.length; i++) {
      const b = pool[i];
      b.active = i < spawnTotal; b.spawned = false; b.alive = b.active;
      b.hp = maxHp; b.maxHp = maxHp; b.knockAge = 0; b.state = 'WAITING';
      b.crouchBlend = 0; b.flinch = 0; b.recoil = 0; b.wantsFire = false; b.wantsDoorHit = -1;
      b.root.visible = false;
      for (const m of b.rig.bodyMats) m.opacity = 1;
      b.rig.visorMat.opacity = 1; b.hpBarMat.opacity = 0.96; b.hpBar.scale.x = 1;
    }
  }

  function pickBestTarget(b: BoarderEntity, targets: readonly SquadTarget[]): SquadTarget | null {
    let best: SquadTarget | null = null, bestScore = 9999;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]; if (t.downed || t.hp <= 0) continue;
      const dist = Math.hypot(t.x - b.x, t.z - b.z);
      const los = !isLosBlocked(b.x, 1.32, b.z, t.x, 1.25, t.z);
      // Prioritize closest exposed crewmate, lowest-HP, and stationary station operators
      let score = dist + (los ? -8.5 : 6.0);
      if (t.stationary) score -= 2.2;
      if (t.hp < t.maxHp * 0.55) score -= 2.5;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  function computeWaypoint(b: BoarderEntity, tx: number, tz: number, doors: readonly DoorState[]): [number, number, number] {
    const rB = getRoomFromZ(b.z), rT = getRoomFromZ(tx === 999 ? b.z : tz);
    if (rB !== rT) {
      const stepDir = rT > rB ? 1 : -1;
      const doorIdx = stepDir > 0 ? (rB === 0 ? 0 : rB === 1 ? 1 : 2) : (rB === 4 ? 2 : rB >= 2 ? 1 : 0);
      const dz = DOOR_ZS[doorIdx];
      // Avoid central Engine Room drive shaft
      if (rB === 3 && Math.abs(b.x) < 0.5 && b.z > 9.6 && b.z < 13.4) {
        return [b.idx % 2 === 0 ? -0.86 : 0.86, dz, -1];
      }
      if (doors[doorIdx]?.sealed) return [0, dz + (stepDir > 0 ? -0.78 : 0.78), doorIdx];
      if (Math.abs(b.z - dz) > 0.4 && ((b.z < dz && stepDir > 0) || (b.z > dz && stepDir < 0))) return [0, dz + stepDir * 0.75, -1];
    }
    return [tx, tz, -1];
  }

  function applyDamage(idx: number, dmg: number): { killed: boolean; hp: number } {
    const b = pool[idx]; if (!b || !b.alive || !b.spawned) return { killed: false, hp: 0 };
    b.hp = Math.max(0, b.hp - dmg); b.flinch = 1.0; b.hpBar.scale.x = Math.max(0.01, b.hp / b.maxHp);
    if (b.hp <= 0) { b.alive = false; return { killed: true, hp: 0 }; }
    return { killed: false, hp: b.hp };
  }

  function update(dt: number, elapsed: number, targets: readonly SquadTarget[], doors: readonly DoorState[], camQuat: THREE.Quaternion) {
    if (!active) return { aliveCount: 0, total: spawnTotal };
    if (spawnedCount < spawnTotal) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const b = pool[spawnedCount];
        const [ox, oz] = DROP_OFFSETS[spawnedCount % DROP_OFFSETS.length];
        b.spawned = true; b.x = ox; b.z = oz; b.y = 3.75; b.state = 'DROP'; b.timer = 0.75;
        b.root.visible = true; b.root.position.set(b.x, b.y, b.z);
        const cov = ROOM_COVERS[1][spawnedCount % ROOM_COVERS[1].length];
        b.coverX = cov[0]; b.coverZ = cov[1];
        spawnedCount++; spawnTimer = 1.32 + Math.random() * 0.28;
      }
    }
    closedBuf.length = 0;
    for (let i = 0; i < doors.length; i++) if (doors[i].sealed) closedBuf.push(doors[i].z);
    let aliveCount = 0;
    for (let i = 0; i < spawnTotal; i++) {
      const b = pool[i]; if (!b.active) continue;
      b.wantsFire = false; b.wantsDoorHit = -1;
      if (!b.spawned) { aliveCount++; continue; }
      if (!b.alive) {
        if (b.knockAge < 0.78) {
          b.knockAge += dt; const t = b.knockAge / 0.78, a = Math.max(0, 1 - t);
          b.anim.defeatT = t; updateSoldierAnim(b.rig, b.anim, dt, elapsed);
          for (const m of b.rig.bodyMats) m.opacity = a; b.rig.visorMat.opacity = a; b.hpBarMat.opacity = a;
          if (b.knockAge >= 0.78) b.root.visible = false;
        }
        continue;
      }
      aliveCount++;
      b.flinch = Math.max(0, b.flinch - dt * 5.5); b.recoil = Math.max(0, b.recoil - dt * 6.0); b.fireCd = Math.max(0, b.fireCd - dt);
      b.rig.muzzleMat.opacity = Math.max(0, b.rig.muzzleMat.opacity - dt * 9);
      b.hpBar.quaternion.copy(camQuat); b.hpBarBg.quaternion.copy(camQuat);
      if (b.state === 'DROP') {
        b.y = Math.max(0, b.y - 6.8 * dt);
        b.anim.crouchBlend = 0.65; b.anim.moveSpeed = 0;
        if (b.y <= 0.01) { b.y = 0; b.state = 'MOVE'; b.timer = 0.45; }
        b.root.position.set(b.x, b.y, b.z);
        updateSoldierAnim(b.rig, b.anim, dt, elapsed);
        continue;
      }
      const tgt = pickBestTarget(b, targets);
      let moveSpd = 0;
      if (tgt) {
        b.targetId = tgt.id;
        b.yaw = Math.atan2(tgt.x - b.x, tgt.z - b.z);
        const dist = Math.hypot(tgt.x - b.x, tgt.z - b.z);
        const blockedDoor = getDoorBetween(b.z, tgt.z);
        const hasSealedBetween = blockedDoor >= 0 && doors[blockedDoor]?.sealed;
        const los = !hasSealedBetween && !isLosBlocked(b.x, 1.32, b.z, tgt.x, 1.25, tgt.z);
        if (b.state === 'BREACH_DOOR') {
          const d = doors[b.doorIdx];
          if (!d || !d.sealed) { b.state = 'MOVE'; }
          else {
            b.yaw = Math.atan2(-b.x, d.z - b.z);
            b.timer -= dt;
            if (b.timer <= 0) { b.timer = 1.48; b.wantsDoorHit = b.doorIdx; b.recoil = 0.7; }
          }
        } else if (los && dist < 13.5) {
          b.timer -= dt;
          if (b.state === 'MOVE' || b.state === 'COVER') {
            b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, 0.75, 7, dt);
            if (b.timer <= 0) { b.state = 'FIRE'; b.burstLeft = 3; b.timer = 0.25; }
          } else if (b.state === 'FIRE') {
            b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, 0.15, 8, dt);
            if (b.fireCd <= 0 && b.burstLeft > 0) {
              b.wantsFire = true; b.burstLeft--; b.fireCd = 0.22; b.recoil = 0.78; b.rig.muzzleMat.opacity = 0.95;
            }
            if (b.burstLeft <= 0) { b.state = 'COVER'; b.timer = 1.15 + Math.random() * 0.5; }
          }
        } else {
          b.state = 'MOVE'; b.crouchBlend = THREE.MathUtils.damp(b.crouchBlend, 0, 8, dt);
          const [wx, wz, sealIdx] = computeWaypoint(b, tgt.x, tgt.z, doors);
          const dx = wx - b.x, dz = wz - b.z, dLen = Math.hypot(dx, dz);
          if (sealIdx >= 0 && dLen < 0.45) { b.state = 'BREACH_DOOR'; b.doorIdx = sealIdx; b.timer = 1.25; }
          else if (dLen > 0.2) {
            const step = 2.65 * dt;
            const nx = b.x + (dx / dLen) * Math.min(dLen, step);
            const nz = b.z + (dz / dLen) * Math.min(dLen, step);
            const res = resolveInteriorMove(b.x, b.z, nx, nz, closedBuf);
            moveSpd = Math.hypot(res.x - b.x, res.z - b.z) / Math.max(0.001, dt);
            b.x = res.x; b.z = res.z;
          }
        }
      }
      b.root.position.set(b.x, 0, b.z); b.root.rotation.set(0, b.yaw, 0);
      b.anim.crouchBlend = b.crouchBlend; b.anim.moveSpeed = moveSpd;
      b.anim.peekLean = b.state === 'FIRE' ? 0.5 : 0; b.anim.recoil = b.recoil;
      b.anim.flinch = b.flinch; b.anim.defeatT = 0;
      updateSoldierAnim(b.rig, b.anim, dt, elapsed);
    }
    return { aliveCount, total: spawnTotal };
  }

  function reset() { active = false; spawnedCount = 0; for (const b of pool) { b.active = false; b.spawned = false; b.alive = false; b.root.visible = false; } }
  function dispose() { reset(); for (const b of pool) { parent.remove(b.root); b.rig.dispose(); b.hpBarMat.dispose(); } }
  return { pool, startRaid, applyDamage, update, reset, dispose, getHitStats: () => ({ dmg: hitDmg, acc: hitAcc }), getSpawnTotal: () => spawnTotal, isActive: () => active };
}
