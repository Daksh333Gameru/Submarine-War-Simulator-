import * as THREE from 'three';
import { getTacticalFabricMat } from '../materials/navalPbr.ts';

export type ArmPose = 'HOLD_STICK' | 'SWIM_OPEN' | 'GRIP_RUNG';

interface FingerChain { knuckle: THREE.Group; mid: THREE.Group; spread: number; }

export interface FpsArmRig {
  root: THREE.Group;
  elbowPivot: THREE.Group;
  side: -1 | 1;
  setPose: (preset: ArmPose, curlOverride?: number) => void;
  setCurl: (curl01: number) => void;
  setElbow: (pitchX: number, yawY: number, rollZ?: number) => void;
  dispose: () => void;
}

/** Contoured rounded-trapezoid beveled palm (wider across knuckles, narrower at wrist). */
function makePalmGeo(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.030, -0.042); s.quadraticCurveTo(0.0, -0.046, 0.030, -0.042);
  s.lineTo(0.039, 0.026); s.quadraticCurveTo(0.039, 0.038, 0.028, 0.039);
  s.lineTo(-0.028, 0.039); s.quadraticCurveTo(-0.039, 0.038, -0.039, 0.026); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 2 });
  g.rotateX(-Math.PI * 0.5); g.translate(0, -0.011, 0);
  return g;
}

/** Tapered forearm LatheGeometry ending cleanly at the elbow joint (0.23m length). */
function makeForearmGeo(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.026, 0.0),   // wrist
    new THREE.Vector2(0.032, 0.05),
    new THREE.Vector2(0.042, 0.12),  // muscle belly
    new THREE.Vector2(0.043, 0.175),
    new THREE.Vector2(0.038, 0.235), // elbow joint
  ];
  const g = new THREE.LatheGeometry(pts, 10);
  g.rotateX(Math.PI * 0.5); g.scale(1.14, 0.88, 1.0);
  return g;
}

/** Sculpted upper arm continuing downward/outward from the elbow pivot to lower shoulder socket. */
function makeUpperArmGeo(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.038, 0.0),   // elbow socket
    new THREE.Vector2(0.046, 0.08),
    new THREE.Vector2(0.050, 0.19),  // bicep/tricep
    new THREE.Vector2(0.048, 0.28),  // shoulder taper (below viewport)
  ];
  const g = new THREE.LatheGeometry(pts, 10);
  g.rotateX(Math.PI * 0.5); g.scale(1.08, 0.94, 1.0);
  return g;
}

/**
 * Articulated bent-elbow first-person arm & 5-finger gloved hand rig.
 * Origin (0,0,0) is palm grip center; -Z = fingers, +Z = forearm -> elbowPivot -> upper arm.
 */
export function createFpsArmRig(side: -1 | 1): FpsArmRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const sleeveMat = getTacticalFabricMat({ color: 0x334050, roughness: 0.86, metalness: 0.04 });
  const cuffMat = getTacticalFabricMat({ color: 0x202730, roughness: 0.78, metalness: 0.12 });
  const gloveMat = trk(new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.58, metalness: 0.14 }));
  const padMat = trk(new THREE.MeshStandardMaterial({ color: 0x4c545e, roughness: 0.50, metalness: 0.20 }));
  const watchBodyMat = trk(new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.34, metalness: 0.75 }));
  // Toned-down emissive cyan ticks so the dive watch reads crisp without blinding neon bloom
  const watchDialMat = trk(new THREE.MeshStandardMaterial({ color: 0x0b1c26, emissive: 0x22d3ee, emissiveIntensity: 0.42, roughness: 0.22 }));

  const root = new THREE.Group();
  root.name = side < 0 ? 'fps_arm_left' : 'fps_arm_right';

  // Palm + thumb muscle + dorsal knuckle pads
  const palm = new THREE.Mesh(trk(makePalmGeo()), gloveMat);
  const thenar = new THREE.Mesh(trk(new THREE.SphereGeometry(0.017, 7, 6)), gloveMat);
  thenar.scale.set(1.0, 0.72, 1.35); thenar.position.set(-side * 0.024, -0.008, 0.008);
  const knucklePad = new THREE.Mesh(trk(new THREE.BoxGeometry(0.068, 0.010, 0.018)), padMat);
  knucklePad.position.set(0, 0.014, -0.029);
  const backPad = new THREE.Mesh(trk(new THREE.BoxGeometry(0.048, 0.006, 0.024)), padMat);
  backPad.position.set(0, 0.014, 0.002);
  root.add(palm, thenar, knucklePad, backPad);

  // Neoprene wrist cuff + tapered 0.23m forearm
  const cuff = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.032, 0.036, 0.044, 10)), cuffMat);
  cuff.rotation.x = Math.PI * 0.5; cuff.scale.set(1.14, 1.0, 0.88); cuff.position.set(0, -0.001, 0.056);
  const strap = new THREE.Mesh(trk(new THREE.BoxGeometry(0.030, 0.007, 0.018)), padMat);
  strap.position.set(0, 0.029, 0.056);
  const forearm = new THREE.Mesh(trk(makeForearmGeo()), sleeveMat);
  forearm.position.set(0, -0.002, 0.072);
  root.add(cuff, strap, forearm);

  // True bent-elbow pivot + rounded elbow joint + sculpted upper arm dropping below viewport
  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(0, -0.004, 0.295);
  const elbowCap = new THREE.Mesh(trk(new THREE.SphereGeometry(0.040, 8, 7)), cuffMat);
  elbowCap.scale.set(1.06, 0.90, 1.0);
  const upperArm = new THREE.Mesh(trk(makeUpperArmGeo()), sleeveMat);
  elbowPivot.add(elbowCap, upperArm);
  // Default athletic bend angled downward and outward toward lower-side shoulder
  elbowPivot.rotation.set(0.88, side * 0.38, 0);
  root.add(elbowPivot);

  // Left-wrist tactical dive watch subtly angled toward the pilot
  if (side < 0) {
    const watch = new THREE.Group();
    watch.position.set(0.006, 0.028, 0.064); watch.rotation.z = -0.18;
    const bezel = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.018, 0.019, 0.007, 12)), watchBodyMat);
    const dial = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 12)), watchDialMat);
    const tickGeo = trk(new THREE.BoxGeometry(0.0025, 0.009, 0.005));
    const t12 = new THREE.Mesh(tickGeo, padMat); t12.position.set(0, 0.001, -0.009);
    const t3 = new THREE.Mesh(tickGeo, padMat); t3.rotation.y = Math.PI * 0.5; t3.position.set(0.009, 0.001, 0);
    watch.add(bezel, dial, t12, t3); root.add(watch);
  }

  // 4 articulated fingers (index, middle, ring, pinky)
  const specs = [
    { x: -side * 0.025, z: -0.037, l1: 0.028, l2: 0.022, r: 0.0078, spread: -side * 0.07 },
    { x: -side * 0.008, z: -0.039, l1: 0.032, l2: 0.025, r: 0.0080, spread: -side * 0.01 },
    { x: side * 0.010, z: -0.037, l1: 0.029, l2: 0.022, r: 0.0074, spread: side * 0.05 },
    { x: side * 0.026, z: -0.033, l1: 0.022, l2: 0.018, r: 0.0064, spread: side * 0.12 },
  ];
  const fingers: FingerChain[] = [];
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const knuckle = new THREE.Group(); knuckle.position.set(sp.x, 0.002, sp.z);
    const s1g = trk(new THREE.CapsuleGeometry(sp.r, sp.l1 * 0.55, 4, 6)); s1g.rotateX(Math.PI * 0.5);
    const s1 = new THREE.Mesh(s1g, gloveMat); s1.position.z = -sp.l1 * 0.5;
    const mid = new THREE.Group(); mid.position.set(0, 0, -sp.l1);
    const s2g = trk(new THREE.CapsuleGeometry(sp.r * 0.84, sp.l2 * 0.55, 4, 6)); s2g.rotateX(Math.PI * 0.5);
    const s2 = new THREE.Mesh(s2g, padMat); s2.position.z = -sp.l2 * 0.5;
    mid.add(s2); knuckle.add(s1, mid); root.add(knuckle);
    fingers.push({ knuckle, mid, spread: sp.spread });
  }

  // Opposable thumb
  const thumbBase = new THREE.Group(); thumbBase.position.set(-side * 0.036, -0.004, 0.004);
  const ts1g = trk(new THREE.CapsuleGeometry(0.0092, 0.018, 4, 6)); ts1g.rotateX(Math.PI * 0.5);
  const ts1 = new THREE.Mesh(ts1g, gloveMat); ts1.position.z = -0.016;
  const thumbTip = new THREE.Group(); thumbTip.position.set(0, 0, -0.028);
  const ts2g = trk(new THREE.CapsuleGeometry(0.0080, 0.015, 4, 6)); ts2g.rotateX(Math.PI * 0.5);
  const ts2 = new THREE.Mesh(ts2g, padMat); ts2.position.z = -0.013;
  thumbTip.add(ts2); thumbBase.add(ts1, thumbTip); root.add(thumbBase);

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });

  function applyCurl(curl: number, spreadMul: number, thumbRoll: number, thumbFlex: number): void {
    const c = THREE.MathUtils.clamp(curl, 0, 1);
    for (let i = 0; i < fingers.length; i++) {
      const f = fingers[i];
      f.knuckle.rotation.x = -(0.10 + c * 1.18);
      f.knuckle.rotation.y = f.spread * spreadMul;
      f.mid.rotation.x = -(0.14 + c * 1.38);
    }
    thumbBase.rotation.set(-(0.18 + thumbFlex * 0.72), -side * (0.48 - thumbFlex * 0.25), thumbRoll * side);
    thumbTip.rotation.x = -(0.12 + thumbFlex * 0.85);
  }

  function setPose(preset: ArmPose, curlOverride?: number): void {
    if (preset === 'HOLD_STICK') applyCurl(curlOverride ?? 0.86, 0.18, 0.35, 0.62);
    else if (preset === 'SWIM_OPEN') applyCurl(curlOverride ?? 0.14, 1.35, 0.08, 0.16);
    else applyCurl(curlOverride ?? 0.94, 0.12, 0.52, 0.88);
  }

  setPose('SWIM_OPEN');

  return {
    root, elbowPivot, side, setPose,
    setCurl: (curl01: number) => applyCurl(curl01, 1.0 - curl01 * 0.65, 0.22, curl01),
    setElbow: (pitchX: number, yawY: number, rollZ = 0) => { elbowPivot.rotation.set(pitchX, yawY, rollZ); },
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
