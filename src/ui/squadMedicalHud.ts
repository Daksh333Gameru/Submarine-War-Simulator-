import { createResourceTracker } from '../game/resourceTracker.ts';
import { getHealthBarColor } from './plainLabels.ts';
import type { MedicalMember } from '../game/medicalSystem.ts';

export interface SquadMedicalHudState {
  suppressOverlay: boolean; // menu, cutscene, periscope, orders, victory/defeat
  combatMode: boolean;      // true in Sub Defense FPS / Raid or Deck Hijack
  squad: readonly MedicalMember[];
  beltMedkits: number;
  beltBandages: number;
  bandage01: number;        // > 0 when actively wrapping bandage
  revive01: number;         // > 0 when player or AI is reviving player/target
  reviveLabel: string;      // e.g. "Reviving Driver..."
  healPulse: number;        // 0..1 green-teal edge pulse
  toastText: string;
  contextPrompt: string;    // "[E] First Aid Box · Medkits: 2 · Bandages: 4" or "[E] Revive Driver (Hold)"
  contextSub: string;
  isRevivePrompt?: boolean;
  rescuerText: string;      // e.g. "↑ Driver coming to help · 7m"
  noMedkitsWarn: boolean;
}

export interface SquadMedicalHudCallbacks {
  onBandage: () => void;
  onCallHelp: () => void;
  onContextTap: () => void;
  onContextHold: (on: boolean) => void;
  onReviveHold?: (on: boolean) => void;
}

const RING_CIRC = 2 * Math.PI * 25;
const ROLE_ICONS = [
  '<path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4z" fill="currentColor"/>',
  '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 12l4.5-4.5" stroke="currentColor" stroke-width="2"/>',
  '<path d="M4 12h16M15 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/>',
];

/** Zero-clutter Squad Medical HUD (mobile landscape 360-450px + PC safe). */
export function createSquadMedicalHud(parentEl: HTMLElement, cb: SquadMedicalHudCallbacks) {
  const rt = createResourceTracker();
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[26] select-none';
  root.innerHTML = `
    <div data-sm-heal class="pointer-events-none fixed inset-0 opacity-0 transition-opacity duration-100" style="box-shadow:inset 0 0 85px 22px rgba(20,184,166,0.52);"></div>
    <div data-sm-knock-vig class="pointer-events-none fixed inset-0 opacity-0 transition-opacity duration-150" style="background:radial-gradient(ellipse at center,rgba(0,0,0,0) 40%,rgba(90,14,18,0.68) 100%);box-shadow:inset 0 0 90px 26px rgba(153,27,27,0.7);"></div>

    <div data-sm-strip class="hidden fixed top-[max(2.9rem,calc(env(safe-area-inset-top)+2.5rem))] left-[max(0.55rem,env(safe-area-inset-left))] flex flex-col gap-[3px] w-[142px]">
      ${[0, 1, 2, 3].map((i) => `
        <div data-sm-row="${i}" class="flex items-center gap-1.5 px-1.5 py-[2px] rounded-[4px] bg-[#04111d]/78 border border-slate-400/25">
          <svg viewBox="0 0 24 24" class="w-3 h-3 shrink-0 text-cyan-200">${ROLE_ICONS[i]}</svg>
          <span class="text-[11px] leading-none font-display font-bold text-slate-100 w-[46px] truncate" data-sm-name="${i}">You</span>
          <div data-sm-track="${i}" class="flex-1 h-[5px] rounded-full bg-slate-950/90 overflow-hidden">
            <div data-sm-bar="${i}" class="h-full bg-emerald-400 transition-[width] duration-100" style="width:100%"></div>
          </div>
          <span data-sm-badge="${i}" class="hidden text-[11px] leading-none font-display font-bold text-red-200 bg-red-800/90 px-1 rounded-[2px] animate-pulse whitespace-nowrap">24s</span>
        </div>
      `).join('')}
    </div>

    <div data-sm-ring class="hidden fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1">
      <svg width="64" height="64" viewBox="0 0 64 64" class="-rotate-90 drop-shadow">
        <circle cx="32" cy="32" r="25" fill="rgba(4,17,29,0.55)" stroke="rgba(148,163,184,0.35)" stroke-width="5"/>
        <circle data-sm-arc cx="32" cy="32" r="25" fill="none" stroke="#2dd4bf" stroke-width="5" stroke-linecap="round" stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${RING_CIRC.toFixed(2)}"/>
      </svg>
      <span data-sm-ring-lbl class="px-2 py-0.5 rounded-[3px] bg-[#04111d]/90 border border-teal-300/50 font-display text-[11px] font-bold text-teal-100 whitespace-nowrap">Bandaging...</span>
    </div>

    <button type="button" data-sm-ctx class="pointer-events-auto hidden fixed left-1/2 bottom-[max(4.5rem,calc(env(safe-area-inset-bottom)+4.1rem))] -translate-x-1/2 min-h-[40px] px-3.5 rounded-lg bg-[#051a2a]/94 border border-emerald-300/75 shadow-xl cursor-pointer flex flex-col items-center justify-center">
      <span data-sm-ctx-main class="font-display text-xs font-bold text-emerald-100 whitespace-nowrap">[E] First Aid Box</span>
      <span data-sm-ctx-sub class="hidden font-telemetry text-[11px] text-slate-200 whitespace-nowrap"></span>
    </button>

    <div data-sm-belt class="pointer-events-auto hidden fixed left-[max(7.6rem,calc(env(safe-area-inset-left)+7.1rem))] bottom-[max(0.95rem,env(safe-area-inset-bottom))] flex items-center gap-2">
      <button type="button" data-sm-bandage class="min-h-[36px] px-3 rounded-full bg-[#041522]/90 border border-teal-300/60 font-display text-[11px] font-bold text-teal-100 cursor-pointer flex items-center gap-1.5 shadow-lg whitespace-nowrap">
        <span class="text-teal-300">+</span><span data-sm-bd-txt>Bandage (0)</span><span data-sm-bd-key class="text-slate-300 text-[11px]">[H]</span>
      </button>
      <button type="button" data-sm-medkit class="min-h-[36px] px-3 rounded-full bg-[#041522]/85 border border-red-300/45 font-display text-[11px] font-bold text-red-100 flex items-center gap-1.5 shadow-lg whitespace-nowrap cursor-pointer">
        <span class="text-red-400">+</span><span data-sm-mk-txt>Medkit (0)</span>
      </button>
    </div>

    <div data-sm-knock class="pointer-events-auto hidden fixed left-1/2 bottom-[max(5.8rem,calc(env(safe-area-inset-bottom)+5.4rem))] -translate-x-1/2 flex flex-col items-center gap-1.5">
      <div data-sm-rescuer class="hidden px-2.5 py-0.5 rounded-[4px] bg-[#041522]/92 border border-cyan-300/65 font-display text-[11px] font-bold text-cyan-100 whitespace-nowrap"></div>
      <div class="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#2a0a0e]/94 border border-red-400/80 shadow-2xl">
        <span data-sm-knock-txt class="font-display text-xs font-bold text-red-100 tabular-nums whitespace-nowrap">KNOCKED · 30s</span>
        <button type="button" data-sm-help class="min-h-[34px] px-3 rounded-[5px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[11px] font-bold uppercase cursor-pointer whitespace-nowrap">[E] Call for Help</button>
      </div>
    </div>

    <div data-sm-toast class="hidden fixed left-1/2 top-[max(5.6rem,calc(env(safe-area-inset-top)+5.1rem))] -translate-x-1/2 px-3 py-1 rounded-[4px] bg-[#041522]/94 border border-emerald-300/65 font-display text-[11px] font-bold text-emerald-100 shadow-lg whitespace-nowrap"></div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
  const healEl = q('[data-sm-heal]'), vigEl = q('[data-sm-knock-vig]'), stripEl = q('[data-sm-strip]');
  const rows = [0, 1, 2, 3].map((i) => ({ row: q(`[data-sm-row="${i}"]`), name: q(`[data-sm-name="${i}"]`), track: q(`[data-sm-track="${i}"]`), bar: q(`[data-sm-bar="${i}"]`), badge: q(`[data-sm-badge="${i}"]`) }));
  const ringEl = q('[data-sm-ring]'), arcEl = q('[data-sm-arc]') as unknown as SVGCircleElement, ringLbl = q('[data-sm-ring-lbl]');
  const ctxBtn = q('[data-sm-ctx]'), ctxMain = q('[data-sm-ctx-main]'), ctxSub = q('[data-sm-ctx-sub]');
  const beltEl = q('[data-sm-belt]'), bdBtn = q('[data-sm-bandage]') as HTMLButtonElement, bdTxt = q('[data-sm-bd-txt]'), bdKey = q('[data-sm-bd-key]');
  const mkBtn = q('[data-sm-medkit]') as HTMLButtonElement, mkTxt = q('[data-sm-mk-txt]');
  const knockEl = q('[data-sm-knock]'), knockTxt = q('[data-sm-knock-txt]'), helpBtn = q('[data-sm-help]'), rescuerEl = q('[data-sm-rescuer]'), toastEl = q('[data-sm-toast]');

  let isPc = typeof document !== 'undefined' && document.documentElement?.dataset.inputMode === 'pc';
  let lastIsRevive = false, prevHps = [100, 100, 100, 100], settleUntil = 0;
  const syncPcHints = () => { bdKey.classList.toggle('hidden', !isPc); helpBtn.textContent = isPc ? '[E] Call for Help' : 'Call for Help'; };
  const releaseHolds = () => { cb.onReviveHold?.(false); cb.onContextHold(false); };
  rt.listen(window, 'pelagic:inputmode', ((e: CustomEvent) => { isPc = e.detail === 'pc'; syncPcHints(); }) as EventListener);
  rt.listen(bdBtn, 'pointerdown', (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); cb.onBandage(); });
  rt.listen(helpBtn, 'pointerdown', (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); cb.onCallHelp(); });
  rt.listen(ctxBtn, 'pointerdown', (e) => {
    if (e.cancelable) e.preventDefault(); e.stopPropagation();
    if (lastIsRevive) cb.onReviveHold?.(true); else { cb.onContextHold(true); cb.onContextTap(); }
  });
  rt.listen(mkBtn, 'pointerdown', (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation(); if (lastIsRevive) cb.onReviveHold?.(true); });
  rt.listen(window, 'pointerup', releaseHolds); rt.listen(window, 'pointercancel', releaseHolds);
  syncPcHints();

  function update(st: SquadMedicalHudState) {
    if (st.suppressOverlay) { root.classList.add('hidden'); return; }
    root.classList.remove('hidden');
    lastIsRevive = Boolean(st.isRevivePrompt);
    const now = performance.now(), p = st.squad[0];
    let changedHp = false;
    for (let i = 0; i < 4; i++) { const h = Math.round(st.squad[i].hp); if (Math.abs(h - prevHps[i]) >= 1) { prevHps[i] = h; changedHp = true; } }
    const anyDowned = st.squad.some((m) => m.downed && !m.bledOut);
    if (st.combatMode || anyDowned || changedHp || st.bandage01 > 0 || st.revive01 > 0) settleUntil = now + 5000;
    const showStrip = st.combatMode || anyDowned || now < settleUntil;
    stripEl.classList.toggle('hidden', !showStrip);
    if (showStrip) {
      for (let i = 0; i < 4; i++) {
        const m = st.squad[i], r = rows[i]; r.name.textContent = m.label;
        if (m.bledOut) {
          r.track.classList.add('hidden'); r.badge.classList.remove('hidden', 'animate-pulse');
          r.badge.textContent = 'KIA'; r.badge.className = 'text-[10px] leading-none font-display font-bold text-slate-300 bg-slate-800/95 px-1 py-[1px] rounded-[2px] whitespace-nowrap';
          r.row.style.borderColor = 'rgba(100,116,139,0.5)'; r.row.style.opacity = '0.45';
        } else if (m.downed) {
          r.track.classList.add('hidden'); r.badge.classList.remove('hidden');
          r.badge.textContent = `${Math.ceil(m.bleedoutSec)}s`; r.badge.className = 'text-[11px] leading-none font-display font-bold text-red-200 bg-red-800/90 px-1 rounded-[2px] animate-pulse whitespace-nowrap';
          r.row.style.borderColor = 'rgba(248,113,113,0.85)'; r.row.style.opacity = '1';
        } else {
          r.track.classList.remove('hidden'); r.badge.classList.add('hidden');
          const pct = Math.max(0, Math.min(100, Math.round(m.hp)));
          r.bar.style.width = `${pct}%`; r.bar.style.backgroundColor = getHealthBarColor(pct);
          r.row.style.borderColor = 'rgba(148,163,184,0.28)'; r.row.style.opacity = '1';
        }
      }
    }

    healEl.style.opacity = st.healPulse > 0.02 ? (st.healPulse * 0.85).toFixed(2) : '0';
    const knocked = p.downed || p.bledOut;
    vigEl.style.opacity = knocked ? (0.68 + Math.sin(now * 0.008) * 0.22).toFixed(2) : '0';

    const showRing = st.bandage01 > 0 || st.revive01 > 0;
    ringEl.classList.toggle('hidden', !showRing);
    if (showRing) {
      const prog = st.revive01 > 0 ? st.revive01 : st.bandage01;
      arcEl.style.strokeDashoffset = (RING_CIRC * (1 - prog)).toFixed(2);
      arcEl.setAttribute('stroke', st.revive01 > 0 ? '#34d399' : '#2dd4bf');
      ringLbl.textContent = st.revive01 > 0 ? st.reviveLabel : 'Bandaging...';
    }

    const showBelt = st.combatMode && !knocked;
    beltEl.classList.toggle('hidden', !showBelt);
    if (showBelt) {
      bdTxt.textContent = `Bandage (${st.beltBandages})`; mkTxt.textContent = `Medkit (${st.beltMedkits})`;
      bdBtn.style.opacity = st.beltBandages > 0 ? '1' : '0.45';
      mkBtn.style.opacity = st.beltMedkits > 0 ? '1' : '0.45';
      mkBtn.classList.toggle('ring-2', lastIsRevive && st.beltMedkits > 0);
      mkBtn.classList.toggle('ring-emerald-300', lastIsRevive && st.beltMedkits > 0);
      bdBtn.classList.toggle('animate-pulse', st.beltBandages > 0 && p.hp < 40);
    }

    const showCtx = !knocked && Boolean(st.contextPrompt);
    ctxBtn.classList.toggle('hidden', !showCtx);
    if (showCtx) {
      ctxMain.textContent = isPc ? st.contextPrompt : st.contextPrompt.replace('[E] ', '');
      ctxSub.classList.toggle('hidden', !st.contextSub); if (st.contextSub) ctxSub.textContent = st.contextSub;
    }

    knockEl.classList.toggle('hidden', !knocked);
    if (knocked) {
      knockTxt.textContent = st.noMedkitsWarn ? `KNOCKED · ${Math.ceil(p.bleedoutSec)}s · No Medkits` : `KNOCKED · ${Math.ceil(p.bleedoutSec)}s`;
      rescuerEl.classList.toggle('hidden', !st.rescuerText); if (st.rescuerText) rescuerEl.textContent = st.rescuerText;
    }
    toastEl.classList.toggle('hidden', !st.toastText); if (st.toastText) toastEl.textContent = st.toastText;
  }

  function reset() {
    root.classList.add('hidden'); lastIsRevive = false; settleUntil = 0; prevHps = [100, 100, 100, 100];
    healEl.style.opacity = '0'; vigEl.style.opacity = '0'; stripEl.classList.add('hidden'); ringEl.classList.add('hidden');
    ctxBtn.classList.add('hidden'); beltEl.classList.add('hidden'); knockEl.classList.add('hidden'); toastEl.classList.add('hidden');
  }
  function dispose() { rt.disposeAll(); root.remove(); }
  return { update, reset, dispose };
}

export type SquadMedicalHud = ReturnType<typeof createSquadMedicalHud>;
