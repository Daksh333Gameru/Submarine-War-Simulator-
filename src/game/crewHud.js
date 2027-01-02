/**
 * Lightweight naval crew dialogue overlay & compact mobile-landscape Command Helmsman menu:
 * - Top-center tactical dialogue bubble (auto-hides, non-blocking)
 * - Compact semi-transparent Command Helmsman panel with live status header,
 *   Speed / Depth / Orders / Bottom rows and dynamic active-state highlights
 * - Compact Torpedo Mate tube armed-status card
 */
const BASE_BTN = 'min-h-[30px] sm:min-h-[32px] px-1.5 rounded-lg border text-[10px] sm:text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors';
const clsSpeed = (on) => `${BASE_BTN} ${on ? 'bg-amber-400/35 border-amber-300 text-amber-50 ring-1 ring-amber-300/60' : 'bg-slate-800/80 hover:bg-slate-700/85 border-slate-600/60 text-slate-200'}`;
const clsDepth = (on) => `${BASE_BTN} ${on ? 'bg-cyan-400/35 border-cyan-300 text-cyan-50 ring-1 ring-cyan-300/60' : 'bg-slate-800/80 hover:bg-slate-700/85 border-slate-600/60 text-slate-200'}`;
const clsOrder = (on, tone = 'emerald') => `${BASE_BTN} ${on
  ? (tone === 'evade' ? 'bg-rose-500/40 border-rose-300 text-rose-50 ring-1 ring-rose-300/70' : 'bg-emerald-500/35 border-emerald-300 text-emerald-50 ring-1 ring-emerald-300/60')
  : 'bg-slate-800/80 hover:bg-slate-700/85 border-slate-600/60 text-slate-200'}`;

export function createCrewHud(parentEl, callbacks = {}) {
  const { onHelmOrder, onTakeHelm, onCloseMenu } = callbacks;
  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-30 hud-safe-inset';
  root.innerHTML = `
    <div data-crew-bubble class="hidden opacity-0 pointer-events-none fixed top-[max(4.8rem,calc(env(safe-area-inset-top)+4.3rem))] left-1/2 -translate-x-1/2 z-[25] max-w-[min(78vw,460px)] px-3 py-1 rounded-[4px] bg-[#030c14]/88 border border-cyan-300/35 text-center transition-opacity duration-200">
      <span data-crew-speaker class="font-display text-[11px] font-bold text-cyan-200 mr-1.5">Radar:</span>
      <span data-crew-text class="font-telemetry text-[11px] text-slate-100/95"></span>
    </div>

    <div data-helm-menu class="hidden pointer-events-auto fixed bottom-[max(4.1rem,calc(env(safe-area-inset-bottom)+3.7rem))] left-1/2 -translate-x-1/2 z-[45] w-[min(95vw,420px)] p-2.5 rounded-2xl bg-[#051422]/94 border border-slate-300/25 shadow-2xl flex flex-col gap-1.5">
      <div class="flex flex-col items-center border-b border-slate-600/40 pb-1">
        <span class="text-[11px] font-display font-bold text-slate-100 leading-tight">Driver Orders</span>
        <span data-helm-status class="font-telemetry text-[11px] text-slate-300 truncate max-w-full leading-tight">Rookie Driver (Dodge 25%) · Direction 000° · Half Speed · Surface</span>
      </div>

      <div class="grid grid-cols-4 gap-1">
        <button type="button" data-ord="speed_stop" class="${clsSpeed(false)}">Stop (0%)</button>
        <button type="button" data-ord="speed_half" class="${clsSpeed(false)}">Half (50%)</button>
        <button type="button" data-ord="speed_full" class="${clsSpeed(false)}">Fast (80%)</button>
        <button type="button" data-ord="speed_flank" class="${clsSpeed(false)}">Max Speed</button>
      </div>

      <div class="grid grid-cols-3 gap-1">
        <button type="button" data-ord="depth_4" class="${clsDepth(false)}">Near Surface (4m)</button>
        <button type="button" data-ord="depth_12" class="${clsDepth(false)}">Hidden (12m)</button>
        <button type="button" data-ord="depth_24" class="${clsDepth(false)}">Deep (24m)</button>
      </div>

      <div class="grid grid-cols-3 gap-1">
        <button type="button" data-ord="turn_target" class="${clsOrder(false)}">Face Enemy</button>
        <button type="button" data-ord="evade_toggle" data-evade-btn class="${clsOrder(false, 'evade')}">Dodge (25%)</button>
        <button type="button" data-ord="hold_course" class="${clsOrder(false)}">Go Straight</button>
      </div>

      <div class="grid grid-cols-2 gap-1 pt-1 border-t border-slate-600/40">
        <button type="button" data-ord="take_helm" class="min-h-[32px] rounded-lg bg-cyan-500/25 hover:bg-cyan-400/35 border border-cyan-300/40 text-[11px] font-display font-bold text-cyan-50 cursor-pointer">Drive Submarine</button>
        <button type="button" data-ord="back" class="min-h-[32px] rounded-lg bg-slate-800/85 hover:bg-slate-700 border border-slate-500/35 text-[11px] font-medium text-slate-200 cursor-pointer">Close</button>
      </div>
    </div>

    <div data-torp-card class="hidden pointer-events-auto fixed bottom-[max(4.5rem,calc(env(safe-area-inset-bottom)+4.2rem))] left-1/2 -translate-x-1/2 z-[45] max-w-[min(94vw,520px)] px-3.5 py-2.5 rounded-xl bg-[#051422]/94 border border-slate-300/25 shadow-2xl flex flex-col items-center gap-1.5">
      <div class="text-[11px] font-display font-bold text-slate-100">Torpedo Tubes</div>
      <div data-torp-text class="font-telemetry text-[11px] sm:text-xs text-slate-100 text-center"></div>
      <button type="button" data-torp-close class="min-h-[30px] px-3.5 rounded-md bg-slate-800/85 hover:bg-slate-700 border border-slate-500/35 text-[11px] text-slate-200 cursor-pointer">Close</button>
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const els = {
    bubble: q('[data-crew-bubble]'), speaker: q('[data-crew-speaker]'), text: q('[data-crew-text]'),
    helmMenu: q('[data-helm-menu]'), helmStatus: q('[data-helm-status]'), evadeBtn: q('[data-evade-btn]'),
    torpCard: q('[data-torp-card]'), torpText: q('[data-torp-text]'), torpClose: q('[data-torp-close]'),
  };
  const ordBtns = {};
  root.querySelectorAll('button[data-ord]').forEach((b) => { ordBtns[b.dataset.ord] = b; });

  let bubbleTimer = 0, torpTimer = 0, menuOpen = false;
  const toneCls = {
    danger: 'border-red-400/50 text-red-200',
    warn: 'border-amber-300/45 text-amber-200',
    torp: 'border-emerald-300/45 text-emerald-200',
    helm: 'border-cyan-300/40 text-cyan-200',
    info: 'border-slate-300/25 text-slate-200',
  };

  function showCallout(speaker, text, tone = 'info', duration = 3.5) {
    const [, sCls] = (toneCls[tone] || toneCls.info).split(' ');
    els.speaker.className = `font-display text-[11px] font-bold ${sCls} mr-1.5`;
    els.speaker.textContent = `${speaker}:`;
    els.text.textContent = text;
    els.bubble.classList.remove('hidden');
    requestAnimationFrame(() => { els.bubble.classList.remove('opacity-0'); els.bubble.classList.add('opacity-100'); });
    bubbleTimer = duration;
  }

  function syncHelmStatus(st) {
    if (!st) return;
    const kia = Boolean(st.driverKia);
    els.helmStatus.textContent = kia ? 'Driver KIA — Drive Manually' : st.statusLine;
    els.helmStatus.className = kia ? 'font-telemetry text-[11px] font-bold text-red-300 truncate max-w-full leading-tight' : 'font-telemetry text-[11px] text-slate-300 truncate max-w-full leading-tight';
    els.evadeBtn.textContent = `Dodge (${st.evadePct}%)${st.evadeActive ? ' ON' : ''}`;
    const thr = st.targetThrottle;
    ordBtns.speed_stop.className = clsSpeed(Math.abs(thr) <= 0.05);
    ordBtns.speed_half.className = clsSpeed(Math.abs(thr - 0.5) < 0.12);
    ordBtns.speed_full.className = clsSpeed(Math.abs(thr - 0.8) < 0.1);
    ordBtns.speed_flank.className = clsSpeed(thr >= 0.95);
    const dep = Math.round(st.targetDepth);
    ordBtns.depth_4.className = clsDepth(Math.abs(dep - 4) <= 1);
    ordBtns.depth_12.className = clsDepth(Math.abs(dep - 12) <= 1);
    ordBtns.depth_24.className = clsDepth(Math.abs(dep - 24) <= 1);
    ordBtns.turn_target.className = clsOrder(st.crewOrder === 'TARGET');
    ordBtns.evade_toggle.className = clsOrder(st.evadeActive, 'evade');
    ordBtns.hold_course.className = clsOrder(st.crewOrder === 'HOLD');
    for (const [k, btn] of Object.entries(ordBtns)) {
      if (k === 'take_helm' || k === 'back') continue;
      btn.disabled = kia; btn.style.opacity = kia ? '0.4' : '1';
    }
  }

  function setHelmMenuOpen(open) {
    menuOpen = Boolean(open);
    els.helmMenu.classList.toggle('hidden', !menuOpen);
    if (menuOpen) setTorpStatus(null);
  }

  function setTorpStatus(text) {
    const show = Boolean(text);
    els.torpCard.classList.toggle('hidden', !show);
    if (show) { els.torpText.textContent = text; torpTimer = 5.5; setHelmMenuOpen(false); }
    else torpTimer = 0;
  }

  const onMenuClick = (e) => {
    const btn = e.target.closest('button[data-ord]');
    if (!btn) return;
    e.stopPropagation();
    const ord = btn.dataset.ord;
    if (ord === 'back') { setHelmMenuOpen(false); if (onCloseMenu) onCloseMenu(); return; }
    if (ord === 'take_helm') { setHelmMenuOpen(false); if (onTakeHelm) onTakeHelm(); return; }
    if (onHelmOrder) onHelmOrder(ord);
  };
  const onTorpClose = (e) => { e.stopPropagation(); setTorpStatus(null); };

  els.helmMenu.addEventListener('click', onMenuClick);
  els.torpClose.addEventListener('click', onTorpClose);

  function tick(dt) {
    if (bubbleTimer > 0) {
      bubbleTimer -= dt;
      if (bubbleTimer <= 0.25) { els.bubble.classList.remove('opacity-100'); els.bubble.classList.add('opacity-0'); }
      if (bubbleTimer <= 0) els.bubble.classList.add('hidden');
    }
    if (torpTimer > 0) { torpTimer -= dt; if (torpTimer <= 0) els.torpCard.classList.add('hidden'); }
  }

  function reset() {
    bubbleTimer = 0; torpTimer = 0;
    els.bubble.classList.add('hidden', 'opacity-0'); els.bubble.classList.remove('opacity-100');
    setHelmMenuOpen(false);
    setTorpStatus(null);
  }

  function dispose() {
    els.helmMenu.removeEventListener('click', onMenuClick);
    els.torpClose.removeEventListener('click', onTorpClose);
    root.remove();
  }

  return {
    showCallout, syncHelmStatus, setHelmMenuOpen, isHelmMenuOpen: () => menuOpen,
    setTorpStatus, tick, reset, dispose,
  };
}
