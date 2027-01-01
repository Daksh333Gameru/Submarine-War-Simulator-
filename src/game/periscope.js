import * as THREE from 'three';
import { getWaveHeight } from './ocean.js';
import { getMouseSensitivity } from '../input/inputMode.ts';

const PERISCOPE_DEPTH_LIMIT = 8.0;
const BASE_FOV = 38.0; // ~1.5x optical zoom
const HIGH_ZOOM_FOV = 10.5; // ~6x optical zoom
const KEY_TURN_SPEED = 1.25; // rad/s when rotating via A/D or Arrow keys
const LOCK_HALF_ANGLE_RAD = 0.085; // ~4.9 deg horizontal lock cone
const TORP_LEAD_SPEED = 65.0;
const _leadVec = new THREE.Vector3();

/**
 * Live exterior periscope optical camera rig mounted above the submarine sail/mast.
 * Enforces the <= 12m above-surface depth rule and provides 360° drag/touch/key rotation,
 * 1.5x / 6x zoom, and closest target-ship range & lock telemetry along the sightline.
 */
export function createPeriscopeSystem(domElement) {
  let active = false;
  let relYaw = 0; // Relative yaw from submarine heading (0 = straight ahead -Z)
  let pitch = -0.025;
  let zoomed = false;
  let currentFov = BASE_FOV;
  let isUnderwater = false;
  let dragId = null;
  let lastX = 0;
  let lastY = 0;
  let lastLockedShip = null, launchKick = 0;
  const hiddenMeshes = [];

  function restoreHiddenMeshes() {
    for (let i = 0; i < hiddenMeshes.length; i++) {
      hiddenMeshes[i].obj.visible = hiddenMeshes[i].prev;
    }
    hiddenMeshes.length = 0;
  }

  function hideSuperstructure(subRoot) {
    restoreHiddenMeshes();
    if (!subRoot || !subRoot.children) return;
    for (let i = 0; i < subRoot.children.length; i++) {
      const child = subRoot.children[i];
      if (child.position && child.position.y >= 3.2) {
        hiddenMeshes.push({ obj: child, prev: child.visible });
        child.visible = false;
      }
    }
  }

  const onPointerDown = (e) => {
    if (!active || dragId !== null || e.target !== domElement) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    dragId = e.pointerId;
    try { domElement.setPointerCapture(dragId); } catch { /* ignore */ }
    lastX = e.clientX;
    lastY = e.clientY;
  };

  const onPointerMove = (e) => {
    if (!active || e.pointerId !== dragId) return;
    e.preventDefault();
    const dx = THREE.MathUtils.clamp(e.clientX - lastX, -64, 64), dy = THREE.MathUtils.clamp(e.clientY - lastY, -64, 64);
    lastX = e.clientX; lastY = e.clientY;
    const zoomScale = zoomed ? 0.28 : 0.72, sens = (e.pointerType === 'touch' ? 0.0046 : 0.0036 * getMouseSensitivity()) * zoomScale;
    relYaw -= dx * sens; pitch = THREE.MathUtils.clamp(pitch - dy * sens * 0.7, -0.34, 0.36);
  };
  const onMouseMoveLock = (e) => {
    if (!active || document.pointerLockElement !== domElement) return;
    const sens = 0.0028 * getMouseSensitivity() * (zoomed ? 0.32 : 0.85);
    relYaw -= THREE.MathUtils.clamp(e.movementX, -64, 64) * sens; pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.movementY, -64, 64) * sens * 0.7, -0.34, 0.36);
  };
  const onWheel = (e) => { if (!active) return; e.preventDefault(); if (e.deltaY < -6) zoomed = true; else if (e.deltaY > 6) zoomed = false; };
  const onPointerUp = (e) => { if (e.pointerId !== dragId) return; try { domElement.releasePointerCapture(e.pointerId); } catch { /* ignore */ } dragId = null; };
  const onBlur = () => { dragId = null; };
  domElement.addEventListener('pointerdown', onPointerDown, { passive: false });
  domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('mousemove', onMouseMoveLock);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp); window.addEventListener('pointercancel', onPointerUp); window.addEventListener('blur', onBlur);

  function setActive(nextActive, subState, subRoot) {
    active = Boolean(nextActive);
    dragId = null;
    if (active) {
      hideSuperstructure(subRoot);
      if (subState) {
        relYaw = 0;
        pitch = -0.025;
        currentFov = zoomed ? HIGH_ZOOM_FOV : BASE_FOV;
      }
    } else {
      restoreHiddenMeshes();
    }
  }

  function toggleZoom() {
    zoomed = !zoomed;
    return zoomed;
  }

  function getAimHeading(subState) {
    return (subState ? subState.heading : 0) + relYaw;
  }

  function getBearingDegrees(subState) {
    const deg = (-THREE.MathUtils.radToDeg(getAimHeading(subState))) % 360;
    return deg < 0 ? deg + 360 : deg;
  }

  function getRelBearingDegrees() {
    const deg = (-THREE.MathUtils.radToDeg(relYaw)) % 360;
    return deg < 0 ? deg + 360 : deg;
  }

  function findLockedTarget(subState, ships, worldHeading) {
    if (!ships || !ships.length || isUnderwater) return null;
    const fx = -Math.sin(worldHeading);
    const fz = -Math.cos(worldHeading);
    const sx = subState.position.x;
    const sz = subState.position.z;
    const cone = zoomed ? LOCK_HALF_ANGLE_RAD * 0.65 : LOCK_HALF_ANGLE_RAD;
    let best = null;
    let bestAng = cone;
    for (let i = 0; i < ships.length; i++) {
      const sh = ships[i];
      if (!sh.active || !sh.alive) continue;
      const dx = sh.x - sx;
      const dz = sh.z - sz;
      const dist = Math.hypot(dx, dz);
      if (dist < 1 || dist > 900) continue;
      const dot = THREE.MathUtils.clamp((dx * fx + dz * fz) / dist, -1, 1);
      const ang = Math.acos(dot);
      // Scale slight angular allowance by ship length (~44m broadside)
      const shipTol = Math.min(0.16, Math.atan2(22, dist));
      if (ang < Math.max(bestAng, shipTol) && (!best || ang < best.ang)) {
        best = { distMeters: Math.round(dist), ang, ship: sh };
      }
    }
    if (best) lastLockedShip = best.ship;
    return best;
  }

  function update(dt, elapsed, camera, subState, input, ships) {
    if (!active) return null;

    // 360° keyboard rotation via A/D or ArrowLeft/ArrowRight
    const turnAxis = input ? input.periscopeTurn || 0 : 0;
    if (turnAxis !== 0) {
      const zScale = zoomed ? 0.4 : 1.0;
      relYaw -= turnAxis * KEY_TURN_SPEED * zScale * dt;
    }

    // Mount camera clear above the sail/mast optical line (local Z = -7.12, Y = 12.25)
    const sinH = Math.sin(subState.heading);
    const cosH = Math.cos(subState.heading);
    const mx = subState.position.x + sinH * 7.12;
    const mz = subState.position.z + cosH * 7.12;
    const waveY = getWaveHeight(mx, mz, elapsed);
    const mastTopY = subState.position.y + 12.25;

    // Depth rule: <= 12m keeps lens clear above surface; > 12m dips below waterline
    isUnderwater = subState.depth > PERISCOPE_DEPTH_LIMIT;
    const targetY = isUnderwater
      ? Math.min(waveY - 2.4, mastTopY)
      : Math.max(mastTopY, waveY + 3.15);

    launchKick = Math.max(0, launchKick - dt / 0.35);
    const kP = launchKick * launchKick * 0.038, kY = (Math.random() - 0.5) * launchKick * 0.012;
    const worldHeading = subState.heading + relYaw;
    camera.position.set(mx, targetY, mz);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch + kP, worldHeading + kY, 0);

    const targetFov = zoomed ? HIGH_ZOOM_FOV : BASE_FOV;
    currentFov = THREE.MathUtils.damp(currentFov, targetFov, 10.0, dt);
    if (Math.abs(camera.fov - currentFov) > 0.04) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    const locked = findLockedTarget(subState, ships, worldHeading);
    let leadPip = null;
    if (locked && locked.ship) {
      const sh = locked.ship;
      const spd = sh.ai && Number.isFinite(sh.ai.speed) ? sh.ai.speed : 0;
      const tInt = locked.distMeters / TORP_LEAD_SPEED;
      _leadVec.set(
        sh.x - Math.sin(sh.heading) * spd * tInt,
        2.6,
        sh.z - Math.cos(sh.heading) * spd * tInt,
      );
      _leadVec.project(camera);
      if (_leadVec.z >= -1 && _leadVec.z <= 1) {
        leadPip = { xPct: (_leadVec.x * 0.5 + 0.5) * 100, yPct: (-_leadVec.y * 0.5 + 0.5) * 100 };
      }
    }
    const targetHpPct = locked && locked.ship
      ? Math.max(0, Math.min(100, Math.round(((locked.ship.hp ?? locked.ship.maxHp ?? 100) / Math.max(1, locked.ship.maxHp ?? 100)) * 100)))
      : null;
    return {
      worldHeading,
      bearingDeg: Math.round(getBearingDegrees(subState)) % 360,
      relBearingDeg: Math.round(getRelBearingDegrees()) % 360,
      depth: subState.depth,
      isUnderwater,
      zoomed,
      targetDist: locked ? locked.distMeters : null,
      targetHpPct,
      leadPip,
    };
  }

  function dispose() {
    restoreHiddenMeshes();
    domElement.removeEventListener('pointerdown', onPointerDown);
    domElement.removeEventListener('wheel', onWheel);
    window.removeEventListener('mousemove', onMouseMoveLock);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('blur', onBlur);
  }

  function reset() {
    active = false; dragId = null; relYaw = 0; pitch = -0.025;
    zoomed = false; currentFov = BASE_FOV; isUnderwater = false; lastLockedShip = null;
    restoreHiddenMeshes();
  }

  return {
    setActive,
    reset,
    isActive: () => active,
    toggleZoom,
    isZoomed: () => zoomed,
    getAimHeading,
    getLastLockedTarget: () => (lastLockedShip && lastLockedShip.active && lastLockedShip.alive ? { x: lastLockedShip.x, z: lastLockedShip.z } : null),
    getLockedShip: () => (lastLockedShip && lastLockedShip.active && lastLockedShip.alive ? lastLockedShip : null),
    clearLastLockedTarget: () => { lastLockedShip = null; },
    addLaunchKick: () => { launchKick = 1.0; },
    isUnderwater: () => isUnderwater,
    update,
    dispose,
    PERISCOPE_DEPTH_LIMIT,
  };
}
