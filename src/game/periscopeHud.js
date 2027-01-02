/**
 * Tactical dark-glass submarine periscope optics & HUD overlay (pure HTML/SVG/CSS).
 * Features thin crisp crosshair lines, optional hollow-diamond aim lead pip on
 * locked moving ships, sleek bottom-left Zoom/Exit controls, and angled tactical
 * Fire Torpedo trigger with integrated glowing tube-status bars.
 */
export function createPeriscopeHud(parentEl, options = {}) {
  const { onExit, onToggleZoom, onFireTorpedo, onFireMissile, onRequestRise, onToggleDive } = options;

  const root = document.createElement('div');
  root.className = 'pointer-events-none fixed inset-0 z-30 hidden overflow-hidden select-none';
  root.innerHTML = `
    <div data-scope-tint class="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300" style="background: radial-gradient(circle at 50% 42%, rgba(12,72,88,0.45), rgba(4,28,40,0.74));">
      <span class="absolute left-[22%] top-[68%] w-2 h-2 rounded-full bg-cyan-200/28"></span>
      <span class="absolute left-[31%] top-[54%] w-1.5 h-1.5 rounded-full bg-cyan-100/22"></span>
      <span class="absolute left-[68%] top-[60%] w-2.5 h-2.5 rounded-full bg-cyan-200/22"></span>
      <span class="absolute left-[74%] top-[44%] w-1.5 h-1.5 rounded-full bg-cyan-100/25"></span>
    </div>
    <div class="pointer-events-none absolute inset-0" style="background: radial-gradient(circle at 50% 50%, transparent 0%, transparent 40%, rgba(2,10,16,0.66) 51%, rgba(1,5,9,0.96) 63%, #010509 100%);"></div>

    <svg class="pointer-events-none absolute inset-0 w-full h-full" viewBox="0 0 1000 562" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <circle cx="500" cy="281" r="248" fill="none" stroke="rgba(140,200,230,0.42)" stroke-width="1.2" />
      <circle cx="500" cy="281" r="242" fill="none" stroke="rgba(140,200,230,0.16)" stroke-width="0.9" stroke-dasharray="3 12" />
      <line x1="258" y1="281" x2="480" y2="281" stroke="rgba(165,243,252,0.52)" stroke-width="1" />
      <line x1="520" y1="281" x2="742" y2="281" stroke="rgba(165,243,252,0.52)" stroke-width="1" />
      <line x1="500" y1="54" x2="500" y2="262" stroke="rgba(165,243,252,0.42)" stroke-width="1" />
      <line x1="500" y1="300" x2="500" y2="508" stroke="rgba(165,243,252,0.42)" stroke-width="1" />
      <circle data-reticle-ring cx="500" cy="281" r="11" fill="none" stroke="rgba(165,243,252,0.68)" stroke-width="1.1" />
      <circle cx="500" cy="281" r="1.8" fill="rgba(165,243,252,0.9)" />
      ${[-120, -60, 60, 120].map((dx) => `<line x1="${500 + dx}" y1="276" x2="${500 + dx}" y2="286" stroke="rgba(165,243,252,0.48)" stroke-width="1" />`).join('')}
    </svg>

    <div data-scope-lead class="pointer-events-none hidden fixed -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5" aria-hidden="true">
      <div class="w-full h-full rotate-45 border border-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.55)]"></div>
    </div>

    <div class="pointer-events-none fixed top-[max(0.45rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
      <div class="flex items-center gap-2.5 px-3 py-1 tac-panel font-telemetry text-[11px] text-slate-100 whitespace-nowrap">
        <span data-scope-brg class="font-semibold text-white">Direction 000°</span>
        <span data-scope-rel class="hidden">000°</span>
        <span class="text-slate-600/80">|</span>
        <span class="text-slate-300">Depth: <span data-scope-dep class="text-amber-300 font-semibold">0.0m</span></span>
      </div>
      <div data-scope-lock class="hidden flex flex-col items-center gap-1 px-2.5 py-1 rounded-[4px] bg-[#041320]/90 border border-amber-400/80 font-telemetry text-[11px] font-bold text-amber-200 whitespace-nowrap shadow-[0_0_10px_rgba(245,158,11,0.3)]">
        <span>Locked On · <span data-scope-dist class="text-red-300">0m</span></span>
        <div class="flex items-center gap-1.5">
          <div class="w-24 h-1.5 rounded-full bg-slate-950 border border-slate-500/60 overflow-hidden"><div data-scope-ehp-bar class="h-full bg-emerald-400" style="width:100%"></div></div>
          <span data-scope-ehp-pct class="text-[11px] tabular-nums text-emerald-300">100%</span>
        </div>
      </div>
      <div data-scope-msl class="hidden px-3 py-1 rounded-[4px] bg-amber-950/92 border border-amber-400/85 font-display text-[11px] font-bold text-amber-100 whitespace-nowrap animate-pulse"></div>
      <div data-scope-rhib class="hidden px-3 py-0.5 rounded-[4px] bg-[#1a0a0d]/92 border border-red-400/75 font-display text-[10px] sm:text-[11px] font-bold text-red-100 whitespace-nowrap shadow-lg"></div>
      <div data-scope-alert class="hidden px-3 py-0.5 rounded-[4px] bg-[#041320]/92 border border-cyan-300/50 font-telemetry text-[10px] sm:text-[11px] text-cyan-50 text-center max-w-[min(86vw,400px)] shadow-lg"></div>
    </div>
    <div data-scope-hit class="hidden pointer-events-none fixed left-1/2 top-[60%] -translate-x-1/2 px-3 py-1 rounded-[4px] bg-emerald-950/92 border border-emerald-400/85 font-display text-xs font-bold text-emerald-200 whitespace-nowrap shadow-lg z-[35]">HIT! -34%</div>

    <div data-scope-deep class="hidden opacity-0 pointer-events-none transition-opacity duration-300 fixed bottom-[max(1.1rem,calc(env(safe-area-inset-bottom)+0.9rem))] left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-2.5 py-1 tac-panel whitespace-nowrap">
      <span data-scope-deep-txt class="font-telemetry text-[11px] text-slate-100">Submerged · 14m</span>
      <span class="text-slate-500/70">|</span>
      <button type="button" data-scope-surface class="min-h-[28px] px-2.5 rounded-[3px] bg-cyan-500/22 hover:bg-cyan-400/32 border border-cyan-300/45 text-cyan-50 font-display text-[10px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap">
        Rise to 4m
      </button>
    </div>

    <div class="pointer-events-auto fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] left-[max(0.65rem,env(safe-area-inset-left))] flex flex-col gap-1.5">
      <button type="button" data-scope-dive class="min-h-[34px] px-3 tac-btn border-amber-300/50 text-[10px] sm:text-[11px] font-display font-bold text-amber-100 cursor-pointer whitespace-nowrap">
        Dive (14m)
      </button>
      <button type="button" data-scope-zoom class="min-h-[34px] px-3 tac-btn text-[10px] sm:text-[11px] font-telemetry font-semibold text-cyan-100 cursor-pointer whitespace-nowrap">
        1.5× [Z]
      </button>
      <button type="button" data-scope-exit class="min-h-[34px] px-3 tac-btn text-[10px] sm:text-[11px] font-display font-bold text-slate-100 cursor-pointer whitespace-nowrap">
        Exit [F]
      </button>
    </div>

    <div class="pointer-events-auto fixed bottom-[max(0.65rem,env(safe-area-inset-bottom))] right-[max(0.65rem,env(safe-area-inset-right))] flex flex-col items-end gap-1.5">
      <div class="flex items-center gap-1">
        <button type="button" data-wpn-torp class="min-h-[28px] px-2 rounded-[3px] border text-[10px] font-display font-bold cursor-pointer whitespace-nowrap bg-cyan-500/30 border-cyan-300 text-cyan-50">Torpedo · Silent</button>
        <button type="button" data-wpn-msl class="min-h-[28px] px-2 rounded-[3px] border text-[10px] font-display font-bold cursor-pointer whitespace-nowrap bg-[#061826]/85 border-slate-500/50 text-slate-300">Missile · Loud</button>
      </div>
      <div class="flex items-center gap-1 w-full" aria-label="Torpedo Tubes">
        ${[0, 1, 2, 3].map((i) => `<span data-tube-bar="${i}" class="h-1 flex-1 rounded-[1px] bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]"></span>`).join('')}
      </div>
      <button type="button" data-scope-fire class="min-h-[42px] sm:min-h-[46px] px-4 rounded-[3px] border border-red-400/70 text-white font-display text-xs font-bold uppercase tracking-[0.1em] flex items-center gap-2 cursor-pointer shadow-[0_0_14px_rgba(220,38,38,0.28)] whitespace-nowrap" style="background: linear-gradient(180deg, rgba(185,28,28,0.82) 0%, rgba(127,29,29,0.92) 100%);">
        <span data-scope-fire-lbl>Fire Torpedo</span>
        <span data-scope-ready class="font-telemetry text-[11px] text-amber-200 px-1 py-0.5 rounded-[2px] bg-black/30">4/4</span>
      </button>
    </div>

    <div data-scope-hints class="pointer-events-none hidden lg:block fixed bottom-[2.6rem] left-1/2 -translate-x-1/2 text-[9px] text-slate-300/65 font-telemetry uppercase tracking-wider whitespace-nowrap">
      Drag / A·D Rotate · Z Zoom · Space Fire · Q/E Depth · F Exit
    </div>
  `;
  parentEl.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const els = {
    tint: q('[data-scope-tint]'), brg: q('[data-scope-brg]'), rel: q('[data-scope-rel]'), dep: q('[data-scope-dep]'),
    lockBox: q('[data-scope-lock]'), dist: q('[data-scope-dist]'), ehpBar: q('[data-scope-ehp-bar]'), ehpPct: q('[data-scope-ehp-pct]'),
    hit: q('[data-scope-hit]'), msl: q('[data-scope-msl]'), rhib: q('[data-scope-rhib]'), alert: q('[data-scope-alert]'),
    reticleRing: q('[data-reticle-ring]'), leadPip: q('[data-scope-lead]'),
    deepBox: q('[data-scope-deep]'), deepTxt: q('[data-scope-deep-txt]'), surfaceBtn: q('[data-scope-surface]'),
    diveBtn: q('[data-scope-dive]'), zoomBtn: q('[data-scope-zoom]'), exitBtn: q('[data-scope-exit]'),
    torpBtn: q('[data-wpn-torp]'), mslBtn: q('[data-wpn-msl]'), fireBtn: q('[data-scope-fire]'), fireLbl: q('[data-scope-fire-lbl]'),
    ready: q('[data-scope-ready]'), hints: q('[data-scope-hints]'),
  };
  const tubeBars = [0, 1, 2, 3].map((i) => q(`[data-tube-bar="${i}"]`));

  let visible = false, isTouch = false, lastZoomed = false, risingTo4 = false, weaponMode = 'torpedo', hitTimer = 0;

  function syncWpnMode() {
    const isM = weaponMode === 'missile';
    els.torpBtn.className = `min-h-[28px] px-2 rounded-[3px] border text-[10px] font-display font-bold cursor-pointer whitespace-nowrap ${!isM ? 'bg-cyan-500/30 border-cyan-300 text-cyan-50' : 'bg-[#061826]/85 border-slate-500/50 text-slate-300'}`;
    els.mslBtn.className = `min-h-[28px] px-2 rounded-[3px] border text-[10px] font-display font-bold cursor-pointer whitespace-nowrap ${isM ? 'bg-amber-500/35 border-amber-300 text-amber-50' : 'bg-[#061826]/85 border-slate-500/50 text-slate-300'}`;
    els.fireLbl.textContent = isM ? 'Fire Missile' : 'Fire Torpedo';
  }
  function applyButtonLabels() {
    els.zoomBtn.textContent = isTouch ? `Zoom ${lastZoomed ? '6×' : '1.5×'}` : `Zoom ${lastZoomed ? '6×' : '1.5×'} [Z]`;
    els.exitBtn.textContent = isTouch ? 'Exit' : 'Exit [F]';
    els.hints.classList.toggle('lg:block', !isTouch);
  }
  const setControlMode = (mode) => { isTouch = mode === 'touch'; applyButtonLabels(); };
  function setVisible(next) { visible = Boolean(next); root.classList.toggle('hidden', !visible); if (!visible) { risingTo4 = false; clearTimeout(hitTimer); els.hit.classList.add('hidden'); els.leadPip.classList.add('hidden'); els.deepBox.classList.add('hidden'); els.msl.classList.add('hidden'); els.rhib.classList.add('hidden'); els.alert.classList.add('hidden'); } }
  function setMissileWarning(text) { els.msl.classList.toggle('hidden', !text || !visible); if (text && visible) els.msl.textContent = text; }
  function setSurfaceThreat(boatText, alertText) {
    const showB = Boolean(boatText && visible); els.rhib.classList.toggle('hidden', !showB); if (showB) els.rhib.textContent = boatText;
    const deduped = alertText && !(showB && /^enemy boat searching/i.test(alertText)) ? alertText : '';
    const showA = Boolean(deduped && visible); els.alert.classList.toggle('hidden', !showA); if (showA) els.alert.textContent = deduped;
  }
  function showHitConfirm(pct, isMissile = false, sunk = false) {
    if (!visible) return;
    els.hit.textContent = sunk ? 'SHIP SUNK!' : `${isMissile ? 'MISSILE ' : ''}HIT! -${Math.max(1, Math.round(pct))}%`;
    els.hit.classList.remove('hidden');
    clearTimeout(hitTimer);
    hitTimer = window.setTimeout(() => els.hit.classList.add('hidden'), 1900);
  }

  function sync(info, weaponStatus) {
    if (!visible || !info) return;
    els.brg.textContent = `Direction ${String(info.bearingDeg).padStart(3, '0')}°`;
    els.dep.textContent = `${info.depth.toFixed(1)}m`;
    els.dep.classList.toggle('text-rose-300', info.isUnderwater);
    els.dep.classList.toggle('text-amber-300', !info.isUnderwater);
    els.diveBtn.textContent = info.depth > 6 ? 'Surface (4m)' : 'Dive (14m)';
    lastZoomed = Boolean(info.zoomed); applyButtonLabels();

    if (!info.isUnderwater) risingTo4 = false;
    els.tint.style.opacity = info.isUnderwater ? '1' : '0';
    els.deepBox.classList.toggle('hidden', !info.isUnderwater);
    els.deepBox.style.opacity = info.isUnderwater ? '1' : '0';
    els.deepBox.classList.toggle('pointer-events-none', !info.isUnderwater);
    els.deepBox.classList.toggle('pointer-events-auto', info.isUnderwater);
    if (info.isUnderwater) {
      const dInt = Math.round(info.depth);
      els.deepTxt.textContent = risingTo4 ? `Rising · ${dInt}m → 4m` : `Under Water · ${dInt}m`;
      els.surfaceBtn.classList.toggle('hidden', risingTo4);
    }

    const locked = info.targetDist !== null && !info.isUnderwater;
    els.lockBox.classList.toggle('hidden', !locked);
    if (locked) {
      els.dist.textContent = `${info.targetDist}m`;
      const hpPct = info.targetHpPct !== null && info.targetHpPct !== undefined ? info.targetHpPct : 100;
      els.ehpBar.style.width = `${hpPct}%`;
      els.ehpBar.style.backgroundColor = hpPct > 60 ? '#4ade80' : hpPct >= 30 ? '#fb923c' : '#ef4444';
      els.ehpPct.textContent = `${hpPct}%`;
      els.ehpPct.className = `text-[11px] tabular-nums ${hpPct > 60 ? 'text-emerald-300' : hpPct >= 30 ? 'text-orange-300' : 'text-red-300'}`;
    }
    els.reticleRing.setAttribute('stroke', locked ? 'rgba(251,191,36,0.95)' : 'rgba(165,243,252,0.68)');
    const pip = locked && info.leadPip && info.leadPip.xPct > 6 && info.leadPip.xPct < 94 && info.leadPip.yPct > 12 && info.leadPip.yPct < 88 ? info.leadPip : null;
    els.leadPip.classList.toggle('hidden', !pip);
    if (pip) { els.leadPip.style.left = `${pip.xPct.toFixed(1)}%`; els.leadPip.style.top = `${pip.yPct.toFixed(1)}%`; }
    if (weaponStatus) {
      const ready = weaponStatus.ready;
      els.ready.textContent = ready > 0 ? `${ready}/${weaponStatus.total}` : `${weaponStatus.nextReload}s`;
      els.fireBtn.style.opacity = ready > 0 ? '1' : '0.52';
      for (let i = 0; i < tubeBars.length; i++) {
        const isReady = weaponStatus.tubeTimers ? weaponStatus.tubeTimers[i] <= 0 : i < ready;
        tubeBars[i].className = isReady ? 'h-1 flex-1 rounded-[1px] bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]' : 'h-1 flex-1 rounded-[1px] bg-amber-500/45 border border-amber-300/40';
      }
    }
  }

  const onExitClick = (e) => { e.stopPropagation(); if (onExit) onExit(); };
  const onZoomClick = (e) => { e.stopPropagation(); if (onToggleZoom) onToggleZoom(); };
  const onDiveClick = (e) => { e.stopPropagation(); if (onToggleDive) onToggleDive(); else if (onRequestRise) onRequestRise(); };
  const onSurfaceClick = (e) => { e.preventDefault(); e.stopPropagation(); risingTo4 = true; if (onRequestRise) onRequestRise(); };
  const onTorpSel = (e) => { e.stopPropagation(); weaponMode = 'torpedo'; syncWpnMode(); };
  const onMslSel = (e) => { e.stopPropagation(); weaponMode = 'missile'; syncWpnMode(); };
  const onFireDown = (e) => { e.preventDefault(); e.stopPropagation(); if (weaponMode === 'missile' && onFireMissile) onFireMissile(); else if (onFireTorpedo) onFireTorpedo(); };

  els.exitBtn.addEventListener('click', onExitClick);
  els.zoomBtn.addEventListener('click', onZoomClick);
  els.diveBtn.addEventListener('click', onDiveClick);
  els.surfaceBtn.addEventListener('click', onSurfaceClick);
  els.torpBtn.addEventListener('click', onTorpSel);
  els.mslBtn.addEventListener('click', onMslSel);
  els.fireBtn.addEventListener('pointerdown', onFireDown);

  return {
    setVisible, setControlMode, setMissileWarning, setSurfaceThreat, showHitConfirm, getWeaponMode: () => weaponMode, isVisible: () => visible, sync,
    dispose() {
      clearTimeout(hitTimer);
      els.exitBtn.removeEventListener('click', onExitClick);
      els.zoomBtn.removeEventListener('click', onZoomClick);
      els.diveBtn.removeEventListener('click', onDiveClick);
      els.surfaceBtn.removeEventListener('click', onSurfaceClick);
      els.torpBtn.removeEventListener('click', onTorpSel);
      els.mslBtn.removeEventListener('click', onMslSel);
      els.fireBtn.removeEventListener('pointerdown', onFireDown);
      root.remove();
    },
  };
}
