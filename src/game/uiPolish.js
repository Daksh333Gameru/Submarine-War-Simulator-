/**
 * Global tactile button feedback & minimal physical switch acoustics for every
 * button across the main menu, difficulty selector, settings, and HUD.
 */
export function createUiPolish(container, audio) {
  const reducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function classifyButton(btn) {
    if (btn.matches('[data-btn-fire], [data-int-fire]')) return 'trigger';
    if (btn.matches('[data-btn-play], [data-mode], [data-btn-resume], [data-btn-fs-landscape], [data-btn-install], [data-ultra-confirm]')) return 'primary';
    if (btn.matches('[data-btn-back], [data-btn-diff-back], [data-settings-close], [data-btn-main-menu], [data-btn-hide], [data-ultra-cancel], [data-btn-skip]')) return 'back';
    if (btn.matches('[data-btn-interior], [data-btn-settings-hud], [data-select-trigger], [data-select-opt], [data-int-lights], [data-set-fs]')) {
      return 'toggle';
    }
    return 'tap';
  }

  function isMuteButton(btn) {
    return btn.matches('[data-btn-mute], [data-btn-mute-corner], [data-set-mute]');
  }

  function spawnRipple(btn, clientX, clientY) {
    if (reducedMotion()) return;
    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const size = Math.max(rect.width, rect.height) * 1.45;
    const x = (clientX ? clientX - rect.left : rect.width * 0.5) - size * 0.5;
    const y = (clientY ? clientY - rect.top : rect.height * 0.5) - size * 0.5;

    const ripple = document.createElement('span');
    ripple.className = 'ui-btn-ripple';
    ripple.style.width = `${size.toFixed(1)}px`;
    ripple.style.height = `${size.toFixed(1)}px`;
    ripple.style.left = `${x.toFixed(1)}px`;
    ripple.style.top = `${y.toFixed(1)}px`;
    btn.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), 420);
  }

  let pressedBtn = null;

  const clearPressed = () => {
    if (!pressedBtn) return;
    pressedBtn.classList.remove('is-pressed');
    pressedBtn = null;
  };

  const onPointerDown = (e) => {
    const btn = e.target instanceof Element ? e.target.closest('button') : null;
    if (!btn || btn.disabled) return;

    clearPressed();
    pressedBtn = btn;
    btn.classList.add('is-pressed');
    spawnRipple(btn, e.clientX, e.clientY);

    // Mute buttons trigger audio after state flips so unmuting plays cleanly
    if (!isMuteButton(btn) && audio) {
      audio.playClick(classifyButton(btn));
    }
  };

  const onKeyDown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const btn = e.target instanceof Element ? e.target.closest('button') : null;
    if (!btn || btn.disabled) return;
    btn.classList.add('is-pressed');
    spawnRipple(btn, 0, 0);
    if (!isMuteButton(btn) && audio) audio.playClick(classifyButton(btn));
    window.setTimeout(() => btn.classList.remove('is-pressed'), 130);
  };

  // Use capture phase so buttons calling stopPropagation() still get ripple + click sound
  container.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('pointerup', clearPressed, true);
  window.addEventListener('pointercancel', clearPressed, true);
  window.addEventListener('blur', clearPressed);
  container.addEventListener('keydown', onKeyDown, true);

  return {
    dispose() {
      clearPressed();
      container.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', clearPressed, true);
      window.removeEventListener('pointercancel', clearPressed, true);
      window.removeEventListener('blur', clearPressed);
      container.removeEventListener('keydown', onKeyDown, true);
    },
  };
}
