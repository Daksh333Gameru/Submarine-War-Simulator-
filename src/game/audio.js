import { createWeaponAudio } from './weaponAudio.js';
import { createUiAudio } from './uiAudio.js';
import { createCutsceneAudio } from './cutsceneAudio.js';
import { createThreatAudio } from './threatAudio.js';
import { createAbandonAudio } from './abandonAudio.js';
import { safeStorage } from '../utils/safeStorage.js';

const STORAGE_MUTE_KEY = 'pelagic_cmd_muted';

function loadMutedPref() {
  return safeStorage.getItem(STORAGE_MUTE_KEY) === '1';
}

/**
 * Procedural Web Audio engine for submarine ambiance, propulsion hum,
 * and realistic physical torpedo launch/explosion acoustics.
 */
export function createAudioEngine() {
  let ctx = null, busGain = null, limiter = null, comp = null, muffleFilter = null, masterGain = null, noiseBuffers = null;
  let oceanFilter = null, oceanGain = null;
  let engineOsc1 = null, engineOsc2 = null, engineGain = null;
  let muted = loadMutedPref(), started = false, tabSuspended = false, ambMode = 'sub';

  const getActiveCtx = () => (muted || tabSuspended ? null : ctx);
  const getActiveMaster = () => (muted || tabSuspended ? null : busGain);
  const getNoise = () => noiseBuffers;
  const weaponAudio = createWeaponAudio(getActiveCtx, getActiveMaster, getNoise);
  const uiAudio = createUiAudio(getActiveCtx, getActiveMaster, getNoise);
  const abandonAudio = createAbandonAudio(getActiveCtx, getActiveMaster, getNoise);
  const cutsceneAudio = createCutsceneAudio(getActiveCtx, getActiveMaster, getNoise, abandonAudio.naval);
  const threatAudio = createThreatAudio(getActiveCtx, getActiveMaster, getNoise);

  function createLimiterCurve() {
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.abs(x) <= 0.82 ? x : Math.sign(x) * (0.82 + 0.16 * Math.tanh((Math.abs(x) - 0.82) * 5.0));
    }
    return curve;
  }

  function createNoiseBuffers(audioCtx) {
    const length = audioCtx.sampleRate * 2;
    const brown = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const white = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const bData = brown.getChannelData(0), wData = white.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      wData[i] = w;
      last = (last + 0.04 * w) / 1.04;
      bData[i] = last * 3.2;
    }
    return { brown, white };
  }

  function unlock() {
    if (started) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
      busGain = ctx.createGain();
      busGain.gain.value = 1.0;
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.knee.value = 14; comp.ratio.value = 4.5;
      comp.attack.value = 0.004; comp.release.value = 0.13;
      limiter = ctx.createWaveShaper();
      limiter.curve = createLimiterCurve();
      limiter.oversample = 'none';
      muffleFilter = ctx.createBiquadFilter();
      muffleFilter.type = 'lowpass';
      muffleFilter.frequency.value = 20000;
      muffleFilter.Q.value = 0.7;
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.78;
      busGain.connect(comp);
      comp.connect(limiter);
      limiter.connect(muffleFilter);
      muffleFilter.connect(masterGain);
      masterGain.connect(ctx.destination);
      noiseBuffers = createNoiseBuffers(ctx);

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuffers.brown;
      noiseSrc.loop = true;
      oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 265;
      oceanFilter.Q.value = 0.55;
      oceanGain = ctx.createGain();
      oceanGain.gain.value = 0.068;
      noiseSrc.connect(oceanFilter);
      oceanFilter.connect(oceanGain);
      oceanGain.connect(busGain);
      noiseSrc.start();

      engineOsc1 = ctx.createOscillator();
      engineOsc1.type = 'sine';
      engineOsc1.frequency.value = 52;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'triangle';
      engineOsc2.frequency.value = 104;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 135;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.018;
      engineOsc1.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(busGain);
      engineOsc1.start();
      engineOsc2.start();
      started = true;
      abandonAudio.warm();
    } catch {
      started = false;
    }
  }

  function applyGainState() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const target = muted || tabSuspended ? 0 : 0.78;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(target, now, 0.03);
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    safeStorage.setItem(STORAGE_MUTE_KEY, muted ? '1' : '0');
    applyGainState();
    return muted;
  }

  function setTabSuspended(suspended) {
    tabSuspended = Boolean(suspended);
    applyGainState();
    if (!ctx) return;
    if (tabSuspended) {
      if (ctx.state === 'running') ctx.suspend().catch(() => {});
    } else if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function setAmbienceMode(nextMode) {
    const mode = nextMode === 'deck' || nextMode === 'sdv' || nextMode === 'surrender' ? nextMode : 'sub';
    if (ambMode !== mode) {
      ambMode = mode;
      if (mode !== 'sub') abandonAudio.stopAlarm();
    }
  }

  function stopAlarm() {
    abandonAudio.stopAlarm();
  }

  function toggleMuted() {
    unlock();
    return setMuted(!muted);
  }

  function playClick(kind = 'tap') {
    unlock();
    uiAudio.play(kind);
  }

  let lastAmbMode = 'sub';
  function update(subState, submergeFactor) {
    if (!started || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const modeChanged = lastAmbMode !== ambMode;
    lastAmbMode = ambMode;
    const rpm = Math.abs(subState.propRpm);
    const ramp = (param, val, tc = 0.15) => {
      if (modeChanged) {
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(Math.max(0.0001, val), now + 0.15);
      } else param.setTargetAtTime(val, now, tc);
    };
    if (ambMode === 'surrender') {
      ramp(oceanFilter.frequency, 215, 0.25); ramp(oceanGain.gain, 0.034, 0.25); ramp(engineGain.gain, 0.0001, 0.25);
      return;
    }
    if (ambMode === 'deck') {
      ramp(oceanFilter.frequency, 255, 0.18); ramp(oceanGain.gain, 0.048, 0.18);
      ramp(engineOsc1.frequency, 62, 0.2); ramp(engineOsc2.frequency, 92, 0.2); ramp(engineGain.gain, 0.011, 0.2);
      return;
    }
    if (ambMode === 'sdv') {
      ramp(oceanFilter.frequency, 138, 0.16); ramp(oceanGain.gain, 0.052, 0.16);
      ramp(engineOsc1.frequency, 58, 0.18); ramp(engineOsc2.frequency, 116, 0.18); ramp(engineGain.gain, 0.022, 0.18);
      return;
    }
    const seaHz = 275 * (1 - submergeFactor) + 130 * submergeFactor;
    const seaGain = 0.072 * (1 - submergeFactor) + 0.056 * submergeFactor;
    ramp(oceanFilter.frequency, seaHz, 0.14); ramp(oceanGain.gain, seaGain, 0.14);
    const baseHz = 48 + rpm * 34;
    ramp(engineOsc1.frequency, baseHz, 0.12); ramp(engineOsc2.frequency, baseHz * 2.0, 0.12); ramp(engineGain.gain, 0.014 + rpm * 0.038, 0.12);
  }

  function playTorpedoLaunch() { unlock(); weaponAudio.playLaunch(); }
  function playSupersonicLaunch() { unlock(); weaponAudio.playSupersonicLaunch(); }
  function playTorpedoExplosion(distanceMeters = 120, isShipHit = false) { unlock(); weaponAudio.playExplosion(distanceMeters, isShipHit); }

  function playCutscene(kind) {
    unlock();
    if (kind === 'step') cutsceneAudio.playDeckStep(false);
    else if (kind === 'ladder') cutsceneAudio.playDeckStep(true);
    else if (kind === 'slam') cutsceneAudio.playHatchSlam();
    else if (kind === 'wheel') cutsceneAudio.playWheelLock();
    else if (kind === 'swell') cutsceneAudio.playSwell();
  }

  function setMuffled(on) {
    if (!ctx || !muffleFilter) return;
    muffleFilter.frequency.setTargetAtTime(on ? 540 : 20000, ctx.currentTime, 0.14);
  }

  function dispose() {
    abandonAudio.stopAlarm();
    if (ctx) { ctx.close().catch(() => {}); ctx = null; }
    started = false;
  }

  function playAlertCue(kind, dist) { unlock(); threatAudio.play(kind, dist); }
  function playAbandon(kind, arg) { unlock(); abandonAudio.play(kind, arg); }

  return {
    unlock, update, setAmbienceMode, stopAlarm, playClick, playCutscene, playAlertCue, playAbandon,
    playTorpedoLaunch, playSupersonicLaunch, playTorpedoExplosion, setMuffled,
    getRawContext: getActiveCtx, getMasterBus: getActiveMaster,
    setMuted, setTabSuspended, toggleMuted, isMuted: () => muted, dispose,
  };
}
