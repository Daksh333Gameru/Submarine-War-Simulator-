import * as THREE from 'three';
import { LADDER_SPEC } from './boardingProps.js';
import { createCutsceneWarmup } from './cutsceneWarmup.ts';

const DURATION = 3.6;
const STEP_LEN_M = 0.72;
const CLIMB_SAILOR_Z = LADDER_SPEC.rungWorldZ + 0.39; // 6.07m: natural arm reach into 5.68m rungs
const _camPos = new THREE.Vector3(), _camLook = new THREE.Vector3();
const _tmpA = new THREE.Vector3(), _tmpB = new THREE.Vector3();

const CREW_PLAN = [
  { startS: 0.72, walkEnd: 0.62, blendEnd: 0.78, climbEnd: 1.48, phaseOff: 0.4 },
  { startS: 0.56, walkEnd: 0.98, blendEnd: 1.14, climbEnd: 1.88, phaseOff: 1.9 },
  { startS: 0.42, walkEnd: 1.38, blendEnd: 1.54, climbEnd: 2.26, phaseOff: 3.3 },
  { startS: 0.28, walkEnd: 1.82, blendEnd: 1.98, climbEnd: 2.72, phaseOff: 0.0 },
];

function sampleDeckPath(s, outPos) {
  if (s < 0.36) {
    const u = s / 0.36;
    outPos.set(THREE.MathUtils.lerp(4.05, 1.02, u), THREE.MathUtils.lerp(2.18, 3.42, u), THREE.MathUtils.lerp(9.75, 9.55, u));
    return -Math.PI * 0.52;
  }
  if (s < 0.52) {
    const u = (s - 0.36) / 0.16;
    outPos.set(THREE.MathUtils.lerp(1.02, 0.08, u), 3.42, THREE.MathUtils.lerp(9.55, 8.75, u));
    return THREE.MathUtils.lerp(-Math.PI * 0.52, -Math.PI, THREE.MathUtils.smoothstep(u, 0, 1));
  }
  const u = Math.min(1, (s - 0.52) / 0.48);
  outPos.set(THREE.MathUtils.lerp(0.08, 0.0, u), 3.42, THREE.MathUtils.lerp(8.75, 6.46, u));
  return -Math.PI;
}

// 2-bone planar IK solver in sailor space (+Z forward, -Y hanging down)
function solveLimb2D(dFwd, dUp, L1, L2, minR, flipSign) {
  const dist = THREE.MathUtils.clamp(Math.hypot(dFwd, dUp), minR, L1 + L2 - 0.008);
  const theta = Math.atan2(dFwd, -dUp);
  const cosPhi = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const cosBend = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const bend = Math.PI - Math.acos(cosBend);
  return { a1: -(theta + flipSign * Math.acos(cosPhi)), a2: flipSign * bend };
}

/**
 * Directs the 8.8-second boarding cutscene using idle-prewarmed cached crew rigs & props
 * (zero 2-second freeze on difficulty click) with crisp ~250ms transition fade and
 * exact LADDER_SPEC IK hand/foot alignment so sailors grip the real steel rungs.
 */
export function createBoardingCutscene(container, scene, submarine, opts) {
  const { maxAniso = 4, renderer = null, cameraRef = null, lightPool = null, onSound, onSplash, onShake, onComplete } = opts;
  const warmup = createCutsceneWarmup(scene, submarine.parts.root, renderer, cameraRef, maxAniso, lightPool ? lightPool.surrenderSpot : null);
  let active = false, time = 0, fadeRafId = 0, quality = opts.initialQuality || 'high';
  let crew = [], props = null, playedSlam = false, playedWheel = false;
  let lastStepMark = [-1, -1, -1, -1], strideDist = [0, 0, 0, 0], prevCrewPos = [];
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

  function hideActors() { for (const c of crew) c.root.visible = false; if (props) props.setVisible(false); prevCrewPos = []; }

  function finish(skipped = false) {
    if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; }
    if (!active) return;
    active = false; overlay.classList.add('hidden'); fadeEl.style.opacity = '0'; hideActors();
    if (onComplete) onComplete(skipped);
  }

  const onSkipClick = (e) => { e.stopPropagation(); finish(true); };
  const onKeyDown = (e) => { if (active && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); finish(true); } };
  skipBtn.addEventListener('click', onSkipClick); window.addEventListener('keydown', onKeyDown);

  function start(nextQuality) {
    if (nextQuality) quality = nextQuality;
    const cached = warmup.acquire(quality);
    crew = cached.crew; props = cached.props; props.setVisible(true); props.setHatchState(1.82, 0, 1.0);
    prevCrewPos = [];
    for (let i = 0; i < crew.length; i++) {
      sampleDeckPath(CREW_PLAN[i].startS, _tmpA); crew[i].root.position.copy(_tmpA); crew[i].root.visible = true; prevCrewPos.push(_tmpA.clone());
    }
    active = true; time = 0; playedSlam = false; playedWheel = false;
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
    const footL = -Math.sin(pL) * 0.22 - hipL * 0.15, footR = -Math.sin(pR) * 0.22 - hipR * 0.15;
    const shL = -Math.cos(pL) * 0.48, shR = -Math.cos(pR) * 0.48;
    const elL = -0.58 - Math.max(0, -Math.cos(pL)) * 0.25, elR = -0.58 - Math.max(0, -Math.cos(pR)) * 0.25;
    const wHipsY = 0.88 + Math.abs(Math.sin(phase)) * 0.035;

    // Alternating IK snap directly onto real LADDER_SPEC rungs (zero air gap)
    const distToRungZ = Math.max(0.26, sailorZ - LADDER_SPEC.rungWorldZ);
    const shWorldY = sailorY + 0.86 + 0.06 + 0.43;
    const alt = Math.sin(climbStep * Math.PI);
    const gripL_Y = THREE.MathUtils.clamp(shWorldY + 0.24 + alt * 0.13, LADDER_SPEC.rungYs[4], LADDER_SPEC.rungYs[0]);
    const gripR_Y = THREE.MathUtils.clamp(shWorldY + 0.24 - alt * 0.13, LADDER_SPEC.rungYs[4], LADDER_SPEC.rungYs[0]);
    const armL = solveLimb2D(distToRungZ - 0.055, gripL_Y - shWorldY, 0.26, 0.268, 0.12, -1);
    const armR = solveLimb2D(distToRungZ - 0.055, gripR_Y - shWorldY, 0.26, 0.268, 0.12, -1);
    const hipWorldY = sailorY + 0.84;
    const footL_Y = THREE.MathUtils.clamp(sailorY + 0.12 - alt * 0.12, LADDER_SPEC.rungYs[5], LADDER_SPEC.rungYs[1]);
    const footR_Y = THREE.MathUtils.clamp(sailorY + 0.12 + alt * 0.12, LADDER_SPEC.rungYs[5], LADDER_SPEC.rungYs[1]);
    const legL = solveLimb2D(distToRungZ - 0.06, footL_Y - hipWorldY, 0.40, 0.45, 0.24, 1);
    const legR = solveLimb2D(distToRungZ - 0.06, footR_Y - hipWorldY, 0.40, 0.45, 0.24, 1);

    const k = climbMix;
    j.hips.position.y = THREE.MathUtils.lerp(wHipsY, 0.86, k);
    j.hips.rotation.y = THREE.MathUtils.lerp(-Math.cos(phase) * 0.05, 0, k);
    j.spine.rotation.set(THREE.MathUtils.lerp(0.11 + Math.abs(Math.sin(phase)) * 0.025, 0.14, k), THREE.MathUtils.lerp(Math.cos(phase) * 0.08, 0, k), -subRoll * 0.9 * (1 - k));
    j.head.rotation.set(THREE.MathUtils.lerp(-0.02, -0.18, k), THREE.MathUtils.lerp(lookYaw, 0, k), 0);

    j.leftLeg.hip.rotation.x = THREE.MathUtils.lerp(hipL, legL.a1, k);
    j.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(kneeL, legL.a2, k);
    j.leftLeg.foot.rotation.x = THREE.MathUtils.lerp(footL, -0.25, k);
    j.rightLeg.hip.rotation.x = THREE.MathUtils.lerp(hipR, legR.a1, k);
    j.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(kneeR, legR.a2, k);
    j.rightLeg.foot.rotation.x = THREE.MathUtils.lerp(footR, -0.25, k);

    j.leftArm.shoulder.rotation.set(THREE.MathUtils.lerp(shL, armL.a1, k), 0, THREE.MathUtils.lerp(0.10, -0.12, k));
    j.leftArm.elbow.rotation.x = THREE.MathUtils.lerp(elL, armL.a2, k);
    j.rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(shR, armR.a1, k), 0, THREE.MathUtils.lerp(-0.10, 0.12, k));
    j.rightArm.elbow.rotation.x = THREE.MathUtils.lerp(elR, armR.a2, k);
  }

  function update(dt, elapsed, camera) {
    if (!active) return false;
    time += dt;
    if (time >= DURATION) { finish(false); return false; }
    const subRoot = submarine.parts.root;
    subRoot.updateMatrixWorld(true);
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
        if (stepIdx !== lastStepMark[i] && s > 0.28) { lastStepMark[i] = stepIdx; if (onSound && (i === 3 || time < 2.2) && time - lastStepSnd >= 0.34) { lastStepSnd = time; onSound('step'); } }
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
        const climbStep = u * 3.4;
        const rungIdx = Math.floor(climbStep);
        if (rungIdx !== lastStepMark[i] && u < 0.85) { lastStepMark[i] = rungIdx; if (onSound && time - lastLadderSnd >= 0.42) { lastLadderSnd = time; onSound('ladder'); } }
        applyPose(m, walkPhase, 1, climbStep, dropY, CLIMB_SAILOR_Z, 0, 0, elapsed);
      }
    }

    let openAng = 1.82, wheelAng = 0, glow = 1.0;
    if (time > 4.44) {
      const slamU = THREE.MathUtils.clamp((time - 4.44) / 0.32, 0, 1);
      openAng = 1.82 * (1 - slamU * slamU);
      if (time >= 4.76 && !playedSlam) { playedSlam = true; if (onSound) onSound('slam'); if (onShake) onShake(0.32); }
      if (time > 4.76 && time < 4.90) openAng = Math.sin(((time - 4.76) / 0.14) * Math.PI) * 0.075;
      glow = Math.max(0, 1 - slamU * 1.15);
      if (time > 4.86) { if (!playedWheel) { playedWheel = true; if (onSound) onSound('wheel'); } wheelAng = THREE.MathUtils.smoothstep(time, 4.86, 5.56) * Math.PI * 2.5; }
    }
    props.setHatchState(openAng, wheelAng, glow);
    props.updateRhib(elapsed, submarine.state, THREE.MathUtils.clamp((time - 3.65) / 2.35, 0, 1), rhibBounce, onSplash);

    // Subtle organic handheld camera breathing (zero allocations)
    const swayX = Math.sin(time * 2.3) * 0.045, swayY = Math.cos(time * 1.7) * 0.032;
    let targetFov = 46;
    if (time < 1.75) {
      const u = THREE.MathUtils.smoothstep(time / 1.75, 0, 1);
      _camPos.set(THREE.MathUtils.lerp(12.2, 7.0, u) + swayX, THREE.MathUtils.lerp(3.6, 4.9, u) + swayY, THREE.MathUtils.lerp(17.5, 12.2, u));
      _camLook.set(THREE.MathUtils.lerp(1.8, 0.4, u), 4.05, THREE.MathUtils.lerp(8.8, 6.8, u));
      targetFov = THREE.MathUtils.lerp(48, 44, u);
    } else if (time < 3.15) {
      const u = THREE.MathUtils.smoothstep((time - 1.75) / 1.40, 0, 1), cp = crew[3].root.position;
      _camPos.set(cp.x + THREE.MathUtils.lerp(1.55, 1.22, u) + swayX * 0.7, cp.y + 1.54 + swayY * 0.7, cp.z - THREE.MathUtils.lerp(1.65, 1.90, u));
      _camLook.set(cp.x, cp.y + 1.42, cp.z - 0.12);
      targetFov = 34;
    } else if (time < 4.55) {
      const u = THREE.MathUtils.smoothstep((time - 3.15) / 1.40, 0, 1);
      _camPos.set(THREE.MathUtils.lerp(-2.35, -1.45, u) + swayX * 0.6, THREE.MathUtils.lerp(5.75, 5.15, u) + swayY * 0.6, THREE.MathUtils.lerp(4.0, 4.95, u));
      _camLook.set(0, THREE.MathUtils.lerp(4.45, 3.85, u), 6.2);
      targetFov = 38;
    } else {
      const pull = THREE.MathUtils.smoothstep((time - 4.55) / (DURATION - 4.55), 0, 1);
      _camPos.set(THREE.MathUtils.lerp(-1.45, 0.0, pull), THREE.MathUtils.lerp(5.15, 4.30, pull), THREE.MathUtils.lerp(4.95, 5.95, pull));
      _camLook.set(0, THREE.MathUtils.lerp(3.85, 2.85, pull), 6.2);
      targetFov = THREE.MathUtils.lerp(38, 52, pull);
      if (time > DURATION - 0.30) fadeEl.style.opacity = String(THREE.MathUtils.smoothstep(time, DURATION - 0.30, DURATION));
    }
    _tmpA.copy(_camPos).applyMatrix4(subRoot.matrixWorld);
    _tmpB.copy(_camLook).applyMatrix4(subRoot.matrixWorld);
    camera.position.copy(_tmpA); camera.lookAt(_tmpB);
    if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov = targetFov; camera.updateProjectionMatrix(); }
    return true;
  }

  return {
    start, update, finish, getWarmup: () => warmup,
    warmupIdle: (q) => warmup.scheduleIdleWarmup(q || quality),
    setQuality: (q) => { quality = q; warmup.scheduleIdleWarmup(q); },
    isActive: () => active,
    dispose() { if (fadeRafId) { cancelAnimationFrame(fadeRafId); fadeRafId = 0; } skipBtn.removeEventListener('click', onSkipClick); window.removeEventListener('keydown', onKeyDown); warmup.dispose(); overlay.remove(); },
  };
}
