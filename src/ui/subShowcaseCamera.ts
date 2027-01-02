import * as THREE from 'three';
import type { UpgradeId } from '../shop/shopData.ts';

export type ShowcasePresetKey = 'wide' | 'sub_armor' | 'torpedo_bay' | 'sonar_decoys' | 'escape_pods' | 'tower';

interface PresetCfg {
  target: readonly [number, number, number];
  theta: number;
  phi: number;
  radius: number;
}

const PRESETS: Record<ShowcasePresetKey, PresetCfg> = {
  wide:        { target: [0, 1.5, -1.0],   theta: 0.72,  phi: 1.24, radius: 46 },
  sub_armor:   { target: [0, 1.1, -3.5],   theta: 1.45,  phi: 1.32, radius: 20 },
  torpedo_bay: { target: [0, 2.0, -14.0],  theta: 0.72,  phi: 1.18, radius: 20 },
  sonar_decoys:{ target: [0, 3.6, -10.0],  theta: -0.66, phi: 1.25, radius: 24 },
  escape_pods: { target: [0, 3.4, 3.0],    theta: 2.38,  phi: 1.12, radius: 17 },
  tower:       { target: [0, 4.6, -4.8],   theta: 0.92,  phi: 1.22, radius: 22 },
};

const MIN_RADIUS = 12;
const MAX_RADIUS = 76;
const SURFACE_PHI_MIN = 0.24;
const SURFACE_PHI_MAX = 1.48;
const DIVE_PHI_MIN = 1.66;
const DIVE_PHI_MAX = 2.65;

const _desiredTarget = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _curTarget = new THREE.Vector3();

/** Smooth drag-to-orbit camera with inertia, Dive View underwater flip, and upgrade part-zoom presets. */
export function createSubShowcaseCamera(camera: THREE.PerspectiveCamera, seabedY = -76) {
  let active = false, diveView = false, dragging = false;
  let theta = 0.72, phi = 1.24, radius = 46;
  let targetTheta = 0.72, targetPhi = 1.24, targetRadius = 46;
  let velTheta = 0, velPhi = 0;
  let lastX = 0, lastY = 0, activePtr: number | null = null;
  let lastPinchDist = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let presetKey: ShowcasePresetKey = 'wide';

  function syncFromPreset(key: ShowcasePresetKey, snap = false) {
    presetKey = key;
    const p = PRESETS[key];
    targetTheta = p.theta;
    targetRadius = p.radius;
    targetPhi = diveView ? Math.max(DIVE_PHI_MIN, Math.min(DIVE_PHI_MAX, Math.PI - p.phi + 0.14)) : p.phi;
    velTheta = 0; velPhi = 0;
    if (snap) { theta = targetTheta; phi = targetPhi; radius = targetRadius; }
  }

  function enter(subPos: THREE.Vector3) {
    active = true; diveView = false; pointers.clear(); dragging = false; activePtr = null;
    syncFromPreset('wide', false);
    const p = PRESETS.wide;
    _curTarget.set(subPos.x + p.target[0], subPos.y + p.target[1], subPos.z + p.target[2]);
    const ox = camera.position.x - _curTarget.x;
    const oy = camera.position.y - _curTarget.y;
    const oz = camera.position.z - _curTarget.z;
    const r = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, Math.hypot(ox, oy, oz)));
    radius = r;
    theta = Math.atan2(ox, oz);
    phi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(oy / r, -1, 1)), 0.2, 2.6);
  }

  function exit() {
    active = false; diveView = false; pointers.clear(); dragging = false; activePtr = null;
    velTheta = 0; velPhi = 0;
  }

  function setDiveView(on: boolean) {
    diveView = Boolean(on);
    if (diveView) {
      targetPhi = THREE.MathUtils.clamp(Math.max(1.88, Math.PI - targetPhi + 0.18), DIVE_PHI_MIN, DIVE_PHI_MAX);
      targetRadius = Math.max(20, Math.min(44, targetRadius));
    } else {
      targetPhi = THREE.MathUtils.clamp(PRESETS[presetKey].phi, SURFACE_PHI_MIN, SURFACE_PHI_MAX);
    }
  }

  function focusUpgrade(id: UpgradeId | null) {
    if (!id) { syncFromPreset('wide'); return; }
    if (id === 'sub_armor' || id === 'torpedo_bay' || id === 'sonar_decoys' || id === 'escape_pods') {
      syncFromPreset(id);
    } else {
      syncFromPreset('tower');
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (!active) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true; activePtr = e.pointerId; lastX = e.clientX; lastY = e.clientY;
      velTheta = 0; velPhi = 0;
    } else if (pointers.size >= 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (!active || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = Array.from(pointers.values());
    if (pts.length >= 2) {
      const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = THREE.MathUtils.clamp(d - lastPinchDist, -48, 48);
      lastPinchDist = d;
      targetRadius = THREE.MathUtils.clamp(targetRadius * (1 - delta * 0.0045), MIN_RADIUS, MAX_RADIUS);
      return;
    }
    if (e.pointerId !== activePtr) return;
    const dx = THREE.MathUtils.clamp(e.clientX - lastX, -48, 48);
    const dy = THREE.MathUtils.clamp(e.clientY - lastY, -48, 48);
    lastX = e.clientX; lastY = e.clientY;
    const s = 0.0068;
    targetTheta -= dx * s;
    const phiMin = diveView ? DIVE_PHI_MIN : SURFACE_PHI_MIN;
    const phiMax = diveView ? DIVE_PHI_MAX : SURFACE_PHI_MAX;
    targetPhi = THREE.MathUtils.clamp(targetPhi - dy * s * 0.85, phiMin, phiMax);
    velTheta = -dx * s * 22;
    velPhi = -dy * s * 18;
  }

  function onPointerUp(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (e.pointerId === activePtr) {
      activePtr = null; dragging = pointers.size > 0;
      if (pointers.size === 1) {
        const p = Array.from(pointers.values())[0];
        lastX = p.x; lastY = p.y;
      }
    }
  }

  function onWheel(e: WheelEvent) {
    if (!active) return;
    e.preventDefault();
    targetRadius = THREE.MathUtils.clamp(targetRadius * (1 + Math.sign(e.deltaY) * 0.1), MIN_RADIUS, MAX_RADIUS);
  }

  function update(dt: number, subPos: THREE.Vector3) {
    if (!active) return;
    if (!dragging) {
      targetTheta += velTheta * dt * 0.06;
      targetPhi = THREE.MathUtils.clamp(
        targetPhi + velPhi * dt * 0.06,
        diveView ? DIVE_PHI_MIN : SURFACE_PHI_MIN,
        diveView ? DIVE_PHI_MAX : SURFACE_PHI_MAX,
      );
      const decay = Math.exp(-dt * 5.2);
      velTheta *= decay; velPhi *= decay;
    }

    const p = PRESETS[presetKey];
    _desiredTarget.set(subPos.x + p.target[0], subPos.y + p.target[1], subPos.z + p.target[2]);
    _curTarget.lerp(_desiredTarget, Math.min(1, dt * 7.5));

    const damp = diveView ? 7.5 : 8.2;
    theta = THREE.MathUtils.damp(theta, targetTheta, damp, dt);
    phi = THREE.MathUtils.damp(phi, targetPhi, damp, dt);
    radius = THREE.MathUtils.damp(radius, targetRadius, damp, dt);

    const sinP = Math.sin(phi);
    _desiredPos.set(
      _curTarget.x + radius * sinP * Math.sin(theta),
      _curTarget.y + radius * Math.cos(phi),
      _curTarget.z + radius * sinP * Math.cos(theta),
    );
    if (diveView && _desiredPos.y > -2.4) _desiredPos.y = -2.4;
    if (_desiredPos.y < seabedY + 4.0) _desiredPos.y = seabedY + 4.0;
    camera.position.copy(_desiredPos);
    camera.lookAt(_curTarget);
    if (Math.abs(camera.fov - 50) > 0.1) {
      camera.fov = THREE.MathUtils.damp(camera.fov, 50, 6.0, dt);
      camera.updateProjectionMatrix();
    }
  }

  return {
    enter, exit, update, setDiveView, focusUpgrade,
    setPreset: (k: ShowcasePresetKey) => syncFromPreset(k),
    isDiveView: () => diveView,
    isActive: () => active,
    onPointerDown, onPointerMove, onPointerUp, onWheel,
  };
}
