import * as THREE from 'three';

const SHAFT_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Soft-feathered volumetric gradient light shaft fading smoothly to 0 on ALL 4 edges. */
const SHAFT_FRAG = `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float sideFade = pow(sin(vUv.x * 3.14159265), 2.4);
  float vertFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.68, vUv.y);
  float streak = 0.68 + 0.32 * sin(vUv.x * 16.0 + uTime * 1.15);
  float shimmer = 0.82 + 0.18 * cos(vUv.y * 10.0 - uTime * 1.7);
  float alpha = sideFade * vertFade * streak * shimmer * uOpacity;
  gl_FragColor = vec4(uColor, alpha);
}`;

export interface SoftLightShafts {
  group: THREE.Group;
  setQuality: (highQuality: boolean) => void;
  update: (time: number, centerX: number, centerZ: number, alpha: number) => void;
  dispose: () => void;
}

/**
 * Replaces blocky polygonal Cone/Cylinder god-rays with soft-feathered
 * crossed gradient plane light shafts that gently sway and shimmer underwater.
 */
export function createSoftLightShafts(parent: THREE.Object3D, count = 10, spread = 42, height = 44): SoftLightShafts {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0x88e6f8) },
    },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const geo = new THREE.PlaneGeometry(14, height);
  const seeds: Array<{ pivot: THREE.Group; bx: number; bz: number; phase: number }> = [];
  for (let i = 0; i < count; i++) {
    const pivot = new THREE.Group();
    const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.25;
    const rad = 6 + (i % 4) * (spread * 0.25);
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    pivot.position.set(bx, -height * 0.44, bz);
    pivot.rotation.set(0.18, ang * 0.4, -0.22);

    const p1 = new THREE.Mesh(geo, mat);
    const p2 = new THREE.Mesh(geo, mat);
    p2.rotation.y = Math.PI * 0.5;
    pivot.add(p1, p2);
    group.add(pivot);
    seeds.push({ pivot, bx, bz, phase: i * 0.87 });
  }
  group.visible = false;
  parent.add(group);

  return {
    group,
    setQuality(highQuality: boolean) {
      const cap = highQuality ? seeds.length : Math.max(4, Math.floor(seeds.length * 0.5));
      for (let i = 0; i < seeds.length; i++) seeds[i].pivot.visible = i < cap;
    },
    update(time: number, centerX: number, centerZ: number, alpha: number) {
      group.visible = alpha > 0.004;
      if (!group.visible) return;
      group.position.set(centerX, 0, centerZ);
      mat.uniforms.uTime.value = time;
      mat.uniforms.uOpacity.value = alpha;
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        if (!s.pivot.visible) continue;
        s.pivot.position.x = s.bx + Math.sin(time * 0.34 + s.phase) * 2.4;
        s.pivot.position.z = s.bz + Math.cos(time * 0.29 + s.phase) * 2.4;
      }
    },
    dispose() {
      parent.remove(group);
      geo.dispose();
      mat.dispose();
    },
  };
}
