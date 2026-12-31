import {
  getLocalPeerId,
  getMultiplayerState,
  sendNet,
  subscribeNetMessage,
} from './squadNet.ts';
import { setBoardedShipSnapshot } from '../game/boardedShipState.ts';

export type CoopPhase = 'SURRENDER' | 'SDV_ESCAPE' | 'BOARDING' | 'DECK_HIJACK' | 'BREACH_CUTSCENE' | 'DECK_CLEARED' | 'HIJACK_FAILED';

export interface RemotePose {
  peerId: string;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  hp: number;
  downed: boolean;
  bleedout: number;
  muzzleAt: number;
  mode: 'sdv' | 'deck';
}

export interface GuardSnap {
  id: number; x: number; z: number; yaw: number; hp: number; alive: number;
}

export interface HijackSyncCallbacks {
  onPhaseChange?: (phase: CoopPhase) => void;
  onRemoteShot?: (peerId: string, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void;
  onGuardDamageReq?: (guardId: number, dmg: number, fromPeerId: string) => void;
  onGuardHit?: (guardId: number, hp: number) => void;
  onGuardDown?: (guardId: number) => void;
  onPlayerDowned?: (peerId: string) => void;
  onPlayerRevived?: (peerId: string) => void;
}

export interface HijackSyncApi {
  broadcastPhase: (phase: CoopPhase) => void;
  sendBoardedState: (shipId: string, damageStage: number, hpRatio: number) => void;
  requestBoardShip: () => void;
  requestBreachDoor: () => void;
  sendSdvPose: (dt: number, x: number, y: number, z: number, yaw: number, pitch: number) => void;
  sendDeckPose: (dt: number, x: number, y: number, z: number, yaw: number, pitch: number, hp: number, downed: boolean, bleedout: number) => void;
  broadcastGuards: (dt: number, guards: GuardSnap[]) => void;
  sendPlayerShot: (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) => void;
  sendGuardDamageReq: (guardId: number, dmg: number) => void;
  broadcastGuardHit: (guardId: number, hp: number) => void;
  broadcastGuardDown: (guardId: number) => void;
  sendPlayerDowned: () => void;
  sendPlayerRevived: (peerId: string) => void;
  getRemotes: () => Map<string, RemotePose>;
  getGuardSnaps: () => GuardSnap[];
  removePeer: (peerId: string) => void;
  setCallbacks: (cb: HijackSyncCallbacks) => void;
  reset: () => void;
  dispose: () => void;
}

const SEND_INTERVAL = 0.066; // ~15Hz

export function getScaledGuardCount(humanCount: number): number {
  if (humanCount >= 4) return 9;
  if (humanCount >= 2) return 7;
  return 5;
}

export function createHijackSync(initialCb: HijackSyncCallbacks = {}): HijackSyncApi {
  let cb: HijackSyncCallbacks = initialCb;
  let sdvTimer = 0;
  let deckTimer = 0;
  let guardTimer = 0;

  const remotes = new Map<string, RemotePose>();
  const guardSnaps: GuardSnap[] = [];
  const sdvPayload = { t: 'S2_SDV', id: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const deckPayload = { t: 'S3_POS', id: '', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 100, d: 0, bl: 30 };
  const guardPayload = { t: 'S3_GUARDS', g: guardSnaps };

  function ensureRemote(peerId: string, mode: 'sdv' | 'deck'): RemotePose {
    let r = remotes.get(peerId);
    if (!r) {
      r = { peerId, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: 100, downed: false, bleedout: 30, muzzleAt: 0, mode };
      remotes.set(peerId, r);
    }
    r.mode = mode;
    return r;
  }

  const unsub = subscribeNetMessage((peerId, _ch, msg) => {
    const st = getMultiplayerState();
    if (!st.active) return;
    const t = msg.t;

    if (t === 'PHASE_CHANGE') {
      const phase = msg.phase as CoopPhase;
      if (phase) cb.onPhaseChange?.(phase);
    } else if (t === 'BOARDED_STATE' && !st.isHost) {
      const s = Number(msg.stg) || 0; setBoardedShipSnapshot({ shipId: String(msg.id || ''), damageStage: s >= 2 ? 2 : s === 1 ? 1 : 0, hpRatio: Number(msg.hp) || 1 });
    } else if (t === 'REQ_BOARD' && st.isHost) {
      sendNet('reliable', { t: 'PHASE_CHANGE', phase: 'BOARDING' });
      cb.onPhaseChange?.('BOARDING');
    } else if (t === 'REQ_BREACH' && st.isHost) {
      sendNet('reliable', { t: 'PHASE_CHANGE', phase: 'BREACH_CUTSCENE' });
      cb.onPhaseChange?.('BREACH_CUTSCENE');
    } else if (t === 'S2_SDV') {
      const id = String(msg.id || peerId);
      if (id === getLocalPeerId()) return;
      const r = ensureRemote(id, 'sdv');
      r.x = Number(msg.x) || 0; r.y = Number(msg.y) || 0; r.z = Number(msg.z) || 0;
      r.yaw = Number(msg.yaw) || 0; r.pitch = Number(msg.pitch) || 0;
    } else if (t === 'S3_POS') {
      const id = String(msg.id || peerId);
      if (id === getLocalPeerId()) return;
      const r = ensureRemote(id, 'deck');
      r.x = Number(msg.x) || 0; r.y = Number(msg.y) || 0; r.z = Number(msg.z) || 0;
      r.yaw = Number(msg.yaw) || 0; r.pitch = Number(msg.pitch) || 0;
      r.hp = Number(msg.hp) || 0; r.downed = Boolean(msg.d); r.bleedout = Number(msg.bl) || 0;
    } else if (t === 'S3_GUARDS' && !st.isHost && Array.isArray(msg.g)) {
      guardSnaps.length = 0;
      for (let i = 0; i < msg.g.length; i += 1) guardSnaps.push(msg.g[i] as GuardSnap);
    } else if (t === 'PLAYER_SHOT') {
      const id = String(msg.id || peerId);
      const r = remotes.get(id);
      if (r) r.muzzleAt = performance.now();
      cb.onRemoteShot?.(id, Number(msg.ox) || 0, Number(msg.oy) || 0, Number(msg.oz) || 0, Number(msg.dx) || 0, Number(msg.dy) || 0, Number(msg.dz) || 0);
    } else if (t === 'GUARD_DAMAGE_REQ' && st.isHost) {
      cb.onGuardDamageReq?.(Number(msg.gid) || 0, Number(msg.dmg) || 0, peerId);
    } else if (t === 'GUARD_HIT') {
      cb.onGuardHit?.(Number(msg.gid) || 0, Number(msg.hp) || 0);
    } else if (t === 'GUARD_DOWN') {
      cb.onGuardDown?.(Number(msg.gid) || 0);
    } else if (t === 'PLAYER_DOWNED') {
      const id = String(msg.id || peerId);
      const r = remotes.get(id);
      if (r) { r.downed = true; r.hp = 0; r.bleedout = 30; }
      cb.onPlayerDowned?.(id);
    } else if (t === 'PLAYER_REVIVED') {
      const id = String(msg.id || peerId);
      const r = remotes.get(id);
      if (r) { r.downed = false; r.hp = 60; }
      cb.onPlayerRevived?.(id);
    }
  });

  function broadcastPhase(phase: CoopPhase): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    sendNet('reliable', { t: 'PHASE_CHANGE', phase });
    cb.onPhaseChange?.(phase);
  }

  function requestBoardShip(): void {
    const st = getMultiplayerState();
    if (!st.active) return;
    if (st.isHost) broadcastPhase('BOARDING');
    else sendNet('reliable', { t: 'REQ_BOARD' });
  }

  function requestBreachDoor(): void {
    const st = getMultiplayerState();
    if (!st.active) return;
    if (st.isHost) broadcastPhase('BREACH_CUTSCENE');
    else sendNet('reliable', { t: 'REQ_BREACH' });
  }

  function sendSdvPose(dt: number, x: number, y: number, z: number, yaw: number, pitch: number): void {
    if (!getMultiplayerState().active) return;
    sdvTimer += dt;
    if (sdvTimer < SEND_INTERVAL) return;
    sdvTimer = 0;
    sdvPayload.id = getLocalPeerId();
    sdvPayload.x = +x.toFixed(2); sdvPayload.y = +y.toFixed(2); sdvPayload.z = +z.toFixed(2);
    sdvPayload.yaw = +yaw.toFixed(3); sdvPayload.pitch = +pitch.toFixed(3);
    sendNet('unreliable', sdvPayload);
  }

  function sendDeckPose(dt: number, x: number, y: number, z: number, yaw: number, pitch: number, hp: number, downed: boolean, bleedout: number): void {
    if (!getMultiplayerState().active) return;
    deckTimer += dt;
    if (deckTimer < SEND_INTERVAL) return;
    deckTimer = 0;
    deckPayload.id = getLocalPeerId();
    deckPayload.x = +x.toFixed(2); deckPayload.y = +y.toFixed(2); deckPayload.z = +z.toFixed(2);
    deckPayload.yaw = +yaw.toFixed(3); deckPayload.pitch = +pitch.toFixed(3);
    deckPayload.hp = Math.round(hp); deckPayload.d = downed ? 1 : 0; deckPayload.bl = Math.round(bleedout);
    sendNet('unreliable', deckPayload);
  }

  function broadcastGuards(dt: number, guards: GuardSnap[]): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    guardTimer += dt;
    if (guardTimer < SEND_INTERVAL) return;
    guardTimer = 0;
    guardSnaps.length = guards.length;
    for (let i = 0; i < guards.length; i += 1) guardSnaps[i] = guards[i];
    sendNet('unreliable', guardPayload);
  }

  return {
    broadcastPhase,
    sendBoardedState: (shipId, damageStage, hpRatio) => sendNet('reliable', { t: 'BOARDED_STATE', id: shipId, stg: damageStage, hp: hpRatio }),
    requestBoardShip,
    requestBreachDoor,
    sendSdvPose,
    sendDeckPose,
    broadcastGuards,
    sendPlayerShot: (ox, oy, oz, dx, dy, dz) => sendNet('reliable', { t: 'PLAYER_SHOT', id: getLocalPeerId(), ox, oy, oz, dx, dy, dz }),
    sendGuardDamageReq: (gid, dmg) => sendNet('reliable', { t: 'GUARD_DAMAGE_REQ', gid, dmg }),
    broadcastGuardHit: (gid, hp) => sendNet('reliable', { t: 'GUARD_HIT', gid, hp }),
    broadcastGuardDown: (gid) => sendNet('reliable', { t: 'GUARD_DOWN', gid }),
    sendPlayerDowned: () => sendNet('reliable', { t: 'PLAYER_DOWNED', id: getLocalPeerId() }),
    sendPlayerRevived: (peerId) => sendNet('reliable', { t: 'PLAYER_REVIVED', id: peerId }),
    getRemotes: () => remotes,
    getGuardSnaps: () => guardSnaps,
    removePeer: (peerId) => { remotes.delete(peerId); },
    setCallbacks: (next) => { cb = next; },
    reset: () => { remotes.clear(); guardSnaps.length = 0; sdvTimer = 0; deckTimer = 0; guardTimer = 0; },
    dispose: () => { unsub(); remotes.clear(); guardSnaps.length = 0; },
  };
}
