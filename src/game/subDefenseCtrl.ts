import * as THREE from 'three';
import { createRaiderRhib } from './raiderRhib.ts';
import { createSubHatchSiege, ARMORY_RACK_POS, HATCH_POS } from './subHatchSiege.ts';
import { createSubInteriorCombat } from './subInteriorCombat.ts';
import { createSubDefenseHud, type SubDefenseHudData } from '../ui/subDefenseHud.ts';
import { addCoins, showCoinToast } from './economy.ts';
import { getMultiplayerState } from '../net/squadNet.ts';
import { isTypingTarget } from '../input/inputMode.ts';

export interface SubDefenseDeps {
  container: HTMLElement;
  worldScene: THREE.Scene;
  interior: any;
  audio: any;
  domElement: HTMLElement;
  onSyncCoins?: (balance: number) => void;
  onCrewLost?: () => void;
}

const _proj = new THREE.Vector3();

/**
 * Clean single orchestrator for Part 3 (Reverse Boarding RHIB -> Top Hatch Siege
 * -> Inside-Submarine 5-Room FPS Defense -> [E] PATCH HATCH recovery).
 * Keeps main.js concise and strictly under 250 lines.
 */
export function createSubDefenseCtrl(deps: SubDefenseDeps) {
  const { container, worldScene, interior, audio, domElement } = deps;
  let alertText = '', alertTimer = 0, repelledTimer = 0, holdInteract = false, keyEHeld = false;
  let touchMoveX = 0, touchMoveY = 0;
  let difficulty = 'normal';
  let onCrewLostFired = false;
  let syncNet: {
    sendRhib?: (shipId: string, x: number, z: number) => void;
    sendSiege?: (hp: number, phase: string) => void;
    sendDoor?: (idx: number, sealed: boolean) => void;
    sendPatch?: () => void;
  } = {};
  const showAlert = (txt: string, dur = 4.6) => { alertText = txt; alertTimer = dur; };

  const combat = createSubInteriorCombat(
    interior.scene, interior.camera, domElement,
    (k, a) => audio.playAbandon(k, a),
    (amt) => interior.addShake(amt),
  );

  const siege = createSubHatchSiege({
    getAudioCtx: () => audio.getRawContext?.() ?? null,
    getAudioOut: () => audio.getMasterBus?.() ?? null,
    onAlert: (txt) => showAlert(txt, 5.2),
    onCameraShake: (amt) => interior.addShake(amt),
    onHatchBreach: (ballastBlown) => {
      const mpSt = getMultiplayerState();
      combat.startRaid(difficulty, mpSt.active);
      interior.setAutoRedAlert(true);
      if (ballastBlown) ballastBlowRequest = true;
      syncNet.sendSiege?.(0, 'INTERIOR_RAID');
    },
    onRifleEquipped: (fromBackup) => {
      interior.escapeBay?.setRackRifleVisible(0, false);
      combat.equipCarbine();
      showAlert(fromBackup ? 'Backup rifle equipped!' : 'Carbine equipped! Hold the hatches!', 3.2);
    },
    onHatchPatched: () => {
      rhib.releaseClamp();
      rhib.allowAnotherRaid();
      combat.stowCarbine();
      combat.setHatchBrokenVisual(false);
      interior.escapeBay?.setRackRifleVisible(0, true);
      showAlert('Top hatch sealed to 60%! Safe to dive.', 3.8);
      syncNet.sendPatch?.();
    },
  });

  const rhib = createRaiderRhib(worldScene, {
    canLaunch: () => !siege.isActive(),
    onLaunch: (shipId, x, z) => {
      showAlert('Enemy boarding boat inbound — dive deep to shake them!', 6.0);
      audio.playAlertCue('ping');
      syncNet.sendRhib?.(shipId, x, z);
    },
    onEvaded: () => showAlert('Boarding boat lost contact — evaded!', 4.0),
    onClamp: () => {
      siege.startSiege();
      syncNet.sendSiege?.(100, 'HATCH_SIEGE');
    },
  });

  let ballastBlowRequest = false;
  let lastActionPos = { x: 0, z: 0 };

  const triggerContextAction = () => {
    const px = lastActionPos.x, pz = lastActionPos.z;
    if (siege.isNearArmoryRack(px, pz)) { siege.grabRifle(false); return; }
    const nd = combat.getNearbyDoor(px, pz);
    if (siege.isActive() && nd >= 0) {
      const sealed = combat.toggleDoor(nd);
      syncNet.sendDoor?.(nd, sealed);
    }
  };

  const hudData: SubDefenseHudData = {
    visible: false, rhibInbound: false, rhibDistM: 0, rhibBearingDeg: 0,
    siegePhase: 'IDLE', hatchHp: 100, c4Armed: false, equipped: false, inPeriscope: false,
    ammo: 24, magSize: 24, reloading: false, crouched: false, adsActive: false, adsWeight: 0,
    hitFlash: 0, hitHeadshot: false, hurtFlash: 0, raidersAlive: 0, raidersTotal: 0,
    promptText: '', promptProgress01: 0, wpX: 0.5, wpY: 0.4, wpLabel: 'ARMORY', wpVisible: false,
    alertText: '', alertTimer: 0, repelledBannerTimer: 0,
  };

  const hud = createSubDefenseHud(container, {
    onMove: (x, y) => { touchMoveX = x; touchMoveY = y; },
    onLookDelta: (dx, dy) => combat.applyLookDelta(dx, dy, true, (dY, dP) => interior.applyLookDelta?.(dY, dP)),
    onFire: (on) => combat.setTouchFire(on),
    onScopeToggle: () => combat.toggleAds(),
    onCrouchToggle: () => combat.toggleCrouch(),
    onReload: () => combat.triggerReload(),
    onActionTap: triggerContextAction,
    onActionHold: (on) => { holdInteract = on; },
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    if (e.code === 'KeyE') {
      keyEHeld = true;
      if (!e.repeat && (siege.isActive() || rhib.getPhase() === 'APPROACHING')) triggerContextAction();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'KeyE') keyEHeld = false; };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function update(dt: number, elapsed: number, opts: {
    playing: boolean; inPeriscope: boolean; subState: any; inputState: any;
    subDestroyed: boolean; subAbandoned: boolean; capMode: boolean; diff: string;
  }): { equipped: boolean; hatchBroken: boolean; crewLost: boolean; touchMoveX: number; touchMoveY: number } {
    difficulty = opts.diff;
    const allow = opts.playing && !opts.subDestroyed && !opts.subAbandoned && !opts.capMode;
    if (!allow) { hud.update({ ...hudData, visible: false }); return { equipped: false, hatchBroken: false, crewLost: false, touchMoveX: 0, touchMoveY: 0 }; }

    if (alertTimer > 0) alertTimer = Math.max(0, alertTimer - dt);
    if (repelledTimer > 0) repelledTimer = Math.max(0, repelledTimer - dt);
    const mpSt = getMultiplayerState();
    const isHost = !mpSt.active || mpSt.isHost;

    const rStat = rhib.update(dt, elapsed, opts.subState, !opts.subDestroyed && !opts.subAbandoned);
    const pPos = interior.getPlayerPos();
    lastActionPos = pPos;
    const sStat = siege.update(dt, opts.subState.depth || 0, holdInteract || keyEHeld, pPos.x, pPos.z, isHost);

    // Emergency ballast blow on mid-dive breach + depth clamp while hatch broken
    if (ballastBlowRequest) { ballastBlowRequest = false; opts.inputState.depthTarget = 0; opts.subState.depthTarget = 0; opts.subState.position.y = Math.min(-0.8, opts.subState.position.y + 4.5); }
    if (sStat.hatchBroken && opts.inputState.depthTarget > 2.0) opts.inputState.depthTarget = 2.0;

    if (sStat.phase === 'PATCH_REQUIRED' && (holdInteract || keyEHeld) && siege.isNearPatchHatch(pPos.x, pPos.z) && Math.random() < dt * 8) {
      combat.spawnPatchSparks();
    }

    const moving = Math.hypot(opts.inputState.walkX || 0, opts.inputState.walkZ || 0) > 0.12;
    const cRes = combat.update(dt, elapsed, pPos.x, pPos.z, moving, opts.inPeriscope);

    // Apply subtle crouch & recoil offset onto interior camera safely
    if (combat.isEquipped() && !opts.inPeriscope) {
      const eo = combat.getEyeOffset(), ro = combat.getRecoilOffsets();
      interior.camera.position.y += eo;
      interior.camera.rotation.x += ro.pitch;
      interior.camera.rotation.y += ro.yaw;
    }

    if (cRes.cleared) {
      siege.onBoardersCleared();
      repelledTimer = 3.8;
      const bal = addCoins(350);
      showCoinToast(container, 350);
      deps.onSyncCoins?.(bal);
    }
    if (cRes.crewLost && !onCrewLostFired) { onCrewLostFired = true; deps.onCrewLost?.(); }

    // Contextual action prompt & world waypoint projection
    let promptText = '', promptProgress01 = 0, wpVisible = false, wpLabel = '';
    let wx = 0, wy = 1.4, wz = 0;
    if (siege.isNearArmoryRack(pPos.x, pPos.z)) {
      promptText = '[E] GRAB RIFLE';
    } else if (siege.isNearPatchHatch(pPos.x, pPos.z)) {
      promptText = '[E] PATCH HATCH (HOLD)'; promptProgress01 = sStat.patchProgress01;
    } else if (siege.isNearBackupGrab(pPos.x, pPos.z)) {
      promptText = '[E] BACKUP RIFLE (HOLD)'; promptProgress01 = sStat.backupGrab01;
    } else if (siege.isActive() && cRes.hud.nearDoorIdx >= 0) {
      promptText = cRes.hud.nearDoorSealed ? '[E] OPEN DOOR' : '[E] SEAL DOOR';
    }
    if (sStat.phase !== 'IDLE' && !sStat.hasRifle && !siege.isNearArmoryRack(pPos.x, pPos.z)) {
      wpVisible = true; wx = ARMORY_RACK_POS.x; wy = ARMORY_RACK_POS.y; wz = ARMORY_RACK_POS.z;
      wpLabel = `ARMORY · ${Math.round(Math.hypot(pPos.x - wx, pPos.z - wz))}m`;
    } else if (sStat.phase === 'PATCH_REQUIRED' && !siege.isNearPatchHatch(pPos.x, pPos.z)) {
      wpVisible = true; wx = HATCH_POS.x; wy = 2.4; wz = HATCH_POS.z;
      wpLabel = `HATCH · ${Math.round(Math.hypot(pPos.x - wx, pPos.z - wz))}m`;
    }
    if (wpVisible) {
      _proj.set(wx, wy, wz).project(interior.camera);
      const inFront = _proj.z < 1;
      hudData.wpX = THREE.MathUtils.clamp((inFront ? _proj.x : -_proj.x) * 0.5 + 0.5, 0.08, 0.92);
      hudData.wpY = THREE.MathUtils.clamp((inFront ? -_proj.y : 0.8) * 0.5 + 0.5, 0.14, 0.82);
    }

    hudData.visible = rStat.phase === 'APPROACHING' || sStat.phase !== 'IDLE' || alertTimer > 0 || repelledTimer > 0;
    hudData.rhibInbound = rStat.phase === 'APPROACHING';
    hudData.rhibDistM = rStat.distM; hudData.rhibBearingDeg = rStat.bearingDeg;
    hudData.siegePhase = sStat.phase; hudData.hatchHp = sStat.hatchHp; hudData.c4Armed = sStat.c4Armed;
    hudData.equipped = combat.isEquipped(); hudData.inPeriscope = opts.inPeriscope;
    hudData.ammo = cRes.hud.ammo; hudData.magSize = cRes.hud.magSize; hudData.reloading = cRes.hud.reloading;
    hudData.crouched = cRes.hud.crouched; hudData.adsActive = cRes.hud.adsActive; hudData.adsWeight = cRes.hud.adsWeight;
    hudData.hitFlash = cRes.hud.hitFlash; hudData.hitHeadshot = cRes.hud.hitHeadshot; hudData.hurtFlash = cRes.hud.hurtFlash;
    hudData.raidersAlive = cRes.hud.raidersAlive; hudData.raidersTotal = cRes.hud.raidersTotal;
    hudData.promptText = promptText; hudData.promptProgress01 = promptProgress01;
    hudData.wpVisible = wpVisible; hudData.wpLabel = wpLabel;
    hudData.alertText = alertText; hudData.alertTimer = alertTimer; hudData.repelledBannerTimer = repelledTimer;
    hud.update(hudData);

    return { equipped: combat.isEquipped(), hatchBroken: sStat.hatchBroken, crewLost: cRes.crewLost, touchMoveX, touchMoveY };
  }

  function abortForHullCritical() { reset(); }
  function reset() {
    alertText = ''; alertTimer = 0; repelledTimer = 0; holdInteract = false; keyEHeld = false;
    touchMoveX = 0; touchMoveY = 0; ballastBlowRequest = false; onCrewLostFired = false;
    rhib.reset(); siege.reset(); combat.reset(); hud.reset(); interior.escapeBay?.setRackRifleVisible(0, true);
  }
  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    rhib.dispose(); combat.dispose(); hud.dispose();
  }
  return {
    update, abortForHullCritical, reset, dispose,
    isFpsEquipped: () => combat.isEquipped(),
    isRaidActive: () => siege.isActive(),
    getClosedDoorZs: () => combat.getClosedDoorZs(),
    setNetSenders: (s: typeof syncNet) => { syncNet = s; },
    onRemoteRhib: (shipId: string, x: number, z: number) => rhib.launchFrom(x, z, shipId),
    onRemoteSiege: (hp: number, phase: string) => siege.applyRemoteHatchHp(hp, phase as any),
    onRemoteDoor: (idx: number, sealed: boolean) => { if (combat.isRaidActive()) { const cur = combat.getClosedDoorZs().includes(idx === 0 ? -6.2 : idx === 1 ? 4.2 : 14.2); if (cur !== sealed) combat.toggleDoor(idx); } },
  };
}
