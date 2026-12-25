import * as THREE from 'three';

/**
 * Builds a realistic heavyweight naval torpedo (5.8m, 533mm diameter, -Z forward).
 * High GFX: multi-part PBR hull, acoustic nose, warhead band, shroud & twin contra-props.
 * Low GFX: lightweight 3-part mesh for locked 60 FPS mobile performance.
 */
export function createTorpedoFactory() {
  // Shared PBR materials
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x263532, roughness: 0.42, metalness: 0.38,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0x161d24, roughness: 0.25, metalness: 0.65,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xd98a2b, roughness: 0.38, metalness: 0.25,
  });
  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0x394954, roughness: 0.5, metalness: 0.6,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: 0xc99a54, roughness: 0.25, metalness: 0.88,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xbff6ff, transparent: true, opacity: 0.85,
  });
  const lowBodyMat = new THREE.MeshLambertMaterial({ color: 0x2b3c38 });

  // High-detail LatheGeometry hull profile (bow = -2.9m, stern = +2.9m)
  const highProfile = [
    new THREE.Vector2(0.0, -2.92),
    new THREE.Vector2(0.16, -2.86),
    new THREE.Vector2(0.25, -2.65),
    new THREE.Vector2(0.275, -2.2),
    new THREE.Vector2(0.275, 1.45),
    new THREE.Vector2(0.22, 2.15),
    new THREE.Vector2(0.11, 2.68),
    new THREE.Vector2(0.05, 2.86),
    new THREE.Vector2(0.0, 2.86),
  ];
  const highHullGeo = new THREE.LatheGeometry(highProfile, 20);
  highHullGeo.rotateX(Math.PI / 2);

  const noseCapGeo = new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  noseCapGeo.rotateX(-Math.PI / 2);

  const bandGeo = new THREE.CylinderGeometry(0.281, 0.281, 0.26, 20, 1, true);
  bandGeo.rotateX(Math.PI / 2);

  const shroudGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.42, 16, 1, true);
  shroudGeo.rotateX(Math.PI / 2);

  const finGeo = new THREE.BoxGeometry(0.56, 0.03, 0.46);
  const propBladeGeo = new THREE.BoxGeometry(0.36, 0.025, 0.07);
  const nozzleGeo = new THREE.CircleGeometry(0.11, 10);

  // Low-detail pooled geometries
  const lowHullGeo = new THREE.CylinderGeometry(0.26, 0.14, 5.4, 8);
  lowHullGeo.rotateX(Math.PI / 2);
  const lowFinGeo = new THREE.BoxGeometry(0.55, 0.04, 0.42);

  function buildPropeller(blades) {
    const g = new THREE.Group();
    for (let i = 0; i < blades; i++) {
      const b = new THREE.Mesh(propBladeGeo, propMat);
      b.rotation.z = (i / blades) * Math.PI;
      b.rotation.y = 0.48;
      g.add(b);
    }
    return g;
  }

  function createMesh(quality = 'high') {
    const group = new THREE.Group();

    if (quality === 'low') {
      const body = new THREE.Mesh(lowHullGeo, lowBodyMat);
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.z = -1.6;
      const finH = new THREE.Mesh(lowFinGeo, shroudMat);
      finH.position.z = 2.25;
      const finV = new THREE.Mesh(lowFinGeo, shroudMat);
      finV.rotation.z = Math.PI / 2;
      finV.position.z = 2.25;
      group.add(body, band, finH, finV);
      return { group, propFwd: null, propAft: null, nozzleGlow: null, isHigh: false };
    }

    const hull = new THREE.Mesh(highHullGeo, bodyMat);
    const nose = new THREE.Mesh(noseCapGeo, noseMat);
    nose.position.z = -2.74;

    const band1 = new THREE.Mesh(bandGeo, bandMat);
    band1.position.z = -1.75;
    const band2 = new THREE.Mesh(bandGeo, shroudMat);
    band2.position.z = 0.25;

    const shroud = new THREE.Mesh(shroudGeo, shroudMat);
    shroud.position.z = 2.55;

    const finH = new THREE.Mesh(finGeo, shroudMat);
    finH.position.z = 2.38;
    const finV = new THREE.Mesh(finGeo, shroudMat);
    finV.rotation.z = Math.PI / 2;
    finV.position.z = 2.38;

    // Counter-rotating twin bronze propellers
    const propFwd = buildPropeller(4);
    propFwd.position.z = 2.62;
    const propAft = buildPropeller(4);
    propAft.position.z = 2.82;

    const nozzleGlow = new THREE.Mesh(nozzleGeo, glowMat);
    nozzleGlow.position.z = 2.89;
    nozzleGlow.visible = false;

    group.add(hull, nose, band1, band2, shroud, finH, finV, propFwd, propAft, nozzleGlow);
    return { group, propFwd, propAft, nozzleGlow, isHigh: true };
  }

  function dispose() {
    highHullGeo.dispose(); noseCapGeo.dispose(); bandGeo.dispose();
    shroudGeo.dispose(); finGeo.dispose(); propBladeGeo.dispose();
    nozzleGeo.dispose(); lowHullGeo.dispose(); lowFinGeo.dispose();
    bodyMat.dispose(); noseMat.dispose(); bandMat.dispose();
    shroudMat.dispose(); propMat.dispose(); glowMat.dispose(); lowBodyMat.dispose();
  }

  return { createMesh, dispose };
}
