/**
 * Procedural Web Audio foley for the boarding cutscene:
 * wet boot steel-deck footsteps, ladder rung clanks, heavy armored hatch slam,
 * brass locking handwheel ratchet, and subtle low naval tension drone.
 */
export function createCutsceneAudio(getCtx, getMaster, getNoise, naval = null) {
  function playDeckStep(isLadder = false) {
    if (naval) {
      if (isLadder) naval.playLadderClang();
      else naval.playBootStep();
      return;
    }
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isLadder ? 185 : 108, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 0.11);
  }

  function playHatchSlam() {
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Heavy submarine hull pressure-hatch metallic bass boom
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(112, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.36);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(sg); sg.connect(master);
    sub.start(now); sub.stop(now + 0.44);

    // High metallic ring & gasket seal impact
    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(520, now);
    ring.frequency.exponentialRampToValueAtTime(295, now + 0.24);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.18, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    ring.connect(rg); rg.connect(master);
    ring.start(now); ring.stop(now + 0.28);

    const src = ctx.createBufferSource();
    src.buffer = noise.brown;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1600;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.36, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(lp); lp.connect(ng); ng.connect(master);
    src.start(now, 0.1, 0.24);
  }

  function playWheelLock() {
    const ctx = getCtx(), master = getMaster(), noise = getNoise();
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // 5 crisp brass ratchet clicks + final heavy dogging lock clunk
    for (let i = 0; i < 5; i++) {
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(840 + i * 55, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.032);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + 0.04);
    }
    const lockT = now + 0.45;
    const clunk = ctx.createOscillator();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(190, lockT);
    clunk.frequency.exponentialRampToValueAtTime(62, lockT + 0.12);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.24, lockT);
    cg.gain.exponentialRampToValueAtTime(0.001, lockT + 0.14);
    clunk.connect(cg); cg.connect(master);
    clunk.start(lockT); clunk.stop(lockT + 0.15);
  }

  function playSwell() {
    const ctx = getCtx(), master = getMaster();
    if (!ctx || !master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55, now);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 145;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 1.8);
    g.gain.linearRampToValueAtTime(0.06, now + 6.5);
    g.gain.exponentialRampToValueAtTime(0.001, now + 8.6);
    osc.connect(lp); lp.connect(g); g.connect(master);
    osc.start(now); osc.stop(now + 8.8);
  }

  return { playDeckStep, playHatchSlam, playWheelLock, playSwell };
}
