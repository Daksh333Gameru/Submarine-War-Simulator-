/**
 * Multi-touch-proof virtual joystick and hold-button bindings.
 * Uses strict single-finger pointerId locking, radial clamping, and window-level
 * fallback listeners while active so drags never freeze or get stuck on mobile
 * WebViews, Android Chrome, or sandboxed iframes where pointer capture can fail.
 */
export interface BoundControl {
  reset: () => void;
  dispose: () => void;
}

export function bindJoystickPad(
  pad: HTMLElement,
  knob: HTMLElement,
  onMove: (x: number, y: number, active: boolean) => void
): BoundControl {
  let pid: number | null = null;
  let winAttached = false;

  const updateFromClient = (clientX: number, clientY: number) => {
    const r = pad.getBoundingClientRect();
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
    knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    onMove(dx / maxR, -dy / maxR, true);
  };

  const onWinMove = (e: PointerEvent) => {
    if (pid === null || e.pointerId !== pid) return;
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const onWinEnd = (e: PointerEvent) => {
    if (pid === null || e.pointerId !== pid) return;
    e.stopPropagation();
    reset();
  };

  const onWinBlur = () => {
    if (pid !== null) reset();
  };

  const detachWindow = () => {
    if (!winAttached) return;
    winAttached = false;
    window.removeEventListener('pointermove', onWinMove);
    window.removeEventListener('pointerup', onWinEnd);
    window.removeEventListener('pointercancel', onWinEnd);
    window.removeEventListener('blur', onWinBlur);
  };

  const attachWindow = () => {
    if (winAttached) return;
    winAttached = true;
    window.addEventListener('pointermove', onWinMove, { passive: false });
    window.addEventListener('pointerup', onWinEnd);
    window.addEventListener('pointercancel', onWinEnd);
    window.addEventListener('blur', onWinBlur);
  };

  function reset() {
    const prevId = pid;
    pid = null;
    detachWindow();
    if (prevId !== null) {
      try { pad.releasePointerCapture(prevId); } catch { /* ignore */ }
    }
    knob.style.transform = 'translate(0px, 0px)';
    onMove(0, 0, false);
  }

  const onDown = (e: PointerEvent) => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (pid !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pid = e.pointerId;
    try { pad.setPointerCapture(pid); } catch { /* window fallback handles drag */ }
    attachWindow();
    updateFromClient(e.clientX, e.clientY);
  };

  pad.addEventListener('pointerdown', onDown, { passive: false });

  return {
    reset,
    dispose() {
      reset();
      pad.removeEventListener('pointerdown', onDown);
    },
  };
}

export function bindHoldButton(
  el: HTMLElement,
  onSet: (on: boolean) => void
): BoundControl {
  let pid: number | null = null;
  let winAttached = false;

  const onWinEnd = (e: PointerEvent) => {
    if (pid === null || e.pointerId !== pid) return;
    e.stopPropagation();
    reset();
  };

  const onWinBlur = () => {
    if (pid !== null) reset();
  };

  const detachWindow = () => {
    if (!winAttached) return;
    winAttached = false;
    window.removeEventListener('pointerup', onWinEnd);
    window.removeEventListener('pointercancel', onWinEnd);
    window.removeEventListener('blur', onWinBlur);
  };

  const attachWindow = () => {
    if (winAttached) return;
    winAttached = true;
    window.addEventListener('pointerup', onWinEnd);
    window.addEventListener('pointercancel', onWinEnd);
    window.addEventListener('blur', onWinBlur);
  };

  function reset() {
    const prevId = pid;
    pid = null;
    detachWindow();
    if (prevId !== null) {
      try { el.releasePointerCapture(prevId); } catch { /* ignore */ }
    }
    el.classList.remove('is-pressed');
    onSet(false);
  }

  const onDown = (e: PointerEvent) => {
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    if (pid !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pid = e.pointerId;
    try { el.setPointerCapture(pid); } catch { /* window fallback handles release */ }
    attachWindow();
    el.classList.add('is-pressed');
    onSet(true);
  };

  el.addEventListener('pointerdown', onDown, { passive: false });

  return {
    reset,
    dispose() {
      reset();
      el.removeEventListener('pointerdown', onDown);
    },
  };
}
