import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';
import { getDeckMetalMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';

export const LADDER_SPEC = {
  hatchX: 0,
  hatchY: 3.42,
  hatchZ: 6.2,
  rungLocalZ: -0.52,
  rungWorldZ: 6.2 - 0.52, // 5.68 in submarine root space
  rungYs: [3.78, 3.48, 3.18, 2.88, 2.58, 2.28],
  rungHalfWidth: 0.22,
};

/**
 * Builds cutscene boarding props attached cleanly to the live 3D ocean & submarine:
 * 1) Hinged armored aft boarding hatch + glowing amber ladder shaft + brass handwheel
 * 2) Curved naval RHIB boarding tender floating on real ocean waves + steel gangplank
 */
export function createBoardingProps(scene, subRoot, quality) {
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const detailed = quality !== 'low';
  const shadowize = (m) => { if (detailed) { m.castShadow = true; m.receiveShadow = true; } return m; };

  const darkSteel = getHullSteelMat({ color: 0x3b4958, roughness: 0.54, metalness: 0.62 });
  const brightSteel = getGunmetalMat({ color: 0x9fb3c4, roughness: 0.26, metalness: 0.88 });
  const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xdca84a, roughness: 0.24, metalness: 0.88 }));
  const rubberMat = getDeckMetalMat({ color: 0x222932, roughness: 0.86, metalness: 0.08 });
  const trimMat = track(new THREE.MeshStandardMaterial({ color: 0xd9682a, roughness: 0.52, metalness: 0.14 }));
  const shaftMat = track(new THREE.MeshBasicMaterial({ color: 0x160e07 }));
  const warmGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xffb85c }));

  // 1. Armored Open Boarding Hatch Assembly mounted over submarine aft deck hatch (0, 3.42, 6.2)
  const hatchGroup = new THREE.Group();
  hatchGroup.position.set(0, 3.42, 6.2);
  subRoot.add(hatchGroup);

  const coaming = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.68, 0.74, 0.46, 22, 1, true)), darkSteel));
  coaming.position.y = 0.23;
  const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.69, 0.055, 8, 24)), brightSteel);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.46;
  const shaftHole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 0.36, 18)), shaftMat);
  shaftHole.position.y = 0.22;
  const glowRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.032, 6, 20)), warmGlowMat);
  glowRing.rotation.x = Math.PI / 2; glowRing.position.y = 0.14;
  hatchGroup.add(coaming, rim, shaftHole, glowRing);

  // Vertical steel ladder rungs descending into the submarine interior (matches LADDER_SPEC exactly)
  for (let i = 0; i < LADDER_SPEC.rungYs.length; i++) {
    const rung = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.018, LADDER_SPEC.rungHalfWidth * 2, 8)), brightSteel);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, LADDER_SPEC.rungYs[i] - LADDER_SPEC.hatchY, LADDER_SPEC.rungLocalZ);
    hatchGroup.add(rung);
  }

  // Warm cabin spill light illuminating crew faces as they descend into the hatch
  const hatchLight = new THREE.PointLight(0xffb454, detailed ? 4.8 : 2.6, 8.5, 1.8);
  hatchLight.position.set(0, 0.62, 0);
  hatchGroup.add(hatchLight);

  // Hinged Steel Hatch Lid + Spinning Brass Locking Handwheel
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.46, -0.68); // Hinged on forward edge (opens toward sail!)
  hatchGroup.add(lidPivot);
  const lidDisc = shadowize(new THREE.Mesh(track(new THREE.CylinderGeometry(0.70, 0.72, 0.10, 22)), darkSteel));
  lidDisc.position.set(0, 0.05, 0.68);
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 0.17, 0.68);
  const wheelRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.026, 8, 18)), brassMat);
  wheelRing.rotation.x = Math.PI / 2;
  const wheelHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10)), brassMat);
  wheelGroup.add(wheelRing, wheelHub);
  for (let s = 0; s < 4; s++) {
    const sp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 6)), brassMat);
    sp.rotation.z = Math.PI / 2; sp.rotation.y = (s / 4) * Math.PI;
    wheelGroup.add(sp);
  }
  lidPivot.add(lidDisc, wheelGroup);

  // Slatted Steel Boarding Gangplank linking RHIB to submarine deck
  const plank = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.07, 0.92)), darkSteel));
  plank.position.set(2.45, 2.72, 9.6);
  plank.rotation.z = -0.34;
  const railGeo = track(new THREE.CylinderGeometry(0.02, 0.02, 3.4, 6));
  const rail1 = new THREE.Mesh(railGeo, brightSteel); rail1.rotation.z = Math.PI / 2; rail1.position.set(0, 0.55, -0.44);
  const rail2 = rail1.clone(); rail2.position.z = 0.44;
  plank.add(rail1, rail2);
  subRoot.add(plank);

  // 2. Curved Tactical Naval RHIB Boarding Boat floating on real ocean waves
  const rhib = new THREE.Group();
  scene.add(rhib);
  const hs = new THREE.Shape();
  hs.moveTo(-1.12, -2.55); hs.quadraticCurveTo(-1.26, 0.65, -0.72, 2.45);
  hs.quadraticCurveTo(0, 3.35, 0.72, 2.45); hs.quadraticCurveTo(1.26, 0.65, 1.12, -2.55); hs.closePath();
  const hullGeo = track(new THREE.ExtrudeGeometry(hs, {
    depth: 0.58, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2,
  }));
  hullGeo.rotateX(Math.PI / 2);
  const hull = shadowize(new THREE.Mesh(hullGeo, darkSteel));
  hull.position.y = 0.58;
  const tubeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.14, 0.50, 2.55), new THREE.Vector3(-1.24, 0.50, 0.0),
    new THREE.Vector3(-0.96, 0.56, -2.25), new THREE.Vector3(0, 0.66, -3.32),
    new THREE.Vector3(0.96, 0.56, -2.25), new THREE.Vector3(1.24, 0.50, 0.0),
    new THREE.Vector3(1.14, 0.50, 2.55),
  ]);
  const sponson = shadowize(new THREE.Mesh(track(new THREE.TubeGeometry(tubeCurve, 28, 0.36, 10, false)), rubberMat));
  const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(2.35, 0.14, 0.9)), trimMat);
  stripe.position.set(0, 0.66, -1.65);
  const consoleBox = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 1.05, 0.72)), darkSteel));
  consoleBox.position.set(0, 0.94, -0.5);
  const outboard = shadowize(new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.95, 0.52)), rubberMat));
  outboard.position.set(0, 0.56, 2.88);
  rhib.add(hull, sponson, stripe, consoleBox, outboard);

  const _worldPos = new THREE.Vector3();

  function setHatchState(openAngleRad, wheelAngleRad, glowIntensity) {
    lidPivot.rotation.x = -openAngleRad;
    wheelGroup.rotation.y = wheelAngleRad;
    hatchLight.intensity = glowIntensity * (detailed ? 4.8 : 2.6);
    glowRing.visible = glowIntensity > 0.05;
  }

  function updateRhib(time, subState, peelProgress, stepBounce = 0, onSplash = null) {
    const sinH = Math.sin(subState.heading), cosH = Math.cos(subState.heading);
    const sideX = cosH, sideZ = -sinH, fwdX = -sinH, fwdZ = -cosH;
    // Peel smoothly outward to starboard once all 4 crew are safely aboard
    const sideOffset = 5.45 + peelProgress * peelProgress * 16.0;
    const aftOffset = 9.8 + peelProgress * 6.5;
    _worldPos.set(
      subState.position.x + sideX * sideOffset - fwdX * aftOffset,
      0,
      subState.position.z + sideZ * sideOffset - fwdZ * aftOffset
    );
    const waveY = getWaveHeight(_worldPos.x, _worldPos.z, time);
    rhib.position.set(_worldPos.x, waveY - 0.16 - stepBounce * 0.18, _worldPos.z);
    rhib.rotation.order = 'YXZ';
    rhib.rotation.set(
      Math.sin(time * 1.45 + 0.6) * 0.055 + peelProgress * 0.08,
      subState.heading - peelProgress * 0.58,
      Math.cos(time * 1.7 + 1.1) * 0.075 - stepBounce * 0.09
    );
    plank.visible = peelProgress < 0.08;
    if (onSplash && Math.random() < (peelProgress > 0.05 ? 0.35 : 0.14)) {
      onSplash(_worldPos.x, _worldPos.z, 3.8, peelProgress > 0.05 ? 0.38 : 0.18);
    }
  }

  function dispose() {
    subRoot.remove(hatchGroup, plank);
    scene.remove(rhib);
    for (const d of disposables) d.dispose();
  }

  function setVisible(vis) {
    const on = Boolean(vis);
    hatchGroup.visible = on;
    plank.visible = on;
    rhib.visible = on;
  }

  return { hatchGroup, plank, rhib, setHatchState, updateRhib, setVisible, dispose };
}
