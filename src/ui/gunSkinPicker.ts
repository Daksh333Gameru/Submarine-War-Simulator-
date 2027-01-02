import {
  GUN_SKINS,
  buyGunSkin,
  equipGunSkin,
  getEquippedSkinId,
  getRaidsRepelled,
  getSkinById,
  isSkinOwned,
  type GunSkinDef,
} from '../weapons/gunSkins.ts';
import { getCoins } from '../game/economy.ts';
import { createSkinShowcase3d, type PostFxLike } from './skinShowcase3d.ts';

export interface GunSkinPickerOptions {
  onChange?: (coins: number, skinId: string) => void;
  onOpenChange?: (open: boolean) => void;
  onOpenSubShop?: () => void;
  onClickSound?: (kind: 'tap' | 'confirm' | 'error') => void;
}

const ICON_COIN = '<svg class="w-3.5 h-3.5 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v10M9.5 10.5c0-1.1 1.1-2 2.5-2s2.5.9 2.5 2-1.1 2-2.5 2-2.5.9-2.5 2 1.1 2 2.5 2 2.5-.9 2.5-2"></path></svg>';
const ICON_LOCK = '<svg class="w-3.5 h-3.5 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path></svg>';
const ICON_CHECK = '<svg class="w-3.5 h-3.5 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

function reticleSvg(skin: GunSkinDef): string {
  const c = skin.reticleColor;
  if (skin.reticleShape === 'chevron') {
    return `<svg viewBox="0 0 36 36" class="w-7 h-7 shrink-0 rounded-full bg-[#04111d] border border-white/15" aria-hidden="true"><path d="M11 22 L18 13 L25 22" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><line x1="18" y1="22" x2="18" y2="27" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  if (skin.reticleShape === 'ring-dot') {
    return `<svg viewBox="0 0 36 36" class="w-7 h-7 shrink-0 rounded-full bg-[#04111d] border border-white/15" aria-hidden="true"><circle cx="18" cy="18" r="9.5" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="10 4"/><circle cx="18" cy="18" r="2.6" fill="${c}"/></svg>`;
  }
  return `<svg viewBox="0 0 36 36" class="w-7 h-7 shrink-0 rounded-full bg-[#04111d] border border-white/15" aria-hidden="true"><circle cx="18" cy="18" r="3" fill="${c}"/><circle cx="18" cy="18" r="6.5" fill="none" stroke="${c}" stroke-opacity="0.35" stroke-width="1.3"/></svg>`;
}

/**
 * Full-screen Roblox Rivals-style Gun Skin Studio overlay.
 * Leaves the center ~65% completely unobstructed for the spinning 3D carbine,
 * with drag-to-rotate, Inspect Aim toggle, compact right info card & bottom strip.
 */
export function createGunSkinPicker(parentEl: HTMLElement, options: GunSkinPickerOptions = {}) {
  const { onChange, onOpenChange, onOpenSubShop, onClickSound } = options;
  const showcase = createSkinShowcase3d();
  let isOpen = false, selectedId = getEquippedSkinId(), feedbackTimer = 0;

  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-50 hidden flex-col justify-between pointer-events-none select-none touch-control';
  root.innerHTML = `
    <div data-gs-drag class="absolute inset-0 pointer-events-auto cursor-grab active:cursor-grabbing" style="touch-action:none;"></div>
    <header class="relative z-20 shrink-0 flex items-center justify-between gap-2 px-3 pt-1.5 pb-0.5 sm:px-5 sm:pt-2.5 pointer-events-none">
      <div class="flex items-center gap-2 pointer-events-auto">
        <button type="button" data-gs-close class="min-h-[30px] px-2.5 rounded-lg bg-[#051423] hover:bg-[#0a2238] border border-cyan-300/45 text-[11px] font-display font-bold text-slate-100 cursor-pointer whitespace-nowrap shadow-lg">← Back</button>
        <h2 class="font-display text-sm sm:text-lg font-bold uppercase tracking-[0.12em] text-white drop-shadow">Gun Skins</h2>
      </div>
      <div class="flex items-center gap-1.5 pointer-events-auto shrink-0">
        <button type="button" data-gs-subshop class="min-h-[30px] px-2.5 rounded-lg bg-[#051423] hover:bg-[#0a2238] border border-cyan-300/50 text-[10px] sm:text-xs font-display font-bold text-cyan-100 cursor-pointer whitespace-nowrap shadow-lg">Sub Shop</button>
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#051423] border border-amber-300/65 shadow-lg shrink-0">
          ${ICON_COIN}
          <span data-gs-coins class="font-telemetry text-[11px] sm:text-xs font-bold text-amber-200 tabular-nums leading-none">0</span>
        </div>
      </div>
    </header>

    <div class="relative z-10 flex-1 flex items-center justify-end px-2.5 sm:px-5 py-0.5 pointer-events-none min-h-0 overflow-hidden">
      <aside class="w-[196px] sm:w-[232px] max-h-full overflow-hidden rounded-xl bg-[#04111e]/94 border border-white/15 p-1.5 sm:p-2.5 shadow-2xl pointer-events-auto flex flex-col gap-1">
        <div class="flex items-center justify-between gap-2">
          <span data-gs-rarity class="px-1.5 py-0.5 rounded font-display text-[9px] font-bold uppercase tracking-wider border leading-none"></span>
          <span data-gs-state class="font-telemetry text-[9.5px] uppercase tracking-wider text-slate-300"></span>
        </div>
        <div data-gs-name class="font-display text-xs sm:text-sm font-bold text-white leading-tight truncate"></div>
        <div data-gs-perk class="px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/35 font-telemetry text-[9.5px] sm:text-[10.5px] text-cyan-100 leading-tight"></div>
        <div class="flex items-center gap-1.5 rounded-lg bg-[#061828] border border-white/10 px-1.5 py-0.5">
          <div data-gs-reticle-svg></div>
          <div class="min-w-0"><div class="text-[8.5px] uppercase tracking-wider text-slate-400 font-display leading-none">Optic Reticle</div><div data-gs-reticle-name class="font-telemetry text-[9.5px] sm:text-[10.5px] text-slate-100 truncate"></div></div>
        </div>
        <div data-gs-milestone class="hidden">
          <div class="flex justify-between text-[9px] font-telemetry text-slate-300 mb-0.5"><span>Repel Sub Raids</span><span data-gs-ms-text></span></div>
          <div class="w-full h-1.5 rounded-full bg-slate-950 border border-red-400/35 overflow-hidden"><div data-gs-ms-bar class="h-full bg-gradient-to-r from-red-500 to-orange-400"></div></div>
        </div>
        <button type="button" data-gs-aim class="min-h-[28px] w-full rounded-lg border border-cyan-300/45 bg-[#072033] hover:bg-[#0d304b] text-cyan-100 font-display text-[11px] font-bold tracking-wide cursor-pointer transition-colors">Inspect Aim</button>
        <button type="button" data-gs-action class="min-h-[30px] w-full rounded-lg border font-display text-[11px] font-bold tracking-wide transition-colors whitespace-nowrap"></button>
        <div data-gs-feedback class="hidden px-1.5 py-0.5 rounded border text-[9.5px] font-medium text-center leading-tight"></div>
      </aside>
    </div>

    <div class="relative z-20 shrink-0 px-2.5 pb-1.5 pt-0.5 sm:px-5 sm:pb-2 pointer-events-none flex flex-col items-center gap-0.5">
      <div class="px-2 py-0.5 rounded-full bg-[#030e18]/88 border border-cyan-400/20 font-telemetry text-[9px] text-cyan-100/85 tracking-wide whitespace-nowrap">Drag to rotate · Toggle Inspect Aim to view reticle</div>
      <div data-gs-strip data-scrollable="true" class="flex items-stretch gap-1.5 max-w-full overflow-x-auto px-1 py-0.5 pointer-events-auto" style="touch-action:pan-x;-webkit-overflow-scrolling:touch;"></div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const dragEl = q('[data-gs-drag]'), closeBtn = q('[data-gs-close]'), coinsEl = q('[data-gs-coins]');
  const rarityEl = q('[data-gs-rarity]'), stateEl = q('[data-gs-state]'), nameEl = q('[data-gs-name]');
  const perkEl = q('[data-gs-perk]'), retSvgEl = q('[data-gs-reticle-svg]'), retNameEl = q('[data-gs-reticle-name]');
  const msWrap = q('[data-gs-milestone]'), msText = q('[data-gs-ms-text]'), msBar = q('[data-gs-ms-bar]');
  const aimBtn = q<HTMLButtonElement>('[data-gs-aim]'), actBtn = q<HTMLButtonElement>('[data-gs-action]');
  const fbEl = q('[data-gs-feedback]'), stripEl = q('[data-gs-strip]');

  function showFeedback(msg: string, isErr = false) {
    window.clearTimeout(feedbackTimer);
    fbEl.textContent = msg; fbEl.classList.toggle('hidden', !msg);
    fbEl.style.borderColor = isErr ? 'rgba(248,113,113,0.6)' : 'rgba(52,211,153,0.6)';
    fbEl.style.color = isErr ? '#fecaca' : '#a7f3d0';
    fbEl.style.background = isErr ? 'rgba(127,29,29,0.45)' : 'rgba(6,78,59,0.45)';
    if (msg) feedbackTimer = window.setTimeout(() => fbEl.classList.add('hidden'), 2200);
  }

  function syncAimBtn() {
    const on = showcase.isInspectAim();
    aimBtn.textContent = on ? 'Exit Aim View' : 'Inspect Aim';
    aimBtn.className = on
      ? 'min-h-[28px] w-full rounded-lg border border-cyan-200 bg-cyan-400 text-slate-950 font-display text-[11px] font-bold tracking-wide cursor-pointer transition-colors'
      : 'min-h-[28px] w-full rounded-lg border border-cyan-300/45 bg-[#072033] hover:bg-[#0d304b] text-cyan-100 font-display text-[11px] font-bold tracking-wide cursor-pointer transition-colors';
  }

  function renderUi() {
    const bal = getCoins(), eqId = getEquippedSkinId(), raids = getRaidsRepelled();
    const skin = getSkinById(selectedId);
    const owned = isSkinOwned(skin.id), equipped = skin.id === eqId, afford = bal >= skin.costCoins;
    coinsEl.textContent = bal.toLocaleString();
    rarityEl.textContent = skin.rarityLabel;
    rarityEl.style.color = skin.rarityColor;
    rarityEl.style.borderColor = `${skin.rarityColor}88`;
    rarityEl.style.background = `${skin.rarityColor}1a`;
    stateEl.textContent = equipped ? 'Active' : owned ? 'Owned' : 'Locked';
    nameEl.textContent = skin.name;
    perkEl.textContent = skin.perkLabel;
    retSvgEl.innerHTML = reticleSvg(skin);
    retNameEl.textContent = skin.reticleName;
    if (skin.milestoneRaids) {
      msWrap.classList.remove('hidden');
      msText.textContent = `${Math.min(raids, skin.milestoneRaids)}/${skin.milestoneRaids}`;
      msBar.style.width = `${Math.min(100, (raids / skin.milestoneRaids) * 100)}%`;
    } else msWrap.classList.add('hidden');
    syncAimBtn();

    actBtn.disabled = equipped || (!owned && !afford);
    actBtn.setAttribute('aria-disabled', actBtn.disabled ? 'true' : 'false');
    actBtn.textContent = equipped ? 'Equipped' : owned ? 'Equip' : `Buy · ${skin.costCoins.toLocaleString()} Coins`;
    actBtn.className = equipped
      ? 'min-h-[30px] w-full rounded-lg border border-emerald-400/70 bg-emerald-500/20 text-emerald-200 font-display text-[11px] font-bold cursor-default whitespace-nowrap'
      : owned
        ? 'min-h-[30px] w-full rounded-lg border border-cyan-300/70 bg-cyan-500/25 hover:bg-cyan-400/35 text-cyan-50 font-display text-[11px] font-bold cursor-pointer whitespace-nowrap'
        : afford
          ? 'min-h-[30px] w-full rounded-lg border border-amber-200 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[11px] font-bold cursor-pointer whitespace-nowrap'
          : 'min-h-[30px] w-full rounded-lg border border-slate-600/55 bg-slate-800/80 text-slate-400 opacity-65 font-display text-[11px] font-bold cursor-not-allowed whitespace-nowrap';

    stripEl.innerHTML = GUN_SKINS.map((s) => {
      const sOwned = isSkinOwned(s.id), sSel = s.id === selectedId, sEq = s.id === eqId;
      return `<button type="button" data-gs-tile="${s.id}" class="relative shrink-0 w-[104px] sm:w-[116px] rounded-lg overflow-hidden bg-[#051423]/92 border ${sSel ? 'border-white ring-2 ring-cyan-300/70' : 'border-white/15 hover:border-white/40'} text-left cursor-pointer transition-colors">
        <div class="h-6 sm:h-7 w-full relative" style="background:${s.swatchCss};">
          <span class="absolute top-0.5 right-1">${sEq ? ICON_CHECK : sOwned ? ICON_CHECK : ICON_LOCK}</span>
        </div>
        <div class="px-1.5 py-0.5">
          <div class="font-display text-[9.5px] sm:text-[10.5px] font-bold text-white truncate leading-tight">${s.name}</div>
          <div class="font-telemetry text-[8.5px] text-slate-300 truncate leading-tight">${sEq ? 'Equipped' : sOwned ? 'Owned' : `${s.costCoins.toLocaleString()} Coins`}</div>
        </div>
        <div class="h-[2px] w-full" style="background:${s.rarityColor};"></div>
      </button>`;
    }).join('');
  }

  function onStripClick(e: Event) {
    const tile = (e.target as HTMLElement)?.closest('[data-gs-tile]') as HTMLElement | null;
    if (!tile) return;
    const id = tile.getAttribute('data-gs-tile') || '';
    const def = GUN_SKINS.find((s) => s.id === id);
    if (!def || id === selectedId) return;
    selectedId = def.id;
    showcase.setSkin(def.id);
    onClickSound?.('tap');
    renderUi();
  }

  function onActionClick() {
    const def = getSkinById(selectedId);
    if (isSkinOwned(def.id)) {
      if (getEquippedSkinId() === def.id) return;
      if (equipGunSkin(def.id)) { onClickSound?.('confirm'); showFeedback(`Equipped ${def.name}`); onChange?.(getCoins(), def.id); renderUi(); }
      return;
    }
    const res = buyGunSkin(def.id);
    if (res.ok) { onClickSound?.('confirm'); showFeedback(`Unlocked & Equipped ${def.name}!`); onChange?.(res.coins, def.id); renderUi(); }
    else { onClickSound?.('error'); showFeedback('Need more Coins — sink ships or repel raids!', true); }
  }

  const onToggleAim = () => { showcase.setInspectAim(!showcase.isInspectAim()); onClickSound?.('tap'); syncAimBtn(); };
  const onStopTouch = (e: TouchEvent) => { e.stopPropagation(); };
  const onDragDown = (e: PointerEvent) => { dragEl.setPointerCapture?.(e.pointerId); showcase.onPointerDown(e); };
  const onDragMove = (e: PointerEvent) => { showcase.onPointerMove(e); syncAimBtn(); };
  const onDragUp = (e: PointerEvent) => { showcase.onPointerUp(e); };
  const onKey = (e: KeyboardEvent) => { if (isOpen && e.code === 'Escape') { e.stopPropagation(); close(); } };

  function open() {
    isOpen = true; selectedId = getEquippedSkinId();
    showcase.open(selectedId, parentEl.clientWidth, parentEl.clientHeight);
    renderUi();
    root.classList.remove('hidden'); root.classList.add('flex');
    onOpenChange?.(true);
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; showcase.close();
    root.classList.add('hidden'); root.classList.remove('flex');
    onOpenChange?.(false);
  }

  const onSubShopJump = () => { close(); onOpenSubShop?.(); };
  const subShopBtn = q('[data-gs-subshop]');
  closeBtn.addEventListener('click', close); subShopBtn.addEventListener('click', onSubShopJump); aimBtn.addEventListener('click', onToggleAim); actBtn.addEventListener('click', onActionClick);
  stripEl.addEventListener('click', onStripClick); stripEl.addEventListener('touchmove', onStopTouch, { passive: true });
  dragEl.addEventListener('pointerdown', onDragDown); dragEl.addEventListener('pointermove', onDragMove);
  dragEl.addEventListener('pointerup', onDragUp); dragEl.addEventListener('pointercancel', onDragUp);
  window.addEventListener('keydown', onKey);

  return {
    open, close,
    syncCoins: (c: number) => { coinsEl.textContent = Math.max(0, Math.floor(c)).toLocaleString(); if (isOpen) renderUi(); },
    isOpen: () => isOpen,
    resize: (w: number, h: number) => showcase.resize(w, h),
    render3d: (renderer: import('three').WebGLRenderer, dt: number, postFx?: PostFxLike | null) => showcase.render(renderer, dt, postFx),
    dispose() {
      window.clearTimeout(feedbackTimer); showcase.dispose();
      closeBtn.removeEventListener('click', close); subShopBtn.removeEventListener('click', onSubShopJump); aimBtn.removeEventListener('click', onToggleAim); actBtn.removeEventListener('click', onActionClick);
      stripEl.removeEventListener('click', onStripClick); stripEl.removeEventListener('touchmove', onStopTouch);
      dragEl.removeEventListener('pointerdown', onDragDown); dragEl.removeEventListener('pointermove', onDragMove);
      dragEl.removeEventListener('pointerup', onDragUp); dragEl.removeEventListener('pointercancel', onDragUp);
      window.removeEventListener('keydown', onKey); root.remove();
    },
  };
}
