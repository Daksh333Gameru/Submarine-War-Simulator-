import * as THREE from 'three';
export { SKY_VERT, SKY_FRAG, OCEAN_VERT, OCEAN_FRAG } from './oceanShader.ts';

/** Generates procedural sky PMREM env cubemap for High (lightweight) and Ultra (full physical sky). */
export function createSkyEnvMap(renderer: THREE.WebGLRenderer, tier: 'high' | 'ultra'): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), isUltra = tier === 'ultra';
  const domeGeo = new THREE.SphereGeometry(20, isUltra ? 32 : 20, isUltra ? 20 : 12);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        vec3 horizon = vec3(0.48, 0.68, 0.82);
        vec3 zenith = ${isUltra ? 'vec3(0.06, 0.28, 0.62)' : 'vec3(0.11, 0.36, 0.68)'};
        vec3 up = mix(horizon, zenith, pow(max(d.y, 0.0), 0.56));
        vec3 down = mix(vec3(0.04, 0.20, 0.34), vec3(0.01, 0.07, 0.15), pow(max(-d.y, 0.0), 0.55));
        vec3 col = mix(down, up, smoothstep(-0.08, 0.08, d.y));
        float s = max(dot(d, normalize(vec3(0.42, 0.56, -0.71))), 0.0);
        col += vec3(${isUltra ? '3.6, 3.2, 2.5' : '1.8, 1.7, 1.4'}) * pow(s, ${isUltra ? '72.0' : '36.0'}) + vec3(${isUltra ? '0.65, 0.58, 0.45' : '0.35, 0.34, 0.28'}) * pow(s, 6.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  const envTex = pmrem.fromScene(envScene, isUltra ? 0.025 : 0.055).texture;
  domeGeo.dispose(); domeMat.dispose(); pmrem.dispose();
  return envTex;
}

/** Subtle translucent additive volumetric light-cone meshes under overhead interior lamps (Ultra-only). */
export function createInteriorLightCones(parent: THREE.Object3D, lampPositions: number[]) {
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
  const group = new THREE.Group(); group.name = 'interior_volumetric_cones';
  for (let i = 0; i < lampPositions.length; i++) {
    const m = new THREE.Mesh(geo, mat); m.position.set(0, 2.55, lampPositions[i]); group.add(m);
  }
  group.visible = false; parent.add(group);
  return {
    setState(visible: boolean, redAlert: boolean) {
      group.visible = visible;
      mat.uniforms.uColor.value.setHex(redAlert ? 0xff4230 : 0xc8ebff);
      mat.uniforms.uOpacity.value = redAlert ? 0.09 : 0.072;
    },
    dispose() { parent.remove(group); geo.dispose(); mat.dispose(); },
  };
}
