import { isGameScrollKey, isTypingTarget, type ResolvedInputMode } from './inputMode.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';

export type PcStage =
  | 'menu'
  | 'cutscene'
  | 'walk'
  | 'helm'
  | 'periscope'
  | 'abandon_alert'
  | 'sdv_escape'
  | 'deck_hijack'
  | 'captured_ship';

export interface PcControlsDeps {
  canvas: HTMLElement;
  getStage: () => PcStage;
  getInputMode: () => ResolvedInputMode;
  isOverlayOpen: () => boolean;
  onTogglePause: () => void;
  onTogglePeriscope: () => void;
  onExitPeriscope: () => void;
  onFirePeriscope: () => void;
  onTogglePeriscopeZoom: () => void;
  onHelmQuickOrder: (slot: 1 | 2 | 3 | 4) => void;
  onBridgeQuickOrder: (slot: 1 | 2 | 3 | 4) => void;
  onToggleHintsCard: () => void;
  onSkipCutsceneFallback?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
}

const LOCK_STAGES = new Set<PcStage>(['walk', 'periscope', 'sdv_escape', 'deck_hijack', 'captured_ship']);

function clickVisibleButton(selector: string): boolean {
  const el = document.querySelector(selector) as HTMLButtonElement | null;
  if (!el || el.disabled || el.offsetParent === null) return false;
  el.click();
  return true;
}

/**
 * Global PC & Laptop controller:
 * - Zero per-frame allocations
 * - Prevents browser scroll on Space / Arrows / Tab during active gameplay
 * - Ignores ALL shortcuts while typing inside <input>/<textarea>/<select>
 * - Manages Pointer Lock with clean release on Pause/Settings/Modals/Alert
 * - Wires contextual shortcuts across ALL gameplay stages
 */
export function createPcControls(deps: PcControlsDeps) {
  const rt = createResourceTracker();
  let pointerLocked = false;
  let lastStage: PcStage = 'menu';

  const isLocked = () => document.pointerLockElement === deps.canvas;

  function requestLock() {
    if (deps.getInputMode() !== 'pc' || deps.isOverlayOpen()) return;
    if (!LOCK_STAGES.has(deps.getStage())) return;
    if (isLocked() || !deps.canvas.requestPointerLock) return;
    try {
      const p = deps.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => { /* drag fallback active */ });
    } catch { /* drag fallback active */ }
  }

  function exitLock() {
    if (document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* ignore */ }
    }
  }

  function syncPointerLockForState(stage: PcStage, overlayOpen: boolean) {
    lastStage = stage;
    if (overlayOpen || deps.getInputMode() !== 'pc' || !LOCK_STAGES.has(stage)) {
      if (document.pointerLockElement === deps.canvas) exitLock();
    }
  }

  const onPointerLockChange = () => {
    pointerLocked = isLocked();
    deps.onPointerLockChange?.(pointerLocked);
  };

  const onPointerLockError = () => {
    pointerLocked = false;
    deps.onPointerLockChange?.(false);
  };

  const onCanvasMouseDown = (e: MouseEvent) => {
    if (e.target !== deps.canvas || deps.getInputMode() !== 'pc') return;
    if (deps.isOverlayOpen()) return;
    const stage = deps.getStage();
    if (!LOCK_STAGES.has(stage)) return;

    if (e.button === 0) {
      if (stage === 'periscope' && isLocked()) {
        deps.onFirePeriscope();
      } else if (!isLocked()) {
        requestLock();
      }
    }
  };

  const onContextMenu = (e: MouseEvent) => {
    const stage = deps.getStage();
    if (deps.getInputMode() === 'pc' && (stage === 'periscope' || stage === 'deck_hijack' || stage === 'captured_ship')) {
      e.preventDefault();
    }
  };

  const onMouseDownWindow = (e: MouseEvent) => {
    if (e.button !== 2 || deps.getInputMode() !== 'pc' || deps.isOverlayOpen()) return;
    if (deps.getStage() === 'periscope') {
      e.preventDefault();
      deps.onExitPeriscope();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const stage = deps.getStage();
    const overlayOpen = deps.isOverlayOpen();
    const code = e.code;

    // Prevent browser page scroll during active gameplay
    if (stage !== 'menu' && !overlayOpen && isGameScrollKey(code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    // Global [H] PC Controls reference card toggle
    if (code === 'KeyH' && deps.getInputMode() === 'pc' && stage !== 'menu' && !overlayOpen) {
      deps.onToggleHintsCard();
      return;
    }

    if (overlayOpen) return;

    // 5-second Abandon Ship crisis decision
    if (stage === 'abandon_alert') {
      if (code === 'Digit1') {
        e.preventDefault();
        exitLock();
        clickVisibleButton('[data-ab-surrender]');
      } else if (code === 'Digit2') {
        e.preventDefault();
        exitLock();
        clickVisibleButton('[data-ab-grab]');
      }
      return;
    }

    // Any skippable cutscene (respects multiplayer skip vote button)
    if (stage === 'cutscene') {
      if (code === 'Space' || code === 'Enter') {
        e.preventDefault();
        const clicked =
          clickVisibleButton('[data-board-skip]') ||
          clickVisibleButton('[data-surr-skip]');
        if (!clicked && deps.onSkipCutsceneFallback) deps.onSkipCutsceneFallback();
      }
      return;
    }

    // Submarine Control Room / Helm
    if (stage === 'walk' || stage === 'helm') {
      if (code === 'KeyP' || (code === 'Space' && stage === 'walk')) {
        e.preventDefault();
        deps.onTogglePeriscope();
        return;
      }
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
        const slot = Number(code.slice(5)) as 1 | 2 | 3 | 4;
        deps.onHelmQuickOrder(slot);
        return;
      }
    }

    // Periscope View
    if (stage === 'periscope') {
      if (code === 'KeyP') {
        e.preventDefault();
        deps.onExitPeriscope();
        return;
      }
      if (code === 'KeyF' || code === 'Digit1' || code === 'Digit2') {
        deps.onTogglePeriscopeZoom();
        return;
      }
      if (code === 'KeyQ' || code === 'KeyE') {
        // Depth change handled in controls.js; quick zoom handled via Wheel/Z/F/1/2
        return;
      }
    }

    // SDV Escape: E or F triggers BOARD SHIP when in reach
    if (stage === 'sdv_escape') {
      if (code === 'KeyE' || code === 'KeyF') {
        clickVisibleButton('[data-sdv-board]');
      }
      return;
    }

    // Captured Warship Bridge: Tab/B toggles Crew Orders, 1-4 quick radio/crew commands
    if (stage === 'captured_ship') {
      if (code === 'Tab' || code === 'KeyB') {
        e.preventDefault();
        clickVisibleButton('[data-bc-toggle]');
        return;
      }
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
        const slot = Number(code.slice(5)) as 1 | 2 | 3 | 4;
        deps.onBridgeQuickOrder(slot);
      }
    }
  };

  rt.listen(document, 'pointerlockchange', onPointerLockChange);
  rt.listen(document, 'pointerlockerror', onPointerLockError);
  rt.listen(deps.canvas, 'mousedown', onCanvasMouseDown as EventListener);
  rt.listen(deps.canvas, 'contextmenu', onContextMenu as EventListener);
  rt.listen(window, 'mousedown', onMouseDownWindow as EventListener);
  rt.listen(window, 'keydown', onKeyDown as EventListener, { passive: false });

  return {
    requestLock,
    exitLock,
    isLocked: () => pointerLocked,
    needsLockPrompt: () =>
      deps.getInputMode() === 'pc' &&
      !deps.isOverlayOpen() &&
      !pointerLocked &&
      (lastStage === 'periscope' || lastStage === 'deck_hijack' || lastStage === 'sdv_escape' || lastStage === 'captured_ship'),
    syncPointerLockForState,
    dispose() {
      exitLock();
      rt.disposeAll();
    },
  };
}
