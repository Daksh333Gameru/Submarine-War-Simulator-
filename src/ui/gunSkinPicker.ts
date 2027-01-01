import {
  GUN_SKINS,
  buyGunSkin,
  equipGunSkin,
  getEquippedSkinId,
  getRaidsRepelled,
  isSkinOwned,
  type GunSkinDef,
} from '../weapons/gunSkins.ts';
import { getCoins } from '../game/economy.ts';

export interface GunSkinPickerOptions {
  onChange?: (coins: number, skinId: string) => void;
  onOpenChange?: (open: boolean) => void;
  onClickSound?: (kind: 'tap' | 'confirm' | 'error') => void;
}

const ICON_COIN =
  '<svg class="w-4 h-4 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';

function renderReticleSvg(skin: GunSkinDef): string {
  const c = skin.reticleColor;
  if (skin.reticleShape === 'chevron') {
    return `<svg viewBox="0 0 40 40" class="w-8 h-8 shrink-0 rounded-full bg-[#061522]/90 border border-cyan-300/35" aria-hidden="true"><path d="M12 24 L20 14 L28 24" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><line x1="20" y1="24" x2="20" y2="30" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (skin.reticleShape === 'ring-dot') {
    return `<svg viewBox="0 0 40 40" class="w-8 h-8 shrink-0 rounded-full bg-[#061522]/90 border border-red-400/40" aria-hidden="true"><circle cx="20" cy="20" r="10.5" fill="none" stroke="${c}" stroke-width="2.2" stroke-dasharray="12 4.5"/><circle cx="20" cy="20" r="2.8" fill="${c}"/></svg>`;
  }
  return `<svg viewBox="0 0 40 40" class="w-8 h-8 shrink-0 rounded-full bg-[#061522]/90 border border-slate-400/35" aria-hidden="true"><circle cx="20" cy="20" r="3.4" fill="${c}"/><circle cx="20" cy="20" r="7" fill="none" stroke="${c}" stroke-opacity="0.32" stroke-width="1.4"/></svg>`;
}

/**
 * Sleek plain-English Gun Skins modal picker buyable with saved Coins
 * (Crimson Kraken also unlocks free at 5 repelled sub raids).
 * Fully mobile-landscape scrollable with touch-action: pan-y bypass.
 */
export function createGunSkinPicker(parentEl: HTMLElement, options: GunSkinPickerOptions = {}) {
  const { onChange, onOpenChange, onClickSound } = options;
  let isOpen = false;
  let feedbackTimer = 0;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-50 hidden items-center justify-center p-2 sm:p-3 bg-[#020c15]/92 touch-control';
  root.innerHTML = `
    <div data-gs-card class="w-full max-w-[780px] flex flex-col tac-panel p-2.5 sm:p-4 text-slate-100 shadow-2xl touch-control" style="max-height:calc(100dvh - 24px);">
      <div class="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-2 mb-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <h2 class="font-display text-sm sm:text-lg font-bold uppercase tracking-[0.08em] text-white truncate">Gun Skins</h2>
          <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#041320]/90 border border-amber-300/40 shrink-0">
            ${ICON_COIN}
            <span data-gs-coins class="font-telemetry text-xs font-semibold text-amber-200 tabular-nums">0</span>
          </div>
        </div>
        <button type="button" data-gs-close class="min-h-[34px] px-3 tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer shrink-0">Close</button>
      </div>
      <div data-gs-feedback class="hidden mb-2 px-2.5 py-1 rounded-[3px] bg-amber-500/15 border border-amber-400/40 text-[11px] text-amber-200 font-medium shrink-0"></div>
      <div data-gs-scroll class="grid grid-cols-1 min-[500px]:grid-cols-2 min-[740px]:grid-cols-3 gap-2.5 flex-1 min-h-0 overflow-y-auto pr-0.5" style="touch-action:pan-y;-webkit-overflow-scrolling:touch;"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const coinsEl = q('[data-gs-coins]');
  const closeBtn = q('[data-gs-close]');
  const feedbackEl = q('[data-gs-feedback]');
  const gridEl = q('[data-gs-scroll]');

  function showFeedback(msg: string, isErr = false) {
    window.clearTimeout(feedbackTimer);
    feedbackEl.textContent = msg;
    feedbackEl.classList.toggle('hidden', !msg);
    feedbackEl.style.borderColor = isErr ? 'rgba(248,113,113,0.55)' : 'rgba(52,211,153,0.55)';
    feedbackEl.style.color = isErr ? '#fecaca' : '#a7f3d0';
    if (msg) feedbackTimer = window.setTimeout(() => feedbackEl.classList.add('hidden'), 2400);
  }

  function render() {
    const balance = getCoins();
    const activeId = getEquippedSkinId();
    const raids = getRaidsRepelled();
    coinsEl.textContent = balance.toLocaleString();

    gridEl.innerHTML = GUN_SKINS.map((skin) => {
      const owned = isSkinOwned(skin.id);
      const equipped = skin.id === activeId;
      const canAfford = balance >= skin.costCoins;
      const btnCls = equipped
        ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 cursor-default'
        : owned
          ? 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-300/65 text-cyan-100 cursor-pointer'
          : canAfford
            ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer'
            : 'bg-slate-800/80 border-slate-600/50 text-slate-400 opacity-60 cursor-not-allowed';
      const btnTxt = equipped
        ? 'Equipped'
        : owned
          ? 'Equip'
          : canAfford
            ? `Buy · ${skin.costCoins.toLocaleString()} Coins`
            : `Locked · ${skin.costCoins.toLocaleString()} Coins`;

      const milestoneHtml = skin.milestoneRaids
        ? `<div class="mt-1.5">
            <div class="flex justify-between text-[11px] font-telemetry text-slate-300 mb-0.5">
              <span>Or Repel Raids</span><span>${Math.min(raids, skin.milestoneRaids)}/${skin.milestoneRaids}</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-slate-950 border border-red-400/30 overflow-hidden">
              <div class="h-full bg-gradient-to-r from-red-500 to-orange-400" style="width:${Math.min(100, (raids / skin.milestoneRaids) * 100)}%"></div>
            </div>
          </div>`
        : '';

      return `
        <div class="flex flex-col rounded-xl bg-[#041422]/90 border ${equipped ? 'border-emerald-400/70' : 'border-slate-600/45'} p-2.5 shadow-lg">
          <div class="relative h-12 rounded-lg border border-white/15 overflow-hidden mb-2" style="background:${skin.swatchCss};">
            <div class="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/18 to-transparent"></div>
            <div class="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-black/65 font-display text-[10px] font-bold uppercase text-slate-100">${skin.reticleShape === 'ring-dot' ? 'Ring-Dot' : skin.reticleShape === 'chevron' ? 'Chevron' : 'Dot'}</div>
          </div>
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <div class="min-w-0">
              <div class="font-display text-xs sm:text-sm font-bold text-white truncate">${skin.name}</div>
              <div class="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/30 font-telemetry text-[11px] text-cyan-200 leading-tight">${skin.perkLabel}</div>
            </div>
            ${renderReticleSvg(skin)}
          </div>
          ${milestoneHtml}
          <button type="button" data-skin-btn="${skin.id}" ${!owned && !canAfford ? 'disabled aria-disabled="true"' : ''} class="mt-auto min-h-[36px] w-full px-2 rounded-lg border font-display text-xs font-bold transition-colors whitespace-nowrap ${btnCls}">${btnTxt}</button>
        </div>
      `;
    }).join('');
  }

  function handleGridClick(e: Event) {
    const btn = (e.target as HTMLElement)?.closest('[data-skin-btn]') as HTMLButtonElement | null;
    if (!btn || btn.disabled) return;
    const id = btn.getAttribute('data-skin-btn') || '';
    const def = GUN_SKINS.find((s) => s.id === id);
    if (!def) return;
    if (isSkinOwned(id)) {
      if (getEquippedSkinId() === id) return;
      if (equipGunSkin(id)) {
        onClickSound?.('confirm');
        showFeedback(`Equipped ${def.name}`);
        onChange?.(getCoins(), id);
        render();
      }
      return;
    }
    if (getCoins() < def.costCoins) {
      onClickSound?.('error');
      showFeedback('Locked — earn more Coins or complete the raid milestone!', true);
      return;
    }
    const res = buyGunSkin(id);
    if (res.ok) {
      onClickSound?.('confirm');
      showFeedback(`Unlocked & Equipped ${def.name}!`);
      onChange?.(res.coins, id);
      render();
    } else {
      onClickSound?.('error');
      showFeedback('Not enough Coins yet — sink ships or repel raids!', true);
    }
  }

  const onStopTouch = (e: TouchEvent) => { e.stopPropagation(); };
  const onBackdrop = (e: MouseEvent) => { if (e.target === root) close(); };
  const onKey = (e: KeyboardEvent) => { if (isOpen && e.code === 'Escape') { e.stopPropagation(); close(); } };

  function open() {
    isOpen = true;
    render();
    root.classList.remove('hidden');
    root.classList.add('flex');
    onOpenChange?.(true);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.add('hidden');
    root.classList.remove('flex');
    onOpenChange?.(false);
  }

  closeBtn.addEventListener('click', close);
  gridEl.addEventListener('click', handleGridClick);
  gridEl.addEventListener('touchmove', onStopTouch, { passive: true });
  root.addEventListener('click', onBackdrop);
  window.addEventListener('keydown', onKey);

  return {
    open,
    close,
    syncCoins: (c: number) => { coinsEl.textContent = Math.max(0, Math.floor(c)).toLocaleString(); if (isOpen) render(); },
    isOpen: () => isOpen,
    dispose() {
      window.clearTimeout(feedbackTimer);
      closeBtn.removeEventListener('click', close);
      gridEl.removeEventListener('click', handleGridClick);
      gridEl.removeEventListener('touchmove', onStopTouch);
      root.removeEventListener('click', onBackdrop);
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
