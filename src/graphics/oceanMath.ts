export const HORIZON_FOG_HEX = 0x7aaed1; // Natural ocean-horizon sky blue (never blinding white)

export interface FogRange {
  near: number;
  far: number;
}

export const FOG_RANGES: Record<'low' | 'high' | 'ultra', FogRange> = {
  low: { near: 200, far: 700 },
  high: { near: 280, far: 1000 },
  ultra: { near: 380, far: 1400 },
};

/** 6 multi-directional Gerstner waves shared identically with oceanShader.ts GLSL. */
export interface GerstnerWave {
  dx: number;
  dz: number;
  amp: number;
  freq: number;
  speed: number;
  steep: number;
}

export const GERSTNER_WAVES: readonly GerstnerWave[] = [
  { dx: 0.85, dz: 0.52, amp: 0.44, freq: 0.056, speed: 1.18, steep: 0.34 },
  { dx: -0.62, dz: 0.78, amp: 0.28, freq: 0.094, speed: 1.54, steep: 0.30 },
  { dx: 0.38, dz: -0.92, amp: 0.17, freq: 0.148, speed: 1.98, steep: 0.26 },
  { dx: -0.94, dz: -0.34, amp: 0.11, freq: 0.225, speed: 2.42, steep: 0.22 },
  { dx: 0.72, dz: -0.69, amp: 0.065, freq: 0.345, speed: 2.95, steep: 0.18 },
  { dx: -0.24, dz: 0.97, amp: 0.042, freq: 0.495, speed: 3.45, steep: 0.16 },
];

/**
 * Shared wave height matching GLSL oceanShader.ts (tier: 0=2 waves, 1=4 waves, 2=6 waves).
 * Uses zero allocations.
 */
export function getWaveHeight(x: number, z: number, time: number, tier: 0 | 1 | 2 = 2): number {
  const count = tier === 0 ? 2 : tier === 1 ? 4 : 6;
  let y = 0;
  for (let i = 0; i < count; i++) {
    const w = GERSTNER_WAVES[i];
    const phase = (x * w.dx + z * w.dz) * w.freq + time * w.speed;
    y += Math.sin(phase) * w.amp;
  }
  return y;
}

export interface BuoyancyResult {
  heave: number;
  pitch: number;
  roll: number;
}

/**
 * Samples bow, stern, port, and starboard wave heights to produce gentle,
 * aim-safe heave, pitch, and roll for surfaced submarines and warships.
 * Mutates `out` in place (zero per-frame allocations).
 */
export function sampleHullBuoyancy(
  x: number,
  z: number,
  heading: number,
  halfLen: number,
  halfBeam: number,
  time: number,
  tier: 0 | 1 | 2,
  out: BuoyancyResult
): BuoyancyResult {
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  // Canonical forward = -Z rotated by heading
  const fx = -sinH, fz = -cosH;
  const rx = cosH, rz = -sinH;

  const hBow = getWaveHeight(x + fx * halfLen, z + fz * halfLen, time, tier);
  const hStern = getWaveHeight(x - fx * halfLen, z - fz * halfLen, time, tier);
  const hPort = getWaveHeight(x - rx * halfBeam, z - rz * halfBeam, time, tier);
  const hStbd = getWaveHeight(x + rx * halfBeam, z + rz * halfBeam, time, tier);

  const scale = tier === 0 ? 0.55 : tier === 1 ? 0.78 : 1.0;
  out.heave = (hBow + hStern + hPort + hStbd) * 0.25;
  out.pitch = Math.atan2(hBow - hStern, Math.max(1, halfLen * 2)) * 0.62 * scale;
  out.roll = Math.atan2(hPort - hStbd, Math.max(1, halfBeam * 2)) * 0.55 * scale;
  return out;
}
