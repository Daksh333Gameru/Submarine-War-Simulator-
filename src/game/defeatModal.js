const ICON_WARN = '<svg class="w-5 h-5 shrink-0 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';

/**
 * Dark-navy glass Defeat payout modal matching Main Menu aesthetics.
 * Displays match stats, coin breakdown, new balance, and Try Again / Crew Shop / Main Menu.
 */
export function createDefeatModal(parentEl, options = {}) {
  const { onTryAgain, onOpenCrewShop, onMainMenu, onOpenChange } = options;
  // Optional Full Launch rewarded-ad slot (no button rendered in Basic Launch):
  // onRewardedDoubleCoins?: () => void

  let isOpen = false;
  let closeTimer = 0;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-40 hidden items-center justify-center p-3 bg-[#020c15]/90 backdrop-blur-[6px] touch-control';
  root.innerHTML = `
    <div data-defeat-card class="w-full max-w-[420px] hud-panel rounded-2xl p-4 sm:p-5 text-slate-100 shadow-2xl border border-red-500/30">
      <div class="flex items-center justify-between gap-3 border-b border-slate-700/60 pb-3 mb-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-red-500/15 border border-red-400/40 flex items-center justify-center shrink-0">${ICON_WARN}</div>
          <div class="min-w-0">
            <h2 data-def-title class="font-display text-lg sm:text-xl font-bold tracking-wide text-red-100 leading-tight">Hull Breached</h2>
            <p data-def-sub class="text-[11px] sm:text-xs text-slate-300/85">Sub lost — try again</p>
          </div>
        </div>
        <span data-def-diff class="px-2.5 py-0.5 rounded-lg border text-xs font-display font-bold tracking-wide shrink-0">Normal</span>
      </div>

      <div class="grid grid-cols-3 gap-2 mb-3 text-center">
        <div class="rounded-xl bg-[#051624]/85 border border-slate-700/55 py-2 px-1.5">
          <div class="text-[10px] uppercase tracking-wider text-slate-400">Sunk</div>
          <div data-def-sunk class="font-telemetry text-sm font-semibold text-white">0 / 0</div>
        </div>
        <div class="rounded-xl bg-[#051624]/85 border border-slate-700/55 py-2 px-1.5">
          <div class="text-[10px] uppercase tracking-wider text-slate-400">Survived</div>
          <div data-def-time class="font-telemetry text-sm font-semibold text-amber-200">00:00</div>
        </div>
        <div class="rounded-xl bg-[#051624]/85 border border-slate-700/55 py-2 px-1.5">
          <div class="text-[10px] uppercase tracking-wider text-slate-400">Damage</div>
          <div data-def-dmg class="font-telemetry text-sm font-semibold text-red-200">100%</div>
        </div>
      </div>

      <div class="rounded-xl bg-[#051624]/85 border border-slate-700/60 p-3 mb-4 space-y-1.5 text-xs sm:text-sm">
        <div class="flex items-center justify-between text-slate-300">
          <span data-def-sink-label>Ships Sunk</span>
          <span data-def-sink-coins class="font-telemetry font-semibold text-amber-200">+0</span>
        </div>
        <div data-def-bonus-row class="flex items-center justify-between text-slate-300">
          <span>Participation Bonus</span>
          <span data-def-bonus-coins class="font-telemetry font-semibold text-amber-200">+0</span>
        </div>
        <div class="flex items-center justify-between border-t border-slate-700/60 pt-1.5 font-semibold text-white">
          <span>Total Earned</span>
          <span data-def-total class="font-telemetry text-amber-300">+0</span>
        </div>
        <div class="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
          <span>New Balance</span>
          <span data-def-balance class="font-telemetry font-semibold text-slate-100">0</span>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <button type="button" data-def-menu class="min-h-[42px] px-2 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600/55 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap">Main Menu</button>
        <button type="button" data-def-shop class="min-h-[42px] px-2 rounded-xl bg-[#0a263b] hover:bg-[#10344f] border border-cyan-400/35 text-xs font-display font-bold text-cyan-100 cursor-pointer whitespace-nowrap">Crew Shop</button>
        <button type="button" data-def-again class="min-h-[42px] px-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-bold tracking-wide cursor-pointer whitespace-nowrap">Play Again</button>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const card = q('[data-defeat-card]');
  const diffEl = q('[data-def-diff]');
  const sunkEl = q('[data-def-sunk]');
  const timeEl = q('[data-def-time]');
  const dmgEl = q('[data-def-dmg]');
  const sinkLabelEl = q('[data-def-sink-label]');
  const sinkCoinsEl = q('[data-def-sink-coins]');
  const bonusRowEl = q('[data-def-bonus-row]');
  const bonusCoinsEl = q('[data-def-bonus-coins]');
  const totalEl = q('[data-def-total]');
  const balanceEl = q('[data-def-balance]');
  const menuBtn = q('[data-def-menu]');
  const shopBtn = q('[data-def-shop]');
  const againBtn = q('[data-def-again]');

  function open(stats) {
    clearTimeout(closeTimer);
    isOpen = true;
    const titleEl = q('[data-def-title]'), subEl = q('[data-def-sub]');
    if (titleEl) titleEl.textContent = stats.title || 'Hull Breached';
    if (subEl) subEl.textContent = stats.subtitle || 'Sub lost — try again';
    diffEl.textContent = stats.label || 'Normal';
    diffEl.className = `px-2.5 py-0.5 rounded-lg border text-xs font-display font-bold tracking-wide shrink-0 ${stats.badgeClass || 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'}`;
    sunkEl.textContent = `${stats.sunk} / ${stats.total}`;
    timeEl.textContent = stats.timeText || '00:00';
    dmgEl.textContent = `${Math.max(0, Math.min(100, Math.round(stats.damageTaken ?? 100)))}%`;
    const p = stats.payout || { sunk: stats.sunk || 0, sinkRate: 0, sinkCoins: 0, bonusCoins: 0, total: 0 };
    sinkLabelEl.textContent = `Ships Sunk (${p.sunk} × +${p.sinkRate})`;
    sinkCoinsEl.textContent = `+${p.sinkCoins}`;
    bonusRowEl.classList.toggle('hidden', p.bonusCoins <= 0);
    bonusCoinsEl.textContent = `+${p.bonusCoins}`;
    totalEl.textContent = `+${p.total}`;
    balanceEl.textContent = String(Math.max(0, Math.floor(stats.balance || 0)));

    root.classList.remove('hidden', 'settings-backdrop-out');
    root.classList.add('flex', 'settings-backdrop-in');
    card.classList.remove('settings-card-out');
    void card.offsetWidth;
    card.classList.add('settings-card-in');
    if (onOpenChange) onOpenChange(true);
  }

  function close(immediate = false) {
    if (!isOpen) return;
    clearTimeout(closeTimer);
    isOpen = false;
    if (onOpenChange) onOpenChange(false);
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (immediate || reduced) {
      root.classList.add('hidden');
      root.classList.remove('flex', 'settings-backdrop-in', 'settings-backdrop-out');
      return;
    }
    root.classList.remove('settings-backdrop-in');
    root.classList.add('settings-backdrop-out');
    card.classList.remove('settings-card-in');
    card.classList.add('settings-card-out');
    closeTimer = window.setTimeout(() => {
      if (!isOpen) {
        root.classList.add('hidden');
        root.classList.remove('flex', 'settings-backdrop-out');
        card.classList.remove('settings-card-out');
      }
    }, 220);
  }

  const onKeyDown = (e) => {
    if (!isOpen || (e.code !== 'Escape' && e.code !== 'KeyP')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onStopPointer = (e) => e.stopPropagation();
  const handleAgain = () => { close(true); if (onTryAgain) onTryAgain(); };
  const handleShop = () => { if (onOpenCrewShop) onOpenCrewShop(); };
  const handleMenu = () => { close(true); if (onMainMenu) onMainMenu(); };

  root.addEventListener('pointerdown', onStopPointer);
  againBtn.addEventListener('click', handleAgain);
  shopBtn.addEventListener('click', handleShop);
  menuBtn.addEventListener('click', handleMenu);
  window.addEventListener('keydown', onKeyDown, true);

  return {
    open,
    close,
    syncBalance: (coins) => { balanceEl.textContent = String(Math.max(0, Math.floor(Number(coins) || 0))); },
    isOpen: () => isOpen,
    dispose() {
      clearTimeout(closeTimer);
      root.removeEventListener('pointerdown', onStopPointer);
      againBtn.removeEventListener('click', handleAgain);
      shopBtn.removeEventListener('click', handleShop);
      menuBtn.removeEventListener('click', handleMenu);
      window.removeEventListener('keydown', onKeyDown, true);
      root.remove();
    },
  };
}
