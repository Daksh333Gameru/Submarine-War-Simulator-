import { HORIZON_FOG_HEX, OCEAN_TIER_CONFIG, UNDERWATER_FOG_HEX } from './oceanConfig.ts';

export { HORIZON_FOG_HEX, UNDERWATER_FOG_HEX };

export interface FogRange {
  near: number;
  far: number;
}

export const FOG_RANGES: Record<'low' | 'high' | 'ultra', FogRange> = {
  low: { near: OCEAN_TIER_CONFIG.low.fogNear, far: OCEAN_TIER_CONFIG.low.fogFar },
  high: { near: OCEAN_TIER_CONFIG.high.fogNear, far: OCEAN_TIER_CONFIG.high.fogFar },
  ultra: { near: OCEAN_TIER_CONFIG.ultra.fogNear, far: OCEAN_TIER_CONFIG.ultra.fogFar },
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
  { dx: 0.85, dz: 0.52, amp: 0.44, freq: 0.052, speed: 1.14, steep: 0.34 },
  { dx: -0.62, dz: 0.78, amp: 0.28, freq: 0.089, speed: 1.49, steep: 0.30 },
  { dx: 0.38, dz: -0.92, amp: 0.17, freq: 0.145, speed: 1.90, steep: 0.26 },
  { dx: -0.94, dz: -0.34, amp: 0.11, freq: 0.220, speed: 2.34, steep: 0.22 },
  { dx: 0.72, dz: -0.69, amp: 0.065, freq: 0.335, speed: 2.88, steep: 0.18 },
  { dx: -0.24, dz: 0.97, amp: 0.042, freq: 0.485, speed: 3.42, steep: 0.16 },
];

/**
 * Shared Gerstner wave height matching oceanShader.ts GLSL vertex displacement.
 * Tier: 0 (Low) = 2 waves, 1 (High) = 4 waves, 2 (Ultra) = 6 waves.
 * Zero allocations.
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
  const fx = -sinH;
  const fz = -cosH;
  const rx = cosH;
  const rz = -sinH;

  const hBow = getWaveHeight(x + fx * halfLen, z + fz * halfLen, time, tier);
  const hStern = getWaveHeight(x - fx * halfLen, z - fz * halfLen, time, tier);
  const hPort = getWaveHeight(x - rx * halfBeam, z - rz * halfBeam, time, tier);
  const hStbd = getWaveHeight(x + rx * halfBeam, z + rz * halfBeam, time, tier);

  const scale = tier === 0 ? 0.5 : tier === 1 ? 0.78 : 1.0;
  out.heave = (hBow + hStern + hPort + hStbd) * 0.25;
  out.pitch = Math.atan2(hBow - hStern, Math.max(1, halfLen * 2)) * 0.6 * scale;
  out.roll = Math.atan2(hPort - hStbd, Math.max(1, halfBeam * 2)) * 0.52 * scale;
  return out;
}
