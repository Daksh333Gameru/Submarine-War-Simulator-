import * as THREE from 'three';
import { getMouseSensitivity, isTypingTarget } from '../input/inputMode.ts';
import { BRIDGE_STATIONS, findNearbyBridgeStation, type BridgeStation } from './bridgeStations.ts';
import type { ThrottleMode } from './capturedShip.ts';

export interface BridgeInputState {
  keys: Record<string, boolean>;
  dragId: number | null;
  ptrDownT: number;
  ptrMoveDist: number;
  lastX: number;
  lastY: number;
  tgtYaw: number;
  tgtPitch: number;
}

export interface BridgeInputDeps {
  domEl: HTMLElement;
  camera: THREE.PerspectiveCamera;
  isActive: () => boolean;
  getStation: () => BridgeStation;
  getZoomed: () => boolean;
  getPos: () => { px: number; pz: number };
  getThrottle: () => ThrottleMode;
  getEnemies: () => any[];
  setThrottle: (m: ThrottleMode) => void;
  selectStation: (st: BridgeStation) => void;
  toggleZoom: () => void;
  fireVls: () => void;
  fireCannon: () => void;
  fireCiws: () => void;
  tagTarget: () => void;
  lockEnemy: (e: any) => void;
  clearMotion: () => void;
}

const _d = new THREE.Vector3();

/**
 * Attaches keyboard, pointer-lock, drag-look, and click-to-lock listeners
 * for the 3-station Warship Bridge (extracted to keep capturedShip.ts < 250 lines).
 */
export function attachBridgeInputListeners(
  rt: { listen: (target: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) => void },
  st: BridgeInputState,
  d: BridgeInputDeps
) {
  const clampYaw = (y: number) => {
    const s = d.getStation();
    return s === 'walk' ? y : THREE.MathUtils.clamp(y, BRIDGE_STATIONS[s].minYaw, BRIDGE_STATIONS[s].maxYaw);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!d.isActive() || isTypingTarget(e.target)) return;
    st.keys[e.code] = true;
    const cur = d.getStation();
    if (e.code === 'Space' && cur === 'weapons') { e.preventDefault(); d.fireVls(); }
    else if (e.code === 'KeyG' && cur === 'weapons') d.fireCannon();
    else if (e.code === 'KeyC' && cur === 'weapons') d.fireCiws();
    else if ((e.code === 'KeyV' || e.code === 'KeyZ') && (cur === 'weapons' || cur === 'chair')) d.toggleZoom();
    else if (e.code === 'KeyT' && cur === 'chair') d.tagTarget();
    else if (e.code === 'Digit1' && !e.repeat) d.selectStation('helm');
    else if (e.code === 'Digit2' && !e.repeat) d.selectStation('weapons');
    else if (e.code === 'Digit3' && !e.repeat) d.selectStation('chair');
    else if (e.code === 'KeyX' && !e.repeat) d.selectStation('walk');
    else if (e.code === 'KeyE' && !e.repeat) {
      if (cur !== 'walk') d.selectStation('walk');
      else { const { px, pz } = d.getPos(); const n = findNearbyBridgeStation(px, pz); if (n) d.selectStation(n); }
    } else if ((e.code === 'KeyW' || e.code === 'ArrowUp') && cur === 'helm' && !e.repeat) {
      const o: ThrottleMode[] = ['REV', 'STOP', 'HALF', 'FULL'];
      const i = o.indexOf(d.getThrottle()); if (i < 3) d.setThrottle(o[i + 1]);
    } else if ((e.code === 'KeyS' || e.code === 'ArrowDown') && cur === 'helm' && !e.repeat) {
      const o: ThrottleMode[] = ['REV', 'STOP', 'HALF', 'FULL'];
      const i = o.indexOf(d.getThrottle()); if (i > 0) d.setThrottle(o[i - 1]);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => { st.keys[e.code] = false; };
  const onBlur = () => { st.dragId = null; d.clearMotion(); for (const k of Object.keys(st.keys)) st.keys[k] = false; };
  const onMouseDown = (e: MouseEvent) => {
    if (!d.isActive() || e.target !== d.domEl) return;
    if (e.button === 2) d.toggleZoom();
    else if (e.button === 0 && d.getStation() === 'weapons' && document.pointerLockElement === d.domEl) d.fireCannon();
  };
  const onMouseMoveLock = (e: MouseEvent) => {
    if (!d.isActive() || document.pointerLockElement !== d.domEl) return;
    const s = (d.getZoomed() ? 0.0014 : 0.0028) * getMouseSensitivity();
    st.tgtYaw = clampYaw(st.tgtYaw - THREE.MathUtils.clamp(e.movementX, -48, 48) * s);
    st.tgtPitch = THREE.MathUtils.clamp(st.tgtPitch - THREE.MathUtils.clamp(e.movementY, -48, 48) * s * 0.72, -0.42, 0.38);
  };
  const onPtrDown = (e: PointerEvent) => {
    if (!d.isActive() || st.dragId !== null || e.target !== d.domEl || (e.pointerType === 'mouse' && document.pointerLockElement === d.domEl)) return;
    if (e.cancelable) e.preventDefault();
    st.dragId = e.pointerId; st.lastX = e.clientX; st.lastY = e.clientY; st.ptrDownT = performance.now(); st.ptrMoveDist = 0;
  };
  const onPtrMove = (e: PointerEvent) => {
    if (!d.isActive() || st.dragId !== e.pointerId) return;
    if (e.cancelable) e.preventDefault();
    const dx = THREE.MathUtils.clamp(e.clientX - st.lastX, -48, 48), dy = THREE.MathUtils.clamp(e.clientY - st.lastY, -48, 48);
    st.ptrMoveDist += Math.hypot(dx, dy); st.lastX = e.clientX; st.lastY = e.clientY;
    const s = (d.getZoomed() ? 0.002 : 0.0044) * (e.pointerType === 'touch' ? 1 : getMouseSensitivity());
    st.tgtYaw = clampYaw(st.tgtYaw - dx * s);
    st.tgtPitch = THREE.MathUtils.clamp(st.tgtPitch - dy * s * 0.72, -0.42, 0.38);
  };
  const onPtrUp = (e: PointerEvent) => {
    if (st.dragId !== e.pointerId) return;
    st.dragId = null;
    const cur = d.getStation();
    if ((cur === 'weapons' || cur === 'chair') && st.ptrMoveDist < 12 && performance.now() - st.ptrDownT < 240) {
      const rect = d.domEl.getBoundingClientRect();
      const tx = ((e.clientX - rect.left) / rect.width) * 2 - 1, ty = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      let hitE: any = null, bestD = 0.24;
      for (const en of d.getEnemies()) {
        _d.set(en.x, 3.8, en.z).project(d.camera);
        if (_d.z < -1 || _d.z > 1) continue;
        const dd = Math.hypot(_d.x - tx, _d.y - ty);
        if (dd < bestD) { bestD = dd; hitE = en; }
      }
      if (hitE) d.lockEnemy(hitE);
    }
  };
  rt.listen(window, 'keydown', onKeyDown as EventListener);
  rt.listen(window, 'keyup', onKeyUp as EventListener);
  rt.listen(window, 'blur', onBlur);
  rt.listen(d.domEl, 'pointerdown', onPtrDown as EventListener, { passive: false });
  rt.listen(window, 'pointermove', onPtrMove as EventListener, { passive: false });
  rt.listen(d.domEl, 'mousedown', onMouseDown as EventListener);
  rt.listen(window, 'mousemove', onMouseMoveLock as EventListener);
  rt.listen(window, 'pointerup', onPtrUp as EventListener);
  rt.listen(window, 'pointercancel', onPtrUp as EventListener);
}
