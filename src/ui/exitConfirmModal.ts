/**
 * Centered Exit Match confirmation modal & WebGL context-lost recovery overlay.
 * Kept self-contained so main.js stays lean and well under the 250-line cap.
 */
export function createExitConfirmModal(
  parentEl: HTMLElement,
  opts: { onStay: () => void; onExitToMenu: () => void; onOpenChange?: (open: boolean) => void }
) {
  let isOpen = false;
  const root = document.createElement('div');
  root.className = 'fixed inset-0 z-50 hidden items-center justify-center p-4 bg-[#020c15]/86 backdrop-blur-[6px] touch-control';
  root.innerHTML = `
    <div style="width: min(360px, 86vw);" class="tac-panel p-4 sm:p-5 text-slate-100 shadow-2xl">
      <h2 class="font-display text-base sm:text-lg font-bold uppercase tracking-[0.08em] text-white mb-1.5">Exit Match?</h2>
      <p class="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">Current match progress won't be saved.</p>
      <div class="flex items-center justify-end gap-2">
        <button type="button" data-exit-stay class="min-h-[38px] px-4 rounded-[3px] tac-btn text-xs font-display font-bold uppercase tracking-wider text-slate-100 cursor-pointer">Stay</button>
        <button type="button" data-exit-confirm class="min-h-[38px] px-4 rounded-[3px] bg-red-500/90 hover:bg-red-400 text-white font-display text-xs font-bold uppercase tracking-wider cursor-pointer">Exit to Menu</button>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const stayBtn = root.querySelector('[data-exit-stay]') as HTMLButtonElement;
  const confirmBtn = root.querySelector('[data-exit-confirm]') as HTMLButtonElement;

  function setOpen(next: boolean) {
    if (isOpen === next) return;
    isOpen = next;
    root.classList.toggle('hidden', !next);
    root.classList.toggle('flex', next);
    if (opts.onOpenChange) opts.onOpenChange(next);
  }

  const onStayClick = () => { setOpen(false); opts.onStay(); };
  const onConfirmClick = () => { setOpen(false); opts.onExitToMenu(); };
  const onBackdrop = (e: PointerEvent) => { if (e.target === root) { e.stopPropagation(); onStayClick(); } };
  const onKey = (e: KeyboardEvent) => {
    if (!isOpen || e.code !== 'Escape') return;
    e.preventDefault(); e.stopImmediatePropagation();
    onStayClick();
  };

  stayBtn.addEventListener('click', onStayClick);
  confirmBtn.addEventListener('click', onConfirmClick);
  root.addEventListener('pointerdown', onBackdrop);
  window.addEventListener('keydown', onKey, true);

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => isOpen,
    dispose() {
      stayBtn.removeEventListener('click', onStayClick);
      confirmBtn.removeEventListener('click', onConfirmClick);
      root.removeEventListener('pointerdown', onBackdrop);
      window.removeEventListener('keydown', onKey, true);
      root.remove();
    },
  };
}

export function createContextLostOverlay(parentEl: HTMLElement, onTapResume: () => void) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'fixed inset-0 z-[60] hidden items-center justify-center bg-[#020c15]/92 text-cyan-100 font-display text-sm sm:text-base font-bold uppercase tracking-[0.08em] cursor-pointer';
  el.textContent = 'Graphics paused — tap to resume';
  parentEl.appendChild(el);

  const onClick = () => onTapResume();
  el.addEventListener('click', onClick);

  return {
    setVisible(vis: boolean) {
      el.classList.toggle('hidden', !vis);
      el.classList.toggle('flex', vis);
    },
    dispose() {
      el.removeEventListener('click', onClick);
      el.remove();
    },
  };
}
