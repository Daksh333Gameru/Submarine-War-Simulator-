import * as THREE from 'three';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';
import { createEscapeCapsuleModel, type EscapeCapsuleModel } from '../models/escapeCapsuleModel.ts';
import { POD_X_POSITIONS, POD_Z_POS, RACK_RIFLE_POSITIONS, type EscapeArmoryBay } from '../interior/escapeArmoryBay.ts';
import { createThirdPersonCarbine, type ThirdPersonCarbine } from '../weapons/thirdPersonCarbine.ts';
import { getEquippedSkinId } from '../weapons/gunSkins.ts';
import { applySkinToThirdPersonCarbine } from '../weapons/skinApplier.ts';

export interface DeployCutsceneState { active: boolean; beat: 1 | 2 | 3; progress: number; elapsed: number; }
export interface DeployCutsceneCallbacks { onComplete: () => void; onBeatChange?: (beat: 1 | 2 | 3) => void; onSound?: (kind: string, arg?: any) => void; }

const BEAT_1_END = 2.5, BEAT_2_END = 4.3, TOTAL_DUR = 6.5, BUBBLE_N = 56;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3(), _uwColor = new THREE.Color(0x053d52);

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

/**
 * 6.5s `GRAB GEAR & EXIT` 3-Beat Cutscene:
 * 1) 0.0-2.5s: Gun Room scramble; crew grab all 4 hanging rifles (real skinned thirdPersonCarbines).
 * 2) 2.5-4.3s: Closer angle on POD 01-04 sealing glass doors (amber->green LEDs + hiss + Driver voice).
 * 3) 4.3-6.5s: Strictly underwater camera (y <= -4.6m) as all 4 pods rocket 60-110m out on curved arcs.
 */
export function createDeployCutscene(
  scene: THREE.Scene, sub: any, cb: DeployCutsceneCallbacks, lightPool?: LightPool,
  interiorScene?: THREE.Scene | null, warmup?: { acquire: (q: string) => any } | null,
  getQuality: () => string = () => 'high', escapeBay?: EscapeArmoryBay | null
) {
  const sprites = acquireCutsceneSprites();
  let active = false, elapsed = 0, beat: 1 | 2 | 3 = 1;
  let savedSubVis = true, savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let savedSubY = 0, savedSubDepth = 0, nextBootAt = 0, didRifle = false, didSeal = false, didLaunchSfx = false, didWeaponsVoice = false;
  let intGroup: THREE.Group | null = null, launchGroup: THREE.Group | null = null, extCapsules: EscapeCapsuleModel[] = [];
  const bubbleSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; podIdx: number }> = [];
  const burstSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; ox: number; ang: number }> = [];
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
    for (let i = 0; i < Math.min(4, crewList.length); i++) {
      const m = crewList[i]; if (!m?.root) continue;
      savedCrew.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      intGroup.add(m.root); m.root.position.set(-0.7 + (i % 2) * 0.85, 0, 15.2 + i * 0.32); m.root.rotation.set(0, 0, 0); m.root.visible = true;
      const carbine = createThirdPersonCarbine(0.92);
      applySkinToThirdPersonCarbine(carbine.root, skinId);
      carbine.root.position.set(0.04, -0.22, 0.24); carbine.root.rotation.set(0.18, Math.PI, 0); carbine.root.visible = false;
      m.joints.rightArm.elbow.add(carbine.root); attachedRifles.push({ parent: m.joints.rightArm.elbow, carbine }); realCrew.push(m);
    }
    (interiorScene || scene).add(intGroup);
    escapeBay?.resetBay(); escapeBay?.applyRackSkin(skinId);

    launchGroup = new THREE.Group(); launchGroup.name = 'deploy_capsules_launch'; extCapsules = [];
    for (let i = 0; i < 4; i++) {
      const cap = createEscapeCapsuleModel(1.0); cap.setDoorOpen(0); cap.setStatus('launch');
      cap.root.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
      launchGroup.add(cap.root); extCapsules.push(cap);
    }
    bubbleSprites.length = 0;
    for (let i = 0; i < BUBBLE_N; i++) {
      const bMat = trk(new THREE.SpriteMaterial({ map: sprites.bubble, color: 0xd8f8ff, transparent: true, opacity: 0.45, depthWrite: false }));
      const sp = new THREE.Sprite(bMat); sp.scale.set(0.45, 0.45, 1); sp.frustumCulled = false;
      launchGroup.add(sp); bubbleSprites.push({ sp, mat: bMat, phase: i / BUBBLE_N, podIdx: i % 4 });
    }
    burstSprites.length = 0;
    for (let i = 0; i < 16; i++) {
      const fMat = trk(new THREE.SpriteMaterial({ map: sprites.foam, color: 0xe6f8ff, transparent: true, opacity: 0, depthWrite: false }));
      const sp = new THREE.Sprite(fMat); sp.frustumCulled = false;
      launchGroup.add(sp); burstSprites.push({ sp, mat: fMat, ox: (i % 4 - 1.5) * 0.9, ang: (i / 16) * Math.PI * 2 });
    }
    launchGroup.visible = false; scene.add(launchGroup);
  }

  function start(_targetShip?: any): void {
    cleanup(); active = true; elapsed = 0; beat = 1; nextBootAt = 0.16; didRifle = false; didSeal = false; didLaunchSfx = false; didWeaponsVoice = false;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (sub?.parts?.root) {
      savedSubVis = sub.parts.root.visible; savedSubY = sub.parts.root.position.y; savedSubDepth = sub.state.depth || 0;
      sub.parts.root.visible = true; sub.parts.root.position.y = Math.min(-7.2, sub.parts.root.position.y); sub.parts.escapeBay?.reset?.();
    }
    buildRigs(); cb.onSound?.('fireStart', 0.18); cb.onBeatChange?.(1);
  }

  function skip(): void { if (!active) return; const done = cb.onComplete; cleanup(); done(); }

  function update(rawDt: number, camera: THREE.PerspectiveCamera, subPos: THREE.Vector3, subHeading: number, interiorCam?: THREE.PerspectiveCamera | null): DeployCutsceneState {
    if (!active || !intGroup || !launchGroup) return { active: false, beat: 1, progress: 1, elapsed };
    const dt = Math.min(0.05, Math.max(0.001, rawDt)); elapsed += dt;
    if (elapsed >= TOTAL_DUR) { const done = cb.onComplete; cleanup(); done(); return { active: false, beat: 3, progress: 1, elapsed }; }
    const nextBeat: 1 | 2 | 3 = elapsed < BEAT_1_END ? 1 : elapsed < BEAT_2_END ? 2 : 3;
    if (nextBeat !== beat) {
      beat = nextBeat; cb.onBeatChange?.(beat);
      if (beat === 2 && !didSeal) { didSeal = true; cb.onSound?.('escapeBay'); cb.onSound?.('hatch'); cb.onSound?.('voice', { speaker: 'Driver', text: 'All pods sealed — launching now!', dur: 1.8 }); }
      if (beat === 3 && !didLaunchSfx) { didLaunchSfx = true; cb.onSound?.('fireStop', 120); cb.onSound?.('hatch'); cb.onSound?.('floodWhoosh'); cb.onSound?.('sdvHum'); }
    }
    if (beat === 1 || beat === 2) {
      intGroup.visible = true; launchGroup.visible = false;
      const u1 = Math.min(1, elapsed / BEAT_1_END), u2 = Math.max(0, Math.min(1, (elapsed - BEAT_1_END) / (BEAT_2_END - BEAT_1_END)));
      if (!didWeaponsVoice && elapsed > 0.12) { didWeaponsVoice = true; cb.onSound?.('voice', { speaker: 'Weapons', text: 'Grab your rifles — get to the escape pods!', dur: 2.3 }); }
      if (!didRifle && u1 > 0.42) { didRifle = true; cb.onSound?.('reload', 0); cb.onSound?.('boltRack'); }
      if (elapsed >= nextBootAt && beat === 1) { nextBootAt = elapsed + 0.24; cb.onSound?.('bootStep'); }
      for (let i = 0; i < 4; i++) {
        const grabAt = 0.36 + i * 0.08, grabbed = u1 >= grabAt;
        escapeBay?.setRackRifleVisible(i, !grabbed);
        if (attachedRifles[i]) attachedRifles[i].carbine.root.visible = grabbed;
        const closeU = beat === 2 ? THREE.MathUtils.clamp((u2 - i * 0.06) / 0.52, 0, 1) : 0;
        escapeBay?.setPodDoorOpen(i, 1 - closeU); escapeBay?.setPodStatus(i, closeU > 0.55 ? 'armed' : 'standby');
        const c = realCrew[i]; if (!c?.root) continue;
        const [, , rz] = RACK_RIFLE_POSITIONS[i], px = POD_X_POSITIONS[i];
        if (u1 < grabAt) {
          const p = u1 / grabAt; c.root.position.set(THREE.MathUtils.lerp(-0.6 + (i % 2) * 0.7, -1.62, p), 0, THREE.MathUtils.lerp(15.2 + i * 0.3, rz, p));
          c.root.rotation.y = -Math.PI * 0.45; c.root.visible = true; animateCrewPose(c, elapsed, i, false, true);
        } else if (beat === 1) {
          const p = (u1 - grabAt) / (1 - grabAt); c.root.position.set(THREE.MathUtils.lerp(-1.62, px, p), 0, THREE.MathUtils.lerp(rz, POD_Z_POS - 0.55, p));
          c.root.rotation.y = Math.atan2(px + 1.62, POD_Z_POS - 0.55 - rz); c.root.visible = true; animateCrewPose(c, elapsed, i, true, true);
        } else {
          c.root.position.set(px, 0, POD_Z_POS - 0.05); c.root.rotation.y = Math.PI; c.root.visible = closeU < 0.72; animateCrewPose(c, elapsed, i, true, false);
        }
      }
      for (let i = 0; i < intSmokes.length; i++) intSmokes[i].position.y = 2.0 + ((elapsed * 0.48 + i * 0.14) % 1) * 1.4;
      const cam = interiorCam || camera;
      if (beat === 1) { cam.position.set(THREE.MathUtils.lerp(0.95, 0.42, u1) + Math.sin(elapsed * 22) * 0.012, 1.56, THREE.MathUtils.lerp(14.8, 16.4, u1)); cam.lookAt(THREE.MathUtils.lerp(-1.1, 0.0, u1), 1.28, 19.6); }
      else { cam.position.set(THREE.MathUtils.lerp(0.42, 0.0, u2), THREE.MathUtils.lerp(1.56, 1.48, u2), THREE.MathUtils.lerp(16.4, 17.5, u2)); cam.lookAt(0, 1.30, 20.1); }
      cam.fov = beat === 1 ? 58 : 54; cam.updateProjectionMatrix();
    } else {
      const u = (elapsed - BEAT_2_END) / (TOTAL_DUR - BEAT_2_END); intGroup.visible = false; launchGroup.visible = true;
      if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.011; }
      if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
      const subY = Math.min(-7.6, sub?.parts?.root ? sub.parts.root.position.y : subPos.y);
      if (sub?.parts?.root) sub.parts.root.position.y = subY;
      sub?.parts?.escapeBay?.setDoorOpen?.(Math.min(1, u * 3.5));
      const fwdX = -Math.sin(subHeading), fwdZ = -Math.cos(subHeading), rX = Math.cos(subHeading), rZ = -Math.sin(subHeading);
      const bayX = subPos.x - fwdX * 2.8, bayZ = subPos.z - fwdZ * 2.8;
      if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.position.set(bayX + rX * 6, subY + 5, bayZ + rZ * 6); lightPool.sdvLamp.intensity = 6.0; }
      for (let i = 0; i < 4; i++) {
        const cap = extCapsules[i], delay = i * 0.11, lu = Math.max(0, Math.min(1, (u - delay) / (1 - delay))), ease = Math.pow(lu, 0.88);
        const aftDist = 2.0 + ease * (68 + (i % 2) * 18 + i * 9);
        const sideSpread = (i - 1.5) * (1.5 + ease * (11.0 + (i % 2) * 5.5)) + Math.sin(ease * Math.PI + i * 1.4) * 2.8;
        const clampedY = Math.min(-3.0, subY + 3.6 + Math.sin(ease * Math.PI * 0.78) * (7.5 + (i % 2) * 3.0) - ease * 1.2);
        cap.root.position.set(bayX - fwdX * aftDist + rX * sideSpread, clampedY, bayZ - fwdZ * aftDist + rZ * sideSpread);
        cap.root.rotation.set(Math.PI * 0.44 + ease * 0.14, subHeading + Math.PI + (i - 1.5) * 0.18 + Math.cos(ease * Math.PI) * 0.12, 0);
        cap.thrustMat.opacity = lu > 0 ? 0.82 * (1 - lu * 0.3) : 0; cap.thrustPlume.scale.set(1, 0.9 + Math.sin(elapsed * 40 + i) * 0.25, 1);
      }
      for (let i = 0; i < burstSprites.length; i++) {
        const bs = burstSprites[i], p = Math.min(1, u * 2.2), sc = 1.6 + p * 4.2;
        bs.sp.position.set(bayX + rX * (bs.ox + Math.cos(bs.ang) * p * 5.2), Math.min(-2.8, subY + 3.6 + p * 3.8), bayZ + rZ * (bs.ox + Math.sin(bs.ang) * p * 5.2));
        bs.sp.scale.set(sc, sc, 1); bs.mat.opacity = Math.max(0, (1 - p) * 0.50);
      }
      for (let i = 0; i < bubbleSprites.length; i++) {
        const b = bubbleSprites[i], p = (elapsed * 1.9 + b.phase) % 1, pod = extCapsules[b.podIdx].root.position, sc = 0.26 + p * 0.48;
        b.sp.position.set(pod.x + fwdX * (1.2 + p * 12.0) + Math.sin(i * 4.1) * 0.65, Math.min(-2.4, pod.y - 0.5 + p * 1.4), pod.z + fwdZ * (1.2 + p * 12.0) + Math.cos(i * 3.7) * 0.65);
        b.sp.scale.set(sc, sc, 1); b.mat.opacity = (1 - p) * 0.38;
      }
      _pos.set(bayX + rX * (22 + u * 24) - fwdX * (14 + u * 18), Math.min(-4.6, subY + 3.4 + u * 0.8), bayZ + rZ * (22 + u * 24) - fwdZ * (14 + u * 18));
      _look.set(bayX - fwdX * (12 + u * 44), Math.min(-4.2, subY + 3.4 + u * 1.8), bayZ - fwdZ * (12 + u * 44));
      camera.position.copy(_pos); camera.lookAt(_look); camera.fov = 54; camera.updateProjectionMatrix();
    }
    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  function cleanup(): void {
    active = false; elapsed = 0; beat = 1; escapeBay?.resetBay();
    for (const ar of attachedRifles) { ar.parent.remove(ar.carbine.root); ar.carbine.dispose(); } attachedRifles.length = 0;
    for (const s of savedCrew) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedCrew.length = 0; realCrew.length = 0;
    if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    if (sub?.parts?.root) { sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubY; sub.state.depth = savedSubDepth; sub.parts.escapeBay?.reset?.(); }
    if (intGroup) { (intGroup.parent || scene).remove(intGroup); intGroup = null; }
    if (launchGroup) { scene.remove(launchGroup); launchGroup = null; extCapsules.forEach((c) => c.dispose()); extCapsules = []; }
    intSmokes.length = 0; bubbleSprites.length = 0; burstSprites.length = 0;
    for (const d of disposables) d.dispose(); disposables.length = 0;
    cb.onSound?.('stopAllCutscene', 150);
  }

  return { start, skip, update, isActive: () => active, getBeat: () => beat, reset: cleanup, dispose: () => { cleanup(); sprites.dispose(); } };
}
