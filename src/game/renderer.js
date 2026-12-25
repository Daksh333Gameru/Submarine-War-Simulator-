import * as THREE from 'three';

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
 * Generates a realistic procedural maritime HDR-style environment reflection map
 * (azure sky dome + bright warm sun disc + deep pelagic ocean bounce) so metallic
 * bronze propellers, wet clearcoated steel hulls, and glass reflect real sky & sea.
 */
function createMaritimeEnvTexture(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 up = mix(vec3(0.85, 0.94, 1.0), vec3(0.14, 0.48, 0.84), pow(max(d.y, 0.0), 0.55));
        vec3 down = mix(vec3(0.08, 0.34, 0.46), vec3(0.02, 0.14, 0.22), pow(max(-d.y, 0.0), 0.6));
        vec3 col = mix(down, up, smoothstep(-0.08, 0.08, d.y));
        vec3 sunDir = normalize(vec3(0.42, 0.56, -0.71));
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(3.2, 2.9, 2.3) * pow(s, 48.0) + vec3(0.75, 0.68, 0.52) * pow(s, 6.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  const envTex = pmrem.fromScene(envScene, 0.035).texture;
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * Sets up the mobile-optimized WebGLRenderer, scene, camera, maritime PMREM
 * reflections, 2048px soft shadow rig, and warm/cool ocean lighting.
 */
export function createRenderSetup(container, initialQuality, isSoftwareGl) {
  const isMobInit = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.innerWidth <= 900 && 'ontouchstart' in window);
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobInit,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = 'block w-full h-full touch-control';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc4e5f7);
  scene.fog = new THREE.FogExp2(0xc4e5f7, 0.0009);

  const camera = new THREE.PerspectiveCamera(
    52,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    0.5,
    2400
  );
  scene.add(camera);

  const envTex = createMaritimeEnvTexture(renderer);
  scene.environment = envTex;

  const isMob = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.innerWidth <= 900 && 'ontouchstart' in window);
  const sunLight = new THREE.DirectionalLight(0xfff4d8, 2.6);
  const shadowRes = isMob ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  sunLight.shadow.radius = isMob ? 2.0 : 2.8;
  Object.assign(sunLight.shadow.camera, {
    near: 10, far: 250, left: -36, right: 36, top: 36, bottom: -36,
  });
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x90d0f5, 0x14485e, 1.2);
  const fillLight = new THREE.DirectionalLight(0x58cde0, 0.62);
  fillLight.position.set(-45, 22, -65);
  scene.add(hemiLight, fillLight);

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
    envTex.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    renderer, scene, camera,
    lights: { sun: sunLight, hemi: hemiLight, fill: fillLight },
    resize, afterDraw, dispose,
  };
}
