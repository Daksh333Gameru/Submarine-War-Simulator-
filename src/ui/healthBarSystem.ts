import * as THREE from 'three';
import { getHealthBarColor } from './plainLabels.ts';

interface BarSlot {
  wrap: HTMLDivElement;
  fill: HTMLDivElement;
  label: HTMLSpanElement;
  track: HTMLDivElement;
  active: boolean;
  smoothRatio: number;
}

const POOL_SIZE = 16;
const _proj = new THREE.Vector3();

/**
 * Unified pooled DOM overhead healthbar overlay for Guards, Raiders, Allies,
 * and damaged/locked Stage 4 enemy warships.
 * - Zero per-frame DOM allocations (all 16 slots pre-created once)
 * - Healthy (100%) allies stay completely uncluttered (no overhead bar)
 * - Pulsing red "+ KNOCKED (24s)" badge for downed teammates (hidden when occluded)
 * - Auto-hides behind camera, offscreen, dead, or when occluded
 */
export function createHealthBarSystem(parentEl: HTMLElement) {
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[24] overflow-hidden select-none';
  root.dataset.healthbarOverlay = '1';
  parentEl.appendChild(root);

  const slots: BarSlot[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;left:0;top:0;transform:translate(-50%,-100%);display:none;flex-direction:column;align-items:center;gap:1px;will-change:transform;';
    const label = document.createElement('span');
    label.style.cssText =
      'font-size:11px;line-height:1.15;font-weight:700;color:#f8fafc;text-shadow:0 1px 2px rgba(0,0,0,0.9);white-space:nowrap;display:none;padding:0;border-radius:3px;';
    const track = document.createElement('div');
    track.style.cssText =
      'width:44px;height:6px;border-radius:9999px;background:rgba(10,16,24,0.82);border:1px solid rgba(148,163,184,0.45);overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.55);';
    const fill = document.createElement('div');
    fill.style.cssText =
      'height:100%;width:100%;border-radius:9999px;background:#ef4444;transition:width 120ms linear;';
    track.appendChild(fill);
    wrap.append(label, track);
    root.appendChild(wrap);
    slots.push({ wrap, fill, label, track, active: false, smoothRatio: 1 });
  }

  let cursor = 0;
  let visible = true;
  let shipBarsEnabled = true;

  function beginFrame() {
    cursor = 0;
    for (let i = 0; i < POOL_SIZE; i++) slots[i].active = false;
  }

  function projectSlot(worldPos: THREE.Vector3, camera: THREE.Camera): BarSlot | null {
    _proj.copy(worldPos).project(camera);
    if (_proj.z < -1 || _proj.z > 1 || _proj.x < -1.04 || _proj.x > 1.04 || _proj.y < -1.04 || _proj.y > 1.04) return null;
    const slot = slots[cursor++];
    slot.active = true;
    slot.wrap.style.display = 'flex';
    slot.wrap.style.left = `${((_proj.x * 0.5 + 0.5) * 100).toFixed(2)}%`;
    slot.wrap.style.top = `${((-_proj.y * 0.5 + 0.5) * 100).toFixed(2)}%`;
    return slot;
  }

  function pushWorldBar(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    hpRatio: number,
    kind: 'enemy' | 'ally' | 'ship',
    occluded = false,
    caption = '',
  ) {
    if (!visible || occluded || cursor >= POOL_SIZE || hpRatio <= 0.001) return;
    if (kind === 'ship' && !shipBarsEnabled) return;
    // Context-only ally clutter rule: hide overhead bar on full-health allies
    if (kind === 'ally' && hpRatio >= 0.999) return;
    const slot = projectSlot(worldPos, camera);
    if (!slot) return;
    const target = Math.max(0, Math.min(1, hpRatio));
    slot.smoothRatio += (target - slot.smoothRatio) * 0.35;
    if (Math.abs(target - slot.smoothRatio) < 0.01) slot.smoothRatio = target;
    slot.track.style.display = 'block';
    slot.fill.style.width = `${(slot.smoothRatio * 100).toFixed(1)}%`;
    slot.label.style.background = ''; slot.label.style.border = ''; slot.label.style.padding = '0';
    slot.label.classList.remove('animate-pulse');
    if (kind === 'enemy') {
      slot.fill.style.backgroundColor = '#ef4444';
      slot.track.style.width = '42px';
    } else if (kind === 'ally') {
      slot.fill.style.backgroundColor = '#22d3ee';
      slot.track.style.width = '40px';
    } else {
      slot.fill.style.backgroundColor = getHealthBarColor(target * 100);
      slot.track.style.width = '64px';
    }
    if (caption) {
      slot.label.style.display = 'block';
      slot.label.style.color = '#f8fafc';
      slot.label.textContent = caption;
    } else {
      slot.label.style.display = 'none';
    }
  }

  function pushDownedBadge(worldPos: THREE.Vector3, camera: THREE.Camera, secLeft: number, occluded = false) {
    if (!visible || occluded || cursor >= POOL_SIZE) return;
    const slot = projectSlot(worldPos, camera);
    if (!slot) return;
    slot.track.style.display = 'none';
    slot.label.style.display = 'block';
    slot.label.style.color = '#fee2e2';
    slot.label.style.background = 'rgba(153,27,27,0.92)';
    slot.label.style.border = '1px solid rgba(252,165,165,0.85)';
    slot.label.style.padding = '1px 5px';
    slot.label.textContent = `+ KNOCKED (${Math.max(1, Math.ceil(secLeft))}s)`;
    slot.label.classList.add('animate-pulse');
  }

  function endFrame() {
    for (let i = cursor; i < POOL_SIZE; i++) {
      if (slots[i].wrap.style.display !== 'none') slots[i].wrap.style.display = 'none';
    }
  }

  function clear() {
    cursor = 0;
    for (let i = 0; i < POOL_SIZE; i++) {
      slots[i].active = false;
      slots[i].smoothRatio = 1;
      slots[i].wrap.style.display = 'none';
      slots[i].label.classList.remove('animate-pulse');
    }
  }

  function setVisible(on: boolean) {
    visible = on;
    if (!on) clear();
  }
  function setShipBarsEnabled(on: boolean) { shipBarsEnabled = on; }

  function dispose() {
    clear();
    root.remove();
  }

  return { beginFrame, pushWorldBar, pushDownedBadge, endFrame, clear, setVisible, setShipBarsEnabled, dispose };
}

export type HealthBarSystem = ReturnType<typeof createHealthBarSystem>;
