import * as THREE from 'three';
import type { QualityTier } from '../graphics/graphicsPresets.ts';
import { buildCloudSheetTexture } from './vfxTextures.ts';

export type VfxZone = 'exterior' | 'interior' | 'deck';

export interface VfxTierConfig {
  tier: QualityTier; poolRatio: number; smokeLifeScale: number;
  bulletWisps: number; bulletSparks: number; missileSmoke: number;
  missileDebris: number; missileSparks: number; waterGeyserPuffs: number;
  emissiveScale: number; emberTint: boolean; useShockwave: boolean;
  useSteamAndDust: boolean; ruinFlames: boolean; ruinDebrisCount: number;
  ruinOilSlick: boolean; ruinBreachGlow: number;
}

const VFX_CONFIGS: Record<QualityTier, VfxTierConfig> = {
  low: {
    tier: 'low', poolRatio: 0.35, smokeLifeScale: 0.65,
    bulletWisps: 2, bulletSparks: 2, missileSmoke: 5,
    missileDebris: 4, missileSparks: 4, waterGeyserPuffs: 5,
    emissiveScale: 1.0, emberTint: false, useShockwave: false,
    useSteamAndDust: false, ruinFlames: false, ruinDebrisCount: 0,
    ruinOilSlick: false, ruinBreachGlow: 1.0,
  },
  high: {
    tier: 'high', poolRatio: 0.70, smokeLifeScale: 1.0,
    bulletWisps: 3, bulletSparks: 5, missileSmoke: 8,
    missileDebris: 9, missileSparks: 10, waterGeyserPuffs: 9,
    emissiveScale: 1.15, emberTint: true, useShockwave: true,
    useSteamAndDust: true, ruinFlames: true, ruinDebrisCount: 4,
    ruinOilSlick: true, ruinBreachGlow: 1.8,
  },
  ultra: {
    tier: 'ultra', poolRatio: 1.0, smokeLifeScale: 1.45,
    bulletWisps: 4, bulletSparks: 9, missileSmoke: 14,
    missileDebris: 18, missileSparks: 20, waterGeyserPuffs: 14,
    emissiveScale: 1.65, emberTint: true, useShockwave: true,
    useSteamAndDust: true, ruinFlames: true, ruinDebrisCount: 6,
    ruinOilSlick: true, ruinBreachGlow: 3.1,
  },
};

let activeTier: QualityTier = 'low';
let activeZone: VfxZone = 'exterior';
let cloudSheetTex: THREE.CanvasTexture | null = null;
let cloudSheetRefs = 0;

export function syncVfxTier(tier: QualityTier): VfxTierConfig {
  activeTier = tier === 'ultra' ? 'ultra' : tier === 'high' ? 'high' : 'low';
  return VFX_CONFIGS[activeTier];
}
export function getVfxTierConfig(tier?: QualityTier): VfxTierConfig { return VFX_CONFIGS[tier ?? activeTier]; }
export function setVfxZone(zone: VfxZone): void { activeZone = zone; }
export function getVfxZone(): VfxZone { return activeZone; }
export function isExteriorVfxVisible(): boolean { return activeZone !== 'interior'; }
export function isInteriorVfxVisible(): boolean { return activeZone !== 'deck'; }

/** Acquires the single cached 256x256 2x2 procedural cloud sprite sheet (ref-counted). */
export function acquireCloudSheetTex(): THREE.CanvasTexture {
  cloudSheetRefs += 1;
  if (!cloudSheetTex) cloudSheetTex = buildCloudSheetTexture();
  return cloudSheetTex;
}
export function releaseCloudSheetTex(): void {
  cloudSheetRefs = Math.max(0, cloudSheetRefs - 1);
  if (cloudSheetRefs === 0 && cloudSheetTex) { cloudSheetTex.dispose(); cloudSheetTex = null; }
}

const _cFlash = new THREE.Color(0xfff4cf), _cFire = new THREE.Color(0xff6f18);
const _cEmber = new THREE.Color(0x522616), _cSmoke = new THREE.Color(0x1e2328), _cHaze = new THREE.Color(0x646e78);

/** Color-over-life curve: flash -> orange fireball -> charcoal smoke -> fading haze. */
export function sampleFireSmokeColor(t: number, out: THREE.Color, emberTint: boolean): THREE.Color {
  if (t < 0.08) return out.copy(_cFlash);
  if (t < 0.32) return out.lerpColors(_cFlash, _cFire, (t - 0.08) / 0.24);
  if (t < 0.56) return out.lerpColors(_cFire, emberTint ? _cEmber : _cSmoke, (t - 0.32) / 0.24);
  if (t < 0.80) return out.lerpColors(emberTint ? _cEmber : _cSmoke, _cSmoke, (t - 0.56) / 0.24);
  return out.lerpColors(_cSmoke, _cHaze, Math.min(1, (t - 0.80) / 0.20));
}

/** Single-draw-call ShaderMaterial for the 2x2 cloud atlas with per-instance alpha, tile & RGB. */
export function makeAtlasSpriteMat(tex: THREE.CanvasTexture, count: number, additive = false) {
  const alphas = new Float32Array(count), tiles = new Float32Array(count), colors = new Float32Array(count * 3);
  colors.fill(1);
  const alphaAttr = new THREE.InstancedBufferAttribute(alphas, 1);
  const tileAttr = new THREE.InstancedBufferAttribute(tiles, 1);
  const colorAttr = new THREE.InstancedBufferAttribute(colors, 3);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex } },
    vertexShader: `attribute float aAlpha; attribute float aTile; attribute vec3 aColor;
      varying vec2 vUv; varying float vAlpha; varying vec3 vColor;
      void main(){
        float col = mod(aTile, 2.0); float row = floor(aTile * 0.5);
        vUv = (uv * 0.5) + vec2(col * 0.5, row * 0.5); vAlpha = aAlpha; vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vAlpha; varying vec3 vColor;
      void main(){ vec4 t = texture2D(uMap, vUv); float a = t.a * vAlpha; if (a < 0.01) discard; gl_FragColor = vec4(t.rgb * vColor, a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  return { mat, alphas, tiles, colors, alphaAttr, tileAttr, colorAttr };
}
