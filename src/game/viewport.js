/**
 * Enforces landscape-only orientation and provides cross-browser mobile Fullscreen
 * + screen.orientation.lock('landscape') with clean fallbacks and delayed resize sync.
 */
export function createViewportManager(parentEl, callbacks = {}) {
  const { onFullscreenChange, onResize } = callbacks;

  const isFullscreen = () => Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement
  );

  const isInIframe = () => {
    try { return window.self !== window.top; } catch { return true; }
  };

  const isPortrait = () => window.innerHeight > window.innerWidth;

  const overlay = document.createElement('div');
  overlay.className =
    'fixed inset-0 z-50 hidden flex-col items-center justify-center p-6 text-center bg-[#041824] text-slate-100';
  overlay.innerHTML = `
    <div class="max-w-xs space-y-5">
      <div class="mx-auto w-16 h-16 rounded-2xl hud-panel flex items-center justify-center text-cyan-300">
        <svg class="w-9 h-9 rotate-phone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="7" y="2.5" width="10" height="19" rx="2" />
          <line x1="11" y1="18.5" x2="13" y2="18.5" />
        </svg>
      </div>
      <div class="space-y-1.5">
        <h2 class="font-display text-xl font-bold tracking-wide text-white">Rotate to Landscape</h2>
        <p class="text-sm text-slate-300 leading-relaxed">
          Turn your phone sideways to pilot the submarine with full controls.
        </p>
      </div>
      <button type="button" data-btn-fs-landscape class="w-full min-h-[48px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer">
        Fullscreen Landscape
      </button>
    </div>
  `;

  const toast = document.createElement('div');
  toast.className =
    'pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-50 hidden max-w-[90vw] px-3.5 py-2 rounded-xl hud-panel text-xs text-slate-100 text-center';
  parentEl.appendChild(overlay);
  parentEl.appendChild(toast);

  let toastTimer = 0;
  let resizeTimer = 0;
  let rafResizeId = 0;

  function showNotice(message) {
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 4600);
  }

  async function lockLandscape() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch { /* Ignored when browser restricts orientation lock */ }
  }

  function unlockOrientation() {
    try {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch { /* ignore */ }
  }

  async function tryRequest(el) {
    if (!el) return false;
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
        return true;
      } catch {
        try {
          await el.requestFullscreen();
          return true;
        } catch { /* fall through */ }
      }
    }
    const vendor = el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (typeof vendor === 'function') {
      try {
        const res = vendor.call(el);
        if (res && typeof res.then === 'function') await res;
        return true;
      } catch { /* fall through */ }
    }
    return false;
  }

  async function enterFullscreen(opts = {}) {
    const silent = Boolean(opts.silent);
    const ok = (await tryRequest(document.documentElement)) || (await tryRequest(parentEl));
    if (ok) {
      await lockLandscape();
      scheduleResizeSync();
      return true;
    }

    // Attempt landscape lock & address-bar collapse even if fullscreen is restricted
    await lockLandscape();
    try { window.scrollTo(0, 1); } catch { /* ignore */ }
    if (!silent) {
      if (isInIframe()) {
        showNotice('Open this app in its own browser tab or Install App to go true Full Screen.');
      } else {
        showNotice('Fullscreen is restricted by this browser. Use "Add to Home Screen" for full screen.');
      }
    }
    return false;
  }

  async function exitFullscreen() {
    const exit = document.exitFullscreen || document.webkitExitFullscreen ||
      document.mozCancelFullScreen || document.msExitFullscreen;
    unlockOrientation();
    if (!exit) return false;
    try {
      const res = exit.call(document);
      if (res && typeof res.then === 'function') await res;
      scheduleResizeSync();
      return true;
    } catch {
      return false;
    }
  }

  async function toggleFullscreen() {
    if (isFullscreen()) await exitFullscreen();
    else await enterFullscreen({ silent: false });
    syncState();
    return isFullscreen();
  }

  const isTouchDevice = () => {
    const ua = navigator.userAgent || '';
    const hasCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const anyCoarse = window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches;
    const touchPts = navigator.maxTouchPoints || 0;
    const isIpadDesktop = /Macintosh/i.test(ua) && touchPts > 1;
    const isMobileUa = /android|ipad|iphone|ipod|tablet|mobile|silk|kindle/i.test(ua);
    return Boolean(hasCoarse || isMobileUa || isIpadDesktop || (anyCoarse && touchPts > 0 && window.innerWidth <= 1366));
  };

  async function autoEnterLandscapeOnMobile() {
    if (!isTouchDevice()) return;
    if (!isFullscreen()) await enterFullscreen({ silent: true });
    else await lockLandscape();
    syncState();
  }

  function syncState() {
    const portrait = isPortrait();
    overlay.classList.toggle('hidden', !portrait);
    overlay.classList.toggle('flex', portrait);
    if (onFullscreenChange) onFullscreenChange(isFullscreen());
    if (onResize) onResize();
  }

  function scheduleResizeSync() {
    cancelAnimationFrame(rafResizeId);
    rafResizeId = requestAnimationFrame(syncState);
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(syncState, 220);
  }

  const onOverlayTap = () => enterFullscreen({ silent: false }).then(syncState);
  overlay.addEventListener('click', onOverlayTap);

  const onFsEvent = () => {
    if (isFullscreen()) lockLandscape();
    scheduleResizeSync();
  };
  const onViewportResize = () => scheduleResizeSync();
  const onTouchBlock = (e) => {
    if (e.target && e.target.closest && e.target.closest('.settings-card, [data-scrollable]')) return;
    if (e.cancelable) e.preventDefault();
  };
  const onWheelPinchBlock = (e) => {
    if (e.target && e.target.closest && e.target.closest('.settings-card, [data-scrollable]')) return;
    if (e.ctrlKey && e.cancelable) e.preventDefault();
  };

  parentEl.addEventListener('touchmove', onTouchBlock, { passive: false });
  document.addEventListener('gesturestart', onTouchBlock, { passive: false });
  document.addEventListener('gesturechange', onTouchBlock, { passive: false });
  window.addEventListener('wheel', onWheelPinchBlock, { passive: false });
  window.addEventListener('resize', onViewportResize);
  window.addEventListener('orientationchange', onViewportResize);
  document.addEventListener('fullscreenchange', onFsEvent);
  document.addEventListener('webkitfullscreenchange', onFsEvent);
  document.addEventListener('mozfullscreenchange', onFsEvent);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportResize);

  lockLandscape();
  syncState();

  function dispose() {
    clearTimeout(toastTimer);
    clearTimeout(resizeTimer);
    cancelAnimationFrame(rafResizeId);
    overlay.removeEventListener('click', onOverlayTap);
    parentEl.removeEventListener('touchmove', onTouchBlock);
    document.removeEventListener('gesturestart', onTouchBlock);
    document.removeEventListener('gesturechange', onTouchBlock);
    window.removeEventListener('wheel', onWheelPinchBlock);
    window.removeEventListener('resize', onViewportResize);
    window.removeEventListener('orientationchange', onViewportResize);
    document.removeEventListener('fullscreenchange', onFsEvent);
    document.removeEventListener('webkitfullscreenchange', onFsEvent);
    document.removeEventListener('mozfullscreenchange', onFsEvent);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', onViewportResize);
    overlay.remove();
    toast.remove();
  }

  return {
    isFullscreen, isPortrait, isTouchDevice, enterFullscreen, exitFullscreen,
    toggleFullscreen, autoEnterLandscapeOnMobile, showNotice, dispose,
  };
}
