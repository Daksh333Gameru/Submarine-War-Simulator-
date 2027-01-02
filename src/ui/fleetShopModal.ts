import { addCoins, buyCrew, equipCrew, getCoins, getEquippedId, isUnlocked, type CrewRole } from '../game/economy.ts';
import { SUPPLY_DROP_COINS, UPGRADES, type SubDef, type SubId, type UpgradeId } from '../shop/shopData.ts';
import { activateSubTrial, buyCrewTraining, buySub, buyUpgrade, canClaimSupplyDrop, equipSub, getActiveSub, getActiveSubId, markSupplyDropClaimed } from '../shop/shopState.ts';
import { buyPaint, equipPaint, getEquippedPaintId, isPaintOwned, type HullPaintId } from '../shop/hullPaints.ts';
import { claimContract, getClaimableContractCount, swapContract } from '../shop/contracts.ts';
import { showRewardedAd } from '../ads/adBridge.ts';
import { renderContractsTab, renderCrewTab } from './fleetShopTabs.ts';
import { renderSubBottomStrip, renderSubRightCard, renderUpgradeBottomStrip, renderUpgradeRightCard } from './subShowcaseStrip.ts';

export type FleetShopTab = 'subs' | 'upgrades' | 'crew' | 'contracts';
export interface FleetShopShowcaseHooks {
  enter: () => void; exit: () => void;
  previewHull: (subId: string, paintId: string) => void;
  previewUpgrade: (upgId: UpgradeId | null) => void;
  celebrateUpgrade: (upgId: UpgradeId, newLevel: number) => void;
  setDiveView: (on: boolean) => void; isDiveView: () => boolean; setWide: () => void;
  onPointerDown: (e: PointerEvent) => void; onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void; onWheel: (e: WheelEvent) => void;
}
export interface FleetShopOptions {
  onChange?: (coins: number) => void; onSubChange?: (sub: SubDef) => void;
  onOpenChange?: (open: boolean) => void; onOpenGunSkins?: () => void;
  onClickSound?: (kind: 'tap' | 'confirm' | 'error') => void;
  showcase?: FleetShopShowcaseHooks;
}

const ICON_COIN = '<svg class="w-3.5 h-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';
const TABS: ReadonlyArray<{ id: FleetShopTab; label: string }> = [
  { id: 'subs', label: 'Submarines' }, { id: 'upgrades', label: 'Upgrades' },
  { id: 'crew', label: 'Crew' }, { id: 'contracts', label: 'Contracts' },
];

/** Live-ocean unobstructed 3D Submarine Showcase Fleet Shop (zero CSS backdrop-filter, single WebGLRenderer). */
export function createFleetShopModal(parentEl: HTMLElement, options: FleetShopOptions = {}) {
  const { onChange, onSubChange, onOpenChange, onOpenGunSkins, onClickSound, showcase } = options;
  let isOpen = false, activeTab: FleetShopTab = 'upgrades', activeRole: CrewRole = 'helmsman';
  let selSubId = getActiveSubId(), selPaintId = getEquippedPaintId(), selUpgId: UpgradeId = 'sub_armor';
  let feedbackTimer = 0, cdTimer = 0, busyAd = false;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-[55] hidden flex-col justify-between pointer-events-none select-none touch-control';
  root.innerHTML = `
    <div data-fs-drag class="absolute inset-0 pointer-events-auto cursor-grab active:cursor-grabbing" style="touch-action:none;"></div>
    <header class="relative z-20 shrink-0 flex items-center justify-between gap-1.5 px-2 pt-2 pb-1 sm:px-4 sm:pt-3 pointer-events-none">
      <div class="flex items-center gap-1 bg-[#041322]/88 border border-cyan-300/35 rounded-xl p-1 pointer-events-auto overflow-x-auto max-w-[66vw]" role="tablist" aria-label="Shop Sections">
        ${TABS.map((t) => `<button type="button" role="tab" data-fs-tab="${t.id}" class="min-h-[30px] px-2 sm:px-3 rounded-lg border text-[9px] sm:text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap">${t.label}<span data-fs-badge="${t.id}" class="hidden ml-1 w-1.5 h-1.5 rounded-full bg-amber-300 align-middle"></span></button>`).join('')}
      </div>
      <div class="flex items-center gap-1.5 pointer-events-auto shrink-0">
        <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#041322]/92 border border-amber-300/60 shadow-lg">${ICON_COIN}<span data-fs-coins class="font-telemetry text-[11px] sm:text-xs font-bold text-amber-200 tabular-nums">0</span></div>
        <button type="button" data-fs-skins class="min-h-[32px] px-2.5 rounded-lg bg-[#061c30]/92 hover:bg-[#0b2f4d] border border-amber-300/45 text-[10px] sm:text-[11px] font-display font-bold text-amber-100 cursor-pointer whitespace-nowrap shadow-lg">Gun Skins</button>
        <button type="button" data-fs-close aria-label="Close shop" class="min-h-[32px] min-w-[34px] rounded-lg bg-[#041322]/92 hover:bg-[#0b2842] border border-cyan-300/40 text-sm font-display font-bold text-slate-100 cursor-pointer shadow-lg">×</button>
      </div>
    </header>
    <div data-fs-fb class="hidden pointer-events-none fixed left-1/2 top-[max(3.3rem,calc(env(safe-area-inset-top)+2.9rem))] -translate-x-1/2 z-[60] px-3 py-1 rounded-lg border text-[11px] font-medium shadow-xl whitespace-nowrap"></div>

    <div data-fs-stage class="relative z-10 flex-1 flex items-center justify-end px-2 sm:px-4 py-1 pointer-events-none min-h-0 overflow-hidden">
      <aside data-fs-side data-scrollable="true" class="w-[186px] sm:w-[228px] max-h-full overflow-y-auto rounded-xl bg-[#041322]/86 border border-cyan-200/20 p-2 sm:p-2.5 shadow-2xl pointer-events-auto" style="touch-action:pan-y;-webkit-overflow-scrolling:touch;"></aside>
    </div>
    <div data-fs-bottom class="relative z-20 shrink-0 px-2 pb-2 pt-0.5 sm:px-4 sm:pb-3 pointer-events-none flex flex-col items-center gap-1">
      <div data-fs-hint class="px-2.5 py-0.5 rounded-full bg-[#030e18]/84 border border-cyan-400/20 font-telemetry text-[9px] sm:text-[10px] text-cyan-100/85 whitespace-nowrap">Drag ocean to orbit 360° · Pinch/scroll to zoom</div>
      <div data-fs-strip class="w-full flex justify-center pointer-events-auto"></div>
    </div>

    <div data-fs-panel-wrap class="hidden relative z-20 flex-1 min-h-0 items-center justify-center p-2 sm:p-3 pointer-events-none">
      <div data-fs-body data-scrollable="true" class="w-full max-w-[740px] max-h-full overflow-y-auto rounded-2xl bg-[#03101e]/92 border border-cyan-300/30 p-2.5 sm:p-4 pb-6 shadow-2xl pointer-events-auto" style="touch-action:pan-y;-webkit-overflow-scrolling:touch;"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const dragEl = q('[data-fs-drag]'), coinsEl = q('[data-fs-coins]'), closeBtn = q('[data-fs-close]'), skinsBtn = q('[data-fs-skins]');
  const fbEl = q('[data-fs-fb]'), sideEl = q('[data-fs-side]'), stripEl = q('[data-fs-strip]'), stageEl = q('[data-fs-stage]');
  const bottomEl = q('[data-fs-bottom]'), panelWrap = q('[data-fs-panel-wrap]'), bodyEl = q('[data-fs-body]');
  const tabBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-fs-tab]'));
  const contractDot = q('[data-fs-badge="contracts"]');
  const isShowcaseTab = () => activeTab === 'subs' || activeTab === 'upgrades';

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
    fbEl.style.borderColor = isErr ? 'rgba(248,113,113,0.75)' : 'rgba(52,211,153,0.75)';
    fbEl.style.background = isErr ? 'rgba(69,10,10,0.94)' : 'rgba(4,47,38,0.94)';
    fbEl.style.color = isErr ? '#fecaca' : '#a7f3d0';
    if (msg) feedbackTimer = window.setTimeout(() => fbEl.classList.add('hidden'), 2400);
  }
  function syncShowcaseVisuals() {
    if (!showcase) return;
    if (activeTab === 'subs') { showcase.setWide(); showcase.previewUpgrade(null); showcase.previewHull(selSubId, selPaintId); }
    else if (activeTab === 'upgrades') { showcase.previewHull(getActiveSubId(), getEquippedPaintId()); showcase.previewUpgrade(selUpgId); }
    else { showcase.setWide(); showcase.previewUpgrade(null); showcase.previewHull(getActiveSubId(), getEquippedPaintId()); }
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
        ? 'min-h-[30px] px-2 sm:px-3 rounded-lg border text-[9px] sm:text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap bg-cyan-400/25 border-cyan-300/75 text-cyan-50'
        : 'min-h-[30px] px-2 sm:px-3 rounded-lg border text-[9px] sm:text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap bg-transparent border-transparent text-slate-300 hover:text-white';
    }
    const show3d = isShowcaseTab(), diveOn = Boolean(showcase?.isDiveView());
    stageEl.classList.toggle('hidden', !show3d); stageEl.classList.toggle('flex', show3d);
    bottomEl.classList.toggle('hidden', !show3d); bottomEl.classList.toggle('flex', show3d);
    panelWrap.classList.toggle('hidden', show3d); panelWrap.classList.toggle('flex', !show3d);
    if (activeTab === 'subs') { sideEl.innerHTML = renderSubRightCard(selSubId, selPaintId, bal, diveOn); stripEl.innerHTML = renderSubBottomStrip(selSubId, selPaintId); }
    else if (activeTab === 'upgrades') { sideEl.innerHTML = renderUpgradeRightCard(selUpgId, bal, diveOn); stripEl.innerHTML = renderUpgradeBottomStrip(selUpgId); }
    else {
      const prev = resetScroll ? 0 : bodyEl.scrollTop;
      bodyEl.innerHTML = activeTab === 'crew' ? renderCrewTab(bal, activeRole) : renderContractsTab();
      bodyEl.scrollTop = prev;
    }
    syncCdTimer();
  }

  async function onActionClick(e: Event) {
    if (busyAd) return;
    const t = e.target as HTMLElement | null; if (!t) return;
    if (t.closest('[data-fs-dive]')) { showcase?.setDiveView(!showcase.isDiveView()); onClickSound?.('tap'); render(); return; }
    const subTile = t.closest<HTMLElement>('[data-sub-tile]');
    if (subTile) { selSubId = (subTile.getAttribute('data-sub-tile') as SubId) || selSubId; showcase?.previewHull(selSubId, selPaintId); onClickSound?.('tap'); render(); return; }
    const paintTile = t.closest<HTMLElement>('[data-paint-tile]');
    if (paintTile) { selPaintId = (paintTile.getAttribute('data-paint-tile') as HullPaintId) || selPaintId; showcase?.previewHull(selSubId, selPaintId); onClickSound?.('tap'); render(); return; }
    const upgTile = t.closest<HTMLElement>('[data-upg-tile]');
    if (upgTile) { selUpgId = (upgTile.getAttribute('data-upg-tile') as UpgradeId) || selUpgId; showcase?.previewUpgrade(selUpgId); onClickSound?.('tap'); render(); return; }
    const paintAct = t.closest<HTMLButtonElement>('[data-paint-act]');
    if (paintAct && !paintAct.disabled) {
      const pid = paintAct.getAttribute('data-paint-act') || '';
      const ok = isPaintOwned(pid) ? equipPaint(pid) : buyPaint(pid).ok;
      if (ok) { onClickSound?.('confirm'); toast('Hull paint applied!'); showcase?.previewHull(selSubId, pid); onChange?.(getCoins()); render(); }
      else { onClickSound?.('error'); toast('Need more Coins for this paint!', true); }
      return;
    }
    const subBtn = t.closest<HTMLButtonElement>('[data-sub-act]');
    if (subBtn && !subBtn.disabled) {
      const id = subBtn.getAttribute('data-sub-act') || '', ok = equipSub(id) || buySub(id).ok;
      if (ok) { onClickSound?.('confirm'); const s = getActiveSub(); toast(`${s.name} equipped!`); showcase?.previewHull(s.id, selPaintId); onSubChange?.(s); onChange?.(getCoins()); render(); }
      else { onClickSound?.('error'); toast('Need more Coins for this sub!', true); }
      return;
    }
    const trialBtn = t.closest<HTMLButtonElement>('[data-sub-trial]');
    if (trialBtn) {
      const id = trialBtn.getAttribute('data-sub-trial') || '';
      busyAd = true; const ok = await showRewardedAd('sub_trial'); busyAd = false;
      if (ok && activateSubTrial(id)) { onClickSound?.('confirm'); const s = getActiveSub(); toast(`Trial active: ${s.name} for 1 match!`); showcase?.previewHull(s.id, selPaintId); onSubChange?.(s); render(); }
      else if (!ok) toast('Ad did not finish — trial not unlocked.', true);
      return;
    }
    const upgBtn = t.closest<HTMLButtonElement>('[data-upg-act]');
    if (upgBtn && !upgBtn.disabled) {
      const id = upgBtn.getAttribute('data-upg-act') as UpgradeId, res = buyUpgrade(id);
      if (res.ok) { onClickSound?.('confirm'); showcase?.celebrateUpgrade(id, res.level); if (!showcase) toast(`Upgraded to Lv ${res.level}!`); onChange?.(res.coins); render(); }
      else { onClickSound?.('error'); toast('Not enough Coins yet!', true); }
      return;
    }
    const roleBtn = t.closest<HTMLButtonElement>('[data-crew-role]');
    if (roleBtn) { activeRole = (roleBtn.getAttribute('data-crew-role') as CrewRole) || 'helmsman'; onClickSound?.('tap'); render(true); return; }
    const trnBtn = t.closest<HTMLButtonElement>('[data-crew-train]');
    if (trnBtn && !trnBtn.disabled) {
      const r = trnBtn.getAttribute('data-crew-train') as CrewRole, res = buyCrewTraining(r);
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
    if (claimBtn) { const res = claimContract(Number(claimBtn.getAttribute('data-ct-claim'))); if (res.ok) { onClickSound?.('confirm'); toast(`Claimed +${res.reward} Coins!`); onChange?.(res.coins); render(); } return; }
    const swapBtn = t.closest<HTMLButtonElement>('[data-ct-swap]');
    if (swapBtn) { busyAd = true; const ok = await showRewardedAd('swap_mission'); busyAd = false; if (ok && swapContract(Number(swapBtn.getAttribute('data-ct-swap')))) { onClickSound?.('confirm'); toast('Contract swapped!'); render(); } else if (!ok) toast('Ad did not finish — mission unchanged.', true); return; }
    const dropBtn = t.closest<HTMLButtonElement>('[data-supply-drop]');
    if (dropBtn && !dropBtn.disabled && canClaimSupplyDrop()) {
      busyAd = true; const ok = await showRewardedAd('supply_drop'); busyAd = false;
      if (ok && canClaimSupplyDrop()) { markSupplyDropClaimed(); const bal = addCoins(SUPPLY_DROP_COINS); onClickSound?.('confirm'); toast(`+${SUPPLY_DROP_COINS} Coins delivered!`); onChange?.(bal); render(); }
      else if (!ok) toast('Ad did not finish — no reward granted.', true);
    }
  }

  function open(forcedTab?: FleetShopTab) {
    activeTab = forcedTab || (getClaimableContractCount() > 0 ? 'contracts' : 'subs');
    selSubId = getActiveSubId(); selPaintId = getEquippedPaintId();
    if (!UPGRADES.some((u) => u.id === selUpgId)) selUpgId = 'sub_armor';
    isOpen = true; fbEl.classList.add('hidden');
    showcase?.enter(); syncShowcaseVisuals(); render(true);
    root.classList.remove('hidden'); root.classList.add('flex');
    onOpenChange?.(true);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; window.clearTimeout(feedbackTimer); window.clearInterval(cdTimer); cdTimer = 0;
    showcase?.exit(); root.classList.add('hidden'); root.classList.remove('flex');
    onOpenChange?.(false);
  }

  const onStop = (e: Event) => e.stopPropagation(), onStopTouch = (e: TouchEvent) => e.stopPropagation();
  const onDragDown = (e: PointerEvent) => { e.stopPropagation(); dragEl.setPointerCapture?.(e.pointerId); showcase?.onPointerDown(e); };
  const onDragMove = (e: PointerEvent) => { showcase?.onPointerMove(e); };
  const onDragUp = (e: PointerEvent) => { showcase?.onPointerUp(e); };
  const onDragWheel = (e: WheelEvent) => { showcase?.onWheel(e); };
  const onSkinsJump = () => { close(); onOpenGunSkins?.(); };
  const onKey = (e: KeyboardEvent) => { if (isOpen && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  const tabListeners = tabBtns.map((b) => {
    const fn = () => { activeTab = (b.getAttribute('data-fs-tab') as FleetShopTab) || 'upgrades'; onClickSound?.('tap'); syncShowcaseVisuals(); render(true); };
    b.addEventListener('click', fn); return [b, fn] as const;
  });
  root.addEventListener('click', onActionClick); root.addEventListener('pointerdown', onStop);
  bodyEl.addEventListener('touchmove', onStopTouch, { passive: true });
  dragEl.addEventListener('pointerdown', onDragDown); dragEl.addEventListener('pointermove', onDragMove);
  dragEl.addEventListener('pointerup', onDragUp); dragEl.addEventListener('pointercancel', onDragUp);
  dragEl.addEventListener('wheel', onDragWheel, { passive: false });
  closeBtn.addEventListener('click', close); skinsBtn.addEventListener('click', onSkinsJump); window.addEventListener('keydown', onKey, true);

  return {
    open, close, refresh: () => { if (isOpen) render(); }, isOpen: () => isOpen,
    dispose() {
      window.clearTimeout(feedbackTimer); window.clearInterval(cdTimer); cdTimer = 0;
      root.removeEventListener('click', onActionClick); root.removeEventListener('pointerdown', onStop);
      bodyEl.removeEventListener('touchmove', onStopTouch);
      dragEl.removeEventListener('pointerdown', onDragDown); dragEl.removeEventListener('pointermove', onDragMove);
      dragEl.removeEventListener('pointerup', onDragUp); dragEl.removeEventListener('pointercancel', onDragUp);
      dragEl.removeEventListener('wheel', onDragWheel);
      closeBtn.removeEventListener('click', close); skinsBtn.removeEventListener('click', onSkinsJump);
      tabListeners.forEach(([b, fn]) => b.removeEventListener('click', fn));
      window.removeEventListener('keydown', onKey, true); root.remove();
    },
  };
}
