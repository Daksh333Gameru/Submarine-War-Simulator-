import * as THREE from 'three';
import { getHealthBarColor } from './plainLabels.ts';

interface BarSlot {
  wrap: HTMLDivElement;
  fill: HTMLDivElement;
  label: HTMLSpanElement;
  active: boolean;
  smoothRatio: number;
}

const POOL_SIZE = 16;
const _proj = new THREE.Vector3();

/**
 * Unified pooled DOM overhead healthbar overlay for Guards, Raiders, Allies,
 * and damaged/locked Stage 4 enemy warships.
 * - Zero per-frame DOM allocations (all 16 slots pre-created once)
 * - Rounded dark capsule (rgba(10,16,24,0.82), 1px border) with smooth drain
 * - Red = Enemy, Cyan/Green = Ally, Green->Yellow->Red for Warships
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
      'font-size:11px;line-height:1;font-weight:700;color:#f8fafc;text-shadow:0 1px 2px rgba(0,0,0,0.9);white-space:nowrap;display:none;';
    const track = document.createElement('div');
    track.style.cssText =
      'width:44px;height:6px;border-radius:9999px;background:rgba(10,16,24,0.82);border:1px solid rgba(148,163,184,0.45);overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.55);';
    const fill = document.createElement('div');
    fill.style.cssText =
      'height:100%;width:100%;border-radius:9999px;background:#ef4444;transition:width 120ms linear;';
    track.appendChild(fill);
    wrap.append(label, track);
    root.appendChild(wrap);
    slots.push({ wrap, fill, label, active: false, smoothRatio: 1 });
  }

  let cursor = 0;
  let visible = true;

  function beginFrame() {
    cursor = 0;
    for (let i = 0; i < POOL_SIZE; i++) slots[i].active = false;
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
    _proj.copy(worldPos).project(camera);
    // Hide strictly behind camera or outside clip frustum
    if (_proj.z < -1 || _proj.z > 1 || _proj.x < -1.04 || _proj.x > 1.04 || _proj.y < -1.04 || _proj.y > 1.04) return;
    const slot = slots[cursor++];
    const target = Math.max(0, Math.min(1, hpRatio));
    slot.smoothRatio += (target - slot.smoothRatio) * 0.35;
    if (Math.abs(target - slot.smoothRatio) < 0.01) slot.smoothRatio = target;
    slot.active = true;
    const xPct = (_proj.x * 0.5 + 0.5) * 100;
    const yPct = (-_proj.y * 0.5 + 0.5) * 100;
    slot.wrap.style.display = 'flex';
    slot.wrap.style.left = `${xPct.toFixed(2)}%`;
    slot.wrap.style.top = `${yPct.toFixed(2)}%`;
    slot.fill.style.width = `${(slot.smoothRatio * 100).toFixed(1)}%`;
    if (kind === 'enemy') {
      slot.fill.style.backgroundColor = '#ef4444';
      (slot.wrap.lastChild as HTMLDivElement).style.width = '42px';
    } else if (kind === 'ally') {
      slot.fill.style.backgroundColor = '#22d3ee';
      (slot.wrap.lastChild as HTMLDivElement).style.width = '40px';
    } else {
      slot.fill.style.backgroundColor = getHealthBarColor(target * 100);
      (slot.wrap.lastChild as HTMLDivElement).style.width = '64px';
    }
    if (caption) {
      slot.label.style.display = 'block';
      slot.label.textContent = caption;
    } else {
      slot.label.style.display = 'none';
    }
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
    }
  }

  function setVisible(on: boolean) {
    visible = on;
    if (!on) clear();
  }

  function dispose() {
    clear();
    root.remove();
  }

  return { beginFrame, pushWorldBar, endFrame, clear, setVisible, dispose };
}

export type HealthBarSystem = ReturnType<typeof createHealthBarSystem>;
