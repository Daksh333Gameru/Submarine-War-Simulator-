import * as THREE from 'three';
import type { GuardActor } from './deckProps.ts';
import { pushOutDeckProps } from './deckCollision.ts';
import { isCrewKia } from './crewCasualties.ts';

const DECK_Y = 3.48;
// Clear flanking positions behind crates — never inside crate colliders or player center lane
const COVER_SLOTS: readonly { role: 'Helm' | 'Sonar' | 'Torpedo'; x: number; z: number }[] = [
  { role: 'Helm', x: -1.95, z: 16.0 },
  { role: 'Sonar', x: 1.95, z: 15.3 },
  { role: 'Torpedo', x: -1.75, z: 9.8 },
];
const STACK_SLOTS: readonly { x: number; z: number; yaw: number }[] = [
  { x: -1.18, z: -0.78, yaw: 2.18 },
  { x: 1.18, z: -0.78, yaw: -2.18 },
  { x: -1.32, z: 0.35, yaw: 2.55 },
];
const _orig = new THREE.Vector3();
const _dest = new THREE.Vector3();

export interface CrewActor {
  role: 'Helm' | 'Sonar' | 'Torpedo';
  member: any;
  baseX: number; baseZ: number;
  fireTimer: number; duckTimer: number; flashTimer: number; phase: number;
  gunGroup: THREE.Group; muzzle: THREE.Mesh; muzzleMat: THREE.MeshBasicMaterial;
}

/**
 * Reuses the 3 equipped crewmate sailor rigs from cutsceneWarmup in realistic
 * combat stances, stack-up formation at the closed Bridge door, breach sprint,
 * and Stage 4 bridge console poses (PEGI 12 — zero deaths/blood).
 */
export function createDeckCrewAI(
  warmup: { acquire: (q: string) => any } | null,
  onCallout?: (text: string) => void,
  onSound?: (k: string, a?: any) => void
) {
  const savedParents: Array<{ obj: any; parent: any; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];
  const attached: THREE.Object3D[] = [];
  const disposables: any[] = [];
  const actors: CrewActor[] = [];
  const stackTimer = [0, 0, 0], stuckTimer = [0, 0, 0], lastPos = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }], sidestepDir = [1, -1, 1];
  let calloutTimer = 2.0, announcedLeft = -1, bridgeMode = false, stackUpMode = false;

  function buildCarbine(darkMat: THREE.MeshStandardMaterial, metalMat: THREE.MeshStandardMaterial, flashGeo: THREE.SphereGeometry) {
    const g = new THREE.Group();
    const recGeo = new THREE.BoxGeometry(0.055, 0.08, 0.34), barGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.34, 6); barGeo.rotateX(Math.PI / 2);
    const magGeo = new THREE.BoxGeometry(0.036, 0.12, 0.052), stkGeo = new THREE.BoxGeometry(0.044, 0.095, 0.18);
    const rec = new THREE.Mesh(recGeo, metalMat), bar = new THREE.Mesh(barGeo, darkMat); bar.position.set(0, 0.015, 0.32);
    const mag = new THREE.Mesh(magGeo, darkMat); mag.position.set(0, -0.075, 0.06); mag.rotation.x = 0.22;
    const stk = new THREE.Mesh(stkGeo, darkMat); stk.position.set(0, -0.01, -0.22);
    const muzzleMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const muzzle = new THREE.Mesh(flashGeo, muzzleMat); muzzle.position.set(0, 0.015, 0.52);
    g.add(rec, bar, mag, stk, muzzle); g.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    disposables.push(recGeo, barGeo, magGeo, stkGeo, muzzleMat); return { group: g, muzzle, muzzleMat };
  }

  function spawn(deckGroup: THREE.Group, quality: string) {
    cleanup(); if (!warmup) return;
    const cached = warmup.acquire(quality || 'high'); if (!cached?.crew?.length) return;
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x161f29, roughness: 0.62, metalness: 0.52 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x2f3e4e, roughness: 0.38, metalness: 0.78 });
    const flashGeo = new THREE.SphereGeometry(0.075, 6, 5); disposables.push(darkMat, metalMat, flashGeo);
    for (let i = 0; i < 3; i++) {
      const slot = COVER_SLOTS[i], member = cached.crew[i]; if (!member) continue;
      savedParents.push({ obj: member.root, parent: member.root.parent, pos: member.root.position.clone(), rot: member.root.rotation.clone(), vis: member.root.visible });
      const kia = isCrewKia(slot.role);
      deckGroup.add(member.root); member.root.visible = !kia; member.setTacticalHelmet?.(true);
      member.root.position.set(slot.x, DECK_Y, slot.z); member.root.rotation.set(0, Math.PI, 0);
      member.root.traverse((o: any) => { if (o.isMesh) o.frustumCulled = false; });
      const gun = buildCarbine(darkMat, metalMat, flashGeo);
      gun.group.position.set(0.11, 0.33, 0.21); gun.group.rotation.set(0.04, 0.08, 0); gun.group.visible = !kia;
      member.joints.spine.add(gun.group); attached.push(gun.group);
      actors.push({ role: slot.role, member, baseX: slot.x, baseZ: slot.z, fireTimer: 1.0 + i * 0.75, duckTimer: 0, flashTimer: 0, phase: i * 1.9, gunGroup: gun.group, muzzle: gun.muzzle, muzzleMat: gun.muzzleMat });
      stackTimer[i] = 0; stuckTimer[i] = 0; lastPos[i].x = slot.x; lastPos[i].z = slot.z;
    }
    bridgeMode = false; calloutTimer = 1.6; announcedLeft = -1;
    if (onCallout && !isCrewKia('Helm')) onCallout('Driver: Squad flanking — covering your push!');
  }

  function poseCrew(m: any, crouchBlend: number, recoil: number, t: number, phase: number) {
    const j = m.joints, c = Math.max(0, Math.min(1, crouchBlend)), breathe = Math.sin(t * 2.1 + phase);
    j.hips.position.y = 0.84 - c * 0.28 + breathe * 0.008;
    j.spine.rotation.set(0.12 + c * 0.22 - recoil * 0.14 + breathe * 0.018, -0.16, Math.cos(t * 1.4 + phase) * 0.02);
    j.head.rotation.set(-0.08 - c * 0.10 + recoil * 0.08, 0.14, 0);
    j.leftLeg.hip.rotation.x = -0.34 - c * 0.64; j.leftLeg.knee.rotation.x = 0.48 + c * 0.90;
    j.rightLeg.hip.rotation.x = -0.14 - c * 0.64; j.rightLeg.knee.rotation.x = 0.32 + c * 0.86;
    j.rightArm.shoulder.rotation.set(-0.62 + c * 0.14 - recoil * 0.14, -0.26, 0.20); j.rightArm.elbow.rotation.set(-1.34, 0, -0.16);
    j.leftArm.shoulder.rotation.set(-0.92 + c * 0.14 - recoil * 0.10, 0.50, -0.26); j.leftArm.elbow.rotation.set(-0.98, 0, 0.26);
  }

  function poseConsole(m: any, t: number, idx: number) {
    const j = m.joints;
    j.hips.position.y = 0.88 + Math.sin(t * 1.9 + idx) * 0.012;
    j.spine.rotation.set(0.08, Math.sin(t * 0.9 + idx) * 0.05, 0); j.head.rotation.set(0.14, Math.sin(t * 0.7 + idx * 1.4) * 0.14, 0);
    j.leftLeg.hip.rotation.x = -0.06; j.leftLeg.knee.rotation.x = 0.12; j.rightLeg.hip.rotation.x = 0.04; j.rightLeg.knee.rotation.x = 0.08;
    j.rightArm.shoulder.rotation.set(-0.82 + Math.sin(t * 3.1 + idx) * 0.06, -0.14, 0.08); j.rightArm.elbow.rotation.set(-0.95, 0, 0);
    j.leftArm.shoulder.rotation.set(-0.78 + Math.cos(t * 2.7 + idx) * 0.06, 0.14, -0.08); j.leftArm.elbow.rotation.set(-0.92, 0, 0);
  }

  function poseForBreach(a: CrewActor, crouch: number, recoil: number, moveSpeed: number, t: number, idx: number) {
    poseCrew(a.member, crouch, recoil, t, a.phase + idx * 0.4);
    const j = a.member.joints, mv = Math.min(1, moveSpeed / 3.8);
    if (mv > 0.04) {
      const cy = Math.sin(t * 11.5 + idx * 1.3); j.hips.position.y += Math.abs(cy) * 0.04 * mv;
      j.leftLeg.hip.rotation.x += cy * 0.56 * mv; j.leftLeg.knee.rotation.x += Math.max(0, -cy) * 0.58 * mv;
      j.rightLeg.hip.rotation.x -= cy * 0.56 * mv; j.rightLeg.knee.rotation.x += Math.max(0, cy) * 0.58 * mv;
    }
  }

  function assignToBridge(bridgeGroup: THREE.Group, slots: readonly { role: 'Helm' | 'Sonar' | 'Torpedo'; x: number; z: number; rotY: number }[]) {
    if (!actors.length) return; bridgeMode = true; stackUpMode = false;
    for (const a of actors) {
      if (isCrewKia(a.role)) { a.member.root.visible = false; a.gunGroup.visible = false; a.muzzleMat.opacity = 0; continue; }
      const slot = slots.find((s) => s.role === a.role) || slots[0]; if (!slot) continue;
      a.gunGroup.visible = false; a.muzzleMat.opacity = 0; a.member.setTacticalHelmet?.(false);
      bridgeGroup.add(a.member.root); a.member.root.visible = true;
      a.member.root.position.set(slot.x, DECK_Y, slot.z); a.member.root.rotation.set(0, slot.rotY, 0);
    }
  }

  function updateBridge(elapsed: number) {
    if (!bridgeMode) return;
    for (let i = 0; i < actors.length; i++) if (!isCrewKia(actors[i].role)) poseConsole(actors[i].member, elapsed, i);
  }

  function update(dt: number, elapsed: number, guards: GuardActor[], fxPool: { spawnTracer: (a: THREE.Vector3, b: THREE.Vector3) => void } | null, playerX = 0, playerZ = 18.2, rescueStates?: ReadonlyArray<{ x: number; z: number; yaw: number; moveSpeed: number; pose: string; wantsShot: boolean; shotX: number; shotZ: number }>, applyMed?: (m: any, pose: any, el: number, ph: number) => void, isLosBlocked?: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean) {
    if (!actors.length) return;
    if (bridgeMode) { updateBridge(elapsed); return; }
    if (stackUpMode) {
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (isCrewKia(a.role)) { a.member.root.visible = false; a.gunGroup.visible = false; a.muzzleMat.opacity = 0; continue; }
        const sl = STACK_SLOTS[i] || STACK_SLOTS[0], pos = a.member.root.position;
        a.member.setTacticalHelmet?.(true); a.muzzleMat.opacity = 0;
        const dGoal = Math.hypot(sl.x - pos.x, sl.z - pos.z);
        if (dGoal <= 0.14 || stackTimer[i] >= 4.0) {
          pos.set(sl.x, DECK_Y, sl.z); a.member.root.rotation.y = sl.yaw; poseCrew(a.member, 0.22, 0, elapsed, a.phase); continue;
        }
        stackTimer[i] += dt;
        const laneX = pos.x < 0 ? -2.45 : 2.45;
        let wx = sl.x, wz = sl.z;
        // Route through clear outer port/starboard corridors around mid-deck crate rows
        if (pos.z > 12.6 && Math.abs(pos.x) < 1.95) { wx = laneX; wz = 11.4; }
        else if (pos.z > 6.2 && Math.abs(pos.x) < 1.95) { wx = laneX; wz = 4.6; }
        else if (pos.z > 2.4) { wx = laneX; wz = 1.4; }
        let dx = wx - pos.x, dz = wz - pos.z, d = Math.hypot(dx, dz) || 1;
        const moved = Math.hypot(pos.x - lastPos[i].x, pos.z - lastPos[i].z);
        if (moved < 0.15 * (dt / 0.6)) stuckTimer[i] += dt; else stuckTimer[i] = 0;
        if (stuckTimer[i] >= 0.6) {
          stuckTimer[i] = 0; sidestepDir[i] = pos.x > 1.8 ? -1 : pos.x < -1.8 ? 1 : -sidestepDir[i];
          dx = sidestepDir[i] * 0.9; dz = -0.35; d = Math.hypot(dx, dz);
        }
        lastPos[i].x = pos.x; lastPos[i].z = pos.z;
        const step = Math.min(dGoal, 6.2 * dt), [nx, nz] = pushOutDeckProps(pos.x + (dx / d) * step, pos.z + (dz / d) * step, 0.34);
        pos.x = THREE.MathUtils.clamp(nx, -2.75, 2.75); pos.z = nz;
        a.member.root.rotation.y = Math.atan2(dx, dz); poseForBreach(a, 0.14, 0, 5.2, elapsed, i);
      }
      return;
    }
    const aliveGuards = guards.filter((g) => g.alive); calloutTimer -= dt;
    if (aliveGuards.length > 0 && aliveGuards.length !== announcedLeft && calloutTimer <= 0) {
      announcedLeft = aliveGuards.length; calloutTimer = 4.2;
      if (!isCrewKia('Sonar') && aliveGuards.length <= 2) onCallout?.(aliveGuards.length === 1 ? 'Sonar: One guard left — finish it!' : 'Sonar: Two guards left!');
      else if (!isCrewKia('Helm')) onCallout?.('Driver: Suppressing from flanks!');
    }
    for (let ai = 0; ai < actors.length; ai++) {
      const a = actors[ai];
      if (isCrewKia(a.role)) { a.member.root.visible = false; a.gunGroup.visible = false; a.muzzleMat.opacity = 0; continue; }
      const rs = rescueStates?.[ai]; a.member.setTacticalHelmet?.(true); a.phase += dt * 1.4;
      if (a.duckTimer > 0) a.duckTimer -= dt;
      if (a.flashTimer > 0) { a.flashTimer -= dt; a.muzzleMat.opacity = Math.max(0, a.flashTimer / 0.08); } else a.muzzleMat.opacity = 0;
      if (rs && rs.pose !== 'idle') {
        const [rx, rz] = pushOutDeckProps(rs.x, rs.z, 0.36);
        a.member.root.position.set(rx, DECK_Y, rz); a.member.root.rotation.set(0, rs.yaw, 0);
        a.gunGroup.visible = rs.pose !== 'downed' && rs.pose !== 'reviving';
        if (rs.pose === 'downed' || rs.pose === 'reviving') { applyMed?.(a.member, rs.pose, elapsed, a.phase); continue; }
        poseForBreach(a, rs.pose === 'suppress' ? 0.3 : 0.14, rs.wantsShot ? 0.8 : 0, rs.moveSpeed, elapsed, ai);
        if (rs.wantsShot && fxPool) { a.flashTimer = 0.085; _orig.set(rx, DECK_Y + 1.18, rz); _dest.set(rs.shotX, DECK_Y + 1.15, rs.shotZ); fxPool.spawnTracer(_orig, _dest); onSound?.('enemySmg', 9); }
        continue;
      }
      a.gunGroup.visible = true;
      const peeking = aliveGuards.length > 0 && a.duckTimer <= 0 && Math.sin(a.phase) > -0.45;
      const crouchAmt = !peeking && aliveGuards.length > 0 ? 1 : 0.18;
      poseCrew(a.member, crouchAmt, a.flashTimer > 0 ? a.flashTimer / 0.085 : 0, elapsed, a.phase);
      const sideClamp = a.baseX < 0 ? -Math.abs(Math.sin(a.phase * 0.7) * 0.25) : Math.abs(Math.sin(a.phase * 0.7) * 0.25);
      let ax = a.baseX + sideClamp, az = a.baseZ;
      const sepDx = ax - playerX, sepDz = az - playerZ, sepD = Math.hypot(sepDx, sepDz);
      if (sepD < 1.8) { const push = 1.8 / Math.max(0.05, sepD); ax = playerX + (sepD > 0.05 ? sepDx * push : (a.baseX < 0 ? -1.8 : 1.8)); az = playerZ + (sepD > 0.05 ? sepDz * push : -0.8); }
      [ax, az] = pushOutDeckProps(ax, az, 0.36); a.member.root.position.set(ax, DECK_Y, az);
      if (aliveGuards.length > 0) {
        let tgt = aliveGuards[(Math.abs(Math.round(a.phase)) + (a.role === 'Sonar' ? 1 : 0)) % aliveGuards.length];
        if (isLosBlocked) { for (let gi = 0; gi < aliveGuards.length; gi++) { const g = aliveGuards[gi]; if (!isLosBlocked(ax, DECK_Y + 1.25, az, g.localPos.x, DECK_Y + 1.15, g.localPos.z)) { tgt = g; break; } } }
        const clearLos = !isLosBlocked || !isLosBlocked(ax, DECK_Y + 1.25, az, tgt.localPos.x, DECK_Y + 1.15, tgt.localPos.z);
        a.member.root.rotation.set(0, Math.atan2(tgt.localPos.x - ax, tgt.localPos.z - az), 0);
        a.fireTimer -= dt;
        if (peeking && clearLos && a.fireTimer <= 0) {
          a.fireTimer = 0.65 + Math.random() * 0.45; a.flashTimer = 0.095; a.muzzleMat.opacity = 1.0;
          if (fxPool) { _orig.set(ax + 0.14, DECK_Y + 1.18, az - 0.35); _dest.set(tgt.localPos.x + (Math.random() - 0.5) * 0.32, DECK_Y + 1.1 + (Math.random() - 0.5) * 0.2, tgt.localPos.z); fxPool.spawnTracer(_orig, _dest); }
          onSound?.('enemySmg', Math.hypot(ax, az - 16) + 4);
          if (Math.random() < 0.72) { tgt.hp = Math.max(0, tgt.hp - 12); tgt.hitFlash = 0.55; if (tgt.hp <= 0) tgt.alive = false; }
          if (Math.random() < 0.18) a.duckTimer = 0.9;
        }
      } else a.member.root.rotation.set(0, Math.PI, 0);
    }
  }

  function cleanup() {
    for (const r of attached) if (r.parent) r.parent.remove(r); attached.length = 0;
    for (const s of savedParents) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    for (const a of actors) a.member.setTacticalHelmet?.(false);
    savedParents.length = 0; actors.length = 0; bridgeMode = false; stackUpMode = false;
    for (const d of disposables) d.dispose(); disposables.length = 0;
  }
  const setRoleVisible = (role: 'Helm' | 'Sonar' | 'Torpedo', visible: boolean) => {
    for (let i = 0; i < actors.length; i++) if (actors[i].role === role) actors[i].member.root.visible = visible && !isCrewKia(role);
  };
  return { spawn, assignToBridge, updateBridge, update, cleanup, setRoleVisible, setStackUp: (on: boolean) => { stackUpMode = on; if (on) for (let i = 0; i < 3; i++) { stackTimer[i] = 0; stuckTimer[i] = 0; } }, getActors: () => actors, poseForBreach, poseConsoleFor: (a: CrewActor, t: number, idx: number) => poseConsole(a.member, t, idx), isInBridge: () => bridgeMode, dispose: cleanup };
}
