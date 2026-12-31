import { createResourceTracker } from '../game/resourceTracker.ts';
import { createDeckMultitouch } from '../input/deckMultitouch.ts';

export interface SubDefenseHudCallbacks {
  onMove: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFire: (on: boolean) => void;
  onScopeToggle: () => void;
  onCrouchToggle: () => void;
  onReload: () => void;
  onActionTap: () => void;
  onActionHold: (on: boolean) => void;
}

export interface SubDefenseHudData {
  visible: boolean;
  rhibInbound: boolean;
  rhibDistM: number;
  rhibBearingDeg: number;
  siegePhase: 'IDLE' | 'HATCH_SIEGE' | 'INTERIOR_RAID' | 'PATCH_REQUIRED';
  hatchHp: number;
  c4Armed: boolean;
  equipped: boolean;
  inPeriscope: boolean;
  ammo: number;
  magSize: number;
  reloading: boolean;
  crouched: boolean;
  adsActive: boolean;
  adsWeight: number;
  hitFlash: number;
  hitHeadshot: boolean;
  hurtFlash: number;
  raidersAlive: number;
  raidersTotal: number;
  promptText: string;
  promptProgress01: number;
  wpX: number;
  wpY: number;
  wpLabel: string;
  wpVisible: boolean;
  alertText: string;
  alertTimer: number;
  repelledBannerTimer: number;
}

/**
 * Clean non-overlapping tactical HUD for Reverse Boarding, Top Hatch Siege,
 * 5-room interior FPS combat, lockable bulkhead doors, and [E] PATCH HATCH.
 * Zero CSS backdrop-filter over WebGL canvas; reuses deckMultitouch.ts on Mobile.
 */
export function createSubDefenseHud(parentEl: HTMLElement, cb: SubDefenseHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[34] hidden select-none';
  root.innerHTML = `
    <div data-sd-hurt class="pointer-events-none fixed inset-0 opacity-0 transition-opacity duration-75" style="box-shadow:inset 0 0 85px 24px rgba(239,68,68,0.68);"></div>

    <div data-sd-top class="fixed top-[max(2.9rem,calc(env(safe-area-inset-top)+2.5rem))] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 max-w-[min(92vw,420px)]">
      <div data-sd-rhib class="hidden px-3 py-1 rounded-[4px] bg-[#1a0a0d]/92 border border-red-400/75 font-display text-[11px] font-bold tracking-wide text-red-100 shadow-lg whitespace-nowrap">
        <span data-sd-rhib-txt>BOARDING BOAT INBOUND · BRG 000° · 120m</span>
      </div>
      <div data-sd-hatch class="hidden flex items-center gap-2 px-3 py-1 rounded-[4px] bg-[#061522]/92 border border-amber-400/65 shadow-lg">
        <span class="font-display text-[10px] font-bold tracking-wider text-amber-200 whitespace-nowrap">TOP HATCH INTEGRITY</span>
        <div class="w-24 sm:w-32 h-2 rounded-[2px] bg-slate-950 border border-amber-500/40 overflow-hidden">
          <div data-sd-hatch-bar class="h-full bg-amber-400 transition-[width] duration-75" style="width:100%"></div>
        </div>
        <span data-sd-hatch-val class="font-telemetry text-[11px] font-bold text-amber-100 tabular-nums w-8 text-right">100%</span>
        <span data-sd-c4 class="hidden px-1 py-0.5 rounded-[2px] bg-red-600/90 font-display text-[9px] font-bold text-white animate-pulse">C4</span>
      </div>
      <div data-sd-stats class="hidden flex items-center gap-3 px-2.5 py-0.5 rounded-[4px] bg-[#041320]/90 border border-cyan-400/40 font-telemetry text-[11px]">
        <span class="text-amber-200">RAIDERS <strong data-sd-raiders>0/0</strong></span>
        <span class="text-cyan-100"><strong data-sd-ammo>24/24</strong></span>
      </div>
      <div data-sd-alert class="hidden px-3 py-1 rounded-[4px] bg-[#041320]/92 border border-cyan-300/50 font-telemetry text-[11px] text-cyan-50 text-center shadow-lg"></div>
      <div data-sd-repelled class="hidden px-3.5 py-1 rounded-[4px] bg-emerald-950/92 border border-emerald-400/80 font-display text-xs font-bold tracking-wider text-emerald-200 shadow-lg whitespace-nowrap">
        BOARDERS REPELLED +350
      </div>
    </div>

    <div data-sd-wp class="hidden fixed -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-[3px] bg-[#041320]/88 border border-amber-300/80 font-display text-[10px] font-bold tracking-wider text-amber-100 whitespace-nowrap">ARMORY</div>

    <div data-sd-cross-wrap class="hidden fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center">
      <div data-sd-cross class="w-3.5 h-3.5 rounded-full border border-cyan-200/85"></div>
      <div data-sd-hit class="pointer-events-none absolute inset-0 flex items-center justify-center" style="opacity:0;transform:scale(0.95);color:#bbf7d0;">
        <span class="absolute w-[1.5px] h-2 bg-current rotate-45 -translate-x-1.5 -translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 translate-x-1.5 -translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 -translate-x-1.5 translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current rotate-45 translate-x-1.5 translate-y-1.5"></span>
      </div>
    </div>

    <button type="button" data-sd-act class="pointer-events-auto hidden fixed left-1/2 bottom-[max(5.0rem,calc(env(safe-area-inset-bottom)+4.5rem))] -translate-x-1/2 min-h-[42px] px-4 rounded-lg bg-[#051a2a]/92 border border-amber-300/80 font-display text-xs font-bold tracking-wider text-amber-100 shadow-xl overflow-hidden cursor-pointer whitespace-nowrap">
      <span data-sd-act-bar class="absolute inset-y-0 left-0 bg-amber-400/35 pointer-events-none" style="width:0%"></span>
      <span data-sd-act-txt class="relative">[E] GRAB RIFLE</span>
    </button>

    <div data-sd-fps class="pointer-events-none fixed inset-0 hidden select-none" style="touch-action:none;-webkit-user-select:none;">
      <div data-sd-pad class="pointer-events-auto fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(0.9rem,env(safe-area-inset-bottom))] w-24 h-24 rounded-full bg-[#041320]/65 border border-cyan-300/40 flex items-center justify-center touch-control">
        <div data-sd-knob class="w-10 h-10 rounded-full bg-cyan-300/50 border border-cyan-100/80 pointer-events-none"></div>
      </div>
      <div class="pointer-events-auto fixed right-[max(0.9rem,env(safe-area-inset-right))] bottom-[max(1.0rem,env(safe-area-inset-bottom))] flex items-end gap-2">
        <button type="button" data-sd-crouch aria-pressed="false" class="w-12 h-12 rounded-full tac-btn text-[10px] font-display font-bold text-slate-100 cursor-pointer">CRCH</button>
        <button type="button" data-sd-reload class="w-12 h-12 rounded-full tac-btn text-[10px] font-display font-bold text-slate-100 cursor-pointer">R</button>
        <button type="button" data-sd-scope aria-pressed="false" class="w-14 h-14 rounded-full tac-btn border-cyan-300/55 text-[10px] font-display font-bold text-cyan-100 cursor-pointer">SCOPE</button>
        <button type="button" data-sd-fire class="w-20 h-20 rounded-full bg-amber-400/90 hover:bg-amber-300 border border-amber-200/80 text-slate-950 font-display text-xs font-bold uppercase touch-control cursor-pointer">FIRE</button>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const hurtEl = q('[data-sd-hurt]'), rhibEl = q('[data-sd-rhib]'), rhibTxt = q('[data-sd-rhib-txt]');
  const hatchEl = q('[data-sd-hatch]'), hatchBar = q('[data-sd-hatch-bar]'), hatchVal = q('[data-sd-hatch-val]'), c4El = q('[data-sd-c4]');
  const statsEl = q('[data-sd-stats]'), raidersEl = q('[data-sd-raiders]'), ammoEl = q('[data-sd-ammo]');
  const alertEl = q('[data-sd-alert]'), repEl = q('[data-sd-repelled]'), wpEl = q('[data-sd-wp]');
  const crossWrap = q('[data-sd-cross-wrap]'), crossEl = q('[data-sd-cross]'), hitEl = q('[data-sd-hit]');
  const actBtn = q('[data-sd-act]'), actBar = q('[data-sd-act-bar]'), actTxt = q('[data-sd-act-txt]');
  const fpsEl = q('[data-sd-fps]'), crouchBtn = q('[data-sd-crouch]'), scopeBtn = q('[data-sd-scope]');

  let isPc = typeof document !== 'undefined' && document.documentElement?.dataset.inputMode === 'pc';
  const deckTouch = createDeckMultitouch(
    { hudRoot: fpsEl, movePad: q('[data-sd-pad]'), moveKnob: q('[data-sd-knob]'), fireBtn: q('[data-sd-fire]'), scopeBtn, crouchBtn, reloadBtn: q('[data-sd-reload]'), captureBtn: actBtn },
    { onMove: cb.onMove, onLookDelta: cb.onLookDelta, onFire: cb.onFire, onScopeToggle: cb.onScopeToggle, onCrouchToggle: cb.onCrouchToggle, onReload: cb.onReload, onCaptureTap: () => {} },
  );
  rt.listen(window, 'pelagic:inputmode', ((e: CustomEvent) => { isPc = e.detail === 'pc'; if (isPc) deckTouch.reset(); }) as EventListener);
  rt.listen(actBtn, 'pointerdown', (e) => { e.stopPropagation(); cb.onActionHold(true); cb.onActionTap(); });
  rt.listen(window, 'pointerup', () => cb.onActionHold(false));
  rt.listen(window, 'pointercancel', () => cb.onActionHold(false));

  function update(d: SubDefenseHudData) {
    root.classList.toggle('hidden', !d.visible);
    if (!d.visible) { deckTouch.setEnabled(false); return; }
    hurtEl.style.opacity = String(d.hurtFlash * 0.72);
    rhibEl.classList.toggle('hidden', !d.rhibInbound);
    if (d.rhibInbound) rhibTxt.textContent = `BOARDING BOAT INBOUND · BRG ${String(d.rhibBearingDeg).padStart(3, '0')}° · ${d.rhibDistM}m`;
    const showHatch = d.siegePhase !== 'IDLE';
    hatchEl.classList.toggle('hidden', !showHatch);
    if (showHatch) {
      hatchBar.style.width = `${d.hatchHp}%`;
      hatchBar.style.backgroundColor = d.hatchHp <= 20 ? '#ef4444' : d.hatchHp <= 50 ? '#f97316' : '#facc15';
      hatchVal.textContent = `${d.hatchHp}%`;
      c4El.classList.toggle('hidden', !d.c4Armed);
    }
    const showStats = d.siegePhase === 'INTERIOR_RAID' || d.equipped;
    statsEl.classList.toggle('hidden', !showStats);
    if (showStats) {
      raidersEl.textContent = `${d.raidersAlive}/${d.raidersTotal}`;
      ammoEl.textContent = d.reloading ? 'RELOAD' : `${d.ammo}/${d.magSize}`;
    }
    alertEl.classList.toggle('hidden', d.alertTimer <= 0 || !d.alertText);
    if (d.alertTimer > 0 && d.alertText) alertEl.textContent = d.alertText;
    repEl.classList.toggle('hidden', d.repelledBannerTimer <= 0);
    wpEl.classList.toggle('hidden', !d.wpVisible || d.inPeriscope);
    if (d.wpVisible && !d.inPeriscope) {
      wpEl.textContent = d.wpLabel;
      wpEl.style.left = `${(d.wpX * 100).toFixed(1)}%`;
      wpEl.style.top = `${(d.wpY * 100).toFixed(1)}%`;
    }
    const showFps = d.equipped && !d.inPeriscope;
    crossWrap.classList.toggle('hidden', !showFps);
    if (showFps) {
      crossEl.style.opacity = String(Math.max(0, 1 - d.adsWeight * 1.35));
      hitEl.style.opacity = String(d.hitFlash);
      hitEl.style.color = d.hitHeadshot ? '#fbbf24' : '#bbf7d0';
      hitEl.style.transform = `scale(${(0.9 + d.hitFlash * 0.25).toFixed(2)})`;
    }
    const showTouchFps = showFps && !isPc;
    fpsEl.classList.toggle('hidden', !showTouchFps);
    deckTouch.setEnabled(showTouchFps);
    crouchBtn.setAttribute('aria-pressed', d.crouched ? 'true' : 'false');
    scopeBtn.setAttribute('aria-pressed', d.adsActive ? 'true' : 'false');

    actBtn.classList.toggle('hidden', !d.promptText || d.inPeriscope);
    if (d.promptText && !d.inPeriscope) {
      actTxt.textContent = isPc ? d.promptText : d.promptText.replace('[E] ', '');
      actBar.style.width = `${Math.round(d.promptProgress01 * 100)}%`;
    }
  }

  function reset() { deckTouch.setEnabled(false); deckTouch.reset(); root.classList.add('hidden'); hurtEl.style.opacity = '0'; }
  function dispose() { deckTouch.dispose(); rt.disposeAll(); root.remove(); }
  return { update, reset, dispose };
}
