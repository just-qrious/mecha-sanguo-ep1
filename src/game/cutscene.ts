/**
 * Pure Japanese Shonen Manga Cutscene State Machine & Script Catalog.
 *
 * 100% original Mecha Three Kingdoms IP, zero DOM/Canvas/network dependencies.
 * Drives all 4 trigger points: stage intro, boss cut-in, stage clear, and dual victory endings.
 */

import type { FactionId } from '../engine/types';
import type { CutsceneImageKey } from '../render/cutsceneAtlas';
import type { SpriteKey } from '../render/spriteAtlas';
import { shouldWakeEnemy } from './level';
import type { BossId, StageId, WorldState } from './worldTypes';

export type CutsceneKind =
  | 'stage_intro'
  | 'boss_cutin'
  | 'stage_clear'
  | 'victory_normal'
  | 'victory_true';

export interface CutscenePanel {
  readonly spriteKey: SpriteKey;
  readonly speaker: string;
  readonly caption: string;
  /** Normalized reveal threshold in [0, 1). */
  readonly enterAt: number;
  readonly accentColor: string;
  readonly flipX?: boolean;
}

export interface ComicSpeechBubble {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly tailX: number;
  readonly tailY: number;
  readonly lines: readonly string[];
  readonly enterAt: number;
}

export interface CutsceneSpec {
  readonly kind: CutsceneKind;
  readonly chapterLabel: string;
  readonly title: string;
  readonly subtitle: string;
  readonly sfxText: string;
  readonly stampText?: string;
  readonly narrationLines?: readonly string[];
  readonly comicImageKey?: CutsceneImageKey;
  readonly speechBubbles?: readonly ComicSpeechBubble[];
  readonly accentColor: string;
  readonly duration: number;
  readonly panels: readonly CutscenePanel[];
}

export interface CutsceneState {
  readonly spec: CutsceneSpec;
  readonly elapsed: number;
  readonly finished: boolean;
  readonly skipped: boolean;
  readonly shakeIntensity: number;
}

const INITIAL_SHAKE_INTENSITY = 6;
const SHAKE_DECAY_DURATION_SEC = 0.35;

const FACTION_HERO_MECHA: Readonly<Record<FactionId, SpriteKey>> = Object.freeze({
  wei: 'caocao_mecha',
  wu: 'sunjian_mecha',
  shu: 'liubei_mecha',
});

const FACTION_HERO_NAME: Readonly<Record<FactionId, string>> = Object.freeze({
  wei: '曹操',
  wu: '孫堅',
  shu: '劉備',
});

const FACTION_ACCENT_COLOR: Readonly<Record<FactionId, string>> = Object.freeze({
  wei: '#8c4de8',
  wu: '#e65a28',
  shu: '#2aa65a',
});

function createInitialState(spec: CutsceneSpec, shakeIntensity = INITIAL_SHAKE_INTENSITY): CutsceneState {
  return {
    spec,
    elapsed: 0,
    finished: false,
    skipped: false,
    shakeIntensity,
  };
}

/**
 * Create a stage intro manga cutscene for any of the 4 stages.
 * Stage 4 dynamically features the player's selected faction hero mecha.
 */
export function createStageIntroCutscene(stageId: StageId, faction: FactionId): CutsceneState {
  switch (stageId) {
    case 'route_wei':
      return createInitialState({
        kind: 'stage_intro',
        chapterLabel: '第一話',
        title: '滎陽追擊！曹操出陣！',
        subtitle: '董卓焚城西逃，曹操率夏侯兄弟追擊滎陽！',
        sfxText: '咚！！',
        narrationLines: [
          '董卓火燒洛陽，挾天子西逃長安！',
          '諸侯怯戰不前，曹操怒率夏侯兄弟',
          '連夜追擊滎陽，勢要截殺國賊！',
        ],
        comicImageKey: 'wei_intro',
        speechBubbles: [
          {
            x: 8,
            y: 6,
            w: 120,
            h: 38,
            tailX: 74,
            tailY: 78,
            lines: ['燒晒洛陽！', '撤去長安！'],
            enterAt: 0,
          },
          {
            x: 148,
            y: 6,
            w: 128,
            h: 38,
            tailX: 190,
            tailY: 82,
            lines: ['諸侯咁驚？', '我曹操自己追！'],
            enterAt: 0.16,
          },
          {
            x: 294,
            y: 6,
            w: 124,
            h: 38,
            tailX: 356,
            tailY: 86,
            lines: ['夏侯兄弟，', '截住佢哋！'],
            enterAt: 0.32,
          },
        ],
        accentColor: FACTION_ACCENT_COLOR.wei,
        duration: 6.0,
        panels: [
          {
            spriteKey: 'caocao_mecha',
            speaker: '曹操',
            caption: '寧教我負天下！',
            enterAt: 0,
            accentColor: '#8c4de8',
          },
          {
            spriteKey: 'xiahoudun',
            speaker: '夏侯惇',
            caption: '拔矢啖睛，衝！',
            enterAt: 0.25,
            accentColor: '#5b2ca6',
            flipX: true,
          },
        ],
      });

    case 'route_wu':
      return createInitialState({
        kind: 'stage_intro',
        chapterLabel: '第二話',
        title: '汜水夜襲！江東猛虎！',
        subtitle: '聯軍受阻汜水關，江東孫堅夜襲迎戰華雄！',
        sfxText: '咚！！',
        narrationLines: [
          '十八路諸侯會盟討董，卻受阻汜水關！',
          '西涼猛將華雄連斬聯軍數員大將，',
          '江東猛虎孫堅挺身而出，夜襲關隘！',
        ],
        comicImageKey: 'wu_intro',
        speechBubbles: [
          {
            x: 8,
            y: 6,
            w: 120,
            h: 38,
            tailX: 68,
            tailY: 78,
            lines: ['汜水關在此，', '誰敢來戰！'],
            enterAt: 0,
          },
          {
            x: 148,
            y: 6,
            w: 128,
            h: 38,
            tailX: 212,
            tailY: 80,
            lines: ['我江東孫堅', '出戰斬華雄！'],
            enterAt: 0.16,
          },
          {
            x: 294,
            y: 6,
            w: 124,
            h: 38,
            tailX: 356,
            tailY: 82,
            lines: ['程普、黃蓋，', '夜襲破門！'],
            enterAt: 0.32,
          },
        ],
        accentColor: FACTION_ACCENT_COLOR.wu,
        duration: 6.0,
        panels: [
          {
            spriteKey: 'sunjian_mecha',
            speaker: '孫堅',
            caption: '江東虎，斬華雄！',
            enterAt: 0,
            accentColor: '#e65a28',
          },
          {
            spriteKey: 'huanggai',
            speaker: '黃蓋',
            caption: '鐵鞭開路！',
            enterAt: 0.25,
            accentColor: '#b53f16',
            flipX: true,
          },
        ],
      });

    case 'route_shu':
      return createInitialState({
        kind: 'stage_intro',
        chapterLabel: '第三話',
        title: '虎牢天橋！三英戰呂布！',
        subtitle: '無雙呂布鎮守虎牢，劉關張三英決戰天橋！',
        sfxText: '咚！！',
        narrationLines: [
          '汜水關失守，董卓派出無雙戰神呂布',
          '鎮守虎牢天橋！聯軍節節敗退之際，',
          '劉備、關羽、張飛三兄弟拍馬迎戰！',
        ],
        comicImageKey: 'shu_intro',
        speechBubbles: [
          {
            x: 8,
            y: 6,
            w: 120,
            h: 38,
            tailX: 68,
            tailY: 78,
            lines: ['人中呂布！', '聯軍退散！'],
            enterAt: 0,
          },
          {
            x: 148,
            y: 6,
            w: 128,
            h: 38,
            tailX: 212,
            tailY: 80,
            lines: ['二弟、三弟，', '一齊頂住！'],
            enterAt: 0.16,
          },
          {
            x: 294,
            y: 6,
            w: 124,
            h: 38,
            tailX: 356,
            tailY: 82,
            lines: ['劉關張三英，', '殺向天橋！'],
            enterAt: 0.32,
          },
        ],
        accentColor: FACTION_ACCENT_COLOR.shu,
        duration: 6.0,
        panels: [
          {
            spriteKey: 'liubei_mecha',
            speaker: '劉備',
            caption: '興復漢室！',
            enterAt: 0,
            accentColor: '#2aa65a',
          },
          {
            spriteKey: 'guanyu',
            speaker: '關羽',
            caption: '青龍出鞘！',
            enterAt: 0.2,
            accentColor: '#1f7a44',
          },
          {
            spriteKey: 'zhangfei',
            speaker: '張飛',
            caption: '燕人張飛在此！',
            enterAt: 0.4,
            accentColor: '#d97706',
            flipX: true,
          },
        ],
      });

    case 'stage4_luoyang':
      return createInitialState({
        kind: 'stage_intro',
        chapterLabel: '最終話',
        title: '洛陽焚城！連環討董！',
        subtitle: `${FACTION_HERO_NAME[faction]}領軍會師烈焰洛陽，直取董卓！`,
        sfxText: '轟！！',
        narrationLines: [
          '魏吳蜀三路突破重關，合圍烈焰洛陽！',
          '王允與貂蟬暗佈連環計離間董卓呂布，',
          '討伐暴虐相國嘅最終決戰一觸即發！',
        ],
        comicImageKey: 'luoyang_intro',
        speechBubbles: [
          {
            x: 8,
            y: 6,
            w: 122,
            h: 38,
            tailX: 68,
            tailY: 80,
            lines: ['魏吳蜀三軍', '合圍洛陽！'],
            enterAt: 0,
          },
          {
            x: 148,
            y: 6,
            w: 128,
            h: 38,
            tailX: 212,
            tailY: 80,
            lines: ['連環計啟動，', '離間呂布！'],
            enterAt: 0.16,
          },
          {
            x: 294,
            y: 6,
            w: 124,
            h: 38,
            tailX: 356,
            tailY: 82,
            lines: ['放馬過嚟！', '洛陽係我嘅！'],
            enterAt: 0.32,
          },
        ],
        accentColor: '#c92a2a',
        duration: 6.0,
        panels: [
          {
            spriteKey: FACTION_HERO_MECHA[faction],
            speaker: FACTION_HERO_NAME[faction],
            caption: '討伐國賊董卓！',
            enterAt: 0,
            accentColor: FACTION_ACCENT_COLOR[faction],
          },
          {
            spriteKey: 'diaochan',
            speaker: '貂蟬',
            caption: '連環計，啟動！',
            enterAt: 0.28,
            accentColor: '#d9468f',
            flipX: true,
          },
        ],
      });
  }
}

/**
 * Create a dramatic boss cut-in manga panel for any of the 3 bosses.
 */
export function createBossCutinCutscene(bossId: BossId): CutsceneState {
  switch (bossId) {
    case 'huaxiong':
      return createInitialState(
        {
          kind: 'boss_cutin',
          chapterLabel: '強敵出現',
          title: '西涼猛將・華雄',
          subtitle: '汜水關前第一猛將',
          sfxText: '咚！！',
          accentColor: '#b91c1c',
          duration: 2.0,
          panels: [
            {
              spriteKey: 'huaxiong',
              speaker: '華雄',
              caption: '誰敢與我一戰！',
              enterAt: 0,
              accentColor: '#b91c1c',
              flipX: true,
            },
          ],
        },
        7,
      );

    case 'lubu':
      return createInitialState(
        {
          kind: 'boss_cutin',
          chapterLabel: '強敵出現',
          title: '無雙戰神・呂布',
          subtitle: '方天畫戟・赤兔奔雷',
          sfxText: '轟！！',
          accentColor: '#9f1239',
          duration: 2.0,
          panels: [
            {
              spriteKey: 'lubu',
              speaker: '呂布',
              caption: '人中呂布，受死！',
              enterAt: 0,
              accentColor: '#9f1239',
              flipX: true,
            },
          ],
        },
        8,
      );

    case 'dongzhuo':
      return createInitialState(
        {
          kind: 'boss_cutin',
          chapterLabel: '最終決戰',
          title: '暴虐相國・董卓',
          subtitle: '洛陽王城・鐵幕重砲',
          sfxText: '轟！！',
          accentColor: '#7f1d1d',
          duration: 2.0,
          panels: [
            {
              spriteKey: 'dongzhuo',
              speaker: '董卓',
              caption: '洛陽由吾掌控！',
              enterAt: 0,
              accentColor: '#7f1d1d',
              flipX: true,
            },
          ],
        },
        9,
      );
  }
}

/**
 * Create a stage-clear manga end-page cutscene with score, secrets badge, and "待續…" stamp.
 */
export function createStageClearCutscene(
  stageId: StageId,
  faction: FactionId,
  score: number,
  secretsFound: number,
): CutsceneState {
  const safeScore = Math.max(0, Math.floor(score));
  const safeSecrets = Math.max(0, Math.min(3, Math.floor(secretsFound)));

  let title: string;
  let epilogue: string;
  let caption: string;
  let narrationLines: readonly string[];
  let comicImageKey: CutsceneImageKey | undefined;
  let speechBubbles: readonly ComicSpeechBubble[] | undefined;

  switch (stageId) {
    case 'route_wei':
      title = '滎陽突圍！魏軍立威！';
      epilogue = '曹操破伏兵回師會盟';
      caption = '合圍洛陽，時機將至！';
      narrationLines = [
        '曹操雖遭西涼伏兵阻截，仍硬破敵陣！',
        '魏軍威名大振，各路諸侯響應會盟！',
      ];
      comicImageKey = 'wei_clear';
      speechBubbles = [
        {
          x: 162,
          y: 8,
          w: 124,
          h: 36,
          tailX: 152,
          tailY: 54,
          lines: ['滎陽伏兵已破！'],
          enterAt: 0,
        },
        {
          x: 296,
          y: 8,
          w: 122,
          h: 38,
          tailX: 354,
          tailY: 86,
          lines: ['各路諸侯', '舉旗會盟討董！'],
          enterAt: 0.22,
        },
      ];
      break;
    case 'route_wu':
      title = '斬殺華雄！汜水關破！';
      epilogue = '孫堅威震諸侯，聯軍進軍虎牢';
      caption = '乘勝追擊，直指虎牢！';
      narrationLines = [
        '孫堅力斬華雄、奪得傳國玉璽！',
        '聯軍士氣大振，大軍直逼虎牢天橋！',
      ];
      comicImageKey = 'wu_clear';
      speechBubbles = [
        {
          x: 14,
          y: 6,
          w: 170,
          h: 36,
          tailX: 100,
          tailY: 76,
          lines: ['斬殺華雄！古井得玉璽！'],
          enterAt: 0,
        },
        {
          x: 234,
          y: 6,
          w: 180,
          h: 36,
          tailX: 318,
          tailY: 78,
          lines: ['全軍士氣大振，直逼虎牢！'],
          enterAt: 0.22,
        },
      ];
      break;
    case 'route_shu':
      title = '擊退呂布！虎牢大捷！';
      epilogue = '三英揚名天下，直逼洛陽城';
      caption = '洛陽決戰，就在眼前！';
      narrationLines = [
        '三英合力擊退呂布，虎牢天橋告破！',
        '通往洛陽城嘅最後防線已經打開！',
      ];
      comicImageKey = 'shu_clear';
      speechBubbles = [
        {
          x: 14,
          y: 6,
          w: 172,
          h: 36,
          tailX: 102,
          tailY: 78,
          lines: ['可惡…暫且撤退！'],
          enterAt: 0,
        },
        {
          x: 236,
          y: 6,
          w: 178,
          h: 36,
          tailX: 320,
          tailY: 78,
          lines: ['虎牢關破！洛陽就在前面！'],
          enterAt: 0.22,
        },
      ];
      break;
    case 'stage4_luoyang':
      title = '洛陽平定！大獲全勝！';
      epilogue = '董卓勢力瓦解';
      caption = '亂世新章，由此開啟！';
      narrationLines = [
        '烈焰洛陽重歸平靜，董卓勢力瓦解！',
        '群雄並起嘅新時代正要展開！',
      ];
      break;
  }

  return createInitialState({
    kind: 'stage_clear',
    chapterLabel: '戰報',
    title,
    subtitle: `${epilogue} · 分數 ${safeScore} · 密寶 ${safeSecrets}/3`,
    sfxText: '咚！！',
    stampText: '待續…',
    narrationLines,
    comicImageKey,
    speechBubbles,
    accentColor: FACTION_ACCENT_COLOR[faction],
    duration: 6.0,
    panels: [
      {
        spriteKey: FACTION_HERO_MECHA[faction],
        speaker: FACTION_HERO_NAME[faction],
        caption,
        enterAt: 0,
        accentColor: FACTION_ACCENT_COLOR[faction],
      },
    ],
  });
}

/**
 * Create a victory ending manga spread for either Normal Ending or True Ending.
 */
export function createVictoryCutscene(
  isTrueEnding: boolean,
  faction: FactionId,
  score: number,
): CutsceneState {
  const safeScore = Math.max(0, Math.floor(score));
  const heroSprite = FACTION_HERO_MECHA[faction];
  const heroName = FACTION_HERO_NAME[faction];
  const heroColor = FACTION_ACCENT_COLOR[faction];

  if (isTrueEnding) {
    return createInitialState(
      {
        kind: 'victory_true',
        chapterLabel: '真結局・完',
        title: '連環奇謀・天下大震！',
        subtitle: `總分 ${safeScore} · 三大密寶齊聚`,
        sfxText: '咚！！',
        stampText: '第一集・完',
        narrationLines: [
          '三大密寶齊聚，貂蟬連環奇謀徹底奏效！',
          '呂布反戈討董，機甲三國傳奇震動天下！',
        ],
        comicImageKey: 'victory_true',
        speechBubbles: [
          {
            x: 8,
            y: 6,
            w: 122,
            h: 38,
            tailX: 68,
            tailY: 80,
            lines: ['三大密寶齊聚，', '連環計成！'],
            enterAt: 0,
          },
          {
            x: 148,
            y: 6,
            w: 128,
            h: 38,
            tailX: 212,
            tailY: 80,
            lines: ['董賊受死！'],
            enterAt: 0.2,
          },
          {
            x: 294,
            y: 6,
            w: 124,
            h: 38,
            tailX: 356,
            tailY: 82,
            lines: ['亂世重光！', '傳奇大捷！'],
            enterAt: 0.42,
          },
        ],
        accentColor: '#d97706',
        duration: 6.0,
        panels: [
          {
            spriteKey: heroSprite,
            speaker: heroName,
            caption: '三寶齊聚！',
            enterAt: 0,
            accentColor: heroColor,
          },
          {
            spriteKey: 'diaochan',
            speaker: '貂蟬',
            caption: '連環計大成！',
            enterAt: 0.28,
            accentColor: '#d9468f',
          },
          {
            spriteKey: 'lubu',
            speaker: '呂布',
            caption: '董賊受死！',
            enterAt: 0.56,
            accentColor: '#9f1239',
            flipX: true,
          },
        ],
      },
      8,
    );
  }

  return createInitialState({
    kind: 'victory_normal',
    chapterLabel: '第一集・完',
    title: '洛陽平定・董卓伏誅！',
    subtitle: `總分 ${safeScore} · 亂世新章開啟`,
    sfxText: '完！！',
    stampText: '待續…',
    narrationLines: [
      '董卓伏誅洛陽平定，天下暫離暴政！',
      '然而群雄割據未止，亂世新章正待續寫…',
    ],
    accentColor: heroColor,
    duration: 5.5,
    panels: [
      {
        spriteKey: heroSprite,
        speaker: heroName,
        caption: '亂世初平！',
        enterAt: 0,
        accentColor: heroColor,
      },
      {
        spriteKey: 'dongzhuo',
        speaker: '董卓',
        caption: '不可能…！',
        enterAt: 0.3,
        accentColor: '#7f1d1d',
        flipX: true,
      },
    ],
  });
}

/**
 * Pure deterministic step function for cutscene playback.
 * Never mutates the input state.
 */
export function stepCutscene(
  state: CutsceneState,
  dt: number,
  skipRequested: boolean,
): CutsceneState {
  if (skipRequested) {
    return {
      ...state,
      finished: true,
      skipped: true,
      shakeIntensity: 0,
    };
  }

  if (state.finished) {
    return state;
  }

  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (safeDt === 0) {
    return state;
  }

  const nextElapsed = state.elapsed + safeDt;
  if (nextElapsed >= state.spec.duration) {
    return {
      ...state,
      elapsed: nextElapsed,
      finished: true,
      skipped: false,
      shakeIntensity: 0,
    };
  }

  const nextShake =
    nextElapsed >= SHAKE_DECAY_DURATION_SEC
      ? 0
      : state.shakeIntensity * Math.max(0, 1 - safeDt / Math.max(0.05, SHAKE_DECAY_DURATION_SEC - state.elapsed));

  return {
    ...state,
    elapsed: nextElapsed,
    finished: false,
    skipped: false,
    shakeIntensity: nextShake < 0.05 ? 0 : nextShake,
  };
}

/**
 * Check whether the boss cut-in cutscene should trigger for the current world state.
 */
export function shouldTriggerBossCutin(
  world: WorldState,
  alreadyShownForBossId: BossId | null,
): BossId | null {
  if (world.screen !== 'playing') {
    return null;
  }
  const boss = world.boss;
  if (!boss || !boss.alive) {
    return null;
  }
  if (boss.id === alreadyShownForBossId) {
    return null;
  }
  if (!shouldWakeEnemy(boss.x, world.cameraX)) {
    return null;
  }
  return boss.id;
}
