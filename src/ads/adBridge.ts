/**
 * Poki + CrazyGames compliant ad bridge with clean ~0.6s local dev simulation
 * fallback when no portal SDK is present (e.g. Cloudflare Pages / local preview).
 * Mutes singleton AudioContext, pauses RAF simulation, and locks clicks during ads.
 * NEVER grants rewards on error/block; NEVER renders a custom adblock popup.
 */
export type RewardSlot = 'double_coins' | 'sub_trial' | 'supply_drop' | 'swap_mission';

export interface AdBridgeHooks {
  isMuted: () => boolean;
  setAdMuted: (muted: boolean) => void;
  setAdPaused: (paused: boolean) => void;
}

declare global {
  interface Window {
    PokiSDK?: {
      commercialBreak?: () => Promise<void>;
      rewardedBreak?: () => Promise<boolean>;
    };
    CrazyGames?: {
      SDK?: {
        ad?: {
          requestAd?: (
            type: 'midgame' | 'rewarded',
            callbacks: {
              adStarted?: () => void;
              adFinished?: () => void;
              adError?: (err?: unknown) => void;
            },
          ) => void;
        };
      };
    };
  }
}

let hooks: AdBridgeHooks = { isMuted: () => false, setAdMuted: () => {}, setAdPaused: () => {} };
let adRunning = false;
let doubleCoinsWatchedThisMatch = false;

export function initAdBridge(nextHooks: AdBridgeHooks): void {
  hooks = nextHooks;
}

export function isAdActive(): boolean {
  return adRunning;
}

export function resetAdMatchFlags(): void {
  doubleCoinsWatchedThisMatch = false;
}

export function didWatchDoubleCoins(): boolean {
  return doubleCoinsWatchedThisMatch;
}

function showLocalSimOverlay(label: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'fixed inset-0 z-[999] flex items-center justify-center bg-[#020a12]/92 text-slate-100 select-none';
    el.innerHTML = `<div class="px-5 py-4 rounded-xl bg-[#071929] border border-amber-300/45 text-center shadow-2xl space-y-1.5">
      <div class="font-display text-sm font-bold uppercase tracking-wider text-amber-200">${label}</div>
      <div class="font-telemetry text-[11px] text-slate-300">Loading preview…</div>
    </div>`;
    document.body.appendChild(el);
    window.setTimeout(() => {
      el.remove();
      resolve(true);
    }, 600);
  });
}

async function runWithGuard<T>(task: () => Promise<T>, fallback: T): Promise<T> {
  if (adRunning) return fallback;
  adRunning = true;
  hooks.setAdMuted(true);
  hooks.setAdPaused(true);
  try {
    return await task();
  } catch {
    return fallback;
  } finally {
    adRunning = false;
    hooks.setAdPaused(false);
    hooks.setAdMuted(false);
  }
}

/** Shows a midgame commercial break (caller enforces Match 2+ and skip-after-2x rules). */
export async function showMidgameAd(): Promise<boolean> {
  return runWithGuard(async () => {
    const poki = typeof window !== 'undefined' ? window.PokiSDK : undefined;
    if (poki && typeof poki.commercialBreak === 'function') {
      await poki.commercialBreak();
      return true;
    }
    const crazy = typeof window !== 'undefined' ? window.CrazyGames?.SDK?.ad : undefined;
    if (crazy && typeof crazy.requestAd === 'function') {
      return await new Promise<boolean>((resolve) => {
        crazy.requestAd!('midgame', {
          adFinished: () => resolve(true),
          adError: () => resolve(false),
        });
      });
    }
    return await showLocalSimOverlay('Short Break');
  }, false);
}

/**
 * Shows a rewarded ad for the given slot.
 * Returns true ONLY on confirmed completion — NEVER on error or adblock.
 */
export async function showRewardedAd(slot: RewardSlot): Promise<boolean> {
  const granted = await runWithGuard(async () => {
    const poki = typeof window !== 'undefined' ? window.PokiSDK : undefined;
    if (poki && typeof poki.rewardedBreak === 'function') {
      const ok = await poki.rewardedBreak();
      return Boolean(ok);
    }
    const crazy = typeof window !== 'undefined' ? window.CrazyGames?.SDK?.ad : undefined;
    if (crazy && typeof crazy.requestAd === 'function') {
      return await new Promise<boolean>((resolve) => {
        crazy.requestAd!('rewarded', {
          adFinished: () => resolve(true),
          adError: () => resolve(false),
        });
      });
    }
    const labels: Record<RewardSlot, string> = {
      double_coins: '2× Coins Reward',
      sub_trial: 'Free 1-Match Sub Trial',
      supply_drop: 'Supply Drop (+600 Coins)',
      swap_mission: 'Swap Contract Mission',
    };
    return await showLocalSimOverlay(labels[slot]);
  }, false);

  if (granted && slot === 'double_coins') {
    doubleCoinsWatchedThisMatch = true;
  }
  return granted;
}
