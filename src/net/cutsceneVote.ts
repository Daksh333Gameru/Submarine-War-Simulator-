import {
  getLocalPeerId,
  getMultiplayerState,
  sendNet,
  subscribeNetMessage,
} from './squadNet.ts';

export interface CutsceneVoteStatus {
  votes: number;
  required: number;
  total: number;
  hasVoted: boolean;
  label: string;
}

export interface CutsceneVoteCallbacks {
  onStatus?: (status: CutsceneVoteStatus) => void;
  onApproved?: () => void;
}

export interface CutsceneVoteApi {
  startCutscene: () => void;
  castVote: () => void;
  onPeerDisconnect: (peerId: string) => void;
  getStatus: () => CutsceneVoteStatus;
  setCallbacks: (cb: CutsceneVoteCallbacks) => void;
  reset: () => void;
  dispose: () => void;
}

/**
 * Multiplayer 50% majority cutscene skip voting.
 * - Solo mode (!active): instant 1-tap skip (calls onApproved immediately).
 * - Multiplayer: required = Math.ceil(activeHumanCount / 2)
 *   (4 -> 2, 3 -> 2, 2 -> 1, 1 -> 1).
 */
export function createCutsceneVote(initialCb: CutsceneVoteCallbacks = {}): CutsceneVoteApi {
  let cb: CutsceneVoteCallbacks = initialCb;
  const voters = new Set<string>();
  let localVoted = false;
  let lastVotes = 0;
  let lastRequired = 1;
  let lastTotal = 1;
  let approved = false;

  function calcRequired(humanCount: number): number {
    return Math.max(1, Math.ceil(Math.max(1, humanCount) / 2));
  }

  function makeStatus(votes: number, required: number, total: number): CutsceneVoteStatus {
    const isMp = getMultiplayerState().active;
    const label = !isMp
      ? 'SKIP >>'
      : localVoted
        ? `VOTED (${votes}/${required})`
        : `SKIP (${votes}/${required})`;
    return { votes, required, total, hasVoted: localVoted, label };
  }

  function emitLocal(): void {
    cb.onStatus?.(makeStatus(lastVotes, lastRequired, lastTotal));
  }

  function broadcastStatusAndMaybeApprove(): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost || approved) return;
    const total = Math.max(1, st.players.length);
    const required = calcRequired(total);
    const votes = voters.size;
    lastVotes = votes;
    lastRequired = required;
    lastTotal = total;

    sendNet('reliable', { t: 'CS_SKIP_STATUS', votes, required, total });
    emitLocal();

    if (votes >= required) {
      approved = true;
      sendNet('reliable', { t: 'CS_SKIP_APPROVED' });
      cb.onApproved?.();
    }
  }

  const unsub = subscribeNetMessage((peerId, _ch, msg) => {
    const st = getMultiplayerState();
    if (!st.active) return;

    if (msg.t === 'CS_SKIP_VOTE' && st.isHost) {
      if (approved) return;
      const voterId = String(msg.id || peerId);
      if (!voterId || voters.has(voterId)) return;
      voters.add(voterId);
      broadcastStatusAndMaybeApprove();
    } else if (msg.t === 'CS_SKIP_STATUS' && !st.isHost) {
      lastVotes = Number(msg.votes) || 0;
      lastRequired = Math.max(1, Number(msg.required) || 1);
      lastTotal = Math.max(1, Number(msg.total) || 1);
      emitLocal();
    } else if (msg.t === 'CS_SKIP_APPROVED' && !st.isHost) {
      if (approved) return;
      approved = true;
      cb.onApproved?.();
    }
  });

  function startCutscene(): void {
    voters.clear();
    localVoted = false;
    approved = false;
    const st = getMultiplayerState();
    lastTotal = Math.max(1, st.active ? st.players.length : 1);
    lastRequired = calcRequired(lastTotal);
    lastVotes = 0;
    emitLocal();
  }

  function castVote(): void {
    const st = getMultiplayerState();
    // Solo mode: instant 1-tap skip
    if (!st.active) {
      cb.onApproved?.();
      return;
    }
    if (approved || localVoted) return;
    localVoted = true;
    if (st.isHost) {
      voters.add(getLocalPeerId() || 'host');
      broadcastStatusAndMaybeApprove();
    } else {
      sendNet('reliable', { t: 'CS_SKIP_VOTE', id: getLocalPeerId() });
      emitLocal();
    }
  }

  function onPeerDisconnect(peerId: string): void {
    const st = getMultiplayerState();
    if (!st.active || !st.isHost || approved) return;
    voters.delete(peerId);
    broadcastStatusAndMaybeApprove();
  }

  function reset(): void {
    voters.clear();
    localVoted = false;
    approved = false;
    lastVotes = 0;
    lastRequired = 1;
    lastTotal = 1;
  }

  return {
    startCutscene,
    castVote,
    onPeerDisconnect,
    getStatus: () => makeStatus(lastVotes, lastRequired, lastTotal),
    setCallbacks: (next) => { cb = next; },
    reset,
    dispose: () => {
      unsub();
      reset();
    },
  };
}
