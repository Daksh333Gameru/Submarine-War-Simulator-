import * as THREE from 'three';
import { getEquippedSkin, getSkinById, getSkinMaterialSet, type GunSkinId, type ReticleShape } from './gunSkins.ts';

const BASE_MAG_SIZE = 24;
const reticleTexCache = new Map<string, THREE.CanvasTexture>();
let defaultVentMat: THREE.MeshStandardMaterial | null = null;

function getDefaultVentMat(): THREE.MeshStandardMaterial {
  if (!defaultVentMat) defaultVentMat = new THREE.MeshStandardMaterial({ color: 0x13171d, roughness: 0.86, metalness: 0.14 });
  return defaultVentMat;
}

/**
 * Re-projects ExtrudeGeometry meter-scale UVs onto clean 0..1 box-projected coordinates
 * so procedural gun skin textures (stripes, camo, weave, kraken scales, Damascus) never
 * collapse to a tiny corner sample.
 */
export function normalizeBoxUvs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  if (!bb || !pos || !nrm) return geo;
  const sx = Math.max(0.01, bb.max.x - bb.min.x);
  const sy = Math.max(0.01, bb.max.y - bb.min.y);
  const sz = Math.max(0.01, bb.max.z - bb.min.z);
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) - bb.min.x;
    const py = pos.getY(i) - bb.min.y;
    const pz = pos.getZ(i) - bb.min.z;
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    let u = 0, v = 0;
    if (ax >= ay && ax >= az) { u = pz / sz; v = py / sy; }
    else if (ay >= ax && ay >= az) { u = px / sx; v = pz / sz; }
    else { u = px / sx; v = py / sy; }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Lazy-cached crisp 256px unlit glass optic reticle CanvasTexture.
 * Every shape aligns its exact aiming point 1:1 with the texture center (half, half).
 */
export function getReticleShapeTexture(shape: ReticleShape, colorCss: string): THREE.CanvasTexture {
  const key = `${shape}|${colorCss}`;
  const hit = reticleTexCache.get(key);
  if (hit) return hit;

  const s = 256, half = s * 0.5;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = colorCss; ctx.fillStyle = colorCss;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    if (shape === 'chevron') {
      // Tactical inverted-V with outer apex tip centered dead-on (half, half)
      ctx.shadowColor = colorCss; ctx.shadowBlur = 18;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(half - 46, half + 54);
      ctx.lineTo(half, half + 4);
      ctx.lineTo(half + 46, half + 54);
      ctx.stroke();
      ctx.shadowBlur = 6;
      ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.55; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(half - 40, half + 50);
      ctx.lineTo(half, half + 6);
      ctx.lineTo(half + 40, half + 50);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colorCss; ctx.lineWidth = 7; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(half, half + 56); ctx.lineTo(half, half + 84); ctx.stroke();
    } else if (shape === 'ring-dot') {
      // Crisp segmented thin outer ring + pinpoint center dot
      ctx.shadowColor = colorCss; ctx.shadowBlur = 18;
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(half, half, 66, 0.24, Math.PI * 0.5 - 0.16); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 66, Math.PI * 0.5 + 0.16, Math.PI - 0.24); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 66, Math.PI + 0.24, Math.PI * 1.5 - 0.16); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 66, Math.PI * 1.5 + 0.16, Math.PI * 2 - 0.24); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 13, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.72;
      ctx.beginPath(); ctx.arc(half, half, 5.5, 0, Math.PI * 2); ctx.fill();
    } else {
      // Crisp glowing center dot with soft radial halo
      const grad = ctx.createRadialGradient(half, half, 0, half, half, 56);
      grad.addColorStop(0.0, colorCss);
      grad.addColorStop(0.28, colorCss);
      grad.addColorStop(0.55, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.55; ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
      ctx.globalAlpha = 1; ctx.fillStyle = colorCss;
      ctx.shadowColor = colorCss; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.arc(half, half, 18, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.78;
      ctx.beginPath(); ctx.arc(half, half, 7.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  reticleTexCache.set(key, tex);
  return tex;
}

/** Returns live numeric perk multipliers for the currently equipped gun skin. */
export function getActiveSkinPerks() {
  const skin = getEquippedSkin();
  return {
    skinId: skin.id,
    magSize: BASE_MAG_SIZE + skin.perks.magBonus,
    recoilMult: skin.perks.recoilMult,
    swayMult: skin.perks.swayMult,
    adsReloadMult: skin.perks.adsReloadMult,
    staggerBonus: skin.perks.staggerBonus,
    headshotMult: skin.perks.headshotMult,
    coinBonusMult: skin.perks.coinBonusMult,
  };
}

/**
 * Unified tag-based skin applier across FPS carbine, 3D showcase, Escape Bay rack,
 * cutscenes, and Co-Op avatars. Uses userData.skinSlot (zero fragile child indices).
 */
export function applyGunSkin(carbineRoot: THREE.Object3D | null | undefined, skinId: string): void {
  if (!carbineRoot) return;
  const def = getSkinById(skinId);
  const mats = getSkinMaterialSet(def.id);
  const ventTarget = mats.ventMat || getDefaultVentMat();

  carbineRoot.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const slot = o.userData.skinSlot as string | undefined;
    if (!slot || slot === 'opticGlass') return;

    if (slot === 'receiver') mesh.material = mats.bodyMat;
    else if (slot === 'accent') mesh.material = mats.accentMat;
    else if (slot === 'mag') mesh.material = mats.magMat;
    else if (slot === 'grip') mesh.material = mats.gripMat;
    else if (slot === 'vents') mesh.material = ventTarget;
    else if (slot === 'reticle') {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.map = getReticleShapeTexture(def.reticleShape, def.reticleColor);
      mat.color.setHex(0xffffff);
      mat.toneMapped = false;
      mat.depthTest = true;
      mat.depthWrite = false;
      mat.transparent = true;
      mat.blending = THREE.AdditiveBlending;
      mat.needsUpdate = true;
      mesh.visible = true;
    } else if (slot === 'reticleLens3p') {
      const mat = mesh.material as THREE.MeshBasicMaterial;
      if (mat?.color) { mat.color.setHex(def.reticleHex); mat.needsUpdate = true; }
    }
  });
}

export const applySkinToFpsCarbine = applyGunSkin;
export const applySkinToThirdPersonCarbine = applyGunSkin;

export function disposeSkinApplier(): void {
  reticleTexCache.forEach((t) => t.dispose());
  reticleTexCache.clear();
  if (defaultVentMat) { defaultVentMat.dispose(); defaultVentMat = null; }
}

export type { GunSkinId };
