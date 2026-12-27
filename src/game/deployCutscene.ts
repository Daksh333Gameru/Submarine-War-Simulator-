import * as THREE from 'three';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';
import { createDiverRig, updateDiverAnim, releaseDiverSharedAssets, type DiverRig } from '../models/diverModel.ts';

export interface DeployCutsceneState { active: boolean; beat: 1 | 2; progress: number; elapsed: number; }
export interface DeployCutsceneCallbacks {
  onComplete: () => void;
  onBeatChange?: (beat: 1 | 2) => void;
  onSound?: (kind: string, arg?: any) => void;
}

const BEAT_1_END = 1.7;
const TOTAL_DUR = 3.8;
const BUBBLE_N = 44;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _uwColor = new THREE.Color(0x053d52);

/**
 * Polished 3.8s `GRAB GEAR & EXIT` Launch Cutscene:
 * - Beat 1 (0.0-1.7s): Real articulated naval crew meshes inside the burning Control Room
 *   grabbing rifles from the lit rack and sprinting aft AWAY from the corridor camera (zero clipping).
 * - Beat 2 (1.7-3.8s): Strictly UNDERWATER camera & submerged sub (y <= -6.5m). All 4 yellow SDVs
 *   launch aft/outward from the recessed Aft Escape Bay with soft translucent bubble sprite trails.
 */
export function createDeployCutscene(
  scene: THREE.Scene,
  sub: any,
  cb: DeployCutsceneCallbacks,
  lightPool?: LightPool,
  interiorScene?: THREE.Scene | null,
  warmup?: { acquire: (q: string) => any } | null,
  getQuality: () => string = () => 'high'
) {
  const sprites = acquireCutsceneSprites();
  let active = false, elapsed = 0, beat: 1 | 2 = 1;
  let savedSubVis = true, savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let savedSubY = 0, savedSubDepth = 0, nextBootAt = 0, didRifle = false, didBolt = false, didLaunchSfx = false;
  let targetShip: any = null;

  let intGroup: THREE.Group | null = null, launchGroup: THREE.Group | null = null;
  let riflesOnRack: THREE.Mesh[] = [], sdvRiders: Array<{ root: THREE.Group; prop: THREE.Mesh; diver: DiverRig }> = [];
  const bubbleSprites: Array<{ sp: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; sdvIdx: number }> = [];
  const intFlames: THREE.Sprite[] = [], intSmokes: THREE.Sprite[] = [];
  const realCrew: any[] = [];
  const attachedRifles: Array<{ parent: THREE.Object3D; mesh: THREE.Mesh }> = [];
  const savedCrew: Array<{ obj: THREE.Object3D; parent: THREE.Object3D | null; pos: THREE.Vector3; rot: THREE.Euler; vis: boolean }> = [];
  const disposables: any[] = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  function animateSprintPose(m: any, t: number, idx: number, hasRifle: boolean) {
    if (!m?.joints) return;
    const j = m.joints, stride = Math.sin(t * 13.5 + idx * 1.6);
    j.hips.position.y = 0.84 + Math.abs(stride) * 0.045;
    j.spine.rotation.set(0.22, stride * 0.10, 0); j.head.rotation.set(-0.14, 0, 0);
    j.leftLeg.hip.rotation.x = stride * 0.68; j.leftLeg.knee.rotation.x = Math.max(0, -stride) * 0.72;
    j.rightLeg.hip.rotation.x = -stride * 0.68; j.rightLeg.knee.rotation.x = Math.max(0, stride) * 0.72;
    if (hasRifle) {
      j.rightArm.shoulder.rotation.set(-0.95, -0.18, 0.14); j.rightArm.elbow.rotation.x = -0.82;
      j.leftArm.shoulder.rotation.set(-0.88, 0.34, -0.18); j.leftArm.elbow.rotation.x = -0.76;
    } else {
      j.leftArm.shoulder.rotation.set(-stride * 0.55, 0, -0.1); j.leftArm.elbow.rotation.x = -0.4;
      j.rightArm.shoulder.rotation.set(stride * 0.55, 0, 0.1); j.rightArm.elbow.rotation.x = -0.4;
    }
  }

  function buildRigs() {
    const steelMat = trk(new THREE.MeshStandardMaterial({ color: 0x3b4d61, roughness: 0.42, metalness: 0.78 }));
    const gearMat = trk(new THREE.MeshStandardMaterial({ color: 0x17202b, roughness: 0.46, metalness: 0.58 }));
    const sdvMat = trk(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.35, emissive: 0x78350f, emissiveIntensity: 0.38 }));
    const lampMat = trk(new THREE.MeshBasicMaterial({ color: 0xdffaff }));
    const rifleGeo = trk(new THREE.BoxGeometry(0.055, 0.095, 0.66));
    intGroup = new THREE.Group(); intGroup.name = 'deploy_interior_props';
    const rack = new THREE.Mesh(trk(new THREE.BoxGeometry(0.22, 1.32, 1.75)), gearMat); rack.position.set(-1.92, 1.0, -1.65);
    const rackGlow = new THREE.Mesh(trk(new THREE.BoxGeometry(0.04, 0.07, 1.48)), trk(new THREE.MeshBasicMaterial({ color: 0xffb347 })));
    rackGlow.position.set(-1.79, 1.66, -1.65); intGroup.add(rack, rackGlow);
    riflesOnRack = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(rifleGeo, steelMat); r.position.set(-1.76, 1.06, -2.28 + i * 0.42); r.rotation.x = Math.PI * 0.5;
      intGroup.add(r); riflesOnRack.push(r);
    }
    realCrew.length = 0; savedCrew.length = 0; attachedRifles.length = 0;
    const crewList = warmup?.acquire(getQuality())?.crew || [];
    for (let i = 0; i < Math.min(4, crewList.length); i++) {
      const m = crewList[i]; if (!m?.root) continue;
      savedCrew.push({ obj: m.root, parent: m.root.parent, pos: m.root.position.clone(), rot: m.root.rotation.clone(), vis: m.root.visible });
      intGroup.add(m.root); m.root.position.set(-1.15 + (i % 2) * 0.85, 0.0, -2.3 + i * 0.55); m.root.rotation.set(0, 0, 0); m.root.visible = true;
      const hr = new THREE.Mesh(rifleGeo, gearMat); hr.position.set(0.04, -0.22, 0.28); hr.rotation.set(0.18, 0, 0); hr.visible = false;
      m.joints.rightArm.elbow.add(hr); attachedRifles.push({ parent: m.joints.rightArm.elbow, mesh: hr }); realCrew.push(m);
    }

    intFlames.length = 0; intSmokes.length = 0;
    for (let i = 0; i < 6; i++) {
      const fMat = trk(new THREE.SpriteMaterial({ map: sprites.flame, color: 0xffa838, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false }));
      const f = new THREE.Sprite(fMat); f.position.set(i % 2 === 0 ? -1.62 : 1.62, 1.35 + (i % 3) * 0.55, -2.6 + (i % 3) * 1.45);
      f.scale.set(0.65, 1.25, 1); intGroup.add(f); intFlames.push(f);
      const sMat = trk(new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x22262c, transparent: true, opacity: 0.34, depthWrite: false }));
      const s = new THREE.Sprite(sMat); s.position.set(i % 2 === 0 ? -1.1 : 1.1, 2.3, -1.8 + i * 0.8);
      s.scale.set(1.9, 1.6, 1); intGroup.add(s); intSmokes.push(s);
    }
    (interiorScene || scene).add(intGroup);

    // Beat 2: Strictly UNDERWATER yellow SDVs + animated scuba divers & bubble trails
    launchGroup = new THREE.Group(); launchGroup.name = 'deploy_sdv_launch';
    const hullGeo = trk(new THREE.CapsuleGeometry(0.24, 1.22, 5, 8)); hullGeo.rotateX(Math.PI / 2);
    const handleGeo = trk(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 6)); handleGeo.rotateZ(Math.PI / 2);
    const propGeo = trk(new THREE.BoxGeometry(0.42, 0.07, 0.07));
    const lampGeo = trk(new THREE.SphereGeometry(0.10, 8, 6));
    sdvRiders = [];
    for (let i = 0; i < 4; i++) {
      const rg = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, sdvMat);
      const rearHandle = new THREE.Mesh(handleGeo, gearMat); rearHandle.position.set(0, 0.19, -0.56);
      const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(0, 0.06, 0.80);
      const prop = new THREE.Mesh(propGeo, lampMat); prop.position.set(0, 0, -0.82);
      const diver = createDiverRig(0.76);
      diver.root.position.set(0, 0.22, -0.88);
      rg.add(hull, rearHandle, lamp, prop, diver.root);
      rg.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
      launchGroup.add(rg); sdvRiders.push({ root: rg, prop, diver });
    }
    bubbleSprites.length = 0;
    for (let i = 0; i < BUBBLE_N; i++) {
      const bMat = trk(new THREE.SpriteMaterial({ map: sprites.bubble, color: 0xcffafe, transparent: true, opacity: 0.36, depthWrite: false }));
      const sp = new THREE.Sprite(bMat); sp.scale.set(0.22, 0.22, 1); sp.frustumCulled = false;
      launchGroup.add(sp);
      bubbleSprites.push({ sp, mat: bMat, phase: (i / BUBBLE_N), sdvIdx: i % 4 });
    }
    launchGroup.visible = false;
    scene.add(launchGroup);
  }

  function start(nextTargetShip?: any): void {
    cleanup(); active = true; elapsed = 0; beat = 1; targetShip = nextTargetShip || null;
    nextBootAt = 0.20; didRifle = false; didBolt = false; didLaunchSfx = false;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (sub?.parts?.root) {
      savedSubVis = sub.parts.root.visible; savedSubY = sub.parts.root.position.y; savedSubDepth = sub.state.depth || 0;
      sub.parts.root.visible = true;
      sub.parts.root.position.y = Math.min(-6.8, sub.parts.root.position.y);
      sub.parts.escapeBay?.reset?.();
    }
    buildRigs();
    cb.onSound?.('fireStart', 0.20);
    cb.onBeatChange?.(1);
  }

  function skip(): void { if (!active) return; const done = cb.onComplete; cleanup(); done(); }

  function update(rawDt: number, camera: THREE.PerspectiveCamera, subPos: THREE.Vector3, subHeading: number, interiorCam?: THREE.PerspectiveCamera | null): DeployCutsceneState {
    if (!active || !intGroup || !launchGroup) return { active: false, beat: 1, progress: 1, elapsed };
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    elapsed += dt;
    if (elapsed >= TOTAL_DUR) { const done = cb.onComplete; cleanup(); done(); return { active: false, beat: 2, progress: 1, elapsed }; }

    const nextBeat: 1 | 2 = elapsed < BEAT_1_END ? 1 : 2;
    if (nextBeat !== beat) {
      beat = nextBeat; cb.onBeatChange?.(beat);
      if (beat === 2 && !didLaunchSfx) {
        didLaunchSfx = true;
        cb.onSound?.('fireStop', 120); cb.onSound?.('hatch'); cb.onSound?.('floodWhoosh'); cb.onSound?.('sdvHum');
      }
    }

    if (beat === 1) {
      const u = elapsed / BEAT_1_END;
      intGroup.visible = true; launchGroup.visible = false;
      if (!didRifle && u > 0.14) { didRifle = true; cb.onSound?.('reload', 0); }
      if (!didBolt && u > 0.36) { didBolt = true; cb.onSound?.('boltRack'); }
      if (elapsed >= nextBootAt) { nextBootAt = elapsed + 0.24; cb.onSound?.('bootStep'); }
      for (let i = 0; i < 4; i++) {
        const grabbed = u >= 0.16 + i * 0.06;
        riflesOnRack[i].visible = !grabbed;
        if (attachedRifles[i]) attachedRifles[i].mesh.visible = grabbed;
        const c = realCrew[i];
        if (c?.root) {
          const march = Math.max(0, (u - 0.16 - i * 0.05) / 0.84);
          c.root.position.set(THREE.MathUtils.lerp(-1.12 + (i % 2) * 0.88, (i - 1.5) * 0.34, march), 0.0, THREE.MathUtils.lerp(-2.2 + i * 0.52, 4.1, march));
          c.root.rotation.y = 0;
          animateSprintPose(c, elapsed, i, grabbed);
        }
      }
      for (let i = 0; i < intFlames.length; i++) {
        const flick = 0.82 + Math.sin(elapsed * 21 + i * 1.9) * 0.2;
        intFlames[i].scale.set(0.58 * flick, 1.28 * flick, 1);
      }
      for (let i = 0; i < intSmokes.length; i++) intSmokes[i].position.y = 1.9 + ((elapsed * 0.45 + i * 0.16) % 1) * 1.5;
      // Camera positioned cleanly BACK in the corridor looking aft (+Z) — ZERO clipping!
      const cam = interiorCam || camera;
      cam.position.set(THREE.MathUtils.lerp(0.55, 0.22, u) + Math.sin(elapsed * 28) * 0.012, 1.52, THREE.MathUtils.lerp(-4.35, -3.15, u));
      cam.lookAt(0.0, 1.22, 3.8);
      cam.fov = 56; cam.updateProjectionMatrix();
    } else {
      // Strictly UNDERWATER Beat 2 (sub at y <= -6.8m, camera at y <= -3.2m, SDVs strictly <= -2.2m)
      const u = (elapsed - BEAT_1_END) / (TOTAL_DUR - BEAT_1_END);
      intGroup.visible = false; launchGroup.visible = true;
      if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.022; }
      if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
      const subY = Math.min(-6.8, sub?.parts?.root ? sub.parts.root.position.y : subPos.y);
      if (sub?.parts?.root) sub.parts.root.position.y = subY;
      if (sub?.parts?.escapeBay) sub.parts.escapeBay.setDoorOpen(Math.min(1, u * 2.6));
      const fwdX = -Math.sin(subHeading), fwdZ = -Math.cos(subHeading), rX = Math.cos(subHeading), rZ = -Math.sin(subHeading);
      const bankYaw = targetShip ? Math.atan2(targetShip.x - subPos.x, targetShip.z - subPos.z) : subHeading + Math.PI;
      if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.position.set(subPos.x - fwdX * 6 + rX * 4, subY + 4.2, subPos.z - fwdZ * 6 + rZ * 4); lightPool.sdvLamp.intensity = 5.0; }
      for (let i = 0; i < 4; i++) {
        const sr = sdvRiders[i], delay = i * 0.10, lu = Math.max(0, Math.min(1, (u - delay) / (1 - delay)));
        const aftDist = 2.8 + lu * 18.5; // Move strictly AFT (+Z local) away from conning tower!
        const turnU = THREE.MathUtils.smoothstep(lu, 0.35, 1.0);
        const side = (i - 1.5) * (0.95 + lu * 1.65) + turnU * 4.2;
        const y = Math.min(-2.2, subY + 3.6 + lu * 1.6 - Math.abs(i - 1.5) * 0.25);
        sr.root.position.set(subPos.x - fwdX * aftDist + rX * side, y, subPos.z - fwdZ * aftDist + rZ * side);
        sr.root.rotation.set(-0.08, THREE.MathUtils.lerp(subHeading + Math.PI, bankYaw, turnU), -turnU * 0.26);
        sr.prop.rotation.z += dt * 26;
        updateDiverAnim(sr.diver, 0.95, elapsed, i * 1.7);
      }
      for (let i = 0; i < bubbleSprites.length; i++) {
        const b = bubbleSprites[i], p = (elapsed * 1.45 + b.phase) % 1, rider = sdvRiders[b.sdvIdx].root.position;
        b.sp.position.set(rider.x + fwdX * (0.9 + p * 2.1) + Math.sin(i * 4.1) * 0.35, Math.min(-0.8, rider.y + p * 1.15), rider.z + fwdZ * (0.9 + p * 2.1) + Math.cos(i * 3.7) * 0.35);
        const sc = 0.14 + p * 0.20; b.sp.scale.set(sc, sc, 1); b.mat.opacity = (1 - p) * 0.38;
      }
      _pos.set(subPos.x + rX * (10.8 - u * 1.6) - fwdX * (9.5 + u * 5.0), Math.min(-3.2, subY + 3.8 + u * 0.4), subPos.z + rZ * (10.8 - u * 1.6) - fwdZ * (9.5 + u * 5.0));
      _look.set(subPos.x - fwdX * (4.8 + u * 9.5) + rX * (u * 2.0), Math.min(-2.6, subY + 3.5 + u * 0.8), subPos.z - fwdZ * (4.8 + u * 9.5) + rZ * (u * 2.0));
      camera.position.copy(_pos); camera.lookAt(_look); camera.fov = 52; camera.updateProjectionMatrix();
    }
    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  function cleanup(): void {
    active = false; elapsed = 0; beat = 1; targetShip = null;
    for (const ar of attachedRifles) { ar.parent.remove(ar.mesh); } attachedRifles.length = 0;
    for (const s of savedCrew) { if (s.parent) s.parent.add(s.obj); s.obj.position.copy(s.pos); s.obj.rotation.copy(s.rot); s.obj.visible = s.vis; }
    savedCrew.length = 0; realCrew.length = 0;
    if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    if (sub?.parts?.root) { sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubY; sub.state.depth = savedSubDepth; sub.parts.escapeBay?.reset?.(); }
    if (intGroup) { (intGroup.parent || scene).remove(intGroup); intGroup = null; }
    if (launchGroup) { scene.remove(launchGroup); launchGroup = null; for (let i = 0; i < sdvRiders.length; i++) releaseDiverSharedAssets(); }
    riflesOnRack.length = 0; sdvRiders.length = 0; intFlames.length = 0; intSmokes.length = 0; bubbleSprites.length = 0;
    for (const d of disposables) d.dispose(); disposables.length = 0;
    cb.onSound?.('stopAllCutscene', 150);
  }

  return { start, skip, update, isActive: () => active, getBeat: () => beat, reset: cleanup, dispose: () => { cleanup(); sprites.dispose(); } };
}
