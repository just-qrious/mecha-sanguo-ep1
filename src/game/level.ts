/**
 * Pure ASCII level parser, camera follower/locker, enemy wake boundary, and jump reach math (M3).
 */

import {
  PHYSICS,
  TILE_SIZE,
  TileType,
  VIEWPORT_WIDTH,
  type TileGridReader,
} from '../engine/types';
import {
  ASCII_TILE_MAP,
  CAMERA_ARENA_TRIGGER_OFFSET,
  CAMERA_LEAD_X,
  CAMERA_SMOOTH_FACTOR,
  ENEMY_WAKE_MARGIN,
  LEVEL_HEIGHT_TILES,
  type JumpReachTiles,
  type ParsedLevel,
  type StageDefinition,
} from './worldTypes';

/** Create a bounds-safe TileGridReader backed by a row-major flat TileType array. */
export function createTileGridReader(
  cols: number,
  rows: number,
  tiles: readonly TileType[],
): TileGridReader {
  return {
    cols,
    rows,
    getTile(col: number, row: number): TileType {
      if (col < 0 || row < 0 || col >= cols || row >= rows) {
        return TileType.Empty;
      }
      return tiles[row * cols + col];
    },
  };
}

/** Parse and validate a 15-row uniform ASCII StageDefinition into a ParsedLevel. */
export function parseLevel(def: StageDefinition): ParsedLevel {
  const { rows: rowStrings } = def;
  if (rowStrings.length !== LEVEL_HEIGHT_TILES) {
    throw new Error(
      `Stage "${def.id}" must have exactly ${LEVEL_HEIGHT_TILES} rows, got ${rowStrings.length}.`,
    );
  }

  const cols = rowStrings[0].length;
  if (cols <= 0) {
    throw new Error(`Stage "${def.id}" must have at least 1 column.`);
  }

  const tiles: TileType[] = new Array(LEVEL_HEIGHT_TILES * cols);
  for (let r = 0; r < LEVEL_HEIGHT_TILES; r++) {
    const line = rowStrings[r];
    if (line.length !== cols) {
      throw new Error(
        `Stage "${def.id}" row ${r} width ${line.length} does not match expected width ${cols}.`,
      );
    }
    for (let c = 0; c < cols; c++) {
      const ch = line[c];
      if (!Object.prototype.hasOwnProperty.call(ASCII_TILE_MAP, ch)) {
        throw new Error(
          `Stage "${def.id}" contains unknown tile character "${ch}" at (col=${c}, row=${r}).`,
        );
      }
      tiles[r * cols + c] = ASCII_TILE_MAP[ch];
    }
  }

  return {
    id: def.id,
    title: def.title,
    defaultFaction: def.defaultFaction,
    theme: def.theme,
    cols,
    rows: LEVEL_HEIGHT_TILES,
    pixelWidth: cols * TILE_SIZE,
    pixelHeight: LEVEL_HEIGHT_TILES * TILE_SIZE,
    tiles,
    grid: createTileGridReader(cols, LEVEL_HEIGHT_TILES, tiles),
    heroStart: { x: def.heroStart.x, y: def.heroStart.y },
    arenaLockX: def.arenaLockX,
    secretId: def.secretId,
    secretPos: def.secretPos ? { x: def.secretPos.x, y: def.secretPos.y } : null,
    secretRequiresReveal: def.secretRequiresReveal ?? false,
    enemies: def.enemies.map((e) => ({ ...e })),
    platforms: def.platforms.map((p) => ({ ...p })),
    powerUps: def.powerUps.map((p) => ({ ...p })),
    boss: def.boss ? { ...def.boss } : null,
    diaoChan: def.diaoChan ? { ...def.diaoChan } : null,
  };
}

/** Return true when an enemy at enemyX has entered the camera wake boundary. */
export function shouldWakeEnemy(enemyX: number, cameraX: number): boolean {
  return enemyX <= cameraX + VIEWPORT_WIDTH + ENEMY_WAKE_MARGIN;
}

/** Compute next camera X with smooth lead follow, bounds clamping, and boss arena locking. */
export function computeCameraX(
  currentCameraX: number,
  heroX: number,
  levelPixelWidth: number,
  arenaLockX: number | null,
): number {
  const maxCam = Math.max(0, levelPixelWidth - VIEWPORT_WIDTH);

  if (arenaLockX !== null && heroX >= arenaLockX + CAMERA_ARENA_TRIGGER_OFFSET) {
    return Math.min(maxCam, Math.max(0, arenaLockX));
  }

  const target = Math.min(maxCam, Math.max(0, heroX - CAMERA_LEAD_X));
  const smoothed = currentCameraX + (target - currentCameraX) * CAMERA_SMOOTH_FACTOR;
  return Math.min(maxCam, Math.max(0, smoothed));
}

/** Compute whole-tile maximum jump height and horizontal reach derived from PHYSICS constants. */
export function getMaxJumpReachTiles(): JumpReachTiles {
  const jumpSpeed = Math.abs(PHYSICS.JUMP_VELOCITY);
  const maxHeightPx = (jumpSpeed * jumpSpeed) / (2 * PHYSICS.GRAVITY);
  const airTime = (2 * jumpSpeed) / PHYSICS.GRAVITY;
  const maxHorizontalPx = PHYSICS.SPRINT_SPEED * airTime;

  return {
    maxHeightTiles: Math.floor(maxHeightPx / TILE_SIZE),
    maxHorizontalTiles: Math.floor(maxHorizontalPx / TILE_SIZE),
  };
}
