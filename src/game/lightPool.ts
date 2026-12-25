import * as THREE from 'three';

/**
 * Fixed pre-allocated pool of dynamic Three.js lights created ONCE at scene init.
 * Callers ONLY toggle `.intensity` and `.position` — never `scene.add(light)` or
 * `scene.remove(light)` at runtime — preventing PowerVR/mobile shader recompilation
 * and white-screen crashes on devices like the OPPO A54.
 */
export interface LightPool {
  muzzleFlash: THREE.PointLight;
  alarmGlow: THREE.PointLight;
  sdvLamp: THREE.PointLight;
  surrenderSpot: THREE.SpotLight;
  resetAll: () => void;
  dispose: () => void;
}

export function createLightPool(scene: THREE.Scene): LightPool {
  const muzzleFlash = new THREE.PointLight(0xffd27a, 0, 14, 2);
  const alarmGlow = new THREE.PointLight(0xef4444, 0, 18, 1.8);
  const sdvLamp = new THREE.PointLight(0x9cf4ff, 0, 22, 1.6);
  const surrenderSpot = new THREE.SpotLight(0xeefbff, 0, 180, 0.24, 0.55, 1.2);
  const spotTarget = new THREE.Object3D();
  surrenderSpot.target = spotTarget;

  // Attached ONCE to scene so WebGL program cache stays warm permanently
  scene.add(muzzleFlash, alarmGlow, sdvLamp, surrenderSpot, spotTarget);

  function resetAll() {
    muzzleFlash.intensity = 0;
    alarmGlow.intensity = 0;
    sdvLamp.intensity = 0;
    surrenderSpot.intensity = 0;
  }

  function dispose() {
    resetAll();
    scene.remove(muzzleFlash, alarmGlow, sdvLamp, surrenderSpot, spotTarget);
    muzzleFlash.dispose();
    alarmGlow.dispose();
    sdvLamp.dispose();
    surrenderSpot.dispose();
  }

  return { muzzleFlash, alarmGlow, sdvLamp, surrenderSpot, resetAll, dispose };
}
