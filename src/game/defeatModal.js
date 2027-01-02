import { buildDoubleCoinsHtml, buildResultUnlockHtml, syncResultUnlockBar } from '../ui/resultUnlockBar.ts';

const ICON_WARN = '<svg class="w-4 h-4 shrink-0 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';

/**
 * Dark-navy glass Defeat payout modal matching Main Menu aesthetics.
 * Compact 2-column landscape grid fitting 100% inside 360px tall viewports with zero scrolling.
 */
export function createDefeatModal(parentEl, options = {}) {
  const { onTryAgain, onOpenCrewShop, onMainMenu, onOpenChange, onWatchDoubleCoins } = options;

  let isOpen = false, closeTimer = 0, lastEarned = 0, doubled = false;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-40 hidden items-center justify-center p-2 bg-[#020c15]/94 touch-control';
  root.innerHTML = `
    <div data-defeat-card class="w-full max-w-[660px] hud-panel rounded-2xl p-2.5 sm:p-3 text-slate-100 shadow-2xl border border-red-500/30 overflow-y-auto min-[500px]:overflow-hidden" style="max-height:calc(100dvh - 12px);">
      <div class="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-1.5 mb-2">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-7 h-7 rounded-lg bg-red-500/15 border border-red-400/40 flex items-center justify-center shrink-0">${ICON_WARN}</div>
          <div class="min-w-0 flex items-baseline gap-2">
            <h2 data-def-title class="font-display text-sm sm:text-base font-bold tracking-wide text-red-100 leading-tight whitespace-nowrap">Hull Breached</h2>
            <p data-def-sub class="text-[10px] sm:text-xs text-slate-300/85 truncate">Sub lost — try again</p>
          </div>
        </div>
        <span data-def-diff class="px-2 py-0.5 rounded-lg border text-[10px] font-display font-bold tracking-wide shrink-0">Normal</span>
      </div>

      <div class="grid grid-cols-1 min-[500px]:grid-cols-[1.06fr_1fr] gap-2.5 items-stretch">
        <div class="flex flex-col justify-between gap-2">
          <div class="grid grid-cols-3 gap-1.5 text-center">
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div class="text-[8.5px] uppercase tracking-wider text-slate-400">Sunk</div><div data-def-sunk class="font-telemetry text-xs sm:text-sm font-semibold text-white">0 / 0</div></div>
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div class="text-[8.5px] uppercase tracking-wider text-slate-400">Survived</div><div data-def-time class="font-telemetry text-xs sm:text-sm font-semibold text-amber-200">00:00</div></div>
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div data-def-hp-lbl class="text-[8.5px] uppercase tracking-wider text-slate-400 leading-tight">Sub Health Left</div><div data-def-dmg class="font-telemetry text-xs sm:text-sm font-semibold text-red-200">0%</div></div>
          </div>
          ${buildResultUnlockHtml('def')}
        </div>

        <div class="flex flex-col justify-between gap-1.5">
          <div class="rounded-xl bg-[#051624]/85 border border-slate-700/60 p-2 space-y-0.5 text-[10.5px] sm:text-[11px]">
            <div class="flex items-center justify-between text-slate-300"><span data-def-sink-label>Ships Sunk</span><span data-def-sink-coins class="font-telemetry font-semibold text-amber-200">+0</span></div>
            <div data-def-bonus-row class="flex items-center justify-between text-slate-300"><span data-def-bonus-label>Battle Rewards</span><span data-def-bonus-coins class="font-telemetry font-semibold text-amber-200">+0</span></div>
            <div class="flex items-center justify-between border-t border-slate-700/60 pt-1 font-semibold text-white"><span>Total Earned</span><span data-def-total class="font-telemetry text-amber-300">+0</span></div>
            <div class="flex items-center justify-between text-[10px] text-slate-400"><span>New Balance</span><span data-def-balance class="font-telemetry font-semibold text-slate-100">0</span></div>
          </div>
          ${buildDoubleCoinsHtml('def')}
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" data-def-menu class="min-h-[34px] px-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600/55 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap">Main Menu</button>
            <button type="button" data-def-shop class="min-h-[34px] px-1.5 rounded-xl bg-[#0a263b] hover:bg-[#10344f] border border-cyan-400/35 text-[11px] font-display font-bold text-cyan-100 cursor-pointer whitespace-nowrap">Shop</button>
            <button type="button" data-def-again class="min-h-[34px] px-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap">Play Again</button>
          </div>
        </div>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const card = q('[data-defeat-card]'), diffEl = q('[data-def-diff]'), sunkEl = q('[data-def-sunk]');
  const timeEl = q('[data-def-time]'), dmgEl = q('[data-def-dmg]'), hpLblEl = q('[data-def-hp-lbl]'), sinkLabelEl = q('[data-def-sink-label]');
  const sinkCoinsEl = q('[data-def-sink-coins]'), bonusRowEl = q('[data-def-bonus-row]'), bonusLabelEl = q('[data-def-bonus-label]');
  const bonusCoinsEl = q('[data-def-bonus-coins]'), totalEl = q('[data-def-total]'), balanceEl = q('[data-def-balance]');
  const dblBtn = q('[data-def-double]'), menuBtn = q('[data-def-menu]'), shopBtn = q('[data-def-shop]'), againBtn = q('[data-def-again]');

  function open(stats) {
    clearTimeout(closeTimer); isOpen = true; doubled = false;
    const titleEl = q('[data-def-title]'), subEl = q('[data-def-sub]');
    if (titleEl) titleEl.textContent = stats.title || 'Hull Breached';
    if (subEl) subEl.textContent = stats.subtitle || 'Sub lost — try again';
    diffEl.textContent = stats.label || 'Normal';
    diffEl.className = `px-2 py-0.5 rounded-lg border text-[11px] font-display font-bold tracking-wide shrink-0 ${stats.badgeClass || 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'}`;
    sunkEl.textContent = `${stats.sunk} / ${stats.total}`;
    timeEl.textContent = stats.timeText || '00:00';
    if (hpLblEl) hpLblEl.textContent = stats.healthLabel || 'Sub Health Left';
    dmgEl.textContent = `${Math.max(0, Math.min(100, 100 - Math.round(stats.damageTaken ?? 100)))}%`;
    const p = stats.payout || { sunk: stats.sunk || 0, sinkRate: 0, sinkCoins: 0, bonusLabel: 'Battle Rewards', bonusCoins: 0, total: 0 };
    lastEarned = Math.max(0, Math.floor(p.total || 0));
    sinkLabelEl.textContent = `Ships Sunk (${p.sunk} × +${p.sinkRate})`;
    sinkCoinsEl.textContent = `+${p.sinkCoins}`;
    bonusRowEl.classList.toggle('hidden', p.bonusCoins <= 0);
    if (bonusLabelEl) bonusLabelEl.textContent = p.bonusLabel || 'Battle Rewards';
    bonusCoinsEl.textContent = `+${p.bonusCoins}`;
    totalEl.textContent = `+${lastEarned}`;
    const bal = Math.max(0, Math.floor(stats.balance || 0));
    balanceEl.textContent = bal.toLocaleString();
    syncResultUnlockBar(root, 'def', bal);
    const showDbl = Boolean(onWatchDoubleCoins && lastEarned > 0);
    dblBtn.classList.toggle('hidden', !showDbl);
    dblBtn.classList.toggle('block', showDbl);
    dblBtn.disabled = false;
    dblBtn.textContent = `🎬 2× Coins (+${lastEarned.toLocaleString()})`;

    root.classList.remove('hidden', 'settings-backdrop-out'); root.classList.add('flex', 'settings-backdrop-in');
    card.classList.remove('settings-card-out'); void card.offsetWidth; card.classList.add('settings-card-in');
    if (onOpenChange) onOpenChange(true);
  }

  function close(immediate = false) {
    if (!isOpen) return;
    clearTimeout(closeTimer); isOpen = false;
    if (onOpenChange) onOpenChange(false);
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (immediate || reduced) { root.classList.add('hidden'); root.classList.remove('flex', 'settings-backdrop-in', 'settings-backdrop-out'); return; }
    root.classList.remove('settings-backdrop-in'); root.classList.add('settings-backdrop-out');
    card.classList.remove('settings-card-in'); card.classList.add('settings-card-out');
    closeTimer = window.setTimeout(() => { if (!isOpen) { root.classList.add('hidden'); root.classList.remove('settings-backdrop-out'); card.classList.remove('settings-card-out'); } }, 220);
  }

  const onKeyDown = (e) => { if (!isOpen || (e.code !== 'Escape' && e.code !== 'KeyP')) return; e.preventDefault(); e.stopImmediatePropagation(); };
  const onStopPointer = (e) => e.stopPropagation();
  const handleAgain = () => { close(true); if (onTryAgain) onTryAgain(); };
  const handleShop = () => { if (onOpenCrewShop) onOpenCrewShop(); };
  const handleMenu = () => { close(true); if (onMainMenu) onMainMenu(); };
  const handleDouble = async () => {
    if (doubled || !onWatchDoubleCoins || lastEarned <= 0) return;
    dblBtn.disabled = true;
    const nextBal = await onWatchDoubleCoins(lastEarned);
    if (typeof nextBal === 'number') {
      doubled = true;
      totalEl.textContent = `+${(lastEarned * 2).toLocaleString()}`;
      balanceEl.textContent = nextBal.toLocaleString();
      syncResultUnlockBar(root, 'def', nextBal);
      dblBtn.textContent = '2× Coins Claimed!';
    } else dblBtn.disabled = false;
  };

  root.addEventListener('pointerdown', onStopPointer);
  dblBtn.addEventListener('click', handleDouble);
  againBtn.addEventListener('click', handleAgain);
  shopBtn.addEventListener('click', handleShop);
  menuBtn.addEventListener('click', handleMenu);
  window.addEventListener('keydown', onKeyDown, true);

  return {
    open, close, isOpen: () => isOpen,
    syncBalance: (coins) => { const b = Math.max(0, Math.floor(Number(coins) || 0)); balanceEl.textContent = b.toLocaleString(); syncResultUnlockBar(root, 'def', b); },
    dispose() {
      clearTimeout(closeTimer);
      root.removeEventListener('pointerdown', onStopPointer);
      dblBtn.removeEventListener('click', handleDouble);
      againBtn.removeEventListener('click', handleAgain);
      shopBtn.removeEventListener('click', handleShop);
      menuBtn.removeEventListener('click', handleMenu);
      window.removeEventListener('keydown', onKeyDown, true);
      root.remove();
    },
  };
}
