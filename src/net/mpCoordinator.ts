import * as THREE from 'three';
import { getMultiplayerState, leaveRoom, setLocalSkin, setSquadListeners } from './squadNet.ts';
import { createSubSync } from './subSync.ts';
import { createHijackSync } from './hijackSync.ts';
import { createBridgeSync } from './bridgeSync.ts';
import { createCutsceneVote } from './cutsceneVote.ts';
import { createRadioComms } from '../ui/radioComms.ts';
import { createMultiplayerLobby } from '../ui/multiplayerLobby.ts';
import { createCoopAvatars } from '../game/coopAvatars.ts';

export interface MpCoordinatorDeps {
  container: HTMLElement;
  scene: THREE.Scene;
  onFireTorpedo: () => void;
  onSonarPing: () => void;
  onSquelch: () => void;
  onPhaseSync: (phase: string) => void;
  onReturnToMenu: () => void;
  onLaunchMatch: (difficulty: string) => void;
  onModalChange: () => void;
  onSkipApproved: () => void;
  onSkipLabel: (label: string) => void;
}

/**
 * Clean single coordinator for Multiplayer Parts 1-4 so main.js stays concise
 * and every lobby, overlay, avatar pool, sync timer, and vote resets safely.
 */
export function createMpCoordinator(deps: MpCoordinatorDeps) {
  const radioComms = createRadioComms(deps.container, { onSquelch: deps.onSquelch });
  const coopAvatars = createCoopAvatars(deps.scene);
  const subSync = createSubSync({
    onFireTorpedo: deps.onFireTorpedo,
    onSonarPing: deps.onSonarPing,
    onSfxEvent: (k) => { if (k === 'ping') deps.onSonarPing(); },
  });
  const hijackSync = createHijackSync({
    onPhaseChange: (p) => deps.onPhaseSync(p),
    onPlayerDowned: () => radioComms.showNotice('[SQUAD]', 'Teammate knocked — needs revive!'),
    onPlayerRevived: () => radioComms.showNotice('[SQUAD]', 'Teammate revived!'),
  });
  const cutsceneVote = createCutsceneVote({
    onStatus: (st) => deps.onSkipLabel(st.label),
    onApproved: deps.onSkipApproved,
  });
  const bridgeSync = createBridgeSync({
    onReturnLobby: () => { deps.onReturnToMenu(); mpLobby.open(); },
    onHostDisconnect: () => {
      radioComms.showNotice('[SQUAD]', 'Host disconnected — returning to menu');
      void leaveRoom();
      resetRuntime();
      deps.onReturnToMenu();
    },
  });
  const mpLobby = createMultiplayerLobby(deps.container, {
    onLaunchMatch: (diff) => { resetRuntime(); deps.onLaunchMatch(diff || 'normal'); },
    onOpenChange: deps.onModalChange,
  });

  setSquadListeners({
    onPeerDrop: (peerId) => {
      hijackSync.removePeer(peerId);
      cutsceneVote.onPeerDisconnect(peerId);
      if (getMultiplayerState().active) {
        radioComms.showNotice('[SQUAD]', 'Teammate left — AI Bot took over');
      }
    },
    onHostLeft: () => {
      resetRuntime();
      deps.onReturnToMenu();
    },
  });

  function resetRuntime(): void {
    subSync.reset(); hijackSync.reset(); bridgeSync.reset(); cutsceneVote.reset();
    coopAvatars.hideAll(); radioComms.reset();
  }

  function leaveAndReset(): void {
    resetRuntime();
    void leaveRoom();
  }

  function syncHud(inMatch: boolean, inMenu: boolean, inCutscene: boolean, inPeriscope: boolean, ordersOpen = false): void {
    radioComms.syncVisibility({ inMatch, inMenu, inCutscene, inPeriscope, ordersOpen });
  }

  function tick(dt: number, playingNow: boolean, subState: any, ships: any[], hullHp: number, onClientHull: (hp: number) => void, abActive: boolean): boolean {
    const mpSt = getMultiplayerState();
    if (!mpSt.active) return false;
    const isClient = !mpSt.isHost;
    if (abActive) coopAvatars.update(dt, hijackSync.getRemotes(), (id) => mpSt.players.find((p) => p.peerId === id)?.name || 'Sailor', (id) => mpSt.players.find((p) => p.peerId === id)?.skinId || 'standard');
    if (playingNow) {
      if (mpSt.isHost) subSync.tickHost(dt, subState, ships, hullHp);
      else subSync.tickClient(dt, subState, ships, onClientHull);
    }
    return isClient;
  }

  return {
    openLobby: (code?: string) => mpLobby.open(code),
    isLobbyOpen: () => mpLobby.isOpen(),
    startCutscene: () => cutsceneVote.startCutscene(),
    requestSkip: (fallback: () => void) => {
      if (!getMultiplayerState().active) fallback();
      else cutsceneVote.castVote();
    },
    requestBreachDoor: () => hijackSync.requestBreachDoor(),
    notifyDowned: () => { if (getMultiplayerState().active) hijackSync.sendPlayerDowned(); },
    notifyRevived: (peerId = 'local') => { if (getMultiplayerState().active) hijackSync.sendPlayerRevived(peerId); },
    pingCallForHelp: () => { if (getMultiplayerState().active) { hijackSync.sendPlayerDowned(); radioComms.showNotice('[SQUAD]', 'Help ping sent to squad!'); } },
    syncLocalSkin: (skinId: string) => setLocalSkin(skinId),
    canOperateBridgeStation: (role: 'captain' | 'helmsman' | 'weapons') => bridgeSync.canOperateBridgeStation(role),
    bindDefense: (cb: { onRhib: (id: string, x: number, z: number) => void; onSiege: (hp: number, ph: string) => void; onDoor: (i: number, s: boolean) => void; onPatch: () => void }) => {
      subSync.setCallbacks({ onFireTorpedo: deps.onFireTorpedo, onSonarPing: deps.onSonarPing, onSfxEvent: (k) => { if (k === 'ping') deps.onSonarPing(); }, onDefRhib: cb.onRhib, onDefSiege: cb.onSiege, onDefDoor: cb.onDoor, onDefPatch: cb.onPatch });
      return { sendRhib: subSync.sendDefRhib, sendSiege: subSync.sendDefSiege, sendDoor: subSync.sendDefDoor, sendPatch: subSync.sendDefPatch };
    },
    resetRuntime,
    leaveAndReset,
    syncHud,
    tick,
    dispose: () => {
      resetRuntime();
      for (const m of [coopAvatars, hijackSync, bridgeSync, cutsceneVote, subSync, radioComms, mpLobby]) m.dispose();
    },
  };
}
