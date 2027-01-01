import { addCoins, buyCrew, equipCrew, getCoins, getEquippedId, isUnlocked, type CrewRole } from '../game/economy.ts';
import { SUPPLY_DROP_COINS, type SubDef, type UpgradeId } from '../shop/shopData.ts';
import {
  activateSubTrial, buyCrewTraining, buySub, buyUpgrade, canClaimSupplyDrop,
  equipSub, getActiveSub, markSupplyDropClaimed,
} from '../shop/shopState.ts';
import { claimContract, getClaimableContractCount, swapContract } from '../shop/contracts.ts';
import { showRewardedAd } from '../ads/adBridge.ts';
import { renderContractsTab, renderCrewTab, renderSubmarinesTab, renderUpgradesTab } from './fleetShopTabs.ts';

export type FleetShopTab = 'subs' | 'upgrades' | 'crew' | 'contracts';
export interface FleetShopOptions {
  onChange?: (coins: number) => void;
  onSubChange?: (sub: SubDef) => void;
  onOpenChange?: (open: boolean) => void;
  onClickSound?: (kind: 'tap' | 'confirm' | 'error') => void;
}

const ICON_COIN = '<svg class="w-4 h-4 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';
const TABS: ReadonlyArray<{ id: FleetShopTab; label: string }> = [
  { id: 'subs', label: 'Submarines' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'crew', label: 'Crew' },
  { id: 'contracts', label: 'Contracts' },
];

/**
 * Unified mobile-scrollable 4-tab FLEET SHOP modal.
 * Auto-opens CONTRACTS when a reward is claimable, else UPGRADES.
 * Zero CSS backdrop-filter over active WebGL canvas.
 */
export function createFleetShopModal(parentEl: HTMLElement, options: FleetShopOptions = {}) {
  const { onChange, onSubChange, onOpenChange, onClickSound } = options;
  let isOpen = false, activeTab: FleetShopTab = 'upgrades', activeRole: CrewRole = 'helmsman';
  let feedbackTimer = 0, busyAd = false;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-[55] hidden items-center justify-center p-2 sm:p-3 bg-[#020c15]/94 touch-control';
  root.innerHTML = `
    <div data-fs-card class="relative w-full max-w-[780px] flex flex-col tac-panel p-2.5 sm:p-4 text-slate-100 shadow-2xl touch-control" style="max-height:calc(100dvh - 18px);">
      <div class="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-2 mb-2 shrink-0">
        <div class="flex items-center gap-2 min-w-0">
          <h2 class="font-display text-sm sm:text-lg font-bold uppercase tracking-[0.1em] text-white truncate">Fleet Shop</h2>
          <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#041320] border border-amber-300/45 shrink-0">
            ${ICON_COIN}
            <span data-fs-coins class="font-telemetry text-xs font-bold text-amber-200 tabular-nums">0</span>
          </div>
        </div>
        <button type="button" data-fs-close aria-label="Close shop" class="min-h-[34px] min-w-[36px] px-2.5 tac-btn text-sm font-display font-bold text-slate-100 cursor-pointer shrink-0">×</button>
      </div>
      <div class="flex items-center gap-1.5 mb-2 shrink-0" role="tablist" aria-label="Shop Sections">
        ${TABS.map((t) => `<button type="button" role="tab" data-fs-tab="${t.id}" class="flex-1 min-h-[34px] px-1.5 rounded border text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap relative">${t.label}<span data-fs-badge="${t.id}" class="hidden ml-1 w-2 h-2 rounded-full bg-amber-300 align-middle"></span></button>`).join('')}
      </div>
      <div data-fs-fb class="hidden pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-lg border text-[11px] font-medium shadow-xl whitespace-nowrap"></div>
      <div data-fs-body data-scrollable="true" class="flex-1 min-h-0 overflow-y-auto pr-1 pb-6" style="touch-action:pan-y;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:rgba(56,189,248,0.35) rgba(4,20,34,0.6);"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const card = q('[data-fs-card]'), coinsEl = q('[data-fs-coins]'), closeBtn = q('[data-fs-close]');
  const fbEl = q('[data-fs-fb]'), bodyEl = q('[data-fs-body]');
  const tabBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-fs-tab]'));
  const contractDot = q('[data-fs-badge="contracts"]');
  let cdTimer = 0;

  function syncCdTimer() {
    window.clearInterval(cdTimer); cdTimer = 0;
    if (isOpen && activeTab === 'contracts') {
      cdTimer = window.setInterval(() => {
        if (!isOpen || activeTab !== 'contracts') { window.clearInterval(cdTimer); cdTimer = 0; return; }
        const st = bodyEl.scrollTop; bodyEl.innerHTML = renderContractsTab(); bodyEl.scrollTop = st;
      }, 1000);
    }
  }

  function toast(msg: string, isErr = false) {
    window.clearTimeout(feedbackTimer);
    fbEl.textContent = msg; fbEl.classList.toggle('hidden', !msg);
    fbEl.style.borderColor = isErr ? 'rgba(248,113,113,0.7)' : 'rgba(52,211,153,0.7)';
    fbEl.style.background = isErr ? 'rgba(69,10,10,0.94)' : 'rgba(4,47,38,0.94)';
    fbEl.style.color = isErr ? '#fecaca' : '#a7f3d0';
    if (msg) feedbackTimer = window.setTimeout(() => fbEl.classList.add('hidden'), 2400);
  }

  function render(resetScroll = false) {
    const bal = getCoins(), claimable = getClaimableContractCount();
    coinsEl.textContent = bal.toLocaleString();
    contractDot.classList.toggle('hidden', claimable <= 0);
    contractDot.classList.toggle('inline-block', claimable > 0);
    for (const b of tabBtns) {
      const sel = b.getAttribute('data-fs-tab') === activeTab;
      b.setAttribute('aria-selected', String(sel));
      b.className = sel
        ? 'flex-1 min-h-[34px] px-1.5 rounded border text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap bg-cyan-400/20 border-cyan-300/70 text-cyan-100'
        : 'flex-1 min-h-[34px] px-1.5 rounded border text-[10px] sm:text-xs font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap bg-[#061826] border-slate-700/60 text-slate-300 hover:text-white';
    }
    const prevScroll = resetScroll ? 0 : bodyEl.scrollTop;
    if (activeTab === 'subs') bodyEl.innerHTML = renderSubmarinesTab(bal);
    else if (activeTab === 'upgrades') bodyEl.innerHTML = renderUpgradesTab(bal);
    else if (activeTab === 'crew') bodyEl.innerHTML = renderCrewTab(bal, activeRole);
    else bodyEl.innerHTML = renderContractsTab();
    bodyEl.scrollTop = prevScroll;
    syncCdTimer();
  }

  async function onBodyClick(e: Event) {
    if (busyAd) return;
    const t = e.target as HTMLElement | null;
    if (!t) return;

    const subBtn = t.closest<HTMLButtonElement>('[data-sub-act]');
    if (subBtn && !subBtn.disabled) {
      const id = subBtn.getAttribute('data-sub-act') || '';
      const ok = equipSub(id) || buySub(id).ok;
      if (ok) { onClickSound?.('confirm'); const s = getActiveSub(); toast(`${s.name} equipped!`); onSubChange?.(s); onChange?.(getCoins()); render(); }
      else { onClickSound?.('error'); toast('Need more Coins for this sub!', true); }
      return;
    }
    const trialBtn = t.closest<HTMLButtonElement>('[data-sub-trial]');
    if (trialBtn) {
      const id = trialBtn.getAttribute('data-sub-trial') || '';
      busyAd = true; const ok = await showRewardedAd('sub_trial'); busyAd = false;
      if (ok && activateSubTrial(id)) { onClickSound?.('confirm'); const s = getActiveSub(); toast(`Trial active: ${s.name} for 1 match!`); onSubChange?.(s); render(); }
      else if (!ok) toast('Ad did not finish — trial not unlocked.', true);
      return;
    }
    const upgBtn = t.closest<HTMLButtonElement>('[data-upg-act]');
    if (upgBtn && !upgBtn.disabled) {
      const id = upgBtn.getAttribute('data-upg-act') as UpgradeId;
      const res = buyUpgrade(id);
      if (res.ok) { onClickSound?.('confirm'); toast(`Upgraded to Lv ${res.level}!`); onChange?.(res.coins); render(); }
      else { onClickSound?.('error'); toast('Not enough Coins yet!', true); }
      return;
    }
    const roleBtn = t.closest<HTMLButtonElement>('[data-crew-role]');
    if (roleBtn) { activeRole = (roleBtn.getAttribute('data-crew-role') as CrewRole) || 'helmsman'; onClickSound?.('tap'); render(true); return; }
    const trnBtn = t.closest<HTMLButtonElement>('[data-crew-train]');
    if (trnBtn && !trnBtn.disabled) {
      const r = trnBtn.getAttribute('data-crew-train') as CrewRole;
      const res = buyCrewTraining(r);
      if (res.ok) { onClickSound?.('confirm'); toast(`Trained to Lv ${res.level}!`); onChange?.(res.coins); render(); }
      else { onClickSound?.('error'); toast('Not enough Coins yet!', true); }
      return;
    }
    const crewBtn = t.closest<HTMLButtonElement>('[data-crew-action]');
    if (crewBtn && !crewBtn.disabled) {
      const id = crewBtn.getAttribute('data-crew-action') || '';
      if (id === getEquippedId(activeRole)) return;
      if (isUnlocked(id)) { if (equipCrew(id)) { onClickSound?.('confirm'); onChange?.(getCoins()); render(); } return; }
      const res = buyCrew(id);
      if (res.ok) { equipCrew(id); onClickSound?.('confirm'); toast('Crew member hired!'); onChange?.(res.coins); render(); }
      else { onClickSound?.('error'); toast('Not enough Coins for this hire!', true); }
      return;
    }
    const claimBtn = t.closest<HTMLButtonElement>('[data-ct-claim]');
    if (claimBtn) {
      const idx = Number(claimBtn.getAttribute('data-ct-claim'));
      const res = claimContract(idx);
      if (res.ok) { onClickSound?.('confirm'); toast(`Claimed +${res.reward} Coins!`); onChange?.(res.coins); render(); }
      return;
    }
    const swapBtn = t.closest<HTMLButtonElement>('[data-ct-swap]');
    if (swapBtn) {
      const idx = Number(swapBtn.getAttribute('data-ct-swap'));
      busyAd = true; const ok = await showRewardedAd('swap_mission'); busyAd = false;
      if (ok && swapContract(idx)) { onClickSound?.('confirm'); toast('Contract swapped!'); render(); }
      else if (!ok) toast('Ad did not finish — mission unchanged.', true);
      return;
    }
    const dropBtn = t.closest<HTMLButtonElement>('[data-supply-drop]');
    if (dropBtn && !dropBtn.disabled && canClaimSupplyDrop()) {
      busyAd = true; const ok = await showRewardedAd('supply_drop'); busyAd = false;
      if (ok && canClaimSupplyDrop()) { markSupplyDropClaimed(); const bal = addCoins(SUPPLY_DROP_COINS); onClickSound?.('confirm'); toast(`+${SUPPLY_DROP_COINS} Coins delivered!`); onChange?.(bal); render(); }
      else if (!ok) toast('Ad did not finish — no reward granted.', true);
    }
  }

  function open(forcedTab?: FleetShopTab) {
    activeTab = forcedTab || (getClaimableContractCount() > 0 ? 'contracts' : 'upgrades');
    isOpen = true; fbEl.classList.add('hidden'); render(true);
    root.classList.remove('hidden', 'settings-backdrop-out'); root.classList.add('flex', 'settings-backdrop-in');
    card.classList.remove('settings-card-out'); void card.offsetWidth; card.classList.add('settings-card-in');
    onOpenChange?.(true);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; window.clearTimeout(feedbackTimer); window.clearInterval(cdTimer); cdTimer = 0;
    root.classList.add('hidden'); root.classList.remove('flex', 'settings-backdrop-in', 'settings-backdrop-out');
    onOpenChange?.(false);
  }

  const onStop = (e: Event) => e.stopPropagation();
  const onStopTouch = (e: TouchEvent) => e.stopPropagation();
  const onBackdrop = (e: MouseEvent) => { if (e.target === root) close(); };
  const onKey = (e: KeyboardEvent) => { if (isOpen && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const tabListeners = tabBtns.map((b) => {
    const fn = () => { activeTab = (b.getAttribute('data-fs-tab') as FleetShopTab) || 'upgrades'; onClickSound?.('tap'); render(true); };
    b.addEventListener('click', fn); return [b, fn] as const;
  });
  root.addEventListener('pointerdown', onStop); root.addEventListener('click', onBackdrop);
  closeBtn.addEventListener('click', close); bodyEl.addEventListener('click', onBodyClick);
  bodyEl.addEventListener('touchmove', onStopTouch, { passive: true });
  window.addEventListener('keydown', onKey, true);

  return {
    open, close, refresh: () => { if (isOpen) render(); }, isOpen: () => isOpen,
    dispose() {
      window.clearTimeout(feedbackTimer); window.clearInterval(cdTimer); cdTimer = 0;
      root.removeEventListener('pointerdown', onStop); root.removeEventListener('click', onBackdrop);
      closeBtn.removeEventListener('click', close); bodyEl.removeEventListener('click', onBodyClick);
      bodyEl.removeEventListener('touchmove', onStopTouch);
      tabListeners.forEach(([b, fn]) => b.removeEventListener('click', fn));
      window.removeEventListener('keydown', onKey, true); root.remove();
    },
  };
}
