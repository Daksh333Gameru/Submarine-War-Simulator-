import * as THREE from 'three';
import { CREW_PROFILES } from './crewTextures.js';
import { buildCrewMember } from './crewModel.js';
import { CREW_DIFF_CFG, STATIONS, addSonarHeadset, animateCrewActors } from './crewPoses.js';
import { getActiveHelmsman, getActiveSonar, getActiveTorpedo } from './crewRoster.ts';
import { createCrewCallouts } from './crewCallouts.js';
import { isCrewKia } from './crewCasualties.ts';
import { formatCompassDir, formatDepthPlain, formatSpeedPlain } from '../ui/plainLabels.ts';
import {
  MIN_SAFE_DEPTH, MAX_SAFE_DEPTH, clamp,
  normalizeAngle360, shortestAngleDiffDeg, headingRadToDeg, bearingToDeg,
  createHelmEvadeController,
} from './helmEvade.js';

const SPEED_LABEL = formatSpeedPlain;

/**
 * Manages the 3 permanent battle-station AI crewmates inside the submarine:
 * - Helmsman (explicit PLAYER/CREW ownership, live handoff snapshot, EVADE dodging)
 * - Sonar Operator (headset, tactical callouts on detection/state changes)
 * - Torpedo Mate (tube status & reload completion alerts)
 */
export function createCrewAI(interiorScene, maxAniso = 4, callbacks = {}) {
  const { onCallout, onRadioCue } = callbacks;
  const group = new THREE.Group();
  group.visible = false;
  interiorScene.add(group);

  const evadeCtrl = createHelmEvadeController();
  let difficulty = 'normal', active = false;
  let helmOwner = 'CREW'; // 'PLAYER' | 'CREW'
  let crewOrder = 'HOLD'; // 'HOLD' | 'TARGET' | 'EVADE'
  let targetHeadingDeg = 0, targetDepth = 0, targetThrottle = 0.2;
  let targetCoords = null, evadeActive = false;
  const actors = [], extraDisposables = [];

  function spawnCrew() {
    if (actors.length > 0) return;
    const profiles = [CREW_PROFILES[1], CREW_PROFILES[2], CREW_PROFILES[3]];
    const roles = ['helmsman', 'sonar', 'torpedo'];
    for (let i = 0; i < 3; i++) {
      const rig = buildCrewMember(profiles[i], 'low', maxAniso);
      rig.root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
      if (roles[i] === 'sonar') extraDisposables.push(...addSonarHeadset(rig.joints.head));
      group.add(rig.root);
      actors.push({ role: roles[i], rig, blendAside: 0 });
    }
    const [helm, sonar, torp] = actors;
    helm.rig.root.position.set(STATIONS.helmSeated.x, 0, STATIONS.helmSeated.z); helm.rig.root.rotation.y = STATIONS.helmSeated.yaw;
    sonar.rig.root.position.set(STATIONS.sonar.x, 0, STATIONS.sonar.z); sonar.rig.root.rotation.y = STATIONS.sonar.yaw;
    torp.rig.root.position.set(STATIONS.torpedo.x, 0, STATIONS.torpedo.z); torp.rig.root.rotation.y = STATIONS.torpedo.yaw;
  }

  function emit(speaker, text, tone = 'info') {
    if (onRadioCue) onRadioCue();
    if (onCallout) onCallout(speaker, text, tone);
  }
  const callouts = createCrewCallouts(emit);

  function getScaledDiffCfg() {
    const base = CREW_DIFF_CFG[difficulty], sonar = getActiveSonar(), torp = getActiveTorpedo();
    return {
      ...base,
      reloadSec: Math.max(2, Math.round(base.reloadSec * torp.reloadSecMult)),
      sonarRange: Math.round(base.sonarRange * sonar.rangeMult),
      clutter: base.clutter && !sonar.clutterReduce,
    };
  }

  function snapshotLiveSub(subState, inputState) {
    const rawHdg = headingRadToDeg(subState ? subState.heading : 0);
    const rawDep = subState ? (subState.targetDepth ?? subState.depthTarget ?? subState.depth) : 0;
    const rawThr = subState ? subState.throttle : (inputState ? inputState.throttle : 0);
    targetHeadingDeg = normalizeAngle360(Number.isFinite(rawHdg) ? rawHdg : 0);
    targetDepth = clamp(rawDep, MIN_SAFE_DEPTH, MAX_SAFE_DEPTH);
    targetThrottle = clamp(rawThr, -0.5, 1.0);
    if (inputState) {
      inputState.depthTarget = targetDepth;
      inputState.throttle = targetThrottle;
    }
    crewOrder = 'HOLD';
    targetCoords = null;
    evadeActive = false;
    evadeCtrl.reset(targetHeadingDeg);
  }

  function setHelmOwner(nextOwner, subState, inputState) {
    const owner = nextOwner === 'PLAYER' ? 'PLAYER' : 'CREW';
    if (owner === helmOwner) return;
    helmOwner = owner;
    if (owner === 'PLAYER') {
      // Pause active Helmsman orders immediately — zero frame fighting
      evadeActive = false;
      crewOrder = 'HOLD';
      targetCoords = null;
      evadeCtrl.reset(null);
      if (inputState) {
        inputState.turnRateScale = 1.0;
        inputState.depthRateScale = 1.0;
        inputState.maxThrottleMult = 1.0;
      }
    } else {
      snapshotLiveSub(subState, inputState);
    }
  }

  const setDifficulty = (next) => { difficulty = next === 'easy' || next === 'hard' ? next : 'normal'; return getScaledDiffCfg(); };
  const activate = () => { spawnCrew(); active = true; group.visible = true; };
  const hide = () => { active = false; group.visible = false; };
  function reset(nextDiff = difficulty, subState = null) {
    setDifficulty(nextDiff);
    helmOwner = 'CREW'; crewOrder = 'HOLD'; evadeActive = false; targetCoords = null;
    targetHeadingDeg = subState ? normalizeAngle360(headingRadToDeg(subState.heading)) : 0;
    targetDepth = 0; targetThrottle = subState ? clamp(subState.throttle, -0.5, 1.0) : 0.2;
    evadeCtrl.reset(targetHeadingDeg);
    callouts.reset();
  }

  function getProximityCrew(playerPos, station) {
    if (!active || station !== 'walk') return null;
    if (!isCrewKia('torpedo') && Math.hypot(playerPos.x - STATIONS.torpedo.x, playerPos.z - STATIONS.torpedo.z) < 2.55) return 'torpedo_mate';
    if (Math.hypot(playerPos.x - 1.45, playerPos.z + 3.6) < 2.15) return 'helmsman';
    return null;
  }

  const SPEED_ORD = { speed_stop: [0, 'All stop.'], stop: [0, 'All stop.'], speed_half: [0.5, 'Half speed ahead.'], speed_full: [0.8, 'Fast speed ahead.'], speed_flank: [1.0, 'Max speed!'] };
  const DEPTH_ORD = { depth_4: [4, 'Rising to 4m.'], depth_12: [12, 'Diving to 12m.'], dive12: [12, 'Diving to 12m.'], depth_24: [24, 'Going deep — 24m.'] };

  function setTargetDepth(meters, inputState) {
    targetDepth = clamp(meters, MIN_SAFE_DEPTH, MAX_SAFE_DEPTH);
    if (inputState) inputState.depthTarget = targetDepth;
  }

  function issueHelmOrder(order, input, subState, lockedTarget) {
    if (isCrewKia('helmsman')) { emit('Captain', 'Driver KIA — Drive Manually!', 'danger'); return false; }
    const profile = getActiveHelmsman();
    if (SPEED_ORD[order]) { const [thr, reply] = SPEED_ORD[order]; targetThrottle = thr; input.setThrottle(thr); emit('Driver', reply, 'helm'); return true; }
    if (DEPTH_ORD[order]) { const [dep, reply] = DEPTH_ORD[order]; setTargetDepth(dep, input.state); emit('Driver', reply, 'helm'); return true; }
    if (order === 'turn_target') {
      if (!lockedTarget) { emit('Driver', 'No ship locked yet. Check the periscope.', 'warn'); return false; }
      evadeActive = false; crewOrder = 'TARGET'; targetCoords = { x: lockedTarget.x, z: lockedTarget.z };
      if (subState) targetHeadingDeg = bearingToDeg(subState.position.x, subState.position.z, lockedTarget.x, lockedTarget.z);
      emit('Driver', 'Turning toward target.', 'helm'); return true;
    }
    if (order === 'evade_toggle') {
      evadeActive = !evadeActive;
      if (evadeActive) {
        crewOrder = 'EVADE'; targetCoords = null;
        if (targetThrottle < 0.8) { targetThrottle = 0.8; input.setThrottle(0.8); }
        evadeCtrl.reset(subState ? headingRadToDeg(subState.heading) : targetHeadingDeg);
        emit('Driver', `Dodge on (${Math.round(profile.evadeChance * 100)}%).`, 'helm');
      } else {
        crewOrder = 'HOLD'; if (subState) targetHeadingDeg = normalizeAngle360(headingRadToDeg(subState.heading));
        emit('Driver', 'Dodge off. Going straight.', 'helm');
      }
      return true;
    }
    if (order === 'hold_course') {
      evadeActive = false; crewOrder = 'HOLD'; targetCoords = null;
      if (subState) targetHeadingDeg = normalizeAngle360(headingRadToDeg(subState.heading));
      evadeCtrl.reset(targetHeadingDeg);
      emit('Driver', `Going straight — Direction ${String(Math.round(targetHeadingDeg) % 360).padStart(3, '0')}°.`, 'helm'); return true;
    }
    return false;
  }

  function getHelmStatus() {
    const profile = getActiveHelmsman(), driverKia = isCrewKia('helmsman');
    const evadePct = Math.round(profile.evadeChance * 100);
    const dirText = formatCompassDir(targetHeadingDeg);
    const speedLabel = SPEED_LABEL(targetThrottle), depText = formatDepthPlain(targetDepth);
    const orderText = driverKia ? 'Driver KIA — Drive Manually'
      : helmOwner === 'PLAYER' ? 'You at Wheel'
      : crewOrder === 'EVADE' ? (evadeCtrl.isDodging() ? 'Dodging Shots!' : `Dodging Shots · ${speedLabel} · ${depText}`)
      : crewOrder === 'TARGET' ? `Aimed at Ship · Auto-Turn On · ${speedLabel} · ${depText}`
      : `${dirText} · ${speedLabel} · ${depText}`;
    return {
      profile, evadePct, helmOwner, crewOrder, evadeActive: driverKia ? false : evadeActive, driverKia,
      targetHeadingDeg, targetDepth, targetThrottle, speedLabel,
      statusLine: driverKia ? orderText : `${profile.name} (${evadePct}% Dodge) · ${orderText}`,
    };
  }

  const formatTubeStatus = (ws) => (ws && ws.tubeTimers
    ? ws.tubeTimers.map((t, i) => (t <= 0 ? `Tube ${i + 1}: Ready` : `Tube ${i + 1}: Reloading (${Math.ceil(t)}s)`)).join('  |  ')
    : 'Torpedo tubes status unavailable.');

  function updateAutopilot(dt, inputState, subState, charges, ships) {
    if (helmOwner === 'PLAYER' || isCrewKia('helmsman')) {
      inputState.turnRateScale = 1.0; inputState.depthRateScale = 1.0; inputState.maxThrottleMult = 1.0;
      return;
    }
    const profile = getActiveHelmsman();
    inputState.turnRateScale = profile.turnRateMult;
    inputState.depthRateScale = profile.diveRateMult;
    inputState.maxThrottleMult = profile.maxThrottleMult;

    if (crewOrder === 'EVADE') {
      const res = evadeCtrl.update(dt, subState, { headingDeg: targetHeadingDeg, depth: targetDepth, throttle: targetThrottle }, profile, charges, ships);
      targetHeadingDeg = res.targetHeadingDeg; targetDepth = res.targetDepth; targetThrottle = res.targetThrottle;
      if (res.callout) emit('Driver', res.callout.text, res.callout.tone);
    } else if (crewOrder === 'TARGET' && targetCoords) {
      targetHeadingDeg = bearingToDeg(subState.position.x, subState.position.z, targetCoords.x, targetCoords.z);
    }

    inputState.throttle = clamp(targetThrottle, -0.5, 1.0);
    inputState.depthTarget = clamp(targetDepth, MIN_SAFE_DEPTH, MAX_SAFE_DEPTH);

    const currentDeg = headingRadToDeg(subState.heading), diffDeg = shortestAngleDiffDeg(targetHeadingDeg, currentDeg);
    if (crewOrder === 'TARGET' && Math.abs(diffDeg) < 2.6) { crewOrder = 'HOLD'; targetCoords = null; inputState.rudder = 0; }
    else if (Math.abs(diffDeg) < 1.5) inputState.rudder = 0;
    else inputState.rudder = clamp(diffDeg / 26, -(crewOrder === 'EVADE' ? (evadeCtrl.isDodging() ? 1.0 : 0.72) : crewOrder === 'TARGET' ? 0.85 : 0.5), crewOrder === 'EVADE' ? (evadeCtrl.isDodging() ? 1.0 : 0.72) : crewOrder === 'TARGET' ? 0.85 : 0.5);
  }

  function update(dt, elapsed, station, inputState, subState, ships, alertLevel, weaponStatus, interiorVisible, charges = null, poseOverrides = null, muteChatter = false) {
    if (!active || (subState && subState.abandoned)) return;
    if ((station === 'helm') !== (helmOwner === 'PLAYER')) {
      setHelmOwner(station === 'helm' ? 'PLAYER' : 'CREW', subState, inputState);
    }
    updateAutopilot(dt, inputState, subState, charges, ships);
    if (!muteChatter) callouts.update(dt, elapsed, getScaledDiffCfg(), ships, alertLevel, subState, weaponStatus);
    if (interiorVisible) animateCrewActors(actors, dt, elapsed, station, subState, poseOverrides);
  }

  function dispose() {
    interiorScene.remove(group);
    for (const a of actors) a.rig.dispose();
    for (const d of extraDisposables) d.dispose();
    actors.length = 0; extraDisposables.length = 0;
  }

  return {
    setDifficulty, setHelmOwner, setTargetDepth, activate, hide, reset, getProximityCrew,
    issueHelmOrder, getHelmStatus, formatTubeStatus, update, dispose,
    getConfig: getScaledDiffCfg,
  };
}
