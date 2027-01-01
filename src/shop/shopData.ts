export type SubId = 'type_vii' | 'kilo_x' | 'arihant' | 'apex';
export type UpgradeId =
  | 'sub_armor' | 'torpedo_bay' | 'sonar_decoys'
  | 'escape_pods' | 'rifle_kit' | 'body_armor' | 'bridge_overclock';
export type CrewRoleKey = 'helmsman' | 'sonar' | 'torpedo';
export type DifficultyKey = 'easy' | 'normal' | 'hard';

export interface SubTheme {
  hull: number; deck: number; accent: number; keel: number;
  roughness: number; metalness: number;
}
export interface SubDef {
  id: SubId; name: string; cost: number; tag: string;
  perkSummary: string; swatchCss: string; theme: SubTheme;
  maxHpMult: number; turnMult: number; diveMult: number;
  detectRateMult: number; reloadMult: number; splashMult: number;
  sonarCdMult: number; coinMult: number;
}
export interface UpgradeDef {
  id: UpgradeId; name: string; desc: string;
  perLvLabel: string; masterName: string; masterDesc: string;
}

export const UPGRADE_COSTS: readonly number[] = [450, 1100, 2600, 5800, 12000];
export const CREW_TRAIN_COSTS: readonly number[] = [600, 1500, 3500, 7500, 15000];
export const MAX_LEVEL = 5;

export const DIFF_COIN_MULTS: Record<DifficultyKey, number> = {
  easy: 1.0,
  normal: 1.4,
  hard: 2.0,
};
export const PARTIAL_REWARDS = { hit: 25, kill: 40, bridge: 100 } as const;
export const SUPPLY_DROP_COINS = 600;
export const SUPPLY_DROP_CD_MS = 5 * 60 * 1000;

export const SUBMARINES: readonly SubDef[] = [
  {
    id: 'type_vii', name: 'Type-VII Diesel', cost: 0, tag: 'STARTER',
    perkSummary: 'Balanced baseline · Standard naval steel',
    swatchCss: 'linear-gradient(135deg,#38495a 0%,#26323e 55%,#5c2724 100%)',
    theme: { hull: 0x38495a, deck: 0x26323e, accent: 0x4f6478, keel: 0x5c2724, roughness: 0.50, metalness: 0.42 },
    maxHpMult: 1.0, turnMult: 1.0, diveMult: 1.0, detectRateMult: 1.0,
    reloadMult: 1.0, splashMult: 1.0, sonarCdMult: 1.0, coinMult: 1.0,
  },
  {
    id: 'kilo_x', name: 'Kilo-X Stealth', cost: 6500, tag: 'STEALTH',
    perkSummary: '+25% dive/turn speed · -30% enemy lock rate',
    swatchCss: 'linear-gradient(135deg,#181d24 0%,#27303b 52%,#0f141a 100%)',
    theme: { hull: 0x1b2128, deck: 0x14191f, accent: 0x374352, keel: 0x12161c, roughness: 0.68, metalness: 0.24 },
    maxHpMult: 1.05, turnMult: 1.25, diveMult: 1.25, detectRateMult: 0.70,
    reloadMult: 1.0, splashMult: 1.0, sonarCdMult: 0.92, coinMult: 1.0,
  },
  {
    id: 'arihant', name: 'Arihant Heavy Nuclear', cost: 16000, tag: 'HEAVY',
    perkSummary: '+45% Sub Health · Faster missiles · Bigger blast',
    swatchCss: 'linear-gradient(135deg,#3f4b56 0%,#2a333c 54%,#9a3228 100%)',
    theme: { hull: 0x45515e, deck: 0x2e3740, accent: 0x8f3a32, keel: 0x6e2420, roughness: 0.46, metalness: 0.46 },
    maxHpMult: 1.45, turnMult: 0.96, diveMult: 0.96, detectRateMult: 1.0,
    reloadMult: 0.85, splashMult: 1.25, sonarCdMult: 1.0, coinMult: 1.0,
  },
  {
    id: 'apex', name: 'Apex Hunter-Killer', cost: 35000, tag: 'APEX',
    perkSummary: 'High armor · Fast sonar/decoys · +20% Coins/match',
    swatchCss: 'linear-gradient(135deg,#66788a 0%,#3c4c5e 52%,#c4a259 100%)',
    theme: { hull: 0x5c6e80, deck: 0x313e4d, accent: 0xbca05e, keel: 0x2b3642, roughness: 0.34, metalness: 0.56 },
    maxHpMult: 1.35, turnMult: 1.15, diveMult: 1.15, detectRateMult: 0.82,
    reloadMult: 0.88, splashMult: 1.15, sonarCdMult: 0.72, coinMult: 1.20,
  },
];

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'sub_armor', name: 'Sub Armor', desc: 'Reinforces hull plating for deeper hits.',
    perLvLabel: '+15% max Sub Health / Lv',
    masterName: 'Emergency Patch', masterDesc: 'Auto-repairs 15% Sub Health once below 30%.',
  },
  {
    id: 'torpedo_bay', name: 'Torpedo & Missile Bay', desc: 'Faster tube reload and missile thrust.',
    perLvLabel: '+7% reload & missile speed / Lv',
    masterName: 'Quick Lock', masterDesc: 'Faster lock-on and heavier blast splash.',
  },
  {
    id: 'sonar_decoys', name: 'Sonar & Decoys', desc: 'Extends scan range & decoy recharge.',
    perLvLabel: '+10% scan & decoy speed / Lv',
    masterName: 'Double Decoy', masterDesc: 'Carry 2 decoy charges instead of 1.',
  },
  {
    id: 'escape_pods', name: 'Escape Pod Boosters', desc: 'Faster underwater swim & boost.',
    perLvLabel: '+8% swim speed & boost / Lv',
    masterName: 'Shock Shield', masterDesc: '-40% depth-charge damage.',
  },
  {
    id: 'rifle_kit', name: 'Rifle Kit', desc: 'Extra rounds and quicker Aim & Reload.',
    perLvLabel: '+4 mag rds & +6% Aim/Reload / Lv',
    masterName: 'Armor-Piercing', masterDesc: '+25% headshot damage bonus.',
  },
  {
    id: 'body_armor', name: 'Body Armor', desc: 'Raises soldier health in deck & sub fights.',
    perLvLabel: '+12 max combat health / Lv',
    masterName: 'Field Recovery', masterDesc: 'Slowly heals when crouched unhit for 3s.',
  },
  {
    id: 'bridge_overclock', name: 'Captured Ship Overclock', desc: 'Speeds up warship weapons & shield.',
    perLvLabel: '-7% weapon & shield cooldown / Lv',
    masterName: 'Extra Salvo', masterDesc: 'Fires +1 bonus missile per salvo.',
  },
];

export const SUB_MAP = new Map<string, SubDef>(SUBMARINES.map((s) => [s.id, s]));
export const UPG_MAP = new Map<string, UpgradeDef>(UPGRADES.map((u) => [u.id, u]));
export const getSubById = (id: string): SubDef => SUB_MAP.get(id) || SUBMARINES[0];
