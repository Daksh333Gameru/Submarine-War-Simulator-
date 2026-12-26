import { createSdvEscape } from './sdvEscape.ts';
import { createDeckHijack, type BridgePose } from './deckHijack.ts';
import { createSurrenderCutscene } from './surrenderCutscene.ts';
import { createBoardingShipCutscene } from './boardingShipCutscene.ts';
import { createWarshipBridge } from './warshipBridge.ts';
import { createDeckCrewAI } from './deckCrewAI.ts';
import { createHijackHud } from '../ui/hijackHud.ts';
import { createDeployCutscene } from './deployCutscene.ts';
import type { LightPool } from './lightPool.ts';

export type AbandonState = 'IDLE' | 'ALERT' | 'DEPLOY_CUTSCENE' | 'SDV_ESCAPE' | 'BOARDING_SHIP' | 'DECK_HIJACK' | 'SURRENDER' | 'CAPTURED' | 'SURRENDERED' | 'FAILED';

export const HIJACK_BONUS: Record<string, number> = { easy: 150, normal: 220, hard: 320 };

export interface AbandonShipDeps {
  container: HTMLElement;
  scene: any;
  camera: any;
  domElement: HTMLElement;
  submarine: any;
  warmup: { acquire: (q: string) => any };
  getShips: () => any[];
  getDifficulty: () => string;
  getQuality: () => string;
  isTutorialActive: () => boolean;
  lightPool?: LightPool;
  onSound: (kind: string, arg?: any) => void;
  onSplash: (x: number, z: number, r: number, s: number) => void;
  onStopEnemyFire: () => void;
  onEnterSequence: () => void;
  onCaptured: (hijackBonus: number) => void;
  onEnterCapturedShip: (ship: any, hijackBonus: number, pose: BridgePose) => void;
  onSubDestroyed: (isSurrender?: boolean) => void;
  onSurrendered: () => void;
  onFailed: () => void;
  onCutsceneStart?: () => void;
  onCutsceneSkipReq?: (fallback: () => void) => void;
  onPhaseChange?: (phase: AbandonState) => void;
}

/**
 * Coordinates the complete Abandon Ship, Deploy Launch Cutscene, SDV Escape,
 * Open-Deck Hijack, and Surrender Cutscene lifecycle with deterministic cleanup.
 */
export function createAbandonShip(deps: AbandonShipDeps) {
  let state: AbandonState = 'IDLE', triggeredThisMatch = false, alertTimer = 8.0, klaxonCd = 0, targetShip: any = null, transitionFade = 0;

  const bridge = createWarshipBridge();
  const crewAI = createDeckCrewAI(deps.warmup, (t) => hud.showCallout(t), deps.onSound);
  const sdv = createSdvEscape(deps.scene, deps.camera, deps.domElement, deps.warmup, deps.onSound, (t) => hud.showCallout(t), deps.lightPool);
  const board = createBoardingShipCutscene(deps.scene, deps.camera, deps.onSound, deps.onSplash, (t) => hud.showCallout(t));
  const deck = createDeckHijack(deps.scene, deps.camera, deps.domElement, bridge, crewAI, deps.onSound, (t) => hud.showCallout(t), deps.lightPool);
  const deploy = createDeployCutscene(deps.scene, deps.submarine, { onComplete: () => startSdv() }, deps.lightPool);
  const surrender = createSurrenderCutscene(deps.scene, deps.camera, deps.submarine, deps.warmup, {
    lightPool: deps.lightPool, onSound: deps.onSound, onSplash: deps.onSplash,
    onComplete: () => { state = 'SURRENDERED'; hud.reset(); deps.onSurrendered(); },
  });

  function findNearestAliveShip(): any | null {
    const sx = deps.submarine.state.position.x, sz = deps.submarine.state.position.z;
    let best: any = null, bestD = Infinity;
    for (const s of deps.getShips()) {
      if (!s || !s.active || !s.alive) continue;
      const d = Math.hypot(s.x - sx, s.z - sz);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  function startDeploy() {
    if (!targetShip) targetShip = findNearestAliveShip();
    if (!targetShip) { fail(); return; }
    deps.onSubDestroyed(true); deps.onStopEnemyFire(); deps.onSound('stopAlarm');
    state = 'DEPLOY_CUTSCENE'; transitionFade = 0.65;
    deploy.start(); hud.setMode('BOARDING_SHIP'); hud.setSkipLabel('Skip Scene');
    deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }

  function startSdv() {
    if (!targetShip) targetShip = findNearestAliveShip();
    if (!targetShip) { fail(); return; }
    deps.onSubDestroyed(false); deps.onStopEnemyFire(); deps.onSound('stopAlarm');
    state = 'SDV_ESCAPE'; transitionFade = 1.0;
    sdv.start(deps.submarine.state, targetShip, deps.getDifficulty(), deps.getQuality());
    hud.setMode('SDV_ESCAPE'); deps.onPhaseChange?.(state);
  }

  function startBoarding() {
    if (state !== 'SDV_ESCAPE') return;
    if (!targetShip || !targetShip.alive) targetShip = findNearestAliveShip();
    if (!targetShip) { fail(); return; }
    sdv.cleanup();
    state = 'BOARDING_SHIP'; transitionFade = 0.65;
    board.start(targetShip); hud.setMode('BOARDING_SHIP'); hud.setSkipLabel('Skip Scene');
    deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }

  function startDeck() {
    if (state !== 'BOARDING_SHIP') return;
    if (!targetShip || !targetShip.alive) targetShip = findNearestAliveShip();
    if (!targetShip) { fail(); return; }
    sdv.cleanup(); board.cleanup(); deps.onStopEnemyFire();
    state = 'DECK_HIJACK'; transitionFade = 0.85;
    deck.start(targetShip, deps.getDifficulty(), deps.getQuality());
    hud.setMode('DECK_HIJACK'); hud.updateDeck(deck.getInitialHud());
    deps.onSound('spray'); deps.onPhaseChange?.(state);
  }

  function startSurrender() {
    if (!targetShip) targetShip = findNearestAliveShip();
    deps.onSubDestroyed(true); deps.onStopEnemyFire(); deps.onSound('stopAlarm');
    deploy.reset(); sdv.cleanup(); board.cleanup(); deck.cleanup(); crewAI.cleanup(); bridge.unmount();
    state = 'SURRENDER'; hud.setMode('SURRENDER'); hud.setSkipLabel('Skip Scene');
    surrender.start(targetShip, deps.getQuality());
    deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }

  function fail() { cleanup(false); state = 'FAILED'; deps.onFailed(); }

  const skipCurrentCutscene = () => {
    if (state === 'DEPLOY_CUTSCENE') deploy.skip();
    else if (state === 'BOARDING_SHIP') startDeck();
    else if (state === 'SURRENDER') surrender.finish();
  };

  const hud = createHijackHud(deps.container, {
    onGrabGear: startDeploy,
    onSurrender: startSurrender,
    onBoardShip: startBoarding,
    onSkipBoard: () => { if (deps.onCutsceneSkipReq) deps.onCutsceneSkipReq(skipCurrentCutscene); else skipCurrentCutscene(); },
    onSkipSurrender: () => { if (deps.onCutsceneSkipReq) deps.onCutsceneSkipReq(skipCurrentCutscene); else skipCurrentCutscene(); },
    onSdvSteer: (x, y) => sdv.setTouchSteer(x, y),
    onSdvBoost: (on) => sdv.setTouchBoost(on),
    onDeckMove: (x, y) => deck.setTouchMove(x, y),
    onDeckFire: (on) => deck.setTouchFire(on),
    onDeckReload: () => deck.triggerReload(),
    onDeckCrouch: () => deck.toggleCrouch(),
    onDeckCaptureHold: (on) => { if (on) deck.requestSit(); },
  });

  function maybeTrigger(hullHp: number, force = false): boolean {
    if (triggeredThisMatch && !force) return false;
    if (!force && (hullHp > 15 || state !== 'IDLE' || deps.isTutorialActive())) return false;
    const nearest = findNearestAliveShip();
    if (!nearest) return false;
    triggeredThisMatch = true; targetShip = nearest; alertTimer = 8.0; klaxonCd = 0; state = 'ALERT';
    deps.onEnterSequence();
    hud.setMode('ALERT');
    return true;
  }

  function update(dt: number, elapsed: number): boolean {
    if (state === 'IDLE' || state === 'CAPTURED' || state === 'SURRENDERED' || state === 'FAILED') return false;
    if (transitionFade > 0) { transitionFade = Math.max(0, transitionFade - dt * 2.5); hud.setFade(transitionFade); }

    if (state === 'ALERT') {
      alertTimer -= dt; klaxonCd -= dt;
      if (klaxonCd <= 0) { klaxonCd = 0.85; deps.onSound('klaxon'); }
      deps.submarine.state.roll = Math.sin(elapsed * 5.2) * 0.09 + 0.14;
      hud.updateAlert(alertTimer, elapsed);
      if (alertTimer <= 0) startSurrender();
      return false; // interior renders behind alert card
    }
    if (state === 'DEPLOY_CUTSCENE') {
      deploy.update(dt, deps.camera, deps.submarine.state.position, deps.submarine.state.heading || 0);
      return true;
    }
    if (state === 'SDV_ESCAPE') {
      const res = sdv.update(dt);
      hud.updateSdv(res.hud);
      if (res.outcome === 'fail') fail();
      return true; // owns camera & exterior scene
    }
    if (state === 'BOARDING_SHIP') {
      if (board.update(dt)) startDeck();
      return true; // owns camera & exterior scene
    }
    if (state === 'DECK_HIJACK') {
      const res = deck.update(dt);
      hud.updateDeck(res.hud);
      if (res.outcome === 'fail') fail();
      else if (res.outcome === 'captured') {
        const bonus = HIJACK_BONUS[deps.getDifficulty()] || 220;
        const captured = targetShip;
        const pose = deck.getBridgePose();
        const others = deps.getShips().filter((s) => s && s.active && s.alive && s.team !== 'player' && s !== captured);
        deck.cleanup(); hud.reset(); state = 'CAPTURED';
        deps.onSound('capture');
        if (others.length === 0) { crewAI.cleanup(); bridge.unmount(); deps.onCaptured(bonus); }
        else deps.onEnterCapturedShip(captured, bonus, pose);
      }
      return true; // owns camera & exterior scene
    }
    if (state === 'SURRENDER') {
      const res = surrender.update(dt, elapsed);
      hud.updateSurrender(res.radioText, res.fade);
      return true; // owns camera & exterior scene
    }
    return false;
  }

  function releaseBridge() { crewAI.cleanup(); bridge.unmount(); }

  function cleanup(resetFlag = true) {
    deploy.reset(); sdv.cleanup(); board.cleanup(); deck.cleanup(); surrender.cleanup(); crewAI.cleanup(); bridge.unmount(); hud.reset(); deps.onSound('stopAlarm');
    state = 'IDLE'; alertTimer = 8.0; klaxonCd = 0; transitionFade = 0; targetShip = null;
    if (resetFlag) triggeredThisMatch = false;
  }

  return {
    maybeTrigger,
    update,
    cleanup,
    releaseBridge,
    skipCurrentCutscene,
    setSkipLabel: (label: string) => hud.setSkipLabel(label),
    getBridge: () => bridge,
    getCrewAI: () => crewAI,
    getState: () => state,
    ownsCamera: () => state === 'DEPLOY_CUTSCENE' || state === 'SDV_ESCAPE' || state === 'BOARDING_SHIP' || state === 'DECK_HIJACK' || state === 'SURRENDER',
    isBlockingDefeat: () => state === 'ALERT' || state === 'DEPLOY_CUTSCENE' || state === 'SDV_ESCAPE' || state === 'BOARDING_SHIP' || state === 'DECK_HIJACK' || state === 'SURRENDER' || state === 'CAPTURED' || state === 'SURRENDERED',
    dispose() { cleanup(true); deploy.dispose(); sdv.dispose(); board.dispose(); deck.dispose(); surrender.dispose(); crewAI.dispose(); bridge.dispose(); hud.dispose(); },
  };
}
