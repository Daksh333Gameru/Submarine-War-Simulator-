import {
  RADIO_CALLOUTS,
  getMultiplayerState,
  sendNet,
  subscribeNetMessage,
  subscribeSquadState,
  type MultiplayerState,
  type RadioCallout,
} from '../net/squadNet.ts';

const COOLDOWN_MS = 1500;
const BANNER_MS = 3200;

export interface RadioCommsOptions {
  onSquelch?: () => void;
}

export interface RadioVisibilityFlags {
  inMatch: boolean;
  inMenu: boolean;
  inCutscene: boolean;
  inPeriscope: boolean;
  ordersOpen?: boolean;
}

export interface RadioCommsApi {
  syncVisibility: (flags: boolean | RadioVisibilityFlags) => void;
  showNotice: (label: string, text: string) => void;
  reset: () => void;
  dispose: () => void;
}

export function createRadioComms(parentEl: HTMLElement, options: RadioCommsOptions = {}): RadioCommsApi {
  const { onSquelch } = options;
  let inMatch = false;
  let inMenu = true;
  let inCutscene = false;
  let inPeriscope = false;
  let ordersOpen = false;
  let lastSentAt = 0;
  let bannerTimer = 0;
  let fadeTimer = 0;
  let cooldownTimer = 0;

  // Compact station badge (top-right, safe on mobile landscape)
  const badge = document.createElement('div');
  badge.className = 'hidden fixed top-12 right-3 z-20 px-2.5 py-1 rounded-lg bg-[#041422]/85 border border-cyan-400/30 text-[11px] font-telemetry text-cyan-100 pointer-events-none select-none';

  // Fading naval radio subtitle/banner
  const banner = document.createElement('div');
  banner.className = 'hidden fixed top-16 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-xl bg-[#041422]/92 border border-amber-300/45 text-xs font-display font-bold tracking-wide text-amber-200 shadow-lg pointer-events-none transition-opacity duration-200';

  // Compact side-docked Quick Radio bar (4 buttons only, >= 11px text)
  const bar = document.createElement('div');
  bar.className = 'hidden fixed right-2.5 top-1/2 -translate-y-1/2 z-20 flex-col gap-1.5 p-1.5 rounded-xl hud-panel border border-cyan-400/25';

  const btns: HTMLButtonElement[] = [];
  for (let i = 0; i < RADIO_CALLOUTS.length; i += 1) {
    const text = RADIO_CALLOUTS[i];
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.className = 'min-h-[34px] px-2.5 rounded-lg bg-[#041422]/85 hover:bg-cyan-500/25 border border-slate-700 hover:border-cyan-400/50 text-[11px] font-display font-bold tracking-wider text-cyan-100 cursor-pointer whitespace-nowrap transition-opacity active:scale-95';
    b.addEventListener('click', () => sendCallout(text));
    btns.push(b);
    bar.appendChild(b);
  }

  parentEl.append(badge, banner, bar);

  const canShow = (st: MultiplayerState): boolean =>
    st.active === true && inMatch === true && !inMenu && !inCutscene && !inPeriscope && !ordersOpen;

  function showNotice(prefix: string, text: string): void {
    banner.textContent = `${prefix}: ${text}`;
    banner.classList.remove('hidden');
    banner.style.opacity = '1';
    window.clearTimeout(bannerTimer);
    window.clearTimeout(fadeTimer);
    bannerTimer = window.setTimeout(() => {
      banner.style.opacity = '0';
      fadeTimer = window.setTimeout(() => banner.classList.add('hidden'), 220);
    }, BANNER_MS);
    onSquelch?.();
  }

  function sendCallout(text: RadioCallout): void {
    const st = getMultiplayerState();
    if (!canShow(st)) return;
    const now = performance.now();
    if (now - lastSentAt < COOLDOWN_MS) return;
    lastSentAt = now;
    const role = st.localRole || 'captain';
    const me = st.players.find((p) => p.role === role);
    const name = me?.name || 'Sailor';
    sendNet('reliable', { t: 'RADIO_CALLOUT', role, name, text });
    showNotice(`[${role.toUpperCase()} • ${name}]`, text);
    for (let i = 0; i < btns.length; i += 1) btns[i].classList.add('opacity-50');
    window.clearTimeout(cooldownTimer);
    cooldownTimer = window.setTimeout(() => {
      for (let i = 0; i < btns.length; i += 1) btns[i].classList.remove('opacity-50');
    }, COOLDOWN_MS);
  }

  function renderState(st: MultiplayerState): void {
    const show = canShow(st);
    badge.classList.toggle('hidden', !show);
    bar.classList.toggle('hidden', !show);
    bar.classList.toggle('flex', show);
    if (!show) {
      banner.classList.add('hidden');
      banner.style.opacity = '0';
      return;
    }
    const role = (st.localRole || 'captain').toUpperCase();
    badge.textContent = `STATION: ${role} • ${st.players.length}/4`;
  }

  const unsubState = subscribeSquadState(renderState);
  const unsubMsg = subscribeNetMessage((_peerId, _ch, msg) => {
    if (msg.t !== 'RADIO_CALLOUT') return;
    const st = getMultiplayerState();
    if (!canShow(st)) return;
    const text = String(msg.text || '');
    if (!RADIO_CALLOUTS.includes(text as RadioCallout)) return;
    showNotice(`[${String(msg.role || 'crew').toUpperCase()} • ${String(msg.name || 'Sailor')}]`, text);
  });

  function syncVisibility(flags: boolean | RadioVisibilityFlags): void {
    if (typeof flags === 'boolean') {
      inMatch = flags;
      if (!flags) inMenu = true;
    } else {
      inMatch = flags.inMatch;
      inMenu = flags.inMenu;
      inCutscene = flags.inCutscene;
      inPeriscope = flags.inPeriscope;
      if (typeof flags.ordersOpen === 'boolean') ordersOpen = flags.ordersOpen;
    }
    renderState(getMultiplayerState());
  }

  function reset(): void {
    inMatch = false;
    inMenu = true;
    inCutscene = false;
    inPeriscope = false;
    ordersOpen = false;
    lastSentAt = 0;
    window.clearTimeout(bannerTimer);
    window.clearTimeout(fadeTimer);
    window.clearTimeout(cooldownTimer);
    for (let i = 0; i < btns.length; i += 1) btns[i].classList.remove('opacity-50');
    banner.classList.add('hidden');
    banner.style.opacity = '0';
    renderState(getMultiplayerState());
  }

  return {
    syncVisibility,
    showNotice,
    reset,
    dispose: () => {
      window.clearTimeout(bannerTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(cooldownTimer);
      unsubState();
      unsubMsg();
      badge.remove();
      banner.remove();
      bar.remove();
    },
  };
}
