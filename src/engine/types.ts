/**
 * Core Engine Shared Types, Enums, and Frozen Constants (M1 Contract).
 *
 * Pure declarations & immutable constants only — no behavioral functions.
 */

export const TILE_SIZE = 16 as const;
export const VIEWPORT_WIDTH = 426 as const;
export const VIEWPORT_HEIGHT = 240 as const;
export const FIXED_DT = 1 / 60;
export const MAX_DT_CLAMP = 0.1 as const;

export const STORAGE_KEY = 'mecha_sanguo_ep1_save_v1' as const;

export const PHYSICS = Object.freeze({
  WALK_SPEED: 110,
  SPRINT_SPEED: 165,
  GROUND_ACCEL: 900,
  GROUND_DECEL: 1100,
  AIR_ACCEL: 650,
  GRAVITY: 980,
  MAX_FALL_SPEED: 360,
  JUMP_VELOCITY: -315,
  JUMP_CUT_MULTIPLIER: 0.5,
  COYOTE_TIME: 0.1,
  JUMP_BUFFER_TIME: 0.12,
} as const);

export const FACTION_IDS = Object.freeze(['wei', 'shu', 'wu'] as const);
export type FactionId = (typeof FACTION_IDS)[number];

export const SECRET_IDS = Object.freeze([
  'sevenStarBlade',
  'imperialSeal',
  'chainLetter',
] as const);
export type SecretId = (typeof SECRET_IDS)[number];

export type Facing = 1 | -1;

export enum TileType {
  Empty = 0,
  Solid = 1,
  CrackedBrick = 2,
  SupplyBlock = 3,
  UsedBlock = 4,
  InvisibleSecretBlock = 5,
  Lava = 6,
  DryWellPortal = 7,
  Flagpole = 8,
  BridgeSwitch = 9,
}

export interface AABB {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface TileGridReader {
  readonly cols: number;
  readonly rows: number;
  getTile(col: number, row: number): TileType;
}

export interface MovingPlatform extends AABB {
  id: string;
  /** Horizontal displacement applied to this platform during the current step (px). */
  dx: number;
  /** Vertical displacement applied to this platform during the current step (px). */
  dy: number;
}

export interface PhysicsBody extends AABB {
  vx: number;
  vy: number;
  facing: Facing;
  grounded: boolean;
  /** Remaining coyote grace window in seconds. */
  coyoteTimer: number;
  /** Remaining buffered jump window in seconds. */
  jumpBufferTimer: number;
  /** Whether variable jump cut has already been applied during the current ascent. */
  jumpCutApplied: boolean;
  /** ID of the MovingPlatform currently supporting this body, or null. */
  standingPlatformId: string | null;
}

export interface TileHit {
  col: number;
  row: number;
  tileType: TileType;
}

export interface PhysicsStepResult {
  body: PhysicsBody;
  jumped: boolean;
  landed: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
  hitCeilingTile: TileHit | null;
}

export interface TouchPoint {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export interface TouchZoneRects {
  readonly left: Rect;
  readonly right: Rect;
  readonly down?: Rect;
  readonly jump: Rect;
  readonly action: Rect;
}

export interface RawButtonState {
  readonly left: boolean;
  readonly right: boolean;
  readonly down?: boolean;
  readonly jump: boolean;
  readonly action: boolean;
}

export type TouchInputState = RawButtonState;

export interface InputState {
  readonly left: boolean;
  readonly right: boolean;
  readonly down?: boolean;
  readonly jumpHeld: boolean;
  readonly jumpPressed: boolean;
  readonly actionHeld: boolean;
  readonly actionPressed: boolean;
}

export type PhysicsInput = Pick<
  InputState,
  'left' | 'right' | 'jumpHeld' | 'jumpPressed' | 'actionHeld'
>;

export interface RouteProgress {
  wei: boolean;
  shu: boolean;
  wu: boolean;
}

export interface SecretFlags {
  sevenStarBlade: boolean;
  imperialSeal: boolean;
  chainLetter: boolean;
}

export interface SaveData {
  version: 1;
  routesCleared: RouteProgress;
  stage4Unlocked: boolean;
  stage4Cleared: boolean;
  trueEndingUnlocked: boolean;
  secrets: SecretFlags;
  highScore: number;
  muted: boolean;
}
