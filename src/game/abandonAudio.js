import { createGunSfx } from '../audio/gunSfx.ts';
import { createNavalSfx } from '../audio/navalSfx.ts';

/**
 * Clean dispatcher routing Abandon Ship, SDV Escape, Deck Hijack combat,
 * Boarding Climb, Capture, and Surrender cues through pre-baked AudioBuffer
 * engines (zero cartoon oscillators, zero per-shot allocations).
 */
export function createAbandonAudio(getCtx, getMaster) {
  const gun = createGunSfx(getCtx, getMaster);
  const naval = createNavalSfx(getCtx, getMaster);

  return {
    naval,
    warm() { gun.warm(); naval.warm(); },
    stopAlarm() { naval.stopAlarm(); },
    play(kind, arg) {
      if (kind === 'klaxon') naval.playKlaxon();
      else if (kind === 'stopAlarm') naval.stopAlarm();
      else if (kind === 'hatch') naval.playHatch();
      else if (kind === 'spray') naval.playSpray();
      else if (kind === 'escapeBay') naval.playEscapeBay();
      else if (kind === 'wreckBlast') naval.playWreckBlast();
      else if (kind === 'sdvPulse') naval.playSdvPulse(Boolean(arg));
      else if (kind === 'softBubble') naval.playSoftBubble(Boolean(arg));
      else if (kind === 'smg') gun.playPlayerGunshot();
      else if (kind === 'enemySmg') gun.playEnemyGunshot(typeof arg === 'number' ? arg : 12);
      else if (kind === 'whiz') gun.playBulletWhiz();
      else if (kind === 'hitmarker') gun.playHitmarker(Boolean(arg));
      else if (kind === 'armorTick') gun.playHitmarker(false);
      else if (kind === 'steelHit') gun.playSteelHit();
      else if (kind === 'waterPlop') gun.playWaterPlop();
      else if (kind === 'reload') gun.playReloadStage(arg || 0);
      else if (kind === 'boltRack') gun.playReloadStage(2);
      else if (kind === 'ladderClang') naval.playLadderClang();
      else if (kind === 'bootStep') naval.playBootStep();
      else if (kind === 'capture') naval.playCapture();
      else if (kind === 'surrender') naval.playSurrender();
    },
  };
}
