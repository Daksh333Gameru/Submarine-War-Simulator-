/**
 * Realistic physical Web Audio synthesizer for submarine torpedo launches
 * and massive underwater/surface naval detonations (zero robotic synth beeps).
 */
export function createWeaponAudio(getCtx, getMaster, getBuffers) {
  function makeDriveCurve(amount) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }
  const warmDrive = makeDriveCurve(14);
  const heavyDrive = makeDriveCurve(38);

  function playNoiseBurst(ctx, dest, buffer, start, dur, filterType, fStart, fEnd, q, peakGain, attack = 0.02) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(fStart, start);
    if (fEnd !== fStart) flt.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, start);
    g.gain.linearRampToValueAtTime(peakGain, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(start, Math.random() * 0.6);
    src.stop(start + dur + 0.04);
  }

  /**
   * 3-Stage realistic submarine torpedo launch:
   * 0.00s: Heavy steel outer bow shutter latch & hydraulic open clank
   * 0.34s: Sub-bass water-ram impulse thump + pressurized air-slug rush
   * 0.86s: Underwater propeller cavitation churn fading into distance
   */
  function playLaunch() {
    const ctx = getCtx();
    const master = getMaster();
    const bufs = getBuffers();
    if (!ctx || !master || !bufs) return;
    try {
      const now = ctx.currentTime;

      // Stage 1: Metallic outer hatch latch release & hydraulic clank (0.0s - 0.32s)
      playNoiseBurst(ctx, master, bufs.white, now, 0.11, 'bandpass', 720, 320, 4.2, 0.24, 0.005);
      playNoiseBurst(ctx, master, bufs.brown, now + 0.05, 0.26, 'bandpass', 240, 140, 2.2, 0.28, 0.02);

      // Stage 2: Deep pressurized water-ram impulse boom (0.34s)
      const tRam = now + 0.34;
      const ramOsc = ctx.createOscillator();
      const ramShaper = ctx.createWaveShaper();
      ramShaper.curve = warmDrive;
      const ramGain = ctx.createGain();
      ramOsc.type = 'sine';
      ramOsc.frequency.setValueAtTime(74, tRam);
      ramOsc.frequency.exponentialRampToValueAtTime(24, tRam + 0.36);
      ramGain.gain.setValueAtTime(0.001, tRam);
      ramGain.gain.linearRampToValueAtTime(0.62, tRam + 0.022);
      ramGain.gain.exponentialRampToValueAtTime(0.001, tRam + 0.44);
      ramOsc.connect(ramShaper); ramShaper.connect(ramGain); ramGain.connect(master);
      ramOsc.start(tRam); ramOsc.stop(tRam + 0.48);

      // Pressurized compressed-air & seawater ejection surge
      playNoiseBurst(ctx, master, bufs.brown, tRam, 0.88, 'lowpass', 640, 170, 1.1, 0.46, 0.04);
      playNoiseBurst(ctx, master, bufs.white, tRam + 0.02, 0.72, 'bandpass', 1150, 340, 1.4, 0.22, 0.05);

      // Stage 3: Realistic underwater cavitation propeller churn (0.86s - 2.3s)
      const tProp = now + 0.86;
      const cavSrc = ctx.createBufferSource();
      cavSrc.buffer = bufs.white;
      cavSrc.loop = true;
      const cavFlt = ctx.createBiquadFilter();
      cavFlt.type = 'bandpass';
      cavFlt.frequency.setValueAtTime(260, tProp);
      cavFlt.frequency.exponentialRampToValueAtTime(520, tProp + 0.45);
      cavFlt.frequency.exponentialRampToValueAtTime(190, tProp + 1.55);
      cavFlt.Q.value = 1.6;

      // Amplitude-modulate noise cleanly before envelope so fade-in/out has zero clicks
      const lfo = ctx.createOscillator();
      const lfoDepth = ctx.createGain();
      lfo.frequency.setValueAtTime(22, tProp);
      lfo.frequency.exponentialRampToValueAtTime(42, tProp + 0.85);
      lfoDepth.gain.value = 0.42;

      const cavMod = ctx.createGain();
      cavMod.gain.value = 1.0;

      const cavEnv = ctx.createGain();
      cavEnv.gain.setValueAtTime(0.0008, tProp);
      cavEnv.gain.linearRampToValueAtTime(0.2, tProp + 0.22);
      cavEnv.gain.exponentialRampToValueAtTime(0.0008, tProp + 1.6);

      lfo.connect(lfoDepth);
      lfoDepth.connect(cavMod.gain);
      cavSrc.connect(cavFlt);
      cavFlt.connect(cavMod);
      cavMod.connect(cavEnv);
      cavEnv.connect(master);
      lfo.start(tProp); lfo.stop(tProp + 1.65);
      cavSrc.start(tProp); cavSrc.stop(tProp + 1.65);
    } catch { /* ignore transient audio error */ }
  }

  /**
   * Massive multi-stage underwater/surface naval warhead detonation:
   * - Crisp hydrophone pressure crack
   * - Saturated sub-bass shockwave boom
   * - Metallic steel hull buckling crunch (when hitting a target ship)
   * - Towering ocean geyser roar & heavy cascading water splashdown
   */
  function playExplosion(distanceMeters = 120, isShipHit = false) {
    const ctx = getCtx();
    const master = getMaster();
    const bufs = getBuffers();
    if (!ctx || !master || !bufs) return;
    try {
      const now = ctx.currentTime;
      const d = Math.max(0, Number.isFinite(distanceMeters) ? distanceMeters : 240);
      // Realistic 3D distance roll-off: heavy close (<70m), quiet muffled thud far (>450m)
      const near = 65;
      const atten = d <= near ? 1.0 : Math.max(0.035, Math.pow(near / d, 0.88) * Math.max(0.18, 1.0 - d / 1150));
      const cutoffHz = d <= near ? 3400 : Math.max(155, Math.round(3400 * Math.pow(near / d, 1.18)));
      const scale = isShipHit ? 1.22 : 0.88;

      const distFilter = ctx.createBiquadFilter();
      distFilter.type = 'lowpass';
      distFilter.frequency.setValueAtTime(cutoffHz, now);
      distFilter.Q.value = 0.65;
      const distGain = ctx.createGain();
      distGain.gain.setValueAtTime(atten, now);
      distFilter.connect(distGain);
      distGain.connect(master);

      // 1. Sharp pressure shockwave crack (heavily muffled at distance)
      playNoiseBurst(ctx, distFilter, bufs.white, now, 0.18, 'bandpass', 1650, 280, 0.9, 0.6 * scale, 0.004);

      // 2. Massive saturated sub-bass shock boom
      const boom = ctx.createOscillator();
      const shaper = ctx.createWaveShaper();
      shaper.curve = heavyDrive;
      const bGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(62, now);
      boom.frequency.exponentialRampToValueAtTime(17, now + 1.35);
      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.8 * scale, now + 0.018);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 1.95);
      boom.connect(shaper); shaper.connect(bGain); bGain.connect(distFilter);
      boom.start(now); boom.stop(now + 2.05);

      // 3. Secondary deep detonation rumble
      playNoiseBurst(ctx, distFilter, bufs.brown, now + 0.03, 2.2, 'lowpass', 480, 85, 0.8, 0.74 * scale, 0.04);

      // 4. Steel hull tear & keel snap crunch when striking a target ship
      if (isShipHit) {
        playNoiseBurst(ctx, distFilter, bufs.white, now + 0.14, 0.95, 'bandpass', 420, 150, 3.8, 0.36, 0.03);
        playNoiseBurst(ctx, distFilter, bufs.brown, now + 0.45, 1.35, 'bandpass', 220, 95, 2.6, 0.34, 0.12);
      }

      // 5. Towering water column roaring & crashing back onto the ocean surface
      playNoiseBurst(ctx, distFilter, bufs.white, now + 0.38, 2.85, 'lowpass', 920, 260, 0.65, 0.38 * scale, 0.32);
    } catch { /* ignore */ }
  }

  /**
   * Two-stage procedural BrahMos-style supersonic launch SFX (Android-speaker crisp, zero clipping):
   * Stage A (0ms - 110ms): Canister pop & ignition BURST (160Hz -> 36Hz waveshaper punch + 900Hz crack)
   * Stage B (70ms - 950ms): Supersonic air-cutting shriek (3200Hz -> 620Hz Doppler) + ramjet roar (280Hz -> 95Hz)
   */
  function playSupersonicLaunch() {
    const ctx = getCtx();
    const master = getMaster();
    const bufs = getBuffers();
    if (!ctx || !master || !bufs) return;
    try {
      const now = ctx.currentTime;
      const comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
      let dest = master;
      if (comp) {
        comp.threshold.setValueAtTime(-12, now);
        comp.knee.setValueAtTime(14, now);
        comp.ratio.setValueAtTime(6, now);
        comp.attack.setValueAtTime(0.003, now);
        comp.release.setValueAtTime(0.18, now);
        comp.connect(master);
        dest = comp;
      }
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.setValueAtTime(0, now);
        pan.pan.linearRampToValueAtTime(Math.random() < 0.5 ? -0.2 : 0.2, now + 0.65);
        pan.connect(dest);
        dest = pan;
      }

      // Stage A (0ms - 110ms): Heavy canister punch + crisp 900Hz burst pop
      const punch = ctx.createOscillator();
      const punchDrive = ctx.createWaveShaper(); punchDrive.curve = heavyDrive;
      const punchG = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(160, now);
      punch.frequency.exponentialRampToValueAtTime(36, now + 0.115);
      punchG.gain.setValueAtTime(0.001, now);
      punchG.gain.linearRampToValueAtTime(0.76, now + 0.006);
      punchG.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      punch.connect(punchDrive); punchDrive.connect(punchG); punchG.connect(dest);
      punch.start(now); punch.stop(now + 0.16);
      playNoiseBurst(ctx, dest, bufs.white, now, 0.095, 'bandpass', 900, 620, 1.5, 0.68, 0.003);

      // Stage B (70ms - 950ms): Supersonic air-cutting shriek (3200Hz -> 620Hz) + ramjet roar (280Hz -> 95Hz)
      const tB = now + 0.07;
      playNoiseBurst(ctx, dest, bufs.white, tB, 0.88, 'bandpass', 3200, 620, 3.6, 0.44, 0.018);
      playNoiseBurst(ctx, dest, bufs.white, tB + 0.02, 0.72, 'highpass', 2800, 900, 1.2, 0.16, 0.02);
      playNoiseBurst(ctx, dest, bufs.brown, tB, 0.92, 'lowpass', 280, 95, 1.0, 0.56, 0.035);
      const roar = ctx.createOscillator();
      const roarDrive = ctx.createWaveShaper(); roarDrive.curve = warmDrive;
      const roarG = ctx.createGain();
      roar.type = 'triangle';
      roar.frequency.setValueAtTime(112, tB);
      roar.frequency.exponentialRampToValueAtTime(42, tB + 0.82);
      roarG.gain.setValueAtTime(0.001, tB);
      roarG.gain.linearRampToValueAtTime(0.42, tB + 0.03);
      roarG.gain.exponentialRampToValueAtTime(0.001, tB + 0.88);
      roar.connect(roarDrive); roarDrive.connect(roarG); roarG.connect(dest);
      roar.start(tB); roar.stop(tB + 0.92);
    } catch { /* ignore transient audio error */ }
  }

  return { playLaunch, playSupersonicLaunch, playExplosion };
}
