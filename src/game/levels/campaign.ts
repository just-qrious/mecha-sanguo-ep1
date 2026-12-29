/**
 * Campaign stage definitions for Mecha Sanguo Ep.1 (M3).
 * All 4 stages are 15 rows high (240px) with uniform row widths and jump-reachable layouts.
 */

import { TILE_SIZE, VIEWPORT_WIDTH } from '../../engine/types';
import { LEVEL_HEIGHT_TILES, type StageDefinition, type StageId } from '../worldTypes';

function createGrid(cols: number): string[][] {
  return Array.from({ length: LEVEL_HEIGHT_TILES }, () => Array(cols).fill('.'));
}

function setTile(grid: string[][], col: number, row: number, ch: string): void {
  if (row >= 0 && row < grid.length && col >= 0 && col < grid[row].length) {
    grid[row][col] = ch;
  }
}

function fillRect(
  grid: string[][],
  colStart: number,
  colEnd: number,
  rowStart: number,
  rowEnd: number,
  ch: string,
): void {
  for (let r = rowStart; r <= rowEnd; r++) {
    for (let c = colStart; c <= colEnd; c++) {
      setTile(grid, c, r, ch);
    }
  }
}

function finalizeRows(grid: string[][]): string[] {
  return grid.map((row) => row.join(''));
}

// ---------------------------------------------------------------------------
// Stage 1: Route Wei — 滎陽追擊戰 (Dusk Wilds)
// ---------------------------------------------------------------------------
function buildRouteWei(): StageDefinition {
  const cols = 80;
  const g = createGrid(cols);

  // Ground row with two crisp jump-reachable pitfalls (3 tiles and 4 tiles with moving platform)
  fillRect(g, 0, cols - 1, 14, 14, '#');
  fillRect(g, 20, 22, 14, 14, '.');
  fillRect(g, 42, 45, 14, 14, '.');

  // Early supply & cracked brick cluster
  setTile(g, 10, 11, 'B');
  setTile(g, 11, 11, '?');
  setTile(g, 12, 11, 'B');
  setTile(g, 13, 11, '?');
  setTile(g, 14, 11, 'B');

  // Elevated dusk embankment
  fillRect(g, 26, 30, 12, 13, '#');
  setTile(g, 28, 9, '?');

  // Secret Seven-Star Blade hidden block (bump from below to reveal item at row 9)
  setTile(g, 35, 10, 'I');

  // Mid-stage block arch after moving-platform gap
  setTile(g, 50, 11, 'B');
  setTile(g, 51, 11, '?');
  setTile(g, 52, 11, 'B');

  // Approach stairs & Flagpole goal
  fillRect(g, 64, 67, 13, 13, '#');
  fillRect(g, 65, 67, 12, 12, '#');
  fillRect(g, 66, 67, 11, 11, '#');
  fillRect(g, 74, 74, 10, 13, 'F');
  fillRect(g, 79, 79, 0, 14, '#');

  return {
    id: 'route_wei',
    title: '滎陽追擊戰',
    defaultFaction: 'wei',
    theme: 'dusk_wilds',
    rows: finalizeRows(g),
    heroStart: { x: 2 * TILE_SIZE, y: 13 * TILE_SIZE },
    arenaLockX: null,
    secretId: 'sevenStarBlade',
    secretPos: { x: 35 * TILE_SIZE + 2, y: 9 * TILE_SIZE + 2 },
    secretRequiresReveal: true,
    enemies: [
      { id: 'wei-e1', kind: 'yellow_turban', x: 15 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e2', kind: 'xiliang_shield', x: 31 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e3', kind: 'yellow_turban', x: 48 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e4', kind: 'jet_trooper', x: 56 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wei-e5', kind: 'yellow_turban', x: 61 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
    ],
    platforms: [
      {
        id: 'wei-p1',
        x: 42 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 32,
        speed: 40,
      },
    ],
    powerUps: [
      { id: 'wei-orb1', kind: 'energy_orb', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb2', kind: 'energy_orb', x: 28 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'wei-orb3', kind: 'energy_orb', x: 51 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
    ],
    boss: null,
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 2: Route Wu — 汜水關破華雄 (Night Fortress)
// ---------------------------------------------------------------------------
function buildRouteWu(): StageDefinition {
  const cols = 80;
  const g = createGrid(cols);

  fillRect(g, 0, cols - 1, 14, 14, '#');
  fillRect(g, 18, 20, 14, 14, '.');
  fillRect(g, 41, 44, 14, 14, '.');

  // Fortress battlements & supply line
  setTile(g, 9, 11, '?');
  setTile(g, 10, 11, 'B');
  setTile(g, 11, 11, '?');
  fillRect(g, 24, 27, 12, 13, '#');

  // Dry well alcove co-located with Imperial Seal secret
  setTile(g, 32, 13, 'W');
  setTile(g, 31, 10, 'B');
  setTile(g, 32, 10, '?');
  setTile(g, 33, 10, 'B');

  // Arena back wall & elevated side ledge
  fillRect(g, 60, 62, 11, 11, 'B');
  fillRect(g, 79, 79, 0, 14, '#');

  const arenaLockX = cols * TILE_SIZE - VIEWPORT_WIDTH;

  return {
    id: 'route_wu',
    title: '汜水關破華雄',
    defaultFaction: 'wu',
    theme: 'night_fortress',
    rows: finalizeRows(g),
    heroStart: { x: 2 * TILE_SIZE, y: 13 * TILE_SIZE },
    arenaLockX,
    secretId: 'imperialSeal',
    secretPos: { x: 32 * TILE_SIZE + 2, y: 13 * TILE_SIZE + 2 },
    secretRequiresReveal: false,
    enemies: [
      { id: 'wu-e1', kind: 'yellow_turban', x: 13 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e2', kind: 'xiliang_shield', x: 28 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e3', kind: 'jet_trooper', x: 36 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wu-e4', kind: 'xiliang_shield', x: 48 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
    ],
    platforms: [
      {
        id: 'wu-p1',
        x: 41 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 32,
        speed: 45,
      },
    ],
    powerUps: [
      { id: 'wu-jade1', kind: 'jade_core', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wu-orb1', kind: 'energy_orb', x: 25 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
    ],
    boss: {
      id: 'huaxiong',
      x: 70 * TILE_SIZE,
      y: 14 * TILE_SIZE - 24,
      arenaMinX: 55 * TILE_SIZE,
      arenaMaxX: 78 * TILE_SIZE,
    },
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 3: Route Shu — 虎牢關戰呂布 (Skybridge)
// ---------------------------------------------------------------------------
function buildRouteShu(): StageDefinition {
  const cols = 84;
  const g = createGrid(cols);

  fillRect(g, 0, cols - 1, 14, 14, '#');
  fillRect(g, 19, 22, 14, 14, '.');
  fillRect(g, 37, 40, 14, 14, '.');
  fillRect(g, 49, 52, 14, 14, '.');

  // Early skybridge supply blocks
  setTile(g, 10, 11, '?');
  setTile(g, 11, 11, 'B');
  setTile(g, 12, 11, '?');

  // Stepped skybridge platforms ascending toward Chain Letter secret (each step <= 2 tiles)
  fillRect(g, 28, 31, 12, 12, '#');
  fillRect(g, 33, 36, 10, 10, '#');
  fillRect(g, 38, 42, 8, 8, '#');

  // Arena wall & high perch
  fillRect(g, 64, 66, 11, 11, 'B');
  fillRect(g, 83, 83, 0, 14, '#');

  const arenaLockX = cols * TILE_SIZE - VIEWPORT_WIDTH;

  return {
    id: 'route_shu',
    title: '虎牢關戰呂布',
    defaultFaction: 'shu',
    theme: 'skybridge',
    rows: finalizeRows(g),
    heroStart: { x: 2 * TILE_SIZE, y: 13 * TILE_SIZE },
    arenaLockX,
    secretId: 'chainLetter',
    secretPos: { x: 40 * TILE_SIZE + 2, y: 7 * TILE_SIZE + 2 },
    secretRequiresReveal: false,
    enemies: [
      { id: 'shu-e1', kind: 'yellow_turban', x: 14 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e2', kind: 'jet_trooper', x: 26 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e3', kind: 'xiliang_shield', x: 45 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'shu-e4', kind: 'jet_trooper', x: 54 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
    ],
    platforms: [
      {
        id: 'shu-p1',
        x: 49 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 32,
        speed: 50,
      },
    ],
    powerUps: [
      { id: 'shu-jade1', kind: 'jade_core', x: 12 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'shu-orb1', kind: 'energy_orb', x: 34 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
    ],
    boss: {
      id: 'lubu',
      x: 73 * TILE_SIZE,
      y: 14 * TILE_SIZE - 24,
      arenaMinX: 58 * TILE_SIZE,
      arenaMaxX: 82 * TILE_SIZE,
    },
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 4: Luoyang — 洛陽焚城・連環計討董 (Lava Castle)
// ---------------------------------------------------------------------------
function buildStage4Luoyang(): StageDefinition {
  const cols = 86;
  const g = createGrid(cols);

  // Base floor with lava moats (all <= 4 tiles unbridged, final moat bridged overhead)
  fillRect(g, 0, cols - 1, 14, 14, '#');
  fillRect(g, 18, 20, 14, 14, '~');
  fillRect(g, 36, 39, 14, 14, '~');

  // Early castle supplies
  setTile(g, 10, 11, 'B');
  setTile(g, 11, 11, '?');
  setTile(g, 12, 11, 'B');
  fillRect(g, 26, 29, 12, 13, '#');

  // Diao Chan corridor stands at col 50 before arenaLockX
  setTile(g, 46, 11, '?');
  setTile(g, 47, 11, 'B');

  // Step up into final lava bridge arena
  fillRect(g, 61, 62, 13, 13, '#');
  fillRect(g, 63, 79, 12, 12, '#'); // Bridge over lava
  fillRect(g, 63, 79, 14, 14, '~'); // Lava under bridge
  fillRect(g, 80, 84, 12, 13, '#'); // BridgeSwitch deck behind Dong Zhuo
  setTile(g, 80, 11, 'S'); // BridgeSwitch axe trigger

  // Back wall
  fillRect(g, 85, 85, 0, 14, '#');

  const arenaLockX = cols * TILE_SIZE - VIEWPORT_WIDTH;

  return {
    id: 'stage4_luoyang',
    title: '洛陽焚城・連環計討董',
    defaultFaction: 'wei',
    theme: 'lava_castle',
    rows: finalizeRows(g),
    heroStart: { x: 2 * TILE_SIZE, y: 13 * TILE_SIZE },
    arenaLockX,
    secretId: null,
    secretPos: null,
    secretRequiresReveal: false,
    enemies: [
      { id: 's4-e1', kind: 'yellow_turban', x: 14 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 's4-e2', kind: 'xiliang_shield', x: 31 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 's4-e3', kind: 'jet_trooper', x: 43 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
    ],
    platforms: [
      {
        id: 's4-p1',
        x: 36 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 32,
        speed: 45,
      },
    ],
    powerUps: [
      { id: 's4-jade1', kind: 'jade_core', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 's4-beam1', kind: 'beam_core', x: 46 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
    ],
    boss: {
      id: 'dongzhuo',
      x: 72 * TILE_SIZE,
      y: 12 * TILE_SIZE - 28,
      arenaMinX: 63 * TILE_SIZE,
      arenaMaxX: 79 * TILE_SIZE,
    },
    diaoChan: {
      x: 50 * TILE_SIZE,
      y: 14 * TILE_SIZE - 18,
    },
  };
}

export const CAMPAIGN_STAGES: Readonly<Record<StageId, StageDefinition>> = Object.freeze({
  route_wei: buildRouteWei(),
  route_wu: buildRouteWu(),
  route_shu: buildRouteShu(),
  stage4_luoyang: buildStage4Luoyang(),
});
