import * as THREE from 'three';
import { getGunmetalMat } from '../materials/navalPbr.ts';

/**
 * Slim curved open-frame reflex red-dot optic for the first-person carbine.
 * - Beveled gunmetal aluminum mount & curved top arch using shared navalPbr.ts maps.
 * - See-through blue-tinted AR glass lens (opacity ~0.16, roughness 0.08, depthWrite: false).
 * - Razor-sharp glowing red dot exported 1:1 in gun-local space for ADS alignment.
 */

export const OPTIC_MOUNT_Y = 0.062;
export const OPTIC_MOUNT_Z = 0.015;
export const OPTIC_WINDOW_Y = 0.030;
export const OPTIC_LENS_Z = 0.012;

export const OPTIC_DOT_GUN_X = 0;
export const OPTIC_DOT_GUN_Y = OPTIC_MOUNT_Y + OPTIC_WINDOW_Y; // 0.092
export const OPTIC_DOT_GUN_Z = OPTIC_MOUNT_Z + OPTIC_LENS_Z;   // 0.027

export interface RifleOpticModel {
  root: THREE.Group;
  setAdsWeight: (w: number) => void;
  dispose: () => void;
}

function makeBevelBox(w: number, h: number, d: number, bevel = 0.002): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - bevel;
  const hh = h * 0.5 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.001, d - bevel * 2),
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createRedDotHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255,48,48,0.95)');
    grad.addColorStop(0.18, 'rgba(255,24,24,0.58)');
    grad.addColorStop(0.45, 'rgba(255,10,10,0.16)');
    grad.addColorStop(1.0, 'rgba(255,0,0,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createLensGlintTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0.0, 'rgba(180,232,255,0.0)');
    grad.addColorStop(0.12, 'rgba(210,244,255,0.34)');
    grad.addColorStop(0.24, 'rgba(180,232,255,0.0)');
    grad.addColorStop(0.76, 'rgba(143,216,255,0.0)');
    grad.addColorStop(0.84, 'rgba(143,216,255,0.14)');
    grad.addColorStop(1.0, 'rgba(143,216,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createRifleOpticModel(): RifleOpticModel {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.position.set(0, OPTIC_MOUNT_Y, OPTIC_MOUNT_Z);

  // Shared cached gunmetal PBR materials (do not dispose directly)
  const frameMat = getGunmetalMat({ color: 0x202934, roughness: 0.38, metalness: 0.84, normalScale: 0.45 });
  const clampMat = getGunmetalMat({ color: 0x161d26, roughness: 0.48, metalness: 0.72, normalScale: 0.4 });
  const dialMat = getGunmetalMat({ color: 0x5c6d80, roughness: 0.28, metalness: 0.90, normalScale: 0.35 });
  const hoodMat = getGunmetalMat({ color: 0x1e2732, roughness: 0.38, metalness: 0.84, side: THREE.DoubleSide });

  // 1. Beveled Picatinny mount base, riser deck & cross-clamp bolt
  const basePlate = new THREE.Mesh(trk(makeBevelBox(0.044, 0.011, 0.068, 0.0018)), clampMat);
  basePlate.position.set(0, 0.0055, 0);
  const riserDeck = new THREE.Mesh(trk(makeBevelBox(0.048, 0.006, 0.058, 0.0012)), frameMat);
  riserDeck.position.set(0, 0.013, 0);
  const clampBolt = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.0052, 0.0052, 0.052, 10)), dialMat);
  clampBolt.rotation.z = Math.PI / 2; clampBolt.position.set(0, 0.0055, -0.012);
  const clampNut = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.0062, 0.0062, 0.005, 6)), dialMat);
  clampNut.rotation.z = Math.PI / 2; clampNut.position.set(-0.025, 0.0055, -0.012);

  // 2. Slim curved open-frame reflex hood (beveled side posts + smooth arched upper rim)
  const postGeo = trk(makeBevelBox(0.0028, 0.032, 0.034, 0.0006));
  const postL = new THREE.Mesh(postGeo, frameMat); postL.position.set(-0.0235, OPTIC_WINDOW_Y, 0);
  const postR = new THREE.Mesh(postGeo, frameMat); postR.position.set(0.0235, OPTIC_WINDOW_Y, 0);

  const archGeo = trk(new THREE.CylinderGeometry(0.025, 0.025, 0.034, 20, 1, true, Math.PI * 0.08, Math.PI * 0.84));
  archGeo.rotateX(Math.PI / 2); archGeo.rotateZ(Math.PI);
  const archTop = new THREE.Mesh(archGeo, hoodMat);
  archTop.scale.set(1.0, 0.50, 1.0); archTop.position.set(0, OPTIC_WINDOW_Y + 0.0108, 0);

  const topBar = new THREE.Mesh(trk(makeBevelBox(0.049, 0.0024, 0.034, 0.0005)), frameMat);
  topBar.position.set(0, OPTIC_WINDOW_Y + 0.0175, 0);
  const botRim = new THREE.Mesh(trk(makeBevelBox(0.044, 0.0022, 0.0032, 0.0004)), clampMat);
  botRim.position.set(0, OPTIC_WINDOW_Y - 0.0155, OPTIC_LENS_Z + 0.006);

  // 3. Turned elevation & windage turret adjustment dials
  const turretPts = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.0046, 0.0),
    new THREE.Vector2(0.0046, 0.0022), new THREE.Vector2(0.0034, 0.0034),
    new THREE.Vector2(0.0028, 0.0042), new THREE.Vector2(0.0, 0.0042),
  ];
  const turretGeo = trk(new THREE.LatheGeometry(turretPts, 12));
  const elevTurret = new THREE.Mesh(turretGeo, dialMat);
  elevTurret.position.set(0, OPTIC_WINDOW_Y + 0.0185, -0.004);
  const windTurret = new THREE.Mesh(turretGeo, dialMat);
  windTurret.rotation.z = -Math.PI / 2;
  windTurret.position.set(0.0245, OPTIC_WINDOW_Y - 0.002, -0.004);

  // 4. See-through blue-tinted anti-reflective glass lens (curved plane feel)
  const lensGeo = trk(new THREE.PlaneGeometry(0.044, 0.032, 6, 1));
  const lp = lensGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const nx = lp.getX(i) / 0.022;
    lp.setZ(i, -(nx * nx) * 0.0018);
  }
  lensGeo.computeVertexNormals();

  const lensMat = trk(new THREE.MeshStandardMaterial({
    color: 0x8fd8ff, roughness: 0.08, metalness: 0.14,
    transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
  }));
  const glassLens = new THREE.Mesh(lensGeo, lensMat);
  glassLens.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z);
  glassLens.renderOrder = 5;

  const glintTex = trk(createLensGlintTexture());
  const glintMat = trk(new THREE.MeshBasicMaterial({
    map: glintTex, color: 0xdff4ff, transparent: true, opacity: 0.24,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  const glassGlint = new THREE.Mesh(lensGeo, glintMat);
  glassGlint.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0004);
  glassGlint.renderOrder = 6;

  // 5. Razor-sharp glowing center red dot (#ff1e1e) + soft bloom halo
  const haloTex = trk(createRedDotHaloTexture());
  const haloMat = trk(new THREE.SpriteMaterial({
    map: haloTex, color: 0xff1e1e, transparent: true, opacity: 0.56,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
  }));
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0008);
  haloSprite.scale.set(0.0095, 0.0095, 1);
  haloSprite.renderOrder = 9;
  haloSprite.userData.isReticleHalo = true;

  const dotMat = trk(new THREE.MeshBasicMaterial({
    color: 0xff1e1e, depthTest: false, depthWrite: false, transparent: true, opacity: 0.98,
  }));
  const dotCore = new THREE.Mesh(trk(new THREE.CircleGeometry(0.00125, 12)), dotMat);
  dotCore.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0010);
  dotCore.renderOrder = 10;
  dotCore.userData.isReticleCore = true;

  const shapeMat = trk(new THREE.MeshBasicMaterial({
    color: 0xffffff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.98,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  const shapeQuad = new THREE.Mesh(trk(new THREE.PlaneGeometry(0.011, 0.011)), shapeMat);
  shapeQuad.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0011);
  shapeQuad.renderOrder = 11;
  shapeQuad.visible = false;
  shapeQuad.userData.isReticleShape = true;

  root.add(
    basePlate, riserDeck, clampBolt, clampNut,
    postL, postR, archTop, topBar, botRim,
    elevTurret, windTurret,
    glassLens, glassGlint, haloSprite, dotCore, shapeQuad
  );
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) o.frustumCulled = false;
  });

  return {
    root,
    setAdsWeight(w: number) {
      const t = THREE.MathUtils.clamp(w, 0, 1);
      lensMat.opacity = 0.16 - t * 0.04;
      glintMat.opacity = 0.20 - t * 0.10;
      haloMat.opacity = 0.48 + t * 0.22;
      dotCore.scale.setScalar(1.0 - t * 0.18);
      shapeQuad.scale.setScalar(1.0 - t * 0.14);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
