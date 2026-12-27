/**
 * Unified command input store bridging desktop keyboard controls and
 * mobile touch levers/rudder pad.
 */
export function createInputController(actions = {}) {
  const keys = Object.create(null);

  const state = {
    throttle: 0.2,      // -1.0 (Full Astern) to +1.0 (Full Ahead)
    throttleDelta: 0,   // Continuous keyboard rate
    rudder: 0,          // Final active rudder (-1 Port to +1 Starboard)
    touchRudder: 0,
    touchRudderActive: false,
    depthTarget: 0,     // 0m (Surface) to 60m (Deep)
    depthDelta: 0,
    walkX: 0,           // Interior strafe (-1 left to +1 right)
    walkZ: 0,           // Interior walk (-1 back to +1 forward)
    periscopeTurn: 0,   // Periscope yaw axis (-1 left to +1 right)
    touchWalkX: 0,
    touchWalkZ: 0,
    touchWalkActive: false,
  };

  let enabled = false;
  let station = 'walk'; // 'walk' | 'helm' | 'periscope'

  function recomputeKeyboardAxes() {
    if (!enabled) {
      state.throttleDelta = 0; state.depthDelta = 0;
      state.walkX = 0; state.walkZ = 0; state.periscopeTurn = 0;
      if (!state.touchRudderActive) state.rudder = 0;
      return;
    }

    const wFwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const adStrafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const arrFwd = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);
    const arrTurn = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);

    if (station === 'periscope') {
      state.walkX = 0; state.walkZ = 0;
      state.periscopeTurn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      state.throttleDelta = 0;
      state.depthDelta = ((keys.KeyQ || keys.PageDown) ? 1 : 0) - ((keys.KeyE || keys.PageUp) ? 1 : 0);
      if (!state.touchRudderActive) state.rudder = 0;
      return;
    }

    state.periscopeTurn = 0;
    if (station === 'helm') {
      state.walkX = 0; state.walkZ = 0;
      state.throttleDelta = wFwd || arrFwd;
      if (!state.touchRudderActive) state.rudder = adStrafe || arrTurn;
      const dive = keys.KeyQ || keys.ShiftLeft || keys.ShiftRight || keys.PageDown ? 1 : 0;
      const rise = keys.KeyE || keys.KeyR || keys.PageUp ? 1 : 0;
      state.depthDelta = dive - rise;
      return;
    }

    // Free walking: only WASD / touch joystick active; sub holds heading/speed/depth steady
    state.walkX = state.touchWalkActive ? state.touchWalkX : adStrafe;
    state.walkZ = state.touchWalkActive ? state.touchWalkZ : wFwd;
    state.throttleDelta = 0; state.depthDelta = 0;
    if (!state.touchRudderActive) state.rudder = 0;
  }

  function onKeyDown(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const code = e.code;

    if (
      code === 'ArrowUp' || code === 'ArrowDown' ||
      code === 'ArrowLeft' || code === 'ArrowRight' ||
      code === 'Space' || code === 'Tab' || code === 'PageUp' || code === 'PageDown'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'Escape' && (actions.onEscape || actions.onToggleMenu)) {
        (actions.onEscape || actions.onToggleMenu)();
        return;
      }
      if (code === 'KeyP' && actions.onTogglePause) { actions.onTogglePause(); return; }
      if (code === 'KeyM' && actions.onToggleMute) { actions.onToggleMute(); return; }
    }

    if (!enabled) return;
    keys[code] = true;

    if (!e.repeat) {
      if (code === 'KeyX' && station === 'helm') state.throttle = 0;
      else if (code === 'KeyF' && actions.onKeyF) actions.onKeyF();
      else if (code === 'KeyE' && actions.onKeyE) actions.onKeyE();
      else if (code === 'KeyV' && station === 'periscope' && actions.onExitStation) actions.onExitStation();
      else if (code === 'KeyZ' && station === 'periscope' && actions.onToggleZoom) actions.onToggleZoom();
      else if (code === 'KeyH' && station !== 'periscope' && actions.onToggleHud) actions.onToggleHud();
      else if ((code === 'Space' || code === 'KeyT') && station === 'periscope' && actions.onFireTorpedo) actions.onFireTorpedo();
    }
    recomputeKeyboardAxes();
  }

  function onKeyUp(e) {
    keys[e.code] = false;
    recomputeKeyboardAxes();
  }

  function onBlur() {
    for (const k of Object.keys(keys)) keys[k] = false;
    state.touchRudderActive = false; state.touchRudder = 0;
    state.touchWalkActive = false; state.touchWalkX = 0; state.touchWalkZ = 0;
    recomputeKeyboardAxes();
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (!enabled) {
      for (const k of Object.keys(keys)) keys[k] = false;
      state.touchRudderActive = false;
      state.touchRudder = 0;
      state.touchWalkActive = false;
      state.touchWalkX = 0;
      state.touchWalkZ = 0;
    }
    recomputeKeyboardAxes();
  }

  function setStation(next) {
    station = next === 'helm' || next === 'periscope' ? next : 'walk';
    // Clear active walk/rudder inputs cleanly while preserving throttle & depthTarget
    state.touchWalkActive = false; state.touchWalkX = 0; state.touchWalkZ = 0;
    state.touchRudderActive = false; state.touchRudder = 0; state.rudder = 0;
    state.throttleDelta = 0; state.depthDelta = 0; state.periscopeTurn = 0;
    recomputeKeyboardAxes();
  }

  function setTouchWalk(x, z, active) {
    state.touchWalkActive = active;
    state.touchWalkX = x;
    state.touchWalkZ = z;
    recomputeKeyboardAxes();
  }

  function setTouchRudder(value, active) {
    state.touchRudderActive = active;
    state.touchRudder = value;
    if (active) state.rudder = value;
    else recomputeKeyboardAxes();
  }

  function setThrottle(value) { state.throttle = Math.max(-1, Math.min(1, value)); }
  function setDepthTarget(meters, maxDepth = 60) { state.depthTarget = Math.max(0, Math.min(maxDepth, meters)); }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  return {
    state, setEnabled, setStation, getStation: () => station, setTouchWalk,
    setTouchRudder, setThrottle, setDepthTarget, dispose,
  };
}
