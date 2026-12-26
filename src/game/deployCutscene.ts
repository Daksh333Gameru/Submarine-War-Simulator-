import * as THREE from 'three';
import type { LightPool } from './lightPool.ts';

export interface DeployCutsceneState { active: boolean; beat: 1 | 2; progress: number; elapsed: number; }
export interface DeployCutsceneCallbacks { onComplete: () => void; onBeatChange?: (beat: 1 | 2) => void; }

const BEAT_1_END = 1.8;
const TOTAL_DUR = 3.8;
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _uwColor = new THREE.Color(0x064457);

/**
 * Self-contained, well-lit ~3.8s `GRAB GEAR & EXIT` Launch Cutscene (zero empty void):
 * - Beat 1 (0..1.8s): Red-alert steel compartment with weapon rack & 4 crewmates grabbing rifles toward the escape hatch.
 * - Beat 2 (1.8..3.8s): Exterior underwater view of the submarine's open Aft Escape Bay as all 4 crew launch out on lit SDV scooters with spinning props & bubbles.
 */
export function createDeployCutscene(scene: THREE.Scene, sub: any, cb: DeployCutsceneCallbacks, lightPool?: LightPool) {
  let active = false, elapsed = 0, beat: 1 | 2 = 1;
  let savedSubVis = true, savedFogColor: THREE.Color | null = null, savedFogDensity = 0.001, savedBg: THREE.Color | null = null;
  let savedSubY = 0, savedSubDepth = 0;

  let rigRoot: THREE.Group | null = null, bayGroup: THREE.Group | null = null, launchGroup: THREE.Group | null = null;
  let interiorCrew: THREE.Group[] = [], riflesOnRack: THREE.Mesh[] = [], sdvRiders: Array<{ root: THREE.Group; prop: THREE.Mesh }> = [];
  let bubbles: THREE.InstancedMesh | null = null;
  const disposables: any[] = [];
  const trk = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  function buildCrewFigure(suitMat: THREE.Material, gearMat: THREE.Material, visorMat: THREE.Material, rifleGeo: THREE.BufferGeometry, withRifle: boolean) {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(trk(new THREE.BoxGeometry(0.42, 0.56, 0.24)), suitMat); torso.position.y = 1.08;
    const legs = new THREE.Mesh(trk(new THREE.BoxGeometry(0.32, 0.72, 0.22)), suitMat); legs.position.y = 0.44;
    const head = new THREE.Mesh(trk(new THREE.SphereGeometry(0.16, 10, 8)), gearMat); head.position.y = 1.54;
    const visor = new THREE.Mesh(trk(new THREE.BoxGeometry(0.22, 0.07, 0.06)), visorMat); visor.position.set(0, 1.55, 0.14);
    g.add(torso, legs, head, visor);
    if (withRifle) { const r = new THREE.Mesh(rifleGeo, gearMat); r.position.set(0.18, 1.08, 0.28); g.add(r); }
    g.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
    return g;
  }

  function buildRig() {
    rigRoot = new THREE.Group(); rigRoot.name = 'deploy_cutscene_rig';
    const steelMat = trk(new THREE.MeshBasicMaterial({ color: 0x22303e, fog: false }));
    const wallMat = trk(new THREE.MeshBasicMaterial({ color: 0x3a181e, side: THREE.DoubleSide, fog: false }));
    const ribMat = trk(new THREE.MeshBasicMaterial({ color: 0x4f2428, fog: false }));
    const redStripMat = trk(new THREE.MeshBasicMaterial({ color: 0xff4433, fog: false }));
    const hatchGlowMat = trk(new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false }));
    const suitMat = trk(new THREE.MeshStandardMaterial({ color: 0x264866, roughness: 0.58, metalness: 0.25, emissive: 0x2b0b0e, emissiveIntensity: 0.45, fog: false }));
    const gearMat = trk(new THREE.MeshStandardMaterial({ color: 0x16202c, roughness: 0.45, metalness: 0.58, emissive: 0x1f0a0c, emissiveIntensity: 0.35, fog: false }));
    const visorMat = trk(new THREE.MeshBasicMaterial({ color: 0x7dd3fc, fog: false }));
    const sdvMat = trk(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.32, emissive: 0x78350f, emissiveIntensity: 0.5 }));
    const lampMat = trk(new THREE.MeshBasicMaterial({ color: 0xe0f7ff, fog: false }));
    const rifleGeo = trk(new THREE.BoxGeometry(0.07, 0.11, 0.68));

    // Beat 1: Self-lit Red-Alert Interior Escape Bay (elevated at y=+85 isolated from water/fog)
    bayGroup = new THREE.Group(); bayGroup.position.set(0, 85, 0);
    const box = new THREE.Mesh(trk(new THREE.BoxGeometry(4.6, 3.2, 9.4)), wallMat); box.position.y = 1.6;
    const floor = new THREE.Mesh(trk(new THREE.BoxGeometry(4.6, 0.12, 9.4)), steelMat); floor.position.y = 0.06;
    bayGroup.add(box, floor);
    for (let z = -3.6; z <= 3.6; z += 1.8) {
      const rib = new THREE.Mesh(trk(new THREE.BoxGeometry(4.4, 0.16, 0.18)), ribMat); rib.position.set(0, 3.06, z);
      const strip = new THREE.Mesh(trk(new THREE.BoxGeometry(1.4, 0.06, 0.08)), redStripMat); strip.position.set(0, 2.95, z);
      bayGroup.add(rib, strip);
    }
    // Glowing blue wet escape hatch at far end (z = -4.5)
    const hatch = new THREE.Mesh(trk(new THREE.CylinderGeometry(0.85, 0.85, 0.16, 16)), hatchGlowMat);
    hatch.rotation.x = Math.PI / 2; hatch.position.set(0, 1.35, -4.55); bayGroup.add(hatch);
    // Steel weapon rack along left wall with 4 carbines
    const rack = new THREE.Mesh(trk(new THREE.BoxGeometry(0.28, 1.5, 2.4)), gearMat); rack.position.set(-2.05, 1.05, 0.4); bayGroup.add(rack);
    riflesOnRack = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(rifleGeo, steelMat); r.position.set(-1.88, 1.15, -0.45 + i * 0.56); r.rotation.x = Math.PI * 0.5;
      bayGroup.add(r); riflesOnRack.push(r);
    }
    interiorCrew = [];
    for (let i = 0; i < 4; i++) {
      const c = buildCrewFigure(suitMat, gearMat, visorMat, rifleGeo, true);
      c.position.set(-0.95 + (i % 2) * 1.15, 0.12, 1.5 - i * 0.9);
      bayGroup.add(c); interiorCrew.push(c);
    }
    rigRoot.add(bayGroup);

    // Beat 2: 4 visible SDV dive scooters + divers launching straight out of the submarine's open Escape Bay
    launchGroup = new THREE.Group();
    const hullGeo = trk(new THREE.CapsuleGeometry(0.26, 1.3, 5, 8)); hullGeo.rotateX(Math.PI / 2);
    const diverGeo = trk(new THREE.BoxGeometry(0.32, 0.28, 0.72));
    const helmGeo = trk(new THREE.SphereGeometry(0.16, 8, 6));
    const propGeo = trk(new THREE.BoxGeometry(0.46, 0.08, 0.08));
    const lampGeo = trk(new THREE.SphereGeometry(0.11, 8, 6));
    sdvRiders = [];
    for (let i = 0; i < 4; i++) {
      const rg = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, sdvMat);
      const diver = new THREE.Mesh(diverGeo, suitMat); diver.position.set(0, 0.26, -0.1);
      const helm = new THREE.Mesh(helmGeo, gearMat); helm.position.set(0, 0.44, 0.24);
      const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(0, 0.06, 0.86);
      const prop = new THREE.Mesh(propGeo, lampMat); prop.position.set(0, 0, -0.88);
      rg.add(hull, diver, helm, lamp, prop);
      rg.traverse((o) => { if ((o as any).isMesh) o.frustumCulled = false; });
      launchGroup.add(rg); sdvRiders.push({ root: rg, prop });
    }
    const bGeo = trk(new THREE.SphereGeometry(0.11, 5, 4));
    const bMat = trk(new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.48, depthWrite: false }));
    bubbles = new THREE.InstancedMesh(bGeo, bMat, 48); bubbles.frustumCulled = false; launchGroup.add(bubbles);
    rigRoot.add(launchGroup);
    scene.add(rigRoot);
  }

  function start(): void {
    cleanup(); active = true; elapsed = 0; beat = 1;
    if (scene.fog) { savedFogColor = (scene.fog as THREE.FogExp2).color.clone(); savedFogDensity = (scene.fog as THREE.FogExp2).density; }
    if (scene.background instanceof THREE.Color) savedBg = scene.background.clone();
    if (sub?.parts?.root) {
      savedSubVis = sub.parts.root.visible; savedSubY = sub.parts.root.position.y; savedSubDepth = sub.state.depth || 0;
      sub.parts.root.visible = true;
      sub.parts.root.position.y = Math.min(-4.2, sub.parts.root.position.y);
      sub.parts.escapeBay?.reset?.();
    }
    buildRig();
    cb.onBeatChange?.(1);
  }

  function skip(): void { if (!active) return; const done = cb.onComplete; cleanup(); done(); }

  function update(rawDt: number, camera: THREE.PerspectiveCamera, subPos: THREE.Vector3, subHeading: number): DeployCutsceneState {
    if (!active || !rigRoot || !bayGroup || !launchGroup) return { active: false, beat: 1, progress: 1, elapsed };
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    elapsed += dt;
    if (elapsed >= TOTAL_DUR) { const done = cb.onComplete; cleanup(); done(); return { active: false, beat: 2, progress: 1, elapsed }; }

    const nextBeat: 1 | 2 = elapsed < BEAT_1_END ? 1 : 2;
    if (nextBeat !== beat) { beat = nextBeat; cb.onBeatChange?.(beat); }

    if (beat === 1) {
      const u = elapsed / BEAT_1_END;
      bayGroup.visible = true; launchGroup.visible = false;
      if (scene.fog) (scene.fog as THREE.FogExp2).density = 0.001;
      if (scene.background instanceof THREE.Color) scene.background.setHex(0x140b0e);
      if (lightPool) { lightPool.alarmGlow.color.setHex(0xff3828); lightPool.alarmGlow.position.set(0, 87.2, 0.2); lightPool.alarmGlow.intensity = 6.5 + Math.sin(elapsed * 12) * 2.5; }
      for (let i = 0; i < 4; i++) {
        riflesOnRack[i].visible = u < 0.28 + i * 0.08;
        const c = interiorCrew[i], march = Math.max(0, (u - 0.15 - i * 0.06) / 0.85);
        c.position.set(THREE.MathUtils.lerp(-1.1 + (i % 2) * 1.4, (i - 1.5) * 0.38, march), 0.12 + Math.abs(Math.sin(elapsed * 10 + i)) * 0.06, THREE.MathUtils.lerp(1.4 - i * 0.55, -3.9, march));
        c.rotation.y = Math.PI;
      }
      camera.position.set(THREE.MathUtils.lerp(1.2, 0.3, u), 86.45, THREE.MathUtils.lerp(3.8, 1.4, u));
      camera.lookAt(0, 86.1, -3.8);
      camera.fov = 58; camera.updateProjectionMatrix();
    } else {
      const u = (elapsed - BEAT_1_END) / (TOTAL_DUR - BEAT_1_END);
      bayGroup.visible = false; launchGroup.visible = true;
      if (scene.fog) { (scene.fog as THREE.FogExp2).color.copy(_uwColor); (scene.fog as THREE.FogExp2).density = 0.014; }
      if (scene.background instanceof THREE.Color) scene.background.copy(_uwColor);
      if (sub?.parts?.escapeBay) sub.parts.escapeBay.setDoorOpen(Math.min(1, u * 2.2));
      const subY = sub?.parts?.root ? sub.parts.root.position.y : subPos.y;
      const fwdX = -Math.sin(subHeading), fwdZ = -Math.cos(subHeading), rX = Math.cos(subHeading), rZ = -Math.sin(subHeading);
      if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.position.set(subPos.x - fwdX * 4 + rX * 3, subY + 5.5, subPos.z - fwdZ * 4 + rZ * 3); lightPool.sdvLamp.intensity = 4.2; }
      for (let i = 0; i < 4; i++) {
        const sr = sdvRiders[i], dist = Math.max(0, u * 16 - i * 1.4);
        const side = (i - 1.5) * 1.6;
        sr.root.position.set(subPos.x - fwdX * (2.6 - dist * 0.45) + rX * side, subY + 4.1 + Math.min(2.0, u * 2.4) - dist * 0.25, subPos.z - fwdZ * (2.6 - dist * 0.45) + rZ * side);
        sr.root.rotation.set(0.18, subHeading + Math.PI, 0);
        sr.prop.rotation.z += dt * 24;
      }
      if (bubbles) {
        _q.identity();
        for (let i = 0; i < 48; i++) {
          const p = (elapsed * 1.4 + i / 48) % 1, rider = sdvRiders[i % 4].root.position;
          _v.set(rider.x + Math.sin(i * 4.7) * 0.9, rider.y + p * 2.2, rider.z + Math.cos(i * 3.9) * 0.9);
          _s.setScalar((1 - p) * 1.15); _m4.compose(_v, _q, _s); bubbles.setMatrixAt(i, _m4);
        }
        bubbles.instanceMatrix.needsUpdate = true;
      }
      _pos.set(subPos.x + rX * (12.5 - u * 3.0) - fwdX * 7.5, subY + 6.4 - u * 1.8, subPos.z + rZ * (12.5 - u * 3.0) - fwdZ * 7.5);
      _look.set(subPos.x - fwdX * (1.2 - u * 5.0), subY + 3.8, subPos.z - fwdZ * (1.2 - u * 5.0));
      camera.position.copy(_pos); camera.lookAt(_look); camera.fov = 54; camera.updateProjectionMatrix();
    }
    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  function cleanup(): void {
    active = false; elapsed = 0; beat = 1;
    if (lightPool) { lightPool.alarmGlow.intensity = 0; lightPool.sdvLamp.intensity = 0; }
    if (savedFogColor && scene.fog) { (scene.fog as THREE.FogExp2).color.copy(savedFogColor); (scene.fog as THREE.FogExp2).density = savedFogDensity; savedFogColor = null; }
    if (savedBg && scene.background instanceof THREE.Color) { scene.background.copy(savedBg); savedBg = null; }
    if (sub?.parts?.root) { sub.parts.root.visible = savedSubVis; sub.parts.root.position.y = savedSubY; sub.state.depth = savedSubDepth; sub.parts.escapeBay?.reset?.(); }
    if (rigRoot) { scene.remove(rigRoot); rigRoot = null; bayGroup = null; launchGroup = null; }
    if (bubbles) { bubbles.dispose(); bubbles = null; }
    interiorCrew.length = 0; riflesOnRack.length = 0; sdvRiders.length = 0;
    for (const d of disposables) d.dispose(); disposables.length = 0;
  }

  return { start, skip, update, isActive: () => active, reset: cleanup, dispose: cleanup };
}
