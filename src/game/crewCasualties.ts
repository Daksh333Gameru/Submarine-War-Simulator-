export type CrewRoleKey = 'helmsman' | 'sonar' | 'torpedo';

const kiaRoles = new Set<CrewRoleKey>();

/** Normalizes squad IDs, UI role labels, or radio speaker names to a canonical CrewRoleKey. */
export function normalizeCrewRole(raw: string | number | null | undefined): CrewRoleKey | null {
  if (typeof raw === 'number') {
    if (raw === 1) return 'helmsman';
    if (raw === 2) return 'sonar';
    if (raw === 3) return 'torpedo';
    return null;
  }
  const s = (raw || '').trim().toLowerCase();
  if (s === 'helmsman' || s === 'helm' || s === 'driver') return 'helmsman';
  if (s === 'sonar' || s === 'radar') return 'sonar';
  if (s === 'torpedo' || s === 'weapons' || s === 'guns' || s === 'torpedo mate') return 'torpedo';
  return null;
}

/** Permanently marks a crewmate KIA for the remainder of the current match (reset on Play Again). */
export function markCrewKia(roleOrSpeaker: string | number): void {
  const key = normalizeCrewRole(roleOrSpeaker);
  if (key) kiaRoles.add(key);
}

export function isCrewKia(roleOrSpeaker: string | number | null | undefined): boolean {
  const key = normalizeCrewRole(roleOrSpeaker);
  return key ? kiaRoles.has(key) : false;
}

export function isCrewIndexKia(squadIdx: number): boolean {
  return isCrewKia(squadIdx);
}

export function isSpeakerKia(speaker: string): boolean {
  return isCrewKia(speaker);
}

export function getAliveCrewRoles(): CrewRoleKey[] {
  const out: CrewRoleKey[] = [];
  if (!kiaRoles.has('helmsman')) out.push('helmsman');
  if (!kiaRoles.has('sonar')) out.push('sonar');
  if (!kiaRoles.has('torpedo')) out.push('torpedo');
  return out;
}

export function getAliveCrewCount(): number {
  return 3 - kiaRoles.size;
}

export function resetCrewKia(): void {
  kiaRoles.clear();
}
