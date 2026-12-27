import * as THREE from 'three';

/**
 * Realistic hooded reflex / red-dot optic for the first-person tactical carbine.
 * - Sleek matte gunmetal-black aluminum frame with wide unobstructed viewing window.
 * - Transparent see-through coated glass lens (#8fd8ff anti-reflective tint, low opacity).
 * - Unlit razor-sharp center red dot (#ff1e1e) + subtle soft bloom halo sprite.
 * - Exports exact dot coordinates in gun-local space for 1:1 ADS center-line alignment.
 */

export const OPTIC_MOUNT_Y = 0.062;
export const OPTIC_MOUNT_Z = 0.015;
export const OPTIC_WINDOW_Y = 0.030;
export const OPTIC_LENS_Z = 0.012;

/** Exact coordinates of the glowing red dot relative to the parent gun group. */
export const OPTIC_DOT_GUN_X = 0;
export const OPTIC_DOT_GUN_Y = OPTIC_MOUNT_Y + OPTIC_WINDOW_Y; // 0.092
export const OPTIC_DOT_GUN_Z = OPTIC_MOUNT_Z + OPTIC_LENS_Z;   // 0.027

export interface RifleOpticModel {
  root: THREE.Group;
  setAdsWeight: (w: number) => void;
  dispose: () => void;
}

function createRedDotHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 48, 48, 0.95)');
    grad.addColorStop(0.18, 'rgba(255, 24, 24, 0.58)');
    grad.addColorStop(0.45, 'rgba(255, 10, 10, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createLensGlintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0.0, 'rgba(180, 232, 255, 0.0)');
    grad.addColorStop(0.12, 'rgba(210, 244, 255, 0.36)');
    grad.addColorStop(0.24, 'rgba(180, 232, 255, 0.0)');
    grad.addColorStop(0.76, 'rgba(143, 216, 255, 0.0)');
    grad.addColorStop(0.84, 'rgba(143, 216, 255, 0.14)');
    grad.addColorStop(1.0, 'rgba(143, 216, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createRifleOpticModel(): RifleOpticModel {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const root = new THREE.Group();
  root.position.set(0, OPTIC_MOUNT_Y, OPTIC_MOUNT_Z);

  // Materials: sleek matte gunmetal-black aluminum + brushed steel dial accents
  const frameMat = track(new THREE.MeshStandardMaterial({
    color: 0x151b22,
    roughness: 0.44,
    metalness: 0.80,
  }));
  const clampMat = track(new THREE.MeshStandardMaterial({
    color: 0x0e1319,
    roughness: 0.52,
    metalness: 0.68,
  }));
  const dialMat = track(new THREE.MeshStandardMaterial({
    color: 0x4b5a69,
    roughness: 0.30,
    metalness: 0.88,
  }));

  // 1. Picatinny rail mount base + clamp bolt
  const basePlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.011, 0.068)), clampMat);
  basePlate.position.set(0, 0.0055, 0);
  const riserDeck = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.006, 0.058)), frameMat);
  riserDeck.position.set(0, 0.013, 0);
  const clampBolt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.052, 8)), dialMat);
  clampBolt.rotation.z = Math.PI / 2;
  clampBolt.position.set(0, 0.0055, -0.012);
  const clampNut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0062, 0.0062, 0.005, 6)), dialMat);
  clampNut.rotation.z = Math.PI / 2;
  clampNut.position.set(-0.025, 0.0055, -0.012);

  // 2. Wide unobstructed aluminum hood: thin side posts + arched curved top shroud
  const postGeo = track(new THREE.BoxGeometry(0.0042, 0.032, 0.044));
  const postL = new THREE.Mesh(postGeo, frameMat);
  postL.position.set(-0.0225, OPTIC_WINDOW_Y, 0);
  const postR = new THREE.Mesh(postGeo, frameMat);
  postR.position.set(0.0225, OPTIC_WINDOW_Y, 0);

  // Subtle curved outer hood across the top edge (half-cylinder arch segment)
  const archGeo = track(new THREE.CylinderGeometry(0.0245, 0.0245, 0.044, 14, 1, true, Math.PI * 0.12, Math.PI * 0.76));
  archGeo.rotateX(Math.PI / 2);
  archGeo.rotateZ(Math.PI);
  // Flip normals outward/double-sided for thin hood shell
  const hoodMat = track(new THREE.MeshStandardMaterial({
    color: 0x151b22,
    roughness: 0.42,
    metalness: 0.82,
    side: THREE.DoubleSide,
  }));
  const archTop = new THREE.Mesh(archGeo, hoodMat);
  archTop.scale.set(1.0, 0.56, 1.0);
  archTop.position.set(0, OPTIC_WINDOW_Y + 0.009, 0);

  // Thin top flat cap bar joining the posts cleanly
  const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.049, 0.0038, 0.044)), frameMat);
  topBar.position.set(0, OPTIC_WINDOW_Y + 0.0175, 0);

  // Lower bezel ledge inside frame
  const botRim = new THREE.Mesh(track(new THREE.BoxGeometry(0.041, 0.003, 0.004)), clampMat);
  botRim.position.set(0, OPTIC_WINDOW_Y - 0.0155, OPTIC_LENS_Z + 0.008);

  // 3. Tiny elevation (top) and windage (right) turret adjustment dials
  const elevTurret = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0052, 0.0056, 0.0042, 10)), frameMat);
  elevTurret.position.set(0, OPTIC_WINDOW_Y + 0.021, -0.004);
  const elevCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0036, 0.0036, 0.0048, 8)), dialMat);
  elevCap.position.set(0, OPTIC_WINDOW_Y + 0.021, -0.004);

  const windTurret = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0048, 0.0052, 0.0046, 10)), frameMat);
  windTurret.rotation.z = Math.PI / 2;
  windTurret.position.set(0.026, OPTIC_WINDOW_Y - 0.002, -0.004);
  const windCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0052, 8)), dialMat);
  windCap.rotation.z = Math.PI / 2;
  windCap.position.set(0.026, OPTIC_WINDOW_Y - 0.002, -0.004);

  // 4. Realistic transparent coated glass lens pane (#8fd8ff anti-reflective tint)
  const lensGeo = track(new THREE.PlaneGeometry(0.041, 0.031));
  const lensMat = track(new THREE.MeshStandardMaterial({
    color: 0x8fd8ff,
    roughness: 0.08,
    metalness: 0.14,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const glassLens = new THREE.Mesh(lensGeo, lensMat);
  glassLens.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z);
  glassLens.renderOrder = 5;

  // Subtle diagonal specular edge glint (never obscures the center red dot)
  const glintTex = track(createLensGlintTexture());
  const glintMat = track(new THREE.MeshBasicMaterial({
    map: glintTex,
    color: 0xdff4ff,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const glassGlint = new THREE.Mesh(lensGeo, glintMat);
  glassGlint.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0004);
  glassGlint.renderOrder = 6;

  // 5. Razor-sharp glowing center red dot (#ff1e1e) + soft bloom halo sprite
  const haloTex = track(createRedDotHaloTexture());
  const haloMat = track(new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xff1e1e,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  }));
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0008);
  haloSprite.scale.set(0.0095, 0.0095, 1);
  haloSprite.renderOrder = 9;

  const dotMat = track(new THREE.MeshBasicMaterial({
    color: 0xff1e1e,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.98,
  }));
  const dotCore = new THREE.Mesh(track(new THREE.CircleGeometry(0.00125, 12)), dotMat);
  dotCore.position.set(0, OPTIC_WINDOW_Y, OPTIC_LENS_Z + 0.0010);
  dotCore.renderOrder = 10;

  root.add(
    basePlate, riserDeck, clampBolt, clampNut,
    postL, postR, archTop, topBar, botRim,
    elevTurret, elevCap, windTurret, windCap,
    glassLens, glassGlint, haloSprite, dotCore
  );
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) o.frustumCulled = false;
  });

  return {
    root,
    setAdsWeight(w: number) {
      // Slightly sharpen reticle clarity and soften glass tint when looking directly through it
      const t = THREE.MathUtils.clamp(w, 0, 1);
      lensMat.opacity = 0.22 - t * 0.05;
      glintMat.opacity = 0.28 - t * 0.12;
      haloMat.opacity = 0.52 + t * 0.22;
      const dotScale = 1.0 - t * 0.18;
      dotCore.scale.setScalar(dotScale);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
