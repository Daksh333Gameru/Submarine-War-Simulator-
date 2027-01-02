import { markCrewKia, isCrewKia, resetCrewKia } from './crewCasualties.ts';
export type SquadId = 'player' | 'helmsman' | 'sonar' | 'torpedo';
export type DifficultyKey = 'easy' | 'normal' | 'hard';

export interface MedicalMember {
  idx: number; id: SquadId; label: string; hp: number; maxHp: number;
  downed: boolean; bledOut: boolean; bleedoutSec: number; reviveProgress: number;
  reviverIdx: number; standGrace: number; x: number; y: number; z: number;
}
export const DIFF_MEDICAL: Record<DifficultyKey, { lockerM: number; lockerB: number; capM: number; capB: number }> = {
  easy: { lockerM: 3, lockerB: 6, capM: 1, capB: 2 },
  normal: { lockerM: 2, lockerB: 4, capM: 1, capB: 2 },
  hard: { lockerM: 1, lockerB: 3, capM: 1, capB: 1 },
};
export const BLEEDOUT_SEC = 30.0, BANDAGE_SEC = 2.0, BANDAGE_HEAL_HP = 35, REVIVE_SEC = 2.5, REVIVE_HP = 65, STAND_GRACE_SEC = 1.5, REVIVE_RANGE_M = 2.2;
const REVIVE_LINES: Record<SquadId, string> = {
  player: 'Back on your feet, Captain!',
  helmsman: 'Driver: Back in the fight, Captain!',
  sonar: 'Sonar: On my feet — thanks, Captain!',
  torpedo: 'Weapons: Back up and covering!',
};
export interface MedicalCallbacks {
  getAudioCtx?: () => AudioContext | null;
  getAudioOut?: () => AudioNode | null;
  onRadio?: (line: string) => void;
  onStockChange?: (lockerM: number, lockerB: number, maxM: number, maxB: number) => void;
  onMemberDowned?: (idx: number, id: SquadId) => void;
  onMemberRevived?: (idx: number, id: SquadId) => void;
  onMuffleChange?: (muffled: boolean) => void;
}
const normDiff = (d: string): DifficultyKey => (d === 'easy' || d === 'hard' ? d : 'normal');

/** Shared Squad Medical & Knocked State Machine for Stage 1 Sub Defense and Stage 3 Deck Hijack. */
export function createMedicalSystem(cb: MedicalCallbacks = {}) {
  const squad: MedicalMember[] = [
    { idx: 0, id: 'player', label: 'You', hp: 100, maxHp: 100, downed: false, bledOut: false, bleedoutSec: BLEEDOUT_SEC, reviveProgress: 0, reviverIdx: -1, standGrace: 0, x: 0, y: 0, z: 0 },
    { idx: 1, id: 'helmsman', label: 'Driver', hp: 100, maxHp: 100, downed: false, bledOut: false, bleedoutSec: BLEEDOUT_SEC, reviveProgress: 0, reviverIdx: -1, standGrace: 0, x: 1.25, y: 0, z: -3.95 },
    { idx: 2, id: 'sonar', label: 'Sonar', hp: 100, maxHp: 100, downed: false, bledOut: false, bleedoutSec: BLEEDOUT_SEC, reviveProgress: 0, reviverIdx: -1, standGrace: 0, x: -1.62, y: 0, z: -4.08 },
    { idx: 3, id: 'torpedo', label: 'Weapons', hp: 100, maxHp: 100, downed: false, bledOut: false, bleedoutSec: BLEEDOUT_SEC, reviveProgress: 0, reviverIdx: -1, standGrace: 0, x: -0.55, y: 0, z: -14.15 },
  ];
  const belt = { medkits: 0, bandages: 0, capM: 1, capB: 2, visitedBox: false };
  const locker = { medkits: 2, bandages: 4, maxM: 2, maxB: 4 };
  let diff: DifficultyKey = 'normal', inDeckStage = false, bandageTimer = 0, bandaging = false;
  let bandageClothTick = 0, healPulse = 0, playerReviveTarget = -1, heartbeatTimer = 0, lastMuffled = false, toastText = '', toastTimer = 0;

  function playNoise(hz: number, dur: number, vol: number, q = 2.0) {
    const ctx = cb.getAudioCtx?.(), out = cb.getAudioOut?.(); if (!ctx || !out) return;
    try {
      const len = Math.max(128, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q; g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(out); src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* ignore */ } }; src.start();
    } catch { /* ignore */ }
  }
  function playTone(f0: number, f1: number, dur: number, vol: number, delay = 0, type: OscillatorType = 'sine') {
    const ctx = cb.getAudioCtx?.(), out = cb.getAudioOut?.(); if (!ctx || !out) return;
    try {
      const t = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(out); osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ } }; osc.start(t); osc.stop(t + dur + 0.02);
    } catch { /* ignore */ }
  }
  const playLatchClick = () => { playTone(920, 420, 0.045, 0.16, 0, 'triangle'); playTone(1480, 680, 0.05, 0.12, 0.048, 'square'); };
  const playBandageWrap = () => playNoise(1650, 0.16, 0.14, 1.4);
  const playHealRelief = () => { playTone(440, 587, 0.16, 0.14, 0); playTone(587, 784, 0.24, 0.12, 0.09); };
  const playHeartbeat = (u: boolean) => { const v = u ? 0.24 : 0.16; playTone(68, 38, 0.11, v, 0); playTone(58, 34, 0.1, v * 0.72, 0.17); };
  const playReviveDone = () => { playTone(523, 659, 0.14, 0.15, 0, 'triangle'); playTone(659, 880, 0.22, 0.13, 0.1, 'triangle'); };
  const setToast = (msg: string, dur = 2.2) => { toastText = msg; toastTimer = dur; };
  const notifyStock = () => cb.onStockChange?.(locker.medkits, locker.bandages, locker.maxM, locker.maxB);
  const setMuffled = (on: boolean) => { if (on !== lastMuffled) { lastMuffled = on; cb.onMuffleChange?.(on); } };
  const getTotalMedkits = () => belt.medkits + locker.medkits;

  function resetMembers() {
    let maxP = 100;
    try { maxP = (window as any).__swsPlayerMaxHp || 100; } catch { /* noop */ }
    for (let i = 0; i < 4; i++) { const m = squad[i], cap = i === 0 ? maxP : 100; m.hp = cap; m.maxHp = cap; m.downed = false; m.bledOut = false; m.bleedoutSec = BLEEDOUT_SEC; m.reviveProgress = 0; m.reviverIdx = -1; m.standGrace = 0; }
    bandageTimer = 0; bandaging = false; healPulse = 0; playerReviveTarget = -1; heartbeatTimer = 0; setMuffled(false);
  }
  function resetMatch(nextDiff = 'normal') {
    resetCrewKia(); diff = normDiff(nextDiff); inDeckStage = false; const cfg = DIFF_MEDICAL[diff];
    locker.medkits = cfg.lockerM; locker.bandages = cfg.lockerB; locker.maxM = cfg.lockerM; locker.maxB = cfg.lockerB;
    belt.medkits = 0; belt.bandages = 0; belt.capM = cfg.capM; belt.capB = cfg.capB; belt.visitedBox = false;
    toastText = ''; toastTimer = 0; resetMembers(); notifyStock();
  }
  function prepareDeckCarryover() {
    inDeckStage = true;
    if (!belt.visitedBox) { belt.medkits = Math.max(1, belt.medkits); belt.bandages = Math.max(1, belt.bandages); }
    locker.medkits = 0; locker.bandages = 0;
    let maxP = 100; try { maxP = (window as any).__swsPlayerMaxHp || 100; } catch { /* noop */ }
    // Keep persistent KIA locked dead; stabilize only living crewmates without magically full-healing them
    for (let i = 0; i < 4; i++) {
      const m = squad[i];
      if (i >= 1 && (m.bledOut || isCrewKia(m.id))) { m.hp = 0; m.downed = true; m.bledOut = true; m.bleedoutSec = 0; m.reviveProgress = 0; m.reviverIdx = -1; continue; }
      const cap = i === 0 ? maxP : 100;
      m.maxHp = cap; m.hp = Math.min(cap, Math.max(i === 0 ? 50 : 35, m.hp));
      m.downed = false; m.bledOut = false; m.bleedoutSec = BLEEDOUT_SEC; m.reviveProgress = 0; m.reviverIdx = -1; m.standGrace = 0;
    }
    bandageTimer = 0; bandaging = false; healPulse = 0; playerReviveTarget = -1; heartbeatTimer = 0; setMuffled(false); notifyStock();
  }
  function restockFromBox(): { addedM: number; addedB: number; message: string } {
    belt.visitedBox = true;
    const needM = Math.max(0, belt.capM - belt.medkits), needB = Math.max(0, belt.capB - belt.bandages);
    if (needM === 0 && needB === 0) { setToast('Belt Full!', 1.8); playLatchClick(); return { addedM: 0, addedB: 0, message: 'Belt Full!' }; }
    if (locker.medkits <= 0 && locker.bandages <= 0) { setToast('First Aid Box Empty!', 2.0); playLatchClick(); return { addedM: 0, addedB: 0, message: 'First Aid Box Empty!' }; }
    const addM = Math.min(needM, locker.medkits), addB = Math.min(needB, locker.bandages);
    locker.medkits -= addM; locker.bandages -= addB; belt.medkits += addM; belt.bandages += addB; playLatchClick(); notifyStock();
    const parts: string[] = []; if (addM > 0) parts.push(`+${addM} Medkit`); if (addB > 0) parts.push(`+${addB} Bandage${addB > 1 ? 's' : ''}`);
    const message = parts.length ? `Picked up ${parts.join(', ')}` : 'No matching supplies left!';
    setToast(message, 2.2); return { addedM: addM, addedB: addB, message };
  }
  function startBandage(): boolean {
    const p = squad[0];
    if (bandaging || p.downed || p.bledOut || p.hp >= p.maxHp || belt.bandages < 1 || playerReviveTarget >= 0) return false;
    bandaging = true; bandageTimer = 0; bandageClothTick = 0.02; playBandageWrap(); return true;
  }
  function finishBandageNow(): void {
    const p = squad[0];
    bandaging = false; bandageTimer = 0;
    if (p.downed || p.bledOut || belt.bandages <= 0) return;
    belt.bandages = Math.max(0, belt.bandages - 1);
    const healed = Math.min(p.maxHp, p.hp + BANDAGE_HEAL_HP) - p.hp;
    p.hp = Math.min(p.maxHp, p.hp + BANDAGE_HEAL_HP);
    healPulse = 1.0; playHealRelief(); setToast(`+${Math.max(0, Math.round(healed))} HP`, 1.6);
  }
  function cancelBandage() {
    if (!bandaging) return;
    if (bandageTimer >= BANDAGE_SEC - 0.001) { finishBandageNow(); return; }
    bandaging = false; bandageTimer = 0;
  }
  function consumeReviveMedkit(preferLocker: boolean, targetIdx = 0): boolean {
    if (preferLocker) {
      if (locker.medkits > 0) { locker.medkits--; notifyStock(); return true; }
      if (targetIdx === 0 && belt.medkits > 0) { belt.medkits--; return true; }
      return false;
    }
    if (belt.medkits > 0) { belt.medkits--; return true; }
    if (locker.medkits > 0) { locker.medkits--; notifyStock(); return true; }
    return false;
  }
  function applyDamage(idx: number, dmg: number): boolean {
    const m = squad[idx]; if (!m || m.downed || m.bledOut || m.standGrace > 0 || dmg <= 0) return false;
    m.hp = Math.max(0, m.hp - dmg);
    if (m.hp <= 0) {
      m.downed = true; m.bleedoutSec = BLEEDOUT_SEC; m.reviveProgress = 0; m.reviverIdx = -1;
      if (idx === 0) { bandaging = false; bandageTimer = 0; playerReviveTarget = -1; heartbeatTimer = 0.05; setMuffled(true); }
      cb.onMemberDowned?.(idx, m.id); return true;
    }
    return false;
  }
  function completeRevive(targetIdx: number, preferLocker: boolean): boolean {
    const m = squad[targetIdx]; if (!m || !m.downed || m.bledOut || (targetIdx >= 1 && isCrewKia(m.id)) || !consumeReviveMedkit(preferLocker, targetIdx)) return false;
    m.downed = false; m.hp = REVIVE_HP; m.bleedoutSec = BLEEDOUT_SEC; m.reviveProgress = 0; m.reviverIdx = -1; m.standGrace = STAND_GRACE_SEC;
    if (targetIdx === 0) { setMuffled(false); healPulse = 0.75; }
    playReviveDone(); cb.onRadio?.(REVIVE_LINES[m.id]); cb.onMemberRevived?.(targetIdx, m.id); return true;
  }
  function cancelPlayerRevive() {
    if (playerReviveTarget < 0) return;
    const prev = squad[playerReviveTarget];
    if (prev && prev.reviverIdx === 0) { prev.reviverIdx = -1; prev.reviveProgress = 0; }
    playerReviveTarget = -1;
  }
  function setPlayerReviveHold(targetIdx: number) {
    if (targetIdx >= 1 && squad[targetIdx]?.downed && !squad[targetIdx].bledOut && !isCrewKia(squad[targetIdx].id) && !squad[0].downed && getTotalMedkits() > 0) {
      if (playerReviveTarget !== targetIdx) { cancelBandage(); playerReviveTarget = targetIdx; squad[targetIdx].reviverIdx = 0; }
    } else cancelPlayerRevive();
  }
  function update(dt: number) {
    if (healPulse > 0) healPulse = Math.max(0, healPulse - dt * 1.8);
    if (toastTimer > 0) { toastTimer = Math.max(0, toastTimer - dt); if (toastTimer === 0) toastText = ''; }
    for (let i = 0; i < 4; i++) {
      const m = squad[i]; if (m.standGrace > 0) m.standGrace = Math.max(0, m.standGrace - dt);
      if (m.downed && !m.bledOut) { m.bleedoutSec = Math.max(0, m.bleedoutSec - dt); if (m.bleedoutSec <= 0) { m.bledOut = true; m.reviverIdx = -1; m.reviveProgress = 0; if (i >= 1) markCrewKia(m.id); else setMuffled(true); } }
    }
    const p = squad[0];
    if (p.downed && !p.bledOut) { heartbeatTimer -= dt; if (heartbeatTimer <= 0) { playHeartbeat(p.bleedoutSec < 10); heartbeatTimer = p.bleedoutSec < 10 ? 0.68 : 1.08; } }
    if (bandaging && !p.downed && !p.bledOut) {
      bandageTimer += dt; bandageClothTick -= dt;
      if (bandageClothTick <= 0 && bandageTimer < BANDAGE_SEC - 0.35) { playBandageWrap(); bandageClothTick = 0.72; }
      if (bandageTimer >= BANDAGE_SEC) finishBandageNow();
    }
    if (playerReviveTarget >= 1) {
      const t = squad[playerReviveTarget];
      if (!t || !t.downed || t.bledOut || p.downed || getTotalMedkits() <= 0) cancelPlayerRevive();
      else { t.reviverIdx = 0; t.reviveProgress = Math.min(1, t.reviveProgress + dt / REVIVE_SEC); if (t.reviveProgress >= 1) { completeRevive(playerReviveTarget, false); playerReviveTarget = -1; } }
    }
  }
  function isTrueWipe(): boolean {
    let standingAllies = 0;
    for (let i = 1; i < 4; i++) if (!squad[i].downed && !squad[i].bledOut && !isCrewKia(squad[i].id) && squad[i].hp > 0) standingAllies++;
    const p = squad[0];
    if (!p.downed && !p.bledOut && p.hp > 0) return false;
    if (!p.bledOut && p.bleedoutSec > 0 && standingAllies >= 1) return false;
    return standingAllies === 0 || p.bledOut;
  }
  function syncToSubSquad(arr: Array<{ hp: number; maxHp: number; downed: boolean }>) {
    for (let i = 0; i < 4 && i < arr.length; i++) { arr[i].hp = squad[i].hp; arr[i].maxHp = squad[i].maxHp; arr[i].downed = squad[i].downed || squad[i].bledOut; }
  }
  function forceRemoteState(idx: number, downed: boolean, hp: number) {
    const m = squad[idx]; if (!m) return; m.downed = downed; m.hp = Math.max(0, Math.min(100, hp)); m.bledOut = false;
    if (!downed) { m.bleedoutSec = BLEEDOUT_SEC; m.reviveProgress = 0; m.reviverIdx = -1; } if (idx === 0) setMuffled(downed);
  }
  return {
    squad, belt, locker, resetMatch, prepareDeckCarryover, restockFromBox, startBandage, cancelBandage,
    applyDamage, completeRevive, consumeReviveMedkit, setPlayerReviveHold, cancelPlayerRevive, update, isTrueWipe, syncToSubSquad,
    forceRemoteState, syncStockFromNet: (m: number, b: number) => { locker.medkits = Math.max(0, m); locker.bandages = Math.max(0, b); notifyStock(); },
    setToast, playLatchClick, getTotalMedkits, isBandaging: () => bandaging,
    getBandage01: () => (bandaging ? Math.min(1, bandageTimer / BANDAGE_SEC) : 0),
    getHealPulse: () => healPulse, getToast: () => toastText, getPlayerReviveTarget: () => playerReviveTarget,
    isDeckStage: () => inDeckStage, getDifficulty: () => diff,
    hasAnyDamageOrDown: () => squad.some((m) => m.hp < 99.9 || m.downed || m.bledOut),
    resetAudioMuffle: () => setMuffled(false),
  };
}
export type MedicalSystem = ReturnType<typeof createMedicalSystem>;
