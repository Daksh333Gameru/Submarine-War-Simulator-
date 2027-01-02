import * as THREE from 'three';
import { createSubShowcaseCamera } from './subShowcaseCamera.ts';
import { createUpgradeCelebrateFx } from '../fx/upgradeCelebrateFx.ts';
import { getActiveSubId, getUpgradeLevel } from '../shop/shopState.ts';
import { getEquippedPaintId, resolveHullTheme } from '../shop/hullPaints.ts';
import { UPGRADES, type UpgradeId } from '../shop/shopData.ts';
import type { HullUpgradeKey } from '../models/subVisualUpgrades.ts';

export interface ShowcaseBridgeDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  submarine: any;
  oceanSeabedY: number;
  parentEl: HTMLElement;
  particleTex: THREE.Texture;
  getAudioCtx: () => AudioContext | null;
  getAudioOut: () => AudioNode | null;
  isMuted: () => boolean;
}

const _anchor = new THREE.Vector3();
const _fallbackAnchor = new THREE.Vector3();

/** Connects Fleet Shop UI to the shared main WebGLRenderer submarine, orbit camera, Dive View, and 1.4s upgrade FX. */
export function createSubShowcaseBridge(deps: ShowcaseBridgeDeps) {
  const { submarine, camera, scene } = deps;
  const cam = createSubShowcaseCamera(camera, deps.oceanSeabedY);
  const fx = createUpgradeCelebrateFx({
    scene, parentEl: deps.parentEl, particleTex: deps.particleTex,
    getAudioCtx: deps.getAudioCtx, getAudioOut: deps.getAudioOut, isMuted: deps.isMuted,
  });

  const collectLevels = (): Record<UpgradeId, number> => ({
    sub_armor: getUpgradeLevel('sub_armor'),
    torpedo_bay: getUpgradeLevel('torpedo_bay'),
    sonar_decoys: getUpgradeLevel('sonar_decoys'),
    escape_pods: getUpgradeLevel('escape_pods'),
    rifle_kit: getUpgradeLevel('rifle_kit'),
    body_armor: getUpgradeLevel('body_armor'),
    bridge_overclock: getUpgradeLevel('bridge_overclock'),
  });

  const isHullKey = (k: UpgradeId): k is HullUpgradeKey =>
    k === 'sub_armor' || k === 'torpedo_bay' || k === 'sonar_decoys' || k === 'escape_pods';

  function syncEquipped() {
    submarine.applySubTheme(resolveHullTheme(getActiveSubId(), getEquippedPaintId()));
    submarine.applyVisualUpgrades?.(collectLevels(), null);
  }

  function enter() {
    cam.enter(submarine.state.position);
    syncEquipped();
  }

  function exit() {
    cam.exit();
    fx.reset();
    syncEquipped();
  }

  function previewHull(subId: string, paintId: string) {
    submarine.applySubTheme(resolveHullTheme(subId, paintId));
  }

  function previewUpgrade(upgId: UpgradeId | null) {
    cam.focusUpgrade(upgId);
    submarine.applyVisualUpgrades?.(collectLevels(), upgId);
  }

  function celebrateUpgrade(upgId: UpgradeId, newLevel: number) {
    const levels = collectLevels();
    submarine.applyVisualUpgrades?.(levels, null);
    if (isHullKey(upgId)) {
      submarine.triggerUpgradeSlam?.(upgId, newLevel);
      submarine.getUpgradeWorldAnchor?.(upgId, _anchor);
    } else {
      _fallbackAnchor.copy(submarine.state.position);
      _fallbackAnchor.y += 5.2;
      _anchor.copy(_fallbackAnchor);
    }
    const def = UPGRADES.find((u) => u.id === upgId);
    fx.trigger(_anchor, def?.name || upgId, newLevel, def?.masterName);
  }

  function update(dt: number, elapsed: number) {
    if (cam.isActive()) {
      const r = submarine.parts?.root, st = submarine.state;
      if (r && st) {
        r.position.y = st.position.y + Math.sin(elapsed * 1.2) * 0.16;
        r.rotation.order = 'YXZ';
        r.rotation.x = st.pitch + Math.cos(elapsed * 0.92) * 0.016;
        r.rotation.z = st.roll + Math.sin(elapsed * 0.84) * 0.024;
      }
      cam.update(dt, submarine.state.position);
      // Keep the bronze 7-blade propeller gleaming alive while inspecting in Dive View
      if (submarine.parts?.propeller && Math.abs(submarine.state.propRpm) < 0.08) {
        submarine.parts.propeller.rotation.z -= dt * 2.2;
      }
    }
    submarine.updateVisualUpgrades?.(dt, elapsed);
    fx.update(dt);
  }

  return {
    enter, exit, update, syncEquipped, previewHull, previewUpgrade, celebrateUpgrade,
    setDiveView: (on: boolean) => cam.setDiveView(on),
    isDiveView: () => cam.isDiveView(),
    isActive: () => cam.isActive(),
    setWide: () => cam.setPreset('wide'),
    onPointerDown: cam.onPointerDown, onPointerMove: cam.onPointerMove,
    onPointerUp: cam.onPointerUp, onWheel: cam.onWheel,
    dispose: () => { fx.dispose(); },
  };
}
