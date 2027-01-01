const ICON_SOUND_ON = '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
const ICON_SOUND_OFF = '<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
const ICON_ARROW = '<svg class="w-4 h-4 shrink-0 opacity-70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';
const ICON_COIN = '<svg class="w-3.5 h-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';

/**
 * Transparent Main Menu overlay matching original title layout with Play -> Difficulty
 * (Easy / Normal / Hard), Multiplayer, Crew Shop coin badge, Settings, and bottom-corner Mute.
 */
export function createMainMenu(parentEl, options) {
  const {
    initialMuted, initialCoins = 0, onPlay, onOpenMultiplayer, onOpenCrewShop,
    onOpenGunSkins, onOpenSettings, onToggleMute,
  } = options;

  let isOpen = true, activeView = 'home', viewTimer = 0;
  let currentMuted = Boolean(initialMuted);
  let currentCoins = Math.max(0, Math.floor(Number(initialCoins) || 0));

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-30 flex items-center justify-start hud-safe-inset transition-opacity duration-200';
  root.style.background =
    'linear-gradient(95deg, rgba(4, 18, 29, 0.84) 0%, rgba(4, 18, 29, 0.46) 48%, rgba(4, 18, 29, 0.08) 100%)';

  root.innerHTML = `
    <div class="w-full max-w-[360px] sm:max-w-[440px] pl-3 sm:pl-8">
      <!-- Primary Transparent Main Menu View (exact original title layout) -->
      <div data-view-home class="space-y-5">
        <div class="space-y-1">
          <h1 class="font-display text-2xl sm:text-4xl font-bold leading-tight tracking-tight text-white text-balance">
            Submarine War Simulator
          </h1>
          <p class="text-xs sm:text-sm text-cyan-100/85">Dive Deep. Rule the Ocean.</p>
        </div>
        <div class="flex flex-col gap-2.5 w-[210px] sm:w-[232px]">
          <button type="button" data-btn-play class="min-h-[48px] px-5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-base font-bold tracking-wide transition-colors cursor-pointer text-center shadow-lg">
            Play
          </button>
          <button type="button" data-btn-multiplayer class="min-h-[46px] px-5 rounded-xl hud-panel hover:bg-slate-800/90 border border-cyan-400/35 text-cyan-100 font-display text-sm font-bold tracking-wide transition-colors cursor-pointer text-center">
            Multiplayer
          </button>
          <div class="flex gap-2">
            <button type="button" data-btn-crew class="relative flex-1 min-h-[46px] px-3 rounded-xl hud-panel hover:bg-slate-800/90 text-slate-100 font-display font-bold text-sm transition-colors cursor-pointer flex items-center justify-between gap-1.5">
              <span class="relative inline-flex items-center gap-1.5">Shop<span data-shop-dot class="hidden w-2 h-2 rounded-full bg-amber-300 animate-pulse" aria-label="Shop update available"></span></span>
              <span data-menu-coins-pill class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-[#041422]/85 border border-amber-300/35 hover:border-amber-200 font-telemetry text-[11px] font-semibold text-amber-200">${ICON_COIN}<span data-menu-coins>0</span></span>
            </button>
          </div>
          <button type="button" data-btn-skins class="min-h-[44px] px-5 rounded-xl hud-panel hover:bg-slate-800/90 border border-amber-300/35 text-amber-100 font-display text-sm font-bold tracking-wide transition-colors cursor-pointer text-center">
            Gun Skins
          </button>
        </div>
      </div>

      <!-- Difficulty Selection Window (Easy / Normal / Hard) -->
      <div data-view-difficulty class="hidden hud-panel rounded-2xl p-4 space-y-3 max-w-[310px] sm:max-w-[340px]">
        <div class="flex items-center justify-between border-b border-slate-700/60 pb-2">
          <h2 class="font-display text-base font-bold text-white">Select Difficulty</h2>
          <button type="button" data-btn-diff-back class="min-h-[36px] px-3 rounded-lg bg-slate-800/85 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap">
            Back
          </button>
        </div>
        <div class="flex flex-col gap-2">
          <button type="button" data-mode="easy" data-stagger="130" class="min-h-[48px] px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 font-display text-sm font-bold tracking-wide flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap">
            <span>Easy</span>${ICON_ARROW}
          </button>
          <button type="button" data-mode="normal" data-stagger="250" class="min-h-[48px] px-4 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 font-display text-sm font-bold tracking-wide flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap">
            <span>Normal</span>${ICON_ARROW}
          </button>
          <button type="button" data-mode="hard" data-stagger="370" class="min-h-[48px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 font-display text-sm font-bold tracking-wide flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap">
            <span>Hard</span>${ICON_ARROW}
          </button>
        </div>
      </div>
    </div>

    <!-- Top-Right Corner: Tappable Coins Pill opening Fleet Shop directly -->
    <button type="button" data-btn-coins-top aria-label="Open Fleet Shop" class="fixed top-3 right-3 sm:top-5 sm:right-5 min-h-[38px] px-3 rounded-xl hud-panel hover:bg-slate-800/90 border border-amber-300/40 text-xs font-telemetry font-bold text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer">
      ${ICON_COIN}<span data-menu-coins-top>0</span>
    </button>

    <!-- Bottom-Right Corner: Compact Settings Gear Pill + Sound Toggle -->
    <div class="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 flex items-center gap-2">
      <button type="button" data-btn-settings aria-label="Settings" class="min-h-[44px] px-3 rounded-xl hud-panel hover:bg-slate-800/90 border border-cyan-400/30 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap">
        <svg class="w-4 h-4 shrink-0 text-cyan-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
        <span class="hidden sm:inline">Settings</span>
      </button>
      <button type="button" data-btn-mute-corner aria-label="Toggle mute all sounds" class="min-h-[44px] px-3.5 rounded-xl hud-panel hover:bg-slate-800/90 text-xs font-medium text-slate-100 flex items-center gap-2 transition-colors cursor-pointer">
        <span data-mute-icon class="flex items-center"></span>
        <span data-mute-text class="whitespace-nowrap">Mute</span>
      </button>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const els = {
    homeView: q('[data-view-home]'), diffView: q('[data-view-difficulty]'),
    playBtn: q('[data-btn-play]'), mpBtn: q('[data-btn-multiplayer]'),
    crewBtn: q('[data-btn-crew]'), shopDot: q('[data-shop-dot]'), skinsBtn: q('[data-btn-skins]'),
    menuCoinsEl: q('[data-menu-coins]'), menuCoinsTop: q('[data-menu-coins-top]'), topCoinsBtn: q('[data-btn-coins-top]'),
    settingsBtn: q('[data-btn-settings]'), diffBackBtn: q('[data-btn-diff-back]'),
    modeBtns: Array.from(root.querySelectorAll('[data-mode]')),
    muteCornerBtn: q('[data-btn-mute-corner]'), muteIcon: q('[data-mute-icon]'), muteText: q('[data-mute-text]'),
  };

  function syncUI() {
    const label = currentCoins.toLocaleString();
    els.menuCoinsEl.textContent = label;
    if (els.menuCoinsTop) els.menuCoinsTop.textContent = label;
    els.muteIcon.innerHTML = currentMuted ? ICON_SOUND_OFF : ICON_SOUND_ON;
    els.muteText.textContent = currentMuted ? 'Muted' : 'Sound On';
    els.muteCornerBtn.classList.toggle('text-amber-300', currentMuted);
    els.muteCornerBtn.classList.toggle('text-slate-100', !currentMuted);
  }

  const views = { home: els.homeView, difficulty: els.diffView };

  function revealView(viewName) {
    activeView = viewName;
    for (const [name, el] of Object.entries(views)) {
      const show = name === activeView;
      el.classList.remove('menu-view-exit', 'menu-view-enter');
      el.classList.toggle('hidden', !show);
      if (show) {
        void el.offsetWidth;
        el.classList.add('menu-view-enter');
        el.querySelectorAll('[data-stagger]').forEach((item) => {
          item.style.setProperty('--stagger', `${item.getAttribute('data-stagger')}ms`);
          item.classList.remove('menu-stagger-item');
          void item.offsetWidth;
          item.classList.add('menu-stagger-item');
          item.addEventListener('animationend', () => item.classList.remove('menu-stagger-item'), { once: true });
        });
      }
    }
  }

  function setView(viewName, immediate = false) {
    clearTimeout(viewTimer);
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const prevEl = views[activeView];
    if (immediate || reduced || activeView === viewName || !prevEl || prevEl.classList.contains('hidden')) {
      revealView(viewName);
      return;
    }
    prevEl.classList.remove('menu-view-enter');
    prevEl.classList.add('menu-view-exit');
    viewTimer = window.setTimeout(() => revealView(viewName), 270);
  }

  function setOpen(open) {
    clearTimeout(viewTimer);
    isOpen = open;
    if (open) setView('home', true);
    root.classList.toggle('hidden', !open);
    root.classList.toggle('flex', open);
  }
  const setHiddenForModal = (hidden) => { const show = isOpen && !hidden; root.classList.toggle('hidden', !show); root.classList.toggle('flex', show); };

  const handleModePick = (e) => {
    const mode = e.currentTarget.getAttribute('data-mode') || 'normal';
    setOpen(false);
    onPlay(mode);
  };
  const handleMute = () => { currentMuted = onToggleMute(); syncUI(); };

  const listeners = [
    [els.playBtn, () => setView('difficulty')],
    [els.mpBtn, () => { if (onOpenMultiplayer) onOpenMultiplayer(); }],
    [els.crewBtn, () => { if (onOpenCrewShop) onOpenCrewShop(); }],
    ...(els.topCoinsBtn ? [[els.topCoinsBtn, () => { if (onOpenCrewShop) onOpenCrewShop(); }]] : []),
    [els.skinsBtn, () => { if (onOpenGunSkins) onOpenGunSkins(); }],
    [els.settingsBtn, () => { if (onOpenSettings) onOpenSettings(); }],
    [els.diffBackBtn, () => setView('home')],
    ...els.modeBtns.map((b) => [b, handleModePick]),
    [els.muteCornerBtn, handleMute],
  ];
  listeners.forEach(([el, fn]) => el.addEventListener('click', fn));

  syncUI();
  setOpen(true);

  return {
    setOpen,
    setHiddenForModal,
    setShopBadge: (show) => { if (els.shopDot) els.shopDot.classList.toggle('hidden', !show); },
    isOpen: () => isOpen,
    syncCoins: (v) => { currentCoins = Math.max(0, Math.floor(Number(v) || 0)); syncUI(); },
    syncMuted: (v) => { currentMuted = Boolean(v); syncUI(); },
    dispose: () => {
      clearTimeout(viewTimer);
      listeners.forEach(([el, fn]) => el.removeEventListener('click', fn));
      root.remove();
    },
  };
}
