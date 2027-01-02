import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createBossCutinCutscene,
  createStageClearCutscene,
  createStageIntroCutscene,
  createVictoryCutscene,
  shouldTriggerBossCutin,
  stepCutscene,
  type ComicSpeechBubble,
  type CutsceneKind,
  type CutsceneSpec,
  type CutsceneState,
} from '../src/game/cutscene';
import {
  CUTSCENE_IMAGE_MANIFEST,
  getLoadedCutsceneImage,
  preloadCutsceneAtlas,
  setCutsceneAtlasOverride,
  type CutsceneImageKey,
} from '../src/render/cutsceneAtlas';
import { renderMangaCutscene } from '../src/render/mangaCutscene';
import {
  setSpriteAtlasOverride,
  SPRITE_MANIFEST,
  type SpriteKey,
} from '../src/render/spriteAtlas';
import { createDefaultSaveData } from '../src/engine/storage';
import {
  FACTION_IDS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  type FactionId,
  type SaveData,
} from '../src/engine/types';
import { shouldWakeEnemy } from '../src/game/level';
import { createInitialWorldState, startStage } from '../src/game/world';
import {
  BOSS_IDS,
  ENEMY_WAKE_MARGIN,
  STAGE_IDS,
  type WorldState,
} from '../src/game/worldTypes';

const EXPECTED_HERO_MECHA: Readonly<Record<FactionId, SpriteKey>> = {
  wei: 'caocao_mecha',
  wu: 'sunjian_mecha',
  shu: 'liubei_mecha',
};

interface MockCutsceneCanvasSpy {
  ctx: CanvasRenderingContext2D;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  setTransform: ReturnType<typeof vi.fn>;
  resetTransform: ReturnType<typeof vi.fn>;
  clip: ReturnType<typeof vi.fn>;
  stroke: ReturnType<typeof vi.fn>;
  fill: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  strokeRect: ReturnType<typeof vi.fn>;
  fillText: ReturnType<typeof vi.fn>;
  strokeText: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  totalDrawOps: () => number;
}

function createMockCutsceneCanvas(): MockCutsceneCanvasSpy {
  const save = vi.fn();
  const restore = vi.fn();
  const setTransform = vi.fn();
  const resetTransform = vi.fn();
  const clip = vi.fn();
  const stroke = vi.fn();
  const fill = vi.fn();
  const fillRect = vi.fn();
  const strokeRect = vi.fn();
  const fillText = vi.fn();
  const strokeText = vi.fn();
  const drawImage = vi.fn();

  const mock = {
    canvas: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
    imageSmoothingEnabled: false,
    fillStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    strokeStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    font: '8px monospace',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt' as CanvasLineCap,
    lineJoin: 'miter' as CanvasLineJoin,
    miterLimit: 10,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    clearRect: vi.fn(),
    fillRect,
    strokeRect,
    fillText,
    strokeText,
    save,
    restore,
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    transform: vi.fn(),
    setTransform,
    resetTransform,
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    clip,
    setLineDash: vi.fn(),
    fill,
    stroke,
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    drawImage,
  };

  return {
    ctx: mock as unknown as CanvasRenderingContext2D,
    save,
    restore,
    setTransform,
    resetTransform,
    clip,
    stroke,
    fill,
    fillRect,
    strokeRect,
    fillText,
    strokeText,
    drawImage,
    totalDrawOps: () =>
      fillRect.mock.calls.length +
      strokeRect.mock.calls.length +
      fill.mock.calls.length +
      stroke.mock.calls.length +
      fillText.mock.calls.length +
      strokeText.mock.calls.length +
      drawImage.mock.calls.length,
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

function makeMockLoadedImage(): HTMLImageElement {
  return {
    complete: true,
    naturalWidth: 128,
    naturalHeight: 128,
  } as unknown as HTMLImageElement;
}

describe('Manga Cutscene State Machine (src/game/cutscene.ts)', () => {
  afterEach(() => {
    setSpriteAtlasOverride(null);
    setCutsceneAtlasOverride(null);
  });

  it('1. createStageIntroCutscene builds valid manga intro specs for all 4 stages and faction-specific Stage 4 hero', () => {
    expect(STAGE_IDS).toHaveLength(4);

    for (const stageId of STAGE_IDS) {
      const faction: FactionId =
        stageId === 'route_wei' ? 'wei' : stageId === 'route_wu' ? 'wu' : 'shu';
      const state = createStageIntroCutscene(stageId, faction);

      expect(state.spec.kind).toBe('stage_intro');
      expect(state.spec.chapterLabel.trim().length).toBeGreaterThan(0);
      expect(state.spec.title.trim().length).toBeGreaterThan(0);
      expect(state.spec.sfxText.trim().length).toBeGreaterThan(0);
      expect(state.spec.duration).toBeGreaterThan(0);
      expect(state.spec.panels.length).toBeGreaterThanOrEqual(2);

      expect(state.finished).toBe(false);
      expect(state.skipped).toBe(false);
      expect(state.elapsed).toBe(0);
      expect(state.shakeIntensity).toBeGreaterThan(0);

      let prevEnterAt = -1;
      for (const panel of state.spec.panels) {
        expect(SPRITE_MANIFEST).toHaveProperty(panel.spriteKey);
        expect(panel.caption.trim().length).toBeGreaterThan(0);
        expect(panel.caption.length).toBeLessThanOrEqual(12);
        expect(panel.enterAt).toBeGreaterThanOrEqual(0);
        expect(panel.enterAt).toBeLessThan(1);
        expect(panel.enterAt).toBeGreaterThanOrEqual(prevEnterAt);
        prevEnterAt = panel.enterAt;
      }
    }

    // stage4_luoyang must feature the selected faction's mecha sprite.
    for (const faction of FACTION_IDS) {
      const stage4Intro = createStageIntroCutscene('stage4_luoyang', faction);
      const panelSpriteKeys = stage4Intro.spec.panels.map((p) => p.spriteKey);
      expect(panelSpriteKeys).toContain(EXPECTED_HERO_MECHA[faction]);
    }
  });

  it('2. createBossCutinCutscene builds valid boss cut-ins for all 3 bosses with boss portrait in panel 0', () => {
    expect(BOSS_IDS).toHaveLength(3);

    for (const bossId of BOSS_IDS) {
      const state = createBossCutinCutscene(bossId);

      expect(state.spec.kind).toBe('boss_cutin');
      expect(state.spec.chapterLabel.trim().length).toBeGreaterThan(0);
      expect(state.spec.title.trim().length).toBeGreaterThan(0);
      expect(state.spec.sfxText.trim().length).toBeGreaterThan(0);
      expect(state.spec.duration).toBeGreaterThan(0);
      expect(state.spec.panels.length).toBeGreaterThanOrEqual(1);
      expect(state.spec.panels[0].spriteKey).toBe(bossId);
      expect(SPRITE_MANIFEST).toHaveProperty(state.spec.panels[0].spriteKey);
      expect(state.spec.panels[0].caption.trim().length).toBeGreaterThan(0);
      expect(state.spec.panels[0].caption.length).toBeLessThanOrEqual(12);

      expect(state.elapsed).toBe(0);
      expect(state.finished).toBe(false);
      expect(state.skipped).toBe(false);
      expect(state.shakeIntensity).toBeGreaterThan(0);
    }
  });

  it('3. createStageClearCutscene embeds score, secrets count, and non-empty manga end-page stamp', () => {
    const state = createStageClearCutscene('route_wu', 'wu', 6750, 2);

    expect(state.spec.kind).toBe('stage_clear');
    expect(state.spec.duration).toBeGreaterThan(0);
    expect(state.elapsed).toBe(0);
    expect(state.finished).toBe(false);
    expect(state.skipped).toBe(false);
    expect(state.shakeIntensity).toBeGreaterThan(0);

    const summaryText = `${state.spec.title} ${state.spec.subtitle}`;
    expect(summaryText).toContain('6750');
    expect(summaryText).toContain('2');
    expect(state.spec.stampText).toBeDefined();
    expect(state.spec.stampText!.trim().length).toBeGreaterThan(0);

    expect(state.spec.panels.length).toBeGreaterThanOrEqual(1);
    expect(state.spec.panels.map((p) => p.spriteKey)).toContain('sunjian_mecha');
    for (const panel of state.spec.panels) {
      expect(SPRITE_MANIFEST).toHaveProperty(panel.spriteKey);
      expect(panel.caption.length).toBeLessThanOrEqual(12);
    }
  });

  it('4. createVictoryCutscene distinguishes normal vs true endings with 3 sequential panels for true ending', () => {
    const normal = createVictoryCutscene(false, 'wei', 12400);
    const trueEnding = createVictoryCutscene(true, 'shu', 25800);

    expect(normal.spec.kind).toBe('victory_normal');
    expect(trueEnding.spec.kind).toBe('victory_true');

    expect(normal.spec.title.trim().length).toBeGreaterThan(0);
    expect(trueEnding.spec.title.trim().length).toBeGreaterThan(0);
    expect(trueEnding.spec.title).not.toBe(normal.spec.title);

    expect(normal.spec.stampText?.trim().length ?? 0).toBeGreaterThan(0);
    expect(trueEnding.spec.stampText?.trim().length ?? 0).toBeGreaterThan(0);
    expect(trueEnding.spec.stampText).not.toBe(normal.spec.stampText);

    expect(normal.spec.panels.map((p) => p.spriteKey)).toContain('caocao_mecha');
    expect(trueEnding.spec.panels.map((p) => p.spriteKey)).toContain('liubei_mecha');

    // True ending must feature 3 sequential panels with non-decreasing enterAt in [0, 1).
    expect(trueEnding.spec.panels).toHaveLength(3);
    for (let i = 0; i < trueEnding.spec.panels.length; i++) {
      const panel = trueEnding.spec.panels[i];
      expect(SPRITE_MANIFEST).toHaveProperty(panel.spriteKey);
      expect(panel.caption.trim().length).toBeGreaterThan(0);
      expect(panel.caption.length).toBeLessThanOrEqual(12);
      expect(panel.enterAt).toBeGreaterThanOrEqual(0);
      expect(panel.enterAt).toBeLessThan(1);
      if (i > 0) {
        expect(panel.enterAt).toBeGreaterThanOrEqual(trueEnding.spec.panels[i - 1].enterAt);
      }
    }
    expect(trueEnding.spec.panels[2].enterAt).toBeGreaterThan(trueEnding.spec.panels[0].enterAt);
  });

  it('5. stepCutscene is pure, clamps non-finite/non-positive dt, decays shake to 0, finishes naturally, and supports instant skip', () => {
    const initial = createStageIntroCutscene('route_shu', 'shu');
    const initialSnapshot = {
      elapsed: initial.elapsed,
      finished: initial.finished,
      skipped: initial.skipped,
      shakeIntensity: initial.shakeIntensity,
    };

    // Non-finite and <= 0 dt must be safe no-ops without mutating input.
    for (const badDt of [0, -0.016, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const unchanged = stepCutscene(initial, badDt, false);
      expect(unchanged.elapsed).toBe(0);
      expect(unchanged.finished).toBe(false);
      expect(unchanged.skipped).toBe(false);
      expect(unchanged.shakeIntensity).toBe(initial.shakeIntensity);
    }

    // Positive dt advances elapsed without mutating input state.
    const afterTick = stepCutscene(initial, 0.05, false);
    expect(afterTick.elapsed).toBeCloseTo(0.05, 6);
    expect(afterTick.finished).toBe(false);
    expect(afterTick.skipped).toBe(false);
    expect(initial).toMatchObject(initialSnapshot);

    // Stepping across full duration decays shakeIntensity to 0 and finishes naturally (skipped = false).
    let current: CutsceneState = initial;
    let sawShakeZeroBeforeOrAtEnd = false;
    let steps = 0;
    while (!current.finished && steps < 400) {
      current = stepCutscene(current, 0.05, false);
      if (current.shakeIntensity === 0) {
        sawShakeZeroBeforeOrAtEnd = true;
      }
      steps += 1;
    }

    expect(current.finished).toBe(true);
    expect(current.skipped).toBe(false);
    expect(current.elapsed).toBeGreaterThanOrEqual(initial.spec.duration);
    expect(current.shakeIntensity).toBe(0);
    expect(sawShakeZeroBeforeOrAtEnd).toBe(true);

    // Once finished, stepping further keeps finished = true and skipped = false.
    const afterFinished = stepCutscene(current, 0.05, false);
    expect(afterFinished.finished).toBe(true);
    expect(afterFinished.skipped).toBe(false);

    // Instant skip immediately finishes with skipped = true even at elapsed = 0 and dt = 0.
    const skipped = stepCutscene(initial, 0, true);
    expect(skipped.finished).toBe(true);
    expect(skipped.skipped).toBe(true);
    expect(skipped.shakeIntensity).toBe(0);
    expect(initial).toMatchObject(initialSnapshot);
  });

  it('6. shouldTriggerBossCutin gates on playing screen, live boss, unshown bossId, and shouldWakeEnemy range', () => {
    const stage4 = startStage(createInitialWorldState(makeUnlockedSave()), 'stage4_luoyang', 'shu');
    expect(stage4.boss).not.toBeNull();
    const boss = stage4.boss!;

    const wakeBoundaryCamX = Math.max(0, boss.x - VIEWPORT_WIDTH - ENEMY_WAKE_MARGIN);
    const farWorld: WorldState = {
      ...stage4,
      screen: 'playing',
      cameraX: Math.max(0, wakeBoundaryCamX - 20),
    };
    expect(shouldWakeEnemy(boss.x, farWorld.cameraX)).toBe(false);
    expect(shouldTriggerBossCutin(farWorld, null)).toBeNull();

    const inRangeWorld: WorldState = {
      ...stage4,
      screen: 'playing',
      cameraX: Math.max(0, boss.x - 200),
    };
    expect(shouldWakeEnemy(boss.x, inRangeWorld.cameraX)).toBe(true);
    expect(shouldTriggerBossCutin(inRangeWorld, null)).toBe(boss.id);
    expect(shouldTriggerBossCutin(inRangeWorld, 'huaxiong')).toBe(boss.id);

    // Already shown for this boss ID -> null.
    expect(shouldTriggerBossCutin(inRangeWorld, boss.id)).toBeNull();

    // Not on 'playing' screen -> null.
    expect(shouldTriggerBossCutin({ ...inRangeWorld, screen: 'paused' }, null)).toBeNull();
    expect(shouldTriggerBossCutin({ ...inRangeWorld, screen: 'stage_clear' }, null)).toBeNull();
    expect(shouldTriggerBossCutin({ ...inRangeWorld, screen: 'title' }, null)).toBeNull();

    // Null boss or defeated boss -> null.
    expect(shouldTriggerBossCutin({ ...inRangeWorld, boss: null }, null)).toBeNull();
    expect(
      shouldTriggerBossCutin({ ...inRangeWorld, boss: { ...boss, alive: false, hp: 0 } }, null),
    ).toBeNull();
  });

  it('10. story cutscenes provide bounded distinct narrationLines and >= 5.5s duration across intros, clears, and endings', () => {
    const introNarrations = new Set<string>();
    const mainRouteClearNarrations = new Set<string>();

    for (const stageId of STAGE_IDS) {
      const faction: FactionId =
        stageId === 'route_wei' ? 'wei' : stageId === 'route_wu' ? 'wu' : 'shu';

      const intro = createStageIntroCutscene(stageId, faction);
      const introSpec: CutsceneSpec = intro.spec;
      expect(introSpec.duration).toBeGreaterThanOrEqual(5.5);
      expect(introSpec.narrationLines).toBeDefined();
      const introLines: readonly string[] = introSpec.narrationLines!;
      expect(introLines.length).toBeGreaterThanOrEqual(2);
      expect(introLines.length).toBeLessThanOrEqual(3);
      for (const line of introLines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line.length).toBeLessThanOrEqual(22);
      }
      introNarrations.add(introLines.join('\n'));

      const clear = createStageClearCutscene(stageId, faction, 4800, 2);
      const clearSpec: CutsceneSpec = clear.spec;
      expect(clearSpec.duration).toBeGreaterThanOrEqual(5.5);
      expect(clearSpec.narrationLines).toBeDefined();
      const clearLines: readonly string[] = clearSpec.narrationLines!;
      expect(clearLines.length).toBeGreaterThanOrEqual(2);
      expect(clearLines.length).toBeLessThanOrEqual(3);
      for (const line of clearLines) {
        expect(line.trim().length).toBeGreaterThan(0);
        expect(line.length).toBeLessThanOrEqual(22);
      }
      if (stageId === 'route_wei' || stageId === 'route_wu' || stageId === 'route_shu') {
        mainRouteClearNarrations.add(clearLines.join('\n'));
      }
    }

    // Every stage intro explains why its battle happens with distinct narration.
    expect(introNarrations.size).toBe(STAGE_IDS.length);
    // All 3 main routes have distinct stage-clear epilogues.
    expect(mainRouteClearNarrations.size).toBe(3);

    // Normal vs True victory endings both carry >= 2 non-empty narration lines and differ.
    const normalEnding = createVictoryCutscene(false, 'wei', 12400);
    const trueEnding = createVictoryCutscene(true, 'shu', 25800);
    expect(normalEnding.spec.narrationLines).toBeDefined();
    expect(trueEnding.spec.narrationLines).toBeDefined();
    expect(normalEnding.spec.narrationLines!.length).toBeGreaterThanOrEqual(2);
    expect(trueEnding.spec.narrationLines!.length).toBeGreaterThanOrEqual(2);
    for (const line of [...normalEnding.spec.narrationLines!, ...trueEnding.spec.narrationLines!]) {
      expect(line.trim().length).toBeGreaterThan(0);
    }
    expect(trueEnding.spec.narrationLines!.join('\n')).not.toBe(
      normalEnding.spec.narrationLines!.join('\n'),
    );
  });

  it('12. cutsceneAtlas exposes all 8 comic page manifest entries and deterministic preload/override lookup', () => {
    const expectedKeys: readonly CutsceneImageKey[] = [
      'wei_intro',
      'wei_clear',
      'wu_intro',
      'wu_clear',
      'shu_intro',
      'shu_clear',
      'luoyang_intro',
      'victory_true',
    ];

    expect(Object.keys(CUTSCENE_IMAGE_MANIFEST).sort()).toEqual([...expectedKeys].sort());
    for (const key of expectedKeys) {
      expect(CUTSCENE_IMAGE_MANIFEST[key]).toBe(`cutscenes/${key}.jpg`);
    }

    // Safe no-op in headless/Node environments without DOM Image decoding.
    expect(() => preloadCutsceneAtlas('/')).not.toThrow();
    expect(getLoadedCutsceneImage('wei_intro')).toBeNull();

    const loadedComic = {
      complete: true,
      naturalWidth: 1280,
      naturalHeight: 720,
    } as unknown as HTMLImageElement;
    const incompleteComic = {
      complete: false,
      naturalWidth: 0,
      naturalHeight: 0,
    } as unknown as HTMLImageElement;

    setCutsceneAtlasOverride({
      wei_intro: loadedComic,
      wu_intro: incompleteComic,
      shu_intro: null,
    });
    expect(getLoadedCutsceneImage('wei_intro')).toBe(loadedComic);
    expect(getLoadedCutsceneImage('wu_intro')).toBeNull();
    expect(getLoadedCutsceneImage('shu_intro')).toBeNull();

    setCutsceneAtlasOverride(null);
    expect(getLoadedCutsceneImage('wei_intro')).toBeNull();
  });

  it('13. all 4 stage intros, 3 main route clears, and victory_true define valid comicImageKey and bounded speechBubbles', () => {
    const expectedCutscenes: ReadonlyArray<{
      label: string;
      state: CutsceneState;
      expectedKey: CutsceneImageKey;
    }> = [
      { label: 'route_wei intro', state: createStageIntroCutscene('route_wei', 'wei'), expectedKey: 'wei_intro' },
      { label: 'route_wu intro', state: createStageIntroCutscene('route_wu', 'wu'), expectedKey: 'wu_intro' },
      { label: 'route_shu intro', state: createStageIntroCutscene('route_shu', 'shu'), expectedKey: 'shu_intro' },
      {
        label: 'stage4_luoyang intro',
        state: createStageIntroCutscene('stage4_luoyang', 'shu'),
        expectedKey: 'luoyang_intro',
      },
      {
        label: 'route_wei clear',
        state: createStageClearCutscene('route_wei', 'wei', 5200, 1),
        expectedKey: 'wei_clear',
      },
      {
        label: 'route_wu clear',
        state: createStageClearCutscene('route_wu', 'wu', 6100, 2),
        expectedKey: 'wu_clear',
      },
      {
        label: 'route_shu clear',
        state: createStageClearCutscene('route_shu', 'shu', 7400, 3),
        expectedKey: 'shu_clear',
      },
      {
        label: 'victory_true',
        state: createVictoryCutscene(true, 'shu', 26000),
        expectedKey: 'victory_true',
      },
    ];

    for (const { state, expectedKey } of expectedCutscenes) {
      expect(state.spec.comicImageKey).toBe(expectedKey);
      expect(CUTSCENE_IMAGE_MANIFEST).toHaveProperty(state.spec.comicImageKey!);

      const bubbles: readonly ComicSpeechBubble[] | undefined = state.spec.speechBubbles;
      expect(bubbles).toBeDefined();
      expect(bubbles!.length).toBeGreaterThanOrEqual(2);

      let prevEnterAt = -1;
      for (const bubble of bubbles!) {
        expect(bubble.x).toBeGreaterThanOrEqual(0);
        expect(bubble.y).toBeGreaterThanOrEqual(0);
        expect(bubble.w).toBeGreaterThan(0);
        expect(bubble.h).toBeGreaterThan(0);
        expect(bubble.x + bubble.w).toBeLessThanOrEqual(VIEWPORT_WIDTH);
        expect(bubble.y + bubble.h).toBeLessThanOrEqual(VIEWPORT_HEIGHT);
        expect(bubble.tailX).toBeGreaterThanOrEqual(0);
        expect(bubble.tailX).toBeLessThanOrEqual(VIEWPORT_WIDTH);
        expect(bubble.tailY).toBeGreaterThanOrEqual(0);
        expect(bubble.tailY).toBeLessThanOrEqual(VIEWPORT_HEIGHT);

        expect(bubble.lines.length).toBeGreaterThanOrEqual(1);
        expect(bubble.lines.length).toBeLessThanOrEqual(2);
        for (const line of bubble.lines) {
          expect(line.trim().length).toBeGreaterThan(0);
        }

        expect(bubble.enterAt).toBeGreaterThanOrEqual(0);
        expect(bubble.enterAt).toBeLessThan(1);
        expect(bubble.enterAt).toBeGreaterThanOrEqual(prevEnterAt);
        prevEnterAt = bubble.enterAt;
      }
    }
  });
});

describe('Manga Cutscene Canvas Renderer (src/render/mangaCutscene.ts)', () => {
  afterEach(() => {
    setSpriteAtlasOverride(null);
    setCutsceneAtlasOverride(null);
  });

  it('7. renderMangaCutscene balances save/restore, never calls setTransform/resetTransform, and draws manga speed lines, clipped panels, and double-stroked text', () => {
    let cutscene = createStageIntroCutscene('route_shu', 'shu');
    // Advance mid-cutscene so panels have slammed into view.
    for (let i = 0; i < 30; i++) {
      cutscene = stepCutscene(cutscene, 0.05, false);
    }

    const spy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(spy.ctx, cutscene, 24)).not.toThrow();

    expect(spy.save.mock.calls.length).toBeGreaterThan(0);
    expect(spy.save.mock.calls.length).toBe(spy.restore.mock.calls.length);
    expect(spy.setTransform).not.toHaveBeenCalled();
    expect(spy.resetTransform).not.toHaveBeenCalled();

    expect(spy.stroke.mock.calls.length).toBeGreaterThan(0);
    expect(spy.clip.mock.calls.length).toBeGreaterThan(0);
    expect(spy.fillText.mock.calls.length).toBeGreaterThan(0);
    expect(spy.strokeText.mock.calls.length).toBeGreaterThan(0);
  });

  it('8. renderMangaCutscene draws loaded HD sprites via drawImage and cleanly falls back when sprites are unloaded', () => {
    let cutscene = createBossCutinCutscene('lubu');
    cutscene = stepCutscene(cutscene, 0.1, false);
    cutscene = stepCutscene(cutscene, 0.1, false);

    // Loaded sprite override -> drawImage must be invoked.
    setSpriteAtlasOverride({ lubu: makeMockLoadedImage() });
    const loadedSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(loadedSpy.ctx, cutscene, 12)).not.toThrow();
    expect(loadedSpy.drawImage).toHaveBeenCalled();
    expect(loadedSpy.save.mock.calls.length).toBe(loadedSpy.restore.mock.calls.length);

    // Unloaded sprite override (null) -> falls back without throwing and still draws frame.
    setSpriteAtlasOverride({ lubu: null });
    const fallbackSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(fallbackSpy.ctx, cutscene, 12)).not.toThrow();
    expect(fallbackSpy.drawImage).not.toHaveBeenCalled();
    expect(fallbackSpy.totalDrawOps()).toBeGreaterThan(0);
    expect(fallbackSpy.save.mock.calls.length).toBe(fallbackSpy.restore.mock.calls.length);
  });

  it('9. renderMangaCutscene renders all 5 CutsceneKinds across timeline progress without throwing', () => {
    const allCutscenes: ReadonlyArray<CutsceneState> = [
      createStageIntroCutscene('route_wei', 'wei'),
      createBossCutinCutscene('dongzhuo'),
      createStageClearCutscene('route_wu', 'wu', 5400, 1),
      createVictoryCutscene(false, 'wei', 14000),
      createVictoryCutscene(true, 'shu', 29500),
    ];

    const seenKinds = new Set<CutsceneKind>();
    for (const initial of allCutscenes) {
      seenKinds.add(initial.spec.kind);

      const mid = {
        ...initial,
        elapsed: initial.spec.duration * 0.55,
        shakeIntensity: 0,
      };
      const late = {
        ...initial,
        elapsed: initial.spec.duration * 0.9,
        shakeIntensity: 0,
      };

      for (const sample of [initial, mid, late]) {
        const spy = createMockCutsceneCanvas();
        expect(() => renderMangaCutscene(spy.ctx, sample, 18)).not.toThrow();
        expect(spy.totalDrawOps()).toBeGreaterThan(0);
        expect(spy.save.mock.calls.length).toBe(spy.restore.mock.calls.length);
        expect(spy.setTransform).not.toHaveBeenCalled();
        expect(spy.resetTransform).not.toHaveBeenCalled();
      }
    }

    expect(seenKinds.size).toBe(5);
  });

  it('11. renderMangaCutscene draws every narrationLines entry via fillText with balanced save/restore and no transform resets', () => {
    const customLines: readonly string[] = [
      '董卓焚洛陽西逃，諸侯觀望不前。',
      '曹操率夏侯精騎深入滎陽追擊！',
    ];
    const baseIntro = createStageIntroCutscene('route_wei', 'wei');
    const customCutscene: CutsceneState = {
      ...baseIntro,
      elapsed: baseIntro.spec.duration * 0.75,
      shakeIntensity: 0,
      spec: {
        ...baseIntro.spec,
        narrationLines: customLines,
      },
    };

    const customSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(customSpy.ctx, customCutscene, 30)).not.toThrow();

    const customDrawnTexts = customSpy.fillText.mock.calls.map((call) => String(call[0]));
    for (const line of customLines) {
      expect(customDrawnTexts.some((text) => text.includes(line))).toBe(true);
    }
    expect(customSpy.save.mock.calls.length).toBeGreaterThan(0);
    expect(customSpy.save.mock.calls.length).toBe(customSpy.restore.mock.calls.length);
    expect(customSpy.setTransform).not.toHaveBeenCalled();
    expect(customSpy.resetTransform).not.toHaveBeenCalled();

    // Real stage intro narration lines are also rendered via fillText.
    const realIntroBase = createStageIntroCutscene('route_shu', 'shu');
    expect(realIntroBase.spec.narrationLines?.length ?? 0).toBeGreaterThanOrEqual(2);
    const realIntro: CutsceneState = {
      ...realIntroBase,
      elapsed: realIntroBase.spec.duration * 0.75,
      shakeIntensity: 0,
    };
    const realSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(realSpy.ctx, realIntro, 30)).not.toThrow();
    const realDrawnTexts = realSpy.fillText.mock.calls.map((call) => String(call[0]));
    for (const line of realIntro.spec.narrationLines!) {
      expect(realDrawnTexts.some((text) => text.includes(line))).toBe(true);
    }
    expect(realSpy.save.mock.calls.length).toBe(realSpy.restore.mock.calls.length);
    expect(realSpy.setTransform).not.toHaveBeenCalled();
    expect(realSpy.resetTransform).not.toHaveBeenCalled();

    // Cutscenes without narrationLines (e.g., boss cut-in) still render cleanly.
    const bossCutin = createBossCutinCutscene('lubu');
    const noNarration: CutsceneState = {
      ...bossCutin,
      elapsed: bossCutin.spec.duration * 0.5,
      shakeIntensity: 0,
      spec: {
        ...bossCutin.spec,
        narrationLines: undefined,
      },
    };
    const bossSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(bossSpy.ctx, noNarration, 16)).not.toThrow();
    expect(bossSpy.save.mock.calls.length).toBe(bossSpy.restore.mock.calls.length);
    expect(bossSpy.setTransform).not.toHaveBeenCalled();
    expect(bossSpy.resetTransform).not.toHaveBeenCalled();
  });

  it('14. renderMangaCutscene draws loaded full-page comic image + visible speechBubbles, and falls back to procedural manga when unloaded', () => {
    const baseIntro = createStageIntroCutscene('route_wei', 'wei');
    expect(baseIntro.spec.comicImageKey).toBe('wei_intro');
    expect(baseIntro.spec.speechBubbles?.length ?? 0).toBeGreaterThanOrEqual(2);

    const lateCutscene: CutsceneState = {
      ...baseIntro,
      elapsed: baseIntro.spec.duration,
      shakeIntensity: 0,
    };

    const mockComicImg = {
      complete: true,
      naturalWidth: 1280,
      naturalHeight: 720,
    } as unknown as HTMLImageElement;

    // Loaded comic page -> draws full comic page via drawImage and every visible bubble line via fillText.
    setCutsceneAtlasOverride({ wei_intro: mockComicImg });
    const comicSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(comicSpy.ctx, lateCutscene, 30)).not.toThrow();

    expect(comicSpy.drawImage).toHaveBeenCalled();
    expect(comicSpy.drawImage.mock.calls.some((call) => call[0] === mockComicImg)).toBe(true);

    const comicDrawnTexts = comicSpy.fillText.mock.calls.map((call) => String(call[0]));
    for (const bubble of lateCutscene.spec.speechBubbles!) {
      for (const line of bubble.lines) {
        expect(comicDrawnTexts.some((text) => text.includes(line))).toBe(true);
      }
    }
    expect(comicSpy.save.mock.calls.length).toBeGreaterThan(0);
    expect(comicSpy.save.mock.calls.length).toBe(comicSpy.restore.mock.calls.length);
    expect(comicSpy.setTransform).not.toHaveBeenCalled();
    expect(comicSpy.resetTransform).not.toHaveBeenCalled();

    // Unloaded comic page (override cleared) -> cleanly falls back to procedural manga renderer.
    setCutsceneAtlasOverride(null);
    setSpriteAtlasOverride(null);
    const fallbackSpy = createMockCutsceneCanvas();
    expect(() => renderMangaCutscene(fallbackSpy.ctx, lateCutscene, 30)).not.toThrow();

    expect(fallbackSpy.drawImage).not.toHaveBeenCalled();
    expect(fallbackSpy.clip.mock.calls.length).toBeGreaterThan(0);
    expect(fallbackSpy.stroke.mock.calls.length).toBeGreaterThan(0);
    expect(fallbackSpy.fillText.mock.calls.length).toBeGreaterThan(0);
    expect(fallbackSpy.save.mock.calls.length).toBe(fallbackSpy.restore.mock.calls.length);
    expect(fallbackSpy.setTransform).not.toHaveBeenCalled();
    expect(fallbackSpy.resetTransform).not.toHaveBeenCalled();
  });
});
