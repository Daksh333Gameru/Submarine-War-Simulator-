import * as THREE from 'three';
import { getEquippedSkin, getSkinById, getSkinMaterialSet, type GunSkinId, type ReticleShape } from './gunSkins.ts';
import { getTacticalFabricMat } from '../materials/navalPbr.ts';

const BASE_MAG_SIZE = 24;
const reticleTexCache = new Map<string, THREE.CanvasTexture>();
let defaultVentMat: THREE.MeshStandardMaterial | null = null;

function getDefaultVentMat(): THREE.MeshStandardMaterial {
  if (!defaultVentMat) defaultVentMat = getTacticalFabricMat({ color: 0x151a20, roughness: 0.84, metalness: 0.12 });
  return defaultVentMat;
}

/** Lazy-cached razor-sharp glass optic reticle CanvasTexture (dot / chevron / ring-dot). */
export function getReticleShapeTexture(shape: ReticleShape, colorCss: string): THREE.CanvasTexture {
  const key = `${shape}|${colorCss}`;
  const hit = reticleTexCache.get(key);
  if (hit) return hit;

  const s = 128, half = s * 0.5;
  const c = document.createElement('canvas'); c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = colorCss; ctx.fillStyle = colorCss;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = colorCss; ctx.shadowBlur = 10;
    if (shape === 'chevron') {
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(half - 28, half + 20); ctx.lineTo(half, half - 14); ctx.lineTo(half + 28, half + 20);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(half, half + 18); ctx.lineTo(half, half + 38); ctx.stroke();
    } else if (shape === 'ring-dot') {
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(half, half, 34, 0.25, Math.PI * 0.5 - 0.18); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 34, Math.PI * 0.5 + 0.18, Math.PI - 0.25); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 34, Math.PI + 0.25, Math.PI * 1.5 - 0.18); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 34, Math.PI * 1.5 + 0.18, Math.PI * 2 - 0.25); ctx.stroke();
      ctx.beginPath(); ctx.arc(half, half, 7.5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(half, half, 11, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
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

/** Applies the specified skin PBR materials + glowing reticle shape/color onto the FPS carbine rig. */
export function applySkinToFpsCarbine(carbineRoot: THREE.Group | null | undefined, skinId: string): void {
  if (!carbineRoot) return;
  const gun = carbineRoot.children[0];
  if (!gun) return;
  const def = getSkinById(skinId);
  const mats = getSkinMaterialSet(def.id);
  const ventTarget = mats.ventMat || getDefaultVentMat();

  const ch = gun.children;
  // 0..7 rail lugs -> accentMat; 8..10 side vent slots -> molten emissive on Crimson Kraken
  for (let i = 0; i <= 7; i++) {
    const m = ch[i] as THREE.Mesh | undefined;
    if (m?.isMesh) m.material = mats.accentMat;
  }
  for (let i = 8; i <= 10; i++) {
    const m = ch[i] as THREE.Mesh | undefined;
    if (m?.isMesh) m.material = ventTarget;
  }
  // Exact playerViewmodel.ts layout: 11 upper, 12 lower, 13 railBase, 14 handguard, 15 barrel, 16 brakeRing, 17 magGrp, 18 dropMag, 19 boltHandle, 22 stock, 23 optic.root
  const assign = (idx: number, mat: THREE.Material) => {
    const obj = ch[idx] as THREE.Mesh | undefined;
    if (obj?.isMesh) obj.material = mat;
  };
  assign(11, mats.bodyMat);
  assign(13, mats.accentMat);
  assign(14, mats.bodyMat);
  assign(15, mats.accentMat);
  assign(16, mats.accentMat);
  const magGrp = ch[17];
  if (magGrp && (magGrp.children[0] as THREE.Mesh)?.isMesh) (magGrp.children[0] as THREE.Mesh).material = mats.bodyMat;
  assign(18, mats.bodyMat);
  assign(19, mats.boltMat);
  assign(22, mats.bodyMat);

  // Swap glass optic reticle color & shape (Dot / Chevron / Ring-Dot) dead-center
  const opticRoot = ch[23];
  if (opticRoot) {
    opticRoot.traverse((o) => {
      if (o.userData.isReticleHalo && (o as THREE.Sprite).isSprite) {
        const mat = (o as THREE.Sprite).material as THREE.SpriteMaterial;
        mat.color.setHex(def.reticleHex);
      } else if (o.userData.isReticleCore && (o as THREE.Mesh).isMesh) {
        const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.color.setHex(def.reticleHex);
        o.visible = def.reticleShape === 'dot';
      } else if (o.userData.isReticleShape && (o as THREE.Mesh).isMesh) {
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        if (def.reticleShape === 'dot') {
          mesh.visible = false;
        } else {
          mesh.visible = true;
          mat.map = getReticleShapeTexture(def.reticleShape, def.reticleColor);
          mat.color.setHex(0xffffff);
          mat.needsUpdate = true;
        }
      }
    });
  }
}

/** Applies the specified skin PBR materials onto any thirdPersonCarbine.ts root (Escape Bay rack & Co-Op avatars). */
export function applySkinToThirdPersonCarbine(carbineRoot: THREE.Group | null | undefined, skinId: string): void {
  if (!carbineRoot) return;
  const def = getSkinById(skinId);
  const mats = getSkinMaterialSet(def.id);
  const ch = carbineRoot.children;
  // thirdPersonCarbine.ts: 0 rec, 1 hg, 2 rail, 3 barrel, 4 mag, 5 stock, 6 grip, 7 optic, 8 lens
  const assign = (idx: number, mat: THREE.Material) => {
    const m = ch[idx] as THREE.Mesh | undefined;
    if (m?.isMesh) m.material = mat;
  };
  assign(0, mats.bodyMat);
  assign(1, mats.bodyMat);
  assign(2, mats.accentMat);
  assign(3, mats.boltMat);
  assign(4, mats.bodyMat);
  assign(5, mats.bodyMat);
  assign(7, mats.accentMat);
  const lens = ch[8] as THREE.Mesh | undefined;
  if (lens?.isMesh && (lens.material as THREE.MeshBasicMaterial)?.color) {
    (lens.material as THREE.MeshBasicMaterial).color.setHex(def.reticleHex);
  }
}

/** Disposes cached reticle CanvasTextures (call on full app teardown). */
export function disposeSkinApplier(): void {
  reticleTexCache.forEach((t) => t.dispose());
  reticleTexCache.clear();
  defaultVentMat = null;
}

export type { GunSkinId };
