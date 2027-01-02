import * as THREE from 'three';
import { DOOR_ZS, getRoomFromZ } from './subBoarderAi.ts';
import { resolveInteriorMove } from './interiorCollision.js';
import { pushOutDeckProps } from './deckCollision.ts';
import { REVIVE_SEC, type MedicalSystem } from './medicalSystem.ts';

export type RescuePose = 'idle' | 'combat' | 'move' | 'suppress' | 'reviving' | 'downed';
export type RescueMode = 'sub' | 'deck';
export interface EnemyLite { x: number; z: number; alive: boolean; }
export interface RescueActorState {
  squadIdx: number; x: number; z: number; yaw: number; homeX: number; homeZ: number; homeYaw: number;
  moveSpeed: number; pose: RescuePose; targetIdx: number; suppressCd: number; suppressTimer: number;
  wantsShot: boolean; shotX: number; shotZ: number;
}
const SUB_HOMES: ReadonlyArray<[number, number, number]> = [[1.25, -3.95, Math.PI], [-1.62, -4.08, Math.PI], [-0.55, -14.15, Math.PI]];
// All 3 standing Control Room positions clear of bulkheads, chairs, and consoles with direct ladder sightlines
const SUB_COMBAT_HOMES: ReadonlyArray<[number, number, number]> = [[1.15, -2.55, 0], [-1.25, -2.55, 0], [-1.05, 1.85, Math.PI]];
// Flanking positions clear of DECK_CRATE_SLOTS colliders
const DECK_HOMES: ReadonlyArray<[number, number, number]> = [[-1.95, 16.0, Math.PI], [1.95, 15.3, Math.PI], [-1.75, 9.8, Math.PI]];
const ARRIVE_DIST_M = 1.72, MOVE_SPEED_SUB = 3.25, MOVE_SPEED_DECK = 4.45;

/** Smart Solo/Co-Op AI Rescue Controller shared by Stage 1 Sub Defense & Stage 3 Deck Hijack. */
export function createSquadReviveAi(medical: MedicalSystem) {
  const states: RescueActorState[] = [1, 2, 3].map((squadIdx, i) => ({
    squadIdx, x: SUB_HOMES[i][0], z: SUB_HOMES[i][1], yaw: SUB_HOMES[i][2],
    homeX: SUB_HOMES[i][0], homeZ: SUB_HOMES[i][1], homeYaw: SUB_HOMES[i][2],
    moveSpeed: 0, pose: 'idle', targetIdx: -1, suppressCd: 0, suppressTimer: 0, wantsShot: false, shotX: 0, shotZ: 0,
  }));
  let mode: RescueMode = 'sub', playerCalledHelp = false, playerDownElapsed = 0;

  function clampDownedClear(s: RescueActorState) {
    if (mode === 'deck') {
      const [rx, rz] = pushOutDeckProps(s.x, s.z, 0.52);
      s.x = THREE.MathUtils.clamp(rx, -2.5, 2.5); s.z = THREE.MathUtils.clamp(rz, 0.6, 18.8);
    } else {
      const cl = resolveInteriorMove(s.x, s.z, THREE.MathUtils.clamp(s.x, -1.85, 1.85), s.z, null);
      s.x = THREE.MathUtils.clamp(cl.x, -1.85, 1.85);
      // Keep knocked body clear of watertight bulkhead seams at Z = -6.2, 4.2, 14.2
      s.z = Math.abs(cl.z + 6.2) < 0.72 ? (cl.z < -6.2 ? -6.92 : -5.48)
        : Math.abs(cl.z - 4.2) < 0.72 ? (cl.z < 4.2 ? 3.48 : 4.92)
        : Math.abs(cl.z - 14.2) < 0.72 ? (cl.z < 14.2 ? 13.48 : 14.92) : cl.z;
    }
    medical.squad[s.squadIdx].x = s.x; medical.squad[s.squadIdx].z = s.z;
  }

  function setMode(next: RescueMode) {
    mode = next; playerCalledHelp = false; playerDownElapsed = 0;
    const homes = next === 'deck' ? DECK_HOMES : SUB_HOMES;
    for (let i = 0; i < 3; i++) {
      const s = states[i];
      s.homeX = homes[i][0]; s.homeZ = homes[i][1]; s.homeYaw = homes[i][2]; s.x = s.homeX; s.z = s.homeZ; s.yaw = s.homeYaw;
      s.moveSpeed = 0; s.pose = 'idle'; s.targetIdx = -1; s.suppressCd = 0; s.suppressTimer = 0; s.wantsShot = false;
      medical.squad[s.squadIdx].x = s.x; medical.squad[s.squadIdx].z = s.z;
    }
  }
  const hasRescuerFor = (ti: number) => { for (let i = 0; i < 3; i++) if (states[i].targetIdx === ti) return true; return false; };

  function findNearestAvailableRescuer(targetIdx: number, allowInterruptAi: boolean): RescueActorState | null {
    const t = medical.squad[targetIdx]; if (!t) return null;
    let best: RescueActorState | null = null, bestD = 999;
    for (let i = 0; i < 3; i++) {
      const s = states[i], m = medical.squad[s.squadIdx];
      if (s.squadIdx === targetIdx || m.downed || m.bledOut || (s.targetIdx === 0 && targetIdx !== 0) || (s.targetIdx >= 1 && !allowInterruptAi)) continue;
      const d = Math.hypot(t.x - s.x, t.z - s.z); if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  function callForHelp(): string | null {
    const p = medical.squad[0]; if (!p.downed || p.bledOut) return null;
    playerCalledHelp = true; if (medical.getTotalMedkits() <= 0) return null;
    for (let i = 0; i < 3; i++) { const s = states[i], m = medical.squad[s.squadIdx]; if (s.targetIdx === 0 && !m.downed && !m.bledOut) return m.label; }
    const r = findNearestAvailableRescuer(0, true); if (!r) return null;
    if (r.targetIdx >= 1) { const prev = medical.squad[r.targetIdx]; if (prev && prev.reviverIdx === r.squadIdx) { prev.reviverIdx = -1; prev.reviveProgress = 0; } }
    r.targetIdx = 0; p.reviverIdx = r.squadIdx; return medical.squad[r.squadIdx].label;
  }

  function computeSubWaypoint(s: RescueActorState, tx: number, tz: number, onOpenDoor?: (idx: number) => void): [number, number] {
    const rA = getRoomFromZ(s.z), rT = getRoomFromZ(tz);
    if (rA !== rT) {
      const stepDir = rT > rA ? 1 : -1;
      const doorIdx = stepDir > 0 ? (rA === 0 ? 0 : rA === 1 ? 1 : 2) : (rA === 4 ? 2 : rA >= 2 ? 1 : 0);
      const dz = DOOR_ZS[doorIdx];
      if (rA === 3 && Math.abs(s.x) < 0.52 && s.z > 9.5 && s.z < 13.4) return [s.squadIdx % 2 === 0 ? -0.88 : 0.88, dz];
      if (Math.abs(s.z - dz) < 1.25 && onOpenDoor) onOpenDoor(doorIdx);
      if (Math.abs(s.z - dz) > 0.35 && ((s.z < dz && stepDir > 0) || (s.z > dz && stepDir < 0))) return [0, dz + stepDir * 0.72];
    }
    if (rA === 1 && Math.abs(s.x) < 0.65 && Math.abs(s.z + 1.4) < 1.15) return [s.x < 0 ? -1.05 : 1.05, tz];
    return [tx, tz];
  }

  function computeDeckWaypoint(s: RescueActorState, tx: number, tz: number): [number, number] {
    if (((s.z < 9.5 && tz > 12.8) || (s.z > 12.8 && tz < 9.5)) && Math.abs(s.x) < 1.55) return [s.x < 0 ? -2.05 : 2.05, 11.2];
    if (((s.z < 2.8 && tz > 6.2) || (s.z > 6.2 && tz < 2.8)) && Math.abs(s.x) < 1.75) return [s.x < 0 ? -2.15 : 2.15, 4.4];
    return [tx, tz];
  }

  function findThreatAhead(s: RescueActorState, enemies: readonly EnemyLite[], tx: number, tz: number): EnemyLite | null {
    const fdx = tx - s.x, fdz = tz - s.z, fLen = Math.hypot(fdx, fdz) || 1, fx = fdx / fLen, fz = fdz / fLen;
    let best: EnemyLite | null = null, bestD = 9.0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]; if (!e.alive) continue;
      const dx = e.x - s.x, dz = e.z - s.z, d = Math.hypot(dx, dz);
      if (d >= 0.8 && d <= bestD && (dx * fx + dz * fz) / d > 0.55) { bestD = d; best = e; }
    }
    return best;
  }

  function findNearestEnemy(s: RescueActorState, enemies: readonly EnemyLite[]): EnemyLite | null {
    let best: EnemyLite | null = null, bestD = 999;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]; if (!e.alive) continue;
      const d = Math.hypot(e.x - s.x, e.z - s.z);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function moveToward(s: RescueActorState, tx: number, tz: number, spd: number, dt: number) {
    const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
    if (d < 0.05) { s.moveSpeed = 0; return; }
    const nx = s.x + (dx / d) * Math.min(d, spd * dt), nz = s.z + (dz / d) * Math.min(d, spd * dt);
    if (mode === 'deck') {
      const [rx, rz] = pushOutDeckProps(nx, nz, 0.36);
      s.moveSpeed = Math.hypot(rx - s.x, rz - s.z) / Math.max(0.001, dt);
      s.x = THREE.MathUtils.clamp(rx, -2.85, 2.85); s.z = THREE.MathUtils.clamp(rz, 0.2, 19.3);
    } else {
      const res = resolveInteriorMove(s.x, s.z, nx, nz, null);
      s.moveSpeed = Math.hypot(res.x - s.x, res.z - s.z) / Math.max(0.001, dt);
      s.x = res.x; s.z = res.z;
    }
    s.yaw = Math.atan2(dx, dz);
  }

  function update(dt: number, px: number, pz: number, enemies: readonly EnemyLite[], isLosBlocked?: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean, onOpenDoor?: (idx: number) => void, combatActive = true) {
    medical.squad[0].x = px; medical.squad[0].z = pz;
    const anyDowned = medical.squad.some((m, idx) => idx >= 1 && m.downed && !m.bledOut);
    if (!combatActive && !anyDowned) {
      playerCalledHelp = false; playerDownElapsed = 0;
      for (let i = 0; i < 3; i++) {
        const s = states[i]; s.targetIdx = -1; s.wantsShot = false; s.moveSpeed = 0; s.pose = 'idle';
        s.x = s.homeX; s.z = s.homeZ; s.yaw = s.homeYaw;
        medical.squad[s.squadIdx].x = s.x; medical.squad[s.squadIdx].z = s.z;
      }
      return;
    }
    const p = medical.squad[0];
    if (p.downed && !p.bledOut) { playerDownElapsed += dt; if (!playerCalledHelp && playerDownElapsed >= 0.6 && medical.getTotalMedkits() > 0) callForHelp(); }
    else { playerCalledHelp = false; playerDownElapsed = 0; }
    for (let i = 0; i < 3; i++) {
      const s = states[i], m = medical.squad[s.squadIdx]; s.wantsShot = false;
      if (m.downed || m.bledOut) {
        if (s.targetIdx >= 0) { const prev = medical.squad[s.targetIdx]; if (prev && prev.reviverIdx === s.squadIdx) { prev.reviverIdx = -1; prev.reviveProgress = 0; } s.targetIdx = -1; }
        s.pose = 'downed'; s.moveSpeed = 0; clampDownedClear(s); continue;
      }
      if (s.targetIdx >= 0) { const t = medical.squad[s.targetIdx]; if (!t || !t.downed || t.bledOut || medical.getTotalMedkits() <= 0 || t.reviverIdx === 0) s.targetIdx = -1; }
    }
    if (p.downed && !p.bledOut && playerCalledHelp && medical.getTotalMedkits() > 0 && !hasRescuerFor(0)) callForHelp();
    if (mode === 'sub' ? medical.locker.medkits > 0 : medical.getTotalMedkits() > 0) {
      for (let ti = 1; ti <= 3; ti++) {
        const tm = medical.squad[ti]; if (!tm.downed || tm.bledOut || tm.reviverIdx === 0 || hasRescuerFor(ti)) continue;
        const r = findNearestAvailableRescuer(ti, false); if (r) { r.targetIdx = ti; tm.reviverIdx = r.squadIdx; }
      }
    }
    const spd = mode === 'deck' ? MOVE_SPEED_DECK : MOVE_SPEED_SUB;
    for (let i = 0; i < 3; i++) {
      const s = states[i], m = medical.squad[s.squadIdx]; if (m.downed || m.bledOut) continue;
      if (s.suppressCd > 0) s.suppressCd = Math.max(0, s.suppressCd - dt);
      let goalX = combatActive && mode === 'sub' ? SUB_COMBAT_HOMES[i][0] : s.homeX;
      let goalZ = combatActive && mode === 'sub' ? SUB_COMBAT_HOMES[i][1] : s.homeZ;
      const goalYaw = combatActive && mode === 'sub' ? SUB_COMBAT_HOMES[i][2] : s.homeYaw;
      if (s.targetIdx >= 0) {
        const tgt = medical.squad[s.targetIdx];
        if (Math.hypot(tgt.x - s.x, tgt.z - s.z) <= ARRIVE_DIST_M) {
          s.moveSpeed = 0; s.pose = 'reviving'; s.yaw = Math.atan2(tgt.x - s.x, tgt.z - s.z);
          tgt.reviverIdx = s.squadIdx; tgt.reviveProgress = Math.min(1, tgt.reviveProgress + (dt * ((window as any).__swsReviveMult || 1)) / REVIVE_SEC);
          if (tgt.reviveProgress >= 1) { medical.completeRevive(s.targetIdx, mode === 'sub'); s.targetIdx = -1; }
          continue;
        }
        if (s.suppressTimer > 0) { s.suppressTimer -= dt; s.pose = 'suppress'; s.moveSpeed = 0; continue; }
        if (s.suppressCd <= 0) {
          const threat = findThreatAhead(s, enemies, tgt.x, tgt.z);
          if (threat && (!isLosBlocked || !isLosBlocked(s.x, 1.25, s.z, threat.x, 1.2, threat.z))) {
            s.suppressCd = 1.6; s.suppressTimer = 0.42; s.wantsShot = true; s.shotX = threat.x; s.shotZ = threat.z;
            s.yaw = Math.atan2(threat.x - s.x, threat.z - s.z); s.pose = 'suppress'; s.moveSpeed = 0; continue;
          }
        }
        const [wx, wz] = mode === 'deck' ? computeDeckWaypoint(s, tgt.x, tgt.z) : computeSubWaypoint(s, tgt.x, tgt.z, onOpenDoor);
        moveToward(s, wx, wz, spd, dt); s.pose = 'move';
      } else {
        if (combatActive && mode === 'sub') {
          const ne = findNearestEnemy(s, enemies);
          if (ne && isLosBlocked && isLosBlocked(s.x, 1.25, s.z, ne.x, 1.2, ne.z)) {
            goalX = THREE.MathUtils.clamp(ne.x + (i === 1 ? 0.95 : -0.95), -1.65, 1.65);
            goalZ = ne.z + (s.z < ne.z ? -4.2 : 4.2);
          }
        }
        if (Math.hypot(goalX - s.x, goalZ - s.z) > 0.35) {
          const [wx, wz] = mode === 'deck' ? computeDeckWaypoint(s, goalX, goalZ) : computeSubWaypoint(s, goalX, goalZ, onOpenDoor);
          moveToward(s, wx, wz, spd * 0.92, dt); s.pose = 'move';
        } else {
          if (combatActive && mode === 'sub') { s.moveSpeed = 0; s.pose = 'combat'; }
          else { s.x = goalX; s.z = goalZ; s.yaw = goalYaw; s.moveSpeed = 0; s.pose = 'idle'; }
        }
      }
      m.x = s.x; m.z = s.z;
    }
  }

  function getIncomingRescuer(): { label: string; distM: number; dx: number; dz: number } | null {
    const p = medical.squad[0]; if (!p.downed || p.bledOut) return null;
    for (let i = 0; i < 3; i++) {
      const s = states[i], m = medical.squad[s.squadIdx];
      if (s.targetIdx === 0 && !m.downed && !m.bledOut) return { label: m.label, distM: Math.max(1, Math.round(Math.hypot(s.x - p.x, s.z - p.z))), dx: s.x - p.x, dz: s.z - p.z };
    }
    return null;
  }
  function findNearbyDownedAlly(px: number, pz: number, range = 2.2): number {
    let best = -1, bestD = range;
    for (let i = 1; i <= 3; i++) { const m = medical.squad[i]; if (!m.downed || m.bledOut) continue; const d = Math.hypot(m.x - px, m.z - pz); if (d <= bestD) { bestD = d; best = i; } }
    return best;
  }
  return { states, setMode, callForHelp, update, getIncomingRescuer, findNearbyDownedAlly, isRescuingPlayer: () => hasRescuerFor(0), reset: () => setMode(mode) };
}
export type SquadReviveAi = ReturnType<typeof createSquadReviveAi>;

/** Lightweight kneeling-revive / downed pose driver for crewModel.js rigs. */
export function applyCrewMedicalPose(m: any, pose: RescuePose, elapsed: number, phase: number) {
  const j = m?.joints; if (!j) return;
  if (pose === 'downed') {
    const sw = Math.sin(elapsed * 2.8 + phase) * 0.04;
    j.hips.position.y = 0.28 + sw * 0.2; j.spine.rotation.set(0.72, sw, 0.14); j.head.rotation.set(0.26, sw * 1.4, -0.1);
    j.leftLeg.hip.rotation.x = -1.25; j.leftLeg.knee.rotation.x = 1.6; j.rightLeg.hip.rotation.x = -0.95; j.rightLeg.knee.rotation.x = 1.45;
    j.leftArm.shoulder.rotation.set(-0.55, 0.2, -0.18); j.leftArm.elbow.rotation.x = -0.5; j.rightArm.shoulder.rotation.set(-0.45, -0.2, 0.18); j.rightArm.elbow.rotation.x = -0.6;
  } else if (pose === 'reviving') {
    j.hips.position.y = 0.46; j.spine.rotation.set(0.38, Math.sin(elapsed * 4.5 + phase) * 0.05, 0); j.head.rotation.set(0.26, 0, 0);
    j.leftLeg.hip.rotation.x = -1.1; j.leftLeg.knee.rotation.x = 1.45; j.rightLeg.hip.rotation.x = -0.35; j.rightLeg.knee.rotation.x = 1.15;
    j.leftArm.shoulder.rotation.set(-1.12, 0.22, -0.1); j.leftArm.elbow.rotation.x = -0.58; j.rightArm.shoulder.rotation.set(-1.05 + Math.sin(elapsed * 6.5) * 0.08, -0.22, 0.1); j.rightArm.elbow.rotation.x = -0.62;
  }
}
