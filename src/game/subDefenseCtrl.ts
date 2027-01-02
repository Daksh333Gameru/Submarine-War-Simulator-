import { createRaiderRhib } from './raiderRhib.ts';
import { createSubHatchSiege, ARMORY_RACK_POS, HATCH_POS } from './subHatchSiege.ts';
import { createSubInteriorCombat } from './subInteriorCombat.ts';
import { createSubDefenseHud, type SubDefenseHudData } from '../ui/subDefenseHud.ts';
import { addCoins, showCoinToast } from './economy.ts';
import { getMultiplayerState } from '../net/squadNet.ts';
import { isTypingTarget } from '../input/inputMode.ts';
import { PLAIN_LABELS } from '../ui/plainLabels.ts';
import type { HealthBarSystem } from '../ui/healthBarSystem.ts';
import type { MedicalSystem } from './medicalSystem.ts';
import type { SquadReviveAi } from './squadReviveAi.ts';
import type { SquadMedicalHud } from '../ui/squadMedicalHud.ts';
import { FIRST_AID_WORLD_POS } from '../interior/firstAidBox.ts';
import { recordRaidRepelled } from '../weapons/gunSkins.ts';
import { getActiveSkinPerks } from '../weapons/skinApplier.ts';
import { trackContractEvent } from '../shop/contracts.ts';
import { getFleetPerks } from '../shop/shopState.ts';
import { isSpeakerKia } from './crewCasualties.ts';

export interface SubDefenseDeps {
  container: HTMLElement; worldScene: any; interior: any; audio: any; domElement: HTMLElement;
  healthBars?: HealthBarSystem; medical?: MedicalSystem; reviveAi?: SquadReviveAi; squadHud?: SquadMedicalHud;
  onSyncCoins?: (balance: number) => void; onCrewLost?: () => void; onCallForHelp?: () => void;
  onVoice?: (speaker: string, text: string, mood?: string) => void;
}
const _dirArrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;

/** Orchestrator for Part 3 (Raider Boat -> Top Door Siege -> Sub FPS) + Part 4 Medical/First Aid Box. */
export function createSubDefenseCtrl(deps: SubDefenseDeps) {
  const { container, worldScene, interior, audio, domElement, medical, reviveAi, squadHud } = deps;
  const getFirstAidBox = () => interior.escapeBay?.firstAidBox;
  let alertText = '', alertTimer = 0, repelledTimer = 0, holdInteract = false, keyEHeld = false, reviveHold = false, eStartedOnRevive = false;
  let touchMoveX = 0, touchMoveY = 0, breachWarnShown = false, difficulty = 'normal', onCrewLostFired = false;
  let ballastBlowRequest = false, lastActionPos = { x: 0, z: 0 }, peekTimer = 0;
  let syncNet: { sendRhib?: (s: string, x: number, z: number) => void; sendSiege?: (hp: number, p: string) => void; sendDoor?: (i: number, s: boolean) => void; sendPatch?: () => void } = {};
  const showAlert = (txt: string, dur = 3.5, spk = 'Captain', mood?: string, skipVoice = false) => {
    alertText = txt; alertTimer = dur;
    if (!skipVoice && !isSpeakerKia(spk)) deps.onVoice?.(spk, txt, mood);
  };

  const combat = createSubInteriorCombat(interior.scene, interior.camera, domElement, (k, a) => audio.playAbandon(k, a), (amt) => interior.addShake(amt), medical, reviveAi);
  const siege = createSubHatchSiege({
    getAudioCtx: () => audio.getRawContext?.() ?? null, getAudioOut: () => audio.getMasterBus?.() ?? null,
    onAlert: (txt, dur) => showAlert(txt, dur ?? 3.5, 'Captain', 'urgent'), onCameraShake: (amt) => interior.addShake(amt),
    onHatchBreach: (ballastBlown) => { combat.startRaid(difficulty, getMultiplayerState().active); interior.setAutoRedAlert(true); if (ballastBlown) ballastBlowRequest = true; syncNet.sendSiege?.(0, 'INTERIOR_RAID'); },
    onRifleEquipped: (fromBackup) => { interior.escapeBay?.setRackRifleVisible(0, false); combat.equipCarbine(); showAlert(fromBackup ? 'Backup rifle ready!' : 'Rifle ready! Guard the doors!', 3.2, 'Weapons', 'urgent', true); },
    onHatchPatched: () => { holdInteract = false; keyEHeld = false; reviveHold = false; eStartedOnRevive = false; breachWarnShown = false; peekTimer = 0; rhib.releaseClamp(); rhib.allowAnotherRaid(); combat.stowCarbine(); combat.setHatchBrokenVisual(false, true); interior.escapeBay?.setRackRifleVisible(0, true); showAlert('Top door fixed to 60%! Safe to dive.', 3.5, 'Captain', 'calm', true); syncNet.sendPatch?.(); },
  });
  const triggerPeekOutside = () => {
    if (siege.getState().phase !== 'PATCH_REQUIRED') return;
    peekTimer = 2.0; showAlert('Clear sky above the open shaft — fix the top door to dive!', 2.6, 'Captain', 'calm', true);
  };
  const rhib = createRaiderRhib(worldScene, {
    canLaunch: () => !siege.isActive(),
    onLaunch: (shipId, x, z) => { showAlert(`${PLAIN_LABELS.enemyBoatComing} — dive deep to hide!`, 3.5, 'Sonar', 'urgent'); audio.playAlertCue('ping'); syncNet.sendRhib?.(shipId, x, z); },
    onSearchStart: () => { if (!isSpeakerKia('Sonar')) deps.onVoice?.('Sonar', 'Enemy boat searching surface — stay deep!', 'hushed'); },
    onRelock: () => { showAlert('Enemy boat spotted you again — dive deep!', 3.5, 'Sonar', 'urgent'); audio.playAlertCue('ping'); },
    onDisengaged: () => showAlert('Enemy boat left the area!', 3.5, 'Sonar', 'calm', true),
    onClamp: () => { siege.startSiege(); syncNet.sendSiege?.(100, 'HATCH_SIEGE'); },
  });

  const triggerCallHelp = () => {
    if (!medical?.squad[0].downed) return;
    deps.onCallForHelp?.();
    const name = reviveAi?.callForHelp();
    medical.setToast(name ? `${name} is coming to help!` : medical.getTotalMedkits() <= 0 ? 'No Medkits remaining!' : 'No crewmates standing!', 2.2);
  };
  const triggerDoorToggle = () => {
    const nd = combat.getNearbyDoor(lastActionPos.x, lastActionPos.z);
    if (siege.isActive() && nd >= 0) { const sealed = combat.toggleDoor(nd); syncNet.sendDoor?.(nd, sealed); }
  };
  const triggerFirstAidBox = () => {
    const box = getFirstAidBox();
    if (!box || !medical) return;
    if (!box.isOpen()) box.setOpen(true);
    medical.restockFromBox();
  };
  const triggerContextAction = () => {
    const px = lastActionPos.x, pz = lastActionPos.z;
    if (medical?.squad[0].downed) { triggerCallHelp(); return; }
    if (reviveAi && medical && reviveAi.findNearbyDownedAlly(px, pz) >= 1) return;
    if (getFirstAidBox()?.isNear(px, pz)) { triggerFirstAidBox(); return; }
    if (siege.isNearArmoryRack(px, pz)) { siege.grabRifle(false); return; }
    triggerDoorToggle();
  };

  const hudData: SubDefenseHudData = {
    visible: false, rhibPhase: 'IDLE', rhibDistM: 0, rhibSide: 'Front', rhibSearchLeft: 0,
    siegePhase: 'IDLE', hatchHp: 100, c4Armed: false, equipped: false, inPeriscope: false,
    playerHp: 100, subHpPct: 100, ammo: 24, magSize: 24, reloading: false, crouched: false,
    adsActive: false, adsWeight: 0, hitFlash: 0, hitHeadshot: false, hurtFlash: 0,
    raidersAlive: 0, raidersTotal: 0, promptText: '', promptProgress01: 0, doorPromptText: '', peekVisible: false,
    wpLabel: PLAIN_LABELS.gunRoom, wpVisible: false, alertText: '', alertTimer: 0, repelledBannerTimer: 0,
  };
  const hud = createSubDefenseHud(container, {
    onMove: (x, y) => { touchMoveX = x; touchMoveY = y; },
    onLookDelta: (dx, dy) => combat.applyLookDelta(dx, dy, true, (dY, dP) => interior.applyLookDelta?.(dY, dP)),
    onFire: (on) => combat.setTouchFire(on), onScopeToggle: () => combat.toggleAds(), onCrouchToggle: () => combat.toggleCrouch(),
    onReload: () => combat.triggerReload(), onActionTap: triggerContextAction, onActionHold: (on) => { holdInteract = on; }, onDoorTap: triggerDoorToggle, onPeekTap: triggerPeekOutside,
  });

  let allowKeys = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (!allowKeys || isTypingTarget(e.target)) return;
    if (e.code === 'KeyE') {
      if (!e.repeat) {
        const nearDown = reviveAi && medical && !medical.squad[0].downed && interior.isActive() ? reviveAi.findNearbyDownedAlly(lastActionPos.x, lastActionPos.z) : -1;
        eStartedOnRevive = nearDown >= 1; keyEHeld = true; if (!eStartedOnRevive) triggerContextAction();
      }
    } else if (e.code === 'KeyH' && !e.repeat && medical) { if (medical.startBandage()) combat.setAds(false); }
  };
  const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'KeyE') { keyEHeld = false; eStartedOnRevive = false; } };
  window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp);

  function update(dt: number, elapsed: number, opts: {
    playing: boolean; inPeriscope: boolean; subState: any; hullHp?: number; inputState: any;
    subDestroyed: boolean; subAbandoned: boolean; capMode: boolean; diff: string;
  }): { equipped: boolean; hatchBroken: boolean; crewLost: boolean; raidBarActive: boolean; crawlSpeedScale: number; touchMoveX: number; touchMoveY: number; surfaceBoatText: string; surfaceAlertText: string } {
    difficulty = opts.diff;
    const allow = opts.playing && !opts.subDestroyed && !opts.subAbandoned && !opts.capMode;
    allowKeys = allow && !opts.inPeriscope;
    if (!allow) { holdInteract = false; keyEHeld = false; reviveHold = false; eStartedOnRevive = false; touchMoveX = 0; touchMoveY = 0; peekTimer = 0; hudData.visible = false; hud.update(hudData); return { equipped: false, hatchBroken: false, crewLost: false, raidBarActive: false, crawlSpeedScale: 1, touchMoveX: 0, touchMoveY: 0, surfaceBoatText: '', surfaceAlertText: '' }; }
    if (opts.inPeriscope) { holdInteract = false; keyEHeld = false; reviveHold = false; eStartedOnRevive = false; }
    if (alertTimer > 0) alertTimer = Math.max(0, alertTimer - dt);
    if (repelledTimer > 0) repelledTimer = Math.max(0, repelledTimer - dt);
    if (peekTimer > 0) peekTimer = Math.max(0, peekTimer - dt);
    const mpSt = getMultiplayerState(), isHost = !mpSt.active || mpSt.isHost;
    const rStat = rhib.update(dt, elapsed, opts.subState, !opts.subDestroyed && !opts.subAbandoned);
    const pPos = interior.getPlayerPos(); lastActionPos = pPos;
    const sStat = siege.update(dt, opts.subState.depth || 0, holdInteract || keyEHeld, pPos.x, pPos.z, isHost);

    const box = getFirstAidBox();
    if (box) {
      box.update(dt);
      if (box.isOpen() && Math.hypot(pPos.x - FIRST_AID_WORLD_POS.x, pPos.z - FIRST_AID_WORLD_POS.z) > 5.0) box.setOpen(false);
    }
    if (ballastBlowRequest) { ballastBlowRequest = false; opts.inputState.depthTarget = 0; opts.subState.depthTarget = 0; opts.subState.position.y = Math.min(-0.8, opts.subState.position.y + 4.5); }
    if (sStat.hatchBroken && opts.inputState.depthTarget > 0.5) {
      opts.inputState.depthTarget = 0; opts.subState.depthTarget = 0;
      if (!breachWarnShown) { breachWarnShown = true; showAlert('Top door broken! Patch it before diving!', 3.5, 'Captain', 'urgent', true); }
    }
    if (sStat.phase === 'PATCH_REQUIRED' && (holdInteract || keyEHeld) && siege.isNearPatchHatch(pPos.x, pPos.z) && Math.random() < dt * 8) combat.spawnPatchSparks();

    const nearDownIdx = reviveAi && medical && !medical.squad[0].downed && interior.isActive() ? reviveAi.findNearbyDownedAlly(pPos.x, pPos.z) : -1;
    if (medical) {
      const wantsRevive = nearDownIdx >= 1 && (reviveHold || (keyEHeld && eStartedOnRevive));
      medical.setPlayerReviveHold(wantsRevive ? nearDownIdx : -1);
      medical.update(dt);
    }

    const moving = Math.hypot(opts.inputState.walkX || 0, opts.inputState.walkZ || 0) > 0.12;
    const preEo = !opts.inPeriscope && combat.isEquipped() ? combat.getEyeOffset() : 0;
    const preRo = !opts.inPeriscope && combat.isEquipped() ? combat.getRecoilOffsets() : { pitch: 0, yaw: 0 };
    if (preEo !== 0) interior.camera.position.y += preEo;
    if (preRo.pitch !== 0 || preRo.yaw !== 0) { interior.camera.rotation.x += preRo.pitch; interior.camera.rotation.y += preRo.yaw; }
    const cRes = combat.update(dt, elapsed, pPos.x, pPos.z, moving, opts.inPeriscope);
    if (!opts.inPeriscope) {
      if (peekTimer > 0) { interior.camera.position.y += 1.05; interior.camera.rotation.x = Math.max(interior.camera.rotation.x, 1.05); }
      if (combat.isEquipped()) { const eo = combat.getEyeOffset(), ro = combat.getRecoilOffsets(); interior.camera.position.y += eo - preEo; interior.camera.rotation.x += ro.pitch - preRo.pitch; interior.camera.rotation.y += ro.yaw - preRo.yaw; }
    }
    if (deps.healthBars && interior.isActive() && !opts.inPeriscope && combat.needsCrewPoses()) combat.pushHealthBars(deps.healthBars, interior.camera);
    if (cRes.cleared) { siege.onBoardersCleared(); repelledTimer = 3.2; const rep = recordRaidRepelled(), rwd = Math.round(350 * getActiveSkinPerks().coinBonusMult * getFleetPerks().coinMult), bal = addCoins(rwd); showCoinToast(container, rwd); deps.onSyncCoins?.(bal); if (rep.unlockedKraken) showAlert('Unlocked: Crimson Kraken Skin!', 4.2, 'Captain', 'calm', true); trackContractEvent('repel_raid', 1); }
    if (cRes.crewLost && !onCrewLostFired) { onCrewLostFired = true; deps.onCrewLost?.(); }

    let promptText = '', promptProgress01 = 0, doorPromptText = '', wpVisible = false, wpLabel = '';
    if (siege.isNearArmoryRack(pPos.x, pPos.z)) promptText = '[E] Grab Rifle';
    else if (siege.isNearPatchHatch(pPos.x, pPos.z)) { promptText = '[E] Fix Top Door (Hold)'; promptProgress01 = sStat.patchProgress01; }
    else if (siege.isNearBackupGrab(pPos.x, pPos.z)) { promptText = '[E] Backup Rifle (Hold)'; promptProgress01 = sStat.backupGrab01; }
    if (siege.isActive() && cRes.hud.nearDoorIdx >= 0) doorPromptText = cRes.hud.nearDoorSealed ? '[E] Open Door' : '[E] Seal Door';
    if (sStat.phase !== 'IDLE' && !sStat.hasRifle && !siege.isNearArmoryRack(pPos.x, pPos.z)) { wpVisible = true; wpLabel = `${PLAIN_LABELS.gunRoom} · ${Math.round(Math.hypot(pPos.x - ARMORY_RACK_POS.x, pPos.z - ARMORY_RACK_POS.z))}m`; }
    else if (sStat.phase === 'PATCH_REQUIRED' && !siege.isNearPatchHatch(pPos.x, pPos.z)) { wpVisible = true; wpLabel = `Top Door · ${Math.round(Math.hypot(pPos.x - HATCH_POS.x, pPos.z - HATCH_POS.z))}m`; }
    const peekVisible = sStat.phase === 'PATCH_REQUIRED' && siege.isNearPatchHatch(pPos.x, pPos.z) && peekTimer <= 0;

    if (squadHud && medical) {
      let ctxMain = '', ctxSub = '', rescuerText = '', rev01 = 0, revLbl = '', isRevPrompt = false;
      const downedAlly = medical.squad.find((m, i) => i >= 1 && m.downed && !m.bledOut);
      if (nearDownIdx >= 1 && !opts.inPeriscope) {
        const tm = medical.squad[nearDownIdx]; isRevPrompt = true;
        ctxMain = medical.getTotalMedkits() > 0 ? `[E] Revive ${tm.label} (Hold)` : `Need Medkit to Revive ${tm.label}`;
        if (tm.reviveProgress > 0) { rev01 = tm.reviveProgress; revLbl = `Reviving ${tm.label}...`; }
      } else if (getFirstAidBox()?.isNear(pPos.x, pPos.z) && !opts.inPeriscope && !promptText) {
        ctxMain = '[E] First Aid Box'; ctxSub = `Medkits: ${medical.locker.medkits} · Bandages: ${medical.locker.bandages}`;
      }
      if (medical.squad[0].downed && !medical.squad[0].bledOut) {
        const inc = reviveAi?.getIncomingRescuer();
        if (inc) {
          const ang = Math.atan2(inc.dx, inc.dz) - (interior.camera.rotation.y || 0);
          const ai = ((Math.round((Math.atan2(-Math.sin(ang), Math.cos(ang)) * 4) / Math.PI) % 8) + 8) % 8;
          rescuerText = `${_dirArrows[ai]} ${inc.label} coming to help · ${inc.distM}m`;
        }
        if (medical.squad[0].reviveProgress > 0) { rev01 = medical.squad[0].reviveProgress; revLbl = 'Being revived...'; }
      }
      const downAlert = downedAlly && !combat.isRaidActive() ? `${downedAlly.label} is down! Revive with Medkit!` : '';
      squadHud.update({
        suppressOverlay: opts.inPeriscope, combatMode: combat.isEquipped() || combat.needsCrewPoses(),
        squad: medical.squad, beltMedkits: medical.belt.medkits, beltBandages: medical.belt.bandages,
        bandage01: medical.getBandage01(), revive01: rev01, reviveLabel: revLbl, healPulse: medical.getHealPulse(),
        toastText: medical.getToast() || downAlert, contextPrompt: ctxMain, contextSub: ctxSub, isRevivePrompt: isRevPrompt, rescuerText, noMedkitsWarn: medical.getTotalMedkits() <= 0,
      });
    }

    const liveSubHp = typeof opts.hullHp === 'number' ? opts.hullHp : (opts.subState.maxHull ? (opts.subState.hull / opts.subState.maxHull) * 100 : (opts.subState.hull ?? 100));
    const raidBarActive = sStat.phase !== 'IDLE' || combat.isEquipped();
    hudData.visible = rStat.phase === 'APPROACHING' || rStat.phase === 'SEARCHING' || raidBarActive || alertTimer > 0 || repelledTimer > 0;
    hudData.rhibPhase = rStat.phase; hudData.rhibDistM = rStat.distM; hudData.rhibSide = rStat.sideLabel; hudData.rhibSearchLeft = rStat.searchTimeLeft;
    hudData.siegePhase = sStat.phase; hudData.hatchHp = sStat.hatchHp; hudData.c4Armed = sStat.c4Armed;
    hudData.equipped = combat.isEquipped(); hudData.inPeriscope = opts.inPeriscope;
    hudData.playerHp = medical ? medical.squad[0].hp : cRes.hud.playerHp; hudData.subHpPct = Math.max(0, Math.min(100, liveSubHp));
    hudData.ammo = cRes.hud.ammo; hudData.magSize = cRes.hud.magSize; hudData.reloading = cRes.hud.reloading;
    hudData.crouched = cRes.hud.crouched; hudData.adsActive = cRes.hud.adsActive; hudData.adsWeight = cRes.hud.adsWeight;
    hudData.hitFlash = cRes.hud.hitFlash; hudData.hitHeadshot = cRes.hud.hitHeadshot; hudData.hurtFlash = cRes.hud.hurtFlash;
    hudData.raidersAlive = cRes.hud.raidersAlive; hudData.raidersTotal = cRes.hud.raidersTotal;
    hudData.promptText = promptText; hudData.promptProgress01 = promptProgress01; hudData.doorPromptText = doorPromptText; hudData.peekVisible = peekVisible;
    hudData.wpVisible = wpVisible; hudData.wpLabel = wpLabel; hudData.alertText = alertText; hudData.alertTimer = alertTimer; hudData.repelledBannerTimer = repelledTimer;
    hud.update(hudData);
    const surfaceBoatText = rStat.phase === 'SEARCHING' ? `Enemy boat searching surface — stay deep! (${Math.ceil(rStat.searchTimeLeft)}s)` : rStat.phase === 'APPROACHING' ? `${PLAIN_LABELS.enemyBoatComing} · ${rStat.distM}m · ${rStat.sideLabel}` : '';
    const surfaceAlertText = repelledTimer > 0 ? 'Enemies Beaten! +350' : alertTimer > 0 ? alertText : '';
    return { equipped: combat.isEquipped(), hatchBroken: sStat.hatchBroken, crewLost: cRes.crewLost, raidBarActive, crawlSpeedScale: medical?.squad[0].downed ? 0.36 : 1, touchMoveX, touchMoveY, surfaceBoatText, surfaceAlertText };
  }

  function abortForHullCritical() { reset(); }
  function reset() {
    alertText = ''; alertTimer = 0; repelledTimer = 0; holdInteract = false; keyEHeld = false; reviveHold = false; eStartedOnRevive = false; peekTimer = 0;
    touchMoveX = 0; touchMoveY = 0; breachWarnShown = false; ballastBlowRequest = false; onCrewLostFired = false;
    rhib.reset(); siege.reset(); combat.reset(); hud.reset(); interior.escapeBay?.setRackRifleVisible(0, true); getFirstAidBox()?.reset();
  }
  function dispose() { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); rhib.dispose(); combat.dispose(); hud.dispose(); }
  return {
    update, abortForHullCritical, reset, dispose, triggerFirstAidOrContext: triggerContextAction, triggerCallHelp,
    setContextHold: (on: boolean) => { holdInteract = on; }, setReviveHold: (on: boolean) => { reviveHold = on; },
    isFpsEquipped: () => combat.isEquipped(), isRaidActive: () => siege.isActive(), needsCrewPoses: () => combat.needsCrewPoses(), isHatchBroken: () => siege.isHatchBroken(),
    getClosedDoorZs: () => combat.getClosedDoorZs(), setNetSenders: (s: typeof syncNet) => { syncNet = s; },
    onRemoteRhib: (shipId: string, x: number, z: number) => rhib.launchFrom(x, z, shipId),
    onRemoteSiege: (hp: number, phase: string) => siege.applyRemoteHatchHp(hp, phase as any),
    onRemoteDoor: (idx: number, sealed: boolean) => { if (combat.isRaidActive()) { const cur = combat.getClosedDoorZs().includes(idx === 0 ? -6.2 : idx === 1 ? 4.2 : 14.2); if (cur !== sealed) combat.toggleDoor(idx); } },
  };
}
