import { bindTouchControls } from './touchControls.js';

const ICON_GEAR = '<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
const ICON_BULB = '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"></path></svg>';

/**
 * Plain-English single-row Top Bar (#13–#16):
 * Control Room | Sub Health: 100% [bar] | Depth: 6m | Speed: 0 | Enemy Ships: 3/4 | [bulb] | Settings | Exit
 * Includes a single stacked alert slot (z-[25] strictly below modals) for missile & depth charge warnings.
 */
export function createHud(parentEl, options) {
  const { inputController, maxDepthM, onToggleRedAlert, onOpenSettings, onRequestExit, onExitHelm, onHudVisibilityChange } = options;

  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-20 hidden flex-col justify-between hud-safe-inset';
  root.innerHTML = `
    <header data-hud-bar class="touch-control pointer-events-auto flex items-center justify-between gap-1 px-1.5 sm:px-2 py-1 rounded-xl hud-panel transition-transform duration-200 max-w-full">
      <div class="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[10px] sm:text-[11px] font-telemetry">
        <span data-bar-room class="hidden lg:inline px-2 py-0.5 rounded bg-cyan-500/12 border border-cyan-400/25 font-display text-[11px] font-bold text-cyan-200 shrink-0">Control Room</span>
        <span class="hidden lg:inline text-slate-600 shrink-0" aria-hidden="true">|</span>
        <div class="flex items-center gap-1 shrink-0">
          <span class="text-slate-100 font-semibold shrink-0">Sub Health: <span data-hull-val class="font-bold text-emerald-300 tabular-nums">100%</span></span>
          <div class="w-9 sm:w-14 h-2 rounded-full bg-slate-950 border border-slate-500/60 overflow-hidden shrink-0"><div data-hull-fill class="h-full w-full bg-emerald-400 transition-[width] duration-150"></div></div>
        </div>
        <span class="hidden sm:inline text-slate-600 shrink-0" aria-hidden="true">|</span>
        <span class="text-slate-100 shrink-0">Depth: <strong data-dep class="text-cyan-200">0m</strong></span>
        <span class="hidden sm:inline text-slate-600 shrink-0" aria-hidden="true">|</span>
        <span class="text-slate-100 shrink-0">Speed: <strong data-spd class="text-amber-200">0</strong></span>
        <span class="hidden sm:inline text-slate-600 shrink-0" aria-hidden="true">|</span>
        <span class="text-slate-100 shrink-0">Ships: <strong data-ships-left class="text-amber-300">4/4</strong></span>
        <span data-hdg class="hidden">000°</span>
        <span data-diff-badge class="hidden">Normal</span>
        <span data-mission-time class="hidden">00:00</span>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <span data-alert-pill class="hidden sm:inline-block min-w-[68px] text-center px-1.5 py-0.5 rounded-md border text-[10px] sm:text-[11px] font-display font-bold leading-none bg-cyan-500/20 text-cyan-200 border-cyan-400/45 shrink-0 whitespace-nowrap">Hidden</span>
        <button type="button" data-btn-lights title="Toggle Cabin Lights" aria-label="Toggle Cabin Lights" class="min-h-[30px] w-7 sm:w-8 flex items-center justify-center rounded-lg text-amber-200 bg-slate-800/85 hover:bg-slate-700/85 border border-amber-400/35 shrink-0 cursor-pointer">${ICON_BULB}</button>
        <button type="button" data-btn-settings-hud aria-label="Settings" class="min-h-[30px] px-1.5 sm:px-2 rounded-lg text-[11px] font-medium text-cyan-100 bg-slate-800/85 hover:bg-slate-700/85 border border-cyan-400/35 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer">${ICON_GEAR}<span class="hidden sm:inline">Settings</span></button>
        <button type="button" data-btn-exit-hud aria-label="Exit" class="min-h-[30px] px-1.5 sm:px-2 rounded-lg text-[11px] font-medium text-red-200 bg-slate-800/85 hover:bg-red-950/85 border border-red-400/40 whitespace-nowrap shrink-0 cursor-pointer">Exit</button>
      </div>
    </header>
    <div data-dmg-flash class="pointer-events-none fixed inset-0 z-30 opacity-0 transition-opacity duration-75" style="box-shadow: inset 0 0 90px 28px rgba(220,38,38,0.78);"></div>
    <div class="pointer-events-none fixed top-[max(2.95rem,calc(env(safe-area-inset-top)+2.5rem))] left-1/2 -translate-x-1/2 z-[25] flex flex-col items-center gap-[6px]">
      <div data-dc-warn class="hidden px-3.5 py-1 rounded-lg bg-red-950/92 border border-red-400/80 font-display text-xs font-bold text-red-100 shadow-lg animate-pulse whitespace-nowrap">Depth Bomb Coming!</div>
      <div data-msl-warn class="hidden px-3.5 py-1 rounded-lg bg-amber-950/92 border border-amber-400/85 font-display text-[11px] font-bold text-amber-100 shadow-lg whitespace-nowrap"></div>
    </div>

    <div class="flex-1"></div>

    <div data-hud-dock class="hidden items-end justify-between gap-3 transition-all duration-200">
      <div class="touch-control pointer-events-auto flex flex-col gap-1.5 min-w-[156px] sm:min-w-[192px]">
        <div data-touch-rudder class="flex flex-col gap-1 w-[156px] sm:w-[192px]">
          <div class="flex items-center justify-between text-[11px] text-slate-300 px-1">
            <span class="font-medium">Turn</span>
            <span data-rudder-val class="font-telemetry text-cyan-300">0°</span>
          </div>
          <div data-rudder-track class="touch-control relative h-12 sm:h-14 rounded-xl hud-panel flex items-center justify-between px-3 cursor-ew-resize">
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Left</span>
            <div class="w-px h-5 bg-slate-500/50 pointer-events-none"></div>
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Right</span>
            <div data-rudder-knob class="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-cyan-400/90 border border-white/60 shadow-md"></div>
          </div>
        </div>
        <div data-kbd-hints class="hidden px-2.5 py-1.5 rounded-lg hud-panel text-[11px] text-slate-200/90 whitespace-nowrap">
          A/D Turn · W/S Speed · Q/R Depth · X Stop · E/Esc Exit
        </div>
      </div>

      <button type="button" data-btn-exit-helm class="pointer-events-auto min-h-[42px] px-4 sm:px-5 rounded-xl bg-slate-800/92 hover:bg-slate-700 border border-slate-400/50 text-xs sm:text-sm font-display font-bold text-white shadow-xl cursor-pointer whitespace-nowrap">
        Exit Helm
      </button>

      <div data-touch-levers class="touch-control pointer-events-auto flex items-end gap-2 sm:gap-3">
        <div class="flex flex-col items-center gap-1 w-[62px] sm:w-[70px]">
          <span data-thr-val class="font-telemetry text-[11px] text-amber-300 whitespace-nowrap">+20%</span>
          <div data-throttle-track class="touch-control relative w-13 sm:w-14 h-24 sm:h-34 rounded-xl hud-panel flex flex-col justify-between items-center py-1.5 cursor-ns-resize">
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Fwd</span>
            <div class="w-5 h-px bg-slate-500/60 pointer-events-none"></div>
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Rev</span>
            <div data-thr-knob class="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 sm:w-11 h-5 sm:h-7 rounded-lg bg-amber-400 border border-white/70 shadow-md" style="top: 40%;"></div>
          </div>
          <button type="button" data-btn-stop class="touch-control w-full min-h-[32px] sm:min-h-[36px] rounded-lg text-[11px] font-medium text-slate-200 hud-panel hover:bg-slate-800/90 cursor-pointer">Stop</button>
        </div>
        <div class="flex flex-col items-center gap-1 w-[62px] sm:w-[70px]">
          <span data-dep-ord class="font-telemetry text-[11px] text-cyan-300 whitespace-nowrap">0m</span>
          <div data-depth-track class="touch-control relative w-13 sm:w-14 h-24 sm:h-34 rounded-xl hud-panel flex flex-col justify-between items-center py-1.5 cursor-ns-resize">
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Up</span>
            <div class="w-5 h-px bg-cyan-400/40 pointer-events-none"></div>
            <span class="text-[11px] font-medium text-slate-400 pointer-events-none">Down</span>
            <div data-dep-knob class="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 sm:w-11 h-5 sm:h-7 rounded-lg bg-cyan-400 border border-white/70 shadow-md" style="top: 8%;"></div>
          </div>
          <button type="button" data-btn-surface class="touch-control w-full min-h-[32px] sm:min-h-[36px] rounded-lg text-[11px] font-medium text-slate-200 hud-panel hover:bg-slate-800/90 cursor-pointer">Surface</button>
        </div>
      </div>
    </div>

    <div data-walk-hint class="hidden px-2.5 py-1 self-start rounded-lg hud-panel text-[11px] text-slate-200/85 whitespace-nowrap">
      WASD Walk · Drag Look · F Periscope · E Drive Submarine · P/Esc Pause
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const els = {
    bar: q('[data-hud-bar]'), dock: q('[data-hud-dock]'), barRoom: q('[data-bar-room]'), walkHint: q('[data-walk-hint]'),
    touchRudder: q('[data-touch-rudder]'), touchLevers: q('[data-touch-levers]'), kbdHints: q('[data-kbd-hints]'),
    lightsBtn: q('[data-btn-lights]'), settingsBtn: q('[data-btn-settings-hud]'), exitHudBtn: q('[data-btn-exit-hud]'), exitHelmBtn: q('[data-btn-exit-helm]'),
    hdg: q('[data-hdg]'), spd: q('[data-spd]'), dep: q('[data-dep]'),
    diffBadge: q('[data-diff-badge]'), shipsLeft: q('[data-ships-left]'), missionTime: q('[data-mission-time]'),
    hullFill: q('[data-hull-fill]'), hullVal: q('[data-hull-val]'), alertPill: q('[data-alert-pill]'),
    dmgFlash: q('[data-dmg-flash]'), dcWarn: q('[data-dc-warn]'), mslWarn: q('[data-msl-warn]'),
    rudderTrack: q('[data-rudder-track]'), rudderKnob: q('[data-rudder-knob]'), rudderVal: q('[data-rudder-val]'),
    throttleTrack: q('[data-throttle-track]'), thrKnob: q('[data-thr-knob]'), thrVal: q('[data-thr-val]'),
    depthTrack: q('[data-depth-track]'), depKnob: q('[data-dep-knob]'), depOrd: q('[data-dep-ord]'),
    stopBtn: q('[data-btn-stop]'), surfaceBtn: q('[data-btn-surface]'),
  };

  let hudVisible = true, lastDomSync = 0, station = 'walk', isTouch = false, raidBarActive = false;

  function applyStationLayout() {
    const inScope = station === 'periscope', atHelm = station === 'helm', walking = station === 'walk';
    els.bar.classList.toggle('hidden', inScope || raidBarActive);
    els.dock.classList.toggle('hidden', !atHelm || raidBarActive);
    els.dock.classList.toggle('flex', atHelm && !raidBarActive);
    els.walkHint.classList.toggle('hidden', !walking || isTouch || raidBarActive);
    els.exitHelmBtn.textContent = isTouch ? 'Exit Wheel' : 'Exit Wheel [E]';
  }
  function setControlMode(mode) {
    isTouch = mode === 'touch';
    els.touchRudder.classList.toggle('hidden', !isTouch);
    els.touchLevers.classList.toggle('hidden', !isTouch);
    els.kbdHints.classList.toggle('hidden', isTouch);
    applyStationLayout();
  }
  function setActive(active) { root.classList.toggle('hidden', !active); root.classList.toggle('flex', active); }
  function setStation(next) { station = next; applyStationLayout(); }
  function setRaidBarActive(on) { if (raidBarActive !== Boolean(on)) { raidBarActive = Boolean(on); applyStationLayout(); } }
  function setHudVisible(visible) {
    hudVisible = visible;
    els.bar.style.transform = visible ? 'translateY(0)' : 'translateY(-145%)';
    els.bar.classList.toggle('invisible', !visible);
    els.dock.style.opacity = visible ? '1' : '0';
    els.dock.classList.toggle('invisible', !visible);
    if (onHudVisibilityChange) onHudVisibilityChange(visible);
  }
  const updateRoomName = (room) => { if (room) els.barRoom.textContent = room; };
  const syncRedAlert = (red) => {
    els.lightsBtn.classList.toggle('text-red-300', red);
    els.lightsBtn.classList.toggle('border-red-400/65', red);
    els.lightsBtn.classList.toggle('text-amber-200', !red);
    els.lightsBtn.classList.toggle('border-amber-400/35', !red);
  };
  const setMissileWarning = (text) => {
    els.mslWarn.classList.toggle('hidden', !text);
    if (text) els.mslWarn.textContent = text;
  };
  const onLightsClick = () => { if (onToggleRedAlert) syncRedAlert(onToggleRedAlert()); };
  const onSettingsClick = () => { if (onOpenSettings) onOpenSettings(); };
  const onExitHudClick = () => { if (onRequestExit) onRequestExit(); };
  const onExitHelmClick = () => { if (onExitHelm) onExitHelm(); };

  els.lightsBtn.addEventListener('click', onLightsClick);
  els.settingsBtn.addEventListener('click', onSettingsClick);
  els.exitHudBtn.addEventListener('click', onExitHudClick);
  els.exitHelmBtn.addEventListener('click', onExitHelmClick);
  const unbindTouch = bindTouchControls(els, inputController, maxDepthM);

  function sync(nowMs, sub, input) {
    if (nowMs - lastDomSync < 66) return;
    lastDomSync = nowMs;
    els.hdg.textContent = `${String(Math.round(sub.getHeadingDegrees()) % 360).padStart(3, '0')}°`;
    els.spd.textContent = String(Math.round(Math.abs(sub.getSpeedKnots())));
    els.dep.textContent = `${Math.round(sub.state.depth)}m`;
    if (station !== 'helm') return;
    els.rudderKnob.style.left = `${50 + input.rudder * 38}%`;
    const rDeg = Math.round(input.rudder * 30);
    els.rudderVal.textContent = rDeg === 0 ? '0°' : rDeg > 0 ? `R ${rDeg}°` : `L ${Math.abs(rDeg)}°`;
    els.thrKnob.style.top = `${50 - input.throttle * 40}%`;
    const tInt = Math.round(input.throttle * 100);
    els.thrVal.textContent = tInt === 0 ? 'Stop' : `${tInt > 0 ? '+' : ''}${tInt}%`;
    els.depKnob.style.top = `${10 + (input.depthTarget / maxDepthM) * 80}%`;
    els.depOrd.textContent = `${Math.round(input.depthTarget)}m`;
  }
  function syncMission(snap) {
    if (!snap) return;
    els.diffBadge.textContent = snap.label;
    els.shipsLeft.textContent = `${snap.remaining}/${snap.total}`;
    els.missionTime.textContent = snap.timeText;
  }
  function syncThreat(hp, alertLevel, dcWarnActive, hitFlash) {
    const clamped = Math.max(0, Math.min(100, Math.round(hp)));
    els.hullFill.style.width = `${clamped}%`;
    els.hullFill.style.backgroundColor = clamped > 60 ? '#4ade80' : clamped >= 30 ? '#facc15' : '#f87171';
    els.hullVal.textContent = `${clamped}%`;
    els.hullVal.className = `font-bold tabular-nums ${clamped > 60 ? 'text-emerald-300' : clamped >= 30 ? 'text-amber-300' : 'text-red-300'}`;
    const pillMap = {
      hunted: ['Spotted!', 'bg-rose-500/28 text-rose-200 border-rose-400/70 animate-pulse'],
      search: ['Searching', 'bg-amber-500/22 text-amber-200 border-amber-400/55'],
      clear: ['Hidden', 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'],
    };
    const [lbl, cls] = pillMap[alertLevel] || pillMap.clear;
    els.alertPill.textContent = lbl;
    els.alertPill.className = `hidden sm:inline-block min-w-[68px] text-center px-1.5 py-0.5 rounded-md border text-[10px] sm:text-[11px] font-display font-bold leading-none shrink-0 whitespace-nowrap ${cls}`;
    els.dcWarn.classList.toggle('hidden', !dcWarnActive);
    els.dmgFlash.style.opacity = String(Math.max(0, Math.min(1, hitFlash || 0)));
  }
  function dispose() {
    unbindTouch();
    els.lightsBtn.removeEventListener('click', onLightsClick);
    els.settingsBtn.removeEventListener('click', onSettingsClick);
    els.exitHudBtn.removeEventListener('click', onExitHudClick);
    els.exitHelmBtn.removeEventListener('click', onExitHelmClick);
    root.remove();
  }
  return { sync, syncMission, syncThreat, syncRedAlert, setMissileWarning, setRaidBarActive, setActive, setStation, setControlMode, updateRoomName, toggleVisible: () => setHudVisible(!hudVisible), dispose };
}
