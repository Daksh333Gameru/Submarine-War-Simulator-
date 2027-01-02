import { getNextUnlockTarget } from '../shop/shopState.ts';

/**
 * Shared HTML + updater for the Victory / Defeat Result Card next-unlock progress bar
 * and Gold/Amber 🎬 2× Coins rewarded-ad button (NEVER green!).
 */
export function buildResultUnlockHtml(prefix: string): string {
  return `
    <div data-${prefix}-unlock-wrap class="p-1.5 rounded-xl bg-[#061828] border border-cyan-400/25 space-y-1">
      <div class="flex items-center justify-between gap-2 text-[10px] font-medium">
        <span data-${prefix}-unlock-text class="text-cyan-100 leading-tight truncate"></span>
        <span data-${prefix}-unlock-pct class="font-telemetry text-amber-200 font-bold shrink-0">0%</span>
      </div>
      <div class="h-1.5 w-full rounded-full bg-slate-950 border border-slate-700/60 overflow-hidden">
        <div data-${prefix}-unlock-bar class="h-full bg-gradient-to-r from-cyan-400 to-amber-300 transition-[width] duration-700 ease-out" style="width:0%"></div>
      </div>
    </div>
  `;
}

export function buildDoubleCoinsHtml(prefix: string): string {
  return `<button type="button" data-${prefix}-double class="hidden w-full min-h-[30px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-200 text-slate-950 font-display text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap transition-colors">🎬 2× Coins (+0)</button>`;
}

export function syncResultUnlockBar(root: HTMLElement, prefix: string, balance: number): void {
  const wrap = root.querySelector(`[data-${prefix}-unlock-wrap]`) as HTMLElement | null;
  const txt = root.querySelector(`[data-${prefix}-unlock-text]`) as HTMLElement | null;
  const pctEl = root.querySelector(`[data-${prefix}-unlock-pct]`) as HTMLElement | null;
  const bar = root.querySelector(`[data-${prefix}-unlock-bar]`) as HTMLElement | null;
  if (!wrap || !txt || !pctEl || !bar) return;
  const target = getNextUnlockTarget(balance);
  if (!target) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  txt.textContent = target.remaining <= 0
    ? `Ready to unlock ${target.name}!`
    : `Only ${target.remaining.toLocaleString()} Coins left to unlock ${target.name}!`;
  pctEl.textContent = `${target.pct}%`;
  bar.style.width = '0%';
  requestAnimationFrame(() => { bar.style.width = `${target.pct}%`; });
}
