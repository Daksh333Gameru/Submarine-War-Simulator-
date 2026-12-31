import {
  getLocalPeerId,
  getMultiplayerState,
  isRoleBot,
  sendNet,
  subscribeNetMessage,
  type SquadRole,
} from './squadNet.ts';

export type BridgeOutcome = 'victory' | 'warship_lost' | 'surrender' | 'hijack_failed';

export interface MatchEndPayload {
  outcome: BridgeOutcome;
  timeSec: number;
  coins: number;
}

export interface BridgeShipSnap {
  x: number; z: number; yaw: number; speed: number; hull: number; maxHull: number;
}

export interface BridgeHelmInput {
  throttle: number; rudder: number;
}

export interface BridgeSyncCallbacks {
  onHelmInput?: (input: BridgeHelmInput) => void;
  onFireMissile?: (targetId?: number) => void;
  onFireCannon?: (targetId?: number) => void;
  onSonarPing?: () => void;
  onDeployDecoy?: () => void;
  onRepair?: () => void;
  onTagTarget?: (targetId: number) => void;
  onMatchEnd?: (payload: MatchEndPayload) => void;
  onReturnLobby?: () => void;
  onHostDisconnect?: () => void;
}

export interface BridgeSyncApi {
  tickHostShip: (dt: number, x: number, z: number, yaw: number, speed: number, hull: number, maxHull: number) => void;
  sendBridgePose: (dt: number, x: number, y: number, z: number, yaw: number) => void;
  sendBridgeHelm: (dt: number, throttle: number, rudder: number) => void;
  sendFireMissile: (targetId?: number) => void;
  sendFireCannon: (targetId?: number) => void;
  sendSonarPing: () => void;
  sendDeployDecoy: () => void;
  sendRepair: () => void;
  sendTagTarget: (targetId: number) => void;
  broadcastMatchEnd: (payload: MatchEndPayload) => void;
  broadcastReturnLobby: () => void;
  canOperateBridgeStation: (role: SquadRole) => boolean;
  getShipSnap: () => BridgeShipSnap;
  hasShipSnap: () => boolean;
  setCallbacks: (cb: BridgeSyncCallbacks) => void;
  reset: () => void;
  dispose: () => void;
}

const SEND_INTERVAL = 0.066; // ~15Hz

export function createBridgeSync(initialCb: BridgeSyncCallbacks = {}): BridgeSyncApi {
  let cb: BridgeSyncCallbacks = initialCb;
  let shipTimer = 0;
  let poseTimer = 0;
  let helmTimer = 0;
  let hasSnap = false;

  // Pre-allocated scratch payloads (zero per-frame allocations)
  const shipSnap: BridgeShipSnap = { x: 0, z: 0, yaw: 0, speed: 0, hull: 100, maxHull: 100 };
  const shipPayload = { t: 'S4_SHIP', x: 0, z: 0, yaw: 0, spd: 0, hp: 100, mhp: 100 };
  const posePayload = { t: 'S4_POSE', id: '', x: 0, y: 0, z: 0, yaw: 0 };
  const helmPayload = { t: 'S4_HELM', th: 0, ru: 0 };

  const unsub = subscribeNetMessage((_peerId, _ch, msg) => {
    const st = getMultiplayerState();
    if (!st.active) return;
    const t = msg.t;

    if (t === 'S4_SHIP' && !st.isHost) {
      shipSnap.x = Number(msg.x) || 0;
      shipSnap.z = Number(msg.z) || 0;
      shipSnap.yaw = Number(msg.yaw) || 0;
      shipSnap.speed = Number(msg.spd) || 0;
      shipSnap.hull = Number(msg.hp) || 0;
      shipSnap.maxHull = Number(msg.mhp) || 100;
      hasSnap = true;
    } else if (t === 'S4_HELM' && st.isHost) {
      cb.onHelmInput?.({ throttle: Number(msg.th) || 0, rudder: Number(msg.ru) || 0 });
    } else if (t === 'S4_FIRE_MSL' && st.isHost) {
      cb.onFireMissile?.(typeof msg.id === 'number' ? msg.id : undefined);
    } else if (t === 'S4_FIRE_CAN' && st.isHost) {
      cb.onFireCannon?.(typeof msg.id === 'number' ? msg.id : undefined);
    } else if (t === 'S4_PING') {
      cb.onSonarPing?.();
    } else if (t === 'S4_DECOY' && st.isHost) {
      cb.onDeployDecoy?.();
    } else if (t === 'S4_REPAIR') {
      cb.onRepair?.();
    } else if (t === 'S4_TAG' && typeof msg.id === 'number') {
      cb.onTagTarget?.(msg.id);
    } else if (t === 'MATCH_END') {
      cb.onMatchEnd?.({
        outcome: (msg.outcome as BridgeOutcome) || 'victory',
        timeSec: Number(msg.timeSec) || 0,
        coins: Number(msg.coins) || 0,
      });
    } else if (t === 'RETURN_LOBBY') {
      cb.onReturnLobby?.();
    } else if (t === 'HOST_LEFT') {
      cb.onHostDisconnect?.();
    }
  });

  function canOperateBridgeStation(role: SquadRole): boolean {
    const st = getMultiplayerState();
    if (!st.active) return true;
    if (st.localRole === role) return true;
    // 2/3-player smart fallback: Host/Captain can operate any AI bot-filled bridge station
    return st.isHost && isRoleBot(role);
  }

  function tickHostShip(dt: number, x: number, z: number, yaw: number, speed: number, hull: number, maxHull: number): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    shipTimer += dt;
    if (shipTimer < SEND_INTERVAL) return;
    shipTimer = 0;
    shipPayload.x = +x.toFixed(1);
    shipPayload.z = +z.toFixed(1);
    shipPayload.yaw = +yaw.toFixed(3);
    shipPayload.spd = +speed.toFixed(2);
    shipPayload.hp = Math.round(hull);
    shipPayload.mhp = Math.round(maxHull);
    sendNet('unreliable', shipPayload);
  }

  function sendBridgePose(dt: number, x: number, y: number, z: number, yaw: number): void {
    if (!getMultiplayerState().active) return;
    poseTimer += dt;
    if (poseTimer < SEND_INTERVAL) return;
    poseTimer = 0;
    posePayload.id = getLocalPeerId();
    posePayload.x = +x.toFixed(2);
    posePayload.y = +y.toFixed(2);
    posePayload.z = +z.toFixed(2);
    posePayload.yaw = +yaw.toFixed(3);
    sendNet('unreliable', posePayload);
  }

  function sendBridgeHelm(dt: number, throttle: number, rudder: number): void {
    const st = getMultiplayerState();
    if (!st.active || st.isHost) return;
    helmTimer += dt;
    if (helmTimer < SEND_INTERVAL) return;
    helmTimer = 0;
    helmPayload.th = +throttle.toFixed(2);
    helmPayload.ru = +rudder.toFixed(2);
    sendNet('unreliable', helmPayload);
  }

  function broadcastMatchEnd(payload: MatchEndPayload): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    sendNet('reliable', { t: 'MATCH_END', outcome: payload.outcome, timeSec: payload.timeSec, coins: payload.coins });
    cb.onMatchEnd?.(payload);
  }

  function broadcastReturnLobby(): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    sendNet('reliable', { t: 'RETURN_LOBBY' });
    cb.onReturnLobby?.();
  }

  return {
    tickHostShip,
    sendBridgePose,
    sendBridgeHelm,
    sendFireMissile: (targetId) => sendNet('reliable', { t: 'S4_FIRE_MSL', id: targetId }),
    sendFireCannon: (targetId) => sendNet('reliable', { t: 'S4_FIRE_CAN', id: targetId }),
    sendSonarPing: () => sendNet('reliable', { t: 'S4_PING' }),
    sendDeployDecoy: () => sendNet('reliable', { t: 'S4_DECOY' }),
    sendRepair: () => sendNet('reliable', { t: 'S4_REPAIR' }),
    sendTagTarget: (targetId) => sendNet('reliable', { t: 'S4_TAG', id: targetId }),
    broadcastMatchEnd,
    broadcastReturnLobby,
    canOperateBridgeStation,
    getShipSnap: () => shipSnap,
    hasShipSnap: () => hasSnap,
    setCallbacks: (next) => { cb = next; },
    reset: () => { hasSnap = false; shipTimer = 0; poseTimer = 0; helmTimer = 0; },
    dispose: () => { unsub(); hasSnap = false; },
  };
}
