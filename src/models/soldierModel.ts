import * as THREE from 'three';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';

/**
 * Contoured articulated tactical soldier rig with shared cached geometries
 * and the shared 3rd-person gunmetal carbine attached to the weapon socket.
 * - 'allied': Deep navy fatigues (#1a2d45), slate plate carrier, blue/silver patch.
 * - 'enemy':  Olive-charcoal uniform (#3d463e), dark carrier, muted crimson stripe.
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
  setHelmetVisible: (visible: boolean) => void;
  dispose: () => void;
}

interface SharedGeoCache {
  refs: number;
  geos: THREE.BufferGeometry[];
  pelvisGeo: THREE.CapsuleGeometry; beltGeo: THREE.BoxGeometry; pouchGeo: THREE.ExtrudeGeometry;
  torsoGeo: THREE.CapsuleGeometry; vestGeo: THREE.ExtrudeGeometry; neckGeo: THREE.CylinderGeometry;
  headGeo: THREE.SphereGeometry; jawGeo: THREE.BoxGeometry; helmetGeo: THREE.SphereGeometry;
  rimGeo: THREE.TorusGeometry; visorGeo: THREE.BoxGeometry; patchGeo: THREE.BoxGeometry;
  shoulderGeo: THREE.SphereGeometry; upperArmGeo: THREE.CapsuleGeometry; foreArmGeo: THREE.CapsuleGeometry;
  gloveGeo: THREE.SphereGeometry; thighGeo: THREE.CapsuleGeometry; shinGeo: THREE.CapsuleGeometry;
  kneeGeo: THREE.SphereGeometry; bootGeo: THREE.ExtrudeGeometry; muzzleGeo: THREE.OctahedronGeometry;
}

let geoCache: SharedGeoCache | null = null;
let sharedBootMat: THREE.MeshStandardMaterial | null = null;
let sharedSkinMat: THREE.MeshStandardMaterial | null = null;
let sharedAlliedMats: { uni: THREE.MeshStandardMaterial; vest: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial } | null = null;

function bevelBox(w: number, h: number, d: number, b = 0.012): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - b, hh = h * 0.5 - b;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.004, d - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1 });
  g.center(); return g;
}

function acquireGeos(): SharedGeoCache {
  if (geoCache) { geoCache.refs += 1; return geoCache; }
  const geos: THREE.BufferGeometry[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T): T => { geos.push(x); return x; };
  const pelvisGeo = g(new THREE.CapsuleGeometry(0.115, 0.14, 4, 8)); pelvisGeo.rotateZ(Math.PI / 2);
  const rimGeo = g(new THREE.TorusGeometry(0.121, 0.013, 6, 12)); rimGeo.rotateX(Math.PI / 2);

  geoCache = {
    refs: 1, geos, pelvisGeo,
    beltGeo: g(new THREE.BoxGeometry(0.32, 0.055, 0.23)),
    pouchGeo: g(bevelBox(0.072, 0.105, 0.052, 0.008)),
    torsoGeo: g(new THREE.CapsuleGeometry(0.155, 0.24, 5, 9)),
    vestGeo: g(bevelBox(0.36, 0.34, 0.24, 0.022)),
    neckGeo: g(new THREE.CylinderGeometry(0.066, 0.078, 0.09, 8)),
    headGeo: g(new THREE.SphereGeometry(0.105, 10, 8)),
    jawGeo: g(new THREE.BoxGeometry(0.135, 0.064, 0.118)),
    helmetGeo: g(new THREE.SphereGeometry(0.124, 11, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    rimGeo, visorGeo: g(new THREE.BoxGeometry(0.168, 0.052, 0.052)),
    patchGeo: g(new THREE.BoxGeometry(0.055, 0.044, 0.082)),
    shoulderGeo: g(new THREE.SphereGeometry(0.084, 8, 7)),
    upperArmGeo: g(new THREE.CapsuleGeometry(0.050, 0.19, 4, 8)),
    foreArmGeo: g(new THREE.CapsuleGeometry(0.041, 0.18, 4, 8)),
    gloveGeo: g(new THREE.SphereGeometry(0.046, 7, 6)),
    thighGeo: g(new THREE.CapsuleGeometry(0.070, 0.27, 4, 8)),
    shinGeo: g(new THREE.CapsuleGeometry(0.054, 0.26, 4, 8)),
    kneeGeo: g(new THREE.SphereGeometry(0.058, 7, 6)),
    bootGeo: g(bevelBox(0.116, 0.092, 0.23, 0.016)),
    muzzleGeo: g(new THREE.OctahedronGeometry(0.072, 0)),
  };
  sharedBootMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.78, metalness: 0.16 });
  sharedSkinMat = new THREE.MeshStandardMaterial({ color: 0xc29a7c, roughness: 0.68, metalness: 0.02 });
  sharedAlliedMats = {
    uni: new THREE.MeshStandardMaterial({ color: 0x1a2d45, roughness: 0.78, metalness: 0.06 }),
    vest: new THREE.MeshStandardMaterial({ color: 0x252c34, roughness: 0.56, metalness: 0.30 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8fb8d8, roughness: 0.44, metalness: 0.34 }),
  };
  return geoCache;
}

function releaseGeos(): void {
  if (!geoCache) return;
  geoCache.refs -= 1;
  if (geoCache.refs <= 0) {
    for (const geo of geoCache.geos) geo.dispose();
    sharedBootMat?.dispose(); sharedSkinMat?.dispose();
    sharedAlliedMats?.uni.dispose(); sharedAlliedMats?.vest.dispose(); sharedAlliedMats?.trim.dispose();
    sharedBootMat = null; sharedSkinMat = null; sharedAlliedMats = null; geoCache = null;
  }
}

export function createSoldierRig(role: SoldierRole): SoldierRig {
  const c = acquireGeos();
  const isEnemy = role === 'enemy';
  const ownedMats: THREE.Material[] = [];

  const uniMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x3d463e, roughness: 0.80, metalness: 0.08, transparent: true, opacity: 1 }) : sharedAlliedMats!.uni;
  const vestMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.52, metalness: 0.38, transparent: true, opacity: 1 }) : sharedAlliedMats!.vest;
  const trimMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x8c3030, roughness: 0.50, metalness: 0.22, transparent: true, opacity: 1 }) : sharedAlliedMats!.trim;
  const bootMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.76, metalness: 0.16, transparent: true, opacity: 1 }) : sharedBootMat!;
  const skinMat = isEnemy ? new THREE.MeshStandardMaterial({ color: 0xb69074, roughness: 0.68, metalness: 0.02, transparent: true, opacity: 1 }) : sharedSkinMat!;
  const visorMat = new THREE.MeshBasicMaterial({ color: isEnemy ? 0x243038 : 0x16283a, transparent: true, opacity: 1 });
  const muzzleMat = new THREE.MeshBasicMaterial({ color: 0xffc966, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  if (isEnemy) ownedMats.push(uniMat, vestMat, trimMat, bootMat, skinMat);
  ownedMats.push(visorMat, muzzleMat);

  const root = new THREE.Group(), hips = new THREE.Group();
  hips.position.set(0, 0.88, 0); root.add(hips);
  hips.add(new THREE.Mesh(c.pelvisGeo, uniMat));
  const belt = new THREE.Mesh(c.beltGeo, vestMat); belt.position.y = 0.05; hips.add(belt);

  const torso = new THREE.Group(); torso.position.set(0, 0.08, 0);
  const chest = new THREE.Mesh(c.torsoGeo, uniMat); chest.scale.set(1.06, 1.0, 0.78); chest.position.y = 0.22;
  const vest = new THREE.Mesh(c.vestGeo, vestMat); vest.position.set(0, 0.23, 0.012);
  torso.add(chest, vest);
  for (const s of [-0.095, 0, 0.095]) {
    const pouch = new THREE.Mesh(c.pouchGeo, isEnemy ? uniMat : vestMat);
    pouch.position.set(s, 0.14, 0.135); torso.add(pouch);
  }
  for (const sx of [-0.105, 0.105]) {
    const strap = new THREE.Mesh(c.patchGeo, bootMat);
    strap.scale.set(0.66, 3.8, 0.30); strap.position.set(sx, 0.31, 0.128); torso.add(strap);
  }

  const head = new THREE.Group(); head.position.set(0, 0.48, 0.01);
  const neck = new THREE.Mesh(c.neckGeo, skinMat); neck.position.y = 0.02;
  const skull = new THREE.Mesh(c.headGeo, skinMat); skull.scale.set(0.92, 1.06, 0.98); skull.position.y = 0.14;
  const jaw = new THREE.Mesh(c.jawGeo, skinMat); jaw.position.set(0, 0.078, 0.032);
  const helmet = new THREE.Mesh(c.helmetGeo, vestMat); helmet.scale.set(0.98, 0.96, 1.06); helmet.position.set(0, 0.148, -0.004);
  const rim = new THREE.Mesh(c.rimGeo, vestMat); rim.scale.set(0.98, 0.96, 1.06); rim.position.set(0, 0.130, -0.004);
  const visor = new THREE.Mesh(c.visorGeo, visorMat); visor.position.set(0, 0.158, 0.092);
  head.add(neck, skull, jaw, helmet, rim, visor);
  if (!isEnemy) {
    const capPatch = new THREE.Mesh(c.patchGeo, trimMat);
    capPatch.scale.set(0.75, 0.65, 0.3); capPatch.position.set(0, 0.212, 0.114);
    head.add(capPatch);
  }
  torso.add(head);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.215, 0.40, 0);
    const shPad = new THREE.Mesh(c.shoulderGeo, uniMat);
    const patch = new THREE.Mesh(c.patchGeo, trimMat); patch.position.set(side * 0.052, -0.01, 0);
    const uArm = new THREE.Mesh(c.upperArmGeo, uniMat); uArm.position.y = -0.135;
    const forearm = new THREE.Group(); forearm.position.y = -0.26;
    const fArm = new THREE.Mesh(c.foreArmGeo, uniMat); fArm.position.y = -0.125;
    const glove = new THREE.Mesh(c.gloveGeo, bootMat); glove.scale.set(0.95, 1.0, 1.12); glove.position.y = -0.255;
    forearm.add(fArm, glove); shoulder.add(shPad, patch, uArm, forearm); torso.add(shoulder);
    return { shoulder, forearm };
  };
  const leftArmRig = makeArm(-1), rightArmRig = makeArm(1);

  // Shared detailed 3rd-person carbine socket aligned forward along +Z
  const weaponGroup = new THREE.Group(); weaponGroup.position.set(0.14, 0.27, 0.27);
  const carbine: ThirdPersonCarbine = createThirdPersonCarbine(1.0);
  const muzzle = new THREE.Mesh(c.muzzleGeo, muzzleMat); muzzle.position.copy(carbine.muzzlePos);
  weaponGroup.add(carbine.root, muzzle); torso.add(weaponGroup); hips.add(torso);

  const makeLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.105, -0.04, 0);
    const tMesh = new THREE.Mesh(c.thighGeo, uniMat); tMesh.position.y = -0.20;
    const shin = new THREE.Group(); shin.position.y = -0.40;
    const knee = new THREE.Mesh(c.kneeGeo, vestMat); knee.scale.set(0.95, 1.0, 0.85); knee.position.set(0, 0.01, 0.052);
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
    setHelmetVisible: (visible: boolean) => { helmet.visible = visible; rim.visible = visible; visor.visible = visible; },
    dispose() { carbine.dispose(); for (const m of ownedMats) m.dispose(); releaseGeos(); },
  };
}
