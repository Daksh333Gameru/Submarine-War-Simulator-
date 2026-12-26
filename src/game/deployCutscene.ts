import * as THREE from 'three';

export interface DeployCutsceneState {
  active: boolean;
  beat: 1 | 2;
  progress: number;
  elapsed: number;
}

export interface DeployCutsceneCallbacks {
  onComplete: () => void;
  onBeatChange?: (beat: 1 | 2) => void;
}

const BEAT_1_END = 1.6;
const TOTAL_DUR = 3.8;

/**
 * Tight, skippable ~3.8s launch cutscene triggered by `GRAB GEAR & EXIT`:
 * - Beat 1 (0..1.6s): Low-angle alarm-lit interior push toward the wet escape hatch.
 * - Beat 2 (1.6..3.8s): Exterior underwater escape bay launch shot blending into SDV drive.
 */
export function createDeployCutscene(cb: DeployCutsceneCallbacks) {
  let active = false;
  let elapsed = 0;
  let beat: 1 | 2 = 1;
  const _pos = new THREE.Vector3();
  const _look = new THREE.Vector3();

  function start(): void {
    active = true;
    elapsed = 0;
    beat = 1;
    cb.onBeatChange?.(1);
  }

  function skip(): void {
    if (!active) return;
    active = false;
    cb.onComplete();
  }

  function update(dt: number, camera: THREE.PerspectiveCamera, subPos: THREE.Vector3, subHeading: number): DeployCutsceneState {
    if (!active) return { active: false, beat: 1, progress: 1, elapsed };
    elapsed += Math.min(0.05, Math.max(0.001, dt));

    if (elapsed >= TOTAL_DUR) {
      active = false;
      cb.onComplete();
      return { active: false, beat: 2, progress: 1, elapsed };
    }

    const nextBeat: 1 | 2 = elapsed < BEAT_1_END ? 1 : 2;
    if (nextBeat !== beat) {
      beat = nextBeat;
      cb.onBeatChange?.(beat);
    }

    const fwdX = -Math.sin(subHeading);
    const fwdZ = -Math.cos(subHeading);
    const rightX = Math.cos(subHeading);
    const rightZ = -Math.sin(subHeading);

    if (beat === 1) {
      const t = elapsed / BEAT_1_END;
      _pos.set(subPos.x - fwdX * (8 - t * 3) + rightX * 1.6, subPos.y + 1.1, subPos.z - fwdZ * (8 - t * 3) + rightZ * 1.6);
      _look.set(subPos.x - fwdX * 12, subPos.y + 0.6, subPos.z - fwdZ * 12);
    } else {
      const t = (elapsed - BEAT_1_END) / (TOTAL_DUR - BEAT_1_END);
      _pos.set(subPos.x + rightX * (11 - t * 4) - fwdX * 9, subPos.y - 1.5 - t * 2.5, subPos.z + rightZ * (11 - t * 4) - fwdZ * 9);
      _look.set(subPos.x - fwdX * (6 + t * 8), subPos.y - 2.0, subPos.z - fwdZ * (6 + t * 8));
    }

    camera.position.lerp(_pos, Math.min(1, dt * 6));
    camera.lookAt(_look);

    return { active: true, beat, progress: elapsed / TOTAL_DUR, elapsed };
  }

  return {
    start,
    skip,
    update,
    isActive: () => active,
    reset: () => { active = false; elapsed = 0; beat = 1; },
    dispose: () => { active = false; },
  };
}
