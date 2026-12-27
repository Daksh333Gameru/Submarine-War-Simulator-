import * as THREE from 'three';

/**
 * Shared smooth Aim-Down-Sights (ADS) controller for Deck Hijack.
 * Driven identically by Mobile `SCOPE` button and PC Right-Click / `V`.
 * Zero per-frame allocations.
 */

export const ADS_HIP_FOV = 70;
export const ADS_ZOOM_FOV = 46;
export const ADS_SENS_MUL = 0.65;
export const ADS_SPREAD_MUL = 0.60; // ~40% tighter recoil & spread when scoped
export const CROUCH_SPREAD_MUL = 0.75; // Extra steadiness when crouched + scoped

// Exponential smoothing rate reaching ~95% in ~0.14s (3 / 0.14 ≈ 21.4)
const ADS_DAMP_LAMBDA = 21.4;

export interface AdsController {
  setTarget: (on: boolean) => void;
  toggle: () => void;
  unscope: () => void;
  isActive: () => boolean;
  getWeight: () => number;
  getFov: () => number;
  getSensitivityMul: () => number;
  getSpreadRecoilMul: (crouched: boolean) => number;
  getCrosshairOpacity: () => number;
  update: (dt: number, camera: THREE.PerspectiveCamera, blocked: boolean) => number;
  reset: (camera?: THREE.PerspectiveCamera, restoreFov?: number) => void;
}

export function createAdsController(): AdsController {
  let target = false;
  let weight = 0;

  function setTarget(on: boolean) {
    target = Boolean(on);
  }

  function toggle() {
    target = !target;
  }

  function unscope() {
    target = false;
  }

  function getFov(): number {
    return THREE.MathUtils.lerp(ADS_HIP_FOV, ADS_ZOOM_FOV, weight);
  }

  function getSensitivityMul(): number {
    return THREE.MathUtils.lerp(1.0, ADS_SENS_MUL, weight);
  }

  function getSpreadRecoilMul(crouched: boolean): number {
    const adsMul = THREE.MathUtils.lerp(1.0, ADS_SPREAD_MUL, weight);
    return crouched ? adsMul * CROUCH_SPREAD_MUL : adsMul;
  }

  function getCrosshairOpacity(): number {
    // Fade out hip-fire crosshair smoothly as the glass red dot takes over
    return THREE.MathUtils.clamp(1.0 - weight * 1.35, 0, 1);
  }

  function update(dt: number, camera: THREE.PerspectiveCamera, blocked: boolean): number {
    if (blocked && target) target = false;
    const goal = target && !blocked ? 1 : 0;
    weight = THREE.MathUtils.damp(weight, goal, ADS_DAMP_LAMBDA, dt);
    if (Math.abs(weight - goal) < 0.002) weight = goal;

    const nextFov = getFov();
    if (Math.abs(camera.fov - nextFov) > 0.04) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    return weight;
  }

  function reset(camera?: THREE.PerspectiveCamera, restoreFov?: number) {
    target = false;
    weight = 0;
    if (camera && typeof restoreFov === 'number' && Number.isFinite(restoreFov)) {
      camera.fov = restoreFov;
      camera.updateProjectionMatrix();
    }
  }

  return {
    setTarget,
    toggle,
    unscope,
    isActive: () => target,
    getWeight: () => weight,
    getFov,
    getSensitivityMul,
    getSpreadRecoilMul,
    getCrosshairOpacity,
    update,
    reset,
  };
}
