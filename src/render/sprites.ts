/**
 * Procedural 32-bit GBA/PS1 HD Pixel-Aligned Q-Version Chibi Sprite Renderer (M8).
 *
 * Crisp 2x HD pixel ink aesthetic on an 852x480 buffer (0.5 logical unit = 1 HD pixel):
 * - Razor-sharp 0.5-unit `#14101c` dark ink outlines around every silhouette
 * - 4-tone shading (deep shadow, base, lit midtone, bright specular rim highlight)
 * - Expressive anime-chibi eyes with iris depth, lash line, and twin specular glints
 * - Hair shine streaks, cheek blush, gleaming belt buckles, metallic armor bevels
 *
 * Zero external image assets — all 13 named Three Kingdoms mecha characters
 * and 3 enemy archetypes are rendered cleanly on the exact 0.5-unit HD pixel grid.
 */

import type {
  CompanionId,
  CompanionUnit,
  EnemyEntity,
  HeroState,
  LeaderId,
} from '../game/gameTypes';
import type { BossId, BossState, DiaoChanNpcState } from '../game/worldTypes';
import { getLoadedSprite, getSpriteKeyForHero } from './spriteAtlas';

export type CharacterVisualId = LeaderId | CompanionId | BossId | 'diaochan';

export interface CharacterPalette {
  readonly primary: string;
  readonly secondary: string;
  readonly accent: string;
  readonly skin: string;
  readonly outline: string;
}

/** Shared crisp 16-bit SNES pixel ink outline color. */
const INK = '#14101c';

const CHARACTER_PALETTES: Readonly<Record<CharacterVisualId, CharacterPalette>> = Object.freeze({
  // Leaders (3)
  caocao: Object.freeze({
    primary: '#6d35b0', // Imperial purple
    secondary: '#331a59', // Deep violet armor
    accent: '#f5c542', // Gold crest & trim
    skin: '#f6cfa6',
    outline: INK,
  }),
  liubei: Object.freeze({
    primary: '#269956', // Shu emerald
    secondary: '#eef4ec', // Ivory Han tunic
    accent: '#f5d24e', // Gold trim & earlobe whip glow
    skin: '#f7cfa8',
    outline: INK,
  }),
  sunjian: Object.freeze({
    primary: '#e05822', // Tiger crimson-orange
    secondary: '#8a4c20', // Bear pelt / leather
    accent: '#f5bc2e', // Golden bear-head buckle
    skin: '#e8b384',
    outline: INK,
  }),

  // Companions (6)
  xiahoudun: Object.freeze({
    primary: '#1f335c', // Dark navy
    secondary: '#456099', // Steel blue highlight
    accent: '#e84141', // Arrow/eyeball crimson
    skin: '#ecc298',
    outline: INK,
  }),
  xiahouyuan: Object.freeze({
    primary: '#cad8e6', // Silver plate
    secondary: '#4f7091', // Slate blue
    accent: '#3ce3ff', // Cyan beam visor
    skin: '#f0c8a0',
    outline: INK,
  }),
  guanyu: Object.freeze({
    primary: '#1e8a52', // Emerald cloak
    secondary: '#0f4d2d', // Dark jade armor
    accent: '#f5c542', // Gold trim
    skin: '#d93832', // Iconic crimson face
    outline: INK,
  }),
  zhangfei: Object.freeze({
    primary: '#252933', // Matte black armor
    secondary: '#b8252e', // Crimson battle trim
    accent: '#ff6624', // Blazing flame spear
    skin: '#e3b284',
    outline: INK,
  }),
  chengpu: Object.freeze({
    primary: '#b32d38', // Weathered crimson
    secondary: '#996d3f', // Bronze armor
    accent: '#eef2f7', // Silver-white beard
    skin: '#e6b88c',
    outline: INK,
  }),
  huanggai: Object.freeze({
    primary: '#353c4a', // Dark iron
    secondary: '#bf2a34', // Crimson sash
    accent: '#ffd238', // Golden steel whip
    skin: '#dca676',
    outline: INK,
  }),

  // Bosses (3)
  huaxiong: Object.freeze({
    primary: '#4a5261', // Gunmetal
    secondary: '#282d38', // Dark steel
    accent: '#e0283c', // Crimson plume
    skin: '#d4a47e',
    outline: INK,
  }),
  lubu: Object.freeze({
    primary: '#d4202c', // Imperial crimson
    secondary: '#2b1920', // Obsidian dark mail
    accent: '#ffd23f', // Gleaming gold
    skin: '#f2c49c',
    outline: INK,
  }),
  dongzhuo: Object.freeze({
    primary: '#211c29', // Tyrannical black
    secondary: '#d9a426', // Royal gold
    accent: '#ff6a00', // Molten orange core
    skin: '#e0b394',
    outline: INK,
  }),

  // NPC (1)
  diaochan: Object.freeze({
    primary: '#f57cb4', // Sakura pink
    secondary: '#30c7ba', // Jade teal
    accent: '#ffe280', // Ribbon gold
    skin: '#fce2d4',
    outline: INK,
  }),
});

/** Return the distinct 16-bit palette for any named character. */
export function getCharacterPalette(id: CharacterVisualId): CharacterPalette {
  return CHARACTER_PALETTES[id];
}

/** Snap a logical value to the exact 1-HD-pixel grid (0.5 logical unit on 852x480 2x buffer). */
function hpx(v: number): number {
  return Math.round(v * 2) / 2;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(hpx(x), hpx(y), hpx(w), hpx(h));
}

/** Draw a crisp 32-bit 0.5px-outlined box with 4-tone shading (outline, shadow rim, base fill, specular rim). */
function outlinedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  highlight?: string,
  shadow?: string,
): void {
  px(ctx, x + 0.5, y, w - 1, h, INK);
  px(ctx, x, y + 0.5, w, h - 1, INK);
  px(ctx, x + 0.5, y + 0.5, w - 1, h - 1, fill);
  if (w >= 3 && h >= 3) {
    // Deep inner shadow bevel along bottom/right edge
    ctx.save();
    ctx.globalAlpha *= shadow ? 0.9 : 0.24;
    px(ctx, x + 1, y + h - 1, w - 1.5, 0.5, shadow ?? INK);
    px(ctx, x + w - 1, y + 1, 0.5, h - 1.5, shadow ?? INK);
    ctx.restore();
  }
  if (highlight && w >= 3 && h >= 3) {
    // Crisp 0.5-unit bright specular rim highlight along top/left edge
    px(ctx, x + 0.5, y + 0.5, w - 1.5, 0.5, highlight);
    px(ctx, x + 0.5, y + 1, 0.5, Math.min(2, h - 2), highlight);
  }
}

/** Draw an expressive 32-bit anime/chibi eye pair facing right (+x) with iris depth & twin specular glints. */
function drawChibiEyes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  eyeColor = INK,
  wide = false,
): void {
  if (wide) {
    px(ctx, x, y, 3, 3, '#ffffff');
    px(ctx, x + 0.5, y, 2.5, 0.5, INK);
    px(ctx, x + 1, y + 0.5, 2, 2.5, eyeColor);
    px(ctx, x + 1.5, y + 2, 1, 0.5, '#6876a8');
    px(ctx, x + 1, y + 0.5, 1, 1, '#ffffff');
    px(ctx, x + 2, y + 2, 0.5, 0.5, '#ffffff');
    px(ctx, x + 4, y, 2, 3, '#ffffff');
    px(ctx, x + 4, y, 2, 0.5, INK);
    px(ctx, x + 4.5, y + 0.5, 1.5, 2.5, eyeColor);
    px(ctx, x + 5, y + 0.5, 0.5, 1, '#ffffff');
  } else {
    px(ctx, x, y, 2, 3, eyeColor);
    px(ctx, x - 0.5, y, 2.5, 0.5, INK);
    px(ctx, x + 0.5, y + 2, 1, 0.5, '#5b6a99');
    px(ctx, x + 1, y + 0.5, 1, 1, '#ffffff');
    px(ctx, x + 0.5, y + 2, 0.5, 0.5, '#e8f4ff');
    px(ctx, x + 4, y, 2, 3, eyeColor);
    px(ctx, x + 4, y, 2.5, 0.5, INK);
    px(ctx, x + 4.5, y + 2, 1, 0.5, '#5b6a99');
    px(ctx, x + 5, y + 0.5, 1, 1, '#ffffff');
    px(ctx, x + 4.5, y + 2, 0.5, 0.5, '#e8f4ff');
  }
}

/**
 * Draw a preloaded transparent HD artbook PNG sprite anchored at `(centerX, feetY)`,
 * preserving aspect ratio and cleanly flipping horizontally when facing differs from base art.
 */
function drawAtlasSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  centerX: number,
  feetY: number,
  targetH: number,
  facing: 1 | -1,
  bobY: number,
  lungeX: number,
  flipBaseLeft = false,
): void {
  const aspect = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
  const drawW = targetH * aspect;
  const scaleX = flipBaseLeft ? -facing : facing;

  ctx.save();
  ctx.translate(centerX + lungeX, feetY + bobY);
  ctx.scale(scaleX, 1);
  ctx.drawImage(img, -drawW / 2, -targetH, drawW, targetH);
  ctx.restore();
}

function drawAuraRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(Math.round(cx), Math.round(cy), rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw the player hero (Cao Cao, Liu Bei, or Sun Jian) with bold 16-bit SNES outlined chibi proportions:
 * - Lv.1: ~18–20px wide × 22px tall chibi
 * - Lv.2: ~22×28px heavy mecha armor (shoulder pauldrons, leg thrusters, glowing chest core)
 * - Lv.3: ~24×30px beam wing form (glowing energy wings + glowing beam weapon)
 */
export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  hero: Readonly<HeroState>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!hero.alive) {
    return;
  }

  const pal = CHARACTER_PALETTES[hero.leaderId];
  const w = hero.body.w;
  const h = hero.body.h;
  const cx = Math.round(screenX + w / 2);
  const bottomY = Math.round(screenY + h);
  const moving = Math.abs(hero.body.vx) > 6 && hero.body.grounded;
  const animPhase = Math.floor(frameTick / 5) % 2;
  const stride = moving ? (animPhase === 0 ? 2 : -2) : 0;
  const bob = moving ? animPhase : 0;
  const isLv2 = hero.tier >= 2;
  const isLv3 = hero.tier >= 3;

  const atlasImg = getLoadedSprite(getSpriteKeyForHero(hero.leaderId, hero.tier));
  if (atlasImg !== null) {
    const targetH = hero.tier === 1 ? 30 : hero.tier === 2 ? 36 : 38;
    const bobY = moving ? -animPhase * 1.5 : 0;
    const lungeX = hero.attackTimer > 0 ? hero.body.facing * 4 : 0;

    ctx.save();
    if (hero.invulnTimer > 0 && Math.floor(frameTick / 3) % 2 === 0) {
      ctx.globalAlpha = 0.52;
    }

    // Subtle ground shadow directly under boots
    ctx.save();
    ctx.globalAlpha *= 0.3;
    px(ctx, cx - 8, bottomY - 1, 16, 2, INK);
    ctx.restore();

    // Glowing cyan/gold energy wing aura behind Lv.3 form
    if (isLv3) {
      const wingPulse = Math.floor(frameTick / 4) % 2;
      drawAuraRing(ctx, cx, bottomY - targetH * 0.52, 18 + wingPulse * 2, targetH * 0.45, '#3ce3ff', 0.46);
      drawAuraRing(ctx, cx, bottomY - targetH * 0.52, 14 + wingPulse, targetH * 0.36, '#ffd23f', 0.42);
    }

    drawAtlasSprite(ctx, atlasImg, cx, bottomY, targetH, hero.body.facing, bobY, lungeX, false);

    // Attack arc overlays drawn in front of the sprite
    if (hero.attackTimer > 0) {
      ctx.save();
      ctx.translate(cx + lungeX, bottomY + bobY);
      ctx.scale(hero.body.facing, 1);
      if (hero.leaderId === 'liubei') {
        const whipY = -targetH * 0.58;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(4, whipY);
        ctx.quadraticCurveTo(16, whipY - 8, 25, whipY + 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(4, whipY);
        ctx.quadraticCurveTo(16, whipY - 8, 25, whipY + 2);
        ctx.stroke();
        ctx.strokeStyle = '#fff9c4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(5, whipY);
        ctx.quadraticCurveTo(15, whipY - 5, 23, whipY + 2);
        ctx.stroke();
      } else {
        const slashColor = hero.leaderId === 'caocao' ? '#c87aff' : '#ff7b29';
        const bladeY = -targetH * 0.44;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(5, bladeY, 13, -Math.PI * 0.48, Math.PI * 0.36);
        ctx.stroke();
        ctx.strokeStyle = isLv3 ? '#3ce3ff' : slashColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(5, bladeY, 13, -Math.PI * 0.48, Math.PI * 0.36);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();

    if (hero.imperialShield) {
      drawAuraRing(ctx, cx, bottomY - h / 2, w / 2 + 5, h / 2 + 4, '#ffe169', 0.48);
    }
    if (hero.sevenStarBoost && Math.floor(frameTick / 8) % 2 === 0) {
      px(ctx, cx + w / 2 + 2, bottomY - h, 2, 2, '#3ce3ff');
    }
    return;
  }

  ctx.save();
  if (hero.invulnTimer > 0 && Math.floor(frameTick / 3) % 2 === 0) {
    ctx.globalAlpha = 0.52;
  }

  // Ground anchor at bottom-center of physics hitbox
  ctx.translate(cx, bottomY);
  ctx.scale(hero.body.facing, 1);

  // Subtle drop shadow directly under boots
  ctx.save();
  ctx.globalAlpha *= 0.3;
  px(ctx, -7, -1, 14, 2, INK);
  ctx.restore();

  // Lv.3 Energy Wings drawn behind body
  if (isLv3) {
    const wingFlutter = Math.floor(frameTick / 4) % 2;
    const wy = -21 + bob - wingFlutter;
    const wingOuter =
      hero.leaderId === 'sunjian'
        ? '#ff5a1f'
        : hero.leaderId === 'caocao'
          ? '#a855f7'
          : '#3ce3ff';
    const wingInner =
      hero.leaderId === 'sunjian'
        ? '#ffe066'
        : hero.leaderId === 'caocao'
          ? '#e9d5ff'
          : '#c8faff';

    // Crisp wing energy plume
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(-4, wy + 2);
    ctx.lineTo(-20, wy - 7 + wingFlutter);
    ctx.lineTo(-16, wy + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = wingOuter;
    ctx.beginPath();
    ctx.moveTo(-5, wy + 2);
    ctx.lineTo(-19, wy - 6 + wingFlutter);
    ctx.lineTo(-15, wy + 7);
    ctx.closePath();
    ctx.fill();

    px(ctx, -17, wy - 2, 11, 3, wingOuter);
    px(ctx, -15, wy + 1, 9, 2, wingInner);
    px(ctx, -13, wy - 4, 8, 2, '#ffffff');
    px(ctx, -16.5, wy - 2.5, 9, 0.5, '#ffffff');
    px(ctx, -8, wy + 3, 5, 3, pal.accent);
    px(ctx, -7.5, wy + 3.5, 2.5, 0.5, '#fff9cc');
    // Animated 0.5px HD beam wing feather motes
    const sparkShift = (frameTick % 6) * 0.5;
    px(ctx, -19.5 + sparkShift, wy + 4.5, 1.5, 0.5, wingInner);
    px(ctx, -15 - sparkShift * 0.5, wy - 5.5, 1, 1, '#ffffff');
  }

  // Flowing cloak behind Cao Cao
  if (hero.leaderId === 'caocao') {
    const cloakH = isLv2 ? 12 : 8;
    const cloakY = (isLv2 ? -15 : -10) + bob;
    const sway = moving ? animPhase : 0;
    px(ctx, -9 - sway, cloakY, 5, cloakH, INK);
    px(ctx, -8 - sway, cloakY + 1, 4, cloakH - 2, pal.primary);
    px(ctx, -8 - sway, cloakY + cloakH - 2, 4, 1, pal.accent);
  }

  // Animated walking boots / Lv.2+ thruster greaves
  const bootW = isLv2 ? 6 : 5;
  const bootH = isLv2 ? 5 : 4;
  // Back boot
  outlinedBox(ctx, -6 + stride, -bootH, bootW, bootH, isLv2 ? pal.secondary : '#4a2e1f', isLv2 ? '#7b5ca8' : '#785038');
  px(ctx, -5 + stride, -2, bootW - 2, 1, pal.accent);
  // Front boot
  outlinedBox(ctx, 1 - stride, -bootH, bootW, bootH, isLv2 ? pal.secondary : '#4a2e1f', isLv2 ? '#7b5ca8' : '#785038');
  px(ctx, 2 - stride, -2, bootW - 2, 1, pal.accent);

  if (isLv2) {
    // Leg thruster vents for Lv.2 / Lv.3
    px(ctx, -6 + stride, -3, 2, 2, isLv3 ? '#3ce3ff' : '#ff9f43');
    px(ctx, 5 - stride, -3, 2, 2, isLv3 ? '#3ce3ff' : '#ff9f43');
  }

  // Torso (Lv.1 chibi ~12×8, Lv.2+ heavy mecha ~16×11)
  const torsoY = isLv2 ? -15 + bob : -10 + bob;
  if (isLv2) {
    // Heavy mecha armored torso
    outlinedBox(ctx, -7, torsoY, 14, 11, pal.primary);
    // Inner chest plate
    px(ctx, -4, torsoY + 2, 8, 6, pal.secondary);
    // Chest armor bevel highlight
    px(ctx, -5, torsoY + 1, 10, 1, pal.accent);
    // Glowing chest core
    px(ctx, -2, torsoY + 3, 4, 4, INK);
    px(ctx, -1, torsoY + 4, 2, 2, isLv3 ? '#3ce3ff' : pal.accent);
    // Waist belt
    px(ctx, -6, torsoY + 8, 12, 2, pal.secondary);
    px(ctx, -2, torsoY + 8, 4, 2, pal.accent);
    // Reinforced shoulder pauldrons with gleaming metallic bevels
    outlinedBox(ctx, -10, torsoY - 1, 5, 6, pal.secondary, pal.accent, INK);
    outlinedBox(ctx, 5, torsoY - 1, 5, 6, pal.secondary, pal.accent, INK);
    px(ctx, -9, torsoY + 2, 3, 2, pal.primary);
    px(ctx, 6, torsoY + 2, 3, 2, pal.primary);
    px(ctx, -9.5, torsoY, 4, 0.5, '#fff8c4');
    px(ctx, 5.5, torsoY, 4, 0.5, '#fff8c4');
    // Glowing chest core specular lens
    px(ctx, -1.5, torsoY + 4, 1, 1, '#ffffff');
  } else {
    // Lv.1 chibi torso with crisp 0.5px dark outline & 4-tone shading
    outlinedBox(ctx, -6, torsoY, 12, 7, pal.primary, '#56d18a', '#165e36');
    // Arms / sleeves with lit upper bevel
    px(ctx, -8, torsoY + 1, 3, 5, INK);
    px(ctx, -7, torsoY + 1.5, 2, 3.5, pal.primary);
    px(ctx, -7, torsoY + 1.5, 1.5, 0.5, '#56d18a');
    px(ctx, 5, torsoY + 1, 3, 5, INK);
    px(ctx, 5, torsoY + 1.5, 2, 3.5, pal.primary);
    px(ctx, 5.5, torsoY + 1.5, 1.5, 0.5, '#56d18a');
    // Hands with shadow crease
    px(ctx, -7, torsoY + 5, 2, 1, pal.skin);
    px(ctx, -7, torsoY + 5, 1, 0.5, '#fff0e0');
    px(ctx, 5, torsoY + 5, 2, 1, pal.skin);
    px(ctx, 6, torsoY + 5, 1, 0.5, '#fff0e0');
    // Inner tunic & gleaming belt buckle
    px(ctx, -3, torsoY + 1, 6, 4, pal.secondary);
    px(ctx, -5, torsoY + 4.5, 10, 1, pal.accent);
    px(ctx, -5, torsoY + 4.5, 9, 0.5, '#fff5b0');
    px(ctx, -1.5, torsoY + 3.5, 3, 2.5, INK);
    px(ctx, -1, torsoY + 4, 2, 1.5, pal.accent);
    px(ctx, -0.5, torsoY + 4, 1, 0.5, '#ffffff');
  }

  // Leader-specific torso details
  if (hero.leaderId === 'liubei') {
    // Emerald & ivory Han robes with crisp gold collar V & sash knot
    px(ctx, -3, torsoY + 1, 6, 3, '#eef4ec');
    px(ctx, -1, torsoY + 2, 2, 2, pal.primary);
    px(ctx, -5, torsoY + 4, 10, 1, '#f5d24e');
    px(ctx, 0, torsoY + 4, 2, 2, '#d99e18');
  } else if (hero.leaderId === 'sunjian') {
    // Bold orange-and-black tiger-stripe chest vest
    px(ctx, -5, torsoY + 1, 10, isLv2 ? 7 : 4, '#f07818');
    px(ctx, -4, torsoY + 1, 2, 1, INK);
    px(ctx, 1, torsoY + 2, 3, 1, INK);
    px(ctx, -3, torsoY + 3, 2, 1, INK);
    if (isLv2) {
      px(ctx, 2, torsoY + 4, 3, 1, INK);
      px(ctx, -4, torsoY + 5, 2, 1, INK);
    }
    // Brown furry bear-pelt collar sash across shoulders
    px(ctx, -7, torsoY - 1, 14, 3, INK);
    px(ctx, -6, torsoY, 12, 2, '#8a4c20');
    px(ctx, -5, torsoY, 3, 1, '#b5723c');
    px(ctx, 1, torsoY, 4, 1, '#b5723c');
    // Golden bear-head belt buckle
    const beltY = isLv2 ? torsoY + 8 : torsoY + 4;
    px(ctx, -3, beltY - 1, 6, 4, INK);
    px(ctx, -2, beltY, 4, 2, '#f5bc2e');
    px(ctx, -2, beltY, 1, 1, '#fff6b3');
    px(ctx, 1, beltY, 1, 1, '#fff6b3');
  } else if (hero.leaderId === 'caocao') {
    // Regal violet breastplate with gold trim
    px(ctx, -4, torsoY + 1, 8, 2, '#8b4ed9');
    px(ctx, -1, torsoY + 1, 2, 4, pal.accent);
    // Side Heaven-Reliant Sword at rest
    if (hero.attackTimer <= 0) {
      px(ctx, 6, torsoY - 2, 2, 10, INK);
      px(ctx, 7, torsoY - 1, 1, 7, isLv3 ? '#3ce3ff' : '#dce7f5');
      px(ctx, 5, torsoY + 5, 4, 1, pal.accent);
    }
  }

  // Sun Jian curved Guding Dao held at rest
  if (hero.leaderId === 'sunjian' && hero.attackTimer <= 0) {
    const bladeY = torsoY - 5;
    px(ctx, 7, bladeY, 3, 11, INK);
    px(ctx, 8, bladeY + 1, 2, 8, isLv3 ? '#ff9933' : '#e2ebf5');
    px(ctx, 9, bladeY + 1, 1, 4, '#ffffff');
    px(ctx, 6, bladeY + 9, 4, 2, '#f5bc2e');
  }

  // Oversized 32-bit GBA/PS1 SD chibi head (~14x11px with 0.5px outline & 4-tone shading)
  const headY = isLv2 ? -25 + bob : -20 + bob;
  outlinedBox(ctx, -7, headY, 14, 11, pal.skin, '#fff0e0', '#d9a482');
  // Soft anime cheek blush & lower chin shadow
  px(ctx, -5.5, headY + 6.5, 2.5, 1, '#f29a8d');
  px(ctx, -5, headY + 6.5, 1, 0.5, '#ffd4cc');
  px(ctx, 3, headY + 6.5, 2.5, 1, '#f29a8d');
  px(ctx, 3.5, headY + 6.5, 1, 0.5, '#ffd4cc');
  // Small mouth
  px(ctx, 1, headY + 8, 2, 0.5, '#9e5c4a');

  // Expressive anime chibi eyes with iris gradient & twin white specular highlights
  drawChibiEyes(ctx, -2, headY + 4, INK);

  // Distinct iconic headgear & silhouettes per leader
  if (hero.leaderId === 'liubei') {
    // Dark hair & topknot with gleaming 32-bit hair shine streaks
    px(ctx, -7, headY - 2, 14, 5, INK);
    px(ctx, -6, headY - 1, 12, 3, '#2d2638');
    px(ctx, -5, headY - 0.5, 9, 0.5, '#594b70');
    px(ctx, -3.5, headY - 0.5, 3, 0.5, '#8f7eb0');
    px(ctx, -3, headY - 5, 6, 4, INK);
    px(ctx, -2, headY - 4, 4, 2, '#3c324d');
    px(ctx, -1.5, headY - 4, 2.5, 0.5, '#7c6b9c');
    // Emerald headband with gold jewel & bright specular glint
    px(ctx, -6, headY + 1, 12, 2, pal.primary);
    px(ctx, -5.5, headY + 1, 11, 0.5, '#5ce091');
    px(ctx, -2, headY, 4, 3, pal.accent);
    px(ctx, -1, headY + 0.5, 2, 1, '#fff8c4');
    px(ctx, -1, headY + 0.5, 0.5, 0.5, '#ffffff');
    // Determined brows
    px(ctx, -3, headY + 3, 3, 0.5, INK);
    px(ctx, 2, headY + 3, 3, 0.5, INK);
    // HUGE iconic dangling pink earlobes (3x7px with 4-tone shading & rim glint!)
    // Left huge earlobe
    px(ctx, -10, headY + 3, 4, 8, INK);
    px(ctx, -9, headY + 4, 2, 6, '#f7b2a8');
    px(ctx, -9, headY + 4, 1, 2.5, '#ffe0d9');
    px(ctx, -9, headY + 9, 2, 1, '#d9786f');
    px(ctx, -8.5, headY + 4.5, 0.5, 1, '#ffffff');
    // Right huge earlobe
    px(ctx, 6, headY + 3, 4, 8, INK);
    px(ctx, 7, headY + 4, 2, 6, '#f7b2a8');
    px(ctx, 7, headY + 4, 1, 2.5, '#ffe0d9');
    px(ctx, 7, headY + 9, 2, 1, '#d9786f');
    px(ctx, 7.5, headY + 4.5, 0.5, 1, '#ffffff');
  } else if (hero.leaderId === 'caocao') {
    // Purple-gold imperial crown with side gold horns, shine streak & tassels
    px(ctx, -7, headY - 3, 14, 5, INK);
    px(ctx, -6, headY - 2, 12, 3, pal.primary);
    px(ctx, -5, headY - 1.5, 8, 0.5, '#a86bf5');
    px(ctx, -3, headY - 5, 6, 3, INK);
    px(ctx, -2, headY - 4, 4, 2, pal.accent);
    px(ctx, -1.5, headY - 4, 2, 0.5, '#ffffff');
    px(ctx, -8, headY - 3, 2, 4, pal.accent);
    px(ctx, -7.5, headY - 3, 0.5, 2, '#ffffff');
    px(ctx, 6, headY - 3, 2, 4, pal.accent);
    px(ctx, 6.5, headY - 3, 0.5, 2, '#ffffff');
    // Gold hanging crown tassels
    px(ctx, -8, headY + 2, 1, 3, pal.accent);
    px(ctx, 7, headY + 2, 1, 3, pal.accent);
    // Sharp eyes & neat beard
    px(ctx, -3, headY + 3, 3, 0.5, INK);
    px(ctx, 2, headY + 3, 3, 0.5, INK);
    px(ctx, -1, headY + 9, 5, 2, INK);
    px(ctx, 0, headY + 9, 3, 1, '#31263d');
  } else {
    // Sun Jian: bright crimson red headscarf with hair shine & trailing ribbons + gold tiger band
    px(ctx, -7, headY - 3, 14, 5, INK);
    px(ctx, -6, headY - 2, 12, 3, '#e02424');
    px(ctx, -5, headY - 2, 8, 0.5, '#ff8575');
    // Gold tiger forehead band with specular spark
    px(ctx, -2, headY - 1, 4, 2, '#f5bc2e');
    px(ctx, -1.5, headY - 1, 1.5, 0.5, '#ffffff');
    // Trailing red headscarf ribbons behind head
    const ribSway = moving ? animPhase : 0;
    px(ctx, -11, headY + 1 + ribSway, 5, 3, INK);
    px(ctx, -10, headY + 2 + ribSway, 4, 1, '#e02424');
    px(ctx, -13, headY + 3 + ribSway, 4, 2, '#ff6452');
    px(ctx, -12, headY + 3 + ribSway, 2.5, 0.5, '#ffa699');
    // Fierce brows & chin beard stubble
    px(ctx, -3, headY + 3, 3, 0.5, INK);
    px(ctx, 2, headY + 3, 3, 0.5, INK);
    px(ctx, -1, headY + 9, 4, 1, '#4a2614');
  }

  // Active attack visual arcs & signature weapons
  if (hero.attackTimer > 0) {
    if (hero.leaderId === 'liubei') {
      // Sweeping bright golden-yellow earlobe whip arc extending forward!
      const whipY = headY + 6;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(6, whipY);
      ctx.quadraticCurveTo(17, whipY - 9, 25, whipY + 1);
      ctx.stroke();

      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(6, whipY);
      ctx.quadraticCurveTo(17, whipY - 9, 25, whipY + 1);
      ctx.stroke();

      ctx.strokeStyle = '#fff9c4';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(7, whipY);
      ctx.quadraticCurveTo(16, whipY - 6, 23, whipY + 1);
      ctx.stroke();

      px(ctx, 21, whipY - 1, 5, 4, INK);
      px(ctx, 22, whipY, 3, 2, '#ffd94a');
      px(ctx, 24, whipY, 2, 1, '#ffffff');
    } else {
      // Crisp energy sword slash arc for Cao Cao & Sun Jian
      const slashColor = hero.leaderId === 'caocao' ? '#c87aff' : '#ff7b29';
      const bladeY = torsoY + 3;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(5, bladeY, 12, -Math.PI * 0.48, Math.PI * 0.36);
      ctx.stroke();

      ctx.strokeStyle = isLv3 ? '#3ce3ff' : slashColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(5, bladeY, 12, -Math.PI * 0.48, Math.PI * 0.36);
      ctx.stroke();

      px(ctx, 12, bladeY - 5, 4, 2, '#ffffff');
      px(ctx, 14, bladeY - 1, 4, 2, pal.accent);
    }
  }

  ctx.restore();

  // Secret artifact overlays
  if (hero.imperialShield) {
    drawAuraRing(ctx, cx, bottomY - h / 2, w / 2 + 5, h / 2 + 4, '#ffe169', 0.48);
  }
  if (hero.sevenStarBoost && Math.floor(frameTick / 8) % 2 === 0) {
    px(ctx, cx + w / 2 + 2, bottomY - h, 2, 2, '#3ce3ff');
  }
}

/** Draw one of the 6 following Three Kingdoms companions with crisp #14101c outlines & signature weaponry. */
export function drawCompanionSprite(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<CompanionUnit>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!unit.active) {
    return;
  }

  const pal = CHARACTER_PALETTES[unit.id];
  const cx = Math.round(screenX + unit.w / 2);
  const bottomY = Math.round(screenY + unit.h);
  const animPhase = Math.floor((frameTick + unit.slot * 7) / 7) % 2;
  const bob = animPhase === 0 ? 0 : -1;
  const stride = animPhase === 0 ? 1 : -1;

  const atlasImg = getLoadedSprite(unit.id);
  if (atlasImg !== null) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    px(ctx, cx - 6, bottomY - 1, 12, 2, INK);
    ctx.restore();
    drawAtlasSprite(ctx, atlasImg, cx, bottomY, 26, unit.facing, bob, 0, false);
    return;
  }

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(unit.facing, 1);

  // Subtle drop shadow
  ctx.save();
  ctx.globalAlpha = 0.28;
  px(ctx, -6, -1, 12, 2, INK);
  ctx.restore();

  // Animated walking boots
  outlinedBox(ctx, -5 + stride, -3, 4, 3, '#2d2638');
  outlinedBox(ctx, 1 - stride, -3, 4, 3, '#2d2638');

  // Chibi armored torso with 4-tone bevel & gleaming belt buckle
  const torsoY = -9 + bob;
  outlinedBox(ctx, -6, torsoY, 12, 7, pal.primary, pal.accent);
  px(ctx, -3, torsoY + 1, 6, 4, pal.secondary);
  px(ctx, -5, torsoY + 4, 10, 1, pal.accent);
  px(ctx, -5, torsoY + 4, 8, 0.5, '#fff5b0');
  px(ctx, -1, torsoY + 3.5, 2, 2, INK);
  px(ctx, -0.5, torsoY + 4, 1, 1, pal.accent);

  // Oversized chibi head with hair/skin specular rim & rosy cheek blush
  const headY = -19 + bob;
  outlinedBox(ctx, -6, headY, 12, 10, pal.skin, unit.id === 'guanyu' ? '#ff8a85' : '#fff2e6');
  px(ctx, -4.5, headY + 6, 2, 0.5, unit.id === 'guanyu' ? '#ff8a85' : '#f29a8d');
  px(ctx, 2.5, headY + 6, 2, 0.5, unit.id === 'guanyu' ? '#ff8a85' : '#f29a8d');
  drawChibiEyes(ctx, -1, headY + 4, INK, unit.id === 'zhangfei');

  // Distinct companion headgear, facial hair, and signature weapons
  switch (unit.id) {
    case 'guanyu':
      // Green dragon cap with gold trim & gold pauldrons
      px(ctx, -7, headY - 2, 14, 5, INK);
      px(ctx, -6, headY - 1, 12, 3, pal.primary);
      px(ctx, -2, headY - 2, 4, 2, pal.accent);
      // Gold shoulder pauldrons
      px(ctx, -7, torsoY, 3, 3, pal.accent);
      px(ctx, 4, torsoY, 3, 3, pal.accent);
      // Dark phoenix brows
      px(ctx, -3, headY + 3, 3, 1, INK);
      px(ctx, 2, headY + 3, 3, 1, INK);
      // Iconic long flowing black beard
      px(ctx, -1, headY + 8, 5, 7, INK);
      px(ctx, 0, headY + 8, 3, 6, '#1f1d2b');
      // Tall glowing Green Dragon Crescent Blade
      px(ctx, 7, -21 + bob, 2, 19, INK);
      px(ctx, 7, -19 + bob, 1, 16, '#8a5a2b');
      px(ctx, 6, -24 + bob, 6, 6, INK);
      px(ctx, 7, -23 + bob, 4, 4, '#3ce3a8');
      px(ctx, 8, -22 + bob, 2, 2, '#ffffff');
      break;

    case 'zhangfei':
      // Spiky wild black hair
      px(ctx, -7, headY - 4, 14, 6, INK);
      px(ctx, -6, headY - 3, 3, 2, '#2d2d3d');
      px(ctx, -2, headY - 4, 4, 2, '#2d2d3d');
      px(ctx, 3, headY - 3, 3, 2, '#2d2d3d');
      // Dual shoulder thrusters
      outlinedBox(ctx, -8, torsoY - 1, 3, 5, '#464a59', pal.accent);
      outlinedBox(ctx, 5, torsoY - 1, 3, 5, '#464a59', pal.accent);
      // Bristling black tiger beard
      px(ctx, -3, headY + 7, 8, 4, INK);
      px(ctx, -2, headY + 8, 6, 2, '#252630');
      // Flaming Serpent Spear
      px(ctx, 6, -12 + bob, 8, 2, INK);
      px(ctx, 6, -11 + bob, 7, 1, '#a06a38');
      px(ctx, 12, -14 + bob, 5, 5, INK);
      px(ctx, 13, -13 + bob, 3, 3, pal.accent);
      px(ctx, 14, -12 + bob, 2, 1, '#fff699');
      break;

    case 'xiahoudun':
      // Spiky dark hair & navy armor helm band
      px(ctx, -7, headY - 3, 14, 5, INK);
      px(ctx, -6, headY - 2, 12, 3, pal.primary);
      px(ctx, -3, headY - 4, 4, 2, pal.secondary);
      // Wooden arrow sticking out near left eye!
      px(ctx, -9, headY + 3, 7, 2, '#7c4c24');
      px(ctx, -10, headY + 2, 2, 4, '#dfe7f0'); // fletching
      px(ctx, -2, headY + 3, 3, 2, INK); // eyepatch scar
      // Glowing cyan energy arrow skewering a cute stylized cartoon eyeball raised in hand!
      px(ctx, 7, -19 + bob, 2, 12, '#3ce3ff');
      px(ctx, 5, -21 + bob, 6, 6, INK);
      px(ctx, 6, -20 + bob, 4, 4, '#ffffff');
      px(ctx, 7, -19 + bob, 2, 2, INK);
      px(ctx, 7, -19 + bob, 1, 1, '#ff6b6b');
      break;

    case 'xiahouyuan':
      // Silver-navy light armor helmet + glowing cyan visor
      px(ctx, -7, headY - 2, 14, 5, INK);
      px(ctx, -6, headY - 1, 12, 3, pal.primary);
      px(ctx, -2, headY + 3, 7, 3, INK);
      px(ctx, -1, headY + 4, 5, 1, pal.accent);
      // Cyan leg thrusters
      px(ctx, -6 + stride, -2, 2, 2, '#3ce3ff');
      px(ctx, 4 - stride, -2, 2, 2, '#3ce3ff');
      // Glowing energy compound bow
      px(ctx, 6, -15 + bob, 3, 11, INK);
      px(ctx, 7, -14 + bob, 2, 9, pal.secondary);
      px(ctx, 8, -13 + bob, 1, 7, pal.accent);
      px(ctx, 6, -10 + bob, 7, 2, '#c8faff');
      break;

    case 'chengpu':
      // Silver-white hair bun & crimson-bronze helmet
      px(ctx, -7, headY - 2, 14, 5, INK);
      px(ctx, -6, headY - 1, 12, 3, pal.primary);
      px(ctx, -3, headY - 4, 6, 3, INK);
      px(ctx, -2, headY - 3, 4, 2, pal.accent); // white bun
      // Flowing silver-white beard
      px(ctx, -1, headY + 7, 6, 5, INK);
      px(ctx, 0, headY + 8, 4, 3, pal.accent);
      // Electric Iron-Spine Serpent Spear
      px(ctx, 6, -12 + bob, 7, 2, INK);
      px(ctx, 6, -11 + bob, 6, 1, pal.secondary);
      px(ctx, 11, -14 + bob, 5, 5, INK);
      px(ctx, 12, -13 + bob, 3, 3, '#56e3ff');
      px(ctx, 13, -12 + bob, 1, 1, '#ffffff');
      break;

    case 'huanggai':
      // Grey-haired veteran bandana & thick grey beard
      px(ctx, -7, headY - 2, 14, 4, INK);
      px(ctx, -6, headY - 1, 12, 2, pal.secondary);
      px(ctx, -2, headY + 7, 6, 4, INK);
      px(ctx, -1, headY + 8, 4, 2, '#c5ccd6');
      // Dark-iron gauntlets
      px(ctx, 5, torsoY + 1, 3, 4, INK);
      px(ctx, 5, torsoY + 2, 2, 2, '#697387');
      // Long straight rigid segmented golden steel whip!
      px(ctx, 7, -8 + bob, 14, 4, INK);
      px(ctx, 7, -7 + bob, 3, 2, pal.accent);
      px(ctx, 11, -7 + bob, 3, 2, pal.accent);
      px(ctx, 15, -7 + bob, 3, 2, pal.accent);
      px(ctx, 19, -7 + bob, 2, 2, '#fff5a8');
      break;
  }

  ctx.restore();
}

/** Draw any of the 3 enemy archetypes with crisp #14101c outlines & expressive faces. */
export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  enemy: Readonly<EnemyEntity>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!enemy.alive) {
    return;
  }

  const cx = Math.round(screenX + enemy.w / 2);
  const bottomY = Math.round(screenY + enemy.h);
  const step = Math.floor(frameTick / 7) % 2;

  if (enemy.kind === 'yellow_turban') {
    const atlasImg = getLoadedSprite('yellow_turban');
    if (atlasImg !== null) {
      drawAtlasSprite(ctx, atlasImg, cx, bottomY, 22, enemy.facing, -step * 0.5, 0, true);
      return;
    }
  } else if (enemy.kind === 'xiliang_shield' && enemy.state === 'patrol') {
    const atlasImg = getLoadedSprite('xiliang_shield');
    if (atlasImg !== null) {
      drawAtlasSprite(ctx, atlasImg, cx, bottomY, 24, enemy.facing, -step * 0.5, 0, false);
      return;
    }
  }

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(enemy.facing, 1);

  if (enemy.kind === 'yellow_turban') {
    // Classic Super Mario Goomba-meets-grunt silhouette with iconic yellow headband
    outlinedBox(ctx, -6 + step, -3, 5, 3, '#4f2f1a');
    outlinedBox(ctx, 1 - step, -3, 5, 3, '#4f2f1a');
    // Armored tan body/head
    outlinedBox(ctx, -7, -12, 14, 10, '#cf8e3c', '#f0b860');
    // Angry eyebrows & expressive eyes
    px(ctx, -3, -9, 3, 1, INK);
    px(ctx, 2, -9, 3, 1, INK);
    drawChibiEyes(ctx, -2, -8, INK);
    // Bright yellow turban headband with side knot
    px(ctx, -8, -15, 16, 5, INK);
    px(ctx, -7, -14, 14, 3, '#f7d436');
    px(ctx, -6, -14, 10, 1, '#fff08a');
    px(ctx, -9, -13, 3, 3, '#d9a416');
  } else if (enemy.kind === 'xiliang_shield') {
    if (enemy.state === 'shell_idle' || enemy.state === 'shell_sliding') {
      const spin = enemy.state === 'shell_sliding' ? (Math.floor(frameTick / 2) % 2) : 0;
      // Tucked domed armored red-iron shell with crisp spikes
      outlinedBox(ctx, -8, -12, 16, 11, '#4c5669', '#8a97b0');
      px(ctx, -6 + spin, -9, 12, 4, '#b82936');
      px(ctx, -4 + spin, -8, 8, 2, enemy.state === 'shell_sliding' ? '#ff914d' : '#ff5252');
      // Shell spikes
      px(ctx, -7, -14, 3, 3, INK);
      px(ctx, -6, -13, 1, 2, '#e2e9f2');
      px(ctx, 4, -14, 3, 3, INK);
      px(ctx, 5, -13, 1, 2, '#e2e9f2');
      if (enemy.state === 'shell_sliding') {
        px(ctx, -13, -8, 5, 2, '#ffe88a');
        px(ctx, -12, -5, 4, 1, '#ff6b35');
      }
    } else {
      // Standing Xiliang red-iron shield trooper
      outlinedBox(ctx, -5 + step, -3, 4, 3, '#222630');
      outlinedBox(ctx, 1 - step, -3, 4, 3, '#222630');
      outlinedBox(ctx, -6, -11, 12, 9, '#556075', '#8794ad');
      // Helmet with crimson plume & glowing visor lens
      outlinedBox(ctx, -7, -19, 14, 9, '#3e4657', '#8fa0bf');
      px(ctx, -2, -21, 4, 3, INK);
      px(ctx, -1, -20, 2, 2, '#e0283c');
      px(ctx, -0.5, -20, 0.5, 1, '#ff9aa8');
      px(ctx, -2, -15, 7, 3, INK);
      px(ctx, -1, -14, 5, 1, '#ff4757');
      px(ctx, 0, -14, 2, 0.5, '#ffd4d8');
      // Heavy front red-iron tower shield with metallic bevel
      outlinedBox(ctx, 2, -14, 6, 12, '#9eaabf', '#edf3fa');
      px(ctx, 3, -10, 4, 5, '#c92a37');
      px(ctx, 4, -9, 2, 2, '#ffd23f');
      px(ctx, 4, -9, 0.5, 0.5, '#ffffff');
    }
  } else {
    // jet_trooper: hovering armored trooper with glowing flame jetpack & HD plume
    const hover = Math.round(Math.sin(frameTick * 0.2) * 1.5);
    const flameLen = 4 + (Math.floor(frameTick / 3) % 3);
    // Flame pack
    outlinedBox(ctx, -9, -14 + hover, 4, 8, '#30394a', '#7c8ca8');
    px(ctx, -8, -6 + hover, 3, flameLen, '#ff6a00');
    px(ctx, -7.5, -6 + hover, 2, Math.max(1, flameLen - 0.5), '#ffaa33');
    px(ctx, -7, -6 + hover, 1, Math.max(1, flameLen - 1), '#fff07c');
    px(ctx, -7, -6 + hover, 0.5, 1.5, '#ffffff');
    // Body & boots
    outlinedBox(ctx, -5, -11 + hover, 10, 8, '#3d5682', '#7ba0e0');
    px(ctx, -4, -3 + hover, 3, 2, INK);
    px(ctx, 1, -3 + hover, 3, 2, INK);
    // Angled visor helmet with glowing cyan lens streak
    outlinedBox(ctx, -6, -18 + hover, 12, 8, '#4e6999', '#9cb9ed');
    px(ctx, -1, -15 + hover, 6, 3, INK);
    px(ctx, 0, -14 + hover, 4, 1, '#3ce3ff');
    px(ctx, 0.5, -14 + hover, 2, 0.5, '#ffffff');
  }

  ctx.restore();
}

/** Draw Hua Xiong, Lu Bu (twin pheasant feathers), or Dong Zhuo (twin cannons, Phase 2 core & stun stars). */
export function drawBossSprite(
  ctx: CanvasRenderingContext2D,
  boss: Readonly<BossState>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  if (!boss.alive) {
    return;
  }

  const pal = CHARACTER_PALETTES[boss.id];
  const cx = Math.round(screenX + boss.w / 2);
  const bottomY = Math.round(screenY + boss.h);
  const isHitFlash = boss.invulnTimer > 0 && Math.floor(frameTick / 2) % 2 === 0;
  const sway = Math.round(Math.sin(frameTick * 0.14) * 2);

  const atlasImg = getLoadedSprite(boss.id);
  if (atlasImg !== null) {
    const targetH = boss.id === 'huaxiong' ? 42 : boss.id === 'lubu' ? 44 : 52;
    const isPhase2 = boss.id === 'dongzhuo' && boss.phase === 2;
    const pulse = isPhase2 ? Math.floor(frameTick / 4) % 2 : 0;

    ctx.save();
    if (isHitFlash) {
      ctx.globalAlpha = 0.65;
    }
    if (isPhase2) {
      drawAuraRing(ctx, cx, bottomY - targetH * 0.48, 22 + pulse * 3, 24 + pulse * 2, pal.accent, 0.58);
    }
    drawAtlasSprite(ctx, atlasImg, cx, bottomY, targetH, boss.facing, Math.sin(frameTick * 0.12) * 0.8, 0, false);
    ctx.restore();

    if (boss.stunTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const angle = frameTick * 0.16 + (i * Math.PI * 2) / 3;
        const sx = cx + Math.cos(angle) * 14;
        const sy = bottomY - targetH - 4 + Math.sin(angle) * 3;
        px(ctx, sx - 2, sy - 2, 5, 5, INK);
        px(ctx, sx - 1, sy - 1, 3, 3, '#ffe45e');
        px(ctx, sx, sy, 1, 1, '#ffffff');
      }
    }
    return;
  }

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(boss.facing, 1);

  if (boss.id === 'huaxiong') {
    // Towering gunmetal/crimson heavy warlord
    outlinedBox(ctx, -9, -5, 7, 5, pal.secondary);
    outlinedBox(ctx, 2, -5, 7, 5, pal.secondary);
    // Heavy armor torso
    outlinedBox(ctx, -10, -17, 20, 13, isHitFlash ? '#ffffff' : pal.primary, '#7c869c');
    px(ctx, -6, -14, 12, 7, pal.secondary);
    px(ctx, -3, -12, 6, 4, pal.accent);
    // Pauldrons
    outlinedBox(ctx, -13, -18, 5, 7, pal.secondary, pal.accent);
    outlinedBox(ctx, 8, -18, 5, 7, pal.secondary, pal.accent);
    // Helmet & crimson plume
    outlinedBox(ctx, -8, -26, 16, 10, isHitFlash ? '#ffffff' : pal.primary, '#7c869c');
    px(ctx, -2, -24, 7, 3, INK);
    px(ctx, -1, -23, 5, 1, pal.accent);
    px(ctx, -5, -31, 4, 6, INK);
    px(ctx, -4, -30, 2, 4, pal.accent);
    // Heavy crimson-edged broadsword
    outlinedBox(ctx, 10, -24, 5, 18, '#c7d3e0', '#ffffff');
    px(ctx, 13, -23, 1, 15, pal.accent);
  } else if (boss.id === 'lubu') {
    // Crimson/gold war-god mecha with twin super-long pheasant feathers (雙雉尾)!
    outlinedBox(ctx, -9, -5, 7, 5, pal.secondary);
    outlinedBox(ctx, 2, -5, 7, 5, pal.secondary);
    // Flowing crimson cape
    px(ctx, -13, -18, 5, 14, INK);
    px(ctx, -12, -17, 4, 12, pal.primary);
    // Body armor
    outlinedBox(ctx, -9, -17, 18, 13, isHitFlash ? '#ffffff' : pal.primary, '#ff5964');
    px(ctx, -5, -14, 10, 7, pal.secondary);
    px(ctx, -2, -13, 4, 4, pal.accent);
    // Head & golden winged crown
    outlinedBox(ctx, -7, -26, 14, 10, pal.skin, '#ffe7cf');
    px(ctx, -8, -28, 16, 4, INK);
    px(ctx, -7, -27, 14, 2, pal.accent);
    px(ctx, -2, -22, 6, 2, INK);
    px(ctx, 0, -22, 3, 2, '#ff3344');
    // Twin super-long red-gold pheasant feathers (outlined + inner bright gold)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-2, -27);
    ctx.quadraticCurveTo(-14, -39 + sway, -27, -31 + sway);
    ctx.moveTo(2, -27);
    ctx.quadraticCurveTo(-7, -43 - sway, -22, -37 - sway);
    ctx.stroke();

    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, -27);
    ctx.quadraticCurveTo(-14, -39 + sway, -27, -31 + sway);
    ctx.moveTo(2, -27);
    ctx.quadraticCurveTo(-7, -43 - sway, -22, -37 - sway);
    ctx.stroke();

    ctx.strokeStyle = '#ff4d4d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-12, -34 + sway);
    ctx.quadraticCurveTo(-20, -35 + sway, -26, -31 + sway);
    ctx.stroke();

    // Glowing Fangtian Huaji halberd (方天畫戟)
    px(ctx, 9, -27, 3, 25, INK);
    px(ctx, 10, -26, 1, 23, '#f0c040');
    outlinedBox(ctx, 9, -30, 6, 8, '#dce7f5', '#ffffff');
    px(ctx, 11, -26, 3, 2, pal.accent);
  } else {
    // Dong Zhuo: bulky black-gold tyrant mecha + twin shoulder cannons + pulsing molten core
    const isPhase2 = boss.phase === 2;
    const pulse = isPhase2 ? Math.floor(frameTick / 4) % 2 : 0;

    if (isPhase2) {
      drawAuraRing(ctx, 0, -15, 17 + pulse * 2, 17 + pulse, pal.accent, 0.58);
    }

    // Twin shoulder cannons
    outlinedBox(ctx, -15, -24, 6, 8, '#383045', pal.secondary);
    px(ctx, -14, -25, 4, 2, isPhase2 ? '#ff6a00' : pal.accent);
    outlinedBox(ctx, 9, -24, 6, 8, '#383045', pal.secondary);
    px(ctx, 10, -25, 4, 2, isPhase2 ? '#ff6a00' : pal.accent);

    // Thick armored legs
    outlinedBox(ctx, -11, -6, 8, 6, pal.primary, pal.secondary);
    outlinedBox(ctx, 3, -6, 8, 6, pal.primary, pal.secondary);
    // Bulky furnace torso
    outlinedBox(ctx, -13, -20, 26, 15, isHitFlash ? '#ffffff' : pal.primary, '#423852');
    px(ctx, -10, -17, 20, 3, pal.secondary);
    // Molten orange core (pulses brighter in Phase 2 with HD white core glint)
    const coreColor = isPhase2 ? (pulse === 0 ? '#ff6a00' : '#ffd166') : '#a84300';
    outlinedBox(ctx, -5, -14, 10, 7, coreColor, isPhase2 ? '#fff6b0' : '#ff9944');
    px(ctx, -2, -12, 4, 3, isPhase2 ? '#ffffff' : '#ffb84d');
    px(ctx, -1, -11.5, 2, 1, '#ffffff');
    // Armored crown head
    outlinedBox(ctx, -8, -29, 16, 10, pal.skin, '#fae0ce');
    px(ctx, -9, -31, 18, 4, INK);
    px(ctx, -8, -30, 16, 2, pal.secondary);
    px(ctx, -7, -30, 12, 0.5, '#fff5b0');
    px(ctx, -2, -33, 4, 3, isPhase2 ? '#ff6a00' : pal.accent);
    px(ctx, -1, -32.5, 1.5, 0.5, '#ffffff');
    // Angry glowing eyes & dark tyrant beard
    px(ctx, -2, -25, 4, 2, INK);
    px(ctx, -1, -25, 3, 2, '#ff3d00');
    px(ctx, -0.5, -24.5, 1, 0.5, '#fff099');
    px(ctx, 3, -25, 3, 2, '#ff3d00');
    px(ctx, 3.5, -24.5, 1, 0.5, '#fff099');
    px(ctx, -4, -21, 9, 2, '#2d2438');
  }

  ctx.restore();

  // Orbiting stun stars when Diao Chan's True Chain Plot stuns Dong Zhuo
  if (boss.stunTimer > 0) {
    for (let i = 0; i < 3; i++) {
      const angle = frameTick * 0.16 + (i * Math.PI * 2) / 3;
      const sx = cx + Math.cos(angle) * 12;
      const sy = screenY - 6 + Math.sin(angle) * 3;
      px(ctx, sx - 2, sy - 2, 5, 5, INK);
      px(ctx, sx - 1, sy - 1, 3, 3, '#ffe45e');
      px(ctx, sx, sy, 1, 1, '#ffffff');
    }
  }
}

/** Draw Diao Chan NPC with pink/teal dancer robes, holographic ribbon wings & energy fan. */
export function drawDiaoChanSprite(
  ctx: CanvasRenderingContext2D,
  npc: Readonly<DiaoChanNpcState>,
  screenX: number,
  screenY: number,
  frameTick: number,
): void {
  const pal = CHARACTER_PALETTES.diaochan;
  const cx = Math.round(screenX + npc.w / 2);
  const bottomY = Math.round(screenY + npc.h);
  const sway = Math.round(Math.sin(frameTick * 0.12) * 2);

  if (npc.trueChainActivated) {
    drawAuraRing(ctx, cx, bottomY - 10, 13 + (sway > 0 ? 1 : 0), 12, pal.secondary, 0.72);
    drawAuraRing(ctx, cx, bottomY - 10, 10, 9, pal.primary, 0.78);
  } else if (npc.triggered) {
    drawAuraRing(ctx, cx, bottomY - 10, 11, 10, pal.accent, 0.42);
  }

  const atlasImg = getLoadedSprite('diaochan');
  if (atlasImg !== null) {
    const floatBob = Math.sin(frameTick * 0.1) * 1.5;
    drawAtlasSprite(ctx, atlasImg, cx, bottomY, 30, 1, floatBob, 0, false);
    if (npc.trueChainActivated) {
      px(ctx, cx - 12, bottomY - 22 - (sway > 0 ? 1 : 0), 2, 2, pal.accent);
      px(ctx, cx + 11, bottomY - 20 + (sway > 0 ? 1 : 0), 2, 2, '#ffffff');
    }
    return;
  }

  ctx.save();
  ctx.translate(cx, bottomY);

  // Holographic ribbon wings behind dress
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-4, -11);
  ctx.quadraticCurveTo(-13, -8 + sway, -10, -1 + sway);
  ctx.moveTo(4, -11);
  ctx.quadraticCurveTo(13, -8 - sway, 10, -1 - sway);
  ctx.stroke();

  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, -11);
  ctx.quadraticCurveTo(-13, -8 + sway, -10, -1 + sway);
  ctx.moveTo(4, -11);
  ctx.quadraticCurveTo(13, -8 - sway, 10, -1 - sway);
  ctx.stroke();

  // Pink & teal Hanfu dancer dress
  outlinedBox(ctx, -6, -11, 12, 10, pal.primary, '#ffa6d0');
  px(ctx, -4, -10, 8, 3, pal.secondary);
  px(ctx, -2, -7, 4, 5, '#ffd4e7');
  px(ctx, -5, -8, 10, 1, pal.accent);

  // Energy fan held at right side
  outlinedBox(ctx, 5, -11, 6, 5, pal.secondary, '#a8fff6');
  px(ctx, 7, -9, 3, 2, pal.accent);

  // Head & twin buns with golden pins & 32-bit hair shine streaks
  outlinedBox(ctx, -6, -19, 12, 9, pal.skin, '#fff7f2');
  px(ctx, -6, -21, 12, 4, INK);
  px(ctx, -5, -20, 10, 2, '#311e33');
  px(ctx, -4, -19.5, 7, 0.5, '#78507d');
  outlinedBox(ctx, -9, -21, 4, 4, '#311e33', '#78507d');
  outlinedBox(ctx, 5, -21, 4, 4, '#311e33', '#78507d');
  px(ctx, -8, -22, 2, 1, pal.accent);
  px(ctx, -7.5, -22, 0.5, 0.5, '#ffffff');
  px(ctx, 6, -22, 2, 1, pal.accent);
  px(ctx, 6.5, -22, 0.5, 0.5, '#ffffff');
  // Expressive sparkling eyes & soft blush
  drawChibiEyes(ctx, -3, -15, INK);
  px(ctx, -4.5, -13, 1.5, 0.5, '#ff9ec4');
  px(ctx, 3, -13, 1.5, 0.5, '#ff9ec4');

  ctx.restore();

  if (npc.trueChainActivated) {
    px(ctx, cx - 11, bottomY - 16 - (sway > 0 ? 1 : 0), 2, 2, pal.accent);
    px(ctx, cx + 10, bottomY - 14 + (sway > 0 ? 1 : 0), 2, 2, '#ffffff');
  }
}
