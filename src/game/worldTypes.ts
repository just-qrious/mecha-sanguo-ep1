/**
 * M3 World, Level, Boss, Diao Chan NPC, and Simulation State Types & Constants.
 *
 * Pure declarations & immutable constants only — zero behavioral functions.
 */

import {
  TileType,
  type AABB,
  type Facing,
  type FactionId,
  type MovingPlatform,
  type SaveData,
  type SecretId,
  type TileGridReader,
} from '../engine/types';
import type {
  CompanionSquadState,
  EnemyEntity,
  EnemyKind,
  HeroState,
  MeleeAttackHitbox,
  PowerUpEntity,
  PowerUpKind,
  Projectile,
} from './gameTypes';

// ---------------------------------------------------------------------------
// Stages, Themes & World Constants
// ---------------------------------------------------------------------------

export const STAGE_IDS = Object.freeze([
  'route_wei',
  'route_wu',
  'route_shu',
  'stage4_luoyang',
] as const);
export type StageId = (typeof STAGE_IDS)[number];

export const STAGE_THEMES = Object.freeze([
  'dusk_wilds',
  'night_fortress',
  'skybridge',
  'lava_castle',
] as const);
export type StageTheme = (typeof STAGE_THEMES)[number];

export const STAGE_TO_ROUTE: Readonly<Record<StageId, FactionId | null>> = Object.freeze({
  route_wei: 'wei',
  route_wu: 'wu',
  route_shu: 'shu',
  stage4_luoyang: null,
} as const);

export const LEVEL_HEIGHT_TILES = 15 as const;
export const STAGE_TIME_LIMIT = 300 as const;

export const CAMERA_LEAD_X = 160 as const;
export const CAMERA_ARENA_TRIGGER_OFFSET = 40 as const;
export const CAMERA_SMOOTH_FACTOR = 0.2 as const;
export const ENEMY_WAKE_MARGIN = 32 as const;

export const CRACKED_BRICK_SCORE = 50 as const;
export const BRIDGE_SWITCH_SCORE = 1000 as const;
export const SECRET_COLLECTIBLE_SCORE = 1000 as const;
export const SECRET_COLLECTIBLE_HITBOX = Object.freeze({ w: 12, h: 12 } as const);

export const ASCII_TILE_MAP: Readonly<Record<string, TileType>> = Object.freeze({
  '.': TileType.Empty,
  '#': TileType.Solid,
  B: TileType.CrackedBrick,
  '?': TileType.SupplyBlock,
  I: TileType.InvisibleSecretBlock,
  '~': TileType.Lava,
  W: TileType.DryWellPortal,
  F: TileType.Flagpole,
  S: TileType.BridgeSwitch,
} as const);

// ---------------------------------------------------------------------------
// Bosses & Diao Chan NPC
// ---------------------------------------------------------------------------

export const BOSS_IDS = Object.freeze(['huaxiong', 'lubu', 'dongzhuo'] as const);
export type BossId = (typeof BOSS_IDS)[number];

export type BossPhase = 1 | 2;
export type BossDefeatMethod = 'combat' | 'bridge_switch';

/** Phase 2 reduces Dong Zhuo's attack cooldown by 30% (multiplier = 0.7). */
export const BOSS_PHASE2_COOLDOWN_MULTIPLIER = 0.7 as const;
export const BOSS_TRUE_CHAIN_HP_REDUCTION = 2 as const;
export const BOSS_TRUE_CHAIN_MIN_HP = 1 as const;
export const BOSS_TRUE_CHAIN_STUN_DURATION = 2.5 as const;

export interface BossSpec {
  readonly id: BossId;
  readonly name: string;
  readonly w: number;
  readonly h: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly attackCooldown: number;
  readonly jumpCooldown: number;
  readonly jumpVelocity: number;
  readonly invulnDuration: number;
  readonly projectileSpeed: number;
  readonly scoreValue: number;
  readonly phase2HpThreshold: number | null;
}

export const BOSS_SPECS: Readonly<Record<BossId, BossSpec>> = Object.freeze({
  huaxiong: Object.freeze({
    id: 'huaxiong',
    name: '華雄',
    w: 20,
    h: 24,
    maxHp: 4,
    speed: 55,
    attackCooldown: 1.8,
    jumpCooldown: 2.2,
    jumpVelocity: -240,
    invulnDuration: 0.4,
    projectileSpeed: 150,
    scoreValue: 2000,
    phase2HpThreshold: null,
  } as const),
  lubu: Object.freeze({
    id: 'lubu',
    name: '呂布',
    w: 20,
    h: 24,
    maxHp: 5,
    speed: 95,
    attackCooldown: 1.4,
    jumpCooldown: 1.8,
    jumpVelocity: -270,
    invulnDuration: 0.4,
    projectileSpeed: 210,
    scoreValue: 3000,
    phase2HpThreshold: null,
  } as const),
  dongzhuo: Object.freeze({
    id: 'dongzhuo',
    name: '董卓',
    w: 24,
    h: 28,
    maxHp: 6,
    speed: 50,
    attackCooldown: 1.6,
    jumpCooldown: 2.0,
    jumpVelocity: -250,
    invulnDuration: 0.4,
    projectileSpeed: 170,
    scoreValue: 5000,
    phase2HpThreshold: 3,
  } as const),
} as const);

export interface BossState extends AABB {
  id: BossId;
  vx: number;
  vy: number;
  facing: Facing;
  hp: number;
  maxHp: number;
  phase: BossPhase;
  arenaMinX: number;
  arenaMaxX: number;
  /** Baseline Y coordinate representing the arena floor for deterministic leap arcs. */
  baseY: number;
  invulnTimer: number;
  stunTimer: number;
  attackTimer: number;
  jumpTimer: number;
  alive: boolean;
  defeatedBy: BossDefeatMethod | null;
  scoreValue: number;
}

export interface BossStepResult {
  boss: BossState;
  projectile: Projectile | null;
}

export const DIAOCHAN_HITBOX = Object.freeze({ w: 14, h: 18 } as const);

export interface DiaoChanNpcState extends AABB {
  triggered: boolean;
  trueChainActivated: boolean;
}

export interface DiaoChanInteractionResult {
  npc: DiaoChanNpcState;
  hero: HeroState;
  boss: BossState | null;
  triggeredNow: boolean;
  trueChainActivated: boolean;
}

// ---------------------------------------------------------------------------
// Level Schema & Parsed Level
// ---------------------------------------------------------------------------

export interface EnemySpawn {
  readonly id: string;
  readonly kind: EnemyKind;
  readonly x: number;
  readonly y: number;
}

export interface MovingPlatformDef {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly axis: 'x' | 'y';
  /** Positive travel distance (px) from initial position along axis. */
  readonly range: number;
  /** Travel speed in px/s. */
  readonly speed: number;
}

export interface MovingPlatformState extends MovingPlatform {
  originX: number;
  originY: number;
  axis: 'x' | 'y';
  range: number;
  speed: number;
  direction: 1 | -1;
}

export interface PowerUpSpawn {
  readonly id: string;
  readonly kind: PowerUpKind;
  readonly x: number;
  readonly y: number;
}

export interface SecretCollectible extends AABB {
  id: SecretId;
  collected: boolean;
  revealed: boolean;
}

export interface BossSpawnDef {
  readonly id: BossId;
  readonly x: number;
  readonly y: number;
  readonly arenaMinX: number;
  readonly arenaMaxX: number;
}

export interface DiaoChanSpawnDef {
  readonly x: number;
  readonly y: number;
}

export interface StageDefinition {
  readonly id: StageId;
  readonly title: string;
  readonly defaultFaction: FactionId;
  readonly theme: StageTheme;
  /** ASCII tile rows; must have exactly 15 rows (240px) and uniform row length. */
  readonly rows: readonly string[];
  readonly heroStart: Readonly<{ x: number; y: number }>;
  /** Camera locks at this X coordinate once boss fight begins (null if no boss arena). */
  readonly arenaLockX: number | null;
  readonly secretId: SecretId | null;
  readonly secretPos: Readonly<{ x: number; y: number }> | null;
  /** When true, secret starts hidden until an InvisibleSecretBlock is bumped. */
  readonly secretRequiresReveal?: boolean;
  readonly enemies: readonly EnemySpawn[];
  readonly platforms: readonly MovingPlatformDef[];
  readonly powerUps: readonly PowerUpSpawn[];
  readonly boss: BossSpawnDef | null;
  readonly diaoChan: DiaoChanSpawnDef | null;
}

export interface ParsedLevel {
  id: StageId;
  title: string;
  defaultFaction: FactionId;
  theme: StageTheme;
  cols: number;
  rows: number;
  pixelWidth: number;
  pixelHeight: number;
  /** Row-major flat tile array (`row * cols + col`). */
  tiles: TileType[];
  /** TileGridReader backed by `tiles`. */
  grid: TileGridReader;
  heroStart: { x: number; y: number };
  arenaLockX: number | null;
  secretId: SecretId | null;
  secretPos: { x: number; y: number } | null;
  secretRequiresReveal: boolean;
  enemies: EnemySpawn[];
  platforms: MovingPlatformDef[];
  powerUps: PowerUpSpawn[];
  boss: BossSpawnDef | null;
  diaoChan: DiaoChanSpawnDef | null;
}

export interface JumpReachTiles {
  readonly maxHeightTiles: number;
  readonly maxHorizontalTiles: number;
}

// ---------------------------------------------------------------------------
// World Screen, Events & Simulation State
// ---------------------------------------------------------------------------

export const GAME_SCREENS = Object.freeze([
  'title',
  'route_select',
  'playing',
  'paused',
  'stage_clear',
  'game_over',
  'victory_normal',
  'victory_true',
] as const);
export type GameScreen = (typeof GAME_SCREENS)[number];

export const WORLD_EVENTS = Object.freeze([
  'jump',
  'stomp',
  'attack',
  'powerup',
  'hurt',
  'secret_found',
  'diaochan_meet',
  'boss_hit',
  'boss_defeated',
  'bridge_cut',
  'stage_clear',
  'game_over',
] as const);
export type WorldEvent = (typeof WORLD_EVENTS)[number];

export interface BonusSavedSurface {
  level: ParsedLevel;
  enemies: EnemyEntity[];
  awakeEnemyIds: string[];
  boss: BossState | null;
  powerUps: PowerUpEntity[];
  platforms: MovingPlatformState[];
  returnX: number;
  returnY: number;
}

export interface WorldState {
  screen: GameScreen;
  stageId: StageId;
  faction: FactionId;
  saveData: SaveData;
  level: ParsedLevel;
  hero: HeroState;
  companions: CompanionSquadState;
  enemies: EnemyEntity[];
  /** IDs of enemies woken by camera proximity. */
  awakeEnemyIds: string[];
  boss: BossState | null;
  diaoChan: DiaoChanNpcState | null;
  projectiles: Projectile[];
  powerUps: PowerUpEntity[];
  secretItem: SecretCollectible | null;
  platforms: MovingPlatformState[];
  cameraX: number;
  stageTimer: number;
  events: WorldEvent[];
  bannerText: string | null;
  bannerTimer: number;
  /** Monotonic sequence counter for deterministic projectile/entity ID generation. */
  nextEntitySeq: number;
  /** Currently active melee hitbox for the current tick (or null). */
  activeMeleeHitbox: MeleeAttackHitbox | null;
  /** True while the hero is inside an underground well bonus room (M9). */
  inBonusRoom?: boolean;
  /** Snapshot of the surface stage saved before entering an underground bonus room (M9). */
  bonusSavedSurface?: BonusSavedSurface | null;
}
