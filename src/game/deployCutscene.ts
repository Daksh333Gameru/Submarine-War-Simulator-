import * as THREE from 'three';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { createEscapePodCockpit, type EscapePodCockpitRig } from './escapePodCockpit.ts';
import { createFpsCutsceneRig } from '../models/fpsCutsceneRig.ts';
import { POD_X_POSITIONS, POD_Z_POS, RACK_RIFLE_POSITIONS, type EscapeArmoryBay } from '../interior/escapeArmoryBay.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';
import { isCrewIndexKia, isSpeakerKia } from './crewCasualties.ts';

export interface DeployCutsceneState { active: boolean; beat: 1 | 2 | 3; progress: number; elapsed: number; }
export interface DeployCutsceneCallbacks { onComplete: () => void; onBeatChange?: (beat: 1 | 2 | 3) => void; onSound?: (kind: string, arg?: any) => void; }

const B1 = 2.2, B2 = 4.1, TOTAL_DUR = 6.0, BUBBLE_N = 52;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3(), _handW = new THREE.Vector3(), _uwColor = new THREE.Color(0x064457);

function animateCrewPose(m: any, t: number, idx: number, hasRifle: boolean, moving: boolean) {
  if (!m?.joints) return;
  const j = m.joints, stride = moving ? Math.sin(t * 14.0 + idx * 1.5) : 0;
  j.hips.position.y = moving ? 0.84 + Math.abs(stride) * 0.04 : 0.82;
  j.spine.rotation.set(moving ? 0.22 : 0.08, stride * 0.09, 0); j.head.rotation.set(-0.1, 0, 0);
  j.leftLeg.hip.rotation.x = stride * 0.66; j.leftLeg.knee.rotation.x = Math.max(0, -stride) * 0.7;
  j.rightLeg.hip.rotation.x = -stride * 0.66; j.rightLeg.knee.rotation.x = Math.max(0, stride) * 0.7;
  if (hasRifle) {
    j.rightArm.shoulder.rotation.set(-0.95, -0.18, 0.14); j.rightArm.elbow.rotation.x = -0.82;
    j.leftArm.shoulder.rotation.set(-0.88, 0.34, -0.18); j.leftArm.elbow.rotation.x = -0.76;
  } else {
    j.leftArm.shoulder.rotation.set(-stride * 0.55 - 0.3, 0, -0.12); j.leftArm.elbow.rotation.x = -0.45;
    j.rightArm.shoulder.rotation.set(stride * 0.55 - 0.3, 0, 0.12); j.rightArm.elbow.rotation.x = -0.45;
  }
}

/** 6.0s `GRAB GEAR & EXIT` — TRUE 1st-Person POV (3 beats, zero-cut handoff to live sdvEscape.ts). */
export function createDeployCutscene(
  scene: THREE.Scene, sub: any, cb: DeployCutsceneCallbacks, lightPool?: LightPool,
  interiorScene?: THREE.Scene | null, warmup?: { acquire: (q: string) => any } | null,
  getQuality: () => string = () => 'high', getEscapeBay?: (() => EscapeArmoryBay | null) | EscapeArmoryBay | null
) {
  const resolveBay = (): EscapeArmoryBay | null => typeof getEscapeBay === 'function' ? getEscapeBay() : (getEscapeBay || null);
  const sprites = acquireCutsceneSprites();
  const fpsRig = createFpsCutsceneRig();
  let active = false, transitioned = false, elapsed = 0, beat: 1 | 2 | 3 = 1;
  let savedSubVis = true, savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let savedSubY = 0, savedSubDepth = 0, nextBootAt = 0, didRifle = false, didSeal = false, didLaunchSfx = false, didWeaponsVoice = false;
  let intGroup: THREE.Group | null = null, launchGroup: THREE.Group | null = null, cockpit: EscapePodCockpitRig | null = null;
  let extCapsules: EscapeCapsuleModel[] = [], targetShip: any = null, cockpitParent: THREE.PerspectiveCamera | null = null;
  let savedIntNear = 0.5, savedWorldNear = 0.5;
  const bubbleSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; podIdx: number }> = [];
  const intSmokes: THREE.Sprite[] = [], realCrew: any[] = [];
  const attachedRifles: Array<{ parent: THREE.Object3D; carbine: ThirdPersonCarbine }> = [];
  const savedCrew: Array<{ obj: THREE.Object3D; parent: THREE.Object3D | null; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  function buildRigs() {
    const skinId = getEquippedSkinId();
    intGroup = new THREE.Group(); intGroup.name = 'deploy_escape_bay_fx'; intSmokes.length = 0;
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(trk(new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x262a32, transparent: true, opacity: 0.32, depthWrite: false })));
      s.position.set(-1.3 + (i % 4) * 0.85, 2.25, 15.6 + (i % 3) * 1.6); s.scale.set(2.1, 1.7, 1); intGroup.add(s); intSmokes.push(s);
    }
    realCrew.length = 0; savedCrew.length = 0; attachedRifles.length = 0;
    const crewList = warmup?.acquire(getQuality())?.crew || [];
    for (let i = 0; i < Math.min(3, crewList.length); i++) {
      const m = crewList[i]; if (!m?.root) continue;
      savedCrew.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      intGroup.add(m.root); m.root.position.set(-0.25 + i * 0.42, 0, 16.35 + i * 0.48); m.root.rotation.set(0, -Math.PI * 0.35, 0); m.root.visible = !isCrewIndexKia(i + 1);
      const carbine = createThirdPersonCarbine(0.92); applySkinToThirdPersonCarbine(carbine.root, skinId);
      carbine.root.position.set(0.04, -0.22, 0.24); carbine.root.rotation.set(0.18, Math.PI, 0); carbine.root.visible = false;
      m.joints.rightArm.elbow.add(carbine.root); attachedRifles.push({ parent: m.joints.rightArm.elbow, carbine }); realCrew.push(m);
    }
    if (crewList[3]?.root) {
      const p4 = crewList[3];
      savedCrew.push({ obj: p4.root, parent: p4.root.parent, pos: p4.root.position.clone(), rot: p4.root.rotation.clone(), vis: p4.root.visible });
      p4.root.visible = false;
    }
    (interiorScene || scene).add(intGroup); resolveBay()?.resetBay(); resolveBay()?.applyRackSkin(skinId);
    cockpit = createEscapePodCockpit(); cockpit.root.visible = false;
    cockpit.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    launchGroup = new THREE.Group(); launchGroup.name = 'deploy_capsules_launch'; extCapsules = [];
    for (let i = 0; i < 3; i++) {
      const cap = createEscapeCapsuleModel(1.0); cap.setDoorOpen(0); cap.setStatus('launch');
      cap.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
      cap.root.visible = !isCrewIndexKia(i + 1); launchGroup.add(cap.root); extCapsules.push(cap);
    }
    bubbleSprites.length = 0;
    for (let i = 0; i < BUBBLE_N; i++) {
      const bMat = trk(new THREE.SpriteMaterial({ map: sprites.bubble, color: 0xd8f8ff, transparent: true, opacity: 0.42, depthWrite: false }));
      const sp = new THREE.Sprite(bMat); sp.scale.set(0.38, 0.38, 1); sp.frustumCulled = false;
      launchGroup.add(sp); bubbleSprites.push({ sp, mat: bMat, phase: i / BUBBLE_N, podIdx: i % 3 });
    }
    launchGroup.visible = false; scene.add(launchGroup);
  }

  function mountCockpit(cam: THREE.PerspectiveCamera | null) {
    if (!cockpit || !cam || cockpitParent === cam) return;
    if (cockpitParent) cockpitParent.remove(cockpit.root);
    cam.add(cockpit.root); cockpitParent = cam;
  }

  function start(ship?: any): void {
    cleanup(); active = true; transitioned = false; elapsed = 0; beat = 1; targetShip = ship || null;
    nextBootAt = 0.16; didRifle = false; didSeal = false; didLaunchSfx = false; didWeaponsVoice = false;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (sub?.parts?.root) {
      savedSubVis = sub.parts.root.visible; savedSubY = sub.parts.root.position.y; savedSubDepth = sub.state.depth || 0;
      sub.parts.root.visible = true; sub.parts.root.position.y = Math.min(-7.2, sub.parts.root.position.y); sub.parts.escapeBay?.reset?.();
    }
    buildRigs(); cb.onSound?.('fireStart', 0.18); cb.onBeatChange?.(1);
  }

  function finish(): void { if (!active || transitioned) return; transitioned = true; const done = cb.onComplete; cleanup(); done(); }

  function update(rawDt: number, camera: THREE.PerspectiveCamera, subPos: THREE.Vector3, subHeading: number, interiorCam?: THREE.PerspectiveCamera | null): DeployCutsceneState {
    if (!active || transitioned || !intGroup || !launchGroup) return { active: false, beat: 1, progress: 1, elapsed };
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); elapsed += dt;
    if (elapsed >= TOTAL_DUR) { finish(); return { active: false, beat: 3, progress: 1, elapsed }; }
    const nextBeat: 1 | 2 | 3 = elapsed < B1 ? 1 : elapsed < B2 ? 2 : 3;
    if (nextBeat !== beat) {
      beat = nextBeat; cb.onBeatChange?.(beat);
      if (beat === 2 && !didSeal) { didSeal = true; cb.onSound?.('escapeBay'); cb.onSound?.('hatch'); if (!isSpeakerKia('Driver')) cb.onSound?.('voice', { speaker: 'Driver', text: 'All pods sealed — launching now!', dur: 1.8 }); }
      if (beat === 3 && !didLaunchSfx) { didLaunchSfx = true; cb.onSound?.('fireStop', 120); cb.onSound?.('hatch'); cb.onSound?.('floodWhoosh'); cb.onSound?.('sdvHum'); }
    }

    const intCam = interiorCam || camera, escapeBay = resolveBay();
    if (beat === 1 || beat === 2) {
      intGroup.visible = true; launchGroup.visible = false;
      const u1 = Math.min(1, elapsed / B1), u2 = Math.max(0, Math.min(1, (elapsed - B1) / (B2 - B1)));
      if (!didWeaponsVoice && elapsed > 0.10) { didWeaponsVoice = true; if (!isSpeakerKia('Weapons')) cb.onSound?.('voice', { speaker: 'Weapons', text: 'Grab your rifles — get to the escape pods!', dur: 2.2 }); }
      if (!didRifle && u1 >= 0.44) { didRifle = true; cb.onSound?.('reload', 0); cb.onSound?.('boltRack'); }
      if (elapsed >= nextBootAt && beat === 1) { nextBootAt = elapsed + 0.24; cb.onSound?.('bootStep'); }
      escapeBay?.setRackRifleVisible(0, u1 < 0.44);
      for (let i = 0; i < 3; i++) {
        if (isCrewIndexKia(i + 1)) {
          escapeBay?.setRackRifleVisible(i + 1, true); escapeBay?.setPodDoorOpen(i + 1, 0); escapeBay?.setPodStatus(i + 1, 'standby');
          if (realCrew[i]?.root) realCrew[i].root.visible = false;
          if (attachedRifles[i]) attachedRifles[i].carbine.root.visible = false;
          continue;
        }
        const grabAt = 0.34 + i * 0.08, grabbed = u1 >= grabAt;
        escapeBay?.setRackRifleVisible(i + 1, !grabbed);
        if (attachedRifles[i]) attachedRifles[i].carbine.root.visible = grabbed;
        const closeU = beat === 2 ? THREE.MathUtils.clamp((u2 - i * 0.07) / 0.56, 0, 1) : 0;
        escapeBay?.setPodDoorOpen(i + 1, 1 - closeU); escapeBay?.setPodStatus(i + 1, closeU > 0.55 ? 'armed' : 'standby');
        const c = realCrew[i]; if (!c?.root) continue;
        const [, , rz] = RACK_RIFLE_POSITIONS[i + 1], px = POD_X_POSITIONS[i + 1];
        if (u1 < grabAt) {
          const p = u1 / grabAt; c.root.position.set(THREE.MathUtils.lerp(-0.25 + i * 0.42, -1.52, p), 0, THREE.MathUtils.lerp(16.35 + i * 0.48, rz, p));
          c.root.rotation.y = -Math.PI * 0.45; c.root.visible = true; animateCrewPose(c, elapsed, i, false, true);
        } else if (beat === 1) {
          const p = (u1 - grabAt) / (1 - grabAt); c.root.position.set(THREE.MathUtils.lerp(-1.52, px, p), 0, THREE.MathUtils.lerp(rz, POD_Z_POS - 0.55, p));
          c.root.rotation.y = Math.atan2(px + 1.52, POD_Z_POS - 0.55 - rz); c.root.visible = true; animateCrewPose(c, elapsed, i, true, true);
        } else {
          c.root.position.set(px, 0, POD_Z_POS - 0.05); c.root.rotation.y = Math.PI; c.root.visible = closeU < 0.72; animateCrewPose(c, elapsed, i, true, false);
        }
      }
      for (let i = 0; i < intSmokes.length; i++) intSmokes[i].position.y = 2.0 + ((elapsed * 0.48 + i * 0.14) % 1) * 1.4;
      if (savedIntNear === 0.5 && intCam.near !== 0.04) savedIntNear = intCam.near;
      if (beat === 1) {
        fpsRig.attach(intCam, 0.04); if (cockpit) cockpit.root.visible = false;
        const bob = Math.abs(Math.sin(elapsed * 12)) * 0.032;
        if (u1 < 0.52) {
          const k = THREE.MathUtils.smoothstep(u1 / 0.52, 0, 1);
          intCam.position.set(THREE.MathUtils.lerp(0.18, -1.18, k), 1.48 + bob, THREE.MathUtils.lerp(15.22, 16.08, k));
          intCam.lookAt(THREE.MathUtils.lerp(-1.52, -2.06, k), 1.36, THREE.MathUtils.lerp(17.15, 16.12, k));
          intCam.near = 0.04; intCam.fov = 60; intCam.updateProjectionMatrix();
          if (u1 >= 0.30 && u1 < 0.48) {
            _handW.set(-2.06, 1.38, 16.05);
            fpsRig.placeHandWorld(1, _handW, intCam, 'GRIP_RUNG', 0.9); fpsRig.setCarbineVisible(false); fpsRig.setArmsVisible(false, true);
          } else { fpsRig.setCarbineVisible(false); fpsRig.setArmsVisible(false, false); }
        } else {
          const k = THREE.MathUtils.smoothstep((u1 - 0.52) / 0.48, 0, 1);
          intCam.position.set(THREE.MathUtils.lerp(-1.18, -1.52, k), 1.48 + bob * 0.7, THREE.MathUtils.lerp(16.08, 18.75, k));
          intCam.lookAt(THREE.MathUtils.lerp(-2.06, -1.62, k), 1.34, THREE.MathUtils.lerp(16.12, 20.15, k));
          intCam.near = 0.04; intCam.fov = 60; intCam.updateProjectionMatrix();
          fpsRig.setArmsVisible(false, false); fpsRig.setCarbineVisible(true);
          fpsRig.setCarbinePose(THREE.MathUtils.smoothstep(u1, 0.52, 0.72), Math.cos(elapsed * 6) * 0.008, bob * 0.15);
        }
      } else {
        fpsRig.setCarbineVisible(false); fpsRig.detach(savedIntNear);
        escapeBay?.setPodDoorOpen(0, 1 - THREE.MathUtils.clamp(u2 / 0.62, 0, 1));
        escapeBay?.setPodStatus(0, u2 > 0.55 ? 'armed' : 'standby');
        intCam.position.set(THREE.MathUtils.lerp(-1.52, POD_X_POSITIONS[0], THREE.MathUtils.smoothstep(u2, 0, 0.4)), THREE.MathUtils.lerp(1.48, 1.24, THREE.MathUtils.smoothstep(u2, 0, 0.4)), THREE.MathUtils.lerp(18.75, 19.95, THREE.MathUtils.smoothstep(u2, 0, 0.4)));
        intCam.lookAt(-0.15, 1.22, 16.2); intCam.near = 0.04; intCam.fov = 56; intCam.updateProjectionMatrix();
        if (cockpit) { mountCockpit(intCam); cockpit.root.visible = true; cockpit.setControls(0, 0.1 * u2, u2 > 0.8); cockpit.updateDial(0, 128, 100, elapsed); }
      }
    } else {
      const u = (elapsed - B2) / (TOTAL_DUR - B2), ease = THREE.MathUtils.smoothstep(u, 0, 1);
      intGroup.visible = false; launchGroup.visible = true;
      if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.022; }
      if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
      const sx = subPos.x, sz = subPos.z, tx = targetShip ? targetShip.x : sx - Math.sin(subHeading) * 140, tz = targetShip ? targetShip.z : sz - Math.cos(subHeading) * 140;
      const dx = tx - sx, dz = tz - sz, dist = Math.max(1, Math.hypot(dx, dz)), dirX = dx / dist, dirZ = dz / dist;
      const spawnDist = Math.min(dist, 128), launchYaw = Math.atan2(-dirX, -dirZ);
      const endX = tx - dirX * spawnDist, endZ = tz - dirZ * spawnDist;
      const rX = Math.cos(launchYaw), rZ = -Math.sin(launchYaw), jolt = Math.max(0, 1 - u * 4.5) * 0.25;
      _pos.set(THREE.MathUtils.lerp(endX - dirX * 26, endX, ease), -10.0 + Math.sin(elapsed * 22) * jolt * 0.18, THREE.MathUtils.lerp(endZ - dirZ * 26, endZ, ease));
      if (sub?.parts?.root) { sub.parts.root.visible = u < 0.45; sub.parts.root.position.y = Math.min(-7.6, savedSubY); sub.parts.escapeBay?.setDoorOpen?.(Math.min(1, u * 4.0)); }
      if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.position.set(_pos.x + dirX * 2.4, _pos.y - 0.15, _pos.z + dirZ * 2.4); lightPool.sdvLamp.intensity = 2.4; }
      if (savedWorldNear === 0.5 && camera.near !== 0.04) savedWorldNear = camera.near;
      camera.position.copy(_pos); camera.rotation.order = 'YXZ'; camera.rotation.set(0.04 + jolt * 0.06, launchYaw, Math.sin(u * Math.PI) * 0.04);
      camera.near = 0.04; camera.fov = 56 + jolt * 10; camera.updateProjectionMatrix();
      if (cockpit) { mountCockpit(camera); cockpit.root.visible = true; cockpit.setControls(0, 0.22 * (1 - u), u < 0.65); cockpit.updateDial(0, spawnDist + (1 - ease) * 26, 100, elapsed); }
      for (let i = 0; i < 3; i++) {
        const cap = extCapsules[i], spread = (i - 1) * (4.2 + ease * 6.5);
        cap.root.position.set(_pos.x + dirX * (8.5 + ease * 14.0 + i * 2.2) + rX * spread, -9.8 + (i === 1 ? 1.1 : -0.8) + Math.sin(elapsed * 2.5 + i) * 0.4, _pos.z + dirZ * (8.5 + ease * 14.0 + i * 2.2) + rZ * spread);
        cap.root.rotation.order = 'YXZ'; cap.root.rotation.set(-Math.PI * 0.48, launchYaw, 0); cap.thrustMat.opacity = 0.85; cap.thrustPlume.scale.set(1, 1 + Math.sin(elapsed * 38 + i) * 0.2, 1);
      }
      for (let i = 0; i < bubbleSprites.length; i++) {
        const b = bubbleSprites[i], p = (elapsed * 2.1 + b.phase) % 1, side = (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 5) * 0.45);
        b.sp.position.set(_pos.x + dirX * (1.8 + p * 12) + rX * side, Math.min(-2.5, _pos.y - 0.6 + p * 2.2), _pos.z + dirZ * (1.8 + p * 12) + rZ * side);
        b.sp.scale.setScalar(0.24 + p * 0.42); b.mat.opacity = (1 - p) * 0.36;
      }
    }
    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  function cleanup(): void {
    active = false; elapsed = 0; beat = 1; targetShip = null; resolveBay()?.resetBay(); fpsRig.detach(savedIntNear);
    if (cockpit) {
      if (cockpitParent) { cockpitParent.remove(cockpit.root); cockpitParent.near = savedWorldNear || savedIntNear; cockpitParent.fov = 52; cockpitParent.updateProjectionMatrix(); }
      cockpitParent = null; cockpit.dispose(); cockpit = null;
    }
    for (const ar of attachedRifles) { ar.parent.remove(ar.carbine.root); ar.carbine.dispose(); } attachedRifles.length = 0;
    for (const s of savedCrew) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedCrew.length = 0; realCrew.length = 0;
    if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    if (sub?.parts?.root) { sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubY; sub.state.depth = savedSubDepth; sub.parts.escapeBay?.reset?.(); }
    if (intGroup) { (intGroup.parent || scene).remove(intGroup); intGroup = null; }
    if (launchGroup) { scene.remove(launchGroup); launchGroup = null; extCapsules.forEach((c) => c.dispose()); extCapsules = []; }
    intSmokes.length = 0; bubbleSprites.length = 0; for (const d of disposables) d.dispose(); disposables.length = 0;
    cb.onSound?.('stopAllCutscene', 150);
  }

  return { start, skip: finish, update, isActive: () => active, getBeat: () => beat, reset: cleanup, dispose: () => { cleanup(); fpsRig.dispose(); sprites.dispose(); } };
}
