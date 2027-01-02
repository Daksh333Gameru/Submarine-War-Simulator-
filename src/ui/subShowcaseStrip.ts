import {
  MAX_LEVEL, SUBMARINES, UPGRADES, UPGRADE_COSTS, getSubById, type UpgradeDef, type UpgradeId,
} from '../shop/shopData.ts';
import { HULL_PAINTS, getEquippedPaintId, getPaintById, isPaintOwned } from '../shop/hullPaints.ts';
import { getActiveSubId, getTrialSubId, getUpgradeLevel, isSubOwned } from '../shop/shopState.ts';

const ICON_AD = '🎬';
const ICON_LOCK = '<svg class="w-3 h-3 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3"></path></svg>';

const UPG_SHORT: Record<UpgradeId, string> = {
  sub_armor: 'Sub Armor', torpedo_bay: 'Torpedoes', sonar_decoys: 'Sonar & Decoys',
  escape_pods: 'Escape Pods', rifle_kit: 'Rifle Kit', body_armor: 'Body Armor', bridge_overclock: 'Bridge Boost',
};

interface DeltaRow { label: string; beforeText: string; afterText: string; deltaText: string; curPct: number; addPct: number; }

function getUpgradeDeltaRows(u: UpgradeDef, lv: number): DeltaRow[] {
  const next = Math.min(MAX_LEVEL, lv + 1);
  if (u.id === 'sub_armor') {
    const cur = Math.round(100 * (1 + lv * 0.15)), aft = Math.round(100 * (1 + next * 0.15));
    return [{ label: 'Sub Health', beforeText: `${cur}`, afterText: `${aft}`, deltaText: '+15%', curPct: (lv / MAX_LEVEL) * 78 + 10, addPct: lv < MAX_LEVEL ? 15.6 : 0 }];
  }
  if (u.id === 'torpedo_bay') {
    const rCur = lv * 7, rAft = next * 7;
    return [
      { label: 'Reload Speed', beforeText: `+${rCur}%`, afterText: `+${rAft}%`, deltaText: '+7%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 },
      { label: 'Missile Speed', beforeText: `+${rCur}%`, afterText: `+${rAft}%`, deltaText: '+7%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 },
    ];
  }
  if (u.id === 'sonar_decoys') {
    return [{ label: 'Scan & Decoy', beforeText: `+${lv * 10}%`, afterText: `+${next * 10}%`, deltaText: '+10%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 }];
  }
  if (u.id === 'escape_pods') {
    return [{ label: 'Swim Speed', beforeText: `+${lv * 8}%`, afterText: `+${next * 8}%`, deltaText: '+8%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 }];
  }
  if (u.id === 'rifle_kit') {
    return [
      { label: 'Mag Size', beforeText: `${24 + lv * 4}`, afterText: `${24 + next * 4}`, deltaText: '+4 rds', curPct: (lv / MAX_LEVEL) * 75 + 10, addPct: lv < MAX_LEVEL ? 15 : 0 },
      { label: 'Aim / Reload', beforeText: `+${lv * 6}%`, afterText: `+${next * 6}%`, deltaText: '+6%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 },
    ];
  }
  if (u.id === 'body_armor') {
    return [{ label: 'Combat HP', beforeText: `${100 + lv * 12}`, afterText: `${100 + next * 12}`, deltaText: '+12 HP', curPct: (lv / MAX_LEVEL) * 72 + 12, addPct: lv < MAX_LEVEL ? 14.4 : 0 }];
  }
  return [{ label: 'Bridge Cooldown', beforeText: `-${lv * 7}%`, afterText: `-${next * 7}%`, deltaText: '-7%', curPct: (lv / MAX_LEVEL) * 80, addPct: lv < MAX_LEVEL ? 16 : 0 }];
}

export function renderSubRightCard(subId: string, paintId: string, balance: number, diveOn: boolean): string {
  const s = getSubById(subId), p = getPaintById(paintId);
  const owned = isSubOwned(s.id), active = s.id === getActiveSubId(), isTrial = s.id === getTrialSubId();
  const afford = balance >= s.cost;
  const subBtnCls = active
    ? 'bg-emerald-500/22 border-emerald-400/70 text-emerald-200 cursor-default'
    : owned
      ? 'bg-cyan-400 hover:bg-cyan-300 border-cyan-200 text-slate-950 cursor-pointer'
      : afford
        ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer'
        : 'bg-slate-800/85 border-slate-600/55 text-slate-400 opacity-70 cursor-not-allowed';
  const subBtnTxt = isTrial ? 'Trial Active' : active ? 'Equipped' : owned ? 'Equip' : `Buy · ${s.cost.toLocaleString()} Coins`;

  const pOwned = isPaintOwned(p.id), pEq = p.id === getEquippedPaintId(), pAfford = balance >= p.cost;
  const paintRow = pEq ? '' : `<div class="pt-1 border-t border-white/10 space-y-0.5">
    <div class="flex items-center justify-between text-[9.5px] font-telemetry leading-tight"><span class="text-slate-300 truncate">Paint: <strong class="text-white">${p.name}</strong></span><span class="h-2.5 w-2.5 rounded-full border border-white/60 shrink-0" style="background:${p.swatchCss};"></span></div>
    <button type="button" data-paint-act="${p.id}" ${!pOwned && !pAfford ? 'disabled aria-disabled="true"' : ''} class="min-h-[26px] w-full px-2 rounded-lg border font-display text-[10px] font-bold whitespace-nowrap ${pOwned ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-50 cursor-pointer' : pAfford ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer' : 'bg-slate-800/85 border-slate-600/55 text-slate-400 opacity-70 cursor-not-allowed'}">${pOwned ? 'Apply Paint' : `Buy Paint · ${p.cost.toLocaleString()}`}</button>
  </div>`;

  return `<div class="space-y-1">
    <div class="flex items-center justify-between gap-1.5">
      <span class="px-1.5 py-0.5 rounded font-display text-[8.5px] font-bold tracking-wider uppercase bg-cyan-950/90 border border-cyan-400/40 text-cyan-200 leading-none">${s.tag}</span>
      <span class="font-telemetry text-[9.5px] text-slate-300 leading-none">${active ? 'Active' : owned ? 'Owned' : isTrial ? 'Trial' : 'Preview'}</span>
    </div>
    <div class="font-display text-xs sm:text-sm font-bold text-white leading-tight truncate">${s.name}</div>
    <div class="font-telemetry text-[9.5px] text-cyan-100/95 leading-tight">${s.perkSummary}</div>
    <button type="button" data-fs-dive class="min-h-[26px] w-full px-2 rounded-lg border font-display text-[10px] font-bold cursor-pointer transition-colors ${diveOn ? 'bg-cyan-400 border-cyan-100 text-slate-950' : 'bg-[#072033]/92 border-cyan-300/45 text-cyan-100 hover:bg-[#0d304b]'}">${diveOn ? 'Surface View' : 'Dive View'}</button>
    <button type="button" data-sub-act="${s.id}" ${active || (!owned && !afford) ? 'disabled aria-disabled="true"' : ''} class="min-h-[28px] w-full px-2 rounded-lg border font-display text-[10.5px] font-bold whitespace-nowrap ${subBtnCls}">${subBtnTxt}</button>
    ${!owned && !isTrial ? `<button type="button" data-sub-trial="${s.id}" class="min-h-[26px] w-full px-2 rounded-lg border border-amber-300/65 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-display text-[9.5px] font-bold cursor-pointer whitespace-nowrap">${ICON_AD} Free 1-Match Trial</button>` : ''}
    ${paintRow}
  </div>`;
}

export function renderSubBottomStrip(selectedSubId: string, selectedPaintId: string): string {
  const activeId = getActiveSubId(), eqPaint = getEquippedPaintId();
  const subTiles = SUBMARINES.map((s) => {
    const owned = isSubOwned(s.id), sel = s.id === selectedSubId, act = s.id === activeId;
    return `<button type="button" data-sub-tile="${s.id}" class="relative shrink-0 w-[112px] sm:w-[128px] rounded-lg overflow-hidden bg-[#041422]/92 border ${sel ? 'border-white ring-2 ring-cyan-300/75' : 'border-white/15'} text-left cursor-pointer">
      <div class="h-4 w-full relative" style="background:${s.swatchCss};">${!owned ? `<span class="absolute top-0 right-1">${ICON_LOCK}</span>` : ''}</div>
      <div class="px-1.5 py-0.5">
        <div class="font-display text-[9.5px] font-bold text-white truncate leading-tight">${s.name}</div>
        <div class="font-telemetry text-[8.5px] text-slate-300 truncate leading-tight">${act ? 'Equipped' : owned ? 'Owned' : `${s.cost.toLocaleString()} Coins`}</div>
      </div>
    </button>`;
  }).join('');

  const paintDots = HULL_PAINTS.map((p) => {
    const owned = isPaintOwned(p.id), sel = p.id === selectedPaintId, eq = p.id === eqPaint;
    return `<button type="button" data-paint-tile="${p.id}" title="${p.name}" class="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#041422]/92 border ${sel ? 'border-white ring-1 ring-cyan-300/80' : 'border-white/20'} cursor-pointer whitespace-nowrap">
      <span class="w-3 h-3 rounded-full border border-white/55 shrink-0" style="background:${p.swatchCss};"></span>
      <span class="font-display text-[9px] font-bold text-slate-100 leading-none">${p.name.split(' ')[0]}</span>
      ${eq ? '<span class="text-[8.5px] text-emerald-300 leading-none">✓</span>' : !owned ? '<span class="text-[8px] text-amber-200 leading-none">' + (p.cost / 1000).toFixed(1).replace('.0', '') + 'k</span>' : ''}
    </button>`;
  }).join('');

  return `<div class="flex flex-col items-center gap-0.5 w-full">
    <div data-scrollable="true" class="flex items-center gap-1 max-w-full overflow-x-auto px-1" style="touch-action:pan-x;-webkit-overflow-scrolling:touch;">${paintDots}</div>
    <div data-scrollable="true" class="flex items-stretch gap-1.5 max-w-full overflow-x-auto px-1" style="touch-action:pan-x;-webkit-overflow-scrolling:touch;">${subTiles}</div>
  </div>`;
}

export function renderUpgradeRightCard(upgId: UpgradeId, balance: number, diveOn: boolean): string {
  const u = UPGRADES.find((x) => x.id === upgId) || UPGRADES[0];
  const lv = getUpgradeLevel(u.id), maxed = lv >= MAX_LEVEL;
  const cost = maxed ? 0 : UPGRADE_COSTS[lv], afford = balance >= cost;
  const pips = Array.from({ length: MAX_LEVEL }, (_, i) =>
    `<span class="h-1 flex-1 rounded-sm ${i < lv ? (maxed ? 'bg-amber-300' : 'bg-cyan-300') : 'bg-slate-900'}"></span>`,
  ).join('');
  const deltas = getUpgradeDeltaRows(u, lv).map((d) => `<div class="space-y-0.5">
    <div class="flex items-center justify-between text-[9.5px] font-telemetry leading-none">
      <span class="text-slate-300">${d.label}</span>
      <span class="text-white font-semibold">${maxed ? d.afterText : `${d.beforeText} → <span class="text-emerald-300">${d.afterText} (${d.deltaText})</span>`}</span>
    </div>
    <div class="h-1.5 w-full rounded-full bg-slate-950 border border-slate-700/60 overflow-hidden flex">
      <span class="h-full bg-cyan-400" style="width:${Math.min(100, d.curPct)}%"></span>
      ${d.addPct > 0 ? `<span class="h-full bg-emerald-400" style="width:${Math.min(100 - d.curPct, d.addPct)}%"></span>` : ''}
    </div>
  </div>`).join('');

  return `<div class="space-y-1">
    <div class="flex items-center justify-between gap-1.5">
      <div class="font-display text-xs sm:text-sm font-bold text-white leading-tight truncate">${u.name}</div>
      <span class="font-telemetry text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700/70 text-cyan-200 shrink-0 leading-none">Lv ${lv}/${MAX_LEVEL}</span>
    </div>
    <div class="flex gap-1">${pips}</div>
    <div class="space-y-1 py-0.5">${deltas}</div>
    <div class="px-1.5 py-1 rounded bg-[#071a2b]/92 border ${maxed ? 'border-amber-300/60 text-amber-200' : 'border-slate-700/65 text-slate-300'} text-[9.5px] leading-tight">
      <strong class="uppercase tracking-wide">${maxed ? 'Master Active' : 'Lv 5 Perk'}: ${u.masterName}</strong> — ${u.masterDesc}
    </div>
    <button type="button" data-fs-dive class="min-h-[26px] w-full px-2 rounded-lg border font-display text-[10px] font-bold cursor-pointer ${diveOn ? 'bg-cyan-400 border-cyan-100 text-slate-950' : 'bg-[#072033]/92 border-cyan-300/45 text-cyan-100'}">${diveOn ? 'Surface View' : 'Dive View'}</button>
    <button type="button" data-upg-act="${u.id}" ${maxed || !afford ? 'disabled aria-disabled="true"' : ''} class="min-h-[28px] w-full px-2 rounded-lg border font-display text-[10.5px] font-bold whitespace-nowrap ${maxed ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200 cursor-default' : afford ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer' : 'bg-slate-800/85 border-slate-600/55 text-slate-400 opacity-70 cursor-not-allowed'}">${maxed ? 'MAXED' : `Upgrade · ${cost.toLocaleString()} Coins`}</button>
  </div>`;
}

export function renderUpgradeBottomStrip(selectedId: UpgradeId): string {
  const tiles = UPGRADES.map((u) => {
    const lv = getUpgradeLevel(u.id), maxed = lv >= MAX_LEVEL, sel = u.id === selectedId;
    return `<button type="button" data-upg-tile="${u.id}" class="shrink-0 w-[94px] sm:w-[104px] px-1.5 py-1 rounded-lg bg-[#041422]/92 border ${sel ? 'border-white ring-2 ring-cyan-300/75' : maxed ? 'border-amber-300/55' : 'border-white/15'} text-left cursor-pointer">
      <div class="font-display text-[9.5px] font-bold text-white truncate leading-tight">${UPG_SHORT[u.id]}</div>
      <div class="flex items-center justify-between text-[8.5px] font-telemetry mt-0.5 leading-none"><span class="${maxed ? 'text-amber-300' : 'text-cyan-200'}">Lv ${lv}/${MAX_LEVEL}</span><span class="text-slate-400">${maxed ? 'MAX' : UPGRADE_COSTS[lv]}</span></div>
    </button>`;
  }).join('');
  return `<div data-scrollable="true" class="flex items-stretch gap-1.5 max-w-full overflow-x-auto px-1" style="touch-action:pan-x;-webkit-overflow-scrolling:touch;">${tiles}</div>`;
}
