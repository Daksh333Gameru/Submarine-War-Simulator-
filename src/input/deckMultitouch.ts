import { createResourceTracker } from '../game/resourceTracker.ts';

/**
 * True multi-finger PointerEvent touch engine for Deck Hijack.
 * - Strict independent pointerId per control (movement stick, look area, FIRE,
 *   SCOPE, CRCH, R, ENTER BRIDGE/SIT) so 2–4+ simultaneous touches NEVER drop.
 * - Supports drag-to-aim while holding FIRE (tracks FIRE pointerId deltas).
 * - Applies `touch-action: none; user-select: none` cleanly and tears down via resourceTracker.
 * - Zero per-frame allocations.
 */

export interface DeckMultitouchEls {
  hudRoot: HTMLElement;
  movePad: HTMLElement;
  moveKnob: HTMLElement;
  fireBtn: HTMLElement;
  scopeBtn: HTMLElement;
  crouchBtn: HTMLElement;
  reloadBtn: HTMLElement;
  captureBtn: HTMLElement;
}

export interface DeckMultitouchCallbacks {
  onMove: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFire: (on: boolean) => void;
  onScopeToggle: () => void;
  onCrouchToggle: () => void;
  onReload: () => void;
  onCaptureTap: () => void;
}

export interface DeckMultitouch {
  setEnabled: (enabled: boolean) => void;
  reset: () => void;
  dispose: () => void;
}

const NO_TOUCH_CSS = 'none';

export function createDeckMultitouch(
  els: DeckMultitouchEls,
  cb: DeckMultitouchCallbacks
): DeckMultitouch {
  const rt = createResourceTracker();
  let enabled = false;

  // Strict per-control independent pointer tracking (zero shared global touch index!)
  let movePid: number | null = null;
  let lookPid: number | null = null;
  let lookLastX = 0;
  let lookLastY = 0;
  let firePid: number | null = null;
  let fireLastX = 0;
  let fireLastY = 0;

  // Save/apply gesture-safe CSS on Deck HUD container
  const prevTouchAction = els.hudRoot.style.touchAction;
  const prevUserSelect = els.hudRoot.style.userSelect;
  const prevWebkitSelect = (els.hudRoot.style as any).webkitUserSelect || '';
  const applyNoGesture = (el: HTMLElement) => {
    el.style.touchAction = NO_TOUCH_CSS;
    el.style.userSelect = 'none';
    (el.style as any).webkitUserSelect = 'none';
  };
  applyNoGesture(els.hudRoot);
  applyNoGesture(els.movePad);
  applyNoGesture(els.fireBtn);
  applyNoGesture(els.scopeBtn);
  applyNoGesture(els.crouchBtn);
  applyNoGesture(els.reloadBtn);
  applyNoGesture(els.captureBtn);

  const isOwnedControl = (target: EventTarget | null): boolean => {
    if (!(target instanceof Node)) return false;
    return (
      els.movePad.contains(target) ||
      els.fireBtn.contains(target) ||
      els.scopeBtn.contains(target) ||
      els.crouchBtn.contains(target) ||
      els.reloadBtn.contains(target) ||
      els.captureBtn.contains(target)
    );
  };

  const updateStick = (clientX: number, clientY: number) => {
    const r = els.movePad.getBoundingClientRect();
    const maxR = Math.max(1, r.width * 0.36);
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    els.moveKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    cb.onMove(dx / maxR, -dy / maxR);
  };

  const releaseCaptureSafe = (el: HTMLElement, pid: number) => {
    try { el.releasePointerCapture(pid); } catch { /* ignore */ }
  };

  const resetMove = () => {
    if (movePid !== null) releaseCaptureSafe(els.movePad, movePid);
    movePid = null;
    els.moveKnob.style.transform = 'translate(0px, 0px)';
    cb.onMove(0, 0);
  };

  const resetFire = () => {
    if (firePid !== null) releaseCaptureSafe(els.fireBtn, firePid);
    firePid = null;
    els.fireBtn.classList.remove('is-pressed');
    cb.onFire(false);
  };

  const resetLook = () => {
    lookPid = null;
  };

  const reset = () => {
    resetMove();
    resetFire();
    resetLook();
  };

  // --- Left Movement Thumbstick ---
  rt.listen(els.movePad, 'pointerdown', ((e: PointerEvent) => {
    if (!enabled) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (movePid !== null) return;
    movePid = e.pointerId;
    try { els.movePad.setPointerCapture(movePid); } catch { /* window fallback handles drag */ }
    updateStick(e.clientX, e.clientY);
  }) as EventListener, { passive: false });

  // --- FIRE Button (supports drag-to-aim while holding FIRE!) ---
  rt.listen(els.fireBtn, 'pointerdown', ((e: PointerEvent) => {
    if (!enabled) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (firePid !== null) return;
    firePid = e.pointerId;
    fireLastX = e.clientX;
    fireLastY = e.clientY;
    try { els.fireBtn.setPointerCapture(firePid); } catch { /* window fallback handles release */ }
    els.fireBtn.classList.add('is-pressed');
    cb.onFire(true);
  }) as EventListener, { passive: false });

  // --- Independent One-Tap Action Buttons (fire immediately on pointerdown) ---
  const bindTapBtn = (btn: HTMLElement, action: () => void) => {
    rt.listen(btn, 'pointerdown', ((e: PointerEvent) => {
      if (!enabled) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      btn.classList.add('is-pressed');
      action();
      rt.setTimeout(() => btn.classList.remove('is-pressed'), 120);
    }) as EventListener, { passive: false });
  };

  bindTapBtn(els.scopeBtn, cb.onScopeToggle);
  bindTapBtn(els.crouchBtn, cb.onCrouchToggle);
  bindTapBtn(els.reloadBtn, cb.onReload);
  bindTapBtn(els.captureBtn, cb.onCaptureTap);

  // --- Open-Screen Aim/Look Area (never steals button or stick pointers) ---
  rt.listen(window, 'pointerdown', ((e: PointerEvent) => {
    if (!enabled || e.pointerType !== 'touch') return;
    if (isOwnedControl(e.target)) return;
    if (e.target instanceof Element && e.target.closest('button, [data-settings], .tac-panel, input, select')) return;
    if (lookPid !== null) return;
    lookPid = e.pointerId;
    lookLastX = e.clientX;
    lookLastY = e.clientY;
  }) as EventListener, { passive: true });

  // --- Shared Window Move / Up / Cancel router (dispatches strictly by pointerId) ---
  rt.listen(window, 'pointermove', ((e: PointerEvent) => {
    if (!enabled) return;
    const id = e.pointerId;
    if (id === movePid) {
      if (e.cancelable) e.preventDefault();
      updateStick(e.clientX, e.clientY);
    } else if (id === firePid) {
      if (e.cancelable) e.preventDefault();
      const dx = e.clientX - fireLastX;
      const dy = e.clientY - fireLastY;
      fireLastX = e.clientX;
      fireLastY = e.clientY;
      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) cb.onLookDelta(dx, dy);
    } else if (id === lookPid) {
      const dx = e.clientX - lookLastX;
      const dy = e.clientY - lookLastY;
      lookLastX = e.clientX;
      lookLastY = e.clientY;
      if (Math.abs(dx) > 0 || Math.abs(dy) > 0) cb.onLookDelta(dx, dy);
    }
  }) as EventListener, { passive: false });

  const onPointerEnd = (e: PointerEvent) => {
    const id = e.pointerId;
    if (id === movePid) resetMove();
    else if (id === firePid) resetFire();
    else if (id === lookPid) resetLook();
  };

  rt.listen(window, 'pointerup', onPointerEnd as EventListener);
  rt.listen(window, 'pointercancel', onPointerEnd as EventListener);
  rt.listen(window, 'blur', reset);

  return {
    setEnabled(next: boolean) {
      if (enabled === next) return;
      enabled = next;
      if (!enabled) reset();
    },
    reset,
    dispose() {
      enabled = false;
      reset();
      rt.disposeAll();
      els.hudRoot.style.touchAction = prevTouchAction;
      els.hudRoot.style.userSelect = prevUserSelect;
      (els.hudRoot.style as any).webkitUserSelect = prevWebkitSelect;
    },
  };
}
