import * as THREE from 'three';

export interface CutsceneSpriteTex {
  flame: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  foam: THREE.CanvasTexture;
  bubble: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

let shared: CutsceneSpriteTex | null = null;
let refCount = 0;

/**
 * Shared zero-download procedural sprite textures:
 * - Tapered pointed flame tongue (hot core, wispy orange tip)
 * - Soft organic wispy dark smoke & translucent steam/foam cloud (zero polka dots)
 * - Tiny translucent underwater bubble with subtle specular rim
 * - Sharp elongated electrical spark streak
 */
export function acquireCutsceneSprites(): CutsceneSpriteTex {
  refCount++;
  if (shared) return shared;

  // Tapered flickering flame tongue (narrow pointed top, wider hot base)
  const flame = makeCanvasTex(128, (ctx, s) => {
    ctx.save();
    ctx.translate(s * 0.5, s * 0.72);
    const drawTongue = (w: number, h: number, c0: string, c1: string, c2: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h * 0.3);
      ctx.bezierCurveTo(-w, h * 0.15, -w * 0.85, -h * 0.35, 0, -h);
      ctx.bezierCurveTo(w * 0.85, -h * 0.35, w, h * 0.15, 0, h * 0.3);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, h * 0.25, 0, -h);
      g.addColorStop(0.0, c0);
      g.addColorStop(0.45, c1);
      g.addColorStop(1.0, c2);
      ctx.fillStyle = g;
      ctx.fill();
    };
    drawTongue(s * 0.30, s * 0.64, 'rgba(255,105,16,0.82)', 'rgba(235,58,10,0.48)', 'rgba(140,18,0,0.0)');
    drawTongue(s * 0.19, s * 0.46, 'rgba(255,210,70,0.94)', 'rgba(255,140,28,0.68)', 'rgba(255,70,10,0.0)');
    drawTongue(s * 0.10, s * 0.26, 'rgba(255,254,225,1.0)', 'rgba(255,232,140,0.75)', 'rgba(255,180,60,0.0)');
    ctx.restore();
  });

  // Soft wispy multi-lobe organic smoke cloud (smooth radial falloff, zero hard dots)
  const makeWispyCloud = (rgb: string, maxAlpha: number) =>
    makeCanvasTex(128, (ctx, s) => {
      const puffs = [
        [0.50, 0.50, 0.36, 1.0],
        [0.37, 0.46, 0.28, 0.65],
        [0.62, 0.48, 0.27, 0.62],
        [0.48, 0.36, 0.25, 0.58],
        [0.54, 0.60, 0.26, 0.52],
        [0.40, 0.60, 0.22, 0.42],
        [0.60, 0.37, 0.20, 0.40],
      ];
      for (let i = 0; i < puffs.length; i++) {
        const [px, py, pr, a] = puffs[i];
        const g = ctx.createRadialGradient(px * s, py * s, 0, px * s, py * s, pr * s);
        g.addColorStop(0.0, `rgba(${rgb},${(maxAlpha * a).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(${rgb},${(maxAlpha * a * 0.45).toFixed(3)})`);
        g.addColorStop(1.0, `rgba(${rgb},0.0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }
    });

  const smoke = makeWispyCloud('28,32,38', 0.42);
  const foam = makeWispyCloud('218,238,248', 0.36);

  // Sharp elongated orange-yellow electric spark streak
  const spark = makeCanvasTex(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0.0, 'rgba(255,255,240,1.0)');
    g.addColorStop(0.22, 'rgba(255,215,96,0.92)');
    g.addColorStop(0.60, 'rgba(255,115,24,0.35)');
    g.addColorStop(1.0, 'rgba(255,70,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });

  // Soft translucent underwater bubble (hollow center + crisp subtle rim)
  const bubble = makeCanvasTex(64, (ctx, s) => {
    const c = s * 0.5;
    const g = ctx.createRadialGradient(c, c, s * 0.14, c, c, s * 0.44);
    g.addColorStop(0.0, 'rgba(200,245,255,0.06)');
    g.addColorStop(0.68, 'rgba(185,238,255,0.22)');
    g.addColorStop(0.86, 'rgba(230,252,255,0.48)');
    g.addColorStop(1.0, 'rgba(230,252,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c - s * 0.14, c - s * 0.14, s * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.fill();
  });

  shared = {
    flame, smoke, spark, foam, bubble,
    dispose() {
      refCount = Math.max(0, refCount - 1);
      if (refCount > 0) return;
      flame.dispose(); smoke.dispose(); spark.dispose(); foam.dispose(); bubble.dispose();
      shared = null;
    },
  };
  return shared;
}
