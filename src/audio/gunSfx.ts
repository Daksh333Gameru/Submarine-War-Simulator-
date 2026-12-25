import { bakeBuffer, playPrebaked } from './sfxHelpers.ts';

/**
 * Pre-baked realistic tactical firearm & ballistic impact AudioBuffer engine (PEGI 12).
 * Generates all buffers ONCE at startup/unlock so rapid fire spawns only a single
 * AudioBufferSourceNode + GainNode (zero per-shot GC lag, zero harsh square/bitcrush buzz).
 */
export function createGunSfx(
  getCtx: () => AudioContext | null,
  getMaster: () => AudioNode | null
) {
  let cachedCtx: AudioContext | null = null;
  let playerBufs: AudioBuffer[] = [];
  let enemyBufs: AudioBuffer[] = [];
  let whizBufs: AudioBuffer[] = [];
  let hitBodyBuf: AudioBuffer | null = null;
  let hitHeadBuf: AudioBuffer | null = null;
  let steelHitBuf: AudioBuffer | null = null;
  let ricochetBuf: AudioBuffer | null = null;
  let waterPlopBuf: AudioBuffer | null = null;
  let casingBuf: AudioBuffer | null = null;
  let reloadBufs: AudioBuffer[] = [];
  let lastCasingMs = 0;

  const bakePlayerCarbine = (ctx: AudioContext, seedMul: number) =>
    bakeBuffer(ctx, 0.32, 0.92, (d, sr) => {
      let pSub = 0, pBolt = 0, lpBody = 0, bpLo = 0, bpHi = 0, lpTail = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        // 0-12ms supersonic muzzle crack (1.5-4.5kHz clean shaped transient)
        bpHi = bpHi * 0.42 + w * 0.58; bpLo = bpLo * 0.78 + bpHi * 0.22;
        const crack = (bpHi - bpLo) * Math.min(1, t / 0.0004) * Math.exp(-t / 0.011) * 1.15;
        // 0-95ms tight gunpowder chest thump (145Hz -> 40Hz + warm 220-750Hz mid body)
        pSub += (Math.PI * 2 * (40 + 105 * seedMul * Math.exp(-t * 34))) / sr;
        const sub = Math.sin(pSub) * Math.min(1, t / 0.0008) * Math.exp(-t / 0.042) * 0.88;
        lpBody = lpBody * 0.86 + w * 0.14;
        const body = lpBody * Math.min(1, t / 0.001) * Math.exp(-t / 0.048) * 1.45;
        // 15-40ms damped metallic bolt-cycle click (~3.2kHz)
        const bt = t - 0.016;
        let bolt = 0;
        if (bt > 0 && bt < 0.032) {
          pBolt += (Math.PI * 2 * 3180 * seedMul) / sr;
          bolt = (Math.sin(pBolt) * 0.55 + (w - lpBody) * 0.25) * Math.exp(-bt * 165) * 0.34;
        }
        // 40-320ms smooth filtered open-sea reflection tail (850Hz -> 210Hz)
        lpTail += (w - lpTail) * (0.032 + 0.11 * Math.exp(-t * 9.5));
        const tailEnv = t > 0.025 ? Math.exp(-(t - 0.025) / 0.115) : 0;
        const slap = t > 0.092 && t < 0.29 ? Math.exp(-(t - 0.092) / 0.075) * 0.38 : 0;
        d[i] = Math.tanh((crack + sub + body + bolt + lpTail * (tailEnv * 0.44 + slap) * 1.55) * 0.92);
      }
    });

  const bakeEnemyRifle = (ctx: AudioContext, seedMul: number) =>
    bakeBuffer(ctx, 0.24, 0.86, (d, sr) => {
      let p = 0, lp = 0, bpLo = 0, bpHi = 0, lpTail = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        bpHi = bpHi * 0.44 + w * 0.56; bpLo = bpLo * 0.74 + bpHi * 0.26;
        const crack = (bpHi - bpLo) * Math.exp(-t / 0.014) * 1.25;
        p += (Math.PI * 2 * (58 + 132 * seedMul * Math.exp(-t * 42))) / sr;
        lp = lp * 0.80 + w * 0.20;
        lpTail += (w - lpTail) * (0.04 + 0.10 * Math.exp(-t * 11));
        d[i] = crack + Math.sin(p) * Math.exp(-t * 34) * 0.58 + lp * Math.exp(-t / 0.036) * 0.92 + lpTail * Math.exp(-t / 0.095) * 0.65;
      }
    });

  const bakeWhiz = (ctx: AudioContext, seedMul: number) =>
    bakeBuffer(ctx, 0.075, 0.82, (d, sr) => {
      let p = 0, bp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1, u = t / 0.075;
        p += (Math.PI * 2 * 2600 * seedMul * Math.pow(650 / 2600, u)) / sr;
        bp = 0.58 * (bp + w - prev); prev = w;
        const snap = Math.exp(-Math.pow((t - 0.022) / 0.005, 2)) * 0.55;
        d[i] = (Math.sin(p) * 0.34 + bp * 0.66) * Math.pow(Math.sin(u * Math.PI), 0.78) + bp * snap;
      }
    });

  const bakeHitBody = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.068, 0.80, (d, sr) => {
      let p = 0, lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        p += (Math.PI * 2 * (88 + 115 * Math.exp(-t * 62))) / sr;
        lp = lp * 0.74 + w * 0.26; hp = 0.52 * (hp + w - prev); prev = w;
        d[i] = Math.sin(p) * Math.exp(-t * 58) * 0.72 + hp * Math.exp(-t * 145) * 0.52 + lp * Math.exp(-t * 82) * 0.25;
      }
    });

  const bakeHitHead = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.098, 0.84, (d, sr) => {
      let p1 = 0, p2 = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        p1 += (Math.PI * 2 * 1840) / sr; p2 += (Math.PI * 2 * 2760) / sr;
        hp = 0.45 * (hp + w - prev); prev = w;
        d[i] = (Math.sin(p1) * 0.65 + Math.sin(p2) * 0.42) * Math.exp(-t * 52) + hp * Math.exp(-t * 175) * 0.65;
      }
    });

  const bakeSteelHit = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.095, 0.78, (d, sr) => {
      let p1 = 0, p2 = 0, bp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        p1 += (Math.PI * 2 * 620) / sr; p2 += (Math.PI * 2 * 1490) / sr;
        bp = 0.62 * (bp + w - prev); prev = w;
        d[i] = (Math.sin(p1) * 0.35 + Math.sin(p2) * 0.32) * Math.exp(-t * 62) + bp * Math.exp(-t * 95) * 0.65;
      }
    });

  const bakeRicochet = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.24, 0.74, (d, sr) => {
      let p = 0, bp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, u = t / 0.24, w = Math.random() * 2 - 1;
        p += (Math.PI * 2 * (1800 * Math.pow(3400 / 1800, Math.pow(u, 0.68)) + Math.sin(t * 95) * 65)) / sr;
        bp = 0.55 * (bp + w - prev); prev = w;
        d[i] = Math.sin(p) * Math.exp(-t * 14) * 0.62 + Math.sin(p * 1.48) * Math.exp(-t * 22) * 0.22 + bp * Math.exp(-t * 110) * 0.45;
      }
    });

  const bakeWaterPlop = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.32, 0.76, (d, sr) => {
      let p = 0, lp = 0, bp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        p += (Math.PI * 2 * (230 + 360 * Math.min(1, t / 0.085))) / sr;
        const plop = Math.sin(p) * Math.sin(Math.min(1, t / 0.09) * Math.PI) * (t < 0.09 ? 0.56 : 0);
        lp += (w - lp) * (0.06 + 0.28 * Math.exp(-t * 8)); bp = bp * 0.78 + lp * 0.22;
        d[i] = plop + (lp - bp * 0.4) * Math.exp(-t / 0.115) * 0.95;
      }
    });

  const bakeCasing = (ctx: AudioContext) =>
    bakeBuffer(ctx, 0.14, 0.58, (d, sr) => {
      let p1 = 0, p2 = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, t2 = t - 0.058;
        p1 += (Math.PI * 2 * 4120) / sr; p2 += (Math.PI * 2 * 5890) / sr;
        d[i] = (Math.sin(p1) * 0.55 + Math.sin(p2) * 0.38) * Math.exp(-t * 92)
          + (t2 > 0 ? (Math.sin(p1 * 1.03) * 0.38 + Math.sin(p2 * 0.98) * 0.24) * Math.exp(-t2 * 105) : 0);
      }
    });

  const bakeReloadStage = (ctx: AudioContext, stage: number) =>
    bakeBuffer(ctx, stage === 2 ? 0.24 : 0.16, 0.78, (d, sr) => {
      let p = 0, lp = 0, hp = 0, prev = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, w = Math.random() * 2 - 1;
        hp = 0.58 * (hp + w - prev); prev = w; lp = lp * 0.84 + w * 0.16;
        if (stage === 0) d[i] = hp * Math.exp(-t * 135) * 0.72 + (t > 0.03 ? lp * Math.exp(-(t - 0.03) * 28) * 0.48 : 0);
        else if (stage === 1) {
          p += (Math.PI * 2 * (120 + 95 * Math.exp(-t * 48))) / sr;
          d[i] = Math.sin(p) * Math.exp(-t * 44) * 0.82 + (t > 0.055 ? hp * Math.exp(-(t - 0.055) * 145) * 0.55 : 0);
        } else {
          const t2 = t - 0.105;
          p += (Math.PI * 2 * 1680) / sr;
          d[i] = hp * Math.min(1, t / 0.008) * Math.exp(-t * 36) * 0.62
            + (t2 > 0 ? Math.sin(p) * 0.34 * Math.exp(-t2 * 95) + hp * Math.exp(-t2 * 115) * 0.78 + lp * Math.exp(-t2 * 52) * 0.52 : 0);
        }
      }
    });

  function ensureReady(): { ctx: AudioContext; out: AudioNode } | null {
    const ctx = getCtx(), master = getMaster();
    if (!ctx || !master) return null;
    if (ctx !== cachedCtx || playerBufs.length === 0) {
      cachedCtx = ctx;
      playerBufs = [bakePlayerCarbine(ctx, 0.96), bakePlayerCarbine(ctx, 1.0), bakePlayerCarbine(ctx, 1.05)];
      enemyBufs = [bakeEnemyRifle(ctx, 0.95), bakeEnemyRifle(ctx, 1.02), bakeEnemyRifle(ctx, 1.08)];
      whizBufs = [bakeWhiz(ctx, 0.96), bakeWhiz(ctx, 1.06)];
      hitBodyBuf = bakeHitBody(ctx); hitHeadBuf = bakeHitHead(ctx);
      steelHitBuf = bakeSteelHit(ctx); ricochetBuf = bakeRicochet(ctx);
      waterPlopBuf = bakeWaterPlop(ctx); casingBuf = bakeCasing(ctx);
      reloadBufs = [bakeReloadStage(ctx, 0), bakeReloadStage(ctx, 1), bakeReloadStage(ctx, 2)];
    }
    return { ctx, out: master };
  }

  const trigger = (buf: AudioBuffer | null, gainVal: number, rMin = 0.96, rMax = 1.04) => {
    const a = ensureReady();
    if (a) playPrebaked(a.ctx, a.out, buf, gainVal, rMin, rMax);
  };

  return {
    warm: () => { ensureReady(); },
    playPlayerGunshot() {
      trigger(playerBufs[Math.floor(Math.random() * 3)] || null, 0.86 + Math.random() * 0.08);
      const now = performance.now();
      if (now - lastCasingMs >= 145) {
        lastCasingMs = now;
        window.setTimeout(() => trigger(casingBuf, 0.14 + Math.random() * 0.05, 0.94, 1.08), 320 + Math.random() * 75);
      }
    },
    playEnemyGunshot(distance = 12) {
      const att = Math.max(0.28, Math.min(1.0, 1.0 - distance / 55));
      trigger(enemyBufs[Math.floor(Math.random() * 3)] || null, (0.64 + Math.random() * 0.08) * att);
    },
    playBulletWhiz: () => trigger(whizBufs[Math.floor(Math.random() * 2)] || null, 0.42),
    playHitmarker: (isHead = false) => trigger(isHead ? hitHeadBuf : hitBodyBuf, isHead ? 0.56 : 0.48, 0.97, 1.03),
    playSteelHit() {
      trigger(steelHitBuf, 0.40, 0.95, 1.06);
      if (Math.random() < 0.34) trigger(ricochetBuf, 0.28, 0.94, 1.08);
    },
    playWaterPlop: () => trigger(waterPlopBuf, 0.36, 0.94, 1.08),
    playReloadStage: (stage = 0) => trigger(reloadBufs[Math.max(0, Math.min(2, stage))] || null, stage === 2 ? 0.54 : 0.44, 0.97, 1.03),
  };
}
