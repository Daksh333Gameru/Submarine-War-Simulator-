import * as THREE from 'three';
import { getDeckMetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import { getVfxTierConfig } from '../fx/vfxQuality.ts';

export interface SubWreckSplit {
  root: THREE.Group;
  bowHalf: THREE.Group;
  sternHalf: THREE.Group;
  show: (origin: THREE.Vector3, heading: number) => void;
  update: (tSinceBlast: number, elapsed: number) => void;
  hide: () => void;
  dispose: () => void;
}

/**
 * Split-in-two battle-torn submarine wreckage: scorched navalPbr steel plates,
 * dark inner hull ribs, jagged ruptured breach glowing with embers, bent sail.
 */
export function createSubWreckSplit(): SubWreckSplit {
  const disposables: Array<{ dispose: () => void }> = [];
  const trk = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = 'sub_wreck_split';
  root.visible = false;

  const scorchMat = getHullSteelMat({ color: 0x202730, roughness: 0.88, metalness: 0.36 });
  const darkPlateMat = getDeckMetalMat({ color: 0x151a20, roughness: 0.92, metalness: 0.24 });
  const keelMat = trk(new THREE.MeshStandardMaterial({
    color: 0x3b1917, roughness: 0.85, metalness: 0.20,
  }));
  const bronzeMat = trk(new THREE.MeshStandardMaterial({
    color: 0x9b7236, roughness: 0.42, metalness: 0.82,
  }));
  const moltenMat = trk(new THREE.MeshStandardMaterial({
    color: 0xff5a1f, emissive: 0xff3b0a, emissiveIntensity: 2.6,
    roughness: 0.35, metalness: 0.1,
  }));

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0,
    parent: THREE.Object3D
  ) => {
    const m = new THREE.Mesh(trk(geo), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  // Builds a jagged torn steel breach rim with dark inner bulkhead ribs glowing molten inside
  const buildBreachRim = (parent: THREE.Object3D, zPos: number, dir: number) => {
    const core = add(new THREE.CylinderGeometry(2.55, 2.55, 0.45, 14), moltenMat, 0, 0, zPos, Math.PI / 2, 0, 0, parent);
    core.scale.set(0.95, 1.0, 0.95);
    add(new THREE.TorusGeometry(2.75, 0.34, 7, 16), darkPlateMat, 0, 0, zPos + dir * 0.18, 0, 0, 0, parent);
    add(new THREE.TorusGeometry(2.22, 0.20, 6, 12), darkPlateMat, 0, 0, zPos - dir * 0.38, 0, 0, 0, parent);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (dir > 0 ? 0.22 : 0);
      const len = 1.15 + (i % 3) * 0.55;
      const shard = add(
        new THREE.BoxGeometry(0.85 + (i % 2) * 0.38, 0.28, len),
        i % 3 === 0 ? darkPlateMat : scorchMat,
        Math.cos(a) * 2.55,
        Math.sin(a) * 2.55,
        zPos + dir * (len * 0.35),
        Math.sin(i * 1.9) * 0.45,
        Math.cos(i * 2.3) * 0.35,
        a + 0.2,
        parent
      );
      shard.rotation.z += Math.PI * 0.5;
    }
  };

  // --- FORWARD HALF (Bow + Bent Conning Tower + Molten Mid-Hull Breach) ---
  const bowHalf = new THREE.Group();
  bowHalf.name = 'sub_wreck_bow';
  add(new THREE.CylinderGeometry(2.7, 3.06, 17.2, 18), scorchMat, 0, 0, -10.8, Math.PI / 2, 0, 0, bowHalf);
  const nose = add(new THREE.SphereGeometry(2.7, 16, 10), scorchMat, 0, 0, -19.5, 0, 0, 0, bowHalf);
  nose.scale.set(1, 0.95, 1.75);
  add(new THREE.BoxGeometry(2.25, 0.85, 16.5), darkPlateMat, 0, 2.75, -10.6, 0, 0, 0, bowHalf);
  // Bent / crumpled conning tower
  const sail = new THREE.Group();
  sail.position.set(0.18, 3.2, -6.4);
  sail.rotation.set(0.18, 0.08, -0.26);
  add(new THREE.BoxGeometry(1.92, 4.1, 7.0), scorchMat, 0, 2.0, 0, 0, 0, 0, sail);
  add(new THREE.BoxGeometry(1.75, 0.24, 4.3), darkPlateMat, 0, 4.1, -0.4, 0, 0, 0, sail);
  add(new THREE.CylinderGeometry(0.10, 0.14, 2.2, 8), darkPlateMat, 0.1, 4.9, -0.9, 0.25, 0, -0.3, sail);
  bowHalf.add(sail);
  buildBreachRim(bowHalf, -2.0, 1);
  root.add(bowHalf);

  // --- AFT HALF (Stern + Stabilizers + Propeller + Molten Breach) ---
  const sternHalf = new THREE.Group();
  sternHalf.name = 'sub_wreck_stern';
  add(new THREE.CylinderGeometry(3.04, 0.82, 19.6, 18), scorchMat, 0, 0, 12.2, Math.PI / 2, 0, 0, sternHalf);
  add(new THREE.BoxGeometry(2.15, 0.8, 12.2), darkPlateMat, 0, 2.65, 8.8, 0, 0, 0, sternHalf);
  add(new THREE.BoxGeometry(0.88, 0.72, 12.0), keelMat, 0, -2.4, 9.5, 0, 0, 0, sternHalf);
  // Cruciform stern stabilizers & bronze propeller
  add(new THREE.BoxGeometry(0.24, 4.6, 2.5), scorchMat, 0, 0, 19.6, 0, 0, 0.12, sternHalf);
  add(new THREE.BoxGeometry(5.6, 0.22, 2.3), scorchMat, 0, 0, 19.6, 0.08, 0, 0, sternHalf);
  add(new THREE.CylinderGeometry(1.38, 1.38, 0.28, 12), bronzeMat, 0, 0, 22.8, Math.PI / 2, 0, 0, sternHalf);
  buildBreachRim(sternHalf, 2.4, -1);
  root.add(sternHalf);

  let originY = 0;

  function show(origin: THREE.Vector3, heading: number) {
    originY = origin.y;
    root.position.set(origin.x, origin.y, origin.z);
    root.rotation.order = 'YXZ';
    root.rotation.set(0, heading, 0);
    bowHalf.position.set(0, 0, 0);
    bowHalf.rotation.set(0, 0, 0);
    sternHalf.position.set(0, 0, 0);
    sternHalf.rotation.set(0, 0, 0);
    moltenMat.emissiveIntensity = getVfxTierConfig().ruinBreachGlow;
    root.visible = true;
  }

  function update(tSinceBlast: number, elapsed: number) {
    if (!root.visible) return;
    // Animate both broken halves splitting apart, pitching steeply downward (40°-50°),
    // and sinking completely beneath the ocean waves over ~3.4s.
    const splitU = Math.min(1, Math.max(0, tSinceBlast / 1.4));
    const easeSplit = splitU * (2 - splitU);
    const sinkU = THREE.MathUtils.smoothstep(tSinceBlast, 0.25, 3.35);
    const plunge = sinkU * sinkU * 27.5;

    bowHalf.position.set(-easeSplit * 1.45, -plunge * 1.05, -easeSplit * 5.2);
    bowHalf.rotation.set(-sinkU * 0.84, easeSplit * 0.12, easeSplit * 0.22); // ~48° nose-down plunge

    sternHalf.position.set(easeSplit * 1.25, -plunge * 0.96, easeSplit * 5.6);
    sternHalf.rotation.set(sinkU * 0.72, -easeSplit * 0.10, -easeSplit * 0.20); // ~41° stern-down plunge

    // Molten breach glow dims as seawater floods & swallows the hull (tier-scaled HDR on Ultra)
    const quench = Math.max(0.25, 1 - sinkU * 0.78);
    moltenMat.emissiveIntensity = getVfxTierConfig().ruinBreachGlow * (0.78 + Math.sin(elapsed * 22) * 0.22) * quench;
    root.position.y = originY - sinkU * 4.5;
  }

  function hide() {
    root.visible = false;
  }

  return {
    root,
    bowHalf,
    sternHalf,
    show,
    update,
    hide,
    dispose() {
      if (root.parent) root.parent.remove(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
