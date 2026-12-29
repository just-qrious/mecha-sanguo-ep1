/**
 * M2 Game Domain Types, Union Types, and Frozen Constants.
 *
 * Pure declarations & immutable constants only — no behavioral functions.
 */

import type { AABB, Facing, FactionId, PhysicsBody } from '../engine/types';

// ---------------------------------------------------------------------------
// 3-Faction Rosters (Leaders & Companions)
// ---------------------------------------------------------------------------

export const LEADER_IDS = Object.freeze(['caocao', 'liubei', 'sunjian'] as const);
export type LeaderId = (typeof LEADER_IDS)[number];

export const COMPANION_IDS = Object.freeze([
  'xiahoudun',
  'xiahouyuan',
  'guanyu',
  'zhangfei',
  'chengpu',
  'huanggai',
] as const);
export type CompanionId = (typeof COMPANION_IDS)[number];

export const COMPANION_ATTACK_KINDS = Object.freeze([
  'arrow_eyeball',
  'beam_arrow',
  'crescent_beam',
  'flame_spear',
  'electric_spear',
  'steel_whip_wave',
] as const);
export type CompanionAttackKind = (typeof COMPANION_ATTACK_KINDS)[number];

export const COMPANION_SIGNATURE_ATTACK: Readonly<Record<CompanionId, CompanionAttackKind>> =
  Object.freeze({
    xiahoudun: 'arrow_eyeball',
    xiahouyuan: 'beam_arrow',
    guanyu: 'crescent_beam',
    zhangfei: 'flame_spear',
    chengpu: 'electric_spear',
    huanggai: 'steel_whip_wave',
  } as const);

export interface FactionRoster {
  readonly faction: FactionId;
  readonly leader: LeaderId;
  readonly companions: readonly [CompanionId, CompanionId];
}

export const FACTION_ROSTERS: Readonly<Record<FactionId, FactionRoster>> = Object.freeze({
  wei: Object.freeze({
    faction: 'wei',
    leader: 'caocao',
    companions: Object.freeze(['xiahoudun', 'xiahouyuan'] as const),
  }),
  shu: Object.freeze({
    faction: 'shu',
    leader: 'liubei',
    companions: Object.freeze(['guanyu', 'zhangfei'] as const),
  }),
  wu: Object.freeze({
    faction: 'wu',
    leader: 'sunjian',
    companions: Object.freeze(['chengpu', 'huanggai'] as const),
  }),
} as const);

// ---------------------------------------------------------------------------
// Player / Hero State & Combat Constants
// ---------------------------------------------------------------------------

/** 1 = Base Hero, 2 = Heavy Mecha Armor, 3 = Beam Wing Mecha. */
export type HeroTier = 1 | 2 | 3;

export const HERO_HITBOX_LV1 = Object.freeze({ w: 12, h: 14 } as const);
export const HERO_HITBOX_LV2 = Object.freeze({ w: 12, h: 22 } as const);

export const HERO_STARTING_LIVES = 3 as const;
export const HERO_ORBS_PER_EXTRA_LIFE = 50 as const;
export const HERO_INVULN_DURATION = 1.5 as const;
export const HERO_ATTACK_DURATION = 0.16 as const;
export const HERO_ATTACK_COOLDOWN = 0.28 as const;
export const HERO_STOMP_BOUNCE_VY = -220 as const;
export const HERO_MAX_HOVER_FUEL = 1.2 as const;
export const HERO_HOVER_VY = -55 as const;
export const HERO_CHARGE_TIME = 0.9 as const;
export const HERO_CHARGE_DAMAGE = 3 as const;

export const MELEE_ATTACK_KINDS = Object.freeze(['earlobe_whip', 'sword_slash'] as const);
export type MeleeAttackKind = (typeof MELEE_ATTACK_KINDS)[number];

export interface MeleeAttackSpec {
  readonly kind: MeleeAttackKind;
  readonly w: number;
  readonly h: number;
}

export const MELEE_ATTACK_SPECS: Readonly<Record<MeleeAttackKind, MeleeAttackSpec>> =
  Object.freeze({
    earlobe_whip: Object.freeze({ kind: 'earlobe_whip', w: 20, h: 10 } as const),
    sword_slash: Object.freeze({ kind: 'sword_slash', w: 14, h: 12 } as const),
  } as const);

export interface MeleeAttackHitbox extends AABB {
  kind: MeleeAttackKind;
  facing: Facing;
  damage: number;
}

export interface HeroState {
  faction: FactionId;
  leaderId: LeaderId;
  tier: HeroTier;
  body: PhysicsBody;
  invulnTimer: number;
  attackTimer: number;
  attackCooldown: number;
  /** Remaining Lv.3 Wing Mecha thruster hover fuel in seconds (0..HERO_MAX_HOVER_FUEL). */
  hoverFuel: number;
  /** Whether the hero is actively thrust-hovering this tick. */
  isHovering: boolean;
  /** Accumulated attack-button hold duration in seconds (0..HERO_CHARGE_TIME). */
  chargeTimer: number;
  /** Extra 1-hit shield granted by the Stage 2 Imperial Seal secret. */
  imperialShield: boolean;
  /** Extra damage/speed boost granted by the Stage 1 Seven-Star Blade secret. */
  sevenStarBoost: boolean;
  lives: number;
  energyOrbs: number;
  score: number;
  alive: boolean;
}

export interface CreateHeroOptions {
  readonly imperialShield?: boolean;
  readonly sevenStarBoost?: boolean;
}

// ---------------------------------------------------------------------------
// 2-Companion Trail System
// ---------------------------------------------------------------------------

/** Frame lags behind leader's trail buffer: Companion 0 = 14 frames, Companion 1 = 28 frames. */
export const TRAIL_LAG_SLOTS = Object.freeze([14, 28] as const);
/** Index 0 = lag 0 (newest), index 28 = lag 28 (oldest). */
export const TRAIL_BUFFER_LENGTH = 29 as const;
export const COMPANION_RESPAWN_TIME = 8.0 as const;
export const COMPANION_ATTACK_COOLDOWN = 1.2 as const;
export const COMPANION_HITBOX = Object.freeze({ w: 12, h: 14 } as const);

export interface TrailSample {
  readonly x: number;
  readonly y: number;
  readonly facing: Facing;
}

export interface CompanionUnit extends AABB {
  id: CompanionId;
  slot: 0 | 1;
  attackKind: CompanionAttackKind;
  facing: Facing;
  active: boolean;
  respawnTimer: number;
  attackCooldown: number;
}

export interface CompanionTrailState {
  faction: FactionId;
  /** Leader position history; index 0 is newest (lag 0), indices 14 & 28 drive companions. */
  trail: readonly TrailSample[];
  units: readonly [CompanionUnit, CompanionUnit];
}

export type CompanionSquadState = CompanionTrailState;

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------

export const ENEMY_KINDS = Object.freeze([
  'yellow_turban',
  'xiliang_shield',
  'jet_trooper',
] as const);
export type EnemyKind = (typeof ENEMY_KINDS)[number];

export const ENEMY_BEHAVIOR_STATES = Object.freeze([
  'patrol',
  'shell_idle',
  'shell_sliding',
] as const);
export type EnemyBehaviorState = (typeof ENEMY_BEHAVIOR_STATES)[number];

export const SHELL_SLIDE_SPEED = 220 as const;

export interface EnemyBaseStats {
  readonly w: number;
  readonly h: number;
  readonly hp: number;
  readonly speed: number;
  readonly scoreValue: number;
}

export const ENEMY_STATS: Readonly<Record<EnemyKind, EnemyBaseStats>> = Object.freeze({
  yellow_turban: Object.freeze({ w: 14, h: 14, hp: 1, speed: 45, scoreValue: 100 } as const),
  xiliang_shield: Object.freeze({ w: 14, h: 18, hp: 1, speed: 40, scoreValue: 200 } as const),
  jet_trooper: Object.freeze({ w: 14, h: 16, hp: 1, speed: 55, scoreValue: 150 } as const),
} as const);

export interface EnemyEntity extends AABB {
  id: string;
  kind: EnemyKind;
  state: EnemyBehaviorState;
  vx: number;
  vy: number;
  facing: Facing;
  hp: number;
  alive: boolean;
  scoreValue: number;
}

// ---------------------------------------------------------------------------
// Projectiles
// ---------------------------------------------------------------------------

export const PROJECTILE_OWNERS = Object.freeze(['player', 'companion', 'enemy'] as const);
export type ProjectileOwner = (typeof PROJECTILE_OWNERS)[number];

export const PROJECTILE_KINDS = Object.freeze([
  'beam_wave',
  'charged_super_wave',
  'arrow_eyeball',
  'beam_arrow',
  'crescent_beam',
  'flame_spear',
  'electric_spear',
  'steel_whip_wave',
  'enemy_fireball',
] as const);
export type ProjectileKind = (typeof PROJECTILE_KINDS)[number];

export interface ProjectileSpec {
  readonly w: number;
  readonly h: number;
  readonly speed: number;
  readonly damage: number;
  readonly life: number;
}

export const PROJECTILE_SPECS: Readonly<Record<ProjectileKind, ProjectileSpec>> = Object.freeze({
  beam_wave: Object.freeze({ w: 14, h: 8, speed: 260, damage: 1, life: 1.5 } as const),
  charged_super_wave: Object.freeze({ w: 28, h: 18, speed: 300, damage: 3, life: 1.6 } as const),
  arrow_eyeball: Object.freeze({ w: 12, h: 6, speed: 230, damage: 1, life: 1.4 } as const),
  beam_arrow: Object.freeze({ w: 14, h: 5, speed: 290, damage: 1, life: 1.4 } as const),
  crescent_beam: Object.freeze({ w: 14, h: 12, speed: 220, damage: 1, life: 1.3 } as const),
  flame_spear: Object.freeze({ w: 14, h: 8, speed: 210, damage: 1, life: 1.1 } as const),
  electric_spear: Object.freeze({ w: 14, h: 7, speed: 240, damage: 1, life: 1.2 } as const),
  steel_whip_wave: Object.freeze({ w: 18, h: 6, speed: 200, damage: 1, life: 0.9 } as const),
  enemy_fireball: Object.freeze({ w: 8, h: 8, speed: 150, damage: 1, life: 2.0 } as const),
} as const);

export interface Projectile extends AABB {
  id: string;
  owner: ProjectileOwner;
  kind: ProjectileKind;
  vx: number;
  vy: number;
  damage: number;
  life: number;
  active: boolean;
  /** When true, projectile pierces through regular enemies without being consumed on hit. */
  piercing?: boolean;
}

// ---------------------------------------------------------------------------
// Power-Ups
// ---------------------------------------------------------------------------

export const POWERUP_KINDS = Object.freeze(['jade_core', 'beam_core', 'energy_orb'] as const);
export type PowerUpKind = (typeof POWERUP_KINDS)[number];

export const POWERUP_SCORES: Readonly<Record<PowerUpKind, number>> = Object.freeze({
  jade_core: 500,
  beam_core: 1000,
  energy_orb: 100,
} as const);

export interface PowerUpEntity extends AABB {
  id: string;
  kind: PowerUpKind;
  vx: number;
  vy: number;
  collected: boolean;
}

// ---------------------------------------------------------------------------
// Function Result Types (M2 Contract)
// ---------------------------------------------------------------------------

export interface CompanionAttackResult {
  squad: CompanionSquadState;
  projectiles: Projectile[];
}

export interface CompanionDamageAbsorbResult {
  squad: CompanionSquadState;
  absorbed: boolean;
  absorbedBy: CompanionId | null;
}

export type HeroDamageOutcome =
  | 'ignored_invuln'
  | 'shield_absorbed'
  | 'companion_absorbed'
  | 'downgraded'
  | 'died';

export interface HeroDamageResult {
  hero: HeroState;
  squad: CompanionSquadState;
  outcome: HeroDamageOutcome;
}

export interface HeroAttackResult {
  hero: HeroState;
  meleeHitbox: MeleeAttackHitbox | null;
  projectile: Projectile | null;
}

export interface HeroChargeResult {
  hero: HeroState;
  superProjectile: Projectile | null;
}

export type HeroEnemyCollisionOutcome =
  | 'none'
  | 'stomped_killed'
  | 'stomped_to_shell'
  | 'kicked_shell'
  | 'hero_hurt';

export interface HeroEnemyCollisionResult {
  outcome: HeroEnemyCollisionOutcome;
  hero: HeroState;
  enemy: EnemyEntity;
}

export interface ShellSweepResult {
  killedIds: string[];
}
