/**
 * Pure deterministic World State Machine and 12-step simulation pipeline (M3).
 */

import { aabbOverlap, clampDt, stepPhysicsBody } from '../engine/physics';
import {
  createDefaultSaveData,
  hasAllSecrets,
  recordRouteClear,
  recordSecretFound,
} from '../engine/storage';
import {
  PHYSICS,
  TILE_SIZE,
  TileType,
  type AABB,
  type FactionId,
  type InputState,
  type SaveData,
  type TileGridReader,
} from '../engine/types';
import {
  applyDiaoChanInteraction,
  createBoss,
  damageBoss,
  stepBoss,
  triggerBridgeSwitchDefeat,
} from './boss';
import {
  createCompanionSquad,
  stepCompanionSquad,
  triggerCompanionAttacks,
} from './companions';
import {
  applyHeroDamage,
  applyHeroPowerUp,
  createHero,
  resolveHeroEnemyCollision,
  stepHeroCharge,
  stepHeroHover,
  stepSlidingShellVsEnemies,
  triggerHeroAttack,
} from './entities';
import {
  ENEMY_STATS,
  HERO_HITBOX_LV1,
  HERO_INVULN_DURATION,
  HERO_MAX_HOVER_FUEL,
  type CompanionSquadState,
  type EnemyEntity,
  type EnemyKind,
  type HeroState,
  type PowerUpEntity,
  type Projectile,
} from './gameTypes';
import { computeCameraX, createTileGridReader, parseLevel, shouldWakeEnemy } from './level';
import { CAMPAIGN_STAGES } from './levels/campaign';
import {
  BRIDGE_SWITCH_SCORE,
  CRACKED_BRICK_SCORE,
  DIAOCHAN_HITBOX,
  SECRET_COLLECTIBLE_HITBOX,
  SECRET_COLLECTIBLE_SCORE,
  STAGE_TIME_LIMIT,
  STAGE_TO_ROUTE,
  type BonusSavedSurface,
  type BossState,
  type DiaoChanNpcState,
  type GameScreen,
  type MovingPlatformState,
  type ParsedLevel,
  type SecretCollectible,
  type StageId,
  type WorldEvent,
  type WorldState,
} from './worldTypes';

const EDGE_EPS = 1e-6;
const TIMER_EPS = 1e-9;

function tickTimer(timer: number, stepDt: number): number {
  const next = timer - stepDt;
  return next <= TIMER_EPS ? 0 : next;
}

function isSolidTile(tile: TileType): boolean {
  return (
    tile === TileType.Solid ||
    tile === TileType.CrackedBrick ||
    tile === TileType.SupplyBlock ||
    tile === TileType.UsedBlock
  );
}

function cloneSaveData(data: Readonly<SaveData>): SaveData {
  return {
    ...data,
    routesCleared: { ...data.routesCleared },
    secrets: { ...data.secrets },
  };
}

function cloneHero(hero: Readonly<HeroState>): HeroState {
  return {
    ...hero,
    body: { ...hero.body },
  };
}

function cloneSquad(squad: Readonly<CompanionSquadState>): CompanionSquadState {
  return {
    faction: squad.faction,
    trail: squad.trail.map((s) => ({ ...s })),
    units: [{ ...squad.units[0] }, { ...squad.units[1] }],
  };
}

function cloneLevel(level: Readonly<ParsedLevel>): ParsedLevel {
  const tiles = level.tiles.slice();
  return {
    ...level,
    tiles,
    grid: createTileGridReader(level.cols, level.rows, tiles),
    heroStart: { ...level.heroStart },
    secretPos: level.secretPos ? { ...level.secretPos } : null,
    enemies: level.enemies.map((e) => ({ ...e })),
    platforms: level.platforms.map((p) => ({ ...p })),
    powerUps: level.powerUps.map((p) => ({ ...p })),
    boss: level.boss ? { ...level.boss } : null,
    diaoChan: level.diaoChan ? { ...level.diaoChan } : null,
  };
}

function cloneBonusSavedSurface(saved: Readonly<BonusSavedSurface>): BonusSavedSurface {
  return {
    level: cloneLevel(saved.level),
    enemies: saved.enemies.map((e) => ({ ...e })),
    awakeEnemyIds: saved.awakeEnemyIds.slice(),
    boss: saved.boss ? { ...saved.boss } : null,
    powerUps: saved.powerUps.map((p) => ({ ...p })),
    platforms: saved.platforms.map((p) => ({ ...p })),
    returnX: saved.returnX,
    returnY: saved.returnY,
  };
}

function cloneWorld(world: Readonly<WorldState>): WorldState {
  return {
    ...world,
    saveData: cloneSaveData(world.saveData),
    level: cloneLevel(world.level),
    hero: cloneHero(world.hero),
    companions: cloneSquad(world.companions),
    enemies: world.enemies.map((e) => ({ ...e })),
    awakeEnemyIds: world.awakeEnemyIds.slice(),
    boss: world.boss ? { ...world.boss } : null,
    diaoChan: world.diaoChan ? { ...world.diaoChan } : null,
    projectiles: world.projectiles.map((p) => ({ ...p })),
    powerUps: world.powerUps.map((p) => ({ ...p })),
    secretItem: world.secretItem ? { ...world.secretItem } : null,
    platforms: world.platforms.map((p) => ({ ...p })),
    events: world.events.slice(),
    activeMeleeHitbox: world.activeMeleeHitbox ? { ...world.activeMeleeHitbox } : null,
    inBonusRoom: world.inBonusRoom ?? false,
    bonusSavedSurface: world.bonusSavedSurface
      ? cloneBonusSavedSurface(world.bonusSavedSurface)
      : null,
  };
}

function createEnemyEntity(id: string, kind: EnemyKind, x: number, y: number): EnemyEntity {
  const stats = ENEMY_STATS[kind];
  return {
    id,
    kind,
    state: 'patrol',
    x,
    y,
    w: stats.w,
    h: stats.h,
    vx: -stats.speed,
    vy: 0,
    facing: -1,
    hp: stats.hp,
    alive: true,
    scoreValue: stats.scoreValue,
  };
}

function setLevelTile(level: ParsedLevel, col: number, row: number, tile: TileType): void {
  if (col < 0 || row < 0 || col >= level.cols || row >= level.rows) {
    return;
  }
  level.tiles[row * level.cols + col] = tile;
}

function findOverlappedTile(
  box: AABB,
  grid: TileGridReader,
  target: TileType,
): { col: number; row: number } | null {
  const minCol = Math.floor((box.x + EDGE_EPS) / TILE_SIZE);
  const maxCol = Math.floor((box.x + box.w - EDGE_EPS) / TILE_SIZE);
  const minRow = Math.floor((box.y + EDGE_EPS) / TILE_SIZE);
  const maxRow = Math.floor((box.y + box.h - EDGE_EPS) / TILE_SIZE);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      if (grid.getTile(col, row) === target) {
        return { col, row };
      }
    }
  }
  return null;
}

function overlapsTileType(box: AABB, grid: TileGridReader, target: TileType): boolean {
  return findOverlappedTile(box, grid, target) !== null;
}

function buildUndergroundWellBonusRoom(alreadyCollectedSeal: boolean): {
  level: ParsedLevel;
  powerUps: PowerUpEntity[];
  secretItem: SecretCollectible;
} {
  const cols = 28;
  const rows = 15;
  const grid: string[][] = Array.from({ length: rows }, () => Array<string>(cols).fill('.'));

  // Enclosed underground stone chamber (ceiling, floor, left & right walls)
  for (let c = 0; c < cols; c++) {
    grid[0][c] = '#';
    grid[rows - 1][c] = '#';
  }
  for (let r = 0; r < rows; r++) {
    grid[r][0] = '#';
    grid[r][cols - 1] = '#';
  }

  // Stepped treasure altar in the center
  for (let c = 10; c <= 17; c++) grid[13][c] = '#';
  for (let c = 11; c <= 16; c++) grid[12][c] = '#';
  for (let c = 12; c <= 15; c++) grid[11][c] = '#';

  // Right-side exit DryWellPortal leading back to the surface
  grid[13][24] = 'W';

  const secretPos = { x: 13 * TILE_SIZE + 6, y: 10 * TILE_SIZE + 2 };

  // 10 golden energy_orb coins arranged along the chamber & arching over the altar
  const coinCoords: ReadonlyArray<readonly [number, number]> = [
    [5, 13],
    [6, 12],
    [7, 11],
    [8, 11],
    [11, 10],
    [12, 9],
    [15, 9],
    [16, 10],
    [19, 11],
    [21, 13],
  ];
  const powerUps: PowerUpEntity[] = coinCoords.map(([c, r], idx) => ({
    id: `bonus-well-orb-${idx + 1}`,
    kind: 'energy_orb',
    x: c * TILE_SIZE + 2,
    y: r * TILE_SIZE + 2,
    w: 12,
    h: 12,
    vx: 0,
    vy: 0,
    collected: false,
  }));

  const level = parseLevel({
    id: 'route_wu',
    title: '汜水關・井底秘室',
    defaultFaction: 'wu',
    theme: 'night_fortress',
    rows: grid.map((row) => row.join('')),
    heroStart: { x: 3 * TILE_SIZE, y: 14 * TILE_SIZE - HERO_HITBOX_LV1.h },
    arenaLockX: null,
    secretId: 'imperialSeal',
    secretPos,
    secretRequiresReveal: false,
    enemies: [],
    platforms: [],
    powerUps: [],
    boss: null,
    diaoChan: null,
  });

  const secretItem: SecretCollectible = {
    id: 'imperialSeal',
    x: secretPos.x,
    y: secretPos.y,
    w: SECRET_COLLECTIBLE_HITBOX.w,
    h: SECRET_COLLECTIBLE_HITBOX.h,
    collected: alreadyCollectedSeal,
    revealed: true,
  };

  return { level, powerUps, secretItem };
}

function overlapsSolidTile(box: AABB, grid: TileGridReader): boolean {
  const minCol = Math.floor((box.x + EDGE_EPS) / TILE_SIZE);
  const maxCol = Math.floor((box.x + box.w - EDGE_EPS) / TILE_SIZE);
  const minRow = Math.floor((box.y + EDGE_EPS) / TILE_SIZE);
  const maxRow = Math.floor((box.y + box.h - EDGE_EPS) / TILE_SIZE);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      if (isSolidTile(grid.getTile(col, row))) {
        return true;
      }
    }
  }
  return false;
}

function updateHighScore(saveData: SaveData, score: number): SaveData {
  if (Number.isFinite(score) && score > saveData.highScore) {
    return {
      ...saveData,
      routesCleared: { ...saveData.routesCleared },
      secrets: { ...saveData.secrets },
      highScore: score,
    };
  }
  return saveData;
}

function buildStageWorld(
  stageId: StageId,
  faction: FactionId,
  saveData: SaveData,
  screen: GameScreen,
): WorldState {
  const level = parseLevel(CAMPAIGN_STAGES[stageId]);
  const hero = createHero(faction, level.heroStart.x, level.heroStart.y, {
    sevenStarBoost: saveData.secrets.sevenStarBlade,
    imperialShield: saveData.secrets.imperialSeal,
  });
  const companions = createCompanionSquad(faction, level.heroStart.x, level.heroStart.y);
  const enemies = level.enemies.map((e) => createEnemyEntity(e.id, e.kind, e.x, e.y));
  const boss: BossState | null = level.boss
    ? createBoss(
        level.boss.id,
        level.boss.x,
        level.boss.y,
        level.boss.arenaMinX,
        level.boss.arenaMaxX,
      )
    : null;
  const diaoChan: DiaoChanNpcState | null = level.diaoChan
    ? {
        x: level.diaoChan.x,
        y: level.diaoChan.y,
        w: DIAOCHAN_HITBOX.w,
        h: DIAOCHAN_HITBOX.h,
        triggered: false,
        trueChainActivated: false,
      }
    : null;
  const powerUps: PowerUpEntity[] = level.powerUps.map((p) => ({
    id: p.id,
    kind: p.kind,
    x: p.x,
    y: p.y,
    w: 12,
    h: 12,
    vx: 0,
    vy: 0,
    collected: false,
  }));
  const secretItem: SecretCollectible | null =
    level.secretId !== null && level.secretPos !== null
      ? {
          id: level.secretId,
          x: level.secretPos.x,
          y: level.secretPos.y,
          w: SECRET_COLLECTIBLE_HITBOX.w,
          h: SECRET_COLLECTIBLE_HITBOX.h,
          collected: false,
          revealed: !level.secretRequiresReveal,
        }
      : null;
  const platforms: MovingPlatformState[] = level.platforms.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    dx: 0,
    dy: 0,
    originX: p.x,
    originY: p.y,
    axis: p.axis,
    range: p.range,
    speed: p.speed,
    direction: 1,
  }));

  return {
    screen,
    stageId,
    faction,
    saveData: cloneSaveData(saveData),
    level,
    hero,
    companions,
    enemies,
    awakeEnemyIds: [],
    boss,
    diaoChan,
    projectiles: [],
    powerUps,
    secretItem,
    platforms,
    cameraX: 0,
    stageTimer: STAGE_TIME_LIMIT,
    events: [],
    bannerText: null,
    bannerTimer: 0,
    nextEntitySeq: 1,
    activeMeleeHitbox: null,
    inBonusRoom: false,
    bonusSavedSurface: null,
  };
}

/** Create the initial title-screen WorldState with optional injected SaveData. */
export function createInitialWorldState(saveData?: SaveData): WorldState {
  const safeSave = saveData ? cloneSaveData(saveData) : createDefaultSaveData();
  return buildStageWorld('route_wei', 'wei', safeSave, 'title');
}

/** Start a campaign stage with the chosen faction, enforcing the Stage 4 unlock gate. */
export function startStage(
  world: Readonly<WorldState>,
  stageId: StageId,
  faction: FactionId,
): WorldState {
  if (stageId === 'stage4_luoyang' && !world.saveData.stage4Unlocked) {
    const blocked = cloneWorld(world);
    blocked.bannerText = '請先通關魏、蜀、吳三條路線以解鎖洛陽決戰！';
    blocked.bannerTimer = 2.5;
    return blocked;
  }

  return buildStageWorld(stageId, faction, world.saveData, 'playing');
}

/** Toggle screen between 'playing' and 'paused'; ignores all other screens. */
export function togglePause(world: Readonly<WorldState>): WorldState {
  const next = cloneWorld(world);
  if (next.screen === 'playing') {
    next.screen = 'paused';
  } else if (next.screen === 'paused') {
    next.screen = 'playing';
  }
  return next;
}

/**
 * Advance the entire world simulation by one pure deterministic tick.
 * Acts as a pure no-op when screen !== 'playing'.
 */
export function stepWorld(
  world: Readonly<WorldState>,
  input: InputState,
  dt: number,
): WorldState {
  if (world.screen !== 'playing') {
    return cloneWorld(world);
  }

  const stepDt = clampDt(dt);
  if (stepDt === 0) {
    return cloneWorld(world);
  }

  const state = cloneWorld(world);
  const events: WorldEvent[] = [];
  state.events = events;
  state.activeMeleeHitbox = null;

  const allocId = (prefix: string): string => `${prefix}-${state.nextEntitySeq++}`;

  // Tick HUD/banner & stage timer
  if (state.bannerTimer > 0) {
    state.bannerTimer = tickTimer(state.bannerTimer, stepDt);
    if (state.bannerTimer === 0) {
      state.bannerText = null;
    }
  }
  state.stageTimer = tickTimer(state.stageTimer, stepDt);

  // Tick hero action/invuln timers
  state.hero.invulnTimer = tickTimer(state.hero.invulnTimer, stepDt);
  state.hero.attackTimer = tickTimer(state.hero.attackTimer, stepDt);
  state.hero.attackCooldown = tickTimer(state.hero.attackCooldown, stepDt);

  // 1. Advance moving platforms
  for (let i = 0; i < state.platforms.length; i++) {
    const p = state.platforms[i];
    const prevX = p.x;
    const prevY = p.y;
    if (p.axis === 'x') {
      let nextX = p.x + p.direction * p.speed * stepDt;
      const maxX = p.originX + p.range;
      if (nextX >= maxX) {
        nextX = maxX;
        p.direction = -1;
      } else if (nextX <= p.originX) {
        nextX = p.originX;
        p.direction = 1;
      }
      p.x = nextX;
    } else {
      let nextY = p.y + p.direction * p.speed * stepDt;
      const maxY = p.originY + p.range;
      if (nextY >= maxY) {
        nextY = maxY;
        p.direction = -1;
      } else if (nextY <= p.originY) {
        nextY = p.originY;
        p.direction = 1;
      }
      p.y = nextY;
    }
    p.dx = p.x - prevX;
    p.dy = p.y - prevY;
  }

  // 2. Hero physics step & Lv.3 thruster hover
  const prevHeroFeet = state.hero.body.y + state.hero.body.h;
  const phys = stepPhysicsBody(state.hero.body, input, state.level.grid, state.platforms, stepDt);
  state.hero.body = phys.body;
  if (phys.jumped) {
    events.push('jump');
  }
  state.hero = stepHeroHover(
    state.hero,
    { jumpPressed: input.jumpPressed && !phys.jumped, jumpHeld: input.jumpHeld },
    stepDt,
  );

  // Clamp hero horizontally within level bounds
  if (state.hero.body.x < 0) {
    state.hero.body.x = 0;
    state.hero.body.vx = 0;
  } else if (state.hero.body.x > state.level.pixelWidth - state.hero.body.w) {
    state.hero.body.x = state.level.pixelWidth - state.hero.body.w;
    state.hero.body.vx = 0;
  }

  // 3. Ceiling tile bump resolution
  if (phys.hitCeilingTile !== null) {
    const { col, row, tileType } = phys.hitCeilingTile;
    if (tileType === TileType.CrackedBrick) {
      setLevelTile(state.level, col, row, TileType.Empty);
      state.hero.score += CRACKED_BRICK_SCORE;
    } else if (tileType === TileType.SupplyBlock) {
      setLevelTile(state.level, col, row, TileType.UsedBlock);
      state.powerUps.push({
        id: allocId('pu'),
        kind: state.hero.tier === 1 ? 'jade_core' : 'beam_core',
        x: col * TILE_SIZE + 2,
        y: (row - 1) * TILE_SIZE + 2,
        w: 12,
        h: 12,
        vx: 0,
        vy: 0,
        collected: false,
      });
    } else if (tileType === TileType.InvisibleSecretBlock) {
      setLevelTile(state.level, col, row, TileType.UsedBlock);
      if (state.secretItem !== null && !state.secretItem.revealed && !state.secretItem.collected) {
        state.secretItem.revealed = true;
      }
    }
  }

  // 4. Companion trail & hero/companion attacks
  state.companions = stepCompanionSquad(
    state.companions,
    { x: state.hero.body.x, y: state.hero.body.y, facing: state.hero.body.facing },
    stepDt,
  );
  if (input.actionPressed) {
    const atk = triggerHeroAttack(state.hero, () => allocId('proj'));
    state.hero = atk.hero;
    if (atk.meleeHitbox !== null) {
      state.activeMeleeHitbox = atk.meleeHitbox;
      events.push('attack');
    }
    if (atk.projectile !== null) {
      state.projectiles.push(atk.projectile);
    }
    const compAtk = triggerCompanionAttacks(state.companions, () => allocId('proj'));
    state.companions = compAtk.squad;
    for (let i = 0; i < compAtk.projectiles.length; i++) {
      state.projectiles.push(compAtk.projectiles[i]);
    }
  }
  const chargeRes = stepHeroCharge(state.hero, input, stepDt, () => allocId('proj'));
  state.hero = chargeRes.hero;
  if (chargeRes.superProjectile !== null) {
    state.projectiles.push(chargeRes.superProjectile);
    events.push('attack');
    state.bannerText = '無雙必殺！';
    state.bannerTimer = 0.9;
  }

  // 5. Enemy wake, patrol & sliding shell sweeps
  const awakeSet = new Set(state.awakeEnemyIds);
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (!enemy.alive) {
      continue;
    }
    if (!awakeSet.has(enemy.id) && shouldWakeEnemy(enemy.x, state.cameraX)) {
      awakeSet.add(enemy.id);
      state.awakeEnemyIds.push(enemy.id);
    }
    if (!awakeSet.has(enemy.id)) {
      continue;
    }
    if (enemy.vx !== 0) {
      const nextX = enemy.x + enemy.vx * stepDt;
      const testBox: AABB = { x: nextX, y: enemy.y, w: enemy.w, h: enemy.h };
      if (
        nextX < 0 ||
        nextX > state.level.pixelWidth - enemy.w ||
        overlapsSolidTile(testBox, state.level.grid)
      ) {
        enemy.vx = -enemy.vx;
        enemy.facing = enemy.vx >= 0 ? 1 : -1;
      } else if (enemy.kind !== 'jet_trooper' && enemy.state === 'patrol') {
        const isSupported = overlapsSolidTile(
          { x: enemy.x, y: enemy.y + enemy.h, w: enemy.w, h: 1 },
          state.level.grid,
        );
        const leadCol = Math.floor((enemy.vx > 0 ? nextX + enemy.w - 1 : nextX) / TILE_SIZE);
        const footRow = Math.floor((enemy.y + enemy.h + 1) / TILE_SIZE);
        if (isSupported && !isSolidTile(state.level.grid.getTile(leadCol, footRow))) {
          enemy.vx = -enemy.vx;
          enemy.facing = enemy.vx >= 0 ? 1 : -1;
        } else {
          enemy.x = nextX;
        }
      } else {
        enemy.x = nextX;
      }
    }
    if (enemy.kind !== 'jet_trooper') {
      enemy.vy = Math.min(enemy.vy + PHYSICS.GRAVITY * stepDt, PHYSICS.MAX_FALL_SPEED);
      const nextY = enemy.y + enemy.vy * stepDt;
      const vertBox: AABB = { x: enemy.x, y: nextY, w: enemy.w, h: enemy.h };
      if (enemy.vy >= 0 && overlapsSolidTile(vertBox, state.level.grid)) {
        const floorRow = Math.floor((nextY + enemy.h - EDGE_EPS) / TILE_SIZE);
        enemy.y = floorRow * TILE_SIZE - enemy.h;
        enemy.vy = 0;
      } else {
        enemy.y = nextY;
      }
      if (enemy.y > state.level.pixelHeight + TILE_SIZE) {
        enemy.alive = false;
      }
    }
  }

  for (let i = 0; i < state.enemies.length; i++) {
    const shell = state.enemies[i];
    if (!shell.alive || shell.kind !== 'xiliang_shield' || shell.state !== 'shell_sliding') {
      continue;
    }
    const sweep = stepSlidingShellVsEnemies(shell, state.enemies);
    for (let k = 0; k < sweep.killedIds.length; k++) {
      const targetId = sweep.killedIds[k];
      const target = state.enemies.find((e) => e.id === targetId);
      if (target && target.alive) {
        target.alive = false;
        state.hero.score += target.scoreValue;
      }
    }
  }

  // 6. Step projectiles & resolve projectile hits
  const activeProjectiles: Projectile[] = [];
  for (let i = 0; i < state.projectiles.length; i++) {
    const proj = state.projectiles[i];
    if (!proj.active) {
      continue;
    }
    proj.x += proj.vx * stepDt;
    proj.y += proj.vy * stepDt;
    proj.life = tickTimer(proj.life, stepDt);

    if (
      proj.life === 0 ||
      proj.x + proj.w < 0 ||
      proj.x > state.level.pixelWidth ||
      proj.y + proj.h < 0 ||
      proj.y > state.level.pixelHeight ||
      overlapsSolidTile(proj, state.level.grid)
    ) {
      continue;
    }

    if (proj.owner === 'player' || proj.owner === 'companion') {
      let consumed = false;
      for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
        const enemy = state.enemies[eIdx];
        if (enemy.alive && aabbOverlap(proj, enemy)) {
          enemy.hp -= proj.damage;
          if (enemy.hp <= 0) {
            enemy.alive = false;
            state.hero.score += enemy.scoreValue;
          }
          if (!proj.piercing) {
            consumed = true;
            break;
          }
        }
      }
      if (!consumed && state.boss !== null && state.boss.alive && aabbOverlap(proj, state.boss)) {
        const prevHp = state.boss.hp;
        const nextBoss = damageBoss(state.boss, proj.damage);
        if (nextBoss.hp < prevHp) {
          events.push('boss_hit');
        }
        if (!nextBoss.alive && state.boss.alive) {
          state.hero.score += nextBoss.scoreValue;
          events.push('boss_defeated');
        }
        state.boss = nextBoss;
        consumed = true;
      }
      if (!consumed) {
        activeProjectiles.push(proj);
      }
    } else {
      // Enemy projectile vs hero
      if (state.hero.alive && aabbOverlap(proj, state.hero.body)) {
        const dmg = applyHeroDamage(state.hero, state.companions);
        state.hero = dmg.hero;
        state.companions = dmg.squad;
        if (dmg.outcome !== 'ignored_invuln') {
          events.push('hurt');
        }
      } else {
        activeProjectiles.push(proj);
      }
    }
  }
  state.projectiles = activeProjectiles;

  // 7. Hero melee hitbox hits
  if (state.activeMeleeHitbox !== null) {
    const melee = state.activeMeleeHitbox;
    for (let i = 0; i < state.enemies.length; i++) {
      const enemy = state.enemies[i];
      if (enemy.alive && aabbOverlap(melee, enemy)) {
        enemy.hp -= melee.damage;
        if (enemy.hp <= 0) {
          enemy.alive = false;
          state.hero.score += enemy.scoreValue;
        }
      }
    }
    if (state.boss !== null && state.boss.alive && aabbOverlap(melee, state.boss)) {
      const prevHp = state.boss.hp;
      const nextBoss = damageBoss(state.boss, melee.damage);
      if (nextBoss.hp < prevHp) {
        events.push('boss_hit');
      }
      if (!nextBoss.alive && state.boss.alive) {
        state.hero.score += nextBoss.scoreValue;
        events.push('boss_defeated');
      }
      state.boss = nextBoss;
    }
  }

  // 8. Hero vs enemy collisions
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (!enemy.alive || !state.hero.alive) {
      continue;
    }
    const res = resolveHeroEnemyCollision(state.hero, enemy, prevHeroFeet);
    state.hero = res.hero;
    state.enemies[i] = res.enemy;
    if (
      res.outcome === 'stomped_killed' ||
      res.outcome === 'stomped_to_shell' ||
      res.outcome === 'kicked_shell'
    ) {
      events.push('stomp');
    } else if (res.outcome === 'hero_hurt') {
      const dmg = applyHeroDamage(state.hero, state.companions);
      state.hero = dmg.hero;
      state.companions = dmg.squad;
      if (dmg.outcome !== 'ignored_invuln') {
        events.push('hurt');
      }
    }
  }

  // 9. Boss AI step & hero vs boss contact
  if (state.boss !== null && state.boss.alive && shouldWakeEnemy(state.boss.x, state.cameraX)) {
    const bossStep = stepBoss(
      state.boss,
      { x: state.hero.body.x, y: state.hero.body.y },
      stepDt,
      () => allocId('boss_proj'),
    );
    state.boss = bossStep.boss;
    if (bossStep.projectile !== null) {
      state.projectiles.push(bossStep.projectile);
    }
    if (state.hero.alive && aabbOverlap(state.hero.body, state.boss)) {
      const dmg = applyHeroDamage(state.hero, state.companions);
      state.hero = dmg.hero;
      state.companions = dmg.squad;
      if (dmg.outcome !== 'ignored_invuln') {
        events.push('hurt');
      }
    }
  }

  // 10. Underground well bonus room entry/exit (route_wu) — checked BEFORE surface secret pickup
  if (!state.inBonusRoom && state.stageId === 'route_wu' && state.hero.alive && Boolean(input.down)) {
    const wellHit = findOverlappedTile(state.hero.body, state.level.grid, TileType.DryWellPortal);
    if (wellHit !== null) {
      state.bonusSavedSurface = {
        level: cloneLevel(state.level),
        enemies: state.enemies.map((e) => ({ ...e })),
        awakeEnemyIds: state.awakeEnemyIds.slice(),
        boss: state.boss ? { ...state.boss } : null,
        powerUps: state.powerUps.map((p) => ({ ...p })),
        platforms: state.platforms.map((p) => ({ ...p })),
        returnX: (wellHit.col + 2) * TILE_SIZE,
        returnY: 14 * TILE_SIZE - state.hero.body.h,
      };
      const bonus = buildUndergroundWellBonusRoom(Boolean(state.saveData.secrets.imperialSeal));
      state.inBonusRoom = true;
      state.level = bonus.level;
      state.enemies = [];
      state.awakeEnemyIds = [];
      state.boss = null;
      state.projectiles = [];
      state.platforms = [];
      state.powerUps = bonus.powerUps;
      state.secretItem = bonus.secretItem;
      state.cameraX = 0;
      state.bannerText = '井底秘室！發現傳國玉璽與大量靈珠！';
      state.bannerTimer = 2.6;
      state.hero.body = {
        ...state.hero.body,
        x: 3 * TILE_SIZE,
        y: 14 * TILE_SIZE - state.hero.body.h,
        vx: 0,
        vy: 0,
        facing: 1,
        grounded: true,
        standingPlatformId: null,
      };
      state.companions = createCompanionSquad(state.faction, state.hero.body.x, state.hero.body.y);
      events.push('powerup');
      return state;
    }
  } else if (state.inBonusRoom && state.bonusSavedSurface && state.hero.alive) {
    const exitHit = findOverlappedTile(state.hero.body, state.level.grid, TileType.DryWellPortal);
    if (exitHit !== null && exitHit.col >= 20) {
      const saved = state.bonusSavedSurface;
      state.level = cloneLevel(saved.level);
      state.enemies = saved.enemies.map((e) => ({ ...e }));
      state.awakeEnemyIds = saved.awakeEnemyIds.slice();
      state.boss = saved.boss ? { ...saved.boss } : null;
      state.powerUps = saved.powerUps.map((p) => ({ ...p }));
      state.platforms = saved.platforms.map((p) => ({ ...p }));
      state.inBonusRoom = false;
      state.bonusSavedSurface = null;
      state.projectiles = [];
      state.activeMeleeHitbox = null;
      state.hero.body = {
        ...state.hero.body,
        x: saved.returnX,
        y: saved.returnY,
        vx: 0,
        vy: 0,
        grounded: true,
        standingPlatformId: null,
      };
      state.companions = createCompanionSquad(state.faction, state.hero.body.x, state.hero.body.y);
      state.cameraX = computeCameraX(
        0,
        state.hero.body.x,
        state.level.pixelWidth,
        state.level.arenaLockX,
      );
      if (state.level.secretId !== null && state.level.secretPos !== null) {
        state.secretItem = {
          id: state.level.secretId,
          x: state.level.secretPos.x,
          y: state.level.secretPos.y,
          w: SECRET_COLLECTIBLE_HITBOX.w,
          h: SECRET_COLLECTIBLE_HITBOX.h,
          collected: Boolean(state.saveData.secrets[state.level.secretId]),
          revealed: !state.level.secretRequiresReveal,
        };
      }
      state.bannerText = '返回汜水關地面！';
      state.bannerTimer = 1.6;
      return state;
    }
  }

  // Diao Chan NPC, power-ups, and secret collectible
  if (state.diaoChan !== null) {
    const interaction = applyDiaoChanInteraction(
      state.diaoChan,
      state.hero,
      state.boss,
      state.saveData.secrets.chainLetter,
    );
    state.diaoChan = interaction.npc;
    state.hero = interaction.hero;
    state.boss = interaction.boss;
    if (interaction.triggeredNow) {
      events.push('diaochan_meet');
    }
  }

  for (let i = 0; i < state.powerUps.length; i++) {
    const pu = state.powerUps[i];
    if (!pu.collected && state.hero.alive && aabbOverlap(state.hero.body, pu)) {
      pu.collected = true;
      state.hero = applyHeroPowerUp(state.hero, pu.kind, state.level.grid);
      if (pu.kind === 'jade_core') {
        state.bannerText = '獲得【重裝機甲核】裝甲+1 可碎磚！';
        state.bannerTimer = 2.2;
      } else if (pu.kind === 'beam_core') {
        state.bannerText = '獲得【光束推進翼】按A發射光束・空中按B飛行！';
        state.bannerTimer = 2.2;
      }
      events.push('powerup');
    }
  }

  if (
    state.secretItem !== null &&
    state.secretItem.revealed &&
    !state.secretItem.collected &&
    state.hero.alive &&
    aabbOverlap(state.hero.body, state.secretItem)
  ) {
    state.secretItem.collected = true;
    state.hero.score += SECRET_COLLECTIBLE_SCORE;
    state.saveData = recordSecretFound(state.saveData, state.secretItem.id);
    if (state.secretItem.id === 'sevenStarBlade') {
      state.hero.sevenStarBoost = true;
      state.bannerText = '獲得暗線秘寶【七星寶刀】第4關威力強化！';
      state.bannerTimer = 2.6;
    } else if (state.secretItem.id === 'imperialSeal') {
      state.hero.imperialShield = true;
      state.bannerText = '枯井撈起【傳國玉璽】第4關獲得護國金盾！';
      state.bannerTimer = 2.6;
    } else if (state.secretItem.id === 'chainLetter') {
      state.bannerText = '獲得【王允連環密信】第4關見貂蟬觸發真連環計！';
      state.bannerTimer = 2.6;
    }
    events.push('secret_found');
  }

  // 11. Hazards (Lava, pitfall, timeout) & death/respawn handling
  const hitLava = state.hero.alive && overlapsTileType(state.hero.body, state.level.grid, TileType.Lava);
  const fellInPit = state.hero.alive && state.hero.body.y > state.level.pixelHeight;
  const timedOut = state.hero.alive && state.stageTimer === 0;

  if (hitLava || fellInPit || timedOut) {
    state.hero.lives = Math.max(0, state.hero.lives - 1);
    state.hero.alive = false;
    events.push('hurt');
  }

  if (!state.hero.alive) {
    if (state.hero.lives <= 0) {
      state.saveData = updateHighScore(state.saveData, state.hero.score);
      state.screen = 'game_over';
      events.push('game_over');
      return state;
    }
    // Respawn hero cleanly with a freshly parsed stage (preserving lives/score/orbs/secrets/saveData)
    state.inBonusRoom = false;
    state.bonusSavedSurface = null;
    const freshLevel = parseLevel(CAMPAIGN_STAGES[state.stageId]);
    state.level = freshLevel;
    state.enemies = freshLevel.enemies.map((e) => createEnemyEntity(e.id, e.kind, e.x, e.y));
    state.awakeEnemyIds = [];
    state.boss = freshLevel.boss
      ? createBoss(
          freshLevel.boss.id,
          freshLevel.boss.x,
          freshLevel.boss.y,
          freshLevel.boss.arenaMinX,
          freshLevel.boss.arenaMaxX,
        )
      : null;
    state.diaoChan = freshLevel.diaoChan
      ? {
          x: freshLevel.diaoChan.x,
          y: freshLevel.diaoChan.y,
          w: DIAOCHAN_HITBOX.w,
          h: DIAOCHAN_HITBOX.h,
          triggered: false,
          trueChainActivated: false,
        }
      : null;
    state.powerUps = freshLevel.powerUps.map((p) => ({
      id: p.id,
      kind: p.kind,
      x: p.x,
      y: p.y,
      w: 12,
      h: 12,
      vx: 0,
      vy: 0,
      collected: false,
    }));
    state.platforms = freshLevel.platforms.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      dx: 0,
      dy: 0,
      originX: p.x,
      originY: p.y,
      axis: p.axis,
      range: p.range,
      speed: p.speed,
      direction: 1,
    }));
    state.projectiles = [];
    state.activeMeleeHitbox = null;
    state.secretItem =
      freshLevel.secretId !== null && freshLevel.secretPos !== null
        ? {
            id: freshLevel.secretId,
            x: freshLevel.secretPos.x,
            y: freshLevel.secretPos.y,
            w: SECRET_COLLECTIBLE_HITBOX.w,
            h: SECRET_COLLECTIBLE_HITBOX.h,
            collected: Boolean(state.saveData.secrets[freshLevel.secretId]),
            revealed: !freshLevel.secretRequiresReveal,
          }
        : null;
    state.hero.alive = true;
    state.hero.tier = 1;
    state.hero.invulnTimer = HERO_INVULN_DURATION;
    state.hero.attackTimer = 0;
    state.hero.attackCooldown = 0;
    state.hero.hoverFuel = HERO_MAX_HOVER_FUEL;
    state.hero.isHovering = false;
    state.hero.chargeTimer = 0;
    state.hero.body = {
      x: freshLevel.heroStart.x,
      y: freshLevel.heroStart.y,
      w: HERO_HITBOX_LV1.w,
      h: HERO_HITBOX_LV1.h,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpCutApplied: false,
      standingPlatformId: null,
    };
    state.companions = createCompanionSquad(
      state.faction,
      freshLevel.heroStart.x,
      freshLevel.heroStart.y,
    );
    state.stageTimer = STAGE_TIME_LIMIT;
    state.cameraX = computeCameraX(
      0,
      state.hero.body.x,
      freshLevel.pixelWidth,
      freshLevel.arenaLockX,
    );
  }

  // 12. Stage goal / victory checks & camera update
  const finishStage4 = (): void => {
    const trueEnding = hasAllSecrets(state.saveData);
    state.saveData = updateHighScore(
      {
        ...state.saveData,
        routesCleared: { ...state.saveData.routesCleared },
        secrets: { ...state.saveData.secrets },
        stage4Cleared: true,
        trueEndingUnlocked: state.saveData.trueEndingUnlocked || trueEnding,
      },
      state.hero.score,
    );
    events.push('stage_clear');
    state.screen = trueEnding ? 'victory_true' : 'victory_normal';
  };

  const finishRouteStage = (): void => {
    const route = STAGE_TO_ROUTE[state.stageId];
    if (route !== null) {
      state.saveData = recordRouteClear(state.saveData, route, state.hero.score);
    } else {
      state.saveData = updateHighScore(state.saveData, state.hero.score);
    }
    events.push('stage_clear');
    state.screen = 'stage_clear';
  };

  if (
    state.boss !== null &&
    state.boss.id === 'dongzhuo' &&
    state.boss.alive &&
    overlapsTileType(state.hero.body, state.level.grid, TileType.BridgeSwitch)
  ) {
    state.boss = triggerBridgeSwitchDefeat(state.boss);
    state.hero.score += BRIDGE_SWITCH_SCORE + state.boss.scoreValue;
    events.push('bridge_cut');
    events.push('boss_defeated');
    finishStage4();
  } else if (overlapsTileType(state.hero.body, state.level.grid, TileType.Flagpole)) {
    finishRouteStage();
  } else if (state.boss !== null && !state.boss.alive && state.boss.defeatedBy === 'combat') {
    if (state.stageId === 'stage4_luoyang') {
      finishStage4();
    } else {
      finishRouteStage();
    }
  }

  if (state.screen === 'playing') {
    state.cameraX = computeCameraX(
      state.cameraX,
      state.hero.body.x,
      state.level.pixelWidth,
      state.level.arenaLockX,
    );
  }

  return state;
}
