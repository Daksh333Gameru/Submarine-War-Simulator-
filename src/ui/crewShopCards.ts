import {
  HELMSMAN_ROSTER,
  SONAR_ROSTER,
  TORPEDO_ROSTER,
  type HelmsmanProfile,
  type SonarProfile,
  type TorpedoMateProfile,
} from '../game/crewRoster.ts';
import type { AnyCrewProfile, CrewRole } from '../game/economy.ts';

interface StatLine {
  label: string;
  value: string;
  pct: number;
}

const MAX_HELM_EVADE = Math.max(...HELMSMAN_ROSTER.map((p) => p.evadeChance));
const MAX_HELM_TURN_BONUS = Math.max(0.01, ...HELMSMAN_ROSTER.map((p) => p.turnRateMult - 1));
const MAX_HELM_SPD_BONUS = Math.max(0.01, ...HELMSMAN_ROSTER.map((p) => p.maxThrottleMult - 1));
const MAX_HELM_REACT = Math.max(...HELMSMAN_ROSTER.map((p) => p.reactionDelaySec));
const MIN_HELM_REACT = Math.min(...HELMSMAN_ROSTER.map((p) => p.reactionDelaySec));
const MAX_SONAR_BONUS = Math.max(0.01, ...SONAR_ROSTER.map((p) => p.rangeMult - 1));
const MAX_TORP_BONUS = Math.max(0.01, ...TORPEDO_ROSTER.map((p) => 1 - p.reloadSecMult));

const pct01 = (v: number) => Math.max(0, Math.min(100, Math.round(v * 100)));

export function getRosterForRole(role: CrewRole): readonly AnyCrewProfile[] {
  if (role === 'sonar') return SONAR_ROSTER;
  if (role === 'torpedo') return TORPEDO_ROSTER;
  return HELMSMAN_ROSTER;
}

function getStatLines(profile: AnyCrewProfile): StatLine[] {
  if (profile.role === 'helmsman') {
    const p = profile as HelmsmanProfile;
    const reactSpan = Math.max(0.01, MAX_HELM_REACT - MIN_HELM_REACT);
    return [
      { label: 'Dodge', value: `${Math.round(p.evadeChance * 100)}%`, pct: pct01(p.evadeChance / MAX_HELM_EVADE) },
      { label: 'Turn Speed', value: `+${Math.round((p.turnRateMult - 1) * 100)}%`, pct: pct01((p.turnRateMult - 1) / MAX_HELM_TURN_BONUS) },
      { label: 'Max Speed', value: `+${Math.round((p.maxThrottleMult - 1) * 100)}%`, pct: pct01((p.maxThrottleMult - 1) / MAX_HELM_SPD_BONUS) },
      { label: 'Reaction', value: `${p.reactionDelaySec}s`, pct: pct01((MAX_HELM_REACT - p.reactionDelaySec) / reactSpan) },
    ];
  }
  if (profile.role === 'sonar') {
    const p = profile as SonarProfile;
    return [
      { label: 'Range', value: `+${Math.round((p.rangeMult - 1) * 100)}%`, pct: pct01((p.rangeMult - 1) / MAX_SONAR_BONUS) },
      { label: 'Signal', value: p.clutterReduce ? 'Low Noise' : 'Standard', pct: p.clutterReduce ? 100 : 0 },
    ];
  }
  const p = profile as TorpedoMateProfile;
  const bonus = 1 - p.reloadSecMult;
  return [
    { label: 'Reload Speed', value: bonus > 0 ? `+${Math.round(bonus * 100)}%` : '+0%', pct: pct01(bonus / MAX_TORP_BONUS) },
    { label: 'Cycle Time', value: `${Math.round(p.reloadSecMult * 100)}%`, pct: pct01(bonus / MAX_TORP_BONUS) },
  ];
}

export function renderCrewCardHtml(
  profile: AnyCrewProfile,
  owned: boolean,
  equipped: boolean,
  balance: number,
): string {
  const canAfford = balance >= profile.costCoins;
  let btnLabel = `Buy · ${profile.costCoins}`;
  let btnClass = canAfford
    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold cursor-pointer'
    : 'bg-slate-800/85 border border-slate-600/50 text-slate-400 font-medium cursor-pointer';
  let disabledAttr = '';

  if (equipped) {
    btnLabel = 'Equipped';
    btnClass = 'bg-cyan-500/20 border border-cyan-300/55 text-cyan-100 font-display font-bold cursor-default';
    disabledAttr = 'disabled';
  } else if (owned) {
    btnLabel = 'Equip';
    btnClass = 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold cursor-pointer';
  }

  const cardBorder = equipped
    ? 'border-cyan-300/55 bg-[#082032]/92'
    : 'border-[rgba(140,200,230,0.22)] bg-[#051523]/88';

  const statsHtml = getStatLines(profile)
    .map(
      (s) => `
        <div class="space-y-0.5">
          <div class="flex items-center justify-between text-[10px] sm:text-[11px] leading-tight">
            <span class="text-slate-300 uppercase tracking-wide">${s.label}</span>
            <span class="font-telemetry font-semibold text-white">${s.value}</span>
          </div>
          <div class="relative h-[5px] rounded-[2px] bg-slate-950/90 border border-slate-700/40 overflow-hidden">
            <div class="h-full rounded-[1px] ${equipped ? 'bg-cyan-300' : 'bg-cyan-400/80'}" style="width:${s.pct}%"></div>
          </div>
        </div>`,
    )
    .join('');

  return `
    <div class="flex flex-col h-full min-h-0 p-2 sm:p-2.5 rounded-[4px] border ${cardBorder}">
      <div class="flex-1 min-h-0 space-y-1.5 sm:space-y-2">
        <div class="flex items-center justify-between gap-1.5 border-b border-slate-700/50 pb-1">
          <div class="font-display text-xs sm:text-sm font-bold text-white uppercase tracking-wide leading-tight truncate">${profile.name}</div>
          <span class="text-[9px] font-telemetry uppercase tracking-wider px-1.5 py-0.5 rounded-[2px] bg-slate-950/85 border border-slate-700/50 text-slate-300 shrink-0">${equipped ? 'Active' : owned ? 'Owned' : `${profile.costCoins}`}</span>
        </div>
        <div class="space-y-1 sm:space-y-1.5">${statsHtml}</div>
      </div>
      <div class="mt-auto shrink-0 pt-2">
        <button type="button" data-crew-action="${profile.id}" ${disabledAttr} class="w-full min-h-[36px] sm:min-h-[38px] px-2 rounded-[3px] text-[11px] sm:text-xs uppercase tracking-wider transition-colors whitespace-nowrap ${btnClass}">
          ${btnLabel}
        </button>
      </div>
    </div>`;
}
