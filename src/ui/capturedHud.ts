import type { CapturedHudState, ThrottleMode } from '../game/capturedShip.ts';
import type { CrewTaskState } from '../game/bridgeAutopilot.ts';
import type { BridgeStation } from '../game/bridgeStations.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';
import { createBridgeCrewHud } from './bridgeCrewHud.ts';
import { createBridgeRadarOverlay } from './bridgeRadarOverlay.ts';
import { bindHoldButton, bindJoystickPad } from './touchInputHelper.ts';
import { PLAIN_LABELS, formatMissileWarning, getHealthBarColor, type RelativeSide } from './plainLabels.ts';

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
 * Plain-English 3-station Warship Bridge HUD (#12–#15):
 * - Single-row Top Bar with framed Green->Yellow->Red Ship Health bar + %
 * - Single top stacked alert slot beneath Top Bar (z-[25] strictly below Orders)
 * - Right-column Put Out Fires & Fix above Tag Ship / Zoom; Reverse clear of station pills
 * - Hides overlapping controls whenever Orders panel is open
 */
export function createCapturedHud(parentEl: HTMLElement, cb: CapturedHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[39] hidden select-none';
  root.innerHTML = `
    <div data-cs-hurt class="pointer-events-none fixed inset-0 transition-opacity duration-100" style="box-shadow:inset 0 0 85px rgba(239,68,68,0.52);opacity:0;"></div>

    <!-- Single-row Top Bar -->
    <div class="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 max-w-[96vw] flex items-center gap-2.5 px-3 py-1.5 tac-panel text-[11px] font-telemetry whitespace-nowrap overflow-x-auto z-[36]">
      <div class="flex items-center gap-1.5">
        <span class="text-slate-100 font-bold">${PLAIN_LABELS.shipHealth}:</span>
        <span data-cs-hp-pct class="text-emerald-300 font-bold tabular-nums">100%</span>
        <div class="w-16 sm:w-20 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-500/50"><div data-cs-hp class="h-full bg-emerald-400" style="width:100%"></div></div>
      </div>
      <span class="text-slate-600">|</span>
      <span class="text-amber-200 font-semibold">Enemy Ships: <strong data-cs-left>1</strong></span>
      <span class="text-slate-600">|</span>
      <span class="text-cyan-200 font-semibold">Role: <strong data-cs-st-label>Driver</strong></span>
    </div>

    <!-- Single Stacked Alert Slot (strictly beneath Orders modal) -->
    <div class="fixed top-[max(2.95rem,calc(env(safe-area-inset-top)+2.45rem))] left-1/2 -translate-x-1/2 flex flex-col items-center gap-[6px] max-w-[min(92vw,460px)] pointer-events-none z-[25]">
      <div data-cs-warn class="hidden px-3 py-1 tac-panel border-amber-300/85 bg-amber-950/90 font-display text-[11px] font-bold text-amber-200 whitespace-nowrap"></div>
      <div data-cs-banner class="px-3 py-1 tac-panel border-cyan-300/75 font-display text-[11px] font-bold text-cyan-100 whitespace-nowrap">Ship Captured — Pick a Role!</div>
      <div data-cs-callout class="hidden px-3 py-1 tac-panel border-cyan-300/45 bg-[#041320]/92 font-telemetry text-[11px] text-cyan-50 text-center"></div>
    </div>

    <!-- Station Switcher Bar -->
    <div class="pointer-events-auto fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-0.5 tac-panel border-cyan-300/45 bg-[#03131f]/92 z-[41]">
      <button type="button" data-cs-st="helm" class="min-h-[30px] px-2.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[1] ${PLAIN_LABELS.drive}</button>
      <button type="button" data-cs-st="weapons" class="min-h-[30px] px-2.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[2] Guns</button>
      <button type="button" data-cs-st="chair" class="min-h-[30px] px-2.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[3] Captain</button>
      <button type="button" data-cs-st="walk" class="min-h-[30px] px-2.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">[X] Walk</button>
    </div>

    <!-- Center crosshair + framed Enemy Ship Healthbar clear of windshield pillar -->
    <div data-cs-retwrap class="hidden fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
      <div data-cs-reticle class="w-9 h-9 rounded-full border border-cyan-200/75 flex items-center justify-center"><div class="w-1.5 h-1.5 rounded-full bg-cyan-300"></div></div>
      <div data-cs-dist class="mt-9 px-2.5 py-1 rounded-[4px] bg-[#041320]/92 border border-cyan-300/50 font-telemetry text-[11px] text-cyan-100 whitespace-nowrap hidden flex flex-col items-center gap-1">
        <span data-cs-dist-txt></span>
        <div data-cs-ehp-wrap class="hidden flex items-center gap-1.5">
          <div class="w-20 h-1.5 rounded-full bg-slate-950 border border-slate-500/60 overflow-hidden"><div data-cs-ehp-bar class="h-full bg-emerald-400" style="width:100%"></div></div>
          <span data-cs-ehp-pct class="text-[11px] font-bold tabular-nums">100%</span>
        </div>
      </div>
    </div>
    <div data-cs-lead class="fixed -translate-x-1/2 -translate-y-1/2 hidden w-4 h-4 border-2 border-amber-300 rotate-45 pointer-events-none"></div>

    <button type="button" data-cs-interact class="pointer-events-auto hidden fixed left-1/2 bottom-[max(4.6rem,calc(env(safe-area-inset-bottom)+4.2rem))] -translate-x-1/2 min-h-[38px] px-4 tac-panel border-cyan-300/85 text-cyan-100 font-display text-[11px] font-bold whitespace-nowrap cursor-pointer"></button>

    <div data-cs-walkpad class="pointer-events-auto hidden fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(3.8rem,calc(env(safe-area-inset-bottom)+3.3rem))] w-24 h-24 rounded-full bg-[#041320]/62 border border-cyan-300/35 flex items-center justify-center touch-control">
      <div data-cs-walkknob class="w-10 h-10 rounded-full bg-cyan-300/45 border border-cyan-100/75 pointer-events-none"></div>
    </div>

    <!-- Drive controls (lifted clearly above station switcher so Reverse never overlaps pills) -->
    <div data-cs-helm class="pointer-events-auto hidden fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(3.85rem,calc(env(safe-area-inset-bottom)+3.35rem))] flex flex-col gap-1.5 z-[40]">
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-left-btn class="w-11 h-9 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">◄</button>
        <button type="button" data-cs-right-btn class="w-11 h-9 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">►</button>
        <button type="button" data-cs-evade class="px-3 h-9 tac-btn border-cyan-300/45 font-display text-[11px] font-bold text-cyan-100 whitespace-nowrap cursor-pointer">Dodge</button>
      </div>
      <div class="flex items-center gap-1">
        <button type="button" data-cs-thr="FULL" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">${PLAIN_LABELS.maxSpeed}</button>
        <button type="button" data-cs-thr="HALF" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">Half</button>
        <button type="button" data-cs-thr="STOP" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">Stop</button>
        <button type="button" data-cs-thr="REV" class="px-2.5 py-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">${PLAIN_LABELS.reverse}</button>
      </div>
    </div>

    <!-- Guns controls (Bottom Right) -->
    <div data-cs-weapons class="pointer-events-auto hidden fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(3.85rem,calc(env(safe-area-inset-bottom)+3.35rem))] flex flex-col items-end gap-1.5 z-[40]">
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-next class="min-h-[34px] px-2.5 tac-btn border-amber-300/50 text-[11px] font-display font-bold text-amber-100 whitespace-nowrap cursor-pointer">Next Ship</button>
        <button type="button" data-cs-zoom class="min-h-[34px] px-2.5 tac-btn border-cyan-300/50 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">${PLAIN_LABELS.camera}</button>
        <button type="button" data-cs-ciws class="min-h-[34px] px-2.5 tac-btn border-emerald-300/55 text-[11px] font-display font-bold text-emerald-100 whitespace-nowrap cursor-pointer">${PLAIN_LABELS.missileShield}</button>
      </div>
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-cannon class="min-h-[40px] px-3 tac-btn border-cyan-300/70 bg-cyan-950/60 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">Cannon</button>
        <button type="button" data-cs-vls class="min-h-[40px] px-3.5 rounded-[4px] bg-amber-400/92 hover:bg-amber-300 border border-amber-100 text-slate-950 text-[11px] font-display font-bold shadow-lg whitespace-nowrap cursor-pointer">Fire ${PLAIN_LABELS.missiles}</button>
      </div>
    </div>

    <!-- Captain Chair controls (Right column: Put Out Fires & Fix stacked cleanly above Tag Ship + Zoom) -->
    <div data-cs-chair class="pointer-events-auto hidden fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(3.85rem,calc(env(safe-area-inset-bottom)+3.35rem))] flex flex-col items-end gap-1.5 z-[40]">
      <button type="button" data-cs-repair class="min-h-[36px] px-3 tac-btn border-orange-300/75 bg-orange-950/55 text-[11px] font-display font-bold text-orange-100 whitespace-nowrap cursor-pointer">${PLAIN_LABELS.putOutFiresFix}</button>
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-tag class="min-h-[38px] px-3 tac-btn border-amber-300/65 text-[11px] font-display font-bold text-amber-100 whitespace-nowrap cursor-pointer">Tag Ship</button>
        <button type="button" data-cs-binoc class="min-h-[38px] px-3 tac-btn border-cyan-300/65 text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">${PLAIN_LABELS.zoom}</button>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  let ordersOpen = false;
  const crewHud = createBridgeCrewHud(root, {
    onTaskChange: cb.onTaskChange,
    onOpenChange: (open) => { ordersOpen = open; cb.onOrdersOpenChange?.(open); },
  });
  const radar = createBridgeRadarOverlay(root, cb.onSelectTarget);
  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const hurtEl = q('[data-cs-hurt]'), warnEl = q('[data-cs-warn]'), bannerEl = q('[data-cs-banner]');
  const hpEl = q('[data-cs-hp]'), hpPctEl = q('[data-cs-hp-pct]'), leftEl = q('[data-cs-left]'), stLabel = q('[data-cs-st-label]');
  const retWrap = q('[data-cs-retwrap]'), reticle = q('[data-cs-reticle]'), distEl = q('[data-cs-dist]'), distTxt = q('[data-cs-dist-txt]');
  const ehpWrap = q('[data-cs-ehp-wrap]'), ehpBar = q('[data-cs-ehp-bar]'), ehpPct = q('[data-cs-ehp-pct]');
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
      const showBanner = h.bannerAlpha > 0.02;
      bannerEl.style.opacity = String(h.bannerAlpha); bannerEl.classList.toggle('hidden', !showBanner);
      const pct = Math.max(0, Math.min(100, Math.round(h.hpPct)));
      hpEl.style.width = `${pct}%`; hpEl.style.backgroundColor = getHealthBarColor(pct); hpPctEl.textContent = `${pct}%`;
      leftEl.textContent = String(h.enemiesLeft); stLabel.textContent = PLAIN_LABELS.bridgeRoles[h.station];
      // Strictly hide ALL overlapping weapon/role/reticle controls while Orders is expanded
      helmEl.classList.toggle('hidden', !inHelm || ordersOpen);
      weaponsEl.classList.toggle('hidden', !inWeps || ordersOpen);
      chairEl.classList.toggle('hidden', !inChair || ordersOpen);
      walkPad.classList.toggle('hidden', !inWalk || isPcMode || ordersOpen);
      retWrap.classList.toggle('hidden', (!inWeps && !inChair) || ordersOpen);
      interactBtn.classList.toggle('hidden', !inWalk || !h.nearbyStation || ordersOpen);
      if (inWalk && h.nearbyStation) interactBtn.textContent = `[E] Use ${PLAIN_LABELS.bridgeRoles[h.nearbyStation]}`;
      for (const b of stBtns) { const on = b.getAttribute('data-cs-st') === h.station; b.style.backgroundColor = on ? 'rgba(34,211,238,0.34)' : ''; b.style.borderColor = on ? '#67e8f9' : ''; }
      for (const b of thrBtns) { const on = b.getAttribute('data-cs-thr') === h.throttle; b.style.backgroundColor = on ? 'rgba(34,211,238,0.32)' : ''; b.style.borderColor = on ? '#67e8f9' : ''; }
      evadeBtn.style.backgroundColor = h.evadeActive ? 'rgba(6,182,212,0.28)' : ''; evadeBtn.style.borderColor = h.evadeActive ? '#22d3ee' : '';
      zoomBtn.textContent = h.zoomed ? '1×' : PLAIN_LABELS.camera; binocBtn.textContent = h.zoomed ? '1×' : PLAIN_LABELS.zoom;
      repairBtn.disabled = Boolean(h.repairUsed || h.repairActive || h.hpPct >= 95); repairBtn.style.opacity = repairBtn.disabled ? '0.45' : '1';
      repairBtn.textContent = h.repairUsed ? 'Fixed' : h.repairActive ? `Fixing ${h.repairPct || 0}%` : PLAIN_LABELS.putOutFiresFix;
      vlsBtn.textContent = h.vlsLeft > 0.05 ? `${PLAIN_LABELS.missiles} ${h.vlsLeft.toFixed(1)}s` : `Fire ${PLAIN_LABELS.missiles}`;
      cannonBtn.textContent = h.cannonLeft > 0.05 ? `Cannon ${h.cannonLeft.toFixed(1)}s` : 'Cannon';
      ciwsBtn.textContent = h.ciwsLeft > 0.05 ? `${h.ciwsLeft.toFixed(0)}s` : PLAIN_LABELS.missileShield;
      reticle.style.transform = h.zoomed ? 'scale(1.22)' : '';
      distEl.classList.toggle('hidden', ordersOpen || !((inWeps || inChair) && (h.lockedDist !== null || h.zoomed)));
      if (!distEl.classList.contains('hidden')) {
        distTxt.textContent = h.lockedLabel || `Direction ${String(h.bearingDeg).padStart(3, '0')}°`;
        const showEhp = h.lockedHpPct !== null;
        ehpWrap.classList.toggle('hidden', !showEhp);
        if (showEhp) { const ep = h.lockedHpPct!; ehpBar.style.width = `${ep}%`; ehpBar.style.backgroundColor = getHealthBarColor(ep); ehpPct.textContent = `${ep}%`; }
      }
      leadEl.classList.toggle('hidden', ordersOpen || !(inWeps && h.leadPip));
      if (h.leadPip) { leadEl.style.left = `${h.leadPip.xPct.toFixed(1)}%`; leadEl.style.top = `${h.leadPip.yPct.toFixed(1)}%`; }
      // Never stack Guns ready callout directly beneath the intro banner
      const showCallout = Boolean(h.callout) && !showBanner;
      calloutEl.classList.toggle('hidden', !showCallout); if (showCallout) calloutEl.textContent = h.callout;
      const showWarn = h.incomingAlert.active;
      warnEl.classList.toggle('hidden', !showWarn);
      if (showWarn) warnEl.textContent = formatMissileWarning((h.incomingAlert.dirLabel as RelativeSide) || 'Front', h.incomingAlert.distM);
      radar.update({
        visible: inWeps && !ordersOpen, headingDeg: h.headingDeg, contacts: h.radarContacts,
        vlsCd01: h.vlsLeft / Math.max(0.1, h.vlsTotal), cannonCd01: h.cannonLeft / Math.max(0.1, h.cannonTotal), ciwsCd01: h.ciwsLeft / Math.max(0.1, h.ciwsTotal),
        vlsLeftSec: h.vlsLeft, cannonLeftSec: h.cannonLeft, ciwsLeftSec: h.ciwsLeft, lockedLabel: h.lockedLabel,
        incomingDistM: h.incomingAlert.distM, incomingRelX: h.incomingAlert.relX, incomingRelZ: h.incomingAlert.relZ,
      }, dt);
      crewHud.syncTasks(h.tasks);
    },
    dispose() { walkJoy.dispose(); leftHold.dispose(); rightHold.dispose(); radar.dispose(); crewHud.dispose(); rt.disposeAll(); root.remove(); },
  };
}
