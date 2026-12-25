/**
 * Physical, minimal mechanical console switch acoustics built from ultra-short
 * filtered impulse transients and damped chassis thuds (zero robotic sine beeps).
 */
export function createUiAudio(getCtx, getMaster, getNoise) {
  function jitter(base, spread = 0.06) {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  function playImpulse(ctx, master, buffer, start, dur, freq, q, gainPeak, type = 'bandpass') {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const maxOffset = Math.max(0.01, buffer.duration - dur - 0.02);
    const offset = Math.random() * maxOffset;

    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(jitter(freq), start);
    filt.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + 0.0018);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(master);
    src.start(start, offset, dur + 0.006);
  }

  function playBodyThud(ctx, master, start, dur, fStart, fEnd, gainPeak) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(jitter(fStart, 0.05), start);
    osc.frequency.exponentialRampToValueAtTime(fEnd, start + dur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 460;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(lp);
    lp.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.005);
  }

  function play(kind = 'tap') {
    const ctx = getCtx();
    const master = getMaster();
    const noise = getNoise();
    if (!ctx || !master || !noise) return;

    try {
      const t = ctx.currentTime;
      if (kind === 'primary') {
        // Weighted machined-aluminum control button: soft body thud + crisp latch snap
        playBodyThud(ctx, master, t, 0.026, 210, 88, 0.095);
        playImpulse(ctx, master, noise.white, t + 0.001, 0.015, 2450, 2.2, 0.085);
        playImpulse(ctx, master, noise.white, t + 0.014, 0.012, 3300, 2.8, 0.055);
      } else if (kind === 'toggle') {
        // Crisp naval rocker switch: subtle mechanical flick-click
        playImpulse(ctx, master, noise.white, t, 0.011, 2900, 2.4, 0.07);
        playBodyThud(ctx, master, t + 0.009, 0.018, 250, 115, 0.065);
        playImpulse(ctx, master, noise.white, t + 0.011, 0.01, 3600, 3.0, 0.048);
      } else if (kind === 'trigger') {
        // Solid armored fire-button detent click
        playBodyThud(ctx, master, t, 0.03, 175, 68, 0.12);
        playImpulse(ctx, master, noise.white, t, 0.018, 2100, 1.8, 0.11);
      } else if (kind === 'back') {
        // Quiet, soft muted release tick
        playBodyThud(ctx, master, t, 0.018, 175, 85, 0.06);
        playImpulse(ctx, master, noise.white, t, 0.012, 1850, 2.0, 0.05);
      } else {
        // Minimal dry tactile micro-switch click
        playBodyThud(ctx, master, t, 0.017, 225, 105, 0.065);
        playImpulse(ctx, master, noise.white, t, 0.012, 2650, 2.4, 0.062);
      }
    } catch { /* ignore audio scheduling glitches */ }
  }

  return { play };
}
