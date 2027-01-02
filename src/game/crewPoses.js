import * as THREE from 'three';
import { isCrewKia } from './crewCasualties.ts';

export const CREW_DIFF_CFG = {
  easy: { reloadSec: 5, sonarRange: 640, helmTurnScale: 1.45, helmDepthScale: 1.45, helmRudderMax: 0.92, clutter: false },
  normal: { reloadSec: 10, sonarRange: 490, helmTurnScale: 1.0, helmDepthScale: 1.0, helmRudderMax: 0.72, clutter: false },
  hard: { reloadSec: 16, sonarRange: 340, helmTurnScale: 0.68, helmDepthScale: 0.72, helmRudderMax: 0.52, clutter: true },
};

export const STATIONS = {
  helmSeated: { x: 1.88, y: 0, z: -3.95, yaw: Math.PI },
  helmAside: { x: 2.28, y: 0, z: -3.52, yaw: Math.PI * 0.85 },
  sonar: { x: -1.62, y: 0, z: -4.08, yaw: Math.PI },
  torpedo: { x: -0.55, y: 0, z: -14.15, yaw: Math.PI },
};

/** Attaches a lightweight headset + mic boom onto the Sonar Operator head pivot. */
export function addSonarHeadset(headGroup) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x161c24, roughness: 0.45, metalness: 0.55 });
  const bandGeo = new THREE.TorusGeometry(0.102, 0.011, 8, 18, Math.PI);
  const cupGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.022, 12); cupGeo.rotateZ(Math.PI / 2);
  const micGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.095, 6); micGeo.rotateX(Math.PI / 2);
  const band = new THREE.Mesh(bandGeo, mat); band.position.set(0, 0.145, 0.002);
  const cupL = new THREE.Mesh(cupGeo, mat); cupL.position.set(-0.094, 0.118, 0.002);
  const cupR = new THREE.Mesh(cupGeo, mat); cupR.position.set(0.094, 0.118, 0.002);
  const mic = new THREE.Mesh(micGeo, mat); mic.position.set(-0.048, 0.088, 0.068); mic.rotation.y = 0.48;
  headGroup.add(band, cupL, cupR, mic);
  return [mat, bandGeo, cupGeo, micGeo];
}

/** Updates natural working idle animations (plus dynamic raid rescue/downed poses) for living crewmates. */
export function animateCrewActors(actors, dt, elapsed, station, subState, poseOverrides = null) {
  const [helm, sonar, torp] = actors;
  if (!helm) return;

  const applyOverride = (actor, ov, idx) => {
    const r = actor.rig, j = r.joints;
    r.root.position.set(ov.x, 0, ov.z); r.root.rotation.y = ov.yaw;
    if (ov.pose === 'downed') {
      const sw = Math.sin(elapsed * 2.8 + idx) * 0.04;
      j.hips.position.y = 0.28 + sw * 0.2; j.spine.rotation.set(0.72, sw, 0.14); j.head.rotation.set(0.26, sw * 1.4, -0.1);
      j.leftLeg.hip.rotation.x = -1.25; j.leftLeg.knee.rotation.x = 1.6; j.rightLeg.hip.rotation.x = -0.95; j.rightLeg.knee.rotation.x = 1.45;
      j.leftArm.shoulder.rotation.set(-0.55, 0.2, -0.18); j.leftArm.elbow.rotation.x = -0.5;
      j.rightArm.shoulder.rotation.set(-0.45, -0.2, 0.18); j.rightArm.elbow.rotation.x = -0.6;
      return true;
    }
    if (ov.pose === 'reviving') {
      j.hips.position.y = 0.46; j.spine.rotation.set(0.38, Math.sin(elapsed * 4.5 + idx) * 0.05, 0); j.head.rotation.set(0.26, 0, 0);
      j.leftLeg.hip.rotation.x = -1.1; j.leftLeg.knee.rotation.x = 1.45; j.rightLeg.hip.rotation.x = -0.35; j.rightLeg.knee.rotation.x = 1.15;
      j.leftArm.shoulder.rotation.set(-1.12, 0.22, -0.1); j.leftArm.elbow.rotation.x = -0.58;
      j.rightArm.shoulder.rotation.set(-1.05 + Math.sin(elapsed * 6.5) * 0.08, -0.22, 0.1); j.rightArm.elbow.rotation.x = -0.62;
      return true;
    }
    if (ov.pose === 'move' || ov.pose === 'suppress' || ov.pose === 'combat') {
      const mv = ov.pose === 'move' ? Math.min(1, ov.moveSpeed / 2.8) : 0, cy = Math.sin(elapsed * 10.5 + idx * 1.4);
      j.hips.position.y = 0.86 + Math.abs(cy) * 0.032 * mv; j.spine.rotation.set(0.14, 0, 0); j.head.rotation.set(-0.08, 0, 0);
      j.leftLeg.hip.rotation.x = cy * 0.56 * mv; j.leftLeg.knee.rotation.x = Math.max(0, -cy) * 0.58 * mv + 0.12;
      j.rightLeg.hip.rotation.x = -cy * 0.56 * mv; j.rightLeg.knee.rotation.x = Math.max(0, cy) * 0.58 * mv + 0.12;
      j.leftArm.shoulder.rotation.set(-0.88, 0.34, -0.2); j.leftArm.elbow.rotation.x = -0.88;
      j.rightArm.shoulder.rotation.set(-0.82, -0.24, 0.18); j.rightArm.elbow.rotation.x = -0.98;
      return true;
    }
    return false;
  };

  const helmKia = isCrewKia('helmsman'), sonarKia = isCrewKia('sonar'), torpKia = isCrewKia('torpedo');
  helm.rig.root.visible = !helmKia; sonar.rig.root.visible = !sonarKia; torp.rig.root.visible = !torpKia;

  if (!helmKia && !(poseOverrides?.[0] && applyOverride(helm, poseOverrides[0], 0))) {
    helm.blendAside = THREE.MathUtils.damp(helm.blendAside, station === 'helm' ? 1 : 0, 5.2, dt);
    const ab = helm.blendAside, hj = helm.rig.joints, legSit = 1 - ab;
    helm.rig.root.position.set(THREE.MathUtils.lerp(STATIONS.helmSeated.x, STATIONS.helmAside.x, ab), 0, THREE.MathUtils.lerp(STATIONS.helmSeated.z, STATIONS.helmAside.z, ab));
    helm.rig.root.rotation.y = THREE.MathUtils.lerp(STATIONS.helmSeated.yaw, STATIONS.helmAside.yaw, ab);
    hj.hips.position.y = THREE.MathUtils.lerp(0.68, 0.88, ab);
    hj.leftLeg.hip.rotation.x = -1.42 * legSit; hj.leftLeg.knee.rotation.x = 1.42 * legSit;
    hj.rightLeg.hip.rotation.x = -1.42 * legSit; hj.rightLeg.knee.rotation.x = 1.42 * legSit;
    hj.spine.rotation.x = 0.08 * legSit + Math.sin(elapsed * 1.4) * 0.025;
    hj.head.rotation.y = Math.sin(elapsed * 0.65) * 0.14 * legSit - ab * 0.25;
    const steer = subState.rudder * 0.25 + Math.sin(elapsed * 1.1) * 0.07;
    hj.leftArm.shoulder.rotation.set((-1.05 + steer) * legSit - 0.1 * ab, 0, -0.14);
    hj.rightArm.shoulder.rotation.set((-1.05 - steer) * legSit - 0.1 * ab, 0, 0.14);
    hj.leftArm.elbow.rotation.x = -0.58 * legSit - 0.18 * ab;
    hj.rightArm.elbow.rotation.x = -0.58 * legSit - 0.18 * ab;
  }

  if (!sonarKia && !(poseOverrides?.[1] && applyOverride(sonar, poseOverrides[1], 1))) {
    sonar.rig.root.position.set(STATIONS.sonar.x, 0, STATIONS.sonar.z); sonar.rig.root.rotation.y = STATIONS.sonar.yaw;
    const sj = sonar.rig.joints; sj.hips.position.y = 0.88;
    sj.spine.rotation.set(0.24 + Math.sin(elapsed * 1.15) * 0.03, 0, 0);
    sj.head.rotation.set(0.18 + Math.sin(elapsed * 1.7) * 0.07, Math.sin(elapsed * 0.85) * 0.16, 0);
    sj.leftArm.shoulder.rotation.set(-0.92, 0.18, -0.16); sj.leftArm.elbow.rotation.x = -0.78 + Math.sin(elapsed * 2.1) * 0.04;
    sj.rightArm.shoulder.rotation.set(-0.88, -0.15, 0.16); sj.rightArm.elbow.rotation.x = -0.72 + Math.cos(elapsed * 1.4) * 0.05;
  }

  if (!torpKia && !(poseOverrides?.[2] && applyOverride(torp, poseOverrides[2], 2))) {
    torp.rig.root.position.set(STATIONS.torpedo.x, 0, STATIONS.torpedo.z); torp.rig.root.rotation.y = STATIONS.torpedo.yaw;
    const tj = torp.rig.joints, valve = Math.sin(elapsed * 2.6) * 0.18; tj.hips.position.y = 0.88;
    tj.spine.rotation.set(0.06 + Math.sin(elapsed * 0.9) * 0.03, 0, 0); tj.head.rotation.y = Math.sin(elapsed * 0.55) * 0.22;
    tj.leftArm.shoulder.rotation.set(-1.12 + valve * 0.5, 0.12, -0.18); tj.leftArm.elbow.rotation.x = -0.68;
    tj.rightArm.shoulder.rotation.set(-1.08 - valve * 0.5, -0.12, 0.18); tj.rightArm.elbow.rotation.x = -0.64;
  }
}
