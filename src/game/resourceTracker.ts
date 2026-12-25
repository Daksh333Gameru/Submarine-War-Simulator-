/**
 * Lightweight per-match Three.js / DOM / timer resource tracker and global
 * single-RAF-loop guard to eliminate memory leaks & duplicate loops on mobile.
 */
export interface ResourceTracker {
  track: <T extends { dispose?: () => void }>(obj: T) => T;
  listen: (target: EventTarget, type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => void;
  setTimeout: (cb: () => void, ms: number) => number;
  setInterval: (cb: () => void, ms: number) => number;
  clearTimers: () => void;
  disposeAll: () => void;
}

export function createResourceTracker(): ResourceTracker {
  const disposables = new Set<{ dispose?: () => void }>();
  const listeners: Array<{ t: EventTarget; type: string; fn: EventListenerOrEventListenerObject; opts?: boolean | AddEventListenerOptions }> = [];
  const timeouts = new Set<number>();
  const intervals = new Set<number>();

  function track<T extends { dispose?: () => void }>(obj: T): T {
    if (obj && typeof obj.dispose === 'function') disposables.add(obj);
    return obj;
  }

  function listen(t: EventTarget, type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) {
    t.addEventListener(type, fn, opts);
    listeners.push({ t, type, fn, opts });
  }

  function safeTimeout(cb: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      cb();
    }, ms);
    timeouts.add(id);
    return id;
  }

  function safeInterval(cb: () => void, ms: number): number {
    const id = window.setInterval(cb, ms);
    intervals.add(id);
    return id;
  }

  function clearTimers() {
    timeouts.forEach((id) => window.clearTimeout(id));
    timeouts.clear();
    intervals.forEach((id) => window.clearInterval(id));
    intervals.clear();
  }

  function disposeAll() {
    clearTimers();
    for (const l of listeners) {
      try { l.t.removeEventListener(l.type, l.fn, l.opts); } catch { /* ignore */ }
    }
    listeners.length = 0;
    disposables.forEach((d) => {
      try { d.dispose?.(); } catch { /* ignore already disposed */ }
    });
    disposables.clear();
  }

  return { track, listen, setTimeout: safeTimeout, setInterval: safeInterval, clearTimers, disposeAll };
}

let activeRafId = 0;
let activeLoopGen = 0;

/** Ensures strictly ONE requestAnimationFrame loop can run across the whole app. */
export function claimAnimationLoop() {
  if (activeRafId) {
    cancelAnimationFrame(activeRafId);
    activeRafId = 0;
  }
  const gen = ++activeLoopGen;
  return {
    isCurrent: () => gen === activeLoopGen,
    schedule(cb: FrameRequestCallback) {
      if (gen !== activeLoopGen) return 0;
      activeRafId = requestAnimationFrame(cb);
      return activeRafId;
    },
    release() {
      if (gen === activeLoopGen && activeRafId) {
        cancelAnimationFrame(activeRafId);
        activeRafId = 0;
      }
    },
  };
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.innerWidth <= 900 && 'ontouchstart' in window);
}
