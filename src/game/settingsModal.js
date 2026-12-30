const ICON_CHEVRON = '<svg class="w-4 h-4 shrink-0 opacity-75 transition-transform duration-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
const ICON_CHECK = '<svg class="w-3.5 h-3.5 shrink-0 text-cyan-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
const ICON_CLOSE = '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
const ICON_WARN = '<svg class="w-5 h-5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';

const GFX_LABELS = { low: 'Low', high: 'High', ultra: 'Ultra' };
const CTRL_LABELS = { auto: 'Auto', pc: 'PC (KB & Mouse)', mobile: 'Mobile (Touch)' };
const OPT_KEYS = ['graphics:low', 'graphics:high', 'graphics:ultra', 'controls:auto', 'controls:pc', 'controls:mobile'];

/**
 * Centered Settings & In-Game Pause modal with Graphics (Low / High / Ultra + Ultra warning),
 * Controls (Auto / PC / Mobile), Mouse Sensitivity, Sound, and Tutorial selectors.
 */
export function createSettingsModal(parentEl, options) {
  const {
    initialQuality, initialControlPref = 'auto', initialMouseSens = 1.0, initialMuted,
    onSetQuality, onSetControlPref, onSetMouseSens, onToggleMute, onReturnToMenu, onReplayTutorial, onOpenChange,
  } = options;

  let isOpen = false, inGameContext = false, warnOpen = false, openMenuKey = null, closeTimer = 0;
  let currentQuality = initialQuality, currentControl = initialControlPref, currentSens = Number(initialMouseSens) || 1.0;
  let currentMuted = Boolean(initialMuted);

  const optHtml = (group, val, label, cls = 'text-slate-100') =>
    `<button type="button" role="option" data-select-opt="${group}:${val}" class="w-full min-h-[32px] px-2.5 rounded-[3px] text-left text-[11px] font-medium flex items-center justify-between gap-2 hover:bg-slate-800/90 ${cls} cursor-pointer whitespace-nowrap"><span>${label}</span><span data-check="${group}:${val}" class="hidden">${ICON_CHECK}</span></button>`;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-40 hidden flex-col p-3 bg-[#020c15]/84 backdrop-blur-[6px] overflow-y-auto overscroll-contain';
  root.setAttribute('data-scrollable', 'true');
  root.style.webkitOverflowScrolling = 'touch';
  root.style.touchAction = 'pan-y';
  root.innerHTML = `
    <div data-settings-card data-scrollable="true" style="width: min(440px, 88vw); max-height: calc(100dvh - 24px); -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; margin: auto;" class="settings-card shrink-0 overflow-y-auto tac-panel p-3 sm:p-3.5 text-slate-100 shadow-2xl">
      <div data-settings-main>
        <div class="flex items-center justify-between border-b border-slate-700/60 pb-1.5 mb-1.5">
          <h2 data-settings-title class="font-display text-sm font-bold uppercase tracking-[0.09em] text-white">Settings</h2>
          <button type="button" data-settings-close aria-label="Close settings" class="w-7 h-7 rounded-[3px] tac-btn text-slate-200 flex items-center justify-center cursor-pointer">${ICON_CLOSE}</button>
        </div>
        <div class="divide-y divide-slate-700/45 text-xs">
          <div class="py-1">
            <div class="flex items-center justify-between gap-3">
              <span class="text-slate-200 font-medium uppercase tracking-wider text-[11px] whitespace-nowrap">Graphics</span>
              <div class="relative w-[138px] sm:w-[154px]">
                <button type="button" data-select-trigger="graphics" aria-haspopup="listbox" aria-expanded="false" class="w-full min-h-[30px] px-2.5 rounded-[3px] bg-[#061826]/90 hover:bg-[#0c263b] border border-[rgba(140,200,230,0.28)] text-slate-100 font-telemetry text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap"><span data-gfx-label>Low</span>${ICON_CHEVRON}</button>
                <div data-select-menu="graphics" role="listbox" class="hidden absolute right-0 top-[calc(100%+4px)] z-30 w-full rounded-[4px] bg-[#061826] border border-cyan-300/40 shadow-2xl p-1 space-y-0.5">
                  ${optHtml('graphics', 'low', 'Low')}${optHtml('graphics', 'high', 'High')}${optHtml('graphics', 'ultra', 'Ultra', 'text-amber-200')}
                </div>
              </div>
            </div>
            <p data-aa-note class="hidden text-[10px] text-amber-200/85 mt-1 leading-tight">Reload to apply antialiasing change.</p>
          </div>
          <div class="flex items-center justify-between gap-3 py-1">
            <span class="text-slate-200 font-medium uppercase tracking-wider text-[11px] whitespace-nowrap">Controls</span>
            <div class="relative w-[138px] sm:w-[154px]">
              <button type="button" data-select-trigger="controls" aria-haspopup="listbox" aria-expanded="false" class="w-full min-h-[30px] px-2.5 rounded-[3px] bg-[#061826]/90 hover:bg-[#0c263b] border border-[rgba(140,200,230,0.28)] text-slate-100 font-telemetry text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap"><span data-ctrl-label>Auto</span>${ICON_CHEVRON}</button>
              <div data-select-menu="controls" role="listbox" class="hidden absolute right-0 top-[calc(100%+4px)] z-30 w-full rounded-[4px] bg-[#061826] border border-cyan-300/40 shadow-2xl p-1 space-y-0.5">
                ${optHtml('controls', 'auto', 'Auto')}${optHtml('controls', 'pc', 'PC (KB & Mouse)')}${optHtml('controls', 'mobile', 'Mobile (Touch)')}
              </div>
            </div>
          </div>
          <div class="flex items-center justify-between gap-3 py-1">
            <span class="text-slate-200 font-medium uppercase tracking-wider text-[11px] whitespace-nowrap">Mouse Sens</span>
            <div class="flex items-center gap-2 w-[138px] sm:w-[154px]">
              <input type="range" data-sens-slider min="0.3" max="2.5" step="0.05" value="${currentSens.toFixed(2)}" aria-label="Mouse Sensitivity" style="touch-action: pan-x;" class="w-full accent-cyan-400 cursor-pointer" />
              <span data-sens-val class="font-telemetry text-[10px] text-cyan-200 w-9 text-right shrink-0">${currentSens.toFixed(2)}×</span>
            </div>
          </div>
          <div class="flex items-center justify-between gap-3 py-1">
            <span class="text-slate-200 font-medium uppercase tracking-wider text-[11px] whitespace-nowrap">All Sounds</span>
            <button type="button" data-set-mute class="w-[138px] sm:w-[154px] min-h-[30px] px-2.5 rounded-[3px] bg-[#061826]/90 hover:bg-[#0c263b] border border-[rgba(140,200,230,0.28)] font-telemetry text-[11px] font-semibold text-slate-100 cursor-pointer whitespace-nowrap">Sound On</button>
          </div>
          <div class="flex items-center justify-between gap-3 py-1">
            <span class="text-slate-200 font-medium uppercase tracking-wider text-[11px] whitespace-nowrap">Tutorial</span>
            <button type="button" data-btn-replay-tut class="w-[138px] sm:w-[154px] min-h-[30px] px-2.5 rounded-[3px] bg-[#061826]/90 hover:bg-[#0c263b] border border-[rgba(140,200,230,0.28)] font-telemetry text-[11px] font-semibold text-slate-100 cursor-pointer whitespace-nowrap">Replay</button>
          </div>
        </div>
        <div class="sticky bottom-0 flex items-center justify-end gap-2 border-t border-slate-700/60 bg-[#061826]/95 pt-2 mt-1.5">
          <button type="button" data-btn-main-menu class="hidden min-h-[32px] px-3 rounded-[3px] tac-btn text-[11px] font-display font-bold text-red-200 cursor-pointer whitespace-nowrap">Exit Match</button>
          <button type="button" data-btn-resume class="min-h-[32px] px-4 rounded-[3px] bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-[11px] font-bold uppercase tracking-[0.08em] cursor-pointer whitespace-nowrap">Done</button>
        </div>
      </div>
      <div data-ultra-warn class="hidden">
        <div class="flex items-center gap-2.5 border-b border-amber-400/30 pb-2 mb-2.5">
          <div class="w-8 h-8 rounded-[3px] bg-amber-500/18 border border-amber-400/40 flex items-center justify-center shrink-0">${ICON_WARN}</div>
          <h3 class="font-display text-sm font-bold uppercase tracking-wider text-amber-200">Ultra Warning</h3>
        </div>
        <div class="space-y-1.5 text-xs text-slate-200 leading-relaxed mb-3">
          <p class="font-semibold text-amber-200">PC / Dedicated GPU Only — Enables real-time AO, HDR Bloom &amp; 4K shadows.</p>
          <p class="text-amber-200/90">Will lag heavily or crash mobile phones.</p>
        </div>
        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" data-ultra-cancel class="min-h-[36px] px-3.5 rounded-[3px] tac-btn text-[11px] font-display font-bold text-slate-200 cursor-pointer whitespace-nowrap">Go Back</button>
          <button type="button" data-ultra-confirm class="min-h-[36px] px-4 rounded-[3px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap">Proceed</button>
        </div>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel), qa = (sel) => Array.from(root.querySelectorAll(sel));
  const els = {
    card: q('[data-settings-card]'), mainView: q('[data-settings-main]'), warnView: q('[data-ultra-warn]'),
    title: q('[data-settings-title]'), closeBtn: q('[data-settings-close]'), resumeBtn: q('[data-btn-resume]'),
    mainMenuBtn: q('[data-btn-main-menu]'), muteBtn: q('[data-set-mute]'), replayTutBtn: q('[data-btn-replay-tut]'),
    gfxLabel: q('[data-gfx-label]'), ctrlLabel: q('[data-ctrl-label]'), sensSlider: q('[data-sens-slider]'), sensVal: q('[data-sens-val]'),
    ultraCancel: q('[data-ultra-cancel]'), ultraConfirm: q('[data-ultra-confirm]'),
    triggers: qa('[data-select-trigger]'), menus: qa('[data-select-menu]'), opts: qa('[data-select-opt]'),
  };

  function closeDropdowns() {
    openMenuKey = null;
    els.menus.forEach((m) => { m.classList.add('hidden'); m.classList.remove('settings-pop-in'); });
    els.triggers.forEach((t) => {
      t.setAttribute('aria-expanded', 'false');
      const svg = t.querySelector('svg');
      if (svg) svg.style.transform = 'rotate(0deg)';
    });
  }

  function showUltraWarning(show) {
    warnOpen = Boolean(show);
    closeDropdowns();
    els.mainView.classList.toggle('hidden', warnOpen);
    els.warnView.classList.toggle('hidden', !warnOpen);
    const view = warnOpen ? els.warnView : els.mainView;
    view.classList.remove('settings-pop-in'); void view.offsetWidth; view.classList.add('settings-pop-in');
  }

  function toggleDropdown(key) {
    const opening = openMenuKey !== key;
    closeDropdowns();
    if (!opening) return;
    openMenuKey = key;
    const menuEl = q(`[data-select-menu="${key}"]`), trigEl = q(`[data-select-trigger="${key}"]`);
    if (menuEl && trigEl) {
      menuEl.classList.remove('hidden'); void menuEl.offsetWidth; menuEl.classList.add('settings-pop-in');
      trigEl.setAttribute('aria-expanded', 'true');
      const svg = trigEl.querySelector('svg');
      if (svg) svg.style.transform = 'rotate(180deg)';
    }
  }

  function syncUI() {
    els.title.textContent = inGameContext ? 'Paused' : 'Settings';
    els.gfxLabel.textContent = GFX_LABELS[currentQuality] || 'High';
    els.gfxLabel.classList.toggle('text-amber-300', currentQuality === 'ultra');
    els.ctrlLabel.textContent = CTRL_LABELS[currentControl] || 'Auto';
    els.muteBtn.textContent = currentMuted ? 'Muted' : 'Sound On';
    els.muteBtn.classList.toggle('text-amber-300', currentMuted);
    els.muteBtn.classList.toggle('text-slate-100', !currentMuted);
    els.mainMenuBtn.classList.toggle('hidden', !inGameContext);
    els.resumeBtn.textContent = inGameContext ? 'Resume' : 'Done';
    for (const key of OPT_KEYS) {
      const checkEl = q(`[data-check="${key}"]`), optEl = q(`[data-select-opt="${key}"]`);
      const active = key === `graphics:${currentQuality}` || key === `controls:${currentControl}`;
      if (checkEl) checkEl.classList.toggle('hidden', !active);
      if (optEl) optEl.classList.toggle('bg-cyan-500/18', active);
    }
  }

  function open(fromInGame = true) {
    clearTimeout(closeTimer);
    inGameContext = Boolean(fromInGame);
    isOpen = true; warnOpen = false;
    els.mainView.classList.remove('hidden', 'settings-pop-in');
    els.warnView.classList.add('hidden');
    closeDropdowns(); syncUI();
    root.classList.remove('hidden', 'settings-backdrop-out');
    root.classList.add('flex', 'settings-backdrop-in');
    els.card.classList.remove('settings-card-out'); void els.card.offsetWidth; els.card.classList.add('settings-card-in');
    if (onOpenChange) onOpenChange(true);
  }

  function close(immediate = false) {
    if (!isOpen) return;
    clearTimeout(closeTimer);
    closeDropdowns(); warnOpen = false; isOpen = false;
    if (onOpenChange) onOpenChange(false);
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (immediate || reduced) {
      root.classList.add('hidden');
      root.classList.remove('flex', 'settings-backdrop-in', 'settings-backdrop-out');
      return;
    }
    root.classList.remove('settings-backdrop-in'); root.classList.add('settings-backdrop-out');
    els.card.classList.remove('settings-card-in'); els.card.classList.add('settings-card-out');
    closeTimer = window.setTimeout(() => {
      if (!isOpen) { root.classList.add('hidden'); root.classList.remove('flex', 'settings-backdrop-out'); els.card.classList.remove('settings-card-out'); }
    }, 220);
  }

  const onBackdropPointerDown = (e) => {
    e.stopPropagation();
    if (e.target === root) { if (warnOpen) showUltraWarning(false); else close(); }
    else if (openMenuKey && !e.target.closest('[data-select-menu]') && !e.target.closest('[data-select-trigger]')) closeDropdowns();
  };
  const onOptionClick = (e) => {
    const [group, val] = (e.currentTarget.getAttribute('data-select-opt') || '').split(':');
    if (group === 'graphics') {
      if (val === 'ultra') { if (currentQuality !== 'ultra') showUltraWarning(true); else closeDropdowns(); return; }
      if (val === 'low' || val === 'high') currentQuality = onSetQuality(val);
    }
    if (group === 'controls' && onSetControlPref) currentControl = onSetControlPref(val);
    closeDropdowns(); syncUI();
  };
  const onKeyDown = (e) => {
    if (!isOpen || (e.code !== 'Escape' && !(e.code === 'KeyP' && inGameContext))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape' && warnOpen) showUltraWarning(false);
    else if (e.code === 'Escape' && openMenuKey) closeDropdowns();
    else close();
  };

  const onCloseClick = () => close(), onMainMenuClick = () => { close(true); if (onReturnToMenu) onReturnToMenu(); };
  const onMuteClick = () => { currentMuted = onToggleMute(); syncUI(); };
  const onReplayClick = () => { close(true); if (onReplayTutorial) onReplayTutorial(); }, onUltraCancelClick = () => showUltraWarning(false);
  const onUltraConfirmClick = () => { currentQuality = onSetQuality('ultra'); syncUI(); showUltraWarning(false); };
  const onTriggerClick = (e) => toggleDropdown(e.currentTarget.getAttribute('data-select-trigger'));
  const onSensInput = (e) => { const v = parseFloat(e.currentTarget.value); currentSens = onSetMouseSens ? onSetMouseSens(v) : v; els.sensVal.textContent = `${currentSens.toFixed(2)}×`; };
  const clickPairs = [[els.closeBtn, onCloseClick], [els.resumeBtn, onCloseClick], [els.mainMenuBtn, onMainMenuClick], [els.muteBtn, onMuteClick], [els.replayTutBtn, onReplayClick], [els.ultraCancel, onUltraCancelClick], [els.ultraConfirm, onUltraConfirmClick]];
  root.addEventListener('pointerdown', onBackdropPointerDown);
  clickPairs.forEach(([el, fn]) => el.addEventListener('click', fn));
  els.triggers.forEach((t) => t.addEventListener('click', onTriggerClick));
  els.opts.forEach((o) => o.addEventListener('click', onOptionClick));
  if (els.sensSlider) els.sensSlider.addEventListener('input', onSensInput);
  window.addEventListener('keydown', onKeyDown, true);
  syncUI();
  return {
    open, close, isOpen: () => isOpen,
    syncQuality: (v) => { currentQuality = v; syncUI(); }, syncControlPref: (v) => { currentControl = v; syncUI(); },
    syncMouseSens: (v) => { currentSens = Number(v) || 1.0; syncUI(); },
    syncMuted: (v) => { currentMuted = Boolean(v); syncUI(); },
    dispose: () => {
      clearTimeout(closeTimer); root.removeEventListener('pointerdown', onBackdropPointerDown);
      clickPairs.forEach(([el, fn]) => el.removeEventListener('click', fn));
      els.triggers.forEach((t) => t.removeEventListener('click', onTriggerClick));
      els.opts.forEach((o) => o.removeEventListener('click', onOptionClick));
      if (els.sensSlider) els.sensSlider.removeEventListener('input', onSensInput);
      window.removeEventListener('keydown', onKeyDown, true); root.remove();
    },
  };
}
