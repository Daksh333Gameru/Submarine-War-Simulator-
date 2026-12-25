import * as THREE from 'three';

const _delta = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _prevSubPos = new THREE.Vector3();

const MIN_DIST = 16;
const MAX_DIST = 135;
const MIN_PHI = 0.14;
const MAX_PHI = Math.PI - 0.16;
const MAX_FRAME_PX = 64;

/**
 * Multi-touch-proof 360-degree spherical orbit & pinch-zoom camera rig around
 * the moving 48m submarine, plus smooth Chase and Menu Showcase modes.
 * Strictly tracks ONLY pointers originating on the WebGL canvas so simultaneous
 * 2-4 finger HUD controls (Rudder + Throttle + Depth + Fire + Orbit) never glitch.
 */
export function createCameraRig(camera, domElement, initialSubPos, seabedY, isSoftwareGl) {
  const target = new THREE.Vector3(initialSubPos.x, initialSubPos.y + 2.2, initialSubPos.z - 1.5);
  _prevSubPos.copy(initialSubPos);

  // Spherical orbit state (theta = azimuth, phi = polar from +Y, radius = distance)
  let theta = Math.atan2(28, 36);
  let phi = Math.acos(13.5 / Math.hypot(28, 13.5, 36));
  let radius = Math.hypot(28, 13.5, 36);
  let targetTheta = theta;
  let targetPhi = phi;
  let targetRadius = radius;

  let mode = 'orbit'; // 'orbit' | 'chase'
  let onModeChange = null;
  let showcaseMode = true;
  let shake = 0, launchKick = 0;

  const controls = {
    enabled: false,
    target,
    update() { applyOrbitCamera(); },
  };

  function syncSphericalFromCamera() {
    const ox = camera.position.x - target.x;
    const oy = camera.position.y - target.y;
    const oz = camera.position.z - target.z;
    const r = Math.max(MIN_DIST, Math.min(MAX_DIST, Math.hypot(ox, oy, oz)));
    radius = targetRadius = r;
    theta = targetTheta = Math.atan2(ox, oz);
    phi = targetPhi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(oy / r, -1, 1)), MIN_PHI, MAX_PHI);
  }

  function applyOrbitCamera() {
    const sinP = Math.sin(phi);
    camera.position.set(
      target.x + radius * sinP * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * sinP * Math.cos(theta)
    );
    camera.lookAt(target);
  }
  applyOrbitCamera();

  // Strictly isolated canvas pointer map (completely immune to HUD touch pointers)
  const canvasPointers = new Map();
  let lastSingleX = 0, lastSingleY = 0;
  let lastPinchDist = 0, lastMidX = 0, lastMidY = 0;

  function resetGestureAnchors() {
    const pts = Array.from(canvasPointers.values());
    if (pts.length === 1) { lastSingleX = pts[0].x; lastSingleY = pts[0].y; }
    else if (pts.length >= 2) { lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y); lastMidX = (pts[0].x + pts[1].x) * 0.5; lastMidY = (pts[0].y + pts[1].y) * 0.5; }
  }

  function yieldChaseToOrbit() {
    if (mode === 'chase') {
      syncSphericalFromCamera();
      mode = 'orbit';
      if (onModeChange) onModeChange(mode);
    }
  }

  const onPointerDown = (e) => {
    if (!controls.enabled || e.target !== domElement) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { domElement.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    resetGestureAnchors();
    yieldChaseToOrbit();
  };

  const onPointerMove = (e) => {
    if (!canvasPointers.has(e.pointerId)) return;
    if (!controls.enabled) { canvasPointers.clear(); return; }
    e.preventDefault();
    canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(canvasPointers.values());
    const h = Math.max(240, domElement.clientHeight);
    const rotScale = (2 * Math.PI * 0.68) / h;

    if (pts.length === 1) {
      const dx = THREE.MathUtils.clamp(pts[0].x - lastSingleX, -MAX_FRAME_PX, MAX_FRAME_PX);
      const dy = THREE.MathUtils.clamp(pts[0].y - lastSingleY, -MAX_FRAME_PX, MAX_FRAME_PX);
      lastSingleX = pts[0].x;
      lastSingleY = pts[0].y;
      targetTheta -= dx * rotScale;
      targetPhi = THREE.MathUtils.clamp(targetPhi - dy * rotScale, MIN_PHI, MAX_PHI);
    } else if (pts.length >= 2) {
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const dDist = THREE.MathUtils.clamp(dist - lastPinchDist, -MAX_FRAME_PX, MAX_FRAME_PX);
      const dx = THREE.MathUtils.clamp(midX - lastMidX, -MAX_FRAME_PX, MAX_FRAME_PX);
      const dy = THREE.MathUtils.clamp(midY - lastMidY, -MAX_FRAME_PX, MAX_FRAME_PX);
      lastPinchDist = dist;
      lastMidX = midX;
      lastMidY = midY;
      targetRadius = THREE.MathUtils.clamp(targetRadius * (1 - dDist * 0.0045), MIN_DIST, MAX_DIST);
      targetTheta -= dx * rotScale * 0.65;
      targetPhi = THREE.MathUtils.clamp(targetPhi - dy * rotScale * 0.65, MIN_PHI, MAX_PHI);
    }
  };

  const onPointerUp = (e) => {
    if (!canvasPointers.has(e.pointerId)) return;
    canvasPointers.delete(e.pointerId);
    try { domElement.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    resetGestureAnchors();
  };

  const onWheel = (e) => {
    if (!controls.enabled) return;
    e.preventDefault();
    yieldChaseToOrbit();
    const zoomFactor = 1 + Math.sign(e.deltaY) * 0.1;
    targetRadius = THREE.MathUtils.clamp(targetRadius * zoomFactor, MIN_DIST, MAX_DIST);
  };

  domElement.addEventListener('pointerdown', onPointerDown); domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', onPointerUp); domElement.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('lostpointercapture', onPointerUp); domElement.addEventListener('wheel', onWheel, { passive: false });

  function setMode(nextMode) {
    const prev = mode;
    mode = nextMode === 'chase' ? 'chase' : 'orbit';
    if (prev === 'chase' && mode === 'orbit') syncSphericalFromCamera();
    if (onModeChange) onModeChange(mode);
  }

  function toggleMode() { setMode(mode === 'orbit' ? 'chase' : 'orbit'); return mode; }
  function setModeListener(cb) { onModeChange = cb; }
  function addShake(amount) { shake = Math.min(1.2, shake + amount); }
  function addLaunchKick() { launchKick = 1.0; }
  function setShowcase(active) {
    showcaseMode = Boolean(active);
    controls.enabled = !showcaseMode;
    canvasPointers.clear();
    if (!showcaseMode) syncSphericalFromCamera();
  }

  function update(dt, subState, elapsed = 0) {
    _delta.subVectors(subState.position, _prevSubPos);
    _prevSubPos.copy(subState.position);

    if (showcaseMode) {
      const angle = 0.64 + Math.sin(elapsed * 0.14) * 0.24;
      _desiredPos.set(subState.position.x + Math.sin(angle) * 48, subState.position.y + 13.0, subState.position.z + Math.cos(angle) * 48);
      _desiredTarget.set(subState.position.x - 5.5, subState.position.y + 2.0, subState.position.z - 2.0);
      camera.position.lerp(_desiredPos, Math.min(1, dt * 3.5));
      target.lerp(_desiredTarget, Math.min(1, dt * 4.5));
      camera.lookAt(target);
    } else if (mode === 'orbit') {
      target.add(_delta);
      const damp = isSoftwareGl ? 60 : 12;
      theta = THREE.MathUtils.damp(theta, targetTheta, damp, dt);
      phi = THREE.MathUtils.damp(phi, targetPhi, damp, dt);
      radius = THREE.MathUtils.damp(radius, targetRadius, damp, dt);
      applyOrbitCamera();
    } else {
      const sinH = Math.sin(subState.heading), cosH = Math.cos(subState.heading);
      _desiredPos.set(subState.position.x + sinH * 42, subState.position.y + 11.5, subState.position.z + cosH * 42);
      _desiredTarget.set(subState.position.x - sinH * 6, subState.position.y + 2.2, subState.position.z - cosH * 6);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, 4.2, dt);
      target.x = THREE.MathUtils.damp(target.x, _desiredTarget.x, 6.0, dt);
      target.y = THREE.MathUtils.damp(target.y, _desiredTarget.y, 6.0, dt);
      target.z = THREE.MathUtils.damp(target.z, _desiredTarget.z, 6.0, dt);
      camera.lookAt(target);
    }

    if (camera.position.y < seabedY + 2.5) camera.position.y = seabedY + 2.5;
    if (shake > 0.004) {
      const amp = shake * shake * 0.85;
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
      shake = Math.max(0, shake - dt * 1.45);
    }
    if (launchKick > 0.004) {
      const k = launchKick * launchKick;
      camera.position.y += k * 0.28;
      camera.position.x += (Math.random() - 0.5) * k * 0.24;
      launchKick = Math.max(0, launchKick - dt / 0.35);
    }

    const targetFov = 52 + Math.min(1, Math.abs(subState.speed) / 13.4) * 5.0;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.0, dt);
      camera.updateProjectionMatrix();
    }
  }

  function dispose() {
    domElement.removeEventListener('pointerdown', onPointerDown); domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerup', onPointerUp); domElement.removeEventListener('pointercancel', onPointerUp);
    domElement.removeEventListener('lostpointercapture', onPointerUp); domElement.removeEventListener('wheel', onWheel);
  }
  function syncFromCutscene(subState, resetDefault = false) {
    _prevSubPos.copy(subState.position); target.set(subState.position.x, subState.position.y + 2.2, subState.position.z - 1.5);
    if (resetDefault) { theta = targetTheta = Math.atan2(28, 36); phi = targetPhi = Math.acos(13.5 / Math.hypot(28, 13.5, 36)); radius = targetRadius = Math.hypot(28, 13.5, 36); applyOrbitCamera(); }
    else syncSphericalFromCamera();
    camera.fov = 52; camera.updateProjectionMatrix();
  }
  function resetShowcase(subState) {
    shake = 0; showcaseMode = true; mode = 'orbit'; controls.enabled = false; canvasPointers.clear(); _prevSubPos.copy(subState.position);
    camera.position.set(subState.position.x + Math.sin(0.64) * 48, subState.position.y + 13.0, subState.position.z + Math.cos(0.64) * 48);
    target.set(subState.position.x - 5.5, subState.position.y + 2.0, subState.position.z - 2.0);
    syncSphericalFromCamera(); camera.lookAt(target); camera.fov = 52; camera.updateProjectionMatrix();
  }

  return {
    controls, update, setMode, setShowcase, resetShowcase, syncFromCutscene, toggleMode, addShake, addLaunchKick,
    getMode: () => mode, setModeListener, dispose,
  };
}
