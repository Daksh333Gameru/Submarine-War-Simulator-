import * as THREE from 'three';
import { getDeckMetalMat, getGunmetalMat, getHullSteelMat } from '../materials/navalPbr.ts';
import type { UpgradeId } from '../shop/shopData.ts';
import { HULL_KEYS, buildAllUpgradeTiers, type HullUpgradeKey } from './subVisualMeshes.ts';

export type { HullUpgradeKey };

const LOCAL_ANCHORS: Record<HullUpgradeKey, readonly [number, number, number]> = {
  sub_armor: [0, 1.35, -3.5],
  torpedo_bay: [0, 2.4, -14.2],
  sonar_decoys: [0, 4.2, -9.8],
  escape_pods: [0, 3.7, 3.2],
};

export interface SubVisualUpgradesApi {
  root: THREE.Group;
  applyLevels: (levels: Partial<Record<UpgradeId, number>>, previewKey?: UpgradeId | null) => void;
  triggerSlam: (key: HullUpgradeKey, newLevel: number) => void;
  getWorldAnchor: (key: HullUpgradeKey, out: THREE.Vector3) => THREE.Vector3;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

/** Modular Lv 1-5 navalPbr hull hardware controller with hologram blueprint preview & slam/gleam FX. */
export function createSubVisualUpgrades(subRoot: THREE.Object3D): SubVisualUpgradesApi {
  const root = new THREE.Group();
  root.name = 'SubVisualUpgrades';
  subRoot.add(root);

  const geos: THREE.BufferGeometry[] = [];
  const matPack = {
    steelMat: getHullSteelMat({ color: 0x526577, roughness: 0.42, metalness: 0.54, normalScale: 0.5 }),
    armorMat: getGunmetalMat({ color: 0x2c3946, roughness: 0.34, metalness: 0.72, normalScale: 0.55 }),
    deckMat: getDeckMetalMat({ color: 0x354350, roughness: 0.62, metalness: 0.38, normalScale: 0.5 }),
    hazardMat: new THREE.MeshStandardMaterial({ color: 0xdca534, roughness: 0.48, metalness: 0.25 }),
    cyanGlowMat: new THREE.MeshBasicMaterial({ color: 0x38e8ff }),
    amberGlowMat: new THREE.MeshBasicMaterial({ color: 0xffb830 }),
    blueGlowMat: new THREE.MeshBasicMaterial({ color: 0x60b8ff }),
    seamEmissiveMat: new THREE.MeshBasicMaterial({ color: 0x34d399 }),
  };
  const holoFillMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.40, depthWrite: false, side: THREE.DoubleSide });
  const holoWireMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc, wireframe: true, transparent: true, opacity: 0.62, depthWrite: false });
  const gleamMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const localMats: THREE.Material[] = [
    matPack.hazardMat, matPack.cyanGlowMat, matPack.amberGlowMat, matPack.blueGlowMat,
    matPack.seamEmissiveMat, holoFillMat, holoWireMat, gleamMat,
  ];

  const { tiers, radarBar } = buildAllUpgradeTiers(root, matPack, geos);
  const wireOverlays = new Map<THREE.Group, THREE.Group>();

  for (const key of HULL_KEYS) {
    for (const grp of tiers[key]) {
      const ov = new THREE.Group(); ov.visible = false;
      grp.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const w = new THREE.Mesh(m.geometry, holoWireMat);
        w.position.copy(m.position); w.rotation.copy(m.rotation); w.scale.setScalar(1.015);
        ov.add(w);
      });
      grp.add(ov); wireOverlays.set(grp, ov);
    }
  }

  let activePreviewGrp: THREE.Group | null = null;
  let slamGrp: THREE.Group | null = null, slamT = -1;
  let curLevels: Partial<Record<UpgradeId, number>> = {};

  function restoreGrp(grp: THREE.Group) {
    grp.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.origMat) m.material = m.userData.origMat;
    });
    const ov = wireOverlays.get(grp); if (ov) ov.visible = false;
    grp.position.y = 0; grp.scale.setScalar(1);
  }

  function applyLevels(levels: Partial<Record<UpgradeId, number>>, previewKey: UpgradeId | null = null) {
    curLevels = levels;
    if (activePreviewGrp) { restoreGrp(activePreviewGrp); activePreviewGrp = null; }
    for (const key of HULL_KEYS) {
      const lv = Math.max(0, Math.min(5, Math.floor(levels[key] || 0)));
      const list = tiers[key];
      const showPrev = previewKey === key && lv < 5;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        if (i < lv) { g.visible = true; if (g !== slamGrp) restoreGrp(g); }
        else if (showPrev && i === lv) {
          g.visible = true; activePreviewGrp = g;
          g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.origMat) m.material = holoFillMat; });
          const ov = wireOverlays.get(g); if (ov) ov.visible = true;
        } else { g.visible = false; if (g !== slamGrp) restoreGrp(g); }
      }
    }
  }

  function triggerSlam(key: HullUpgradeKey, newLevel: number) {
    const g = tiers[key]?.[Math.max(0, Math.min(4, newLevel - 1))];
    if (!g) return;
    if (slamGrp && slamGrp !== g) restoreGrp(slamGrp);
    slamGrp = g; slamT = 0; applyLevels(curLevels, null);
    slamGrp = g; g.visible = true;
  }

  function getWorldAnchor(key: HullUpgradeKey, out: THREE.Vector3): THREE.Vector3 {
    const [x, y, z] = LOCAL_ANCHORS[key];
    subRoot.updateMatrixWorld(true);
    return out.set(x, y, z).applyMatrix4(subRoot.matrixWorld);
  }

  function update(dt: number, elapsed: number) {
    if (radarBar && radarBar.parent?.visible) radarBar.rotation.y += dt * 1.45;
    if (activePreviewGrp) {
      const flick = 0.30 + 0.14 * Math.sin(elapsed * 8.5) + (Math.sin(elapsed * 29.0) > 0.85 ? 0.10 : 0);
      holoFillMat.opacity = flick;
      holoWireMat.opacity = Math.min(0.85, flick + 0.24);
    }
    if (slamGrp && slamT >= 0) {
      slamT += dt;
      if (slamT < 0.28) {
        const u = slamT / 0.28;
        slamGrp.position.y = (1 - u) * (1 - u) * 2.2;
        slamGrp.scale.setScalar(1 + Math.sin(u * Math.PI * 1.35) * (1 - u) * 0.22);
      } else { slamGrp.position.y = 0; slamGrp.scale.setScalar(1); }
      if (slamT < 0.42) {
        const flash = 1 - slamT / 0.42;
        gleamMat.opacity = flash * 0.85;
        slamGrp.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && m.userData.origMat) m.material = flash > 0.38 ? gleamMat : m.userData.origMat;
        });
      } else { restoreGrp(slamGrp); slamGrp = null; slamT = -1; }
    }
  }

  function dispose() {
    subRoot.remove(root);
    geos.forEach((g) => g.dispose());
    localMats.forEach((m) => m.dispose());
  }

  return { root, applyLevels, triggerSlam, getWorldAnchor, update, dispose };
}
