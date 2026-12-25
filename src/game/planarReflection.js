import * as THREE from 'three';

/**
 * Ultra-mode PC-style high-resolution real-time planar mirror water reflection
 * pass (1024x576). Renders the above-water world (sky, clouds, submarine sail,
 * warships, and fireballs) from a mirrored camera across Y = 0.
 */
export function createPlanarReflection(renderer) {
  const isMob = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.innerWidth <= 900 && 'ontouchstart' in window);
  const WIDTH = isMob ? 512 : 1024;
  const HEIGHT = isMob ? 288 : 576;

  let target = null;

  const reflCam = new THREE.PerspectiveCamera(52, WIDTH / HEIGHT, 0.5, 2400);
  const reflMatrix = new THREE.Matrix4();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.14);
  const lookDir = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();

  let active = false;

  function ensureTarget() {
    if (target) return target;
    target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });
    return target;
  }

  function disposeTarget() {
    if (target) { target.dispose(); target = null; }
  }

  function setEnabled(enabled) {
    active = Boolean(enabled);
    if (active) ensureTarget();
    else disposeTarget();
  }

  function render(scene, mainCam, hiddenMeshes) {
    if (!active || !target || mainCam.position.y < -0.25) return false;

    reflCam.fov = mainCam.fov;
    reflCam.aspect = mainCam.aspect;
    reflCam.near = mainCam.near;
    reflCam.far = mainCam.far;
    reflCam.updateProjectionMatrix();

    mainCam.getWorldDirection(lookDir);
    lookTarget.copy(mainCam.position).add(lookDir);

    reflCam.position.set(mainCam.position.x, -mainCam.position.y, mainCam.position.z);
    reflCam.up.set(0, 1, 0);
    reflCam.lookAt(lookTarget.x, -lookTarget.y, lookTarget.z);
    reflCam.updateMatrixWorld();

    reflMatrix.multiplyMatrices(reflCam.projectionMatrix, reflCam.matrixWorldInverse);

    const prevVis = [];
    for (let i = 0; i < hiddenMeshes.length; i++) {
      const m = hiddenMeshes[i];
      prevVis[i] = m ? m.visible : false;
      if (m) m.visible = false;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevPlanes = renderer.clippingPlanes;
    const prevShadows = renderer.shadowMap.enabled;

    renderer.clippingPlanes = [clipPlane];
    renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, reflCam);

    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevPlanes;
    renderer.shadowMap.enabled = prevShadows;

    for (let i = 0; i < hiddenMeshes.length; i++) {
      if (hiddenMeshes[i]) hiddenMeshes[i].visible = prevVis[i];
    }

    return true;
  }

  return {
    setEnabled,
    render,
    getTexture: () => (target ? target.texture : null),
    getMatrix: () => reflMatrix,
    dispose: disposeTarget,
  };
}
