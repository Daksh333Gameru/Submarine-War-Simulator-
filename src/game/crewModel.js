import * as THREE from 'three';
import { createHumanSkinSet, createHumanEyeTexture, createUniformTexture } from './crewTextures.js';

function attachSkinSubsurface(mat, tintHex, strength) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: new THREE.Color(tintHex) };
    shader.uniforms.uSssStr = { value: strength };
    shader.fragmentShader = `uniform vec3 uSssColor;\nuniform float uSssStr;\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       vec3 viewDirS = normalize(vViewPosition);
       float rimS = pow(1.0 - max(dot(normal, viewDirS), 0.0), 2.4);
       reflectedLight.directDiffuse += uSssColor * (0.14 + rimS * 0.28) * uSssStr;`
    );
  };
  return mat;
}

/**
 * Builds an articulated 14-part 1.75m naval submariner mesh with nested limb pivots
 * (pelvis -> torso -> neck -> head, shoulders -> elbows -> gloved hands, hips -> knees -> combat boots),
 * matte fabric PBR materials (roughness 0.85, metalness 0.05), life-vest straps, and navy officer cap.
 */
export function buildCrewMember(profile, quality, maxAniso = 4) {
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const detailed = quality !== 'low', isUltra = quality === 'ultra';

  const skinSet = createHumanSkinSet(profile, quality, maxAniso);
  track(skinSet.albedoMap);
  if (skinSet.normalMap) track(skinSet.normalMap);
  if (skinSet.roughnessMap) track(skinSet.roughnessMap);
  const eyeTex = track(createHumanEyeTexture(profile.iris));
  const uniTex = track(createUniformTexture(profile.rank, maxAniso));

  const skinMat = track(isUltra
    ? attachSkinSubsurface(new THREE.MeshPhysicalMaterial({
        map: skinSet.albedoMap, normalMap: skinSet.normalMap, normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: skinSet.roughnessMap, roughness: 0.62, metalness: 0.0,
        sheen: 0.35, sheenRoughness: 0.72, sheenColor: new THREE.Color(0xf4c2b2),
      }), 0xd65a3c, 0.85)
    : detailed
      ? attachSkinSubsurface(new THREE.MeshStandardMaterial({
          map: skinSet.albedoMap, normalMap: skinSet.normalMap, normalScale: new THREE.Vector2(0.35, 0.35),
          roughnessMap: skinSet.roughnessMap, roughness: 0.64, metalness: 0.0,
        }), 0xc85438, 0.52)
      : new THREE.MeshStandardMaterial({ map: skinSet.albedoMap, roughness: 0.72, metalness: 0.0 }));

  const handSkinMat = track(new THREE.MeshStandardMaterial({
    color: new THREE.Color(profile.skin[0] / 255, profile.skin[1] / 255, profile.skin[2] / 255),
    roughness: 0.68, metalness: 0.0,
  }));
  const eyeMat = track(isUltra
    ? new THREE.MeshPhysicalMaterial({ map: eyeTex, roughness: 0.05, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05 })
    : new THREE.MeshStandardMaterial({ map: eyeTex, roughness: 0.14, metalness: 0.0 }));
  const hairMat = track(new THREE.MeshStandardMaterial({ color: profile.hair, roughness: 0.88, metalness: 0.02 }));
  const uniMat = track(new THREE.MeshStandardMaterial({ color: 0x1a2a3e, map: uniTex, roughness: 0.85, metalness: 0.05 }));
  const capFabricMat = track(new THREE.MeshStandardMaterial({ color: 0x132030, roughness: 0.85, metalness: 0.05 }));
  const lifeVestMat = track(new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.82, metalness: 0.14 }));
  const harnessMat = track(new THREE.MeshStandardMaterial({ color: 0x18202a, roughness: 0.86, metalness: 0.10 }));
  const gearDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x14191f, roughness: 0.85, metalness: 0.05 }));
  const visorMat = track(new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.55, metalness: 0.12 }));
  const badgeMat = track(new THREE.MeshStandardMaterial({
    color: profile.rank >= 4 ? 0xdcb24c : 0x9fb0c2, roughness: 0.35, metalness: 0.75,
  }));

  const shadowize = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const seg = detailed ? 14 : 10;

  // 1. Pelvis root (hips at y = 0.88m so boots plant cleanly at y = 0.00m; total height ~1.75m)
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.88; root.add(hips);
  const pelvis = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.132, 0.07, 6, seg)), uniMat));
  pelvis.scale.set(1.16, 0.80, 0.82); hips.add(pelvis);

  // 2. Torso: dark navy uniform jacket + matte tactical vest carrier & shoulder harness
  const spine = new THREE.Group(); spine.position.y = 0.06; hips.add(spine);
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.142, 0.02), new THREE.Vector2(0.136, 0.14),
    new THREE.Vector2(0.168, 0.32), new THREE.Vector2(0.192, 0.43), new THREE.Vector2(0.132, 0.49), new THREE.Vector2(0.066, 0.52),
  ];
  const torso = shadowize(new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, detailed ? 18 : 12)), uniMat));
  torso.scale.set(1.14, 1.0, 0.72); spine.add(torso);

  const jacketPlacket = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.42, 0.02)), capFabricMat));
  jacketPlacket.position.set(0, 0.25, 0.124);
  const belt = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.148, 0.048, seg)), gearDarkMat));
  belt.scale.set(1.12, 1.0, 0.76); belt.position.y = 0.03;
  const buckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.042, 0.02)), badgeMat);
  buckle.position.set(0, 0.03, 0.115);
  const collar = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.104, 0.068, seg)), capFabricMat));
  collar.position.y = 0.495;
  spine.add(jacketPlacket, belt, buckle, collar);

  // Matte dark-slate tactical plate carrier + shoulder harness straps + front mag pouches
  const plateCarrier = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(0.30, 0.29, 0.24)), lifeVestMat));
  plateCarrier.position.set(0, 0.27, 0.01);
  const strapGeo = track(new THREE.BoxGeometry(0.042, 0.26, 0.032));
  for (const s of [-1, 1]) {
    const fStrap = shadowize(new THREE.Mesh(strapGeo, harnessMat));
    fStrap.position.set(s * 0.092, 0.36, 0.118); fStrap.rotation.x = 0.08;
    const bStrap = shadowize(new THREE.Mesh(strapGeo, harnessMat));
    bStrap.position.set(s * 0.092, 0.36, -0.105); bStrap.rotation.x = -0.08;
    spine.add(fStrap, bStrap);
  }
  const pouchGeo = track(new THREE.BoxGeometry(0.068, 0.095, 0.042));
  for (const px of [-0.085, 0, 0.085]) {
    const pouch = shadowize(new THREE.Mesh(pouchGeo, harnessMat));
    pouch.position.set(px, 0.19, 0.135); spine.add(pouch);
  }
  spine.add(plateCarrier);

  // 3. Neck & 4. Sculpted Head + Dark Navy Officer Cap, Brim & Subtle Dark Visor
  const neck = new THREE.Group(); neck.position.set(0, 0.51, 0.01); spine.add(neck);
  const neckMesh = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.076, 0.095, 12)), handSkinMat));
  neckMesh.position.y = 0.04; neck.add(neckMesh);

  const head = new THREE.Group(); head.position.set(0, 0.072, 0.01); neck.add(head);
  const headProfile = [
    new THREE.Vector2(0.0, 0.0), new THREE.Vector2(0.046, 0.018), new THREE.Vector2(0.072, 0.048),
    new THREE.Vector2(0.084, 0.098), new THREE.Vector2(0.090, 0.145), new THREE.Vector2(0.086, 0.192),
    new THREE.Vector2(0.064, 0.226), new THREE.Vector2(0.0, 0.238),
  ];
  const headGeo = track(new THREE.LatheGeometry(headProfile, detailed ? 22 : 14));
  headGeo.rotateY(Math.PI);
  const headMesh = shadowize(new THREE.Mesh(headGeo, skinMat));
  headMesh.scale.set(0.94, 1.0, 1.06); head.add(headMesh);

  const nose = shadowize(new THREE.Mesh(track(new THREE.ConeGeometry(0.015, 0.038, 8)), handSkinMat));
  nose.rotation.x = Math.PI * 0.42; nose.position.set(0, 0.098, 0.096); head.add(nose);
  const earGeo = track(new THREE.SphereGeometry(0.020, 8, 8));
  const lEar = new THREE.Mesh(earGeo, handSkinMat); lEar.scale.set(0.45, 1.15, 0.72); lEar.position.set(-0.082, 0.108, 0);
  const rEar = lEar.clone(); rEar.position.x = 0.082; head.add(lEar, rEar);

  const eyeGeo = track(new THREE.SphereGeometry(0.0145, 12, 10));
  const lidGeo = track(new THREE.SphereGeometry(0.0158, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const eyelids = [];
  for (const dir of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(dir * 0.030, 0.120, 0.076); eye.rotation.y = -Math.PI * 0.5;
    const lid = new THREE.Mesh(lidGeo, handSkinMat);
    lid.position.copy(eye.position); lid.rotation.x = -0.35;
    head.add(eye, lid); eyelids.push(lid);
  }

  const hairBack = new THREE.Mesh(track(new THREE.SphereGeometry(0.092, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)), hairMat);
  hairBack.scale.set(0.95, 1.0, 1.06); hairBack.position.set(0, 0.135, -0.008); head.add(hairBack);

  // Dark navy naval officer cap with sloped crown, dark band, curved brim, and subtle dark visor
  const capGroup = new THREE.Group(); capGroup.position.set(0, 0.192, 0.004); head.add(capGroup);
  const capCrown = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.112, 0.092, 0.048, 18)), capFabricMat));
  capCrown.position.y = 0.034; capCrown.rotation.x = -0.07;
  const capBand = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.093, 0.094, 0.026, 18)), gearDarkMat));
  capBand.position.y = 0.004;
  const capBrim = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.088, 0.011, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84)), visorMat));
  capBrim.position.set(0, -0.005, 0.056); capBrim.rotation.x = 0.24;
  const capVisorShade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.076, 0.076, 0.018, 12, 1, true, -Math.PI * 0.36, Math.PI * 0.72)), visorMat);
  capVisorShade.position.set(0, -0.014, 0.054); capVisorShade.rotation.x = 0.18;
  const capBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.022, 0.012)), badgeMat);
  capBadge.position.set(0, 0.024, 0.098);
  capGroup.add(capCrown, capBand, capBrim, capVisorShade, capBadge);

  // Sculpted ballistic tactical helmet (toggled ON during Stage 3 Deck Hijack only)
  const tacHelmetGroup = new THREE.Group(); tacHelmetGroup.position.set(0, 0.132, -0.003); tacHelmetGroup.visible = false;
  const tacHelmMat = track(new THREE.MeshStandardMaterial({ color: 0x222c36, roughness: 0.78, metalness: 0.14 }));
  const tacDome = shadowize(new THREE.Mesh(track(new THREE.SphereGeometry(0.108, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.60)), tacHelmMat));
  tacDome.scale.set(0.95, 0.96, 1.07);
  const tacRim = shadowize(new THREE.Mesh(track(new THREE.TorusGeometry(0.106, 0.012, 6, 16)), gearDarkMat));
  tacRim.rotation.x = Math.PI / 2; tacRim.scale.set(0.96, 1.07, 1); tacRim.position.y = 0.002;
  const tacNvg = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.034, 0.024)), gearDarkMat);
  tacNvg.position.set(0, 0.050, 0.108);
  const tacVisor = new THREE.Mesh(track(new THREE.BoxGeometry(0.134, 0.034, 0.034)), visorMat);
  tacVisor.position.set(0, -0.012, 0.082);
  tacHelmetGroup.add(tacDome, tacRim, tacNvg, tacVisor);
  head.add(tacHelmetGroup);

  const setTacticalHelmet = (on) => { capGroup.visible = !on; tacHelmetGroup.visible = Boolean(on); };

  // 5–8. Nested Arms: Shoulder -> Upper Arm -> Elbow Pivot -> Forearm -> Dark Gloved Hand
  const makeArm = (side) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.214, 0.43, 0); spine.add(shoulder);
    const uArm = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.048, 0.19, 5, seg)), uniMat));
    uArm.position.y = -0.13; shoulder.add(uArm);
    const elbow = new THREE.Group(); elbow.position.y = -0.26; shoulder.add(elbow);
    const fArm = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.040, 0.18, 5, seg)), uniMat));
    fArm.position.y = -0.12; elbow.add(fArm);
    const gloveCuff = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.032, 0.038, 10)), gearDarkMat));
    gloveCuff.position.y = -0.22;
    const glovePalm = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.030, 0.048, 4, 8)), gearDarkMat));
    glovePalm.scale.set(0.76, 1.0, 1.15); glovePalm.position.set(0, -0.268, 0.008);
    const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.012, 0.026, 4, 6)), gearDarkMat);
    thumb.position.set(-side * 0.020, -0.254, 0.032); thumb.rotation.x = -0.35;
    elbow.add(gloveCuff, glovePalm, thumb);
    return { shoulder, elbow, hand: glovePalm };
  };

  // 9–14. Nested Legs: Hip -> Thigh -> Knee Pivot -> Shin -> Dark Combat Boot (sole at y=0)
  const makeLeg = (side) => {
    const hip = new THREE.Group(); hip.position.set(side * 0.098, -0.02, 0); hips.add(hip);
    const thigh = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.068, 0.28, 5, seg)), uniMat));
    thigh.position.y = -0.19; hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -0.40; hip.add(knee);
    const shin = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.052, 0.27, 5, seg)), uniMat));
    shin.position.y = -0.19; knee.add(shin);
    const foot = new THREE.Group(); foot.position.y = -0.39; knee.add(foot);
    const bootShaft = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.052, 0.095, 10)), gearDarkMat));
    bootShaft.position.y = -0.005;
    const bootMid = shadowize(new THREE.Mesh(track(new THREE.CapsuleGeometry(0.046, 0.11, 5, 10)), gearDarkMat));
    bootMid.rotation.x = Math.PI / 2; bootMid.scale.set(1.05, 1.0, 0.72); bootMid.position.set(0, -0.040, 0.048);
    const bootSole = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(0.098, 0.022, 0.225)), gearDarkMat));
    bootSole.position.set(0, -0.059, 0.046);
    foot.add(bootShaft, bootMid, bootSole);
    return { hip, knee, foot };
  };

  const leftArm = makeArm(-1), rightArm = makeArm(1);
  const leftLeg = makeLeg(-1), rightLeg = makeLeg(1);

  return {
    root,
    joints: { hips, spine, neck, head, eyelids, leftArm, rightArm, leftLeg, rightLeg },
    setTacticalHelmet,
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
