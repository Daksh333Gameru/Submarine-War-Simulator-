import * as THREE from 'three';

/**
 * Shared low-poly tactical scuba diver rig attached to yellow SDVs.
 * Geometries & materials are cached once across all divers for budget Android performance.
 * Zero per-frame allocations; zero external assets.
 */
export interface DiverRig {
  root: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  tankRef: THREE.Object3D;
}

interface SharedDiverCache {
  refs: number;
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
  suitMat: THREE.MeshStandardMaterial;
  harnessMat: THREE.MeshStandardMaterial;
  tankMat: THREE.MeshStandardMaterial;
  metalMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  finMat: THREE.MeshStandardMaterial;
  torsoGeo: THREE.CapsuleGeometry;
  pelvisGeo: THREE.BoxGeometry;
  strapGeo: THREE.BoxGeometry;
  beltGeo: THREE.BoxGeometry;
  tankGeo: THREE.CylinderGeometry;
  valveGeo: THREE.CylinderGeometry;
  hoseGeo: THREE.TorusGeometry;
  headGeo: THREE.SphereGeometry;
  maskFrameGeo: THREE.BoxGeometry;
  visorGeo: THREE.BoxGeometry;
  upperArmGeo: THREE.CapsuleGeometry;
  foreArmGeo: THREE.CapsuleGeometry;
  gloveGeo: THREE.BoxGeometry;
  thighGeo: THREE.CapsuleGeometry;
  shinGeo: THREE.CapsuleGeometry;
  finGeo: THREE.BoxGeometry;
}

let cache: SharedDiverCache | null = null;

function acquireCache(): SharedDiverCache {
  if (cache) { cache.refs += 1; return cache; }
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T): T => { geos.push(x); return x; };
  const m = <T extends THREE.Material>(x: T): T => { mats.push(x); return x; };

  const suitMat = m(new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.80, metalness: 0.08 }));
  const harnessMat = m(new THREE.MeshStandardMaterial({ color: 0x454f5c, roughness: 0.64, metalness: 0.24 }));
  const tankMat = m(new THREE.MeshStandardMaterial({ color: 0x7a8d9e, roughness: 0.28, metalness: 0.84 }));
  const metalMat = m(new THREE.MeshStandardMaterial({ color: 0xc89e48, roughness: 0.26, metalness: 0.86 }));
  const visorMat = m(new THREE.MeshStandardMaterial({ color: 0x102838, roughness: 0.08, metalness: 0.90, emissive: 0x0b3a4a, emissiveIntensity: 0.35 }));
  const finMat = m(new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.62, metalness: 0.16 }));

  const torsoGeo = g(new THREE.CapsuleGeometry(0.145, 0.36, 4, 8)); torsoGeo.rotateX(Math.PI * 0.5);
  const tankGeo = g(new THREE.CylinderGeometry(0.066, 0.066, 0.44, 8)); tankGeo.rotateX(Math.PI * 0.5);
  const valveGeo = g(new THREE.CylinderGeometry(0.028, 0.034, 0.09, 6)); valveGeo.rotateX(Math.PI * 0.5);
  const thighGeo = g(new THREE.CapsuleGeometry(0.064, 0.26, 4, 6)); thighGeo.rotateX(Math.PI * 0.5);
  const shinGeo = g(new THREE.CapsuleGeometry(0.050, 0.28, 4, 6)); shinGeo.rotateX(Math.PI * 0.5);

  cache = {
    refs: 1, geos, mats, suitMat, harnessMat, tankMat, metalMat, visorMat, finMat,
    torsoGeo, pelvisGeo: g(new THREE.BoxGeometry(0.26, 0.15, 0.20)),
    strapGeo: g(new THREE.BoxGeometry(0.042, 0.036, 0.44)), beltGeo: g(new THREE.BoxGeometry(0.29, 0.055, 0.065)),
    tankGeo, valveGeo, hoseGeo: g(new THREE.TorusGeometry(0.095, 0.012, 5, 10, Math.PI * 1.15)),
    headGeo: g(new THREE.SphereGeometry(0.115, 8, 7)), maskFrameGeo: g(new THREE.BoxGeometry(0.165, 0.088, 0.065)),
    visorGeo: g(new THREE.BoxGeometry(0.145, 0.068, 0.032)),
    upperArmGeo: g(new THREE.CapsuleGeometry(0.048, 0.20, 4, 6)), foreArmGeo: g(new THREE.CapsuleGeometry(0.040, 0.20, 4, 6)),
    gloveGeo: g(new THREE.BoxGeometry(0.072, 0.068, 0.092)), thighGeo, shinGeo,
    finGeo: g(new THREE.BoxGeometry(0.155, 0.022, 0.34)),
  };
  return cache;
}

export function releaseDiverSharedAssets(): void {
  if (!cache) return;
  cache.refs -= 1;
  if (cache.refs <= 0) {
    for (const geo of cache.geos) geo.dispose();
    for (const mat of cache.mats) mat.dispose();
    cache = null;
  }
}

/** Creates a prone scuba frogman facing +Z to grip the rear handles of a yellow SDV. */
export function createDiverRig(scale = 1.0): DiverRig {
  const c = acquireCache();
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const pelvis = new THREE.Mesh(c.pelvisGeo, c.suitMat); pelvis.position.set(0, 0, -0.14);
  const belt = new THREE.Mesh(c.beltGeo, c.harnessMat); belt.position.set(0, 0.02, -0.10);
  root.add(pelvis, belt);

  const torso = new THREE.Group(); torso.position.set(0, 0.04, 0.14); torso.rotation.x = -0.14;
  const torsoMesh = new THREE.Mesh(c.torsoGeo, c.suitMat); torsoMesh.scale.set(1.08, 0.80, 1.0);
  torso.add(torsoMesh);

  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(c.strapGeo, c.harnessMat); strap.position.set(s * 0.09, 0.095, 0.02);
    torso.add(strap);
  }

  const tankGroup = new THREE.Group(); tankGroup.position.set(0, 0.175, -0.02);
  for (const s of [-1, 1]) {
    const tank = new THREE.Mesh(c.tankGeo, c.tankMat); tank.position.set(s * 0.072, 0, 0);
    const valve = new THREE.Mesh(c.valveGeo, c.metalMat); valve.position.set(s * 0.072, 0.012, 0.25);
    tankGroup.add(tank, valve);
  }
  const hose = new THREE.Mesh(c.hoseGeo, c.metalMat);
  hose.position.set(0.055, -0.02, 0.26); hose.rotation.set(0.45, Math.PI * 0.5, 0.35);
  const tankRef = new THREE.Object3D(); tankRef.position.set(0, 0.08, 0.24);
  tankGroup.add(hose, tankRef);
  torso.add(tankGroup);

  const head = new THREE.Group(); head.position.set(0, 0.09, 0.34); head.rotation.x = -0.32;
  const hood = new THREE.Mesh(c.headGeo, c.suitMat); hood.scale.set(0.95, 1.0, 1.08);
  const maskFrame = new THREE.Mesh(c.maskFrameGeo, c.metalMat); maskFrame.position.set(0, 0.012, 0.095);
  const visor = new THREE.Mesh(c.visorGeo, c.visorMat); visor.position.set(0, 0.012, 0.118);
  head.add(hood, maskFrame, visor);
  torso.add(head);

  // Bent upper & lower arms reaching forward to grip yellow SDV rear handles
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.175, 0.01, 0.18); shoulder.rotation.set(1.18, s * 0.14, -s * 0.18);
    const uArm = new THREE.Mesh(c.upperArmGeo, c.suitMat); uArm.position.y = -0.14;
    const elbow = new THREE.Group(); elbow.position.y = -0.27; elbow.rotation.set(-0.62, 0, s * 0.16);
    const fArm = new THREE.Mesh(c.foreArmGeo, c.suitMat); fArm.position.y = -0.13;
    const glove = new THREE.Mesh(c.gloveGeo, c.finMat); glove.position.set(0, -0.26, 0.01);
    elbow.add(fArm, glove); shoulder.add(uArm, elbow); torso.add(shoulder);
  }
  root.add(torso);

  const makeLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.098, -0.02, -0.20);
    const thighMesh = new THREE.Mesh(c.thighGeo, c.suitMat); thighMesh.position.z = -0.18;
    const shin = new THREE.Group(); shin.position.z = -0.36;
    const shinMesh = new THREE.Mesh(c.shinGeo, c.suitMat); shinMesh.position.z = -0.18;
    const fin = new THREE.Mesh(c.finGeo, c.finMat); fin.position.set(0, -0.01, -0.46); fin.rotation.x = 0.08;
    shin.add(shinMesh, fin); thigh.add(thighMesh, shin); root.add(thigh);
    return { thigh, shin };
  };
  const leftLeg = makeLeg(-1), rightLeg = makeLeg(1);
  return { root, leftThigh: leftLeg.thigh, leftShin: leftLeg.shin, rightThigh: rightLeg.thigh, rightShin: rightLeg.shin, torso, head, tankRef };
}

/** Zero-allocation flutter kick animation scaled to SDV speed. */
export function updateDiverAnim(rig: DiverRig, speedRatio: number, elapsed: number, phase: number): void {
  const freq = 3.2 + speedRatio * 5.8, amp = 0.14 + speedRatio * 0.22;
  const sL = Math.sin(elapsed * freq + phase), sR = Math.sin(elapsed * freq + phase + Math.PI);
  rig.leftThigh.rotation.x = sL * amp;
  rig.leftShin.rotation.x = Math.sin(elapsed * freq + phase - 0.65) * amp * 1.18 + 0.08;
  rig.rightThigh.rotation.x = sR * amp;
  rig.rightShin.rotation.x = Math.sin(elapsed * freq + phase + Math.PI - 0.65) * amp * 1.18 + 0.08;
  rig.torso.rotation.z = sL * 0.035 * speedRatio;
  rig.head.rotation.y = Math.sin(elapsed * 0.9 + phase) * 0.09;
}
