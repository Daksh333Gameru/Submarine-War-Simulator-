import * as THREE from 'three';
import { createRifleOpticModel, OPTIC_DOT_GUN_X, OPTIC_DOT_GUN_Y, OPTIC_DOT_GUN_Z } from '../weapons/rifleOpticModel.ts';
import { createMuzzleFlashFx } from '../weapons/muzzleFlashFx.ts';
import { getGunmetalMat, getTacticalFabricMat } from '../materials/navalPbr.ts';
import { normalizeBoxUvs } from '../weapons/skinApplier.ts';

/**
 * Shared first-person player viewmodel using beveled ExtrudeGeometry with normalized
 * box-projected UVs, LatheGeometry barrel, and semantic userData.skinSlot tags.
 */
function createSharedPalette() {
  return {
    sleeve: getTacticalFabricMat({ color: 0x1a2d44, roughness: 0.86, metalness: 0.05 }),
    cuff: getTacticalFabricMat({ color: 0x111e2d, roughness: 0.80, metalness: 0.12 }),
    glove: getTacticalFabricMat({ color: 0x1f2731, roughness: 0.72, metalness: 0.10 }),
    gunmetal: getGunmetalMat({ color: 0x2a3440, roughness: 0.36, metalness: 0.84, normalScale: 0.55 }),
    steel: getGunmetalMat({ color: 0x6c7f94, roughness: 0.24, metalness: 0.92, normalScale: 0.38 }),
    grip: getTacticalFabricMat({ color: 0x151a20, roughness: 0.84, metalness: 0.12 }),
    boot: getTacticalFabricMat({ color: 0x0f141b, roughness: 0.72, metalness: 0.18 }),
  };
}

function makeBevelRect(w: number, h: number, d: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - bevel, hh = h * 0.5 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, d - bevel * 2),
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  g.center();
  return normalizeBoxUvs(g) as THREE.ExtrudeGeometry;
}

function makeSideProfile(pts: Array<[number, number]>, width: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, width - bevel * 2),
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  g.translate(0, 0, -(width - bevel * 2) * 0.5);
  g.rotateY(Math.PI / 2); // shape X -> -Z (forward), shape Y -> +Y
  return normalizeBoxUvs(g) as THREE.ExtrudeGeometry;
}

function makeTurnedBarrel(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.015, 0.0), new THREE.Vector2(0.014, 0.09),
    new THREE.Vector2(0.0115, 0.11), new THREE.Vector2(0.0115, 0.19),
    new THREE.Vector2(0.0195, 0.205), new THREE.Vector2(0.0195, 0.305),
    new THREE.Vector2(0.0155, 0.320), new THREE.Vector2(0.0095, 0.320),
    new THREE.Vector2(0.0085, 0.305),
  ];
  const g = new THREE.LatheGeometry(pts, 14);
  g.rotateX(-Math.PI / 2);
  return g;
}

function tag<T extends THREE.Object3D>(obj: T, slot: string): T {
  obj.userData.skinSlot = slot;
  return obj;
}

function buildGlovedArm(side: -1 | 1, p: ReturnType<typeof createSharedPalette>, trk: <T extends { dispose: () => void }>(x: T) => T) {
  const grp = new THREE.Group(); grp.userData.isViewmodelArm = true;
  const palm = new THREE.Mesh(trk(makeBevelRect(0.062, 0.040, 0.074, 0.006)), p.glove);
  const thumb = new THREE.Mesh(trk(new THREE.CapsuleGeometry(0.010, 0.032, 4, 6)), p.glove);
  thumb.rotation.x = Math.PI / 2; thumb.rotation.z = side * 0.36; thumb.position.set(-side * 0.034, 0.006, -0.014);
  const fingers = new THREE.Mesh(trk(makeBevelRect(0.056, 0.026, 0.036, 0.005)), p.glove);
  fingers.position.set(0, -0.014, -0.042); fingers.rotation.x = 0.65;
  const cuff = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.036, 0.039, 0.046, 10)), p.cuff);
  cuff.rotation.x = Math.PI / 2; cuff.position.set(0, 0, 0.055);
  const forearm = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.039, 0.050, 0.30, 10)), p.sleeve);
  forearm.rotation.x = Math.PI / 2; forearm.position.set(0, 0, 0.22);
  grp.add(palm, thumb, fingers, cuff, forearm);
  grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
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

/** Sculpted tactical carbine with beveled receiver, Picatinny lugs, side cooling vents & slim reflex optic. */
export function createTacticalCarbineRig(): SmgRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const p = createSharedPalette();

  const root = new THREE.Group();
  const gun = new THREE.Group();
  gun.position.set(0.22, -0.21, -0.44); gun.rotation.set(0.01, 0.06, 0);

  const upper = tag(new THREE.Mesh(trk(makeBevelRect(0.062, 0.064, 0.31, 0.0055)), p.gunmetal), 'receiver');
  upper.position.set(0, 0.018, 0);
  const lower = tag(new THREE.Mesh(trk(makeBevelRect(0.050, 0.042, 0.23, 0.0045)), p.grip), 'grip');
  lower.position.set(0, -0.022, 0.026);
  const railBase = tag(new THREE.Mesh(trk(makeBevelRect(0.036, 0.008, 0.35, 0.0016)), p.steel), 'accent');
  railBase.position.set(0, 0.053, -0.038);
  const lugGeo = trk(makeBevelRect(0.038, 0.006, 0.014, 0.001));
  for (let i = 0; i < 8; i++) {
    const lug = tag(new THREE.Mesh(lugGeo, p.steel), 'accent');
    lug.position.set(0, 0.058, 0.11 - i * 0.042); gun.add(lug);
  }

  const handguard = tag(new THREE.Mesh(trk(makeBevelRect(0.050, 0.050, 0.20, 0.007)), p.gunmetal), 'receiver');
  handguard.position.set(0, 0.014, -0.23);
  const slotGeo = trk(makeBevelRect(0.056, 0.015, 0.036, 0.0018));
  for (let i = 0; i < 3; i++) {
    const slot = tag(new THREE.Mesh(slotGeo, p.grip), 'vents');
    slot.position.set(0, 0.014, -0.175 - i * 0.052); gun.add(slot);
  }
  const barrel = tag(new THREE.Mesh(trk(makeTurnedBarrel()), p.steel), 'accent');
  barrel.position.set(0, 0.015, -0.20);
  const brakeRing = tag(new THREE.Mesh(trk(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 12)), p.gunmetal), 'accent');
  brakeRing.rotation.x = Math.PI / 2; brakeRing.position.set(0, 0.015, -0.495);

  const magGrp = new THREE.Group(); magGrp.position.set(0, -0.044, -0.072);
  const magGeo = trk(makeSideProfile([
    [-0.024, 0], [0.024, 0], [0.034, -0.105], [0.056, -0.172],
    [0.012, -0.184], [-0.012, -0.112],
  ], 0.030, 0.003));
  magGrp.add(tag(new THREE.Mesh(magGeo, p.gunmetal), 'mag'));
  const dropMag = tag(new THREE.Mesh(magGeo, p.gunmetal), 'mag'); dropMag.visible = false;
  const boltHandle = tag(new THREE.Mesh(trk(makeBevelRect(0.032, 0.012, 0.022, 0.002)), p.steel), 'accent');
  boltHandle.position.set(-0.036, 0.030, 0.038);

  const foregrip = tag(new THREE.Mesh(trk(makeBevelRect(0.026, 0.072, 0.030, 0.004)), p.grip), 'grip');
  foregrip.position.set(0, -0.045, -0.22); foregrip.rotation.x = 0.08;
  const pistolGrip = tag(new THREE.Mesh(trk(makeSideProfile([
    [-0.018, 0], [0.020, 0], [-0.012, -0.095], [-0.044, -0.086],
  ], 0.032, 0.004)), p.grip), 'grip');
  pistolGrip.position.set(0, -0.032, 0.082);
  const stock = tag(new THREE.Mesh(trk(makeSideProfile([
    [-0.01, 0.028], [-0.155, 0.034], [-0.155, -0.068], [-0.125, -0.068], [-0.075, -0.016], [-0.01, -0.018],
  ], 0.036, 0.005)), p.gunmetal), 'receiver');
  stock.position.set(0, 0.012, 0.14);

  const optic = trk(createRifleOpticModel());
  const armR = buildGlovedArm(1, p, trk); armR.position.set(0.014, -0.068, 0.098); armR.rotation.set(0.18, -0.14, 0.08);
  const armL = buildGlovedArm(-1, p, trk); armL.position.set(-0.024, -0.062, -0.215); armL.rotation.set(0.24, -0.62, -0.08);
  const ejectRef = new THREE.Object3D(); ejectRef.position.set(0.036, 0.022, -0.02);
  const muzzleRef = new THREE.Object3D(); muzzleRef.position.set(0, 0.015, -0.53);
  const muzzleFx = trk(createMuzzleFlashFx()); muzzleFx.root.position.copy(muzzleRef.position);

  gun.add(upper, lower, railBase, handguard, barrel, brakeRing, magGrp, dropMag, boltHandle, foregrip, pistolGrip, stock, optic.root, armR, armL, ejectRef, muzzleRef, muzzleFx.root);
  root.add(gun);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });

  const ADS_X = -OPTIC_DOT_GUN_X, ADS_Y = -OPTIC_DOT_GUN_Y, ADS_Z = -0.27 - OPTIC_DOT_GUN_Z;
  const sm = THREE.MathUtils.smoothstep;

  function setRecoil(kick: number, reloadT: number, bobX: number, bobY: number, flashOn = false, adsWeight = 0) {
    const a = THREE.MathUtils.clamp(adsWeight, 0, 1);
    const bobMul = 1.0 - a * 0.78, kickMul = 1.0 - a * 0.42;
    let rPosX = 0, rPosY = 0, rPosZ = 0, rRotX = 0, rRotY = 0, rRotZ = 0, boltZ = 0;
    dropMag.visible = false; stock.visible = a < 0.52;
    if (reloadT > 0 && reloadT < 1) {
      const cant = reloadT < 0.22 ? sm(reloadT, 0, 0.22) : reloadT < 0.84 ? 1 : 1 - sm(reloadT, 0.84, 1);
      rRotZ = cant * 0.44; rRotY = cant * 0.16; rRotX = -cant * 0.20;
      rPosX = -cant * 0.028; rPosY = -cant * 0.088; rPosZ = -cant * 0.14;
      if (reloadT >= 0.22 && reloadT < 0.46) {
        const u = (reloadT - 0.22) / 0.24;
        magGrp.position.set(0, -0.044 - u * 0.24, -0.072 - u * 0.02);
        armL.position.set(-0.024 - u * 0.03, -0.062 - u * 0.18, -0.215 + u * 0.13);
        if (a < 0.22 && u > 0.35) {
          dropMag.visible = true; const du = (u - 0.35) / 0.65;
          dropMag.position.set(-du * 0.03, -0.34 - du * 0.46, -0.14);
          dropMag.rotation.set(du * 0.55, 0, du * 0.28);
        }
      } else if (reloadT >= 0.46 && reloadT < 0.72) {
        const u = (reloadT - 0.46) / 0.26;
        const snap = u > 0.82 ? Math.sin(((u - 0.82) / 0.18) * Math.PI) * 0.022 : 0;
        magGrp.position.set(0, -0.264 + sm(u, 0, 0.86) * 0.22, -0.042 - sm(u, 0, 0.86) * 0.03);
        armL.position.set(-0.054 + u * 0.03, -0.242 + u * 0.18, -0.085 - u * 0.13);
        rPosY += snap; rRotX += snap * 2.2;
      } else if (reloadT >= 0.72) {
        const u = (reloadT - 0.72) / 0.28;
        const rack = u < 0.55 ? Math.sin((u / 0.55) * Math.PI) : 0;
        boltZ = rack * 0.052; rPosZ += rack * 0.024; rRotX += rack * 0.09;
        magGrp.position.set(0, -0.044, -0.072);
        armL.position.set(-0.024 - rack * 0.035, -0.062 + rack * 0.05, -0.215 + rack * 0.16);
      } else { magGrp.position.set(0, -0.044, -0.072); armL.position.set(-0.024, -0.062, -0.215); }
    } else { magGrp.position.set(0, -0.044, -0.072); armL.position.set(-0.024, -0.062, -0.215); }
    boltHandle.position.z = 0.038 + boltZ;
    gun.position.set(THREE.MathUtils.lerp(0.22, ADS_X, a) + bobX * bobMul + rPosX, THREE.MathUtils.lerp(-0.21, ADS_Y, a) + bobY * bobMul + rPosY, THREE.MathUtils.lerp(-0.44, ADS_Z, a) + kick * 0.075 * kickMul + rPosZ);
    gun.rotation.set(THREE.MathUtils.lerp(0.01, 0, a) + kick * 0.13 * kickMul + rRotX, THREE.MathUtils.lerp(0.06, 0, a) + rRotY, rRotZ);
    optic.setAdsWeight(a);
    armR.position.set(0.014, -0.068 - kick * 0.008 * kickMul, 0.098 + kick * 0.012 * kickMul);
    muzzleFx.update(flashOn);
  }

  return {
    root, setRecoil,
    triggerMuzzleFlash: (rollRad: number, scale: number) => muzzleFx.trigger(rollRad, scale),
    getMuzzleWorldPos: (out: THREE.Vector3) => { gun.updateMatrixWorld(true); return muzzleRef.getWorldPosition(out); },
    getEjectWorldPos: (out: THREE.Vector3) => { gun.updateMatrixWorld(true); return ejectRef.getWorldPosition(out); },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

/** Pair of navy-sleeved gloved arms for SDV handlebars, ladder climb, or Captain's Chair. */
export function createFirstPersonArmsRig(mode: 'sdv' | 'ladder' | 'chair') {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const p = createSharedPalette();
  const root = new THREE.Group();
  const left = buildGlovedArm(-1, p, trk), right = buildGlovedArm(1, p, trk);
  root.add(left, right);

  if (mode === 'sdv') { left.position.set(-0.30, -0.20, -0.45); left.rotation.set(0.28, 0.24, 0.12); right.position.set(0.30, -0.20, -0.45); right.rotation.set(0.28, -0.24, -0.12); }
  else if (mode === 'ladder') { left.position.set(-0.22, -0.16, -0.37); left.rotation.set(0.85, 0.14, 0); right.position.set(0.22, -0.16, -0.37); right.rotation.set(0.85, -0.14, 0); }
  else {
    left.position.set(-0.32, -0.44, -0.32); left.rotation.set(0.18, 0.16, 0.06); right.position.set(0.32, -0.44, -0.32); right.rotation.set(0.18, -0.16, -0.06);
    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.088, 0.078, 0.42, 10)), p.sleeve); thigh.rotation.x = Math.PI / 2 - 0.12; thigh.position.set(side * 0.16, -0.68, -0.24);
      const shin = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.072, 0.058, 0.42, 10)), p.sleeve); shin.position.set(side * 0.16, -0.92, -0.44);
      const boot = new THREE.Mesh(trk(makeBevelRect(0.12, 0.09, 0.24, 0.012)), p.boot); boot.position.set(side * 0.16, -1.12, -0.50); root.add(thigh, shin, boot);
    }
  }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });

  return {
    root, left, right,
    setSteerTilt(steerX: number, steerY: number) {
      root.rotation.z = -steerX * 0.09; root.position.y = -steerY * 0.025;
      left.position.y = -0.20 + steerX * 0.028; right.position.y = -0.20 - steerX * 0.028;
    },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
