import * as THREE from 'three';

const SPARK_COUNT = 72;
const CELEBRATE_DUR = 1.4;

export interface UpgradeCelebrateDeps {
  scene: THREE.Scene;
  parentEl: HTMLElement;
  particleTex: THREE.Texture;
  getAudioCtx: () => AudioContext | null;
  getAudioOut: () => AudioNode | null;
  isMuted: () => boolean;
}

export interface UpgradeCelebrateApi {
  trigger: (worldPos: THREE.Vector3, title: string, newLevel: number, masterPerkName?: string) => void;
  update: (dt: number) => void;
  reset: () => void;
  dispose: () => void;
}

/**
 * 1.4s Clash-of-Clans upgrade celebration:
 * - Pre-allocated 72-spark golden-amber welding burst (zero per-frame alloc)
 * - Expanding translucent white ocean surface ripple ring
 * - Synthesized hydraulic hiss -> heavy bolt/anvil thud -> rising chime on singleton AudioContext
 * - Android haptic tap + pop banner toast (with gold flare on Lv 5)
 */
export function createUpgradeCelebrateFx(deps: UpgradeCelebrateDeps): UpgradeCelebrateApi {
  const { scene, parentEl, particleTex, getAudioCtx, getAudioOut, isMuted } = deps;

  // 1. Pooled welding spark Points
  const positions = new Float32Array(SPARK_COUNT * 3);
  const velX = new Float32Array(SPARK_COUNT);
  const velY = new Float32Array(SPARK_COUNT);
  const velZ = new Float32Array(SPARK_COUNT);
  const sparkLife = new Float32Array(SPARK_COUNT);
  for (let i = 0; i < SPARK_COUNT; i++) positions[i * 3 + 1] = -9999;

  const sparkGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  sparkGeo.setAttribute('position', posAttr);
  const sparkMat = new THREE.PointsMaterial({
    map: particleTex, color: 0xffc845, size: 0.72, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false; sparks.visible = false;
  scene.add(sparks);

  // 2. Expanding ocean surface ripple ring (zero runtime lights)
  const ringGeo = new THREE.RingGeometry(1.1, 2.2, 40);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xeef9ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
  });
  const rippleRing = new THREE.Mesh(ringGeo, ringMat);
  rippleRing.visible = false;
  rippleRing.renderOrder = 3;
  scene.add(rippleRing);

  // 3. Pop banner DOM toast
  const bannerEl = document.createElement('div');
  bannerEl.className = 'pointer-events-none fixed left-1/2 top-[max(3.6rem,calc(env(safe-area-inset-top)+3.2rem))] -translate-x-1/2 z-[62] hidden px-4 py-1.5 rounded-xl border shadow-2xl text-center whitespace-nowrap transition-transform duration-200';
  const titleEl = document.createElement('div');
  titleEl.className = 'font-display text-sm sm:text-base font-bold uppercase tracking-[0.1em]';
  const subEl = document.createElement('div');
  subEl.className = 'hidden font-telemetry text-[10px] sm:text-[11px] font-bold text-amber-200 mt-0.5';
  bannerEl.append(titleEl, subEl);
  parentEl.appendChild(bannerEl);

  let noiseBuf: AudioBuffer | null = null;
  let timer = -1;
  let hideBannerTimer = 0;

  function playLayeredAudio(isMax: boolean) {
    if (isMuted()) return;
    const ctx = getAudioCtx(), out = getAudioOut();
    if (!ctx || !out || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    try {
      // Hydraulic hiss (bandpass noise sweep 2800 -> 900 Hz)
      if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
        const len = Math.floor(ctx.sampleRate * 0.25);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const hiss = ctx.createBufferSource(); hiss.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(2800, t); bp.frequency.exponentialRampToValueAtTime(900, t + 0.18);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.001, t); hg.gain.linearRampToValueAtTime(0.14, t + 0.02); hg.gain.exponentialRampToValueAtTime(0.001, t + 0.20);
      hiss.connect(bp); bp.connect(hg); hg.connect(out);
      hiss.start(t); hiss.stop(t + 0.22);

      // Heavy metallic bolt / anvil thud
      const tHit = t + 0.12;
      const thud = ctx.createOscillator(); thud.type = 'triangle';
      thud.frequency.setValueAtTime(190, tHit); thud.frequency.exponentialRampToValueAtTime(48, tHit + 0.22);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.001, tHit); tg.gain.linearRampToValueAtTime(0.32, tHit + 0.008); tg.gain.exponentialRampToValueAtTime(0.001, tHit + 0.26);
      thud.connect(tg); tg.connect(out); thud.start(tHit); thud.stop(tHit + 0.28);

      const clang = ctx.createOscillator(); clang.type = 'square';
      clang.frequency.setValueAtTime(1320, tHit); clang.frequency.exponentialRampToValueAtTime(640, tHit + 0.11);
      const cbp = ctx.createBiquadFilter(); cbp.type = 'bandpass'; cbp.frequency.value = 1480; cbp.Q.value = 3.2;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, tHit); cg.gain.linearRampToValueAtTime(0.11, tHit + 0.005); cg.gain.exponentialRampToValueAtTime(0.001, tHit + 0.14);
      clang.connect(cbp); cbp.connect(cg); cg.connect(out); clang.start(tHit); clang.stop(tHit + 0.16);

      // Rising victorious chime triad (+ gold octave sparkle at Lv 5)
      const notes = isMax ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i++) {
        const nt = t + 0.20 + i * 0.075;
        const osc = ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], nt);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.001, nt); og.gain.linearRampToValueAtTime(isMax ? 0.16 : 0.12, nt + 0.015);
        og.gain.exponentialRampToValueAtTime(0.001, nt + 0.42);
        osc.connect(og); og.connect(out); osc.start(nt); osc.stop(nt + 0.46);
      }
    } catch { /* ignore audio errors on locked contexts */ }
  }

  function trigger(worldPos: THREE.Vector3, title: string, newLevel: number, masterPerkName?: string) {
    timer = 0;
    const isMax = newLevel >= 5;

    // Seed golden welding sparks radiating upward & outward off attachment seam
    for (let i = 0; i < SPARK_COUNT; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3.2 + Math.random() * 8.5;
      positions[i * 3] = worldPos.x + (Math.random() - 0.5) * 1.4;
      positions[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 1.4;
      velX[i] = Math.cos(ang) * spd;
      velY[i] = 2.5 + Math.random() * 6.5;
      velZ[i] = Math.sin(ang) * spd;
      sparkLife[i] = 0.45 + Math.random() * 0.65;
    }
    posAttr.needsUpdate = true;
    sparkMat.color.setHex(isMax ? 0xffe066 : 0xffb830);
    sparkMat.opacity = 1.0;
    sparks.visible = true;

    // Center expanding ocean ripple ring at waterline under attachment
    rippleRing.position.set(worldPos.x, 0.25, worldPos.z);
    rippleRing.scale.setScalar(1.0);
    ringMat.color.setHex(isMax ? 0xffe89e : 0xeef9ff);
    ringMat.opacity = 0.72;
    rippleRing.visible = true;

    // Audio + haptic tap
    playLayeredAudio(isMax);
    try { navigator.vibrate?.(40); } catch { /* ignore */ }

    // Pop banner toast
    window.clearTimeout(hideBannerTimer);
    bannerEl.style.borderColor = isMax ? 'rgba(251,191,36,0.92)' : 'rgba(56,189,248,0.85)';
    bannerEl.style.background = isMax ? 'rgba(52,32,4,0.94)' : 'rgba(4,24,42,0.94)';
    titleEl.style.color = isMax ? '#fde047' : '#e0f2fe';
    titleEl.textContent = `${title.toUpperCase()} · LEVEL ${newLevel}!`;
    if (isMax && masterPerkName) {
      subEl.textContent = `★ MASTER PERK UNLOCKED: ${masterPerkName}`;
      subEl.classList.remove('hidden');
    } else subEl.classList.add('hidden');
    bannerEl.classList.remove('hidden');
    bannerEl.style.transform = 'translateX(-50%) scale(0.84)';
    void bannerEl.offsetWidth;
    bannerEl.style.transform = 'translateX(-50%) scale(1.0)';
    hideBannerTimer = window.setTimeout(() => bannerEl.classList.add('hidden'), Math.round(CELEBRATE_DUR * 1000));
  }

  function update(dt: number) {
    if (timer < 0) return;
    timer += dt;
    const u = Math.min(1, timer / CELEBRATE_DUR);

    // Update welding sparks
    for (let i = 0; i < SPARK_COUNT; i++) {
      if (sparkLife[i] <= 0) { positions[i * 3 + 1] = -9999; continue; }
      sparkLife[i] -= dt;
      velY[i] -= 14.5 * dt;
      positions[i * 3] += velX[i] * dt;
      positions[i * 3 + 1] += velY[i] * dt;
      positions[i * 3 + 2] += velZ[i] * dt;
    }
    posAttr.needsUpdate = true;
    sparkMat.opacity = Math.max(0, 1 - u * 1.15);

    // Update expanding ocean ripple ring
    rippleRing.scale.setScalar(1.0 + u * 11.5);
    ringMat.opacity = Math.max(0, (1 - u) * 0.72);

    if (timer >= CELEBRATE_DUR) {
      timer = -1; sparks.visible = false; rippleRing.visible = false;
    }
  }

  function reset() {
    timer = -1; sparks.visible = false; rippleRing.visible = false;
    window.clearTimeout(hideBannerTimer); bannerEl.classList.add('hidden');
  }

  function dispose() {
    reset();
    scene.remove(sparks, rippleRing);
    sparkGeo.dispose(); sparkMat.dispose();
    ringGeo.dispose(); ringMat.dispose();
    bannerEl.remove();
  }

  return { trigger, update, reset, dispose };
}
