import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const CINEMA_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.24 },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.08 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      c = (c - 0.5) * uContrast + 0.5;
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(luma), c, uSaturation);
      vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
      float vig = 1.0 - dot(d, d) * uVignette;
      gl_FragColor = vec4(clamp(c * vig, 0.0, 1.0), tex.a);
    }`,
};

/**
 * Lazy HDR post-processing pipeline: allocates ZERO WebGLRenderTargets or
 * UnrealBloomPass buffers on mobile or Low/High modes until explicitly enabled.
 */
export function createPostFx(renderer, initialScene, initialCamera) {
  let rt = null, composer = null, renderPass = null, bloomPass = null, gradePass = null;
  let enabled = false, lastW = 0, lastH = 0, lastPr = 1;

  function ensureBuilt() {
    if (composer) return;
    const gl = renderer.getContext();
    const isMob = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.innerWidth <= 900 && 'ontouchstart' in window);
    const hasHalfFloat = !isMob && renderer.capabilities.isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));
    const w = Math.max(1, lastW || window.innerWidth);
    const h = Math.max(1, lastH || window.innerHeight);

    rt = new THREE.WebGLRenderTarget(w, h, {
      type: hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: !isMob && renderer.capabilities.isWebGL2 ? 2 : 0,
    });
    composer = new EffectComposer(renderer, rt);
    renderPass = new RenderPass(initialScene, initialCamera);
    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.46, 0.94);
    const outputPass = new OutputPass();
    gradePass = new ShaderPass(CINEMA_GRADE_SHADER);

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.addPass(gradePass);
    composer.setPixelRatio(lastPr);
    composer.setSize(w, h);
  }

  function disposePipeline() {
    if (bloomPass) { bloomPass.dispose(); bloomPass = null; }
    if (composer) { composer.dispose(); composer = null; }
    if (rt) { rt.dispose(); rt = null; }
    renderPass = null;
    gradePass = null;
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (enabled) ensureBuilt();
    else disposePipeline();
  }

  function resize(width, height, pixelRatio) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const pr = Math.max(0.5, Number(pixelRatio) || 1);
    if (w === lastW && h === lastH && Math.abs(pr - lastPr) < 0.01) return;
    lastW = w; lastH = h; lastPr = pr;
    if (!composer || !enabled) return;
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  }

  function render(scene, camera, isInterior = false) {
    if (!enabled || !composer) {
      renderer.render(scene, camera);
      return;
    }
    renderPass.scene = scene;
    renderPass.camera = camera;
    bloomPass.strength = isInterior ? 0.36 : 0.32;
    bloomPass.threshold = isInterior ? 0.88 : 0.96;
    gradePass.uniforms.uVignette.value = isInterior ? 0.42 : 0.18;
    gradePass.uniforms.uContrast.value = isInterior ? 1.11 : 1.06;
    composer.render();
  }

  return { setEnabled, resize, render, isEnabled: () => enabled && Boolean(composer), dispose: disposePipeline };
}
