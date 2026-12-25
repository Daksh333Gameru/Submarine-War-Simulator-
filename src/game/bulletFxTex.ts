import * as THREE from 'three';

/** Procedural bullet-hole decal texture: dark punctured core, bright scratched metal rim, soot halo. */
export function makeBulletHoleTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const soot = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  soot.addColorStop(0, 'rgba(8,10,12,0.92)'); soot.addColorStop(0.45, 'rgba(20,22,26,0.58)'); soot.addColorStop(1, 'rgba(15,17,20,0)');
  ctx.fillStyle = soot; ctx.fillRect(0, 0, 64, 64);
  const rim = ctx.createRadialGradient(32, 32, 6, 32, 32, 13);
  rim.addColorStop(0, 'rgba(215,225,235,0.92)'); rim.addColorStop(0.65, 'rgba(155,168,180,0.55)'); rim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(32, 32, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#040608'; ctx.beginPath(); ctx.arc(32, 32, 6.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(210,220,232,0.45)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3;
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * 7, 32 + Math.sin(a) * 7);
    ctx.lineTo(32 + Math.cos(a) * (13 + (i % 2) * 5), 32 + Math.sin(a) * (13 + (i % 2) * 5));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Shared soft radial alpha puff CanvasTexture (reused for BGMI green hit puff, smoke, and sea mist). */
export function makeSoftPuffTex(r: number, g: number, b: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d')!;
  const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, `rgba(${r},${g},${b},1.0)`);
  gr.addColorStop(0.42, `rgba(${r},${g},${b},0.68)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Lightweight single-draw-call ShaderMaterial with per-instance alpha fade (`aAlpha`). */
export function makeInstancedSpriteMat(tex: THREE.CanvasTexture, count: number) {
  const alphas = new Float32Array(count);
  const attr = new THREE.InstancedBufferAttribute(alphas, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex } },
    vertexShader: `attribute float aAlpha; varying vec2 vUv; varying float vAlpha;
      void main(){ vUv=uv; vAlpha=aAlpha; vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying float vAlpha;
      void main(){ vec4 t=texture2D(uMap,vUv); float a=t.a*vAlpha; if(a<0.01) discard; gl_FragColor=vec4(t.rgb,a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  return { mat, alphas, attr };
}
