/**
 * Multi-touch pointer handlers for the left Rudder Pad and right
 * Throttle + Depth levers. Strictly isolates each finger by pointerId with
 * full stopPropagation and lostpointercapture cleanup so 2-4 fingers operate
 * simultaneously without ever interfering with each other or the 3D camera.
 */
export function bindTouchControls(elements, inputController, maxDepthM = 60) {
  const cleanups = [];

  function bindTrack(trackEl, onUpdate, onRelease) {
    let activeId = null, winAttached = false;

    const detachWin = () => {
      if (!winAttached) return;
      winAttached = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', onBlur);
    };
    const attachWin = () => {
      if (winAttached) return;
      winAttached = true;
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      window.addEventListener('blur', onBlur);
    };
    const finish = () => {
      const prev = activeId;
      activeId = null;
      detachWin();
      if (prev !== null) {
        try { trackEl.releasePointerCapture(prev); } catch { /* ignore */ }
      }
      if (onRelease) onRelease();
    };
    const down = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (activeId !== null) return;
      activeId = e.pointerId;
      try { trackEl.setPointerCapture(activeId); } catch { /* window fallback handles drag */ }
      attachWin();
      onUpdate(e);
    };
    const move = (e) => {
      if (activeId === null || e.pointerId !== activeId) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      onUpdate(e);
    };
    const up = (e) => {
      if (activeId === null || e.pointerId !== activeId) return;
      e.stopPropagation();
      finish();
    };
    const onBlur = () => { if (activeId !== null) finish(); };

    trackEl.addEventListener('pointerdown', down, { passive: false });
    cleanups.push(() => { finish(); trackEl.removeEventListener('pointerdown', down); });
  }

  function bindHorizontalPad(trackEl, onUpdate, onRelease) {
    bindTrack(trackEl, (e) => {
      const rect = trackEl.getBoundingClientRect();
      const norm = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      onUpdate(Math.max(-1, Math.min(1, norm)));
    }, onRelease);
  }

  function bindVerticalLever(trackEl, onRatio) {
    bindTrack(trackEl, (e) => {
      const rect = trackEl.getBoundingClientRect();
      const r = (e.clientY - rect.top) / Math.max(1, rect.height);
      onRatio(Math.max(0, Math.min(1, r)));
    });
  }

  // 1. Left Rudder Pad (-1 Port to +1 Starboard, springs back to 0)
  bindHorizontalPad(
    elements.rudderTrack,
    (val) => inputController.setTouchRudder(val, true),
    () => inputController.setTouchRudder(0, false)
  );

  // 2. Right Throttle Lever (top = +1 Full Ahead, center = 0 All Stop, bottom = -1 Full Astern)
  bindVerticalLever(elements.throttleTrack, (ratio) => {
    let val = 1 - ratio * 2;
    if (Math.abs(val) < 0.08) val = 0;
    inputController.setThrottle(val);
  });

  // 3. Right Depth Lever (top = 0m Surface, bottom = maxDepthM Deep)
  bindVerticalLever(elements.depthTrack, (ratio) => {
    const meters = ratio < 0.05 ? 0 : ratio * maxDepthM;
    inputController.setDepthTarget(meters, maxDepthM);
  });

  // Quick-action buttons respond instantaneously on multi-touch pointerdown
  const onStopDown = (e) => { e.preventDefault(); e.stopPropagation(); inputController.setThrottle(0); };
  const onSurfaceDown = (e) => { e.preventDefault(); e.stopPropagation(); inputController.setDepthTarget(0, maxDepthM); };
  elements.stopBtn.addEventListener('pointerdown', onStopDown);
  elements.surfaceBtn.addEventListener('pointerdown', onSurfaceDown);

  cleanups.push(() => {
    elements.stopBtn.removeEventListener('pointerdown', onStopDown);
    elements.surfaceBtn.removeEventListener('pointerdown', onSurfaceDown);
  });

  return () => {
    for (const fn of cleanups) fn();
  };
}
