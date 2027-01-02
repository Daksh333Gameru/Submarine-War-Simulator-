import { getEquippedId, isUnlocked, type CrewRole } from '../game/economy.ts';
import { getRosterForRole, renderCrewCardHtml } from './crewShopCards.ts';
import {
  CREW_TRAIN_COSTS, MAX_LEVEL, SUBMARINES, SUPPLY_DROP_COINS, UPGRADES, UPGRADE_COSTS,
} from '../shop/shopData.ts';
import {
  getActiveSubId, getCrewTrainLevel, getSupplyDropCooldownMs, getTrialSubId,
  getUpgradeLevel, isSubOwned,
} from '../shop/shopState.ts';
import { getActiveContracts } from '../shop/contracts.ts';

const ICON_AD = '🎬';

export function renderSubmarinesTab(balance: number): string {
  const activeId = getActiveSubId();
  const trialId = getTrialSubId();
  return `<div class="grid grid-cols-1 min-[520px]:grid-cols-2 gap-2.5">${SUBMARINES.map((s) => {
    const owned = isSubOwned(s.id);
    const active = s.id === activeId;
    const isTrial = s.id === trialId;
    const afford = balance >= s.cost;
    const primaryCls = active
      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 cursor-default'
      : owned
        ? 'bg-cyan-400 hover:bg-cyan-300 border-cyan-200 text-slate-950 cursor-pointer'
        : afford
          ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer'
          : 'bg-slate-800/80 border-slate-600/50 text-slate-400 opacity-65 cursor-not-allowed';
    const primaryTxt = isTrial
      ? 'Trial Active'
      : active
        ? 'Equipped'
        : owned
          ? 'Equip'
          : `Buy · ${s.cost.toLocaleString()} Coins`;
    const trialBtn = !owned && !isTrial
      ? `<button type="button" data-sub-trial="${s.id}" class="min-h-[34px] px-2 rounded-lg border border-amber-300/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-display text-[11px] font-bold cursor-pointer whitespace-nowrap">${ICON_AD} Free 1-Match Trial</button>`
      : '';
    return `<div class="flex flex-col gap-2 p-2.5 rounded-xl bg-[#041422]/95 border ${active ? 'border-emerald-400/70' : isTrial ? 'border-amber-300/70' : 'border-slate-600/45'} shadow-lg">
      <div class="relative h-10 rounded-lg border border-white/15 overflow-hidden" style="background:${s.swatchCss};">
        <span class="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-black/65 font-display text-[10px] font-bold tracking-wider text-slate-100">${s.tag}</span>
        ${isTrial ? '<span class="absolute top-1 right-1.5 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-display text-[9px] font-bold uppercase">1-Match Trial</span>' : ''}
      </div>
      <div class="space-y-0.5">
        <div class="font-display text-xs sm:text-sm font-bold text-white leading-tight">${s.name}</div>
        <div class="font-telemetry text-[11px] text-cyan-200 leading-snug">${s.perkSummary}</div>
      </div>
      <div class="mt-auto flex flex-col gap-1.5">
        <button type="button" data-sub-act="${s.id}" ${active || (!owned && !afford) ? 'disabled aria-disabled="true"' : ''} class="min-h-[36px] w-full px-2 rounded-lg border font-display text-xs font-bold whitespace-nowrap transition-colors ${primaryCls}">${primaryTxt}</button>
        ${trialBtn}
      </div>
    </div>`;
  }).join('')}</div>`;
}

export function renderUpgradesTab(balance: number): string {
  return `<div class="grid grid-cols-1 min-[560px]:grid-cols-2 gap-2.5 items-stretch pb-2">${UPGRADES.map((u) => {
    const lv = getUpgradeLevel(u.id);
    const maxed = lv >= MAX_LEVEL;
    const cost = maxed ? 0 : UPGRADE_COSTS[lv];
    const afford = balance >= cost;
    const pips = Array.from({ length: MAX_LEVEL }, (_, i) =>
      `<span class="h-1.5 flex-1 rounded-sm ${i < lv ? (maxed ? 'bg-amber-300' : 'bg-cyan-300') : 'bg-slate-800'}"></span>`,
    ).join('');
    const btnCls = maxed
      ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200 cursor-default'
      : afford
        ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer'
        : 'bg-slate-800/80 border-slate-600/50 text-slate-400 opacity-65 cursor-not-allowed';
    return `<div class="flex flex-col min-h-[126px] shrink-0 gap-1.5 p-2.5 rounded-xl bg-[#041422]/95 border ${maxed ? 'border-amber-300/65' : 'border-slate-600/45'}">
      <div class="flex items-center justify-between gap-2">
        <div class="font-display text-xs sm:text-sm font-bold text-white leading-tight">${u.name}</div>
        <span class="font-telemetry text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/60 text-cyan-200 shrink-0">Lv ${lv}/${MAX_LEVEL}</span>
      </div>
      <div class="flex gap-1">${pips}</div>
      <div class="text-[11px] text-slate-300 leading-snug">${u.perLvLabel}</div>
      <div class="px-2 py-1 rounded bg-[#071a2b] border ${maxed ? 'border-amber-300/50 text-amber-200' : 'border-slate-700/60 text-slate-300'} text-[10px] leading-tight">
        <strong class="uppercase tracking-wide">${maxed ? 'Master Active' : 'Lv 5 Perk'}: ${u.masterName}</strong> — ${u.masterDesc}
      </div>
      <button type="button" data-upg-act="${u.id}" ${maxed || !afford ? 'disabled aria-disabled="true"' : ''} class="mt-auto min-h-[34px] w-full px-2 rounded-lg border font-display text-xs font-bold whitespace-nowrap transition-colors ${btnCls}">${maxed ? 'MAXED' : `Upgrade · ${cost.toLocaleString()} Coins`}</button>
    </div>`;
  }).join('')}</div>`;
}

export function renderCrewTab(balance: number, role: CrewRole): string {
  const roleBtns = (['helmsman', 'sonar', 'torpedo'] as CrewRole[]).map((r) => {
    const lbl = r === 'helmsman' ? 'Helm' : r === 'sonar' ? 'Sonar' : 'Torpedo';
    const sel = r === role;
    return `<button type="button" data-crew-role="${r}" class="flex-1 min-h-[26px] sm:min-h-[28px] px-2 rounded-lg border font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider cursor-pointer ${sel ? 'bg-cyan-400/20 border-cyan-300/70 text-cyan-100' : 'bg-[#051828] border-slate-700/60 text-slate-300 hover:text-white'}">${lbl}</button>`;
  }).join('');
  const lv = getCrewTrainLevel(role);
  const maxed = lv >= MAX_LEVEL;
  const cost = maxed ? 0 : CREW_TRAIN_COSTS[lv];
  const afford = balance >= cost;
  const roleName = role === 'helmsman' ? 'Helm' : role === 'sonar' ? 'Sonar' : 'Torpedo';
  const bonusDesc = role === 'helmsman'
    ? '+4% turn/dive & revive speed / Lv'
    : role === 'sonar'
      ? '+5% sonar/decoy & revive speed / Lv'
      : '+5% reload & revive speed / Lv';
  const eqId = getEquippedId(role);
  const cards = getRosterForRole(role).map((p) => renderCrewCardHtml(p, isUnlocked(p.id), p.id === eqId, balance)).join('');
  return `<div class="space-y-1.5">
    <div class="flex gap-1.5">${roleBtns}</div>
    <div class="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#061828] border border-cyan-400/30">
      <div class="min-w-0">
        <div class="font-display text-[11px] sm:text-xs font-bold text-white leading-tight truncate">${roleName} Specialist Training · <span class="text-cyan-200 font-telemetry">Lv ${lv}/${MAX_LEVEL}</span></div>
        <div class="text-[9.5px] sm:text-[10.5px] text-slate-300 leading-tight truncate">${bonusDesc}</div>
      </div>
      <button type="button" data-crew-train="${role}" ${maxed || !afford ? 'disabled aria-disabled="true"' : ''} class="shrink-0 min-h-[28px] sm:min-h-[30px] px-2.5 rounded-lg border font-display text-[10px] sm:text-[11px] font-bold whitespace-nowrap ${maxed ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-200 cursor-default' : afford ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer' : 'bg-slate-800/80 border-slate-600/50 text-slate-400 opacity-65 cursor-not-allowed'}">${maxed ? 'MAXED' : `Train · ${cost.toLocaleString()} Coins`}</button>
    </div>
    <div class="grid grid-cols-1 min-[480px]:grid-cols-3 gap-1.5 items-stretch">${cards}</div>
  </div>`;
}

function fmtCooldown(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function renderContractsTab(): string {
  const list = getActiveContracts();
  const cdMs = getSupplyDropCooldownMs();
  const dropReady = cdMs <= 0;
  const rows = list.map((c, idx) => {
    const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.def.target)) * 100));
    return `<div class="flex flex-col gap-1.5 p-2.5 rounded-xl bg-[#041422]/95 border ${c.done ? 'border-amber-300/75' : 'border-slate-600/45'}">
      <div class="flex items-center justify-between gap-2">
        <div class="font-display text-xs sm:text-sm font-bold text-white">${c.def.title}</div>
        <span class="font-telemetry text-[11px] font-bold text-amber-200 shrink-0">+${c.def.reward} Coins</span>
      </div>
      <div class="flex items-center gap-2">
        <div class="flex-1 h-2 rounded-full bg-slate-950 border border-slate-700/60 overflow-hidden"><div class="h-full ${c.done ? 'bg-amber-300' : 'bg-cyan-400'}" style="width:${pct}%"></div></div>
        <span class="font-telemetry text-[11px] text-slate-200 tabular-nums shrink-0">${c.progress}/${c.def.target}</span>
      </div>
      <div class="flex items-center gap-2 pt-0.5">
        ${c.done
          ? `<button type="button" data-ct-claim="${idx}" class="flex-1 min-h-[34px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 border border-amber-200 text-slate-950 font-display text-xs font-bold cursor-pointer whitespace-nowrap">Claim +${c.def.reward} Coins</button>`
          : `<button type="button" data-ct-swap="${idx}" class="min-h-[32px] px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-300/55 text-amber-200 font-display text-[11px] font-bold cursor-pointer whitespace-nowrap">${ICON_AD} Swap Mission</button>`}
      </div>
    </div>`;
  }).join('');

  return `<div class="space-y-2.5 pb-2">
    <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#071a2b] border border-amber-300/45">
      <div>
        <div class="font-display text-xs sm:text-sm font-bold text-amber-200">Daily Supply Drop</div>
        <div class="text-[11px] text-slate-300">${dropReady ? `Watch a short clip for +${SUPPLY_DROP_COINS} Coins.` : `Next drop available in ${fmtCooldown(cdMs)}.`}</div>
      </div>
      <button type="button" data-supply-drop ${dropReady ? '' : 'disabled aria-disabled="true"'} class="min-h-[36px] px-3 rounded-lg border font-display text-xs font-bold whitespace-nowrap ${dropReady ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 cursor-pointer' : 'bg-slate-800/80 border-slate-600/50 text-slate-400 opacity-65 cursor-not-allowed'}">${ICON_AD} Supply Drop (+${SUPPLY_DROP_COINS})</button>
    </div>
    <div class="grid grid-cols-1 gap-2">${rows}</div>
  </div>`;
}
