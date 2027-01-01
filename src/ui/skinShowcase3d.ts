import * as THREE from 'three';
import { createResourceTracker } from '../game/resourceTracker.ts';
import { createTacticalCarbineRig, type SmgRig } from '../game/playerViewmodel.ts';
import { getSkinById } from '../weapons/gunSkins.ts';
import { applyGunSkin } from '../weapons/skinApplier.ts';
import { OPTIC_DOT_GUN_X, OPTIC_DOT_GUN_Y, OPTIC_DOT_GUN_Z } from '../weapons/rifleOpticModel.ts';

/**
 * Isolated Roblox Rivals-style 3D Gun Skin Showcase rendered directly through
 * the single main WebGLRenderer (ZERO second <canvas> / WebGL context).
 */
export interface PostFxLike {
  isEnabled: () => boolean;
  render: (scene: THREE.Scene, camera: THREE.Camera, isInterior?: boolean) => void;
}
export interface SkinShowcase3d {
  open: (skinId: string, w: number, h: number) => void;
  close: () => void;
  setSkin: (skinId: string) => void;
  setInspectAim: (on: boolean) => void;
  isInspectAim: () => boolean;
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  resize: (w: number, h: number) => void;
  render: (renderer: THREE.WebGLRenderer, dt: number, postFx?: PostFxLike | null) => void;
  dispose: () => void;
}

const DEFAULT_YAW = -Math.PI * 0.36, DEFAULT_PITCH = 0.08, GUN_CENTER_Y = -0.005, GUN_CENTER_Z = 0.11;
const OPTIC_PIVOT_X = OPTIC_DOT_GUN_X, OPTIC_PIVOT_Y = OPTIC_DOT_GUN_Y + GUN_CENTER_Y, OPTIC_PIVOT_Z = OPTIC_DOT_GUN_Z + GUN_CENTER_Z;

function makeBackdropTex(accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(224, 240, 24, 256, 256, 360);
    g.addColorStop(0.0, '#102940'); g.addColorStop(0.45, '#071625'); g.addColorStop(1.0, '#020810');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
    const tint = ctx.createRadialGradient(224, 270, 10, 224, 270, 210);
    tint.addColorStop(0.0, `${accentHex}28`); tint.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = tint; ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}

function makeShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(0,0,0,0.68)'); g.addColorStop(0.55, 'rgba(0,0,0,0.22)'); g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c); tex.needsUpdate = true;
  return tex;
}

export function createSkinShowcase3d(): SkinShowcase3d {
  const rt = createResourceTracker();
  let studioScene: THREE.Scene | null = null, cam: THREE.PerspectiveCamera | null = null;
  let pivot: THREE.Group | null = null, carbine: SmgRig | null = null;
  let rimRingMat: THREE.MeshBasicMaterial | null = null, underLight: THREE.PointLight | null = null;
  let backdropTex: THREE.CanvasTexture | null = null;

  let active = false, inspectAim = false, elapsed = 0;
  let yaw = DEFAULT_YAW, pitch = DEFAULT_PITCH, velYaw = 0, velPitch = 0;
  let popT = 0, aimW = 0, idleTime = 0, dragDist = 0, dragId: number | null = null, lastX = 0, lastY = 0;

  // Pre-allocated scratch vectors (zero per-frame allocations)
  const _camGoal = new THREE.Vector3(), _lookGoal = new THREE.Vector3(), _lookCur = new THREE.Vector3(0.07, -0.02, 0);

  function buildBackdrop(hexStr: string) {
    if (!studioScene) return;
    const prev = backdropTex;
    backdropTex = makeBackdropTex(hexStr);
    studioScene.background = backdropTex;
    if (prev) prev.dispose();
  }

  function applyVisualSkin(skinId: string) {
    const def = getSkinById(skinId);
    if (carbine) applyGunSkin(carbine.root, def.id);
    if (rimRingMat) rimRingMat.color.setHex(def.rarityHex);
    if (underLight) underLight.color.setHex(def.rarityHex);
    buildBackdrop(def.rarityColor);
    popT = 1.0;
  }

  function open(skinId: string, w: number, h: number) {
    close();
    active = true; inspectAim = false; elapsed = 0; aimW = 0; popT = 0.85; idleTime = 0;
    yaw = DEFAULT_YAW; pitch = DEFAULT_PITCH; velYaw = 0; velPitch = 0; dragId = null;

    const scene = new THREE.Scene(), aspect = Math.max(1, w) / Math.max(1, h);
    cam = new THREE.PerspectiveCamera(38, aspect, 0.04, 24);
    cam.position.set(0.08, 0.14, 1.04);
    _lookCur.set(aspect > 1.35 ? 0.08 : 0.0, -0.02, 0); cam.lookAt(_lookCur);
    studioScene = scene;

    // Pre-allocated 3-point studio lighting + rarity under-glow
    const hemi = new THREE.HemisphereLight(0xc8e4ff, 0x102032, 1.35);
    const key = new THREE.DirectionalLight(0xfff4df, 2.55); key.position.set(2.4, 3.2, 2.8);
    const rim = new THREE.DirectionalLight(0x7fd4ff, 1.75); rim.position.set(-2.6, 1.6, -2.4);
    underLight = new THREE.PointLight(0x38f2ff, 1.8, 3.0); underLight.position.set(0, -0.22, 0.25);
    scene.add(hemi, key, rim, underLight);

    // Brushed-metal circular pedestal + glowing rarity rim ring + soft contact shadow
    const plinth = new THREE.Mesh(rt.track(new THREE.CylinderGeometry(0.46, 0.56, 0.12, 40)), rt.track(new THREE.MeshStandardMaterial({ color: 0x18222f, roughness: 0.38, metalness: 0.48 })));
    plinth.position.set(0, -0.34, 0);
    const topCap = new THREE.Mesh(rt.track(new THREE.CylinderGeometry(0.42, 0.42, 0.014, 40)), rt.track(new THREE.MeshStandardMaterial({ color: 0x223042, roughness: 0.30, metalness: 0.52 })));
    topCap.position.set(0, -0.275, 0);
    rimRingMat = rt.track(new THREE.MeshBasicMaterial({ color: 0x94a3b8, toneMapped: false }));
    const rimRing = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.44, 0.008, 10, 48)), rimRingMat);
    rimRing.rotation.x = Math.PI / 2; rimRing.position.set(0, -0.27, 0);
    const innerRing = new THREE.Mesh(rt.track(new THREE.TorusGeometry(0.29, 0.004, 8, 40)), rt.track(new THREE.MeshBasicMaterial({ color: 0x3a5572, transparent: true, opacity: 0.55 })));
    innerRing.rotation.x = Math.PI / 2; innerRing.position.set(0, -0.266, 0);
    const shadowDisc = new THREE.Mesh(rt.track(new THREE.PlaneGeometry(0.95, 0.48)), rt.track(new THREE.MeshBasicMaterial({ map: rt.track(makeShadowTex()), transparent: true, depthWrite: false })));
    shadowDisc.rotation.x = -Math.PI / 2; shadowDisc.position.set(0, -0.264, 0);
    scene.add(plinth, topCap, rimRing, innerRing, shadowDisc);

    // Floating hero carbine (arms hidden, centered at pivot origin)
    pivot = new THREE.Group();
    carbine = createTacticalCarbineRig();
    const gun = carbine.root.children[0];
    if (gun) {
      gun.position.set(0, GUN_CENTER_Y, GUN_CENTER_Z); gun.rotation.set(0, 0, 0);
      gun.traverse((o) => { if (o.userData.isViewmodelArm) o.visible = false; });
    }
    pivot.add(carbine.root); scene.add(pivot);
    applyVisualSkin(skinId);
  }

  function close() {
    active = false; inspectAim = false; dragId = null;
    if (carbine) { carbine.dispose(); carbine = null; }
    if (backdropTex) { backdropTex.dispose(); backdropTex = null; }
    rt.disposeAll();
    studioScene = null; cam = null; pivot = null; rimRingMat = null; underLight = null;
  }

  function setInspectAim(on: boolean) {
    inspectAim = Boolean(on);
    if (inspectAim) { velYaw = 0; velPitch = 0; }
  }

  function onPointerDown(e: PointerEvent) {
    if (!active || dragId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; dragDist = 0; idleTime = 0;
  }
  function onPointerMove(e: PointerEvent) {
    if (!active || dragId !== e.pointerId) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY; dragDist += Math.hypot(dx, dy);
    if (inspectAim && dragDist > 12) inspectAim = false;
    const sy = dx * 0.011, sp = dy * 0.008;
    yaw += sy; pitch = THREE.MathUtils.clamp(pitch + sp, -0.61, 0.61);
    velYaw = sy * 0.92; velPitch = sp * 0.85; idleTime = 0;
  }
  function onPointerUp(e: PointerEvent) { if (dragId === e.pointerId) dragId = null; }
  function resize(w: number, h: number) { if (cam) { cam.aspect = Math.max(1, w) / Math.max(1, h); cam.updateProjectionMatrix(); } }

  function render(renderer: THREE.WebGLRenderer, rawDt: number, postFx?: PostFxLike | null) {
    if (!active || !studioScene || !cam || !pivot) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    elapsed += dt;
    aimW = THREE.MathUtils.damp(aimW, inspectAim ? 1 : 0, 14, dt);
    popT = Math.max(0, popT - dt * 5.2);

    if (inspectAim) {
      yaw = THREE.MathUtils.damp(yaw, 0, 14, dt); pitch = THREE.MathUtils.damp(pitch, 0, 14, dt);
      velYaw = 0; velPitch = 0;
    } else if (dragId === null) {
      yaw += velYaw; pitch = THREE.MathUtils.clamp(pitch + velPitch, -0.61, 0.61);
      const damp = Math.exp(-dt * 5.6); velYaw *= damp; velPitch *= damp;
      idleTime += dt; if (idleTime > 1.6) yaw += dt * 0.34;
    }

    const bobY = Math.sin(elapsed * 1.9) * 0.016 * (1 - aimW);
    pivot.position.set(0, 0.01 + bobY, 0);
    pivot.rotation.set(pitch * (1 - aimW) + popT * 0.08 * (1 - aimW), yaw, 0);
    pivot.scale.setScalar(1 + Math.sin(popT * Math.PI) * 0.075);

    const wideOffset = cam.aspect > 1.35 ? 0.075 : 0.0;
    _camGoal.set(THREE.MathUtils.lerp(0.07 + wideOffset, OPTIC_PIVOT_X, aimW), THREE.MathUtils.lerp(0.12, OPTIC_PIVOT_Y, aimW), THREE.MathUtils.lerp(cam.aspect > 1.2 ? 0.98 : 1.18, OPTIC_PIVOT_Z + 0.145, aimW));
    _lookGoal.set(THREE.MathUtils.lerp(wideOffset, OPTIC_PIVOT_X, aimW), THREE.MathUtils.lerp(-0.025, OPTIC_PIVOT_Y, aimW), THREE.MathUtils.lerp(0, -0.25, aimW));
    cam.position.lerp(_camGoal, Math.min(1, dt * 13));
    _lookCur.lerp(_lookGoal, Math.min(1, dt * 13));
    cam.lookAt(_lookCur);
    const goalFov = THREE.MathUtils.lerp(38, 30, aimW);
    if (Math.abs(cam.fov - goalFov) > 0.05) { cam.fov = goalFov; cam.updateProjectionMatrix(); }

    const prevExp = renderer.toneMappingExposure;
    if (prevExp < 1.12) renderer.toneMappingExposure = 1.14;
    if (postFx && postFx.isEnabled()) postFx.render(studioScene, cam, true);
    else renderer.render(studioScene, cam);
    renderer.toneMappingExposure = prevExp;
  }

  return { open, close, setSkin: applyVisualSkin, setInspectAim, isInspectAim: () => inspectAim, onPointerDown, onPointerMove, onPointerUp, resize, render, dispose: close };
}
