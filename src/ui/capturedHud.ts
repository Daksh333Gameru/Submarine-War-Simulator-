import type { CapturedHudState, ThrottleMode } from '../game/capturedShip.ts';
import type { CrewTaskState } from '../game/bridgeAutopilot.ts';
import type { BridgeStation } from '../game/bridgeStations.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';
import { createBridgeCrewHud } from './bridgeCrewHud.ts';
import { createBridgeRadarOverlay } from './bridgeRadarOverlay.ts';
import { bindHoldButton, bindJoystickPad } from './touchInputHelper.ts';

export interface CapturedHudCallbacks {
  onSelectStation: (st: BridgeStation) => void;
  onFireVls: () => void;
  onFireCannon: () => void;
  onFireCiws: () => void;
  onZoom: () => void;
  onNextTarget: () => void;
  onSelectTarget: (id: string) => void;
  onTagTarget: () => void;
  onThrottle: (mode: ThrottleMode) => void;
  onRudder: (dir: number) => void;
  onEvade: () => void;
  onWalkMove: (x: number, y: number) => void;
  onTaskChange: (role: keyof CrewTaskState, mode: string, ack: string) => void;
  onOrdersOpenChange?: (open: boolean) => void;
  onRepair?: () => void;
}

/**
 * Dark-glass tactical 3-station Warship Bridge HUD (`[1] HELM`, `[2] WEAPONS`,
 * `[3] CHAIR`, `[X] STAND UP`), lightweight 2D FC radar overlay, contextual
 * station controls, and mobile-safe non-overlapping layout (>= 11px nowrap).
 */
export function createCapturedHud(parentEl: HTMLElement, cb: CapturedHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[39] hidden select-none';
  root.innerHTML = `
    <div data-cs-hurt class="pointer-events-none fixed inset-0 transition-opacity duration-100" style="box-shadow:inset 0 0 85px rgba(239,68,68,0.52);opacity:0;"></div>
    <div data-cs-warn class="hidden fixed top-[max(3.1rem,calc(env(safe-area-inset-top)+2.5rem))] left-1/2 -translate-x-1/2 px-3 py-1 tac-panel border-amber-300/85 bg-amber-950/75 font-display text-[11px] font-bold tracking-[0.09em] text-amber-200 uppercase whitespace-nowrap"></div>
    <div data-cs-banner class="fixed top-[max(2.95rem,calc(env(safe-area-inset-top)+2.35rem))] left-1/2 -translate-x-1/2 px-3 py-1 tac-panel border-cyan-300/75 font-display text-[11px] font-bold tracking-[0.09em] text-cyan-100 uppercase whitespace-nowrap">WARSHIP CAPTURED — MAN STATIONS!</div>

    <!-- Top compact status strip -->
    <div class="fixed top-[max(0.65rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex items-center gap-2.5 px-3 py-1.5 tac-panel text-[11px] font-telemetry whitespace-nowrap">
      <div class="flex items-center gap-1.5"><span class="text-cyan-200 font-bold">HULL</span><div class="w-14 sm:w-20 h-2 bg-slate-900/90 rounded-[2px] overflow-hidden border border-cyan-300/30"><div data-cs-hp class="h-full bg-cyan-300" style="width:100%"></div></div></div>
      <span class="text-amber-200">FLEET <strong data-cs-left>1</strong></span>
      <span data-cs-st-label class="text-cyan-300 font-bold">HELM</span>
    </div>

    <!-- Compact non-overlapping Station Switcher Bar -->
    <div class="pointer-events-auto fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-0.5 tac-panel border-cyan-300/45 bg-[#03131f]/92 z-[41]">
      <button type="button" data-cs-st="helm" class="min-h-[30px] px-2 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[1] HELM</button>
      <button type="button" data-cs-st="weapons" class="min-h-[30px] px-2 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[2] WEAPONS</button>
      <button type="button" data-cs-st="chair" class="min-h-[30px] px-2 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[3] CHAIR</button>
      <button type="button" data-cs-st="walk" class="min-h-[30px] px-2 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[X] WALK</button>
    </div>

    <!-- Center crosshair + lead diamond (Weapons / Chair only) -->
    <div data-cs-retwrap class="hidden fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
      <div data-cs-reticle class="w-9 h-9 rounded-full border border-cyan-200/75 flex items-center justify-center"><div class="w-1.5 h-1.5 rounded-full bg-cyan-300"></div></div>
      <span data-cs-dist class="mt-1 px-2 py-0.5 rounded-[2px] bg-[#041320]/85 border border-cyan-300/35 font-telemetry text-[11px] text-cyan-100 whitespace-nowrap hidden"></span>
    </div>
    <div data-cs-lead class="fixed -translate-x-1/2 -translate-y-1/2 hidden w-4 h-4 border-2 border-amber-300 rotate-45 pointer-events-none"></div>

    <!-- Callout & Walk Interact Prompt -->
    <div data-cs-callout class="hidden fixed left-1/2 bottom-[max(3.6rem,calc(env(safe-area-inset-bottom)+3.2rem))] -translate-x-1/2 max-w-[min(88vw,460px)] px-3 py-1 tac-panel border-cyan-300/40 font-telemetry text-[11px] text-cyan-50 text-center whitespace-nowrap truncate"></div>
    <button type="button" data-cs-interact class="pointer-events-auto hidden fixed left-1/2 bottom-[max(6.2rem,calc(env(safe-area-inset-bottom)+5.6rem))] -translate-x-1/2 min-h-[38px] px-4 tac-panel border-cyan-300/85 text-cyan-100 font-display text-[11px] font-bold uppercase tracking-[0.08em] whitespace-nowrap cursor-pointer"></button>

    <!-- Standing walk joystick (mobile only) -->
    <div data-cs-walkpad class="pointer-events-auto hidden fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(3.15rem,calc(env(safe-area-inset-bottom)+2.75rem))] w-24 h-24 rounded-full bg-[#041320]/62 border border-cyan-300/35 flex items-center justify-center touch-control">
      <div data-cs-walkknob class="w-10 h-10 rounded-full bg-cyan-300/45 border border-cyan-100/75 pointer-events-none"></div>
    </div>

    <!-- HELM Station Controls (Bottom Left — lifted strictly clear of [1] HELM bar so REV is 100% visible) -->
    <div data-cs-helm class="pointer-events-auto hidden fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(3.15rem,calc(env(safe-area-inset-bottom)+2.75rem))] flex flex-col gap-1.5 z-[40]">
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-left-btn class="w-11 h-9 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">◄</button>
        <button type="button" data-cs-right-btn class="w-11 h-9 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">►</button>
        <button type="button" data-cs-evade class="px-3 h-9 tac-btn border-cyan-300/45 font-display text-[11px] font-bold text-cyan-100 whitespace-nowrap cursor-pointer">EVADE</button>
      </div>
      <div class="flex items-center gap-1">
        <button type="button" data-cs-thr="FULL" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">FULL</button>
        <button type="button" data-cs-thr="HALF" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">HALF</button>
        <button type="button" data-cs-thr="STOP" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">STOP</button>
        <button type="button" data-cs-thr="REV" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">REV</button>
      </div>
    </div>

    <!-- WEAPONS Console Controls (Bottom Right — lifted strictly clear of station bar) -->
    <div data-cs-weapons class="pointer-events-auto hidden fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(3.15rem,calc(env(safe-area-inset-bottom)+2.75rem))] flex flex-col items-end gap-1.5 z-[40]">
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-next class="min-h-[34px] px-2.5 tac-btn border-amber-300/50 text-[11px] font-display font-bold text-amber-100 whitespace-nowrap cursor-pointer">NEXT</button>
        <button type="button" data-cs-zoom class="min-h-[34px] px-2.5 tac-btn border-cyan-300/50 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">OPTIC</button>
        <button type="button" data-cs-ciws class="min-h-[34px] px-2.5 tac-btn border-emerald-300/55 text-[11px] font-display font-bold text-emerald-100 whitespace-nowrap cursor-pointer">CIWS</button>
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-cannon class="min-h-[40px] px-3 tac-btn border-cyan-300/70 bg-cyan-950/60 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">CANNON</button>
        <button type="button" data-cs-vls class="min-h-[40px] px-3.5 rounded-[4px] bg-amber-400/92 hover:bg-amber-300 border border-amber-100 text-slate-950 text-[11px] font-display font-bold uppercase tracking-wide shadow-lg whitespace-nowrap cursor-pointer">FIRE VLS</button>
      </div>
    </div>

    <!-- CAPTAIN CHAIR Controls (Bottom Right — NO direct magic missiles!) -->
    <div data-cs-chair class="pointer-events-auto hidden fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(3.15rem,calc(env(safe-area-inset-bottom)+2.75rem))] flex items-center gap-1.5 z-[40]">
      <button type="button" data-cs-repair class="min-h-[38px] px-2.5 tac-btn border-orange-300/70 bg-orange-500/20 text-[10px] font-display font-bold text-orange-100 whitespace-nowrap cursor-pointer">EXTINGUISH / REPAIR</button>
      <button type="button" data-cs-tag class="min-h-[38px] px-3 tac-btn border-amber-300/65 text-[11px] font-display font-bold text-amber-100 whitespace-nowrap cursor-pointer">TAG TARGET</button>
      <button type="button" data-cs-binoc class="min-h-[38px] px-3 tac-btn border-cyan-300/65 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">BINOC</button>
    </div>
  `;
  parentEl.appendChild(root);

  const crewHud = createBridgeCrewHud(root, { onTaskChange: cb.onTaskChange, onOpenChange: cb.onOrdersOpenChange });
  const radar = createBridgeRadarOverlay(root, cb.onSelectTarget);
  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const hurtEl = q('[data-cs-hurt]'), warnEl = q('[data-cs-warn]'), bannerEl = q('[data-cs-banner]');
  const hpEl = q('[data-cs-hp]'), leftEl = q('[data-cs-left]'), stLabel = q('[data-cs-st-label]');
  const retWrap = q('[data-cs-retwrap]'), reticle = q('[data-cs-reticle]'), distEl = q('[data-cs-dist]');
  const leadEl = q('[data-cs-lead]'), calloutEl = q('[data-cs-callout]'), interactBtn = q('[data-cs-interact]');
  const walkPad = q('[data-cs-walkpad]'), walkKnob = q('[data-cs-walkknob]');
  const helmEl = q('[data-cs-helm]'), weaponsEl = q('[data-cs-weapons]'), chairEl = q('[data-cs-chair]');
  const evadeBtn = q('[data-cs-evade]'), zoomBtn = q('[data-cs-zoom]'), binocBtn = q('[data-cs-binoc]'), repairBtn = q('[data-cs-repair]') as HTMLButtonElement;
  const vlsBtn = q('[data-cs-vls]'), cannonBtn = q('[data-cs-cannon]'), ciwsBtn = q('[data-cs-ciws]');
  const stBtns = Array.from(root.querySelectorAll('[data-cs-st]')) as HTMLButtonElement[];
  const thrBtns = Array.from(root.querySelectorAll('[data-cs-thr]')) as HTMLButtonElement[];

  let leftHeld = false, rightHeld = false, isPcMode = false, lastNear: BridgeStation | null = null, lastTs = performance.now();
  const syncRudder = () => cb.onRudder((leftHeld ? 1 : 0) - (rightHeld ? 1 : 0));
  const leftHold = bindHoldButton(q('[data-cs-left-btn]'), (on) => { leftHeld = on; syncRudder(); });
  const rightHold = bindHoldButton(q('[data-cs-right-btn]'), (on) => { rightHeld = on; syncRudder(); });
  const walkJoy = bindJoystickPad(walkPad, walkKnob, (x, y) => cb.onWalkMove(x, y));

  for (const b of stBtns) { const st = b.getAttribute('data-cs-st') as BridgeStation; rt.listen(b, 'click', (e) => { e.stopPropagation(); cb.onSelectStation(st); }); }
  for (const b of thrBtns) { const m = b.getAttribute('data-cs-thr') as ThrottleMode; rt.listen(b, 'click', (e) => { e.stopPropagation(); cb.onThrottle(m); }); }
  rt.listen(vlsBtn, 'click', (e) => { e.stopPropagation(); cb.onFireVls(); });
  rt.listen(cannonBtn, 'click', (e) => { e.stopPropagation(); cb.onFireCannon(); });
  rt.listen(ciwsBtn, 'click', (e) => { e.stopPropagation(); cb.onFireCiws(); });
  rt.listen(q('[data-cs-next]'), 'click', (e) => { e.stopPropagation(); cb.onNextTarget(); });
  rt.listen(zoomBtn, 'click', (e) => { e.stopPropagation(); cb.onZoom(); });
  rt.listen(binocBtn, 'click', (e) => { e.stopPropagation(); cb.onZoom(); });
  rt.listen(repairBtn, 'click', (e) => { e.stopPropagation(); cb.onRepair?.(); });
  rt.listen(q('[data-cs-tag]'), 'click', (e) => { e.stopPropagation(); cb.onTagTarget(); });
  rt.listen(evadeBtn, 'click', (e) => { e.stopPropagation(); cb.onEvade(); });
  rt.listen(interactBtn, 'click', (e) => { e.stopPropagation(); if (lastNear) cb.onSelectStation(lastNear); });

  return {
    setControlMode(mode: string) { isPcMode = mode === 'pc' || mode === 'keyboard'; if (isPcMode) { walkJoy.reset(); leftHold.reset(); rightHold.reset(); } },
    setVisible(on: boolean) { root.classList.toggle('hidden', !on); if (!on) { walkJoy.reset(); leftHold.reset(); rightHold.reset(); crewHud.close(); radar.setVisible(false); } },
    update(h: CapturedHudState) {
      const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)); lastTs = now;
      const inHelm = h.station === 'helm', inWeps = h.station === 'weapons', inChair = h.station === 'chair', inWalk = h.station === 'walk';
      lastNear = h.nearbyStation;
      hurtEl.style.opacity = String(h.hurtFlash * 0.65);
      bannerEl.style.opacity = String(h.bannerAlpha); bannerEl.classList.toggle('hidden', h.bannerAlpha <= 0.02);
      hpEl.style.width = `${Math.round(h.hpPct)}%`; hpEl.style.backgroundColor = h.hpPct < 30 ? '#f87171' : '#67e8f9';
      leftEl.textContent = String(h.enemiesLeft); stLabel.textContent = h.station.toUpperCase();
      helmEl.classList.toggle('hidden', !inHelm); weaponsEl.classList.toggle('hidden', !inWeps); chairEl.classList.toggle('hidden', !inChair);
      retWrap.classList.toggle('hidden', !inWeps && !inChair); walkPad.classList.toggle('hidden', !inWalk || isPcMode);
      interactBtn.classList.toggle('hidden', !inWalk || !h.nearbyStation);
      if (inWalk && h.nearbyStation) interactBtn.textContent = `[E] ENTER ${h.nearbyStation.toUpperCase()}`;
      for (const b of stBtns) { const on = b.getAttribute('data-cs-st') === h.station; b.style.backgroundColor = on ? 'rgba(34,211,238,0.34)' : ''; b.style.borderColor = on ? '#67e8f9' : ''; }
      for (const b of thrBtns) { const on = b.getAttribute('data-cs-thr') === h.throttle; b.style.backgroundColor = on ? 'rgba(34,211,238,0.32)' : ''; b.style.borderColor = on ? '#67e8f9' : ''; }
      evadeBtn.style.backgroundColor = h.evadeActive ? 'rgba(6,182,212,0.28)' : ''; evadeBtn.style.borderColor = h.evadeActive ? '#22d3ee' : '';
      zoomBtn.textContent = h.zoomed ? '1×' : 'OPTIC'; binocBtn.textContent = h.zoomed ? '1×' : 'BINOC';
      repairBtn.disabled = Boolean(h.repairUsed || h.repairActive || h.hpPct >= 95); repairBtn.style.opacity = repairBtn.disabled ? '0.45' : '1';
      repairBtn.textContent = h.repairUsed ? 'REPAIRED' : h.repairActive ? `REPAIRING ${h.repairPct || 0}%` : 'EXTINGUISH / REPAIR';
      vlsBtn.textContent = h.vlsLeft > 0.05 ? `VLS ${h.vlsLeft.toFixed(1)}s` : 'FIRE VLS';
      cannonBtn.textContent = h.cannonLeft > 0.05 ? `GUN ${h.cannonLeft.toFixed(1)}s` : 'CANNON';
      ciwsBtn.textContent = h.ciwsLeft > 0.05 ? `${h.ciwsLeft.toFixed(0)}s` : 'CIWS';
      reticle.style.transform = h.zoomed ? 'scale(1.22)' : '';
      distEl.classList.toggle('hidden', !((inWeps || inChair) && (h.lockedDist !== null || h.zoomed)));
      if (!distEl.classList.contains('hidden')) distEl.textContent = `${h.lockedLabel || `${String(h.bearingDeg).padStart(3, '0')}°`}`;
      leadEl.classList.toggle('hidden', !(inWeps && h.leadPip));
      if (h.leadPip) { leadEl.style.left = `${h.leadPip.xPct.toFixed(1)}%`; leadEl.style.top = `${h.leadPip.yPct.toFixed(1)}%`; }
      calloutEl.classList.toggle('hidden', !h.callout); if (h.callout) calloutEl.textContent = h.callout;
      const showWarn = h.incomingAlert.active;
      warnEl.classList.toggle('hidden', !showWarn);
      if (showWarn) warnEl.textContent = `INCOMING · ${h.incomingAlert.dirLabel} · ${h.incomingAlert.distM}m`;
      radar.update({
        visible: inWeps, headingDeg: h.headingDeg, contacts: h.radarContacts,
        vlsCd01: h.vlsLeft / Math.max(0.1, h.vlsTotal), cannonCd01: h.cannonLeft / Math.max(0.1, h.cannonTotal), ciwsCd01: h.ciwsLeft / Math.max(0.1, h.ciwsTotal),
        vlsLeftSec: h.vlsLeft, cannonLeftSec: h.cannonLeft, ciwsLeftSec: h.ciwsLeft, lockedLabel: h.lockedLabel,
        incomingDistM: h.incomingAlert.distM, incomingRelX: h.incomingAlert.relX, incomingRelZ: h.incomingAlert.relZ,
      }, dt);
      crewHud.syncTasks(h.tasks);
    },
    dispose() { walkJoy.dispose(); leftHold.dispose(); rightHold.dispose(); radar.dispose(); crewHud.dispose(); rt.disposeAll(); root.remove(); },
  };
}
