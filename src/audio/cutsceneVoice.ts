/**
 * 100% offline naval radio squelch & subtitle scheduler for all 6 cutscenes.
 * Uses the shared singleton AudioContext for crisp radio squelch open/close
 * and subtle cadence tones — zero robotic speechSynthesis, zero external URLs.
 * Exposes registerVoClips() so Pass C can drop in local public/audio/vo/*.mp3 clips.
 */
export type VoiceSpeaker = 'Captain' | 'Driver' | 'Sonar' | 'Weapons' | 'Enemy';

interface SpeakerCfg { badge: string; toneHz: number; label: string; }
const SPEAKERS: Record<VoiceSpeaker, SpeakerCfg> = {
  Captain: { badge: '#67e8f9', toneHz: 168, label: 'Captain' },
  Driver: { badge: '#fde68a', toneHz: 214, label: 'Driver' },
  Sonar: { badge: '#86efac', toneHz: 262, label: 'Sonar' },
  Weapons: { badge: '#fdba74', toneHz: 192, label: 'Weapons' },
  Enemy: { badge: '#fca5a5', toneHz: 136, label: 'Enemy Ship' },
};

export interface CutsceneVoiceApi {
  speak: (speaker: VoiceSpeaker, text: string, durSec?: number, clipKey?: string) => void;
  schedule: (delaySec: number, speaker: VoiceSpeaker, text: string, durSec?: number, clipKey?: string) => void;
  registerVoClips: (map: Record<string, string>) => void;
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
  const voClips = new Map<string, string>();
  let activeVoEl: HTMLAudioElement | null = null;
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
      const t = ctx.currentTime, dur = open ? 0.08 : 0.105;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = open ? 1850 : 1280; bp.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(open ? 0.09 : 0.068, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(out);
      const handle = { stop: () => { try { src.stop(); src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } } };
      activeNodes.add(handle);
      src.onended = () => { activeNodes.delete(handle); try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } };
      src.start(t, Math.random() * 0.1, dur + 0.02);

      // Crisp PTT radio click chirp
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(open ? 1120 : 760, t);
      osc.frequency.exponentialRampToValueAtTime(open ? 1440 : 520, t + 0.03);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.034, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc.connect(og); og.connect(out); osc.start(t); osc.stop(t + 0.04);
    } catch { /* ignore */ }
  }

  function playCadencePips(toneHz: number, words: number) {
    if (isMuted()) return;
    const ctx = getCtx(), out = getMaster();
    if (!ctx || !out || ctx.state !== 'running') return;
    try {
      const count = Math.min(4, Math.max(2, Math.round(words * 0.4)));
      for (let i = 0; i < count; i++) {
        const t = ctx.currentTime + 0.055 + i * 0.095;
        const osc = ctx.createOscillator(); osc.type = 'triangle';
        osc.frequency.setValueAtTime(toneHz * (0.95 + (i % 3) * 0.055), t);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 2.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.028, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
        osc.connect(bp); bp.connect(g); g.connect(out);
        const handle = { stop: () => { try { osc.stop(); osc.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } } };
        activeNodes.add(handle);
        osc.onended = () => { activeNodes.delete(handle); try { osc.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* done */ } };
        osc.start(t); osc.stop(t + 0.075);
      }
    } catch { /* ignore */ }
  }

  function stopLocalClip() {
    if (!activeVoEl) return;
    try { activeVoEl.pause(); activeVoEl.src = ''; } catch { /* ignore */ }
    activeVoEl = null;
  }

  function tryPlayLocalClip(key?: string): boolean {
    if (!key) return false;
    const url = voClips.get(key);
    if (!url || !url.startsWith('./audio/vo/')) return false;
    try {
      stopLocalClip();
      const el = new Audio(url);
      el.volume = 0.88;
      activeVoEl = el;
      el.play().catch(() => { if (activeVoEl === el) activeVoEl = null; });
      return true;
    } catch { return false; }
  }

  function registerVoClips(map: Record<string, string>) {
    for (const [k, v] of Object.entries(map)) {
      if (typeof v === 'string' && v.startsWith('./audio/vo/')) voClips.set(k, v);
    }
  }

  function speak(speaker: VoiceSpeaker, text: string, durSec = 2.4, clipKey?: string) {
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
    if (!tryPlayLocalClip(clipKey)) {
      playCadencePips(cfg.toneHz, text.split(' ').length);
    }
  }

  function schedule(delaySec: number, speaker: VoiceSpeaker, text: string, durSec = 2.3, clipKey?: string) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      speak(speaker, text, durSec, clipKey);
    }, Math.max(0, Math.round(delaySec * 1000)));
    timers.add(id);
  }

  function stopAllCutsceneAudio() {
    seqId++;
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    window.clearTimeout(hideTimer); hideTimer = 0;
    subEl.classList.add('hidden');
    stopLocalClip();
    activeNodes.forEach((h) => h.stop());
    activeNodes.clear();
  }

  function dispose() {
    stopAllCutsceneAudio();
    voClips.clear();
    subEl.remove();
    noiseBuf = null;
    cachedCtx = null;
  }

  return { speak, schedule, registerVoClips, stopAllCutsceneAudio, dispose };
}
