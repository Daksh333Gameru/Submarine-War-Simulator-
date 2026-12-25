/**
 * Lightweight procedural alert & threat audio cues wrapping the existing
 * Web Audio context: active sonar ping warning, depth-charge splash drop,
 * and muffled steel hull hit groan.
 */
export function createThreatAudio(getCtx, getMaster, getNoise) {
  function playSonarPing() {
    const ctx = getCtx(), master = getMaster();
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator(), osc2 = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(1480, now);
    osc2.type = 'triangle'; osc2.frequency.setValueAtTime(2960, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    const o2g = ctx.createGain(); o2g.gain.value = 0.16;
    osc.connect(gain); osc2.connect(o2g); o2g.connect(gain); gain.connect(master);
    osc.start(now); osc2.start(now); osc.stop(now + 1.2); osc2.stop(now + 1.2);
  }

  function playDepthChargeDrop(distanceMeters = 60) {
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master || !noise || distanceMeters > 280) return;
    const now = ctx.currentTime;
    const atten = Math.max(0.05, Math.min(1.0, 1.0 - distanceMeters / 280));
    const src = ctx.createBufferSource(); src.buffer = noise.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220 + 440 * atten, now); bp.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.13 * atten, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(now); src.stop(now + 0.36);
  }

  function playHullHit() {
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const thump = ctx.createOscillator(), tg = ctx.createGain();
    thump.type = 'sine'; thump.frequency.setValueAtTime(92, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    tg.gain.setValueAtTime(0.32, now); tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    thump.connect(tg); tg.connect(master); thump.start(now); thump.stop(now + 0.62);
    if (noise) {
      const src = ctx.createBufferSource(); src.buffer = noise.brown;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      src.connect(lp); lp.connect(ng); ng.connect(master); src.start(now); src.stop(now + 0.75);
    }
  }

  function playRadioBlip() {
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.setValueAtTime(1240, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.055, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.14);
    if (noise) {
      const src = ctx.createBufferSource(); src.buffer = noise.white;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1850; bp.Q.value = 2.6;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, now);
      ng.gain.exponentialRampToValueAtTime(0.025, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.connect(bp); bp.connect(ng); ng.connect(master);
      src.start(now); src.stop(now + 0.1);
    }
  }

  return {
    play(kind, dist) {
      if (kind === 'ping') playSonarPing();
      else if (kind === 'dcDrop') playDepthChargeDrop(dist);
      else if (kind === 'hullHit') playHullHit();
      else if (kind === 'radio') playRadioBlip();
    },
  };
}
