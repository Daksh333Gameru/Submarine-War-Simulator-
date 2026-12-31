import { getMultiplayerState, isRoleBot, sendNet, subscribeNetMessage, type SquadRole } from './squadNet.ts';

export interface SubSnapshot {
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  speed: number; depth: number; hull: number;
  cd: number; targetId: number;
}
export interface ShipSnapshot {
  id: number; x: number; z: number; yaw: number; hp: number; maxHp: number; alive: number;
}
export interface ProjSnapshot {
  id: number; type: number; team: number; x: number; y: number; z: number; yaw: number; pitch: number;
}
export interface HelmInputMsg {
  throttle: number; rudder: number; depthDelta: number; evade: boolean;
}
export interface Stage1Callbacks {
  onHelmInput?: (input: HelmInputMsg) => void;
  onFireTorpedo?: (targetId?: number) => void;
  onFireMissile?: (targetId?: number) => void;
  onSonarPing?: () => void;
  onDeployDecoy?: () => void;
  onTagTarget?: (targetId: number) => void;
  onHullFailing?: () => void;
  onSfxEvent?: (kind: 'launch' | 'ping' | 'impact' | 'decoy') => void;
  onDefRhib?: (shipId: string, x: number, z: number) => void;
  onDefSiege?: (hp: number, phase: string) => void;
  onDefDoor?: (idx: number, sealed: boolean) => void;
  onDefPatch?: () => void;
}

const SNAPSHOT_INTERVAL = 0.066; // ~15Hz
const LERP_RATE = 10;

export interface SubSyncApi {
  tickHost: (dt: number, sub: any, ships: any[], hullHp: number, projs?: any[], activeTargetId?: number) => void;
  tickClient: (dt: number, sub: any, ships: any[], onHull?: (hp: number) => void) => void;
  sendHelmInput: (dt: number, input: HelmInputMsg) => void;
  sendFireTorpedo: (targetId?: number) => void;
  sendFireMissile: (targetId?: number) => void;
  sendSonarPing: () => void;
  sendDeployDecoy: () => void;
  sendTagTarget: (targetId: number) => void;
  sendHullFailing: () => void;
  broadcastSfx: (kind: 'launch' | 'ping' | 'impact' | 'decoy') => void;
  sendDefRhib: (shipId: string, x: number, z: number) => void;
  sendDefSiege: (hp: number, phase: string) => void;
  sendDefDoor: (idx: number, sealed: boolean) => void;
  sendDefPatch: () => void;
  canOperateStation: (role: SquadRole) => boolean;
  setCallbacks: (cb: Stage1Callbacks) => void;
  reset: () => void;
  dispose: () => void;
}

export function createSubSync(initialCb: Stage1Callbacks = {}): SubSyncApi {
  let cb: Stage1Callbacks = initialCb;
  let hostTimer = 0;
  let helmTimer = 0;
  let hasSnap = false;

  // Pre-allocated scratch buffers (zero per-frame allocations)
  const subSnap: SubSnapshot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, depth: 0, hull: 100, cd: 0, targetId: -1 };
  const shipSnaps: ShipSnapshot[] = [];
  const projSnaps: ProjSnapshot[] = [];
  const snapPayload = { t: 'S1_SNAP', s: subSnap, e: shipSnaps, p: projSnaps };
  const helmPayload = { t: 'S1_HELM', th: 0, ru: 0, dd: 0, ev: 0 };

  const unsub = subscribeNetMessage((_peerId, _ch, msg) => {
    const st = getMultiplayerState();
    if (!st.active) return;
    const t = msg.t;

    if (t === 'S1_SNAP' && !st.isHost) {
      const s = msg.s as SubSnapshot | undefined;
      if (s) {
        subSnap.x = s.x; subSnap.y = s.y; subSnap.z = s.z;
        subSnap.yaw = s.yaw; subSnap.pitch = s.pitch; subSnap.roll = s.roll;
        subSnap.speed = s.speed; subSnap.depth = s.depth; subSnap.hull = s.hull;
        subSnap.cd = s.cd; subSnap.targetId = s.targetId;
        hasSnap = true;
      }
      if (Array.isArray(msg.e)) {
        shipSnaps.length = 0;
        for (let i = 0; i < msg.e.length; i += 1) shipSnaps.push(msg.e[i] as ShipSnapshot);
      }
      if (Array.isArray(msg.p)) {
        projSnaps.length = 0;
        for (let i = 0; i < msg.p.length; i += 1) projSnaps.push(msg.p[i] as ProjSnapshot);
      }
    } else if (t === 'S1_HELM' && st.isHost) {
      cb.onHelmInput?.({
        throttle: Number(msg.th) || 0,
        rudder: Number(msg.ru) || 0,
        depthDelta: Number(msg.dd) || 0,
        evade: Boolean(msg.ev),
      });
    } else if (t === 'S1_FIRE_TORP') {
      if (st.isHost) cb.onFireTorpedo?.(typeof msg.id === 'number' ? msg.id : undefined);
    } else if (t === 'S1_FIRE_MSL') {
      if (st.isHost) cb.onFireMissile?.(typeof msg.id === 'number' ? msg.id : undefined);
    } else if (t === 'S1_PING') {
      cb.onSonarPing?.();
      cb.onSfxEvent?.('ping');
    } else if (t === 'S1_DECOY') {
      if (st.isHost) cb.onDeployDecoy?.();
      cb.onSfxEvent?.('decoy');
    } else if (t === 'S1_TAG') {
      if (typeof msg.id === 'number') cb.onTagTarget?.(msg.id);
    } else if (t === 'S1_HULL_FAIL') {
      cb.onHullFailing?.();
    } else if (t === 'S1_SFX') {
      const k = msg.k as 'launch' | 'ping' | 'impact' | 'decoy';
      if (k) cb.onSfxEvent?.(k);
    } else if (t === 'DEF_RHIB' && !st.isHost) {
      cb.onDefRhib?.(String(msg.id || ''), Number(msg.x) || 0, Number(msg.z) || 0);
    } else if (t === 'DEF_SIEGE' && !st.isHost) {
      cb.onDefSiege?.(Number(msg.hp) || 0, String(msg.ph || 'IDLE'));
    } else if (t === 'DEF_DOOR') {
      cb.onDefDoor?.(Number(msg.i) || 0, Boolean(msg.s));
    } else if (t === 'DEF_PATCH' && !st.isHost) {
      cb.onDefPatch?.();
    }
  });

  function canOperateStation(role: SquadRole): boolean {
    const st = getMultiplayerState();
    if (!st.active) return true;
    if (st.localRole === role) return true;
    // Smart 2/3-player fallback: Host can operate any AI bot-occupied seat
    return st.isHost && isRoleBot(role);
  }

  function tickHost(dt: number, sub: any, ships: any[], hullHp: number, projs: any[] = [], activeTargetId = -1): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost) return;
    hostTimer += dt;
    if (hostTimer < SNAPSHOT_INTERVAL) return;
    hostTimer = 0;

    const p = sub.position;
    subSnap.x = +p.x.toFixed(2); subSnap.y = +p.y.toFixed(2); subSnap.z = +p.z.toFixed(2);
    subSnap.yaw = +(sub.heading ?? sub.yaw ?? 0).toFixed(3);
    subSnap.pitch = +(sub.pitch ?? 0).toFixed(3);
    subSnap.roll = +(sub.roll ?? 0).toFixed(3);
    subSnap.speed = +(sub.speed ?? 0).toFixed(2);
    subSnap.depth = +(sub.depth ?? 0).toFixed(2);
    subSnap.hull = Math.round(hullHp);
    subSnap.targetId = activeTargetId;

    shipSnaps.length = ships.length;
    for (let i = 0; i < ships.length; i += 1) {
      const sh = ships[i];
      const sp = sh.position || sh.root?.position;
      if (!shipSnaps[i]) shipSnaps[i] = { id: i, x: 0, z: 0, yaw: 0, hp: 0, maxHp: 100, alive: 1 };
      const dst = shipSnaps[i];
      dst.id = i;
      dst.x = sp ? +sp.x.toFixed(1) : 0;
      dst.z = sp ? +sp.z.toFixed(1) : 0;
      dst.yaw = sh.root ? +sh.root.rotation.y.toFixed(2) : 0;
      dst.hp = Math.round(sh.hp ?? 0);
      dst.maxHp = Math.round(sh.maxHp ?? 100);
      dst.alive = sh.destroyed || sh.sunk ? 0 : 1;
    }

    projSnaps.length = projs.length;
    for (let i = 0; i < projs.length; i += 1) {
      const pr = projs[i];
      const pp = pr.position || pr.mesh?.position;
      if (!projSnaps[i]) projSnaps[i] = { id: i, type: 0, team: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
      const dst = projSnaps[i];
      dst.id = i; dst.type = pr.type === 'missile' ? 1 : 0; dst.team = pr.team === 'enemy' ? 1 : 0;
      dst.x = pp ? +pp.x.toFixed(1) : 0; dst.y = pp ? +pp.y.toFixed(1) : 0; dst.z = pp ? +pp.z.toFixed(1) : 0;
      dst.yaw = +(pr.yaw ?? 0).toFixed(2); dst.pitch = +(pr.pitch ?? 0).toFixed(2);
    }

    sendNet('unreliable', snapPayload);
  }

  function tickClient(dt: number, sub: any, ships: any[], onHull?: (hp: number) => void): void {
    const st = getMultiplayerState();
    if (!st.active || st.isHost || !hasSnap) return;
    const k = Math.min(1, dt * LERP_RATE);
    const p = sub.position;
    p.x += (subSnap.x - p.x) * k;
    p.y += (subSnap.y - p.y) * k;
    p.z += (subSnap.z - p.z) * k;
    if (typeof sub.heading === 'number') sub.heading += (subSnap.yaw - sub.heading) * k;
    if (typeof sub.depth === 'number') sub.depth += (subSnap.depth - sub.depth) * k;
    if (typeof sub.speed === 'number') sub.speed += (subSnap.speed - sub.speed) * k;
    onHull?.(subSnap.hull);

    for (let i = 0; i < shipSnaps.length && i < ships.length; i += 1) {
      const src = shipSnaps[i];
      const sh = ships[i];
      const sp = sh.position || sh.root?.position;
      if (sp) {
        sp.x += (src.x - sp.x) * k;
        sp.z += (src.z - sp.z) * k;
      }
      if (sh.root) sh.root.rotation.y += (src.yaw - sh.root.rotation.y) * k;
      sh.hp = src.hp;
    }
  }

  function sendHelmInput(dt: number, input: HelmInputMsg): void {
    const st = getMultiplayerState();
    if (!st.active || st.isHost || st.localRole !== 'helmsman') return;
    helmTimer += dt;
    if (helmTimer < SNAPSHOT_INTERVAL) return;
    helmTimer = 0;
    helmPayload.th = +input.throttle.toFixed(2);
    helmPayload.ru = +input.rudder.toFixed(2);
    helmPayload.dd = +input.depthDelta.toFixed(2);
    helmPayload.ev = input.evade ? 1 : 0;
    sendNet('unreliable', helmPayload);
  }

  return {
    tickHost,
    tickClient,
    sendHelmInput,
    sendFireTorpedo: (targetId) => sendNet('reliable', { t: 'S1_FIRE_TORP', id: targetId }),
    sendFireMissile: (targetId) => sendNet('reliable', { t: 'S1_FIRE_MSL', id: targetId }),
    sendSonarPing: () => sendNet('reliable', { t: 'S1_PING' }),
    sendDeployDecoy: () => sendNet('reliable', { t: 'S1_DECOY' }),
    sendTagTarget: (targetId) => sendNet('reliable', { t: 'S1_TAG', id: targetId }),
    sendHullFailing: () => sendNet('reliable', { t: 'S1_HULL_FAIL' }),
    broadcastSfx: (kind) => sendNet('reliable', { t: 'S1_SFX', k: kind }),
    sendDefRhib: (shipId, x, z) => sendNet('reliable', { t: 'DEF_RHIB', id: shipId, x: +x.toFixed(1), z: +z.toFixed(1) }),
    sendDefSiege: (hp, phase) => sendNet('reliable', { t: 'DEF_SIEGE', hp: Math.round(hp), ph: phase }),
    sendDefDoor: (idx, sealed) => sendNet('reliable', { t: 'DEF_DOOR', i: idx, s: sealed ? 1 : 0 }),
    sendDefPatch: () => sendNet('reliable', { t: 'DEF_PATCH' }),
    canOperateStation,
    setCallbacks: (next) => { cb = next; },
    reset: () => { hasSnap = false; hostTimer = 0; helmTimer = 0; shipSnaps.length = 0; projSnaps.length = 0; },
    dispose: () => { unsub(); hasSnap = false; shipSnaps.length = 0; projSnaps.length = 0; },
  };
}
