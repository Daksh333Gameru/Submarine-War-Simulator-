import * as THREE from 'three';
import { attachBowTorpedoTubes } from './bowTubes.js';
import { attachUnderwaterCaustics } from './hullCaustics.js';

/**
 * Builds a high-graphics 48-meter modern stealth diesel-electric attack submarine
 * with animated underwater PBR caustics, wet clearcoat steel, SATCOM radome,
 * optical periscope lens, towed-array sonar tube, and 4 armored bow torpedo bays.
 */
export function buildSubmarineModel(hullTextures) {
  const root = new THREE.Group();
  root.name = 'StealthSubmarine48m';

  const hullMat = attachUnderwaterCaustics(new THREE.MeshPhysicalMaterial({
    color: 0x2c3b4a, map: hullTextures.albedoMap, bumpMap: hullTextures.bumpMap,
    bumpScale: 0.075, roughnessMap: hullTextures.roughnessMap,
    roughness: 0.52, metalness: 0.32, clearcoat: 0.58, clearcoatRoughness: 0.22,
  }));
  const sonarMat = attachUnderwaterCaustics(new THREE.MeshPhysicalMaterial({
    color: 0x1b2530, roughness: 0.28, metalness: 0.26, clearcoat: 0.72, clearcoatRoughness: 0.16,
  }));
  const steelPbr = hullTextures.navalSteel || null;
  const deckMat = attachUnderwaterCaustics(new THREE.MeshStandardMaterial({
    color: 0x1e2934, bumpMap: steelPbr ? steelPbr.bumpMap : hullTextures.bumpMap, bumpScale: 0.045,
    roughnessMap: steelPbr ? steelPbr.roughnessMap : hullTextures.roughnessMap, roughness: 0.74, metalness: 0.28,
  }));
  const keelMat = new THREE.MeshStandardMaterial({
    color: 0x5c2724, bumpMap: steelPbr ? steelPbr.bumpMap : null, bumpScale: 0.04, roughness: 0.58, metalness: 0.24,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb4c7d8, roughness: 0.18, metalness: 0.92 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xdda95a, roughness: 0.18, metalness: 0.92 });
  const accentMat = attachUnderwaterCaustics(new THREE.MeshStandardMaterial({
    color: 0x455a6e, bumpMap: steelPbr ? steelPbr.bumpMap : hullTextures.bumpMap, bumpScale: 0.05,
    roughnessMap: steelPbr ? steelPbr.roughnessMap : hullTextures.roughnessMap, roughness: 0.44, metalness: 0.56,
  }));
  const ventMat = new THREE.MeshBasicMaterial({ color: 0x090f15 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a2e40, roughness: 0.06, metalness: 0.78, clearcoat: 1.0, clearcoatRoughness: 0.06,
  });

  // 1. Primary 47m hydrodynamic pressure hull + stepped central acoustic sonar dome
  const hullProfile = [
    new THREE.Vector2(0.0, -24.2), new THREE.Vector2(0.72, -23.85),
    new THREE.Vector2(1.12, -22.95), new THREE.Vector2(1.18, -21.25),
    new THREE.Vector2(1.36, -20.55), new THREE.Vector2(2.42, -19.65),
    new THREE.Vector2(2.88, -17.4), new THREE.Vector2(3.08, -13.0),
    new THREE.Vector2(3.08, 6.2), new THREE.Vector2(2.8, 11.2),
    new THREE.Vector2(2.2, 15.8), new THREE.Vector2(1.38, 19.6),
    new THREE.Vector2(0.68, 22.3), new THREE.Vector2(0.46, 23.05),
    new THREE.Vector2(0.0, 23.05),
  ];
  const hullGeo = new THREE.LatheGeometry(hullProfile, 44);
  hullGeo.rotateX(Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = true; hullMesh.receiveShadow = true;
  root.add(hullMesh);

  const sonarCollar = new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.055, 10, 28), steelMat);
  sonarCollar.position.set(0, 0, -21.25);
  const sonarCap = new THREE.Mesh(new THREE.SphereGeometry(1.16, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), sonarMat);
  sonarCap.rotation.x = -Math.PI / 2; sonarCap.scale.set(1, 1, 1.32); sonarCap.position.set(0, 0, -22.72);
  root.add(sonarCollar, sonarCap);

  // 2. Anti-fouling lower keel skeg & raised stealth dorsal casing deck
  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.78, 30.5), keelMat);
  keel.position.set(0, -2.88, -1.8);
  root.add(keel);

  const deckShape = new THREE.Shape();
  deckShape.moveTo(-1.45, 0); deckShape.lineTo(-1.12, 1.05);
  deckShape.lineTo(1.12, 1.05); deckShape.lineTo(1.45, 0); deckShape.closePath();
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 31.0, bevelEnabled: true, bevelThickness: 1.4, bevelSize: 0.28, bevelSegments: 3,
  });
  deckGeo.translate(0, 2.35, -16.8);
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.castShadow = true; deckMesh.receiveShadow = true;
  root.add(deckMesh);

  const ventGeo = new THREE.BoxGeometry(0.08, 0.26, 0.95);
  for (let i = 0; i < 9; i++) {
    const vz = -14.5 + i * 3.1;
    const lv = new THREE.Mesh(ventGeo, ventMat); lv.position.set(-1.38, 2.86, vz);
    const rv = new THREE.Mesh(ventGeo, ventMat); rv.position.set(1.38, 2.86, vz);
    root.add(lv, rv);
  }

  // Escape hatches, deck mooring cleats & acoustic flank sonar arrays
  const hatchGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.16, 18);
  const fwdHatch = new THREE.Mesh(hatchGeo, accentMat); fwdHatch.position.set(0, 3.68, -13.6);
  const aftHatch = new THREE.Mesh(hatchGeo, accentMat); aftHatch.position.set(0, 3.68, 6.2);
  const flankGeo = new THREE.BoxGeometry(0.14, 0.72, 13.5);
  const portFlank = new THREE.Mesh(flankGeo, accentMat); portFlank.position.set(-3.04, -0.35, -4.5);
  const stbdFlank = new THREE.Mesh(flankGeo, accentMat); stbdFlank.position.set(3.04, -0.35, -4.5);
  root.add(fwdHatch, aftHatch, portFlank, stbdFlank);

  // 3. Swept stealth conning tower (sail) + sculpted bridge lip + S-48 emblems
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, -4.2); sailShape.quadraticCurveTo(1.05, -2.6, 0.96, 0.6);
  sailShape.quadraticCurveTo(0.82, 3.6, 0, 4.3); sailShape.quadraticCurveTo(-0.82, 3.6, -0.96, 0.6);
  sailShape.quadraticCurveTo(-1.05, -2.6, 0, -4.2);
  const sailGeo = new THREE.ExtrudeGeometry(sailShape, {
    depth: 4.3, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.14, bevelSegments: 2,
  });
  sailGeo.rotateX(-Math.PI / 2);
  const sail = new THREE.Mesh(sailGeo, hullMat);
  sail.position.set(0, 3.25, -5.8);
  sail.castShadow = true; sail.receiveShadow = true;
  const bridgeLip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 4.4), accentMat);
  bridgeLip.position.set(0, 7.62, -6.4);
  root.add(sail, bridgeLip);

  if (hullTextures.sailDecal) {
    const decalMat = new THREE.MeshBasicMaterial({
      map: hullTextures.sailDecal, transparent: true, polygonOffset: true, polygonOffsetFactor: -1,
    });
    const dGeo = new THREE.PlaneGeometry(2.1, 1.05);
    const portD = new THREE.Mesh(dGeo, decalMat); portD.position.set(-1.12, 5.75, -5.8); portD.rotation.y = -Math.PI / 2;
    const stbdD = new THREE.Mesh(dGeo, decalMat); stbdD.position.set(1.12, 5.75, -5.8); stbdD.rotation.y = Math.PI / 2;
    root.add(portD, stbdD);
  }

  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.42, 1.35), glassMat);
  glass.position.set(0, 6.85, -8.35);
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  portLight.position.set(-1.02, 6.9, -7.2);
  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  stbdLight.position.set(1.02, 6.9, -7.2);
  root.add(glass, portLight, stbdLight);

  // 4. Retractable sensor mast cluster + SATCOM radome + glowing optical lens
  const masts = [
    { x: 0, z: -7.0, r: 0.11, h: 3.05 }, { x: -0.32, z: -5.8, r: 0.09, h: 2.38 },
    { x: 0.34, z: -5.1, r: 0.13, h: 1.98 }, { x: 0, z: -4.1, r: 0.16, h: 1.58 },
  ];
  masts.forEach((m) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(m.r * 0.85, m.r, m.h, 10), steelMat);
    pole.position.set(m.x, 7.6 + m.h * 0.5, m.z);
    pole.castShadow = true;
    root.add(pole);
  });
  const scopeHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.58), accentMat);
  scopeHead.position.set(0, 10.68, -7.12);
  const scopeLens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 10), new THREE.MeshBasicMaterial({ color: 0x5eead4 }));
  scopeLens.position.set(0, 10.68, -7.42); scopeLens.rotation.y = Math.PI;
  const satcomDome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), steelMat);
  satcomDome.position.set(0.34, 9.65, -5.1);
  root.add(scopeHead, scopeLens, satcomDome);

  // 5. Sail-mounted animated bow diving planes
  const bowPlanes = new THREE.Group();
  bowPlanes.position.set(0, 5.25, -6.5);
  const hydrofoilGeo = new THREE.BoxGeometry(2.65, 0.16, 1.25);
  const portPlane = new THREE.Mesh(hydrofoilGeo, accentMat); portPlane.position.set(-2.05, 0, 0); portPlane.castShadow = true;
  const stbdPlane = new THREE.Mesh(hydrofoilGeo, accentMat); stbdPlane.position.set(2.05, 0, 0); stbdPlane.castShadow = true;
  bowPlanes.add(portPlane, stbdPlane);
  root.add(bowPlanes);

  // 6. Stern cruciform stabilizers + towed-array sonar tube + hinged rudder & planes
  const vStabGeo = new THREE.BoxGeometry(0.22, 2.35, 2.6);
  const topStab = new THREE.Mesh(vStabGeo, hullMat); topStab.position.set(0, 1.95, 19.6);
  const botStab = new THREE.Mesh(vStabGeo, keelMat); botStab.position.set(0, -1.95, 19.6);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.2, 2.4), hullMat); hStab.position.set(0, 0, 19.6);
  const towedPod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.8, 10), accentMat);
  towedPod.rotation.x = Math.PI / 2; towedPod.position.set(0, 3.12, 19.9);
  root.add(topStab, botStab, hStab, towedPod);

  const rudderGroup = new THREE.Group(); rudderGroup.position.set(0, 0, 21.0);
  const rudderBladeGeo = new THREE.BoxGeometry(0.16, 2.2, 1.05);
  const topRudder = new THREE.Mesh(rudderBladeGeo, accentMat); topRudder.position.set(0, 1.85, 0.45);
  const botRudder = new THREE.Mesh(rudderBladeGeo, accentMat); botRudder.position.set(0, -1.85, 0.45);
  rudderGroup.add(topRudder, botRudder); root.add(rudderGroup);

  const sternPlanes = new THREE.Group(); sternPlanes.position.set(0, 0, 21.0);
  const sternFlapGeo = new THREE.BoxGeometry(2.3, 0.16, 0.95);
  const leftFlap = new THREE.Mesh(sternFlapGeo, accentMat); leftFlap.position.set(-1.75, 0, 0.42);
  const rightFlap = new THREE.Mesh(sternFlapGeo, accentMat); rightFlap.position.set(1.75, 0, 0.42);
  sternPlanes.add(leftFlap, rightFlap); root.add(sternPlanes);

  // 7. 7-blade skewed bronze stealth propeller at stern (+23.35m)
  const propeller = new THREE.Group(); propeller.position.set(0, 0, 23.35);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.46, 1.15, 18), bronzeMat);
  hub.rotation.x = Math.PI / 2; hub.position.z = 0.25; propeller.add(hub);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0); bladeShape.quadraticCurveTo(0.48, 0.6, 0.28, 1.55);
  bladeShape.quadraticCurveTo(-0.05, 1.72, -0.34, 1.35); bladeShape.quadraticCurveTo(-0.32, 0.55, 0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1,
  });
  bladeGeo.translate(0, 0.26, -0.03);
  for (let i = 0; i < 7; i++) {
    const holder = new THREE.Group(); holder.rotation.z = (i / 7) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bronzeMat);
    blade.rotation.y = 0.62; blade.rotation.x = 0.14;
    holder.add(blade); propeller.add(holder);
  }
  root.add(propeller);

  // 8. Clearly visible 4-tube armored bow torpedo battery (outside sonar dome, flush with hull)
  const { tubeDoors, tubeOffsets } = attachBowTorpedoTubes(
    root, hullMat, steelMat, accentMat, hullTextures.maxAnisotropy || 4
  );
  // 9. Sleek recessed Aft Escape Bay housing flush behind the conning tower
  const bayGroup = new THREE.Group(); bayGroup.name = 'AftEscapeBay';
  bayGroup.position.set(0, 3.38, 2.8);
  const collarShape = new THREE.Shape();
  collarShape.moveTo(-1.18, 0); collarShape.lineTo(-0.98, 0.36);
  collarShape.lineTo(0.98, 0.36); collarShape.lineTo(1.18, 0); collarShape.closePath();
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 5.8, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.08, bevelSegments: 2,
  });
  collarGeo.translate(0, -0.02, -2.9);
  const bayBase = new THREE.Mesh(collarGeo, hullMat);
  bayBase.castShadow = true; bayBase.receiveShadow = true;
  const bayRecess = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 5.05), ventMat);
  bayRecess.position.set(0, 0.30, 0);
  const doorGeo = new THREE.BoxGeometry(0.80, 0.09, 5.0);
  const bayDoorL = new THREE.Mesh(doorGeo, accentMat); bayDoorL.position.set(-0.405, 0.37, 0);
  const bayDoorR = new THREE.Mesh(doorGeo, accentMat); bayDoorR.position.set(0.405, 0.37, 0);
  const seamStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.10, 5.02), ventMat);
  seamStrip.position.set(0, 0.375, 0);
  const rimGeo = new THREE.BoxGeometry(2.04, 0.07, 0.12);
  const rimF = new THREE.Mesh(rimGeo, steelMat); rimF.position.set(0, 0.36, -2.56);
  const rimA = new THREE.Mesh(rimGeo, steelMat); rimA.position.set(0, 0.36, 2.56);
  const railGeo = new THREE.BoxGeometry(0.07, 0.06, 5.1);
  const railL = new THREE.Mesh(railGeo, steelMat); railL.position.set(-0.86, 0.35, 0);
  const railR = new THREE.Mesh(railGeo, steelMat); railR.position.set(0.86, 0.35, 0);
  bayGroup.add(bayBase, bayRecess, bayDoorL, bayDoorR, seamStrip, rimF, rimA, railL, railR);
  root.add(bayGroup);
  const escapeBay = {
    root: bayGroup,
    setDoorOpen(u) { const o = Math.max(0, Math.min(1, u)) * 0.78; bayDoorL.position.x = -0.405 - o; bayDoorR.position.x = 0.405 + o; seamStrip.visible = o < 0.02; },
    reset() { bayDoorL.position.x = -0.405; bayDoorR.position.x = 0.405; seamStrip.visible = true; bayGroup.visible = true; },
  };

  const propOrigin = new THREE.Object3D(); propOrigin.position.set(0, 0, 24.3); root.add(propOrigin);

  return { root, propeller, bowPlanes, rudderGroup, sternPlanes, propOrigin, tubeDoors, tubeOffsets, escapeBay };
}
