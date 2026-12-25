/**
 * Injects animated, depth-attenuated world-space underwater sunlit caustics
 * directly into Three.js PBR materials (MeshStandardMaterial / MeshPhysicalMaterial)
 * via onBeforeCompile so submerged hulls, sails, torpedo hatches, and ship keels
 * shimmer realistically with dancing ocean light on High GFX.
 */
export const causticUniforms = {
  uCausticTime: { value: 0 },
  uCausticStrength: { value: 1.0 },
};

export function attachUnderwaterCaustics(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticTime = causticUniforms.uCausticTime;
    shader.uniforms.uCausticStrength = causticUniforms.uCausticStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCausticWPos;
        varying vec3 vCausticWNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 cLocalPos = vec4(transformed, 1.0);
        vec3 cLocalNorm = objectNormal;
        #ifdef USE_INSTANCING
          cLocalPos = instanceMatrix * cLocalPos;
          cLocalNorm = mat3(instanceMatrix) * cLocalNorm;
        #endif
        vCausticWPos = (modelMatrix * cLocalPos).xyz;
        vCausticWNorm = normalize(mat3(modelMatrix) * cLocalNorm);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCausticTime;
        uniform float uCausticStrength;
        varying vec3 vCausticWPos;
        varying vec3 vCausticWNorm;
        float causticPattern(vec2 p, float t) {
          float w1 = sin(p.x * 0.72 + t * 1.35 + sin(p.y * 0.54 - t * 0.95));
          float w2 = sin(p.y * 0.85 - t * 1.15 + cos(p.x * 0.62 + t * 1.08));
          float w3 = sin((p.x + p.y) * 0.48 + t * 0.88);
          float ridge = 1.0 - abs(w1 + w2) * 0.5;
          return pow(clamp(ridge * (0.65 + 0.35 * w3), 0.0, 1.0), 3.4);
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (uCausticStrength > 0.01 && vCausticWPos.y < -0.1) {
          float subMask = smoothstep(-0.1, -1.6, vCausticWPos.y);
          float depthFade = 1.0 - smoothstep(4.0, 44.0, -vCausticWPos.y);
          float upMask = smoothstep(-0.12, 0.72, vCausticWNorm.y);
          float c = causticPattern(vCausticWPos.xz * 0.68, uCausticTime);
          reflectedLight.directDiffuse += vec3(0.32, 0.86, 0.94) * c * subMask * depthFade * upMask * uCausticStrength * 0.85;
        }`
      );
  };
  material.customProgramCacheKey = () => 'uw_caustics_pbr_v1';
  return material;
}

export function updateUnderwaterCaustics(time, highQuality) {
  causticUniforms.uCausticTime.value = time;
  causticUniforms.uCausticStrength.value = highQuality ? 1.0 : 0.0;
}
