import * as THREE from 'three';
import { acquireCutsceneSprites } from '../cutscenes/cutsceneSprites.ts';
import type { LightPool } from './lightPool.ts';

export interface DeployCutsceneState { active: boolean; beat: 1 | 2; progress: number; elapsed: number; }
export interface DeployCutsceneCallbacks {
  onComplete: () => void;
  onBeatChange?: (beat: 1 | 2) => void;
  onSound?: (kind: string, arg?: any) => void;
}

const BEAT_1_END = 1.7;
const TOTAL_DUR = 3.8;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _uwColor = new THREE.Color(0x064457);

/**
 * Polished 3.8s `GRAB GEAR & EXIT` Launch Cutscene:
 * - Beat 1 (0.0-1.7s): Dramatic low-angle tracking camera inside the REAL smoky,
 *   red-alarm Submarine Control Room with lit weapon rack, 4 crew grabbing rifles & sprinting aft.
 * - Beat 2 (1.7-3.8s): Underwater side-tracking camera outside the recessed Aft Escape Bay
 *   as hatch doors slide open in a burst of bubbles and 4 yellow SDVs bank toward the target ship.
 */
export function createDeployCutscene(
  scene: THREE.Scene,
  sub: any,
  cb: DeployCutsceneCallbacks,
  lightPool?: LightPool,
  interiorScene?: THREE.Scene | null
) {
  const sprites = acquireCutsceneSprites();
  let active = false, elapsed = 0, beat: 1 | 2 = 1;
  let savedSubVis = true, savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let savedSubY = 0, savedSubDepth = 0, nextBootAt = 0, didRifle = false, didBolt = false, didLaunchSfx = false;
  let targetShip: any = null;

  let intGroup: THREE.Group | null = null, launchGroup: THREE.Group | null = null;
  let interiorCrew: THREE.Group[] = [], riflesOnRack: THREE.Mesh[] = [];
  let sdvRiders: Array<{ root: THREE.Group; prop: THREE.Mesh }> = [];
  let bubbles: THREE.InstancedMesh | null = null;
  const intFlames: THREE.Sprite[] = [], intSmokes: THREE.Sprite[] = [];
  const disposables: any[] = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  function buildCrewFigure(suitMat: THREE.Material, gearMat: THREE.Material, visorMat: THREE.Material, rifleGeo: THREE.BufferGeometry) {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(trk(new THREE.BoxGeometry(0.40, 0.56, 0.24)), suitMat); torso.position.y = 1.06;
    const legs = new THREE.Mesh(trk(new THREE.BoxGeometry(0.30, 0.72, 0.22)), suitMat); legs.position.y = 0.42;
    const head = new THREE.Mesh(trk(new THREE.SphereGeometry(0.15, 10, 8)), gearMat); head.position.y = 1.52;
    const visor = new THREE.Mesh(trk(new THREE.BoxGeometry(0.20, 0.06, 0.05)), visorMat); visor.position.set(0, 1.53, 0.13);
    const rifle = new THREE.Mesh(rifleGeo, gearMat); rifle.position.set(0.19, 1.04, 0.28); rifle.rotation.x = 0.16;
    g.add(torso, legs, head, visor, rifle);
    g.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    return g;
  }

  function buildRigs() {
    const steelMat = trk(new THREE.MeshStandardMaterial({ color: 0x3b4d61, roughness: 0.42, metalness: 0.78 }));
    const suitMat = trk(new THREE.MeshStandardMaterial({ color: 0x1e3a52, roughness: 0.56, metalness: 0.22 }));
    const gearMat = trk(new THREE.MeshStandardMaterial({ color: 0x151d26, roughness: 0.46, metalness: 0.58 }));
    const visorMat = trk(new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
    const sdvMat = trk(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.34, emissive: 0x78350f, emissiveIntensity: 0.42 }));
    const lampMat = trk(new THREE.MeshBasicMaterial({ color: 0xe8fbff }));
    const rifleGeo = trk(new THREE.BoxGeometry(0.065, 0.11, 0.68));

    // Beat 1 props mounted directly inside the REAL Control Room (no fake dark-red flat box wall!)
    intGroup = new THREE.Group(); intGroup.name = 'deploy_interior_props';
    const rack = new THREE.Mesh(trk(new THREE.BoxGeometry(0.22, 1.35, 1.85)), gearMat); rack.position.set(-1.95, 1.02, -0.3);
    const rackGlow = new THREE.Mesh(trk(new THREE.BoxGeometry(0.05, 0.08, 1.55)), trk(new THREE.MeshBasicMaterial({ color: 0xffb347 })));
    rackGlow.position.set(-1.82, 1.68, -0.3);
    intGroup.add(rack, rackGlow);
    riflesOnRack = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(rifleGeo, steelMat); r.position.set(-1.80, 1.08, -0.95 + i * 0.44); r.rotation.x = Math.PI * 0.5;
      intGroup.add(r); riflesOnRack.push(r);
    }
    interiorCrew = [];
    for (let i = 0; i < 4; i++) {
      const c = buildCrewFigure(suitMat, gearMat, visorMat, rifleGeo);
      c.position.set(-0.85 + (i % 2) * 1.1, 0.02, -1.6 + i * 0.65);
      intGroup.add(c); interiorCrew.push(c);
    }
    intFlames.length = 0; intSmokes.length = 0;
    for (let i = 0; i < 8; i++) {
      const fMat = trk(new THREE.SpriteMaterial({ map: sprites.flame, color: 0xff922b, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false }));
      const f = new THREE.Sprite(fMat); f.position.set(i % 2 === 0 ? -1.55 : 1.55, 1.45 + (i % 3) * 0.5, -3.2 + (i % 4) * 1.1); f.scale.set(0.85, 1.2, 1);
      intGroup.add(f); intFlames.push(f);
      const sMat = trk(new THREE.SpriteMaterial({ map: sprites.smoke, color: 0x22262c, transparent: true, opacity: 0.36, depthWrite: false }));
      const s = new THREE.Sprite(sMat); s.position.set((i % 2 === 0 ? -1.1 : 1.1), 2.1, -2.5 + i * 0.55); s.scale.set(1.6, 1.6, 1);
      intGroup.add(s); intSmokes.push(s);
    }
    (interiorScene || scene).add(intGroup);

    // Beat 2: Underwater Aft Escape Bay SDV launch
    launchGroup = new THREE.Group(); launchGroup.name = 'deploy_sdv_launch';
    const hullGeo = trk(new THREE.CapsuleGeometry(0.25, 1.28, 5, 8)); hullGeo.rotateX(Math.PI / 2);
    const diverGeo = trk(new THREE.BoxGeometry(0.30, 0.26, 0.70));
    const helmGeo = trk(new THREE.SphereGeometry(0.15, 8, 6));
    const propGeo = trk(new THREE.BoxGeometry(0.44, 0.08, 0.08));
    const lampGeo = trk(new THREE.SphereGeometry(0.11, 8, 6));
    sdvRiders = [];
    for (let i = 0; i < 4; i++) {
      const rg = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, sdvMat);
      const diver = new THREE.Mesh(diverGeo, suitMat); diver.position.set(0, 0.25, -0.1);
      const helm = new THREE.Mesh(helmGeo, gearMat); helm.position.set(0, 0.42, 0.22);
      const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(0, 0.06, 0.84);
      const prop = new THREE.Mesh(propGeo, lampMat); prop.position.set(0, 0, -0.86);
      rg.add(hull, diver, helm, lamp, prop);
      rg.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
      launchGroup.add(rg); sdvRiders.push({ root: rg, prop });
    }
    const bGeo = trk(new THREE.SphereGeometry(0.10, 5, 4));
    const bMat = trk(new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.45, depthWrite: false }));
    bubbles = new THREE.InstancedMesh(bGeo, bMat, 56); bubbles.frustumCulled = false; launchGroup.add(bubbles);
    launchGroup.visible = false;
    scene.add(launchGroup);
  }

  function start(nextTargetShip?: any): void {
    cleanup(); active = true; elapsed = 0; beat = 1; targetShip = nextTargetShip || null;
    nextBootAt = 0.22; didRifle = false; didBolt = false; didLaunchSfx = false;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (sub?.parts?.root) {
      savedSubVis = sub.parts.root.visible; savedSubY = sub.parts.root.position.y; savedSubDepth = sub.state.depth || 0;
      sub.parts.root.visible = true;
      sub.parts.root.position.y = Math.min(-4.2, sub.parts.root.position.y);
      sub.parts.escapeBay?.reset?.();
    }
    buildRigs();
    cb.onSound?.('fireStart', 0.22);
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
      beat = nextBeat;
      cb.onBeatChange?.(beat);
      if (beat === 2 && !didLaunchSfx) {
        didLaunchSfx = true;
        cb.onSound?.('fireStop', 120);
        cb.onSound?.('hatch');
        cb.onSound?.('floodWhoosh');
        cb.onSound?.('sdvHum');
      }
    }

    if (beat === 1) {
      const u = elapsed / BEAT_1_END;
      intGroup.visible = true; launchGroup.visible = false;
      if (!didRifle && u > 0.14) { didRifle = true; cb.onSound?.('reload', 0); }
      if (!didBolt && u > 0.42) { didBolt = true; cb.onSound?.('boltRack'); }
      if (elapsed >= nextBootAt) { nextBootAt = elapsed + 0.26; cb.onSound?.('bootStep'); }
      for (let i = 0; i < 4; i++) {
        riflesOnRack[i].visible = u < 0.20 + i * 0.08;
        const c = interiorCrew[i], march = Math.max(0, (u - 0.12 - i * 0.05) / 0.88);
        c.position.set(THREE.MathUtils.lerp(-0.95 + (i % 2) * 1.35, (i - 1.5) * 0.36, march), 0.02 + Math.abs(Math.sin(elapsed * 12 + i)) * 0.06, THREE.MathUtils.lerp(-1.9 + i * 0.42, 4.1, march));
        c.rotation.y = 0;
      }
      for (let i = 0; i < intFlames.length; i++) {
        const flick = 0.8 + Math.sin(elapsed * 19 + i * 1.7) * 0.22;
        intFlames[i].scale.set(0.85 * flick, 1.25 * flick, 1);
      }
      for (let i = 0; i < intSmokes.length; i++) {
        intSmokes[i].position.y = 1.65 + ((elapsed * 0.65 + i * 0.14) % 1) * 1.8;
      }
      const cam = interiorCam || camera;
      cam.position.set(THREE.MathUtils.lerp(1.05, 0.25, u) + Math.sin(elapsed * 32) * 0.015, THREE.MathUtils.lerp(0.88, 1.18, u), THREE.MathUtils.lerp(2.75, 0.65, u));
      cam.lookAt(-0.1, 1.25, -2.4 + u * 2.2);
      cam.fov = 60; cam.updateProjectionMatrix();
    } else {
      const u = (elapsed - BEAT_1_END) / (TOTAL_DUR - BEAT_1_END);
      intGroup.visible = false; launchGroup.visible = true;
      if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.013; }
      if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
      if (sub?.parts?.escapeBay) sub.parts.escapeBay.setDoorOpen(Math.min(1, u * 2.4));
      const subY = sub?.parts?.root ? sub.parts.root.position.y : subPos.y;
      const fwdX = -Math.sin(subHeading), fwdZ = -Math.cos(subHeading), rX = Math.cos(subHeading), rZ = -Math.sin(subHeading);
      const bankYaw = targetShip ? Math.atan2(targetShip.x - subPos.x, targetShip.z - subPos.z) : subHeading + Math.PI;
      if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.position.set(subPos.x - fwdX * 3 + rX * 3, subY + 5.2, subPos.z - fwdZ * 3 + rZ * 3); lightPool.sdvLamp.intensity = 4.6; }
      for (let i = 0; i < 4; i++) {
        const sr = sdvRiders[i], dist = Math.max(0, u * 18 - i * 1.4), side = (i - 1.5) * 1.45;
        const turnU = THREE.MathUtils.smoothstep(u, 0.35, 1.0);
        const curYaw = THREE.MathUtils.lerp(subHeading + Math.PI, bankYaw, turnU);
        sr.root.position.set(subPos.x - fwdX * (2.2 - dist * 0.5) + rX * (side + turnU * 2.8), subY + 3.9 + Math.min(2.2, u * 2.8) - dist * 0.14, subPos.z - fwdZ * (2.2 - dist * 0.5) + rZ * (side + turnU * 2.8));
        sr.root.rotation.set(0.14, curYaw, -turnU * 0.24);
        sr.prop.rotation.z += dt * 26;
      }
      if (bubbles) {
        _q.identity();
        for (let i = 0; i < 56; i++) {
          const p = (elapsed * 1.55 + i / 56) % 1, rider = sdvRiders[i % 4].root.position;
          _v.set(rider.x + Math.sin(i * 4.7) * 0.85, rider.y + p * 2.3, rider.z + Math.cos(i * 3.9) * 0.85);
          _s.setScalar((1 - p) * 1.1); _m4.compose(_v, _q, _s); bubbles.setMatrixAt(i, _m4);
        }
        bubbles.instanceMatrix.needsUpdate = true;
      }
      _pos.set(subPos.x + rX * (11.5 - u * 2.5) - fwdX * 6.8, subY + 5.8 - u * 1.4, subPos.z + rZ * (11.5 - u * 2.5) - fwdZ * 6.8);
      _look.set(subPos.x - fwdX * (1.0 - u * 4.5), subY + 3.8, subPos.z - fwdZ * (1.0 - u * 4.5));
      camera.position.copy(_pos); camera.lookAt(_look); camera.fov = 54; camera.updateProjectionMatrix();
    }
    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  function cleanup(): void {
    active = false; elapsed = 0; beat = 1; targetShip = null;
    if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    if (sub?.parts?.root) { sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubY; sub.state.depth = savedSubDepth; sub.parts.escapeBay?.reset?.(); }
    if (intGroup) { (intGroup.parent || scene).remove(intGroup); intGroup = null; }
    if (launchGroup) { scene.remove(launchGroup); launchGroup = null; }
    if (bubbles) { bubbles.dispose(); bubbles = null; }
    interiorCrew.length = 0; riflesOnRack.length = 0; sdvRiders.length = 0; intFlames.length = 0; intSmokes.length = 0;
    for (const d of disposables) d.dispose(); disposables.length = 0;
    cb.onSound?.('stopAllCutscene', 150);
  }

  return {
    start, skip, update, isActive: () => active, getBeat: () => beat,
    reset: cleanup, dispose: () => { cleanup(); sprites.dispose(); },
  };
}
