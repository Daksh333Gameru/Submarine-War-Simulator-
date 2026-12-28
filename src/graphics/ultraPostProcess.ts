import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface UltraPostProcess {
  resize: (width: number, height: number, pixelRatio: number) => void;
  render: (scene: THREE.Scene, camera: THREE.Camera, isInterior: boolean) => void;
  dispose: () => void;
}

/**
 * PC-Only Ultra WebGL2 EffectComposer pipeline strictly gated behind ULTRA WARNING.
 * Pass order (exact Three.js linear-to-sRGB sequence):
 *   1. RenderPass(scene, camera) into HalfFloat HDR WebGLRenderTarget
 *   2. GTAOPass (crisp crevice contact shadows around consoles, crates, ribs, boots)
 *   3. UnrealBloomPass (selective HDR bloom ONLY for emissive > 1.02)
 *   4. SMAAPass (linear-space anti-aliasing BEFORE OutputPass)
 *   5. OutputPass (ACESFilmicToneMapping + sRGB conversion once at the end)
 */
export function createUltraPostProcess(
  renderer: THREE.WebGLRenderer,
  initialScene: THREE.Scene,
  initialCamera: THREE.Camera,
  initW: number,
  initH: number,
  initPr: number
): UltraPostProcess {
  const gl = renderer.getContext();
  const hasHalfFloat = renderer.capabilities.isWebGL2 &&
    Boolean(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));

  const w = Math.max(1, Math.round(initW));
  const h = Math.max(1, Math.round(initH));
  const pr = Math.max(0.5, Number(initPr) || 1);

  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0,
  });

  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(initialScene, initialCamera);

  let gtaoPass: GTAOPass | null = null;
  try {
    gtaoPass = new GTAOPass(initialScene, initialCamera, w, h);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.updateGtaoMaterial({
      radius: 0.36,
      distanceExponent: 1.8,
      thickness: 1.2,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 0.85,
      screenSpaceRadius: false,
    });
    gtaoPass.updatePdMaterial({
      lumaPhi: 10.0,
      depthPhi: 2.0,
      normalPhi: 3.0,
      radius: 4.0,
      radiusExponent: 1.0,
      rings: 2.0,
      samples: 8,
    });
  } catch {
    gtaoPass = null;
  }

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.40, 1.02);
  const smaaPass = new SMAAPass();
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  if (gtaoPass) composer.addPass(gtaoPass);
  composer.addPass(bloomPass);
  composer.addPass(smaaPass);
  composer.addPass(outputPass);

  composer.setPixelRatio(pr);
  composer.setSize(w, h);

  function resize(width: number, height: number, pixelRatio: number): void {
    const nw = Math.max(1, Math.round(width));
    const nh = Math.max(1, Math.round(height));
    const npr = Math.max(0.5, Number(pixelRatio) || 1);
    composer.setPixelRatio(npr);
    composer.setSize(nw, nh);
    if (gtaoPass) gtaoPass.setSize(nw, nh);
    bloomPass.resolution.set(nw, nh);
    smaaPass.setSize(nw * npr, nh * npr);
  }

  function render(scene: THREE.Scene, camera: THREE.Camera, isInterior: boolean): void {
    renderPass.scene = scene;
    renderPass.camera = camera;
    if (gtaoPass) {
      gtaoPass.scene = scene;
      gtaoPass.camera = camera;
      gtaoPass.blendIntensity = isInterior ? 0.92 : 0.65;
    }
    bloomPass.strength = isInterior ? 0.38 : 0.32;
    bloomPass.threshold = isInterior ? 1.02 : 1.06;
    composer.render();
  }

  function dispose(): void {
    if (gtaoPass) {
      gtaoPass.dispose();
      gtaoPass = null;
    }
    bloomPass.dispose();
    smaaPass.dispose();
    outputPass.dispose();
    composer.dispose();
    rt.dispose();
  }

  return { resize, render, dispose };
}
