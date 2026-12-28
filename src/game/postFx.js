import { createUltraPostProcess } from '../graphics/ultraPostProcess.ts';

/**
 * Lazy PC-Only Ultra Post-Processing facade.
 * ZERO EffectComposer / RenderTarget / GTAO allocations on Low or High:
 * those tiers always take the fast direct renderer.render(scene, camera) path.
 */
export function createPostFx(renderer, initialScene, initialCamera) {
  let ultra = null;
  let enabled = false;
  let lastW = 0;
  let lastH = 0;
  let lastPr = 1;

  function ensureBuilt() {
    if (ultra) return;
    const w = Math.max(1, lastW || window.innerWidth);
    const h = Math.max(1, lastH || window.innerHeight);
    ultra = createUltraPostProcess(renderer, initialScene, initialCamera, w, h, lastPr);
  }

  function disposePipeline() {
    if (ultra) {
      ultra.dispose();
      ultra = null;
    }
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
    lastW = w;
    lastH = h;
    lastPr = pr;
    if (ultra && enabled) ultra.resize(w, h, pr);
  }

  function render(scene, camera, isInterior = false) {
    if (!enabled || !ultra) {
      renderer.render(scene, camera);
      return;
    }
    ultra.render(scene, camera, isInterior);
  }

  return {
    setEnabled,
    resize,
    render,
    isEnabled: () => enabled && Boolean(ultra),
    dispose: disposePipeline,
  };
}
