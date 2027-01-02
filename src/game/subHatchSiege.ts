/**
 * Top Hatch Integrity Siege (15-18s prep window), Escape Bay Gun Room rifle grab,
 * Auto-Emergency Ballast Blow on breach, and [E] PATCH HATCH (3.0s -> 60% HP).
 * Uses the shared singleton AudioContext — zero new AudioContexts created.
 */
export type SiegePhase = 'IDLE' | 'HATCH_SIEGE' | 'INTERIOR_RAID' | 'PATCH_REQUIRED';

export interface HatchSiegeState {
  phase: SiegePhase; hatchHp: number; hatchBroken: boolean; siegeTimeLeft: number;
  c4Armed: boolean; hasRifle: boolean; patchProgress01: number; backupGrab01: number; ballastBlown: boolean;
}
export interface HatchSiegeCallbacks {
  getAudioCtx: () => AudioContext | null;
  getAudioOut: () => AudioNode | null;
  onHatchBreach: (ballastBlown: boolean) => void;
  onRifleEquipped: (fromBackup: boolean) => void;
  onHatchPatched: () => void;
  onAlert?: (text: string, dur?: number) => void;
  onCameraShake?: (amt: number) => void;
}
export const HATCH_POS = { x: 0, z: -1.4 } as const;
export const ARMORY_RACK_POS = { x: -2.14, y: 1.38, z: 16.95 } as const;
export const PATCH_DURATION_SEC = 3.0;
export const PATCHED_HATCH_HP = 60;
export const BACKUP_GRAB_SEC = 1.2;
const SIEGE_TOTAL_SEC = 16.0, C4_START_SEC = 14.0;

function playTone(ctx: AudioContext | null, out: AudioNode | null, freq: number, dur: number, vol: number, type: OscillatorType = 'triangle', endFreq?: number) {
  if (!ctx || !out) return;
  try {
    const t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + dur + 0.02);
  } catch { /* ignore */ }
}
function playFilteredBang(ctx: AudioContext | null, out: AudioNode | null, hz: number, dur: number, vol: number) {
  if (!ctx || !out) return;
  try {
    const len = Math.max(256, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / len) * 6.5);
    const src = ctx.createBufferSource(), filt = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; filt.type = 'bandpass'; filt.frequency.value = hz; filt.Q.value = 2.0; g.gain.value = vol;
    src.connect(filt); filt.connect(g); g.connect(out); src.start();
  } catch { /* ignore */ }
}

export function createSubHatchSiege(cb: HatchSiegeCallbacks) {
  let phase: SiegePhase = 'IDLE', hatchHp = 100, siegeElapsed = 0, hasRifle = false;
  let patchProgress = 0, backupProgress = 0, bangTimer = 0.55, gunTimer = 0.35, beepTimer = 0.65, weldTimer = 0.25, ballastBlown = false, breachVoiceLatched = false;
  const state: HatchSiegeState = { phase: 'IDLE', hatchHp: 100, hatchBroken: false, siegeTimeLeft: SIEGE_TOTAL_SEC, c4Armed: false, hasRifle: false, patchProgress01: 0, backupGrab01: 0, ballastBlown: false };

  function syncOut(): HatchSiegeState {
    state.phase = phase; state.hatchHp = Math.max(0, Math.round(hatchHp));
    state.hatchBroken = phase === 'INTERIOR_RAID' || phase === 'PATCH_REQUIRED';
    state.siegeTimeLeft = phase === 'HATCH_SIEGE' ? Math.max(0, SIEGE_TOTAL_SEC - siegeElapsed) : 0;
    state.c4Armed = phase === 'INTERIOR_RAID' && state.hatchHp <= 0;
    state.hasRifle = hasRifle; state.patchProgress01 = Math.min(1, patchProgress / PATCH_DURATION_SEC);
    state.backupGrab01 = Math.min(1, backupProgress / BACKUP_GRAB_SEC); state.ballastBlown = ballastBlown;
    return state;
  }
  function startSiege(): boolean {
    if (phase !== 'IDLE') return false;
    phase = 'HATCH_SIEGE'; hatchHp = 100; siegeElapsed = 0; hasRifle = false; patchProgress = 0; backupProgress = 0;
    bangTimer = 0.45; gunTimer = 0.8; beepTimer = 0.65; ballastBlown = false; breachVoiceLatched = false;
    cb.onAlert?.('Enemies on top! Grab your rifle from the Gun Room — top door will break!', 3.5);
    cb.onCameraShake?.(0.32); playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 210, 0.24, 0.42);
    syncOut(); return true;
  }
  function triggerBreach(subDepth: number, isRemote = false) {
    if (phase === 'INTERIOR_RAID' || phase === 'PATCH_REQUIRED') return;
    phase = 'INTERIOR_RAID'; hatchHp = 0; siegeElapsed = SIEGE_TOTAL_SEC; ballastBlown = subDepth > 1.2;
    cb.onCameraShake?.(1.0); playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 145, 0.65, 0.72);
    playTone(cb.getAudioCtx(), cb.getAudioOut(), 92, 0.42, 0.36, 'sawtooth', 32);
    const playOnce = !breachVoiceLatched; breachVoiceLatched = true;
    if (ballastBlown) { playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 480, 0.9, 0.35); if (playOnce) cb.onAlert?.('Top door broken! Rising to surface automatically!', 3.5); }
    else if (!isRemote && playOnce) cb.onAlert?.('Top door broken! Enemies dropping into Control Room!', 3.5);
    cb.onHatchBreach(ballastBlown); syncOut();
  }
  function grabRifle(fromBackup = false): boolean {
    if (hasRifle || (phase !== 'HATCH_SIEGE' && phase !== 'INTERIOR_RAID')) return false;
    hasRifle = true; backupProgress = 0;
    playTone(cb.getAudioCtx(), cb.getAudioOut(), 540, 0.08, 0.14, 'square', 920);
    cb.onRifleEquipped(fromBackup); syncOut(); return true;
  }
  const isNearArmoryRack = (px: number, pz: number) => (phase === 'HATCH_SIEGE' || phase === 'INTERIOR_RAID') && !hasRifle && Math.hypot(px - ARMORY_RACK_POS.x, pz - ARMORY_RACK_POS.z) <= 2.45;
  const isNearBackupGrab = (px: number, pz: number) => phase === 'INTERIOR_RAID' && !hasRifle && Math.hypot(px - HATCH_POS.x, pz - HATCH_POS.z) <= 3.1;
  const isNearPatchHatch = (px: number, pz: number) => phase === 'PATCH_REQUIRED' && Math.hypot(px - HATCH_POS.x, pz - HATCH_POS.z) <= 2.55;
  function onBoardersCleared() {
    if (phase !== 'INTERIOR_RAID') return;
    phase = 'PATCH_REQUIRED'; patchProgress = 0;
    cb.onAlert?.('Submarine safe! Fix the top door in Control Room before diving!', 3.5); syncOut();
  }
  function update(dt: number, subDepth: number, holdInteract: boolean, px: number, pz: number, isHost = true): HatchSiegeState {
    if (phase === 'HATCH_SIEGE') {
      siegeElapsed += dt;
      hatchHp = Math.max(0, 100 * (1 - siegeElapsed / SIEGE_TOTAL_SEC));
      bangTimer -= dt;
      if (bangTimer <= 0) { bangTimer = 0.85 + Math.random() * 0.75; playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 190 + Math.random() * 90, 0.22, 0.34); cb.onCameraShake?.(0.18); }
      gunTimer -= dt;
      if (gunTimer <= 0) { gunTimer = 0.28 + Math.random() * 0.55; playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 380 + Math.random() * 140, 0.08, 0.16); }
      if (siegeElapsed >= C4_START_SEC) {
        beepTimer -= dt; const left = Math.max(0.05, SIEGE_TOTAL_SEC - siegeElapsed);
        if (beepTimer <= 0) { beepTimer = Math.max(0.14, left * 0.22); playTone(cb.getAudioCtx(), cb.getAudioOut(), left < 0.7 ? 2450 : 1850, 0.075, 0.16, 'sine'); }
      }
      if (isHost && siegeElapsed >= SIEGE_TOTAL_SEC) triggerBreach(subDepth);
    } else if (phase === 'INTERIOR_RAID' && !hasRifle) {
      if (holdInteract && isNearBackupGrab(px, pz)) { backupProgress += dt; if (backupProgress >= BACKUP_GRAB_SEC) grabRifle(true); }
      else backupProgress = Math.max(0, backupProgress - dt * 1.6);
    } else if (phase === 'PATCH_REQUIRED') {
      if (holdInteract && isNearPatchHatch(px, pz)) {
        patchProgress += dt; weldTimer -= dt;
        if (weldTimer <= 0) { weldTimer = 0.28; playFilteredBang(cb.getAudioCtx(), cb.getAudioOut(), 1650 + Math.random() * 600, 0.07, 0.14); playTone(cb.getAudioCtx(), cb.getAudioOut(), 440 + Math.random() * 180, 0.06, 0.06, 'sawtooth'); }
        if (patchProgress >= PATCH_DURATION_SEC) {
          phase = 'IDLE'; hatchHp = PATCHED_HATCH_HP; patchProgress = 0; hasRifle = false; ballastBlown = false;
          playTone(cb.getAudioCtx(), cb.getAudioOut(), 320, 0.16, 0.20, 'triangle', 640); cb.onHatchPatched();
        }
      } else patchProgress = Math.max(0, patchProgress - dt * 0.7);
    }
    return syncOut();
  }
  function applyRemoteHatchHp(hp: number, nextPhase: SiegePhase) {
    hatchHp = hp;
    if (nextPhase !== phase) {
      if (nextPhase === 'INTERIOR_RAID') triggerBreach(0, true);
      else if (nextPhase === 'PATCH_REQUIRED') onBoardersCleared();
      else if (nextPhase === 'IDLE') { phase = 'IDLE'; hasRifle = false; patchProgress = 0; }
      else if (nextPhase === 'HATCH_SIEGE') startSiege();
    }
    syncOut();
  }
  function reset() { phase = 'IDLE'; hatchHp = 100; siegeElapsed = 0; hasRifle = false; patchProgress = 0; backupProgress = 0; ballastBlown = false; breachVoiceLatched = false; syncOut(); }
  return {
    startSiege, triggerBreach, grabRifle, onBoardersCleared, applyRemoteHatchHp, update, reset,
    isNearArmoryRack, isNearBackupGrab, isNearPatchHatch,
    getState: () => state, isHatchBroken: () => phase === 'INTERIOR_RAID' || phase === 'PATCH_REQUIRED', isActive: () => phase !== 'IDLE',
  };
}
