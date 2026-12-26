import { Network } from '@poki/netlib';

export const SQUAD_GAME_ID = 'SUBMARINE_WAR_SIM_DEV_01';
export type SquadRole = 'captain' | 'helmsman' | 'sonar' | 'weapons';
export const SQUAD_ROLES: readonly SquadRole[] = ['captain', 'helmsman', 'sonar', 'weapons'];
export const RADIO_CALLOUTS = ['DIVE!', 'INCOMING!', 'FIRE!', 'BOARDING!'] as const;
export type RadioCallout = (typeof RADIO_CALLOUTS)[number];

export interface SquadPlayer {
  peerId: string;
  name: string;
  role: SquadRole;
  isHost: boolean;
  ready: boolean;
}
export type RoleMap = Record<SquadRole, string | 'bot'>;
export interface MultiplayerState {
  active: boolean;
  isHost: boolean;
  roomCode: string | null;
  localRole: SquadRole | null;
  players: SquadPlayer[];
  status: string;
}
type NetMsg =
  | { t: 'HELLO'; name: string }
  | { t: 'SELECT_ROLE'; role: SquadRole }
  | { t: 'ROSTER'; players: SquadPlayer[]; hostId: string }
  | { t: 'START_MATCH'; roles: RoleMap; difficulty?: string };

export interface SquadNetListeners {
  onState?: (state: MultiplayerState) => void;
  onStartMatch?: (roles: RoleMap, difficulty?: string) => void;
  onPeerDrop?: (peerId: string, freedRole: SquadRole | null) => void;
}

const CHANNEL = 'reliable';
let net: Network | null = null;
let listeners: SquadNetListeners = {};
let active = false;
let isHost = false;
let roomCode: string | null = null;
let localPeerId = '';
let localName = 'Sailor';
let hostId = '';
let status = 'Idle';
let players: SquadPlayer[] = [];
const stateSubs = new Set<(s: MultiplayerState) => void>();
const msgSubs = new Set<(peerId: string, ch: string, msg: Record<string, unknown>) => void>();

const sanitizeName = (raw: string): string => String(raw || '').trim().slice(0, 14) || 'Sailor';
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
  const snap = getMultiplayerState();
  listeners.onState?.(snap);
  stateSubs.forEach((fn) => fn(snap));
}

export function subscribeSquadState(fn: (s: MultiplayerState) => void): () => void {
  stateSubs.add(fn);
  return () => { stateSubs.delete(fn); };
}

export function subscribeNetMessage(fn: (peerId: string, ch: string, msg: Record<string, unknown>) => void): () => void {
  msgSubs.add(fn);
  return () => { msgSubs.delete(fn); };
}

export function setSquadListeners(next: SquadNetListeners): void {
  listeners = next;
}

export function sendNet(channel: 'reliable' | 'unreliable', msg: unknown, peerId?: string): void {
  if (!net) return;
  try {
    const raw = JSON.stringify(msg);
    if (peerId) net.send(channel, peerId, raw);
    else net.broadcast(channel, raw);
  } catch { /* closed */ }
}

function sendTo(peerId: string, msg: NetMsg): void {
  sendNet(CHANNEL, msg, peerId);
}

function broadcast(msg: NetMsg): void {
  sendNet(CHANNEL, msg);
}

function broadcastRoster(): void {
  if (!isHost) return;
  broadcast({ t: 'ROSTER', players, hostId });
  emitState('Connected');
}

function handleMessage(peerId: string, ch: string, raw: string | Blob | ArrayBuffer | ArrayBufferView): void {
  if (typeof raw !== 'string') return;
  let msg: Record<string, unknown> | null = null;
  try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
  if (!msg || typeof msg.t !== 'string') return;

  if (msg.t === 'HELLO' && isHost) {
    const existing = players.find((p) => p.peerId === peerId);
    if (existing) { existing.name = sanitizeName(String(msg.name || '')); broadcastRoster(); return; }
    const free = findFreeRole();
    if (!free) return;
    players.push({ peerId, name: sanitizeName(String(msg.name || '')), role: free, isHost: false, ready: true });
    broadcastRoster();
  } else if (msg.t === 'SELECT_ROLE' && isHost) {
    const role = msg.role as SquadRole;
    if (!SQUAD_ROLES.includes(role)) return;
    const target = players.find((p) => p.peerId === peerId);
    if (!target || players.some((p) => p.role === role && p.peerId !== peerId)) return;
    target.role = role;
    broadcastRoster();
  } else if (msg.t === 'ROSTER' && !isHost) {
    players = Array.isArray(msg.players) ? (msg.players as SquadPlayer[]) : [];
    hostId = typeof msg.hostId === 'string' ? msg.hostId : '';
    emitState('Connected');
  } else if (msg.t === 'START_MATCH') {
    emitState('Launching...');
    listeners.onStartMatch?.((msg.roles as RoleMap) || buildRoleMap(), msg.difficulty as string | undefined);
  } else {
    msgSubs.forEach((fn) => fn(peerId, ch, msg));
  }
}

function bindNetwork(): Network {
  if (net) { net.removeAllListeners(); net.close('reset'); net = null; }
  const instance = new Network(SQUAD_GAME_ID);
  net = instance;
  instance.on('connected', (peer) => { if (!isHost) sendTo(peer.id, { t: 'HELLO', name: localName }); });
  instance.on('disconnected', (peer) => {
    const idx = players.findIndex((p) => p.peerId === peer.id);
    const freedRole = idx >= 0 ? players[idx].role : null;
    if (idx >= 0) players.splice(idx, 1);
    if (isHost) broadcastRoster(); else emitState('Connected');
    listeners.onPeerDrop?.(peer.id, freedRole);
  });
  instance.on('message', (peer, ch, data) => handleMessage(peer.id, ch, data));
  instance.on('signalingerror', (err) => emitState(err.message || 'Signaling error'));
  instance.on('failed', () => emitState('Connection failed'));
  return instance;
}

export async function createRoom(playerName: string): Promise<string> {
  localName = sanitizeName(playerName);
  emitState('Connecting...');
  const instance = bindNetwork();
  isHost = true;
  const code = await instance.create({ codeFormat: 'short', codeLength: 5, maxPlayers: 4, public: false });
  localPeerId = instance.id || 'host';
  hostId = localPeerId;
  roomCode = code.toUpperCase();
  active = true;
  players = [{ peerId: localPeerId, name: localName, role: 'captain', isHost: true, ready: true }];
  emitState('Connected');
  return roomCode;
}

export async function joinRoom(code: string, playerName: string): Promise<boolean> {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) { emitState('Enter a room code'); return false; }
  localName = sanitizeName(playerName);
  emitState('Connecting...');
  const instance = bindNetwork();
  isHost = false;
  const entry = await instance.join(cleanCode);
  if (!entry) { await leaveRoom(); emitState('Room not found'); return false; }
  localPeerId = instance.id || '';
  roomCode = cleanCode;
  active = true;
  emitState('Connected');
  return true;
}

export function selectRole(role: SquadRole): void {
  if (!active || !SQUAD_ROLES.includes(role)) return;
  if (isHost) {
    const me = players.find((p) => p.peerId === localPeerId);
    if (!me || players.some((p) => p.role === role && p.peerId !== localPeerId)) return;
    me.role = role;
    broadcastRoster();
    return;
  }
  if (hostId) sendTo(hostId, { t: 'SELECT_ROLE', role });
  else broadcast({ t: 'SELECT_ROLE', role });
}

export function startMatch(difficulty = 'normal'): RoleMap | null {
  if (!active || !isHost) return null;
  const roles = buildRoleMap();
  broadcast({ t: 'START_MATCH', roles, difficulty });
  emitState('Launching...');
  listeners.onStartMatch?.(roles, difficulty);
  return roles;
}

export async function leaveRoom(): Promise<void> {
  const prev = net;
  net = null; active = false; isHost = false; roomCode = null; localPeerId = ''; hostId = ''; players = [];
  if (prev) {
    prev.removeAllListeners();
    try { await prev.leave(); } catch { /* ignore */ }
    try { prev.close('leave'); } catch { /* ignore */ }
  }
  emitState('Idle');
}
