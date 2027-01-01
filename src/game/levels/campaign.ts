/**
 * Campaign stage definitions for Mecha Sanguo Ep.1 (M3).
 * All 4 stages are 15 rows high (240px) with uniform row widths and jump-reachable layouts.
 * Expanded to 236-256 columns (~1.5-minute casual traversal) with 4 distinct pacing acts each.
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

function addPit(
  grid: string[][],
  colStart: number,
  colEnd: number,
  ch: '.' | '~' = '.',
): void {
  fillRect(grid, colStart, colEnd, 14, 14, ch);
}

function addSupplyCluster(
  grid: string[][],
  colStart: number,
  row: number,
  pattern: string,
): void {
  for (let i = 0; i < pattern.length; i++) {
    setTile(grid, colStart + i, row, pattern[i]);
  }
}

function addStaircase(
  grid: string[][],
  colStart: number,
  colEnd: number,
  baseRow: number,
  steps: number,
  stepWidth = 2,
): void {
  for (let s = 0; s < steps; s++) {
    const start = colStart + s * stepWidth;
    const row = baseRow - s;
    if (start <= colEnd && row >= 0) {
      fillRect(grid, start, colEnd, row, row, '#');
    }
  }
}

function addPillarRun(
  grid: string[][],
  colStart: number,
  count: number,
  pillarWidth: number,
  gapWidth: number,
  topRow: number,
  pitChar: '.' | '~' = '.',
): void {
  let col = colStart;
  for (let i = 0; i < count; i++) {
    addPit(grid, col, col + gapWidth - 1, pitChar);
    col += gapWidth;
    if (i < count - 1) {
      fillRect(grid, col, col + pillarWidth - 1, topRow, 13, '#');
      col += pillarWidth;
    }
  }
}

function finalizeRows(grid: string[][]): string[] {
  return grid.map((row) => row.join(''));
}

// ---------------------------------------------------------------------------
// Stage 1: Route Wei — 滎陽追擊戰 (Dusk Wilds) — 256 cols (4,096 px)
// ---------------------------------------------------------------------------
function buildRouteWei(): StageDefinition {
  const cols = 256;
  const g = createGrid(cols);

  // Base floor across all 4 acts
  fillRect(g, 0, cols - 1, 14, 14, '#');

  // Act 1 (cols 0-63): Safe warm-up, early supply cluster, embankment, brick arch, two ravines
  addSupplyCluster(g, 10, 11, 'B?B?B');
  addPit(g, 20, 22);
  fillRect(g, 26, 30, 12, 13, '#');
  setTile(g, 28, 9, '?');
  addSupplyCluster(g, 38, 10, 'BBB?BBB');
  addPit(g, 52, 54);
  addSupplyCluster(g, 58, 11, '?B?');

  // Act 2 (cols 64-127): Dual-road plateaus, InvisibleSecretBlock ('I'), horizontal gorge shuttle
  addSupplyCluster(g, 68, 11, 'BBBB?BBBB');
  fillRect(g, 80, 86, 9, 9, '#');
  setTile(g, 104, 10, 'I'); // Secret Seven-Star Blade hidden block (item revealed at row 9)
  addPit(g, 112, 118); // 7-tile gorge bridged by wei-p1

  // Act 3 (cols 128-195): Vertical elevator, high supply bridge, bowling tunnel, pillar chasm + shuttle
  addSupplyCluster(g, 130, 11, 'B?B');
  fillRect(g, 142, 152, 9, 9, '#');
  setTile(g, 145, 9, '?');
  setTile(g, 149, 9, '?');
  addSupplyCluster(g, 158, 11, 'BBBBB?BBBBB');
  addPillarRun(g, 172, 3, 1, 3, 12, '.'); // cols 172-174 pit, 175 pillar, 176-178 pit, 179 pillar, 180-182 pit
  addPit(g, 180, 186); // Extend final chasm to 7 tiles bridged by wei-p3

  // Act 4 (cols 196-255): Rolling dusk hills, 4-step stone staircase, Flagpole goal
  fillRect(g, 200, 205, 13, 13, '#');
  fillRect(g, 201, 204, 12, 12, '#');
  addPit(g, 210, 212);
  fillRect(g, 216, 222, 12, 13, '#');
  addSupplyCluster(g, 218, 9, 'B?B');
  addStaircase(g, 232, 240, 13, 4, 2);
  fillRect(g, 248, 248, 10, 13, 'F');
  fillRect(g, 255, 255, 0, 14, '#');

  return {
    id: 'route_wei',
    title: '滎陽追擊戰',
    defaultFaction: 'wei',
    theme: 'dusk_wilds',
    rows: finalizeRows(g),
    heroStart: { x: 2 * TILE_SIZE, y: 13 * TILE_SIZE },
    arenaLockX: null,
    secretId: 'sevenStarBlade',
    secretPos: { x: 104 * TILE_SIZE + 2, y: 9 * TILE_SIZE + 2 },
    secretRequiresReveal: true,
    enemies: [
      { id: 'wei-e1', kind: 'yellow_turban', x: 15 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e2', kind: 'xiliang_shield', x: 32 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e3', kind: 'yellow_turban', x: 40 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e4', kind: 'jet_trooper', x: 48 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wei-e5', kind: 'yellow_turban', x: 62 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e6', kind: 'xiliang_shield', x: 71 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e7', kind: 'yellow_turban', x: 75 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e8', kind: 'jet_trooper', x: 88 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wei-e9', kind: 'xiliang_shield', x: 96 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e10', kind: 'yellow_turban', x: 108 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e11', kind: 'jet_trooper', x: 124 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wei-e12', kind: 'xiliang_shield', x: 145 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e13', kind: 'yellow_turban', x: 153 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e14', kind: 'xiliang_shield', x: 162 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e15', kind: 'jet_trooper', x: 170 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wei-e16', kind: 'yellow_turban', x: 193 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wei-e17', kind: 'xiliang_shield', x: 207 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wei-e18', kind: 'yellow_turban', x: 226 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
    ],
    platforms: [
      {
        id: 'wei-p1',
        x: 112 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 45,
      },
      {
        id: 'wei-p2',
        x: 138 * TILE_SIZE,
        y: 8 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'y',
        range: 80,
        speed: 35,
      },
      {
        id: 'wei-p3',
        x: 180 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 50,
      },
    ],
    powerUps: [
      { id: 'wei-orb1', kind: 'energy_orb', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb2', kind: 'energy_orb', x: 28 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'wei-orb3', kind: 'energy_orb', x: 41 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 'wei-orb4', kind: 'energy_orb', x: 59 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb5', kind: 'energy_orb', x: 72 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb6', kind: 'energy_orb', x: 83 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'wei-orb7', kind: 'energy_orb', x: 115 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb8', kind: 'energy_orb', x: 131 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb9', kind: 'energy_orb', x: 147 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'wei-orb10', kind: 'energy_orb', x: 163 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb11', kind: 'energy_orb', x: 183 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wei-orb12', kind: 'energy_orb', x: 219 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
    ],
    boss: null,
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 2: Route Wu — 汜水關破華雄 (Night Fortress) — 236 cols (3,776 px)
// ---------------------------------------------------------------------------
function buildRouteWu(): StageDefinition {
  const cols = 236;
  const g = createGrid(cols);

  fillRect(g, 0, cols - 1, 14, 14, '#');

  // Act 1 (cols 0-59): Outer fortress battlements, supply line, moats, bastion
  addSupplyCluster(g, 9, 11, '?B?');
  addPit(g, 18, 20);
  fillRect(g, 24, 29, 12, 13, '#');
  setTile(g, 26, 9, '?');
  addSupplyCluster(g, 36, 10, 'B?B?B');
  addPit(g, 48, 50);

  // Act 2 (cols 60-125): Courtyard parapets, DryWellPortal (strictly open sky above), wide moat shuttle
  addSupplyCluster(g, 64, 11, 'BBBBBBB');
  fillRect(g, 74, 80, 10, 10, '#');
  setTile(g, 77, 10, '?');
  // DryWellPortal at col 94 row 13 flanked by '#' at cols 93 & 95 (rows 0..12 strictly '.', solid exit floor)
  setTile(g, 93, 13, '#');
  setTile(g, 94, 13, 'W');
  setTile(g, 95, 13, '#');
  addPit(g, 110, 116); // 7-tile moat bridged by wu-p1

  // Act 3 (cols 126-195): Vertical lift, upper rampart, twin moat crossing, pre-boss staging terrace
  fillRect(g, 136, 150, 9, 9, '#');
  setTile(g, 140, 9, '?');
  setTile(g, 146, 9, '?');
  addPit(g, 158, 160);
  fillRect(g, 162, 163, 13, 13, '#');
  addPit(g, 165, 171); // 7-tile moat bridged by wu-p3
  addSupplyCluster(g, 182, 11, 'B?B');

  // Act 4 (cols 196-235): Hua Xiong arena with side ledge & back wall
  fillRect(g, 214, 216, 11, 11, 'B');
  fillRect(g, 235, 235, 0, 14, '#');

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
    secretPos: { x: 94 * TILE_SIZE + 2, y: 13 * TILE_SIZE + 2 },
    secretRequiresReveal: false,
    enemies: [
      { id: 'wu-e1', kind: 'yellow_turban', x: 13 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e2', kind: 'xiliang_shield', x: 32 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e3', kind: 'jet_trooper', x: 38 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wu-e4', kind: 'yellow_turban', x: 44 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e5', kind: 'xiliang_shield', x: 55 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e6', kind: 'yellow_turban', x: 67 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e7', kind: 'jet_trooper', x: 77 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wu-e8', kind: 'xiliang_shield', x: 85 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e9', kind: 'yellow_turban', x: 104 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e10', kind: 'xiliang_shield', x: 121 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e11', kind: 'jet_trooper', x: 142 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wu-e12', kind: 'yellow_turban', x: 152 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'wu-e13', kind: 'xiliang_shield', x: 176 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'wu-e14', kind: 'jet_trooper', x: 186 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'wu-e15', kind: 'yellow_turban', x: 196 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
    ],
    platforms: [
      {
        id: 'wu-p1',
        x: 110 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 45,
      },
      {
        id: 'wu-p2',
        x: 132 * TILE_SIZE,
        y: 8 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'y',
        range: 80,
        speed: 35,
      },
      {
        id: 'wu-p3',
        x: 165 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 50,
      },
    ],
    powerUps: [
      { id: 'wu-orb1', kind: 'energy_orb', x: 10 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wu-orb2', kind: 'energy_orb', x: 26 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'wu-orb3', kind: 'energy_orb', x: 38 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 'wu-orb4', kind: 'energy_orb', x: 67 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wu-orb5', kind: 'energy_orb', x: 77 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 'wu-orb6', kind: 'energy_orb', x: 113 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wu-orb7', kind: 'energy_orb', x: 140 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'wu-orb8', kind: 'energy_orb', x: 146 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'wu-orb9', kind: 'energy_orb', x: 168 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'wu-orb10', kind: 'energy_orb', x: 183 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
    ],
    boss: {
      id: 'huaxiong',
      x: 226 * TILE_SIZE,
      y: 14 * TILE_SIZE - 24,
      arenaMinX: 211 * TILE_SIZE,
      arenaMaxX: 234 * TILE_SIZE,
    },
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 3: Route Shu — 虎牢關戰呂布 (Skybridge) — 244 cols (3,904 px)
// ---------------------------------------------------------------------------
function buildRouteShu(): StageDefinition {
  const cols = 244;
  const g = createGrid(cols);

  fillRect(g, 0, cols - 1, 14, 14, '#');

  // Act 1 (cols 0-63): Skybridge supply line, two chasm jumps, shuttle over cols 48-54
  addSupplyCluster(g, 10, 11, '?B?B?');
  addPit(g, 20, 23);
  fillRect(g, 27, 30, 12, 13, '#');
  addPit(g, 35, 37);
  addPit(g, 48, 54); // 7-tile chasm bridged by shu-p1

  // Act 2 (cols 64-131): Stepped cloud spires (<= 2-tile steps) to Chain Letter at col 89 row 7, vertical lift + sky-arch
  fillRect(g, 76, 79, 12, 12, '#');
  fillRect(g, 81, 84, 10, 10, '#');
  fillRect(g, 86, 92, 8, 8, '#');
  fillRect(g, 110, 120, 9, 9, '#');
  setTile(g, 113, 9, '?');
  setTile(g, 117, 9, '?');

  // Act 3 (cols 132-203): Rhythm-platforming piers, cloud-abyss shuttle, final gatehouse
  addPit(g, 138, 140);
  fillRect(g, 142, 143, 12, 13, '#');
  addPit(g, 145, 148);
  addPit(g, 154, 156);
  addPit(g, 168, 174); // 7-tile cloud-abyss bridged by shu-p3
  addSupplyCluster(g, 188, 11, 'B?B');

  // Act 4 (cols 204-243): Lu Bu arena with high perch & back wall
  fillRect(g, 222, 224, 11, 11, 'B');
  fillRect(g, 243, 243, 0, 14, '#');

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
    secretPos: { x: 89 * TILE_SIZE + 2, y: 7 * TILE_SIZE + 2 },
    secretRequiresReveal: false,
    enemies: [
      { id: 'shu-e1', kind: 'yellow_turban', x: 15 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e2', kind: 'jet_trooper', x: 25 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e3', kind: 'xiliang_shield', x: 32 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'shu-e4', kind: 'yellow_turban', x: 42 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e5', kind: 'jet_trooper', x: 58 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e6', kind: 'xiliang_shield', x: 68 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'shu-e7', kind: 'yellow_turban', x: 82 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e8', kind: 'jet_trooper', x: 96 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e9', kind: 'xiliang_shield', x: 115 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'shu-e10', kind: 'yellow_turban', x: 125 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e11', kind: 'jet_trooper', x: 135 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e12', kind: 'jet_trooper', x: 151 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e13', kind: 'xiliang_shield', x: 162 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 'shu-e14', kind: 'yellow_turban', x: 180 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 'shu-e15', kind: 'jet_trooper', x: 194 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 'shu-e16', kind: 'xiliang_shield', x: 202 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
    ],
    platforms: [
      {
        id: 'shu-p1',
        x: 48 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 50,
      },
      {
        id: 'shu-p2',
        x: 106 * TILE_SIZE,
        y: 8 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'y',
        range: 80,
        speed: 38,
      },
      {
        id: 'shu-p3',
        x: 168 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 52,
      },
    ],
    powerUps: [
      { id: 'shu-orb1', kind: 'energy_orb', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'shu-orb2', kind: 'energy_orb', x: 28 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'shu-orb3', kind: 'energy_orb', x: 51 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'shu-orb4', kind: 'energy_orb', x: 77 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'shu-orb5', kind: 'energy_orb', x: 82 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 'shu-orb6', kind: 'energy_orb', x: 113 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'shu-orb7', kind: 'energy_orb', x: 117 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 'shu-orb8', kind: 'energy_orb', x: 142 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 'shu-orb9', kind: 'energy_orb', x: 171 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 'shu-orb10', kind: 'energy_orb', x: 189 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
    ],
    boss: {
      id: 'lubu',
      x: 233 * TILE_SIZE,
      y: 14 * TILE_SIZE - 24,
      arenaMinX: 218 * TILE_SIZE,
      arenaMaxX: 242 * TILE_SIZE,
    },
    diaoChan: null,
  };
}

// ---------------------------------------------------------------------------
// Stage 4: Luoyang — 洛陽焚城・連環計討董 (Lava Castle) — 250 cols (4,000 px)
// ---------------------------------------------------------------------------
function buildStage4Luoyang(): StageDefinition {
  const cols = 250;
  const g = createGrid(cols);

  fillRect(g, 0, cols - 1, 14, 14, '#');

  // Act 1 (cols 0-63): Burning outer gate, two lava moats, battlements, shuttle moat
  addSupplyCluster(g, 10, 11, 'B?B');
  addPit(g, 18, 20, '~');
  fillRect(g, 26, 30, 12, 13, '#');
  setTile(g, 28, 9, '?');
  addPit(g, 36, 38, '~');
  addPit(g, 48, 54, '~'); // 7-tile lava moat bridged by s4-p1

  // Act 2 (cols 64-135): Dual-tier magma hall, vertical lift, upper balcony, jet_trooper corridor
  fillRect(g, 72, 92, 10, 10, '#');
  setTile(g, 76, 10, '?');
  setTile(g, 82, 10, '?');
  setTile(g, 88, 10, '?');
  addPit(g, 77, 79, '~');
  addPit(g, 85, 87, '~');
  fillRect(g, 104, 112, 9, 9, 'B');
  setTile(g, 108, 9, '?');

  // Act 3 (cols 136-207): Lava-moat stepping pillars, shuttle moat, pre-sanctum alcove, Diao Chan NPC
  addPillarRun(g, 140, 3, 3, 3, 13, '~'); // cols 140-142 ~, 143-145 pillar, 146-148 ~, 149-151 pillar, 152-154 ~
  addPit(g, 162, 168, '~'); // 7-tile lava moat bridged by s4-p3
  addSupplyCluster(g, 180, 11, 'B?B');

  // Act 4 (cols 208-249): Final lava bridge arena, BridgeSwitch ('S'), Dong Zhuo boss
  fillRect(g, 225, 226, 13, 13, '#'); // Step up into arena
  fillRect(g, 227, 243, 12, 12, '#'); // Bridge over lava
  fillRect(g, 227, 243, 14, 14, '~'); // Lava under bridge
  fillRect(g, 244, 248, 12, 13, '#'); // BridgeSwitch deck behind Dong Zhuo
  setTile(g, 244, 11, 'S'); // BridgeSwitch axe trigger
  fillRect(g, 249, 249, 0, 14, '#'); // Back wall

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
      { id: 's4-e2', kind: 'xiliang_shield', x: 32 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 's4-e3', kind: 'yellow_turban', x: 42 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 's4-e4', kind: 'jet_trooper', x: 58 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 's4-e5', kind: 'xiliang_shield', x: 68 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 's4-e6', kind: 'yellow_turban', x: 82 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 's4-e7', kind: 'jet_trooper', x: 94 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 's4-e8', kind: 'xiliang_shield', x: 115 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 's4-e9', kind: 'jet_trooper', x: 122 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 's4-e10', kind: 'yellow_turban', x: 128 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 's4-e11', kind: 'jet_trooper', x: 134 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 's4-e12', kind: 'xiliang_shield', x: 158 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
      { id: 's4-e13', kind: 'yellow_turban', x: 174 * TILE_SIZE, y: 14 * TILE_SIZE - 14 },
      { id: 's4-e14', kind: 'jet_trooper', x: 186 * TILE_SIZE, y: 14 * TILE_SIZE - 16 },
      { id: 's4-e15', kind: 'xiliang_shield', x: 204 * TILE_SIZE, y: 14 * TILE_SIZE - 18 },
    ],
    platforms: [
      {
        id: 's4-p1',
        x: 48 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 45,
      },
      {
        id: 's4-p2',
        x: 100 * TILE_SIZE,
        y: 8 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'y',
        range: 80,
        speed: 35,
      },
      {
        id: 's4-p3',
        x: 162 * TILE_SIZE,
        y: 12 * TILE_SIZE,
        w: 32,
        h: 8,
        axis: 'x',
        range: 80,
        speed: 48,
      },
    ],
    powerUps: [
      { id: 's4-orb1', kind: 'energy_orb', x: 11 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 's4-orb2', kind: 'energy_orb', x: 28 * TILE_SIZE + 2, y: 11 * TILE_SIZE },
      { id: 's4-orb3', kind: 'energy_orb', x: 51 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 's4-orb4', kind: 'energy_orb', x: 76 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 's4-orb5', kind: 'energy_orb', x: 88 * TILE_SIZE + 2, y: 9 * TILE_SIZE },
      { id: 's4-orb6', kind: 'energy_orb', x: 108 * TILE_SIZE + 2, y: 8 * TILE_SIZE },
      { id: 's4-orb7', kind: 'energy_orb', x: 165 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
      { id: 's4-orb8', kind: 'energy_orb', x: 181 * TILE_SIZE + 2, y: 10 * TILE_SIZE },
    ],
    boss: {
      id: 'dongzhuo',
      x: 236 * TILE_SIZE,
      y: 12 * TILE_SIZE - 28,
      arenaMinX: 227 * TILE_SIZE,
      arenaMaxX: 243 * TILE_SIZE,
    },
    diaoChan: {
      x: 192 * TILE_SIZE,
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
