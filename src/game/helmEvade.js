/**
 * Pure Helmsman angle math and real physical evasive-dodging controller.
 * Rolls evadeChance ONCE per unique threat ID (max once per 4s cooldown),
 * reacts after profile.reactionDelaySec, and physically steers/dives/accelerates
 * away from incoming depth charges and close hunting warships — zero invincibility.
 */
export const MIN_SAFE_DEPTH = 0;
export const MAX_SAFE_DEPTH = 56;
export const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);

export function normalizeAngle360(deg) {
  if (!Number.isFinite(deg)) return 0;
  const n = deg % 360;
  return n < 0 ? n + 360 : n;
}

export function shortestAngleDiffDeg(targetDeg, currentDeg) {
  return ((((targetDeg - currentDeg + 540) % 360) + 360) % 360) - 180;
}

export const headingRadToDeg = (rad) => normalizeAngle360((-rad * 180) / Math.PI);
export const bearingToDeg = (fromX, fromZ, toX, toZ) => normalizeAngle360((Math.atan2(toX - fromX, -(toZ - fromZ)) * 180) / Math.PI);

export function createHelmEvadeController() {
  const rolledThreats = new Set();
  const activeThreatIds = new Set();
  let rollCooldown = 0;
  let pendingReaction = null;
  let weaveTimer = 6.5;
  let weaveSide = 1;
  let weaveBaseHeading = null;
  let maneuverTimer = 0;
  let dodgingNow = false;
  let lastThrottleBeforeDodge = 0.8;

  function reset(baseHeadingDeg = null) {
    rolledThreats.clear();
    activeThreatIds.clear();
    rollCooldown = 0;
    pendingReaction = null;
    weaveTimer = 6.0 + Math.random() * 2.0;
    weaveSide = Math.random() < 0.5 ? -1 : 1;
    weaveBaseHeading = baseHeadingDeg === null ? null : normalizeAngle360(baseHeadingDeg);
    maneuverTimer = 0;
    dodgingNow = false;
    lastThrottleBeforeDodge = 0.8;
  }

  function findNearestThreat(subPos, charges, ships) {
    activeThreatIds.clear();
    let best = null;
    if (charges) {
      for (let i = 0; i < charges.length; i++) {
        const c = charges[i];
        const id = c.id || `dc_${i}`;
        activeThreatIds.add(id);
        const dist = Math.hypot(c.x - subPos.x, c.z - subPos.z);
        if (dist <= 135 && (!best || dist < best.dist)) {
          best = { id, x: c.x, z: c.z, dist, kind: c.kind === 'missile' ? 'missile' : 'depth_charge' };
        }
      }
    }
    if (ships) {
      for (let i = 0; i < ships.length; i++) {
        const s = ships[i];
        if (!s.active || !s.alive) continue;
        const state = s.ai && s.ai.state;
        if (state !== 'HUNT') continue;
        const id = `ship_${s.id}`;
        activeThreatIds.add(id);
        const dist = Math.hypot(s.x - subPos.x, s.z - subPos.z);
        if (dist <= 185 && (!best || (best.kind !== 'depth_charge' && dist < best.dist))) {
          best = { id, x: s.x, z: s.z, dist, kind: 'warship' };
        }
      }
    }
    // Prune despawned threat IDs from rolledThreats so memory stays tiny
    for (const id of rolledThreats) {
      if (!activeThreatIds.has(id)) rolledThreats.delete(id);
    }
    return best;
  }

  /**
   * Advances evasive AI when crewOrder === 'EVADE'.
   * Returns updated { targetHeadingDeg, targetDepth, targetThrottle, dodging, callout }.
   */
  function update(dt, subState, targets, profile, charges, ships) {
    const out = {
      targetHeadingDeg: targets.headingDeg,
      targetDepth: targets.depth,
      targetThrottle: targets.throttle,
      dodging: dodgingNow,
      callout: null,
    };

    if (rollCooldown > 0) rollCooldown = Math.max(0, rollCooldown - dt);
    if (maneuverTimer > 0) {
      maneuverTimer = Math.max(0, maneuverTimer - dt);
      if (maneuverTimer <= 0 && dodgingNow) {
        dodgingNow = false;
        out.dodging = false;
        out.targetThrottle = Math.max(0.8, lastThrottleBeforeDodge);
      }
    }

    const threat = findNearestThreat(subState.position, charges, ships);

    // Execute queued maneuver once profile.reactionDelaySec elapses
    if (pendingReaction) {
      pendingReaction.wait -= dt;
      if (pendingReaction.wait <= 0) {
        const rx = pendingReaction;
        pendingReaction = null;
        const threatBrg = bearingToDeg(subState.position.x, subState.position.z, rx.x, rx.z);
        const side = Math.random() < 0.5 ? -1 : 1;
        if (rx.success) {
          const turnOff = 75 + Math.random() * 35;
          const depthShift = (6 + Math.random() * 4) * (subState.depth < 16 ? 1 : subState.depth > 40 ? -1 : (Math.random() < 0.5 ? 1 : -1));
          lastThrottleBeforeDodge = Math.max(0.8, targets.throttle);
          out.targetHeadingDeg = normalizeAngle360(threatBrg + side * turnOff);
          out.targetDepth = clamp(subState.depth + depthShift, Math.max(MIN_SAFE_DEPTH, 4), MAX_SAFE_DEPTH);
          out.targetThrottle = 1.0; // FLANK (scaled by profile.maxThrottleMult in physics)
          weaveBaseHeading = out.targetHeadingDeg;
          dodgingNow = true;
          out.dodging = true;
          maneuverTimer = 5.2;
          out.callout = {
            tone: 'helm',
            text: rx.kind === 'missile' ? 'Hard turn — missile incoming!' : rx.kind === 'depth_charge' ? 'Hard turn — charges down!' : 'Dodging now.',
          };
        } else {
          // Failed roll: slower, softer reaction (half turn, keep steady speed)
          out.targetHeadingDeg = normalizeAngle360(targets.headingDeg + side * (28 + Math.random() * 14));
          weaveBaseHeading = out.targetHeadingDeg;
          maneuverTimer = 2.8;
          out.callout = {
            tone: 'warn',
            text: rx.kind === 'missile' ? 'Late turn on that shot.' : 'Turning slow — hold on.',
          };
        }
        return out;
      }
    }

    // Roll evadeChance ONCE per unique threat ID (max once per 4s cooldown)
    if (threat && !pendingReaction && rollCooldown <= 0 && !rolledThreats.has(threat.id)) {
      rolledThreats.add(threat.id);
      rollCooldown = 4.0;
      const success = Math.random() < profile.evadeChance;
      pendingReaction = {
        x: threat.x,
        z: threat.z,
        kind: threat.kind,
        success,
        wait: success ? profile.reactionDelaySec : profile.reactionDelaySec * 1.45,
      };
    }

    // Between threats: gentle ±15° zig-zag weave every ~6–8s at cruise/full speed
    if (!dodgingNow && !pendingReaction) {
      if (weaveBaseHeading === null) weaveBaseHeading = targets.headingDeg;
      weaveTimer -= dt;
      if (weaveTimer <= 0) {
        weaveTimer = 6.0 + Math.random() * 2.0;
        weaveSide = -weaveSide;
        out.targetHeadingDeg = normalizeAngle360(weaveBaseHeading + weaveSide * 15);
        if (out.targetThrottle < 0.8) out.targetThrottle = 0.8;
      }
    }

    return out;
  }

  return {
    reset,
    update,
    isDodging: () => dodgingNow,
  };
}
