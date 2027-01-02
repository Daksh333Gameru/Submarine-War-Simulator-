import { bearingToDeg } from './helmEvade.js';
import { isCrewKia } from './crewCasualties.ts';

/**
 * Handles Sonar Operator contact/state callouts and Torpedo Room tube-reload alerts.
 * Mutes automated role callouts when the corresponding crewmate is KIA.
 */
export function createCrewCallouts(emit) {
  let lastAlert = 'clear', lastAlertAt = -99, contactCooldown = 0;
  let lastTubeReady = [true, true, true, true];
  const reportedContacts = new Set();

  function reset() {
    lastAlert = 'clear'; lastAlertAt = -99; contactCooldown = 2.0;
    lastTubeReady = [true, true, true, true];
    reportedContacts.clear();
  }

  function update(dt, elapsed, cfg, ships, alertLevel, subState, weaponStatus) {
    if (contactCooldown > 0) contactCooldown -= dt;
    if (weaponStatus && weaponStatus.tubeTimers) {
      for (let i = 0; i < 4; i++) {
        const readyNow = weaponStatus.tubeTimers[i] <= 0;
        if (readyNow && !lastTubeReady[i] && !isCrewKia('torpedo')) emit('Torpedo', `Tube ${i + 1} loaded.`, 'torp');
        lastTubeReady[i] = readyNow;
      }
    }
    if (isCrewKia('sonar')) { lastAlert = alertLevel; return; }
    if (alertLevel !== lastAlert) {
      const prev = lastAlert; lastAlert = alertLevel;
      if (alertLevel === 'hunted' && elapsed - lastAlertAt > 4.0) {
        lastAlertAt = elapsed; emit('Sonar', 'They found us — brace for impact!', 'danger'); return;
      }
      if (alertLevel === 'search' && prev === 'clear' && elapsed - lastAlertAt > 4.0) {
        lastAlertAt = elapsed;
        emit('Sonar', cfg.clutter ? 'Heavy noise... ship searching nearby.' : 'Ship searching nearby. Stay quiet.', 'warn'); return;
      }
    }
    if (contactCooldown <= 0 && ships && subState) {
      for (let i = 0; i < ships.length; i++) {
        const s = ships[i];
        if (!s.active || !s.alive || reportedContacts.has(s.id)) continue;
        const dist = Math.hypot(s.x - subState.position.x, s.z - subState.position.z);
        if (dist <= cfg.sonarRange) {
          reportedContacts.add(s.id); contactCooldown = 6.5;
          const brg = String(Math.round(bearingToDeg(subState.position.x, subState.position.z, s.x, s.z))).padStart(3, '0');
          const rng = cfg.clutter ? Math.round(dist / 25) * 25 : Math.round(dist);
          emit('Sonar', cfg.clutter ? `Faint ping — bearing ${brg}, ~${rng}m.` : `Ship spotted — bearing ${brg}, ${rng}m.`, 'info');
          break;
        }
      }
    }
  }

  return { reset, update };
}
