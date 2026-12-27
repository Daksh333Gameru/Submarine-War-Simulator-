import * as THREE from 'three';
import { createRifleOpticModel, OPTIC_DOT_GUN_X, OPTIC_DOT_GUN_Y, OPTIC_DOT_GUN_Z } from '../weapons/rifleOpticModel.ts';

/**
 * Shared first-person player character viewmodel (navy tactical sleeves,
 * forearms, and dark gloved hands matching the submarine crew aesthetic).
 * Ensures camera frustum safety (`frustumCulled = false`) across SDV Escape,
 * Ladder Climb, Deck Hijack Carbine/SMG, and Bridge Captain's Chair.
 */
function createSharedPalette(track: <T extends { dispose: () => void }>(x: T) => T) {
  return {
    sleeve: track(new THREE.MeshStandardMaterial({ color: 0x16273c, roughness: 0.84, metalness: 0.06 })),
    cuff: track(new THREE.MeshStandardMaterial({ color: 0x0f1a28, roughness: 0.78, metalness: 0.14 })),
    glove: track(new THREE.MeshStandardMaterial({ color: 0x1c242e, roughness: 0.74, metalness: 0.10 })),
    gunmetal: track(new THREE.MeshStandardMaterial({ color: 0x1e2630, roughness: 0.40, metalness: 0.84 })),
    steel: track(new THREE.MeshStandardMaterial({ color: 0x627488, roughness: 0.26, metalness: 0.90 })),
    grip: track(new THREE.MeshStandardMaterial({ color: 0x10141a, roughness: 0.88, metalness: 0.08 })),
    boot: track(new THREE.MeshStandardMaterial({ color: 0x0e1319, roughness: 0.72, metalness: 0.18 })),
  };
}

function buildGlovedArm(
  side: -1 | 1,
  p: ReturnType<typeof createSharedPalette>,
  track: <T extends { dispose: () => void }>(x: T) => T
) {
  const grp = new THREE.Group();
  const palm = new THREE.Mesh(track(new THREE.BoxGeometry(0.064, 0.044, 0.078)), p.glove);
  const thumb = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.022, 0.048)), p.glove);
  thumb.position.set(-side * 0.036, 0.004, -0.015); thumb.rotation.y = side * 0.38;
  const fingers = new THREE.Mesh(track(new THREE.BoxGeometry(0.060, 0.028, 0.038)), p.glove);
  fingers.position.set(0, -0.014, -0.044); fingers.rotation.x = 0.65;
  const cuff = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.038, 0.045, 8)), p.cuff);
  cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0, 0.055);
  const forearm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.048, 0.30, 8)), p.sleeve);
  forearm.rotation.x = Math.PI / 2; forearm.position.set(0, 0, 0.22);
  grp.add(palm, thumb, fingers, cuff, forearm);
  grp.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
  return grp;
}

export interface SmgRig {
  root: THREE.Group;
  setRecoil: (kick: number, reloadT: number, bobX: number, bobY: number, flashOn?: boolean, adsWeight?: number) => void;
  triggerMuzzleFlash: (rollRad: number, scale: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getEjectWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

/** Sleek dark gunmetal tactical carbine/SMG gripped by both gloved hands with real reload hand animation. */
export function createTacticalCarbineRig(): SmgRig {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const p = createSharedPalette(track);
  const flashCoreMat = track(new THREE.MeshBasicMaterial({ color: 0xfff5d6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const flashConeMat = track(new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));

  const root = new THREE.Group();
  const gun = new THREE.Group();
  gun.position.set(0.22, -0.21, -0.44); gun.rotation.set(0.01, 0.06, 0);

  // Matte gunmetal upper receiver, lower polymer frame & full Picatinny top rail
  const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.062, 0.066, 0.32)), p.gunmetal);
  upper.position.set(0, 0.018, 0);
  const lower = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.044, 0.24)), p.grip);
  lower.position.set(0, -0.022, 0.025);
  const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.012, 0.34)), p.steel);
  rail.position.set(0, 0.056, -0.03);

  // Ventilated handguard shroud with side slots + barrel + suppressor
  const handguard = new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.052, 0.20)), p.gunmetal);
  handguard.position.set(0, 0.014, -0.23);
  for (let i = 0; i < 3; i++) {
    const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.016, 0.032)), p.grip);
    slot.position.set(0, 0.014, -0.175 - i * 0.052); gun.add(slot);
  }
  const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.011, 0.013, 0.12, 10)), p.steel);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.015, -0.36);
  const supp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 10)), p.gunmetal);
  supp.rotation.x = Math.PI / 2; supp.position.set(0, 0.015, -0.45);
  const suppTip = new THREE.Mesh(track(new THREE.RingGeometry(0.010, 0.019, 10)), p.grip);
  suppTip.position.set(0, 0.015, -0.511);

  // Curved tactical magazine (animates out & slapped back in on reload)
  const magGrp = new THREE.Group(); magGrp.position.set(0, -0.048, -0.075);
  const magTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.030, 0.085, 0.048)), p.gunmetal);
  magTop.position.set(0, -0.04, 0);
  const magBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.030, 0.082, 0.048)), p.grip);
  magBot.position.set(0, -0.105, -0.018); magBot.rotation.x = -0.34;
  magGrp.add(magTop, magBot);

  // Foregrip, pistol grip, compact stock & realistic glass red-dot optic
  const foregrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.074, 0.032)), p.grip);
  foregrip.position.set(0, -0.046, -0.22);
  const pistolGrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.086, 0.040)), p.grip);
  pistolGrip.position.set(0, -0.064, 0.092); pistolGrip.rotation.x = -0.24;
  const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.066, 0.14)), p.grip);
  stock.position.set(0, 0.006, 0.22);
  const optic = track(createRifleOpticModel());

  // Both navy-sleeved gloved hands properly gripping pistol grip & foregrip
  const armR = buildGlovedArm(1, p, track);
  armR.position.set(0.014, -0.068, 0.098); armR.rotation.set(0.18, -0.14, 0.08);
  const armL = buildGlovedArm(-1, p, track);
  armL.position.set(-0.024, -0.062, -0.215); armL.rotation.set(0.24, -0.62, -0.08);

  const ejectRef = new THREE.Object3D(); ejectRef.position.set(0.036, 0.022, -0.02);
  const muzzleRef = new THREE.Object3D(); muzzleRef.position.set(0, 0.015, -0.52);

  // Compact layered 3D multi-fin muzzle flash (bright core + forward & brake-port orange blast cones)
  const flashGrp = new THREE.Group(); flashGrp.position.copy(muzzleRef.position); flashGrp.visible = false;
  const fCore = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.042, 0)), flashCoreMat);
  fCore.scale.set(0.85, 0.85, 1.5); fCore.position.z = -0.03;
  const fFwdGeo = track(new THREE.ConeGeometry(0.046, 0.24, 6, 1, true)); fFwdGeo.rotateX(-Math.PI / 2); fFwdGeo.translate(0, 0, -0.13);
  const fFwd = new THREE.Mesh(fFwdGeo, flashConeMat);
  const fSideGeo = track(new THREE.ConeGeometry(0.030, 0.15, 5, 1, true)); fSideGeo.translate(0, 0.075, 0);
  const fPortL = new THREE.Mesh(fSideGeo, flashConeMat); fPortL.rotation.set(-0.22, 0, Math.PI / 2); fPortL.position.z = -0.02;
  const fPortR = new THREE.Mesh(fSideGeo, flashConeMat); fPortR.rotation.set(-0.22, 0, -Math.PI / 2); fPortR.position.z = -0.02;
  const fTop = new THREE.Mesh(fSideGeo, flashConeMat); fTop.rotation.set(-0.25, 0, 0); fTop.scale.setScalar(0.78); fTop.position.z = -0.02;
  flashGrp.add(fCore, fFwd, fPortL, fPortR, fTop);

  gun.add(upper, lower, rail, handguard, barrel, supp, suppTip, magGrp, foregrip, pistolGrip, stock, optic.root, armR, armL, ejectRef, muzzleRef, flashGrp);
  root.add(gun);
  root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });

  function triggerMuzzleFlash(rollRad: number, scale: number) {
    flashGrp.rotation.z = rollRad;
    flashGrp.scale.setScalar(scale);
    flashGrp.visible = true;
    flashCoreMat.opacity = 0.96;
    flashConeMat.opacity = 0.86;
  }

  // Exact ADS gun origin so the optic's glowing red dot sits 1:1 on camera axis (0, 0, -Z)
  const ADS_X = -OPTIC_DOT_GUN_X;
  const ADS_Y = -OPTIC_DOT_GUN_Y;
  const ADS_Z = -0.20 - OPTIC_DOT_GUN_Z;

  function setRecoil(kick: number, reloadT: number, bobX: number, bobY: number, flashOn = false, adsWeight = 0) {
    const a = THREE.MathUtils.clamp(adsWeight, 0, 1);
    const relPhase = reloadT > 0 ? Math.sin(reloadT * Math.PI) : 0;
    const bobMul = 1.0 - a * 0.78;
    const kickMul = 1.0 - a * 0.42;
    const baseX = THREE.MathUtils.lerp(0.22, ADS_X, a);
    const baseY = THREE.MathUtils.lerp(-0.21, ADS_Y, a);
    const baseZ = THREE.MathUtils.lerp(-0.44, ADS_Z, a);
    const rotX = THREE.MathUtils.lerp(0.01, 0, a) + kick * 0.13 * kickMul - relPhase * 0.36;
    const rotY = THREE.MathUtils.lerp(0.06, 0, a) + relPhase * 0.16;
    const rotZ = relPhase * 0.56;
    gun.position.set(baseX + bobX * bobMul, baseY + bobY * bobMul - relPhase * 0.11, baseZ + kick * 0.075 * kickMul);
    gun.rotation.set(rotX, rotY, rotZ);
    optic.setAdsWeight(a);
    if (reloadT > 0) {
      const pull = reloadT < 0.5 ? reloadT * 2 : 2 - reloadT * 2;
      armL.position.set(-0.024 - pull * 0.03, -0.062 - pull * 0.19, -0.215 + pull * 0.14);
      magGrp.position.set(0, -0.048 - pull * 0.17, -0.075 + pull * 0.02);
    } else {
      armL.position.set(-0.024, -0.062, -0.215);
      magGrp.position.set(0, -0.048, -0.075);
    }
    armR.position.set(0.014, -0.068 - kick * 0.008 * kickMul, 0.098 + kick * 0.012 * kickMul);
    flashGrp.visible = flashOn;
    if (!flashOn) { flashCoreMat.opacity = 0; flashConeMat.opacity = 0; }
  }

  return {
    root, setRecoil, triggerMuzzleFlash,
    getMuzzleWorldPos: (out: THREE.Vector3) => { gun.updateMatrixWorld(true); return muzzleRef.getWorldPosition(out); },
    getEjectWorldPos: (out: THREE.Vector3) => { gun.updateMatrixWorld(true); return ejectRef.getWorldPosition(out); },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

/** Pair of navy-sleeved gloved arms for SDV handlebars or alternating ladder rung pulls. */
export function createFirstPersonArmsRig(mode: 'sdv' | 'ladder' | 'chair') {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const p = createSharedPalette(track);
  const root = new THREE.Group();
  const left = buildGlovedArm(-1, p, track);
  const right = buildGlovedArm(1, p, track);
  root.add(left, right);

  if (mode === 'sdv') {
    left.position.set(-0.30, -0.20, -0.45); left.rotation.set(0.28, 0.24, 0.12);
    right.position.set(0.30, -0.20, -0.45); right.rotation.set(0.28, -0.24, -0.12);
  } else if (mode === 'ladder') {
    left.position.set(-0.22, -0.16, -0.37); left.rotation.set(0.85, 0.14, 0);
    right.position.set(0.22, -0.16, -0.37); right.rotation.set(0.85, -0.14, 0);
  } else {
    // Seated Captain's Chair: forearms resting cleanly on armrests + subtle knees/boots if looking down
    left.position.set(-0.32, -0.44, -0.32); left.rotation.set(0.18, 0.16, 0.06);
    right.position.set(0.32, -0.44, -0.32); right.rotation.set(0.18, -0.16, -0.06);
    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.078, 0.42, 8)), p.sleeve);
      thigh.rotation.x = Math.PI / 2 - 0.12; thigh.position.set(side * 0.16, -0.68, -0.24);
      const shin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.058, 0.42, 8)), p.sleeve);
      shin.position.set(side * 0.16, -0.92, -0.44);
      const boot = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.09, 0.24)), p.boot);
      boot.position.set(side * 0.16, -1.12, -0.50);
      root.add(thigh, shin, boot);
    }
  }
  root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });

  return {
    root, left, right,
    setSteerTilt(steerX: number, steerY: number) {
      root.rotation.z = -steerX * 0.09;
      root.position.y = -steerY * 0.025;
      left.position.y = -0.20 + steerX * 0.028;
      right.position.y = -0.20 - steerX * 0.028;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
