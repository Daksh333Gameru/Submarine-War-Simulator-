import * as THREE from 'three';

/**
 * Reusable articulated low-poly tactical soldier rig with shared cached geometries.
 * - 'allied': Deep navy fatigues (#1a2d45), slate vest (#252a30), blue/silver trim patch.
 * - 'enemy':  Olive-slate uniform (#3d463e), dark carrier (#222528), muted crimson stripe.
 * Zero external assets; strictly under 250 lines.
 */
export type SoldierRole = 'allied' | 'enemy';

export interface SoldierRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  weaponGroup: THREE.Group;
  muzzle: THREE.Mesh;
  muzzleMat: THREE.MeshBasicMaterial;
  visorMat: THREE.MeshBasicMaterial;
  bodyMats: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

interface SharedGeoCache {
  refs: number;
  geos: THREE.BufferGeometry[];
  pelvisGeo: THREE.BoxGeometry; beltGeo: THREE.BoxGeometry; pouchGeo: THREE.BoxGeometry;
  torsoGeo: THREE.BoxGeometry; vestGeo: THREE.BoxGeometry; neckGeo: THREE.CylinderGeometry;
  headGeo: THREE.BoxGeometry; jawGeo: THREE.BoxGeometry; helmetGeo: THREE.SphereGeometry;
  brimGeo: THREE.BoxGeometry; visorGeo: THREE.BoxGeometry; patchGeo: THREE.BoxGeometry;
  shoulderGeo: THREE.SphereGeometry; upperArmGeo: THREE.CapsuleGeometry; foreArmGeo: THREE.CapsuleGeometry;
  gloveGeo: THREE.BoxGeometry; thighGeo: THREE.CapsuleGeometry; shinGeo: THREE.CapsuleGeometry;
  kneeGeo: THREE.BoxGeometry; bootGeo: THREE.BoxGeometry; recGeo: THREE.BoxGeometry;
  barrelGeo: THREE.CylinderGeometry; magGeo: THREE.BoxGeometry; stockGeo: THREE.BoxGeometry; muzzleGeo: THREE.OctahedronGeometry;
}

let geoCache: SharedGeoCache | null = null;
let sharedWeaponMat: THREE.MeshStandardMaterial | null = null;
let sharedWeaponDarkMat: THREE.MeshStandardMaterial | null = null;
let sharedBootMat: THREE.MeshStandardMaterial | null = null;
let sharedSkinMat: THREE.MeshStandardMaterial | null = null;
let sharedAlliedMats: { uni: THREE.MeshStandardMaterial; vest: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial } | null = null;

function acquireGeos(): SharedGeoCache {
  if (geoCache) { geoCache.refs += 1; return geoCache; }
  const geos: THREE.BufferGeometry[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T): T => { geos.push(x); return x; };
  const barrelGeo = g(new THREE.CylinderGeometry(0.014, 0.017, 0.36, 6)); barrelGeo.rotateX(Math.PI * 0.5);

  geoCache = {
    refs: 1, geos,
    pelvisGeo: g(new THREE.BoxGeometry(0.30, 0.14, 0.21)), beltGeo: g(new THREE.BoxGeometry(0.33, 0.06, 0.24)),
    pouchGeo: g(new THREE.BoxGeometry(0.075, 0.105, 0.055)), torsoGeo: g(new THREE.BoxGeometry(0.34, 0.44, 0.21)),
    vestGeo: g(new THREE.BoxGeometry(0.36, 0.34, 0.25)), neckGeo: g(new THREE.CylinderGeometry(0.055, 0.064, 0.09, 7)),
    headGeo: g(new THREE.BoxGeometry(0.185, 0.20, 0.195)), jawGeo: g(new THREE.BoxGeometry(0.145, 0.068, 0.125)),
    helmetGeo: g(new THREE.SphereGeometry(0.132, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.60)),
    brimGeo: g(new THREE.BoxGeometry(0.16, 0.022, 0.095)), visorGeo: g(new THREE.BoxGeometry(0.168, 0.055, 0.052)),
    patchGeo: g(new THREE.BoxGeometry(0.055, 0.045, 0.085)), shoulderGeo: g(new THREE.SphereGeometry(0.082, 7, 6)),
    upperArmGeo: g(new THREE.CapsuleGeometry(0.050, 0.19, 4, 7)), foreArmGeo: g(new THREE.CapsuleGeometry(0.042, 0.18, 4, 7)),
    gloveGeo: g(new THREE.BoxGeometry(0.068, 0.078, 0.078)), thighGeo: g(new THREE.CapsuleGeometry(0.068, 0.28, 4, 7)),
    shinGeo: g(new THREE.CapsuleGeometry(0.054, 0.26, 4, 7)), kneeGeo: g(new THREE.BoxGeometry(0.092, 0.105, 0.085)),
    bootGeo: g(new THREE.BoxGeometry(0.115, 0.092, 0.225)), recGeo: g(new THREE.BoxGeometry(0.052, 0.082, 0.34)),
    barrelGeo, magGeo: g(new THREE.BoxGeometry(0.036, 0.118, 0.050)),
    stockGeo: g(new THREE.BoxGeometry(0.044, 0.092, 0.19)), muzzleGeo: g(new THREE.OctahedronGeometry(0.075, 0)),
  };
  sharedWeaponMat = new THREE.MeshStandardMaterial({ color: 0x2f3b47, roughness: 0.38, metalness: 0.78 });
  sharedWeaponDarkMat = new THREE.MeshStandardMaterial({ color: 0x161b21, roughness: 0.62, metalness: 0.45 });
  sharedBootMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.78, metalness: 0.14 });
  sharedSkinMat = new THREE.MeshStandardMaterial({ color: 0xc29a7c, roughness: 0.68, metalness: 0.02 });
  sharedAlliedMats = {
    uni: new THREE.MeshStandardMaterial({ color: 0x1a2d45, roughness: 0.74, metalness: 0.08 }),
    vest: new THREE.MeshStandardMaterial({ color: 0x252a30, roughness: 0.62, metalness: 0.28 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8fb8d8, roughness: 0.48, metalness: 0.32 }),
  };
  return geoCache;
}

function releaseGeos(): void {
  if (!geoCache) return;
  geoCache.refs -= 1;
  if (geoCache.refs <= 0) {
    for (const geo of geoCache.geos) geo.dispose();
    sharedWeaponMat?.dispose(); sharedWeaponDarkMat?.dispose(); sharedBootMat?.dispose(); sharedSkinMat?.dispose();
    sharedAlliedMats?.uni.dispose(); sharedAlliedMats?.vest.dispose(); sharedAlliedMats?.trim.dispose();
    sharedWeaponMat = null; sharedWeaponDarkMat = null; sharedBootMat = null; sharedSkinMat = null;
    sharedAlliedMats = null; geoCache = null;
  }
}

export function createSoldierRig(role: SoldierRole): SoldierRig {
  const c = acquireGeos();
  const isEnemy = role === 'enemy';
  const ownedMats: THREE.Material[] = [];

  // Enemy rigs clone body materials so individual defeated guards can fade smoothly
  const uniMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x3d463e, roughness: 0.76, metalness: 0.10, transparent: true, opacity: 1 }) : sharedAlliedMats!.uni;
  const vestMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.56, metalness: 0.36, transparent: true, opacity: 1 }) : sharedAlliedMats!.vest;
  const trimMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x8e3333, roughness: 0.52, metalness: 0.22, transparent: true, opacity: 1 }) : sharedAlliedMats!.trim;
  const bootMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.78, metalness: 0.14, transparent: true, opacity: 1 }) : sharedBootMat!;
  const skinMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0xb69074, roughness: 0.68, metalness: 0.02, transparent: true, opacity: 1 }) : sharedSkinMat!;
  const visorMat = new THREE.MeshBasicMaterial({ color: isEnemy ? 0x243038 : 0x16283a, transparent: true, opacity: 1 });
  const muzzleMat = new THREE.MeshBasicMaterial({ color: 0xffc966, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  if (isEnemy) ownedMats.push(uniMat, vestMat, trimMat, bootMat, skinMat);
  ownedMats.push(visorMat, muzzleMat);

  const root = new THREE.Group(), hips = new THREE.Group();
  hips.position.set(0, 0.88, 0); root.add(hips);
  const pelvis = new THREE.Mesh(c.pelvisGeo, uniMat);
  const belt = new THREE.Mesh(c.beltGeo, vestMat); belt.position.y = 0.05;
  hips.add(pelvis, belt);

  const torso = new THREE.Group(); torso.position.set(0, 0.08, 0);
  const chest = new THREE.Mesh(c.torsoGeo, uniMat); chest.position.y = 0.22;
  const vest = new THREE.Mesh(c.vestGeo, vestMat); vest.position.set(0, 0.23, 0.012);
  torso.add(chest, vest);
  for (const s of [-0.095, 0, 0.095]) {
    const pouch = new THREE.Mesh(c.pouchGeo, isEnemy ? uniMat : vestMat);
    pouch.position.set(s, 0.14, 0.135); torso.add(pouch);
  }
  for (const sx of [-0.10, 0.10]) {
    const strap = new THREE.Mesh(c.patchGeo, bootMat);
    strap.scale.set(0.68, 3.8, 0.32); strap.position.set(sx, 0.31, 0.128); torso.add(strap);
  }

  const head = new THREE.Group(); head.position.set(0, 0.48, 0.01);
  const neck = new THREE.Mesh(c.neckGeo, skinMat); neck.position.y = 0.02;
  const skull = new THREE.Mesh(c.headGeo, skinMat); skull.position.y = 0.145;
  const jaw = new THREE.Mesh(c.jawGeo, skinMat); jaw.position.set(0, 0.078, 0.032);
  const helmet = new THREE.Mesh(c.helmetGeo, vestMat); helmet.scale.set(1.04, 1.0, 1.12); helmet.position.set(0, 0.175, -0.005);
  const visor = new THREE.Mesh(c.visorGeo, visorMat); visor.position.set(0, 0.185, 0.095);
  head.add(neck, skull, jaw, helmet, visor);
  if (!isEnemy) {
    const brim = new THREE.Mesh(c.brimGeo, vestMat); brim.position.set(0, 0.195, 0.115); brim.rotation.x = 0.22;
    const capPatch = new THREE.Mesh(c.patchGeo, trimMat); capPatch.scale.set(0.75, 0.65, 0.3); capPatch.position.set(0, 0.242, 0.125);
    head.add(brim, capPatch);
  }
  torso.add(head);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.215, 0.40, 0);
    const shPad = new THREE.Mesh(c.shoulderGeo, uniMat);
    const patch = new THREE.Mesh(c.patchGeo, trimMat); patch.position.set(side * 0.048, -0.01, 0);
    const uArm = new THREE.Mesh(c.upperArmGeo, uniMat); uArm.position.y = -0.135;
    const forearm = new THREE.Group(); forearm.position.y = -0.26;
    const fArm = new THREE.Mesh(c.foreArmGeo, uniMat); fArm.position.y = -0.125;
    const glove = new THREE.Mesh(c.gloveGeo, bootMat); glove.position.y = -0.255;
    forearm.add(fArm, glove); shoulder.add(shPad, patch, uArm, forearm); torso.add(shoulder);
    return { shoulder, forearm };
  };
  const leftArmRig = makeArm(-1), rightArmRig = makeArm(1);

  // Two-handed tactical carbine aligned straight along +Z aim line
  const weaponGroup = new THREE.Group(); weaponGroup.position.set(0.14, 0.27, 0.27);
  const rec = new THREE.Mesh(c.recGeo, sharedWeaponMat!);
  const bar = new THREE.Mesh(c.barrelGeo, sharedWeaponDarkMat!); bar.position.set(0, 0.016, 0.32);
  const mag = new THREE.Mesh(c.magGeo, sharedWeaponDarkMat!); mag.position.set(0, -0.072, 0.06); mag.rotation.x = 0.20;
  const stk = new THREE.Mesh(c.stockGeo, sharedWeaponDarkMat!); stk.position.set(0, -0.008, -0.22);
  const muzzle = new THREE.Mesh(c.muzzleGeo, muzzleMat); muzzle.position.set(0, 0.016, 0.52);
  weaponGroup.add(rec, bar, mag, stk, muzzle); torso.add(weaponGroup); hips.add(torso);

  const makeLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.105, -0.04, 0);
    const tMesh = new THREE.Mesh(c.thighGeo, uniMat); tMesh.position.y = -0.20;
    const shin = new THREE.Group(); shin.position.y = -0.40;
    const knee = new THREE.Mesh(c.kneeGeo, vestMat); knee.position.set(0, 0.01, 0.056);
    const sMesh = new THREE.Mesh(c.shinGeo, uniMat); sMesh.position.y = -0.19;
    const boot = new THREE.Mesh(c.bootGeo, bootMat); boot.position.set(0, -0.39, 0.048);
    shin.add(knee, sMesh, boot); thigh.add(tMesh, shin); hips.add(thigh);
    return { thigh, shin };
  };
  const leftLeg = makeLeg(-1), rightLeg = makeLeg(1);

  return {
    root, hips, torso, head,
    leftArm: leftArmRig.shoulder, leftForearm: leftArmRig.forearm,
    rightArm: rightArmRig.shoulder, rightForearm: rightArmRig.forearm,
    leftThigh: leftLeg.thigh, leftShin: leftLeg.shin,
    rightThigh: rightLeg.thigh, rightShin: rightLeg.shin,
    weaponGroup, muzzle, muzzleMat, visorMat,
    bodyMats: isEnemy ? [uniMat, vestMat, trimMat, bootMat, skinMat] : [],
    dispose() { for (const m of ownedMats) m.dispose(); releaseGeos(); },
  };
}
