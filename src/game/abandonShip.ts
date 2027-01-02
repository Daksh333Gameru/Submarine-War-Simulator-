import { createSdvEscape } from './sdvEscape.ts';
import { createDeckHijack, type BridgePose } from './deckHijack.ts';
import { createSurrenderCutscene } from './surrenderCutscene.ts';
import { createBoardingShipCutscene } from './boardingShipCutscene.ts';
import { createBridgeBreachCutscene } from './bridgeBreachCutscene.ts';
import { createWarshipBridge } from './warshipBridge.ts';
import { createDeckCrewAI } from './deckCrewAI.ts';
import { createHijackHud } from '../ui/hijackHud.ts';
import { createDeployCutscene } from './deployCutscene.ts';
import { createFireCrisisCutscene } from '../cutscenes/fireCrisisCutscene.ts';
import { createSubExplosionCutscene } from '../cutscenes/subExplosionCutscene.ts'; import { isShipBoardable } from './warshipDamageState.ts'; import { setBoardedShipState } from './boardedShipState.ts';
import type { LightPool } from './lightPool.ts';
import type { HealthBarSystem } from '../ui/healthBarSystem.ts';
import type { MedicalSystem } from './medicalSystem.ts';
import type { SquadReviveAi } from './squadReviveAi.ts';
import type { SquadMedicalHud } from '../ui/squadMedicalHud.ts';

export type AbandonState = 'IDLE' | 'ALERT' | 'EXPLOSION' | 'DEPLOY_CUTSCENE' | 'SDV_ESCAPE' | 'BOARDING_SHIP' | 'DECK_HIJACK' | 'BREACH_CUTSCENE' | 'SURRENDER' | 'CAPTURED' | 'SURRENDERED' | 'FAILED';

export const HIJACK_BONUS: Record<string, number> = { easy: 150, normal: 220, hard: 320 };
const CRISIS_SEC = 5.0;

export interface AbandonShipDeps {
  container: HTMLElement; scene: any; camera: any; domElement: HTMLElement; submarine: any;
  interior?: { scene: any; camera: any; escapeBay?: any } | null;
  warmup: { acquire: (q: string) => any };
  getShips: () => any[]; getDifficulty: () => string; getQuality: () => string; isTutorialActive: () => boolean;
  lightPool?: LightPool; healthBars?: HealthBarSystem;
  medical?: MedicalSystem; reviveAi?: SquadReviveAi; squadHud?: SquadMedicalHud; onCallForHelp?: () => void;
  onSound: (kind: string, arg?: any) => void; onSplash: (x: number, z: number, r: number, s: number) => void;
  onStopEnemyFire: () => void; onEnterSequence: () => void; onCaptured: (hijackBonus: number) => void;
  onEnterCapturedShip: (ship: any, hijackBonus: number, pose?: BridgePose) => void;
  onSubDestroyed: (isSurrender?: boolean) => void; onSurrendered: () => void;
  onExplosionLost?: () => void; onFailed: () => void; onCutsceneStart?: () => void;
  onCutsceneSkipReq?: (fallback: () => void) => void; onRequestBreachDoor?: () => void; onPhaseChange?: (phase: AbandonState) => void;
  onVoice?: (text: string) => void;
}

/** Coordinates the 5.0s Fire-Spread Crisis, Explosion, Deploy Launch, SDV Escape, Open-Deck Hijack, Breach, and Surrender. */
export function createAbandonShip(deps: AbandonShipDeps) {
  let state: AbandonState = 'IDLE', triggeredThisMatch = false, alertTimer = CRISIS_SEC, klaxonCd = 0;
  let targetShip: any = null, transitionFade = 0, expBeat = 1, deckTransitioning = false, breachTransitioned = false;
  const intScene = deps.interior?.scene || null, intCam = deps.interior?.camera || null;
  const say = (t: string) => { hud.showCallout(t); if (t) deps.onVoice?.(t); };
  const fireCrisis = intScene ? createFireCrisisCutscene(intScene, deps.onSound) : null;
  const bridge = createWarshipBridge();
  const crewAI = createDeckCrewAI(deps.warmup, say, deps.onSound);
  const sdv = createSdvEscape(deps.scene, deps.camera, deps.domElement, deps.warmup, deps.onSound, say, deps.lightPool);
  const board = createBoardingShipCutscene(deps.scene, deps.camera, deps.onSound, deps.onSplash, say);
  const deck = createDeckHijack(deps.scene, deps.camera, deps.domElement, bridge, crewAI, deps.onSound, say, deps.lightPool, deps.medical, deps.reviveAi, deps.squadHud, deps.onCallForHelp);
  const breach = createBridgeBreachCutscene(deps.scene, deps.camera, bridge, crewAI, { onSound: deps.onSound, onCallout: say, onComplete: () => completeBreach(), lightPool: deps.lightPool });
  const deploy = createDeployCutscene(deps.scene, deps.submarine, { onComplete: () => startSdv(), onSound: deps.onSound }, deps.lightPool, intScene, deps.warmup, deps.getQuality, () => deps.interior?.escapeBay ?? null);
  const surrender = createSurrenderCutscene(deps.scene, deps.camera, deps.submarine, deps.warmup, { lightPool: deps.lightPool, onSound: deps.onSound, onSplash: deps.onSplash, onComplete: () => { state = 'SURRENDERED'; hud.reset(); deps.onSurrendered(); } });
  const explosion = createSubExplosionCutscene(deps.scene, deps.camera, deps.submarine, { interiorScene: intScene, lightPool: deps.lightPool, onSound: deps.onSound, onSplash: deps.onSplash, onComplete: () => { state = 'FAILED'; hud.reset(); if (deps.onExplosionLost) deps.onExplosionLost(); else deps.onFailed(); } });

  function findNearestAliveShip(): any | null {
    const sx = deps.submarine.state.position.x, sz = deps.submarine.state.position.z;
    let best: any = null, bestD = Infinity;
    for (const s of deps.getShips()) { if (!isShipBoardable(s)) continue; const d = Math.hypot(s.x - sx, s.z - sz); if (d < bestD) { bestD = d; best = s; } }
    return best;
  }

  function startExplosion() {
    if (state !== 'ALERT') return;
    hud.lockAlert(); fireCrisis?.stop(); deps.squadHud?.reset(); deps.onSubDestroyed(true); deps.onStopEnemyFire(); deps.onSound('stopAllCutscene', 150);
    state = 'EXPLOSION'; expBeat = 1; transitionFade = 0.0; hud.setMode('BOARDING_SHIP'); hud.setSkipLabel('SKIP >>');
    explosion.start(); deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }
  function startDeploy() {
    fireCrisis?.stop(); deps.squadHud?.reset(); if (!targetShip) targetShip = findNearestAliveShip(); if (!targetShip) { startExplosion(); return; }
    deps.onSubDestroyed(true); deps.onStopEnemyFire(); deps.onSound('stopAllCutscene', 150);
    state = 'DEPLOY_CUTSCENE'; transitionFade = 0.4; deploy.start(targetShip); hud.setMode('BOARDING_SHIP'); hud.setSkipLabel('SKIP >>');
    deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }
  function startSdv() {
    if (!targetShip) targetShip = findNearestAliveShip(); if (!targetShip) { fail(); return; }
    deps.squadHud?.reset(); deps.onSubDestroyed(false); deps.onStopEnemyFire(); deps.onSound('stopAllCutscene', 150);
    state = 'SDV_ESCAPE'; transitionFade = 0.85; sdv.start(deps.submarine.state, targetShip, deps.getDifficulty(), deps.getQuality());
    hud.setMode('SDV_ESCAPE'); deps.onPhaseChange?.(state);
  }
  function startBoarding() {
    if (state !== 'SDV_ESCAPE') return;
    if (!targetShip || !isShipBoardable(targetShip)) targetShip = findNearestAliveShip(); if (!targetShip) { fail(); return; }
    setBoardedShipState(targetShip); sdv.cleanup(); deps.squadHud?.reset(); state = 'BOARDING_SHIP'; transitionFade = 0.5; board.start(targetShip);
    hud.setMode('BOARDING_SHIP'); hud.setSkipLabel('SKIP >>'); deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }
  function startDeck() {
    if (deckTransitioning || state === 'DECK_HIJACK') return;
    if (state !== 'BOARDING_SHIP' && state !== 'SDV_ESCAPE') return;
    if (!targetShip || !isShipBoardable(targetShip)) targetShip = findNearestAliveShip(); if (!targetShip) { fail(); return; }
    setBoardedShipState(targetShip); deckTransitioning = true;
    try { sdv.cleanup(); } catch (e) { console.error('[AbandonShip] sdv.cleanup:', e); }
    try { board.cleanup(); } catch (e) { console.error('[AbandonShip] board.cleanup:', e); }
    deps.medical?.prepareDeckCarryover();
    deps.onStopEnemyFire(); deps.onSound('stopAllCutscene', 150);
    state = 'DECK_HIJACK'; breachTransitioned = false; transitionFade = 0.12;
    hud.clearCallout(); hud.setSkipLabel(''); hud.updateSurrender('', 0); hud.setMode('DECK_HIJACK');
    try { deck.start(targetShip, deps.getDifficulty(), deps.getQuality()); hud.updateDeck(deck.getInitialHud()); } catch (e) { console.error('[AbandonShip] deck.start failed:', e); }
    deckTransitioning = false; deps.onSound('spray'); deps.onPhaseChange?.(state);
  }
  function startBreach() {
    if (state === 'BREACH_CUTSCENE' || state === 'CAPTURED' || state === 'IDLE' || !targetShip) return;
    breachTransitioned = false; deck.pauseForBreach(); deps.squadHud?.reset();
    state = 'BREACH_CUTSCENE'; transitionFade = 0.12;
    hud.clearCallout(); hud.setMode('BREACH_CUTSCENE'); hud.setSkipLabel('SKIP >>');
    breach.start(targetShip); deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }
  function completeBreach() {
    if (breachTransitioned) return;
    breachTransitioned = true;
    const bonus = HIJACK_BONUS[deps.getDifficulty()] || 220, captured = targetShip;
    const others = deps.getShips().filter((s) => s && s.active && s.alive && s.team !== 'player' && s !== captured);
    hud.setSkipLabel(''); hud.clearCallout(); deps.squadHud?.reset();
    const bGroup = bridge.getGroup(); bridge.snapDoorOpen();
    if (bGroup) crewAI.assignToBridge(bGroup, bridge.getConsoleSlots());
    breach.cleanup(); deck.cleanup(); hud.reset();
    state = 'CAPTURED'; deps.onSound('capture');
    if (others.length === 0) { crewAI.cleanup(); bridge.unmount(); deps.onCaptured(bonus); }
    else deps.onEnterCapturedShip(captured, bonus);
  }
  function startSurrender() {
    fireCrisis?.stop(); deps.squadHud?.reset(); if (!targetShip) targetShip = findNearestAliveShip();
    deps.onSubDestroyed(true); deps.onStopEnemyFire(); deps.onSound('stopAllCutscene', 150);
    deploy.reset(); sdv.cleanup(); board.cleanup(); breach.cleanup(); deck.cleanup(); crewAI.cleanup(); bridge.unmount();
    state = 'SURRENDER'; transitionFade = 0.4; hud.setMode('SURRENDER'); hud.setSkipLabel('SKIP >>');
    surrender.start(targetShip, deps.getQuality()); deps.onCutsceneStart?.(); deps.onPhaseChange?.(state);
  }
  function fail() { cleanup(false); state = 'FAILED'; deps.onFailed(); }
  const skipCurrentCutscene = () => {
    deps.onSound('stopAllCutscene', 150);
    if (state === 'EXPLOSION') explosion.finish();
    else if (state === 'DEPLOY_CUTSCENE') deploy.skip();
    else if (state === 'BOARDING_SHIP') startDeck();
    else if (state === 'BREACH_CUTSCENE') breach.finish();
    else if (state === 'SURRENDER') surrender.finish();
  };
  const hud = createHijackHud(deps.container, {
    onGrabGear: startDeploy, onSurrender: startSurrender, onBoardShip: startBoarding,
    onSkipBoard: () => { if (deps.onCutsceneSkipReq) deps.onCutsceneSkipReq(skipCurrentCutscene); else skipCurrentCutscene(); },
    onSkipSurrender: () => { if (deps.onCutsceneSkipReq) deps.onCutsceneSkipReq(skipCurrentCutscene); else skipCurrentCutscene(); },
    onSdvSteer: (x, y) => sdv.setTouchSteer(x, y), onSdvBoost: (on) => sdv.setTouchBoost(on),
    onDeckMove: (x, y) => deck.setTouchMove(x, y), onDeckLook: (dx, dy) => deck.applyLookDelta(dx, dy, true),
    onDeckFire: (on) => deck.setTouchFire(on), onDeckScope: () => deck.toggleAds(),
    onDeckReload: () => deck.triggerReload(), onDeckCrouch: () => deck.toggleCrouch(),
    onDeckCaptureHold: (on) => { if (on) deck.requestSit(); },
  });
  function maybeTrigger(hullHp: number, force = false): boolean {
    if (state !== 'IDLE' || (!force && (triggeredThisMatch || hullHp > 0))) return false;
    triggeredThisMatch = true; targetShip = findNearestAliveShip(); deps.squadHud?.reset();
    alertTimer = CRISIS_SEC; klaxonCd = 0.85; state = 'ALERT';
    deps.onEnterSequence(); fireCrisis?.start(); hud.setMode('ALERT');
    return true;
  }
  function update(dt: number, elapsed: number): boolean {
    if (state === 'IDLE' || state === 'CAPTURED' || state === 'SURRENDERED' || state === 'FAILED') return false;
    if (transitionFade > 0) { transitionFade = Math.max(0, transitionFade - dt * 3.0); hud.setFade(transitionFade); }
    if (state === 'ALERT') {
      alertTimer -= dt; klaxonCd -= dt; if (klaxonCd <= 0) { klaxonCd = 0.9; deps.onSound('klaxon'); }
      fireCrisis?.update(dt, elapsed, alertTimer, intCam, deps.submarine.state); hud.updateAlert(alertTimer, elapsed);
      if (alertTimer <= 0) startExplosion();
      return false;
    }
    if (state === 'EXPLOSION') { const res = explosion.update(dt, intCam); expBeat = res.beat; hud.setBlastFlash(res.flash); hud.setFade(res.fade); return res.beat === 2; }
    if (state === 'DEPLOY_CUTSCENE') { const res = deploy.update(dt, deps.camera, deps.submarine.state.position, deps.submarine.state.heading || 0, intCam); return res.beat === 3; }
    if (state === 'SDV_ESCAPE') { const res = sdv.update(dt); hud.updateSdv(res.hud); if (res.outcome === 'fail') fail(); return true; }
    if (state === 'BOARDING_SHIP') { try { if (board.update(dt)) startDeck(); } catch (e) { console.error('[AbandonShip] board.update:', e); startDeck(); } return true; }
    if (state === 'DECK_HIJACK') {
      let res: ReturnType<typeof deck.update>;
      try { res = deck.update(dt, deps.healthBars); } catch (e) { console.error('[AbandonShip] deck.update:', e); return true; }
      hud.updateDeck(res.hud);
      if (res.outcome === 'fail') fail();
      else if (res.outcome === 'breach') { deps.onRequestBreachDoor?.(); startBreach(); }
      return true;
    }
    if (state === 'BREACH_CUTSCENE') { try { breach.update(dt); } catch (e) { console.error('[AbandonShip] breach.update:', e); completeBreach(); } return true; }
    if (state === 'SURRENDER') { const res = surrender.update(dt, elapsed); hud.updateSurrender(res.radioText, res.fade); return true; }
    return false;
  }
  function releaseBridge() { crewAI.cleanup(); bridge.unmount(); }
  function cleanup(resetFlag = true) {
    deckTransitioning = false; breachTransitioned = false; fireCrisis?.stop(); explosion.cleanup(); deploy.reset(); sdv.cleanup(); board.cleanup(); breach.cleanup(); deck.cleanup();
    surrender.cleanup(); crewAI.cleanup(); bridge.unmount(); hud.reset(); deps.squadHud?.reset(); deps.onSound('stopAllCutscene', 150);
    state = 'IDLE'; alertTimer = CRISIS_SEC; klaxonCd = 0; transitionFade = 0; expBeat = 1; targetShip = null;
    if (resetFlag) triggeredThisMatch = false;
  }
  return {
    maybeTrigger, update, cleanup, releaseBridge, skipCurrentCutscene, startBreach,
    setSkipLabel: (label: string) => hud.setSkipLabel(label),
    triggerCallHelp: () => deck.triggerCallHelp(), setDeckContextHold: (on: boolean) => deck.setContextHold(on), setDeckReviveHold: (on: boolean) => deck.setReviveHold?.(on),
    isDeckActive: () => state === 'DECK_HIJACK',
    getBridge: () => bridge, getCrewAI: () => crewAI, getState: () => state,
    ownsInteriorScene: () => state === 'ALERT' || (state === 'EXPLOSION' && expBeat === 1) || (state === 'DEPLOY_CUTSCENE' && deploy.getBeat() <= 2),
    ownsCamera: () => (state === 'EXPLOSION' && expBeat === 2) || (state === 'DEPLOY_CUTSCENE' && deploy.getBeat() === 3) || state === 'SDV_ESCAPE' || state === 'BOARDING_SHIP' || state === 'DECK_HIJACK' || state === 'BREACH_CUTSCENE' || state === 'SURRENDER',
    isBlockingDefeat: () => state !== 'IDLE' && state !== 'FAILED',
    dispose() { cleanup(true); fireCrisis?.dispose(); explosion.dispose(); deploy.dispose(); sdv.dispose(); board.dispose(); breach.dispose(); deck.dispose(); surrender.dispose(); crewAI.dispose(); bridge.dispose(); hud.dispose(); },
  };
}
