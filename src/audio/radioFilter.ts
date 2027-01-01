/**
 * Reusable Web Audio naval radio DSP chain with 4 mood presets.
 * Routes AudioBufferSourceNodes through highpass + lowpass filters,
 * WaveShaper soft-clip overdrive, DynamicsCompressor, subtle hiss bed
 * (active only during transmission), and click-kshh PTT squelch.
 */
export type RadioMood = 'calm' | 'hushed' | 'urgent' | 'breach';

export interface RadioPreset {
  hpHz: number; lpHz: number; drive: number; hissGain: number;
  squelchGain: number; squelchQ: number; outGain: number;
  playbackRate: number; compThreshold: number; compRatio: number;
}

export const RADIO_PRESETS: Record<RadioMood, RadioPreset> = {
  calm:   { hpHz: 420, lpHz: 2800, drive: 0.18, hissGain: 0.012, squelchGain: 0.082, squelchQ: 1.5, outGain: 0.96, playbackRate: 1.00, compThreshold: -20, compRatio: 4.0 },
  hushed: { hpHz: 360, lpHz: 2200, drive: 0.10, hissGain: 0.008, squelchGain: 0.056, squelchQ: 1.3, outGain: 0.82, playbackRate: 0.96, compThreshold: -24, compRatio: 3.5 },
  urgent: { hpHz: 500, lpHz: 2500, drive: 0.35, hissGain: 0.022, squelchGain: 0.110, squelchQ: 2.1, outGain: 1.04, playbackRate: 1.04, compThreshold: -18, compRatio: 6.0 },
  breach: { hpHz: 550, lpHz: 2300, drive: 0.52, hissGain: 0.028, squelchGain: 0.125, squelchQ: 2.4, outGain: 1.08, playbackRate: 1.06, compThreshold: -16, compRatio: 8.0 },
};

const CURVE_SAMPLES = 256;
const driveCurveCache = new Map<number, Float32Array<ArrayBuffer>>();

function getDriveCurve(drive: number): Float32Array<ArrayBuffer> {
  const key = Math.round(drive * 100);
  let curve = driveCurveCache.get(key);
  if (curve) return curve;
  curve = new Float32Array(new ArrayBuffer(CURVE_SAMPLES * 4));
  const k = 1 + drive * 18, norm = Math.tanh(k);
  for (let i = 0; i < CURVE_SAMPLES; i++) {
    const x = (i * 2) / (CURVE_SAMPLES - 1) - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  driveCurveCache.set(key, curve);
  return curve;
}

export interface RadioFilterApi {
  getInput: (ctx: AudioContext, out: AudioNode, mood: RadioMood) => AudioNode | null;
  playSquelch: (ctx: AudioContext, out: AudioNode, open: boolean, mood: RadioMood) => void;
  startHiss: (ctx: AudioContext, out: AudioNode, mood: RadioMood) => void;
  stopHiss: () => void;
  playVoiceBuffer: (ctx: AudioContext, out: AudioNode, buffer: AudioBuffer, mood: RadioMood, onEnded?: () => void) => boolean;
  stopAll: () => void;
  dispose: () => void;
}

export function createRadioFilter(): RadioFilterApi {
  let cachedCtx: AudioContext | null = null, cachedOut: AudioNode | null = null;
  let hp: BiquadFilterNode | null = null, lp: BiquadFilterNode | null = null;
  let shaper: WaveShaperNode | null = null, comp: DynamicsCompressorNode | null = null;
  let outGain: GainNode | null = null, noiseBuf: AudioBuffer | null = null;
  let hissSrc: AudioBufferSourceNode | null = null, hissFilter: BiquadFilterNode | null = null;
  let hissGain: GainNode | null = null;
  const activeSources = new Set<AudioScheduledSourceNode>();

  function safeDisconnect(...nodes: Array<AudioNode | null>) {
    for (const n of nodes) { if (n) try { n.disconnect(); } catch { /* noop */ } }
  }

  function stopHiss() {
    if (hissSrc) { try { hissSrc.stop(); } catch { /* noop */ } }
    safeDisconnect(hissSrc, hissFilter, hissGain);
    hissSrc = null; hissFilter = null; hissGain = null;
  }

  function stopAll() {
    stopHiss();
    activeSources.forEach((s) => { try { s.stop(); s.disconnect(); } catch { /* noop */ } });
    activeSources.clear();
  }

  function teardownGraph() {
    stopAll();
    safeDisconnect(hp, lp, shaper, comp, outGain);
    hp = null; lp = null; shaper = null; comp = null; outGain = null;
    noiseBuf = null; cachedCtx = null; cachedOut = null;
  }

  function ensureChain(ctx: AudioContext, out: AudioNode): boolean {
    if (ctx === cachedCtx && hp && lp && shaper && comp && outGain) {
      if (cachedOut !== out) {
        try { outGain.disconnect(); outGain.connect(out); cachedOut = out; } catch { return false; }
      }
      return true;
    }
    teardownGraph();
    try {
      hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.72;
      lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.85;
      shaper = ctx.createWaveShaper(); shaper.oversample = 'none';
      comp = ctx.createDynamicsCompressor();
      comp.knee.value = 12; comp.attack.value = 0.004; comp.release.value = 0.09;
      outGain = ctx.createGain();
      hp.connect(lp); lp.connect(shaper); shaper.connect(comp);
      comp.connect(outGain); outGain.connect(out);
      cachedCtx = ctx; cachedOut = out;
      return true;
    } catch { teardownGraph(); return false; }
  }

  function ensureNoise(ctx: AudioContext): AudioBuffer | null {
    if (ctx === cachedCtx && noiseBuf) return noiseBuf;
    try {
      const len = Math.floor(ctx.sampleRate * 0.6);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      noiseBuf = buf;
      return buf;
    } catch { return null; }
  }

  function getInput(ctx: AudioContext, out: AudioNode, mood: RadioMood): AudioNode | null {
    if (!ensureChain(ctx, out) || !hp || !lp || !shaper || !comp || !outGain) return null;
    const p = RADIO_PRESETS[mood] || RADIO_PRESETS.calm, now = ctx.currentTime;
    hp.frequency.setTargetAtTime(p.hpHz, now, 0.015);
    lp.frequency.setTargetAtTime(p.lpHz, now, 0.015);
    shaper.curve = getDriveCurve(p.drive);
    comp.threshold.setTargetAtTime(p.compThreshold, now, 0.015);
    comp.ratio.setTargetAtTime(p.compRatio, now, 0.015);
    outGain.gain.setTargetAtTime(p.outGain, now, 0.015);
    return hp;
  }

  function startHiss(ctx: AudioContext, out: AudioNode, mood: RadioMood) {
    stopHiss();
    const buf = ensureNoise(ctx);
    if (!buf || ctx.state !== 'running') return;
    const p = RADIO_PRESETS[mood] || RADIO_PRESETS.calm;
    try {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = (p.hpHz + p.lpHz) * 0.5; bp.Q.value = 1.1;
      const g = ctx.createGain(), t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(p.hissGain, t + 0.03);
      src.connect(bp); bp.connect(g); g.connect(out); src.start(t, Math.random() * 0.3);
      hissSrc = src; hissFilter = bp; hissGain = g;
    } catch { stopHiss(); }
  }

  function playSquelch(ctx: AudioContext, out: AudioNode, open: boolean, mood: RadioMood) {
    const buf = ensureNoise(ctx);
    if (!buf || ctx.state !== 'running') return;
    const p = RADIO_PRESETS[mood] || RADIO_PRESETS.calm;
    try {
      const t = ctx.currentTime, dur = open ? 0.075 : 0.1;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = open ? 1850 : 1260; bp.Q.value = p.squelchQ;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(open ? p.squelchGain : p.squelchGain * 0.78, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(out);
      activeSources.add(src);
      src.onended = () => { activeSources.delete(src); safeDisconnect(src, bp, g); };
      src.start(t, Math.random() * 0.3, dur + 0.02);

      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(open ? 1120 : 760, t);
      osc.frequency.exponentialRampToValueAtTime(open ? 1480 : 500, t + 0.028);
      const og = ctx.createGain();
      og.gain.setValueAtTime(mood === 'hushed' ? 0.022 : 0.036, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.034);
      osc.connect(og); og.connect(out);
      activeSources.add(osc);
      osc.onended = () => { activeSources.delete(osc); safeDisconnect(osc, og); };
      osc.start(t); osc.stop(t + 0.04);
    } catch { /* noop */ }
  }

  function playVoiceBuffer(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer, mood: RadioMood, onEnded?: () => void): boolean {
    const input = getInput(ctx, out, mood);
    if (!input || ctx.state !== 'running') return false;
    const p = RADIO_PRESETS[mood] || RADIO_PRESETS.calm;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer; src.playbackRate.value = p.playbackRate;
      src.connect(input); activeSources.add(src); startHiss(ctx, out, mood);
      src.onended = () => { activeSources.delete(src); safeDisconnect(src); if (onEnded) onEnded(); };
      src.start(ctx.currentTime + 0.045);
      return true;
    } catch { stopHiss(); return false; }
  }

  return { getInput, playSquelch, startHiss, stopHiss, playVoiceBuffer, stopAll, dispose: teardownGraph };
}
