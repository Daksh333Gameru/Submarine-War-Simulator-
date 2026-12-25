import {
  buyCrew,
  equipCrew,
  getCoins,
  getEquippedId,
  isUnlocked,
  type CrewRole,
} from '../game/economy.ts';
import { getRosterForRole, renderCrewCardHtml } from './crewShopCards.ts';

export interface CrewShopOptions {
  onChange?: (coins: number) => void;
  onOpenChange?: (open: boolean) => void;
  // Optional Full Launch rewarded-ad slot (no button rendered in Basic Launch)
  // onRewardedDoubleCoins?: () => void;
}

const ICON_COIN =
  '<svg class="w-4 h-4 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';

const TABS: { role: CrewRole; label: string }[] = [
  { role: 'helmsman', label: 'Helm' },
  { role: 'sonar', label: 'Sonar' },
  { role: 'torpedo', label: 'Torpedo' },
];

export function createCrewShop(parentEl: HTMLElement, options: CrewShopOptions = {}) {
  const { onChange, onOpenChange } = options;

  let isOpen = false;
  let activeRole: CrewRole = 'helmsman';
  let feedbackText = '';
  let feedbackTimer = 0;

  const root = document.createElement('div');
  root.className =
    'fixed inset-0 z-50 hidden items-center justify-center p-2 sm:p-3 bg-[#020c15]/92 backdrop-blur-[6px] touch-control';
  root.innerHTML = `
    <div data-shop-card class="w-full max-w-[700px] max-h-[92dvh] overflow-hidden flex flex-col tac-panel p-2.5 sm:p-4 text-slate-100 shadow-2xl">
      <div class="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-1.5 sm:pb-2 mb-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <h2 class="font-display text-sm sm:text-lg font-bold uppercase tracking-[0.08em] text-white truncate">Crew Shop</h2>
          <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-[#041320]/90 border border-amber-300/40 shrink-0">
            ${ICON_COIN}
            <span data-shop-coins class="font-telemetry text-xs font-semibold text-amber-200">0</span>
          </div>
        </div>
        <button type="button" data-shop-close class="min-h-[32px] sm:min-h-[34px] px-3 tac-btn text-[11px] font-display font-bold text-slate-100 cursor-pointer shrink-0">
          Close
        </button>
      </div>
      <div class="flex items-center gap-1.5 mb-2 shrink-0" role="tablist" aria-label="Crew Roles">
        ${TABS.map(
          (t) =>
            `<button type="button" role="tab" data-shop-tab="${t.role}" class="flex-1 min-h-[32px] sm:min-h-[36px] px-2 rounded-[3px] border text-[11px] sm:text-xs font-display font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer">${t.label}</button>`,
        ).join('')}
      </div>
      <div data-shop-feedback class="hidden mb-1.5 px-2.5 py-1 rounded-[3px] bg-amber-500/12 border border-amber-400/35 text-[10px] sm:text-[11px] text-amber-200 font-medium shrink-0"></div>
      <div data-shop-grid class="grid grid-cols-1 min-[500px]:grid-cols-3 gap-2 min-h-0 flex-1 overflow-y-auto items-stretch"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const card = q<HTMLElement>('[data-shop-card]');
  const coinsEl = q<HTMLElement>('[data-shop-coins]');
  const closeBtn = q<HTMLButtonElement>('[data-shop-close]');
  const feedbackEl = q<HTMLElement>('[data-shop-feedback]');
  const gridEl = q<HTMLElement>('[data-shop-grid]');
  const tabBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-shop-tab]'));

  function showFeedback(msg: string) {
    window.clearTimeout(feedbackTimer);
    feedbackText = msg;
    feedbackEl.textContent = msg;
    feedbackEl.classList.toggle('hidden', !msg);
    if (msg) {
      feedbackTimer = window.setTimeout(() => {
        feedbackText = '';
        feedbackEl.classList.add('hidden');
      }, 2200);
    }
  }

  function render() {
    const balance = getCoins();
    const equippedId = getEquippedId(activeRole);
    coinsEl.textContent = String(balance);

    for (const btn of tabBtns) {
      const selected = btn.getAttribute('data-shop-tab') === activeRole;
      btn.setAttribute('aria-selected', String(selected));
      btn.className = selected
        ? 'flex-1 min-h-[32px] sm:min-h-[36px] px-2 rounded-[3px] border text-[11px] sm:text-xs font-display font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer bg-cyan-400/20 border-cyan-300/65 text-cyan-100'
        : 'flex-1 min-h-[32px] sm:min-h-[36px] px-2 rounded-[3px] border text-[11px] sm:text-xs font-display font-bold uppercase tracking-[0.08em] transition-colors cursor-pointer bg-[#061826]/80 border-[rgba(140,200,230,0.2)] text-slate-300 hover:bg-[#0c263b] hover:text-white';
    }

    gridEl.innerHTML = getRosterForRole(activeRole)
      .map((profile) => renderCrewCardHtml(profile, isUnlocked(profile.id), profile.id === equippedId, balance))
      .join('');
  }

  function handleAction(id: string) {
    if (id === getEquippedId(activeRole)) return;
    if (isUnlocked(id)) {
      if (equipCrew(id)) {
        showFeedback('');
        render();
        onChange?.(getCoins());
      }
      return;
    }
    const res = buyCrew(id);
    if (res.ok) {
      equipCrew(id);
      showFeedback('');
      render();
      onChange?.(res.coins);
    } else if (res.reason === 'insufficient') {
      const target = getRosterForRole(activeRole).find((p) => p.id === id);
      const need = target ? Math.max(1, target.costCoins - res.coins) : 0;
      showFeedback(`Need ${need} more coins`);
    }
  }

  function open(initialRole?: CrewRole) {
    if (initialRole) activeRole = initialRole;
    isOpen = true;
    feedbackText = '';
    feedbackEl.classList.add('hidden');
    render();
    root.classList.remove('hidden', 'settings-backdrop-out');
    root.classList.add('flex', 'settings-backdrop-in');
    card.classList.remove('settings-card-out');
    void card.offsetWidth;
    card.classList.add('settings-card-in');
    onOpenChange?.(true);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    window.clearTimeout(feedbackTimer);
    if (feedbackText) {
      feedbackText = '';
      feedbackEl.classList.add('hidden');
    }
    root.classList.add('hidden');
    root.classList.remove('flex', 'settings-backdrop-in', 'settings-backdrop-out');
    onOpenChange?.(false);
  }

  const onStopPointer = (e: Event) => e.stopPropagation();
  const onGridClick = (e: Event) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-crew-action]');
    const id = btn?.getAttribute('data-crew-action');
    if (id && !btn?.disabled) handleAction(id);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isOpen) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') close();
    }
  };
  const onBackdropClick = (e: MouseEvent) => { if (e.target === root) close(); };

  root.addEventListener('pointerdown', onStopPointer);
  root.addEventListener('click', onBackdropClick);
  closeBtn.addEventListener('click', close);
  gridEl.addEventListener('click', onGridClick);
  const tabListeners = tabBtns.map((btn) => {
    const fn = () => {
      const role = btn.getAttribute('data-shop-tab') as CrewRole;
      if (role && role !== activeRole) {
        activeRole = role;
        showFeedback('');
        render();
      }
    };
    btn.addEventListener('click', fn);
    return [btn, fn] as const;
  });
  window.addEventListener('keydown', onKeyDown, true);

  return {
    open,
    close,
    refresh: () => { if (isOpen) render(); },
    isOpen: () => isOpen,
    dispose() {
      window.clearTimeout(feedbackTimer);
      root.removeEventListener('pointerdown', onStopPointer);
      root.removeEventListener('click', onBackdropClick);
      closeBtn.removeEventListener('click', close);
      gridEl.removeEventListener('click', onGridClick);
      tabListeners.forEach(([b, fn]) => b.removeEventListener('click', fn));
      window.removeEventListener('keydown', onKeyDown, true);
      root.remove();
    },
  };
}
