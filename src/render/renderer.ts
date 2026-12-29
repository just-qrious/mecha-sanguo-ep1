/**
 * 32-bit GBA/PS1 HD World, Tilemap, Multi-Layer Parallax Backdrop, HUD & Overlay Renderer (M8).
 */

import { TILE_SIZE, TileType, VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from '../engine/types';
import {
  HERO_CHARGE_TIME,
  HERO_MAX_HOVER_FUEL,
  type HeroState,
  type PowerUpEntity,
  type Projectile,
} from '../game/gameTypes';
import { shouldWakeEnemy } from '../game/level';
import {
  BOSS_SPECS,
  type BossState,
  type SecretCollectible,
  type StageTheme,
  type WorldState,
} from '../game/worldTypes';
import {
  drawBossSprite,
  drawCompanionSprite,
  drawDiaoChanSprite,
  drawEnemySprite,
  drawHeroSprite,
} from './sprites';

export interface ThemePalette {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly mountainFar: string;
  readonly mountainNear: string;
  readonly ground: string;
  readonly groundTop: string;
  readonly brick: string;
  readonly brickLight: string;
  readonly supply: string;
  readonly used: string;
  readonly lava: string;
  readonly accent: string;
}

const THEME_PALETTES: Readonly<Record<StageTheme, ThemePalette>> = Object.freeze({
  dusk_wilds: Object.freeze({
    skyTop: '#2b1e3e',
    skyBottom: '#c95b3c',
    mountainFar: '#592e45',
    mountainNear: '#3b2030',
    ground: '#5c3c28',
    groundTop: '#9c7138',
    brick: '#8f4730',
    brickLight: '#c4714c',
    supply: '#f2b738',
    used: '#4f4640',
    lava: '#e85d1a',
    accent: '#ffd166',
  }),
  night_fortress: Object.freeze({
    skyTop: '#0b1124',
    skyBottom: '#1d3056',
    mountainFar: '#16233d',
    mountainNear: '#10182b',
    ground: '#2c3547',
    groundTop: '#4c5b75',
    brick: '#3e4a61',
    brickLight: '#6c7c99',
    supply: '#e8ae31',
    used: '#2b303a',
    lava: '#d9481e',
    accent: '#ff6b6b',
  }),
  skybridge: Object.freeze({
    skyTop: '#1b355e',
    skyBottom: '#4c9bc9',
    mountainFar: '#326391',
    mountainNear: '#274d70',
    ground: '#3b5c58',
    groundTop: '#5ca38e',
    brick: '#6c7b87',
    brickLight: '#a6bac9',
    supply: '#f5cb42',
    used: '#424f59',
    lava: '#eb6424',
    accent: '#56f0c4',
  }),
  lava_castle: Object.freeze({
    skyTop: '#1a090d',
    skyBottom: '#6e1b18',
    mountainFar: '#3b1011',
    mountainNear: '#260b0e',
    ground: '#2e2226',
    groundTop: '#593b3e',
    brick: '#4f2a2d',
    brickLight: '#854648',
    supply: '#f7a528',
    used: '#362b2c',
    lava: '#ff5500',
    accent: '#ff922b',
  }),
});

/** Return the color palette for a given campaign stage theme. */
export function getThemePalette(theme: StageTheme): ThemePalette {
  return THEME_PALETTES[theme];
}

const FACTION_LABELS = Object.freeze({
  wei: '魏',
  shu: '蜀',
  wu: '吳',
} as const);

const SECRET_LABELS = Object.freeze({
  sevenStarBlade: '七星寶刀',
  imperialSeal: '傳國玉璽',
  chainLetter: '連環密書',
} as const);

function countSecrets(state: Readonly<WorldState>): number {
  const s = state.saveData.secrets;
  return (s.sevenStarBlade ? 1 : 0) + (s.imperialSeal ? 1 : 0) + (s.chainLetter ? 1 : 0);
}

/** HD internal buffer scale factor (2x logical 426x240 -> 852x480 crisp 32-bit pixels). */
export const HD_RENDER_SCALE = 2 as const;

/**
 * Configure a canvas element and 2D context for crisp 2x HD (852x480) pixel art
 * while keeping all gameplay & HUD coordinates in logical 426x240 space.
 */
export function configureHdCanvas(
  canvas: { width: number; height: number },
  ctx: Pick<CanvasRenderingContext2D, 'setTransform' | 'imageSmoothingEnabled'>,
): void {
  canvas.width = VIEWPORT_WIDTH * HD_RENDER_SCALE;
  canvas.height = VIEWPORT_HEIGHT * HD_RENDER_SCALE;
  ctx.setTransform(HD_RENDER_SCALE, 0, 0, HD_RENDER_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

/** Snap a logical value to the exact 1-HD-pixel grid (0.5 logical unit on 852x480 2x buffer). */
function hpx(v: number): number {
  return Math.round(v * 2) / 2;
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  palette: ThemePalette,
  cameraX: number,
  frameTick: number,
): void {
  // Multi-stop 32-bit atmospheric sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, VIEWPORT_HEIGHT);
  if (theme === 'dusk_wilds') {
    grad.addColorStop(0, '#1d1430');
    grad.addColorStop(0.28, palette.skyTop);
    grad.addColorStop(0.58, '#7a3548');
    grad.addColorStop(0.84, palette.skyBottom);
    grad.addColorStop(1, '#f29f58');
  } else if (theme === 'night_fortress') {
    grad.addColorStop(0, '#050814');
    grad.addColorStop(0.32, palette.skyTop);
    grad.addColorStop(0.68, palette.skyBottom);
    grad.addColorStop(1, '#2f4c7a');
  } else if (theme === 'skybridge') {
    grad.addColorStop(0, '#12264a');
    grad.addColorStop(0.35, palette.skyTop);
    grad.addColorStop(0.72, palette.skyBottom);
    grad.addColorStop(1, '#8ee0f5');
  } else {
    grad.addColorStop(0, '#0d0407');
    grad.addColorStop(0.3, palette.skyTop);
    grad.addColorStop(0.68, palette.skyBottom);
    grad.addColorStop(0.88, '#a63317');
    grad.addColorStop(1, '#ff7722');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

  // Sun / Moon orb with soft 32-bit multi-layer halo glow & rim highlight
  const orbX = theme === 'lava_castle' ? 344 : 322;
  const orbY = theme === 'dusk_wilds' ? 92 : 54;
  const orbR = theme === 'dusk_wilds' ? 22 : 14;
  const orbColor =
    theme === 'night_fortress' ? '#dceaff' : theme === 'lava_castle' ? '#ff6a1a' : '#ffcf6e';
  const haloColor =
    theme === 'night_fortress' ? '#7aa8ff' : theme === 'lava_castle' ? '#ff3d00' : '#ff9944';
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = haloColor;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.24;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 1.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = orbColor;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();
  // Specular crescent highlight on orb
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(orbX - orbR * 0.22, orbY - orbR * 0.22, orbR * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Atmospheric stars / translucent clouds / rising embers at 0.5-unit HD precision
  if (theme === 'night_fortress' || theme === 'dusk_wilds') {
    for (let i = 0; i < 28; i++) {
      const sx = hpx(((i * 47.5 - cameraX * 0.06) % VIEWPORT_WIDTH + VIEWPORT_WIDTH) % VIEWPORT_WIDTH);
      const sy = hpx(18 + ((i * 23.5) % 86));
      const twinkle = (Math.floor(frameTick / 16) + i) % 4 === 0;
      const starColor = theme === 'dusk_wilds' ? '#ffefc4' : '#dcecff';
      ctx.fillStyle = starColor;
      ctx.fillRect(sx, sy, twinkle ? 1 : 0.5, twinkle ? 1 : 0.5);
      if (twinkle) {
        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - 1, sy + 0.25, 3, 0.5);
        ctx.fillRect(sx + 0.25, sy - 1, 0.5, 3);
        ctx.restore();
      }
    }
    // Subtle drifting high-altitude dusk/night cloud bands
    ctx.save();
    ctx.globalAlpha = theme === 'dusk_wilds' ? 0.2 : 0.12;
    for (let i = 0; i < 5; i++) {
      const cx = hpx(
        (((i * 108 - cameraX * 0.09 - frameTick * 0.08) % (VIEWPORT_WIDTH + 90)) +
          (VIEWPORT_WIDTH + 90)) %
          (VIEWPORT_WIDTH + 90) -
          45,
      );
      const cy = hpx(34 + (i % 3) * 20);
      ctx.fillStyle = theme === 'dusk_wilds' ? '#ffb385' : '#94b6e6';
      ctx.fillRect(cx, cy, 38, 4);
      ctx.fillRect(cx + 8, cy - 2.5, 22, 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx + 9, cy - 2.5, 18, 0.5);
    }
    ctx.restore();
  } else if (theme === 'skybridge') {
    for (let i = 0; i < 8; i++) {
      const cx = hpx(
        (((i * 84 - cameraX * 0.1 - frameTick * 0.12) % (VIEWPORT_WIDTH + 80)) +
          (VIEWPORT_WIDTH + 80)) %
          (VIEWPORT_WIDTH + 80) -
          40,
      );
      const cy = hpx(28 + (i % 4) * 20);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#82c8eb';
      ctx.fillRect(cx, cy + 2, 34, 4);
      ctx.fillStyle = '#e0f6ff';
      ctx.fillRect(cx + 2, cy, 30, 3.5);
      ctx.fillRect(cx + 8, cy - 3.5, 18, 3.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx + 9, cy - 3.5, 16, 1);
      ctx.restore();
    }
  } else {
    // Rising molten embers & ash streaks in Luoyang lava castle
    for (let i = 0; i < 24; i++) {
      const ex = hpx((i * 35.5 + Math.sin(frameTick * 0.04 + i) * 6 + frameTick * 0.25) % VIEWPORT_WIDTH);
      const ey = hpx(VIEWPORT_HEIGHT - ((i * 27 + frameTick * (0.65 + (i % 3) * 0.25)) % VIEWPORT_HEIGHT));
      ctx.fillStyle = i % 3 === 0 ? '#fff099' : i % 2 === 0 ? '#ff9f43' : '#ff5e1a';
      ctx.fillRect(ex, ey, i % 4 === 0 ? 1.5 : 1, i % 4 === 0 ? 1.5 : 1);
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#ff6a00';
      ctx.fillRect(ex, ey + 1.5, 0.5, 3);
      ctx.restore();
    }
  }

  // Parallax Layer 1 (far, 0.12x): layered mountain peaks with atmospheric rim highlight
  const farScroll = hpx(cameraX * 0.12);
  const farRim =
    theme === 'dusk_wilds'
      ? '#c97468'
      : theme === 'night_fortress'
        ? '#3f5f8f'
        : theme === 'skybridge'
          ? '#7ec5e8'
          : '#8f3022';
  for (let i = -1; i < 9; i++) {
    const mx = hpx(i * 68 - (farScroll % 68));
    const peakY = 104 + (Math.abs(i * 19) % 24);
    ctx.fillStyle = palette.mountainFar;
    ctx.beginPath();
    ctx.moveTo(mx - 8, VIEWPORT_HEIGHT);
    ctx.lineTo(mx + 34, peakY);
    ctx.lineTo(mx + 76, VIEWPORT_HEIGHT);
    ctx.closePath();
    ctx.fill();
    // Sun/moonward ridge rim highlight
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = farRim;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(mx + 34, peakY);
    ctx.lineTo(mx + 70, VIEWPORT_HEIGHT);
    ctx.stroke();
    ctx.restore();
  }

  // Parallax Layer 2 (mid, 0.24x): Ancient Chinese palace pagoda silhouettes with illuminated windows
  const midScroll = hpx(cameraX * 0.24);
  const pagodaColor =
    theme === 'dusk_wilds'
      ? '#422238'
      : theme === 'night_fortress'
        ? '#121d33'
        : theme === 'skybridge'
          ? '#234669'
          : '#2b0e12';
  const windowColor =
    theme === 'lava_castle' ? '#ff7b29' : theme === 'skybridge' ? '#7ce8ff' : '#ffd166';
  const windowGlow = Math.floor(frameTick / 20) % 2 === 0 ? 0.85 : 0.65;
  for (let i = -1; i < 6; i++) {
    const pxBase = hpx(i * 108 - (midScroll % 108) + 18);
    const towerTall = Math.abs(i) % 2 === 0;
    const baseY = 176;
    const tiers = towerTall ? 3 : 2;
    ctx.fillStyle = pagodaColor;
    // Lower hall body
    ctx.fillRect(pxBase, baseY - 12, 34, 68);
    for (let t = 0; t < tiers; t++) {
      const tw = 30 - t * 6;
      const ty = baseY - 18 - t * 14;
      const tx = pxBase + (34 - tw) / 2;
      // Tier body
      ctx.fillRect(tx + 2, ty, tw - 4, 12);
      // Upturned eaves roof silhouette
      ctx.fillRect(tx - 5, ty - 2, tw + 10, 2.5);
      ctx.fillRect(tx - 7, ty - 3.5, 4, 1.5);
      ctx.fillRect(tx + tw + 3, ty - 3.5, 4, 1.5);
      ctx.fillRect(tx - 2, ty - 4, tw + 4, 2);
      // Crisp 0.5px eave highlight
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = farRim;
      ctx.fillRect(tx - 6, ty - 3.5, tw + 12, 0.5);
      ctx.restore();
      // Illuminated palace lattice windows
      ctx.save();
      ctx.globalAlpha = windowGlow;
      ctx.fillStyle = windowColor;
      ctx.fillRect(tx + tw / 2 - 4, ty + 3.5, 2.5, 4);
      ctx.fillRect(tx + tw / 2 + 1.5, ty + 3.5, 2.5, 4);
      ctx.restore();
    }
    // Spire finial atop roof
    const topY = baseY - 18 - (tiers - 1) * 14 - 4;
    ctx.fillStyle = pagodaColor;
    ctx.fillRect(pxBase + 16, topY - 7, 2, 7);
    ctx.fillRect(pxBase + 15.5, topY - 8.5, 3, 1.5);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = windowColor;
    ctx.fillRect(pxBase + 16.5, topY - 8, 1, 1);
    ctx.restore();
  }

  // Parallax Layer 3 (near, 0.4x): detailed ridges / bridge arches / battlement parapets
  const nearScroll = hpx(cameraX * 0.4);
  for (let i = -1; i < 12; i++) {
    const nx = hpx(i * 48 - (nearScroll % 48));
    const ridgeY = 174 + (Math.abs(i) % 3) * 8;
    ctx.fillStyle = palette.mountainNear;
    ctx.fillRect(nx, ridgeY, 48, 66);
    // Crisp 0.5px top rim highlight
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(nx, ridgeY, 48, 0.5);
    ctx.restore();
    if (theme === 'night_fortress' || theme === 'lava_castle') {
      ctx.fillStyle = palette.mountainNear;
      ctx.fillRect(nx + 4, ridgeY - 4, 8, 4);
      ctx.fillRect(nx + 20, ridgeY - 4, 8, 4);
      ctx.fillRect(nx + 36, ridgeY - 4, 8, 4);
    } else if (theme === 'skybridge') {
      // Bridge arches with recessed stone highlight
      ctx.fillStyle = '#14294a';
      ctx.fillRect(nx + 12, 198, 24, 42);
      ctx.fillStyle = '#3b6d96';
      ctx.fillRect(nx + 11.5, 197.5, 25, 0.5);
    }
  }

  // Soft atmospheric horizon mist separating parallax background from crisp gameplay plane
  const mist = ctx.createLinearGradient(0, 168, 0, VIEWPORT_HEIGHT);
  mist.addColorStop(0, 'rgba(255, 255, 255, 0)');
  mist.addColorStop(
    1,
    theme === 'lava_castle'
      ? 'rgba(255, 90, 20, 0.16)'
      : theme === 'skybridge'
        ? 'rgba(180, 240, 255, 0.18)'
        : theme === 'night_fortress'
          ? 'rgba(70, 110, 180, 0.15)'
          : 'rgba(240, 150, 90, 0.16)',
  );
  ctx.fillStyle = mist;
  ctx.fillRect(0, 168, VIEWPORT_WIDTH, VIEWPORT_HEIGHT - 168);
}

function drawTileGrid(
  ctx: CanvasRenderingContext2D,
  state: Readonly<WorldState>,
  palette: ThemePalette,
  frameTick: number,
): void {
  const { level, cameraX } = state;
  const startCol = Math.max(0, Math.floor(cameraX / TILE_SIZE) - 1);
  const endCol = Math.min(level.cols - 1, Math.ceil((cameraX + VIEWPORT_WIDTH) / TILE_SIZE) + 1);

  for (let row = 0; row < level.rows; row++) {
    for (let col = startCol; col <= endCol; col++) {
      const tile = level.grid.getTile(col, row);
      if (tile === TileType.Empty) {
        continue;
      }
      const x = Math.round(col * TILE_SIZE - cameraX);
      const y = row * TILE_SIZE;

      switch (tile) {
        case TileType.Solid: {
          // Ground body with crisp 16-bit dark outline bevel & subtle soil strata
          ctx.fillStyle = palette.ground;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          const above = row > 0 ? level.grid.getTile(col, row - 1) : TileType.Empty;
          const left = col > 0 ? level.grid.getTile(col - 1, row) : TileType.Solid;
          const right = col < level.cols - 1 ? level.grid.getTile(col + 1, row) : TileType.Solid;
          // Sub-surface mortar/stone variation
          ctx.fillStyle = palette.mountainNear;
          ctx.fillRect(x, y + TILE_SIZE - 2, TILE_SIZE, 2);
          ctx.fillRect(x + 2, y + 7, 3, 2);
          ctx.fillRect(x + 10, y + 10, 4, 2);
          ctx.fillRect(x + 6, y + 12, 2, 2);
          // Warm rock highlights
          ctx.fillStyle = palette.brickLight;
          ctx.fillRect(x + 3, y + 8, 2, 1);
          ctx.fillRect(x + 11, y + 11, 2, 1);
          if (above !== TileType.Solid) {
            // Layered top turf/ledge cap with crisp #14101c ink line
            ctx.fillStyle = '#14101c';
            ctx.fillRect(x, y, TILE_SIZE, 1);
            ctx.fillRect(x, y + 4, TILE_SIZE, 1);
            ctx.fillStyle = palette.groundTop;
            ctx.fillRect(x, y + 1, TILE_SIZE, 3);
            ctx.fillStyle = palette.accent;
            ctx.fillRect(x + 1, y + 1, 5, 1);
            ctx.fillRect(x + 9, y + 1, 4, 1);
            // Tuft overhang pixels
            ctx.fillStyle = palette.groundTop;
            ctx.fillRect(x + 3, y + 5, 2, 1);
            ctx.fillRect(x + 11, y + 5, 3, 1);
          }
          if (left !== TileType.Solid) {
            ctx.fillStyle = '#14101c';
            ctx.fillRect(x, y, 1, TILE_SIZE);
          }
          if (right !== TileType.Solid) {
            ctx.fillStyle = '#14101c';
            ctx.fillRect(x + TILE_SIZE - 1, y, 1, TILE_SIZE);
          }
          break;
        }
        case TileType.CrackedBrick: {
          // Classic SNES 4-course beveled brick block with crisp #14101c border & cracks
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          // Dark mortar base
          ctx.fillStyle = '#2a1815';
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          // Top brick row (2 halves)
          ctx.fillStyle = palette.brick;
          ctx.fillRect(x + 1, y + 1, 7, 6);
          ctx.fillRect(x + 9, y + 1, 6, 6);
          ctx.fillStyle = palette.brickLight;
          ctx.fillRect(x + 1, y + 1, 6, 2);
          ctx.fillRect(x + 9, y + 1, 5, 2);
          // Bottom brick row (offset courses)
          ctx.fillStyle = palette.brick;
          ctx.fillRect(x + 1, y + 8, 3, 7);
          ctx.fillRect(x + 5, y + 8, 7, 7);
          ctx.fillRect(x + 13, y + 8, 2, 7);
          ctx.fillStyle = palette.brickLight;
          ctx.fillRect(x + 1, y + 8, 3, 2);
          ctx.fillRect(x + 5, y + 8, 6, 2);
          ctx.fillRect(x + 13, y + 8, 2, 2);
          // Crisp dark mortar & shadow bottom edges
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x + 1, y + 7, TILE_SIZE - 2, 1);
          ctx.fillRect(x + 8, y + 1, 1, 6);
          ctx.fillRect(x + 4, y + 8, 1, 7);
          ctx.fillRect(x + 12, y + 8, 1, 7);
          // Jagged crack detail
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x + 6, y + 3, 1, 4);
          ctx.fillRect(x + 7, y + 6, 2, 2);
          ctx.fillRect(x + 8, y + 8, 1, 4);
          break;
        }
        case TileType.SupplyBlock: {
          // Warm classic Super Mario golden-amber '?' block with crisp #14101c border & bevel
          const pulse = Math.floor(frameTick / 10) % 2;
          const bodyColor = pulse === 0 ? '#f5a623' : '#ffbc38';
          const hiColor = pulse === 0 ? '#ffe26a' : '#fff099';
          // 1px dark outer pixel border
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          // Main amber body
          ctx.fillStyle = bodyColor;
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          // Top & left bright bevel highlight
          ctx.fillStyle = hiColor;
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 3, 2);
          ctx.fillRect(x + 1, y + 1, 2, TILE_SIZE - 3);
          // Bottom & right deep amber shadow bevel
          ctx.fillStyle = '#b86b00';
          ctx.fillRect(x + 1, y + TILE_SIZE - 3, TILE_SIZE - 2, 2);
          ctx.fillRect(x + TILE_SIZE - 3, y + 2, 2, TILE_SIZE - 3);
          // 4 dark corner rivets
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x + 2, y + 2, 1, 1);
          ctx.fillRect(x + 13, y + 2, 1, 1);
          ctx.fillRect(x + 2, y + 13, 1, 1);
          ctx.fillRect(x + 13, y + 13, 1, 1);
          // Crisp pixel '?' glyph with dark drop shadow
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x + 6, y + 4, 5, 2);
          ctx.fillRect(x + 5, y + 5, 2, 2);
          ctx.fillRect(x + 9, y + 5, 2, 3);
          ctx.fillRect(x + 7, y + 7, 3, 2);
          ctx.fillRect(x + 7, y + 8, 2, 2);
          ctx.fillRect(x + 7, y + 11, 2, 2);
          // Warm bright '?' face shifted 1px up-left
          ctx.fillStyle = '#fff6cc';
          ctx.fillRect(x + 5, y + 3, 5, 2);
          ctx.fillRect(x + 4, y + 4, 2, 2);
          ctx.fillRect(x + 8, y + 4, 2, 3);
          ctx.fillRect(x + 6, y + 6, 3, 2);
          ctx.fillRect(x + 6, y + 7, 2, 2);
          ctx.fillRect(x + 6, y + 10, 2, 2);
          break;
        }
        case TileType.UsedBlock: {
          // Spent riveted bronze/iron block with crisp #14101c bevels
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = palette.used;
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          // Top/left dim highlight & bottom/right shadow bevel
          ctx.fillStyle = '#7c7067';
          ctx.fillRect(x + 1, y + 1, TILE_SIZE - 3, 1);
          ctx.fillRect(x + 1, y + 1, 1, TILE_SIZE - 3);
          ctx.fillStyle = '#2d2622';
          ctx.fillRect(x + 1, y + TILE_SIZE - 2, TILE_SIZE - 2, 1);
          ctx.fillRect(x + TILE_SIZE - 2, y + 2, 1, TILE_SIZE - 2);
          // 4 inset rivets
          ctx.fillStyle = '#14101c';
          ctx.fillRect(x + 3, y + 3, 2, 2);
          ctx.fillRect(x + 11, y + 3, 2, 2);
          ctx.fillRect(x + 3, y + 11, 2, 2);
          ctx.fillRect(x + 11, y + 11, 2, 2);
          ctx.fillStyle = '#6e655e';
          ctx.fillRect(x + 3, y + 3, 1, 1);
          ctx.fillRect(x + 11, y + 3, 1, 1);
          ctx.fillRect(x + 3, y + 11, 1, 1);
          ctx.fillRect(x + 11, y + 11, 1, 1);
          break;
        }
        case TileType.Lava: {
          const wave = Math.floor((frameTick + col * 6) / 6) % 2;
          ctx.fillStyle = palette.lava;
          ctx.fillRect(x, y + 2, TILE_SIZE, TILE_SIZE - 2);
          ctx.fillStyle = wave === 0 ? '#ffd166' : '#ff922b';
          ctx.fillRect(x, y + wave, TILE_SIZE, 3);
          ctx.fillRect(x + 3 + wave * 3, y + 6, 4, 2);
          break;
        }
        case TileType.InvisibleSecretBlock: {
          // Twinkling golden star sparkles clueing the hidden secret block
          const phase = Math.floor(frameTick / 8) % 4;
          const sx = x + 3 + ((phase * 3) % 10);
          const sy = y + 3 + ((phase * 5) % 10);
          ctx.fillStyle = phase % 2 === 0 ? '#ffe169' : '#ffffff';
          ctx.fillRect(sx, sy, 2, 2);
          ctx.fillRect(sx - 1, sy, 4, 1);
          ctx.fillRect(sx, sy - 1, 1, 4);
          const sx2 = x + 11 - ((phase * 3) % 8);
          const sy2 = y + TILE_SIZE - 3;
          ctx.fillStyle = phase % 2 === 0 ? '#ffffff' : '#ffe169';
          ctx.fillRect(sx2, sy2, 2, 2);
          break;
        }
        case TileType.DryWellPortal: {
          // Pulsing vertical 5-color aura column (五色毫光) rising 40px above well rim
          const auraColors = ['#ff4d6d', '#ffd23f', '#38e89e', '#3ce3ff', '#b366ff'];
          const shift = Math.floor(frameTick / 5) % auraColors.length;
          ctx.save();
          ctx.globalAlpha = 0.52 + 0.16 * Math.sin(frameTick * 0.2);
          for (let seg = 0; seg < 5; seg++) {
            const segY = y - (seg + 1) * 8;
            ctx.fillStyle = auraColors[(seg + shift) % auraColors.length];
            const w = seg >= 3 ? 8 : 10;
            ctx.fillRect(x + Math.floor((TILE_SIZE - w) / 2), segY, w, 8);
          }
          ctx.restore();
          ctx.fillStyle = '#3b404c';
          ctx.fillRect(x + 1, y, TILE_SIZE - 2, TILE_SIZE);
          ctx.fillStyle = '#141720';
          ctx.fillRect(x + 3, y + 2, TILE_SIZE - 6, TILE_SIZE - 4);
          ctx.fillStyle = palette.accent;
          ctx.fillRect(x + 2, y + 1, TILE_SIZE - 4, 2);
          break;
        }
        case TileType.Flagpole: {
          ctx.fillStyle = '#dce7f5';
          ctx.fillRect(x + 7, y, 2, TILE_SIZE);
          const above = row > 0 ? level.grid.getTile(col, row - 1) : TileType.Empty;
          if (above !== TileType.Flagpole) {
            // Flag finial & fluttering faction banner
            ctx.fillStyle = palette.accent;
            ctx.fillRect(x + 5, y - 3, 6, 4);
            const flagWave = Math.floor(frameTick / 8) % 2;
            ctx.fillStyle =
              state.faction === 'wei'
                ? '#5e2b97'
                : state.faction === 'shu'
                  ? '#268a4e'
                  : '#d44a20';
            ctx.fillRect(x + 9, y + 2, 12, 8 + flagWave);
            ctx.fillStyle = '#ffe45e';
            ctx.fillRect(x + 11, y + 4, 6, 2);
          }
          break;
        }
        case TileType.BridgeSwitch: {
          const glow = Math.floor(frameTick / 6) % 2;
          ctx.fillStyle = '#3d2817';
          ctx.fillRect(x + 6, y + 6, 4, 10);
          ctx.fillStyle = glow === 0 ? '#ffd23f' : '#ff6b35';
          ctx.fillRect(x + 2, y + 1, 12, 6);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + 4, y + 2, 8, 2);
          break;
        }
      }
    }
  }
}

function drawPowerUp(
  ctx: CanvasRenderingContext2D,
  pu: Readonly<PowerUpEntity>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  const bob = Math.round(Math.sin(frameTick * 0.14 + pu.x * 0.05) * 2);
  const x = Math.round(screenX);
  const y = Math.round(screenY + bob);

  if (pu.kind === 'jade_core') {
    // 16-bit Mecha Armor Chestplate / Shield Core
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x - 1, y + 1, 14, 10);
    ctx.fillRect(x + 1, y, 10, 12);
    // Silver/gold pauldrons
    ctx.fillStyle = '#c8d6e5';
    ctx.fillRect(x, y + 2, 3, 4);
    ctx.fillRect(x + 9, y + 2, 3, 4);
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(x, y + 2, 3, 1);
    ctx.fillRect(x + 9, y + 2, 3, 1);
    // Armored chestplate body
    ctx.fillStyle = '#3b4a5e';
    ctx.fillRect(x + 2, y + 1, 8, 9);
    ctx.fillStyle = '#5c728a';
    ctx.fillRect(x + 3, y + 2, 6, 7);
    // Emerald glowing center gem
    ctx.fillStyle = '#0c5933';
    ctx.fillRect(x + 4, y + 3, 4, 4);
    ctx.fillStyle = '#2ecc71';
    ctx.fillRect(x + 4, y + 3, 4, 3);
    ctx.fillStyle = '#a8ffd0';
    ctx.fillRect(x + 5, y + 4, 2, 2);
    // Gold lower belt rim
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(x + 3, y + 9, 6, 1);
    // Crisp tiny badge
    ctx.save();
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#14101c';
    ctx.fillText('甲', x + 7, y);
    ctx.fillStyle = '#a8ffd0';
    ctx.fillText('甲', x + 6, y - 1);
    ctx.restore();
  } else if (pu.kind === 'beam_core') {
    // 16-bit Winged Beam Thruster Core
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x - 2, y + 1, 16, 7);
    ctx.fillRect(x + 2, y, 8, 12);
    // Swept cyan/gold energy wings
    ctx.fillStyle = '#3ce3ff';
    ctx.fillRect(x - 1, y + 2, 4, 3);
    ctx.fillRect(x + 9, y + 2, 4, 3);
    ctx.fillRect(x, y + 5, 3, 2);
    ctx.fillRect(x + 9, y + 5, 3, 2);
    ctx.fillStyle = '#ffe169';
    ctx.fillRect(x - 1, y + 2, 3, 1);
    ctx.fillRect(x + 10, y + 2, 3, 1);
    // Bright yellow thruster core
    ctx.fillStyle = '#1d3a54';
    ctx.fillRect(x + 3, y + 1, 6, 10);
    ctx.fillStyle = '#ffe169';
    ctx.fillRect(x + 4, y + 2, 4, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 5, y + 3, 2, 3);
    // Exhaust flare
    const flare = Math.floor(frameTick / 4) % 2;
    ctx.fillStyle = flare === 0 ? '#3ce3ff' : '#fff08a';
    ctx.fillRect(x + 4, y + 8, 4, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 5, y + 8, 2, 1);
    // Crisp tiny badge
    ctx.save();
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#14101c';
    ctx.fillText('光', x + 7, y);
    ctx.fillStyle = '#70e1ff';
    ctx.fillText('光', x + 6, y - 1);
    ctx.restore();
  } else {
    // 16-bit spinning Golden Coin with #14101c outline & shine highlight
    const spin = Math.floor(frameTick / 6) % 4;
    const coinW = spin === 2 ? 4 : spin === 1 || spin === 3 ? 6 : 8;
    const offsetX = Math.floor((8 - coinW) / 2);
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x + 1 + offsetX, y + 1, coinW + 2, 10);
    ctx.fillStyle = '#b37400';
    ctx.fillRect(x + 2 + offsetX, y + 2, coinW, 8);
    ctx.fillStyle = spin === 0 ? '#ffd23f' : '#ffe45e';
    ctx.fillRect(x + 2 + offsetX, y + 2, Math.max(2, coinW - 1), 7);
    if (coinW >= 6) {
      ctx.fillStyle = '#b37400';
      ctx.fillRect(x + 4 + offsetX, y + 4, Math.max(2, coinW - 4), 4);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 3 + offsetX, y + 3, 2, 2);
  }
}

function drawSecretItem(
  ctx: CanvasRenderingContext2D,
  item: Readonly<SecretCollectible>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!item.revealed || item.collected) {
    return;
  }
  const bob = hpx(Math.sin(frameTick * 0.16) * 2);
  const x = hpx(screenX);
  const y = hpx(screenY + bob);

  // Multi-layer 32-bit bloom beacon beam rising above uncollected revealed secret item
  ctx.save();
  const beamPulse = Math.floor(frameTick / 6) % 2;
  ctx.globalAlpha = beamPulse === 0 ? 0.18 : 0.11;
  ctx.fillStyle = '#3ce3ff';
  ctx.fillRect(x - 1, y - 62, item.w + 2, 62);
  ctx.globalAlpha = beamPulse === 0 ? 0.42 : 0.28;
  ctx.fillStyle = beamPulse === 0 ? '#ffe169' : '#3ce3ff';
  ctx.fillRect(x + 2, y - 58, item.w - 4, 58);
  ctx.globalAlpha = beamPulse === 0 ? 0.7 : 0.44;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + 5, y - 58, 1.5, 58);
  // Rising 0.5px HD sparkle motes inside beacon
  for (let i = 0; i < 4; i++) {
    const moteY = hpx(y - ((frameTick * 0.8 + i * 14) % 52));
    const moteX = hpx(x + 2 + ((i * 3.5) % 8));
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#ffe885';
    ctx.fillRect(moteX, moteY, 1, 1);
  }
  ctx.restore();

  // Soft pulsing golden radial halo
  ctx.save();
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = '#ffe169';
  ctx.fillRect(x - 4, y - 4, item.w + 8, item.h + 8);
  ctx.globalAlpha = 0.55;
  ctx.fillRect(x - 2, y - 2, item.w + 4, item.h + 4);
  ctx.restore();

  if (item.id === 'sevenStarBlade') {
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x + 1.5, y + 0.5, 9, 11);
    ctx.fillStyle = '#1f2d40';
    ctx.fillRect(x + 2, y + 1, 8, 10);
    ctx.fillStyle = '#70e1ff';
    ctx.fillRect(x + 4.5, y - 0.5, 3, 8.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 5.5, y, 0.5, 7);
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(x + 2, y + 7, 8, 2);
    ctx.fillRect(x + 5, y + 9, 2, 3);
    ctx.fillStyle = '#fff5b0';
    ctx.fillRect(x + 2.5, y + 7, 3, 0.5);
  } else if (item.id === 'imperialSeal') {
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x + 0.5, y + 2.5, 11, 9);
    ctx.fillStyle = '#13543a';
    ctx.fillRect(x + 1, y + 3, 10, 8);
    ctx.fillStyle = '#38e89e';
    ctx.fillRect(x + 2, y + 4, 8, 6);
    ctx.fillStyle = '#b8ffdf';
    ctx.fillRect(x + 2.5, y + 4.5, 6, 1);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(x + 4, y + 0.5, 4, 3.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 4.5, y + 1, 1.5, 1);
  } else {
    ctx.fillStyle = '#14101c';
    ctx.fillRect(x + 0.5, y + 1.5, 11, 9);
    ctx.fillStyle = '#6b1d35';
    ctx.fillRect(x + 1, y + 2, 10, 8);
    ctx.fillStyle = '#f7e1c1';
    ctx.fillRect(x + 2, y + 3, 8, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 2.5, y + 3.5, 7, 0.5);
    ctx.fillStyle = '#e03e52';
    ctx.fillRect(x + 4, y + 5, 4, 2);
    ctx.fillStyle = '#ff9aa8';
    ctx.fillRect(x + 4.5, y + 5, 1.5, 0.5);
  }
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  proj: Readonly<Projectile>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  const x = hpx(screenX);
  const y = hpx(screenY);
  const flash = Math.floor(frameTick / 3) % 2;

  switch (proj.kind) {
    case 'beam_wave':
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x - 1.5, y - 1, proj.w + 3, proj.h + 2);
      ctx.restore();
      ctx.fillStyle = '#1b88cc';
      ctx.fillRect(x, y + 0.5, proj.w, proj.h - 1);
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x + 0.5, y + 1, proj.w - 1, proj.h - 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 2, y + 1.5, proj.w - 3.5, Math.max(1, proj.h - 3));
      // 0.5px trailing shimmer spark
      ctx.fillStyle = flash === 0 ? '#a8f8ff' : '#ffffff';
      ctx.fillRect(x - 2, y + proj.h * 0.5, 1.5, 0.5);
      break;
    case 'charged_super_wave': {
      // Giant 28x18 golden-cyan piercing crescent wave with 32-bit bloom & HD spark trail
      const dir = proj.vx >= 0 ? 1 : -1;
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x - 2, y - 2, proj.w + 4, proj.h + 4);
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#ffe169';
      ctx.fillRect(x - 0.5, y - 0.5, proj.w + 1, proj.h + 1);
      ctx.restore();
      ctx.fillStyle = '#1c96d4';
      ctx.fillRect(x + 0.5, y - 0.5, proj.w - 1, proj.h + 1);
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x + 1, y, proj.w - 2, proj.h);
      ctx.fillStyle = flash === 0 ? '#ffe169' : '#ffd23f';
      ctx.fillRect(x + 3, y + 2, proj.w - 6, proj.h - 4);
      // Bright curved crescent leading edge
      const edgeX = dir === 1 ? x + proj.w - 8 : x + 2;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(edgeX, y + 2, 6, proj.h - 4);
      ctx.fillRect(dir === 1 ? x + proj.w - 4 : x, y + 5, 4, proj.h - 10);
      // Inner white beam core
      ctx.fillRect(x + 6, y + 6, proj.w - 12, proj.h - 12);
      // Crisp 0.5px HD trailing sparks
      const trailX = dir === 1 ? x - 4 : x + proj.w;
      ctx.fillStyle = flash === 0 ? '#ffffff' : '#ffe169';
      ctx.fillRect(trailX, y + 2.5, 2.5, 1.5);
      ctx.fillRect(trailX + (dir === 1 ? -3.5 : 2.5), y + proj.h - 4.5, 2.5, 1.5);
      ctx.fillStyle = '#70f3ff';
      ctx.fillRect(trailX + (dir === 1 ? -2 : 1.5), y + proj.h * 0.5 - 0.5, 3, 1);
      break;
    }
    case 'arrow_eyeball':
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ff5252';
      ctx.fillRect(x + proj.w - 6, y - 1, 7, proj.h + 2);
      ctx.restore();
      ctx.fillStyle = '#14101c';
      ctx.fillRect(x - 0.5, y + 1.5, proj.w - 2, 3);
      ctx.fillStyle = '#d9d9e6';
      ctx.fillRect(x, y + 2, proj.w - 3, 2);
      ctx.fillStyle = '#e03e3e';
      ctx.fillRect(x + proj.w - 5, y, 5, proj.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + proj.w - 3, y + 1.5, 2, 2);
      ctx.fillStyle = '#14101c';
      ctx.fillRect(x + proj.w - 2, y + 2, 1, 1);
      break;
    case 'beam_arrow':
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x - 1, y - 0.5, proj.w + 2, 6);
      ctx.restore();
      ctx.fillStyle = '#3ce3ff';
      ctx.fillRect(x, y + 1, proj.w, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 2, y + 1.5, proj.w - 3, 1.5);
      ctx.fillRect(x + proj.w - 1, y + 2, 1.5, 0.5);
      break;
    case 'crescent_beam':
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#2ecc71';
      ctx.fillRect(x + 0.5, y - 1.5, proj.w - 1, proj.h + 3);
      ctx.restore();
      ctx.fillStyle = '#16874a';
      ctx.fillRect(x + 1.5, y, proj.w - 3, proj.h);
      ctx.fillStyle = '#2ecc71';
      ctx.fillRect(x + 2, y + 0.5, proj.w - 4, proj.h - 1);
      ctx.fillStyle = '#a8ffd0';
      ctx.fillRect(x + 4, y + 2, proj.w - 6, proj.h - 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + proj.w - 4, y + 2, 1.5, proj.h - 4);
      break;
    case 'flame_spear':
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#ff5a1f';
      ctx.fillRect(x - 1.5, y - 1, proj.w + 3, proj.h + 2);
      ctx.restore();
      ctx.fillStyle = flash === 0 ? '#ff5a1f' : '#ff9f1c';
      ctx.fillRect(x, y + 1, proj.w, proj.h - 2);
      ctx.fillStyle = '#fff08a';
      ctx.fillRect(x + 3.5, y + 1.5, proj.w - 4.5, proj.h - 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + proj.w - 4, y + 2, 2.5, Math.max(1, proj.h - 4));
      break;
    case 'electric_spear':
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#56e3ff';
      ctx.fillRect(x - 1, y - 0.5, proj.w + 2, 6.5);
      ctx.restore();
      ctx.fillStyle = flash === 0 ? '#56e3ff' : '#ffe45e';
      ctx.fillRect(x, y + 1, proj.w, 2);
      ctx.fillRect(x + 2, y + 3, proj.w - 2, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 3, y + 2, proj.w - 5, 1);
      break;
    case 'steel_whip_wave':
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(x - 1, y - 0.5, proj.w + 2, proj.h + 1);
      ctx.restore();
      ctx.fillStyle = '#14101c';
      ctx.fillRect(x - 0.5, y + 0.5, proj.w + 1, proj.h - 1);
      ctx.fillStyle = '#d4a024';
      ctx.fillRect(x, y + 1, proj.w, proj.h - 2);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(x + 2, y + 1.5, 4, 2);
      ctx.fillRect(x + 9, y + 1.5, 4, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 2.5, y + 1.5, 1.5, 0.5);
      break;
    case 'enemy_fireball':
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#ff3d00';
      ctx.fillRect(x - 1.5, y - 1.5, proj.w + 3, proj.h + 3);
      ctx.restore();
      ctx.fillStyle = '#ff3d00';
      ctx.fillRect(x, y + 1, proj.w, proj.h - 2);
      ctx.fillRect(x + 1, y, proj.w - 2, proj.h);
      ctx.fillStyle = flash === 0 ? '#ffd166' : '#ffffff';
      ctx.fillRect(x + 2, y + 2, 4, 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + 2.5, y + 2.5, 1.5, 1.5);
      break;
  }
}

function drawBossHpBar(
  ctx: CanvasRenderingContext2D,
  boss: Readonly<BossState>,
): void {
  const spec = BOSS_SPECS[boss.id];
  const barW = 148;
  const barX = Math.round((VIEWPORT_WIDTH - barW) / 2);
  const panelY = 20;
  const panelH = 20;
  const labelY = 26;
  const cellY = 32;
  const cellH = 5;

  ctx.fillStyle = 'rgba(10, 12, 20, 0.85)';
  ctx.fillRect(barX - 4, panelY, barW + 8, panelH);
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX - 4, panelY, barW + 8, panelH);

  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = boss.phase === 2 ? '#ff922b' : '#ffe45e';
  ctx.fillText(`BOSS ${spec.name}`, VIEWPORT_WIDTH / 2, labelY);

  const gap = 2;
  const cellW = Math.floor((barW - gap * (boss.maxHp - 1)) / boss.maxHp);
  for (let i = 0; i < boss.maxHp; i++) {
    const cx = barX + i * (cellW + gap);
    ctx.fillStyle = '#2a222b';
    ctx.fillRect(cx, cellY, cellW, cellH);
    if (i < boss.hp) {
      ctx.fillStyle = boss.phase === 2 ? '#ff6a00' : '#e63946';
      ctx.fillRect(cx, cellY, cellW, cellH);
      ctx.fillStyle = boss.phase === 2 ? '#ffd166' : '#ff99a2';
      ctx.fillRect(cx, cellY, cellW, 2);
    }
  }
}

function drawHud(ctx: CanvasRenderingContext2D, state: Readonly<WorldState>): void {
  // Top retro HUD bar
  ctx.fillStyle = 'rgba(12, 16, 28, 0.78)';
  ctx.fillRect(0, 0, VIEWPORT_WIDTH, 18);
  ctx.fillStyle = '#f5c542';
  ctx.fillRect(0, 17, VIEWPORT_WIDTH, 1);

  const secretsCount = countSecrets(state);
  const timeLeft = Math.max(0, Math.ceil(state.stageTimer));

  ctx.font = 'bold 8px monospace';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe45e';
  ctx.fillText(`${FACTION_LABELS[state.faction]}・${state.level.title}`, 6, 9);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`SCORE ${Math.floor(state.hero.score)}`, 188, 9);

  ctx.fillStyle = '#ff7b89';
  ctx.fillText(`HP ${state.hero.lives}`, 268, 9);

  ctx.fillStyle = '#56f0c4';
  ctx.fillText(`密寶 ${secretsCount}/3`, 326, 9);

  ctx.textAlign = 'right';
  ctx.fillStyle = timeLeft <= 30 ? '#ff6b6b' : '#dce7f5';
  ctx.fillText(`TIME ${timeLeft}`, VIEWPORT_WIDTH - 6, 9);

  // Compact Lv.3 Thruster Fuel ('翼') & Charge ('氣') gauges below top HUD left
  let gaugeY = 22;
  if (state.hero.tier === 3) {
    const ratio = Math.max(0, Math.min(1, state.hero.hoverFuel / HERO_MAX_HOVER_FUEL));
    ctx.fillStyle = 'rgba(12, 16, 28, 0.8)';
    ctx.fillRect(6, gaugeY, 58, 9);
    ctx.fillStyle = '#3ce3ff';
    ctx.fillRect(19, gaugeY + 2, Math.round(42 * ratio), 5);
    ctx.strokeStyle = '#70e1ff';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, gaugeY + 1, 44, 7);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#70e1ff';
    ctx.fillText('翼', 8, gaugeY + 5);
    gaugeY += 11;
  }

  if (state.hero.chargeTimer > 0.15) {
    const ratio = Math.max(0, Math.min(1, state.hero.chargeTimer / HERO_CHARGE_TIME));
    const isFull = state.hero.chargeTimer >= HERO_CHARGE_TIME - 1e-6;
    ctx.fillStyle = 'rgba(12, 16, 28, 0.8)';
    ctx.fillRect(6, gaugeY, 58, 9);
    ctx.fillStyle = isFull ? '#ffffff' : '#ffe169';
    ctx.fillRect(19, gaugeY + 2, Math.round(42 * ratio), 5);
    ctx.strokeStyle = isFull ? '#ffe169' : '#d4a024';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, gaugeY + 1, 44, 7);
    ctx.textAlign = 'left';
    ctx.fillStyle = isFull ? '#ffffff' : '#ffe169';
    ctx.fillText('氣', 8, gaugeY + 5);
  }

  if (state.bannerText) {
    const bannerY = state.boss?.alive ? 44 : 28;
    ctx.fillStyle = 'rgba(15, 18, 30, 0.88)';
    ctx.fillRect(46, bannerY, VIEWPORT_WIDTH - 92, 18);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 1;
    ctx.strokeRect(46, bannerY, VIEWPORT_WIDTH - 92, 18);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe97d';
    ctx.fillText(state.bannerText, VIEWPORT_WIDTH / 2, bannerY + 9);
  }
}

function drawScreenOverlay(
  ctx: CanvasRenderingContext2D,
  state: Readonly<WorldState>,
  frameTick: number,
): void {
  const pulse = Math.floor(frameTick / 20) % 2;

  switch (state.screen) {
    case 'playing':
      return;

    case 'title': {
      ctx.fillStyle = 'rgba(12, 14, 26, 0.72)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

      ctx.strokeStyle = '#f5c542';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 22, VIEWPORT_WIDTH - 48, VIEWPORT_HEIGHT - 44);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = 'bold 20px monospace';
      ctx.fillStyle = '#241300';
      ctx.fillText('機甲三國傳：討董篇', VIEWPORT_WIDTH / 2 + 2, 68 + 2);
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('機甲三國傳：討董篇', VIEWPORT_WIDTH / 2, 68);

      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = '#7ce8ff';
      ctx.fillText('MECHA SANGUO EP.1 — FALL OF DONG ZHUO', VIEWPORT_WIDTH / 2, 92);

      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = pulse === 0 ? '#ffffff' : '#ffe45e';
      ctx.fillText('PRESS START / 開始遊戲', VIEWPORT_WIDTH / 2, 148);

      ctx.font = '8px monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(
        `HI-SCORE ${Math.floor(state.saveData.highScore)}   密寶 ${countSecrets(state)}/3`,
        VIEWPORT_WIDTH / 2,
        186,
      );
      break;
    }

    case 'route_select': {
      ctx.fillStyle = 'rgba(12, 16, 28, 0.86)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('戰役路線選擇 ROUTE SELECT', VIEWPORT_WIDTH / 2, 26);

      const cards = [
        { label: '魏・滎陽', cleared: state.saveData.routesCleared.wei, color: '#5e2b97', locked: false },
        { label: '吳・汜水', cleared: state.saveData.routesCleared.wu, color: '#d44a20', locked: false },
        { label: '蜀・虎牢', cleared: state.saveData.routesCleared.shu, color: '#268a4e', locked: false },
        {
          label: '洛陽決戰',
          cleared: state.saveData.stage4Cleared,
          color: '#a82832',
          locked: !state.saveData.stage4Unlocked,
        },
      ];
      cards.forEach((card, idx) => {
        const cw = 84;
        const ch = 66;
        const cx = 24 + idx * 98;
        const cy = 54;
        ctx.fillStyle = card.locked ? '#232833' : card.color;
        ctx.fillRect(cx, cy, cw, ch);
        ctx.strokeStyle = card.cleared ? '#56f0c4' : '#f5c542';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, cy, cw, ch);

        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = card.locked ? '#7c8799' : '#ffffff';
        ctx.fillText(card.label, cx + cw / 2, cy + 26);
        ctx.font = '8px monospace';
        ctx.fillStyle = card.cleared ? '#56f0c4' : card.locked ? '#ff8a8a' : '#ffe97d';
        ctx.fillText(
          card.cleared ? 'CLEARED ★' : card.locked ? 'LOCKED' : `[${idx + 1}] PLAY`,
          cx + cw / 2,
          cy + 48,
        );
      });

      ctx.font = '8px monospace';
      ctx.fillStyle = '#dce7f5';
      const sec = state.saveData.secrets;
      ctx.fillText(
        `${sec.sevenStarBlade ? '★' : '☆'}${SECRET_LABELS.sevenStarBlade}  ${sec.imperialSeal ? '★' : '☆'}${SECRET_LABELS.imperialSeal}  ${sec.chainLetter ? '★' : '☆'}${SECRET_LABELS.chainLetter}`,
        VIEWPORT_WIDTH / 2,
        158,
      );
      break;
    }

    case 'paused': {
      ctx.fillStyle = 'rgba(8, 12, 22, 0.72)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('PAUSED 暫停中', VIEWPORT_WIDTH / 2, 106);
      ctx.font = '9px monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('PRESS P / ESC TO RESUME', VIEWPORT_WIDTH / 2, 134);
      break;
    }

    case 'stage_clear': {
      ctx.fillStyle = 'rgba(10, 28, 22, 0.8)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#56f0c4';
      ctx.fillText('STAGE CLEAR!', VIEWPORT_WIDTH / 2, 82);
      ctx.font = 'bold 11px monospace';
      ctx.fillStyle = '#ffe45e';
      ctx.fillText(`${state.level.title} 突破`, VIEWPORT_WIDTH / 2, 108);
      ctx.font = '9px monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`SCORE ${Math.floor(state.hero.score)}   密寶 ${countSecrets(state)}/3`, VIEWPORT_WIDTH / 2, 138);
      break;
    }

    case 'game_over': {
      ctx.fillStyle = 'rgba(28, 8, 12, 0.84)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#ff6b6b';
      ctx.fillText('GAME OVER', VIEWPORT_WIDTH / 2, 84);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#ffd1d1';
      ctx.fillText('敗北撤退・整裝再戰', VIEWPORT_WIDTH / 2, 110);
      ctx.font = '9px monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`SCORE ${Math.floor(state.hero.score)}`, VIEWPORT_WIDTH / 2, 138);
      break;
    }

    case 'victory_normal': {
      ctx.fillStyle = 'rgba(24, 14, 10, 0.84)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 17px monospace';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('VICTORY! 討董成功', VIEWPORT_WIDTH / 2, 74);
      ctx.font = '9px monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('通常結局・董卓潰逃洛陽', VIEWPORT_WIDTH / 2, 104);
      ctx.fillText(`SCORE ${Math.floor(state.hero.score)}   密寶 ${countSecrets(state)}/3`, VIEWPORT_WIDTH / 2, 130);
      ctx.fillStyle = '#ffaa5a';
      ctx.fillText('集齊 3 件密寶即可解鎖貂蟬真結局！', VIEWPORT_WIDTH / 2, 156);
      break;
    }

    case 'victory_true': {
      ctx.fillStyle = 'rgba(18, 12, 30, 0.86)';
      ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
      ctx.strokeStyle = '#f279b1';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, VIEWPORT_WIDTH - 40, VIEWPORT_HEIGHT - 40);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 17px monospace';
      ctx.fillStyle = '#ffe184';
      ctx.fillText('TRUE VICTORY! 真結局', VIEWPORT_WIDTH / 2, 72);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#f279b1';
      ctx.fillText('貂蟬連環計・董卓伏誅', VIEWPORT_WIDTH / 2, 102);
      ctx.font = '9px monospace';
      ctx.fillStyle = '#56f0c4';
      ctx.fillText(`SCORE ${Math.floor(state.hero.score)}   密寶 3/3 ★`, VIEWPORT_WIDTH / 2, 132);
      break;
    }
  }
}

function drawHeroEffects(
  ctx: CanvasRenderingContext2D,
  hero: Readonly<HeroState>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!hero.alive) {
    return;
  }
  const x = hpx(screenX);
  const y = hpx(screenY);

  // Lush 32-bit thruster jet exhaust plumes & HD sparks while hovering
  if (hero.isHovering) {
    const flare = Math.floor(frameTick / 2) % 2;
    const plumeH = 6 + flare * 3;
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = '#3ce3ff';
    ctx.fillRect(x - 0.5, y + hero.body.h - 0.5, 5.5, plumeH + 2.5);
    ctx.fillRect(x + hero.body.w - 5, y + hero.body.h - 0.5, 5.5, plumeH + 2.5);
    ctx.restore();
    ctx.fillStyle = '#1fa3eb';
    ctx.fillRect(x + 0.5, y + hero.body.h, 3.5, plumeH + 0.5);
    ctx.fillRect(x + hero.body.w - 4, y + hero.body.h, 3.5, plumeH + 0.5);
    ctx.fillStyle = '#3ce3ff';
    ctx.fillRect(x + 1, y + hero.body.h, 2.5, plumeH - 0.5);
    ctx.fillRect(x + hero.body.w - 3.5, y + hero.body.h, 2.5, plumeH - 0.5);
    ctx.fillStyle = flare === 0 ? '#ffe169' : '#ffffff';
    ctx.fillRect(x + 1.5, y + hero.body.h, 1.5, 3 + flare * 2);
    ctx.fillRect(x + hero.body.w - 3, y + hero.body.h, 1.5, 3 + flare * 2);
    // 0.5px falling thruster sparks
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 2, y + hero.body.h + plumeH + 1 + flare, 0.5, 1.5);
    ctx.fillRect(x + hero.body.w - 2.5, y + hero.body.h + plumeH + 1.5 - flare * 0.5, 0.5, 1.5);
  }

  // Animated 32-bit golden charge aura bloom & orbiting HD diamond sparks
  if (hero.chargeTimer > 0.15) {
    const isFull = hero.chargeTimer >= HERO_CHARGE_TIME - 1e-6;
    const pulse = Math.floor(frameTick / 3) % 2;
    ctx.save();
    ctx.globalAlpha = isFull ? (pulse === 0 ? 0.28 : 0.16) : 0.14;
    ctx.fillStyle = isFull && pulse === 0 ? '#3ce3ff' : '#ffe169';
    ctx.fillRect(x - 4, y - 4, hero.body.w + 8, hero.body.h + 8);
    ctx.globalAlpha = isFull ? (pulse === 0 ? 0.8 : 0.5) : 0.42;
    ctx.strokeStyle = isFull && pulse === 0 ? '#ffffff' : '#ffe169';
    ctx.lineWidth = isFull ? 1.5 : 1;
    ctx.strokeRect(x - 2.5, y - 2.5, hero.body.w + 5, hero.body.h + 5);
    if (isFull) {
      const orbit = frameTick * 0.25;
      for (let i = 0; i < 4; i++) {
        const ang = orbit + (i * Math.PI) / 2;
        const sx = hpx(x + hero.body.w / 2 + Math.cos(ang) * (hero.body.w / 2 + 5));
        const sy = hpx(y + hero.body.h / 2 + Math.sin(ang) * (hero.body.h / 2 + 4));
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#ffe169';
        ctx.fillRect(sx - 0.5, sy - 0.5, 1.5, 1.5);
        ctx.fillStyle = '#3ce3ff';
        ctx.fillRect(sx - 1.5, sy, 3.5, 0.5);
        ctx.fillRect(sx, sy - 1.5, 0.5, 3.5);
      }
    }
    ctx.restore();
  }
}

/**
 * Render the complete 32-bit HD frame onto the 852x480 (2x logical 426x240) canvas.
 */
export function renderWorld(
  ctx: CanvasRenderingContext2D,
  state: Readonly<WorldState>,
  frameTick: number,
): void {
  ctx.imageSmoothingEnabled = false;

  const palette = getThemePalette(state.level.theme);
  const camX = Math.round(state.cameraX);

  drawBackdrop(ctx, state.level.theme, palette, camX, frameTick);
  drawTileGrid(ctx, state, palette, frameTick);

  // Moving mechanical platforms
  for (let i = 0; i < state.platforms.length; i++) {
    const p = state.platforms[i];
    const pxPos = Math.round(p.x - camX);
    const pyPos = Math.round(p.y);
    ctx.fillStyle = '#1b1f29';
    ctx.fillRect(pxPos, pyPos, p.w, p.h);
    ctx.fillStyle = '#6c7a91';
    ctx.fillRect(pxPos + 1, pyPos + 1, p.w - 2, p.h - 2);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(pxPos + 3, pyPos + 2, p.w - 6, 2);
  }

  // Power-ups
  for (let i = 0; i < state.powerUps.length; i++) {
    const pu = state.powerUps[i];
    if (!pu.collected) {
      drawPowerUp(ctx, pu, pu.x - camX, pu.y, frameTick);
    }
  }

  // Secret collectible
  if (state.secretItem !== null) {
    drawSecretItem(ctx, state.secretItem, state.secretItem.x - camX, state.secretItem.y, frameTick);
  }

  // Diao Chan NPC
  if (state.diaoChan !== null) {
    drawDiaoChanSprite(ctx, state.diaoChan, state.diaoChan.x - camX, state.diaoChan.y, frameTick);
  }

  // Enemies
  for (let i = 0; i < state.enemies.length; i++) {
    const enemy = state.enemies[i];
    if (enemy.alive) {
      drawEnemySprite(ctx, enemy, enemy.x - camX, enemy.y, frameTick);
    }
  }

  // Companion trail units (drawn behind leader for crisp readability)
  for (let i = state.companions.units.length - 1; i >= 0; i--) {
    const unit = state.companions.units[i];
    drawCompanionSprite(ctx, unit, unit.x - camX, unit.y, frameTick);
  }

  // Hero leader & M7 charge/hover effects
  drawHeroEffects(ctx, state.hero, state.hero.body.x - camX, state.hero.body.y, frameTick);
  drawHeroSprite(ctx, state.hero, state.hero.body.x - camX, state.hero.body.y, frameTick);

  // Live Boss
  if (state.boss !== null && state.boss.alive) {
    drawBossSprite(ctx, state.boss, state.boss.x - camX, state.boss.y, frameTick);
  }

  // Active projectiles
  for (let i = 0; i < state.projectiles.length; i++) {
    const proj = state.projectiles[i];
    if (proj.active) {
      drawProjectile(ctx, proj, proj.x - camX, proj.y, frameTick);
    }
  }

  // HUD & Boss HP bar
  drawHud(ctx, state);
  if (state.boss !== null && state.boss.alive && shouldWakeEnemy(state.boss.x, state.cameraX)) {
    drawBossHpBar(ctx, state.boss);
  }

  // Screen overlay
  drawScreenOverlay(ctx, state, frameTick);
}
