import * as THREE from 'three';
import { LADDER_SPEC } from './boardingProps.js';
import { createCutsceneWarmup } from './cutsceneWarmup.ts';
import { createFpsCutsceneRig } from '../models/fpsCutsceneRig.ts';

const B1 = 2.3, B2 = 4.7, DURATION = 6.2, STEP_LEN_M = 0.72, CLIMB_SAILOR_Z = LADDER_SPEC.rungWorldZ + 0.39;
const _camPos = new THREE.Vector3(), _camLook = new THREE.Vector3(), _tmpA = new THREE.Vector3(), _tmpB = new THREE.Vector3();
const _handL = new THREE.Vector3(), _handR = new THREE.Vector3();

// 3 NPC crewmates lead player down into the open circular hatch (player is #4 in 1st-person POV)
const CREW_PLAN = [
  { startS: 0.70, walkEnd: 1.05, blendEnd: 1.28, climbEnd: 1.98, phaseOff: 0.4 },
  { startS: 0.56, walkEnd: 1.42, blendEnd: 1.66, climbEnd: 2.38, phaseOff: 1.9 },
  { startS: 0.40, walkEnd: 1.82, blendEnd: 2.06, climbEnd: 2.74, phaseOff: 3.3 },
];

function sampleDeckPath(s, outPos) {
  if (s < 0.45) {
    const u = s / 0.45;
    outPos.set(THREE.MathUtils.lerp(0.28, 0.08, u), 3.42, THREE.MathUtils.lerp(11.1, 8.85, u));
    return -Math.PI;
  }
  const u = Math.min(1, (s - 0.45) / 0.55);
  outPos.set(THREE.MathUtils.lerp(0.08, 0.0, u), 3.42, THREE.MathUtils.lerp(8.85, 6.46, u));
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
 * 6.2s Match-Start Submarine Boarding — TRUE 1st-Person POV (3 beats):
 * 1) 0.0-2.3s: Step off clean naval RHIB onto actual upgraded & painted sub deck behind 3 crewmates.
 * 2) 2.3-4.7s: Pitch down over open hatch rim; bent gloved hands grip 3 rungs descending enclosed shaft.
 * 3) 4.7-6.2s: Look up as hatch slams shut & brass wheel locks tight -> crisp 0.25s fade to Control Room.
 */
export function createBoardingCutscene(container, scene, submarine, opts) {
  const { maxAniso = 4, renderer = null, cameraRef = null, lightPool = null, onSound, onSplash, onShake, onSkipRequest, onComplete } = opts;
  const warmup = createCutsceneWarmup(scene, submarine.parts.root, renderer, cameraRef, maxAniso, lightPool ? lightPool.surrenderSpot : null);
  const fpsRig = createFpsCutsceneRig();
  let active = false, transitioned = false, time = 0, fadeRafId = 0, quality = opts.initialQuality || 'high';
  let crew = [], props = null, playedSlam = false, playedWheel = false, attachedCam = null, savedFov = 52;
  let voiced = [false, false, false, false], lastStepMark = [-1, -1, -1], strideDist = [0, 0, 0], prevCrewPos = [];
  let lastStepSnd = -1, lastLadderSnd = -1, lastPlayerRung = -1, lastWalkStep = -1;

  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 z-40 pointer-events-none hidden transition-opacity duration-200';
  overlay.innerHTML = `
    <div data-cut-fade class="fixed inset-0 bg-[#020a12] pointer-events-none" style="opacity:0;"></div>
    <div class="fixed inset-x-0 top-0 h-[5.5%] bg-black/85"></div>
    <div class="fixed inset-x-0 bottom-0 h-[5.5%] bg-black/85"></div>
    <button type="button" data-btn-skip
      class="pointer-events-auto fixed bottom-4 right-4 z-50 h-9 px-4 rounded-md bg-[#0a1c2e]/92 hover:bg-[#102c46] border border-cyan-300/35 text-cyan-50 font-display text-[11px] font-bold tracking-[0.12em] uppercase flex items-center gap-1.5 shadow-lg cursor-pointer">
      <span>Skip</span><span class="text-cyan-300 text-[10px] leading-none">&#9656;&#9656;</span>
    </button>
  `;
  container.appendChild(overlay);
  const handoverEl = document.createElement('div');
  handoverEl.className = 'fixed inset-0 z-[48] bg-[#020a12] pointer-events-none hidden transition-opacity duration-200';
  handoverEl.style.opacity = '0';
  container.appendChild(handoverEl);
  const skipBtn = overlay.querySelector('[data-btn-skip]'), fadeEl = overlay.querySelector('[data-cut-fade]');
  let handoverTimer = 0;

  function hideActors() {
    for (const c of crew) c.root.visible = false;
    if (props) props.setVisible(false);
    prevCrewPos = [];
  }

  function finish(skipped = false) {
    if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; }
    if (handoverTimer) { clearTimeout(handoverTimer); handoverTimer = 0; }
    if (!active || transitioned) return;
    transitioned = true; active = false;
    handoverEl.style.transition = 'none'; handoverEl.style.opacity = '1'; handoverEl.classList.remove('hidden');
    fpsRig.detach();
    if (attachedCam) { attachedCam.fov = savedFov; attachedCam.updateProjectionMatrix(); attachedCam = null; }
    overlay.classList.add('hidden'); fadeEl.style.opacity = '0'; hideActors();
    onSound?.('stopAllCutscene');
    onComplete?.(skipped);
    fadeRafId = requestAnimationFrame(() => {
      fadeRafId = requestAnimationFrame(() => {
        fadeRafId = 0; handoverEl.style.transition = 'opacity 200ms ease-out'; handoverEl.style.opacity = '0';
        handoverTimer = window.setTimeout(() => { handoverTimer = 0; handoverEl.classList.add('hidden'); }, 220);
      });
    });
  }

  const requestSkip = () => { if (onSkipRequest) onSkipRequest(() => finish(true)); else finish(true); };
  const onSkipClick = (e) => { e.stopPropagation(); requestSkip(); };
  const onKeyDown = (e) => { if (active && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); requestSkip(); } };
  skipBtn.addEventListener('click', onSkipClick); window.addEventListener('keydown', onKeyDown);

  function start(nextQuality) {
    if (nextQuality) quality = nextQuality;
    const cached = warmup.acquire(quality);
    crew = cached.crew; props = cached.props; props.setVisible(true); props.setHatchState(1.82, 0, 1.0);
    prevCrewPos = [];
    for (let i = 0; i < Math.min(3, crew.length); i++) {
      sampleDeckPath(CREW_PLAN[i].startS, _tmpA); crew[i].root.position.copy(_tmpA); crew[i].root.visible = true; prevCrewPos.push(_tmpA.clone());
    }
    if (crew[3]) crew[3].root.visible = false; // player is 1st-person POV
    active = true; transitioned = false; time = 0; playedSlam = false; playedWheel = false;
    voiced = [false, false, false, false]; lastStepMark = [-1, -1, -1]; strideDist = [0, 0, 0];
    lastStepSnd = -1; lastLadderSnd = -1; lastPlayerRung = -1; lastWalkStep = -1;
    if (handoverTimer) { clearTimeout(handoverTimer); handoverTimer = 0; }
    handoverEl.classList.add('hidden'); handoverEl.style.opacity = '0';
    fadeEl.style.opacity = '1'; overlay.classList.remove('hidden');
    if (fadeRafId) cancelAnimationFrame(fadeRafId);
    fadeRafId = requestAnimationFrame(() => { fadeRafId = 0; fadeEl.style.transition = 'opacity 200ms ease-out'; fadeEl.style.opacity = '0'; });
    onSound?.('swell');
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
    if (!active || transitioned) return false;
    if (!attachedCam) { attachedCam = camera; savedFov = camera.fov || 52; fpsRig.attach(camera, 0.04); }
    time += dt;
    if (time >= DURATION) { finish(false); return false; }
    if (!voiced[0] && time >= 0.22) { voiced[0] = true; onSound?.('voice', { speaker: 'Captain', text: 'All hands on deck — board the submarine!', dur: 2.3 }); }
    if (!voiced[1] && time >= 2.55) { voiced[1] = true; onSound?.('voice', { speaker: 'Driver', text: 'Inside and clear!', dur: 1.5 }); }
    if (!voiced[2] && time >= 3.80) { voiced[2] = true; onSound?.('voice', { speaker: 'Sonar', text: 'Dive stations ready!', dur: 1.5 }); }
    if (!voiced[3] && time >= 4.92) { voiced[3] = true; onSound?.('voice', { speaker: 'Captain', text: 'Hatch sealed — take us out!', dur: 1.6 }); }

    const subRoot = submarine.parts.root; subRoot.updateMatrixWorld(true);
    let rhibBounce = 0;
    for (let i = 0; i < 3; i++) {
      const m = crew[i], pl = CREW_PLAN[i];
      if (!m || time >= pl.climbEnd) { if (m) m.root.visible = false; continue; }
      const walkPhase = (strideDist[i] / STEP_LEN_M) * Math.PI + pl.phaseOff;
      if (time < pl.walkEnd) {
        const s = THREE.MathUtils.lerp(pl.startS, 1.0, THREE.MathUtils.clamp(time / pl.walkEnd, 0, 1));
        const yaw = sampleDeckPath(s, _tmpA);
        strideDist[i] += _tmpA.distanceTo(prevCrewPos[i]); prevCrewPos[i].copy(_tmpA);
        m.root.position.copy(_tmpA); m.root.rotation.set(0, yaw, 0); m.root.visible = true;
        if (s < 0.25) rhibBounce = Math.max(rhibBounce, Math.abs(Math.sin(time * 7.2 + pl.phaseOff)));
        applyPose(m, walkPhase, 0, 0, _tmpA.y, _tmpA.z, Math.sin(time * 1.0 + i) * 0.06, submarine.state.roll, elapsed);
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
        if (rungIdx !== lastStepMark[i] && u < 0.85) { lastStepMark[i] = rungIdx; if (time - lastLadderSnd >= 0.42) { lastLadderSnd = time; onSound?.('ladder'); } }
        applyPose(m, walkPhase, 1, climbStep, dropY, CLIMB_SAILOR_Z, 0, 0, elapsed);
      }
    }

    let openAng = 1.82, wheelAng = 0, glow = 1.0, targetFov = 58;
    if (time < B1) {
      const u = THREE.MathUtils.smoothstep(time / B1, 0, 1), ph = time * 6.8;
      const ws = Math.floor(ph / Math.PI);
      if (ws !== lastWalkStep && time - lastStepSnd >= 0.34) { lastWalkStep = ws; lastStepSnd = time; onSound?.('step'); }
      const bobY = Math.abs(Math.sin(ph)) * 0.052, swayX = Math.cos(ph) * 0.032;
      _camPos.set(THREE.MathUtils.lerp(0.66, 0.0, u) + swayX, 3.42 + 1.60 + bobY, THREE.MathUtils.lerp(11.4, 7.15, u));
      _camLook.set(THREE.MathUtils.lerp(0.05, 0.0, u), THREE.MathUtils.lerp(4.28, 3.72, u), THREE.MathUtils.lerp(4.6, 5.85, u));
      fpsRig.setHandLocal(-1, -0.26, -0.34 + Math.sin(ph) * 0.03, -0.34, 0.25, -0.28, -0.18, 'SWIM_OPEN');
      fpsRig.setHandLocal(1, 0.26, -0.34 - Math.sin(ph) * 0.03, -0.34, 0.25, 0.28, 0.18, 'SWIM_OPEN');
      if (time < 0.7) rhibBounce = Math.max(rhibBounce, Math.abs(Math.sin(time * 7.5)));
    } else if (time < B2) {
      const u = (time - B1) / (B2 - B1); targetFov = 56;
      if (u < 0.28) {
        const k = THREE.MathUtils.smoothstep(u / 0.28, 0, 1);
        _camPos.set(0, THREE.MathUtils.lerp(5.02, 4.44, k), THREE.MathUtils.lerp(7.15, 6.26, k));
        _camLook.set(0, THREE.MathUtils.lerp(3.72, 3.25, k), THREE.MathUtils.lerp(5.85, 5.68, k));
        _handL.set(-0.22, 3.88, 5.82).applyMatrix4(subRoot.matrixWorld);
        _handR.set(0.22, 3.88, 5.82).applyMatrix4(subRoot.matrixWorld);
      } else {
        const cu = (u - 0.28) / 0.72, stepF = cu * 3.0, ri = Math.min(2, Math.floor(stepF)), frac = stepF - ri;
        if (ri !== lastPlayerRung) { lastPlayerRung = ri; if (time - lastLadderSnd >= 0.38) { lastLadderSnd = time; onSound?.('ladder'); } }
        const camY = THREE.MathUtils.lerp(4.44, 2.52, THREE.MathUtils.smoothstep(cu, 0, 1));
        _camPos.set(0, camY, 6.26); _camLook.set(0, camY - 0.16, LADDER_SPEC.rungWorldZ);
        const yHoldL = LADDER_SPEC.rungYs[Math.min(5, ri + (ri % 2 === 1 ? 1 : 0))];
        const yMoveL = LADDER_SPEC.rungYs[Math.min(5, ri + 1)];
        const yHoldR = LADDER_SPEC.rungYs[Math.min(5, ri + (ri % 2 === 0 ? 1 : 0))];
        const yMoveR = LADDER_SPEC.rungYs[Math.min(5, ri + 1)];
        const ly = ri % 2 === 0 ? THREE.MathUtils.lerp(yHoldL, yMoveL, THREE.MathUtils.smoothstep(frac, 0.25, 0.9)) : yHoldL;
        const ry = ri % 2 === 1 ? THREE.MathUtils.lerp(yHoldR, yMoveR, THREE.MathUtils.smoothstep(frac, 0.25, 0.9)) : yHoldR;
        _handL.set(-0.17, ly, LADDER_SPEC.rungWorldZ).applyMatrix4(subRoot.matrixWorld);
        _handR.set(0.17, ry, LADDER_SPEC.rungWorldZ).applyMatrix4(subRoot.matrixWorld);
      }
      _tmpA.copy(_camPos).applyMatrix4(subRoot.matrixWorld); _tmpB.copy(_camLook).applyMatrix4(subRoot.matrixWorld);
      camera.position.copy(_tmpA); camera.lookAt(_tmpB);
      fpsRig.placeHandWorld(-1, _handL, camera, 'GRIP_RUNG');
      fpsRig.placeHandWorld(1, _handR, camera, 'GRIP_RUNG');
    } else {
      const u = THREE.MathUtils.smoothstep((time - B2) / (DURATION - B2), 0, 1); targetFov = 58;
      _camPos.set(0, THREE.MathUtils.lerp(2.52, 2.34, u), THREE.MathUtils.lerp(6.26, 6.20, u));
      _camLook.set(0, THREE.MathUtils.lerp(2.36, 4.18, Math.min(1, u * 1.4)), THREE.MathUtils.lerp(5.68, 6.12, u));
      fpsRig.setArmsVisible(false, false);
      if (time > B2 + 0.08) {
        const slamU = THREE.MathUtils.clamp((time - (B2 + 0.08)) / 0.36, 0, 1);
        openAng = 1.82 * (1 - slamU * slamU);
        if (time >= B2 + 0.44 && !playedSlam) { playedSlam = true; onSound?.('slam'); onShake?.(0.32); }
        if (time > B2 + 0.44 && time < B2 + 0.58) openAng = Math.sin(((time - (B2 + 0.44)) / 0.14) * Math.PI) * 0.065;
        glow = Math.max(0.12, 1 - slamU * 0.88);
        if (time > B2 + 0.48) { if (!playedWheel) { playedWheel = true; onSound?.('wheel'); } wheelAng = THREE.MathUtils.smoothstep(time, B2 + 0.48, B2 + 1.15) * Math.PI * 2.5; }
      }
    }
    props.setHatchState(openAng, wheelAng, glow);
    props.updateRhib(elapsed, submarine.state, THREE.MathUtils.clamp((time - 2.6) / 2.2, 0, 1), rhibBounce, onSplash);
    if (time > DURATION - 0.36) { fadeEl.style.transition = 'none'; fadeEl.style.opacity = String(THREE.MathUtils.smoothstep(time, DURATION - 0.36, DURATION - 0.12)); }
    if (time < B1 || time >= B2) { _tmpA.copy(_camPos).applyMatrix4(subRoot.matrixWorld); _tmpB.copy(_camLook).applyMatrix4(subRoot.matrixWorld); camera.position.copy(_tmpA); camera.lookAt(_tmpB); }
    if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov = targetFov; camera.updateProjectionMatrix(); }
    return true;
  }
  const dispose = () => { if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; } if (handoverTimer) { clearTimeout(handoverTimer); handoverTimer = 0; } fpsRig.dispose(); skipBtn.removeEventListener('click', onSkipClick); window.removeEventListener('keydown', onKeyDown); warmup.dispose(); overlay.remove(); handoverEl.remove(); };
  return { start, update, finish, getWarmup: () => warmup, warmupIdle: (q) => warmup.scheduleIdleWarmup(q || quality), setQuality: (q) => { quality = q; warmup.scheduleIdleWarmup(q); }, isActive: () => active, dispose };
}
