import { describe, expect, it, vi } from 'vitest';
import {
  drawBossSprite,
  drawCompanionSprite,
  drawDiaoChanSprite,
  drawEnemySprite,
  drawHeroSprite,
  getCharacterPalette,
} from '../src/render/sprites';
import {
  configureHdCanvas,
  getThemePalette,
  HD_RENDER_SCALE,
  renderWorld,
} from '../src/render/renderer';
import {
  getSpriteKeyForHero,
  setSpriteAtlasOverride,
  SPRITE_MANIFEST,
} from '../src/render/spriteAtlas';
import { createBoss } from '../src/game/boss';
import { createCompanionSquad } from '../src/game/companions';
import { createHero } from '../src/game/entities';
import {
  COMPANION_IDS,
  ENEMY_KINDS,
  ENEMY_STATS,
  HERO_CHARGE_TIME,
  HERO_MAX_HOVER_FUEL,
  LEADER_IDS,
  PROJECTILE_SPECS,
  type EnemyEntity,
  type Projectile,
} from '../src/game/gameTypes';
import { createInitialWorldState, startStage } from '../src/game/world';
import {
  BOSS_IDS,
  DIAOCHAN_HITBOX,
  GAME_SCREENS,
  STAGE_THEMES,
  type DiaoChanNpcState,
  type WorldState,
} from '../src/game/worldTypes';
import { createDefaultSaveData } from '../src/engine/storage';
import {
  TILE_SIZE,
  TileType,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  type SaveData,
} from '../src/engine/types';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

interface FillRectRecord {
  x: number;
  y: number;
  w: number;
  h: number;
  fillStyle: string;
}

interface FillTextRecord {
  text: string;
  x: number;
  y: number;
  fillStyle: string;
}

interface MockCanvasSpy {
  ctx: CanvasRenderingContext2D;
  fillRectCalls: FillRectRecord[];
  strokeRectCalls: number;
  fillTextCalls: FillTextRecord[];
  strokeCalls: number;
  fillCalls: number;
  drawImage: ReturnType<typeof vi.fn>;
  totalDrawOps: () => number;
}

function createMockCanvasContext(): MockCanvasSpy {
  const fillRectCalls: FillRectRecord[] = [];
  const fillTextCalls: FillTextRecord[] = [];
  let strokeRectCalls = 0;
  let strokeCalls = 0;
  let fillCalls = 0;
  const drawImage = vi.fn();

  const mock = {
    canvas: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    imageSmoothingEnabled: true,
    fillStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    font: '8px monospace',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt' as CanvasLineCap,
    lineJoin: 'miter' as CanvasLineJoin,
    shadowColor: 'transparent',
    shadowBlur: 0,
    clearRect: vi.fn(),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fillRectCalls.push({
        x,
        y,
        w,
        h,
        fillStyle: typeof mock.fillStyle === 'string' ? mock.fillStyle : '[gradient]',
      });
    }),
    strokeRect: vi.fn(() => {
      strokeRectCalls += 1;
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      fillTextCalls.push({
        text: String(text),
        x,
        y,
        fillStyle: typeof mock.fillStyle === 'string' ? mock.fillStyle : '[gradient]',
      });
    }),
    strokeText: vi.fn((text: string, x: number, y: number) => {
      fillTextCalls.push({
        text: String(text),
        x,
        y,
        fillStyle: typeof mock.strokeStyle === 'string' ? mock.strokeStyle : '[gradient]',
      });
    }),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    setLineDash: vi.fn(),
    fill: vi.fn(() => {
      fillCalls += 1;
    }),
    stroke: vi.fn(() => {
      strokeCalls += 1;
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    drawImage,
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    fillRectCalls,
    get strokeRectCalls() {
      return strokeRectCalls;
    },
    fillTextCalls,
    get strokeCalls() {
      return strokeCalls;
    },
    get fillCalls() {
      return fillCalls;
    },
    drawImage,
    totalDrawOps: () =>
      fillRectCalls.length + strokeRectCalls + fillCalls + strokeCalls + drawImage.mock.calls.length,
  };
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

function makeStage4PlayingWorld(): WorldState {
  const initial = createInitialWorldState(makeUnlockedSave());
  return startStage(initial, 'stage4_luoyang', 'shu');
}

describe('M4 Sprites & Palettes (src/render/sprites.ts)', () => {
  it('getCharacterPalette returns distinct valid hex palettes for all 13 named characters', () => {
    const allIds = [...LEADER_IDS, ...COMPANION_IDS, ...BOSS_IDS, 'diaochan'] as const;
    expect(allIds).toHaveLength(13);

    const signatures = new Set<string>();
    for (const id of allIds) {
      const palette = getCharacterPalette(id);
      expect(palette.primary).toMatch(HEX_COLOR_RE);
      expect(palette.secondary).toMatch(HEX_COLOR_RE);
      expect(palette.accent).toMatch(HEX_COLOR_RE);
      expect(palette.skin).toMatch(HEX_COLOR_RE);
      signatures.add(`${palette.primary}|${palette.secondary}|${palette.accent}|${palette.skin}`);
    }

    expect(signatures.size).toBe(13);

    // Guan Yu has his iconic crimson face distinct from standard hero skin tones
    expect(getCharacterPalette('guanyu').skin.toLowerCase()).not.toBe(
      getCharacterPalette('liubei').skin.toLowerCase(),
    );
  });

  it('drawHeroSprite draws Lv.1 Liu Bei earlobe whip arc during active attack without throwing', () => {
    const idleHero = createHero('shu', 64, 160);
    idleHero.attackTimer = 0;

    const attackingHero = createHero('shu', 64, 160);
    attackingHero.attackTimer = 0.12;

    const idleSpy = createMockCanvasContext();
    expect(() => drawHeroSprite(idleSpy.ctx, idleHero, 64, 160, 10)).not.toThrow();
    expect(idleSpy.totalDrawOps()).toBeGreaterThan(0);

    const attackSpy = createMockCanvasContext();
    expect(() => drawHeroSprite(attackSpy.ctx, attackingHero, 64, 160, 10)).not.toThrow();
    expect(attackSpy.totalDrawOps()).toBeGreaterThan(idleSpy.totalDrawOps());
  });

  it('drawHeroSprite renders Lv.1, Lv.2, and Lv.3 beam wings across all 3 leaders and skips dead heroes', () => {
    const lv1Hero = createHero('shu', 40, 160);
    lv1Hero.tier = 1;
    const lv3Hero = createHero('shu', 40, 160);
    lv3Hero.tier = 3;

    const lv1Spy = createMockCanvasContext();
    drawHeroSprite(lv1Spy.ctx, lv1Hero, 40, 160, 6);

    const lv3Spy = createMockCanvasContext();
    drawHeroSprite(lv3Spy.ctx, lv3Hero, 40, 160, 6);
    expect(lv3Spy.totalDrawOps()).toBeGreaterThan(lv1Spy.totalDrawOps());

    // Verify Cao Cao & Sun Jian across tiers and both facing directions
    for (const faction of ['wei', 'shu', 'wu'] as const) {
      for (const tier of [1, 2, 3] as const) {
        for (const facing of [1, -1] as const) {
          const hero = createHero(faction, 80, 160);
          hero.tier = tier;
          hero.body.facing = facing;
          hero.attackTimer = 0.08;
          const spy = createMockCanvasContext();
          expect(() => drawHeroSprite(spy.ctx, hero, 80, 160, 24)).not.toThrow();
          expect(spy.totalDrawOps()).toBeGreaterThan(0);
        }
      }
    }

    // Dead hero should emit zero draw calls
    const deadHero = createHero('wei', 40, 160);
    deadHero.alive = false;
    const deadSpy = createMockCanvasContext();
    drawHeroSprite(deadSpy.ctx, deadHero, 40, 160, 0);
    expect(deadSpy.totalDrawOps()).toBe(0);
  });

  it('renders high-detail 16-bit outlined chibi hero sprites (>= 25 draw ops for Lv.1 Liu Bei including dark pixel outline)', () => {
    const liuBeiLv1 = createHero('shu', 100, 160);
    const spy = createMockCanvasContext();

    drawHeroSprite(spy.ctx, liuBeiLv1, 100, 160, 0);

    expect(spy.fillRectCalls.length).toBeGreaterThanOrEqual(25);
    const hasDarkOutline = spy.fillRectCalls.some(
      (call) => call.fillStyle.toLowerCase() === '#14101c',
    );
    expect(hasDarkOutline).toBe(true);
  });

  it('renders 32-bit HD sprite & backdrop detail (>= 40 draw ops for Lv.1 Liu Bei with specular highlights & rich layered parallax)', () => {
    const liuBeiLv1 = createHero('shu', 100, 160);
    const spy = createMockCanvasContext();

    drawHeroSprite(spy.ctx, liuBeiLv1, 100, 160, 10);

    expect(spy.fillRectCalls.length).toBeGreaterThanOrEqual(40);
    const hasDarkOutline = spy.fillRectCalls.some(
      (call) => call.fillStyle.toLowerCase() === '#14101c',
    );
    expect(hasDarkOutline).toBe(true);
    const hasSubPixelHdDetail = spy.fillRectCalls.some(
      (call) =>
        !Number.isInteger(call.x) ||
        !Number.isInteger(call.y) ||
        !Number.isInteger(call.w) ||
        !Number.isInteger(call.h),
    );
    expect(hasSubPixelHdDetail).toBe(true);
  });

  it('drawCompanionSprite renders all 6 active companions and skips inactive companions', () => {
    const squads = [
      createCompanionSquad('wei', 50, 160),
      createCompanionSquad('shu', 50, 160),
      createCompanionSquad('wu', 50, 160),
    ];

    const drawnIds = new Set<string>();
    for (const squad of squads) {
      for (const unit of squad.units) {
        const spy = createMockCanvasContext();
        expect(() => drawCompanionSprite(spy.ctx, unit, 50, 160, 15)).not.toThrow();
        expect(spy.totalDrawOps()).toBeGreaterThan(0);
        drawnIds.add(unit.id);
      }
    }

    expect(drawnIds.size).toBe(COMPANION_IDS.length);

    const inactiveUnit = { ...squads[0].units[0], active: false };
    const inactiveSpy = createMockCanvasContext();
    drawCompanionSprite(inactiveSpy.ctx, inactiveUnit, 50, 160, 15);
    expect(inactiveSpy.totalDrawOps()).toBe(0);
  });

  it('drawEnemySprite renders all 3 enemy kinds (including shell states) and skips dead enemies', () => {
    const states = ['patrol', 'shell_idle', 'shell_sliding'] as const;

    for (const kind of ENEMY_KINDS) {
      const stats = ENEMY_STATS[kind];
      for (const behavior of kind === 'xiliang_shield' ? states : (['patrol'] as const)) {
        const enemy: EnemyEntity = {
          id: `e-${kind}-${behavior}`,
          kind,
          state: behavior,
          x: 120,
          y: 160,
          w: stats.w,
          h: stats.h,
          vx: -stats.speed,
          vy: 0,
          facing: -1,
          hp: stats.hp,
          alive: true,
          scoreValue: stats.scoreValue,
        };
        const spy = createMockCanvasContext();
        expect(() => drawEnemySprite(spy.ctx, enemy, 120, 160, 12)).not.toThrow();
        expect(spy.totalDrawOps()).toBeGreaterThan(0);
      }
    }

    const deadEnemy: EnemyEntity = {
      id: 'e-dead',
      kind: 'yellow_turban',
      state: 'patrol',
      x: 120,
      y: 160,
      w: 14,
      h: 14,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: 0,
      alive: false,
      scoreValue: 100,
    };
    const deadSpy = createMockCanvasContext();
    drawEnemySprite(deadSpy.ctx, deadEnemy, 120, 160, 12);
    expect(deadSpy.totalDrawOps()).toBe(0);
  });

  it('drawBossSprite renders all 3 bosses (including Phase 2 & stunned) and skips defeated bosses', () => {
    for (const bossId of BOSS_IDS) {
      const boss = createBoss(bossId, 240, 160, 180, 360);
      const spy = createMockCanvasContext();
      expect(() => drawBossSprite(spy.ctx, boss, 240, 160, 18)).not.toThrow();
      expect(spy.totalDrawOps()).toBeGreaterThan(0);
    }

    const phase2StunnedDong = createBoss('dongzhuo', 240, 160, 180, 360);
    phase2StunnedDong.phase = 2;
    phase2StunnedDong.hp = 2;
    phase2StunnedDong.stunTimer = 1.5;
    const p2Spy = createMockCanvasContext();
    expect(() => drawBossSprite(p2Spy.ctx, phase2StunnedDong, 240, 160, 30)).not.toThrow();
    expect(p2Spy.totalDrawOps()).toBeGreaterThan(0);

    const deadBoss = createBoss('lubu', 240, 160, 180, 360);
    deadBoss.alive = false;
    const deadSpy = createMockCanvasContext();
    drawBossSprite(deadSpy.ctx, deadBoss, 240, 160, 0);
    expect(deadSpy.totalDrawOps()).toBe(0);
  });

  it('drawDiaoChanSprite renders standard and trueChainActivated NPC states cleanly', () => {
    const standardNpc: DiaoChanNpcState = {
      x: 180,
      y: 160,
      w: DIAOCHAN_HITBOX.w,
      h: DIAOCHAN_HITBOX.h,
      triggered: false,
      trueChainActivated: false,
    };
    const trueChainNpc: DiaoChanNpcState = {
      ...standardNpc,
      triggered: true,
      trueChainActivated: true,
    };

    const s1 = createMockCanvasContext();
    expect(() => drawDiaoChanSprite(s1.ctx, standardNpc, 180, 160, 5)).not.toThrow();
    expect(s1.totalDrawOps()).toBeGreaterThan(0);

    const s2 = createMockCanvasContext();
    expect(() => drawDiaoChanSprite(s2.ctx, trueChainNpc, 180, 160, 25)).not.toThrow();
    expect(s2.totalDrawOps()).toBeGreaterThan(0);
  });
});

describe('M4 Renderer & Themes (src/render/renderer.ts)', () => {
  it('getThemePalette returns distinct valid hex palettes for all 4 StageThemes', () => {
    expect(STAGE_THEMES).toHaveLength(4);
    const signatures = new Set<string>();

    for (const theme of STAGE_THEMES) {
      const palette = getThemePalette(theme);
      expect(palette.skyTop).toMatch(HEX_COLOR_RE);
      expect(palette.skyBottom).toMatch(HEX_COLOR_RE);
      expect(palette.ground).toMatch(HEX_COLOR_RE);
      expect(palette.brick).toMatch(HEX_COLOR_RE);
      expect(palette.accent).toMatch(HEX_COLOR_RE);
      signatures.add(
        `${palette.skyTop}|${palette.skyBottom}|${palette.ground}|${palette.brick}|${palette.accent}`,
      );
    }

    expect(signatures.size).toBe(4);
  });

  it('renderWorld sets imageSmoothingEnabled = false and renders every GameScreen without throwing', () => {
    const basePlaying = startStage(createInitialWorldState(), 'route_wei', 'wei');

    for (const screen of GAME_SCREENS) {
      const state: WorldState = {
        ...basePlaying,
        screen,
      };
      const spy = createMockCanvasContext();
      expect(spy.ctx.imageSmoothingEnabled).toBe(true);

      expect(() => renderWorld(spy.ctx, state, 30)).not.toThrow();
      expect(spy.ctx.imageSmoothingEnabled).toBe(false);
      expect(spy.totalDrawOps()).toBeGreaterThan(0);
      expect(spy.fillTextCalls.length).toBeGreaterThan(0);
    }
  });

  it('renderWorld during playing draws tiles, entities, and HUD text with score, lives, and secrets', () => {
    const save = createDefaultSaveData();
    save.secrets.sevenStarBlade = true;
    save.secrets.imperialSeal = true;

    const playing = startStage(createInitialWorldState(save), 'route_wei', 'wei');
    playing.hero.score = 4250;
    playing.hero.lives = 4;

    const spy = createMockCanvasContext();
    expect(() => renderWorld(spy.ctx, playing, 12)).not.toThrow();

    // Backdrop + visible tile grid + hero + 2 companions + HUD
    expect(spy.fillRectCalls.length).toBeGreaterThan(20);

    const allHudText = spy.fillTextCalls.map((c) => c.text).join(' ');
    expect(allHudText).toContain('4250');
    expect(allHudText).toContain('4');
    expect(allHudText).toContain('2/3');
  });

  it('renderWorld renders Boss HP bar when a live boss is present and handles defeated/null boss cleanly', () => {
    const stage4 = makeStage4PlayingWorld();
    expect(stage4.boss).not.toBeNull();

    // Position camera near boss so both boss sprite and boss HP bar render
    const withLiveBoss: WorldState = {
      ...stage4,
      cameraX: Math.max(0, (stage4.boss?.x ?? 0) - 200),
    };
    const liveSpy = createMockCanvasContext();
    expect(() => renderWorld(liveSpy.ctx, withLiveBoss, 20)).not.toThrow();

    const liveText = liveSpy.fillTextCalls.map((c) => c.text).join(' ');
    expect(liveText).toMatch(/boss|董卓|dong\s*zhuo|華雄|呂布/i);

    const withoutBoss: WorldState = {
      ...withLiveBoss,
      boss: null,
    };
    const noBossSpy = createMockCanvasContext();
    expect(() => renderWorld(noBossSpy.ctx, withoutBoss, 20)).not.toThrow();
    expect(liveSpy.totalDrawOps()).toBeGreaterThan(noBossSpy.totalDrawOps());

    const defeatedBoss: WorldState = {
      ...withLiveBoss,
      boss: stage4.boss ? { ...stage4.boss, hp: 0, alive: false } : null,
    };
    const defeatedSpy = createMockCanvasContext();
    expect(() => renderWorld(defeatedSpy.ctx, defeatedBoss, 20)).not.toThrow();
  });

  it('regression: drawBossHpBar renders in upper sky zone below top HUD strip, not over ground/player', () => {
    const shuPlaying = startStage(createInitialWorldState(), 'route_shu', 'shu');
    expect(shuPlaying.boss).not.toBeNull();

    const withLiveBoss: WorldState = {
      ...shuPlaying,
      cameraX: Math.max(0, (shuPlaying.boss?.x ?? 0) - 200),
    };
    const spy = createMockCanvasContext();
    renderWorld(spy.ctx, withLiveBoss, 20);

    const bossLabelCall = spy.fillTextCalls.find((call) => call.text.includes('BOSS'));
    expect(bossLabelCall).toBeDefined();
    expect(bossLabelCall!.y).toBeGreaterThanOrEqual(18);
    expect(bossLabelCall!.y).toBeLessThanOrEqual(50);
  });

  it('regression: Boss HP bar stays hidden until boss enters camera wake range', () => {
    const shuPlaying = startStage(createInitialWorldState(), 'route_shu', 'shu');
    expect(shuPlaying.boss).not.toBeNull();
    expect(shuPlaying.cameraX).toBe(0);

    const farSpy = createMockCanvasContext();
    renderWorld(farSpy.ctx, shuPlaying, 20);
    expect(farSpy.fillTextCalls.some((call) => call.text.includes('BOSS'))).toBe(false);

    const nearBoss: WorldState = {
      ...shuPlaying,
      cameraX: Math.max(0, shuPlaying.boss!.x - 200),
    };
    const nearSpy = createMockCanvasContext();
    renderWorld(nearSpy.ctx, nearBoss, 20);
    expect(nearSpy.fillTextCalls.some((call) => call.text.includes('BOSS'))).toBe(true);
  });

  it('renderWorld renders Diao Chan NPC on Stage 4 when on-screen across animation ticks', () => {
    const stage4 = makeStage4PlayingWorld();
    expect(stage4.diaoChan).not.toBeNull();

    const diaoX = stage4.diaoChan!.x;
    const withDiao: WorldState = {
      ...stage4,
      cameraX: Math.max(0, diaoX - 120),
    };
    const withoutDiao: WorldState = {
      ...withDiao,
      diaoChan: null,
    };

    const withSpy = createMockCanvasContext();
    expect(() => renderWorld(withSpy.ctx, withDiao, 0)).not.toThrow();
    expect(() => renderWorld(withSpy.ctx, withDiao, 15)).not.toThrow();
    expect(() => renderWorld(withSpy.ctx, withDiao, 60)).not.toThrow();

    const singleWithSpy = createMockCanvasContext();
    renderWorld(singleWithSpy.ctx, withDiao, 15);

    const singleWithoutSpy = createMockCanvasContext();
    renderWorld(singleWithoutSpy.ctx, withoutDiao, 15);

    expect(singleWithSpy.totalDrawOps()).toBeGreaterThan(singleWithoutSpy.totalDrawOps());
  });

  it('renderWorld secret visual clues & Lv.3 hover / charge HUD', () => {
    // 1. route_wei InvisibleSecretBlock draws golden sparkle clue (#ffe169 or #ffffff) before bumped
    const wei = startStage(createInitialWorldState(), 'route_wei', 'wei');
    let secretBlock: { col: number; row: number } | null = null;
    for (let r = 0; r < wei.level.rows && !secretBlock; r++) {
      for (let c = 0; c < wei.level.cols; c++) {
        if (wei.level.grid.getTile(c, r) === TileType.InvisibleSecretBlock) {
          secretBlock = { col: c, row: r };
          break;
        }
      }
    }
    expect(secretBlock).not.toBeNull();
    expect(wei.secretItem?.revealed).toBe(false);

    const weiCamX = Math.max(0, secretBlock!.col * TILE_SIZE - 100);
    const weiOnScreen: WorldState = { ...wei, cameraX: weiCamX };
    const blockScreenX = Math.round(secretBlock!.col * TILE_SIZE - weiCamX);
    const blockScreenY = secretBlock!.row * TILE_SIZE;

    const sparkleCalls: FillRectRecord[] = [];
    for (const tick of [0, 8, 16, 24]) {
      const spy = createMockCanvasContext();
      expect(() => renderWorld(spy.ctx, weiOnScreen, tick)).not.toThrow();
      for (const call of spy.fillRectCalls) {
        const inRegion =
          call.x >= blockScreenX - 4 &&
          call.x <= blockScreenX + TILE_SIZE + 4 &&
          call.y >= blockScreenY - 4 &&
          call.y <= blockScreenY + TILE_SIZE + 4;
        const color = call.fillStyle.toLowerCase();
        if (inRegion && (color === '#ffe169' || color === '#ffffff')) {
          sparkleCalls.push(call);
        }
      }
    }
    expect(sparkleCalls.length).toBeGreaterThan(0);

    // 2. route_wu DryWellPortal draws pulsing 5-color aura above the well
    const wu = startStage(createInitialWorldState(), 'route_wu', 'wu');
    let wellTile: { col: number; row: number } | null = null;
    for (let r = 0; r < wu.level.rows && !wellTile; r++) {
      for (let c = 0; c < wu.level.cols; c++) {
        if (wu.level.grid.getTile(c, r) === TileType.DryWellPortal) {
          wellTile = { col: c, row: r };
          break;
        }
      }
    }
    expect(wellTile).not.toBeNull();

    const wuCamX = Math.max(0, wellTile!.col * TILE_SIZE - 100);
    const wuOnScreen: WorldState = { ...wu, cameraX: wuCamX };
    const wellScreenX = Math.round(wellTile!.col * TILE_SIZE - wuCamX);
    const wellScreenY = wellTile!.row * TILE_SIZE;

    const wuSpy = createMockCanvasContext();
    expect(() => renderWorld(wuSpy.ctx, wuOnScreen, 12)).not.toThrow();
    const auraAboveWell = wuSpy.fillRectCalls.filter(
      (call) =>
        call.x >= wellScreenX - 6 &&
        call.x <= wellScreenX + TILE_SIZE + 6 &&
        call.y < wellScreenY &&
        call.y >= wellScreenY - 24,
    );
    expect(auraAboveWell.length).toBeGreaterThan(0);
    const auraColors = new Set(auraAboveWell.map((c) => c.fillStyle.toLowerCase()));
    expect(auraColors.size).toBeGreaterThanOrEqual(2);

    // 3. Lv.3 hero with isHovering & chargeTimer=0.9 draws thruster fuel ('翼') & charge ('氣') HUD + charged_super_wave
    const superSpec = PROJECTILE_SPECS.charged_super_wave;
    const superWave: Projectile = {
      id: 'render-super-1',
      owner: 'player',
      kind: 'charged_super_wave',
      x: wei.hero.body.x + 24,
      y: wei.hero.body.y,
      w: superSpec.w,
      h: superSpec.h,
      vx: superSpec.speed,
      vy: 0,
      damage: superSpec.damage,
      life: superSpec.life,
      active: true,
      piercing: true,
    };

    const lv3Base: WorldState = {
      ...wei,
      cameraX: 0,
      hero: {
        ...wei.hero,
        tier: 3,
        isHovering: true,
        hoverFuel: HERO_MAX_HOVER_FUEL * 0.7,
        chargeTimer: HERO_CHARGE_TIME,
      },
      projectiles: [],
    };
    const lv3WithWave: WorldState = {
      ...lv3Base,
      projectiles: [superWave],
    };

    const noWaveSpy = createMockCanvasContext();
    expect(() => renderWorld(noWaveSpy.ctx, lv3Base, 12)).not.toThrow();

    const withWaveSpy = createMockCanvasContext();
    expect(() => renderWorld(withWaveSpy.ctx, lv3WithWave, 12)).not.toThrow();

    const hudText = withWaveSpy.fillTextCalls.map((c) => c.text).join(' ');
    expect(hudText).toContain('翼');
    expect(hudText).toContain('氣');
    expect(withWaveSpy.totalDrawOps()).toBeGreaterThan(noWaveSpy.totalDrawOps());
  });

  it('exports HD_RENDER_SCALE = 2 and configureHdCanvas configures 852x480 2x HD buffer with 2x transform and pixelated smoothing disabled', () => {
    expect(HD_RENDER_SCALE).toBe(2);

    const canvas = { width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const setTransform = vi.fn();
    const ctx = {
      setTransform,
      imageSmoothingEnabled: true,
    } as unknown as CanvasRenderingContext2D;

    configureHdCanvas(canvas, ctx);

    expect(canvas.width).toBe(852);
    expect(canvas.height).toBe(480);
    expect(setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  it('exports SPRITE_MANIFEST with all 18 HD artbook PNGs and draws loaded PNG via drawImage when atlas image is ready', () => {
    const expectedKeys = [
      'liubei_base',
      'liubei_mecha',
      'caocao_base',
      'caocao_mecha',
      'sunjian_base',
      'sunjian_mecha',
      'xiahoudun',
      'xiahouyuan',
      'guanyu',
      'zhangfei',
      'chengpu',
      'huanggai',
      'huaxiong',
      'lubu',
      'diaochan',
      'dongzhuo',
      'yellow_turban',
      'xiliang_shield',
    ] as const;

    expect(Object.keys(SPRITE_MANIFEST)).toHaveLength(18);
    for (const key of expectedKeys) {
      expect(SPRITE_MANIFEST).toHaveProperty(key);
      expect(SPRITE_MANIFEST[key]).toMatch(/\.png$/i);
    }

    const liuBeiLv1 = createHero('shu', 100, 160);
    expect(getSpriteKeyForHero(liuBeiLv1.leaderId, liuBeiLv1.tier)).toBe('liubei_base');
    expect(getSpriteKeyForHero(liuBeiLv1.leaderId, 2)).toBe('liubei_mecha');
    expect(getSpriteKeyForHero(liuBeiLv1.leaderId, 3)).toBe('liubei_mecha');

    const fakeImg = {
      complete: true,
      naturalWidth: 128,
      naturalHeight: 128,
    } as unknown as HTMLImageElement;

    const spy = createMockCanvasContext();
    setSpriteAtlasOverride({ liubei_base: fakeImg });
    try {
      drawHeroSprite(spy.ctx, liuBeiLv1, 100, 160, 0);
      expect(spy.drawImage).toHaveBeenCalled();
    } finally {
      setSpriteAtlasOverride(null);
    }
  });

  it('regression: route_select renders backdrop and header without duplicating the 4 HTML route cards on canvas', () => {
    const save = makeUnlockedSave({
      routesCleared: { wei: true, shu: true, wu: true },
      stage4Cleared: true,
    });
    const routeSelectState: WorldState = {
      ...createInitialWorldState(save),
      screen: 'route_select',
    };

    const spy = createMockCanvasContext();
    renderWorld(spy.ctx, routeSelectState, 0);

    expect(spy.fillTextCalls.some((call) => call.text.includes('ROUTE SELECT'))).toBe(true);
    expect(spy.fillTextCalls.some((call) => call.text.includes('CLEARED ★'))).toBe(false);
  });
});
