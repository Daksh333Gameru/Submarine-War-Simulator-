import * as THREE from 'three';
import { getGunmetalMat, getTacticalFabricMat } from '../materials/navalPbr.ts';
import { normalizeBoxUvs } from './skinApplier.ts';

/**
 * Shared lightweight 3rd-person carbine matching the FPS carbine.
 * Every sub-mesh carries userData.skinSlot ('receiver'|'accent'|'mag'|'grip'|'vents'|'reticleLens3p')
 * and box-projected 0..1 UVs so procedural gun skins show crisply on wall racks, cutscenes & Co-Op.
 */
interface CarbineGeoCache {
  refs: number;
  geos: THREE.BufferGeometry[];
  receiverGeo: THREE.ExtrudeGeometry;
  handguardGeo: THREE.ExtrudeGeometry;
  railGeo: THREE.BoxGeometry;
  ventGeo: THREE.BoxGeometry;
  barrelGeo: THREE.LatheGeometry;
  magGeo: THREE.ExtrudeGeometry;
  stockGeo: THREE.ExtrudeGeometry;
  gripGeo: THREE.BoxGeometry;
  opticFrameGeo: THREE.BoxGeometry;
  opticLensGeo: THREE.PlaneGeometry;
}

let cache: CarbineGeoCache | null = null;

function makeBevelBox(w: number, h: number, d: number, b = 0.005): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - b, hh = h * 0.5 - b;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, d - b * 2),
    bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1,
  });
  g.center();
  return normalizeBoxUvs(g) as THREE.ExtrudeGeometry;
}

function makeProfile(pts: Array<[number, number]>, width: number, b = 0.004): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, width - b * 2),
    bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1,
  });
  g.translate(0, 0, -(width - b * 2) * 0.5);
  g.rotateY(-Math.PI / 2); // aligned straight along +Z aim line
  return normalizeBoxUvs(g) as THREE.ExtrudeGeometry;
}

function acquireCache(): CarbineGeoCache {
  if (cache) { cache.refs += 1; return cache; }
  const geos: THREE.BufferGeometry[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T): T => { geos.push(x); return x; };

  const bPts = [
    new THREE.Vector2(0.014, 0), new THREE.Vector2(0.013, 0.14),
    new THREE.Vector2(0.018, 0.16), new THREE.Vector2(0.018, 0.25),
    new THREE.Vector2(0.012, 0.26), new THREE.Vector2(0.0, 0.26),
  ];
  const barrelGeo = g(new THREE.LatheGeometry(bPts, 10));
  barrelGeo.rotateX(Math.PI / 2);

  cache = {
    refs: 1, geos,
    receiverGeo: g(makeBevelBox(0.056, 0.068, 0.30, 0.006)),
    handguardGeo: g(makeBevelBox(0.048, 0.052, 0.19, 0.007)),
    railGeo: g(new THREE.BoxGeometry(0.032, 0.010, 0.34)),
    ventGeo: g(new THREE.BoxGeometry(0.054, 0.013, 0.034)),
    barrelGeo,
    magGeo: g(makeProfile([[-0.022, 0], [0.022, 0], [0.048, -0.155], [0.008, -0.165]], 0.030, 0.003)),
    stockGeo: g(makeProfile([[-0.01, 0.026], [-0.18, 0.032], [-0.18, -0.072], [-0.14, -0.072], [-0.08, -0.018], [-0.01, -0.018]], 0.034, 0.004)),
    gripGeo: g(new THREE.BoxGeometry(0.028, 0.085, 0.036)),
    opticFrameGeo: g(new THREE.BoxGeometry(0.040, 0.034, 0.048)),
    opticLensGeo: g(new THREE.PlaneGeometry(0.032, 0.024)),
  };
  return cache;
}

export function releaseThirdPersonCarbineCache(): void {
  if (!cache) return;
  cache.refs -= 1;
  if (cache.refs <= 0) {
    for (const geo of cache.geos) geo.dispose();
    cache = null;
  }
}

export interface ThirdPersonCarbine {
  root: THREE.Group;
  muzzlePos: THREE.Vector3;
  dispose: () => void;
}

function tag<T extends THREE.Object3D>(obj: T, slot: string): T {
  obj.userData.skinSlot = slot;
  return obj;
}

/** Instantiates a shared detailed 3rd-person carbine oriented forward along +Z. */
export function createThirdPersonCarbine(scale = 1.0): ThirdPersonCarbine {
  const c = acquireCache();
  const gunMat = getGunmetalMat({ color: 0x2d3845, roughness: 0.36, metalness: 0.84 });
  const steelMat = getGunmetalMat({ color: 0x6f8194, roughness: 0.25, metalness: 0.90 });
  const gripMat = getTacticalFabricMat({ color: 0x161c22, roughness: 0.82, metalness: 0.14 });
  const glassMat = new THREE.MeshBasicMaterial({
    color: 0x8fd8ff, transparent: true, opacity: 0.36, depthWrite: false, side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const rec = tag(new THREE.Mesh(c.receiverGeo, gunMat), 'receiver');
  const hg = tag(new THREE.Mesh(c.handguardGeo, gunMat), 'receiver'); hg.position.set(0, 0.002, 0.22);
  const rail = tag(new THREE.Mesh(c.railGeo, steelMat), 'accent'); rail.position.set(0, 0.038, 0.04);
  const barrel = tag(new THREE.Mesh(c.barrelGeo, steelMat), 'accent'); barrel.position.set(0, 0.010, 0.28);
  const mag = tag(new THREE.Mesh(c.magGeo, gunMat), 'mag'); mag.position.set(0, -0.028, 0.075);
  const stock = tag(new THREE.Mesh(c.stockGeo, gunMat), 'receiver'); stock.position.set(0, 0.004, -0.14);
  const grip = tag(new THREE.Mesh(c.gripGeo, gripMat), 'grip'); grip.position.set(0, -0.064, -0.078); grip.rotation.x = 0.26;
  const optic = tag(new THREE.Mesh(c.opticFrameGeo, gunMat), 'accent'); optic.position.set(0, 0.056, -0.01);
  const lens = tag(new THREE.Mesh(c.opticLensGeo, glassMat), 'reticleLens3p'); lens.position.set(0, 0.056, 0.015);

  // Side cooling vent slots so molten Crimson Kraken vents glow on wall racks, cutscenes & Co-Op
  const v0 = tag(new THREE.Mesh(c.ventGeo, gripMat), 'vents'); v0.position.set(0, 0.004, 0.165);
  const v1 = tag(new THREE.Mesh(c.ventGeo, gripMat), 'vents'); v1.position.set(0, 0.004, 0.218);
  const v2 = tag(new THREE.Mesh(c.ventGeo, gripMat), 'vents'); v2.position.set(0, 0.004, 0.270);

  root.add(rec, hg, rail, barrel, mag, stock, grip, optic, lens, v0, v1, v2);

  return {
    root,
    muzzlePos: new THREE.Vector3(0, 0.010, 0.55 * scale),
    dispose() {
      glassMat.dispose();
      releaseThirdPersonCarbineCache();
    },
  };
}
