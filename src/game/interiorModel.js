import * as THREE from 'three';
import { createEscapeArmoryBay } from '../interior/escapeArmoryBay.ts';

/**
 * Builds the 4-compartment photorealistic walkable 3D submarine interior along
 * canonical -Z (bow) to +Z (stern) with Sobel normal-mapped steel plating,
 * louvered naval machinery, detailed hydraulic periscope, watertight bulkheads,
 * twin V-block diesels, and aft Armory & 4-Capsule Escape Bay.
 */
export function buildInteriorModel(textures) {
  const root = new THREE.Group();
  const disposables = [];
  const track = (item) => { disposables.push(item); return item; };

  // Photorealistic Naval Steel, Weathered Machinery & Machined Metal PBR Materials
  const hullMat = track(new THREE.MeshStandardMaterial({
    map: textures.wallMap, normalMap: textures.wallNormal, normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.wallRoughness, color: 0x9aa9b6, roughness: 0.72, metalness: 0.54, side: THREE.BackSide,
  }));
  const deckMat = track(new THREE.MeshPhysicalMaterial({
    map: textures.deckMap, normalMap: textures.deckNormal, normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: textures.deckRoughness, roughness: 0.65, metalness: 0.72,
    clearcoat: 0.42, clearcoatRoughness: 0.24,
  }));
  const steelMat = track(new THREE.MeshStandardMaterial({
    map: textures.machMap, normalMap: textures.machNormal, normalScale: new THREE.Vector2(0.95, 0.95),
    color: 0x627280, roughness: 0.48, metalness: 0.68,
  }));
  const darkMetalMat = track(new THREE.MeshStandardMaterial({
    map: textures.machMap, normalMap: textures.machNormal, normalScale: new THREE.Vector2(0.8, 0.8),
    color: 0x2a3540, roughness: 0.46, metalness: 0.74,
  }));
  const chromeMat = track(new THREE.MeshStandardMaterial({ color: 0xaab9c7, roughness: 0.16, metalness: 0.96 }));
  const gunmetalMat = track(new THREE.MeshStandardMaterial({ color: 0x45525e, roughness: 0.24, metalness: 0.92 }));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xc89542, roughness: 0.22, metalness: 0.92 }));
  const pipeRedMat = track(new THREE.MeshStandardMaterial({ color: 0x992b26, roughness: 0.36, metalness: 0.48 }));
  const pipeYellowMat = track(new THREE.MeshStandardMaterial({ color: 0xb88620, roughness: 0.36, metalness: 0.46 }));
  const engineTealMat = track(new THREE.MeshStandardMaterial({
    map: textures.machMap, normalMap: textures.machNormal, normalScale: new THREE.Vector2(1.25, 1.25),
    color: 0x2d5962, roughness: 0.42, metalness: 0.66,
  }));
  const bunkMat = track(new THREE.MeshStandardMaterial({ color: 0x263848, roughness: 0.9, metalness: 0.04 }));
  const dialMat = track(new THREE.MeshStandardMaterial({
    map: textures.gaugeTex, emissiveMap: textures.gaugeTex, emissive: 0xfff0d4, emissiveIntensity: 0.22, roughness: 0.18,
  }));
  const ledCyanMat = track(new THREE.MeshBasicMaterial({ color: 0x56d8ff }));
  const ledAmberMat = track(new THREE.MeshBasicMaterial({ color: 0xffc44d }));
  const lampMat = track(new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xdff4ff, emissiveIntensity: 2.35, roughness: 0.14,
  }));
  const sonarMat = track(new THREE.MeshStandardMaterial({
    map: textures.sonarTex, emissiveMap: textures.sonarTex, emissive: 0xffffff, emissiveIntensity: 1.22, roughness: 0.12, metalness: 0.1,
  }));
  const helmMat = track(new THREE.MeshStandardMaterial({
    map: textures.helmTex, emissiveMap: textures.helmTex, emissive: 0xffffff, emissiveIntensity: 1.18, roughness: 0.14, metalness: 0.1,
  }));

  const addMesh = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = root, shadow = true) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = shadow; m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };

  // 1. Cylindrical Pressure Hull Shell (30m long, radius 3.25m, deck at Y = 0)
  addMesh(new THREE.CylinderGeometry(3.25, 3.25, 30.2, 36, 1, true), hullMat, 0, 1.55, -0.8, Math.PI / 2, 0, 0, root, false).receiveShadow = true;
  addMesh(new THREE.BoxGeometry(5.6, 0.16, 30.0), deckMat, 0, -0.08, -0.8, 0, 0, 0, root, false).receiveShadow = true;
  addMesh(new THREE.CircleGeometry(3.3, 28), steelMat, 0, 1.55, -15.8, 0, 0);

  // Structural Hull Ribs, Overhead Caged Lamp Fixtures & Light Strips
  const ribGeo = track(new THREE.TorusGeometry(3.16, 0.115, 10, 30, Math.PI * 1.45));
  const lampFrameGeo = track(new THREE.BoxGeometry(0.5, 0.12, 1.72));
  const lampGeo = track(new THREE.BoxGeometry(0.32, 0.055, 1.5));
  const flangeGeo = track(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 10)); flangeGeo.rotateX(Math.PI / 2);
  for (let z = -14.5; z <= 13.0; z += 2.75) {
    const rib = new THREE.Mesh(ribGeo, darkMetalMat);
    rib.position.set(0, 1.55, z); rib.rotation.z = -Math.PI * 0.225;
    rib.castShadow = true; rib.receiveShadow = true; root.add(rib);

    const frame = new THREE.Mesh(lampFrameGeo, darkMetalMat); frame.position.set(0, 4.46, z); root.add(frame);
    const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(0, 4.41, z); root.add(lamp);

    for (const fx of [-2.35, 2.35]) {
      const fl = new THREE.Mesh(flangeGeo, brassMat); fl.position.set(fx, 3.15, z); root.add(fl);
    }
  }

  // Overhead Hydraulic & Compressed-Air Piping
  addMesh(new THREE.CylinderGeometry(0.065, 0.065, 29.6, 12), pipeRedMat, -2.35, 3.15, -0.8, Math.PI / 2);
  addMesh(new THREE.CylinderGeometry(0.055, 0.055, 29.6, 12), pipeYellowMat, -2.18, 3.32, -0.8, Math.PI / 2);
  addMesh(new THREE.CylinderGeometry(0.065, 0.065, 29.6, 12), gunmetalMat, 2.35, 3.15, -0.8, Math.PI / 2);
  addMesh(new THREE.CylinderGeometry(0.055, 0.055, 29.6, 12), pipeYellowMat, 2.18, 3.32, -0.8, Math.PI / 2);

  // 2. Watertight Bulkhead Walls + Spoked Valves, Real Pressure Gauges & Extinguishers
  const valveWheelGeo = track(new THREE.TorusGeometry(0.145, 0.022, 8, 18));
  const spokeGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6));
  const gaugeRingGeo = track(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 18)); gaugeRingGeo.rotateX(Math.PI / 2);
  const gaugeFaceGeo = track(new THREE.CircleGeometry(0.095, 18));
  const extBodyGeo = track(new THREE.CylinderGeometry(0.085, 0.085, 0.56, 14));
  const extCapGeo = track(new THREE.CylinderGeometry(0.028, 0.05, 0.12, 10));

  function addBulkhead(zPos) {
    addMesh(new THREE.BoxGeometry(2.15, 4.6, 0.28), steelMat, -1.9, 2.2, zPos);
    addMesh(new THREE.BoxGeometry(2.15, 4.6, 0.28), steelMat, 1.9, 2.2, zPos);
    addMesh(new THREE.BoxGeometry(1.75, 2.35, 0.28), steelMat, 0, 3.32, zPos);
    addMesh(new THREE.BoxGeometry(1.75, 0.14, 0.34), pipeYellowMat, 0, 0.07, zPos);
    addMesh(new THREE.BoxGeometry(0.12, 2.12, 0.36), darkMetalMat, -0.82, 1.1, zPos);
    addMesh(new THREE.BoxGeometry(0.12, 2.12, 0.36), darkMetalMat, 0.82, 1.1, zPos);
    addMesh(new THREE.BoxGeometry(1.76, 0.12, 0.36), darkMetalMat, 0, 2.16, zPos);
    // Watertight door dog-clamps
    for (const dy of [0.65, 1.58]) {
      addMesh(new THREE.BoxGeometry(0.07, 0.14, 0.42), brassMat, -0.86, dy, zPos);
      addMesh(new THREE.BoxGeometry(0.07, 0.14, 0.42), brassMat, 0.86, dy, zPos);
    }

    for (const face of [-1, 1]) {
      const fz = zPos + face * 0.17;
      const vw = new THREE.Mesh(valveWheelGeo, face > 0 ? pipeRedMat : pipeYellowMat);
      vw.position.set(-1.34, 1.52, fz); root.add(vw);
      const sp1 = new THREE.Mesh(spokeGeo, darkMetalMat); sp1.position.set(-1.34, 1.52, fz); root.add(sp1);
      const sp2 = new THREE.Mesh(spokeGeo, darkMetalMat); sp2.position.set(-1.34, 1.52, fz); sp2.rotation.z = Math.PI / 2; root.add(sp2);
      const gr = new THREE.Mesh(gaugeRingGeo, brassMat); gr.position.set(1.34, 1.66, fz); root.add(gr);
      const gf = new THREE.Mesh(gaugeFaceGeo, dialMat); gf.position.set(1.34, 1.66, fz + face * 0.03);
      if (face < 0) gf.rotation.y = Math.PI; root.add(gf);
    }
    const extZ = zPos < 0 ? zPos + 0.21 : zPos - 0.21;
    const ext = new THREE.Mesh(extBodyGeo, pipeRedMat); ext.position.set(1.34, 0.72, extZ); ext.castShadow = true; root.add(ext);
    const cap = new THREE.Mesh(extCapGeo, brassMat); cap.position.set(1.34, 1.05, extZ); root.add(cap);
  }
  addBulkhead(-6.2);
  addBulkhead(4.2);
  addBulkhead(14.2);

  // 3. CENTRAL CONTROL ROOM / CIC (Z: -6.2 to +4.2) — Realistic Machined Hydraulic Periscope
  addMesh(new THREE.CylinderGeometry(0.72, 0.78, 0.12, 24), darkMetalMat, 0, 0.06, -1.4);
  addMesh(new THREE.CylinderGeometry(0.16, 0.19, 4.4, 24), gunmetalMat, 0, 2.25, -1.4);
  addMesh(new THREE.CylinderGeometry(0.24, 0.25, 0.42, 24), darkMetalMat, 0, 1.56, -1.4);
  addMesh(new THREE.TorusGeometry(0.22, 0.025, 8, 22), brassMat, 0, 1.82, -1.4, Math.PI / 2);
  addMesh(new THREE.TorusGeometry(0.22, 0.025, 8, 22), brassMat, 0, 1.32, -1.4, Math.PI / 2);
  addMesh(new THREE.BoxGeometry(0.26, 0.16, 0.30), darkMetalMat, 0, 1.60, -1.16);
  addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.30, 10), brassMat, -0.25, 1.46, -1.14, 0, 0, 0.35);
  addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.30, 10), brassMat, 0.25, 1.46, -1.14, 0, 0, -0.35);
  addMesh(new THREE.CylinderGeometry(0.68, 0.68, 0.55, 22), steelMat, 0, 4.3, -1.4);
  const rungGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8)); rungGeo.rotateZ(Math.PI / 2);
  for (let ly = 0.55; ly <= 3.85; ly += 0.42) {
    const rung = new THREE.Mesh(rungGeo, chromeMat); rung.position.set(0, ly, -1.68); root.add(rung);
  }

  // Starboard-Forward Helm & Diving Station
  addMesh(new THREE.BoxGeometry(1.38, 1.02, 0.78), darkMetalMat, 1.56, 0.51, -4.85);
  addMesh(new THREE.BoxGeometry(1.32, 0.58, 0.1), steelMat, 1.56, 1.28, -5.08, -0.22);
  addMesh(new THREE.PlaneGeometry(1.22, 0.5), helmMat, 1.56, 1.28, -5.02, -0.22, 0, 0, root, false);
  const ledStripGeo = track(new THREE.BoxGeometry(0.05, 0.028, 0.028));
  for (let i = 0; i < 6; i++) {
    const led = new THREE.Mesh(ledStripGeo, i % 2 === 0 ? ledCyanMat : ledAmberMat);
    led.position.set(1.06 + i * 0.2, 1.04, -4.64); root.add(led);
  }
  const yokeLeft = new THREE.Group(); yokeLeft.position.set(1.25, 1.0, -4.48);
  addMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 10), chromeMat, 0, 0, -0.12, Math.PI / 2, 0, 0, yokeLeft);
  addMesh(new THREE.TorusGeometry(0.16, 0.024, 10, 18, Math.PI * 1.35), darkMetalMat, 0, 0, 0, 0, 0, -Math.PI * 0.18, yokeLeft);
  root.add(yokeLeft);
  const yokeRight = yokeLeft.clone(); yokeRight.position.x = 1.86; root.add(yokeRight);
  for (const sx of [1.25, 1.86]) {
    addMesh(new THREE.CylinderGeometry(0.065, 0.13, 0.54, 12), gunmetalMat, sx, 0.27, -3.88);
    addMesh(new THREE.BoxGeometry(0.46, 0.1, 0.44), darkMetalMat, sx, 0.56, -3.88);
    addMesh(new THREE.BoxGeometry(0.44, 0.54, 0.1), darkMetalMat, sx, 0.86, -3.66);
  }

  // Port-Forward Ballast, Port Sonar & Starboard Chart Table
  addMesh(new THREE.BoxGeometry(1.22, 1.0, 0.78), darkMetalMat, -1.62, 0.5, -4.85);
  addMesh(new THREE.BoxGeometry(1.16, 0.58, 0.1), steelMat, -1.62, 1.28, -5.08, -0.22);
  addMesh(new THREE.PlaneGeometry(0.95, 0.5), sonarMat, -1.62, 1.28, -5.02, -0.22, 0, 0, root, false);
  addMesh(new THREE.BoxGeometry(0.78, 1.0, 3.2), darkMetalMat, -2.35, 0.5, -1.3);
  addMesh(new THREE.BoxGeometry(0.24, 0.95, 2.9), steelMat, -2.55, 1.45, -1.3);
  addMesh(new THREE.PlaneGeometry(0.84, 0.84), sonarMat, -2.42, 1.46, -1.95, 0, Math.PI / 2, 0, root, false);
  addMesh(new THREE.PlaneGeometry(0.84, 0.84), sonarMat, -2.42, 1.46, -0.65, 0, Math.PI / 2, 0, root, false);
  addMesh(new THREE.BoxGeometry(0.82, 0.96, 3.2), darkMetalMat, 2.35, 0.48, -1.3);
  addMesh(new THREE.PlaneGeometry(2.8, 0.7), helmMat, 2.35, 0.97, -1.3, -Math.PI / 2, 0, Math.PI / 2, root, false);
  addMesh(new THREE.BoxGeometry(0.22, 0.9, 2.8), steelMat, 2.58, 1.45, -1.3);

  // 4. FORWARD TORPEDO ROOM (Z: -15.5 to -6.2)
  const tubeLeds = [];
  for (const [tx, ty] of [[-0.78, 1.78], [0.78, 1.78], [-0.78, 0.95], [0.78, 0.95]]) {
    addMesh(new THREE.CylinderGeometry(0.36, 0.38, 0.55, 20), steelMat, tx, ty, -15.52, Math.PI / 2);
    addMesh(new THREE.TorusGeometry(0.21, 0.028, 8, 18), brassMat, tx, ty, -15.22);
    const ledMat = track(new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 2.4, roughness: 0.18 }));
    addMesh(new THREE.SphereGeometry(0.065, 10, 10), ledMat, tx, ty + 0.44, -15.3, 0, 0, 0, root, false);
    tubeLeds.push(ledMat);
  }
  const spareHullMat = track(new THREE.MeshPhysicalMaterial({ color: 0x20332e, roughness: 0.28, metalness: 0.76, clearcoat: 0.48 }));
  const warheadBandMat = track(new THREE.MeshStandardMaterial({ color: 0xc98b24, roughness: 0.34, metalness: 0.48 }));
  for (const side of [-1, 1]) {
    const sx = side * 2.02;
    addMesh(new THREE.BoxGeometry(0.75, 0.72, 0.25), pipeYellowMat, sx, 0.36, -9.2);
    addMesh(new THREE.BoxGeometry(0.75, 0.72, 0.25), pipeYellowMat, sx, 0.36, -12.8);
    addMesh(new THREE.CylinderGeometry(0.27, 0.27, 5.2, 18), spareHullMat, sx, 0.98, -11.0, Math.PI / 2);
    addMesh(new THREE.CylinderGeometry(0.276, 0.276, 0.42, 18), warheadBandMat, sx, 0.98, -13.1, Math.PI / 2);
    addMesh(new THREE.SphereGeometry(0.27, 14, 12), darkMetalMat, sx, 0.98, -13.6);
  }

  // 5. AFT CREW QUARTERS & DETAILED DIESEL-ELECTRIC ENGINE ROOM (Z: +4.2 to +13.8)
  addMesh(new THREE.BoxGeometry(0.95, 2.35, 2.3), steelMat, -2.25, 1.18, 6.2);
  for (const by of [0.42, 1.16, 1.9]) {
    addMesh(new THREE.BoxGeometry(0.86, 0.14, 2.15), bunkMat, -2.18, by, 6.2);
    addMesh(new THREE.BoxGeometry(0.05, 0.08, 2.15), darkMetalMat, -1.75, by + 0.08, 6.2);
  }
  for (const lz of [5.12, 7.28]) addMesh(new THREE.CylinderGeometry(0.03, 0.03, 2.25, 8), chromeMat, -1.76, 1.12, lz);
  addMesh(new THREE.BoxGeometry(0.54, 1.95, 0.65), darkMetalMat, -2.24, 0.98, 7.82); // crew locker
  addMesh(new THREE.BoxGeometry(0.54, 1.95, 0.65), darkMetalMat, 2.24, 0.98, 7.82); // crew locker
  addMesh(new THREE.BoxGeometry(0.92, 0.08, 1.95), gunmetalMat, 2.1, 0.78, 6.2);
  addMesh(new THREE.BoxGeometry(0.14, 0.76, 1.2), steelMat, 2.1, 0.38, 6.2);

  for (const side of [-1, 1]) {
    const gx = side * 1.85;
    addMesh(new THREE.BoxGeometry(1.25, 1.55, 4.1), engineTealMat, gx, 0.8, 11.2);
    addMesh(new THREE.CylinderGeometry(0.32, 0.32, 3.85, 16), gunmetalMat, gx, 1.72, 11.2, Math.PI / 2);
    addMesh(new THREE.CylinderGeometry(0.11, 0.11, 1.4, 12), brassMat, gx - side * 0.4, 2.35, 10.6);
    for (let cz = 9.7; cz <= 12.7; cz += 0.75) {
      addMesh(new THREE.BoxGeometry(0.46, 0.22, 0.42), darkMetalMat, gx - side * 0.22, 1.66, cz);
    }
  }
  const driveShaft = new THREE.Group(); driveShaft.position.set(0, 0.42, 11.45);
  addMesh(new THREE.CylinderGeometry(0.22, 0.22, 2.7, 18), chromeMat, 0, 0, 0, Math.PI / 2, 0, 0, driveShaft);
  addMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 16), brassMat, 0, 0, -0.7, Math.PI / 2, 0, 0, driveShaft);
  addMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 16), brassMat, 0, 0, 0.7, Math.PI / 2, 0, 0, driveShaft);
  root.add(driveShaft);
  addMesh(new THREE.BoxGeometry(0.76, 0.06, 2.65), darkMetalMat, 0, 0.92, 11.45);
  addMesh(new THREE.BoxGeometry(0.80, 0.07, 0.08), pipeYellowMat, 0, 0.92, 10.16);
  addMesh(new THREE.BoxGeometry(0.80, 0.07, 0.08), pipeYellowMat, 0, 0.92, 12.74);

  // 6. AFT ARMORY & 4-CAPSULE EMERGENCY ESCAPE BAY (Z: +14.2 to +21.8)
  const escapeBay = createEscapeArmoryBay(textures);
  root.add(escapeBay.root);

  return {
    root, lampMat, yokeLeft, yokeRight, tubeLeds, driveShaft, escapeBay,
    dispose: () => { escapeBay.dispose(); disposables.forEach((d) => d.dispose()); },
  };
}
