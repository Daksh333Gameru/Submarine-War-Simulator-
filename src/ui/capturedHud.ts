import type { CapturedHudState, ThrottleMode } from '../game/capturedShip.ts';
import type { CrewTaskState } from '../game/bridgeAutopilot.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';
import { createBridgeCrewHud } from './bridgeCrewHud.ts';
import { bindHoldButton, bindJoystickPad } from './touchInputHelper.ts';

export interface CapturedHudCallbacks {
  onFire: () => void;
  onZoom: () => void;
  onNextTarget?: () => void;
  onThrottle: (mode: ThrottleMode) => void;
  onRudder: (dir: number) => void;
  onEvade: () => void;
  onToggleStand: (forceSeated?: boolean) => void;
  onWalkMove: (x: number, y: number) => void;
  onTaskChange: (role: keyof CrewTaskState, mode: string, ack: string) => void;
}

/**
 * Lightweight dark-glass tactical bridge HUD for drivable Captured Warship Command.
 * Includes Stand Up / Sit toggle, Crew Orders panel, Early Warning flash, and leak-free cleanup.
 */
export function createCapturedHud(parentEl: HTMLElement, cb: CapturedHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[39] hidden select-none';
  root.innerHTML = `
    <div data-cs-hurt class="pointer-events-none fixed inset-0 transition-opacity duration-100" style="box-shadow:inset 0 0 85px rgba(239,68,68,0.52);opacity:0;"></div>
    <div data-cs-frame class="pointer-events-none fixed inset-4 border border-cyan-300/16 rounded-[3px]"></div>
    <!-- Early warning directional flash -->
    <div data-cs-warn class="hidden fixed top-[max(3.1rem,calc(env(safe-area-inset-top)+2.5rem))] left-1/2 -translate-x-1/2 px-3 py-1 tac-panel border-amber-300/85 bg-amber-950/70 font-display text-[10px] font-bold tracking-[0.12em] text-amber-200 uppercase whitespace-nowrap"></div>
    <div data-cs-banner class="fixed top-[max(2.95rem,calc(env(safe-area-inset-top)+2.35rem))] left-1/2 -translate-x-1/2 px-3 py-1 tac-panel border-cyan-300/75 font-display text-[11px] font-bold tracking-[0.11em] text-cyan-100 uppercase whitespace-nowrap">WARSHIP CAPTURED — SINK REMAINING FLEET!</div>
    <!-- Top-left Stand Up button (seated only) -->
    <button type="button" data-cs-stand class="pointer-events-auto fixed top-[max(0.65rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] min-h-[34px] px-3 tac-btn border-cyan-300/50 font-display text-[10px] font-bold tracking-[0.08em] text-cyan-100 uppercase whitespace-nowrap cursor-pointer">Stand Up</button>
    <!-- Center reticle + lead diamond pip (seated only) -->
    <div data-cs-retwrap class="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
      <div data-cs-reticle class="w-8 h-8 rounded-full border border-cyan-200/75 flex items-center justify-center"><div class="w-1.5 h-1.5 rounded-full bg-cyan-300"></div></div>
      <span data-cs-dist class="mt-1 px-1.5 py-0.5 rounded-[2px] bg-[#041320]/80 border border-cyan-300/35 font-telemetry text-[10px] text-cyan-100 whitespace-nowrap hidden"></span>
    </div>
    <div data-cs-lead class="fixed -translate-x-1/2 -translate-y-1/2 hidden w-4 h-4 border-2 border-amber-300 rotate-45 pointer-events-none"></div>
    <!-- Top tactical strip -->
    <div class="fixed top-[max(0.65rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3 py-1.5 tac-panel text-[10px] sm:text-[11px] font-telemetry whitespace-nowrap">
      <div class="flex items-center gap-1.5"><span class="text-cyan-200 font-bold">HULL</span><div class="w-14 sm:w-20 h-2 bg-slate-900/90 rounded-[2px] overflow-hidden border border-cyan-300/30"><div data-cs-hp class="h-full bg-cyan-300" style="width:100%"></div></div></div>
      <span class="text-amber-200">FLEET <strong data-cs-left>1</strong></span>
      <span class="text-cyan-100"><strong data-cs-rld>RDY</strong></span>
    </div>
    <!-- Crew callout strip -->
    <div data-cs-callout class="hidden fixed left-1/2 bottom-[max(5.2rem,calc(env(safe-area-inset-bottom)+4.6rem))] -translate-x-1/2 max-w-[min(90vw,460px)] px-3.5 py-1.5 tac-panel border-cyan-300/40 font-telemetry text-xs text-cyan-50 text-center"></div>
    <!-- Sit prompt when standing near Captain's Chair -->
    <button type="button" data-cs-sit class="pointer-events-auto hidden fixed left-1/2 bottom-[max(4.6rem,calc(env(safe-area-inset-bottom)+4.2rem))] -translate-x-1/2 min-h-[42px] px-4 tac-panel border-cyan-300/85 text-cyan-100 font-display text-xs font-bold uppercase tracking-[0.08em] whitespace-nowrap cursor-pointer shadow-[0_0_20px_rgba(34,211,238,0.28)]">[ SIT · TAKE COMMAND ]</button>
    <!-- Standing bridge walk joystick -->
    <div data-cs-walkpad class="pointer-events-auto hidden fixed left-[max(0.9rem,env(safe-area-inset-left))] bottom-[max(0.9rem,env(safe-area-inset-bottom))] w-24 h-24 rounded-full bg-[#041320]/62 border border-cyan-300/35 flex items-center justify-center touch-control">
      <div data-cs-walkknob class="w-10 h-10 rounded-full bg-cyan-300/45 border border-cyan-100/75 pointer-events-none"></div>
    </div>
    <!-- Bottom left: Rudder + Throttle (seated only) -->
    <div data-cs-helm class="pointer-events-auto fixed left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(0.85rem,env(safe-area-inset-bottom))] flex flex-col gap-1.5">
      <div class="flex items-center gap-1.5">
        <button type="button" data-cs-left-btn class="w-11 h-10 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">◄</button>
        <button type="button" data-cs-right-btn class="w-11 h-10 tac-btn font-display text-xs font-bold text-cyan-100 whitespace-nowrap cursor-pointer touch-control">►</button>
        <button type="button" data-cs-evade class="px-3 h-10 tac-btn border-cyan-300/45 font-display text-[10px] font-bold text-cyan-100 whitespace-nowrap cursor-pointer">EVADE</button>
      </div>
      <div class="flex items-center gap-1">
        <button type="button" data-cs-thr="FULL" class="px-2.5 py-1 tac-btn text-[10px] font-display font-bold whitespace-nowrap cursor-pointer">FULL</button>
        <button type="button" data-cs-thr="HALF" class="px-2.5 py-1 tac-btn text-[10px] font-display font-bold whitespace-nowrap cursor-pointer">HALF</button>
        <button type="button" data-cs-thr="STOP" class="px-2.5 py-1 tac-btn text-[10px] font-display font-bold whitespace-nowrap cursor-pointer">STOP</button>
        <button type="button" data-cs-thr="REV" class="px-2.5 py-1 tac-btn text-[10px] font-display font-bold whitespace-nowrap cursor-pointer">REV</button>
      </div>
    </div>
    <!-- Bottom right: Zoom + Launch Missile (seated only) -->
    <div data-cs-weapons class="pointer-events-auto fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[max(0.85rem,env(safe-area-inset-bottom))] flex items-end gap-1.5 sm:gap-2">
      <button type="button" data-cs-next class="px-3 h-11 tac-btn border-amber-300/50 text-[10px] sm:text-[11px] font-display font-bold text-amber-100 whitespace-nowrap cursor-pointer">NEXT</button>
      <button type="button" data-cs-zoom class="px-3 h-11 tac-btn border-cyan-300/50 text-[10px] sm:text-[11px] font-display font-bold text-cyan-100 whitespace-nowrap cursor-pointer">OPTIC</button>
      <button type="button" data-cs-fire class="w-[82px] h-[82px] sm:w-[88px] sm:h-[88px] rounded-full bg-amber-400/90 hover:bg-amber-300 border-2 border-amber-200/80 text-slate-950 font-display text-[10px] sm:text-[11px] leading-tight font-bold uppercase tracking-wider shadow-xl whitespace-nowrap cursor-pointer touch-control">LAUNCH<br/>MISSILE</button>
    </div>
  `;
  parentEl.appendChild(root);

  const crewHud = createBridgeCrewHud(root, { onTaskChange: cb.onTaskChange });
  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const hurtEl = q('[data-cs-hurt]'), frameEl = q('[data-cs-frame]'), warnEl = q('[data-cs-warn]');
  const bannerEl = q('[data-cs-banner]'), standBtn = q('[data-cs-stand]'), sitBtn = q('[data-cs-sit]');
  const retWrap = q('[data-cs-retwrap]'), reticle = q('[data-cs-reticle]'), distEl = q('[data-cs-dist]');
  const leadEl = q('[data-cs-lead]'), hpEl = q('[data-cs-hp]'), leftEl = q('[data-cs-left]'), rldEl = q('[data-cs-rld]');
  const calloutEl = q('[data-cs-callout]'), helmEl = q('[data-cs-helm]'), weaponsEl = q('[data-cs-weapons]');
  const walkPad = q('[data-cs-walkpad]'), walkKnob = q('[data-cs-walkknob]');
  const evadeBtn = q('[data-cs-evade]'), zoomBtn = q('[data-cs-zoom]'), nextBtn = q('[data-cs-next]');
  const thrBtns = Array.from(root.querySelectorAll('[data-cs-thr]')) as HTMLButtonElement[];

  let leftHeld = false, rightHeld = false, lastSeated: boolean | null = null, isPcMode = false;
  const syncRudder = () => cb.onRudder((leftHeld ? 1 : 0) - (rightHeld ? 1 : 0));
  const leftHold = bindHoldButton(q('[data-cs-left-btn]'), (on) => { leftHeld = on; syncRudder(); });
  const rightHold = bindHoldButton(q('[data-cs-right-btn]'), (on) => { rightHeld = on; syncRudder(); });
  const walkJoy = bindJoystickPad(walkPad, walkKnob, (x, y) => cb.onWalkMove(x, y));

  rt.listen(q('[data-cs-fire]'), 'click', (e) => { e.stopPropagation(); cb.onFire(); });
  rt.listen(zoomBtn, 'click', (e) => { e.stopPropagation(); cb.onZoom(); });
  rt.listen(nextBtn, 'click', (e) => { e.stopPropagation(); cb.onNextTarget?.(); });
  rt.listen(evadeBtn, 'click', (e) => { e.stopPropagation(); cb.onEvade(); });
  rt.listen(standBtn, 'click', (e) => { e.stopPropagation(); cb.onToggleStand(false); });
  rt.listen(sitBtn, 'click', (e) => { e.stopPropagation(); cb.onToggleStand(true); });
  for (const btn of thrBtns) {
    const mode = btn.getAttribute('data-cs-thr') as ThrottleMode;
    rt.listen(btn, 'click', (e) => { e.stopPropagation(); cb.onThrottle(mode); });
  }

  return {
    setControlMode(mode: string) {
      isPcMode = mode === 'pc' || mode === 'keyboard';
      if (isPcMode) { walkJoy.reset(); leftHold.reset(); rightHold.reset(); }
    },
    setVisible(on: boolean) {
      root.classList.toggle('hidden', !on);
      if (!on) { lastSeated = null; walkJoy.reset(); leftHold.reset(); rightHold.reset(); crewHud.close(); }
    },
    update(h: CapturedHudState) {
      if (lastSeated !== h.seated) {
        lastSeated = h.seated;
        if (h.seated) walkJoy.reset();
        else { leftHold.reset(); rightHold.reset(); }
      }
      hurtEl.style.opacity = String(h.hurtFlash * 0.65);
      bannerEl.style.opacity = String(h.bannerAlpha);
      bannerEl.classList.toggle('hidden', h.bannerAlpha <= 0.02);
      hpEl.style.width = `${Math.round(h.hpPct)}%`;
      hpEl.style.backgroundColor = h.hpPct < 30 ? '#f87171' : '#67e8f9';
      leftEl.textContent = String(h.enemiesLeft);
      rldEl.textContent = h.reloadLeft > 0 ? `${h.reloadLeft.toFixed(1)}s` : 'RDY';
      rldEl.className = h.reloadLeft > 0 ? 'text-amber-300' : 'text-emerald-300';
      standBtn.classList.toggle('hidden', !h.seated);
      helmEl.classList.toggle('hidden', !h.seated || isPcMode);
      weaponsEl.classList.toggle('hidden', !h.seated);
      retWrap.classList.toggle('hidden', !h.seated);
      frameEl.classList.toggle('hidden', !h.seated);
      walkPad.classList.toggle('hidden', h.seated || isPcMode);
      sitBtn.classList.toggle('hidden', h.seated || !h.nearChair);
      evadeBtn.style.borderColor = h.evadeActive ? '#22d3ee' : '';
      evadeBtn.style.backgroundColor = h.evadeActive ? 'rgba(6,182,212,0.28)' : '';
      zoomBtn.textContent = h.zoomed ? '1×' : 'OPTIC';
      reticle.style.transform = h.zoomed ? 'scale(1.22)' : '';
      for (const b of thrBtns) {
        const active = b.getAttribute('data-cs-thr') === h.throttle;
        b.style.backgroundColor = active ? 'rgba(34,211,238,0.32)' : '';
        b.style.borderColor = active ? '#67e8f9' : '';
      }
      const showDist = h.seated && (h.lockedDist !== null || h.zoomed);
      distEl.classList.toggle('hidden', !showDist);
      if (showDist) {
        const brg = typeof h.bearingDeg === 'number' ? `${String(h.bearingDeg).padStart(3, '0')}°` : '';
        distEl.textContent = h.lockedDist !== null ? `LOCKED · ${h.lockedDist}m${brg ? ` · ${brg}` : ''}` : brg;
      }
      leadEl.classList.toggle('hidden', !h.seated || !h.leadPip);
      if (h.leadPip) { leadEl.style.left = `${h.leadPip.xPct.toFixed(1)}%`; leadEl.style.top = `${h.leadPip.yPct.toFixed(1)}%`; }
      calloutEl.classList.toggle('hidden', !h.callout);
      if (h.callout) calloutEl.textContent = h.callout;
      const showWarn = h.incomingAlert.active && h.tasks.sonar === 'earlyWarn';
      warnEl.classList.toggle('hidden', !showWarn);
      if (showWarn) warnEl.textContent = `INCOMING MISSILE · ${h.incomingAlert.dirLabel} · ${h.incomingAlert.distM}m`;
      crewHud.syncTasks(h.tasks);
    },
    dispose() { walkJoy.dispose(); leftHold.dispose(); rightHold.dispose(); crewHud.dispose(); rt.disposeAll(); root.remove(); },
  };
}
