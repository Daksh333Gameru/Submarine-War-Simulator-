import * as THREE from 'three';
import { buildSubmarineModel } from './submarineModel.js';
import { getWaveHeight } from './ocean.js';
import { sampleHullBuoyancy } from '../graphics/oceanMath.ts';
import { getFleetPerks } from '../shop/shopState.ts';

const MAX_AHEAD_SPEED = 13.4;   // ~26 knots (m/s)
const MAX_ASTERN_SPEED = -5.6;  // ~11 knots astern (m/s)
const SURFACE_TRIM_Y = -1.65;   // Casing & sail above waves at 0m depth
const MAX_DEPTH_M = 60.0;       // Safe operating depth above -76m seabed
const MIN_TURN_FLOW = 0.34;     // Gentle low-speed thruster assist for mobile UX

const _forward = new THREE.Vector3();
const _buoy = { heave: 0, pitch: 0, roll: 0 };

/**
 * Creates the 48m submarine instance and manages its hydrodynamic kinematics.
 * Canonical forward axis is -Z.
 */
export function createSubmarine(scene, hullTextures) {
  const parts = buildSubmarineModel(hullTextures);
  scene.add(parts.root);

  const state = {
    position: new THREE.Vector3(0, SURFACE_TRIM_Y, 0),
    heading: 0,       // Radians around Y (0 = facing -Z North)
    pitch: 0,         // Nose-up positive, nose-down negative
    roll: 0,          // Banking roll into turns + gentle wave sway
    speed: 2.2,       // Start with gentle forward headway (~4.3 kt)
    throttle: 0.2,    // -1.0 to +1.0
    rudder: 0,        // -1.0 (Port/Left) to +1.0 (Starboard/Right)
    depthTarget: 0,   // Ordered depth in meters (0 = surfaced, 60 = deep)
    depth: 0,         // Current depth in meters
    propRpm: 0.2,     // Smoothed shaft RPM factor (-1 to +1)
    abandoned: false, // Locked true once abandoned/destroyed until next match
  };
  let sunkLocked = false;

  parts.root.position.copy(state.position);

  function abandon() {
    state.abandoned = true;
    state.speed = 0; state.throttle = 0; state.rudder = 0; state.propRpm = 0;
    state.depthTarget = MAX_DEPTH_M;
    if (state.position.y <= -45) { parts.root.visible = false; sunkLocked = true; }
  }

  function hideSunk() {
    abandon();
    sunkLocked = true;
    parts.root.visible = false;
  }

  function update(dt, time, input) {
    // Hard lock when abandoned: zero propulsion/steering/buoyancy, one-way nose-down sink to -45m
    if (state.abandoned) {
      state.speed = 0; state.throttle = 0; state.rudder = 0; state.propRpm = 0;
      if (input) { input.throttle = 0; input.rudder = 0; input.throttleDelta = 0; input.depthDelta = 0; }
      if (!sunkLocked) {
        state.pitch = THREE.MathUtils.damp(state.pitch, -0.384, 1.8, dt); // ~22 deg nose-down
        state.position.y -= 4.2 * dt;
        state.depth = Math.max(0, SURFACE_TRIM_Y - state.position.y);
        parts.root.position.copy(state.position);
        parts.root.rotation.order = 'YXZ';
        parts.root.rotation.set(state.pitch, state.heading, state.roll);
        if (state.position.y <= -45) { parts.root.visible = false; sunkLocked = true; }
      }
      return;
    }

    // 1. Apply continuous keyboard/touch command updates
    if (input.throttleDelta !== 0) {
      input.throttle = THREE.MathUtils.clamp(input.throttle + input.throttleDelta * dt * 0.65, -1, 1);
    }
    if (input.depthDelta !== 0) {
      input.depthTarget = THREE.MathUtils.clamp(input.depthTarget + input.depthDelta * dt * 14, 0, MAX_DEPTH_M);
    }

    state.throttle = THREE.MathUtils.damp(state.throttle, input.throttle, 4.2, dt);
    state.rudder = THREE.MathUtils.damp(state.rudder, input.rudder, 6.5, dt);
    state.depthTarget = THREE.MathUtils.clamp(input.depthTarget, 0, MAX_DEPTH_M);

    // 2. Speed & propeller RPM response
    const thrMult = input.maxThrottleMult || 1.0;
    const targetSpeed = state.throttle >= 0
      ? state.throttle * MAX_AHEAD_SPEED * thrMult
      : -state.throttle * MAX_ASTERN_SPEED;
    state.speed = THREE.MathUtils.damp(state.speed, targetSpeed, 1.35, dt);
    state.propRpm = THREE.MathUtils.damp(state.propRpm, state.throttle, 3.2, dt);

    // 3. Heading yaw (turning left = positive Y rotation, turning right = negative Y rotation)
    const speedRatio = Math.min(1, Math.abs(state.speed) / 8.5);
    const turnAuthority = Math.max(MIN_TURN_FLOW, speedRatio);
    const reverseSign = state.speed < -0.5 ? -0.65 : 1.0;
    const fp = getFleetPerks();
    const yawRate = -state.rudder * 0.44 * turnAuthority * reverseSign * (input.turnRateScale || 1.0) * fp.subTurnMult;
    state.heading += yawRate * dt;

    // 4. Depth, 4-point wave buoyancy, and dive pitch
    sampleHullBuoyancy(state.position.x, state.position.z, state.heading, 20, 3.4, time, 2, _buoy);
    const targetY = state.depthTarget < 0.35
      ? SURFACE_TRIM_Y + _buoy.heave * 0.65
      : SURFACE_TRIM_Y - state.depthTarget;

    const yError = targetY - state.position.y;
    const dScale = (input.depthRateScale || 1.0) * fp.subDiveMult;
    const maxVerticalVel = (3.8 + Math.abs(state.speed) * 0.22) * dScale;
    const verticalVel = THREE.MathUtils.clamp(yError * 0.85 * dScale, -maxVerticalVel, maxVerticalVel);
    state.position.y = THREE.MathUtils.clamp(
      state.position.y + verticalVel * dt,
      SURFACE_TRIM_Y - MAX_DEPTH_M,
      SURFACE_TRIM_Y + 1.4
    );

    const surfaceFactor = THREE.MathUtils.clamp(1 - state.depth / 4.0, 0, 1);
    const wavePitch = _buoy.pitch * 0.72 * surfaceFactor;
    const divePitch = THREE.MathUtils.clamp(verticalVel * 0.048, -0.24, 0.24);
    state.pitch = THREE.MathUtils.damp(state.pitch, divePitch + wavePitch, 3.4, dt);

    // Gentle turn banking + surface swell roll
    const waveRoll = _buoy.roll * 0.68 * surfaceFactor;
    const turnRoll = -state.rudder * 0.085 * speedRatio;
    state.roll = THREE.MathUtils.damp(state.roll, turnRoll + waveRoll, 3.6, dt);

    // 5. Translate along canonical forward (-Z rotated by heading)
    _forward.set(-Math.sin(state.heading), 0, -Math.cos(state.heading));
    state.position.addScaledVector(_forward, state.speed * dt);
    state.depth = Math.max(0, SURFACE_TRIM_Y - state.position.y);

    // 6. Sync 3D transform (YXZ order prevents gimbal wobble on heading + pitch + roll)
    parts.root.position.copy(state.position);
    parts.root.rotation.order = 'YXZ';
    parts.root.rotation.set(state.pitch, state.heading, state.roll);

    // 7. Animate mechanical control surfaces & spinning 7-blade propeller
    const propSpinRate = state.propRpm * 14.5;
    parts.propeller.rotation.z -= propSpinRate * dt;

    const rudderVis = THREE.MathUtils.clamp(state.rudder * 0.52, -0.52, 0.52);
    parts.rudderGroup.rotation.y = -rudderVis;

    const planeVis = THREE.MathUtils.clamp(verticalVel * 0.095, -0.45, 0.45);
    parts.bowPlanes.rotation.x = planeVis;
    parts.sternPlanes.rotation.x = -planeVis * 0.85;
  }

  function getHeadingDegrees() {
    let deg = (-THREE.MathUtils.radToDeg(state.heading)) % 360;
    if (deg < 0) deg += 360;
    return deg;
  }

  function getSpeedKnots() {
    return state.speed * 1.94384;
  }

  function reset(opts = {}) {
    const initThr = typeof opts.throttle === 'number' ? opts.throttle : 0.2;
    const initSpd = typeof opts.speed === 'number' ? opts.speed : (initThr > 0 ? 2.2 : 0);
    state.position.set(0, SURFACE_TRIM_Y, 0);
    state.heading = 0; state.pitch = 0; state.roll = 0;
    state.speed = initSpd; state.throttle = initThr; state.rudder = 0;
    state.depthTarget = 0; state.depth = 0; state.propRpm = initThr;
    state.abandoned = false; sunkLocked = false; parts.root.visible = true;
    parts.root.position.copy(state.position);
    parts.root.rotation.set(0, 0, 0);
    parts.rudderGroup.rotation.y = 0;
    parts.bowPlanes.rotation.x = 0; parts.sternPlanes.rotation.x = 0;
  }

  return {
    state,
    parts,
    update,
    abandon,
    hideSunk,
    reset,
    applySubTheme: (theme) => { if (parts.applySubTheme) parts.applySubTheme(theme); },
    applyVisualUpgrades: (levels, prevKey) => parts.visualUpgrades?.applyLevels(levels, prevKey),
    triggerUpgradeSlam: (key, lv) => parts.visualUpgrades?.triggerSlam(key, lv),
    getUpgradeWorldAnchor: (key, out) => parts.visualUpgrades?.getWorldAnchor(key, out),
    updateVisualUpgrades: (dt, elapsed) => parts.visualUpgrades?.update(dt, elapsed),
    getHeadingDegrees,
    getSpeedKnots,
    MAX_DEPTH_M,
  };
}
