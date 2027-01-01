import { createRenderSetup, detectSoftwareWebGL } from './renderer.js'; import { createHullTextures, createSeabedTexture, createSoftParticleTexture } from './textures.js';
import { createOceanSystem, getWaveHeight, SUN_DIRECTION } from './ocean.js'; import { createWaterPhysics } from './waterPhysics.js';
import { createPostFx } from './postFx.js'; import { createLensDroplets } from './lensDroplets.js';
import { createSubmarine } from './submarine.js'; import { createUnderwaterSystem } from './underwater.js';
import { createSurfaceWakeSystem } from './surfaceWake.js'; import { updateUnderwaterCaustics } from './hullCaustics.js';
import { createCameraRig } from './camera.js'; import { createInputController } from './controls.js'; import { createHud } from './ui.js';
import { createMainMenu } from './menu.js';
import { createMpCoordinator } from '../net/mpCoordinator.ts';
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
import { claimAnimationLoop } from './resourceTracker.ts'; import { createCapturedShip } from './capturedShip.ts'; import { createCapturedHud } from '../ui/capturedHud.ts'; import { createLightPool } from './lightPool.ts';
import { safeStorage } from '../utils/safeStorage.js'; import { portalHooks } from '../utils/portalHooks.js';
import { applyMaterialQuality, getEffectiveDpr, getGraphicsPreset, getSavedQuality, normalizeQuality, STORAGE_GFX_KEY } from '../graphics/graphicsPresets.ts'; import { setVfxZone } from '../fx/vfxQuality.ts'; import { createStealthSystem } from './stealthSystem.ts'; import { resetBoardedShipState } from './boardedShipState.ts';
import { createProceduralPbr } from '../graphics/proceduralPbr.ts'; import { getOceanTextures } from '../graphics/oceanTextures.ts'; import { createWaterSplashFx } from '../graphics/waterSplashFx.ts'; import { createSubDefenseCtrl } from './subDefenseCtrl.ts';
import { createInputModeManager } from '../input/inputMode.ts'; import { createPcControls } from '../input/pcControls.ts'; import { createPcHintsOverlay } from '../ui/pcHintsOverlay.ts'; import { acquireSoftParticleTex, releaseSoftParticleTex } from '../fx/softParticleTex.ts'; import { createHealthBarSystem } from '../ui/healthBarSystem.ts'; import { getNearestMissileWarning } from '../ui/plainLabels.ts'; import { createMedicalSystem } from './medicalSystem.ts'; import { createSquadReviveAi } from './squadReviveAi.ts'; import { createSquadMedicalHud } from '../ui/squadMedicalHud.ts'; import { createGunSkinPicker } from '../ui/gunSkinPicker.ts'; import { disposeGunSkins, getEquippedSkinId, subscribeGunSkinChange } from '../weapons/gunSkins.ts'; import { disposeSkinApplier, getActiveSkinPerks } from '../weapons/skinApplier.ts'; import { createCutsceneVoice } from '../audio/cutsceneVoice.ts';
export function initSubmarineGame(container) {
  const probe = detectSoftwareWebGL(); if (!probe.supported) return null;
  const isSoftwareGl = probe.isSoftware;
  let quality = getSavedQuality(), difficulty = 'normal', station = 'walk', disposed = false, contextLost = false, tabBlurred = false, frameId = 0, elapsed = 0;

  const gfx = createRenderSetup(container, quality, isSoftwareGl), { renderer, scene, camera, lights } = gfx;
  const lightPool = createLightPool(scene), audio = createAudioEngine(), uiPolish = createUiPolish(container, audio), mission = createMissionTracker(), healthBars = createHealthBarSystem(container), cutsceneVoice = createCutsceneVoice(container, audio.getRawContext, audio.getMasterBus, audio.isMuted);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pbr = createProceduralPbr(maxAniso), oceanTex = getOceanTextures(maxAniso);
  const hullTextures = { ...createHullTextures(maxAniso, quality), navalSteel: pbr.navalSteel }, seabedTex = createSeabedTexture(maxAniso), particleTex = createSoftParticleTexture();
  const ocean = createOceanSystem(scene, seabedTex, quality, oceanTex.normalMap, oceanTex.bubbleMap), waterPhysics = createWaterPhysics(renderer, quality), waterFx = createWaterSplashFx(scene, oceanTex.mistSprite, quality);
  const postFx = createPostFx(renderer, scene, camera);
  const lensDroplets = createLensDroplets(container), submarine = createSubmarine(scene, hullTextures);
  const underwater = createUnderwaterSystem(scene, particleTex, lights, quality), surfaceWake = createSurfaceWakeSystem(scene, particleTex, quality);
  const interior = createInteriorSystem(renderer.domElement, renderer, particleTex, maxAniso, quality);
  const periscope = createPeriscopeSystem(renderer.domElement), baseCamFov = camera.fov;
  const cameraRig = createCameraRig(camera, renderer.domElement, submarine.state.position, ocean.SEABED_Y, isSoftwareGl);

  let hud = null, menu = null, settingsModal = null, exitModal = null, victoryModal = null, defeatModal = null, crewShop = null, gunSkinPicker = null, interiorHud = null, periscopeHud = null, crewHud = null, viewport = null, mp = null, sdStickHeld = false;
  let hullHp = 100, damageTaken = 0, playerDead = false, subDestroyed = false, subAbandoned = false, defeatDelay = 0, dcWarnTimer = 0, hitFlash = 0, lastPingAt = -9, lastMslPingAt = -9;
  const isInMenu = () => Boolean(menu && menu.isOpen()), isModalOpen = () => Boolean(settingsModal && settingsModal.isOpen()), isExitOpen = () => Boolean(exitModal && exitModal.isOpen()), isShopOpen = () => Boolean(crewShop && crewShop.isOpen()), isSkinOpen = () => Boolean(gunSkinPicker && gunSkinPicker.isOpen());
  const isVictoryOpen = () => Boolean(victoryModal && victoryModal.isOpen()), isDefeatOpen = () => Boolean(defeatModal && defeatModal.isOpen()), isAnyModal = () => isInMenu() || isModalOpen() || isExitOpen() || isShopOpen() || isSkinOpen() || isVictoryOpen() || isDefeatOpen(), isSimPaused = () => tabBlurred || (isModalOpen() && !isInMenu()) || isExitOpen() || isShopOpen() || isSkinOpen() || isVictoryOpen() || isDefeatOpen();
  const syncCamLock = () => { cameraRig.controls.enabled = false; };
  const isCutsceneNow = () => { const s = abandonShip ? abandonShip.getState() : 'IDLE'; return (cutscene && cutscene.isActive()) || s === 'EXPLOSION' || s === 'DEPLOY_CUTSCENE' || s === 'BOARDING_SHIP' || s === 'BREACH_CUTSCENE' || s === 'SURRENDER'; };
  let bridgeOrdersOpen = false;
  const syncMpHud = () => { if (mp) mp.syncHud(!isInMenu() && !isVictoryOpen() && !isDefeatOpen(), isInMenu(), isCutsceneNow(), station === 'periscope', bridgeOrdersOpen); };
  const syncPortal = () => { syncMpHud(); if (!disposed && !playerDead && !isInMenu() && !cutscene.isActive() && !isSimPaused()) portalHooks.onGameplayStart(); else portalHooks.onGameplayStop(); };
  const syncAllCoins = (c) => { if (menu) menu.syncCoins(c); if (victoryModal) victoryModal.syncBalance(c); if (defeatModal) defeatModal.syncBalance(c); if (gunSkinPicker) gunSkinPicker.syncCoins(c); };
  const buildPayout = (victory) => { const snap = mission.getSnapshot(), payout = calculateMatchPayout({ difficulty, victory, sunk: snap.sunk }), cm = getActiveSkinPerks().coinBonusMult; if (cm > 1) { payout.sinkCoins = Math.round(payout.sinkCoins * cm); payout.bonusCoins = Math.round(payout.bonusCoins * cm); payout.total = payout.sinkCoins + payout.bonusCoins; } const balance = addCoins(payout.total); syncAllCoins(balance); return { ...snap, damageTaken: Math.min(100, Math.round(damageTaken)), payout, balance }; };

  const applyEnemyBlast = (pos, dist, dmg, meta) => {
    weapons.spawnDepthBlast(pos, dist, meta); if (!meta || meta.team !== 'enemy' || dmg <= 0 || playerDead || isVictoryOpen()) return;
    if (capturedShip.isActive()) { capturedShip.takeDamage(dmg); return; }
    if (subDestroyed || subAbandoned) return;
    const applied = Math.min(hullHp, dmg); hullHp = Math.max(0, hullHp - dmg); damageTaken += applied; hitFlash = Math.min(1, 0.45 + dmg / 38); interior.triggerHullHit(Math.min(1.0, 0.55 + dmg / 42)); audio.playAlertCue('hullHit');
    if (hullHp <= 0) { if (subDefense) subDefense.abortForHullCritical(); if (abandonShip.maybeTrigger(0, true)) return; }
    if (hullHp <= 0 && !abandonShip.isBlockingDefeat()) { playerDead = true; defeatDelay = 1.2; inputController.setEnabled(false); setStation('walk'); inputController.state.depthTarget = submarine.MAX_DEPTH_M; portalHooks.onGameplayStop(); }
  };
  const onThreatAudio = (dx, dz) => { const p = capturedShip.isActive() ? capturedShip.getTargetState().position : submarine.state.position; const d = Math.hypot(dx - p.x, dz - p.z); if (!isInMenu() && d < 280) audio.playAlertCue('dcDrop', d); if (d < 140) dcWarnTimer = 2.6; };
  const smokeTex = acquireSoftParticleTex();
  const depthCharges = createDepthChargeSystem(scene, ocean.SEABED_Y, { onDropSound: onThreatAudio, onBlast: applyEnemyBlast });
  const enemyProjectiles = createEnemyProjectileSystem(scene, particleTex, { onLaunchSound: onThreatAudio, onBlast: applyEnemyBlast, smokeTex });
  const clearAllActiveProjectiles = () => { depthCharges.reset(); enemyProjectiles.reset(); weapons.clearActiveTorpedoes(); capturedShip.clearMissiles(); dcWarnTimer = 0; };
  const enemyAI = createEnemyAI({ onHuntStart: () => { if (!playerDead && !isInMenu() && elapsed - lastPingAt > 3.5) { lastPingAt = elapsed; audio.playAlertCue('ping'); } }, onDropDepthCharge: (x, z, depth, dmg, delay, meta) => { if (!playerDead && !isVictoryOpen() && !capturedShip.isActive() && !subAbandoned) depthCharges.drop(x, z, depth, dmg, delay, meta); }, onFireMissile: (ship, delay) => { if (!playerDead && !isVictoryOpen() && !capturedShip.isInGrace() && (!subAbandoned || capturedShip.isActive())) enemyProjectiles.fireFromShip(ship, capturedShip.isActive() ? capturedShip.getTargetRoot() : submarine.parts.root, capturedShip.isActive() ? capturedShip.getTargetState() : submarine.state, difficulty, delay); } });
  const weapons = createWeaponSystem(scene, particleTex, ocean.SEABED_Y, quality, {
    shipTextures: hullTextures, initialSpawns: [], smokeTex, onLaunchSound: () => audio.playSupersonicLaunch(),
    onExplosionSound: (d, h) => audio.playTorpedoExplosion(d, h), onBlastShake: (amt) => { cameraRig.addShake(amt); interior.addShake(amt); },
    onWaterSplash: (x, z, r, s) => { waterPhysics.addSplash(x, z, r, s); waterFx.spawnSplash(x, z, s || 1.0, elapsed); if (quality === 'ultra' && Math.hypot(x - camera.position.x, z - camera.position.z) < 95) lensDroplets.triggerSpray(); }, onNoiseDatum: (x, z, r, d, sev) => enemyAI.reportNoiseDatum(weapons.getShips(), x, z, r, d, sev), onHitConfirm: (pct, isMsl, sunk) => periscopeHud && periscopeHud.showHitConfirm(pct, isMsl, sunk),
    onShipDestroyed: (counts) => { const prevSunk = mission.getSnapshot().sunk; mission.syncCounts(counts.remaining, counts.total); const snap = mission.getSnapshot(); if (hud) hud.syncMission(snap); if (!isInMenu() && snap.sunk > prevSunk) showCoinToast(container, Math.round(getSinkReward(difficulty) * getActiveSkinPerks().coinBonusMult)); },
  });
  const crewAI = createCrewAI(interior.scene, maxAniso, { onCallout: (sp, txt, tone) => crewHud && crewHud.showCallout(sp, txt, tone), onRadioCue: () => { if (!isInMenu() && !cutscene.isActive()) audio.playAlertCue('radio'); } });
  const tutorial = createTutorialFlow(container), stealth = createStealthSystem();
  const medical = createMedicalSystem({ getAudioCtx: () => audio.getRawContext?.() ?? null, getAudioOut: () => audio.getMasterBus?.() ?? null, onRadio: (txt) => crewHud?.showCallout('Squad', txt, 'helm', 3.2), onStockChange: (m, b, mm, mb) => interior.escapeBay?.firstAidBox?.syncStock(m, b, mm, mb), onMuffleChange: (on) => audio.setMuffled(on), onMemberDowned: (i) => { if (i === 0) mp?.notifyDowned?.(); }, onMemberRevived: (i) => { if (i === 0) mp?.notifyRevived?.(); } });
  const reviveAi = createSquadReviveAi(medical), squadHud = createSquadMedicalHud(container, { onBandage: () => medical.startBandage(), onCallHelp: () => (abandonShip.isDeckActive() ? abandonShip.triggerCallHelp() : subDefense.triggerCallHelp()), onContextTap: () => { if (!abandonShip.isDeckActive()) subDefense.triggerFirstAidOrContext(); }, onContextHold: (on) => { subDefense.setContextHold(on); abandonShip.setDeckContextHold(on); } });
  const subDefense = createSubDefenseCtrl({ container, worldScene: scene, interior, audio, domElement: renderer.domElement, healthBars, medical, reviveAi, squadHud, onCallForHelp: () => mp?.pingCallForHelp?.(), onSyncCoins: syncAllCoins, onCrewLost: () => { if (playerDead || isDefeatOpen() || isVictoryOpen()) return; subDefense.reset(); squadHud.reset(); medical.resetAudioMuffle(); healthBars.clear(); damageTaken = 100; playerDead = true; inputController.setEnabled(false); if (settingsModal) settingsModal.close(true); const d = buildPayout(false); defeatModal.open({ ...d, title: 'SUBMARINE CAPTURED', subtitle: 'CREW LOST' }); portalHooks.onGameplayStop(); syncMpHud(); } });
  const resetCombat = () => { hullHp = 100; damageTaken = 0; playerDead = false; subDestroyed = false; subAbandoned = false; defeatDelay = 0; hitFlash = 0; lastPingAt = -9; lastMslPingAt = -9; clearAllActiveProjectiles(); stealth.reset(); resetBoardedShipState(); medical.resetMatch(difficulty); reviveAi.setMode('sub'); squadHud.reset(); subDefense.reset(); healthBars.clear(); enemyAI.resetAll(weapons.getShips(), difficulty); weapons.setReloadDuration(crewAI.setDifficulty(difficulty).reloadSec); crewAI.reset(difficulty, submarine.state); periscope.clearLastLockedTarget(); if (crewHud) crewHud.reset(); if (hud) { hud.syncRedAlert(interior.resetRedAlert()); hud.syncThreat(100, 'clear', false, 0); hud.setMissileWarning(''); hud.setRaidBarActive(false); } if (periscopeHud) periscopeHud.setMissileWarning(''); };
  function activateGameplay(skippedCutscene = false) { inputController.state.throttle = 0.2; interior.resetToControlRoom(); setInteriorActive(true); setStation('walk'); crewAI.activate(); cameraRig.setShowcase(false); cameraRig.syncFromCutscene(submarine.state, skippedCutscene); hud.setActive(true); hud.syncMission(mission.getSnapshot()); interiorHud.setVisible(true); tutorial.startIfFirstRun(); inputController.setEnabled(!isSimPaused()); syncCamLock(); syncPortal(); }
  const cutscene = createBoardingCutscene(container, scene, submarine, { initialQuality: quality, maxAniso, renderer, cameraRef: camera, lightPool, onSound: (kind, arg) => (kind === 'voice' ? cutsceneVoice.speak(arg.speaker, arg.text, arg.dur) : kind === 'stopAllCutscene' ? cutsceneVoice.stopAllCutsceneAudio() : audio.playCutscene(kind)), onSplash: (x, z, r, s) => waterPhysics.addSplash(x, z, r, s), onShake: (amt) => cameraRig.addShake(amt), onComplete: activateGameplay });
  const resetGpuTransient = () => { healthBars.clear(); lightPool.resetAll(); if (renderer.renderLists) renderer.renderLists.dispose(); };
  const openHijackVictory = (hijackBonus) => { capturedShip.cleanup(); capturedHud.setVisible(false); abandonShip.releaseBridge(); squadHud.reset(); medical.resetAudioMuffle(); resetGpuTransient(); const snap = mission.getSnapshot(), cm = getActiveSkinPerks().coinBonusMult, base = calculateMatchPayout({ difficulty, victory: false, sunk: snap.sunk }), sc = Math.round(base.sinkCoins * cm), hb = Math.round(hijackBonus * cm), payout = { ...base, sinkCoins: sc, bonusLabel: 'Hijack Bonus', bonusCoins: hb, total: sc + hb }, balance = addCoins(payout.total); syncAllCoins(balance); if (settingsModal) settingsModal.close(true); victoryModal.open({ ...snap, title: 'Hijack Victory', subtitle: 'Enemy fleet neutralized!', damageTaken: Math.min(100, Math.round(damageTaken)), payout, balance }); portalHooks.onGameplayStop(); syncMpHud(); };
  const openHijackDefeat = () => { const wasCap = capturedShip.isActive(); capturedShip.cleanup(); capturedHud.setVisible(false); abandonShip.cleanup(false); squadHud.reset(); medical.resetAudioMuffle(); resetGpuTransient(); damageTaken = 100; playerDead = true; if (settingsModal) settingsModal.close(true); const d = buildPayout(false); defeatModal.open(wasCap ? { ...d, title: 'Warship Lost', subtitle: 'Captured vessel sunk — try again' } : { ...d, title: 'HIJACK FAILED', subtitle: 'Squad lost on deck — try again' }); portalHooks.onGameplayStop(); syncMpHud(); };
  const abandonShip = createAbandonShip({
    container, scene, camera, domElement: renderer.domElement, submarine, interior, warmup: cutscene.getWarmup(), lightPool, healthBars, medical, reviveAi, squadHud, onCallForHelp: () => mp?.pingCallForHelp?.(), getShips: () => weapons.getShips(), getDifficulty: () => difficulty, getQuality: () => quality, isTutorialActive: () => tutorial.isActive(),
    onSound: (k, a) => { if (k === 'voice') { cutsceneVoice.speak(a.speaker, a.text, a.dur); return; } if (k === 'stopAllCutscene') cutsceneVoice.stopAllCutsceneAudio(); if (k === 'stopAlarm') audio.stopAlarm(); else if (k === 'hullHit') audio.playAlertCue('hullHit'); else audio.playAbandon(k, a); }, onSplash: (x, z, r, s) => waterPhysics.addSplash(x, z, r, s), onStopEnemyFire: clearAllActiveProjectiles,
    onEnterSequence: () => { setStation('walk'); setInteriorActive(true); crewAI.hide(); crewHud.reset(); tutorial.hide(); hud.setActive(false); interiorHud.setVisible(false); inputController.setEnabled(false); hud.syncRedAlert(interior.setAutoRedAlert(true)); syncMpHud(); },
    onSubDestroyed: (isSurr) => { subDestroyed = true; subAbandoned = true; surfaceWake.reset(); if (!isSurr) submarine.abandon(); setInteriorActive(false); inputController.setEnabled(false); hud.setActive(false); interiorHud.setVisible(false); },
    onCaptured: openHijackVictory, onEnterCapturedShip: (sh, b, pose) => { clearAllActiveProjectiles(); capturedShip.start(sh, b, pose); capturedHud.setVisible(true); syncMpHud(); },
    onSurrendered: () => { subAbandoned = true; submarine.hideSunk(); surfaceWake.reset(); const d = buildPayout(false); if (settingsModal) settingsModal.close(true); defeatModal.open({ ...d, title: 'SURRENDERED', subtitle: 'Crew rescued — safe at sea.' }); portalHooks.onGameplayStop(); syncMpHud(); }, onExplosionLost: () => { subAbandoned = true; submarine.hideSunk(); surfaceWake.reset(); damageTaken = 100; playerDead = true; const d = buildPayout(false); if (settingsModal) settingsModal.close(true); defeatModal.open({ ...d, title: 'SUBMARINE DESTROYED', subtitle: 'ALL HANDS LOST' }); portalHooks.onGameplayStop(); syncMpHud(); },
    onFailed: openHijackDefeat, onCutsceneStart: () => { if (mp) mp.startCutscene(); syncMpHud(); }, onCutsceneSkipReq: (fb) => { if (mp) mp.requestSkip(fb); else fb(); }, onRequestBreachDoor: () => mp?.requestBreachDoor?.(), onPhaseChange: () => syncMpHud(),
  });
  const capturedShip = createCapturedShip(scene, camera, renderer.domElement, { getShips: () => weapons.getShips(), convertToFriendly: (sh) => weapons.convertToFriendly(sh), bridge: abandonShip.getBridge(), crewAI: abandonShip.getCrewAI(), onLaunchSound: () => audio.playSupersonicLaunch(), onHurtSound: () => audio.playAlertCue('hullHit'), onHitEnemy: (e, p) => { weapons.sinkShip(e); weapons.spawnShipExplosion(p, p.distanceTo(camera.position), true); }, onMissBlast: (p) => weapons.spawnShipExplosion(p, p.distanceTo(camera.position), false), onDeflectThreats: () => { const p = capturedShip.getTargetState()?.position; return p ? enemyProjectiles.interceptNear(p.x, p.z, 290) : 0; }, canOperateStation: (role) => (mp ? mp.canOperateBridgeStation(role) : true) });
  const capturedHud = createCapturedHud(container, { onSelectStation: (st) => capturedShip.selectStation(st), onFireVls: () => capturedShip.fireVls(), onFireCannon: () => capturedShip.fireCannon(), onFireCiws: () => capturedShip.fireCiws(), onZoom: () => capturedShip.toggleZoom(), onNextTarget: () => capturedShip.cycleNextTarget(), onSelectTarget: (id) => capturedShip.lockById(id), onTagTarget: () => capturedShip.tagTarget(), onRepair: () => capturedShip.startRepair(), onThrottle: (m) => capturedShip.setThrottle(m), onRudder: (d) => capturedShip.setTouchRudder(d), onEvade: () => capturedShip.toggleEvade(), onWalkMove: (x, y) => capturedShip.setTouchMove(x, y), onTaskChange: (r, m, a) => { capturedShip.setTask(r, m, a); audio.playAlertCue('radio'); }, onOrdersOpenChange: (o) => { bridgeOrdersOpen = o; syncMpHud(); } });
  const currentDpr = () => getEffectiveDpr(quality, isSoftwareGl);
  const pcHints = createPcHintsOverlay(container);
  const getPcStage = () => { if (isInMenu()) return 'menu'; if (isCutsceneNow()) return 'cutscene'; if (capturedShip.isActive()) return 'captured_ship'; const s = abandonShip ? abandonShip.getState() : 'IDLE'; if (s === 'ALERT') return 'abandon_alert'; if (s === 'SDV_ESCAPE') return 'sdv_escape'; if (s === 'DECK_HIJACK') return 'deck_hijack'; if (s === 'EXPLOSION' || s === 'BREACH_CUTSCENE') return 'cutscene'; if (subDefense.isFpsEquipped() && station !== 'periscope') return 'sub_defense'; return station === 'periscope' ? 'periscope' : station === 'helm' ? 'helm' : 'walk'; };
  const applyControlMode = (resolved) => { const r = resolved || inputMode.getResolved(), uiMode = r === 'mobile' ? 'touch' : 'keyboard'; if (hud) hud.setControlMode(uiMode); if (interiorHud) interiorHud.setControlMode(uiMode); if (periscopeHud) periscopeHud.setControlMode(uiMode); if (capturedHud) capturedHud.setControlMode(r); pcHints.setMode(r); return r; };
  const inputMode = createInputModeManager((resolved) => applyControlMode(resolved));
  const setControlPref = (p) => { const next = inputMode.setPref(p); if (settingsModal) settingsModal.syncControlPref(next); return next; };
  function setQuality(nextQuality) {
    quality = normalizeQuality(nextQuality); const preset = getGraphicsPreset(quality), detailed = preset.useDetailMaps, dpr = currentDpr();
    safeStorage.setItem(STORAGE_GFX_KEY, quality); renderer.setPixelRatio(dpr); gfx.applyGraphicsPreset(preset); applyMaterialQuality(scene, preset);
    postFx.setEnabled(preset.usePostFx && !isSoftwareGl); postFx.resize(container.clientWidth, container.clientHeight, dpr);
    ocean.setQuality(quality); waterPhysics.setQuality(quality); waterFx.setQuality(quality);
    underwater.setQuality(quality); surfaceWake.setQuality(quality); weapons.setQuality(quality); interior.setQuality(quality); cutscene.setQuality(quality);
    updateUnderwaterCaustics(elapsed, detailed); if (!detailed) lensDroplets.clear(); if (settingsModal) settingsModal.syncQuality(quality); return quality;
  }
  const setInteriorActive = (active) => { const on = Boolean(active); interior.setActive(on); if (on) lensDroplets.clear(); syncCamLock(); if (interiorHud) interiorHud.setVisible(on && station !== 'periscope' && !isInMenu() && !cutscene.isActive()); };
  function setStation(next) {
    const target = next === 'helm' || next === 'periscope' ? next : 'walk';
    if (target !== 'walk' && (isInMenu() || cutscene.isActive() || isModalOpen() || isVictoryOpen() || subDefense.isRaidActive() || subDefense.isFpsEquipped())) return;
    if (target !== 'walk') medical.cancelBandage();
    station = target; interior.setStation(target); inputController.setStation(target); crewAI.setHelmOwner(target === 'helm' ? 'PLAYER' : 'CREW', submarine.state, inputController.state); periscope.setActive(target === 'periscope', submarine.state, submarine.parts.root);
    if (target !== 'periscope') { lensDroplets.clear(); camera.fov = baseCamFov; camera.updateProjectionMatrix(); }
    if (hud) hud.setStation(target); if (periscopeHud) periscopeHud.setVisible(target === 'periscope');
    if (crewHud && target !== 'walk') { crewHud.setHelmMenuOpen(false); crewHud.setTorpStatus(null); }
    if (interiorHud) { interiorHud.setStation(target); interiorHud.setVisible(interior.isActive() && target !== 'periscope' && !isInMenu() && !cutscene.isActive()); }
    syncCamLock(); syncMpHud();
  }
  const toggleMute = () => { const muted = audio.toggleMuted(); if (!muted) audio.playClick('toggle'); if (menu) menu.syncMuted(muted); if (settingsModal) settingsModal.syncMuted(muted); return muted; };
  function startMission(selectedDiff, playCutscene, isMpLaunch = false) {
    if (!isMpLaunch && mp) mp.leaveAndReset();
    audio.unlock(); viewport.autoEnterLandscapeOnMobile(); difficulty = normalizeDifficulty(selectedDiff); cutsceneVoice.stopAllCutsceneAudio(); abandonShip.cleanup(); capturedShip.cleanup(); clearAllActiveProjectiles(); capturedHud.setVisible(false); resetGpuTransient();
    if (victoryModal) victoryModal.close(true); if (defeatModal) defeatModal.close(true); if (settingsModal) settingsModal.close(true); menu.setOpen(false);
    if (cutscene.isActive()) cutscene.finish(true);
    const counts = weapons.resetMission(generateMissionSpawns(difficulty, ocean.obstacles), submarine.parts.tubeDoors);
    mission.start(difficulty); mission.syncCounts(counts.remaining, counts.total); resetCombat(); setStation('walk'); setInteriorActive(false); crewAI.hide();
    Object.assign(inputController.state, { throttle: playCutscene ? 0 : 0.2, rudder: 0, depthTarget: 0, throttleDelta: 0, depthDelta: 0 });
    submarine.reset({ throttle: playCutscene ? 0 : 0.2, speed: playCutscene ? 0 : 2.2 }); cameraRig.setShowcase(false);
    if (playCutscene) { hud.setActive(false); interiorHud.setVisible(false); inputController.setEnabled(false); cutscene.start(quality); syncCamLock(); syncPortal(); } else activateGameplay(true);
  }
  function resetToMenuShowcase(keepRoom = false) {
    if (mp) { if (keepRoom) mp.resetRuntime(); else mp.leaveAndReset(); }
    cutsceneVoice.stopAllCutsceneAudio(); abandonShip.cleanup(); capturedShip.cleanup(); clearAllActiveProjectiles(); capturedHud.setVisible(false); resetGpuTransient(); if (cutscene.isActive()) cutscene.finish(true); if (victoryModal) victoryModal.close(true); if (defeatModal) defeatModal.close(true); if (settingsModal) settingsModal.close(true); if (exitModal) exitModal.close(); if (crewShop) crewShop.close(); if (gunSkinPicker) gunSkinPicker.close();
    mission.resetToIdle(); weapons.resetMission([], submarine.parts.tubeDoors); resetCombat(); periscope.reset(); lensDroplets.clear();
    Object.assign(inputController.state, { throttle: 0.2, rudder: 0, depthTarget: 0, throttleDelta: 0, depthDelta: 0 });
    submarine.reset({ throttle: 0.2, speed: 2.2 }); inputController.setEnabled(false); hud.setActive(false); interiorHud.setVisible(false);
    interior.resetToControlRoom(); setStation('walk'); setInteriorActive(false); crewAI.hide(); tutorial.hide();
    cameraRig.resetShowcase(submarine.state); syncAllCoins(getCoins()); menu.setOpen(true); syncCamLock(); syncPortal();
  }
  const openPause = () => { if (!playerDead && !cutscene.isActive() && !isAnyModal()) settingsModal.open(true); };
  const handleResize = () => { gfx.resize(); interior.resize(container.clientWidth, container.clientHeight); postFx.resize(container.clientWidth, container.clientHeight, currentDpr()); lensDroplets.resize(); if (gunSkinPicker) gunSkinPicker.resize(container.clientWidth, container.clientHeight); applyControlMode(); };
  viewport = createViewportManager(container, { onResize: handleResize });
  const requestPeriscopeDepth = () => { crewAI.setTargetDepth(4, inputController.state); inputController.setDepthTarget(4, submarine.MAX_DEPTH_M); if (crewHud) crewHud.showCallout('Driver', 'Rising to 4m.', 'helm', 2.8); }, togglePeriscopeDive = () => { const d = submarine.state.depth > 6 ? 4 : 14; crewAI.setTargetDepth(d, inputController.state); inputController.setDepthTarget(d, submarine.MAX_DEPTH_M); if (crewHud) crewHud.showCallout('Driver', d > 6 ? 'Diving to 14m.' : 'Rising to 4m.', 'helm', 2.4); };
  const launchScope = (isMsl = false) => { if (!playerDead && station === 'periscope') { const h = periscope.getAimHeading(submarine.state), tgt = periscope.getLockedShip(), r = isMsl ? weapons.fireMissile(submarine.state, submarine.parts, h, tgt) : weapons.fireTorpedo(submarine.state, submarine.parts, h, tgt); if (r && r.fired) { periscope.addLaunchKick(); cameraRig.addLaunchKick(); } tutorial.markFired(); } };
  const fireTorpedo = () => launchScope(false), fireActiveScope = () => launchScope(Boolean(periscopeHud && periscopeHud.getWeaponMode() === 'missile'));
  const inputController = createInputController({
    onKeyF: () => { if (subDefense.isRaidActive() || subDefense.isFpsEquipped()) return; if (station === 'periscope') setStation('walk'); else if (station === 'walk' && interior.getNearbyStation() === 'periscope') setStation('periscope'); },
    onKeyE: () => { if (subDefense.isRaidActive() || subDefense.isFpsEquipped()) return; if (station === 'helm') setStation('walk'); else if (station === 'walk' && interior.getNearbyStation() === 'helm') setStation('helm'); },
    onExitStation: () => setStation('walk'), onToggleZoom: () => periscope.toggleZoom(),
    onEscape: () => { if (crewHud && crewHud.isHelmMenuOpen()) crewHud.setHelmMenuOpen(false); else if (station !== 'walk') setStation('walk'); else openPause(); },
    onToggleHud: () => { if (hud && !subDefense.isRaidActive() && !subDefense.isFpsEquipped() && !abandonShip.isDeckActive() && !(medical.squad[0].hp < 100 && medical.belt.bandages > 0)) hud.toggleVisible(); }, onToggleFullscreen: () => {}, onToggleMute: () => toggleMute(), onFireTorpedo: fireActiveScope,
  });
  const pcControls = createPcControls({ canvas: renderer.domElement, getStage: getPcStage, getInputMode: () => inputMode.getResolved(), isOverlayOpen: isAnyModal, onTogglePause: openPause, onTogglePeriscope: () => setStation(station === 'periscope' ? 'walk' : 'periscope'), onExitPeriscope: () => setStation('walk'), onFirePeriscope: fireActiveScope, onTogglePeriscopeZoom: () => periscope.toggleZoom(), onHelmQuickOrder: (sl) => { if (sl === 1) inputController.setThrottle(0); else if (sl === 2) inputController.setThrottle(0.5); else if (sl === 3) inputController.setThrottle(1); else crewAI.issueHelmOrder('evade_toggle', inputController, submarine.state, periscope.getLastLockedTarget()); }, onBridgeQuickOrder: (sl) => { if (sl === 1) capturedShip.toggleEvade(); else if (sl === 2) capturedShip.setTask('helm', 'chase', 'Driver: Chasing enemy!'); else if (sl === 3) capturedShip.setTask('sonar', 'earlyWarn', 'Radar: Alerting on missiles!'); else capturedShip.setTask('weapons', 'autoFire', 'Guns: Auto Shoot enabled!'); audio.playAlertCue('radio'); }, onToggleHintsCard: () => pcHints.toggleCard(), onSkipCutsceneFallback: () => { if (cutscene.isActive()) cutscene.finish(true); else abandonShip.skipCurrentCutscene(); }, onPointerLockChange: (locked) => pcHints.setPointerLocked(locked) });
  const requestExitMatch = () => { if (!isInMenu() && !isVictoryOpen() && !isDefeatOpen() && exitModal) exitModal.open(); };
  hud = createHud(container, { inputController, maxDepthM: submarine.MAX_DEPTH_M, onToggleRedAlert: () => interior.toggleRedAlert(), onOpenSettings: openPause, onRequestExit: requestExitMatch, onExitHelm: () => setStation('walk'), onHudVisibilityChange: (v) => interiorHud && interiorHud.setHudHidden(!v) });
  crewHud = createCrewHud(container, { onHelmOrder: (ord) => { crewAI.issueHelmOrder(ord, inputController, submarine.state, periscope.getLastLockedTarget()); if (ord === 'evade_toggle') tutorial.markHelmOrEvade(); crewHud.syncHelmStatus(crewAI.getHelmStatus()); }, onTakeHelm: () => { tutorial.markHelmOrEvade(); setStation('helm'); } });
  interiorHud = createInteriorHud(container, { onWalkInput: (x, z, a) => inputController.setTouchWalk(x, z, a), onActivateStation: (s) => setStation(s), onCommandHelmsman: () => { const open = !crewHud.isHelmMenuOpen(); crewHud.setHelmMenuOpen(open); if (open) crewHud.syncHelmStatus(crewAI.getHelmStatus()); }, onTorpedoStatus: () => crewHud.setTorpStatus(crewAI.formatTubeStatus(weapons.getStatus())) });
  periscopeHud = createPeriscopeHud(container, { onExit: () => setStation('walk'), onToggleZoom: () => periscope.toggleZoom(), onFireTorpedo: () => launchScope(false), onFireMissile: () => launchScope(true), onRequestRise: requestPeriscopeDepth, onToggleDive: togglePeriscopeDive });
  const syncModalInput = () => { inputController.setEnabled(!playerDead && !isAnyModal() && !cutscene.isActive()); pcControls.syncPointerLockForState(getPcStage(), isAnyModal()); syncCamLock(); syncPortal(); };
  exitModal = createExitConfirmModal(container, { onStay: syncModalInput, onExitToMenu: () => resetToMenuShowcase(false), onOpenChange: syncModalInput }); crewShop = createCrewShop(container, { onChange: syncAllCoins, onOpenChange: (o) => { if (menu) menu.setHiddenForModal(o); syncModalInput(); } });
  gunSkinPicker = createGunSkinPicker(container, { onChange: (c, id) => { syncAllCoins(c); interior.escapeBay?.applyRackSkin(id); mp?.syncLocalSkin?.(id); }, onOpenChange: (o) => { if (menu) menu.setHiddenForModal(o); syncModalInput(); }, onClickSound: (k) => audio.playClick(k) });
  mp = createMpCoordinator({
    container, scene, onFireTorpedo: fireTorpedo, onSonarPing: () => audio.threat?.playSonarPing?.(), onSquelch: () => audio.ui?.playClick?.(),
    onPhaseSync: (p) => { if (p === 'SDV_ESCAPE' || p === 'SURRENDER') { subAbandoned = true; clearAllActiveProjectiles(); } else if (p === 'BREACH_CUTSCENE') abandonShip.startBreach(); },
    onReturnToMenu: () => resetToMenuShowcase(true), onLaunchMatch: (diff) => startMission(diff, true, true), onModalChange: syncModalInput,
    onSkipApproved: () => { if (cutscene.isActive()) cutscene.finish(true); else abandonShip.skipCurrentCutscene(); }, onSkipLabel: (label) => abandonShip.setSkipLabel(label),
  }); subDefense.setNetSenders(mp.bindDefense({ onRhib: (id, x, z) => subDefense.onRemoteRhib(id, x, z), onSiege: (hp, ph) => subDefense.onRemoteSiege(hp, ph), onDoor: (i, s) => subDefense.onRemoteDoor(i, s), onPatch: () => subDefense.onRemoteSiege(60, 'IDLE') }));
  mp.syncLocalSkin(getEquippedSkinId()); interior.escapeBay?.applyRackSkin(getEquippedSkinId()); const unsubSkinMain = subscribeGunSkinChange((id) => { interior.escapeBay?.applyRackSkin(id); mp?.syncLocalSkin?.(id); });
  menu = createMainMenu(container, { initialMuted: audio.isMuted(), initialCoins: getCoins(), onPlay: (diff) => startMission(diff, true, false), onOpenMultiplayer: () => mp.openLobby(), onOpenCrewShop: () => crewShop.open(), onOpenGunSkins: () => gunSkinPicker.open(), onOpenSettings: () => settingsModal.open(false), onToggleMute: toggleMute });
  const urlRoom = new URLSearchParams(window.location.search).get('room'); if (urlRoom) mp.openLobby(urlRoom);
  settingsModal = createSettingsModal(container, { initialQuality: quality, initialControlPref: inputMode.getPref(), initialMouseSens: inputMode.getSensitivity(), initialMuted: audio.isMuted(), onSetQuality: setQuality, onSetControlPref: setControlPref, onSetMouseSens: (v) => inputMode.setSensitivity(v), onToggleMute: toggleMute, onReturnToMenu: requestExitMatch, onReplayTutorial: () => { if (isInMenu()) startMission(difficulty, false, false); tutorial.replay(); }, onOpenChange: syncModalInput });
  victoryModal = createVictoryModal(container, { onPlayAgain: () => startMission(difficulty, true, false), onOpenCrewShop: () => crewShop.open(), onMainMenu: () => resetToMenuShowcase(false), onOpenChange: syncModalInput }); defeatModal = createDefeatModal(container, { onTryAgain: () => startMission(difficulty, true, false), onOpenCrewShop: () => crewShop.open(), onMainMenu: () => resetToMenuShowcase(false), onOpenChange: syncModalInput });
  resetToMenuShowcase(false); setQuality(quality); handleResize(); if (!isSoftwareGl) renderer.compile(scene, camera); cutscene.warmupIdle(quality); portalHooks.onGameLoaded();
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
        healthBars.setVisible(!isInMenu() && !isCutsceneNow() && !isVictoryOpen() && !isDefeatOpen()); healthBars.setShipBarsEnabled(abandonShip.getState() !== 'DECK_HIJACK'); healthBars.beginFrame();
        const playingNow = !isInMenu() && !cutscene.isActive(), abOwns = playingNow && !isVictoryOpen() && !capMode && abandonShip.update(dt, elapsed);
        if (abOwns || capMode || subDestroyed) useInterior = false;
        if (capMode && !isVictoryOpen()) { const cr = capturedShip.update(dt, elapsed, enemyProjectiles.getActiveThreats(), healthBars); capturedHud.update(cr.hud); if (cr.outcome === 'victory') openHijackVictory(capturedShip.getHijackBonus()); else if (cr.outcome === 'defeat') openHijackDefeat(); capMode = capturedShip.isActive(); }
        if (playingNow && !isVictoryOpen() && !playerDead && !isDefeatOpen()) { const allowSubWin = !subDestroyed && !subAbandoned && !capMode && !abandonShip.isBlockingDefeat(); if (mission.tick(dt, true, allowSubWin) && allowSubWin) { setStation('walk'); clearAllActiveProjectiles(); hitFlash = 0; crewHud.reset(); tutorial.hide(); if (settingsModal) settingsModal.close(true); hud.syncMission(mission.getSnapshot()); victoryModal.open(buildPayout(true)); syncMpHud(); } }
        if (playerDead && !isDefeatOpen() && !abandonShip.isBlockingDefeat()) { defeatDelay -= dt; if (defeatDelay <= 0) { crewHud.reset(); tutorial.hide(); if (settingsModal) settingsModal.close(true); defeatModal.open(buildPayout(false)); syncMpHud(); } }
        const weaponStatus = weapons.getStatus(), activeThreats = [...depthCharges.getActiveCharges(), ...enemyProjectiles.getActiveThreats()];
        if (playingNow && !isVictoryOpen() && !playerDead && !capMode && !subAbandoned && !abandonShip.isBlockingDefeat()) crewAI.update(dt, elapsed, station, inputController.state, submarine.state, weapons.getShips(), enemyAI.getAlertLevel(), weaponStatus, useInterior, activeThreats, subDefense.needsCrewPoses() ? reviveAi.states : null, subDefense.isRaidActive());
        const abSt = abandonShip.getState(), mpClient = mp.tick(dt, playingNow, submarine.state, weapons.getShips(), hullHp, (hp) => { hullHp = hp; }, abSt !== 'IDLE');
        if (abSt !== 'SURRENDER' && abSt !== 'DEPLOY_CUTSCENE' && !mpClient) submarine.update(dt, elapsed, inputController.state); const sp = submarine.state.position;
        if (playingNow && !isVictoryOpen() && (!abOwns || capMode)) {
          if (!mpClient && !playerDead && (!subAbandoned || capMode)) enemyAI.update(dt, weapons.getShips(), submarine.state, ocean.obstacles, weapons.getActiveTorpedoes(), capMode ? capturedShip.getTargetState() : null, subDefense.isRaidActive());
          const dc = mpClient ? { nearestDist: 999 } : depthCharges.update(dt, sp, weapons.getShips()); if (!mpClient) enemyProjectiles.update(dt, elapsed, capMode ? capturedShip.getTargetRoot() : submarine.parts.root, weapons.getShips(), subAbandoned && !capMode);
          if (!capMode) {
            dcWarnTimer = Math.max(0, dcWarnTimer - dt); hitFlash = Math.max(0, hitFlash - dt * 2.2); if (dc.nearestDist < 95 && !playerDead) dcWarnTimer = Math.max(dcWarnTimer, 0.25); crewHud.tick(dt); if (crewHud.isHelmMenuOpen()) crewHud.syncHelmStatus(crewAI.getHelmStatus()); tutorial.update(dt, { station, depth: submarine.state.depth, lockedTarget: Boolean(periscope.getLastLockedTarget()), evadeActive: crewAI.getHelmStatus().evadeActive }); stealth.syncFromAlert(enemyAI.getAlertLevel(), elapsed, sp); const gb = stealth.tickGhostStrike(sp, submarine.state.depth, elapsed); if (gb > 0) { addCoins(gb); showCoinToast(container, gb); } hud.syncRedAlert(interior.setAutoRedAlert(enemyAI.isHunted() || hullHp < 35)); hud.syncThreat(hullHp, enemyAI.getAlertLevel(), dcWarnTimer > 0, hitFlash);
            const mw = !subDestroyed && !subAbandoned && !playerDead ? getNearestMissileWarning(enemyProjectiles.getActiveThreats(), submarine.state) : null; hud.setMissileWarning(mw ? mw.text : ''); periscopeHud.setMissileWarning(mw ? mw.text : ''); if (mw && mw.distM < 280 && elapsed - lastMslPingAt > 3.5) { lastMslPingAt = elapsed; audio.playAlertCue('ping'); }
          }
        }
        useInterior = abandonShip.ownsInteriorScene() || (!subDestroyed && interior.isActive() && station !== 'periscope' && !abandonShip.ownsCamera() && !capMode); setVfxZone(useInterior ? 'interior' : (capMode || abSt === 'DECK_HIJACK' ? 'deck' : 'exterior')); weapons.setCameraQuat(camera.quaternion);
        if (useInterior) {
          weapons.update(dt, elapsed, sp, submarine.parts.tubeDoors); if (!abandonShip.ownsInteriorScene()) { const crawlS = medical.squad[0].downed ? 0.36 : 1; if ((subDefense.isRaidActive() || subDefense.isFpsEquipped()) && inputMode.getResolved() === 'mobile') { const dWalk = inputController.state; interior.update(dt, elapsed, dWalk.walkX === 0 && dWalk.walkZ === 0 ? { walkX: dWalk.touchWalkX, walkZ: dWalk.touchWalkZ } : dWalk, submarine, weaponStatus, subDefense.getClosedDoorZs(), crawlS); } else interior.update(dt, elapsed, inputController.state, submarine, weaponStatus, subDefense.getClosedDoorZs(), crawlS); } audio.setAmbienceMode('sub'); audio.update(submarine.state, 0.78);
          if (!isInMenu()) { const nearCrew = crewAI.getProximityCrew(interior.getPlayerPos(), station); if (nearCrew !== 'helmsman' && crewHud.isHelmMenuOpen()) crewHud.setHelmMenuOpen(false); hud.updateRoomName(interior.getRoomName()); hud.syncMission(mission.getSnapshot()); hud.sync(now, submarine, inputController.state); interiorHud.setNearbyStation(interior.getNearbyStation()); interiorHud.setNearbyCrew(nearCrew); }
        } else {
          const detailed = quality !== 'low', hdrLinear = postFx.isEnabled(), sdvMode = abSt === 'SDV_ESCAPE' || abSt === 'DEPLOY_CUTSCENE', focusP = capMode ? capturedShip.getTargetState().position : sp;
          const scopeInfo = !abOwns && !capMode && station === 'periscope' ? periscope.update(dt, elapsed, camera, submarine.state, inputController.state, weapons.getShips()) : null;
          if (!abOwns && !capMode && !scopeInfo && !cutscene.update(dt, elapsed, camera)) cameraRig.update(dt, submarine.state, elapsed);
          lights.sun.position.set(focusP.x + SUN_DIRECTION.x * 110, focusP.y + SUN_DIRECTION.y * 110, focusP.z + SUN_DIRECTION.z * 110); lights.sun.target.position.copy(focusP); lights.sun.target.updateMatrixWorld();
          const camWaterY = getWaveHeight(camera.position.x, camera.position.z, elapsed), uw = sdvMode ? { fogColor: scene.fog.color, fogDensity: scene.fog.density, submerge: 1 } : underwater.update(dt, elapsed, camera, camWaterY, submarine.state, submarine.parts.propOrigin);
          waterPhysics.update(dt, capMode ? capturedShip.getTargetState() : submarine.state); waterFx.update(dt, elapsed, capMode ? capturedShip.getTargetState() : submarine.state, weapons.getShips());
          const rippleOpts = { useRipple: detailed, rippleTex: waterPhysics.getTexture(), rippleCenter: waterPhysics.getCenter(), rippleSpan: waterPhysics.SPAN };
          surfaceWake.update(dt, elapsed, submarine.state, uw.fogColor, uw.fogDensity, hdrLinear, rippleOpts); updateUnderwaterCaustics(elapsed, detailed); weapons.update(dt, elapsed, camera.position, submarine.parts.tubeDoors);
          ocean.update(elapsed, focusP, uw.fogColor, uw.fogNear ?? 220, uw.submerge, camera.position, uw.fogFar ?? 850, camera.far, sdvMode); ocean.setWaterExtras({ ...rippleOpts, hdrLinear });
          lensDroplets.update(dt, !abOwns && !capMode && camWaterY > camera.position.y, detailed); audio.setAmbienceMode(abSt === 'SURRENDER' ? 'surrender' : (abSt === 'SDV_ESCAPE' || abSt === 'DEPLOY_CUTSCENE') ? 'sdv' : (capMode || abSt === 'DECK_HIJACK' || abSt === 'BREACH_CUTSCENE' || abSt === 'BOARDING_SHIP') ? 'deck' : 'sub'); audio.update(submarine.state, uw.submerge); if (scopeInfo) periscopeHud.sync(scopeInfo, weaponStatus);
        }
        submarine.state.hull = hullHp; const defRes = subDefense.update(dt, elapsed, { playing: playingNow && !isVictoryOpen() && !playerDead && !isDefeatOpen(), inPeriscope: station === 'periscope', subState: submarine.state, inputState: inputController.state, subDestroyed, subAbandoned, capMode, diff: difficulty, hullHp });
        const lockSubUi = subDefense.isRaidActive() || defRes.equipped; if (interiorHud) interiorHud.setLockout(lockSubUi); if (lockSubUi && crewHud && crewHud.isHelmMenuOpen()) crewHud.setHelmMenuOpen(false); if (hud) hud.setRaidBarActive(defRes.raidBarActive);
        if (lockSubUi && inputMode.getResolved() === 'mobile') { sdStickHeld = true; inputController.setTouchWalk(defRes.touchMoveX, defRes.touchMoveY, Math.hypot(defRes.touchMoveX, defRes.touchMoveY) > 0.05); } else if (sdStickHeld) { sdStickHeld = false; inputController.setTouchWalk(0, 0, false); }
        if (isInMenu() || isCutsceneNow() || isVictoryOpen() || isDefeatOpen() || bridgeOrdersOpen || station === 'periscope') squadHud.reset();
        healthBars.endFrame();
      }
      if (isSkinOpen()) gunSkinPicker.render3d(renderer, dt, postFx); else postFx.render(useInterior ? interior.scene : scene, useInterior ? interior.camera : camera, useInterior);
      const pcSt = getPcStage(), ovOpen = isAnyModal(); pcHints.setStage(pcSt); pcHints.setVisible(!ovOpen); pcControls.syncPointerLockForState(pcSt, ovOpen);
    }
    if (isSoftwareGl) gfx.afterDraw(tick, () => disposed, (id) => { frameId = id; }); else frameId = rafLoop.schedule(tick);
  }
  tick(); return function dispose() { disposed = true; portalHooks.onGameplayStop(); rafLoop.release(); cancelAnimationFrame(frameId); clearTimeout(frameId); unsubSkinMain(); renderer.domElement.removeEventListener('webglcontextlost', onContextLost); renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored); document.removeEventListener('visibilitychange', onVisChange); window.removeEventListener('blur', onWinBlur); window.removeEventListener('focus', onWinFocus); releaseSoftParticleTex(); for (const m of [cutsceneVoice, gunSkinPicker, squadHud, healthBars, subDefense, pcControls, pcHints, inputMode, capturedShip, capturedHud, abandonShip, cutscene, viewport, inputController, uiPolish, mp, crewShop, exitModal, ctxOverlay, defeatModal, victoryModal, settingsModal, menu, hud, crewHud, tutorial, interiorHud, periscopeHud, audio, crewAI, depthCharges, enemyProjectiles, weapons, interior, periscope, cameraRig, ocean, waterPhysics, waterFx, postFx, lensDroplets, underwater, surfaceWake, hullTextures, pbr, seabedTex, particleTex, lightPool, gfx]) m.dispose(); disposeSkinApplier(); disposeGunSkins(); }; }
