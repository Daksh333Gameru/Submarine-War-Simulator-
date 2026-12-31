import * as THREE from 'three';
import { safeStorage } from '../utils/safeStorage.js';
import { OCEAN_COLORS, OCEAN_TIER_CONFIG } from './oceanConfig.ts';
import { syncNavalPbrTier } from '../materials/navalPbr.ts';
import { syncVfxTier } from '../fx/vfxQuality.ts';

export type QualityTier = 'low' | 'high' | 'ultra';

export const STORAGE_GFX_KEY = 'pelagic_cmd_gfx';
export const DEFAULT_QUALITY: QualityTier = 'low';

export interface GraphicsPreset {
  tier: QualityTier;
  oceanTier: 0 | 1 | 2;
  maxDpr: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowRadius: number;
  useEnvMap: boolean;
  envMapIntensity: number;
  useDetailMaps: boolean;
  usePostFx: boolean;
  useWaterPhysics: boolean;
  useVolumetricCones: boolean;
  particleBudget: number;
  oceanSegs: number;
  fogNear: number;
  fogFar: number;
  fogColor: number;
  fogDensity: number;
  cameraFar: number;
  exposure: number;
}

const L = OCEAN_TIER_CONFIG.low;
const H = OCEAN_TIER_CONFIG.high;
const U = OCEAN_TIER_CONFIG.ultra;

export const GRAPHICS_PRESETS: Record<QualityTier, GraphicsPreset> = {
  low: {
    tier: 'low',
    oceanTier: L.oceanTier,
    maxDpr: L.maxDpr,
    antialias: L.antialias,
    shadowsEnabled: L.shadowsEnabled,
    shadowMapSize: L.shadowMapSize,
    shadowBias: 0,
    shadowNormalBias: 0,
    shadowRadius: 0,
    useEnvMap: false,
    envMapIntensity: 0.0,
    useDetailMaps: false,
    usePostFx: false,
    useWaterPhysics: false,
    useVolumetricCones: false,
    particleBudget: L.splashPoolRatio,
    oceanSegs: L.oceanSegs,
    fogNear: L.fogNear,
    fogFar: L.fogFar,
    fogColor: OCEAN_COLORS.skyHorizon,
    fogDensity: 0.0009,
    cameraFar: L.cameraFar,
    exposure: L.exposure,
  },
  high: {
    tier: 'high',
    oceanTier: H.oceanTier,
    maxDpr: H.maxDpr,
    antialias: H.antialias,
    shadowsEnabled: H.shadowsEnabled,
    shadowMapSize: H.shadowMapSize,
    shadowBias: -0.0005,
    shadowNormalBias: 0.03,
    shadowRadius: 2.0,
    useEnvMap: true,
    envMapIntensity: 0.55,
    useDetailMaps: true,
    usePostFx: false,
    useWaterPhysics: true,
    useVolumetricCones: false,
    particleBudget: H.splashPoolRatio,
    oceanSegs: H.oceanSegs,
    fogNear: H.fogNear,
    fogFar: H.fogFar,
    fogColor: OCEAN_COLORS.skyHorizon,
    fogDensity: 0.00065,
    cameraFar: H.cameraFar,
    exposure: H.exposure,
  },
  ultra: {
    tier: 'ultra',
    oceanTier: U.oceanTier,
    maxDpr: U.maxDpr,
    antialias: U.antialias,
    shadowsEnabled: U.shadowsEnabled,
    shadowMapSize: U.shadowMapSize,
    shadowBias: -0.00035,
    shadowNormalBias: 0.02,
    shadowRadius: 2.8,
    useEnvMap: true,
    envMapIntensity: 1.0,
    useDetailMaps: true,
    usePostFx: true,
    useWaterPhysics: true,
    useVolumetricCones: true,
    particleBudget: U.splashPoolRatio,
    oceanSegs: U.oceanSegs,
    fogNear: U.fogNear,
    fogFar: U.fogFar,
    fogColor: OCEAN_COLORS.skyHorizon,
    fogDensity: 0.00048,
    cameraFar: U.cameraFar,
    exposure: U.exposure,
  },
};

/** Strictly defaults to 'low' when no saved preference exists. */
export function normalizeQuality(raw: unknown): QualityTier {
  if (raw === 'ultra') return 'ultra';
  if (raw === 'high') return 'high';
  return 'low';
}

export function getSavedQuality(): QualityTier {
  try {
    return normalizeQuality(safeStorage.getItem(STORAGE_GFX_KEY));
  } catch {
    return DEFAULT_QUALITY;
  }
}

export function getGraphicsPreset(quality: unknown): GraphicsPreset {
  return GRAPHICS_PRESETS[normalizeQuality(quality)];
}

export function getEffectiveDpr(quality: QualityTier, isSoftwareGl = false): number {
  if (isSoftwareGl) return Math.min(window.devicePixelRatio || 1, 1.0);
  const preset = GRAPHICS_PRESETS[quality];
  return Math.min(window.devicePixelRatio || 1, preset.maxDpr);
}

/** True when switching between Ultra (antialias:true) and Low/High (antialias:false). */
export function needsAntialiasReload(bootQuality: QualityTier, activeQuality: QualityTier): boolean {
  return GRAPHICS_PRESETS[bootQuality].antialias !== GRAPHICS_PRESETS[activeQuality].antialias;
}

/**
 * Updates directional/spot light shadow map size cleanly at runtime:
 * disposes old shadow.map (sets null) and forces renderer.shadowMap.needsUpdate.
 */
export function applyShadowPreset(
  renderer: THREE.WebGLRenderer,
  light: THREE.DirectionalLight | THREE.SpotLight,
  preset: GraphicsPreset,
  forceSize?: number
): void {
  const targetSize = forceSize ?? preset.shadowMapSize;
  const wantCast = preset.shadowsEnabled && targetSize > 0;
  const sizeChanged = light.shadow.mapSize.x !== targetSize || light.shadow.mapSize.y !== targetSize;

  light.castShadow = wantCast;
  if (wantCast) {
    light.shadow.bias = preset.shadowBias;
    light.shadow.normalBias = preset.shadowNormalBias;
    light.shadow.radius = preset.shadowRadius;
    if (sizeChanged || !light.shadow.map) {
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
      light.shadow.mapSize.set(targetSize, targetSize);
      renderer.shadowMap.needsUpdate = true;
    }
  } else if (light.shadow.map) {
    light.shadow.map.dispose();
    light.shadow.map = null;
  }
}

interface PbrBackup {
  bumpMap: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  clearcoat?: number;
}

/**
 * Applies envMapIntensity and toggles PBR bump/normal/roughness detail maps
 * across a scene or group without reallocating materials or leaking textures.
 */
export function applyMaterialQuality(root: THREE.Object3D, preset: GraphicsPreset): void {
  syncNavalPbrTier(preset.tier);
  syncVfxTier(preset.tier);
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i] as THREE.MeshStandardMaterial & {
        clearcoat?: number;
        envMapIntensity?: number;
      };
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (!('isMeshStandardMaterial' in m) && !('isMeshPhysicalMaterial' in m)) continue;
      if (m.userData?.managedByNavalPbr) continue;

      if (typeof m.envMapIntensity === 'number') {
        m.envMapIntensity = preset.envMapIntensity;
      }

      const ud = m.userData as { pbrBackup?: PbrBackup; pbrEnabled?: boolean };
      if (!ud.pbrBackup) {
        if (!m.bumpMap && !m.normalMap && !m.roughnessMap) continue;
        ud.pbrBackup = {
          bumpMap: m.bumpMap || null,
          normalMap: m.normalMap || null,
          roughnessMap: m.roughnessMap || null,
          clearcoat: typeof m.clearcoat === 'number' ? m.clearcoat : undefined,
        };
        ud.pbrEnabled = true;
      }

      const backup = ud.pbrBackup;
      const wantDetail = preset.useDetailMaps;
      if (ud.pbrEnabled !== wantDetail) {
        ud.pbrEnabled = wantDetail;
        m.bumpMap = wantDetail ? backup.bumpMap : null;
        m.normalMap = wantDetail ? backup.normalMap : null;
        m.roughnessMap = wantDetail ? backup.roughnessMap : null;
        if (typeof backup.clearcoat === 'number') {
          m.clearcoat = wantDetail ? (preset.tier === 'ultra' ? backup.clearcoat : backup.clearcoat * 0.65) : 0;
        }
        m.needsUpdate = true;
      } else if (wantDetail && typeof backup.clearcoat === 'number') {
        m.clearcoat = preset.tier === 'ultra' ? backup.clearcoat : backup.clearcoat * 0.65;
      }
    }
  });
}
