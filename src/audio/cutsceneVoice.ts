/**
 * 100% offline naval radio voice & subtitle scheduler for all cutscenes.
 * Lazily fetches & decodes local public/audio/vo/*.mp3 clips via the shared
 * singleton AudioContext and routes them through the live radio DSP filter
 * (src/audio/radioFilter.ts) with 4 mood presets: calm, hushed, urgent, breach.
 */
import { createRadioFilter, RADIO_PRESETS, type RadioMood } from './radioFilter.ts';

export type VoiceSpeaker = 'Captain' | 'Driver' | 'Sonar' | 'Weapons' | 'Enemy';

const SPEAKERS: Record<VoiceSpeaker, { badge: string; label: string }> = {
  Captain: { badge: '#67e8f9', label: 'Captain' },
  Driver: { badge: '#fde68a', label: 'Driver' },
  Sonar: { badge: '#86efac', label: 'Sonar' },
  Weapons: { badge: '#fdba74', label: 'Weapons' },
  Enemy: { badge: '#fca5a5', label: 'Enemy Ship' },
};

export const VO_MANIFEST: Record<string, { file: string; mood: RadioMood }> = {
  cap_board_sub: { file: 'cap_board_sub.mp3', mood: 'calm' },
  drv_inside_clear: { file: 'drv_inside_clear.mp3', mood: 'calm' },
  snr_dive_ready: { file: 'snr_dive_ready.mp3', mood: 'calm' },
  cap_hatch_sealed: { file: 'cap_hatch_sealed.mp3', mood: 'calm' },
  snr_missile_coming: { file: 'snr_missile_coming.mp3', mood: 'urgent' },
  snr_boat_inbound: { file: 'snr_boat_inbound.mp3', mood: 'urgent' },
  snr_boat_search: { file: 'snr_boat_search.mp3', mood: 'hushed' },
  cap_top_door_siege: { file: 'cap_top_door_siege.mp3', mood: 'urgent' },
  cap_door_breached: { file: 'cap_door_breached.mp3', mood: 'breach' },
  cap_enemies_beaten: { file: 'cap_enemies_beaten.mp3', mood: 'calm' },
  med_crew_down: { file: 'med_crew_down.mp3', mood: 'urgent' },
  med_revived: { file: 'med_revived.mp3', mood: 'calm' },
  snr_hull_failing: { file: 'snr_hull_failing.mp3', mood: 'breach' },
  cap_drop_raft: { file: 'cap_drop_raft.mp3', mood: 'urgent' },
  enm_white_flag: { file: 'enm_white_flag.mp3', mood: 'calm' },
  wpn_grab_rifles: { file: 'wpn_grab_rifles.mp3', mood: 'urgent' },
  drv_pods_sealed: { file: 'drv_pods_sealed.mp3', mood: 'urgent' },
  cap_hatch_open: { file: 'cap_hatch_open.mp3', mood: 'urgent' },
  drv_going_up: { file: 'drv_going_up.mp3', mood: 'hushed' },
  cap_breaching: { file: 'cap_breaching.mp3', mood: 'breach' },
  wpn_enemy_wheel: { file: 'wpn_enemy_wheel.mp3', mood: 'breach' },
  drv_bridge_ours: { file: 'drv_bridge_ours.mp3', mood: 'calm' },
};

// Maps existing cutscene subtitle strings to VO clip keys without modifying cutscene modules.
const PHRASE_KEYS: ReadonlyArray<readonly [string, string]> = [
  ['all hands on deck', 'cap_board_sub'], ['board the sub', 'cap_board_sub'],
  ['inside and clear', 'drv_inside_clear'], ['dive stations ready', 'snr_dive_ready'],
  ['hatch sealed', 'cap_hatch_sealed'], ['missile incoming', 'snr_missile_coming'],
  ['boat inbound', 'snr_boat_inbound'], ['searching the surface', 'snr_boat_search'],
  ['raiders on the hull', 'cap_top_door_siege'], ["door's blown", 'cap_door_breached'],
  ['sub secure', 'cap_enemies_beaten'], ['man down', 'med_crew_down'],
  ['back in the fight', 'med_revived'], ['hull failing', 'snr_hull_failing'],
  ['hull critical', 'snr_hull_failing'], ['drop the rescue raft', 'cap_drop_raft'],
  ['drop the raft', 'cap_drop_raft'], ['white flag spotted', 'enm_white_flag'],
  ['grab your rifles', 'wpn_grab_rifles'], ['rifles up', 'wpn_grab_rifles'],
  ['all pods sealed', 'drv_pods_sealed'], ['pods sealed', 'drv_pods_sealed'],
  ['hatch open', 'cap_hatch_open'], ['going up', 'drv_going_up'],
  ['breaching', 'cap_breaching'], ['enemy at the wheel', 'wpn_enemy_wheel'],
  ['target at the wheel', 'wpn_enemy_wheel'], ['bridge is ours', 'drv_bridge_ours'],
];

function resolveClipKey(text: string, explicitKey?: string): string | undefined {
  if (explicitKey) return explicitKey;
  const low = text.toLowerCase();
  for (let i = 0; i < PHRASE_KEYS.length; i++) {
    if (low.includes(PHRASE_KEYS[i][0])) return PHRASE_KEYS[i][1];
  }
  return undefined;
}

export interface CutsceneVoiceApi {
  speak: (speaker: VoiceSpeaker, text: string, durSec?: number, clipKey?: string, mood?: RadioMood) => void;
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
  let hideTimer = 0, preloadTimer = 0, seqId = 0, disposed = false, preloadStarted = false;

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
    preloadTimer = window.setTimeout(preloadAll, 600);
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });

  function hideSubtitle(mySeq: number, mood: RadioMood) {
    if (seqId !== mySeq) return;
    radio.stopHiss();
    subEl.classList.add('hidden');
    if (!isMuted()) {
      const ctx = getCtx(), out = getMaster();
      if (ctx && out) radio.playSquelch(ctx, out, false, mood);
    }
  }

  function speak(speaker: VoiceSpeaker, text: string, durSec = 2.4, clipKey?: string, explicitMood?: RadioMood) {
    const cfg = SPEAKERS[speaker] || SPEAKERS.Captain;
    const key = resolveClipKey(text, clipKey);
    const mood: RadioMood = explicitMood || (key && VO_MANIFEST[key]?.mood) || 'calm';
    const mySeq = ++seqId;
    spkEl.textContent = `${cfg.label}:`; spkEl.style.color = cfg.badge;
    txtEl.textContent = text; subEl.classList.remove('hidden');
    window.clearTimeout(hideTimer);
    const fallbackMs = Math.max(1000, Math.round(durSec * 1000));
    hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood), fallbackMs);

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
      const played = radio.playVoiceBuffer(c, o, buf, mood, () => {
        if (seqId !== mySeq) return;
        radio.stopHiss(); window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood), 180);
      });
      if (played) {
        window.clearTimeout(hideTimer);
        const rate = RADIO_PRESETS[mood].playbackRate;
        hideTimer = window.setTimeout(() => hideSubtitle(mySeq, mood), Math.max(fallbackMs, Math.round((buf.duration / rate) * 1000) + 450));
      }
    };
    if (cached) playBuf(cached); else void loadBuffer(key).then(playBuf);
  }

  function schedule(delaySec: number, speaker: VoiceSpeaker, text: string, durSec = 2.3, clipKey?: string, mood?: RadioMood) {
    const id = window.setTimeout(() => { timers.delete(id); speak(speaker, text, durSec, clipKey, mood); }, Math.max(0, Math.round(delaySec * 1000)));
    timers.add(id);
  }

  function registerVoClips(map: Record<string, string>) {
    for (const [k, v] of Object.entries(map)) {
      if (typeof v === 'string' && v.startsWith('./audio/vo/')) voUrls.set(k, v);
    }
  }

  function stopAllCutsceneAudio() {
    seqId++;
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
    voUrls.clear(); bufferCache.clear(); pendingLoads.clear(); missingUrls.clear();
    subEl.remove();
  }

  return { speak, schedule, registerVoClips, preloadAll, stopAllCutsceneAudio, dispose };
}
