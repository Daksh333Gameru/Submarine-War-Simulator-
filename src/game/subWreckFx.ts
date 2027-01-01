import * as THREE from 'three';

const FIRE_COUNT = 28;
const SMOKE_COUNT = 36;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

function makeWhiteFlag(track: <T extends { dispose: () => void }>(x: T) => T, poleMat: THREE.Material, clothMat: THREE.Material) {
  const root = new THREE.Group(), pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 6)), poleMat); pole.position.y = 0.78;
  const finial = new THREE.Mesh(track(new THREE.SphereGeometry(0.03, 6, 6)), poleMat); finial.position.y = 1.56;
  const geo = track(new THREE.PlaneGeometry(0.86, 0.52, 7, 4));
  geo.translate(0.43, 0, 0);
  const posAttr = geo.attributes.position as THREE.BufferAttribute, baseZ = new Float32Array(posAttr.count), baseY = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) { baseZ[i] = posAttr.getZ(i); baseY[i] = posAttr.getY(i); }
  const cloth = new THREE.Mesh(geo, clothMat); cloth.position.set(0.01, 1.28, 0);
  root.add(pole, finial, cloth);
  return { root, posAttr, baseZ, baseY };
}

function makeBreakCap(radius: number, mat: THREE.Material, track: <T extends { dispose: () => void }>(x: T) => T) {
  const grp = new THREE.Group();
  const disc = new THREE.Mesh(track(new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, 0.25, 12)), mat);
  disc.rotation.x = Math.PI / 2;
  grp.add(disc);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const shard = new THREE.Mesh(track(new THREE.BoxGeometry(0.55 + (i % 2) * 0.35, 0.42, 0.85)), mat);
    shard.position.set(Math.cos(a) * radius * 0.65, Math.sin(a) * radius * 0.65, (i % 2 === 0 ? 1 : -1) * 0.22);
    shard.rotation.set(Math.sin(i * 2.1) * 0.45, Math.cos(i * 1.7) * 0.35, a);
    grp.add(shard);
  }
  return grp;
}

export interface SurrenderPack {
  bay: { root: THREE.Group; setDoorOpen: (u: number) => void; setVisible: (on: boolean) => void; reset: () => void };
  boat: { root: THREE.Group; anchors: readonly THREE.Vector3[]; propL: THREE.Mesh; propR: THREE.Mesh; setVisible: (on: boolean) => void; reset: () => void };
  flags: { roots: THREE.Group[]; update: (t: number) => void; setVisible: (on: boolean) => void };
  wreck: {
    root: THREE.Group;
    splitDone: () => boolean;
    triggerSplit: (pos: THREE.Vector3, heading: number, pitch: number, roll: number) => void;
    update: (dt: number, elapsed: number, tSinceBlast: number) => void;
    reset: () => void;
  };
  allRoots: THREE.Object3D[];
  dispose: () => void;
}

/** Pre-built Surrender pack: Escape Bay, 4-seat boat, 4 white flags, 3-piece wreck & pooled fire/smoke. */
export function createSurrenderPack(scene: THREE.Scene, subRoot: THREE.Object3D): SurrenderPack {
  const disposables: any[] = [];
  const track = <T extends { dispose: () => void }>(x: T): T => { disposables.push(x); return x; };

  const hullMat = track(new THREE.MeshStandardMaterial({ color: 0x2c3b4a, roughness: 0.48, metalness: 0.38 }));
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x16202a, roughness: 0.68, metalness: 0.48 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x455a6e, roughness: 0.40, metalness: 0.60 }));
  const charMat = track(new THREE.MeshStandardMaterial({ color: 0x101317, roughness: 0.94, metalness: 0.14 }));
  const orangeMat = track(new THREE.MeshStandardMaterial({ color: 0xd9791a, roughness: 0.46, metalness: 0.24 }));
  const keelMat = track(new THREE.MeshStandardMaterial({ color: 0x5c2724, roughness: 0.64, metalness: 0.18 }));
  const bronzeMat = track(new THREE.MeshStandardMaterial({ color: 0xdda95a, roughness: 0.22, metalness: 0.88 }));
  const glowMat = track(new THREE.MeshBasicMaterial({ color: 0xffc870 }));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0xc2cdd8, roughness: 0.38, metalness: 0.65 }));
  const clothMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x64748b, emissiveIntensity: 0.45, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide }));

  // 1. Aft Dorsal Escape Bay flush behind sail (sub-local z: -0.6 to +6.2, y base: 3.35)
  const bayRoot = new THREE.Group(); bayRoot.name = 'surrender_escape_bay'; bayRoot.position.set(0, 3.35, 2.8);
  const bayFloor = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.22, 6.8)), darkMat); bayFloor.position.y = 0.08;
  const wallL = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.55, 6.8)), hullMat); wallL.position.set(-1.38, 0.82, 0);
  const wallR = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.55, 6.8)), hullMat); wallR.position.set(1.38, 0.82, 0);
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 1.55, 0.28)), hullMat); backWall.position.set(0, 0.82, -3.26);
  const railL = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.12, 8.2)), steelMat); railL.position.set(-0.72, 0.22, 0.7);
  const railR = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.12, 8.2)), steelMat); railR.position.set(0.72, 0.22, 0.7);
  const bayLightBarL = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 5.2)), glowMat); bayLightBarL.position.set(-1.2, 1.28, 0.2);
  const bayLightBarR = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 5.2)), glowMat); bayLightBarR.position.set(1.2, 1.28, 0.2);
  const doorL = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.18, 6.55)), steelMat); doorL.position.set(-0.71, 1.62, 0.06);
  const doorR = new THREE.Mesh(track(new THREE.BoxGeometry(1.42, 0.18, 6.55)), steelMat); doorR.position.set(0.71, 1.62, 0.06);
  bayRoot.add(bayFloor, wallL, wallR, backWall, railL, railR, bayLightBarL, bayLightBarR, doorL, doorR);
  bayRoot.visible = false;
  subRoot.add(bayRoot);

  // 2. Rounded Tubular Inflatable Zodiac Rescue Raft (zero rectangular box hull)
  const boatRoot = new THREE.Group(); boatRoot.name = 'surrender_escape_boat';
  const zTubeMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.08 }));
  const zOrangeMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62, metalness: 0.10 }));
  const zCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.98, 0.36, 2.15), new THREE.Vector3(-1.08, 0.36, 0.4),
    new THREE.Vector3(-0.96, 0.38, -1.65), new THREE.Vector3(0, 0.46, -2.75),
    new THREE.Vector3(0.96, 0.38, -1.65), new THREE.Vector3(1.08, 0.36, 0.4),
    new THREE.Vector3(0.98, 0.36, 2.15),
  ]);
  const zTube = new THREE.Mesh(track(new THREE.TubeGeometry(zCurve, 32, 0.34, 12, false)), zTubeMat);
  const zFloor = new THREE.Mesh(track(new THREE.BoxGeometry(1.72, 0.14, 4.1)), darkMat); zFloor.position.set(0, 0.22, 0.12);
  const zBowCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.84, 12, 8)), zTubeMat); zBowCap.scale.set(1.08, 0.28, 1.02); zBowCap.position.set(0, 0.26, -1.92);
  const zTransom = new THREE.Mesh(track(new THREE.BoxGeometry(1.88, 0.56, 0.16)), steelMat); zTransom.position.set(0, 0.36, 2.12);
  const zBandL = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.14, 1.45)), zOrangeMat); zBandL.position.set(-1.34, 0.42, -0.35);
  const zBandR = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.14, 1.45)), zOrangeMat); zBandR.position.set(1.34, 0.42, -0.35);
  const zMotor = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.68, 0.42)), darkMat); zMotor.position.set(0, 0.48, 2.42);
  const propGeo = track(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 6)); propGeo.rotateX(Math.PI / 2);
  const propL = new THREE.Mesh(propGeo, steelMat); propL.position.set(-0.34, 0.18, 2.48);
  const propR = new THREE.Mesh(propGeo, steelMat); propR.position.set(0.34, 0.18, 2.48);
  boatRoot.add(zTube, zFloor, zBowCap, zTransom, zBandL, zBandR, zMotor, propL, propR);
  boatRoot.visible = false;
  scene.add(boatRoot);

  // Exact seated deck anchors for all 4 crewmates (local y=0.26 sits flush on raft floor)
  const anchors: readonly THREE.Vector3[] = [
    new THREE.Vector3(-0.46, 0.26, -1.18), // Port Bow — Helm
    new THREE.Vector3(0.46, 0.26, -1.18),  // Starboard Bow — Sonar
    new THREE.Vector3(-0.46, 0.26, 0.58),  // Port Aft — Torpedo
    new THREE.Vector3(0.46, 0.26, 0.58),   // Starboard Aft — Player Captain (Commander)
  ];

  // 3. 4 waving matte-white surrender flags mounted alongside the 4 crew anchors
  const flagItems = anchors.map((a) => {
    const f = makeWhiteFlag(track, poleMat, clothMat);
    f.root.position.set(a.x + (a.x < 0 ? -0.34 : 0.34), 0.36, a.z - 0.12);
    f.root.visible = false;
    boatRoot.add(f.root);
    return f;
  });

  // 4. 3 Matching Submarine Wreck Sections (Bow, Mid/Sail, Stern/Prop)
  const wreckRoot = new THREE.Group(); wreckRoot.visible = false; scene.add(wreckRoot);
  const bowGrp = new THREE.Group();
  const bowCyl = new THREE.Mesh(track(new THREE.CylinderGeometry(2.6, 3.08, 10.5, 18)), hullMat); bowCyl.rotation.x = Math.PI / 2; bowCyl.position.z = -14.75;
  const bowNose = new THREE.Mesh(track(new THREE.SphereGeometry(2.6, 16, 10)), hullMat); bowNose.scale.set(1, 0.96, 1.85); bowNose.position.z = -20.1;
  const bowDeck = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 0.9, 10.2)), darkMat); bowDeck.position.set(0, 2.75, -14.5);
  const bowCap = makeBreakCap(3.05, charMat, track); bowCap.position.z = -9.5;
  bowGrp.add(bowCyl, bowNose, bowDeck, bowCap);

  const midGrp = new THREE.Group();
  const midCyl = new THREE.Mesh(track(new THREE.CylinderGeometry(3.08, 3.08, 15.0, 18)), hullMat); midCyl.rotation.x = Math.PI / 2; midCyl.position.z = -2.0;
  const midDeck = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.95, 15.0)), darkMat); midDeck.position.set(0, 2.75, -2.0);
  const midSail = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 4.3, 7.2)), hullMat); midSail.position.set(0, 5.2, -5.8);
  const midLip = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.24, 4.4)), steelMat); midLip.position.set(0, 7.55, -6.4);
  const mastStub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.14, 1.9, 8)), steelMat); mastStub.position.set(0, 8.4, -6.6);
  const midCapF = makeBreakCap(3.08, charMat, track); midCapF.position.z = -9.5;
  const midCapA = makeBreakCap(3.06, charMat, track); midCapA.position.z = 5.5;
  midGrp.add(midCyl, midDeck, midSail, midLip, mastStub, midCapF, midCapA);

  const sternGrp = new THREE.Group();
  const sternCyl = new THREE.Mesh(track(new THREE.CylinderGeometry(3.0, 0.88, 17.5, 18)), hullMat); sternCyl.rotation.x = Math.PI / 2; sternCyl.position.z = 14.25;
  const sternKeel = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 0.72, 10.5)), keelMat); sternKeel.position.set(0, -2.4, 11.2);
  const vFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 4.5, 2.5)), hullMat); vFin.position.set(0, 0, 19.6);
  const hFin = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.22, 2.3)), hullMat); hFin.position.set(0, 0, 19.6);
  const propDisc = new THREE.Mesh(track(new THREE.CylinderGeometry(1.35, 1.35, 0.24, 12)), bronzeMat); propDisc.rotation.x = Math.PI / 2; propDisc.position.set(0, 0, 23.1);
  const sternCap = makeBreakCap(2.96, charMat, track); sternCap.position.z = 5.5;
  sternGrp.add(sternCyl, sternKeel, vFin, hFin, propDisc, sternCap);
  wreckRoot.add(bowGrp, midGrp, sternGrp);

  // Soft feathered blast flash sphere + rising fire flames & dark smoke puffs
  const blastMat = track(new THREE.MeshBasicMaterial({ color: 0xffc86b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const blastSphere = new THREE.Mesh(track(new THREE.SphereGeometry(5.5, 12, 10)), blastMat);
  blastSphere.visible = false; scene.add(blastSphere);

  const fireMat = track(new THREE.MeshBasicMaterial({ color: 0xff8524, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }));
  const fireMesh = new THREE.InstancedMesh(track(new THREE.SphereGeometry(0.9, 6, 5)), fireMat, FIRE_COUNT);
  fireMesh.frustumCulled = false; fireMesh.visible = false; scene.add(fireMesh);

  const smokeMat = track(new THREE.MeshBasicMaterial({ color: 0x22262b, transparent: true, opacity: 0.28, depthWrite: false }));
  const smokeMesh = new THREE.InstancedMesh(track(new THREE.SphereGeometry(1.15, 6, 5)), smokeMat, SMOKE_COUNT);
  smokeMesh.frustumCulled = false; smokeMesh.visible = false; scene.add(smokeMesh);

  let isSplit = false;
  const originPos = new THREE.Vector3();

  function triggerSplit(pos: THREE.Vector3, heading: number, pitch: number, roll: number) {
    isSplit = true; originPos.copy(pos);
    wreckRoot.position.copy(pos); wreckRoot.rotation.order = 'YXZ'; wreckRoot.rotation.set(pitch, heading, roll);
    bowGrp.position.set(0, 0, 0); bowGrp.rotation.set(0, 0, 0);
    midGrp.position.set(0, 0, 0); midGrp.rotation.set(0, 0, 0);
    sternGrp.position.set(0, 0, 0); sternGrp.rotation.set(0, 0, 0);
    wreckRoot.visible = true; blastSphere.visible = true; fireMesh.visible = true; smokeMesh.visible = true;
    blastSphere.position.set(pos.x, Math.max(0.8, pos.y + 3.2), pos.z);
  }

  function updateWreck(_dt: number, elapsed: number, tSinceBlast: number) {
    if (!isSplit) return;
    const u = Math.min(1, Math.max(0, tSinceBlast / 2.2));
    const ease = u * (2 - u);
    bowGrp.position.set(-ease * 0.9, -u * 3.8, -ease * 4.4);
    bowGrp.rotation.set(-ease * 0.34, ease * 0.08, ease * 0.14);
    midGrp.position.set(ease * 0.4, -u * 4.5, 0);
    midGrp.rotation.set(ease * 0.06, -ease * 0.06, ease * 0.28);
    sternGrp.position.set(ease * 0.8, -u * 3.2, ease * 4.8);
    sternGrp.rotation.set(ease * 0.26, -ease * 0.10, -ease * 0.12);

    const flashU = Math.min(1, tSinceBlast / 0.48);
    blastSphere.scale.setScalar(1.0 + flashU * 3.4);
    blastMat.opacity = Math.max(0, (1 - flashU) * 0.92);
    if (flashU >= 1) blastSphere.visible = false;

    _q.identity();
    for (let i = 0; i < FIRE_COUNT; i++) {
      const p = (elapsed * 1.45 + i / FIRE_COUNT) % 1;
      const spreadZ = (i % 3 - 1) * 7.8 + Math.sin(i * 4.1) * 2.2;
      _v.set(originPos.x + Math.sin(i * 3.3 + elapsed) * 2.1, Math.max(-0.5, originPos.y + 2.8 - u * 2.8 + p * 7.8), originPos.z + spreadZ);
      _s.setScalar((1 - p) * (1.25 - u * 0.35) * (0.85 + Math.sin(elapsed * 14 + i) * 0.15));
      _m4.compose(_v, _q, _s); fireMesh.setMatrixAt(i, _m4);
    }
    fireMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SMOKE_COUNT; i++) {
      const p = (elapsed * 0.55 + i / SMOKE_COUNT) % 1;
      const spreadZ = (i % 3 - 1) * 8.4 + Math.cos(i * 2.9) * 3.0;
      _v.set(originPos.x + Math.sin(i * 2.3) * 3.2 + p * 4.5, Math.max(0.2, originPos.y + 3.2 - u * 2.0 + p * 15.0), originPos.z + spreadZ);
      _s.setScalar((0.52 + p * 1.65) * (0.85 + Math.min(0.35, u)));
      _m4.compose(_v, _q, _s); smokeMesh.setMatrixAt(i, _m4);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
  }

  function resetWreck() {
    isSplit = false; wreckRoot.visible = false; blastSphere.visible = false; blastMat.opacity = 0;
    fireMesh.visible = false; smokeMesh.visible = false;
  }

  return {
    bay: { root: bayRoot, setDoorOpen: (u: number) => { doorL.position.x = -0.71 - u * 1.42; doorR.position.x = 0.71 + u * 1.42; }, setVisible: (on: boolean) => { bayRoot.visible = on; }, reset: () => { doorL.position.x = -0.71; doorR.position.x = 0.71; bayRoot.visible = false; } },
    boat: { root: boatRoot, anchors, propL, propR, setVisible: (on: boolean) => { boatRoot.visible = on; }, reset: () => { boatRoot.visible = false; } },
    flags: {
      roots: flagItems.map((f) => f.root),
      setVisible: (on: boolean) => { for (const f of flagItems) f.root.visible = on; },
      update: (t: number) => {
        for (let k = 0; k < flagItems.length; k++) {
          const f = flagItems[k], p = f.posAttr;
          for (let i = 0; i < p.count; i++) {
            const tx = p.getX(i) / 0.86;
            p.setZ(i, f.baseZ[i] + Math.sin(tx * 6.8 - t * 7.8 + k * 1.3) * 0.11 * tx);
            p.setY(i, f.baseY[i] + Math.cos(tx * 4.5 - t * 5.6 + k) * 0.025 * tx);
          }
          p.needsUpdate = true;
        }
      },
    },
    wreck: { root: wreckRoot, splitDone: () => isSplit, triggerSplit, update: updateWreck, reset: resetWreck },
    allRoots: [bayRoot, boatRoot, wreckRoot, blastSphere, fireMesh, smokeMesh],
    dispose() {
      if (bayRoot.parent) bayRoot.parent.remove(bayRoot);
      for (const r of [boatRoot, wreckRoot, blastSphere, fireMesh, smokeMesh]) scene.remove(r);
      fireMesh.dispose(); smokeMesh.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
