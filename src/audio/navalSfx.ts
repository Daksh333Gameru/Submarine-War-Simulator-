import { bakeBuffer, playPrebaked } from './sfxHelpers.ts';

/**
 * Pre-baked modern military naval, cutscene, and foley AudioBuffer engine.
 * Generates every buffer ONCE at startup/unlock on the shared singleton
 * AudioContext (zero per-event buffer allocations, zero cartoon oscillators).
 */
export function createNavalSfx(
  getCtx: () => AudioContext | null,
  getMaster: () => AudioNode | null
) {
  let cachedCtx: AudioContext | null = null;
  let bufs: Record<string, AudioBuffer> | null = null;
  let rungAlt = 0;
  let activeKlaxon: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  const bakeKlaxon = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.84, 0.82, (d, sr) => {
      let p1 = 0, p2 = 0, pG = 0, lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        const env = t < 0.60 ? Math.min(1, t / 0.028) * Math.min(1, (0.60 - t) / 0.045) : 0;
        const droop = 1 - 0.028 * Math.min(1, t / 0.6);
        p1 += (Math.PI * 2 * 240 * droop) / sr; p2 += (Math.PI * 2 * 305 * droop) / sr;
        pG += (Math.PI * 2 * (64 - 10 * t)) / sr;
        const h1 = Math.sin(p1) * 0.56 + Math.sin(p1 * 2) * 0.24 + Math.sin(p1 * 3) * 0.14;
        const h2 = Math.sin(p2) * 0.48 + Math.sin(p2 * 2) * 0.22 + Math.sin(p2 * 3) * 0.12;
        lp = lp * 0.74 + Math.tanh((h1 + h2) * 1.15) * 0.26;
        hp = 0.86 * (hp + lp - prev); prev = lp;
        const groan = (Math.sin(pG) * 0.16 + Math.sin(pG * 1.52) * 0.07) * (w * 0.15 + 0.85) * Math.exp(-t * 1.6);
        d[i] = hp * env * 0.92 + groan * 0.42;
      }
    });

  const bakeSdvPulse = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.42, 0.62, (d, sr) => {
      let ph = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        ph += (Math.PI * 2 * (64 - 6 * t)) / sr; lp = lp * 0.94 + w * 0.06;
        const hum = Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.07;
        d[i] = (hum * 0.62 + lp * 1.15) * Math.sin((t / 0.42) * Math.PI);
      }
    });

  const bakeBubble = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.22, 0.58, (d, sr) => {
      let p1 = 0, p2 = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, t2 = t - 0.065, w = Math.random() * 2 - 1;
        p1 += (Math.PI * 2 * (210 + 340 * Math.min(1, t / 0.07))) / sr;
        p2 += (Math.PI * 2 * (270 + 390 * Math.max(0, Math.min(1, t2 / 0.09)))) / sr;
        lp = lp * 0.92 + w * 0.08;
        const e1 = t < 0.08 ? Math.sin((t / 0.08) * Math.PI) : 0;
        const e2 = t2 > 0 && t2 < 0.11 ? Math.sin((t2 / 0.11) * Math.PI) * 0.72 : 0;
        d[i] = (Math.sin(p1) * e1 + Math.sin(p2) * e2) * 0.45 + lp * Math.exp(-t * 14) * 0.42;
      }
    });

  const bakeSteelRung = (ctx: AudioContext, pitchMul: number) =>
    bakeBuffer(ctx, 0.24, 0.84, (d, sr) => {
      let pBoot = 0, lp = 0, hp = 0, prev = 0;
      const modes = [275, 512, 845, 1310], ph = [0, 0, 0, 0];
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        pBoot += (Math.PI * 2 * (48 + 78 * Math.exp(-t * 42))) / sr;
        let ring = 0;
        for (let m = 0; m < modes.length; m++) {
          ph[m] += (Math.PI * 2 * modes[m] * pitchMul) / sr;
          ring += Math.sin(ph[m]) * Math.exp(-t * (22 + m * 12)) * (0.34 / (m + 1));
        }
        lp = lp * 0.72 + w * 0.28; hp = 0.65 * (hp + lp - prev); prev = lp;
        d[i] = Math.sin(pBoot) * Math.exp(-t * 36) * 0.58 + ring * 0.85 + hp * Math.exp(-t * 68) * 0.42;
      }
    });

  const bakeBootStep = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.14, 0.76, (d, sr) => {
      let p = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        p += (Math.PI * 2 * (44 + 86 * Math.exp(-t * 46))) / sr; lp = lp * 0.76 + w * 0.24;
        d[i] = Math.sin(p) * Math.exp(-t * 34) * 0.78 + lp * Math.exp(-t * 48) * 0.36;
      }
    });

  const bakeSpray = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.52, 0.74, (d, sr) => {
      let lp = 0, lp2 = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1, cut = 0.08 + 0.26 * Math.exp(-t * 3.6);
        lp += (w - lp) * cut; lp2 += (lp - lp2) * (cut * 1.4);
        d[i] = (lp2 * 1.35 + (w - lp) * 0.08) * Math.min(1, t / 0.025) * Math.exp(-t / 0.21);
      }
    });

  const bakeHatchSlide = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.68, 0.82, (d, sr) => {
      let p = 0, lp = 0, bp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1, tc = Math.max(0, t - 0.44);
        lp = lp * 0.88 + w * 0.12; bp = 0.72 * (bp + lp - prev); prev = lp;
        p += (Math.PI * 2 * (52 + 78 * Math.exp(-tc * 28))) / sr;
        d[i] = bp * Math.min(1, t / 0.02) * Math.exp(-t * 4.5) * 0.65
          + lp * Math.sin(Math.min(1, t / 0.52) * Math.PI) * 0.52
          + (t >= 0.44 ? Math.sin(p) * Math.exp(-tc * 22) * 0.92 : 0);
      }
    });

  const bakeEscapeBay = (ctx: AudioContext) =>
    bakeBuffer(ctx, 1.35, 0.84, (d, sr) => {
      let p = 0, pB = 0, lp = 0, bp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, st = Math.max(0, t - 0.22), w = Math.random() * 2 - 1;
        p += (Math.PI * 2 * (56 - 8 * t)) / sr; lp = lp * 0.92 + w * 0.08;
        bp = bp * 0.86 + w * 0.14; pB += (Math.PI * 2 * (145 + Math.sin(t * 22) * 48)) / sr;
        const door = (Math.sin(p) * 0.36 + lp * 0.75) * Math.min(1, t / 0.04) * Math.exp(-t * 2.4);
        const surge = t > 0.22 ? (bp * 0.72 + Math.sin(pB) * 0.16) * Math.min(1, st / 0.16) * Math.exp(-st / 0.52) : 0;
        d[i] = door + surge * 0.85;
      }
    });

  const bakeWreckBlast = (ctx: AudioContext) =>
    bakeBuffer(ctx, 2.85, 0.90, (d, sr) => {
      let pSub = 0, pTear = 0, lp = 0, lpFire = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, tt = Math.max(0, t - 0.10), w = Math.random() * 2 - 1;
        pSub += (Math.PI * 2 * (26 + 54 * Math.exp(-t * 5.2))) / sr;
        lp += (w - lp) * (0.05 + 0.19 * Math.exp(-t * 1.9));
        pTear += (Math.PI * 2 * (88 - 22 * Math.min(1, tt))) / sr;
        lpFire = lpFire * 0.95 + w * 0.05;
        const crackle = t > 0.3 && Math.random() < 0.0028 ? (Math.random() * 0.55 + 0.25) * Math.exp(-(t - 0.3) / 1.4) : 0;
        const tear = t > 0.10 ? (Math.sin(pTear) * 0.25 + Math.sin(pTear * 1.73) * 0.14) * Math.exp(-tt / 0.55) : 0;
        d[i] = Math.sin(pSub) * Math.min(1, t / 0.014) * Math.exp(-t / 0.78) * 0.92
          + lp * Math.min(1, t / 0.04) * Math.exp(-t / 1.15) * 1.15 + tear + lpFire * Math.exp(-t / 1.8) * 0.42 + crackle;
      }
    });

  const bakeSurrender = (ctx: AudioContext) =>
    bakeBuffer(ctx, 2.15, 0.76, (d, sr) => {
      let p1 = 0, p2 = 0, lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        const hEnv = Math.min(1, t / 0.22) * (t < 1.35 ? 1 : Math.exp(-(t - 1.35) / 0.36));
        p1 += (Math.PI * 2 * (112 - 3.5 * t)) / sr; p2 += (Math.PI * 2 * (168 - 5.2 * t)) / sr;
        lp = lp * 0.91 + (Math.sin(p1) * 0.62 + Math.sin(p1 * 2) * 0.18 + Math.sin(p2) * 0.42) * 0.09;
        const sEnv = t > 0.55 && t < 0.98 ? Math.sin(((t - 0.55) / 0.43) * Math.PI) * 0.12 : 0;
        hp = 0.72 * (hp + w - prev); prev = w;
        d[i] = lp * hEnv * 0.85 + hp * sEnv;
      }
    });

  const bakeCapture = (ctx: AudioContext) =>
    bakeBuffer(ctx, 1.45, 0.78, (d, sr) => {
      let p1 = 0, p2 = 0, pBell = 0, lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, bT = Math.max(0, t - 0.18);
        p1 += (Math.PI * 2 * 146.83) / sr; p2 += (Math.PI * 2 * 220.0) / sr; pBell += (Math.PI * 2 * 587.33) / sr;
        lp = lp * 0.89 + (Math.sin(p1) * 0.55 + Math.sin(p1 * 2) * 0.14 + Math.sin(p2) * 0.42 + Math.sin(p2 * 2) * 0.10) * 0.11;
        const bell = t > 0.18 ? (Math.sin(pBell) * 0.25 + Math.sin(pBell * 2.01) * 0.12) * Math.exp(-bT * 4.2) : 0;
        d[i] = lp * Math.min(1, t / 0.14) * Math.exp(-t / 0.72) * 0.88 + bell * 0.55;
      }
    });

  function ensureReady(): { ctx: AudioContext; out: AudioNode } | null {
    const ctx = getCtx(), master = getMaster();
    if (!ctx || !master) return null;
    if (ctx !== cachedCtx || !bufs) {
      cachedCtx = ctx;
      bufs = {
        klaxon: bakeKlaxon(ctx), sdv: bakeSdvPulse(ctx), bubble: bakeBubble(ctx),
        rung0: bakeSteelRung(ctx, 0.96), rung1: bakeSteelRung(ctx, 1.07), boot: bakeBootStep(ctx),
        spray: bakeSpray(ctx), hatch: bakeHatchSlide(ctx), escapeBay: bakeEscapeBay(ctx),
        wreckBlast: bakeWreckBlast(ctx), surrender: bakeSurrender(ctx), capture: bakeCapture(ctx),
      };
    }
    return { ctx, out: master };
  }

  const trigger = (key: string, gainVal: number, rMin = 0.96, rMax = 1.04) => {
    const a = ensureReady();
    return a && bufs ? playPrebaked(a.ctx, a.out, bufs[key] || null, gainVal, rMin, rMax) : null;
  };

  function stopAlarm() {
    if (!activeKlaxon) return;
    const ctx = getCtx(), { src, gain } = activeKlaxon;
    activeKlaxon = null;
    try {
      if (ctx) {
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.02);
        src.stop(now + 0.08);
      } else src.stop();
    } catch { /* already stopped */ }
  }

  return {
    warm: () => { ensureReady(); },
    stopAlarm,
    playKlaxon() {
      stopAlarm();
      const started = trigger('klaxon', 0.42, 0.99, 1.01);
      if (started) {
        activeKlaxon = started;
        started.src.onended = () => {
          if (activeKlaxon?.src === started.src) activeKlaxon = null;
          try { started.src.disconnect(); started.gain.disconnect(); } catch { /* ignore */ }
        };
      }
    },
    playSdvPulse(boost = false) {
      trigger('sdv', boost ? 0.34 : 0.19, boost ? 1.08 : 0.94, boost ? 1.16 : 1.02);
      if (Math.random() < (boost ? 0.85 : 0.38)) trigger('bubble', boost ? 0.24 : 0.13, 0.88, 1.18);
    },
    playLadderClang: () => trigger(rungAlt++ % 2 === 0 ? 'rung0' : 'rung1', 0.56),
    playBootStep: () => trigger('boot', 0.46, 0.95, 1.05),
    playSpray: () => trigger('spray', 0.42, 0.95, 1.06),
    playHatch: () => trigger('hatch', 0.54, 0.96, 1.03),
    playEscapeBay: () => { stopAlarm(); trigger('escapeBay', 0.62, 0.97, 1.03); },
    playWreckBlast: () => trigger('wreckBlast', 0.82, 0.96, 1.03),
    playSurrender: () => { stopAlarm(); trigger('surrender', 0.52, 0.98, 1.02); },
    playCapture: () => { stopAlarm(); trigger('capture', 0.54, 0.98, 1.02); },
  };
}
