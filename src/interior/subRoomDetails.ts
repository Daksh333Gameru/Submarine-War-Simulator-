import * as THREE from 'three';

export interface SubRoomMats {
  steelMat: THREE.Material;
  darkMetalMat: THREE.Material;
  chromeMat: THREE.Material;
  brassMat: THREE.Material;
  pipeRedMat: THREE.Material;
  pipeYellowMat: THREE.Material;
  dialMat: THREE.Material;
}

/**
 * Adds detailed submarine interior props kept in their own focused module:
 * - Realistic fire extinguisher (bracket, pressure gauge, squeeze valve, curved hose)
 * - Torpedo Room steel loading rails, brass pressure gauges & overhead hoist chains/hooks
 * - Crew Quarters fitted navy mattresses, pillows & side climb ladders
 */
export function buildDetailedExtinguisher(
  track: (item: any) => any,
  mats: SubRoomMats,
  x: number,
  y: number,
  z: number,
  faceDir: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(px, py, pz); m.rotation.set(rx, ry, rz);
    g.add(m); return m;
  };
  const rubberMat = track(new THREE.MeshStandardMaterial({ color: 0x161a1f, roughness: 0.88, metalness: 0.08 }));
  // Steel wall mounting bracket + retaining strap band
  add(new THREE.BoxGeometry(0.11, 0.50, 0.04), mats.darkMetalMat, 0, 0.0, -faceDir * 0.095);
  add(new THREE.TorusGeometry(0.089, 0.011, 6, 16), mats.chromeMat, 0, 0.08, 0, Math.PI / 2);
  add(new THREE.TorusGeometry(0.089, 0.011, 6, 16), mats.chromeMat, 0, -0.14, 0, Math.PI / 2);
  // Cylinder body + domed shoulder + flat steel foot ring
  add(new THREE.CylinderGeometry(0.084, 0.084, 0.48, 14), mats.pipeRedMat, 0, -0.02, 0);
  add(new THREE.SphereGeometry(0.084, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.pipeRedMat, 0, 0.22, 0);
  add(new THREE.CylinderGeometry(0.086, 0.086, 0.03, 14), mats.darkMetalMat, 0, -0.26, 0);
  // Metallic valve collar & squeeze lever handles
  add(new THREE.CylinderGeometry(0.026, 0.034, 0.075, 10), mats.brassMat, 0, 0.32, 0);
  add(new THREE.BoxGeometry(0.022, 0.016, 0.13), mats.chromeMat, 0, 0.355, faceDir * 0.045, faceDir * 0.12);
  add(new THREE.BoxGeometry(0.022, 0.014, 0.12), mats.chromeMat, 0, 0.39, faceDir * 0.042, -faceDir * 0.22);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.055, 6), mats.pipeYellowMat, 0.024, 0.355, 0, 0, 0, Math.PI / 2);
  // Miniature pressure gauge dial
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 12), mats.brassMat, -0.032, 0.33, faceDir * 0.02, Math.PI / 2);
  add(new THREE.CircleGeometry(0.018, 12), mats.dialMat, -0.032, 0.33, faceDir * 0.033, 0, faceDir < 0 ? Math.PI : 0);
  // Curved black rubber discharge hose & flared nozzle cone
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.025, 0.325, 0),
    new THREE.Vector3(0.115, 0.27, faceDir * 0.04),
    new THREE.Vector3(0.125, 0.08, faceDir * 0.065),
    new THREE.Vector3(0.11, -0.10, faceDir * 0.055),
  ]);
  add(new THREE.TubeGeometry(hoseCurve, 14, 0.013, 8, false), rubberMat, 0, 0, 0);
  add(new THREE.CylinderGeometry(0.014, 0.028, 0.085, 8), rubberMat, 0.11, -0.14, faceDir * 0.055);
  return g;
}

export function attachTorpedoRoomDetails(root: THREE.Group, track: (item: any) => any, mats: SubRoomMats) {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    root.add(m); return m;
  };
  // Steel torpedo loading rails along deck leading up to bow tubes
  for (const rx of [-0.95, -0.61, 0.61, 0.95]) {
    add(new THREE.BoxGeometry(0.055, 0.045, 7.6), mats.chromeMat, rx, 0.022, -11.4);
  }
  for (let rz = -14.6; rz <= -8.2; rz += 1.25) {
    add(new THREE.BoxGeometry(2.2, 0.028, 0.08), mats.darkMetalMat, 0, 0.014, rz);
  }
  // Overhead hoist gantry beam + twin steel chains & forged crane hooks
  add(new THREE.BoxGeometry(3.8, 0.16, 0.22), mats.pipeYellowMat, 0, 3.22, -11.6);
  for (const side of [-1, 1]) {
    const hx = side * 1.48;
    add(new THREE.BoxGeometry(0.32, 0.18, 0.34), mats.darkMetalMat, hx, 3.10, -11.6);
    for (let cy = 2.86; cy >= 1.72; cy -= 0.16) {
      add(new THREE.TorusGeometry(0.032, 0.008, 6, 10), mats.chromeMat, hx, cy, -11.6, 0, Math.round(cy * 10) % 2 === 0 ? 0 : Math.PI / 2);
    }
    // Forged cargo hook above spare torpedo
    add(new THREE.TorusGeometry(0.085, 0.018, 7, 14, Math.PI * 1.35), mats.brassMat, hx, 1.56, -11.6, 0, 0, Math.PI * 0.65);
    // Brass pressure gauge cluster beside bow tube breech
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14), mats.brassMat, side * 1.38, 1.62, -15.46, Math.PI / 2);
    add(new THREE.CircleGeometry(0.088, 14), mats.dialMat, side * 1.38, 1.62, -15.425);
  }
}

export function attachCrewBunkDetails(root: THREE.Group, track: (item: any) => any, mats: SubRoomMats) {
  const mattressMat = track(new THREE.MeshStandardMaterial({ color: 0x1e3550, roughness: 0.92, metalness: 0.02 }));
  const blanketMat = track(new THREE.MeshStandardMaterial({ color: 0x16283e, roughness: 0.95, metalness: 0.02 }));
  const pillowMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.90, metalness: 0.01 }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    root.add(m); return m;
  };
  for (const by of [0.42, 1.16, 1.90]) {
    // Fitted navy mattress + folded wool blanket + crisp off-white pillow
    add(new THREE.BoxGeometry(0.82, 0.09, 2.08), mattressMat, -2.18, by + 0.095, 6.2);
    add(new THREE.BoxGeometry(0.80, 0.045, 1.28), blanketMat, -2.18, by + 0.145, 6.56);
    add(new THREE.BoxGeometry(0.54, 0.09, 0.34), pillowMat, -2.18, by + 0.175, 5.42, -0.08);
  }
  // Side steel climb ladder mounted at foot of bunk stack
  for (const lx of [-1.72, -1.72]) {
    void lx;
  }
  for (const lz of [6.96, 7.24]) {
    add(new THREE.CylinderGeometry(0.018, 0.018, 1.95, 6), mats.chromeMat, -1.68, 1.05, lz);
  }
  for (let ry = 0.34; ry <= 1.88; ry += 0.31) {
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 6), mats.chromeMat, -1.68, ry, 7.10, Math.PI / 2);
  }
}
