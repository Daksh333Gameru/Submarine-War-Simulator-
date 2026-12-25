/**
 * Shared pre-baked Web Audio buffer helpers (peak normalization, buffer factory,
 * and zero-allocation playback with playbackRate jitter and auto-disconnect).
 */
export function normalizeBuffer(d: Float32Array, peakTarget = 0.88): void {
  let peak = 0;
  for (let i = 0; i < d.length; i++) {
    const a = Math.abs(d[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-4) {
    const s = peakTarget / peak;
    for (let i = 0; i < d.length; i++) d[i] *= s;
  }
}

export function bakeBuffer(
  ctx: AudioContext,
  durationSec: number,
  peakTarget: number,
  fill: (d: Float32Array, sr: number) => void
): AudioBuffer {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * durationSec), sr);
  const d = buf.getChannelData(0);
  fill(d, sr);
  normalizeBuffer(d, peakTarget);
  return buf;
}

export function playPrebaked(
  ctx: AudioContext,
  out: AudioNode,
  buf: AudioBuffer | null,
  gainVal: number,
  rateMin = 0.96,
  rateMax = 1.04
): { src: AudioBufferSourceNode; gain: GainNode } | null {
  if (!buf) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rateMin + Math.random() * (rateMax - rateMin);
  const gain = ctx.createGain();
  gain.gain.value = gainVal;
  src.connect(gain);
  gain.connect(out);
  src.onended = () => {
    try { src.disconnect(); gain.disconnect(); } catch { /* ignore */ }
  };
  src.start(ctx.currentTime);
  return { src, gain };
}
