/**
 * Pure Canvas 2D Japanese Shonen Manga Cutscene Renderer.
 *
 * Renders diagonal clipped comic panels, halftone Ben-Day dot textures, rotating
 * radial speed lines (集中線), HD character portraits via getLoadedSprite() (with
 * clean ink-emblem fallback), skewed double-stroked SFX stamps, speech bubbles,
 * chapter/wanted nameplates, and "待續…" / "第一集・完" stamps.
 *
 * IMPORTANT: Never calls ctx.setTransform or ctx.resetTransform so the 2x HD
 * DPR transform configured by renderer.ts is always preserved.
 */

import { VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from '../engine/types';
import type { ComicSpeechBubble, CutscenePanel, CutsceneState } from '../game/cutscene';
import { getLoadedCutsceneImage } from './cutsceneAtlas';
import { getLoadedSprite } from './spriteAtlas';

const MANGA_FONT_FAMILY = '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
const PAPER_BG = '#f6eedc';
const INK_BLACK = '#120e0a';
const INK_WHITE = '#fffcf4';

interface PolygonBox {
  readonly points: readonly [number, number][];
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  readonly bubbleX: number;
  readonly bubbleY: number;
  readonly slideDirX: number;
  readonly slideDirY: number;
}

function getPanelLayouts(count: number, topY: number): readonly PolygonBox[] {
  const bottomY = VIEWPORT_HEIGHT - 18;
  const centerY = Math.round((topY + bottomY) / 2);
  const height = Math.max(110, bottomY - topY);

  if (count <= 1) {
    return [
      {
        points: [
          [20, topY],
          [VIEWPORT_WIDTH - 14, Math.max(topY - 2, 38)],
          [VIEWPORT_WIDTH - 24, bottomY - 4],
          [12, bottomY],
        ],
        centerX: VIEWPORT_WIDTH / 2,
        centerY,
        width: 396,
        height,
        bubbleX: 98,
        bubbleY: 188,
        slideDirX: -1,
        slideDirY: 0,
      },
    ];
  }

  if (count === 2) {
    return [
      {
        points: [
          [10, topY],
          [232, Math.max(topY - 2, 40)],
          [194, bottomY - 2],
          [10, bottomY],
        ],
        centerX: 112,
        centerY,
        width: 210,
        height,
        bubbleX: 96,
        bubbleY: 194,
        slideDirX: -1,
        slideDirY: 0,
      },
      {
        points: [
          [242, Math.max(topY - 2, 40)],
          [VIEWPORT_WIDTH - 10, topY],
          [VIEWPORT_WIDTH - 10, bottomY],
          [204, bottomY - 2],
        ],
        centerX: 318,
        centerY,
        width: 210,
        height,
        bubbleX: 320,
        bubbleY: 194,
        slideDirX: 1,
        slideDirY: 0,
      },
    ];
  }

  // 3-panel dramatic shonen diagonal spread
  return [
    {
      points: [
        [8, topY],
        [160, Math.max(topY - 2, 42)],
        [130, bottomY - 2],
        [8, bottomY],
      ],
      centerX: 78,
      centerY,
      width: 146,
      height,
      bubbleX: 72,
      bubbleY: 196,
      slideDirX: -1,
      slideDirY: 0,
    },
    {
      points: [
        [168, Math.max(topY - 2, 42)],
        [292, Math.max(topY - 2, 40)],
        [266, bottomY - 2],
        [138, bottomY - 2],
      ],
      centerX: 216,
      centerY,
      width: 142,
      height,
      bubbleX: 212,
      bubbleY: 196,
      slideDirX: 0,
      slideDirY: 1,
    },
    {
      points: [
        [300, Math.max(topY - 2, 40)],
        [VIEWPORT_WIDTH - 8, topY],
        [VIEWPORT_WIDTH - 8, bottomY],
        [274, bottomY - 2],
      ],
      centerX: 348,
      centerY,
      width: 144,
      height,
      bubbleX: 348,
      bubbleY: 196,
      slideDirX: 1,
      slideDirY: 0,
    },
  ];
}

function easeOutBack(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

function tracePolygon(ctx: CanvasRenderingContext2D, points: readonly [number, number][]): void {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  ctx.closePath();
}

function drawHalftoneDots(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  alpha: number,
  spacing = 8,
  dotSize = 2,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let row = 0, py = y; py < y + h; row++, py += spacing) {
    const offsetX = row % 2 === 0 ? 0 : spacing / 2;
    for (let px = x + offsetX; px < x + w; px += spacing) {
      ctx.fillRect(px, py, dotSize, dotSize);
    }
  }
  ctx.restore();
}

function drawSpeedLines(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  lineCount: number,
  color: string,
  alpha: number,
  angleOffset: number,
  lineWidth = 1.6,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  for (let i = 0; i < lineCount; i++) {
    const angle = angleOffset + (i / lineCount) * Math.PI * 2;
    const innerR = 46 + ((i * 29) % 44);
    const x1 = cx + Math.cos(angle) * innerR;
    const y1 = cy + Math.sin(angle) * innerR;
    const x2 = cx + Math.cos(angle) * outerRadius;
    const y2 = cy + Math.sin(angle) * outerRadius;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPortraitFallback(
  ctx: CanvasRenderingContext2D,
  panel: CutscenePanel,
  cx: number,
  cy: number,
  size: number,
): void {
  const half = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);

  // Stylized ink mecha silhouette crest
  ctx.fillStyle = INK_BLACK;
  ctx.beginPath();
  ctx.moveTo(0, -half);
  ctx.lineTo(half * 0.85, -half * 0.2);
  ctx.lineTo(half * 0.65, half * 0.78);
  ctx.lineTo(-half * 0.65, half * 0.78);
  ctx.lineTo(-half * 0.85, -half * 0.2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = INK_WHITE;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Visor slash
  ctx.fillStyle = panel.accentColor;
  ctx.fillRect(-half * 0.46, -half * 0.22, half * 0.92, half * 0.22);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(-half * 0.34, -half * 0.16, half * 0.68, half * 0.08);

  // Speaker initial seal
  ctx.fillStyle = INK_WHITE;
  ctx.font = `900 ${Math.round(size * 0.28)}px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(panel.speaker.slice(0, 1), 0, half * 0.34);

  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  speaker: string,
  caption: string,
  accentColor: string,
  compact: boolean,
): void {
  const fontSize = compact ? 9 : 10;
  const line = caption;
  const bubbleW = Math.min(compact ? 128 : 186, Math.max(82, line.length * (fontSize + 1) + 22));
  const bubbleH = compact ? 28 : 30;
  const left = Math.max(10, Math.min(VIEWPORT_WIDTH - bubbleW - 10, x - bubbleW / 2));
  const top = Math.max(46, Math.min(VIEWPORT_HEIGHT - bubbleH - 18, y - bubbleH / 2));

  ctx.save();
  // Hard ink drop shadow
  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(left + 2, top + 2, bubbleW, bubbleH);

  // Crisp manga speech bubble body
  ctx.fillStyle = INK_WHITE;
  ctx.fillRect(left, top, bubbleW, bubbleH);
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 2;
  ctx.strokeRect(left, top, bubbleW, bubbleH);

  // Speaker nameplate strip along top-left edge
  const tagW = Math.max(30, speaker.length * 9 + 10);
  const tagH = 12;
  ctx.fillStyle = accentColor;
  ctx.fillRect(left + 4, top - 9, tagW, tagH);
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(left + 4, top - 9, tagW, tagH);

  ctx.fillStyle = INK_WHITE;
  ctx.font = `800 8px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(speaker, left + 4 + tagW / 2, top - 3);

  // Dialogue line
  ctx.fillStyle = INK_BLACK;
  ctx.font = `900 ${fontSize}px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line, left + bubbleW / 2, top + bubbleH / 2 + 1);

  ctx.restore();
}

function drawPanel(
  ctx: CanvasRenderingContext2D,
  panel: CutscenePanel,
  layout: PolygonBox,
  progress: number,
  frameTick: number,
  compact: boolean,
): void {
  const localT = (progress - panel.enterAt) / Math.max(0.12, 0.24);
  if (localT <= 0) {
    return;
  }
  const eased = easeOutBack(Math.min(1, localT));
  const slideOffset = (1 - eased) * 80;
  const dx = layout.slideDirX * slideOffset;
  const dy = layout.slideDirY * slideOffset;

  // White gutter backing
  ctx.save();
  ctx.translate(dx, dy);
  tracePolygon(ctx, layout.points);
  ctx.strokeStyle = INK_WHITE;
  ctx.lineWidth = 7;
  ctx.stroke();

  // Clip interior of diagonal panel
  ctx.save();
  tracePolygon(ctx, layout.points);
  ctx.clip();

  // Panel background tint + halftone texture
  const grad = ctx.createLinearGradient(
    layout.centerX - layout.width / 2,
    layout.centerY - layout.height / 2,
    layout.centerX + layout.width / 2,
    layout.centerY + layout.height / 2,
  );
  grad.addColorStop(0, INK_WHITE);
  grad.addColorStop(0.55, '#f2e6cf');
  grad.addColorStop(1, panel.accentColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

  drawHalftoneDots(
    ctx,
    layout.centerX - layout.width / 2,
    layout.centerY - layout.height / 2,
    layout.width,
    layout.height,
    panel.accentColor,
    0.22,
    8,
    2,
  );

  // Interior mini speed lines radiating from portrait center
  drawSpeedLines(
    ctx,
    layout.centerX,
    layout.centerY - 6,
    Math.max(layout.width, layout.height) * 0.85,
    18,
    INK_BLACK,
    0.22,
    frameTick * 0.015,
    1.2,
  );

  // Dramatic character portrait (HD PNG sprite or procedural ink fallback)
  const sprite = getLoadedSprite(panel.spriteKey);
  const portraitSize = Math.min(compact ? 132 : 162, Math.round(layout.height * 0.88));
  const floatY = Math.sin(frameTick * 0.14 + layout.centerX * 0.03) * 2.5;
  const scalePop = 0.88 + eased * 0.12;

  if (sprite) {
    ctx.save();
    ctx.translate(layout.centerX, layout.centerY - 8 + floatY);
    if (panel.flipX) {
      ctx.scale(-scalePop, scalePop);
    } else {
      ctx.scale(scalePop, scalePop);
    }
    ctx.drawImage(sprite, -portraitSize / 2, -portraitSize / 2, portraitSize, portraitSize);
    ctx.restore();
  } else {
    drawPortraitFallback(ctx, panel, layout.centerX, layout.centerY - 8 + floatY, portraitSize * scalePop);
  }

  ctx.restore(); // End panel clip

  // Crisp 3px black manga ink border around panel
  tracePolygon(ctx, layout.points);
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Speech bubble sits cleanly over lower panel border
  drawSpeechBubble(
    ctx,
    layout.bubbleX,
    layout.bubbleY,
    panel.speaker,
    panel.caption,
    panel.accentColor,
    compact,
  );

  ctx.restore();
}

function drawNarrationBox(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  accentColor: string,
): void {
  if (lines.length === 0) return;

  const boxX = 12;
  const boxY = 38;
  const boxW = VIEWPORT_WIDTH - 24;
  const lineHeight = 13;
  const padY = 5;
  const boxH = lines.length * lineHeight + padY * 2;

  ctx.save();

  // High-contrast dark ink manga narration box with white outer frame
  ctx.globalAlpha = 0.94;
  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  ctx.globalAlpha = 1;
  ctx.strokeStyle = INK_WHITE;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  // Subtle gold inner rule
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX + 3, boxY + 3, boxW - 6, boxH - 6);

  // Left accent bar
  ctx.fillStyle = accentColor;
  ctx.fillRect(boxX + 4, boxY + 4, 3, boxH - 8);

  ctx.fillStyle = INK_WHITE;
  ctx.font = `800 10px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], boxX + 12, boxY + padY + lineHeight * (i + 0.5));
  }

  ctx.restore();
}

function drawTopNameplate(ctx: CanvasRenderingContext2D, cutscene: Readonly<CutsceneState>): void {
  const { spec } = cutscene;
  ctx.save();

  // Double-bordered manga header plate
  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(10, 6, VIEWPORT_WIDTH - 20, 30);
  ctx.fillStyle = INK_WHITE;
  ctx.fillRect(12, 8, VIEWPORT_WIDTH - 24, 26);

  // Chapter ribbon on left
  const ribbonW = Math.max(54, spec.chapterLabel.length * 10 + 14);
  ctx.fillStyle = spec.accentColor;
  ctx.fillRect(12, 8, ribbonW, 26);
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 8, ribbonW, 26);

  ctx.fillStyle = INK_WHITE;
  ctx.font = `900 10px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.chapterLabel, 12 + ribbonW / 2, 21);

  // Title + subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = INK_BLACK;
  ctx.font = `900 12px ${MANGA_FONT_FAMILY}`;
  ctx.fillText(spec.title, 20 + ribbonW, 17);

  ctx.fillStyle = '#473d32';
  ctx.font = `700 8px ${MANGA_FONT_FAMILY}`;
  ctx.fillText(spec.subtitle, 20 + ribbonW, 28);

  ctx.restore();
}

function drawSfxStamp(
  ctx: CanvasRenderingContext2D,
  sfxText: string,
  accentColor: string,
  elapsed: number,
  frameTick: number,
): void {
  const pulse = 1 + Math.sin(frameTick * 0.32) * 0.05;
  const slam = Math.min(1, elapsed / 0.16);
  const scale = (1.38 - slam * 0.38) * pulse;

  ctx.save();
  ctx.translate(VIEWPORT_WIDTH - 58, 62);
  ctx.rotate(-0.18);
  ctx.scale(scale, scale);

  ctx.font = `900 28px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Outer thick black ink outline
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 7;
  ctx.strokeText(sfxText, 2, 2);

  // Crisp white halo stroke
  ctx.strokeStyle = INK_WHITE;
  ctx.lineWidth = 4;
  ctx.strokeText(sfxText, 0, 0);

  // Vibrant shonen fill
  ctx.fillStyle = accentColor;
  ctx.fillText(sfxText, 0, 0);

  ctx.restore();
}

function drawEndStamp(ctx: CanvasRenderingContext2D, stampText: string): void {
  ctx.save();
  const w = Math.max(76, stampText.length * 14 + 18);
  const h = 24;
  const x = VIEWPORT_WIDTH - w - 14;
  const y = VIEWPORT_HEIGHT - h - 18;

  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(-0.06);

  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = INK_WHITE;
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);

  ctx.fillStyle = INK_WHITE;
  ctx.font = `900 12px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stampText, 0, 1);

  ctx.restore();
}

function drawSkipHint(ctx: CanvasRenderingContext2D, frameTick: number): void {
  const alpha = 0.58 + 0.35 * Math.abs(Math.sin(frameTick * 0.08));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(10, VIEWPORT_HEIGHT - 16, 134, 13);
  ctx.fillStyle = '#ffe8a3';
  ctx.font = `700 8px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('按任意鍵 / 點擊跳過 ▶', 15, VIEWPORT_HEIGHT - 9);
  ctx.restore();
}

function drawComicSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bubble: ComicSpeechBubble,
  progress: number,
): void {
  if (progress < bubble.enterAt) return;
  const localT = Math.min(1, (progress - bubble.enterAt) / 0.12);
  const pop = 0.84 + easeOutBack(localT) * 0.16;

  const { x, y, w, h, tailX, tailY, lines } = bubble;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(10, h / 2);

  // Tail base sits on the bottom edge of the bubble pointing toward (tailX, tailY)
  const baseCenterX = Math.max(x + r + 4, Math.min(x + w - r - 4, tailX));
  const baseLeftX = Math.max(x + r, baseCenterX - 6);
  const baseRightX = Math.min(x + w - r, baseCenterX + 6);
  const bottomY = y + h;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  ctx.translate(-cx, -cy);

  // Subtle drop shadow
  ctx.fillStyle = INK_BLACK;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  ctx.moveTo(x + r + 2, y + 2);
  ctx.lineTo(x + w - r + 2, y + 2);
  ctx.quadraticCurveTo(x + w + 2, y + 2, x + w + 2, y + r + 2);
  ctx.lineTo(x + w + 2, bottomY - r + 2);
  ctx.quadraticCurveTo(x + w + 2, bottomY + 2, x + w - r + 2, bottomY + 2);
  ctx.lineTo(x + r + 2, bottomY + 2);
  ctx.quadraticCurveTo(x + 2, bottomY + 2, x + 2, bottomY - r + 2);
  ctx.lineTo(x + 2, y + r + 2);
  ctx.quadraticCurveTo(x + 2, y + 2, x + r + 2, y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Tail triangle fill (drawn behind rounded rect border overlap)
  ctx.beginPath();
  ctx.moveTo(baseLeftX, bottomY - 2);
  ctx.lineTo(tailX, tailY);
  ctx.lineTo(baseRightX, bottomY - 2);
  ctx.closePath();
  ctx.fillStyle = INK_WHITE;
  ctx.fill();
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Rounded-rect comic bubble body
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, bottomY - r);
  ctx.quadraticCurveTo(x + w, bottomY, x + w - r, bottomY);
  ctx.lineTo(baseRightX, bottomY);
  ctx.lineTo(baseLeftX, bottomY);
  ctx.lineTo(x + r, bottomY);
  ctx.quadraticCurveTo(x, bottomY, x, bottomY - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = INK_WHITE;
  ctx.fill();
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Erase inner seam between bubble body and tail
  ctx.fillStyle = INK_WHITE;
  ctx.fillRect(baseLeftX + 1, bottomY - 3, Math.max(1, baseRightX - baseLeftX - 2), 5);

  // Draw speech lines centered inside bubble
  const fontSize = lines.length === 1 ? 10 : 10;
  const lineSpacing = 13;
  const totalTextH = lines.length * lineSpacing;
  const startY = y + (h - totalTextH) / 2 + lineSpacing / 2;

  ctx.fillStyle = INK_BLACK;
  ctx.font = `900 ${fontSize}px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cx, startY + i * lineSpacing);
  }

  ctx.restore();
}

function drawFullPageComicCutscene(
  ctx: CanvasRenderingContext2D,
  comicImg: HTMLImageElement,
  cutscene: Readonly<CutsceneState>,
  frameTick: number,
): void {
  const { spec, elapsed, shakeIntensity } = cutscene;
  const progress = spec.duration > 0 ? Math.max(0, Math.min(1, elapsed / spec.duration)) : 1;

  ctx.save();

  if (shakeIntensity > 0) {
    const shakeX = Math.sin(frameTick * 1.9) * shakeIntensity * 0.6;
    const shakeY = Math.cos(frameTick * 2.3) * shakeIntensity * 0.4;
    ctx.translate(shakeX, shakeY);
  }

  // Full-bleed color manga illustration
  ctx.drawImage(comicImg, -4, -4, VIEWPORT_WIDTH + 8, VIEWPORT_HEIGHT + 8);

  // Subtle ink border around full page
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, VIEWPORT_WIDTH - 3, VIEWPORT_HEIGHT - 3);

  // Staggered white comic speech bubbles in top headroom
  const bubbles = spec.speechBubbles;
  if (bubbles && bubbles.length > 0) {
    for (let i = 0; i < bubbles.length; i++) {
      drawComicSpeechBubble(ctx, bubbles[i], progress);
    }
  }

  // Compact bottom-left black-and-gold chapter plate
  const plateLabel = `${spec.chapterLabel}・${spec.title}`;
  const plateW = Math.min(268, Math.max(130, plateLabel.length * 10 + 18));
  const plateH = 20;
  const plateX = 8;
  const plateY = VIEWPORT_HEIGHT - plateH - 18;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = INK_BLACK;
  ctx.fillRect(plateX, plateY, plateW, plateH);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(plateX, plateY, plateW, plateH);
  ctx.fillStyle = '#ffe8a3';
  ctx.font = `900 10px ${MANGA_FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateLabel, plateX + 8, plateY + plateH / 2 + 0.5);
  ctx.restore();

  // Bottom-right SFX / end-page stamp
  if (spec.stampText && spec.stampText.trim().length > 0) {
    drawEndStamp(ctx, spec.stampText);
  } else if (spec.sfxText.trim().length > 0) {
    ctx.save();
    const slam = Math.min(1, elapsed / 0.16);
    const scale = 1.25 - slam * 0.25;
    ctx.translate(VIEWPORT_WIDTH - 46, VIEWPORT_HEIGHT - 30);
    ctx.rotate(-0.12);
    ctx.scale(scale, scale);
    ctx.font = `900 20px ${MANGA_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK_BLACK;
    ctx.lineWidth = 5;
    ctx.strokeText(spec.sfxText, 1, 1);
    ctx.strokeStyle = INK_WHITE;
    ctx.lineWidth = 3;
    ctx.strokeText(spec.sfxText, 0, 0);
    ctx.fillStyle = spec.accentColor;
    ctx.fillText(spec.sfxText, 0, 0);
    ctx.restore();
  }

  // Subtle pulsing skip prompt
  drawSkipHint(ctx, frameTick);

  ctx.restore();
}

/**
 * Render the active Japanese shonen manga cutscene over the full logical viewport.
 */
export function renderMangaCutscene(
  ctx: CanvasRenderingContext2D,
  cutscene: Readonly<CutsceneState>,
  frameTick: number,
): void {
  const { spec, elapsed, shakeIntensity } = cutscene;
  const comicImg = spec.comicImageKey ? getLoadedCutsceneImage(spec.comicImageKey) : null;
  if (comicImg !== null) {
    drawFullPageComicCutscene(ctx, comicImg, cutscene, frameTick);
    return;
  }

  const progress = spec.duration > 0 ? Math.max(0, Math.min(1, elapsed / spec.duration)) : 1;
  const narrationLines = spec.narrationLines;
  const hasNarration = Boolean(narrationLines && narrationLines.length > 0);
  const panelTopY = hasNarration ? Math.min(92, 42 + narrationLines!.length * 13 + 10) : 44;
  const layouts = getPanelLayouts(spec.panels.length, panelTopY);
  const compact = spec.panels.length >= 3;

  ctx.save();

  // Impact camera shake offset during initial burst
  if (shakeIntensity > 0) {
    const shakeX = Math.sin(frameTick * 1.9) * shakeIntensity;
    const shakeY = Math.cos(frameTick * 2.3) * shakeIntensity * 0.7;
    ctx.translate(shakeX, shakeY);
  }

  // Manga cream paper backdrop + subtle halftone edges
  ctx.fillStyle = PAPER_BG;
  ctx.fillRect(-12, -12, VIEWPORT_WIDTH + 24, VIEWPORT_HEIGHT + 24);
  drawHalftoneDots(ctx, 0, 0, VIEWPORT_WIDTH, VIEWPORT_HEIGHT, INK_BLACK, 0.12, 10, 2);

  // Rotating full-viewport radial speed lines (集中線)
  drawSpeedLines(
    ctx,
    VIEWPORT_WIDTH / 2,
    VIEWPORT_HEIGHT / 2,
    290,
    36,
    INK_BLACK,
    0.26,
    frameTick * 0.012,
    1.8,
  );

  // Dramatic outer ink page frame
  ctx.strokeStyle = INK_BLACK;
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, VIEWPORT_WIDTH - 5, VIEWPORT_HEIGHT - 5);

  // Render diagonal clipped comic panels sequentially
  for (let i = 0; i < spec.panels.length; i++) {
    const panel = spec.panels[i];
    const layout = layouts[Math.min(i, layouts.length - 1)];
    drawPanel(ctx, panel, layout, progress, frameTick, compact);
  }

  // Wanted/Chapter header bar
  drawTopNameplate(ctx, cutscene);

  // Story narration box directly below nameplate when narrationLines are provided
  if (hasNarration && narrationLines) {
    drawNarrationBox(ctx, narrationLines, spec.accentColor);
  }

  // Giant skewed shonen SFX stamp ("咚！！" / "轟！！" / "完！！")
  drawSfxStamp(ctx, spec.sfxText, spec.accentColor, elapsed, frameTick);

  // Optional manga end-page stamp ("待續…" / "第一集・完")
  if (spec.stampText && spec.stampText.trim().length > 0) {
    drawEndStamp(ctx, spec.stampText);
  }

  // Subtle pulsing skip prompt
  drawSkipHint(ctx, frameTick);

  ctx.restore();
}
