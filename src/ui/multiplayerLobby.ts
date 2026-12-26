import { safeStorage } from '../utils/safeStorage.js';
import {
  SQUAD_ROLES, createRoom, getMultiplayerState, joinRoom, leaveRoom,
  selectRole, setSquadListeners, startMatch,
  type MultiplayerState, type SquadRole,
} from '../net/squadNet.ts';

const CALLSIGN_KEY = 'sws_callsign';
const ROLE_LABELS: Record<SquadRole, string> = { captain: 'Captain', helmsman: 'Helmsman', sonar: 'Sonar', weapons: 'Weapons' };

export interface MultiplayerLobbyOptions {
  onLaunchMatch: (difficulty: string) => void;
  onOpenChange?: (open: boolean) => void;
}
export interface MultiplayerLobbyApi {
  open: (prefillCode?: string) => void;
  close: () => void;
  isOpen: () => boolean;
  dispose: () => void;
}

export function createMultiplayerLobby(parentEl: HTMLElement, options: MultiplayerLobbyOptions): MultiplayerLobbyApi {
  const { onLaunchMatch, onOpenChange } = options;
  let isOpen = false;
  let busy = false;
  let copyTimer = 0;

  const root = document.createElement('div');
  root.className = 'hidden fixed inset-0 z-40 items-center justify-center p-3 bg-[#020c14]/75 backdrop-blur-sm hud-safe-inset';
  root.innerHTML = `
    <div class="hud-panel rounded-2xl w-full max-w-[440px] p-4 space-y-3 border border-cyan-400/25 shadow-2xl">
      <div class="flex items-center justify-between border-b border-slate-700/60 pb-2 gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <h2 class="font-display text-base font-bold text-white tracking-wide whitespace-nowrap">Squad Lobby</h2>
          <span data-status class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800/90 text-cyan-200 border border-slate-700/70 truncate">Idle</span>
        </div>
        <button type="button" data-close class="min-h-[34px] px-3 rounded-lg bg-slate-800/85 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer shrink-0">Close</button>
      </div>
      <div data-view-entry class="space-y-3">
        <label class="block space-y-1">
          <span class="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">Callsign</span>
          <input data-name type="text" maxlength="14" autocomplete="off" spellcheck="false" placeholder="Sailor" class="w-full min-h-[42px] px-3 rounded-xl bg-[#041422]/90 border border-slate-700 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 outline-none text-sm text-white placeholder:text-slate-500" />
        </label>
        <button type="button" data-create class="w-full min-h-[44px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-sm font-bold tracking-wide cursor-pointer shadow">Create Squad</button>
        <div class="flex items-stretch gap-2">
          <input data-join-code type="text" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Enter room code" class="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-[#041422]/90 border border-slate-700 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/50 outline-none font-telemetry text-sm uppercase tracking-[0.14em] text-white placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500" />
          <button type="button" data-join class="shrink-0 min-h-[42px] px-4 rounded-xl bg-slate-700/90 hover:bg-slate-600 text-white font-display text-sm font-bold cursor-pointer whitespace-nowrap">Join Squad</button>
        </div>
      </div>
      <div data-view-room class="hidden space-y-3">
        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#041422]/85 border border-cyan-400/25">
          <div>
            <div class="text-[11px] uppercase tracking-wider text-slate-400">Room Code</div>
            <div data-room-code class="font-telemetry text-xl font-bold tracking-widest text-cyan-300">-----</div>
          </div>
          <button type="button" data-copy class="min-h-[38px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 text-xs font-semibold text-cyan-100 cursor-pointer whitespace-nowrap">Copy Invite Link</button>
        </div>
        <div data-seats class="grid grid-cols-2 gap-2"></div>
        <div class="flex items-center gap-2 pt-1">
          <button type="button" data-leave class="min-h-[42px] px-4 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer">Leave</button>
          <button type="button" data-launch class="hidden flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-sm font-bold tracking-wide cursor-pointer shadow">Launch Match</button>
        </div>
      </div>
    </div>
  `;
  parentEl.appendChild(root);

  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const statusEl = q<HTMLSpanElement>('[data-status]');
  const closeBtn = q<HTMLButtonElement>('[data-close]');
  const entryView = q<HTMLDivElement>('[data-view-entry]');
  const roomView = q<HTMLDivElement>('[data-view-room]');
  const nameInput = q<HTMLInputElement>('[data-name]');
  const createBtn = q<HTMLButtonElement>('[data-create]');
  const joinCodeInput = q<HTMLInputElement>('[data-join-code]');
  const joinBtn = q<HTMLButtonElement>('[data-join]');
  const roomCodeEl = q<HTMLDivElement>('[data-room-code]');
  const copyBtn = q<HTMLButtonElement>('[data-copy]');
  const seatsEl = q<HTMLDivElement>('[data-seats]');
  const leaveBtn = q<HTMLButtonElement>('[data-leave]');
  const launchBtn = q<HTMLButtonElement>('[data-launch]');

  nameInput.value = safeStorage.getItem(CALLSIGN_KEY) || 'Sailor';
  const saveName = (): string => {
    const clean = nameInput.value.trim().slice(0, 14) || 'Sailor';
    nameInput.value = clean;
    safeStorage.setItem(CALLSIGN_KEY, clean);
    return clean;
  };

  function render(st: MultiplayerState): void {
    statusEl.textContent = st.status;
    entryView.classList.toggle('hidden', st.active);
    roomView.classList.toggle('hidden', !st.active);
    if (!st.active) return;
    roomCodeEl.textContent = st.roomCode || '-----';
    launchBtn.classList.toggle('hidden', !st.isHost);
    seatsEl.innerHTML = '';
    for (let i = 0; i < SQUAD_ROLES.length; i += 1) {
      const role = SQUAD_ROLES[i];
      const occupant = st.players.find((p) => p.role === role);
      const isMine = occupant && st.localRole === role;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = Boolean(occupant && !isMine);
      btn.className = `min-h-[54px] px-3 py-2 rounded-xl border text-left transition-colors ${
        isMine ? 'bg-cyan-500/20 border-cyan-400 text-white cursor-default'
          : occupant ? 'bg-slate-800/70 border-slate-700 text-slate-200 cursor-not-allowed'
            : 'bg-[#041422]/85 hover:bg-slate-800/90 border-slate-700/80 text-slate-300 cursor-pointer'
      }`;
      const label = document.createElement('div');
      label.className = 'text-[11px] uppercase tracking-wider font-semibold text-cyan-200/90';
      label.textContent = ROLE_LABELS[role];
      const who = document.createElement('div');
      who.className = 'text-xs font-medium truncate mt-0.5';
      who.textContent = occupant ? `${occupant.name}${occupant.isHost ? ' (Host)' : ''}` : '[ AI BOT ]';
      btn.append(label, who);
      if (!occupant) btn.addEventListener('click', () => selectRole(role));
      seatsEl.appendChild(btn);
    }
  }

  const setOpen = (open: boolean): void => {
    isOpen = open;
    root.classList.toggle('hidden', !open);
    root.classList.toggle('flex', open);
    onOpenChange?.(open);
  };
  const close = (): void => {
    if (!getMultiplayerState().active) { void leaveRoom(); }
    setOpen(false);
  };
  const open = (prefillCode?: string): void => {
    if (prefillCode) joinCodeInput.value = prefillCode.trim().toUpperCase();
    render(getMultiplayerState());
    setOpen(true);
  };

  setSquadListeners({
    onState: render,
    onStartMatch: (_roles, difficulty) => { setOpen(false); onLaunchMatch(difficulty || 'normal'); },
  });

  const handleCreate = async (): Promise<void> => {
    if (busy) return;
    busy = true; createBtn.disabled = true;
    try { await createRoom(saveName()); } catch { /* status set in squadNet */ }
    finally { busy = false; createBtn.disabled = false; }
  };
  const handleJoin = async (): Promise<void> => {
    if (busy) return;
    const code = joinCodeInput.value.trim().toUpperCase();
    if (!code) { statusEl.textContent = 'Enter a room code'; return; }
    busy = true; joinBtn.disabled = true;
    try { await joinRoom(code, saveName()); } catch { statusEl.textContent = 'Room not found'; }
    finally { busy = false; joinBtn.disabled = false; }
  };
  const handleCopy = (): void => {
    const code = getMultiplayerState().roomCode;
    if (!code) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => {});
    copyBtn.textContent = 'Copied!';
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => { copyBtn.textContent = 'Copy Invite Link'; }, 1400);
  };
  const handleLeave = async (): Promise<void> => { await leaveRoom(); render(getMultiplayerState()); };
  const handleLaunch = (): void => { startMatch('normal'); };

  closeBtn.addEventListener('click', close);
  createBtn.addEventListener('click', handleCreate);
  joinBtn.addEventListener('click', handleJoin);
  copyBtn.addEventListener('click', handleCopy);
  leaveBtn.addEventListener('click', handleLeave);
  launchBtn.addEventListener('click', handleLaunch);

  return {
    open, close, isOpen: () => isOpen,
    dispose: () => {
      window.clearTimeout(copyTimer); setSquadListeners({});
      closeBtn.removeEventListener('click', close); createBtn.removeEventListener('click', handleCreate);
      joinBtn.removeEventListener('click', handleJoin); copyBtn.removeEventListener('click', handleCopy);
      leaveBtn.removeEventListener('click', handleLeave); launchBtn.removeEventListener('click', handleLaunch);
      root.remove();
    },
  };
}
