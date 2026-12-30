import * as THREE from 'three';
import { getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import { createFpsArmRig } from '../models/fpsArmRig.ts';

export interface EscapePodCockpitRig {
  root: THREE.Group;
  setControls: (steerX: number, steerY: number, boosting: boolean) => void;
  updateDial: (bearingRad: number, distMeters: number, o2Pct: number, elapsed: number) => void;
  dispose: () => void;
}

/**
 * First-person pressurized Escape Capsule (POD 01-04) interior canopy cockpit.
 * Clean cohesive curved steel arch, unobstructed light-tinted canopy glass,
 * coupled fpsArmRig right hand gripping the tilting thruster stick, braced left
 * arm with dive watch on console bar, glowing status LED, and minimal bearing dial.
 */
export function createEscapePodCockpit(): EscapePodCockpitRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'escape_pod_cockpit';

  const steelMat = getHullSteelMat({ color: 0x3b4856, roughness: 0.44, metalness: 0.68 });
  const darkMat = getGunmetalMat({ color: 0x161f28, roughness: 0.62, metalness: 0.54 });
  const yellowMat = trk(new THREE.MeshStandardMaterial({
    color: 0xf0b429, roughness: 0.42, metalness: 0.24,
  }));
  const glassMat = trk(new THREE.MeshBasicMaterial({
    color: 0x5ba3be, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide,
  }));
  const ledMat = trk(new THREE.MeshStandardMaterial({
    color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 2.2, roughness: 0.2,
  }));
  const beamMat = trk(new THREE.MeshBasicMaterial({
    color: 0x8be9ff, transparent: true, opacity: 0.065, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0,
    rx = 0, ry = 0, rz = 0,
    parent: THREE.Object3D = root,
  ) => {
    const m = new THREE.Mesh(trk(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };

  // Subtle curved inner canopy glass dome (light tint, never blocks visibility)
  const canopy = add(
    new THREE.SphereGeometry(0.92, 20, 12, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.18, Math.PI * 0.62),
    glassMat, 0, 0, 0.22, 0, Math.PI, 0,
  );
  canopy.renderOrder = 3;

  // Single cohesive curved perimeter canopy arch sealing smoothly into lower console
  const archGeo = trk(new THREE.TorusGeometry(0.415, 0.017, 8, 32, Math.PI * 1.12));
  const topArch = new THREE.Mesh(archGeo, steelMat);
  topArch.position.set(0, -0.135, -0.56);
  topArch.rotation.z = -Math.PI * 0.06;
  topArch.frustumCulled = false;
  root.add(topArch);

  const trimArch = add(
    new THREE.TorusGeometry(0.398, 0.006, 6, 28, Math.PI * 1.06),
    yellowMat, 0, -0.135, -0.548, 0, 0, -Math.PI * 0.03,
  );
  trimArch.name = 'canopy_yellow_trim';

  // Compact lower console coaming lip & grab bar
  add(new THREE.BoxGeometry(0.84, 0.072, 0.20), darkMat, 0, -0.242, -0.51, 0.16, 0, 0);
  add(new THREE.BoxGeometry(0.68, 0.012, 0.026), yellowMat, 0, -0.204, -0.43, 0.16, 0, 0);
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.20, 8), steelMat, -0.20, -0.188, -0.41, 0, 0, Math.PI * 0.5);

  // Bottom minimal bearing & distance CanvasTexture indicator (inside viewport)
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const dialTex = trk(new THREE.CanvasTexture(canvas));
  dialTex.colorSpace = THREE.SRGBColorSpace;
  const dialMat = trk(new THREE.MeshBasicMaterial({ map: dialTex }));
  add(new THREE.PlaneGeometry(0.118, 0.070), dialMat, 0.015, -0.192, -0.475, -0.26, 0, 0);
  add(new THREE.BoxGeometry(0.132, 0.082, 0.012), steelMat, 0.015, -0.193, -0.483, -0.26, 0, 0);

  // Glowing canopy status LED beside dial
  add(new THREE.BoxGeometry(0.044, 0.022, 0.018), steelMat, 0.122, -0.192, -0.476, -0.26, 0, 0);
  add(new THREE.BoxGeometry(0.028, 0.010, 0.012), ledMat, 0.122, -0.192, -0.466, -0.26, 0, 0);

  // Compact bottom thruster stick + COUPLED right fpsArmRig hand (zero ghost stick)
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0.145, -0.228, -0.37);
  add(new THREE.CylinderGeometry(0.024, 0.030, 0.020, 10), steelMat, 0, 0.01, 0, 0, 0, 0, stickPivot);
  add(new THREE.CylinderGeometry(0.010, 0.013, 0.095, 8), darkMat, 0, 0.060, 0, 0, 0, 0, stickPivot);
  add(new THREE.BoxGeometry(0.030, 0.042, 0.026), darkMat, 0, 0.112, -0.004, 0.10, 0, 0, stickPivot);
  add(new THREE.BoxGeometry(0.025, 0.012, 0.022), yellowMat, 0, 0.134, -0.008, 0.10, 0, 0, stickPivot);

  const armR = createFpsArmRig(1);
  armR.setPose('HOLD_STICK');
  // Palm anchored cleanly onto stick grip; bent forearm slopes downward/outward to bottom-right
  armR.root.position.set(0.018, 0.112, 0.014);
  armR.root.rotation.set(0.32, 0.48, 1.08);
  armR.setElbow(0.92, 0.48, 0);
  stickPivot.add(armR.root);
  root.add(stickPivot);

  // Braced left fpsArmRig arm (watch subtly angled toward pilot) gripping lower console bar
  const armL = createFpsArmRig(-1);
  armL.setPose('HOLD_STICK', 0.80);
  armL.root.position.set(-0.185, -0.176, -0.395);
  armL.root.rotation.set(0.34, -0.44, -0.24);
  armL.setElbow(0.92, -0.46, 0);
  root.add(armL.root);

  // Subtle forward searchlight cone matching underwater capsule aesthetic
  const beam = add(new THREE.ConeGeometry(2.6, 12.5, 12, 1, true), beamMat, 0, -0.36, -6.9, -Math.PI * 0.5, 0, 0);
  beam.renderOrder = 1;

  let drawTick = -1;
  let smoothX = 0;
  let smoothY = 0;

  function setControls(steerX: number, steerY: number, boosting: boolean): void {
    smoothX += (steerX - smoothX) * 0.18;
    smoothY += (steerY - smoothY) * 0.18;
    // Moving stickPivot tilts the stick and naturally flexes the coupled right wrist & elbow
    stickPivot.rotation.z = -smoothX * 0.34;
    stickPivot.rotation.x = -smoothY * 0.26 - (boosting ? 0.18 : 0);
    armR.root.rotation.set(0.32 - smoothY * 0.12, 0.48 + smoothX * 0.10, 1.08 + smoothX * 0.16);
    armR.setElbow(0.92 + smoothY * 0.14, 0.48 - smoothX * 0.12, 0);
    // Subtle braced sway on off-hand left arm resting on lower console bar
    armL.root.position.set(-0.185 - smoothX * 0.006, -0.176 - smoothY * 0.006 + (boosting ? 0.005 : 0), -0.395 + (boosting ? -0.010 : 0));
    armL.root.rotation.z = -0.24 - smoothX * 0.05;
    root.rotation.z = -smoothX * 0.032;
    root.position.y = -smoothY * 0.009;
    beamMat.opacity = boosting ? 0.11 : 0.065;
  }

  function updateDial(bearingRad: number, distMeters: number, o2Pct: number, elapsed: number): void {
    const lowO2 = o2Pct < 28;
    if (lowO2) {
      ledMat.color.setHex(0xf87171);
      ledMat.emissive.setHex(0xef4444);
      ledMat.emissiveIntensity = 1.6 + Math.abs(Math.sin(elapsed * 8.0)) * 2.0;
    } else {
      ledMat.color.setHex(0x4ade80);
      ledMat.emissive.setHex(0x22c55e);
      ledMat.emissiveIntensity = 2.0 + Math.sin(elapsed * 3.0) * 0.35;
    }

    drawTick = (drawTick + 1) % 4;
    if (drawTick !== 0) return;

    ctx.fillStyle = '#04151f';
    ctx.fillRect(0, 0, 160, 96);
    ctx.strokeStyle = lowO2 ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 152, 88);

    ctx.save();
    ctx.translate(42, 48);
    ctx.strokeStyle = 'rgba(56,189,248,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(bearingRad);
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(8, 6);
    ctx.lineTo(0, 1);
    ctx.lineTo(-8, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('POD 01', 80, 32);

    ctx.fillStyle = lowO2 ? '#fca5a5' : '#e0f2fe';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(`${Math.round(distMeters)}m`, 80, 68);

    dialTex.needsUpdate = true;
  }

  return {
    root,
    setControls,
    updateDial,
    dispose() {
      armR.dispose();
      armL.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
