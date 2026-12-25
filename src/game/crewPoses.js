import * as THREE from 'three';

export const CREW_DIFF_CFG = {
  easy: { reloadSec: 5, sonarRange: 640, helmTurnScale: 1.45, helmDepthScale: 1.45, helmRudderMax: 0.92, clutter: false },
  normal: { reloadSec: 10, sonarRange: 490, helmTurnScale: 1.0, helmDepthScale: 1.0, helmRudderMax: 0.72, clutter: false },
  hard: { reloadSec: 16, sonarRange: 340, helmTurnScale: 0.68, helmDepthScale: 0.72, helmRudderMax: 0.52, clutter: true },
};

export const STATIONS = {
  helmSeated: { x: 1.25, y: 0, z: -3.95, yaw: Math.PI },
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

/** Updates natural working idle animations for Helmsman, Sonar Operator & Torpedo Mate. */
export function animateCrewActors(actors, dt, elapsed, station, subState) {
  const [helm, sonar, torp] = actors;
  if (!helm) return;

  // Helmsman: seated turning wheel/throttles; steps aside cleanly when player takes Helm
  helm.blendAside = THREE.MathUtils.damp(helm.blendAside, station === 'helm' ? 1 : 0, 5.2, dt);
  const ab = helm.blendAside, hj = helm.rig.joints, legSit = 1 - ab;
  helm.rig.root.position.set(
    THREE.MathUtils.lerp(STATIONS.helmSeated.x, STATIONS.helmAside.x, ab), 0,
    THREE.MathUtils.lerp(STATIONS.helmSeated.z, STATIONS.helmAside.z, ab)
  );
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

  // Sonar Operator: hunched slightly over glowing green scope, subtle nod & sweep scan
  const sj = sonar.rig.joints;
  sj.hips.position.y = 0.88;
  sj.spine.rotation.x = 0.24 + Math.sin(elapsed * 1.15) * 0.03;
  sj.head.rotation.x = 0.18 + Math.sin(elapsed * 1.7) * 0.07;
  sj.head.rotation.y = Math.sin(elapsed * 0.85) * 0.16;
  sj.leftArm.shoulder.rotation.set(-0.92, 0.18, -0.16);
  sj.leftArm.elbow.rotation.x = -0.78 + Math.sin(elapsed * 2.1) * 0.04;
  sj.rightArm.shoulder.rotation.set(-0.88, -0.15, 0.16);
  sj.rightArm.elbow.rotation.x = -0.72 + Math.cos(elapsed * 1.4) * 0.05;

  // Torpedo Mate: stands facing bow tubes, gently turning/checking valves
  const tj = torp.rig.joints, valve = Math.sin(elapsed * 2.6) * 0.18;
  tj.hips.position.y = 0.88;
  tj.spine.rotation.x = 0.06 + Math.sin(elapsed * 0.9) * 0.03;
  tj.head.rotation.y = Math.sin(elapsed * 0.55) * 0.22;
  tj.leftArm.shoulder.rotation.set(-1.12 + valve * 0.5, 0.12, -0.18);
  tj.leftArm.elbow.rotation.x = -0.68;
  tj.rightArm.shoulder.rotation.set(-1.08 - valve * 0.5, -0.12, 0.18);
  tj.rightArm.elbow.rotation.x = -0.64;
}
