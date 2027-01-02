import type { RadioMood } from './radioFilter.ts';

export type VoiceSpeaker = 'Captain' | 'Driver' | 'Sonar' | 'Weapons' | 'Enemy';

export const VO_MANIFEST: Record<string, { file: string; mood: RadioMood }> = {
  cap_board_sub: { file: 'cap_board_sub.mp3', mood: 'calm' },
  drv_inside_clear: { file: 'drv_inside_clear.mp3', mood: 'calm' },
  snr_dive_ready: { file: 'snr_dive_ready.mp3', mood: 'calm' },
  cap_hatch_sealed: { file: 'cap_hatch_sealed.mp3', mood: 'calm' },
  snr_missile_coming: { file: 'snr_missile_coming.mp3', mood: 'urgent' },
  snr_boat_inbound: { file: 'snr_boat_inbound.mp3', mood: 'urgent' },
  snr_boat_search: { file: 'snr_boat_search.mp3', mood: 'hushed' },
  cap_top_door_siege: { file: 'cap_top_door_siege.mp3', mood: 'urgent' },
  cap_door_breached: { file: 'cap_door_breached.mp3', mood: 'breach' },
  cap_enemies_beaten: { file: 'cap_enemies_beaten.mp3', mood: 'calm' },
  med_crew_down: { file: 'med_crew_down.mp3', mood: 'urgent' },
  med_revived: { file: 'med_revived.mp3', mood: 'calm' },
  snr_hull_failing: { file: 'snr_hull_failing.mp3', mood: 'breach' },
  cap_drop_raft: { file: 'cap_drop_raft.mp3', mood: 'urgent' },
  enm_white_flag: { file: 'enm_white_flag.mp3', mood: 'calm' },
  wpn_grab_rifles: { file: 'wpn_grab_rifles.mp3', mood: 'urgent' },
  drv_pods_sealed: { file: 'drv_pods_sealed.mp3', mood: 'urgent' },
  cap_hatch_open: { file: 'cap_hatch_open.mp3', mood: 'urgent' },
  drv_going_up: { file: 'drv_going_up.mp3', mood: 'hushed' },
  cap_breaching: { file: 'cap_breaching.mp3', mood: 'breach' },
  wpn_enemy_wheel: { file: 'wpn_enemy_wheel.mp3', mood: 'breach' },
  drv_bridge_ours: { file: 'drv_bridge_ours.mp3', mood: 'calm' },
};

/** Strict 1:1 allowlist mapping subtitles ONLY to matching offline MP3s (unlisted status lines play squelch + subtitle only). */
const PHRASE_RULES: ReadonlyArray<readonly [string, string, RadioMood?]> = [
  // Cutscenes (exact 1:1 matches)
  ['all hands on deck', 'cap_board_sub'],
  ['board the sub', 'cap_board_sub'],
  ['inside and clear', 'drv_inside_clear'],
  ['dive stations ready', 'snr_dive_ready'],
  ['hatch sealed', 'cap_hatch_sealed'],
  ['white flag spotted', 'enm_white_flag'],
  ['drop the rescue raft', 'cap_drop_raft'],
  ['drop the raft', 'cap_drop_raft'],
  ['all pods sealed', 'drv_pods_sealed'],
  ['pods sealed', 'drv_pods_sealed'],
  ['hatch open', 'cap_hatch_open'],
  ['going up', 'drv_going_up'],
  ['breaching', 'cap_breaching'],
  ['enemy at the wheel', 'wpn_enemy_wheel'],
  ['target at the wheel', 'wpn_enemy_wheel'],
  ['bridge is ours', 'drv_bridge_ours'],
  // Combat threats (exact 1:1 authentic matches ONLY)
  ['missile incoming', 'snr_missile_coming', 'urgent'],
  ['missile coming', 'snr_missile_coming', 'urgent'],
  ['enemy boat searching', 'snr_boat_search', 'hushed'],
  ['searching the surface', 'snr_boat_search', 'hushed'],
  ['ship searching nearby', 'snr_boat_search', 'hushed'],
  ['enemy boat coming', 'snr_boat_inbound', 'urgent'],
  ['enemy boat spotted', 'snr_boat_inbound', 'urgent'],
  ['boat inbound', 'snr_boat_inbound', 'urgent'],
  ['hull failing', 'snr_hull_failing', 'breach'],
  ['hull critical', 'snr_hull_failing', 'breach'],
  ['enemies on top', 'cap_top_door_siege', 'urgent'],
  ['raiders on the hull', 'cap_top_door_siege', 'urgent'],
  ['top door broken', 'cap_door_breached', 'breach'],
  ["door's blown", 'cap_door_breached', 'breach'],
  ['grab your rifles', 'wpn_grab_rifles', 'urgent'],
  ['enemies beaten', 'cap_enemies_beaten', 'calm'],
  ['man down', 'med_crew_down', 'urgent'],
  ['back in the fight', 'med_revived', 'calm'],
  ['back on your feet', 'med_revived', 'calm'],
  ['back up and covering', 'med_revived', 'calm'],
];

export function toVoiceSpeaker(raw: string): VoiceSpeaker {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'driver' || s === 'helm' || s === 'helmsman') return 'Driver';
  if (s === 'sonar' || s === 'radar') return 'Sonar';
  if (s === 'weapons' || s === 'torpedo' || s === 'guns' || s === 'torpedo mate') return 'Weapons';
  if (s === 'enemy' || s === 'enemy ship') return 'Enemy';
  return 'Captain';
}

export function getVoicePriority(mood: RadioMood): number {
  if (mood === 'breach') return 3;
  if (mood === 'urgent') return 2;
  return 1;
}

export function resolveVoClip(text: string, explicitKey?: string, explicitMood?: RadioMood): { key?: string; mood: RadioMood } {
  if (explicitKey) {
    return { key: explicitKey, mood: explicitMood || VO_MANIFEST[explicitKey]?.mood || 'calm' };
  }
  const low = (text || '').toLowerCase();
  for (let i = 0; i < PHRASE_RULES.length; i++) {
    const [needle, key, ruleMood] = PHRASE_RULES[i];
    if (low.includes(needle)) {
      return { key, mood: explicitMood || ruleMood || VO_MANIFEST[key]?.mood || 'calm' };
    }
  }
  return { key: undefined, mood: explicitMood || 'calm' };
}
