import { safeStorage } from '../utils/safeStorage.js';

const TUTORIAL_KEY = 'sws_tutorial_done';

const STEPS = [
  { id: 'scope', title: 'Check Periscope', hint: 'Use the periscope and spot a ship.' },
  { id: 'fire', title: 'Fire at Ship', hint: 'Line up the lead pip and launch.' },
  { id: 'dive', title: 'Go Deep', hint: 'Dive below 8m to break contact.' },
  { id: 'helm', title: 'Helm or Evade', hint: 'Take Helm or toggle Evade.' },
] as const;

export interface TutorialContext {
  station: string;
  depth: number;
  lockedTarget: boolean;
  evadeActive: boolean;
}

/**
 * Top-layer optional 4-step naval tutorial (z-[45] above periscope vignette).
 * Renders a compact tactical objective strip, inline Skip Tutorial button,
 * dynamic pulsing spotlight ring over the relevant HUD control, and emerald
 * checkmark pop on step completion.
 */
export function createTutorialFlow(parentEl: HTMLElement) {
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-[45] hidden';
  root.innerHTML = `
    <div data-tut-spotlight class="pointer-events-none fixed hidden tac-spotlight"></div>
    <div data-tut-card class="pointer-events-auto fixed top-[max(3.1rem,calc(env(safe-area-inset-top)+2.7rem))] left-[max(0.65rem,env(safe-area-inset-left))] flex items-center gap-2 max-w-[min(86vw,340px)] px-2.5 py-1.5 tac-panel text-slate-100 border-l-2 border-l-cyan-300">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span data-tut-step class="font-display text-[11px] font-bold uppercase tracking-[0.06em] text-cyan-200 whitespace-nowrap">1/4 · Check Periscope</span>
          <span data-tut-check class="hidden inline-flex items-center justify-center w-4 h-4 rounded-[2px] bg-emerald-500/25 border border-emerald-300/70 text-[10px] font-bold text-emerald-200 tac-check-pop">&#10003;</span>
        </div>
        <div data-tut-hint class="font-telemetry text-[10px] text-slate-200/90 leading-tight truncate">Use the periscope and spot a ship.</div>
      </div>
      <button type="button" data-tut-skip class="pointer-events-auto min-h-[28px] px-2 rounded-[3px] bg-slate-900/85 hover:bg-slate-800 border border-[rgba(140,200,230,0.28)] text-[10px] font-display font-bold uppercase tracking-wider text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
        Skip
      </button>
    </div>
  `;
  parentEl.appendChild(root);

  const cardEl = root.querySelector('[data-tut-card]') as HTMLElement;
  const spotEl = root.querySelector('[data-tut-spotlight]') as HTMLElement;
  const stepEl = root.querySelector('[data-tut-step]') as HTMLElement;
  const checkEl = root.querySelector('[data-tut-check]') as HTMLElement;
  const hintEl = root.querySelector('[data-tut-hint]') as HTMLElement;
  const skipBtn = root.querySelector('[data-tut-skip]') as HTMLButtonElement;

  let active = false;
  let stepIdx = 0;
  let checkHold = 0;
  let spotTick = 0;
  let firedTorpedo = false;
  let usedHelmOrEvade = false;

  const isDone = () => safeStorage.getItem(TUTORIAL_KEY) === 'true';

  function visibleEl(sel: string): Element | null {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    let cur: Element | null = el;
    while (cur && cur !== document.body) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return null;
      cur = cur.parentElement;
    }
    return el;
  }

  function findSpotlightEl(stepId: string, ctx: TutorialContext): Element | null {
    if (stepId === 'scope') return visibleEl('[data-station-prompt]');
    if (stepId === 'fire') {
      if (ctx.station === 'periscope') {
        return ctx.lockedTarget ? visibleEl('[data-scope-fire]') : visibleEl('[data-reticle-ring]');
      }
      return visibleEl('[data-station-prompt]');
    }
    if (stepId === 'dive') {
      if (ctx.station === 'periscope') return visibleEl('[data-scope-surface]') || visibleEl('[data-scope-dep]');
      return visibleEl('[data-depth-track]') || visibleEl('[data-ord="depth_12"]') || visibleEl('[data-crew-prompt]');
    }
    return visibleEl('[data-evade-btn]') || visibleEl('[data-ord="take_helm"]') || visibleEl('[data-crew-prompt]') || visibleEl('[data-station-prompt]');
  }

  function syncSpotlight(ctx: TutorialContext) {
    if (!active || checkHold > 0) { spotEl.classList.add('hidden'); return; }
    const target = findSpotlightEl(STEPS[stepIdx].id, ctx);
    if (!target) { spotEl.classList.add('hidden'); return; }
    const r = target.getBoundingClientRect();
    const pad = 6;
    spotEl.style.left = `${Math.round(r.left - pad)}px`;
    spotEl.style.top = `${Math.round(r.top - pad)}px`;
    spotEl.style.width = `${Math.round(r.width + pad * 2)}px`;
    spotEl.style.height = `${Math.round(r.height + pad * 2)}px`;
    spotEl.classList.remove('hidden');
  }

  function render() {
    if (!active) { root.classList.add('hidden'); spotEl.classList.add('hidden'); return; }
    const s = STEPS[stepIdx];
    const doneNow = checkHold > 0;
    root.classList.remove('hidden');
    stepEl.textContent = `${stepIdx + 1}/${STEPS.length} · ${s.title}`;
    hintEl.textContent = doneNow ? 'Complete!' : s.hint;
    checkEl.classList.toggle('hidden', !doneNow);
    cardEl.classList.toggle('border-l-emerald-400', doneNow);
    cardEl.classList.toggle('border-l-cyan-300', !doneNow);
    if (doneNow) spotEl.classList.add('hidden');
  }

  function finish() {
    active = false;
    checkHold = 0;
    safeStorage.setItem(TUTORIAL_KEY, 'true');
    root.classList.add('hidden');
    spotEl.classList.add('hidden');
  }

  function startReset() {
    active = true;
    stepIdx = 0;
    checkHold = 0;
    spotTick = 0;
    firedTorpedo = false;
    usedHelmOrEvade = false;
    render();
  }

  function startIfFirstRun() { if (!isDone()) startReset(); }
  function replay() { safeStorage.setItem(TUTORIAL_KEY, 'false'); startReset(); }
  function markFired() { firedTorpedo = true; }
  function markHelmOrEvade() { usedHelmOrEvade = true; }
  function hide() { active = false; root.classList.add('hidden'); spotEl.classList.add('hidden'); }

  function update(dt: number, ctx: TutorialContext) {
    if (!active) return;
    if (checkHold > 0) {
      checkHold -= dt;
      if (checkHold <= 0) {
        stepIdx++;
        if (stepIdx >= STEPS.length) { finish(); return; }
        render();
      }
      return;
    }
    const id = STEPS[stepIdx].id;
    const completed =
      (id === 'scope' && (ctx.station === 'periscope' || ctx.lockedTarget)) ||
      (id === 'fire' && firedTorpedo) ||
      (id === 'dive' && ctx.depth > 8.1) ||
      (id === 'helm' && (usedHelmOrEvade || ctx.station === 'helm' || ctx.evadeActive));

    if (completed) {
      checkHold = 0.85;
      render();
      return;
    }
    spotTick -= dt;
    if (spotTick <= 0) { spotTick = 0.14; syncSpotlight(ctx); }
  }

  const onSkip = (e: Event) => { e.preventDefault(); e.stopPropagation(); finish(); };
  skipBtn.addEventListener('click', onSkip);

  return {
    startIfFirstRun,
    replay,
    hide,
    markFired,
    markHelmOrEvade,
    update,
    isActive: () => active,
    dispose() {
      skipBtn.removeEventListener('click', onSkip);
      root.remove();
    },
  };
}
