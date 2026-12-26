import * as THREE from 'three';

/**
 * Generates a dedicated moody industrial submarine interior PMREM environment
 * map (dark gunmetal pressure-hull wrap + crisp overhead caged fluorescent
 * light strips + subtle cyan console bounce + warm engine-bay glow) so chrome
 * periscopes, brushed steel, brass valves, and wet diamond-plate decks reflect
 * an authentic submarine cabin instead of bright daytime blue sky.
 */
export function createInteriorEnvTexture(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        // Dark oily steel hull surround
        vec3 base = mix(vec3(0.02, 0.03, 0.04), vec3(0.055, 0.075, 0.095), smoothstep(-0.6, 0.6, d.y));
        // Overhead fluorescent strip reflections along the ceiling spine
        float stripX = exp(-pow(d.x * 4.5, 2.0));
        float ceiling = smoothstep(0.45, 0.88, d.y);
        float pulse = 0.55 + 0.45 * pow(max(0.0, cos(d.z * 9.0)), 4.0);
        vec3 lamp = vec3(2.4, 2.55, 2.65) * stripX * ceiling * pulse;
        // Subtle warm aft engine glow (+Z) & cool tactical cyan CIC console bounce (-Z/sides)
        vec3 warmAft = vec3(0.42, 0.24, 0.11) * smoothstep(0.2, 0.9, d.z) * (1.0 - abs(d.y));
        vec3 cyanCic = vec3(0.06, 0.28, 0.30) * smoothstep(0.1, 0.85, abs(d.x)) * smoothstep(0.25, -0.35, d.y);
        gl_FragColor = vec4(base + lamp + warmAft + cyanCic, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * Converts a grayscale height canvas into a crisp Tangent-Space Normal Map
 * using a 3x3 Sobel gradient filter for real-life 3D steel rivets, diamond
 * treads, panel bevels, and louver grooves.
 */
export function heightCanvasToNormalTex(heightCanvas, strength = 2.6, repeatX = 1, repeatY = 1, maxAniso = 4) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1), tc = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y), mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), bc = sample(x, y + 1), br = sample(x + 1, y + 1);

      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle translucent additive volumetric light-cone meshes under overhead interior lamps (Ultra-only). */
export function createInteriorLightCones(parent, lampPositions) {
  const geo = new THREE.ConeGeometry(1.55, 3.6, 16, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xcceeff) }, uOpacity: { value: 0.075 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() {
      vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { float e = pow(abs(dot(vN, vV)), 1.75), f = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
      gl_FragColor = vec4(uColor, e * f * uOpacity); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const group = new THREE.Group();
  group.name = 'interior_volumetric_cones';
  for (let i = 0; i < lampPositions.length; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, 2.55, lampPositions[i]);
    group.add(m);
  }
  group.visible = false;
  parent.add(group);
  return {
    setState(visible, redAlert) {
      group.visible = visible;
      mat.uniforms.uColor.value.setHex(redAlert ? 0xff4230 : 0xc8ebff);
      mat.uniforms.uOpacity.value = redAlert ? 0.09 : 0.072;
    },
    dispose() { parent.remove(group); geo.dispose(); mat.dispose(); },
  };
}

