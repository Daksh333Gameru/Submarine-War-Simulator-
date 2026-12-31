import type { PcStage } from '../input/pcControls.ts';
import type { ResolvedInputMode } from '../input/inputMode.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';

type HintRow = readonly [string, string];

const STAGE_TITLES: Record<PcStage, string> = {
  menu: 'Menu',
  cutscene: 'Cutscene',
  walk: 'Control Room',
  helm: 'Submarine Helm',
  periscope: 'Periscope View',
  abandon_alert: 'Hull Critical',
  sdv_escape: 'SDV Escape',
  deck_hijack: 'Deck Combat',
  sub_defense: 'Submarine Defense',
  captured_ship: 'Warship Bridge',
};

const STAGE_HINTS: Record<PcStage, readonly HintRow[]> = {
  menu: [['Mouse', 'Select menu options']],
  cutscene: [['Space / Enter', 'Skip cutscene']],
  walk: [
    ['WASD / Arrows', 'Walk interior'],
    ['Mouse / Drag', 'Look around'],
    ['P / Space', 'Toggle Periscope'],
    ['E', 'Take Helm (when near)'],
    ['1–4', 'Quick Helm Orders'],
    ['Esc', 'Pause / Settings'],
  ],
  helm: [
    ['W / S', 'Throttle Ahead / Astern'],
    ['A / D', 'Rudder Steer'],
    ['Q / E (Shift)', 'Dive / Surface'],
    ['P', 'Open Periscope'],
    ['1–4', 'Quick Helm Orders'],
    ['Esc / E', 'Exit Helm'],
  ],
  periscope: [
    ['Mouse / A·D', 'Pan 360°'],
    ['Wheel / F / Z', 'Zoom In / Out'],
    ['Left Click / Space', 'Fire Torpedo'],
    ['Q / E', 'Adjust Depth'],
    ['P / Right Click', 'Exit Periscope'],
  ],
  abandon_alert: [
    ['1', 'SURRENDER'],
    ['2', 'GRAB GEAR & EXIT'],
  ],
  sdv_escape: [
    ['WASD', 'Steer SDV'],
    ['Mouse / Drag', '3D Look'],
    ['Space / C', 'Swim Up / Dive Down'],
    ['Shift', 'Boost'],
    ['E / F', 'Board Ship (in reach)'],
  ],
  deck_hijack: [
    ['WASD', 'Move on Deck'],
    ['Mouse', 'Aim Carbine'],
    ['Left Click / F', 'Fire'],
    ['Right Click / V', 'ADS Zoom'],
    ['C / Ctrl', 'Crouch'],
    ['R', 'Reload'],
    ['E', 'Enter Bridge / Sit'],
  ],
  sub_defense: [
    ['WASD', 'Move Rooms'],
    ['Mouse', 'Aim Carbine'],
    ['Left Click / F', 'Fire'],
    ['Right Click / V', 'ADS Zoom'],
    ['C / Ctrl', 'Crouch'],
    ['R', 'Reload'],
    ['E', 'Grab / Seal Door / Patch Hatch'],
  ],
  captured_ship: [
    ['1 / 2 / 3 / X', 'Helm / Weapons / Chair / Walk'],
    ['W / S · A / D', 'Throttle / Rudder (Helm)'],
    ['Space / G / C', 'VLS / Cannon / CIWS (Weps)'],
    ['Right Click / V', 'Mast OPTIC / Binoc'],
    ['T', 'Tag Priority Target (Chair)'],
    ['E', 'Interact Nearby Station'],
    ['Tab / B', 'Crew Orders Panel'],
  ],
};

/**
 * Minimal PC-only keybind hints overlay:
 * - Completely hidden in Mobile mode
 * - Subtle bottom-right `[H] Controls` toggle pill
 * - Compact semi-transparent keybind card for the current stage
 * - Unobtrusive `"Click screen to aim (ESC to pause)"` pill during active FPS/Periscope
 */
export function createPcHintsOverlay(parentEl: HTMLElement) {
  const rt = createResourceTracker();
  let mode: ResolvedInputMode = 'pc';
  let stage: PcStage = 'menu';
  let visible = false;
  let cardOpen = false;
  let pointerLocked = false;

  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[34] hidden select-none';
  root.innerHTML = `
    <div data-pc-lock-pill class="hidden fixed left-1/2 bottom-[max(3.6rem,calc(env(safe-area-inset-bottom)+3.2rem))] -translate-x-1/2 px-3 py-1 rounded-md bg-[#041320]/82 border border-cyan-300/35 font-telemetry text-[11px] text-cyan-100/90 whitespace-nowrap shadow-md">
      Click screen to aim (ESC to pause)
    </div>
    <div class="pointer-events-auto fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col items-end gap-1.5">
      <div data-pc-card class="hidden w-[238px] max-w-[82vw] rounded-lg bg-[#041320]/88 border border-cyan-300/35 p-2.5 text-slate-100 shadow-2xl">
        <div class="flex items-center justify-between border-b border-slate-700/60 pb-1.5 mb-1.5">
          <span data-pc-title class="font-display text-[10px] font-bold uppercase tracking-[0.1em] text-cyan-300">Controls</span>
          <span class="font-telemetry text-[9px] text-slate-400">[H] Hide</span>
        </div>
        <div data-pc-rows class="space-y-1 text-[10px] font-telemetry"></div>
      </div>
      <button type="button" data-pc-toggle class="px-2 py-1 rounded-md bg-[#041320]/70 hover:bg-[#082236]/85 border border-cyan-300/28 font-telemetry text-[10px] text-slate-200/90 cursor-pointer whitespace-nowrap">
        <span class="text-cyan-300 font-bold">[H]</span> Controls
      </button>
    </div>
  `;
  parentEl.appendChild(root);

  const lockPill = root.querySelector('[data-pc-lock-pill]') as HTMLElement;
  const cardEl = root.querySelector('[data-pc-card]') as HTMLElement;
  const titleEl = root.querySelector('[data-pc-title]') as HTMLElement;
  const rowsEl = root.querySelector('[data-pc-rows]') as HTMLElement;
  const toggleBtn = root.querySelector('[data-pc-toggle]') as HTMLButtonElement;

  const renderRows = () => {
    titleEl.textContent = `${STAGE_TITLES[stage]} Controls`;
    const rows = STAGE_HINTS[stage] || [];
    rowsEl.innerHTML = rows
      .map(
        ([k, desc]) =>
          `<div class="flex items-center justify-between gap-2"><span class="px-1.5 py-0.5 rounded-[3px] bg-slate-800/90 border border-cyan-300/25 text-cyan-200 font-semibold whitespace-nowrap">${k}</span><span class="text-slate-300 text-right">${desc}</span></div>`,
      )
      .join('');
  };

  const sync = () => {
    const showRoot = mode === 'pc' && visible && stage !== 'menu';
    root.classList.toggle('hidden', !showRoot);
    if (!showRoot) return;
    cardEl.classList.toggle('hidden', !cardOpen);
    const showLock =
      !pointerLocked &&
      (stage === 'periscope' || stage === 'deck_hijack' || stage === 'sdv_escape' || stage === 'captured_ship');
    lockPill.classList.toggle('hidden', !showLock);
  };

  rt.listen(toggleBtn, 'click', (e) => {
    e.stopPropagation();
    cardOpen = !cardOpen;
    sync();
  });

  renderRows();

  return {
    setMode(next: ResolvedInputMode) {
      mode = next;
      if (mode !== 'pc') cardOpen = false;
      sync();
    },
    setStage(next: PcStage) {
      if (stage === next) return;
      stage = next;
      renderRows();
      sync();
    },
    setVisible(next: boolean) {
      visible = Boolean(next);
      sync();
    },
    setPointerLocked(next: boolean) {
      pointerLocked = Boolean(next);
      sync();
    },
    toggleCard() {
      if (mode !== 'pc') return;
      cardOpen = !cardOpen;
      sync();
    },
    dispose() {
      rt.disposeAll();
      root.remove();
    },
  };
}
