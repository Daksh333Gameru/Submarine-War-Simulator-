import { bindJoystickPad } from '../ui/touchInputHelper.ts';

/**
 * Station-aware first-person interior overlay:
 * - Free walking: bottom-left Walk joystick (touch mode only) + temporary
 *   bottom-center station/crew prompts ("Use Periscope", "Take Helm" + "Command Helmsman",
 *   or Torpedo Mate "Status") with zero permanent clutter.
 * - At Helm or Periscope station: Walk joystick and prompts stay hidden.
 */
export function createInteriorHud(parentEl, options) {
  const { onWalkInput, onActivateStation, onCommandHelmsman, onTorpedoStatus } = options;

  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-20 hidden hud-safe-inset transition-opacity duration-200';
  root.innerHTML = `
    <div data-prompt-wrap class="pointer-events-auto hidden fixed bottom-[max(4.6rem,calc(env(safe-area-inset-bottom)+4.1rem))] left-1/2 -translate-x-1/2 flex items-center gap-2">
      <button type="button" data-station-prompt class="min-h-[42px] px-4 sm:px-5 rounded-xl bg-cyan-500/28 hover:bg-cyan-500/42 border border-cyan-300/70 text-cyan-50 font-display text-xs sm:text-sm font-bold tracking-wide shadow-xl cursor-pointer whitespace-nowrap">
        Use Periscope
      </button>
      <button type="button" data-crew-prompt class="hidden min-h-[42px] px-4 sm:px-5 rounded-xl bg-amber-500/25 hover:bg-amber-500/40 border border-amber-300/70 text-amber-50 font-display text-xs sm:text-sm font-bold tracking-wide shadow-xl cursor-pointer whitespace-nowrap">
        Command Helmsman
      </button>
    </div>

    <div data-joy-wrap class="pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))]">
      <div data-joy-base class="touch-control relative w-[86px] h-[86px] sm:w-[96px] sm:h-[96px] rounded-full hud-panel border border-cyan-400/35 flex items-center justify-center cursor-grab">
        <div class="pointer-events-none w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-slate-500/40"></div>
        <span class="pointer-events-none absolute top-1 text-[8px] font-medium text-slate-400">Walk</span>
        <div data-joy-knob class="pointer-events-none absolute w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cyan-400/90 border border-white/70 shadow-lg"></div>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const els = {
    promptWrap: q('[data-prompt-wrap]'), promptBtn: q('[data-station-prompt]'), crewBtn: q('[data-crew-prompt]'),
    joyWrap: q('[data-joy-wrap]'), joyBase: q('[data-joy-base]'), joyKnob: q('[data-joy-knob]'),
  };

  let controlMode = 'keyboard', station = 'walk', nearby = null, nearbyCrew = null, lockedOut = false;
  const joy = bindJoystickPad(els.joyBase, els.joyKnob, (x, y, active) => {
    if (station !== 'walk' && active) return;
    onWalkInput(x, y, active);
  });

  function syncPrompt() {
    if (station !== 'walk' || lockedOut) { els.promptWrap.classList.add('hidden'); return; }
    const hasStation = nearby === 'periscope' || nearby === 'helm';
    const hasCrew = nearbyCrew === 'helmsman' || nearbyCrew === 'torpedo_mate';
    els.promptWrap.classList.toggle('hidden', !hasStation && !hasCrew);
    els.promptBtn.classList.toggle('hidden', !hasStation);
    els.crewBtn.classList.toggle('hidden', !hasCrew);
    const isTouch = controlMode === 'touch';
    if (hasStation) {
      els.promptBtn.textContent = nearby === 'periscope'
        ? (isTouch ? 'Use Periscope' : 'Use Periscope [F]')
        : (isTouch ? 'Drive Submarine' : 'Drive Submarine [E]');
    }
    if (hasCrew) {
      els.crewBtn.textContent = nearbyCrew === 'helmsman' ? 'Driver Orders' : 'Torpedoes';
    }
  }

  const onPromptClick = (e) => { e.stopPropagation(); if (!lockedOut && nearby && onActivateStation) onActivateStation(nearby); };
  const onCrewClick = (e) => {
    e.stopPropagation();
    if (lockedOut) return;
    if (nearbyCrew === 'helmsman' && onCommandHelmsman) onCommandHelmsman();
    else if (nearbyCrew === 'torpedo_mate' && onTorpedoStatus) onTorpedoStatus();
  };

  els.promptBtn.addEventListener('click', onPromptClick);
  els.crewBtn.addEventListener('click', onCrewClick);

  function setVisible(visible) {
    root.classList.toggle('hidden', !visible);
    if (!visible) { joy.reset(); els.promptWrap.classList.add('hidden'); }
    else syncPrompt();
  }
  function setStation(next) {
    station = next; const walking = station === 'walk';
    els.joyWrap.classList.toggle('hidden', !walking || controlMode !== 'touch' || lockedOut);
    if (!walking) joy.reset();
    syncPrompt();
  }
  function setLockout(on) {
    const next = Boolean(on);
    if (lockedOut === next) return;
    lockedOut = next;
    els.joyWrap.classList.toggle('hidden', station !== 'walk' || controlMode !== 'touch' || lockedOut);
    if (lockedOut) joy.reset();
    syncPrompt();
  }
  function setNearbyStation(next) { if (nearby !== next) { nearby = next; syncPrompt(); } }
  function setNearbyCrew(next) { if (nearbyCrew !== next) { nearbyCrew = next; syncPrompt(); } }
  function setControlMode(mode) {
    controlMode = mode; els.joyWrap.classList.toggle('hidden', station !== 'walk' || mode !== 'touch' || lockedOut);
    if (mode !== 'touch') joy.reset();
    syncPrompt();
  }
  function setHudHidden(hidden) {
    root.style.opacity = hidden ? '0' : '1';
    root.classList.toggle('invisible', Boolean(hidden));
    if (hidden) joy.reset();
  }
  function dispose() {
    joy.dispose();
    els.promptBtn.removeEventListener('click', onPromptClick);
    els.crewBtn.removeEventListener('click', onCrewClick);
    root.remove();
  }

  return { setVisible, setStation, setLockout, setNearbyStation, setNearbyCrew, setControlMode, setHudHidden, dispose };
}
