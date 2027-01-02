/**
 * Fair 4-state enemy warship AI: PATROL, INVESTIGATE, HUNT, EVADE.
 * Clue-based detection (visual shallow, speed-scaled noise, torpedo/blast datums)
 * with obstacle/separation steering, difficulty scaling, fleet radio assist,
 * and fair torpedo evasion. Zero psychic tracking.
 */
import { ARENA_LIMIT, DIFF_CFG, wrapAngle, clamp, initShipAI } from './enemyConfig.js';
import { getEnemyCombatDiff } from './enemyDifficulty.ts';
import { getShipSpeedMult } from './warshipDamageState.ts';

export function createEnemyAI(callbacks = {}) {
  const { onHuntStart, onDropDepthCharge, onFireMissile } = callbacks;
  let difficulty = 'normal', alertLevel = 'clear', huntCount = 0, matchGraceSec = 4.0, heavyHoldSec = 0, detectRateMult = 1.0;
  const setDifficulty = (next) => { difficulty = next === 'easy' || next === 'hard' ? next : 'normal'; };
  const setDetectRateMult = (m) => { detectRateMult = Math.max(0.4, Math.min(1.5, Number(m) || 1.0)); };
  const ensureAI = (ships) => { for (let i = 0; i < ships.length; i++) if (!ships[i].ai) initShipAI(ships[i], i); };
  function resetAll(ships, nextDiff = difficulty) {
    setDifficulty(nextDiff); alertLevel = 'clear'; huntCount = 0; matchGraceSec = 4.0; heavyHoldSec = 0;
    for (let i = 0; i < ships.length; i++) initShipAI(ships[i], i);
  }
  function radioNearby(sourceShip, ships, x, z, depth) {
    const cfg = DIFF_CFG[difficulty]; if (cfg.radioCount <= 0) return;
    const candidates = [];
    for (let i = 0; i < ships.length; i++) {
      const other = ships[i];
      if (other === sourceShip || !other.active || !other.alive || other.team === 'player' || !other.ai || other.ai.state === 'HUNT') continue;
      const dist = Math.hypot(other.x - sourceShip.x, other.z - sourceShip.z);
      if (dist <= cfg.radioRange) candidates.push({ other, dist });
    }
    candidates.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < Math.min(cfg.radioCount, candidates.length); i++) {
      const ally = candidates[i].other.ai;
      ally.datumX = x; ally.datumZ = z; ally.datumDepth = depth;
      ally.investigateTimer = cfg.investigateSec; ally.meter = Math.max(ally.meter, 0.55);
      if (ally.state === 'PATROL') ally.state = 'INVESTIGATE';
    }
  }
  function reportNoiseDatum(ships, x, z, radius = 340, depth = 6, severity = 0.55) {
    ensureAI(ships); const cfg = DIFF_CFG[difficulty];
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i]; if (!s.active || !s.alive || s.team === 'player') continue;
      const dist = Math.hypot(s.x - x, s.z - z); if (dist > radius) continue;
      const ai = s.ai; ai.datumX = x; ai.datumZ = z; ai.datumDepth = depth;
      ai.investigateTimer = cfg.investigateSec; ai.meter = Math.min(1, ai.meter + severity * clamp(1.2 - dist / radius, 0.25, 1));
      if (ai.state === 'PATROL') ai.state = 'INVESTIGATE';
    }
  }
  function computeClueStrength(ship, subState, cfg) {
    const dist = Math.hypot(subState.position.x - ship.x, subState.position.z - ship.z), depth = subState.depth;
    const visFactor = depth >= 18 ? 0 : depth <= 12 ? 1.0 : 1.0 - (depth - 12) / 6;
    const visRange = cfg.visualRange * visFactor;
    const visClue = visFactor > 0 && dist < visRange ? clamp(1.15 - dist / Math.max(1, visRange), 0, 1) * 1.15 : 0;
    const speedMag = Math.abs(subState.speed);
    let noiseRange = speedMag < 0.7 ? cfg.noiseBase * 0.42 : cfg.noiseBase + speedMag * cfg.noisePerSpd;
    if (depth >= 18 && speedMag <= 4.5) noiseRange *= 0.35;
    const noiseClue = dist < noiseRange ? clamp(1.1 - dist / Math.max(1, noiseRange), 0, 1) : 0;
    return Math.max(visClue, noiseClue);
  }
  function addAvoidance(ship, ships, obstacles, vec, minSep = 82) {
    for (let i = 0; i < ships.length; i++) {
      const o = ships[i]; if (o === ship || !o.active || !o.alive) continue;
      const dx = ship.x - o.x, dz = ship.z - o.z, d = Math.hypot(dx, dz);
      if (d > 0.1 && d < minSep) { const w = (1 - d / minSep) * 1.9; vec.x += (dx / d) * w; vec.z += (dz / d) * w; }
    }
    const buoys = (obstacles && obstacles.buoys) || [], rocks = (obstacles && obstacles.rocks) || [];
    for (let i = 0; i < buoys.length; i++) {
      const dx = ship.x - buoys[i][0], dz = ship.z - buoys[i][1], d = Math.hypot(dx, dz);
      if (d > 0.1 && d < 36) { const w = (1 - d / 36) * 2.2; vec.x += (dx / d) * w; vec.z += (dz / d) * w; }
    }
    for (let i = 0; i < rocks.length; i++) {
      const dx = ship.x - rocks[i][0], dz = ship.z - rocks[i][1], d = Math.hypot(dx, dz);
      if (d > 0.1 && d < 30) { const w = (1 - d / 30) * 1.8; vec.x += (dx / d) * w; vec.z += (dz / d) * w; }
    }
    if (Math.abs(ship.x) > ARENA_LIMIT - 50) vec.x += (ship.x > 0 ? -1 : 1) * 1.8;
    if (ship.z > -95) vec.z -= 1.8; else if (ship.z < -ARENA_LIMIT - 60) vec.z += 1.8;
  }
  function checkTorpedoEvade(ship, torpedoes, cfg, dt) {
    const ai = ship.ai; if (ai.evadeCooldown > 0) ai.evadeCooldown -= dt;
    if (ai.evadeTimer > 0) { ai.evadeTimer -= dt; return true; }
    if (!torpedoes || !torpedoes.length || ai.evadeCooldown > 0) return false;
    for (let i = 0; i < torpedoes.length; i++) {
      const t = torpedoes[i]; if (!t || t.phase !== 'running') continue;
      const dx = t.pos.x - ship.x, dz = t.pos.z - ship.z, d = Math.hypot(dx, dz);
      if (d > cfg.evadeRange || d < 8 || ai.checkedTorps.has(t)) continue;
      const tfx = -Math.sin(t.heading), tfz = -Math.cos(t.heading);
      if (((-dx * tfx) + (-dz * tfz)) / d < 0.62) continue;
      ai.checkedTorps.add(t);
      if (Math.random() <= cfg.evadeChance) {
        ai.evadeSide = tfx * dz - tfz * dx >= 0 ? 1 : -1;
        ai.evadeTimer = cfg.evadeDur; ai.evadeCooldown = 4.5; ai.state = 'EVADE'; return true;
      }
    }
    return false;
  }
  function steerShip(s, ai, cfg, dt, ships, obstacles, isSurface, holdFire, subDepth = 0) {
    const steer = { x: 0, z: 0 };
    let targetSpeed = cfg.patrolSpeed, turnMult = 1.0;
    if (ai.state === 'EVADE') {
      steer.x = Math.cos(s.heading) * ai.evadeSide * 1.4 - Math.sin(s.heading) * 0.45;
      steer.z = -Math.sin(s.heading) * ai.evadeSide * 1.4 - Math.cos(s.heading) * 0.45;
      targetSpeed = cfg.huntSpeed * cfg.evadeMult; turnMult = 1.75;
    } else if (ai.state === 'HUNT') {
      const dx = ai.datumX - s.x, dz = ai.datumZ - s.z, d = Math.hypot(dx, dz);
      targetSpeed = cfg.huntSpeed; turnMult = 1.25;
      if (isSurface && d > 0.1) {
        // Stage 4 clean naval standoff lanes: 300m-650m (never bunching at 60m)
        if (d > 650) { steer.x = dx / d; steer.z = dz / d; }
        else if (d < 300) { steer.x = -dx / d; steer.z = -dz / d; }
        else { steer.x = (-dz / d) * ai.orbitDir; steer.z = (dx / d) * ai.orbitDir; }
      } else if (d > 26) { steer.x = dx / d; steer.z = dz / d; }
      else { ai.orbitPhase += dt * 0.5 * ai.orbitDir; steer.x = Math.cos(ai.orbitPhase); steer.z = -Math.sin(ai.orbitPhase); }
      if (!holdFire && d < 88 && ai.dcTimer <= 0 && onDropDepthCharge) {
        ai.dcTimer = cfg.dcCooldown;
        const sternX = Math.sin(s.heading) * 32, sternZ = Math.cos(s.heading) * 32, sideX = Math.cos(s.heading), sideZ = -Math.sin(s.heading);
        for (let b = 0; b < cfg.dcBurst; b++) {
          const lateral = b === 0 ? (Math.random() - 0.5) * 6 : (b % 2 === 0 ? 1 : -1) * 9;
          onDropDepthCharge(s.x + sternX + sideX * lateral, s.z + sternZ + sideZ * lateral, clamp(ai.datumDepth + (Math.random() - 0.5) * 6, 14, 56), cfg.dcDamage, b * 0.55, { ownerId: s.id, team: 'enemy' });
        }
      }
      const mCfg = getEnemyCombatDiff(difficulty);
      if (!holdFire && (isSurface || subDepth < 18) && onFireMissile && ai.mslTimer <= 0 && d >= (isSurface ? 180 : 78) && d <= (isSurface ? 720 : mCfg.detectRange)) {
        ai.mslTimer = mCfg.fireCooldownSec;
        for (let b = 0; b < mCfg.burstCount; b++) onFireMissile(s, b * 0.75);
        for (let j = 0; j < ships.length; j++) {
          const ally = ships[j];
          if (ally !== s && ally.active && ally.alive && ally.team !== 'player' && ally.ai && ally.ai.state === 'HUNT') {
            ally.ai.mslTimer = Math.max(ally.ai.mslTimer, 1.35 + (j % 3) * 0.25);
          }
        }
      }
    } else if (ai.state === 'INVESTIGATE') {
      const dx = ai.datumX - s.x, dz = ai.datumZ - s.z, d = Math.hypot(dx, dz);
      targetSpeed = cfg.patrolSpeed * 1.18;
      if (isSurface && d > 0.1) {
        if (d > 650) { steer.x = dx / d; steer.z = dz / d; }
        else if (d < 300) { steer.x = -dx / d; steer.z = -dz / d; }
        else { steer.x = (-dz / d) * ai.orbitDir; steer.z = (dx / d) * ai.orbitDir; }
      } else if (d > 48) { steer.x = dx / d; steer.z = dz / d; }
      else {
        ai.orbitPhase += dt * 0.35 * ai.orbitDir;
        const lx = ai.datumX + Math.cos(ai.orbitPhase) * 44 - s.x, lz = ai.datumZ + Math.sin(ai.orbitPhase) * 44 - s.z;
        const ld = Math.max(0.1, Math.hypot(lx, lz)); steer.x = lx / ld; steer.z = lz / ld;
      }
    } else {
      ai.orbitPhase += dt * 0.08 * ai.orbitDir;
      const dx = ai.patrolCx + Math.cos(ai.orbitPhase) * ai.patrolR - s.x, dz = ai.patrolCz + Math.sin(ai.orbitPhase) * (ai.patrolR * 0.72) - s.z;
      const d = Math.max(0.1, Math.hypot(dx, dz)); steer.x = dx / d; steer.z = dz / d;
    }
    if (isSurface) {
      const sdx = ai.datumX - s.x, sdz = ai.datumZ - s.z, sd = Math.hypot(sdx, sdz);
      if (sd > 0.1 && sd < 300) { const p = (1 - sd / 300) * 2.4; steer.x -= (sdx / sd) * p; steer.z -= (sdz / sd) * p; }
      else if (sd > 650) { const p = Math.min(1.5, (sd - 650) / 220); steer.x += (sdx / sd) * p; steer.z += (sdz / sd) * p; }
    }
    addAvoidance(s, ships, obstacles, steer, isSurface ? 180 : 82);
    if (Math.hypot(steer.x, steer.z) > 0.05) {
      const diff = wrapAngle(Math.atan2(-steer.x, -steer.z) - s.heading);
      s.heading = wrapAngle(s.heading + clamp(diff, -cfg.turnRate * turnMult * dt, cfg.turnRate * turnMult * dt));
    }
    const dmgSpd = getShipSpeedMult(s.damageStage || 0);
    ai.speed += (targetSpeed * dmgSpd - ai.speed) * Math.min(1, dt * 1.4);
    s.x += -Math.sin(s.heading) * ai.speed * dt; s.z += -Math.cos(s.heading) * ai.speed * dt;
  }
  function update(dt, ships, subState, obstacles, torpedoes, targetOverride = null, holdHeavyFire = false) {
    ensureAI(ships);
    const cfg = DIFF_CFG[difficulty], tgt = targetOverride || subState, inGrace = !targetOverride && (matchGraceSec > 0 || Boolean(subState && subState.abandoned));
    if (inGrace && !(subState && subState.abandoned)) matchGraceSec = Math.max(0, matchGraceSec - dt);
    if (holdHeavyFire) heavyHoldSec = 3.0; else if (heavyHoldSec > 0) heavyHoldSec = Math.max(0, heavyHoldSec - dt);
    const suppressFire = !targetOverride && heavyHoldSec > 0;
    let anyHunt = 0, anySearch = 0;
    const isDeep = !targetOverride && tgt.depth >= 18;
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i]; if (!s.active || !s.alive || s.team === 'player') continue;
      const ai = s.ai, mCfg = getEnemyCombatDiff(difficulty);
      if (ai.dcTimer > 0) ai.dcTimer -= dt;
      if (ai.mslTimer > 0) ai.mslTimer -= dt * (tgt.depth <= 12 ? mCfg.shallowReactMult : 1.0);
      if (!inGrace) {
        const clue = targetOverride ? 1.0 : computeClueStrength(s, tgt, cfg);
        if (clue > 0.08) {
          ai.meter = Math.min(1, ai.meter + clue * cfg.detectRate * detectRateMult * (tgt.depth <= 12 ? mCfg.shallowReactMult : 1.0) * dt);
          ai.datumX = tgt.position.x; ai.datumZ = tgt.position.z; ai.datumDepth = tgt.depth;
          if (ai.state === 'PATROL' && ai.meter >= 0.35) { ai.state = 'INVESTIGATE'; ai.investigateTimer = cfg.investigateSec; }
        } else ai.meter = Math.max(0, ai.meter - cfg.coolRate * (isDeep ? 2.4 : 1.0) * dt);
        const evading = checkTorpedoEvade(s, torpedoes, cfg, dt);
        if (!evading && ai.state === 'EVADE') ai.state = ai.meter >= 0.9 ? 'HUNT' : ai.meter >= 0.3 ? 'INVESTIGATE' : 'PATROL';
        if (!evading) {
          if (ai.meter >= 1 && ai.state !== 'HUNT') {
            ai.state = 'HUNT'; ai.investigateTimer = cfg.investigateSec;
            if (!ai.radioSent) { ai.radioSent = true; radioNearby(s, ships, ai.datumX, ai.datumZ, ai.datumDepth); }
            if (onHuntStart) onHuntStart(s);
          } else if (ai.state === 'HUNT') {
            if (clue > 0.08) ai.investigateTimer = cfg.investigateSec; else ai.investigateTimer -= dt * (isDeep ? 2.0 : 1.0);
            if (ai.investigateTimer <= 0 && ai.meter < 0.72) { ai.state = 'INVESTIGATE'; ai.investigateTimer = cfg.investigateSec * 0.75; ai.radioSent = false; }
          } else if (ai.state === 'INVESTIGATE') {
            if (clue > 0.08) ai.investigateTimer = cfg.investigateSec; else ai.investigateTimer -= dt * (isDeep ? 2.0 : 1.0);
            if (ai.investigateTimer <= 0 && ai.meter < 0.25) { ai.state = 'PATROL'; ai.radioSent = false; }
          }
        }
      }
      steerShip(s, ai, cfg, dt, ships, obstacles, Boolean(targetOverride), suppressFire, tgt.depth || 0);
      if (ai.state === 'HUNT') anyHunt++; else if (ai.state === 'INVESTIGATE' || ai.state === 'EVADE' || ai.meter > 0.28) anySearch++;
    }
    huntCount = anyHunt; alertLevel = anyHunt > 0 ? 'hunted' : anySearch > 0 ? 'search' : 'clear';
  }
  return { setDifficulty, setDetectRateMult, resetAll, reportNoiseDatum, update, getAlertLevel: () => alertLevel, isHunted: () => huntCount > 0 };
}
