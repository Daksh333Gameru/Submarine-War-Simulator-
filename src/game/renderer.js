import * as THREE from 'three';
import { applyShadowPreset, getGraphicsPreset } from '../graphics/graphicsPresets.ts';
import { createSkyEnvMap } from '../graphics/oceanSkyUltra.ts';

export function detectSoftwareWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return { supported: false, isSoftware: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftware };
  } catch {
    return { supported: false, isSoftware: true };
  }
}

/**
 * Sets up the WebGLRenderer, scene, camera, tiered PMREM sky reflections,
 * PCFShadowMap rig (0 / 1024 / 2048 live-switchable), and ocean lighting.
 */
export function createRenderSetup(container, initialQuality, isSoftwareGl) {
  const bootPreset = getGraphicsPreset(initialQuality);
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && bootPreset.antialias,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = bootPreset.exposure;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.enabled = !isSoftwareGl && bootPreset.shadowsEnabled;
  renderer.domElement.className = 'block w-full h-full touch-control';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bootPreset.fogColor);
  scene.fog = new THREE.Fog(bootPreset.fogColor, bootPreset.fogNear, bootPreset.fogFar);

  const camera = new THREE.PerspectiveCamera(
    52,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    0.5,
    bootPreset.cameraFar
  );
  scene.add(camera);

  let envHigh = null;
  let envUltra = null;
  const ensureEnv = (tier) => {
    if (tier === 'ultra') {
      if (!envUltra) envUltra = createSkyEnvMap(renderer, 'ultra');
      return envUltra;
    }
    if (!envHigh) envHigh = createSkyEnvMap(renderer, 'high');
    return envHigh;
  };

  const sunLight = new THREE.DirectionalLight(0xfff4d8, 2.6);
  Object.assign(sunLight.shadow.camera, {
    near: 10, far: 250, left: -42, right: 42, top: 42, bottom: -42,
  });
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x90d0f5, 0x14485e, 1.2);
  const fillLight = new THREE.DirectionalLight(0x58cde0, 0.62);
  fillLight.position.set(-45, 22, -65);
  scene.add(hemiLight, fillLight);

  function applyGraphicsPreset(preset) {
    renderer.toneMappingExposure = preset.exposure;
    renderer.shadowMap.enabled = !isSoftwareGl && preset.shadowsEnabled;
    applyShadowPreset(renderer, sunLight, preset, isSoftwareGl ? 0 : preset.shadowMapSize);
    scene.environment = preset.useEnvMap ? ensureEnv(preset.tier === 'ultra' ? 'ultra' : 'high') : null;
    if (scene.fog && scene.fog.isFog) {
      scene.fog.color.setHex(preset.fogColor);
      scene.fog.near = preset.fogNear;
      scene.fog.far = preset.fogFar;
    }
    scene.background.setHex(preset.fogColor);
    if (camera.far !== preset.cameraFar) {
      camera.far = preset.cameraFar;
      camera.updateProjectionMatrix();
    }
  }
  applyGraphicsPreset(bootPreset);

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function afterDraw(cb, isDisposed, setTimerId) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      setTimerId(window.setTimeout(cb, 80));
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (isDisposed()) return;
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) setTimerId(window.setTimeout(poll, 6));
      else {
        if (sync) gl.deleteSync(sync);
        setTimerId(window.setTimeout(cb, 80));
      }
    };
    setTimerId(window.setTimeout(poll, 6));
  }

  function dispose() {
    if (envHigh) envHigh.dispose();
    if (envUltra) envUltra.dispose();
    if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    renderer, scene, camera,
    lights: { sun: sunLight, hemi: hemiLight, fill: fillLight },
    bootQuality: bootPreset.tier,
    applyGraphicsPreset,
    resize, afterDraw, dispose,
  };
}
