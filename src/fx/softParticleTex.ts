import * as THREE from 'three';

let sharedTex: THREE.CanvasTexture | null = null;
let refs = 0;

/**
 * Single shared pre-allocated soft radial-alpha particle texture where alpha
 * smoothly reaches 0.0 well before quad edges (zero hard squares or polka dots).
 */
export function acquireSoftParticleTex(): THREE.CanvasTexture {
  refs += 1;
  if (sharedTex) return sharedTex;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half * 0.88);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.72)');
    g.addColorStop(0.58, 'rgba(255,255,255,0.24)');
    g.addColorStop(0.84, 'rgba(255,255,255,0.04)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  sharedTex = new THREE.CanvasTexture(c);
  sharedTex.needsUpdate = true;
  return sharedTex;
}

export function releaseSoftParticleTex(): void {
  refs = Math.max(0, refs - 1);
  if (refs === 0 && sharedTex) {
    sharedTex.dispose();
    sharedTex = null;
  }
}
