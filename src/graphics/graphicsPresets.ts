import * as THREE from 'three';
import { safeStorage } from '../utils/safeStorage.js';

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
  usePlanarReflection: boolean;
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

export const GRAPHICS_PRESETS: Record<QualityTier, GraphicsPreset> = {
  low: {
    tier: 'low',
    oceanTier: 0,
    maxDpr: 0.9,
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowBias: 0,
    shadowNormalBias: 0,
    shadowRadius: 0,
    useEnvMap: false,
    envMapIntensity: 0.0,
    useDetailMaps: false,
    usePlanarReflection: false,
    usePostFx: false,
    useWaterPhysics: false,
    useVolumetricCones: false,
    particleBudget: 0.35,
    oceanSegs: 44,
    fogNear: 200,
    fogFar: 700,
    fogColor: 0x7aaed1,
    fogDensity: 0.0011,
    cameraFar: 1450,
    exposure: 1.04,
  },
  high: {
    tier: 'high',
    oceanTier: 1,
    maxDpr: 1.35,
    antialias: false,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowBias: -0.0005,
    shadowNormalBias: 0.03,
    shadowRadius: 2.0,
    useEnvMap: true,
    envMapIntensity: 0.55,
    useDetailMaps: true,
    usePlanarReflection: false,
    usePostFx: false,
    useWaterPhysics: true,
    useVolumetricCones: false,
    particleBudget: 0.7,
    oceanSegs: 104,
    fogNear: 280,
    fogFar: 1000,
    fogColor: 0x7aaed1,
    fogDensity: 0.0008,
    cameraFar: 2000,
    exposure: 1.1,
  },
  ultra: {
    tier: 'ultra',
    oceanTier: 2,
    maxDpr: 2.0,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowBias: -0.00035,
    shadowNormalBias: 0.02,
    shadowRadius: 2.8,
    useEnvMap: true,
    envMapIntensity: 1.0,
    useDetailMaps: true,
    usePlanarReflection: true,
    usePostFx: true,
    useWaterPhysics: true,
    useVolumetricCones: true,
    particleBudget: 1.0,
    oceanSegs: 152,
    fogNear: 380,
    fogFar: 1400,
    fogColor: 0x7aaed1,
    fogDensity: 0.00055,
    cameraFar: 2600,
    exposure: 1.14,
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
