/**
 * 100% offline naval radio voice & subtitle scheduler for all cutscenes.
 * Lazily fetches & decodes local public/audio/vo/*.mp3 clips via the shared
 * singleton AudioContext and routes them through the live radio DSP filter
 * (src/audio/radioFilter.ts) with 4 mood presets: calm, hushed, urgent, breach.
 */
import { createRadioFilter, RADIO_PRESETS, type RadioMood } from './radioFilter.ts';
import { VO_MANIFEST, getVoicePriority, resolveVoClip, toVoiceSpeaker, type VoiceSpeaker } from './voPhraseMap.ts';
import { isSpeakerKia } from '../game/crewCasualties.ts';

export type { VoiceSpeaker };
export { VO_MANIFEST, toVoiceSpeaker };

const SPEAKERS: Record<VoiceSpeaker, { badge: string; label: string }> = {
  Captain: { badge: '#67e8f9', label: 'Captain' },
  Driver: { badge: '#fde68a', label: 'Driver' },
  Sonar: { badge: '#86efac', label: 'Sonar' },
  Weapons: { badge: '#fdba74', label: 'Weapons' },
  Enemy: { badge: '#fca5a5', label: 'Enemy Ship' },
};

const QUEUE_GAP_MS = 1800;
const DEDUPE_MS = 5000;
const MAX_QUEUE = 3;

interface QueuedLine {
  speaker: VoiceSpeaker; text: string; durSec: number; clipKey?: string; mood?: RadioMood; showSub: boolean; prio: number;
}

export interface CutsceneVoiceApi {
  speak: (speaker: VoiceSpeaker, text: string, durSec?: number, clipKey?: string, mood?: RadioMood, showSubtitle?: boolean) => void;
  speakQueued: (speaker: VoiceSpeaker | string, text: string, durSec?: number, clipKey?: string, mood?: RadioMood, showSubtitle?: boolean) => void;
  schedule: (delaySec: number, speaker: VoiceSpeaker, text: string, durSec?: number, clipKey?: string, mood?: RadioMood) => void;
  registerVoClips: (map: Record<string, string>) => void;
  preloadAll: () => void;
  stopAllCutsceneAudio: () => void;
  dispose: () => void;
}

export function createCutsceneVoice(
  parentEl: HTMLElement,
  getCtx: () => AudioContext | null,
  getMaster: () => AudioNode | null,
  isMuted: () => boolean,
): CutsceneVoiceApi {
  const radio = createRadioFilter();
  const timers = new Set<number>();
  const voUrls = new Map<string, string>();
  const bufferCache = new Map<string, AudioBuffer>();
  const pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  const missingUrls = new Set<string>();
  const queue: QueuedLine[] = [];
  const lastPlayedAt = new Map<string, number>();
  let hideTimer = 0, preloadTimer = 0, queueTimer = 0, seqId = 0, busyUntil = 0, currentPrio = 0;
  let disposed = false, preloadStarted = false;

  for (const [k, v] of Object.entries(VO_MANIFEST)) voUrls.set(k, `./audio/vo/${v.file}`);

  const subEl = document.createElement('div');
  subEl.className = 'pointer-events-none fixed left-1/2 bottom-[max(3.2rem,calc(env(safe-area-inset-bottom)+2.7rem))] -translate-x-1/2 z-[49] hidden max-w-[min(92vw,560px)] px-3.5 py-1.5 rounded-lg bg-[#030d18]/92 border border-cyan-300/40 shadow-2xl text-center';
  const spkEl = document.createElement('span');
  spkEl.className = 'font-display text-xs font-bold mr-1.5';
  const txtEl = document.createElement('span');
  txtEl.className = 'font-telemetry text-xs text-slate-100';
  subEl.append(spkEl, txtEl);
  parentEl.appendChild(subEl);

  function loadBuffer(key: string): Promise<AudioBuffer | null> {
    const url = voUrls.get(key);
    if (!url || !url.startsWith('./audio/vo/') || missingUrls.has(url)) return Promise.resolve(null);
    const cached = bufferCache.get(url);
    if (cached) return Promise.resolve(cached);
    const inflight = pendingLoads.get(url);
    if (inflight) return inflight;
    const ctx = getCtx();
    if (!ctx) return Promise.resolve(null);
    const task = fetch(url)
      .then((res) => { if (!res.ok) throw new Error('missing'); return res.arrayBuffer(); })
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => { if (!disposed) bufferCache.set(url, buf); return buf; })
      .catch(() => { missingUrls.add(url); return null; })
      .finally(() => { pendingLoads.delete(url); });
    pendingLoads.set(url, task);
    return task;
  }

  function preloadAll() {
    if (preloadStarted || disposed || !getCtx()) return;
    preloadStarted = true;
    const keys = Array.from(voUrls.keys());
    let idx = 0;
    const step = () => {
      if (disposed || idx >= keys.length) return;
      void loadBuffer(keys[idx++]).finally(() => {
        if (!disposed && idx < keys.length) preloadTimer = window.setTimeout(step, 180);
      });
    };
    step();
  }

  const onGesture = () => {
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    preloadTimer = window.setTimeout(preloadAll, 450);
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });

  function pumpQueue() {
    window.clearTimeout(queueTimer); queueTimer = 0;
    if (disposed || queue.length === 0) return;
    const wait = busyUntil - Date.now();
    if (wait > 40) { queueTimer = window.setTimeout(pumpQueue, wait); return; }
    queue.sort((a, b) => b.prio - a.prio);
    const next = queue.shift()!;
    playNow(next.speaker, next.text, next.durSec, next.clipKey, next.mood, next.showSub);
  }

  function hideSubtitle(mySeq: number, mood: RadioMood, showSub: boolean) {
    if (seqId !== mySeq) return;
    currentPrio = 0; radio.stopHiss();
    if (showSub) subEl.classList.add('hidden');
    if (!isMuted()) {
      const ctx = getCtx(), out = getMaster();
      if (ctx && out) radio.playSquelch(ctx, out, false, mood);
    }
    if (queue.length > 0 && !queueTimer) queueTimer = window.setTimeout(pumpQueue, Math.max(200, busyUntil - Date.now()));
  }

  function playNow(speaker: VoiceSpeaker, text: string, durSec = 2.4, clipKey?: string, explicitMood?: RadioMood, showSub = true) {
    const cfg = SPEAKERS[speaker] || SPEAKERS.Captain;
    const resolved = resolveVoClip(text, clipKey, explicitMood);
    const key = resolved.key, mood = resolved.mood;
    const mySeq = ++seqId;
    currentPrio = getVoicePriority(mood);
    radio.stopAll();
    const fallbackMs = Math.max(1000, Math.round(durSec * 1000));
    busyUntil = Date.now() + Math.max(QUEUE_GAP_MS, Math.min(fallbackMs, 2600));
    if (showSub) {
      spkEl.textContent = `${cfg.label}:`; spkEl.style.color = cfg.badge;
      txtEl.textContent = text; subEl.classList.remove('hidden');
    } else subEl.classList.add('hidden');
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood, showSub), fallbackMs);

    if (isMuted()) return;
    const ctx = getCtx(), out = getMaster();
    if (!ctx || !out || ctx.state !== 'running') return;
    radio.playSquelch(ctx, out, true, mood);
    if (!key) return;
    const url = voUrls.get(key);
    const cached = url ? bufferCache.get(url) : undefined;
    const playBuf = (buf: AudioBuffer | null) => {
      if (disposed || seqId !== mySeq || isMuted() || !buf) return;
      const c = getCtx(), o = getMaster();
      if (!c || !o || c.state !== 'running') return;
      radio.stopAll();
      const played = radio.playVoiceBuffer(c, o, buf, mood, () => {
        if (seqId !== mySeq) return;
        radio.stopHiss(); window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood, showSub), 160);
      });
      if (played) {
        window.clearTimeout(hideTimer);
        const rate = RADIO_PRESETS[mood].playbackRate;
        const clipMs = Math.round((buf.duration / rate) * 1000);
        busyUntil = Date.now() + Math.max(QUEUE_GAP_MS, clipMs + 350);
        hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood, showSub), Math.max(showSub ? fallbackMs : 600, clipMs + 350));
      }
    };
    if (cached) playBuf(cached); else void loadBuffer(key).then(playBuf);
  }

  function speak(speaker: VoiceSpeaker, text: string, durSec = 2.4, clipKey?: string, explicitMood?: RadioMood, showSubtitle = true) {
    queue.length = 0; window.clearTimeout(queueTimer); queueTimer = 0;
    playNow(speaker, text, durSec, clipKey, explicitMood, showSubtitle);
  }

  function speakQueued(rawSpeaker: VoiceSpeaker | string, text: string, durSec = 2.2, clipKey?: string, explicitMood?: RadioMood, showSubtitle = false) {
    if (disposed || !text || isSpeakerKia(String(rawSpeaker))) return;
    const speaker = toVoiceSpeaker(rawSpeaker);
    const resolved = resolveVoClip(text, clipKey, explicitMood);
    const prio = getVoicePriority(resolved.mood);
    const sig = resolved.key || text.toLowerCase().slice(0, 42);
    const now = Date.now();
    const prev = lastPlayedAt.get(sig) || 0;
    if (now - prev < DEDUPE_MS) return;
    lastPlayedAt.set(sig, now);
    if (lastPlayedAt.size > 40) {
      for (const [k, t] of lastPlayedAt) if (now - t > 15000) lastPlayedAt.delete(k);
    }
    if ((now >= busyUntil && queue.length === 0) || prio > currentPrio) {
      playNow(speaker, text, durSec, resolved.key, resolved.mood, showSubtitle);
      return;
    }
    if (!resolved.key && prio <= 1) return; // Never queue routine unvoiced status chatter
    if (queue.length >= MAX_QUEUE) queue.shift();
    queue.push({ speaker, text, durSec, clipKey: resolved.key, mood: resolved.mood, showSub: showSubtitle, prio });
    if (!queueTimer) queueTimer = window.setTimeout(pumpQueue, Math.max(120, busyUntil - now));
  }

  function schedule(delaySec: number, speaker: VoiceSpeaker, text: string, durSec = 2.3, clipKey?: string, mood?: RadioMood) {
    const id = window.setTimeout(() => { timers.delete(id); speak(speaker, text, durSec, clipKey, mood, true); }, Math.max(0, Math.round(delaySec * 1000)));
    timers.add(id);
  }

  function registerVoClips(map: Record<string, string>) {
    for (const [k, v] of Object.entries(map)) {
      if (typeof v === 'string' && v.startsWith('./audio/vo/')) voUrls.set(k, v);
    }
  }

  function stopAllCutsceneAudio() {
    seqId++; busyUntil = 0; queue.length = 0;
    window.clearTimeout(queueTimer); queueTimer = 0;
    timers.forEach((id) => window.clearTimeout(id)); timers.clear();
    window.clearTimeout(hideTimer); hideTimer = 0;
    subEl.classList.add('hidden');
    radio.stopAll();
  }

  function dispose() {
    disposed = true;
    window.clearTimeout(preloadTimer); preloadTimer = 0;
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    stopAllCutsceneAudio(); radio.dispose();
    voUrls.clear(); bufferCache.clear(); pendingLoads.clear(); missingUrls.clear(); lastPlayedAt.clear();
    subEl.remove();
  }

  return { speak, speakQueued, schedule, registerVoClips, preloadAll, stopAllCutsceneAudio, dispose };
}
