import { describe, expect, it } from 'vitest';
import {
  computeCameraX,
  getMaxJumpReachTiles,
  parseLevel,
  shouldWakeEnemy,
} from '../src/game/level';
import { CAMPAIGN_STAGES } from '../src/game/levels/campaign';
import {
  createInitialWorldState,
  startStage,
  stepWorld,
  togglePause,
} from '../src/game/world';
import {
  CAMERA_ARENA_TRIGGER_OFFSET,
  CAMERA_LEAD_X,
  CAMERA_SMOOTH_FACTOR,
  ENEMY_WAKE_MARGIN,
  LEVEL_HEIGHT_TILES,
  STAGE_IDS,
  type ParsedLevel,
  type StageDefinition,
  type WorldState,
} from '../src/game/worldTypes';
import {
  ENEMY_STATS,
  HERO_HITBOX_LV1,
  HERO_HOVER_VY,
  HERO_MAX_HOVER_FUEL,
  SHELL_SLIDE_SPEED,
  type EnemyEntity,
  type PowerUpEntity,
} from '../src/game/gameTypes';
import { createDefaultSaveData } from '../src/engine/storage';
import {
  FIXED_DT,
  TILE_SIZE,
  TileType,
  VIEWPORT_WIDTH,
  type InputState,
  type SaveData,
} from '../src/engine/types';

const IDLE_INPUT: InputState = Object.freeze({
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  actionHeld: false,
  actionPressed: false,
});

function isSolidTile(tile: TileType): boolean {
  return (
    tile === TileType.Solid ||
    tile === TileType.CrackedBrick ||
    tile === TileType.SupplyBlock ||
    tile === TileType.UsedBlock
  );
}

function makeSimpleStageDef(overrides: Partial<StageDefinition> = {}): StageDefinition {
  const rows = Array.from({ length: LEVEL_HEIGHT_TILES }, (_, r) =>
    r === LEVEL_HEIGHT_TILES - 1 ? '#'.repeat(30) : '.'.repeat(30),
  );
  return {
    id: 'route_wei',
    title: 'Test Stage',
    defaultFaction: 'wei',
    theme: 'dusk_wilds',
    rows,
    heroStart: { x: 32, y: (LEVEL_HEIGHT_TILES - 2) * TILE_SIZE },
    arenaLockX: null,
    secretId: null,
    secretPos: null,
    enemies: [],
    platforms: [],
    powerUps: [],
    boss: null,
    diaoChan: null,
    ...overrides,
  };
}

function findTileCoords(level: ParsedLevel, target: TileType): { col: number; row: number } | null {
  for (let row = 0; row < level.rows; row++) {
    for (let col = 0; col < level.cols; col++) {
      if (level.grid.getTile(col, row) === target) {
        return { col, row };
      }
    }
  }
  return null;
}

function makeUnlockedSave(overrides: Partial<SaveData> = {}): SaveData {
  const base = createDefaultSaveData();
  return {
    ...base,
    routesCleared: { wei: true, shu: true, wu: true },
    stage4Unlocked: true,
    ...overrides,
  };
}

describe('Level Parser, Camera, Enemy Wake & Jump Reachability', () => {
  it('parses a valid 15-row uniform ASCII level and returns TileType.Empty out of bounds', () => {
    const def = makeSimpleStageDef();
    const level = parseLevel(def);

    expect(level.cols).toBe(30);
    expect(level.rows).toBe(LEVEL_HEIGHT_TILES);
    expect(level.pixelWidth).toBe(30 * TILE_SIZE);
    expect(level.pixelHeight).toBe(LEVEL_HEIGHT_TILES * TILE_SIZE);
    expect(level.grid.getTile(0, LEVEL_HEIGHT_TILES - 1)).toBe(TileType.Solid);
    expect(level.grid.getTile(0, 0)).toBe(TileType.Empty);

    // Out-of-bounds queries must safely return TileType.Empty
    expect(level.grid.getTile(-1, 0)).toBe(TileType.Empty);
    expect(level.grid.getTile(0, -1)).toBe(TileType.Empty);
    expect(level.grid.getTile(30, 0)).toBe(TileType.Empty);
    expect(level.grid.getTile(0, LEVEL_HEIGHT_TILES)).toBe(TileType.Empty);
  });

  it('rejects invalid row counts, non-uniform row widths, and unknown ASCII characters', () => {
    const shortDef = makeSimpleStageDef({ rows: ['#'.repeat(20), '.'.repeat(20)] });
    expect(() => parseLevel(shortDef)).toThrow();

    const jaggedRows = Array.from({ length: LEVEL_HEIGHT_TILES }, (_, r) =>
      r === 5 ? '.'.repeat(18) : '.'.repeat(20),
    );
    expect(() => parseLevel(makeSimpleStageDef({ rows: jaggedRows }))).toThrow();

    const unknownRows = Array.from({ length: LEVEL_HEIGHT_TILES }, () => '.'.repeat(20));
    unknownRows[2] = '....Z...............';
    expect(() => parseLevel(makeSimpleStageDef({ rows: unknownRows }))).toThrow();
  });

  it('computes shouldWakeEnemy boundary at cameraX + 426 + 32', () => {
    const cameraX = 120;
    const boundary = cameraX + VIEWPORT_WIDTH + ENEMY_WAKE_MARGIN;
    expect(boundary).toBe(120 + 426 + 32);

    expect(shouldWakeEnemy(boundary - 1, cameraX)).toBe(true);
    expect(shouldWakeEnemy(boundary, cameraX)).toBe(true);
    expect(shouldWakeEnemy(boundary + 1, cameraX)).toBe(false);
  });

  it('computes computeCameraX with smooth follow, clamping, and arenaLockX lock', () => {
    const levelWidth = 1600;
    const maxCam = levelWidth - VIEWPORT_WIDTH;

    // Smooth follow toward heroX - CAMERA_LEAD_X
    const followed = computeCameraX(100, 360, levelWidth, null);
    const expectedTarget = 360 - CAMERA_LEAD_X; // 200
    expect(followed).toBeCloseTo(100 + (expectedTarget - 100) * CAMERA_SMOOTH_FACTOR, 5);

    // Clamps to [0, maxCam]
    expect(computeCameraX(0, 10, levelWidth, null)).toBe(0);
    expect(computeCameraX(maxCam, levelWidth + 200, levelWidth, null)).toBe(maxCam);

    // Locks at arenaLockX once hero crosses arenaLockX + CAMERA_ARENA_TRIGGER_OFFSET
    const arenaLockX = 900;
    const locked = computeCameraX(
      arenaLockX - 20,
      arenaLockX + CAMERA_ARENA_TRIGGER_OFFSET + 10,
      levelWidth,
      arenaLockX,
    );
    expect(locked).toBe(arenaLockX);
  });

  it('returns { maxHeightTiles: 3, maxHorizontalTiles: 6 } from getMaxJumpReachTiles()', () => {
    expect(getMaxJumpReachTiles()).toEqual({
      maxHeightTiles: 3,
      maxHorizontalTiles: 6,
    });
  });

  it('validates all 4 CAMPAIGN_STAGES parse cleanly with valid heroStart, required landmarks/secrets, and reachable pitfall gaps', () => {
    const { maxHorizontalTiles } = getMaxJumpReachTiles();

    for (const stageId of STAGE_IDS) {
      const def = CAMPAIGN_STAGES[stageId];
      expect(def).toBeDefined();

      const level = parseLevel(def);
      expect(level.rows).toBe(LEVEL_HEIGHT_TILES);
      expect(level.cols).toBeGreaterThanOrEqual(30);

      // heroStart must not overlap any solid tile
      const minCol = Math.floor(level.heroStart.x / TILE_SIZE);
      const maxCol = Math.floor((level.heroStart.x + HERO_HITBOX_LV1.w - 1e-6) / TILE_SIZE);
      const minRow = Math.floor(level.heroStart.y / TILE_SIZE);
      const maxRow = Math.floor((level.heroStart.y + HERO_HITBOX_LV1.h - 1e-6) / TILE_SIZE);
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          expect(isSolidTile(level.grid.getTile(c, r))).toBe(false);
        }
      }

      // Every unbridged bottom-row pitfall gap must be <= maxHorizontalTiles (6)
      const bottomRow = level.rows - 1;
      let currentGap = 0;
      let maxGap = 0;
      for (let col = 0; col < level.cols; col++) {
        const bottomTile = level.grid.getTile(col, bottomRow);
        const isBottomPit = bottomTile === TileType.Empty || bottomTile === TileType.Lava;

        let hasBridgeOrFloor = false;
        if (!isBottomPit) {
          hasBridgeOrFloor = true;
        } else {
          // Check for any walkable solid bridge in rows 8..14
          for (let r = 8; r <= bottomRow; r++) {
            if (isSolidTile(level.grid.getTile(col, r))) {
              hasBridgeOrFloor = true;
              break;
            }
          }
          // Check if a moving platform spans this column
          if (!hasBridgeOrFloor) {
            const colLeft = col * TILE_SIZE;
            const colRight = colLeft + TILE_SIZE;
            for (const p of level.platforms) {
              const spanStart = p.x;
              const spanEnd = p.x + p.w + (p.axis === 'x' ? p.range : 0);
              if (spanEnd > colLeft && spanStart < colRight) {
                hasBridgeOrFloor = true;
                break;
              }
            }
          }
        }

        if (hasBridgeOrFloor) {
          currentGap = 0;
        } else {
          currentGap += 1;
          if (currentGap > maxGap) {
            maxGap = currentGap;
          }
        }
      }
      expect(maxGap).toBeLessThanOrEqual(maxHorizontalTiles);
    }

    // Stage-specific required landmarks & secrets
    const wei = parseLevel(CAMPAIGN_STAGES.route_wei);
    expect(findTileCoords(wei, TileType.InvisibleSecretBlock)).not.toBeNull();
    expect(wei.secretId).toBe('sevenStarBlade');
    expect(wei.secretPos).not.toBeNull();
    expect(findTileCoords(wei, TileType.Flagpole)).not.toBeNull();

    const wu = parseLevel(CAMPAIGN_STAGES.route_wu);
    expect(findTileCoords(wu, TileType.DryWellPortal)).not.toBeNull();
    expect(wu.secretId).toBe('imperialSeal');
    expect(wu.secretPos).not.toBeNull();
    expect(wu.boss?.id).toBe('huaxiong');

    const shu = parseLevel(CAMPAIGN_STAGES.route_shu);
    expect(shu.secretId).toBe('chainLetter');
    expect(shu.secretPos).not.toBeNull();
    expect(shu.boss?.id).toBe('lubu');

    const stage4 = parseLevel(CAMPAIGN_STAGES.stage4_luoyang);
    expect(stage4.diaoChan).not.toBeNull();
    expect(stage4.boss?.id).toBe('dongzhuo');
    expect(findTileCoords(stage4, TileType.BridgeSwitch)).not.toBeNull();
    expect(findTileCoords(stage4, TileType.Lava)).not.toBeNull();
  });

  it('enforces ~1.5-minute stage length (cols >= 220), fair unbridged pitfall/lava gaps (<= 4 tiles), and encounter/supply density across all 4 CAMPAIGN_STAGES', () => {
    for (const stageId of STAGE_IDS) {
      const level = parseLevel(CAMPAIGN_STAGES[stageId]);

      // Stage length targeting ~1.5-minute casual traversal
      expect(level.cols, `${stageId} cols`).toBeGreaterThanOrEqual(220);

      // Every unbridged pitfall/lava gap must be <= 4 tiles (only solid tiles in rows 8..14
      // or horizontal axis: 'x' moving platforms count as bridges; axis: 'y' elevators do not)
      const bottomRow = level.rows - 1;
      let currentGap = 0;
      let maxUnbridgedGap = 0;
      for (let col = 0; col < level.cols; col++) {
        const bottomTile = level.grid.getTile(col, bottomRow);
        const isBottomPit = bottomTile === TileType.Empty || bottomTile === TileType.Lava;

        let hasBridgeOrFloor = !isBottomPit;
        if (!hasBridgeOrFloor) {
          for (let r = 8; r <= bottomRow; r++) {
            if (isSolidTile(level.grid.getTile(col, r))) {
              hasBridgeOrFloor = true;
              break;
            }
          }
        }
        if (!hasBridgeOrFloor) {
          const colLeft = col * TILE_SIZE;
          const colRight = colLeft + TILE_SIZE;
          for (const p of level.platforms) {
            if (p.axis !== 'x') continue;
            const spanStart = p.x;
            const spanEnd = p.x + p.w + p.range;
            if (spanEnd > colLeft && spanStart < colRight) {
              hasBridgeOrFloor = true;
              break;
            }
          }
        }

        if (hasBridgeOrFloor) {
          currentGap = 0;
        } else {
          currentGap += 1;
          if (currentGap > maxUnbridgedGap) {
            maxUnbridgedGap = currentGap;
          }
        }
      }
      expect(maxUnbridgedGap, `${stageId} max unbridged gap`).toBeLessThanOrEqual(4);

      // Encounter & supply density
      expect(level.enemies.length, `${stageId} enemies`).toBeGreaterThanOrEqual(12);
      expect(level.platforms.length, `${stageId} platforms`).toBeGreaterThanOrEqual(2);
      expect(level.powerUps.length, `${stageId} powerUps`).toBeGreaterThanOrEqual(6);
      for (const pu of level.powerUps) {
        expect(pu.kind, `${stageId} powerUp ${pu.id}`).toBe('energy_orb');
      }

      let supplyBlockCount = 0;
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          if (level.grid.getTile(c, r) === TileType.SupplyBlock) {
            supplyBlockCount += 1;
          }
        }
      }
      expect(supplyBlockCount, `${stageId} SupplyBlock count`).toBeGreaterThanOrEqual(4);
    }
  });

  it('validates entity, power-up, moving-platform bounds and SupplyBlock/InvisibleSecretBlock clearance across all 4 CAMPAIGN_STAGES', () => {
    for (const stageId of STAGE_IDS) {
      const level = parseLevel(CAMPAIGN_STAGES[stageId]);

      // Enemy spawns: unique IDs, within bounds, no solid overlap, ground enemies supported below
      const enemyIds = new Set<string>();
      for (const e of level.enemies) {
        expect(enemyIds.has(e.id), `${stageId} duplicate enemy id ${e.id}`).toBe(false);
        enemyIds.add(e.id);

        const stats = ENEMY_STATS[e.kind];
        expect(e.x, `${stageId} enemy ${e.id} x >= 0`).toBeGreaterThanOrEqual(0);
        expect(e.x, `${stageId} enemy ${e.id} x <= width - w`).toBeLessThanOrEqual(
          level.pixelWidth - stats.w,
        );
        expect(e.y, `${stageId} enemy ${e.id} y >= 0`).toBeGreaterThanOrEqual(0);
        expect(e.y, `${stageId} enemy ${e.id} y <= height - h`).toBeLessThanOrEqual(
          level.pixelHeight - stats.h,
        );

        const minCol = Math.floor(e.x / TILE_SIZE);
        const maxCol = Math.floor((e.x + stats.w - 1e-6) / TILE_SIZE);
        const minRow = Math.floor(e.y / TILE_SIZE);
        const maxRow = Math.floor((e.y + stats.h - 1e-6) / TILE_SIZE);
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            expect(
              isSolidTile(level.grid.getTile(c, r)),
              `${stageId} enemy ${e.id} overlaps solid tile at (${c},${r})`,
            ).toBe(false);
          }
        }

        if (e.kind === 'yellow_turban' || e.kind === 'xiliang_shield') {
          const supportRow = Math.floor((e.y + stats.h) / TILE_SIZE);
          let hasSupport = false;
          for (let c = minCol; c <= maxCol; c++) {
            if (isSolidTile(level.grid.getTile(c, supportRow))) {
              hasSupport = true;
              break;
            }
          }
          expect(
            hasSupport,
            `${stageId} ground enemy ${e.id} missing solid support at row ${supportRow}`,
          ).toBe(true);
        }
      }

      // Pre-placed power-ups: unique IDs, within bounds (12x12 hitbox), no solid overlap
      const powerUpIds = new Set<string>();
      for (const pu of level.powerUps) {
        expect(powerUpIds.has(pu.id), `${stageId} duplicate powerUp id ${pu.id}`).toBe(false);
        powerUpIds.add(pu.id);

        expect(pu.x, `${stageId} powerUp ${pu.id} x >= 0`).toBeGreaterThanOrEqual(0);
        expect(pu.x, `${stageId} powerUp ${pu.id} x <= width - 12`).toBeLessThanOrEqual(
          level.pixelWidth - 12,
        );
        expect(pu.y, `${stageId} powerUp ${pu.id} y >= 0`).toBeGreaterThanOrEqual(0);
        expect(pu.y, `${stageId} powerUp ${pu.id} y <= height - 12`).toBeLessThanOrEqual(
          level.pixelHeight - 12,
        );

        const minCol = Math.floor(pu.x / TILE_SIZE);
        const maxCol = Math.floor((pu.x + 12 - 1e-6) / TILE_SIZE);
        const minRow = Math.floor(pu.y / TILE_SIZE);
        const maxRow = Math.floor((pu.y + 12 - 1e-6) / TILE_SIZE);
        for (let r = minRow; r <= maxRow; r++) {
          for (let c = minCol; c <= maxCol; c++) {
            expect(
              isSolidTile(level.grid.getTile(c, r)),
              `${stageId} powerUp ${pu.id} overlaps solid tile at (${c},${r})`,
            ).toBe(false);
          }
        }
      }

      // Moving platforms: unique IDs and full [origin, origin + range] travel within level bounds
      const platformIds = new Set<string>();
      for (const p of level.platforms) {
        expect(platformIds.has(p.id), `${stageId} duplicate platform id ${p.id}`).toBe(false);
        platformIds.add(p.id);

        expect(p.x, `${stageId} platform ${p.id} x >= 0`).toBeGreaterThanOrEqual(0);
        expect(
          p.x + p.w + (p.axis === 'x' ? p.range : 0),
          `${stageId} platform ${p.id} max x <= pixelWidth`,
        ).toBeLessThanOrEqual(level.pixelWidth);
        expect(p.y, `${stageId} platform ${p.id} y >= 0`).toBeGreaterThanOrEqual(0);
        expect(
          p.y + p.h + (p.axis === 'y' ? p.range : 0),
          `${stageId} platform ${p.id} max y <= pixelHeight`,
        ).toBeLessThanOrEqual(level.pixelHeight);
      }

      // Every SupplyBlock and InvisibleSecretBlock must have Empty clearance directly above & below
      for (let r = 0; r < level.rows; r++) {
        for (let c = 0; c < level.cols; c++) {
          const tile = level.grid.getTile(c, r);
          if (tile === TileType.SupplyBlock || tile === TileType.InvisibleSecretBlock) {
            expect(
              level.grid.getTile(c, r - 1),
              `${stageId} block at (${c},${r}) needs Empty above at (${c},${r - 1})`,
            ).toBe(TileType.Empty);
            expect(
              level.grid.getTile(c, r + 1),
              `${stageId} block at (${c},${r}) needs Empty below at (${c},${r + 1})`,
            ).toBe(TileType.Empty);
          }
        }
      }
    }
  });

  it('enforces boss arena bounds across all boss stages and route_wu DryWellPortal exit clearance for tall heroes', () => {
    for (const stageId of STAGE_IDS) {
      const level = parseLevel(CAMPAIGN_STAGES[stageId]);
      if (level.boss !== null) {
        expect(level.arenaLockX, `${stageId} arenaLockX`).toBe(
          level.pixelWidth - VIEWPORT_WIDTH,
        );
        expect(
          level.arenaLockX!,
          `${stageId} arenaLockX <= boss.arenaMinX`,
        ).toBeLessThanOrEqual(level.boss.arenaMinX);
        expect(
          level.boss.arenaMinX,
          `${stageId} boss.arenaMinX < boss.x`,
        ).toBeLessThan(level.boss.x);
        expect(
          level.boss.x,
          `${stageId} boss.x < boss.arenaMaxX`,
        ).toBeLessThan(level.boss.arenaMaxX);
        expect(
          level.boss.arenaMaxX,
          `${stageId} boss.arenaMaxX < pixelWidth`,
        ).toBeLessThan(level.pixelWidth);
      }
    }

    // route_wu DryWellPortal exit clearance (solid floor + 2-tile tall empty headroom for Lv.2/Lv.3 h=22 hero)
    const wu = parseLevel(CAMPAIGN_STAGES.route_wu);
    const well = findTileCoords(wu, TileType.DryWellPortal);
    expect(well).not.toBeNull();
    for (let col = well!.col + 1; col <= well!.col + 4; col++) {
      expect(wu.grid.getTile(col, 14), `route_wu well exit floor (${col},14)`).toBe(
        TileType.Solid,
      );
    }
    for (let col = well!.col + 2; col <= well!.col + 3; col++) {
      expect(wu.grid.getTile(col, 12), `route_wu well exit headroom (${col},12)`).toBe(
        TileType.Empty,
      );
      expect(wu.grid.getTile(col, 13), `route_wu well exit clearance (${col},13)`).toBe(
        TileType.Empty,
      );
    }
  });
});

describe('World State Machine', () => {
  it('createInitialWorldState starts on title screen with default saveData', () => {
    const world = createInitialWorldState();

    expect(world.screen).toBe('title');
    expect(world.saveData).toEqual(createDefaultSaveData());
    expect(world.events).toEqual([]);
  });

  it('blocks startStage(stage4_luoyang) when stage4Unlocked === false and sets informative banner', () => {
    const initial = createInitialWorldState();
    const blocked = startStage(initial, 'stage4_luoyang', 'wei');

    expect(blocked.screen).not.toBe('playing');
    expect(blocked.screen).toBe(initial.screen);
    expect(typeof blocked.bannerText).toBe('string');
    expect((blocked.bannerText ?? '').trim().length).toBeGreaterThan(0);
  });

  it('allows startStage(stage4_luoyang) when unlocked with any faction and applies sevenStarBoost & imperialShield', () => {
    const unlockedSave = makeUnlockedSave({
      secrets: {
        sevenStarBlade: true,
        imperialSeal: true,
        chainLetter: false,
      },
    });
    const base = createInitialWorldState(unlockedSave);

    for (const faction of ['wei', 'shu', 'wu'] as const) {
      const started = startStage(base, 'stage4_luoyang', faction);
      expect(started.screen).toBe('playing');
      expect(started.stageId).toBe('stage4_luoyang');
      expect(started.faction).toBe(faction);
      expect(started.hero.faction).toBe(faction);
      expect(started.hero.sevenStarBoost).toBe(true);
      expect(started.hero.imperialShield).toBe(true);
    }
  });

  it('togglePause switches playing <-> paused and ignores other screens', () => {
    const titleWorld = createInitialWorldState();
    expect(togglePause(titleWorld).screen).toBe('title');

    const playing = startStage(titleWorld, 'route_wei', 'wei');
    expect(playing.screen).toBe('playing');

    const paused = togglePause(playing);
    expect(paused.screen).toBe('paused');

    const resumed = togglePause(paused);
    expect(resumed.screen).toBe('playing');

    const gameOver: WorldState = { ...playing, screen: 'game_over' };
    expect(togglePause(gameOver).screen).toBe('game_over');

    const stageClear: WorldState = { ...playing, screen: 'stage_clear' };
    expect(togglePause(stageClear).screen).toBe('stage_clear');
  });

  it('stepWorld is pure and acts as a no-op when screen !== playing', () => {
    const snapshot = (w: WorldState): unknown => JSON.parse(JSON.stringify(w));

    const titleWorld = createInitialWorldState();
    const titleSnapshot = snapshot(titleWorld);
    const titleStepped = stepWorld(titleWorld, IDLE_INPUT, FIXED_DT);
    expect(snapshot(titleWorld)).toEqual(titleSnapshot);
    expect(titleStepped.screen).toBe('title');
    expect(titleStepped.stageTimer).toBe(titleWorld.stageTimer);

    const playing = startStage(titleWorld, 'route_wei', 'wei');
    const paused = togglePause(playing);
    const pausedSnapshot = snapshot(paused);
    const pausedStepped = stepWorld(paused, IDLE_INPUT, FIXED_DT);
    expect(snapshot(paused)).toEqual(pausedSnapshot);
    expect(pausedStepped.screen).toBe('paused');
    expect(pausedStepped.hero.body.x).toBe(paused.hero.body.x);

    const playSnapshot = snapshot(playing);
    const nextPlay = stepWorld(playing, IDLE_INPUT, FIXED_DT);
    expect(snapshot(playing)).toEqual(playSnapshot);
    expect(nextPlay.stageTimer).toBeLessThan(playing.stageTimer);
  });

  it('reveals sevenStarBlade on bumping InvisibleSecretBlock in route_wei and collects it on overlap', () => {
    const started = startStage(createInitialWorldState(), 'route_wei', 'wei');
    const block = findTileCoords(started.level, TileType.InvisibleSecretBlock);
    expect(block).not.toBeNull();
    expect(started.secretItem).not.toBeNull();
    expect(started.secretItem?.revealed).toBe(false);

    // Position hero strictly beneath InvisibleSecretBlock moving upward
    const underBlock: WorldState = {
      ...started,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: block!.col * TILE_SIZE + 2,
          y: (block!.row + 1) * TILE_SIZE + 2,
          vx: 0,
          vy: -200,
          grounded: false,
        },
      },
    };

    const bumped = stepWorld(
      underBlock,
      { ...IDLE_INPUT, jumpHeld: true },
      FIXED_DT,
    );
    expect(bumped.secretItem?.revealed).toBe(true);
    expect(bumped.secretItem?.collected).toBe(false);

    // Move hero directly onto the revealed secret collectible
    const ontoSecret: WorldState = {
      ...bumped,
      hero: {
        ...bumped.hero,
        body: {
          ...bumped.hero.body,
          x: bumped.secretItem!.x,
          y: bumped.secretItem!.y,
          vx: 0,
          vy: 0,
        },
      },
    };

    const collected = stepWorld(ontoSecret, IDLE_INPUT, FIXED_DT);
    expect(collected.secretItem?.collected).toBe(true);
    expect(collected.saveData.secrets.sevenStarBlade).toBe(true);
    expect(collected.events).toContain('secret_found');
  });

  it('decrements lives and respawns on Lava overlap, and transitions to game_over on final pitfall', () => {
    const unlocked = createInitialWorldState(makeUnlockedSave());
    const stage4 = startStage(unlocked, 'stage4_luoyang', 'wei');
    const lava = findTileCoords(stage4.level, TileType.Lava);
    expect(lava).not.toBeNull();

    const startLives = stage4.hero.lives;
    expect(startLives).toBeGreaterThan(1);

    // Overlapping Lava decrements lives and respawns hero at heroStart
    const inLava: WorldState = {
      ...stage4,
      hero: {
        ...stage4.hero,
        body: {
          ...stage4.hero.body,
          x: lava!.col * TILE_SIZE + 2,
          y: lava!.row * TILE_SIZE + 2,
          vx: 0,
          vy: 0,
        },
      },
    };

    const afterLava = stepWorld(inLava, IDLE_INPUT, FIXED_DT);
    expect(afterLava.hero.lives).toBe(startLives - 1);
    expect(afterLava.screen).toBe('playing');
    expect(afterLava.hero.body.x).toBe(stage4.level.heroStart.x);
    expect(afterLava.hero.body.y).toBe(stage4.level.heroStart.y);

    // Falling below level with 1 life remaining transitions to game_over
    const lastLifePitfall: WorldState = {
      ...afterLava,
      hero: {
        ...afterLava.hero,
        lives: 1,
        body: {
          ...afterLava.hero.body,
          y: afterLava.level.pixelHeight + 32,
          vy: 120,
        },
      },
    };

    const afterPit = stepWorld(lastLifePitfall, IDLE_INPUT, FIXED_DT);
    expect(afterPit.hero.lives).toBe(0);
    expect(afterPit.screen).toBe('game_over');
    expect(afterPit.events).toContain('game_over');
  });

  it('clears route_wei on touching Flagpole and updates saveData.routesCleared.wei', () => {
    const started = startStage(createInitialWorldState(), 'route_wei', 'wei');
    const flag = findTileCoords(started.level, TileType.Flagpole);
    expect(flag).not.toBeNull();

    const atFlag: WorldState = {
      ...started,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: flag!.col * TILE_SIZE + 2,
          y: flag!.row * TILE_SIZE + 2,
          vx: 0,
          vy: 0,
        },
      },
    };

    const cleared = stepWorld(atFlag, IDLE_INPUT, FIXED_DT);
    expect(cleared.screen).toBe('stage_clear');
    expect(cleared.events).toContain('stage_clear');
    expect(cleared.saveData.routesCleared.wei).toBe(true);
  });

  it('clears stage4_luoyang via BridgeSwitch into victory_normal when missing secrets', () => {
    const saveMissingSecrets = makeUnlockedSave({
      secrets: {
        sevenStarBlade: true,
        imperialSeal: false,
        chainLetter: true,
      },
    });
    const started = startStage(createInitialWorldState(saveMissingSecrets), 'stage4_luoyang', 'shu');
    const bridgeSwitch = findTileCoords(started.level, TileType.BridgeSwitch);
    expect(bridgeSwitch).not.toBeNull();

    const atSwitch: WorldState = {
      ...started,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: bridgeSwitch!.col * TILE_SIZE + 2,
          y: bridgeSwitch!.row * TILE_SIZE + 2,
          vx: 0,
          vy: 0,
        },
      },
    };

    const cleared = stepWorld(atSwitch, IDLE_INPUT, FIXED_DT);
    expect(cleared.boss?.alive).toBe(false);
    expect(cleared.boss?.defeatedBy).toBe('bridge_switch');
    expect(cleared.events).toContain('bridge_cut');
    expect(cleared.events).toContain('boss_defeated');
    expect(cleared.events).toContain('stage_clear');
    expect(cleared.screen).toBe('victory_normal');
    expect(cleared.saveData.stage4Cleared).toBe(true);
    expect(cleared.saveData.trueEndingUnlocked).toBe(false);
  });

  it('clears stage4_luoyang via BridgeSwitch into victory_true when all 3 secrets are collected', () => {
    const saveAllSecrets = makeUnlockedSave({
      secrets: {
        sevenStarBlade: true,
        imperialSeal: true,
        chainLetter: true,
      },
    });
    const started = startStage(createInitialWorldState(saveAllSecrets), 'stage4_luoyang', 'wu');
    const bridgeSwitch = findTileCoords(started.level, TileType.BridgeSwitch);
    expect(bridgeSwitch).not.toBeNull();

    const atSwitch: WorldState = {
      ...started,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: bridgeSwitch!.col * TILE_SIZE + 2,
          y: bridgeSwitch!.row * TILE_SIZE + 2,
          vx: 0,
          vy: 0,
        },
      },
    };

    const cleared = stepWorld(atSwitch, IDLE_INPUT, FIXED_DT);
    expect(cleared.boss?.alive).toBe(false);
    expect(cleared.boss?.defeatedBy).toBe('bridge_switch');
    expect(cleared.events).toContain('bridge_cut');
    expect(cleared.events).toContain('boss_defeated');
    expect(cleared.events).toContain('stage_clear');
    expect(cleared.screen).toBe('victory_true');
    expect(cleared.saveData.stage4Cleared).toBe(true);
    expect(cleared.saveData.trueEndingUnlocked).toBe(true);
  });

  it('regression: no jade_core or beam_core power-ups are pre-spawned before hitting SupplyBlocks across all 4 stages', () => {
    const unlockedBase = createInitialWorldState(makeUnlockedSave());

    for (const stageId of STAGE_IDS) {
      const stageDef = CAMPAIGN_STAGES[stageId];
      const world = startStage(unlockedBase, stageId, stageDef.defaultFaction);
      const preSpawnedUpgrades = world.powerUps.filter(
        (item) => item.kind === 'jade_core' || item.kind === 'beam_core',
      );
      expect(preSpawnedUpgrades).toEqual([]);
    }
  });

  it('regression: ground enemies turn at pitfall ledges and fall under gravity instead of floating over gaps', () => {
    const pitRows = Array.from({ length: LEVEL_HEIGHT_TILES }, (_, r) =>
      r === LEVEL_HEIGHT_TILES - 1
        ? `${'#'.repeat(8)}${'.'.repeat(5)}${'#'.repeat(17)}`
        : '.'.repeat(30),
    );
    const pitLevel = parseLevel(makeSimpleStageDef({ rows: pitRows }));
    const floorTopY = (LEVEL_HEIGHT_TILES - 1) * TILE_SIZE;
    const base = startStage(createInitialWorldState(), 'route_wei', 'wei');

    // Part A: awake patrolling yellow_turban walking left toward pitfall ledge (col 13 -> col 12 pit)
    const ytStats = ENEMY_STATS.yellow_turban;
    const patroller: EnemyEntity = {
      id: 'reg_patrol_ledge',
      kind: 'yellow_turban',
      state: 'patrol',
      x: 13 * TILE_SIZE + 4,
      y: floorTopY - ytStats.h,
      w: ytStats.w,
      h: ytStats.h,
      vx: -ytStats.speed,
      vy: 0,
      facing: -1,
      hp: ytStats.hp,
      alive: true,
      scoreValue: ytStats.scoreValue,
    };

    // Part B: awake xiliang_shield in shell_sliding directly over empty pitfall (col 9)
    const shieldStats = ENEMY_STATS.xiliang_shield;
    const initialShellY = floorTopY - shieldStats.h;
    const slidingShell: EnemyEntity = {
      id: 'reg_shell_pit',
      kind: 'xiliang_shield',
      state: 'shell_sliding',
      x: 9 * TILE_SIZE,
      y: initialShellY,
      w: shieldStats.w,
      h: shieldStats.h,
      vx: SHELL_SLIDE_SPEED,
      vy: 0,
      facing: 1,
      hp: shieldStats.hp,
      alive: true,
      scoreValue: shieldStats.scoreValue,
    };

    let state: WorldState = {
      ...base,
      level: pitLevel,
      cameraX: 0,
      boss: null,
      powerUps: [],
      enemies: [patroller, slidingShell],
      awakeEnemyIds: [patroller.id, slidingShell.id],
    };

    for (let tick = 0; tick < 12; tick++) {
      state = stepWorld(state, IDLE_INPUT, FIXED_DT);
    }

    const updatedPatroller = state.enemies.find((e) => e.id === patroller.id);
    expect(updatedPatroller).toBeDefined();
    expect(updatedPatroller!.vx).toBeGreaterThan(0);
    expect(updatedPatroller!.x).toBeGreaterThanOrEqual(13 * TILE_SIZE);

    const updatedShell = state.enemies.find((e) => e.id === slidingShell.id);
    expect(updatedShell).toBeDefined();
    expect(updatedShell!.y).toBeGreaterThan(initialShellY);
  });

  it('regression: boss does not step or fire projectiles before player camera reaches boss', () => {
    let state = startStage(createInitialWorldState(), 'route_shu', 'shu');
    expect(state.boss).not.toBeNull();
    expect(state.boss!.x).toBeGreaterThan(1100);
    expect(state.cameraX).toBe(0);

    const initialBossX = state.boss!.x;
    for (let tick = 0; tick < 180; tick++) {
      state = stepWorld(state, IDLE_INPUT, FIXED_DT);
    }

    expect(state.cameraX).toBe(0);
    expect(state.projectiles).toHaveLength(0);
    expect(state.boss!.x).toBe(initialBossX);
  });

  it('regression: picking up jade_core or beam_core sets descriptive bannerText for the player', () => {
    const base = startStage(createInitialWorldState(), 'route_wei', 'wei');
    const cleanBase: WorldState = {
      ...base,
      bannerText: null,
      bannerTimer: 0,
    };

    const jadeCore: PowerUpEntity = {
      id: 'reg_jade_core',
      kind: 'jade_core',
      x: cleanBase.hero.body.x,
      y: cleanBase.hero.body.y,
      w: 12,
      h: 12,
      vx: 0,
      vy: 0,
      collected: false,
    };
    const afterJade = stepWorld(
      { ...cleanBase, powerUps: [jadeCore] },
      IDLE_INPUT,
      FIXED_DT,
    );
    expect(afterJade.bannerText).not.toBeNull();
    expect(afterJade.bannerText!).toMatch(/機甲|裝甲/);
    expect(afterJade.bannerTimer).toBeGreaterThan(0);

    const beamCore: PowerUpEntity = {
      id: 'reg_beam_core',
      kind: 'beam_core',
      x: cleanBase.hero.body.x,
      y: cleanBase.hero.body.y,
      w: 12,
      h: 12,
      vx: 0,
      vy: 0,
      collected: false,
    };
    const afterBeam = stepWorld(
      { ...cleanBase, powerUps: [beamCore] },
      IDLE_INPUT,
      FIXED_DT,
    );
    expect(afterBeam.bannerText).not.toBeNull();
    expect(afterBeam.bannerText!).toContain('光束');
    expect(afterBeam.bannerTimer).toBeGreaterThan(0);
  });

  it('regression: dying with remaining lives resets bumped ? SupplyBlocks, spawned power-ups, enemies, and boss on respawn while preserving lives, score, and collected secrets', () => {
    const started = startStage(createInitialWorldState(), 'route_shu', 'shu');
    const block = findTileCoords(started.level, TileType.SupplyBlock);
    expect(block).not.toBeNull();
    expect(started.enemies.length).toBeGreaterThan(0);
    expect(started.boss).not.toBeNull();

    // Position hero directly beneath the ? SupplyBlock moving upward and step until bumped
    let state: WorldState = {
      ...started,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: block!.col * TILE_SIZE + 2,
          y: (block!.row + 1) * TILE_SIZE + 2,
          vx: 0,
          vy: -250,
          grounded: false,
        },
      },
    };

    for (let tick = 0; tick < 5; tick++) {
      state = stepWorld(state, { ...IDLE_INPUT, jumpHeld: true }, FIXED_DT);
      if (state.level.grid.getTile(block!.col, block!.row) === TileType.UsedBlock) {
        break;
      }
    }

    expect(state.level.grid.getTile(block!.col, block!.row)).toBe(TileType.UsedBlock);
    expect(state.powerUps.some((p) => p.kind === 'jade_core')).toBe(true);

    // Mutate stage progress: kill one enemy, damage boss, award score, mark secret collected
    const beforeDeath: WorldState = {
      ...state,
      saveData: {
        ...state.saveData,
        secrets: { ...state.saveData.secrets, chainLetter: true },
      },
      hero: {
        ...state.hero,
        score: 1200,
        body: {
          ...state.hero.body,
          y: state.level.pixelHeight + 20,
          vy: 120,
        },
      },
      enemies: state.enemies.map((e, idx) => (idx === 0 ? { ...e, alive: false } : e)),
      boss: state.boss ? { ...state.boss, hp: state.boss.maxHp - 2 } : null,
    };

    const afterRespawn = stepWorld(beforeDeath, IDLE_INPUT, FIXED_DT);

    expect(afterRespawn.screen).toBe('playing');
    expect(afterRespawn.hero.alive).toBe(true);
    expect(afterRespawn.hero.lives).toBe(2);
    expect(afterRespawn.hero.score).toBe(1200);
    expect(afterRespawn.saveData.secrets.chainLetter).toBe(true);
    expect(afterRespawn.level.grid.getTile(block!.col, block!.row)).toBe(TileType.SupplyBlock);
    expect(
      afterRespawn.powerUps.filter((p) => p.kind === 'jade_core' || p.kind === 'beam_core'),
    ).toEqual([]);
    expect(afterRespawn.enemies.every((e) => e.alive)).toBe(true);
    expect(afterRespawn.awakeEnemyIds).toEqual([]);
    expect(afterRespawn.boss?.hp).toBe(afterRespawn.boss?.maxHp);
  });

  it('stepWorld Lv.3 hover integration: airborne Lv.3 holding jumpHeld hovers, lifts/caps vy, drains hoverFuel, and recharges on landing', () => {
    const flatLevel = parseLevel(makeSimpleStageDef());
    const base = startStage(createInitialWorldState(), 'route_wei', 'wei');
    let state: WorldState = {
      ...base,
      level: flatLevel,
      enemies: [],
      awakeEnemyIds: [],
      boss: null,
      powerUps: [],
      hero: {
        ...base.hero,
        tier: 3,
        hoverFuel: HERO_MAX_HOVER_FUEL,
        isHovering: false,
        body: {
          ...base.hero.body,
          x: 64,
          y: 120,
          vx: 0,
          vy: 80,
          grounded: false,
        },
      },
    };

    for (let tick = 0; tick < 5; tick++) {
      state = stepWorld(state, { ...IDLE_INPUT, jumpHeld: true }, FIXED_DT);
    }

    expect(state.hero.isHovering).toBe(true);
    expect(state.hero.body.vy).toBeLessThanOrEqual(HERO_HOVER_VY + 20);
    expect(state.hero.body.vy).toBeLessThan(0);
    expect(state.hero.hoverFuel).toBeLessThan(HERO_MAX_HOVER_FUEL);

    // Release jump and let hero land on the ground
    for (let tick = 0; tick < 120 && !state.hero.body.grounded; tick++) {
      state = stepWorld(state, IDLE_INPUT, FIXED_DT);
    }

    expect(state.hero.body.grounded).toBe(true);
    expect(state.hero.isHovering).toBe(false);
    expect(state.hero.hoverFuel).toBe(HERO_MAX_HOVER_FUEL);
  });

  it('stepWorld charge shot & piercing wave: holding actionHeld for 0.9s then releasing spawns charged_super_wave, sets bannerText, and kills 2 lined-up enemies', () => {
    const flatLevel = parseLevel(makeSimpleStageDef());
    const floorTopY = (LEVEL_HEIGHT_TILES - 1) * TILE_SIZE;
    const base = startStage(createInitialWorldState(), 'route_wei', 'wei');
    const ytStats = ENEMY_STATS.yellow_turban;

    const enemy1: EnemyEntity = {
      id: 'pierce_e1',
      kind: 'yellow_turban',
      state: 'patrol',
      x: 130,
      y: floorTopY - ytStats.h,
      w: ytStats.w,
      h: ytStats.h,
      vx: -ytStats.speed,
      vy: 0,
      facing: -1,
      hp: ytStats.hp,
      alive: true,
      scoreValue: ytStats.scoreValue,
    };
    const enemy2: EnemyEntity = {
      id: 'pierce_e2',
      kind: 'yellow_turban',
      state: 'patrol',
      x: 170,
      y: floorTopY - ytStats.h,
      w: ytStats.w,
      h: ytStats.h,
      vx: -ytStats.speed,
      vy: 0,
      facing: -1,
      hp: ytStats.hp,
      alive: true,
      scoreValue: ytStats.scoreValue,
    };

    let state: WorldState = {
      ...base,
      level: flatLevel,
      cameraX: 0,
      boss: null,
      powerUps: [],
      bannerText: null,
      bannerTimer: 0,
      enemies: [enemy1, enemy2],
      awakeEnemyIds: [enemy1.id, enemy2.id],
      hero: {
        ...base.hero,
        chargeTimer: 0,
        body: {
          ...base.hero.body,
          x: 32,
          y: floorTopY - HERO_HITBOX_LV1.h,
          vx: 0,
          vy: 0,
          facing: 1,
          grounded: true,
        },
      },
    };

    // Hold actionHeld for >= 0.9s using 0.1s steps (each clamped to MAX_DT = 0.05s => 19 * 0.05 = 0.95s)
    for (let step = 0; step < 19; step++) {
      state = stepWorld(state, { ...IDLE_INPUT, actionHeld: true }, 0.1);
    }

    // Release actionHeld to fire charged_super_wave
    state = stepWorld(state, IDLE_INPUT, FIXED_DT);

    const superWave = state.projectiles.find((p) => p.kind === 'charged_super_wave');
    expect(superWave).toBeDefined();
    expect(superWave!.piercing).toBe(true);
    expect(state.bannerText).toBe('無雙必殺！');

    // Advance until the piercing wave travels across both lined-up enemies
    for (let tick = 0; tick < 45; tick++) {
      state = stepWorld(state, IDLE_INPUT, FIXED_DT);
      if (state.enemies.every((e) => !e.alive)) {
        break;
      }
    }

    const e1After = state.enemies.find((e) => e.id === enemy1.id);
    const e2After = state.enemies.find((e) => e.id === enemy2.id);
    expect(e1After?.alive).toBe(false);
    expect(e2After?.alive).toBe(false);
  });

  it('regression: route_wu DryWellPortal has clear open sky directly above it and collecting secrets sets descriptive bannerText', () => {
    const wuLevel = parseLevel(CAMPAIGN_STAGES.route_wu);
    const well = findTileCoords(wuLevel, TileType.DryWellPortal);
    expect(well).not.toBeNull();

    for (let r = 0; r < well!.row; r++) {
      expect(wuLevel.grid.getTile(well!.col, r)).toBe(TileType.Empty);
    }

    const started = startStage(createInitialWorldState(), 'route_wu', 'wu');
    expect(started.secretItem).not.toBeNull();
    expect(started.secretItem!.id).toBe('imperialSeal');

    const ontoSecret: WorldState = {
      ...started,
      bannerText: null,
      bannerTimer: 0,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: started.secretItem!.x,
          y: started.secretItem!.y,
          vx: 0,
          vy: 0,
        },
      },
    };

    const afterSecret = stepWorld(ontoSecret, IDLE_INPUT, FIXED_DT);
    expect(afterSecret.secretItem?.collected).toBe(true);
    expect(afterSecret.bannerText).not.toBeNull();
    expect(afterSecret.bannerText!).toContain('玉璽');
    expect(afterSecret.bannerTimer).toBeGreaterThan(0);
  });

  it('pressing down on route_wu DryWellPortal enters underground well bonus room with coins & Imperial Seal, and exiting returns hero to surface beside well', () => {
    const started = startStage(createInitialWorldState(), 'route_wu', 'wu');
    const well = findTileCoords(started.level, TileType.DryWellPortal);
    expect(well).not.toBeNull();

    // Position hero on the DryWellPortal tile and press down
    const onWell: WorldState = {
      ...started,
      bannerText: null,
      bannerTimer: 0,
      hero: {
        ...started.hero,
        body: {
          ...started.hero.body,
          x: well!.col * TILE_SIZE + 2,
          y: well!.row * TILE_SIZE,
          vx: 0,
          vy: 0,
          grounded: true,
        },
      },
    };

    const inBonus = stepWorld(onWell, { ...IDLE_INPUT, down: true }, FIXED_DT);
    expect(inBonus.inBonusRoom).toBe(true);
    expect(inBonus.powerUps.length).toBeGreaterThanOrEqual(8);
    expect(inBonus.secretItem).not.toBeNull();
    expect(inBonus.secretItem?.id).toBe('imperialSeal');
    expect(inBonus.bannerText).not.toBeNull();
    expect(inBonus.bannerText!).toContain('井底');

    // Collect the Imperial Seal inside the underground bonus room
    const ontoBonusSeal: WorldState = {
      ...inBonus,
      hero: {
        ...inBonus.hero,
        body: {
          ...inBonus.hero.body,
          x: inBonus.secretItem!.x,
          y: inBonus.secretItem!.y,
          vx: 0,
          vy: 0,
        },
      },
    };
    const afterSeal = stepWorld(ontoBonusSeal, IDLE_INPUT, FIXED_DT);
    expect(afterSeal.saveData.secrets.imperialSeal).toBe(true);

    // Find the right-side exit DryWellPortal inside the bonus room
    let exitPortal: { col: number; row: number } | null = null;
    for (let r = 0; r < afterSeal.level.rows; r++) {
      for (let c = 0; c < afterSeal.level.cols; c++) {
        if (afterSeal.level.grid.getTile(c, r) === TileType.DryWellPortal) {
          if (!exitPortal || c > exitPortal.col) {
            exitPortal = { col: c, row: r };
          }
        }
      }
    }
    expect(exitPortal).not.toBeNull();

    // Overlap hero with the right-side exit DryWellPortal to return to surface beside well
    const atExitPortal: WorldState = {
      ...afterSeal,
      hero: {
        ...afterSeal.hero,
        body: {
          ...afterSeal.hero.body,
          x: exitPortal!.col * TILE_SIZE + 2,
          y: exitPortal!.row * TILE_SIZE,
          vx: 0,
          vy: 0,
        },
      },
    };

    const exited = stepWorld(atExitPortal, IDLE_INPUT, FIXED_DT);
    expect(exited.inBonusRoom).toBe(false);
    expect(exited.hero.body.x).toBeGreaterThan(well!.col * TILE_SIZE);
    expect(exited.saveData.secrets.imperialSeal).toBe(true);
  });
});
