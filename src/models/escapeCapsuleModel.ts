import * as THREE from 'three';
import { getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';

export type CapsuleStatus = 'standby' | 'armed' | 'launch';

export interface EscapeCapsuleModel {
  root: THREE.Group;
  doorPivot: THREE.Group;
  statusLedMat: THREE.MeshStandardMaterial;
  thrustMat: THREE.MeshBasicMaterial;
  thrustPlume: THREE.Mesh;
  setDoorOpen: (open01: number) => void;
  setStatus: (status: CapsuleStatus) => void;
  dispose: () => void;
}

/**
 * Builds a sleek cylindrical-bullet naval Emergency Escape Capsule
 * using navalPbr weathered steel, safety-yellow bands, hinged curved
 * tinted glass door, interior seat/harness, and amber->green LED ring.
 */
export function createEscapeCapsuleModel(scale = 1): EscapeCapsuleModel {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'emergency_escape_capsule';
  root.scale.setScalar(scale);

  const hullMat = getHullSteelMat({ color: 0xc2cbd4, roughness: 0.38, metalness: 0.62 });
  const darkMat = getGunmetalMat({ color: 0x202a36, roughness: 0.54, metalness: 0.56 });
  const yellowMat = trk(new THREE.MeshStandardMaterial({
    color: 0xf0b429, roughness: 0.42, metalness: 0.22,
  }));
  const glassMat = trk(new THREE.MeshStandardMaterial({
    color: 0x3b6e82, roughness: 0.08, metalness: 0.22,
    transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide,
  }));
  const statusLedMat = trk(new THREE.MeshStandardMaterial({
    color: 0xffb347, emissive: 0xff9f1a, emissiveIntensity: 2.2, roughness: 0.18,
  }));
  const thrustMat = trk(new THREE.MeshBasicMaterial({
    color: 0x7be8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  const innerLightMat = trk(new THREE.MeshBasicMaterial({ color: 0x4b7f96 }));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(trk(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  // Back curved pressure shell (outer FrontSide + dark BackSide inner lining + thick edge jambs; zero navalPbr mutation)
  add(new THREE.CylinderGeometry(0.41, 0.42, 1.36, 20, 1, true, Math.PI * 0.42, Math.PI * 1.16), hullMat, 0, 1.06, 0);
  const innerMat = trk(new THREE.MeshStandardMaterial({ color: 0x16202a, roughness: 0.72, metalness: 0.35, side: THREE.BackSide }));
  add(new THREE.CylinderGeometry(0.39, 0.40, 1.34, 18, 1, true, Math.PI * 0.42, Math.PI * 1.16), innerMat, 0, 1.06, 0);
  add(new THREE.BoxGeometry(0.055, 1.36, 0.08), darkMat, -0.385, 1.06, 0.14);
  add(new THREE.BoxGeometry(0.055, 1.36, 0.08), darkMat, 0.385, 1.06, 0.14);

  // Rounded top & bottom pressure bulkheads
  add(new THREE.SphereGeometry(0.41, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hullMat, 0, 1.74, 0);
  add(new THREE.SphereGeometry(0.42, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), darkMat, 0, 0.38, 0);
  // Nose bumper cap
  add(new THREE.CylinderGeometry(0.18, 0.28, 0.14, 14), yellowMat, 0, 2.13, 0);

  // Safety-yellow identification collar bands
  add(new THREE.CylinderGeometry(0.422, 0.422, 0.14, 20), yellowMat, 0, 1.66, 0);
  add(new THREE.CylinderGeometry(0.432, 0.432, 0.14, 20), yellowMat, 0, 0.46, 0);

  // Rear launch thruster ring & exhaust plume (bottom of vertical pod)
  add(new THREE.CylinderGeometry(0.24, 0.32, 0.18, 16), darkMat, 0, 0.08, 0);
  add(new THREE.TorusGeometry(0.28, 0.032, 8, 18), yellowMat, 0, 0.14, 0, Math.PI / 2);
  const thrustPlume = add(new THREE.ConeGeometry(0.26, 2.4, 12), thrustMat, 0, -1.2, 0, Math.PI);
  thrustPlume.visible = false;

  // Interior bucket seat & safety harness silhouette
  add(new THREE.BoxGeometry(0.42, 0.12, 0.36), darkMat, 0, 0.72, -0.06);
  add(new THREE.BoxGeometry(0.40, 0.68, 0.12), darkMat, 0, 1.12, -0.22);
  add(new THREE.BoxGeometry(0.06, 0.52, 0.05), yellowMat, -0.10, 1.14, -0.14);
  add(new THREE.BoxGeometry(0.06, 0.52, 0.05), yellowMat, 0.10, 1.14, -0.14);
  add(new THREE.BoxGeometry(0.26, 0.08, 0.04), innerLightMat, 0, 1.56, -0.28);

  // Side grab rails
  for (const sx of [-0.43, 0.43]) {
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.84, 8), yellowMat, sx, 1.06, 0.12);
  }

  // Launch status LED bezel above the hatch
  add(new THREE.BoxGeometry(0.24, 0.08, 0.08), darkMat, 0, 1.79, 0.36);
  add(new THREE.BoxGeometry(0.16, 0.042, 0.035), statusLedMat, 0, 1.79, 0.40);

  // Articulated hinged curved tinted glass hatch door
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.36, 1.06, 0.21);
  const doorGlass = add(
    new THREE.CylinderGeometry(0.412, 0.418, 1.24, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
    glassMat, 0.36, 0, -0.21, 0, 0, 0, doorPivot
  );
  doorGlass.renderOrder = 2;
  // Door steel frame bars
  add(new THREE.BoxGeometry(0.04, 1.26, 0.05), darkMat, 0.01, 0, 0.01, 0, 0, 0, doorPivot);
  add(new THREE.BoxGeometry(0.04, 1.26, 0.05), darkMat, 0.71, 0, 0.01, 0, 0, 0, doorPivot);
  add(new THREE.BoxGeometry(0.72, 0.06, 0.05), yellowMat, 0.36, 0.61, 0.19, 0, 0, 0, doorPivot);
  add(new THREE.BoxGeometry(0.72, 0.06, 0.05), yellowMat, 0.36, -0.61, 0.19, 0, 0, 0, doorPivot);
  root.add(doorPivot);

  const setDoorOpen = (open01: number) => {
    const u = Math.max(0, Math.min(1, open01));
    doorPivot.rotation.y = -u * 1.92;
  };

  const setStatus = (status: CapsuleStatus) => {
    if (status === 'standby') {
      statusLedMat.color.setHex(0xffb347);
      statusLedMat.emissive.setHex(0xff9f1a);
      statusLedMat.emissiveIntensity = 2.0;
      thrustMat.opacity = 0;
      thrustPlume.visible = false;
    } else if (status === 'armed') {
      statusLedMat.color.setHex(0x4ade80);
      statusLedMat.emissive.setHex(0x22c55e);
      statusLedMat.emissiveIntensity = 2.8;
      thrustMat.opacity = 0;
      thrustPlume.visible = false;
    } else {
      statusLedMat.color.setHex(0x7be8ff);
      statusLedMat.emissive.setHex(0x38bdf8);
      statusLedMat.emissiveIntensity = 3.2;
      thrustMat.opacity = 0.85;
      thrustPlume.visible = true;
    }
  };

  return {
    root,
    doorPivot,
    statusLedMat,
    thrustMat,
    thrustPlume,
    setDoorOpen,
    setStatus,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
