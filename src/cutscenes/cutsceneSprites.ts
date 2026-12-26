import * as THREE from 'three';

export interface CutsceneSpriteTex {
  flame: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  foam: THREE.CanvasTexture;
  dispose: () => void;
}

function makeRadialCanvas(
  size: number,
  stops: Array<[number, string]>,
  noiseStrength = 0
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    for (let i = 0; i < stops.length; i++) grad.addColorStop(stops[i][0], stops[i][1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    if (noiseStrength > 0) {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + Math.sin(i * 4.3) * 0.4;
        const r = size * (0.12 + (i % 4) * 0.06);
        const cx = half + Math.cos(a) * r;
        const cy = half + Math.sin(a) * r;
        const br = size * (0.16 + (i % 3) * 0.05);
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, br);
        g.addColorStop(0, `rgba(255,255,255,${noiseStrength})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

let shared: CutsceneSpriteTex | null = null;
let refCount = 0;

/**
 * Shared zero-download procedural feathered sprite textures for cutscene
 * fire, billowing smoke, electrical sparks, and foamy ocean eruptions.
 */
export function acquireCutsceneSprites(): CutsceneSpriteTex {
  refCount++;
  if (shared) return shared;

  const flame = makeRadialCanvas(128, [
    [0.0, 'rgba(255,252,220,1.0)'],
    [0.24, 'rgba(255,196,68,0.92)'],
    [0.54, 'rgba(255,96,18,0.62)'],
    [0.82, 'rgba(180,32,8,0.18)'],
    [1.0, 'rgba(60,8,0,0.0)'],
  ]);
  const smoke = makeRadialCanvas(128, [
    [0.0, 'rgba(38,40,44,0.86)'],
    [0.38, 'rgba(26,28,32,0.62)'],
    [0.72, 'rgba(18,20,24,0.22)'],
    [1.0, 'rgba(10,12,15,0.0)'],
  ], 0.06);
  const spark = makeRadialCanvas(64, [
    [0.0, 'rgba(255,255,245,1.0)'],
    [0.28, 'rgba(255,220,120,0.9)'],
    [0.65, 'rgba(255,130,30,0.3)'],
    [1.0, 'rgba(255,80,0,0.0)'],
  ]);
  const foam = makeRadialCanvas(128, [
    [0.0, 'rgba(242,251,255,0.95)'],
    [0.35, 'rgba(204,234,248,0.68)'],
    [0.72, 'rgba(160,208,230,0.22)'],
    [1.0, 'rgba(140,195,220,0.0)'],
  ], 0.12);

  shared = {
    flame,
    smoke,
    spark,
    foam,
    dispose() {
      refCount = Math.max(0, refCount - 1);
      if (refCount > 0) return;
      flame.dispose();
      smoke.dispose();
      spark.dispose();
      foam.dispose();
      shared = null;
    },
  };
  return shared;
}
