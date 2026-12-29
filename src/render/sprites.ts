/**
 * Procedural 16-bit Pixel-Aligned Q-Version Chibi Sprite Renderer (M4).
 *
 * Zero external image assets — all 13 named Three Kingdoms mecha characters
 * and 3 enemy archetypes are rendered cleanly with crisp integer coordinates.
 */

import type {
  CompanionId,
  CompanionUnit,
  EnemyEntity,
  HeroState,
  LeaderId,
} from '../game/gameTypes';
import type { BossId, BossState, DiaoChanNpcState } from '../game/worldTypes';

export type CharacterVisualId = LeaderId | CompanionId | BossId | 'diaochan';

export interface CharacterPalette {
  readonly primary: string;
  readonly secondary: string;
  readonly accent: string;
  readonly skin: string;
  readonly outline: string;
}

const CHARACTER_PALETTES: Readonly<Record<CharacterVisualId, CharacterPalette>> = Object.freeze({
  // Leaders (3)
  caocao: Object.freeze({
    primary: '#5e2b97', // Imperial purple
    secondary: '#2b1647', // Deep violet armor
    accent: '#f5c542', // Gold crest & trim
    skin: '#f2c9a0',
    outline: '#140c21',
  }),
  liubei: Object.freeze({
    primary: '#268a4e', // Shu emerald
    secondary: '#eef2eb', // Ivory tunic
    accent: '#f2cf4e', // Gold trim & earlobe whip glow
    skin: '#f4cca2',
    outline: '#102418',
  }),
  sunjian: Object.freeze({
    primary: '#d44a20', // Tiger crimson-orange
    secondary: '#8a4c20', // Bear pelt / leather
    accent: '#f5b82e', // Golden bear-head buckle
    skin: '#dfa878',
    outline: '#241109',
  }),

  // Companions (6)
  xiahoudun: Object.freeze({
    primary: '#1d2d50', // Dark navy
    secondary: '#3c5280', // Steel blue
    accent: '#e03e3e', // Arrow/eyeball crimson
    skin: '#e8be94',
    outline: '#0d1324',
  }),
  xiahouyuan: Object.freeze({
    primary: '#c7d3e0', // Silver plate
    secondary: '#4d6b88', // Slate blue
    accent: '#3ce3ff', // Cyan beam visor
    skin: '#ecc49c',
    outline: '#182433',
  }),
  guanyu: Object.freeze({
    primary: '#1f7a4c', // Emerald cloak
    secondary: '#0f472a', // Dark jade armor
    accent: '#f0c040', // Gold trim
    skin: '#d43f3a', // Iconic crimson face
    outline: '#0e2418',
  }),
  zhangfei: Object.freeze({
    primary: '#23262e', // Matte black armor
    secondary: '#464a59', // Iron plate
    accent: '#ff5a1f', // Blazing flame spear
    skin: '#dfae80',
    outline: '#0e0f14',
  }),
  chengpu: Object.freeze({
    primary: '#a82832', // Weathered crimson
    secondary: '#8d663c', // Bronze armor
    accent: '#edf0f5', // Silver-white beard
    skin: '#e3b488',
    outline: '#261214',
  }),
  huanggai: Object.freeze({
    primary: '#303642', // Dark iron
    secondary: '#b5262e', // Crimson sash
    accent: '#ffcf33', // Golden steel whip
    skin: '#d9a374',
    outline: '#14171f',
  }),

  // Bosses (3)
  huaxiong: Object.freeze({
    primary: '#454c59', // Gunmetal
    secondary: '#262a33', // Dark steel
    accent: '#d92638', // Crimson plume
    skin: '#cfa27c',
    outline: '#111318',
  }),
  lubu: Object.freeze({
    primary: '#cc1f2b', // Imperial crimson
    secondary: '#2a181e', // Obsidian dark mail
    accent: '#ffd23f', // Gleaming gold
    skin: '#f0c098',
    outline: '#16090c',
  }),
  dongzhuo: Object.freeze({
    primary: '#1e1a24', // Tyrannical black
    secondary: '#d4a024', // Royal gold
    accent: '#ff6a00', // Molten orange core
    skin: '#ddb092',
    outline: '#0d0a10',
  }),

  // NPC (1)
  diaochan: Object.freeze({
    primary: '#f279b1', // Sakura pink
    secondary: '#2eb8ac', // Jade teal
    accent: '#ffe184', // Ribbon gold
    skin: '#fbe0d2',
    outline: '#3d192b',
  }),
});

/** Return the distinct 16-bit palette for any named character. */
export function getCharacterPalette(id: CharacterVisualId): CharacterPalette {
  return CHARACTER_PALETTES[id];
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
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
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
 * Draw the player hero (Cao Cao, Liu Bei, or Sun Jian) with Q-version chibi proportions,
 * tier upgrades (Lv.1 base, Lv.2 heavy mecha armor, Lv.3 beam wings), and attack arcs.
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
  const stride = moving ? ((Math.floor(frameTick / 5) % 2) === 0 ? 1 : -1) : 0;
  const bob = moving ? (Math.floor(frameTick / 5) % 2) : 0;
  const isLv2 = hero.tier >= 2;
  const isLv3 = hero.tier >= 3;

  ctx.save();
  // Invulnerability blink keeps hero legible while indicating grace frames
  if (hero.invulnTimer > 0 && Math.floor(frameTick / 3) % 2 === 0) {
    ctx.globalAlpha = 0.52;
  }

  ctx.translate(cx, bottomY);
  ctx.scale(hero.body.facing, 1);

  // Lv.3 Beam Wings drawn behind the torso
  if (isLv3) {
    const wingFlutter = Math.floor(frameTick / 4) % 2;
    const wy = -h + 7 - wingFlutter;
    // Left rear beam wing
    px(ctx, -15, wy - 2, 10, 3, '#3ce3ff');
    px(ctx, -18, wy + 1, 11, 2, '#9bf5ff');
    px(ctx, -12, wy + 3, 7, 2, pal.accent);
    // Right/upper wing fin
    px(ctx, -13, wy - 5, 8, 2, '#ffffff');
    px(ctx, -7, wy - 1, 4, 6, '#3ce3ff');
    // Subtle wing energy plume
    ctx.fillStyle = '#3ce3ff';
    ctx.beginPath();
    ctx.moveTo(-4, wy);
    ctx.lineTo(-19, wy - 4 + wingFlutter);
    ctx.lineTo(-15, wy + 5);
    ctx.closePath();
    ctx.fill();
  }

  // Feet / mecha greaves
  px(ctx, -5 + stride, -3, 4, 3, pal.outline);
  px(ctx, 1 - stride, -3, 4, 3, pal.outline);
  px(ctx, -4 + stride, -2, 3, 1, pal.accent);
  px(ctx, 2 - stride, -2, 3, 1, pal.accent);

  if (isLv2) {
    // Tall Lv.2 / Lv.3 Heavy Mecha Torso (h = 22)
    const torsoY = -12 + bob;
    px(ctx, -5, torsoY, 10, 9, pal.outline);
    px(ctx, -4, torsoY + 1, 8, 7, pal.primary);
    px(ctx, -2, torsoY + 2, 4, 4, pal.secondary);
    // Heavy shoulder pauldrons
    px(ctx, -7, torsoY - 1, 3, 4, pal.secondary);
    px(ctx, -6, torsoY, 2, 2, pal.accent);
    px(ctx, 4, torsoY - 1, 3, 4, pal.secondary);
    px(ctx, 4, torsoY, 2, 2, pal.accent);
    // Chest reactor core
    px(ctx, -1, torsoY + 3, 2, 2, isLv3 ? '#3ce3ff' : pal.accent);
  } else {
    // Compact Lv.1 Chibi Torso (h = 14)
    const torsoY = -7 + bob;
    px(ctx, -4, torsoY, 8, 5, pal.outline);
    px(ctx, -3, torsoY + 1, 6, 3, pal.primary);
    px(ctx, -2, torsoY + 1, 4, 2, pal.secondary);
    px(ctx, -1, torsoY + 2, 2, 1, pal.accent);
  }

  // Leader-specific chest / belt details
  if (hero.leaderId === 'sunjian') {
    const beltY = isLv2 ? -5 + bob : -4 + bob;
    // Tiger-stripe chest accent
    px(ctx, -3, beltY - 3, 2, 1, '#1c120d');
    px(ctx, 1, beltY - 2, 2, 1, '#1c120d');
    // Furry bear-pelt shoulder collar
    px(ctx, -5, beltY - 5, 10, 2, '#9e6232');
    // Golden bear-head belt buckle
    px(ctx, -2, beltY, 4, 2, pal.accent);
    px(ctx, -1, beltY, 2, 1, '#fff3b0');
  } else if (hero.leaderId === 'caocao') {
    // Sweeping purple cape flap behind
    px(ctx, -6, (isLv2 ? -11 : -7) + bob, 2, isLv2 ? 8 : 5, pal.primary);
  }

  // Chibi oversized head (2-head-tall proportions)
  const headY = isLv2 ? -21 + bob : -14 + bob;
  px(ctx, -5, headY, 10, 8, pal.outline);
  px(ctx, -4, headY + 1, 8, 6, pal.skin);

  // Expressive anime mecha eyes
  px(ctx, 0, headY + 3, 2, 2, pal.outline);
  px(ctx, 1, headY + 3, 1, 1, '#ffffff');
  px(ctx, 3, headY + 3, 1, 2, pal.outline);

  // Distinct headgear per leader
  if (hero.leaderId === 'caocao') {
    // Horned purple war crown with gold crest
    px(ctx, -5, headY - 1, 10, 3, pal.primary);
    px(ctx, -2, headY - 3, 4, 2, pal.accent);
    px(ctx, -5, headY - 2, 2, 2, pal.accent);
    px(ctx, 3, headY - 2, 2, 2, pal.accent);
  } else if (hero.leaderId === 'liubei') {
    // Emerald & gold hairband + iconic oversized drooping earlobes!
    px(ctx, -5, headY - 1, 10, 3, pal.primary);
    px(ctx, -1, headY - 2, 2, 2, pal.accent);
    // Oversized hanging earlobes
    px(ctx, -6, headY + 3, 2, 5, pal.skin);
    px(ctx, -6, headY + 7, 2, 1, pal.accent);
    px(ctx, 4, headY + 3, 2, 5, pal.skin);
    px(ctx, 4, headY + 7, 2, 1, pal.accent);
  } else {
    // Sun Jian: bold red headscarf with trailing back knot + tiger forehead band
    px(ctx, -5, headY - 1, 10, 3, '#d92626');
    px(ctx, -7, headY + 1, 2, 2, '#d92626');
    px(ctx, -8, headY + 3, 2, 1, '#ff6b4a');
    px(ctx, -1, headY, 2, 1, pal.accent);
  }

  // Active attack visual arcs
  if (hero.attackTimer > 0) {
    if (hero.leaderId === 'liubei') {
      // Golden spinning earlobe whip arc!
      const whipY = headY + 4;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, whipY);
      ctx.quadraticCurveTo(15, whipY - 8, 22, whipY + 1);
      ctx.stroke();

      ctx.strokeStyle = '#fff5b8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(5, whipY);
      ctx.quadraticCurveTo(14, whipY - 5, 20, whipY + 1);
      ctx.stroke();

      px(ctx, 18, whipY - 1, 4, 3, '#ffd94a');
      px(ctx, 21, whipY, 2, 2, '#ffffff');
    } else {
      // Crisp sword slash arc for Cao Cao & Sun Jian
      const slashColor = hero.leaderId === 'caocao' ? '#c87aff' : '#ff9933';
      const bladeY = isLv2 ? -11 + bob : -6 + bob;
      ctx.strokeStyle = slashColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, bladeY, 10, -Math.PI * 0.45, Math.PI * 0.35);
      ctx.stroke();
      px(ctx, 10, bladeY - 4, 3, 2, '#ffffff');
      px(ctx, 12, bladeY - 1, 3, 2, pal.accent);
    }
  }

  ctx.restore();

  // Secret artifact overlays (subtle visual feedback)
  if (hero.imperialShield) {
    drawAuraRing(ctx, cx, bottomY - h / 2, w / 2 + 4, h / 2 + 3, '#ffe169', 0.45);
  }
  if (hero.sevenStarBoost && Math.floor(frameTick / 8) % 2 === 0) {
    px(ctx, cx + w / 2 + 1, bottomY - h + 1, 2, 2, '#3ce3ff');
  }
}

/** Draw one of the 6 following Three Kingdoms companions with signature weaponry. */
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
  const bob = (Math.floor((frameTick + unit.slot * 7) / 8) % 2) === 0 ? 0 : -1;

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(unit.facing, 1);

  // Compact feet & chibi torso
  px(ctx, -4, -2, 3, 2, pal.outline);
  px(ctx, 1, -2, 3, 2, pal.outline);
  px(ctx, -4, -7 + bob, 8, 5, pal.outline);
  px(ctx, -3, -6 + bob, 6, 3, pal.primary);
  px(ctx, -2, -5 + bob, 4, 2, pal.secondary);

  // Head
  px(ctx, -5, -14 + bob, 10, 7, pal.outline);
  px(ctx, -4, -13 + bob, 8, 5, pal.skin);
  // Eyes
  px(ctx, 0, -11 + bob, 2, 1, pal.outline);
  px(ctx, 3, -11 + bob, 1, 1, pal.outline);

  // Distinct companion details & signature weapons
  switch (unit.id) {
    case 'guanyu':
      // Green hood, long black beard, Green Dragon Crescent Blade
      px(ctx, -5, -15 + bob, 10, 3, pal.primary);
      px(ctx, 0, -8 + bob, 3, 5, '#17171d'); // Long flowing beard
      px(ctx, 5, -13 + bob, 2, 11, '#5e3c1b'); // Blade shaft
      px(ctx, 5, -15 + bob, 4, 4, '#3ce3a8'); // Crescent blade glow
      px(ctx, 6, -14 + bob, 2, 2, '#ffffff');
      break;
    case 'zhangfei':
      // Black/red headband, wild spiky beard, flame-tipped serpent spear
      px(ctx, -5, -15 + bob, 10, 2, '#d92626');
      px(ctx, -2, -8 + bob, 6, 3, '#17171d');
      px(ctx, 5, -10 + bob, 7, 1, '#5e3c1b');
      px(ctx, 11, -12 + bob, 3, 4, pal.accent);
      px(ctx, 13, -11 + bob, 2, 2, '#fff07c');
      break;
    case 'xiahoudun':
      // Dark navy helm, eyepatch, crimson arrow/eyeball glint
      px(ctx, -5, -15 + bob, 10, 3, pal.primary);
      px(ctx, -1, -12 + bob, 3, 2, '#111116'); // Eyepatch
      px(ctx, 3, -12 + bob, 2, 2, pal.accent); // Pierced eyeball glow
      px(ctx, 5, -9 + bob, 5, 2, '#8b9bb4'); // Broad blade
      break;
    case 'xiahouyuan':
      // Silver scout helmet, glowing cyan visor & beam bow
      px(ctx, -5, -15 + bob, 10, 3, pal.primary);
      px(ctx, -1, -12 + bob, 5, 2, pal.accent);
      px(ctx, 5, -11 + bob, 2, 7, pal.secondary);
      px(ctx, 6, -9 + bob, 4, 1, pal.accent);
      break;
    case 'chengpu':
      // Crimson-bronze helmet, long silver-white beard, electric spear
      px(ctx, -5, -15 + bob, 10, 3, pal.primary);
      px(ctx, -1, -15 + bob, 2, 1, pal.secondary);
      px(ctx, 0, -9 + bob, 4, 4, pal.accent); // White beard
      px(ctx, 5, -9 + bob, 6, 1, pal.secondary);
      px(ctx, 10, -11 + bob, 3, 4, '#56e3ff'); // Electric tip
      break;
    case 'huanggai':
      // Dark iron bandana, rigid straight segmented golden steel whip
      px(ctx, -5, -15 + bob, 10, 2, pal.secondary);
      px(ctx, 5, -7 + bob, 2, 2, pal.accent);
      px(ctx, 8, -7 + bob, 2, 2, pal.accent);
      px(ctx, 11, -7 + bob, 2, 2, pal.accent);
      px(ctx, 14, -7 + bob, 2, 2, '#fff5a8');
      break;
  }

  ctx.restore();
}

/** Draw any of the 3 enemy archetypes including Xiliang shield shell states. */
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
  const step = Math.floor(frameTick / 8) % 2;

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(enemy.facing, 1);

  if (enemy.kind === 'yellow_turban') {
    // Classic walking minion with iconic yellow headscarf
    px(ctx, -5 + step, -3, 4, 3, '#3b2416');
    px(ctx, 1 - step, -3, 4, 3, '#3b2416');
    px(ctx, -6, -10, 12, 7, '#261a12');
    px(ctx, -5, -9, 10, 5, '#c98838');
    // Angry eyes
    px(ctx, 0, -7, 2, 2, '#14100d');
    px(ctx, 3, -7, 2, 2, '#14100d');
    // Yellow turban headscarf + knot
    px(ctx, -6, -14, 12, 4, '#f5d142');
    px(ctx, -7, -12, 2, 2, '#d4a61e');
    px(ctx, -2, -13, 4, 2, '#ffe97d');
  } else if (enemy.kind === 'xiliang_shield') {
    if (enemy.state === 'shell_idle' || enemy.state === 'shell_sliding') {
      const spin = enemy.state === 'shell_sliding' ? (Math.floor(frameTick / 2) % 2) : 0;
      // Compact armored iron shield shell
      px(ctx, -7, -11, 14, 10, '#17191f');
      px(ctx, -6, -10, 12, 8, '#535c6e');
      px(ctx, -4 + spin, -8, 8, 4, '#929eb3');
      px(ctx, -5, -5, 10, 2, enemy.state === 'shell_sliding' ? '#ff6b4a' : '#d43f3a');
      // Shell spikes
      px(ctx, -6, -12, 2, 2, '#d9e0ec');
      px(ctx, 4, -12, 2, 2, '#d9e0ec');
      if (enemy.state === 'shell_sliding') {
        px(ctx, -11, -7, 4, 1, '#fff2b2');
        px(ctx, -10, -4, 3, 1, '#ff7b3b');
      }
    } else {
      // Patrol armored soldier carrying heavy iron shield
      px(ctx, -4 + step, -3, 3, 3, '#1b1d24');
      px(ctx, 1 - step, -3, 3, 3, '#1b1d24');
      px(ctx, -5, -11, 10, 8, '#262b36');
      px(ctx, -4, -10, 8, 6, '#505a6e');
      // Helmet & visor
      px(ctx, -6, -18, 12, 7, '#1b1f29');
      px(ctx, -5, -17, 10, 5, '#68738a');
      px(ctx, -1, -14, 4, 2, '#ff4757');
      // Heavy front iron shield
      px(ctx, 2, -13, 5, 11, '#1b1f29');
      px(ctx, 3, -12, 3, 9, '#9ba6ba');
      px(ctx, 4, -8, 1, 2, '#d43f3a');
    }
  } else {
    // jet_trooper: airborne armored trooper with pulsing flame jetpack
    const hover = Math.round(Math.sin(frameTick * 0.2) * 1.5);
    const flameLen = 3 + (Math.floor(frameTick / 3) % 3);
    // Jetpack & flame
    px(ctx, -7, -12 + hover, 3, 7, '#2d3545');
    px(ctx, -7, -5 + hover, 3, flameLen, '#ff6a00');
    px(ctx, -6, -5 + hover, 1, Math.max(1, flameLen - 1), '#ffe66d');
    // Armored body
    px(ctx, -4, -10 + hover, 8, 7, '#1a2233');
    px(ctx, -3, -9 + hover, 6, 5, '#3b5178');
    // Visor helmet
    px(ctx, -5, -16 + hover, 10, 6, '#1a2233');
    px(ctx, -4, -15 + hover, 8, 4, '#5e79a8');
    px(ctx, 0, -14 + hover, 4, 2, '#3ce3ff');
  }

  ctx.restore();
}

/** Draw Hua Xiong, Lu Bu (twin pheasant feathers), or Dong Zhuo (Phase 2 glow & stun stars). */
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

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(boss.facing, 1);

  if (boss.id === 'huaxiong') {
    // Towering gunmetal heavy mecha warrior
    px(ctx, -8, -4, 6, 4, pal.outline);
    px(ctx, 2, -4, 6, 4, pal.outline);
    px(ctx, -9, -15, 18, 12, pal.outline);
    px(ctx, -8, -14, 16, 10, isHitFlash ? '#ffffff' : pal.primary);
    px(ctx, -5, -12, 10, 6, pal.secondary);
    px(ctx, -2, -11, 4, 4, pal.accent);
    // Heavy shoulder plates
    px(ctx, -11, -16, 4, 6, pal.secondary);
    px(ctx, 7, -16, 4, 6, pal.secondary);
    // Helmet & crimson plume
    px(ctx, -7, -24, 14, 9, pal.outline);
    px(ctx, -6, -23, 12, 7, isHitFlash ? '#ffffff' : pal.primary);
    px(ctx, -1, -22, 6, 2, pal.accent);
    px(ctx, -4, -28, 3, 5, pal.accent);
    // Broadsword
    px(ctx, 9, -20, 4, 14, '#c7d3e0');
    px(ctx, 10, -19, 2, 10, '#ffffff');
  } else if (boss.id === 'lubu') {
    // Crimson/gold war god mecha with iconic twin long pheasant feathers!
    px(ctx, -8, -4, 6, 4, pal.outline);
    px(ctx, 2, -4, 6, 4, pal.outline);
    // Flowing dark cape
    px(ctx, -11, -16, 4, 13, pal.primary);
    // Body armor
    px(ctx, -8, -15, 16, 12, pal.outline);
    px(ctx, -7, -14, 14, 10, isHitFlash ? '#ffffff' : pal.primary);
    px(ctx, -4, -12, 8, 6, pal.secondary);
    px(ctx, -2, -12, 4, 4, pal.accent);
    // Head & golden winged crown
    px(ctx, -6, -24, 12, 9, pal.outline);
    px(ctx, -5, -23, 10, 7, pal.skin);
    px(ctx, -5, -24, 10, 3, pal.accent);
    px(ctx, 0, -20, 4, 2, '#ff3344');
    // Twin sweeping long pheasant feathers (雙雉尾)
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, -24);
    ctx.quadraticCurveTo(-12, -34 + sway, -22, -28 + sway);
    ctx.moveTo(1, -24);
    ctx.quadraticCurveTo(-6, -38 - sway, -18, -34 - sway);
    ctx.stroke();
    // Halberd (方天畫戟)
    px(ctx, 8, -24, 2, 22, '#f0c040');
    px(ctx, 9, -26, 4, 7, '#dce7f5');
    px(ctx, 10, -23, 3, 2, pal.accent);
  } else {
    // Dong Zhuo: bulky tyrannical black/gold mecha + Phase 2 molten core glow + stun stars
    const isPhase2 = boss.phase === 2;
    const pulse = isPhase2 ? Math.floor(frameTick / 4) % 2 : 0;

    if (isPhase2) {
      drawAuraRing(ctx, 0, -14, 16 + pulse * 2, 16 + pulse, pal.accent, 0.55);
    }

    // Thick armored legs
    px(ctx, -10, -5, 7, 5, pal.outline);
    px(ctx, 3, -5, 7, 5, pal.outline);
    // Bulky furnace torso
    px(ctx, -12, -19, 24, 15, pal.outline);
    px(ctx, -11, -18, 22, 13, isHitFlash ? '#ffffff' : pal.primary);
    px(ctx, -9, -16, 18, 3, pal.secondary); // Gold chest trim
    // Molten orange Phase 2 core
    const coreColor = isPhase2 ? (pulse === 0 ? '#ff6a00' : '#ffd166') : '#8f3900';
    px(ctx, -4, -13, 8, 6, coreColor);
    px(ctx, -2, -11, 4, 2, isPhase2 ? '#ffffff' : '#ff9f43');
    // Armored crown head
    px(ctx, -8, -28, 16, 10, pal.outline);
    px(ctx, -7, -27, 14, 8, pal.skin);
    px(ctx, -8, -29, 16, 4, pal.secondary);
    px(ctx, -2, -31, 4, 3, isPhase2 ? '#ff6a00' : pal.accent);
    // Angry glowing eyes
    px(ctx, 0, -24, 3, 2, '#ff3d00');
    px(ctx, 4, -24, 2, 2, '#ff3d00');
  }

  ctx.restore();

  // Orbiting stun stars when Diao Chan's True Chain Plot stuns Dong Zhuo
  if (boss.stunTimer > 0) {
    for (let i = 0; i < 3; i++) {
      const angle = frameTick * 0.16 + (i * Math.PI * 2) / 3;
      const sx = cx + Math.cos(angle) * 11;
      const sy = screenY - 5 + Math.sin(angle) * 3;
      px(ctx, sx - 1, sy - 1, 3, 3, '#ffe45e');
      px(ctx, sx, sy, 1, 1, '#ffffff');
    }
  }
}

/** Draw Diao Chan NPC with flowing pink/teal ribbons and True Chain Plot aura. */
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
    // Glowing True Chain Plot ribbon aura rings
    drawAuraRing(ctx, cx, bottomY - 9, 12 + (sway > 0 ? 1 : 0), 11, pal.secondary, 0.7);
    drawAuraRing(ctx, cx, bottomY - 9, 9, 8, pal.primary, 0.75);
  } else if (npc.triggered) {
    drawAuraRing(ctx, cx, bottomY - 9, 10, 9, pal.accent, 0.4);
  }

  ctx.save();
  ctx.translate(cx, bottomY);

  // Flowing silk ribbons behind dress
  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, -10);
  ctx.quadraticCurveTo(-11, -7 + sway, -9, -1 + sway);
  ctx.moveTo(4, -10);
  ctx.quadraticCurveTo(11, -7 - sway, 9, -1 - sway);
  ctx.stroke();

  // Hanfu pink/teal skirt
  px(ctx, -5, -10, 10, 9, pal.outline);
  px(ctx, -4, -9, 8, 7, pal.primary);
  px(ctx, -3, -9, 6, 3, pal.secondary);
  px(ctx, -2, -6, 4, 4, '#ffd4e7');
  // Gold waist sash
  px(ctx, -4, -7, 8, 1, pal.accent);

  // Head & twin buns with golden pins
  px(ctx, -5, -17, 10, 8, pal.outline);
  px(ctx, -4, -16, 8, 6, pal.skin);
  px(ctx, -5, -18, 10, 3, '#2d1c2e');
  px(ctx, -7, -18, 3, 3, '#2d1c2e');
  px(ctx, 4, -18, 3, 3, '#2d1c2e');
  px(ctx, -6, -19, 2, 1, pal.accent);
  px(ctx, 5, -19, 2, 1, pal.accent);
  // Gentle sparkling eyes
  px(ctx, -2, -13, 1, 2, pal.outline);
  px(ctx, 2, -13, 1, 2, pal.outline);
  px(ctx, -3, -11, 1, 1, '#ff9ec4');
  px(ctx, 3, -11, 1, 1, '#ff9ec4');

  ctx.restore();

  if (npc.trueChainActivated) {
    // Floating sparkle petals
    px(ctx, cx - 10, bottomY - 15 - (sway > 0 ? 1 : 0), 2, 2, pal.accent);
    px(ctx, cx + 9, bottomY - 13 + (sway > 0 ? 1 : 0), 2, 2, '#ffffff');
  }
}
