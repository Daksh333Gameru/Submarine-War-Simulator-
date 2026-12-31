import * as THREE from 'three';
import { LADDER_SPEC } from './boardingProps.js';
import { createCutsceneWarmup } from './cutsceneWarmup.ts';
import { createThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';

const DURATION = 6.5, STEP_LEN_M = 0.72, CLIMB_SAILOR_Z = LADDER_SPEC.rungWorldZ + 0.39;
const _camPos = new THREE.Vector3(), _camLook = new THREE.Vector3(), _tmpA = new THREE.Vector3(), _tmpB = new THREE.Vector3();

// Staggered 3-beat plan (~6.5s): 0.0-2.4s deck walk -> 2.4-5.0s climb hatch -> 5.0-6.5s hatch slam & wheel seal
const CREW_PLAN = [
  { startS: 0.62, walkEnd: 1.50, blendEnd: 1.85, climbEnd: 2.95, phaseOff: 0.4 },
  { startS: 0.46, walkEnd: 1.95, blendEnd: 2.30, climbEnd: 3.55, phaseOff: 1.9 },
  { startS: 0.30, walkEnd: 2.40, blendEnd: 2.75, climbEnd: 4.15, phaseOff: 3.3 },
  { startS: 0.14, walkEnd: 2.95, blendEnd: 3.30, climbEnd: 4.92, phaseOff: 0.0 },
];

function sampleDeckPath(s, outPos) {
  if (s < 0.45) {
    const u = s / 0.45;
    outPos.set(THREE.MathUtils.lerp(0.28, 0.08, u), 3.42, THREE.MathUtils.lerp(11.4, 8.95, u));
    return -Math.PI;
  }
  const u = Math.min(1, (s - 0.45) / 0.55);
  outPos.set(THREE.MathUtils.lerp(0.08, 0.0, u), 3.42, THREE.MathUtils.lerp(8.95, 6.46, u));
  return -Math.PI;
}

function solveLimb2D(dFwd, dUp, L1, L2, minR, flipSign) {
  const dist = THREE.MathUtils.clamp(Math.hypot(dFwd, dUp), minR, L1 + L2 - 0.008);
  const theta = Math.atan2(dFwd, -dUp);
  const cosPhi = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const cosBend = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  return { a1: -(theta + flipSign * Math.acos(cosPhi)), a2: flipSign * (Math.PI - Math.acos(cosBend)) };
}

/**
 * 6.5s Match-Start Submarine Boarding Cutscene (3 beats, zero hollow-hull clip):
 * 1) 0.0-2.4s: Wide arrival shot of crew + player (equipped gunSkins carbine) walking deck beside curved RHIB.
 * 2) 2.4-5.0s: Exterior close-up climbing one-by-one into open circular hatch with rung clanks & voices.
 * 3) 5.0-6.5s: Exterior top-down shot of hatch slam + spinning brass wheel lock + crisp 0.3s fade.
 */
export function createBoardingCutscene(container, scene, submarine, opts) {
  const { maxAniso = 4, renderer = null, cameraRef = null, lightPool = null, onSound, onSplash, onShake, onComplete } = opts;
  const warmup = createCutsceneWarmup(scene, submarine.parts.root, renderer, cameraRef, maxAniso, lightPool ? lightPool.surrenderSpot : null);
  let active = false, time = 0, fadeRafId = 0, quality = opts.initialQuality || 'high';
  let crew = [], props = null, playerRifle = null, playedSlam = false, playedWheel = false;
  let voiced = [false, false, false, false], lastStepMark = [-1, -1, -1, -1], strideDist = [0, 0, 0, 0], prevCrewPos = [];
  let lastStepSnd = -1, lastLadderSnd = -1;

  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 z-40 pointer-events-none hidden transition-opacity duration-200';
  overlay.innerHTML = `
    <div data-cut-fade class="fixed inset-0 bg-[#020a12] transition-opacity duration-[250ms] pointer-events-none" style="opacity:0;"></div>
    <div class="fixed inset-x-0 top-0 h-[5.5%] bg-black/85"></div>
    <div class="fixed inset-x-0 bottom-0 h-[5.5%] bg-black/85"></div>
    <button type="button" data-btn-skip
      class="pointer-events-auto fixed bottom-4 right-4 z-50 h-9 px-4 rounded-md bg-[#0a1c2e]/92 hover:bg-[#102c46] border border-cyan-300/35 text-cyan-50 font-display text-[11px] font-bold tracking-[0.12em] uppercase flex items-center gap-1.5 shadow-lg cursor-pointer">
      <span>Skip</span><span class="text-cyan-300 text-[10px] leading-none">&#9656;&#9656;</span>
    </button>
  `;
  container.appendChild(overlay);
  const skipBtn = overlay.querySelector('[data-btn-skip]');
  const fadeEl = overlay.querySelector('[data-cut-fade]');

  function detachRifle() {
    if (playerRifle) {
      if (playerRifle.root.parent) playerRifle.root.parent.remove(playerRifle.root);
      playerRifle.dispose(); playerRifle = null;
    }
  }
  function hideActors() { detachRifle(); for (const c of crew) c.root.visible = false; if (props) props.setVisible(false); prevCrewPos = []; }

  function finish(skipped = false) {
    if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; }
    if (!active) return;
    active = false; overlay.classList.add('hidden'); fadeEl.style.opacity = '0'; hideActors();
    if (onSound) onSound('stopAllCutscene');
    if (onComplete) onComplete(skipped);
  }

  const onSkipClick = (e) => { e.stopPropagation(); finish(true); };
  const onKeyDown = (e) => { if (active && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); finish(true); } };
  skipBtn.addEventListener('click', onSkipClick); window.addEventListener('keydown', onKeyDown);

  function start(nextQuality) {
    if (nextQuality) quality = nextQuality;
    const cached = warmup.acquire(quality);
    crew = cached.crew; props = cached.props; props.setVisible(true); props.setHatchState(1.82, 0, 1.0);
    detachRifle();
    if (crew[3]?.joints?.spine) {
      // Sling player's equipped gunSkins.ts carbine cleanly across back during walk & hatch descent
      playerRifle = createThirdPersonCarbine(0.96);
      applySkinToThirdPersonCarbine(playerRifle.root, getEquippedSkinId());
      playerRifle.root.position.set(0.06, 0.24, -0.18);
      playerRifle.root.rotation.set(0.25, Math.PI * 0.5, -0.68);
      crew[3].joints.spine.add(playerRifle.root);
    }
    prevCrewPos = [];
    for (let i = 0; i < crew.length; i++) {
      sampleDeckPath(CREW_PLAN[i].startS, _tmpA); crew[i].root.position.copy(_tmpA); crew[i].root.visible = true; prevCrewPos.push(_tmpA.clone());
    }
    active = true; time = 0; playedSlam = false; playedWheel = false; voiced = [false, false, false, false];
    lastStepMark = [-1, -1, -1, -1]; strideDist = [0, 0, 0, 0]; lastStepSnd = -1; lastLadderSnd = -1;
    fadeEl.style.opacity = '1'; overlay.classList.remove('hidden');
    if (fadeRafId) cancelAnimationFrame(fadeRafId);
    fadeRafId = requestAnimationFrame(() => { fadeRafId = 0; fadeEl.style.opacity = '0'; });
    if (onSound) onSound('swell');
  }

  function applyPose(member, phase, climbMix, climbStep, sailorY, sailorZ, lookYaw, subRoll, elapsed) {
    const j = member.joints;
    const blinkCycle = (elapsed * 0.36 + phase * 0.13) % 1;
    const blink = blinkCycle > 0.94 ? Math.sin(((blinkCycle - 0.94) / 0.06) * Math.PI) : 0;
    j.eyelids[0].rotation.x = j.eyelids[1].rotation.x = -0.36 + blink * 0.72;
    const pL = phase, pR = phase + Math.PI;
    const hipL = Math.cos(pL) * 0.50, hipR = Math.cos(pR) * 0.50;
    const kneeL = Math.max(0, Math.sin(pL)) * 0.90, kneeR = Math.max(0, Math.sin(pR)) * 0.90;
    const shL = -Math.cos(pL) * 0.48, shR = -Math.cos(pR) * 0.48;
    const elL = -0.58 - Math.max(0, -Math.cos(pL)) * 0.25, elR = -0.58 - Math.max(0, -Math.cos(pR)) * 0.25;
    const distToRungZ = Math.max(0.26, sailorZ - LADDER_SPEC.rungWorldZ), shWorldY = sailorY + 1.35, alt = Math.sin(climbStep * Math.PI);
    const armL = solveLimb2D(distToRungZ - 0.055, THREE.MathUtils.clamp(shWorldY + 0.24 + alt * 0.13, LADDER_SPEC.rungYs[4], LADDER_SPEC.rungYs[0]) - shWorldY, 0.26, 0.268, 0.12, -1);
    const armR = solveLimb2D(distToRungZ - 0.055, THREE.MathUtils.clamp(shWorldY + 0.24 - alt * 0.13, LADDER_SPEC.rungYs[4], LADDER_SPEC.rungYs[0]) - shWorldY, 0.26, 0.268, 0.12, -1);
    const hipWorldY = sailorY + 0.84;
    const legL = solveLimb2D(distToRungZ - 0.06, THREE.MathUtils.clamp(sailorY + 0.12 - alt * 0.12, LADDER_SPEC.rungYs[5], LADDER_SPEC.rungYs[1]) - hipWorldY, 0.40, 0.45, 0.24, 1);
    const legR = solveLimb2D(distToRungZ - 0.06, THREE.MathUtils.clamp(sailorY + 0.12 + alt * 0.12, LADDER_SPEC.rungYs[5], LADDER_SPEC.rungYs[1]) - hipWorldY, 0.40, 0.45, 0.24, 1);
    const k = climbMix;
    j.hips.position.y = THREE.MathUtils.lerp(0.88 + Math.abs(Math.sin(phase)) * 0.035, 0.86, k);
    j.hips.rotation.y = THREE.MathUtils.lerp(-Math.cos(phase) * 0.05, 0, k);
    j.spine.rotation.set(THREE.MathUtils.lerp(0.11 + Math.abs(Math.sin(phase)) * 0.025, 0.14, k), THREE.MathUtils.lerp(Math.cos(phase) * 0.08, 0, k), -subRoll * 0.9 * (1 - k));
    j.head.rotation.set(THREE.MathUtils.lerp(-0.02, -0.18, k), THREE.MathUtils.lerp(lookYaw, 0, k), 0);
    j.leftLeg.hip.rotation.x = THREE.MathUtils.lerp(hipL, legL.a1, k); j.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(kneeL, legL.a2, k);
    j.leftLeg.foot.rotation.x = THREE.MathUtils.lerp(-Math.sin(pL) * 0.22 - hipL * 0.15, -0.25, k);
    j.rightLeg.hip.rotation.x = THREE.MathUtils.lerp(hipR, legR.a1, k); j.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(kneeR, legR.a2, k);
    j.rightLeg.foot.rotation.x = THREE.MathUtils.lerp(-Math.sin(pR) * 0.22 - hipR * 0.15, -0.25, k);
    j.leftArm.shoulder.rotation.set(THREE.MathUtils.lerp(shL, armL.a1, k), 0, THREE.MathUtils.lerp(0.10, -0.12, k)); j.leftArm.elbow.rotation.x = THREE.MathUtils.lerp(elL, armL.a2, k);
    j.rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(shR, armR.a1, k), 0, THREE.MathUtils.lerp(-0.10, 0.12, k)); j.rightArm.elbow.rotation.x = THREE.MathUtils.lerp(elR, armR.a2, k);
  }

  function update(dt, elapsed, camera) {
    if (!active) return false;
    time += dt;
    if (time >= DURATION) { finish(false); return false; }
    if (!voiced[0] && time >= 0.25) { voiced[0] = true; onSound?.('voice', { speaker: 'Captain', text: 'All hands on deck — board the submarine!', dur: 2.3 }); }
    if (!voiced[1] && time >= 2.85) { voiced[1] = true; onSound?.('voice', { speaker: 'Driver', text: 'Inside and clear!', dur: 1.5 }); }
    if (!voiced[2] && time >= 4.05) { voiced[2] = true; onSound?.('voice', { speaker: 'Sonar', text: 'Dive stations ready!', dur: 1.5 }); }
    if (!voiced[3] && time >= 5.20) { voiced[3] = true; onSound?.('voice', { speaker: 'Captain', text: 'Hatch sealed — take us out!', dur: 1.6 }); }

    const subRoot = submarine.parts.root; subRoot.updateMatrixWorld(true);
    let rhibBounce = 0;
    for (let i = 0; i < 4; i++) {
      const m = crew[i], pl = CREW_PLAN[i];
      if (time >= pl.climbEnd) { m.root.visible = false; continue; }
      const walkPhase = (strideDist[i] / STEP_LEN_M) * Math.PI + pl.phaseOff;
      if (time < pl.walkEnd) {
        const s = THREE.MathUtils.lerp(pl.startS, 1.0, THREE.MathUtils.clamp(time / pl.walkEnd, 0, 1));
        const yaw = sampleDeckPath(s, _tmpA);
        strideDist[i] += _tmpA.distanceTo(prevCrewPos[i]); prevCrewPos[i].copy(_tmpA);
        m.root.position.copy(_tmpA); m.root.rotation.set(0, yaw, 0); m.root.visible = true;
        if (s < 0.25) rhibBounce = Math.max(rhibBounce, Math.abs(Math.sin(time * 7.2 + pl.phaseOff)));
        const stepIdx = Math.floor(walkPhase / Math.PI);
        if (stepIdx !== lastStepMark[i] && s > 0.24) { lastStepMark[i] = stepIdx; if (onSound && (i === 3 || time < 2.6) && time - lastStepSnd >= 0.36) { lastStepSnd = time; onSound('step'); } }
        const lookYaw = (i === 3 ? Math.sin(time * 0.85) * 0.10 : Math.sin(time * 1.0 + i) * 0.07) * (1 - THREE.MathUtils.smoothstep(s, 0.62, 0.95));
        applyPose(m, walkPhase, 0, 0, _tmpA.y, _tmpA.z, lookYaw, submarine.state.roll, elapsed);
      } else if (time < pl.blendEnd) {
        const u = THREE.MathUtils.smoothstep((time - pl.walkEnd) / (pl.blendEnd - pl.walkEnd), 0, 1);
        const y = THREE.MathUtils.lerp(3.42, 3.30, u), z = THREE.MathUtils.lerp(6.46, CLIMB_SAILOR_Z, u);
        m.root.position.set(0, y, z); m.root.rotation.set(0, -Math.PI, 0); m.root.visible = true;
        applyPose(m, walkPhase, u, u * 0.6, y, z, 0, submarine.state.roll, elapsed);
      } else {
        const u = THREE.MathUtils.clamp((time - pl.blendEnd) / (pl.climbEnd - pl.blendEnd), 0, 1);
        const dropY = THREE.MathUtils.lerp(3.30, 1.38, Math.pow(u, 1.08));
        m.root.position.set(0, dropY, CLIMB_SAILOR_Z); m.root.rotation.set(0, -Math.PI, 0);
        m.root.visible = dropY + 1.56 >= 3.40;
        const climbStep = u * 3.4, rungIdx = Math.floor(climbStep);
        if (rungIdx !== lastStepMark[i] && u < 0.85) { lastStepMark[i] = rungIdx; if (onSound && time - lastLadderSnd >= 0.40) { lastLadderSnd = time; onSound('ladder'); } }
        applyPose(m, walkPhase, 1, climbStep, dropY, CLIMB_SAILOR_Z, 0, 0, elapsed);
      }
    }

    let openAng = 1.82, wheelAng = 0, glow = 1.0;
    if (time > 5.02) {
      const slamU = THREE.MathUtils.clamp((time - 5.02) / 0.36, 0, 1);
      openAng = 1.82 * (1 - slamU * slamU);
      if (time >= 5.38 && !playedSlam) { playedSlam = true; onSound?.('slam'); onShake?.(0.30); }
      if (time > 5.38 && time < 5.52) openAng = Math.sin(((time - 5.38) / 0.14) * Math.PI) * 0.065;
      glow = Math.max(0, 1 - slamU * 1.15);
      if (time > 5.45) {
        if (!playedWheel) { playedWheel = true; onSound?.('wheel'); }
        wheelAng = THREE.MathUtils.smoothstep(time, 5.45, 6.08) * Math.PI * 2.5;
      }
    }
    props.setHatchState(openAng, wheelAng, glow);
    props.updateRhib(elapsed, submarine.state, THREE.MathUtils.clamp((time - 4.4) / 2.0, 0, 1), rhibBounce, onSplash);

    // Strictly exterior cameras across all 3 beats (zero hollow-hull clip)
    const swayX = Math.sin(time * 2.0) * 0.04, swayY = Math.cos(time * 1.6) * 0.025;
    let targetFov = 46;
    if (time < 2.4) {
      const u = THREE.MathUtils.smoothstep(time / 2.4, 0, 1);
      _camPos.set(THREE.MathUtils.lerp(12.2, 6.8, u) + swayX, THREE.MathUtils.lerp(5.3, 5.4, u) + swayY, THREE.MathUtils.lerp(15.2, 10.6, u));
      _camLook.set(THREE.MathUtils.lerp(0.6, 0.0, u), 3.95, THREE.MathUtils.lerp(8.8, 7.0, u));
      targetFov = THREE.MathUtils.lerp(48, 43, u);
    } else if (time < 5.0) {
      const u = THREE.MathUtils.smoothstep((time - 2.4) / 2.6, 0, 1);
      _camPos.set(THREE.MathUtils.lerp(4.0, 2.75, u) + swayX * 0.7, THREE.MathUtils.lerp(5.5, 5.35, u) + swayY * 0.7, THREE.MathUtils.lerp(8.6, 7.45, u));
      _camLook.set(0, 3.92, 6.2); targetFov = 38;
    } else {
      const u = THREE.MathUtils.smoothstep((time - 5.0) / (DURATION - 5.0), 0, 1);
      _camPos.set(THREE.MathUtils.lerp(-2.45, -1.85, u) + swayX * 0.5, THREE.MathUtils.lerp(6.45, 5.95, u) + swayY * 0.5, THREE.MathUtils.lerp(4.35, 4.95, u));
      _camLook.set(0, 3.92, 6.2); targetFov = THREE.MathUtils.lerp(38, 42, u);
    }
    if (time > DURATION - 0.30) fadeEl.style.opacity = String(THREE.MathUtils.smoothstep(time, DURATION - 0.30, DURATION));
    _tmpA.copy(_camPos).applyMatrix4(subRoot.matrixWorld); _tmpB.copy(_camLook).applyMatrix4(subRoot.matrixWorld);
    camera.position.copy(_tmpA); camera.lookAt(_tmpB);
    if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov = targetFov; camera.updateProjectionMatrix(); }
    return true;
  }

  return {
    start, update, finish, getWarmup: () => warmup,
    warmupIdle: (q) => warmup.scheduleIdleWarmup(q || quality),
    setQuality: (q) => { quality = q; warmup.scheduleIdleWarmup(q); },
    isActive: () => active,
    dispose() { if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; } detachRifle(); skipBtn.removeEventListener('click', onSkipClick); window.removeEventListener('keydown', onKeyDown); warmup.dispose(); overlay.remove(); },
  };
}
