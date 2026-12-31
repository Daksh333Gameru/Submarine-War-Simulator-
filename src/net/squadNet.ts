import { Network } from '@poki/netlib';

export const SQUAD_GAME_ID = 'a8f3c2d1-9b4e-4f1a-8c6d-2e5b7a9014f3';
export type SquadRole = 'captain' | 'helmsman' | 'sonar' | 'weapons';
export const SQUAD_ROLES: readonly SquadRole[] = ['captain', 'helmsman', 'sonar', 'weapons'];
export const RADIO_CALLOUTS = ['DIVE!', 'INCOMING!', 'FIRE!', 'BOARDING!'] as const;
export type RadioCallout = (typeof RADIO_CALLOUTS)[number];

export interface SquadPlayer { peerId: string; name: string; role: SquadRole; isHost: boolean; ready: boolean; skinId?: string; }
export type RoleMap = Record<SquadRole, string | 'bot'>;
export interface MultiplayerState { active: boolean; isHost: boolean; roomCode: string | null; localRole: SquadRole | null; players: SquadPlayer[]; status: string; }
export interface SquadNetListeners { onState?: (state: MultiplayerState) => void; onStartMatch?: (roles: RoleMap, difficulty?: string) => void; onPeerDrop?: (peerId: string, freedRole: SquadRole | null) => void; onHostLeft?: () => void; }

const CHANNEL = 'reliable', READY_TIMEOUT_MS = 8000;
let net: Network | null = null, listeners: SquadNetListeners = {}, active = false, isHost = false;
let roomCode: string | null = null, localPeerId = '', localName = 'Sailor', localSkinId = 'standard', hostId = '', status = 'Idle';
let players: SquadPlayer[] = [];
const stateSubs = new Set<(s: MultiplayerState) => void>(), msgSubs = new Set<(peerId: string, ch: string, msg: Record<string, unknown>) => void>();

const sanitizeName = (raw: string): string => String(raw || '').trim().slice(0, 14) || 'Sailor';
const sanitizeSkin = (raw: unknown): string => String(raw || 'standard').slice(0, 24) || 'standard';
const getLocalRole = (): SquadRole | null => players.find((p) => p.peerId === localPeerId)?.role ?? null;
const findFreeRole = (): SquadRole | null => SQUAD_ROLES.find((r) => !players.some((p) => p.role === r)) ?? null;
export const isRoleBot = (role: SquadRole): boolean => !players.some((p) => p.role === role);
export const getLocalPeerId = (): string => localPeerId;

export function buildRoleMap(): RoleMap {
  const map: RoleMap = { captain: 'bot', helmsman: 'bot', sonar: 'bot', weapons: 'bot' };
  for (let i = 0; i < players.length; i += 1) map[players[i].role] = players[i].peerId;
  return map;
}
export function getMultiplayerState(): MultiplayerState {
  return { active, isHost, roomCode, localRole: getLocalRole(), players: players.map((p) => ({ ...p })), status };
}
function emitState(nextStatus?: string): void {
  if (nextStatus !== undefined) status = nextStatus;
  const snap = getMultiplayerState(); listeners.onState?.(snap); stateSubs.forEach((fn) => fn(snap));
}
export const subscribeSquadState = (fn: (s: MultiplayerState) => void): (() => void) => { stateSubs.add(fn); return () => { stateSubs.delete(fn); }; };
export const subscribeNetMessage = (fn: (peerId: string, ch: string, msg: Record<string, unknown>) => void): (() => void) => { msgSubs.add(fn); return () => { msgSubs.delete(fn); }; };
export function setSquadListeners(next: SquadNetListeners): void { listeners = { ...listeners, ...next }; }
export function sendNet(channel: 'reliable' | 'unreliable', msg: unknown, peerId?: string): void {
  if (!net || !active) return;
  try { const raw = JSON.stringify(msg); if (peerId) net.send(channel, peerId, raw); else net.broadcast(channel, raw); } catch { /* closed */ }
}
const broadcastRoster = (): void => { if (!isHost) return; sendNet(CHANNEL, { t: 'ROSTER', players, hostId }); emitState('Connected'); };

function handleMessage(peerId: string, ch: string, raw: string | Blob | ArrayBuffer | ArrayBufferView): void {
  if (typeof raw !== 'string') return;
  let msg: Record<string, unknown> | null = null;
  try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
  if (!msg || typeof msg.t !== 'string') return;
  if (msg.t === 'HELLO' && isHost) {
    const existing = players.find((p) => p.peerId === peerId), skinId = sanitizeSkin(msg.skinId);
    if (existing) { existing.name = sanitizeName(String(msg.name || '')); existing.skinId = skinId; broadcastRoster(); return; }
    const free = findFreeRole(); if (!free) return;
    players.push({ peerId, name: sanitizeName(String(msg.name || '')), role: free, isHost: false, ready: true, skinId }); broadcastRoster();
  } else if (msg.t === 'SET_SKIN' && isHost) {
    const target = players.find((p) => p.peerId === peerId);
    if (target) { target.skinId = sanitizeSkin(msg.skinId); broadcastRoster(); }
  } else if (msg.t === 'SELECT_ROLE' && isHost) {
    const role = msg.role as SquadRole; if (!SQUAD_ROLES.includes(role)) return;
    const target = players.find((p) => p.peerId === peerId);
    if (!target || players.some((p) => p.role === role && p.peerId !== peerId)) return;
    target.role = role; broadcastRoster();
  } else if (msg.t === 'ROSTER' && !isHost) {
    players = Array.isArray(msg.players) ? (msg.players as SquadPlayer[]) : []; hostId = typeof msg.hostId === 'string' ? msg.hostId : ''; emitState('Connected');
  } else if (msg.t === 'START_MATCH') {
    emitState('Launching...'); listeners.onStartMatch?.((msg.roles as RoleMap) || buildRoleMap(), msg.difficulty as string | undefined);
  } else msgSubs.forEach((fn) => fn(peerId, ch, msg));
}

function bindNetwork(): Network {
  if (net) { net.removeAllListeners(); try { net.close('reset'); } catch { /* ignore */ } net = null; }
  const instance = new Network(SQUAD_GAME_ID); net = instance;
  instance.on('connected', (peer) => { if (!isHost && active) sendNet(CHANNEL, { t: 'HELLO', name: localName, skinId: localSkinId }, peer.id); });
  instance.on('disconnected', (peer) => {
    const idx = players.findIndex((p) => p.peerId === peer.id);
    const freedRole = idx >= 0 ? players[idx].role : null;
    if (idx >= 0) players.splice(idx, 1);
    if (!isHost && peer.id === hostId && active) {
      listeners.onHostLeft?.();
      void leaveRoom();
      emitState('Host disconnected');
      return;
    }
    if (isHost) broadcastRoster(); else emitState('Connected');
    listeners.onPeerDrop?.(peer.id, freedRole);
  });
  instance.on('message', (peer, ch, data) => handleMessage(peer.id, ch, data));
  instance.on('signalingerror', (err) => { if (net === instance) emitState(err.message || 'Signaling error'); });
  instance.on('failed', () => { if (net === instance) emitState('Connection failed'); });
  return instance;
}

function waitForReady(instance: Network, timeoutMs = READY_TIMEOUT_MS): Promise<void> {
  if (instance.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => done(new Error('Signaling timeout')), timeoutMs);
    const onReady = () => done(), onClose = () => done(new Error('Signaling closed'));
    const onErr = (err: { message?: string }) => done(new Error(err?.message || 'Signaling error'));
    const done = (err?: Error) => {
      if (settled) return; settled = true; window.clearTimeout(timer);
      instance.off('ready', onReady); instance.off('close', onClose); instance.off('signalingerror', onErr);
      if (err) reject(err); else resolve();
    };
    instance.once('ready', onReady); instance.once('close', onClose); instance.once('signalingerror', onErr);
  });
}

export async function createRoom(playerName: string): Promise<string> {
  localName = sanitizeName(playerName); active = false; isHost = false; roomCode = null; players = []; emitState('Connecting...');
  const instance = bindNetwork();
  try {
    await waitForReady(instance); if (net !== instance) throw new Error('Cancelled');
    isHost = true; const code = await instance.create({ codeFormat: 'short', codeLength: 5, maxPlayers: 4, public: false });
    if (!code) throw new Error('Create failed');
    localPeerId = instance.id || 'host'; hostId = localPeerId; roomCode = code.toUpperCase(); active = true;
    players = [{ peerId: localPeerId, name: localName, role: 'captain', isHost: true, ready: true, skinId: localSkinId }];
    emitState('Connected'); return roomCode;
  } catch (err) {
    await leaveRoom(); emitState(err instanceof Error && err.message ? err.message : 'Create failed'); throw err;
  }
}

export async function joinRoom(code: string, playerName: string): Promise<boolean> {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) { active = false; emitState('Enter a room code'); return false; }
  localName = sanitizeName(playerName); active = false; isHost = false; roomCode = null; players = []; emitState('Connecting...');
  const instance = bindNetwork();
  try {
    await waitForReady(instance); if (net !== instance) return false;
    const entry = await instance.join(cleanCode);
    if (!entry) { await leaveRoom(); emitState('Room not found'); return false; }
    localPeerId = instance.id || ''; roomCode = cleanCode; active = true; emitState('Connected'); return true;
  } catch { await leaveRoom(); emitState('Room not found'); return false; }
}

export function setLocalSkin(skinId: string): void {
  localSkinId = sanitizeSkin(skinId);
  if (!active) return;
  if (isHost) {
    const me = players.find((p) => p.peerId === localPeerId);
    if (me) { me.skinId = localSkinId; broadcastRoster(); }
  } else sendNet(CHANNEL, { t: 'SET_SKIN', skinId: localSkinId }, hostId || undefined);
}

export function selectRole(role: SquadRole): void {
  if (!active || !SQUAD_ROLES.includes(role)) return;
  if (isHost) {
    const me = players.find((p) => p.peerId === localPeerId);
    if (!me || players.some((p) => p.role === role && p.peerId !== localPeerId)) return;
    me.role = role; broadcastRoster(); return;
  }
  sendNet(CHANNEL, { t: 'SELECT_ROLE', role }, hostId || undefined);
}

export function startMatch(difficulty = 'normal'): RoleMap | null {
  if (!active || !isHost) return null;
  const roles = buildRoleMap();
  sendNet(CHANNEL, { t: 'START_MATCH', roles, difficulty }); emitState('Launching...');
  listeners.onStartMatch?.(roles, difficulty); return roles;
}

export function leaveRoom(): Promise<void> {
  const prev = net;
  net = null; active = false; isHost = false; roomCode = null; localPeerId = ''; hostId = ''; players = [];
  emitState('Idle');
  if (!prev) return Promise.resolve();
  prev.removeAllListeners();
  return Promise.resolve().then(async () => {
    try { await prev.leave(); } catch { /* ignore */ }
    try { prev.close('leave'); } catch { /* ignore */ }
  });
}
