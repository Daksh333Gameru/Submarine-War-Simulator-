import type { SoldierRig } from './soldierModel.ts';

/**
 * Lightweight zero-allocation tactical animation driver for SoldierRig.
 * Drives breathing idle, counter-swinging walk, crouch behind cover with peek lean,
 * firing recoil kickback, hit flinch, and smooth PG-13 kneel-down defeat pose.
 */

export interface SoldierAnimState {
  crouchBlend: number;   // 0 = standing, 1 = crouched behind cover
  moveSpeed: number;     // 0 = stationary, ~3.2 = tactical jog
  peekLean: number;      // -1..1 subtle torso lean when peeking
  recoil: number;        // 0..1 weapon kickback impulse
  flinch: number;        // 0..1 quick upper-torso hit flinch
  defeatT: number;       // 0 = alive, 0..1 = smooth kneel/collapse progression
  phase: number;         // per-soldier offset so squads never animate identically
  brace?: number;        // 0..1 brace-for-impact hunch
  reviving?: number;     // 0..1 teammate kneel-revive pose
}

export function updateSoldierAnim(
  rig: SoldierRig,
  s: SoldierAnimState,
  _dt: number,
  time: number
): void {
  const breathe = Math.sin(time * 2.1 + s.phase);
  const micro = Math.cos(time * 1.4 + s.phase * 1.3);
  const rev = s.reviving ? Math.max(0, Math.min(1, s.reviving)) : 0;
  const br = s.brace ? Math.max(0, Math.min(1, s.brace)) : 0;

  if (rev > 0.05) {
    rig.hips.position.y = 0.88 - rev * 0.42;
    rig.torso.rotation.set(0.38 * rev, 0, Math.sin(time * 3.2) * 0.04);
    rig.head.rotation.set(0.28 * rev, 0, 0);
    rig.leftThigh.rotation.x = -1.1 * rev; rig.leftShin.rotation.x = 1.45 * rev;
    rig.rightThigh.rotation.x = -0.35 * rev; rig.rightShin.rotation.x = 1.15 * rev;
    rig.leftArm.rotation.set(-1.12 * rev, 0.2, -0.1); rig.rightArm.rotation.set(-1.05 * rev, -0.2, 0.1);
    return;
  }

  // Smooth PG-13 kneel-down / collapse when defeated (zero gore)
  if (s.defeatT > 0) {
    const t = Math.min(1, s.defeatT);
    const ease = t * t * (3 - 2 * t);
    rig.hips.position.y = 0.88 - ease * 0.62;
    rig.torso.rotation.set(0.32 + ease * 0.78, 0, ease * 0.14);
    rig.head.rotation.set(0.28 + ease * 0.35, 0, -ease * 0.18);
    rig.leftThigh.rotation.x = -ease * 1.18;
    rig.leftShin.rotation.x = ease * 1.48;
    rig.rightThigh.rotation.x = -ease * 0.85;
    rig.rightShin.rotation.x = ease * 1.35;
    rig.leftArm.rotation.set(-0.25 * (1 - ease), 0.12, -0.22);
    rig.leftForearm.rotation.set(-0.45, 0, 0);
    rig.rightArm.rotation.set(-0.35 * (1 - ease), -0.1, 0.22);
    rig.rightForearm.rotation.set(-0.55, 0, 0);
    rig.weaponGroup.position.set(0.14, 0.22 - ease * 0.08, 0.22);
    return;
  }

  const c = Math.max(0, Math.min(1, s.crouchBlend));
  const moveFactor = Math.max(0, Math.min(1, s.moveSpeed / 3.0));
  const walkCycle = Math.sin(time * 9.8 + s.phase);
  const stride = walkCycle * 0.56 * moveFactor;
  const bob = Math.abs(Math.sin(time * 9.8 + s.phase)) * 0.036 * moveFactor;

  // Pelvis / Hips height & bob
  rig.hips.position.y = 0.88 - c * 0.34 + bob + breathe * 0.008 * (1 - moveFactor);

  // Legs: counter-swing while moving + bent knees in crouch
  const crouchThigh = -0.82 * c;
  const crouchShin = 1.24 * c;
  rig.leftThigh.rotation.x = crouchThigh + stride - 0.10 * (1 - c);
  rig.leftShin.rotation.x = crouchShin + Math.max(0, -walkCycle) * 0.65 * moveFactor + 0.16 * (1 - c);
  rig.rightThigh.rotation.x = crouchThigh - stride + 0.08 * (1 - c);
  rig.rightShin.rotation.x = crouchShin + Math.max(0, walkCycle) * 0.65 * moveFactor + 0.14 * (1 - c);

  // Upper torso: breathing sway, crouch forward lean, peek lean, firing recoil & hit flinch
  const flinchPitch = -s.flinch * 0.26;
  const recoilPitch = -s.recoil * 0.14;
  rig.torso.rotation.set(
    0.10 + c * 0.26 + br * 0.28 + flinchPitch + recoilPitch + breathe * 0.018,
    -0.08 + micro * 0.025,
    s.peekLean * 0.14 + s.flinch * 0.08
  );

  rig.head.rotation.set(
    -0.08 - c * 0.18 + br * 0.18 + s.flinch * 0.18,
    0.08 - micro * 0.03,
    -s.peekLean * 0.06
  );

  // Two-handed carbine hold: right hand on grip, left hand supporting handguard
  rig.rightArm.rotation.set(-0.78 - c * 0.10 + recoilPitch, -0.22, 0.18);
  rig.rightForearm.rotation.set(-1.12, 0, -0.14);
  rig.leftArm.rotation.set(-0.92 - c * 0.08 + recoilPitch * 0.8, 0.44, -0.24);
  rig.leftForearm.rotation.set(-0.96, 0, 0.22);

  // Crisp brief weapon kickback recoil
  rig.weaponGroup.position.set(0.14, 0.27 + breathe * 0.005, 0.27 - s.recoil * 0.065);
  rig.weaponGroup.rotation.set(-s.recoil * 0.11, 0.02, 0);
}
