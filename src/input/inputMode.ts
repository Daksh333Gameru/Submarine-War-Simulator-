import { safeStorage } from '../utils/safeStorage.js';
import { createResourceTracker } from '../game/resourceTracker.ts';

export type ControlPref = 'auto' | 'pc' | 'mobile';
export type ResolvedInputMode = 'pc' | 'mobile';

export const STORAGE_CTRL_KEY = 'pelagic_cmd_ctrl';
export const STORAGE_SENS_KEY = 'pelagic_mouse_sens';

const SWITCH_DEBOUNCE_MS = 400;
const MIN_SENS = 0.3;
const MAX_SENS = 2.5;
const DEFAULT_SENS = 1.0;

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyC', 'KeyV', 'KeyP', 'KeyZ', 'KeyB', 'KeyH',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'Tab',
  'Digit1', 'Digit2', 'Digit3', 'Digit4',
]);

export function normalizeControlPref(raw: unknown): ControlPref {
  if (raw === 'pc' || raw === 'keyboard') return 'pc';
  if (raw === 'mobile' || raw === 'touch') return 'mobile';
  return 'auto';
}

export function clampSensitivity(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? DEFAULT_SENS));
  if (!Number.isFinite(n)) return DEFAULT_SENS;
  return Math.max(MIN_SENS, Math.min(MAX_SENS, Math.round(n * 20) / 20));
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

export function isGameScrollKey(code: string): boolean {
  return (
    code === 'Space' ||
    code === 'ArrowUp' ||
    code === 'ArrowDown' ||
    code === 'ArrowLeft' ||
    code === 'ArrowRight' ||
    code === 'Tab'
  );
}

let cachedSens = clampSensitivity(safeStorage.getItem(STORAGE_SENS_KEY) ?? DEFAULT_SENS);

export function getMouseSensitivity(): number {
  return cachedSens;
}

export function setMouseSensitivity(value: number): number {
  cachedSens = clampSensitivity(value);
  safeStorage.setItem(STORAGE_SENS_KEY, String(cachedSens));
  return cachedSens;
}

/**
 * Touchscreen-laptop safe default detection:
 * Returns 'mobile' ONLY when the primary pointer is coarse with no hover
 * (or narrow viewport + coarse pointer). Desktop & touchscreen laptops default to 'pc'.
 */
export function detectAutoInputMode(): ResolvedInputMode {
  if (typeof window === 'undefined') return 'pc';
  try {
    const coarseNoHover = window.matchMedia?.('(pointer: coarse) and (hover: none)').matches;
    if (coarseNoHover) return 'mobile';
    const coarseNarrow = window.innerWidth <= 900 && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    if (coarseNarrow) return 'mobile';
  } catch { /* ignore */ }
  return 'pc';
}

export interface InputModeManager {
  getPref: () => ControlPref;
  getResolved: () => ResolvedInputMode;
  isPc: () => boolean;
  isMobile: () => boolean;
  setPref: (next: ControlPref) => ControlPref;
  getSensitivity: () => number;
  setSensitivity: (val: number) => number;
  refresh: () => ResolvedInputMode;
  dispose: () => void;
}

export function createInputModeManager(
  onChange?: (resolved: ResolvedInputMode, pref: ControlPref) => void,
): InputModeManager {
  const rt = createResourceTracker();
  let pref: ControlPref = normalizeControlPref(safeStorage.getItem(STORAGE_CTRL_KEY) ?? 'auto');
  let resolved: ResolvedInputMode = pref === 'auto' ? detectAutoInputMode() : pref;
  let lastAutoSwitchAt = 0;

  const emit = () => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.inputMode = resolved;
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('pelagic:inputmode', { detail: resolved }));
    onChange?.(resolved, pref);
  };

  const applyResolved = (next: ResolvedInputMode, force = false) => {
    if (next === resolved && !force) return;
    resolved = next;
    emit();
  };

  const SYNTHETIC_MOUSE_GUARD_MS = 1200;
  let lastTouchAt = -Infinity;

  const isMobileCoarseOnly = () => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(window.matchMedia?.('(pointer: coarse) and (hover: none)').matches);
    } catch { return false; }
  };

  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isSyntheticMouse = () => nowMs() - lastTouchAt < SYNTHETIC_MOUSE_GUARD_MS;

  const switchAutoLive = (next: ResolvedInputMode) => {
    if (pref !== 'auto' || next === resolved) return;
    const now = nowMs();
    if (now - lastAutoSwitchAt < SWITCH_DEBOUNCE_MS) return;
    lastAutoSwitchAt = now;
    applyResolved(next);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (pref !== 'auto' || isTypingTarget(e.target)) return;
    if (MOVE_KEYS.has(e.code)) switchAutoLive('pc');
  };

  const onPointerDown = (e: PointerEvent) => {
    if (pref !== 'auto') return;
    if (e.pointerType === 'touch') {
      lastTouchAt = nowMs();
      switchAutoLive('mobile');
    } else if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      if (isSyntheticMouse() || isMobileCoarseOnly()) return;
      switchAutoLive('pc');
    }
  };

  const onTouchStart = () => {
    lastTouchAt = nowMs();
    if (pref !== 'auto') return;
    switchAutoLive('mobile');
  };

  const onTouchEnd = () => {
    lastTouchAt = nowMs();
  };

  const onMouseDown = () => {
    if (pref !== 'auto') return;
    if (isSyntheticMouse() || isMobileCoarseOnly()) return;
    switchAutoLive('pc');
  };

  rt.listen(window, 'keydown', onKeyDown as EventListener, { capture: true });
  rt.listen(window, 'pointerdown', onPointerDown as EventListener, { passive: true, capture: true });
  rt.listen(window, 'touchstart', onTouchStart, { passive: true, capture: true });
  rt.listen(window, 'touchend', onTouchEnd, { passive: true, capture: true });
  rt.listen(window, 'mousedown', onMouseDown, { passive: true, capture: true });

  // Sync initial data attribute
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.inputMode = resolved;
  }

  return {
    getPref: () => pref,
    getResolved: () => resolved,
    isPc: () => resolved === 'pc',
    isMobile: () => resolved === 'mobile',
    setPref(next: ControlPref) {
      pref = normalizeControlPref(next);
      safeStorage.setItem(STORAGE_CTRL_KEY, pref);
      lastAutoSwitchAt = 0;
      applyResolved(pref === 'auto' ? detectAutoInputMode() : pref, true);
      return pref;
    },
    getSensitivity: getMouseSensitivity,
    setSensitivity: setMouseSensitivity,
    refresh() {
      if (pref === 'auto') applyResolved(detectAutoInputMode());
      return resolved;
    },
    dispose() {
      rt.disposeAll();
    },
  };
}
