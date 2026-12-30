import { getActiveHelmsman, getActiveSonar, getActiveTorpedo } from '../game/crewRoster.ts';
import type { CrewTaskState, HelmTask, SonarTask, WeaponsTask } from '../game/bridgeAutopilot.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';

export interface BridgeCrewHudCallbacks {
  onTaskChange: (role: keyof CrewTaskState, mode: string, ack: string) => void;
  onOpenChange?: (open: boolean) => void;
}

const ACK_TEXT: Record<keyof CrewTaskState, Record<string, string>> = {
  helm: {
    manual: 'Helm: Manual control — helm is yours!',
    broadside: 'Helm: Coming about for broadside firing arc!',
    evade: 'Helm: Evasive maneuvers engaged, Captain!',
    fullAhead: 'Helm: All ahead full!',
    stop: 'Helm: All stop — holding station.',
    chase: 'Helm: Plotting intercept course!',
  },
  sonar: {
    track: 'Sonar: Continuous target tracking engaged.',
    earlyWarn: 'Sonar: Early warning sweep active!',
  },
  weapons: {
    holdFire: 'Weapons: HOLD FIRE — safeties engaged.',
    manual: 'Weapons: Standing by for console fire.',
    fireTarget: 'Weapons: Engaging tagged target!',
    autoFire: 'Weapons: Weapons free — firing on lock!',
  },
};

/**
 * Collapsible dark-glass Crew Orders panel for the captured warship bridge.
 * Supports Helm maneuver orders (BROADSIDE/EVADE/FULL AHEAD/STOP) and Weapons
 * orders (FIRE ON TARGET/AUTO FIRE/HOLD FIRE) with zero ghost auto-fire.
 */
export function createBridgeCrewHud(parentEl: HTMLElement, cb: BridgeCrewHudCallbacks) {
  const rt = createResourceTracker();
  let open = false;
  let tasks: CrewTaskState = { helm: 'manual', sonar: 'track', weapons: 'holdFire' };

  const wrap = document.createElement('div');
  wrap.className = 'pointer-events-auto fixed top-[max(0.65rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] flex flex-col items-end gap-1.5 z-[42]';
  wrap.innerHTML = `
    <button type="button" data-bc-toggle class="min-h-[34px] px-3 tac-btn border-cyan-300/60 font-display text-[11px] font-bold tracking-[0.07em] text-cyan-100 uppercase whitespace-nowrap cursor-pointer">Orders</button>
    <div data-bc-panel class="hidden w-[256px] max-w-[84vw] tac-panel border-cyan-300/50 bg-[#03131f]/95 p-2.5 flex flex-col gap-2 text-left shadow-2xl">
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[11px] font-telemetry whitespace-nowrap">
          <span data-bc-hname class="text-cyan-100 font-bold">Helm</span>
          <span data-bc-hstat class="text-cyan-300/80">25% EVD</span>
        </div>
        <div class="grid grid-cols-2 gap-1">
          <button type="button" data-bc-role="helm" data-bc-mode="broadside" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">BROADSIDE</button>
          <button type="button" data-bc-role="helm" data-bc-mode="evade" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">EVADE</button>
          <button type="button" data-bc-role="helm" data-bc-mode="fullAhead" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">FULL AHEAD</button>
          <button type="button" data-bc-role="helm" data-bc-mode="stop" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">STOP</button>
        </div>
      </div>
      <div class="h-px bg-cyan-300/20"></div>
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[11px] font-telemetry whitespace-nowrap">
          <span data-bc-sname class="text-cyan-100 font-bold">Sonar</span>
          <span data-bc-sstat class="text-cyan-300/80">1.0× RNG</span>
        </div>
        <div class="grid grid-cols-2 gap-1">
          <button type="button" data-bc-role="sonar" data-bc-mode="track" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">TRACK</button>
          <button type="button" data-bc-role="sonar" data-bc-mode="earlyWarn" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">WARN</button>
        </div>
      </div>
      <div class="h-px bg-cyan-300/20"></div>
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[11px] font-telemetry whitespace-nowrap">
          <span data-bc-wname class="text-cyan-100 font-bold">Weapons</span>
          <span data-bc-wstat class="text-amber-300/90">1.0× RLD</span>
        </div>
        <div class="grid grid-cols-1 gap-1">
          <button type="button" data-bc-role="weapons" data-bc-mode="fireTarget" class="py-1 px-2 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">FIRE ON TARGET</button>
          <div class="grid grid-cols-2 gap-1">
            <button type="button" data-bc-role="weapons" data-bc-mode="autoFire" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">AUTO FIRE</button>
            <button type="button" data-bc-role="weapons" data-bc-mode="holdFire" class="py-1 px-1.5 tac-btn text-[11px] font-display font-bold whitespace-nowrap cursor-pointer">HOLD FIRE</button>
          </div>
        </div>
      </div>
    </div>
  `;
  parentEl.appendChild(wrap);

  const toggleBtn = wrap.querySelector('[data-bc-toggle]') as HTMLButtonElement;
  const panelEl = wrap.querySelector('[data-bc-panel]') as HTMLElement;
  const hName = wrap.querySelector('[data-bc-hname]') as HTMLElement;
  const hStat = wrap.querySelector('[data-bc-hstat]') as HTMLElement;
  const sName = wrap.querySelector('[data-bc-sname]') as HTMLElement;
  const sStat = wrap.querySelector('[data-bc-sstat]') as HTMLElement;
  const wName = wrap.querySelector('[data-bc-wname]') as HTMLElement;
  const wStat = wrap.querySelector('[data-bc-wstat]') as HTMLElement;
  const modeBtns = Array.from(wrap.querySelectorAll('[data-bc-role]')) as HTMLButtonElement[];

  function refreshRoster() {
    const h = getActiveHelmsman(), s = getActiveSonar(), t = getActiveTorpedo();
    hName.textContent = h.name;
    hStat.textContent = `${Math.round(h.evadeChance * 100)}% EVD`;
    sName.textContent = s.name;
    sStat.textContent = `${s.rangeMult.toFixed(2)}× RNG`;
    wName.textContent = t.name;
    wStat.textContent = `${t.reloadSecMult.toFixed(2)}× RLD`;
  }

  function syncButtons() {
    for (const b of modeBtns) {
      const role = b.getAttribute('data-bc-role') as keyof CrewTaskState;
      const mode = b.getAttribute('data-bc-mode') || '';
      const active = tasks[role] === mode;
      b.style.backgroundColor = active ? (mode === 'holdFire' ? 'rgba(248,113,113,0.28)' : 'rgba(34,211,238,0.34)') : '';
      b.style.borderColor = active ? (mode === 'holdFire' ? '#fca5a5' : '#67e8f9') : '';
      b.style.color = active ? '#ecfeff' : '';
    }
    toggleBtn.style.borderColor = open ? '#67e8f9' : '';
    toggleBtn.style.backgroundColor = open ? 'rgba(6,182,212,0.28)' : '';
  }

  const setOpen = (next: boolean) => {
    if (open === next) return;
    open = next;
    if (open) refreshRoster();
    panelEl.classList.toggle('hidden', !open);
    syncButtons();
    cb.onOpenChange?.(open);
  };

  rt.listen(toggleBtn, 'click', (e) => {
    e.stopPropagation();
    setOpen(!open);
  });

  for (const btn of modeBtns) {
    rt.listen(btn, 'click', (e) => {
      e.stopPropagation();
      const role = btn.getAttribute('data-bc-role') as keyof CrewTaskState;
      const mode = btn.getAttribute('data-bc-mode') || '';
      if (role === 'helm') tasks.helm = mode as HelmTask;
      else if (role === 'sonar') tasks.sonar = mode as SonarTask;
      else tasks.weapons = mode as WeaponsTask;
      syncButtons();
      cb.onTaskChange(role, mode, ACK_TEXT[role][mode] || '');
    });
  }

  refreshRoster();
  syncButtons();

  return {
    syncTasks(next: CrewTaskState) {
      tasks = { ...next };
      refreshRoster();
      syncButtons();
    },
    isOpen: () => open,
    close() { setOpen(false); },
    dispose() { rt.disposeAll(); wrap.remove(); },
  };
}
