import { describe, expect, it, vi } from 'vitest';
import {
  drawBossSprite,
  drawCompanionSprite,
  drawDiaoChanSprite,
  drawEnemySprite,
  drawHeroSprite,
  getCharacterPalette,
} from '../src/render/sprites';
import { getThemePalette, renderWorld } from '../src/render/renderer';
import { createBoss } from '../src/game/boss';
import { createCompanionSquad } from '../src/game/companions';
import { createHero } from '../src/game/entities';
import {
  COMPANION_IDS,
  ENEMY_KINDS,
  ENEMY_STATS,
  LEADER_IDS,
  type EnemyEntity,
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
import { VIEWPORT_HEIGHT, VIEWPORT_WIDTH, type SaveData } from '../src/engine/types';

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
  totalDrawOps: () => number;
}

function createMockCanvasContext(): MockCanvasSpy {
  const fillRectCalls: FillRectRecord[] = [];
  const fillTextCalls: FillTextRecord[] = [];
  let strokeRectCalls = 0;
  let strokeCalls = 0;
  let fillCalls = 0;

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
    totalDrawOps: () => fillRectCalls.length + strokeRectCalls + fillCalls + strokeCalls,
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
});
