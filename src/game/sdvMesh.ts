import * as THREE from 'three';
import { createFirstPersonArmsRig } from './playerViewmodel.ts';

export interface SdvRig {
  root: THREE.Group;
  propL: THREE.Mesh;
  propR: THREE.Mesh;
  anchors: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  dispose: () => void;
}

export interface WhiteFlagRig {
  root: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

export interface HandlebarRig {
  root: THREE.Group;
  updateDial: (headingRad: number, distMeters: number, o2Pct: number) => void;
  setSteerTilt: (steerX: number, steerY: number) => void;
  dispose: () => void;
}

/** Lightweight low-poly 3-rider underwater SDV hull (shared by Surrender cutscene & warmup). */
export function createSdvMesh(): SdvRig {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const hullMat = track(new THREE.MeshStandardMaterial({ color: 0xd98a1c, roughness: 0.42, metalness: 0.28 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x16222e, roughness: 0.65, metalness: 0.55 }));
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4d5e, roughness: 0.5, metalness: 0.6 }));
  const lensMat = track(new THREE.MeshBasicMaterial({ color: 0xd8fbff }));

  const root = new THREE.Group();
  const body = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.62, 2.7, 6, 12)), hullMat);
  body.rotation.x = Math.PI / 2;
  body.scale.set(1.08, 1.0, 0.78);
  const deck = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.22, 2.55)), darkMat);
  deck.position.set(0, 0.36, 0.05);
  const shroud = new THREE.Mesh(track(new THREE.CylinderGeometry(0.54, 0.62, 0.55, 12)), darkMat);
  shroud.rotation.x = Math.PI / 2; shroud.position.set(0, 0.05, -1.78);
  const lamp = new THREE.Mesh(track(new THREE.CircleGeometry(0.22, 10)), lensMat);
  lamp.position.set(0, 0.12, -2.07); lamp.rotation.y = Math.PI;
  const barPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.055, 0.52, 8)), trimMat);
  barPost.position.set(0, 0.62, -1.12);
  const barCross = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.78, 8)), trimMat);
  barCross.rotation.z = Math.PI / 2; barCross.position.set(0, 0.85, -1.12);

  const finGeo = track(new THREE.BoxGeometry(1.9, 0.08, 0.42));
  const fin = new THREE.Mesh(finGeo, darkMat); fin.position.set(0, 0.0, 0.85);
  const propGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 6));
  propGeo.rotateX(Math.PI / 2);
  const propL = new THREE.Mesh(propGeo, trimMat); propL.position.set(-0.42, 0.0, 1.92);
  const propR = new THREE.Mesh(propGeo, trimMat); propR.position.set(0.42, 0.0, 1.92);

  root.add(body, deck, shroud, lamp, barPost, barCross, fin, propL, propR);

  // Exact rider standing/crouching deck anchors (local y = 0.47 sits flush on SDV deck top)
  const anchors: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(-0.36, 0.47, -0.58), // Port forward — surrender pose
    new THREE.Vector3(0.0, 0.47, 0.06),    // Center — white-flag bearer
    new THREE.Vector3(0.36, 0.47, 0.74),   // Starboard aft — surrender pose
  ];

  return {
    root,
    propL,
    propR,
    anchors,
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

/** Slim pole + matte-white rippling cloth flag animated smoothly via sine vertex displacement. */
export function createWhiteFlagMesh(): WhiteFlagRig {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xc2cdd8, roughness: 0.38, metalness: 0.65 }));
  const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.026, 2.05, 8)), poleMat);
  pole.position.y = 0.92;
  const finial = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 8, 8)), poleMat);
  finial.position.y = 1.95;

  const clothGeo = track(new THREE.PlaneGeometry(1.05, 0.64, 10, 5));
  clothGeo.translate(0.525, 0, 0);
  const baseZ = new Float32Array(clothGeo.attributes.position.count);
  const baseY = new Float32Array(clothGeo.attributes.position.count);
  const posAttr = clothGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    baseZ[i] = posAttr.getZ(i);
    baseY[i] = posAttr.getY(i);
  }
  const clothMat = track(new THREE.MeshStandardMaterial({
    color: 0xf4f7fa, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide,
  }));
  const cloth = new THREE.Mesh(clothGeo, clothMat);
  cloth.position.set(0.015, 1.56, 0);
  root.add(pole, finial, cloth);

  function update(time: number) {
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const t = x / 1.05;
      const wave = Math.sin(t * 7.2 - time * 8.4) * 0.13 * t + Math.sin(t * 3.1 - time * 4.2) * 0.04 * t;
      posAttr.setZ(i, baseZ[i] + wave);
      posAttr.setY(i, baseY[i] + Math.cos(t * 5.0 - time * 6.0) * 0.025 * t);
    }
    posAttr.needsUpdate = true;
    clothGeo.computeVertexNormals();
  }

  return {
    root,
    update,
    dispose() { for (const d of disposables) d.dispose(); },
  };
}

/** First-person SDV handlebar viewmodel with tiny mounted compass/range CanvasTexture dial & nose lamp. */
export function createHandlebarRig(): HandlebarRig {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const root = new THREE.Group();
  const metalMat = track(new THREE.MeshStandardMaterial({ color: 0x20303e, roughness: 0.45, metalness: 0.65 }));
  const gripMat = track(new THREE.MeshStandardMaterial({ color: 0x0f161e, roughness: 0.88, metalness: 0.08 }));
  const hoodMat = track(new THREE.MeshStandardMaterial({ color: 0xc97b18, roughness: 0.48, metalness: 0.25 }));

  const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.18, 0.34)), hoodMat);
  hood.position.set(0, -0.285, -0.66);
  const cross = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8)), metalMat);
  cross.rotation.z = Math.PI / 2; cross.position.set(0, -0.205, -0.50);
  const gripGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 0.18, 8));
  gripGeo.rotateZ(Math.PI / 2);
  const gripL = new THREE.Mesh(gripGeo, gripMat); gripL.position.set(-0.32, -0.205, -0.47);
  const gripR = new THREE.Mesh(gripGeo, gripMat); gripR.position.set(0.32, -0.205, -0.47);
  const stemL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6)), metalMat);
  stemL.position.set(-0.14, -0.255, -0.58); stemL.rotation.x = 0.85;
  const stemR = stemL.clone(); stemR.position.x = 0.14;

  const lensMat = track(new THREE.MeshBasicMaterial({ color: 0xdffbff }));
  const noseLamp = new THREE.Mesh(track(new THREE.CircleGeometry(0.052, 12)), lensMat);
  noseLamp.position.set(0, -0.275, -0.832); noseLamp.rotation.y = Math.PI;
  const lampRing = new THREE.Mesh(track(new THREE.RingGeometry(0.052, 0.068, 12)), metalMat);
  lampRing.position.copy(noseLamp.position); lampRing.rotation.copy(noseLamp.rotation);

  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const dialTex = track(new THREE.CanvasTexture(canvas));
  dialTex.colorSpace = THREE.SRGBColorSpace;
  const dialMat = track(new THREE.MeshBasicMaterial({ map: dialTex }));
  // Raised cleanly ABOVE the black handlebar rod so distance readout ("70m") is never clipped
  const dialStem = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.09, 0.022)), metalMat);
  dialStem.position.set(0, -0.16, -0.51);
  const dial = new THREE.Mesh(track(new THREE.CircleGeometry(0.078, 16)), dialMat);
  dial.position.set(0, -0.102, -0.505); dial.rotation.x = -0.34;
  const bezel = new THREE.Mesh(track(new THREE.RingGeometry(0.076, 0.092, 16)), metalMat);
  bezel.position.copy(dial.position); bezel.rotation.copy(dial.rotation);

  const arms = createFirstPersonArmsRig('sdv');
  const coneMat = track(new THREE.MeshBasicMaterial({
    color: 0x9cf4ff, transparent: true, opacity: 0.10, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  const cone = new THREE.Mesh(track(new THREE.ConeGeometry(2.6, 12.0, 12, 1, true)), coneMat);
  cone.rotation.x = -Math.PI / 2; cone.position.set(0, -0.325, -6.7);

  root.add(hood, cross, gripL, gripR, stemL, stemR, noseLamp, lampRing, dialStem, dial, bezel, arms.root, cone);

  let lastDraw = -9;
  function updateDial(headingRad: number, distMeters: number, o2Pct: number) {
    lastDraw += 1;
    if (lastDraw % 4 !== 0) return;
    ctx.fillStyle = '#041621'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(64, 64); ctx.rotate(headingRad);
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(10, 0); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = o2Pct < 28 ? '#f87171' : '#a5f3fc';
    ctx.font = 'bold 26px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(distMeters)}m`, 64, 98);
    dialTex.needsUpdate = true;
  }

  return {
    root,
    updateDial,
    setSteerTilt: (sx: number, sy: number) => { root.rotation.z = -sx * 0.08; arms.setSteerTilt(sx, sy); },
    dispose() { arms.dispose(); for (const d of disposables) d.dispose(); },
  };
}
