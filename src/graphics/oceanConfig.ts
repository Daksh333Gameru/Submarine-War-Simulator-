import * as THREE from 'three';

export type OceanQualityTier = 'low' | 'high' | 'ultra';

/** Shared sunlight direction (normalized) for sky dome, ocean shader, and directional light. */
export const SUN_DIRECTION = new THREE.Vector3(0.42, 0.54, -0.73).normalize();

/** Exact daytime ocean sky, fog, and water color palette. */
export const OCEAN_COLORS = {
  skyZenith: 0x1d5fa3,     // Crisp ocean sky blue
  skyMid: 0x5b9bd5,        // Mid sky blue
  skyHorizon: 0xa8d4f0,    // Bright light-blue sea haze (NEVER dull grey or solid white)
  underwaterFog: 0x052c47, // Deep underwater navy-teal
  deepTrough: 0x03223f,    // Abyssal deep trough color
  bodyBlue: 0x094e7a,      // Sunlit body ocean blue
  sssCrest: 0x169db0,      // Subsurface backlit crest glow (teal-emerald)
  skyReflect: 0x6eb4e6,    // Analytical sky reflection tint
  sunSparkle: 0xfff5d6,    // Warm sun sparkle highlight
  foamWhite: 0xeef7fc,     // Crisp seafoam white
} as const;

export const HORIZON_FOG_HEX = OCEAN_COLORS.skyHorizon;
export const UNDERWATER_FOG_HEX = OCEAN_COLORS.underwaterFog;
export const UNDERWATER_FOG_NEAR = 12;
export const UNDERWATER_FOG_FAR = 110;
export const UNDERWATER_SWITCH_Y = -0.2;

export const OCEAN_SIZE = 3200;
export const FRESNEL_MIN = 0.04;
export const FRESNEL_MAX = 0.52;

export interface OceanTierConfig {
  oceanTier: 0 | 1 | 2;
  waveCount: 2 | 4 | 6;
  oceanSegs: number;
  fogNear: number;
  fogFar: number;
  maxDpr: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  splashPoolRatio: number;
  cameraFar: number;
  exposure: number;
}

export const OCEAN_TIER_CONFIG: Record<OceanQualityTier, OceanTierConfig> = {
  low: {
    oceanTier: 0,
    waveCount: 2,
    oceanSegs: 56,
    fogNear: 220,
    fogFar: 850,
    maxDpr: 0.9,
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 0,
    splashPoolRatio: 0.35,
    cameraFar: 1600,
    exposure: 1.04,
  },
  high: {
    oceanTier: 1,
    waveCount: 4,
    oceanSegs: 96,
    fogNear: 320,
    fogFar: 1200,
    maxDpr: 1.35,
    antialias: false,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    splashPoolRatio: 0.7,
    cameraFar: 2200,
    exposure: 1.08,
  },
  ultra: {
    oceanTier: 2,
    waveCount: 6,
    oceanSegs: 140,
    fogNear: 450,
    fogFar: 1600,
    maxDpr: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    splashPoolRatio: 1.0,
    cameraFar: 2800,
    exposure: 1.12,
  },
};

/** Helper to write a hex color as normalized sRGB (0..1) into a THREE.Vector3 (zero alloc). */
export function hexToSrgbVec3(hex: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255);
  return out;
}

/** Converts a linear THREE.Color into normalized sRGB Vector3 without allocating. */
export function colorToSrgbVec3(color: THREE.Color, out: THREE.Vector3): THREE.Vector3 {
  const c = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055);
  out.set(c(color.r), c(color.g), c(color.b));
  return out;
}
