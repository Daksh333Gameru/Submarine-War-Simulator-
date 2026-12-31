import { createResourceTracker } from '../game/resourceTracker.ts';
import { createDeckMultitouch } from '../input/deckMultitouch.ts';
import { PLAIN_LABELS, getHealthBarColor, type RelativeSide } from './plainLabels.ts';

export interface SubDefenseHudCallbacks {
  onMove: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFire: (on: boolean) => void;
  onScopeToggle: () => void;
  onCrouchToggle: () => void;
  onReload: () => void;
  onActionTap: () => void;
  onActionHold: (on: boolean) => void;
  onDoorTap: () => void;
}
export interface SubDefenseHudData {
  visible: boolean;
  rhibPhase: 'IDLE' | 'APPROACHING' | 'SEARCHING' | 'DISENGAGED' | 'CLAMPED';
  rhibDistM: number;
  rhibSide: RelativeSide;
  rhibSearchLeft: number;
  siegePhase: 'IDLE' | 'HATCH_SIEGE' | 'INTERIOR_RAID' | 'PATCH_REQUIRED';
  hatchHp: number;
  c4Armed: boolean;
  equipped: boolean;
  inPeriscope: boolean;
  playerHp: number;
  subHpPct: number;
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
  doorPromptText: string;
  wpLabel: string;
  wpVisible: boolean;
  alertText: string;
  alertTimer: number;
  repelledBannerTimer: number;
}

/**
 * Plain-English tactical HUD for Reverse Boarding, Top Door Siege,
 * 5-room interior FPS combat, side-mounted Seal Door button, and single top alert stack.
 * Zero CSS backdrop-filter; z-[25] alert stack stays strictly beneath modals.
 */
export function createSubDefenseHud(parentEl: HTMLElement, cb: SubDefenseHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[25] hidden select-none';
  root.innerHTML = `
    <div data-sd-hurt class="pointer-events-none fixed inset-0 opacity-0 transition-opacity duration-75" style="box-shadow:inset 0 0 85px 24px rgba(239,68,68,0.68);"></div>

    <div data-sd-bar class="hidden fixed top-[max(0.45rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 max-w-[96vw] flex items-center gap-2.5 px-3 py-1 rounded-[5px] bg-[#04111d]/94 border border-cyan-400/40 shadow-lg text-[11px] font-telemetry whitespace-nowrap overflow-x-auto">
      <span class="flex items-center gap-1.5 text-slate-100 font-semibold">${PLAIN_LABELS.yourHealth}: <strong data-sd-php>100%</strong>
        <span class="w-12 h-2 rounded-full bg-slate-950 border border-slate-500/50 overflow-hidden inline-block"><span data-sd-php-bar class="block h-full bg-emerald-400" style="width:100%"></span></span>
      </span>
      <span class="text-slate-600">|</span>
      <span class="flex items-center gap-1.5 text-slate-100 font-semibold">${PLAIN_LABELS.subHealth}: <strong data-sd-shp>100%</strong>
        <span class="w-12 h-2 rounded-full bg-slate-950 border border-slate-500/50 overflow-hidden inline-block"><span data-sd-shp-bar class="block h-full bg-emerald-400" style="width:100%"></span></span>
      </span>
      <span class="text-slate-600">|</span>
      <span class="text-amber-200 font-semibold">Top Door: <strong data-sd-hatch-top>100%</strong></span>
      <span data-sd-enemies-wrap class="hidden flex items-center gap-2.5"><span class="text-slate-600">|</span><span class="text-red-200 font-semibold">Enemies: <strong data-sd-raiders>0/0</strong></span></span>
      <span data-sd-ammo-wrap class="hidden flex items-center gap-2.5"><span class="text-slate-600">|</span><span class="text-cyan-100 font-semibold">Ammo: <strong data-sd-ammo>24/24</strong></span></span>
    </div>

    <div data-sd-stack class="fixed top-[max(2.9rem,calc(env(safe-area-inset-top)+2.5rem))] left-1/2 -translate-x-1/2 flex flex-col items-center gap-[6px] max-w-[min(92vw,460px)] pointer-events-none z-[25]">
      <div data-sd-rhib class="hidden px-3 py-1 rounded-[4px] bg-[#1a0a0d]/92 border border-red-400/75 font-display text-[11px] font-bold text-red-100 shadow-lg whitespace-nowrap"></div>
      <div data-sd-hatch class="hidden flex items-center gap-2 px-3 py-1 rounded-[4px] bg-[#061522]/92 border border-amber-400/65 shadow-lg whitespace-nowrap">
        <span class="font-display text-[11px] font-bold text-amber-200">${PLAIN_LABELS.topDoorHealth}</span>
        <div class="w-24 sm:w-32 h-2 rounded-full bg-slate-950 border border-amber-500/40 overflow-hidden">
          <div data-sd-hatch-bar class="h-full bg-amber-400 transition-[width] duration-75" style="width:100%"></div>
        </div>
        <span data-sd-hatch-val class="font-telemetry text-[11px] font-bold text-amber-100 tabular-nums w-9 text-right">100%</span>
        <span data-sd-c4 class="hidden px-1.5 py-0.5 rounded-[2px] bg-red-600/90 font-display text-[11px] font-bold text-white animate-pulse">BOOM</span>
      </div>
      <div data-sd-alert class="hidden px-3 py-1 rounded-[4px] bg-[#041320]/92 border border-cyan-300/50 font-telemetry text-[11px] text-cyan-50 text-center shadow-lg"></div>
      <div data-sd-repelled class="hidden px-3.5 py-1 rounded-[4px] bg-emerald-950/92 border border-emerald-400/80 font-display text-xs font-bold text-emerald-200 shadow-lg whitespace-nowrap">
        Enemies Beaten! +350
      </div>
    </div>

    <div data-sd-wp class="hidden fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(8.0rem,calc(env(safe-area-inset-bottom)+7.5rem))] px-2.5 py-1 rounded-[4px] bg-[#041320]/92 border border-amber-300/80 font-display text-[11px] font-bold text-amber-100 whitespace-nowrap shadow"></div>

    <div data-sd-cross-wrap class="hidden fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center">
      <div data-sd-cross class="w-3.5 h-3.5 rounded-full border border-cyan-200/85"></div>
      <div data-sd-hit class="pointer-events-none absolute inset-0 flex items-center justify-center" style="opacity:0;transform:scale(0.95);color:#bbf7d0;">
        <span class="absolute w-[1.5px] h-2 bg-current rotate-45 -translate-x-1.5 -translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 translate-x-1.5 -translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current -rotate-45 -translate-x-1.5 translate-y-1.5"></span>
        <span class="absolute w-[1.5px] h-2 bg-current rotate-45 translate-x-1.5 translate-y-1.5"></span>
      </div>
    </div>

    <button type="button" data-sd-act class="pointer-events-auto hidden fixed left-1/2 bottom-[max(4.6rem,calc(env(safe-area-inset-bottom)+4.2rem))] -translate-x-1/2 min-h-[42px] px-4 rounded-lg bg-[#051a2a]/94 border border-amber-300/80 font-display text-xs font-bold text-amber-100 shadow-xl overflow-hidden cursor-pointer whitespace-nowrap">
      <span data-sd-act-bar class="absolute inset-y-0 left-0 bg-amber-400/35 pointer-events-none" style="width:0%"></span>
      <span data-sd-act-txt class="relative">[E] Grab Rifle</span>
    </button>

    <button type="button" data-sd-door class="pointer-events-auto hidden fixed right-[max(0.95rem,env(safe-area-inset-right))] bottom-[max(6.8rem,calc(env(safe-area-inset-bottom)+6.3rem))] min-h-[38px] px-3 rounded-lg bg-[#051a2a]/92 border border-cyan-300/75 font-display text-[11px] font-bold text-cyan-100 shadow-lg cursor-pointer whitespace-nowrap">[E] Seal Door</button>

    <div data-sd-fps class="pointer-events-none fixed inset-0 hidden select-none" style="touch-action:none;-webkit-user-select:none;">
      <div data-sd-pad class="pointer-events-auto fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(0.9rem,env(safe-area-inset-bottom))] w-24 h-24 rounded-full bg-[#041320]/65 border border-cyan-300/40 flex items-center justify-center touch-control">
        <div data-sd-knob class="w-10 h-10 rounded-full bg-cyan-300/50 border border-cyan-100/80 pointer-events-none"></div>
      </div>
      <div data-sd-gun-btns class="pointer-events-auto fixed right-[max(0.9rem,env(safe-area-inset-right))] bottom-[max(1.0rem,env(safe-area-inset-bottom))] flex items-end gap-2">
        <button type="button" data-sd-crouch aria-pressed="false" class="min-w-[52px] h-12 px-2 rounded-full tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer whitespace-nowrap">${PLAIN_LABELS.crouch}</button>
        <button type="button" data-sd-reload class="min-w-[52px] h-12 px-2 rounded-full tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer whitespace-nowrap">${PLAIN_LABELS.reload}</button>
        <button type="button" data-sd-scope aria-pressed="false" class="w-14 h-14 rounded-full tac-btn border-cyan-300/55 text-[11px] font-display font-bold text-cyan-100 cursor-pointer whitespace-nowrap">${PLAIN_LABELS.aim}</button>
        <button type="button" data-sd-fire class="w-20 h-20 rounded-full bg-amber-400/90 hover:bg-amber-300 border border-amber-200/80 text-slate-950 font-display text-xs font-bold uppercase touch-control cursor-pointer">Fire</button>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const hurtEl = q('[data-sd-hurt]'), barEl = q('[data-sd-bar]');
  const phpEl = q('[data-sd-php]'), phpBar = q('[data-sd-php-bar]'), shpEl = q('[data-sd-shp]'), shpBar = q('[data-sd-shp-bar]');
  const hatchTop = q('[data-sd-hatch-top]'), enemiesWrap = q('[data-sd-enemies-wrap]'), raidersEl = q('[data-sd-raiders]');
  const ammoWrap = q('[data-sd-ammo-wrap]'), ammoEl = q('[data-sd-ammo]');
  const rhibEl = q('[data-sd-rhib]'), hatchEl = q('[data-sd-hatch]'), hatchBar = q('[data-sd-hatch-bar]'), hatchVal = q('[data-sd-hatch-val]'), c4El = q('[data-sd-c4]');
  const alertEl = q('[data-sd-alert]'), repEl = q('[data-sd-repelled]'), wpEl = q('[data-sd-wp]');
  const crossWrap = q('[data-sd-cross-wrap]'), crossEl = q('[data-sd-cross]'), hitEl = q('[data-sd-hit]');
  const actBtn = q('[data-sd-act]'), actBar = q('[data-sd-act-bar]'), actTxt = q('[data-sd-act-txt]'), doorBtn = q('[data-sd-door]');
  const fpsEl = q('[data-sd-fps]'), gunBtns = q('[data-sd-gun-btns]'), crouchBtn = q('[data-sd-crouch]'), scopeBtn = q('[data-sd-scope]');

  let isPc = typeof document !== 'undefined' && document.documentElement?.dataset.inputMode === 'pc', equippedRef = false;
  const deckTouch = createDeckMultitouch(
    { hudRoot: fpsEl, movePad: q('[data-sd-pad]'), moveKnob: q('[data-sd-knob]'), fireBtn: q('[data-sd-fire]'), scopeBtn, crouchBtn, reloadBtn: q('[data-sd-reload]'), captureBtn: actBtn },
    { onMove: cb.onMove, onLookDelta: (dx, dy) => { if (equippedRef) cb.onLookDelta(dx, dy); }, onFire: cb.onFire, onScopeToggle: cb.onScopeToggle, onCrouchToggle: cb.onCrouchToggle, onReload: cb.onReload, onCaptureTap: () => {} },
  );
  rt.listen(window, 'pelagic:inputmode', ((e: CustomEvent) => { isPc = e.detail === 'pc'; if (isPc) deckTouch.reset(); }) as EventListener);
  rt.listen(actBtn, 'pointerdown', (e) => { e.stopPropagation(); cb.onActionHold(true); cb.onActionTap(); });
  rt.listen(doorBtn, 'pointerdown', (e) => { e.stopPropagation(); cb.onDoorTap(); });
  rt.listen(window, 'pointerup', () => cb.onActionHold(false));
  rt.listen(window, 'pointercancel', () => cb.onActionHold(false));

  function update(d: SubDefenseHudData) {
    root.classList.toggle('hidden', !d.visible);
    if (!d.visible) { equippedRef = false; deckTouch.setEnabled(false); return; }
    hurtEl.style.opacity = String(d.hurtFlash * 0.72);
    const showRaidBar = d.siegePhase !== 'IDLE' || d.equipped;
    barEl.classList.toggle('hidden', !showRaidBar);
    if (showRaidBar) {
      const pPct = Math.max(0, Math.min(100, Math.round(d.playerHp)));
      const sPct = Math.max(0, Math.min(100, Math.round(d.subHpPct)));
      phpEl.textContent = `${pPct}%`; phpBar.style.width = `${pPct}%`; phpBar.style.backgroundColor = getHealthBarColor(pPct);
      shpEl.textContent = `${sPct}%`; shpBar.style.width = `${sPct}%`; shpBar.style.backgroundColor = getHealthBarColor(sPct);
      hatchTop.textContent = `${d.hatchHp}%`;
      // Hide Enemies count until the top door actually breaks (no premature 0/0)
      const showEnemies = d.siegePhase === 'INTERIOR_RAID' && d.raidersTotal > 0;
      enemiesWrap.classList.toggle('hidden', !showEnemies);
      if (showEnemies) raidersEl.textContent = `${d.raidersAlive}/${d.raidersTotal}`;
      ammoWrap.classList.toggle('hidden', !d.equipped);
      if (d.equipped) ammoEl.textContent = d.reloading ? PLAIN_LABELS.reloading : `${d.ammo}/${d.magSize}`;
    }
    const showBoat = d.rhibPhase === 'APPROACHING' || d.rhibPhase === 'SEARCHING';
    rhibEl.classList.toggle('hidden', !showBoat);
    if (showBoat) {
      rhibEl.textContent = d.rhibPhase === 'SEARCHING'
        ? `Enemy boat searching surface — stay deep! (${Math.ceil(d.rhibSearchLeft)}s)`
        : `${PLAIN_LABELS.enemyBoatComing} · ${d.rhibDistM}m · ${d.rhibSide}`;
    }
    const showHatch = d.siegePhase === 'HATCH_SIEGE' || d.siegePhase === 'PATCH_REQUIRED';
    hatchEl.classList.toggle('hidden', !showHatch);
    if (showHatch) {
      hatchBar.style.width = `${d.hatchHp}%`; hatchBar.style.backgroundColor = getHealthBarColor(d.hatchHp);
      hatchVal.textContent = `${d.hatchHp}%`; c4El.classList.toggle('hidden', !d.c4Armed);
    }
    alertEl.classList.toggle('hidden', d.alertTimer <= 0 || !d.alertText);
    if (d.alertTimer > 0 && d.alertText) alertEl.textContent = d.alertText;
    repEl.classList.toggle('hidden', d.repelledBannerTimer <= 0);
    wpEl.classList.toggle('hidden', !d.wpVisible || d.inPeriscope);
    if (d.wpVisible && !d.inPeriscope) wpEl.textContent = d.wpLabel;
    const showFps = d.equipped && !d.inPeriscope;
    equippedRef = showFps;
    crossWrap.classList.toggle('hidden', !showFps);
    if (showFps) {
      crossEl.style.opacity = String(Math.max(0, 1 - d.adsWeight * 1.35));
      hitEl.style.opacity = String(d.hitFlash); hitEl.style.color = d.hitHeadshot ? '#fbbf24' : '#bbf7d0';
      hitEl.style.transform = `scale(${(0.9 + d.hitFlash * 0.25).toFixed(2)})`;
    }
    const showTouchPad = (d.siegePhase !== 'IDLE' || d.equipped) && !d.inPeriscope && !isPc;
    fpsEl.classList.toggle('hidden', !showTouchPad);
    gunBtns.classList.toggle('hidden', !(showFps && !isPc));
    deckTouch.setEnabled(showTouchPad);
    crouchBtn.setAttribute('aria-pressed', d.crouched ? 'true' : 'false');
    scopeBtn.setAttribute('aria-pressed', d.adsActive ? 'true' : 'false');
    actBtn.classList.toggle('hidden', !d.promptText || d.inPeriscope);
    if (d.promptText && !d.inPeriscope) {
      actTxt.textContent = isPc ? d.promptText : d.promptText.replace('[E] ', '');
      actBar.style.width = `${Math.round(d.promptProgress01 * 100)}%`;
    }
    doorBtn.classList.toggle('hidden', !d.doorPromptText || d.inPeriscope);
    if (d.doorPromptText && !d.inPeriscope) doorBtn.textContent = isPc ? d.doorPromptText : d.doorPromptText.replace('[E] ', '');
  }
  function reset() { deckTouch.setEnabled(false); deckTouch.reset(); root.classList.add('hidden'); hurtEl.style.opacity = '0'; }
  function dispose() { deckTouch.dispose(); rt.disposeAll(); root.remove(); }
  return { update, reset, dispose };
}
