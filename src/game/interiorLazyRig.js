import * as THREE from 'three';
import { createInteriorEnvTexture, createInteriorLightCones } from './interiorEnv.js';
import { createInteriorTextures } from './interiorTextures.js';
import { buildInteriorModel } from './interiorModel.js';

const DUST_COUNT = 110;

/**
 * Lazy builder for the heavy submarine interior GPU/CPU assets:
 * industrial PMREM environment, Sobel normal-map textures, walkable model
 * (including Escape Bay & First Aid Box), moody lighting rig, and dust motes.
 */
export function buildInteriorRig(scene, renderer, particleTex, maxAniso) {
  const interiorEnv = createInteriorEnvTexture(renderer);
  scene.environment = interiorEnv;

  const textures = createInteriorTextures(maxAniso);
  const model = buildInteriorModel(textures);
  scene.add(model.root);

  const hemi = new THREE.HemisphereLight(0x8cb8d8, 0x0b1219, 0.34);
  scene.add(hemi);

  const compLights = [
    new THREE.PointLight(0xd4eeff, 23, 16, 1.5),
    new THREE.PointLight(0xdff2ff, 22, 14, 1.65),
    new THREE.PointLight(0xffdfb8, 16, 12, 1.7),
    new THREE.PointLight(0xffb870, 21, 13, 1.65),
    new THREE.PointLight(0xffe0b2, 22, 14, 1.6),
  ];
  [[-11.0], [-1.2], [6.2], [11.2], [17.8]].forEach(([z], i) => {
    compLights[i].position.set(0, 3.85, z);
    scene.add(compLights[i]);
  });

  const spots = [-10.8, -1.4, 11.0].map((z, i) => {
    const sp = new THREE.SpotLight(i === 2 ? 0xffc688 : 0xe4f4ff, 34, 14, Math.PI * 0.42, 0.65, 1.5);
    sp.position.set(0, 4.25, z); sp.target.position.set(0, 0, z);
    sp.castShadow = false; sp.shadow.mapSize.set(1024, 1024);
    sp.shadow.bias = -0.0005; sp.shadow.normalBias = 0.02;
    scene.add(sp, sp.target); return sp;
  });

  const lightCones = createInteriorLightCones(scene, [-10.8, -1.4, 6.2, 11.0]);
  const cicGlow = new THREE.PointLight(0x2ce8d4, 7.5, 6.8, 1.85);
  cicGlow.position.set(0, 1.48, -3.2); scene.add(cicGlow);

  const dustPos = new Float32Array(DUST_COUNT * 3);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 4.2;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 3.4;
    dustPos[i * 3 + 2] = -14.8 + Math.random() * 27.6;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: particleTex, color: 0xcbe8f8, size: 0.055,
    transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  function applyLighting(quality, redAlert) {
    const detailed = quality !== 'low', isUltra = quality === 'ultra';
    const cols = redAlert ? [0xff3224, 0xff3224, 0xff3224, 0xff3224, 0xff3224] : [0xd2ecff, 0xdff2ff, 0xffdfb6, 0xffb86b, 0xffe0b2];
    hemi.color.setHex(redAlert ? 0xff4638 : 0x8db8d8);
    hemi.groundColor.setHex(redAlert ? 0x1e0608 : 0x0b1219);
    hemi.intensity = redAlert ? (detailed ? 0.24 : 0.65) : (isUltra ? 0.28 : detailed ? 0.42 : 0.96);
    model.lampMat.emissive.setHex(redAlert ? 0xff2a20 : 0xdff4ff);
    model.lampMat.emissiveIntensity = redAlert ? 2.6 : (isUltra ? 2.45 : 1.85);
    model.escapeBay?.setAlertMode(redAlert);
    scene.fog.color.setHex(redAlert ? 0x160506 : 0x070e15);
    scene.background.setHex(redAlert ? 0x120405 : 0x050a0f);
    cicGlow.visible = detailed;
    cicGlow.color.setHex(redAlert ? 0xff3c2c : 0x2ce8d4);
    cicGlow.intensity = redAlert ? 6.0 : 8.0;
    dustPoints.visible = detailed;
    dustMat.color.setHex(redAlert ? 0xff8a7a : 0xcbe8f8);
    for (let i = 0; i < compLights.length; i++) {
      compLights[i].color.setHex(cols[i]);
      compLights[i].visible = detailed || i === 1;
      compLights[i].intensity = (isUltra ? 15 : detailed ? 20 : 25) + (i === 0 ? 5 : 0);
    }
    lightCones.setState(detailed, redAlert);
    model.envPolish?.setQualityTier(quality);
    for (let i = 0; i < spots.length; i++) {
      spots[i].visible = isUltra;
      spots[i].color.setHex(redAlert ? 0xff3828 : (i === 2 ? 0xffc688 : 0xe4f4ff));
    }
  }

  function jostleDust() {
    for (let i = 0; i < DUST_COUNT; i++) dustPos[i * 3 + 1] = Math.max(0.5, dustPos[i * 3 + 1] - Math.random() * 0.45);
    dustGeo.attributes.position.needsUpdate = true;
  }

  function updateDust(dt, elapsed) {
    if (!dustPoints.visible) return;
    for (let i = 0; i < DUST_COUNT; i++) {
      dustPos[i * 3 + 1] += Math.sin(elapsed * 0.6 + i) * 0.04 * dt;
      if (dustPos[i * 3 + 1] > 3.9) dustPos[i * 3 + 1] = 0.5;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  function dispose() {
    scene.environment = null;
    dustGeo.dispose(); dustMat.dispose(); interiorEnv.dispose(); lightCones.dispose();
    for (const sp of spots) if (sp.shadow.map) { sp.shadow.map.dispose(); sp.shadow.map = null; }
    model.dispose(); textures.dispose();
  }

  return { model, textures, applyLighting, jostleDust, updateDust, dispose };
}
