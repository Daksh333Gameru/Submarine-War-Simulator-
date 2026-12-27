import * as THREE from 'three';

export interface WarshipBridgeModel {
  root: THREE.Group;
  doorLeaf: THREE.Mesh;
  doorBeaconMat: THREE.MeshBasicMaterial;
  chairAccentMat: THREE.MeshBasicMaterial;
  guideGroup: THREE.Group;
  wheelGroup: THREE.Group;
  throttleL: THREE.Mesh;
  throttleR: THREE.Mesh;
  opticHidden: THREE.Object3D[];
  setRudder: (rudder: number) => void;
  setThrottleVisual: (level01: number) => void;
  dispose: () => void;
}

export interface BridgeLayoutSpec {
  deckY: number;
  zAft: number;
  zFwd: number;
  halfW: number;
  chairX: number;
  chairZ: number;
}

/**
 * Builds the detailed, grounded Captured Warship Bridge interior:
 * - Panoramic angled dark-steel window mullions with ultra-clear glass (opacity ~0.10)
 * - Center steel helm stand with spoked ship's wheel & twin throttle levers
 * - Magnetic compass binnacle, flanking angled CRT radar/weapons consoles & LEDs
 * - Overhead structural steel ribs and weathered naval deck plating (#2a323b/#394450)
 */
export function buildWarshipBridgeModel(spec: BridgeLayoutSpec, radarTex: THREE.CanvasTexture): WarshipBridgeModel {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  root.name = 'warship_bridge_interior';
  const { deckY, zAft, zFwd, halfW, chairX, chairZ } = spec;
  const roomD = zAft - zFwd, midZ = (zAft + zFwd) * 0.5, ceilY = 6.28;

  const steelMat = trk(new THREE.MeshStandardMaterial({ color: 0x394450, roughness: 0.62, metalness: 0.48 }));
  const darkMat = trk(new THREE.MeshStandardMaterial({ color: 0x1a222b, roughness: 0.54, metalness: 0.58 }));
  const floorMat = trk(new THREE.MeshStandardMaterial({ color: 0x2a323b, roughness: 0.78, metalness: 0.30 }));
  const trimMat = trk(new THREE.MeshStandardMaterial({ color: 0x4e5f72, roughness: 0.42, metalness: 0.62 }));
  const brassMat = trk(new THREE.MeshStandardMaterial({ color: 0xc89a46, roughness: 0.28, metalness: 0.88 }));
  const seatMat = trk(new THREE.MeshStandardMaterial({ color: 0x111924, roughness: 0.74, metalness: 0.16 }));
  const glassMat = trk(new THREE.MeshPhysicalMaterial({
    color: 0xaadff5, transparent: true, opacity: 0.10, roughness: 0.06, metalness: 0.12,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  const cyanMat = trk(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const greenMat = trk(new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
  const amberMat = trk(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const doorBeaconMat = trk(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  const chairAccentMat = trk(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  const radarMat = trk(new THREE.MeshBasicMaterial({ map: radarTex }));

  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, ry = 0, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(trk(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); parent.add(m); return m;
  };

  // 1. Weathered naval deck plating, non-skid strips, ceiling & structural steel ribs
  addBox(halfW * 2, 0.16, roomD + 0.2, 0, deckY - 0.08, midZ, floorMat);
  for (let rz = -7.8; rz <= -2.2; rz += 1.4) {
    addBox(halfW * 2 - 0.35, 0.02, 0.07, 0, deckY + 0.01, rz, darkMat);
    addBox(halfW * 2, 0.10, 0.12, 0, ceilY - 0.05, rz, darkMat);
  }
  addBox(halfW * 2 + 0.28, 0.18, roomD + 0.35, 0, ceilY + 0.09, midZ, steelMat);
  addBox(4.8, 1.05, 3.6, 0, ceilY + 0.68, -6.0, steelMat);
  addBox(0.10, 0.035, 4.8, -1.65, ceilY - 0.02, -5.2, cyanMat);
  addBox(0.10, 0.035, 4.8, 1.65, ceilY - 0.02, -5.2, cyanMat);

  // 2. Aft bulkhead + armored sliding blast door (x: [-0.95, 0.95])
  addBox(1.95, 2.8, 0.22, -1.925, deckY + 1.4, zAft, steelMat);
  addBox(1.95, 2.8, 0.22, 1.925, deckY + 1.4, zAft, steelMat);
  addBox(1.96, 0.52, 0.24, 0, deckY + 2.54, zAft, steelMat);
  addBox(0.14, 2.28, 0.30, -0.96, deckY + 1.14, zAft, darkMat);
  addBox(0.14, 2.28, 0.30, 0.96, deckY + 1.14, zAft, darkMat);
  addBox(2.08, 0.14, 0.30, 0, deckY + 2.28, zAft, darkMat);
  addBox(1.4, 0.07, 0.08, 0, deckY + 2.38, zAft + 0.16, doorBeaconMat);
  const doorLeaf = addBox(1.88, 2.24, 0.11, 0, deckY + 1.12, zAft + 0.02, trimMat);
  addBox(1.6, 0.12, 0.13, 0, -0.05, 0, amberMat, 0, 0, doorLeaf);

  // 3. Panoramic low bulwarks + clean transparent glass + thin dark-steel mullions
  addBox(halfW * 2, 0.86, 0.20, 0, deckY + 0.43, zFwd, steelMat);
  addBox(0.20, 0.86, roomD, -halfW, deckY + 0.43, midZ, steelMat);
  addBox(0.20, 0.86, roomD, halfW, deckY + 0.43, midZ, steelMat);
  addBox(halfW * 2, 0.08, 0.26, 0, deckY + 0.88, zFwd, trimMat);
  const frontGlass = addBox(halfW * 2 - 0.1, 1.94, 0.04, 0, deckY + 1.85, zFwd, glassMat);
  addBox(0.04, 1.94, roomD - 0.1, -halfW, deckY + 1.85, midZ, glassMat);
  addBox(0.04, 1.94, roomD - 0.1, halfW, deckY + 1.85, midZ, glassMat);
  const opticHidden: THREE.Object3D[] = [frontGlass];
  for (const mx of [-2.85, -1.55, 1.55, 2.85]) {
    opticHidden.push(addBox(0.085, 1.96, 0.10, mx, deckY + 1.85, zFwd, darkMat, 0.10));
  }
  for (const mz of [-6.3, -4.0]) {
    addBox(0.10, 1.96, 0.085, -halfW, deckY + 1.85, mz, darkMat);
    addBox(0.10, 1.96, 0.085, halfW, deckY + 1.85, mz, darkMat);
  }

  // 4. Center steel helm stand + rotating spoked ship's wheel + twin throttle levers + binnacle
  const helmPed = addBox(0.76, 0.80, 0.48, 0, deckY + 0.40, -7.25, darkMat);
  addBox(0.82, 0.07, 0.54, 0, deckY + 0.82, -7.25, trimMat);
  addBox(0.60, 0.04, 0.16, 0, deckY + 0.86, -7.36, cyanMat);
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, deckY + 0.96, -6.96); wheelGroup.rotation.x = -0.32;
  const rim = new THREE.Mesh(trk(new THREE.TorusGeometry(0.24, 0.022, 8, 20)), brassMat);
  wheelGroup.add(rim);
  const spokeGeo = trk(new THREE.CylinderGeometry(0.012, 0.012, 0.58, 6));
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(spokeGeo, trimMat); sp.rotation.z = (i * Math.PI) / 4; wheelGroup.add(sp);
  }
  root.add(wheelGroup);
  // Twin engine telegraph throttle levers
  const leverGeo = trk(new THREE.CylinderGeometry(0.012, 0.014, 0.24, 6));
  const knobGeo = trk(new THREE.SphereGeometry(0.026, 8, 6));
  const throttleL = new THREE.Mesh(leverGeo, trimMat); throttleL.position.set(0.24, deckY + 0.94, -7.12);
  throttleL.add(Object.assign(new THREE.Mesh(knobGeo, amberMat), { position: new THREE.Vector3(0, 0.13, 0) }));
  const throttleR = new THREE.Mesh(leverGeo, trimMat); throttleR.position.set(0.32, deckY + 0.94, -7.12);
  throttleR.add(Object.assign(new THREE.Mesh(knobGeo, amberMat), { position: new THREE.Vector3(0, 0.13, 0) }));
  root.add(throttleL, throttleR);
  // Compass binnacle on port edge of helm stand
  const binnacle = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.09, 0.10, 0.16, 12)), brassMat);
  binnacle.position.set(-0.24, deckY + 0.93, -7.28);
  const compassGlass = new THREE.Mesh(trk(new THREE.CircleGeometry(0.075, 12)), cyanMat);
  compassGlass.rotation.x = -Math.PI / 2; compassGlass.position.set(-0.24, deckY + 1.015, -7.28);
  root.add(binnacle, compassGlass);
  void helmPed;

  // 5. Flanking angled CRT radar & weapons consoles + indicator LEDs
  for (const side of [-1, 1]) {
    const cx = side * 2.08;
    addBox(1.24, 0.78, 0.62, cx, deckY + 0.39, -7.62, darkMat, 0, -side * 0.24);
    addBox(1.18, 0.56, 0.08, cx, deckY + 1.02, -7.82, trimMat, -0.26, -side * 0.24);
    const scr = new THREE.Mesh(trk(new THREE.PlaneGeometry(0.68, 0.44)), radarMat);
    scr.position.set(cx - side * 0.02, deckY + 1.03, -7.76); scr.rotation.set(-0.26, -side * 0.24, 0); root.add(scr);
    for (let i = 0; i < 4; i++) {
      addBox(0.04, 0.025, 0.025, cx - 0.28 + i * 0.18, deckY + 0.80, -7.36, i % 2 === 0 ? greenMat : amberMat);
    }
  }
  addBox(0.58, 0.86, 1.55, -2.48, deckY + 0.43, -4.25, darkMat);
  addBox(0.05, 0.34, 1.15, -2.18, deckY + 1.06, -4.25, amberMat);
  addBox(0.58, 0.86, 1.55, 2.48, deckY + 0.43, -4.25, darkMat);
  addBox(0.05, 0.34, 1.15, 2.18, deckY + 1.06, -4.25, greenMat);

  // 6. Captain's Command Chair
  const ch = new THREE.Group(); ch.position.set(chairX, deckY, chairZ);
  const ped = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.18, 0.28, 0.56, 10)), trimMat); ped.position.y = 0.28;
  const ring = new THREE.Mesh(trk(new THREE.TorusGeometry(0.46, 0.024, 6, 20)), chairAccentMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.03;
  ch.add(ped, ring);
  addBox(0.68, 0.14, 0.62, 0, 0.58, 0, seatMat, 0, 0, ch);
  addBox(0.66, 0.82, 0.14, 0, 1.02, 0.26, seatMat, 0.12, 0, ch);
  addBox(0.48, 0.05, 0.06, 0, 1.44, 0.30, chairAccentMat, 0, 0, ch);
  addBox(0.10, 0.24, 0.50, -0.37, 0.76, 0.02, darkMat, 0, 0, ch);
  addBox(0.10, 0.24, 0.50, 0.37, 0.76, 0.02, darkMat, 0, 0, ch);
  root.add(ch);

  // 7. Interior guide chevrons shown once blast door opens
  const guideGroup = new THREE.Group();
  const gMat = trk(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(trk(new THREE.RingGeometry(0.28, 0.38, 3)), gMat);
    m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.position.set(0, deckY + 0.04, -0.5 - i * 1.45);
    guideGroup.add(m);
  }
  guideGroup.visible = false; root.add(guideGroup);

  return {
    root, doorLeaf, doorBeaconMat, chairAccentMat, guideGroup, wheelGroup, throttleL, throttleR, opticHidden,
    setRudder: (rudder: number) => { wheelGroup.rotation.z = -rudder * 1.25; },
    setThrottleVisual: (level01: number) => {
      const a = THREE.MathUtils.clamp(level01, -0.5, 1.0) * 0.58;
      throttleL.rotation.x = -a; throttleR.rotation.x = -a;
    },
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}
