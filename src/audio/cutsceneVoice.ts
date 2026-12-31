/**
 * 100% offline naval radio voice & subtitle scheduler for all 6 cutscenes.
 * Uses the shared singleton AudioContext for crisp radio squelch open/close
 * and fallback cadence tones + optional window.speechSynthesis.
 * Zero external MP3/CDN URLs. Calling stopAllCutsceneAudio() halts everything instantly.
 */
export type VoiceSpeaker = 'Captain' | 'Driver' | 'Sonar' | 'Weapons' | 'Enemy';

interface SpeakerCfg { pitch: number; rate: number; badge: string; toneHz: number; label: string; }
const SPEAKERS: Record<VoiceSpeaker, SpeakerCfg> = {
  Captain: { pitch: 0.86, rate: 0.94, badge: '#67e8f9', toneHz: 168, label: 'Captain' },
  Driver: { pitch: 1.04, rate: 1.02, badge: '#fde68a', toneHz: 214, label: 'Driver' },
  Sonar: { pitch: 1.12, rate: 1.06, badge: '#86efac', toneHz: 262, label: 'Sonar' },
  Weapons: { pitch: 0.90, rate: 1.06, badge: '#fdba74', toneHz: 192, label: 'Weapons' },
  Enemy: { pitch: 0.74, rate: 0.88, badge: '#fca5a5', toneHz: 136, label: 'Enemy Ship' },
};

export interface CutsceneVoiceApi {
  speak: (speaker: VoiceSpeaker, text: string, durSec?: number) => void;
  schedule: (delaySec: number, speaker: VoiceSpeaker, text: string, durSec?: number) => void;
  stopAllCutsceneAudio: () => void;
  dispose: () => void;
}

export function createCutsceneVoice(
  parentEl: HTMLElement,
  getCtx: () => AudioContext | null,
  getMaster: () => AudioNode | null,
  isMuted: () => boolean,
): CutsceneVoiceApi {
  const timers = new Set<number>();
  const activeNodes = new Set<{ stop: () => void }>();
  let hideTimer = 0, cachedCtx: AudioContext | null = null, noiseBuf: AudioBuffer | null = null;
  let seqId = 0;

  // Crisp readable subtitle pill (z-[49], zero backdrop-filter, >= 12px text)
  const subEl = document.createElement('div');
  subEl.className = 'pointer-events-none fixed left-1/2 bottom-[max(3.2rem,calc(env(safe-area-inset-bottom)+2.7rem))] -translate-x-1/2 z-[49] hidden max-w-[min(92vw,560px)] px-3.5 py-1.5 rounded-lg bg-[#030d18]/92 border border-cyan-300/40 shadow-2xl text-center';
  const spkEl = document.createElement('span');
  spkEl.className = 'font-display text-xs font-bold mr-1.5';
  const txtEl = document.createElement('span');
  txtEl.className = 'font-telemetry text-xs text-slate-100';
  subEl.append(spkEl, txtEl);
  parentEl.appendChild(subEl);

  function ensureNoise(ctx: AudioContext): AudioBuffer | null {
    if (ctx === cachedCtx && noiseBuf) return noiseBuf;
    try {
      const len = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      cachedCtx = ctx; noiseBuf = buf; return buf;
    } catch { return null; }
  }

  function playSquelch(open: boolean) {
    if (isMuted()) return;
    const ctx = getCtx(), out = getMaster();
    if (!ctx || !out || ctx.state !== 'running') return;
    const buf = ensureNoise(ctx);
    if (!buf) return;
    try {
      const t = ctx.currentTime, dur = open ? 0.085 : 0.11;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = open ? 1850 : 1280; bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(open ? 0.085 : 0.065, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(out);
      const handle = { stop: () => { try { src.stop(); src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } } };
      activeNodes.add(handle);
      src.onended = () => { activeNodes.delete(handle); try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } };
      src.start(t, Math.random() * 0.1, dur + 0.02);

      // Subtle radio PTT click chirp
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(open ? 1120 : 760, t);
      osc.frequency.exponentialRampToValueAtTime(open ? 1440 : 520, t + 0.03);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.032, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc.connect(og); og.connect(out); osc.start(t); osc.stop(t + 0.04);
    } catch { /* ignore */ }
  }

  function playFallbackCadence(toneHz: number, words: number) {
    if (isMuted()) return;
    const ctx = getCtx(), out = getMaster();
    if (!ctx || !out || ctx.state !== 'running') return;
    try {
      const count = Math.min(5, Math.max(2, Math.round(words * 0.5)));
      for (let i = 0; i < count; i++) {
        const t = ctx.currentTime + 0.06 + i * 0.11;
        const osc = ctx.createOscillator(); osc.type = 'triangle';
        osc.frequency.setValueAtTime(toneHz * (0.94 + (i % 3) * 0.06), t);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 2.0;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
        osc.connect(bp); bp.connect(g); g.connect(out);
        const handle = { stop: () => { try { osc.stop(); osc.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } } };
        activeNodes.add(handle);
        osc.onended = () => { activeNodes.delete(handle); try { osc.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } };
        osc.start(t); osc.stop(t + 0.095);
      }
    } catch { /* ignore */ }
  }

  function pickLocalVoice(): SpeechSynthesisVoice | null {
    try {
      const voices = window.speechSynthesis?.getVoices?.() || [];
      return voices.find((v) => v.localService && /^en/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
    } catch { return null; }
  }

  function speak(speaker: VoiceSpeaker, text: string, durSec = 2.4) {
    const cfg = SPEAKERS[speaker] || SPEAKERS.Captain;
    const mySeq = ++seqId;
    spkEl.textContent = `${cfg.label}:`;
    spkEl.style.color = cfg.badge;
    txtEl.textContent = text;
    subEl.classList.remove('hidden');
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (seqId === mySeq) { subEl.classList.add('hidden'); playSquelch(false); }
    }, Math.max(1000, Math.round(durSec * 1000)));

    if (isMuted()) return;
    playSquelch(true);
    let usedSpeech = false;
    try {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
      if (synth && typeof SpeechSynthesisUtterance !== 'undefined') {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.pitch = cfg.pitch; u.rate = cfg.rate; u.volume = 0.85;
        const lv = pickLocalVoice(); if (lv) u.voice = lv;
        u.onerror = () => { if (seqId === mySeq) playFallbackCadence(cfg.toneHz, text.split(' ').length); };
        synth.speak(u);
        usedSpeech = true;
      }
    } catch { usedSpeech = false; }
    if (!usedSpeech) playFallbackCadence(cfg.toneHz, text.split(' ').length);
  }

  function schedule(delaySec: number, speaker: VoiceSpeaker, text: string, durSec = 2.3) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      speak(speaker, text, durSec);
    }, Math.max(0, Math.round(delaySec * 1000)));
    timers.add(id);
  }

  function stopAllCutsceneAudio() {
    seqId++;
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    window.clearTimeout(hideTimer); hideTimer = 0;
    subEl.classList.add('hidden');
    try { window.speechSynthesis?.cancel?.(); } catch { /* ignore */ }
    activeNodes.forEach((h) => h.stop());
    activeNodes.clear();
  }

  function dispose() {
    stopAllCutsceneAudio();
    subEl.remove();
    noiseBuf = null;
    cachedCtx = null;
  }

  return { speak, schedule, stopAllCutsceneAudio, dispose };
}
