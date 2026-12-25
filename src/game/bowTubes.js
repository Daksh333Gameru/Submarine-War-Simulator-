import * as THREE from 'three';

/**
 * Generates crisp stenciled armored steel hatch door textures ("1" - "4")
 * with recessed panel border, corner bolts, and warning chevrons.
 */
function createTubeDoorTexture(num, maxAniso) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');

  // Brushed dark naval steel plate
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#3a4a58');
  g.addColorStop(0.5, '#2a3642');
  g.addColorStop(1, '#1e2730');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Recessed armored seam border & high-contrast beveled frame
  ctx.strokeStyle = '#6f879c';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.strokeStyle = '#12181f';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 208, 208);

  // Corner locking bolts
  ctx.fillStyle = '#9bb1c4';
  for (const [bx, by] of [[38, 38], [218, 38], [38, 218], [218, 218]]) {
    ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
  }

  // Subtle amber hazard stripe along bottom edge
  ctx.fillStyle = '#d98a2b';
  ctx.fillRect(36, 202, 184, 10);

  // Crisp naval stencil tube number
  ctx.fillStyle = '#e2eef7';
  ctx.font = 'bold 116px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 128, 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Mounts 4 clearly visible, unobstructed 533mm bow torpedo launch tubes with
 * streamlined armored cheek housings, deep hollow barrels, interior armed glow,
 * hydraulic actuator rods, and stenciled hinged outer shutter doors (1-4).
 */
export function attachBowTorpedoTubes(root, hullMat, steelMat, accentMat, maxAniso = 4) {
  const boreInnerMat = new THREE.MeshStandardMaterial({
    color: 0x090e13, roughness: 0.72, metalness: 0.55, side: THREE.BackSide,
  });
  const chamberBackMat = new THREE.MeshBasicMaterial({ color: 0x04070a });
  const rimSteelMat = new THREE.MeshStandardMaterial({
    color: 0x7b90a3, roughness: 0.28, metalness: 0.84,
  });
  const pistonMat = new THREE.MeshStandardMaterial({
    color: 0xcfdbe6, roughness: 0.2, metalness: 0.92,
  });

  // Streamlined tapered armored barrel fairing blending into hull pressure body
  const fairingGeo = new THREE.CylinderGeometry(0.42, 0.52, 2.8, 18);
  fairingGeo.rotateX(Math.PI / 2);

  const muzzleRimGeo = new THREE.TorusGeometry(0.39, 0.065, 10, 22);
  const boreTubeGeo = new THREE.CylinderGeometry(0.35, 0.35, 2.2, 18, 1, true);
  boreTubeGeo.rotateX(Math.PI / 2);
  const boreCapGeo = new THREE.CircleGeometry(0.35, 16);
  const glowRingGeo = new THREE.TorusGeometry(0.32, 0.03, 8, 18);
  const doorPlateGeo = new THREE.BoxGeometry(0.84, 0.84, 0.11);
  const hingeGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.76, 10);
  const pistonGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.62, 8);
  pistonGeo.rotateZ(Math.PI / 2);

  // Positioned outside central sonar dome (R=1.18m @ Z=-21.25) & inside main hull (R=2.75m @ Z=-19.5)
  const specs = [
    [-1.66, 0.62, -21.25, -1, 1],
    [1.66, 0.62, -21.25, 1, 2],
    [-1.66, -0.62, -21.25, -1, 3],
    [1.66, -0.62, -21.25, 1, 4],
  ];

  const tubeDoors = [];
  const tubeOffsets = [];
  const doorTextures = [];

  for (const [x, y, z, side, num] of specs) {
    const bay = new THREE.Group();
    bay.position.set(x, y, z);

    // Armored outer tube cowling extending smoothly aft into the pressure hull
    const fairing = new THREE.Mesh(fairingGeo, hullMat);
    fairing.position.z = 1.42;
    bay.add(fairing);

    // Machined metallic circular muzzle collar ring (unmistakable 533mm bore outline)
    const rim = new THREE.Mesh(muzzleRimGeo, rimSteelMat);
    rim.position.z = 0.02;
    bay.add(rim);

    // Real deep hollow dark steel tube interior (2.2m deep)
    const bore = new THREE.Mesh(boreTubeGeo, boreInnerMat);
    bore.position.z = 1.12;
    const backCap = new THREE.Mesh(boreCapGeo, chamberBackMat);
    backCap.position.z = 2.22;
    backCap.rotation.y = Math.PI;
    bay.add(bore, backCap);

    // Subtle interior amber-orange armed launch-ring indicator (illuminates when door opens)
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xff8c24, transparent: true, opacity: 0.0,
    });
    const glowRing = new THREE.Mesh(glowRingGeo, glowMat);
    glowRing.position.z = 0.24;
    bay.add(glowRing);

    // Heavy armored shutter door hinged on outboard vertical edge with stencil number
    const doorTex = createTubeDoorTexture(num, maxAniso);
    doorTextures.push(doorTex);
    const doorFaceMat = new THREE.MeshPhysicalMaterial({
      map: doorTex, roughness: 0.36, metalness: 0.52, clearcoat: 0.35, clearcoatRoughness: 0.28,
    });

    const pivot = new THREE.Group();
    pivot.position.set(side * 0.43, 0, -0.04);

    const hinge = new THREE.Mesh(hingeGeo, steelMat);
    pivot.add(hinge);

    const door = new THREE.Mesh(doorPlateGeo, [
      accentMat, accentMat, accentMat, accentMat, accentMat, doorFaceMat,
    ]);
    door.position.set(-side * 0.43, 0, 0);
    pivot.add(door);

    // Hydraulic actuator piston linking door to outboard casing
    const piston = new THREE.Mesh(pistonGeo, pistonMat);
    piston.position.set(-side * 0.16, 0.26, 0.09);
    pivot.add(piston);

    bay.add(pivot);
    root.add(bay);

    tubeDoors.push({ pivot, glowMat, side, openAmt: 0 });
    tubeOffsets.push(new THREE.Vector3(x, y, z));
  }

  return { tubeDoors, tubeOffsets, doorTextures };
}
