import type { SdvHudState } from '../game/sdvEscape.ts';
import type { HijackHudState } from '../game/deckHijack.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';
import { bindHoldButton, bindJoystickPad } from './touchInputHelper.ts';
import { createDeckMultitouch } from '../input/deckMultitouch.ts';

export interface HijackHudCallbacks {
  onGrabGear: () => void; onSurrender: () => void; onBoardShip: () => void;
  onSkipBoard: () => void; onSkipSurrender: () => void;
  onSdvSteer: (x: number, y: number) => void; onSdvBoost: (on: boolean) => void;
  onDeckMove: (x: number, y: number) => void; onDeckLook?: (dx: number, dy: number) => void;
  onDeckFire: (on: boolean) => void; onDeckScope?: () => void;
  onDeckReload: () => void; onDeckCrouch?: () => void; onDeckCaptureHold: (on: boolean) => void;
}

/**
 * Unified lightweight tactical dark-glass HUD for Abandon Ship Alert,
 * Underwater SDV Escape, Open-Deck Hijack FPS, and Surrender Cutscene.
 */
export function createHijackHud(parentEl: HTMLElement, cb: HijackHudCallbacks) {
  const rt = createResourceTracker();
  let calloutTimer = 0;
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[46] hidden select-none';
  root.innerHTML = `
    <div data-ab-red class="pointer-events-none fixed inset-0 hidden transition-opacity duration-150" style="box-shadow:inset 0 0 90px rgba(239,68,68,0.52);background:rgba(127,29,29,0.14);"></div>
    <div data-ab-blast class="pointer-events-none fixed inset-0" style="background:radial-gradient(circle,rgba(255,250,230,1) 0%,rgba(255,148,42,0.92) 55%,rgba(190,48,10,0.85) 100%);opacity:0;"></div>
    <div data-ab-flash class="pointer-events-none fixed inset-0 bg-[#020b14] transition-opacity duration-200" style="opacity:0;"></div>
    <div data-ab-callout class="pointer-events-none hidden fixed left-1/2 top-[max(3.4rem,calc(env(safe-area-inset-top)+2.7rem))] -translate-x-1/2 max-w-[min(88vw,440px)] px-3.5 py-1 tac-panel border-cyan-300/45 font-telemetry text-xs text-cyan-50 text-center"></div>

    <!-- Stage 1: Hull Failing 5.0s Fire Crisis Alert -->
    <div data-ab-alert class="pointer-events-auto fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 hidden w-[min(368px,90vw)] tac-panel border-red-400/70 p-4 text-slate-100 shadow-2xl">
      <div class="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-red-400/35">
        <span data-ab-alert-hdr class="font-display text-sm font-bold tracking-[0.09em] text-red-200 uppercase">HULL CRITICAL · ABANDON SHIP</span>
        <span data-ab-timer class="font-telemetry text-base font-bold text-red-300 tabular-nums">5.0s</span>
      </div>
      <div class="w-full h-2 mb-3 rounded-[2px] bg-slate-950/90 border border-red-500/40 overflow-hidden">
        <div data-ab-bar class="h-full bg-gradient-to-r from-red-500 via-orange-400 to-amber-300" style="width:100%;"></div>
      </div>
      <div class="flex flex-col gap-2">
        <button type="button" data-ab-grab class="min-h-[42px] px-3 rounded-[3px] bg-cyan-500/90 hover:bg-cyan-400 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.08em] cursor-pointer">GRAB GEAR &amp; EXIT</button>
        <button type="button" data-ab-surrender class="min-h-[38px] px-3 tac-btn text-xs font-display font-bold text-slate-200 border-slate-400/40 cursor-pointer">SURRENDER</button>
      </div>
    </div>

    <!-- Stage 2: SDV Underwater Escape (non-overlapping upper visor stack + lower Board Ship) -->
    <div data-ab-sdv class="pointer-events-none fixed inset-0 hidden">
      <div data-sdv-marker class="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
        <div class="w-4 h-4 border-2 border-cyan-300/90 rotate-45 rounded-[2px] shadow-[0_0_10px_rgba(56,189,248,0.55)]"></div>
      </div>
      <div class="fixed top-[max(0.55rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3 py-1 tac-panel text-[11px] font-telemetry whitespace-nowrap">
        <div class="flex items-center gap-1.5"><span class="text-cyan-200 font-bold">O2</span><div class="w-16 h-2 bg-slate-900/90 rounded-[2px] overflow-hidden border border-cyan-300/25"><div data-sdv-o2 class="h-full bg-cyan-300" style="width:100%"></div></div></div>
        <div class="flex items-center gap-1.5"><span class="text-emerald-200 font-bold">HP</span><div class="w-12 h-2 bg-slate-900/90 rounded-[2px] overflow-hidden border border-emerald-300/25"><div data-sdv-hp class="h-full bg-emerald-400" style="width:100%"></div></div></div>
        <span data-sdv-depth class="text-slate-200">10m</span>
      </div>
      <div class="fixed top-[max(2.75rem,calc(env(safe-area-inset-top)+2.2rem))] left-1/2 -translate-x-1/2 pointer-events-none">
        <span data-sdv-dist class="inline-block px-2.5 py-0.5 rounded-full bg-[#041320]/90 border border-cyan-300/55 font-telemetry text-[11px] font-bold text-cyan-100 tabular-nums shadow">120m</span>
      </div>
      <button type="button" data-sdv-board class="pointer-events-auto hidden fixed left-1/2 bottom-[max(1.6rem,calc(env(safe-area-inset-bottom)+1.2rem))] -translate-x-1/2 min-h-[40px] px-5 rounded-[3px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] shadow-xl cursor-pointer whitespace-nowrap">Board Ship</button>
      <div data-sdv-pad class="pointer-events-auto fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(0.9rem,env(safe-area-inset-bottom))] w-24 h-24 rounded-full bg-[#041320]/62 border border-cyan-300/35 flex items-center justify-center touch-control">
        <div data-sdv-knob class="w-10 h-10 rounded-full bg-cyan-300/45 border border-cyan-100/75 pointer-events-none"></div>
      </div>
      <button type="button" data-sdv-boost class="pointer-events-auto fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1.2rem,env(safe-area-inset-bottom))] w-20 h-20 rounded-full tac-btn border-cyan-300/50 text-cyan-100 font-display text-[11px] font-bold touch-control cursor-pointer">BOOST</button>
    </div>

    <!-- Stage 3: Open-Deck Hijack FPS -->
    <div data-ab-deck class="pointer-events-none fixed inset-0 hidden select-none" style="touch-action:none;-webkit-user-select:none;">
      <div class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center">
        <div data-dk-cross class="w-3.5 h-3.5 rounded-full border border-cyan-200/80 transition-colors duration-75"></div>
        <div data-dk-hitmark class="pointer-events-none absolute inset-0 flex items-center justify-center" style="opacity:0;transform:scale(0.95);color:#bbf7d0;">
          <span class="absolute w-[1.5px] h-2 bg-current rotate-45 -translate-x-1.5 -translate-y-1.5"></span>
          <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 translate-x-1.5 -translate-y-1.5"></span>
          <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 -translate-x-1.5 translate-y-1.5"></span>
          <span class="absolute w-[1.5px] h-2 bg-current rotate-45 translate-x-1.5 translate-y-1.5"></span>
        </div>
      </div>
      <div data-dk-wp class="fixed -translate-x-1/2 -translate-y-1/2 hidden px-1.5 py-0.5 rounded-[2px] bg-[#041320]/85 border border-cyan-300/70 font-display text-[10px] font-bold tracking-wider text-cyan-100">ENTER BRIDGE</div>
      <div class="fixed top-[max(0.55rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3 py-1.5 tac-panel text-[11px] font-telemetry whitespace-nowrap">
        <span class="flex items-center gap-1.5 text-slate-100 font-semibold">Your Health: <strong data-dk-hp class="text-emerald-300 tabular-nums">100%</strong>
          <span class="w-12 h-2 rounded-full bg-slate-950 border border-slate-500/60 overflow-hidden inline-block"><span data-dk-hp-bar class="block h-full bg-emerald-400" style="width:100%"></span></span>
        </span>
        <span class="text-slate-600">|</span>
        <span class="text-amber-200 font-semibold">Guards Left: <strong data-dk-guards>4/4</strong></span>
        <span class="text-slate-600">|</span>
        <span class="text-cyan-100 font-semibold">Ammo: <strong data-dk-ammo>24/24</strong></span>
      </div>
      <button type="button" data-dk-revive class="pointer-events-auto hidden fixed left-1/2 bottom-[max(7.6rem,calc(env(safe-area-inset-bottom)+7.2rem))] -translate-x-1/2 min-h-[40px] px-4 rounded-lg bg-emerald-500/90 hover:bg-emerald-400 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.08em] cursor-pointer shadow-lg overflow-hidden">
        <span data-dk-revive-bar class="absolute inset-y-0 left-0 bg-white/35 pointer-events-none" style="width:0%"></span>
        <span data-dk-revive-txt class="relative">Revive</span>
      </button>
      <button type="button" data-dk-capture class="pointer-events-auto hidden fixed left-1/2 bottom-[max(4.6rem,calc(env(safe-area-inset-bottom)+4.2rem))] -translate-x-1/2 min-h-[42px] px-4 tac-panel border-cyan-300/85 text-cyan-100 font-display text-xs font-bold uppercase tracking-[0.08em] cursor-pointer shadow-[0_0_20px_rgba(34,211,238,0.28)]">
        <span class="relative">[ SIT · TAKE COMMAND ]</span>
      </button>
      <div data-dk-pad class="pointer-events-auto fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(0.9rem,env(safe-area-inset-bottom))] w-24 h-24 rounded-full bg-[#041320]/62 border border-cyan-300/35 flex items-center justify-center touch-control">
        <div data-dk-knob class="w-10 h-10 rounded-full bg-cyan-300/45 border border-cyan-100/75 pointer-events-none"></div>
      </div>
      <div class="pointer-events-auto fixed right-[max(0.9rem,env(safe-area-inset-right))] bottom-[max(1.0rem,env(safe-area-inset-bottom))] flex items-end gap-2">
        <button type="button" data-dk-crouch aria-pressed="false" class="min-w-[52px] h-12 px-2 rounded-full tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer transition-transform active:scale-95 whitespace-nowrap">Crouch</button>
        <button type="button" data-dk-reload class="min-w-[52px] h-12 px-2 rounded-full tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer transition-transform active:scale-95 whitespace-nowrap">Reload</button>
        <button type="button" data-dk-scope aria-pressed="false" class="w-14 h-14 rounded-full tac-btn border-cyan-300/50 text-[11px] font-display font-bold text-cyan-100 cursor-pointer transition-transform active:scale-95 whitespace-nowrap">Aim</button>
        <button type="button" data-dk-fire class="w-20 h-20 rounded-full bg-amber-400/88 hover:bg-amber-300 border border-amber-200/80 text-slate-950 font-display text-xs font-bold uppercase touch-control cursor-pointer transition-transform active:scale-95">Fire</button>
      </div>
    </div>

    <!-- Warship Boarding Cutscene Skip -->
    <div data-ab-board class="pointer-events-none fixed inset-0 hidden">
      <button type="button" data-board-skip class="pointer-events-auto fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] min-h-[36px] px-3.5 tac-btn border-cyan-300/45 text-[11px] font-display font-bold text-cyan-100 cursor-pointer">SKIP</button>
    </div>

    <!-- Surrender Cutscene Overlay -->
    <div data-ab-surr class="pointer-events-none fixed inset-0 hidden">
      <button type="button" data-surr-skip class="pointer-events-auto fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] min-h-[36px] px-3.5 tac-btn border-cyan-300/45 text-[11px] font-display font-bold text-cyan-100 cursor-pointer">Skip Scene</button>
      <div data-surr-sub class="hidden fixed left-1/2 bottom-[max(1.3rem,env(safe-area-inset-bottom))] -translate-x-1/2 max-w-[min(90vw,520px)] px-4 py-2 tac-panel border-cyan-300/35 font-telemetry text-xs text-slate-100 text-center"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const redEl = q('[data-ab-red]'), blastEl = q('[data-ab-blast]'), flashEl = q('[data-ab-flash]'), calloutEl = q('[data-ab-callout]');
  const alertEl = q('[data-ab-alert]'), alertTimerEl = q('[data-ab-timer]'), alertBarEl = q('[data-ab-bar]');
  const grabBtn = q('[data-ab-grab]') as HTMLButtonElement, surrBtn = q('[data-ab-surrender]') as HTMLButtonElement;
  const sdvEl = q('[data-ab-sdv]'), sdvMarker = q('[data-sdv-marker]'), sdvDist = q('[data-sdv-dist]');
  const sdvO2 = q('[data-sdv-o2]'), sdvHp = q('[data-sdv-hp]'), sdvDepth = q('[data-sdv-depth]'), sdvBoard = q('[data-sdv-board]');
  const deckEl = q('[data-ab-deck]'), dkCross = q('[data-dk-cross]'), dkHit = q('[data-dk-hitmark]'), dkWp = q('[data-dk-wp]');
  const dkHp = q('[data-dk-hp]'), dkHpBar = q('[data-dk-hp-bar]'), dkGuards = q('[data-dk-guards]'), dkAmmo = q('[data-dk-ammo]');
  const dkCap = q('[data-dk-capture]'), dkCrouch = q('[data-dk-crouch]'), dkScope = q('[data-dk-scope]');
  const surrEl = q('[data-ab-surr]'), surrSub = q('[data-surr-sub]'), boardEl = q('[data-ab-board]');
  const boardSkipBtn = q('[data-board-skip]'), surrSkipBtn = q('[data-surr-skip]');
  const sdvPadEl = q('[data-sdv-pad]'), sdvBoostEl = q('[data-sdv-boost]'), dkPadEl = q('[data-dk-pad]'), dkFireEl = q('[data-dk-fire]'), dkReloadEl = q('[data-dk-reload]');
  let isPcMode = typeof document !== 'undefined' && document.documentElement?.dataset.inputMode === 'pc';
  const syncInputUi = () => {
    sdvPadEl.classList.toggle('hidden', isPcMode); sdvBoostEl.classList.toggle('hidden', isPcMode);
    dkPadEl.classList.toggle('hidden', isPcMode); dkFireEl.classList.toggle('hidden', isPcMode);
    dkCrouch.classList.toggle('hidden', isPcMode); dkReloadEl.classList.toggle('hidden', isPcMode); dkScope.classList.toggle('hidden', isPcMode);
    grabBtn.textContent = isPcMode ? '[2] GRAB GEAR & EXIT' : 'GRAB GEAR & EXIT';
    surrBtn.textContent = isPcMode ? '[1] SURRENDER' : 'SURRENDER';
    sdvBoard.textContent = isPcMode ? '[E] BOARD SHIP' : 'Board Ship';
  };
  rt.listen(window, 'pelagic:inputmode', ((e: CustomEvent) => { isPcMode = e.detail === 'pc'; if (isPcMode) resetInputs(); syncInputUi(); }) as EventListener);

  const sdvJoy = bindJoystickPad(sdvPadEl, q('[data-sdv-knob]'), (x, y) => cb.onSdvSteer(x, y));
  const sdvBoostHold = bindHoldButton(sdvBoostEl, cb.onSdvBoost);
  const deckTouch = createDeckMultitouch(
    { hudRoot: deckEl, movePad: dkPadEl, moveKnob: q('[data-dk-knob]'), fireBtn: dkFireEl, scopeBtn: dkScope, crouchBtn: dkCrouch, reloadBtn: dkReloadEl, captureBtn: dkCap },
    { onMove: cb.onDeckMove, onLookDelta: (dx, dy) => cb.onDeckLook?.(dx, dy), onFire: cb.onDeckFire, onScopeToggle: () => cb.onDeckScope?.(), onCrouchToggle: () => cb.onDeckCrouch?.(), onReload: cb.onDeckReload, onCaptureTap: () => cb.onDeckCaptureHold(true) }
  );
  rt.listen(grabBtn, 'click', (e) => { e.stopPropagation(); if (!grabBtn.disabled) cb.onGrabGear(); });
  rt.listen(surrBtn, 'click', (e) => { e.stopPropagation(); if (!surrBtn.disabled) cb.onSurrender(); });
  rt.listen(sdvBoard, 'click', (e) => { e.stopPropagation(); cb.onBoardShip(); });
  rt.listen(surrSkipBtn, 'click', (e) => { e.stopPropagation(); cb.onSkipSurrender(); });
  rt.listen(boardSkipBtn, 'click', (e) => { e.stopPropagation(); cb.onSkipBoard(); });

  function resetInputs() { sdvJoy.reset(); sdvBoostHold.reset(); deckTouch.reset(); }
  function clearDynamicState() {
    resetInputs(); grabBtn.disabled = false; surrBtn.disabled = false;
    dkHp.textContent = '100%'; dkHpBar.style.width = '100%'; dkHpBar.style.backgroundColor = '#4ade80';
    dkGuards.textContent = '0/0'; dkAmmo.textContent = '24/24';
    dkCross.style.borderColor = 'rgba(186,230,253,0.85)'; dkCross.style.opacity = '1';
    dkHit.style.opacity = '0'; dkHit.style.transform = 'scale(0.95)';
    dkCap.classList.add('hidden'); dkWp.classList.add('hidden'); sdvBoard.classList.add('hidden');
    dkCrouch.setAttribute('aria-pressed', 'false'); dkCrouch.style.borderColor = ''; dkCrouch.style.backgroundColor = '';
    dkScope.setAttribute('aria-pressed', 'false'); dkScope.style.borderColor = ''; dkScope.style.backgroundColor = '';
    redEl.classList.add('hidden'); redEl.style.opacity = '0'; blastEl.style.opacity = '0';
    sdvO2.style.width = '100%'; sdvHp.style.width = '100%';
  }

  function setMode(mode: 'IDLE' | 'ALERT' | 'SDV_ESCAPE' | 'BOARDING_SHIP' | 'DECK_HIJACK' | 'BREACH_CUTSCENE' | 'SURRENDER') {
    if (mode === 'IDLE' || mode === 'DECK_HIJACK' || mode === 'SDV_ESCAPE') clearDynamicState();
    else resetInputs();
    deckTouch.setEnabled(mode === 'DECK_HIJACK');
    root.classList.toggle('hidden', mode === 'IDLE');
    alertEl.classList.toggle('hidden', mode !== 'ALERT');
    sdvEl.classList.toggle('hidden', mode !== 'SDV_ESCAPE');
    boardEl.classList.toggle('hidden', mode !== 'BOARDING_SHIP' && mode !== 'BREACH_CUTSCENE');
    deckEl.classList.toggle('hidden', mode !== 'DECK_HIJACK');
    surrEl.classList.toggle('hidden', mode !== 'SURRENDER');
    redEl.classList.toggle('hidden', mode !== 'ALERT');
    if (mode !== 'ALERT') redEl.style.opacity = '0';
    if (mode === 'SDV_ESCAPE') {
      calloutEl.classList.remove('top-[max(3.4rem,calc(env(safe-area-inset-top)+2.7rem))]');
      calloutEl.classList.add('top-[max(4.65rem,calc(env(safe-area-inset-top)+4.1rem))]');
    } else {
      calloutEl.classList.remove('top-[max(4.65rem,calc(env(safe-area-inset-top)+4.1rem))]');
      calloutEl.classList.add('top-[max(3.4rem,calc(env(safe-area-inset-top)+2.7rem))]');
    }
    if (mode !== 'SURRENDER') { surrSub.classList.add('hidden'); flashEl.style.opacity = '0'; }
    if (mode === 'ALERT') { grabBtn.disabled = false; surrBtn.disabled = false; alertBarEl.style.width = '100%'; alertTimerEl.textContent = '5.0s'; }
    syncInputUi();
  }
  const clearCallout = () => { if (calloutTimer) { window.clearTimeout(calloutTimer); calloutTimer = 0; } calloutEl.classList.add('hidden'); calloutEl.textContent = ''; };

  return {
    setMode, setControlMode(mode: string) { isPcMode = mode === 'pc' || mode === 'keyboard'; if (isPcMode) resetInputs(); syncInputUi(); },
    setFade: (v: number) => { flashEl.style.opacity = String(Math.max(0, Math.min(1, v))); },
    setBlastFlash: (v: number) => { blastEl.style.opacity = String(Math.max(0, Math.min(1, v))); },
    lockAlert: () => { grabBtn.disabled = true; surrBtn.disabled = true; },
    setSkipLabel: (label: string) => {
      boardSkipBtn.textContent = label; boardSkipBtn.classList.toggle('hidden', !label);
      surrSkipBtn.textContent = label; surrSkipBtn.classList.toggle('hidden', !label);
    },
    updateAlert(secLeft: number, elapsed: number) {
      const clamped = Math.max(0, Math.min(5.0, secLeft));
      alertTimerEl.textContent = `${clamped.toFixed(1)}s`;
      alertBarEl.style.width = `${(clamped / 5.0) * 100}%`;
      const urgent = clamped < 2.0;
      alertTimerEl.style.transform = urgent ? `scale(${(1 + Math.sin(elapsed * 18) * 0.1).toFixed(3)})` : 'scale(1)';
      alertTimerEl.style.color = urgent ? '#ff6b6b' : '#fca5a5';
      redEl.style.opacity = String((urgent ? 0.62 : 0.45) + Math.sin(elapsed * (urgent ? 14 : 8.5)) * 0.3);
    },
    updateSdv(h: SdvHudState) {
      sdvO2.style.width = `${Math.round(h.o2Pct)}%`; sdvO2.style.backgroundColor = h.o2Pct < 25 ? '#f87171' : '#67e8f9';
      sdvHp.style.width = `${Math.round(h.hpPct)}%`; sdvDepth.textContent = `${Math.round(h.depthM)}m`; sdvDist.textContent = `${Math.round(h.distM)}m`;
      sdvMarker.style.left = `${(h.markerX * 100).toFixed(1)}%`; sdvMarker.style.top = `${(h.markerY * 100).toFixed(1)}%`;
      sdvBoard.classList.toggle('hidden', !h.canBoard); redEl.classList.toggle('hidden', h.warningPulse < 0.05);
      if (h.warningPulse >= 0.05) redEl.style.opacity = String(h.warningPulse * 0.75);
    },
    updateDeck(h: HijackHudState) {
      const hpPct = Math.max(0, Math.min(100, Math.round(h.hpPct)));
      dkHp.textContent = `${hpPct}%`; dkHpBar.style.width = `${hpPct}%`;
      dkHpBar.style.backgroundColor = hpPct > 60 ? '#4ade80' : hpPct >= 30 ? '#facc15' : '#f87171';
      dkGuards.textContent = `${h.guardsAlive}/${h.guardsTotal}`;
      dkAmmo.textContent = h.reloading ? 'Reloading...' : `${h.ammo}/${h.magSize}`;
      const cr = Boolean(h.crouched); dkCrouch.setAttribute('aria-pressed', cr ? 'true' : 'false');
      dkCrouch.style.borderColor = cr ? '#22d3ee' : ''; dkCrouch.style.backgroundColor = cr ? 'rgba(6,182,212,0.34)' : '';
      const scoped = Boolean(h.adsActive), adsW = h.adsWeight ?? 0; dkScope.setAttribute('aria-pressed', scoped ? 'true' : 'false');
      dkScope.style.borderColor = scoped ? '#22d3ee' : ''; dkScope.style.backgroundColor = scoped ? 'rgba(6,182,212,0.36)' : '';
      dkCross.style.opacity = String(Math.max(0, Math.min(1, 1 - adsW * 1.35)));
      const hm = h.hitFlash; dkCross.style.borderColor = hm > 0.2 ? (h.hitHeadshot ? '#fbbf24' : '#bbf7d0') : 'rgba(186,230,253,0.85)';
      dkHit.style.opacity = hm > 0.04 ? String(Math.min(1, hm * 1.15)) : '0'; dkHit.style.color = h.hitHeadshot ? '#fbbf24' : '#bbf7d0';
      dkHit.style.transform = `scale(${(0.92 + hm * 0.42).toFixed(2)})`;
      dkWp.classList.toggle('hidden', !h.bridgeReady || !h.wpOnScreen);
      if (h.bridgeReady && h.wpOnScreen) { dkWp.textContent = h.wpLabel || 'ENTER BRIDGE'; dkWp.style.left = `${(h.wpX * 100).toFixed(1)}%`; dkWp.style.top = `${(h.wpY * 100).toFixed(1)}%`; }
      dkCap.classList.toggle('hidden', !h.canCapture);
      if (h.canCapture) dkCap.textContent = h.canBreach ? (isPcMode ? '[E] BREACH DOOR' : '[ BREACH DOOR ]') : '[ SIT · TAKE COMMAND ]';
      redEl.classList.toggle('hidden', h.hurtFlash < 0.05); if (h.hurtFlash >= 0.05) redEl.style.opacity = String(h.hurtFlash * 0.65);
    },
    updateSurrender(radioText: string, fade: number) { surrSub.classList.toggle('hidden', !radioText); if (radioText) surrSub.textContent = radioText; flashEl.style.opacity = String(fade); },
    // Root fix #19b: empty callout clears "Climbing aboard!" immediately instead of returning early
    showCallout(text: string) { if (!text) { clearCallout(); return; } calloutEl.textContent = text; calloutEl.classList.remove('hidden'); if (calloutTimer) window.clearTimeout(calloutTimer); calloutTimer = rt.setTimeout(() => { calloutEl.classList.add('hidden'); calloutTimer = 0; }, 3200); },
    clearCallout,
    reset() { clearCallout(); rt.clearTimers(); clearDynamicState(); setMode('IDLE'); },
    dispose() { sdvJoy.dispose(); sdvBoostHold.dispose(); deckTouch.dispose(); rt.disposeAll(); root.remove(); },
  };
}
