import * as THREE from 'three';
import { createFpsArmRig, type ArmPose, type FpsArmRig } from './fpsArmRig.ts';
import { buildHandFlag, buildKickLeg, updateHandFlag, updateKickLeg } from './fpsCutsceneParts.ts';
import { createTacticalCarbineRig, type SmgRig } from '../game/playerViewmodel.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applyGunSkin } from '../weapons/skinApplier.ts';

const _invCam = new THREE.Matrix4();
const _localPalm = new THREE.Vector3();
const _localShoulder = new THREE.Vector3();
const _lookM4 = new THREE.Matrix4();
const _upSafe = new THREE.Vector3(0, 1, 0);
const _upAlt = new THREE.Vector3(0, 0.35, -0.94);
const _dirZ = new THREE.Vector3();

export interface FpsCutsceneRigApi {
  root: THREE.Group;
  armL: FpsArmRig;
  armR: FpsArmRig;
  kickLeg: THREE.Group;
  attach: (cam: THREE.PerspectiveCamera, nearVal?: number) => void;
  detach: (restoreNear?: number) => void;
  setArmsVisible: (left: boolean, right: boolean) => void;
  setHandLocal: (
    side: -1 | 1, x: number, y: number, z: number,
    rx: number, ry: number, rz: number, pose?: ArmPose,
    elbowX?: number, elbowY?: number, elbowZ?: number,
  ) => void;
  placeHandWorld: (
    side: -1 | 1, worldPos: THREE.Vector3, cam: THREE.Camera,
    pose?: ArmPose, curlOverride?: number, elbowPitch?: number,
  ) => void;
  setBreaststroke: (phase: number, blend01: number) => void;
  setCarbineVisible: (on: boolean, skinId?: string) => void;
  setCarbinePose: (raise01: number, bobX?: number, bobY?: number, kick?: number, cantZ?: number) => void;
  setKickLeg: (strike01: number, wind01: number, visible: boolean) => void;
  setFlagPole: (visible: boolean, waveTime: number) => void;
  dispose: () => void;
}

/**
 * Shared 1st-person POV cutscene rig (<200 lines, zero per-frame allocations):
 * bent-elbow gloved arms, full connected kick leg, equipped gunSkins.ts carbine, & hand surrender flag.
 */
export function createFpsCutsceneRig(): FpsCutsceneRigApi {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.name = 'fps_cutscene_rig';

  const armL = createFpsArmRig(-1);
  const armR = createFpsArmRig(1);
  armL.root.visible = false;
  armR.root.visible = false;
  root.add(armL.root, armR.root);

  const leg = buildKickLeg(disposables);
  root.add(leg.hipPivot);

  const flag = buildHandFlag(disposables);
  armR.root.add(flag.grp);

  let carbine: SmgRig | null = null;
  let lastSkinId = '';
  let attachedCam: THREE.PerspectiveCamera | null = null;
  let savedNear = 0.5;

  function ensureCarbine(skinId?: string) {
    if (!carbine) {
      carbine = createTacticalCarbineRig();
      carbine.root.visible = false;
      carbine.setRecoil(0, 0, 0, 0, false, 0);
      root.add(carbine.root);
    }
    const id = skinId || getEquippedSkinId();
    if (id !== lastSkinId) {
      lastSkinId = id;
      applyGunSkin(carbine.root, id);
    }
  }

  function attach(cam: THREE.PerspectiveCamera, nearVal = 0.04) {
    if (attachedCam === cam) return;
    detach();
    attachedCam = cam;
    savedNear = cam.near;
    cam.near = nearVal;
    cam.updateProjectionMatrix();
    cam.add(root);
  }

  function detach(restoreNear?: number) {
    if (!attachedCam) return;
    attachedCam.remove(root);
    attachedCam.near = restoreNear ?? savedNear;
    attachedCam.updateProjectionMatrix();
    attachedCam = null;
    armL.root.visible = false; armR.root.visible = false;
    leg.hipPivot.visible = false; flag.grp.visible = false;
    if (carbine) carbine.root.visible = false;
  }

  function setArmsVisible(left: boolean, right: boolean) {
    armL.root.visible = left;
    armR.root.visible = right;
  }

  function setHandLocal(
    side: -1 | 1, x: number, y: number, z: number,
    rx: number, ry: number, rz: number, pose: ArmPose = 'HOLD_STICK',
    elbowX = 0.88, elbowY?: number, elbowZ = 0,
  ) {
    const a = side < 0 ? armL : armR;
    a.root.visible = true;
    a.root.position.set(x, y, z);
    a.root.rotation.set(rx, ry, rz);
    a.setPose(pose);
    a.setElbow(elbowX, elbowY ?? side * 0.36, elbowZ);
  }

  function placeHandWorld(
    side: -1 | 1, worldPos: THREE.Vector3, cam: THREE.Camera,
    pose: ArmPose = 'GRIP_RUNG', curlOverride?: number, elbowPitch = 0.72,
  ) {
    cam.updateMatrixWorld(true);
    _invCam.copy(cam.matrixWorld).invert();
    _localPalm.copy(worldPos).applyMatrix4(_invCam);
    _localShoulder.set(side * 0.30, -0.62, 0.05);
    _dirZ.subVectors(_localShoulder, _localPalm);
    const len = _dirZ.length();
    if (len < 0.001) return;
    _dirZ.divideScalar(len);
    const upRef = Math.abs(_dirZ.y) > 0.92 ? _upAlt : _upSafe;
    _lookM4.lookAt(_localShoulder, _localPalm, upRef);
    const a = side < 0 ? armL : armR;
    a.root.visible = true;
    a.root.position.copy(_localPalm);
    a.root.quaternion.setFromRotationMatrix(_lookM4);
    a.setPose(pose, curlOverride);
    a.setElbow(elbowPitch, side * 0.34, 0);
  }

  function setBreaststroke(phase: number, blend01: number) {
    const b = THREE.MathUtils.clamp(blend01, 0, 1);
    if (b <= 0.01) { armL.root.visible = false; armR.root.visible = false; return; }
    for (const side of [-1, 1] as const) {
      const p = ((phase + (side < 0 ? 0 : 0.14)) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const u = p / (Math.PI * 2);
      let x = 0.12, y = -0.26, z = -0.46, yaw = 0.25, pitch = 0.15;
      if (u < 0.32) {
        const k = u / 0.32;
        x = side * THREE.MathUtils.lerp(0.10, 0.14, k);
        y = THREE.MathUtils.lerp(-0.24, -0.11, k);
        z = THREE.MathUtils.lerp(-0.34, -0.58, k);
        pitch = 0.05; yaw = -side * 0.14;
      } else if (u < 0.72) {
        const k = (u - 0.32) / 0.40;
        x = side * THREE.MathUtils.lerp(0.14, 0.44, Math.sin(k * Math.PI * 0.78));
        y = THREE.MathUtils.lerp(-0.11, -0.34, k);
        z = THREE.MathUtils.lerp(-0.58, -0.32, k);
        pitch = 0.28 * k; yaw = -side * (0.14 + k * 0.58);
      } else {
        const k = (u - 0.72) / 0.28;
        x = side * THREE.MathUtils.lerp(0.30, 0.10, k);
        y = THREE.MathUtils.lerp(-0.34, -0.24, k);
        z = THREE.MathUtils.lerp(-0.32, -0.34, k);
        pitch = 0.22 * (1 - k); yaw = -side * 0.24;
      }
      setHandLocal(side, x, THREE.MathUtils.lerp(-0.52, y, b), z, pitch, yaw, side * -0.18, 'SWIM_OPEN', 0.84, side * 0.40, 0);
    }
  }

  function setCarbineVisible(on: boolean, skinId?: string) {
    if (on) ensureCarbine(skinId);
    if (carbine) carbine.root.visible = on;
  }

  function setCarbinePose(raise01: number, bobX = 0, bobY = 0, kick = 0, cantZ = 0) {
    if (!carbine || !carbine.root.visible) return;
    const r = THREE.MathUtils.clamp(raise01, 0, 1);
    carbine.setRecoil(kick, 0, bobX, bobY, false, 0);
    carbine.root.position.set(0, -0.28 * (1 - r), 0.16 * (1 - r));
    carbine.root.rotation.set(-0.32 * (1 - r), 0, cantZ + 0.12 * (1 - r));
  }

  return {
    root, armL, armR, kickLeg: leg.hipPivot, attach, detach, setArmsVisible,
    setHandLocal, placeHandWorld, setBreaststroke, setCarbineVisible, setCarbinePose,
    setKickLeg: (s, w, vis) => updateKickLeg(leg, s, w, vis),
    setFlagPole: (vis, wt) => updateHandFlag(flag, vis, wt),
    dispose() {
      detach();
      armL.dispose(); armR.dispose();
      if (carbine) { carbine.dispose(); carbine = null; }
      for (const d of disposables) d.dispose();
    },
  };
}
