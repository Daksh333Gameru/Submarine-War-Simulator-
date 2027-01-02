import { buildDoubleCoinsHtml, buildResultUnlockHtml, syncResultUnlockBar } from '../ui/resultUnlockBar.ts';

const ICON_TROPHY = '<svg class="w-4 h-4 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>';

/**
 * Dark-navy glass Victory payout modal matching Main Menu aesthetics.
 * Compact 2-column landscape grid fitting 100% inside 360px tall viewports with zero scrolling.
 */
export function createVictoryModal(parentEl, options = {}) {
  const { onPlayAgain, onOpenCrewShop, onMainMenu, onOpenChange, onWatchDoubleCoins } = options;

  let isOpen = false, closeTimer = 0, lastEarned = 0, doubled = false;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-40 hidden items-center justify-center p-2 bg-[#020c15]/94 touch-control';
  root.innerHTML = `
    <div data-victory-card class="w-full max-w-[660px] hud-panel rounded-2xl p-2.5 sm:p-3 text-slate-100 shadow-2xl border border-slate-300/20 overflow-y-auto min-[500px]:overflow-hidden" style="max-height:calc(100dvh - 12px);">
      <div class="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-1.5 mb-2">
        <div class="flex items-center gap-2 min-w-0">
          <div class="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">${ICON_TROPHY}</div>
          <div class="min-w-0 flex items-baseline gap-2">
            <h2 data-vic-title class="font-display text-sm sm:text-base font-bold tracking-wide text-white leading-tight whitespace-nowrap">Victory</h2>
            <p data-vic-sub class="text-[10px] sm:text-xs text-cyan-200/80 truncate">All enemy ships sunk</p>
          </div>
        </div>
        <span data-vic-diff class="px-2 py-0.5 rounded-lg border text-[10px] font-display font-bold tracking-wide shrink-0">Normal</span>
      </div>

      <div class="grid grid-cols-1 min-[500px]:grid-cols-[1.06fr_1fr] gap-2.5 items-stretch">
        <div class="flex flex-col justify-between gap-2">
          <div class="grid grid-cols-3 gap-1.5 text-center">
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div class="text-[8.5px] uppercase tracking-wider text-slate-400">Sunk</div><div data-vic-sunk class="font-telemetry text-xs sm:text-sm font-semibold text-white">0 / 0</div></div>
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div class="text-[8.5px] uppercase tracking-wider text-slate-400">Time</div><div data-vic-time class="font-telemetry text-xs sm:text-sm font-semibold text-cyan-200">00:00</div></div>
            <div class="rounded-lg bg-[#051624]/85 border border-slate-700/55 py-1.5 px-1"><div data-vic-hp-lbl class="text-[8.5px] uppercase tracking-wider text-slate-400 leading-tight">Sub Health Left</div><div data-vic-dmg class="font-telemetry text-xs sm:text-sm font-semibold text-emerald-300">100%</div></div>
          </div>
          ${buildResultUnlockHtml('vic')}
        </div>

        <div class="flex flex-col justify-between gap-1.5">
          <div class="rounded-xl bg-[#051624]/85 border border-slate-700/60 p-2 space-y-0.5 text-[10.5px] sm:text-[11px]">
            <div class="flex items-center justify-between text-slate-300"><span data-vic-sink-label>Ships Sunk</span><span data-vic-sink-coins class="font-telemetry font-semibold text-amber-200">+0</span></div>
            <div class="flex items-center justify-between text-slate-300"><span data-vic-bonus-label>Victory Bonus</span><span data-vic-bonus-coins class="font-telemetry font-semibold text-amber-200">+0</span></div>
            <div class="flex items-center justify-between border-t border-slate-700/60 pt-1 font-semibold text-white"><span>Total Earned</span><span data-vic-total class="font-telemetry text-amber-300">+0</span></div>
            <div class="flex items-center justify-between text-[10px] text-slate-400"><span>New Balance</span><span data-vic-balance class="font-telemetry font-semibold text-slate-100">0</span></div>
          </div>
          ${buildDoubleCoinsHtml('vic')}
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" data-vic-menu class="min-h-[34px] px-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600/55 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap">Main Menu</button>
            <button type="button" data-vic-shop class="min-h-[34px] px-1.5 rounded-xl bg-[#0a263b] hover:bg-[#10344f] border border-cyan-400/35 text-[11px] font-display font-bold text-cyan-100 cursor-pointer whitespace-nowrap">Shop</button>
            <button type="button" data-vic-again class="min-h-[34px] px-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap">Play Again</button>
          </div>
        </div>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const card = q('[data-victory-card]'), diffEl = q('[data-vic-diff]'), sunkEl = q('[data-vic-sunk]');
  const timeEl = q('[data-vic-time]'), dmgEl = q('[data-vic-dmg]'), hpLblEl = q('[data-vic-hp-lbl]'), sinkLabelEl = q('[data-vic-sink-label]');
  const sinkCoinsEl = q('[data-vic-sink-coins]'), bonusCoinsEl = q('[data-vic-bonus-coins]');
  const totalEl = q('[data-vic-total]'), balanceEl = q('[data-vic-balance]');
  const dblBtn = q('[data-vic-double]'), menuBtn = q('[data-vic-menu]'), shopBtn = q('[data-vic-shop]'), againBtn = q('[data-vic-again]');

  function open(stats) {
    clearTimeout(closeTimer); isOpen = true; doubled = false;
    const tEl = q('[data-vic-title]'), sEl = q('[data-vic-sub]'), blEl = q('[data-vic-bonus-label]');
    if (tEl) tEl.textContent = stats.title || 'Victory';
    if (sEl) sEl.textContent = stats.subtitle || 'All enemy ships sunk';
    diffEl.textContent = stats.label || 'Normal';
    diffEl.className = `px-2 py-0.5 rounded-lg border text-[11px] font-display font-bold tracking-wide shrink-0 ${stats.badgeClass || 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'}`;
    sunkEl.textContent = `${stats.sunk} / ${stats.total}`;
    timeEl.textContent = stats.timeText || '00:00';
    if (hpLblEl) hpLblEl.textContent = stats.healthLabel || 'Sub Health Left';
    dmgEl.textContent = `${Math.max(0, Math.min(100, 100 - Math.round(stats.damageTaken || 0)))}%`;
    const p = stats.payout || { sunk: stats.sunk || 0, sinkRate: 0, sinkCoins: 0, bonusCoins: 0, total: 0 };
    lastEarned = Math.max(0, Math.floor(p.total || 0));
    if (blEl) blEl.textContent = p.bonusLabel || 'Victory Bonus';
    sinkLabelEl.textContent = `Ships Sunk (${p.sunk} × +${p.sinkRate})`;
    sinkCoinsEl.textContent = `+${p.sinkCoins}`;
    bonusCoinsEl.textContent = `+${p.bonusCoins}`;
    totalEl.textContent = `+${lastEarned}`;
    const bal = Math.max(0, Math.floor(stats.balance || 0));
    balanceEl.textContent = bal.toLocaleString();
    syncResultUnlockBar(root, 'vic', bal);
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
  const handleAgain = () => { close(true); if (onPlayAgain) onPlayAgain(); };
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
      syncResultUnlockBar(root, 'vic', nextBal);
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
    syncBalance: (coins) => { const b = Math.max(0, Math.floor(Number(coins) || 0)); balanceEl.textContent = b.toLocaleString(); syncResultUnlockBar(root, 'vic', b); },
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
