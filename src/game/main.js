import { createRenderSetup, detectSoftwareWebGL } from './renderer.js';
import { createHullTextures, createSeabedTexture, createSoftParticleTexture } from './textures.js';
import { createOceanSystem, getWaveHeight, SUN_DIRECTION } from './ocean.js';
import { createWaterPhysics } from './waterPhysics.js';
import { createPlanarReflection } from './planarReflection.js';
import { createPostFx } from './postFx.js';
import { createLensDroplets } from './lensDroplets.js';
import { createSubmarine } from './submarine.js';
import { createUnderwaterSystem } from './underwater.js';
import { createSurfaceWakeSystem } from './surfaceWake.js';
import { updateUnderwaterCaustics } from './hullCaustics.js';
import { createCameraRig } from './camera.js';
import { createInputController } from './controls.js';
import { createHud } from './ui.js';
import { createMainMenu } from './menu.js';
import { createMultiplayerLobby } from '../ui/multiplayerLobby.ts';
import { getMultiplayerState } from '../net/squadNet.ts';
import { createSubSync } from '../net/subSync.ts';
import { createRadioComms } from '../ui/radioComms.ts';
import { createHijackSync } from '../net/hijackSync.ts'; import { createCoopAvatars } from './coopAvatars.ts';
import { createCutsceneVote } from '../net/cutsceneVote.ts'; import { createBridgeSync } from '../net/bridgeSync.ts';
import { createSettingsModal } from './settingsModal.js';
import { createVictoryModal } from './victoryModal.js';
import { createDefeatModal } from './defeatModal.js';
import { createEnemyAI } from './enemyAI.js';
import { createEnemyProjectileSystem } from './enemyProjectiles.js';
import { createDepthChargeSystem } from './depthCharges.js';
import { createTutorialFlow } from './tutorialFlow.ts';
import { createMissionTracker, generateMissionSpawns, normalizeDifficulty } from './mission.js';
import { createAudioEngine } from './audio.js';
import { createViewportManager } from './viewport.js';
import { createPwaInstaller } from './pwaInstall.js';
import { createWeaponSystem } from './weapons.js';
import { createInteriorSystem } from './interior.js';
import { createInteriorHud } from './interiorHud.js';
import { createCrewAI } from './crewAI.js';
import { createCrewHud } from './crewHud.js';
import { createPeriscopeSystem } from './periscope.js';
import { createPeriscopeHud } from './periscopeHud.js';
import { createUiPolish } from './uiPolish.js';
import { createBoardingCutscene } from './boardingCutscene.js';
import { createAbandonShip } from './abandonShip.ts';
import { addCoins, calculateMatchPayout, getCoins, getSinkReward, showCoinToast } from './economy.ts';
import { createCrewShop } from '../ui/crewShop.ts'; import { createExitConfirmModal, createContextLostOverlay } from '../ui/exitConfirmModal.ts';
import { claimAnimationLoop, isMobileDevice } from './resourceTracker.ts'; import { createCapturedShip } from './capturedShip.ts'; import { createCapturedHud } from '../ui/capturedHud.ts'; import { createLightPool } from './lightPool.ts';
import { safeStorage } from '../utils/safeStorage.js'; import { portalHooks } from '../utils/portalHooks.js';

const STORAGE_GFX_KEY = 'pelagic_cmd_gfx', STORAGE_CTRL_KEY = 'pelagic_cmd_ctrl';
const normQ = (q) => (q === 'low' ? 'low' : q === 'ultra' ? 'ultra' : 'high'), normCtrl = (c) => (c === 'touch' ? 'touch' : c === 'keyboard' ? 'keyboard' : 'auto');

export function initSubmarineGame(container) {
  const probe = detectSoftwareWebGL(); if (!probe.supported) return null;
  const isSoftwareGl = probe.isSoftware;
  let quality = normQ(safeStorage.getItem(STORAGE_GFX_KEY)), controlPref = normCtrl(safeStorage.getItem(STORAGE_CTRL_KEY));
  let difficulty = 'normal', station = 'walk', disposed = false, contextLost = false, tabBlurred = false, frameId = 0, elapsed = 0;

  const gfx = createRenderSetup(container, quality, isSoftwareGl), { renderer, scene, camera, lights } = gfx;
  const lightPool = createLightPool(scene), audio = createAudioEngine(), uiPolish = createUiPolish(container, audio), mission = createMissionTracker();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const hullTextures = createHullTextures(maxAniso), seabedTex = createSeabedTexture(maxAniso), particleTex = createSoftParticleTexture();
  const ocean = createOceanSystem(scene, seabedTex, quality), waterPhysics = createWaterPhysics(renderer, quality);
  const planarReflection = createPlanarReflection(renderer), postFx = createPostFx(renderer, scene, camera);
  const lensDroplets = createLensDroplets(container), submarine = createSubmarine(scene, hullTextures);
  const underwater = createUnderwaterSystem(scene, particleTex, lights, quality), surfaceWake = createSurfaceWakeSystem(scene, particleTex, quality);
  const interior = createInteriorSystem(renderer.domElement, renderer, particleTex, maxAniso, quality);
  const periscope = createPeriscopeSystem(renderer.domElement), baseCamFov = camera.fov;
  const cameraRig = createCameraRig(camera, renderer.domElement, submarine.state.position, ocean.SEABED_Y, isSoftwareGl);

  let hud = null, menu = null, settingsModal = null, exitModal = null, victoryModal = null, defeatModal = null, crewShop = null, interiorHud = null, periscopeHud = null, crewHud = null, viewport = null, hullHp = 100, damageTaken = 0, playerDead = false, subDestroyed = false, subAbandoned = false, defeatDelay = 0, dcWarnTimer = 0, hitFlash = 0, lastPingAt = -9;
  const reflHidden = [ocean.oceanMesh, surfaceWake.wakeMesh];
  const isInMenu = () => Boolean(menu && menu.isOpen()), isModalOpen = () => Boolean(settingsModal && settingsModal.isOpen()), isExitOpen = () => Boolean(exitModal && exitModal.isOpen()), isShopOpen = () => Boolean(crewShop && crewShop.isOpen());
  const isVictoryOpen = () => Boolean(victoryModal && victoryModal.isOpen()), isDefeatOpen = () => Boolean(defeatModal && defeatModal.isOpen()), isSimPaused = () => tabBlurred || (isModalOpen() && !isInMenu()) || isExitOpen() || isShopOpen() || isVictoryOpen() || isDefeatOpen();
  const syncCamLock = () => { cameraRig.controls.enabled = false; };
  const syncPortal = () => { if (!disposed && !playerDead && !isInMenu() && !cutscene.isActive() && !isSimPaused()) portalHooks.onGameplayStart(); else portalHooks.onGameplayStop(); };
  const buildPayout = (victory) => { const snap = mission.getSnapshot(), payout = calculateMatchPayout({ difficulty, victory, sunk: snap.sunk }); const balance = addCoins(payout.total); if (menu) menu.syncCoins(balance); return { ...snap, damageTaken: Math.min(100, Math.round(damageTaken)), payout, balance }; };

  const applyEnemyBlast = (pos, dist, dmg, meta) => {
    weapons.spawnDepthBlast(pos, dist, meta); if (!meta || meta.team !== 'enemy' || dmg <= 0 || playerDead || isVictoryOpen()) return;
    if (capturedShip.isActive()) { capturedShip.takeDamage(dmg); return; }
    if (subDestroyed || subAbandoned) return;
    const applied = Math.min(hullHp, dmg); hullHp = Math.max(0, hullHp - dmg); damageTaken += applied; hitFlash = Math.min(1, 0.45 + dmg / 38); audio.playAlertCue('hullHit');
    if (hullHp <= 15 && abandonShip.maybeTrigger(hullHp)) return;
    if (hullHp <= 0 && !abandonShip.isBlockingDefeat()) { playerDead = true; defeatDelay = 1.2; inputController.setEnabled(false); setStation('walk'); inputController.state.depthTarget = submarine.MAX_DEPTH_M; portalHooks.onGameplayStop(); }
  };
  const onThreatAudio = (dx, dz) => { const p = capturedShip.isActive() ? capturedShip.getTargetState().position : submarine.state.position; const d = Math.hypot(dx - p.x, dz - p.z); if (!isInMenu() && d < 280) audio.playAlertCue('dcDrop', d); if (d < 140) dcWarnTimer = 2.6; };
  const depthCharges = createDepthChargeSystem(scene, ocean.SEABED_Y, { onDropSound: onThreatAudio, onBlast: applyEnemyBlast });
  const enemyProjectiles = createEnemyProjectileSystem(scene, particleTex, { onLaunchSound: onThreatAudio, onBlast: applyEnemyBlast });
  const clearAllActiveProjectiles = () => { depthCharges.reset(); enemyProjectiles.reset(); weapons.clearActiveTorpedoes(); capturedShip.clearMissiles(); dcWarnTimer = 0; };
  const enemyAI = createEnemyAI({ onHuntStart: () => { if (!playerDead && !isInMenu() && elapsed - lastPingAt > 3.5) { lastPingAt = elapsed; audio.playAlertCue('ping'); } }, onDropDepthCharge: (x, z, depth, dmg, delay, meta) => { if (!playerDead && !isVictoryOpen() && !capturedShip.isActive() && !subAbandoned) depthCharges.drop(x, z, depth, dmg, delay, meta); }, onFireMissile: (ship, delay) => { if (!playerDead && !isVictoryOpen() && !capturedShip.isInGrace() && (!subAbandoned || capturedShip.isActive())) enemyProjectiles.fireFromShip(ship, capturedShip.isActive() ? capturedShip.getTargetRoot() : submarine.parts.root, capturedShip.isActive() ? capturedShip.getTargetState() : submarine.state, difficulty, delay); } });
  const weapons = createWeaponSystem(scene, particleTex, ocean.SEABED_Y, quality, {
    shipTextures: hullTextures, initialSpawns: [], onLaunchSound: () => audio.playSupersonicLaunch(),
    onExplosionSound: (d, h) => audio.playTorpedoExplosion(d, h), onBlastShake: (amt) => { cameraRig.addShake(amt); interior.addShake(amt); },
    onWaterSplash: (x, z, r, s) => waterPhysics.addSplash(x, z, r, s), onNoiseDatum: (x, z, r, d, sev) => enemyAI.reportNoiseDatum(weapons.getShips(), x, z, r, d, sev),
    onShipDestroyed: (counts) => { const prevSunk = mission.getSnapshot().sunk; mission.syncCounts(counts.remaining, counts.total); const snap = mission.getSnapshot(); if (hud) hud.syncMission(snap); if (!isInMenu() && snap.sunk > prevSunk) showCoinToast(container, getSinkReward(difficulty)); },
  });
  const crewAI = createCrewAI(interior.scene, maxAniso, { onCallout: (sp, txt, tone) => crewHud && crewHud.showCallout(sp, txt, tone), onRadioCue: () => { if (!isInMenu() && !cutscene.isActive()) audio.playAlertCue('radio'); } });
  const tutorial = createTutorialFlow(container);
  const resetCombat = () => {
    hullHp = 100; damageTaken = 0; playerDead = false; subDestroyed = false; subAbandoned = false; defeatDelay = 0; hitFlash = 0; lastPingAt = -9; clearAllActiveProjectiles(); enemyAI.resetAll(weapons.getShips(), difficulty);
    weapons.setReloadDuration(crewAI.setDifficulty(difficulty).reloadSec); crewAI.reset(difficulty, submarine.state); periscope.clearLastLockedTarget(); if (crewHud) crewHud.reset();
    if (hud) { hud.syncRedAlert(interior.resetRedAlert()); hud.syncThreat(100, 'clear', false, 0); }
  };
  function activateGameplay(skippedCutscene = false) {
    inputController.state.throttle = 0.2; interior.resetToControlRoom(); setInteriorActive(true); setStation('walk'); crewAI.activate(); cameraRig.setShowcase(false);
    cameraRig.syncFromCutscene(submarine.state, skippedCutscene); hud.setActive(true); hud.syncMission(mission.getSnapshot()); interiorHud.setVisible(true); tutorial.startIfFirstRun(); inputController.setEnabled(!isSimPaused()); syncCamLock(); syncPortal();
  }
  const cutscene = createBoardingCutscene(container, scene, submarine, {
    initialQuality: quality, maxAniso, renderer, cameraRef: camera, lightPool, onSound: (kind) => audio.playCutscene(kind),
    onSplash: (x, z, r, s) => waterPhysics.addSplash(x, z, r, s), onShake: (amt) => cameraRig.addShake(amt), onComplete: activateGameplay,
  });
  const resetGpuTransient = () => { lightPool.resetAll(); if (renderer.renderLists) renderer.renderLists.dispose(); };
  const openHijackVictory = (hijackBonus) => { capturedShip.cleanup(); capturedHud.setVisible(false); abandonShip.releaseBridge(); resetGpuTransient(); const snap = mission.getSnapshot(), base = calculateMatchPayout({ difficulty, victory: false, sunk: snap.sunk }), payout = { ...base, bonusLabel: 'Hijack Bonus', bonusCoins: hijackBonus, total: base.sinkCoins + hijackBonus }, balance = addCoins(payout.total); menu.syncCoins(balance); if (settingsModal) settingsModal.close(true); victoryModal.open({ ...snap, title: 'Hijack Victory', subtitle: 'Enemy fleet neutralized!', damageTaken: Math.min(100, Math.round(damageTaken)), payout, balance }); portalHooks.onGameplayStop(); };
  const openHijackDefeat = () => { const wasCap = capturedShip.isActive(); capturedShip.cleanup(); capturedHud.setVisible(false); abandonShip.cleanup(false); resetGpuTransient(); damageTaken = 100; playerDead = true; if (settingsModal) settingsModal.close(true); const d = buildPayout(false); defeatModal.open(wasCap ? { ...d, title: 'Warship Lost', subtitle: 'Captured vessel sunk — try again' } : d); portalHooks.onGameplayStop(); };
  const abandonShip = createAbandonShip({ container, scene, camera, domElement: renderer.domElement, submarine, warmup: cutscene.getWarmup(), lightPool, getShips: () => weapons.getShips(), getDifficulty: () => difficulty, getQuality: () => quality, isTutorialActive: () => tutorial.isActive(), onSound: (k, a) => (k === 'stopAlarm' ? audio.stopAlarm() : k === 'hullHit' ? audio.playAlertCue('hullHit') : audio.playAbandon(k, a)), onSplash: (x, z, r, s) => waterPhysics.addSplash(x, z, r, s), onStopEnemyFire: clearAllActiveProjectiles, onEnterSequence: () => { setStation('walk'); crewHud.reset(); tutorial.hide(); hud.setActive(false); interiorHud.setVisible(false); inputController.setEnabled(false); hud.syncRedAlert(interior.setAutoRedAlert(true)); }, onSubDestroyed: (isSurr) => { subDestroyed = true; subAbandoned = true; surfaceWake.reset(); if (!isSurr) submarine.abandon(); setInteriorActive(false); inputController.setEnabled(false); hud.setActive(false); interiorHud.setVisible(false); }, onCaptured: openHijackVictory, onEnterCapturedShip: (sh, b, pose) => { clearAllActiveProjectiles(); capturedShip.start(sh, b, pose); capturedHud.setVisible(true); }, onSurrendered: () => { subAbandoned = true; submarine.hideSunk(); surfaceWake.reset(); const d = buildPayout(false); if (settingsModal) settingsModal.close(true); defeatModal.open({ ...d, title: 'SURRENDERED', subtitle: 'Crew rescued — safe at sea.' }); portalHooks.onGameplayStop(); }, onFailed: openHijackDefeat });
  const capturedShip = createCapturedShip(scene, camera, renderer.domElement, { getShips: () => weapons.getShips(), convertToFriendly: (sh) => weapons.convertToFriendly(sh), bridge: abandonShip.getBridge(), crewAI: abandonShip.getCrewAI(), onLaunchSound: () => audio.playSupersonicLaunch(), onHurtSound: () => audio.playAlertCue('hullHit'), onHitEnemy: (e, p) => { weapons.sinkShip(e); weapons.spawnShipExplosion(p, p.distanceTo(camera.position), true); }, onMissBlast: (p) => weapons.spawnShipExplosion(p, p.distanceTo(camera.position), false) });
  const capturedHud = createCapturedHud(container, { onFire: () => capturedShip.fire(), onZoom: () => capturedShip.toggleZoom(), onThrottle: (m) => capturedShip.setThrottle(m), onRudder: (d) => capturedShip.setTouchRudder(d), onEvade: () => capturedShip.toggleEvade(), onToggleStand: (s) => capturedShip.toggleStand(s), onWalkMove: (x, y) => capturedShip.setTouchMove(x, y), onTaskChange: (r, m, a) => { capturedShip.setTask(r, m, a); audio.playAlertCue('radio'); } });
  const isMob = isMobileDevice(), currentDpr = () => (isMob ? 1.0 : Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.0 : quality === 'low' ? 0.85 : 1.5));
  const applyControlMode = () => {
    const mode = controlPref === 'auto' ? (viewport && viewport.isTouchDevice() ? 'touch' : 'keyboard') : controlPref;
    if (hud) hud.setControlMode(mode); if (interiorHud) interiorHud.setControlMode(mode); if (periscopeHud) periscopeHud.setControlMode(mode); return mode;
  };
  const setControlPref = (p) => { controlPref = normCtrl(p); safeStorage.setItem(STORAGE_CTRL_KEY, controlPref); applyControlMode(); if (settingsModal) settingsModal.syncControlPref(controlPref); return controlPref; };
  function setQuality(nextQuality) {
    quality = normQ(nextQuality); const detailed = quality !== 'low', deskUltra = quality === 'ultra' && !isSoftwareGl && !isMob, dpr = currentDpr(), shadowsOn = !isSoftwareGl && detailed;
    safeStorage.setItem(STORAGE_GFX_KEY, quality); renderer.setPixelRatio(dpr); postFx.setEnabled(deskUltra); postFx.resize(container.clientWidth, container.clientHeight, dpr);
    renderer.shadowMap.enabled = shadowsOn; lights.sun.castShadow = shadowsOn; ocean.setQuality(quality); waterPhysics.setQuality(quality); planarReflection.setEnabled(deskUltra);
    underwater.setQuality(quality); surfaceWake.setQuality(quality); weapons.setQuality(quality); interior.setQuality(quality); cutscene.setQuality(quality);
    updateUnderwaterCaustics(elapsed, detailed); if (!detailed) lensDroplets.clear(); if (settingsModal) settingsModal.syncQuality(quality); return quality;
  }
  const setInteriorActive = (active) => {
    const on = Boolean(active); interior.setActive(on); if (on) lensDroplets.clear(); syncCamLock(); if (interiorHud) interiorHud.setVisible(on && station !== 'periscope' && !isInMenu() && !cutscene.isActive());
  };
  function setStation(next) {
    const target = next === 'helm' || next === 'periscope' ? next : 'walk';
    if (target !== 'walk' && (isInMenu() || cutscene.isActive() || isModalOpen() || isVictoryOpen())) return;
    station = target; interior.setStation(target); inputController.setStation(target); crewAI.setHelmOwner(target === 'helm' ? 'PLAYER' : 'CREW', submarine.state, inputController.state); periscope.setActive(target === 'periscope', submarine.state, submarine.parts.root);
    if (target !== 'periscope') { lensDroplets.clear(); camera.fov = baseCamFov; camera.updateProjectionMatrix(); }
    if (hud) hud.setStation(target); if (periscopeHud) periscopeHud.setVisible(target === 'periscope');
    if (crewHud && target !== 'walk') { crewHud.setHelmMenuOpen(false); crewHud.setTorpStatus(null); }
    if (interiorHud) { interiorHud.setStation(target); interiorHud.setVisible(interior.isActive() && target !== 'periscope' && !isInMenu() && !cutscene.isActive()); }
    syncCamLock();
  }
  const toggleMute = () => { const muted = audio.toggleMuted(); if (!muted) audio.playClick('toggle'); if (menu) menu.syncMuted(muted); if (settingsModal) settingsModal.syncMuted(muted); return muted; };
  function startMission(selectedDiff, playCutscene) {
    audio.unlock(); viewport.autoEnterLandscapeOnMobile(); difficulty = normalizeDifficulty(selectedDiff); abandonShip.cleanup(); capturedShip.cleanup(); clearAllActiveProjectiles(); capturedHud.setVisible(false); resetGpuTransient();
    if (victoryModal) victoryModal.close(true); if (defeatModal) defeatModal.close(true); if (settingsModal) settingsModal.close(true); menu.setOpen(false);
    if (cutscene.isActive()) cutscene.finish(true);
    const counts = weapons.resetMission(generateMissionSpawns(difficulty, ocean.obstacles), submarine.parts.tubeDoors);
    mission.start(difficulty); mission.syncCounts(counts.remaining, counts.total); resetCombat(); setStation('walk'); setInteriorActive(false); crewAI.hide();
    Object.assign(inputController.state, { throttle: playCutscene ? 0 : 0.2, rudder: 0, depthTarget: 0, throttleDelta: 0, depthDelta: 0 });
    submarine.reset({ throttle: playCutscene ? 0 : 0.2, speed: playCutscene ? 0 : 2.2 }); cameraRig.setShowcase(false);
    if (playCutscene) { hud.setActive(false); interiorHud.setVisible(false); inputController.setEnabled(false); cutscene.start(quality); syncCamLock(); syncPortal(); } else activateGameplay(true);
  }
  function resetToMenuShowcase() {
    abandonShip.cleanup(); capturedShip.cleanup(); clearAllActiveProjectiles(); capturedHud.setVisible(false); resetGpuTransient(); if (cutscene.isActive()) cutscene.finish(true); if (victoryModal) victoryModal.close(true); if (defeatModal) defeatModal.close(true); if (settingsModal) settingsModal.close(true); if (exitModal) exitModal.close(); if (crewShop) crewShop.close();
    mission.resetToIdle(); weapons.resetMission([], submarine.parts.tubeDoors); resetCombat(); periscope.reset(); lensDroplets.clear();
    Object.assign(inputController.state, { throttle: 0.2, rudder: 0, depthTarget: 0, throttleDelta: 0, depthDelta: 0 });
    submarine.reset({ throttle: 0.2, speed: 2.2 }); inputController.setEnabled(false); hud.setActive(false); interiorHud.setVisible(false);
    interior.resetToControlRoom(); setStation('walk'); setInteriorActive(false); crewAI.hide(); tutorial.hide();
    cameraRig.resetShowcase(submarine.state); menu.syncCoins(getCoins()); menu.setOpen(true); syncCamLock(); syncPortal();
  }
  const openPause = () => { if (!playerDead && !cutscene.isActive() && !isInMenu() && !isModalOpen() && !isExitOpen() && !isShopOpen() && !isVictoryOpen() && !isDefeatOpen()) settingsModal.open(true); };
  const handleResize = () => { gfx.resize(); interior.resize(container.clientWidth, container.clientHeight); postFx.resize(container.clientWidth, container.clientHeight, currentDpr()); lensDroplets.resize(); applyControlMode(); };
  viewport = createViewportManager(container, { onFullscreenChange: (a) => settingsModal && settingsModal.syncFullscreen(a), onResize: handleResize });
  const requestPeriscopeDepth = () => { crewAI.setTargetDepth(4, inputController.state); inputController.setDepthTarget(4, submarine.MAX_DEPTH_M); if (crewHud) crewHud.showCallout('Helm', 'Rising to 4m.', 'helm', 2.8); };
  const fireTorpedo = () => { if (!playerDead && station === 'periscope') { const r = weapons.fireTorpedo(submarine.state, submarine.parts, periscope.getAimHeading(submarine.state)); if (r && r.fired) { periscope.addLaunchKick(); cameraRig.addLaunchKick(); } tutorial.markFired(); } };
  const inputController = createInputController({
    onKeyF: () => { if (station === 'periscope') setStation('walk'); else if (station === 'walk' && interior.getNearbyStation() === 'periscope') setStation('periscope'); },
    onKeyE: () => { if (station === 'helm') setStation('walk'); else if (station === 'walk' && interior.getNearbyStation() === 'helm') setStation('helm'); },
    onExitStation: () => setStation('walk'), onToggleZoom: () => periscope.toggleZoom(),
    onEscape: () => { if (crewHud && crewHud.isHelmMenuOpen()) crewHud.setHelmMenuOpen(false); else if (station !== 'walk') setStation('walk'); else openPause(); },
    onToggleHud: () => hud && hud.toggleVisible(), onToggleFullscreen: () => viewport.toggleFullscreen(),
    onToggleMute: () => toggleMute(), onTogglePause: openPause, onFireTorpedo: fireTorpedo,
  });
  const requestExitMatch = () => { if (!isInMenu() && !isVictoryOpen() && !isDefeatOpen() && exitModal) exitModal.open(); };
  hud = createHud(container, { inputController, maxDepthM: submarine.MAX_DEPTH_M, onToggleRedAlert: () => interior.toggleRedAlert(), onOpenSettings: openPause, onRequestExit: requestExitMatch, onExitHelm: () => setStation('walk'), onHudVisibilityChange: (v) => interiorHud && interiorHud.setHudHidden(!v) });
  crewHud = createCrewHud(container, { onHelmOrder: (ord) => { crewAI.issueHelmOrder(ord, inputController, submarine.state, periscope.getLastLockedTarget()); if (ord === 'evade_toggle') tutorial.markHelmOrEvade(); crewHud.syncHelmStatus(crewAI.getHelmStatus()); }, onTakeHelm: () => { tutorial.markHelmOrEvade(); setStation('helm'); } });
  interiorHud = createInteriorHud(container, { onWalkInput: (x, z, a) => inputController.setTouchWalk(x, z, a), onActivateStation: (s) => setStation(s), onCommandHelmsman: () => { const open = !crewHud.isHelmMenuOpen(); crewHud.setHelmMenuOpen(open); if (open) crewHud.syncHelmStatus(crewAI.getHelmStatus()); }, onTorpedoStatus: () => crewHud.setTorpStatus(crewAI.formatTubeStatus(weapons.getStatus())) });
  periscopeHud = createPeriscopeHud(container, { onExit: () => setStation('walk'), onToggleZoom: () => periscope.toggleZoom(), onFireTorpedo: fireTorpedo, onRequestRise: requestPeriscopeDepth });
  const pwa = createPwaInstaller((state) => { if (menu) menu.syncInstall(state); }), syncModalInput = () => { inputController.setEnabled(!playerDead && !isInMenu() && !cutscene.isActive() && !isModalOpen() && !isExitOpen() && !isShopOpen() && !isVictoryOpen() && !isDefeatOpen()); syncCamLock(); syncPortal(); };
  exitModal = createExitConfirmModal(container, { onStay: syncModalInput, onExitToMenu: resetToMenuShowcase, onOpenChange: syncModalInput }); crewShop = createCrewShop(container, { onChange: (c) => { if (menu) menu.syncCoins(c); if (victoryModal) victoryModal.syncBalance(c); if (defeatModal) defeatModal.syncBalance(c); }, onOpenChange: syncModalInput });
  const subSync = createSubSync({ onFireTorpedo: () => fireTorpedo(), onSonarPing: () => audio.threat?.playSonarPing?.(), onSfxEvent: (k) => { if (k === 'ping') audio.threat?.playSonarPing?.(); } }), radioComms = createRadioComms(container, { onSquelch: () => audio.ui?.playClick?.() });
  const coopAvatars = createCoopAvatars(scene), hijackSync = createHijackSync({ onPhaseChange: (p) => { if (p === 'SDV_ESCAPE' || p === 'SURRENDER') { subAbandoned = true; clearAllActiveProjectiles(); } } });
  const cutsceneVote = createCutsceneVote(), bridgeSync = createBridgeSync({ onReturnLobby: () => { resetToMenuShowcase(); mpLobby.open(); }, onHostDisconnect: () => { resetToMenuShowcase(); } });
  const mpLobby = createMultiplayerLobby(container, { onLaunchMatch: (diff) => { if (menu) menu.setOpen(false); subSync.reset(); hijackSync.reset(); bridgeSync.reset(); cutsceneVote.reset(); coopAvatars.hideAll(); radioComms.syncVisibility(true); startMission(diff || 'normal', true); }, onOpenChange: syncModalInput });
  menu = createMainMenu(container, { initialMuted: audio.isMuted(), initialCoins: getCoins(), initialInstallState: pwa.getState(), onPlay: (diff) => startMission(diff, true), onOpenMultiplayer: () => mpLobby.open(), onOpenCrewShop: () => crewShop.open(), onOpenSettings: () => settingsModal.open(false), onToggleMute: toggleMute, onInstallApp: () => { const st = pwa.getState(); if (st.canInstall) pwa.install(); else if (st.isIOS) viewport.showNotice('Tap Share then "Add to Home Screen" to launch full screen.'); } });
  const urlRoom = new URLSearchParams(window.location.search).get('room'); if (urlRoom) mpLobby.open(urlRoom);
  settingsModal = createSettingsModal(container, { initialQuality: quality, initialControlPref: controlPref, initialMuted: audio.isMuted(), initialFullscreen: viewport.isFullscreen(), onSetQuality: setQuality, onSetControlPref: setControlPref, onToggleMute: toggleMute, onToggleFullscreen: () => viewport.toggleFullscreen(), onReturnToMenu: requestExitMatch, onReplayTutorial: () => { if (isInMenu()) startMission(difficulty, false); tutorial.replay(); }, onOpenChange: syncModalInput });
  victoryModal = createVictoryModal(container, { onPlayAgain: () => startMission(difficulty, false), onOpenCrewShop: () => crewShop.open(), onMainMenu: resetToMenuShowcase, onOpenChange: syncModalInput }); defeatModal = createDefeatModal(container, { onTryAgain: () => startMission(difficulty, false), onOpenCrewShop: () => crewShop.open(), onMainMenu: resetToMenuShowcase, onOpenChange: syncModalInput });
  resetToMenuShowcase(); setQuality(quality); handleResize(); if (!isSoftwareGl) renderer.compile(scene, camera); cutscene.warmupIdle(quality); portalHooks.onGameLoaded();
  let lastNow = performance.now(); const ctxOverlay = createContextLostOverlay(container, () => { if (!renderer.getContext().isContextLost()) { contextLost = false; ctxOverlay.setVisible(false); lastNow = performance.now(); } });
  const onContextLost = (e) => { e.preventDefault(); contextLost = true; ctxOverlay.setVisible(true); }, onContextRestored = () => { contextLost = false; ctxOverlay.setVisible(false); resetGpuTransient(); waterPhysics.setQuality(quality); lastNow = performance.now(); };
  const setTabBlurred = (hidden) => { if (tabBlurred === hidden) return; tabBlurred = hidden; audio.setTabSuspended(hidden); if (hidden) openPause(); else lastNow = performance.now(); syncPortal(); }, onVisChange = () => setTabBlurred(document.visibilityState === 'hidden'), onWinBlur = () => setTabBlurred(true), onWinFocus = () => setTabBlurred(document.visibilityState === 'hidden');
  renderer.domElement.addEventListener('webglcontextlost', onContextLost); renderer.domElement.addEventListener('webglcontextrestored', onContextRestored); document.addEventListener('visibilitychange', onVisChange); window.addEventListener('blur', onWinBlur); window.addEventListener('focus', onWinFocus);

  const rafLoop = claimAnimationLoop();
  function tick() {
    if (disposed || !rafLoop.isCurrent()) return;
    const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000)); lastNow = now;
    const paused = isSimPaused(); if (!paused) elapsed += dt;
    if (!contextLost && !document.hidden) {
      let capMode = capturedShip.isActive(), useInterior = !subDestroyed && interior.isActive() && station !== 'periscope' && !abandonShip.ownsCamera() && !capMode;
      if (!paused) {
        const playingNow = !isInMenu() && !cutscene.isActive(), abOwns = playingNow && !isVictoryOpen() && !capMode && abandonShip.update(dt, elapsed);
        if (abOwns || capMode || subDestroyed) useInterior = false;
        if (capMode && !isVictoryOpen()) { const cr = capturedShip.update(dt, elapsed, enemyProjectiles.getActiveThreats()); capturedHud.update(cr.hud); if (cr.outcome === 'victory') openHijackVictory(capturedShip.getHijackBonus()); else if (cr.outcome === 'defeat') openHijackDefeat(); capMode = capturedShip.isActive(); }
        if (playingNow && !isVictoryOpen() && !playerDead && !isDefeatOpen()) {
          const allowSubWin = !subDestroyed && !subAbandoned && !capMode && !abandonShip.isBlockingDefeat();
          if (mission.tick(dt, true, allowSubWin) && allowSubWin) { setStation('walk'); clearAllActiveProjectiles(); hitFlash = 0; crewHud.reset(); tutorial.hide(); if (settingsModal) settingsModal.close(true); hud.syncMission(mission.getSnapshot()); victoryModal.open(buildPayout(true)); }
        }
        if (playerDead && !isDefeatOpen() && !abandonShip.isBlockingDefeat()) { defeatDelay -= dt; if (defeatDelay <= 0) { crewHud.reset(); tutorial.hide(); if (settingsModal) settingsModal.close(true); defeatModal.open(buildPayout(false)); } }
        const weaponStatus = weapons.getStatus(), activeThreats = [...depthCharges.getActiveCharges(), ...enemyProjectiles.getActiveThreats()];
        if (playingNow && !isVictoryOpen() && !playerDead && !capMode && !subAbandoned && !abandonShip.isBlockingDefeat()) crewAI.update(dt, elapsed, station, inputController.state, submarine.state, weapons.getShips(), enemyAI.getAlertLevel(), weaponStatus, useInterior, activeThreats);
        const mpSt = getMultiplayerState(), mpClient = mpSt.active && !mpSt.isHost;
        if (abandonShip.getState() !== 'SURRENDER' && !mpClient) submarine.update(dt, elapsed, inputController.state); const sp = submarine.state.position;
        const abSt = abandonShip.getState(); if (mpSt.active && abSt !== 'NONE') coopAvatars.update(dt, hijackSync.getRemotes(), (id) => mpSt.players.find((p) => p.peerId === id)?.name || 'Sailor');
        if (mpSt.active && playingNow) { if (mpSt.isHost) subSync.tickHost(dt, submarine.state, weapons.getShips(), hullHp); else subSync.tickClient(dt, submarine.state, weapons.getShips(), (hp) => { hullHp = hp; }); }
        if (playingNow && !isVictoryOpen() && (!abOwns || capMode)) {
          if (!mpClient && !playerDead && (!subAbandoned || capMode)) enemyAI.update(dt, weapons.getShips(), submarine.state, ocean.obstacles, weapons.getActiveTorpedoes(), capMode ? capturedShip.getTargetState() : null);
          const dc = mpClient ? { nearestDist: 999 } : depthCharges.update(dt, sp, weapons.getShips()); if (!mpClient) enemyProjectiles.update(dt, elapsed, capMode ? capturedShip.getTargetRoot() : submarine.parts.root, weapons.getShips(), subAbandoned && !capMode);
          if (!capMode) { dcWarnTimer = Math.max(0, dcWarnTimer - dt); hitFlash = Math.max(0, hitFlash - dt * 2.2); if (dc.nearestDist < 95 && !playerDead) dcWarnTimer = Math.max(dcWarnTimer, 0.25); crewHud.tick(dt); if (crewHud.isHelmMenuOpen()) crewHud.syncHelmStatus(crewAI.getHelmStatus()); tutorial.update(dt, { station, depth: submarine.state.depth, lockedTarget: Boolean(periscope.getLastLockedTarget()), evadeActive: crewAI.getHelmStatus().evadeActive }); hud.syncRedAlert(interior.setAutoRedAlert(enemyAI.isHunted() || hullHp < 35)); hud.syncThreat(hullHp, enemyAI.getAlertLevel(), dcWarnTimer > 0, hitFlash); }
        }
        if (useInterior) {
          weapons.update(dt, elapsed, sp, submarine.parts.tubeDoors); interior.update(dt, elapsed, inputController.state, submarine, weaponStatus); audio.setAmbienceMode('sub'); audio.update(submarine.state, 0.78);
          if (!isInMenu()) { const nearCrew = crewAI.getProximityCrew(interior.getPlayerPos(), station); if (nearCrew !== 'helmsman' && crewHud.isHelmMenuOpen()) crewHud.setHelmMenuOpen(false); hud.updateRoomName(interior.getRoomName()); hud.syncMission(mission.getSnapshot()); hud.sync(now, submarine, inputController.state); interiorHud.setNearbyStation(interior.getNearbyStation()); interiorHud.setNearbyCrew(nearCrew); }
        } else {
          const detailed = quality !== 'low', hdrLinear = postFx.isEnabled(), sdvMode = abandonShip.getState() === 'SDV_ESCAPE', focusP = capMode ? capturedShip.getTargetState().position : sp;
          const scopeInfo = !abOwns && !capMode && station === 'periscope' ? periscope.update(dt, elapsed, camera, submarine.state, inputController.state, weapons.getShips()) : null;
          if (!abOwns && !capMode && !scopeInfo && !cutscene.update(dt, elapsed, camera)) cameraRig.update(dt, submarine.state, elapsed);
          lights.sun.position.set(focusP.x + SUN_DIRECTION.x * 110, focusP.y + SUN_DIRECTION.y * 110, focusP.z + SUN_DIRECTION.z * 110); lights.sun.target.position.copy(focusP); lights.sun.target.updateMatrixWorld();
          const camWaterY = getWaveHeight(camera.position.x, camera.position.z, elapsed), uw = sdvMode ? { fogColor: scene.fog.color, fogDensity: scene.fog.density, submerge: 1 } : underwater.update(dt, elapsed, camera, camWaterY, submarine.state, submarine.parts.propOrigin);
          waterPhysics.update(dt, capMode ? capturedShip.getTargetState() : submarine.state);
          const rippleOpts = { useRipple: detailed, rippleTex: waterPhysics.getTexture(), rippleCenter: waterPhysics.getCenter(), rippleSpan: waterPhysics.SPAN };
          surfaceWake.update(dt, elapsed, submarine.state, uw.fogColor, uw.fogDensity, hdrLinear, rippleOpts); updateUnderwaterCaustics(elapsed, detailed); weapons.update(dt, elapsed, camera.position, submarine.parts.tubeDoors);
          ocean.update(elapsed, focusP, uw.fogColor, uw.fogDensity, uw.submerge); ocean.setWaterExtras({ ...rippleOpts, hdrLinear });
          const reflOk = sdvMode ? false : planarReflection.render(scene, camera, reflHidden); ocean.setWaterExtras({ useRipple: detailed, useRefl: reflOk, reflTex: planarReflection.getTexture(), reflMatrix: planarReflection.getMatrix(), hdrLinear });
          const abSt = abandonShip.getState(); lensDroplets.update(dt, !abOwns && !capMode && camWaterY > camera.position.y, detailed); audio.setAmbienceMode(abSt === 'SURRENDER' ? 'surrender' : abSt === 'SDV_ESCAPE' ? 'sdv' : (capMode || abSt === 'DECK_HIJACK' || abSt === 'BOARDING_SHIP') ? 'deck' : 'sub'); audio.update(submarine.state, uw.submerge); if (scopeInfo) periscopeHud.sync(scopeInfo, weaponStatus);
        }
      }
      postFx.render(useInterior ? interior.scene : scene, useInterior ? interior.camera : camera, useInterior);
    }
    if (isSoftwareGl) gfx.afterDraw(tick, () => disposed, (id) => { frameId = id; }); else frameId = rafLoop.schedule(tick);
  }
  tick();
  return function dispose() {
    disposed = true; portalHooks.onGameplayStop(); rafLoop.release(); cancelAnimationFrame(frameId); clearTimeout(frameId); renderer.domElement.removeEventListener('webglcontextlost', onContextLost); renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored); document.removeEventListener('visibilitychange', onVisChange); window.removeEventListener('blur', onWinBlur); window.removeEventListener('focus', onWinFocus);
    for (const m of [capturedShip, capturedHud, abandonShip, cutscene, viewport, pwa, inputController, uiPolish, coopAvatars, hijackSync, bridgeSync, cutsceneVote, subSync, radioComms, mpLobby, crewShop, exitModal, ctxOverlay, defeatModal, victoryModal, settingsModal, menu, hud, crewHud, tutorial, interiorHud, periscopeHud, audio, crewAI, depthCharges, enemyProjectiles, weapons, interior, periscope, cameraRig, ocean, waterPhysics, planarReflection, postFx, lensDroplets, underwater, surfaceWake, hullTextures, seabedTex, particleTex, lightPool, gfx]) m.dispose();
  };
}
