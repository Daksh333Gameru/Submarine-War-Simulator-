import { bakeBuffer, playPrebaked } from '../audio/sfxHelpers.ts';

/**
 * Layered procedural Web Audio engine for submarine crisis, explosion,
 * surrender, deploy, and boarding cutscenes on the shared singleton AudioContext.
 * Every active loop/one-shot is tracked so `stopAll(150)` fades cleanly with zero leaks.
 */
export function createCutsceneSfx(
  getCtx: () => AudioContext | null,
  getMaster: () => AudioNode | null
) {
  let cachedCtx: AudioContext | null = null;
  let bufs: Record<string, AudioBuffer> | null = null;
  const activeNodes = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();
  let fireLoop: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  const bakeTick = (ctx: AudioContext, urgent: boolean) =>
    bakeBuffer(ctx, 0.11, 0.72, (d, sr) => {
      const f = urgent ? 1180 : 880;
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        ph += (Math.PI * 2 * f) / sr;
        const env = Math.min(1, t / 0.004) * Math.exp(-t / (urgent ? 0.042 : 0.032));
        d[i] = (Math.sin(ph) * 0.8 + Math.sin(ph * 2.02) * 0.2) * env;
      }
    });

  const bakeFireLoop = (ctx: AudioContext) =>
    bakeBuffer(ctx, 2.2, 0.65, (d, sr) => {
      let lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        lp = lp * 0.93 + w * 0.07;
        hp = 0.68 * (hp + w - prev); prev = w;
        const crackle = Math.random() < 0.004 ? (Math.random() * 0.9 + 0.3) * (Math.random() < 0.5 ? 1 : -1) : 0;
        d[i] = lp * 0.85 + hp * 0.14 + crackle * 0.65;
      }
    });

  const bakeHullCreak = (ctx: AudioContext) =>
    bakeBuffer(ctx, 1.35, 0.7, (d, sr) => {
      let p1 = 0, p2 = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        const f = 58 + Math.sin(t * 7.2) * 14 - t * 14;
        p1 += (Math.PI * 2 * f) / sr; p2 += (Math.PI * 2 * f * 1.49) / sr;
        lp = lp * 0.9 + w * 0.1;
        const env = Math.sin(Math.min(1, t / 1.35) * Math.PI);
        d[i] = (Math.sin(p1) * 0.55 + Math.sin(p2) * 0.3 + lp * 0.45) * env;
      }
    });

  const bakeSparkZap = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.18, 0.76, (d, sr) => {
      let hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        hp = 0.52 * (hp + w - prev); prev = w;
        const burst = Math.sin(t * 420) > 0.2 ? 1 : 0.25;
        d[i] = hp * burst * Math.exp(-t / 0.055);
      }
    });

  const bakeExplosion = (ctx: AudioContext) =>
    bakeBuffer(ctx, 3.6, 0.95, (d, sr) => {
      let pSub = 0, pTear = 0, lp = 0, splash = 0, tail = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        pSub += (Math.PI * 2 * (24 + 62 * Math.exp(-t * 4.5))) / sr;
        const sub = Math.sin(pSub) * Math.min(1, t / 0.012) * Math.exp(-t / 0.95) * 1.05;
        const tt = Math.max(0, t - 0.08);
        pTear += (Math.PI * 2 * (120 - 38 * Math.min(1, tt))) / sr;
        const tear = t > 0.08 ? (Math.sin(pTear) * 0.32 + Math.sin(pTear * 1.71) * 0.18) * Math.exp(-tt / 0.58) : 0;
        lp += (w - lp) * (0.04 + 0.22 * Math.exp(-t * 1.6));
        const roar = lp * Math.min(1, t / 0.03) * Math.exp(-t / 1.35) * 1.2;
        const st = Math.max(0, t - 0.55);
        splash += (w - splash) * 0.12;
        const water = t > 0.55 ? splash * Math.min(1, st / 0.08) * Math.exp(-st / 0.72) * 0.78 : 0;
        tail += (w - tail) * 0.025;
        const uw = t > 1.0 ? tail * Math.min(1, (t - 1.0) / 0.3) * Math.exp(-(t - 1.0) / 1.4) * 0.95 : 0;
        d[i] = sub + tear + roar + water + uw;
      }
    });

  const bakeFloodWhoosh = (ctx: AudioContext) =>
    bakeBuffer(ctx, 1.4, 0.8, (d, sr) => {
      let lp = 0, pB = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        lp += (w - lp) * (0.05 + 0.18 * Math.sin(Math.min(1, t / 1.1) * Math.PI));
        pB += (Math.PI * 2 * (90 + Math.sin(t * 26) * 42)) / sr;
        d[i] = (lp * 1.25 + Math.sin(pB) * 0.15) * Math.min(1, t / 0.06) * Math.exp(-t / 0.72);
      }
    });

  const bakeSdvHum = (ctx: AudioContext) =>
    bakeBuffer(ctx, 2.0, 0.58, (d, sr) => {
      let p = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        const f = 54 + 48 * Math.min(1, t / 1.6);
        p += (Math.PI * 2 * f) / sr;
        lp = lp * 0.94 + w * 0.06;
        const env = Math.min(1, t / 0.25) * Math.min(1, (2.0 - t) / 0.45);
        d[i] = (Math.sin(p) * 0.55 + Math.sin(p * 2) * 0.18 + lp * 0.5) * env;
      }
    });

  const bakeDrip = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.09, 0.5, (d, sr) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        ph += (Math.PI * 2 * (680 + 920 * Math.min(1, t / 0.05))) / sr;
        d[i] = Math.sin(ph) * Math.exp(-t / 0.022);
      }
    });

  const bakeSafetyClick = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.08, 0.78, (d, sr) => {
      let hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        hp = 0.45 * (hp + w - prev); prev = w;
        const c1 = Math.exp(-t / 0.008) * 0.85;
        const c2 = t > 0.028 ? Math.exp(-(t - 0.028) / 0.012) : 0;
        d[i] = hp * (c1 + c2 * 0.9);
      }
    });

  function ensureReady(): { ctx: AudioContext; out: AudioNode } | null {
    const ctx = getCtx(), master = getMaster();
    if (!ctx || !master) return null;
    if (ctx !== cachedCtx || !bufs) {
      cachedCtx = ctx;
      bufs = {
        tick: bakeTick(ctx, false), tickUrgent: bakeTick(ctx, true),
        fire: bakeFireLoop(ctx), creak: bakeHullCreak(ctx), spark: bakeSparkZap(ctx),
        explosion: bakeExplosion(ctx), flood: bakeFloodWhoosh(ctx),
        sdvHum: bakeSdvHum(ctx), drip: bakeDrip(ctx), safetyClick: bakeSafetyClick(ctx),
      };
    }
    return { ctx, out: master };
  }

  function trackOneShot(started: { src: AudioBufferSourceNode; gain: GainNode } | null) {
    if (!started) return null;
    activeNodes.add(started);
    started.src.onended = () => {
      activeNodes.delete(started);
      try { started.src.disconnect(); started.gain.disconnect(); } catch { /* ignore */ }
    };
    return started;
  }

  const trigger = (key: string, gainVal: number, rMin = 0.97, rMax = 1.03) => {
    const a = ensureReady();
    return a && bufs ? trackOneShot(playPrebaked(a.ctx, a.out, bufs[key] || null, gainVal, rMin, rMax)) : null;
  };

  function fadeOutNode(node: { src: AudioBufferSourceNode; gain: GainNode }, fadeMs = 150) {
    const ctx = getCtx();
    const fadeSec = Math.max(0.02, fadeMs / 1000);
    try {
      if (ctx) {
        const now = ctx.currentTime;
        node.gain.gain.cancelScheduledValues(now);
        node.gain.gain.setTargetAtTime(0.0001, now, fadeSec * 0.25);
        node.src.stop(now + fadeSec);
      } else node.src.stop();
    } catch { /* already stopped */ }
  }

  function stopFireLoop(fadeMs = 150) {
    if (!fireLoop) return;
    const node = fireLoop;
    fireLoop = null;
    fadeOutNode(node, fadeMs);
  }

  function startFireLoop(gainVal = 0.28) {
    if (fireLoop) return;
    const a = ensureReady();
    if (!a || !bufs?.fire) return;
    const src = a.ctx.createBufferSource();
    src.buffer = bufs.fire;
    src.loop = true;
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(0.001, a.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(gainVal, a.ctx.currentTime + 0.14);
    src.connect(gain); gain.connect(a.out);
    src.onended = () => { try { src.disconnect(); gain.disconnect(); } catch { /* ignore */ } };
    src.start(a.ctx.currentTime);
    fireLoop = { src, gain };
  }

  function stopAll(fadeMs = 150) {
    stopFireLoop(fadeMs);
    activeNodes.forEach((n) => fadeOutNode(n, fadeMs));
    activeNodes.clear();
  }

  return {
    warm: () => { ensureReady(); },
    startFireLoop,
    stopFireLoop,
    stopAll,
    playCountdownTick: (urgent = false) => trigger(urgent ? 'tickUrgent' : 'tick', urgent ? 0.56 : 0.42, 1.0, 1.0),
    playHullCreak: () => trigger('creak', 0.46, 0.92, 1.08),
    playSparkZap: () => trigger('spark', 0.34, 0.88, 1.18),
    playSubExplosion: () => { stopFireLoop(120); trigger('explosion', 0.92, 0.97, 1.02); },
    playFloodWhoosh: () => trigger('flood', 0.62, 0.95, 1.05),
    playSdvHum: () => trigger('sdvHum', 0.42, 0.96, 1.04),
    playWaterDrip: () => trigger('drip', 0.28, 0.86, 1.15),
    playSafetyClick: () => trigger('safetyClick', 0.55, 0.97, 1.03),
  };
}
