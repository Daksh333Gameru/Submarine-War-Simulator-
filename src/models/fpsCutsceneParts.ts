import * as THREE from 'three';
import { getTacticalFabricMat } from '../materials/navalPbr.ts';

export interface KickLegParts {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  anklePivot: THREE.Group;
}

export interface HandFlagParts {
  grp: THREE.Group;
  posAttr: THREE.BufferAttribute;
  baseZ: Float32Array;
  baseY: Float32Array;
}

/** Full connected hip->thigh->knee->shin->boot leg anchored cleanly below camera hip. */
export function buildKickLeg(disposables: Array<{ dispose: () => void }>): KickLegParts {
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const pantMat = getTacticalFabricMat({ color: 0x1e2e42, roughness: 0.86, metalness: 0.05 });
  const padMat = getTacticalFabricMat({ color: 0x262f3a, roughness: 0.72, metalness: 0.16 });
  const bootMat = trk(new THREE.MeshStandardMaterial({ color: 0x13171d, roughness: 0.68, metalness: 0.18 }));
  const soleMat = trk(new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.90, metalness: 0.08 }));

  const hipPivot = new THREE.Group();
  hipPivot.name = 'fps_kick_leg';
  hipPivot.position.set(0.14, -0.84, -0.06);
  hipPivot.visible = false;

  const thighPts = [
    new THREE.Vector2(0.068, 0.0), new THREE.Vector2(0.076, -0.14),
    new THREE.Vector2(0.088, -0.30), new THREE.Vector2(0.094, -0.44),
  ];
  const thigh = new THREE.Mesh(trk(new THREE.LatheGeometry(thighPts, 10)), pantMat);
  thigh.position.set(0, 0.04, 0);
  hipPivot.add(thigh);

  const kneePivot = new THREE.Group();
  kneePivot.position.set(0, -0.41, 0);
  const kneeCap = new THREE.Mesh(trk(new THREE.SphereGeometry(0.068, 8, 7)), padMat);
  kneeCap.scale.set(1.0, 0.95, 1.12);
  kneeCap.position.set(0, 0, -0.014);
  const shinPts = [
    new THREE.Vector2(0.048, -0.40), new THREE.Vector2(0.058, -0.26),
    new THREE.Vector2(0.066, -0.10), new THREE.Vector2(0.064, 0.0),
  ];
  const shin = new THREE.Mesh(trk(new THREE.LatheGeometry(shinPts, 10)), pantMat);
  kneePivot.add(kneeCap, shin);
  hipPivot.add(kneePivot);

  const anklePivot = new THREE.Group();
  anklePivot.position.set(0, -0.40, 0);
  const cuff = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.054, 0.060, 0.11, 10)), bootMat);
  cuff.position.set(0, 0.02, 0);
  const vamp = new THREE.Mesh(trk(new THREE.BoxGeometry(0.116, 0.088, 0.23)), bootMat);
  vamp.position.set(0, -0.048, -0.065);
  const toe = new THREE.Mesh(trk(new THREE.SphereGeometry(0.059, 9, 7)), bootMat);
  toe.scale.set(0.98, 0.72, 1.05);
  toe.position.set(0, -0.052, -0.168);
  const sole = new THREE.Mesh(trk(new THREE.BoxGeometry(0.122, 0.028, 0.265)), soleMat);
  sole.position.set(0, -0.095, -0.072);
  anklePivot.add(cuff, vamp, toe, sole);
  kneePivot.add(anklePivot);

  hipPivot.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
  return { hipPivot, kneePivot, anklePivot };
}

/** Drives front push-kick from bent chamber wind-up to straight flat-sole impact. */
export function updateKickLeg(leg: KickLegParts, strike01: number, wind01: number, visible: boolean): void {
  leg.hipPivot.visible = visible;
  if (!visible) return;
  const s = THREE.MathUtils.clamp(strike01, 0, 1);
  const w = THREE.MathUtils.clamp(wind01, 0, 1);
  const hipX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.28, 0.78, w), 1.72, s);
  const kneeX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.56, -1.36, w), -0.06, s);
  const ankleX = THREE.MathUtils.lerp(0.08, -0.10, s);
  leg.hipPivot.position.set(0.14 - s * 0.04, THREE.MathUtils.lerp(-0.84, -0.44, s), THREE.MathUtils.lerp(-0.06, -0.16, s));
  leg.hipPivot.rotation.set(hipX, -0.08 + s * 0.06, 0.04);
  leg.kneePivot.rotation.set(kneeX, 0, 0);
  leg.anklePivot.rotation.set(ankleX, 0, 0);
}

/** Slim pole + waving matte-white cloth surrender flag attached to the gloved hand. */
export function buildHandFlag(disposables: Array<{ dispose: () => void }>): HandFlagParts {
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };
  const grp = new THREE.Group();
  grp.name = 'fps_surrender_flag';
  const poleMat = trk(new THREE.MeshStandardMaterial({ color: 0xc8d2dc, roughness: 0.36, metalness: 0.68 }));
  const clothMat = trk(new THREE.MeshStandardMaterial({
    color: 0xf8fafc, emissive: 0x64748b, emissiveIntensity: 0.32,
    roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide,
  }));
  const pole = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.011, 0.014, 0.62, 8)), poleMat);
  pole.position.set(0, 0.24, 0);
  const finial = new THREE.Mesh(trk(new THREE.SphereGeometry(0.019, 8, 6)), poleMat);
  finial.position.set(0, 0.56, 0);
  const geo = trk(new THREE.PlaneGeometry(0.48, 0.28, 8, 4));
  geo.translate(-0.24, 0, 0);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const baseZ = new Float32Array(posAttr.count);
  const baseY = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) { baseZ[i] = posAttr.getZ(i); baseY[i] = posAttr.getY(i); }
  const cloth = new THREE.Mesh(geo, clothMat);
  cloth.position.set(-0.01, 0.39, 0);
  grp.add(pole, finial, cloth);
  grp.rotation.set(-0.18, 0.22, 0.14);
  grp.visible = false;
  grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
  return { grp, posAttr, baseZ, baseY };
}

export function updateHandFlag(flag: HandFlagParts, visible: boolean, waveTime: number): void {
  flag.grp.visible = visible;
  if (!visible) return;
  const p = flag.posAttr;
  for (let i = 0; i < p.count; i++) {
    const tx = Math.abs(p.getX(i)) / 0.48;
    p.setZ(i, flag.baseZ[i] + Math.sin(tx * 6.4 - waveTime * 7.5) * 0.068 * tx);
    p.setY(i, flag.baseY[i] + Math.cos(tx * 4.2 - waveTime * 5.2) * 0.018 * tx);
  }
  p.needsUpdate = true;
}
