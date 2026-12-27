import { getActiveHelmsman, getActiveSonar, getActiveTorpedo } from '../game/crewRoster.ts';
import type { CrewTaskState, HelmTask, SonarTask, WeaponsTask } from '../game/bridgeAutopilot.ts';
import { createResourceTracker } from '../game/resourceTracker.ts';

export interface BridgeCrewHudCallbacks {
  onTaskChange: (role: keyof CrewTaskState, mode: string, ack: string) => void;
}

const ACK_TEXT: Record<keyof CrewTaskState, Record<string, string>> = {
  helm: {
    manual: 'Helm: Manual helm control — yours, Captain!',
    evade: 'Helm: Switching to Auto-Evade, Captain!',
    chase: 'Helm: Plotting intercept course to nearest target!',
  },
  sonar: {
    track: 'Sonar: Continuous target tracking engaged.',
    earlyWarn: 'Sonar: Early warning sweep active — watching skies!',
  },
  weapons: {
    manual: 'Torpedo: Standing by for manual fire order.',
    autoFire: 'Torpedo: Weapons free — firing on lock!',
  },
};

/**
 * Collapsible dark-glass Crew Orders panel for the captured warship bridge.
 * Displays live names & stats from src/game/crewRoster.ts without blocking the front view.
 */
export function createBridgeCrewHud(parentEl: HTMLElement, cb: BridgeCrewHudCallbacks) {
  const rt = createResourceTracker();
  let open = false;
  let tasks: CrewTaskState = { helm: 'manual', sonar: 'track', weapons: 'manual' };

  const wrap = document.createElement('div');
  wrap.className = 'pointer-events-auto fixed top-[max(0.65rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] flex flex-col items-end gap-1.5 z-[41]';
  wrap.innerHTML = `
    <button type="button" data-bc-toggle class="min-h-[34px] px-3 tac-btn border-cyan-300/60 font-display text-[10px] font-bold tracking-[0.08em] text-cyan-100 uppercase whitespace-nowrap cursor-pointer">Crew Orders</button>
    <div data-bc-panel class="hidden w-[240px] max-w-[82vw] tac-panel border-cyan-300/45 p-2.5 flex flex-col gap-2 text-left">
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[10px] font-telemetry whitespace-nowrap">
          <span data-bc-hname class="text-cyan-100 font-bold">Helm</span>
          <span data-bc-hstat class="text-cyan-300/80">25% EVD</span>
        </div>
        <div class="grid grid-cols-3 gap-1">
          <button type="button" data-bc-role="helm" data-bc-mode="manual" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Manual</button>
          <button type="button" data-bc-role="helm" data-bc-mode="evade" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Evade</button>
          <button type="button" data-bc-role="helm" data-bc-mode="chase" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Chase</button>
        </div>
      </div>
      <div class="h-px bg-cyan-300/20"></div>
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[10px] font-telemetry whitespace-nowrap">
          <span data-bc-sname class="text-cyan-100 font-bold">Sonar</span>
          <span data-bc-sstat class="text-cyan-300/80">1.0× RNG</span>
        </div>
        <div class="grid grid-cols-2 gap-1">
          <button type="button" data-bc-role="sonar" data-bc-mode="track" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Track</button>
          <button type="button" data-bc-role="sonar" data-bc-mode="earlyWarn" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Early Warn</button>
        </div>
      </div>
      <div class="h-px bg-cyan-300/20"></div>
      <div class="flex flex-col gap-1">
        <div class="flex items-center justify-between text-[10px] font-telemetry whitespace-nowrap">
          <span data-bc-wname class="text-cyan-100 font-bold">Weapons</span>
          <span data-bc-wstat class="text-amber-300/90">1.0× RLD</span>
        </div>
        <div class="grid grid-cols-2 gap-1">
          <button type="button" data-bc-role="weapons" data-bc-mode="manual" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Manual</button>
          <button type="button" data-bc-role="weapons" data-bc-mode="autoFire" class="py-1 px-1.5 tac-btn text-[9px] font-display font-bold whitespace-nowrap cursor-pointer">Auto Fire</button>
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
      b.style.backgroundColor = active ? 'rgba(34,211,238,0.34)' : '';
      b.style.borderColor = active ? '#67e8f9' : '';
      b.style.color = active ? '#ecfeff' : '';
    }
    toggleBtn.style.borderColor = open ? '#67e8f9' : '';
    toggleBtn.style.backgroundColor = open ? 'rgba(6,182,212,0.28)' : '';
  }

  rt.listen(toggleBtn, 'click', (e) => {
    e.stopPropagation();
    open = !open;
    if (open) refreshRoster();
    panelEl.classList.toggle('hidden', !open);
    syncButtons();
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
    close() {
      open = false;
      panelEl.classList.add('hidden');
      syncButtons();
    },
    dispose() { rt.disposeAll(); wrap.remove(); },
  };
}
