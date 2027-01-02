/**
 * Browser Bootstrap, Multi-Touch/Keyboard Loop, Save Persistence & Retro Audio (M4/M5).
 */

import './styles.css';
import { createChiptuneEngine } from './audio/chiptune';
import { mergeInputs, resolveTouchesToInput } from './engine/input';
import { clampDt } from './engine/physics';
import { createDefaultSaveData, loadSaveData, persistSaveData } from './engine/storage';
import {
  FIXED_DT,
  type FactionId,
  type RawButtonState,
  type Rect,
  type TouchPoint,
  type TouchZoneRects,
} from './engine/types';
import {
  createBossCutinCutscene,
  createStageClearCutscene,
  createStageIntroCutscene,
  createVictoryCutscene,
  shouldTriggerBossCutin,
  stepCutscene,
  type CutsceneState,
} from './game/cutscene';
import { createInitialWorldState, startStage, stepWorld, togglePause } from './game/world';
import type { BossId, GameScreen, StageId, WorldEvent, WorldState } from './game/worldTypes';
import { preloadCutsceneAtlas } from './render/cutsceneAtlas';
import { renderMangaCutscene } from './render/mangaCutscene';
import { configureHdCanvas, renderWorld } from './render/renderer';
import { preloadSpriteAtlas } from './render/spriteAtlas';

const MAX_ACCUM_DT = FIXED_DT * 6;

const EMPTY_RAW: RawButtonState = {
  left: false,
  right: false,
  down: false,
  jump: false,
  action: false,
};

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

function elementToRect(el: HTMLElement): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function mergeRects(a: Rect, b: Rect): Rect {
  if (a.w <= 0 || a.h <= 0) return b;
  if (b.w <= 0 || b.h <= 0) return a;
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x + a.w, b.x + b.w);
  const y2 = Math.max(a.y + a.h, b.y + b.h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function main(): void {
  const canvas = getRequiredElement<HTMLCanvasElement>('game-canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D rendering context');
  }
  configureHdCanvas(canvas, ctx);
  preloadSpriteAtlas(import.meta.env.BASE_URL);
  preloadCutsceneAtlas(import.meta.env.BASE_URL);

  const overlay = getRequiredElement<HTMLElement>('ui-overlay');
  const btnPause = getRequiredElement<HTMLButtonElement>('btn-pause');
  const btnMute = getRequiredElement<HTMLButtonElement>('btn-mute');
  const btnLeft = getRequiredElement<HTMLButtonElement>('btn-left');
  const btnDown = getRequiredElement<HTMLButtonElement>('btn-down');
  const btnRight = getRequiredElement<HTMLButtonElement>('btn-right');
  const btnB = getRequiredElement<HTMLButtonElement>('btn-b');
  const btnA = getRequiredElement<HTMLButtonElement>('btn-a');
  const mirrorLeft = document.querySelector<HTMLButtonElement>('.mirror-left');
  const mirrorDown = document.querySelector<HTMLButtonElement>('.mirror-down');
  const mirrorRight = document.querySelector<HTMLButtonElement>('.mirror-right');
  const mirrorB = document.querySelector<HTMLButtonElement>('.mirror-b');
  const mirrorA = document.querySelector<HTMLButtonElement>('.mirror-a');

  const routeButtons: Readonly<Record<'wei' | 'wu' | 'shu' | 'stage4', HTMLButtonElement>> = {
    wei: getRequiredElement<HTMLButtonElement>('btn-route-wei'),
    wu: getRequiredElement<HTMLButtonElement>('btn-route-wu'),
    shu: getRequiredElement<HTMLButtonElement>('btn-route-shu'),
    stage4: getRequiredElement<HTMLButtonElement>('btn-route-stage4'),
  };

  let world: WorldState = createInitialWorldState(loadSaveData());
  const audio = createChiptuneEngine({ muted: world.saveData.muted });
  const stage4HeroModal = getRequiredElement<HTMLElement>('stage4-hero-modal');
  let stage4PickerOpen = false;

  const setStage4PickerOpen = (open: boolean): void => {
    stage4PickerOpen = open;
    stage4HeroModal.classList.toggle('is-open', open);
  };

  // Input state
  const pressedKeys = new Set<string>();
  let activeTouches: TouchPoint[] = [];
  let pointerButtonState: RawButtonState = { ...EMPTY_RAW };
  let prevMergedRaw: RawButtonState = { ...EMPTY_RAW };
  let lastSyncedScreen: GameScreen | null = null;
  let lastSyncedSaveJson = '';
  let activeCutscene: CutsceneState | null = null;
  let shownBossCutinId: BossId | null = null;
  let cutsceneSkipQueued = false;

  const syncCutsceneOverlay = (): void => {
    overlay.classList.toggle('is-cutscene', activeCutscene !== null && world.screen !== 'paused');
  };

  const startCutscene = (cs: CutsceneState): void => {
    activeCutscene = cs;
    cutsceneSkipQueued = false;
    audio.playCutsceneDon();
    syncCutsceneOverlay();
  };

  const countSecretsFound = (state: WorldState): number => {
    const s = state.saveData.secrets;
    return Number(Boolean(s.sevenStarBlade)) + Number(Boolean(s.imperialSeal)) + Number(Boolean(s.chainLetter));
  };

  const getTouchZones = (): TouchZoneRects => {
    const leftRect = mirrorLeft
      ? mergeRects(elementToRect(btnLeft), elementToRect(mirrorLeft))
      : elementToRect(btnLeft);
    const downRect = mirrorDown
      ? mergeRects(elementToRect(btnDown), elementToRect(mirrorDown))
      : elementToRect(btnDown);
    const rightRect = mirrorRight
      ? mergeRects(elementToRect(btnRight), elementToRect(mirrorRight))
      : elementToRect(btnRight);
    const jumpRect = mirrorB
      ? mergeRects(elementToRect(btnB), elementToRect(mirrorB))
      : elementToRect(btnB);
    const actionRect = mirrorA
      ? mergeRects(elementToRect(btnA), elementToRect(mirrorA))
      : elementToRect(btnA);

    return {
      left: leftRect,
      down: downRect,
      right: rightRect,
      jump: jumpRect,
      action: actionRect,
    };
  };

  const readKeyboardRaw = (): RawButtonState => ({
    left: pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA'),
    right: pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD'),
    down: pressedKeys.has('ArrowDown') || pressedKeys.has('KeyS'),
    jump:
      pressedKeys.has('Space') ||
      pressedKeys.has('KeyZ') ||
      pressedKeys.has('ArrowUp') ||
      pressedKeys.has('KeyW'),
    action:
      pressedKeys.has('ShiftLeft') ||
      pressedKeys.has('ShiftRight') ||
      pressedKeys.has('KeyX') ||
      pressedKeys.has('KeyJ'),
  });

  const setPressedClass = (el: HTMLElement | null, active: boolean): void => {
    if (el) {
      el.classList.toggle('is-pressed', active);
    }
  };

  const syncUi = (): void => {
    const saveJson = JSON.stringify(world.saveData);
    if (lastSyncedScreen === world.screen && lastSyncedSaveJson === saveJson) {
      return;
    }
    const screenChanged = lastSyncedScreen !== world.screen;
    lastSyncedScreen = world.screen;
    lastSyncedSaveJson = saveJson;

    if (screenChanged) {
      if (world.screen === 'playing') {
        audio.startBgm();
      } else {
        audio.stopBgm();
      }
    }

    overlay.dataset.screen = world.screen;
    syncCutsceneOverlay();
    btnMute.textContent = world.saveData.muted ? '🔇 靜音' : '🔊 音效';
    btnMute.classList.toggle('is-active', world.saveData.muted);
    btnPause.classList.toggle('is-active', world.screen === 'paused');

    // Sync route badges & unlock state
    const badgeWei = document.querySelector<HTMLElement>('[data-badge="wei"]');
    const badgeWu = document.querySelector<HTMLElement>('[data-badge="wu"]');
    const badgeShu = document.querySelector<HTMLElement>('[data-badge="shu"]');
    const badgeStage4 = document.querySelector<HTMLElement>('[data-badge="stage4"]');

    routeButtons.wei.classList.toggle('is-cleared', world.saveData.routesCleared.wei);
    routeButtons.wu.classList.toggle('is-cleared', world.saveData.routesCleared.wu);
    routeButtons.shu.classList.toggle('is-cleared', world.saveData.routesCleared.shu);
    routeButtons.stage4.classList.toggle('is-cleared', world.saveData.stage4Cleared);
    routeButtons.stage4.classList.toggle('is-locked', !world.saveData.stage4Unlocked);

    if (badgeWei) badgeWei.textContent = world.saveData.routesCleared.wei ? 'CLEARED ★' : '[1] PLAY';
    if (badgeWu) badgeWu.textContent = world.saveData.routesCleared.wu ? 'CLEARED ★' : '[2] PLAY';
    if (badgeShu) badgeShu.textContent = world.saveData.routesCleared.shu ? 'CLEARED ★' : '[3] PLAY';
    if (badgeStage4) {
      badgeStage4.textContent = world.saveData.stage4Cleared
        ? 'CLEARED ★'
        : world.saveData.stage4Unlocked
          ? '[4] PLAY'
          : 'LOCKED';
    }

    // Sync secret hint stars in .secret-hints-bar
    const secretMap = world.saveData.secrets;
    (['sevenStarBlade', 'imperialSeal', 'chainLetter'] as const).forEach((key) => {
      const hintEl = document.querySelector<HTMLElement>(`[data-secret-hint="${key}"]`);
      if (!hintEl) return;
      const found = Boolean(secretMap[key]);
      hintEl.classList.toggle('is-found', found);
      const starEl = hintEl.querySelector<HTMLElement>('.hint-star');
      if (starEl) {
        starEl.textContent = found ? '★' : '☆';
      }
    });
  };

  const goToScreen = (screen: GameScreen): void => {
    setStage4PickerOpen(false);
    activeCutscene = null;
    cutsceneSkipQueued = false;
    shownBossCutinId = null;
    world = { ...world, screen, bannerText: null, bannerTimer: 0 };
    syncCutsceneOverlay();
    syncUi();
  };

  const launchStage = (stageId: StageId, faction: FactionId): void => {
    setStage4PickerOpen(false);
    audio.unlockOnGesture();
    activeCutscene = null;
    shownBossCutinId = null;
    cutsceneSkipQueued = false;
    world = startStage(world, stageId, faction);
    const kb = readKeyboardRaw();
    const zt = resolveTouchesToInput(activeTouches, getTouchZones());
    prevMergedRaw = {
      left: kb.left || zt.left || pointerButtonState.left,
      right: kb.right || zt.right || pointerButtonState.right,
      down: Boolean(kb.down || zt.down || pointerButtonState.down),
      jump: kb.jump || zt.jump || pointerButtonState.jump,
      action: kb.action || zt.action || pointerButtonState.action,
    };
    if (world.screen === 'playing') {
      startCutscene(createStageIntroCutscene(stageId, faction));
    } else {
      syncCutsceneOverlay();
    }
    syncUi();
  };

  const handleStage4Select = (): void => {
    audio.unlockOnGesture();
    if (world.saveData.stage4Unlocked) {
      setStage4PickerOpen(true);
    } else {
      launchStage('stage4_luoyang', 'wei');
    }
  };

  const toggleMute = (): void => {
    audio.unlockOnGesture();
    world = {
      ...world,
      saveData: {
        ...world.saveData,
        routesCleared: { ...world.saveData.routesCleared },
        secrets: { ...world.saveData.secrets },
        muted: !world.saveData.muted,
      },
    };
    audio.setMuted(world.saveData.muted);
    persistSaveData(world.saveData);
    syncUi();
  };

  const handlePauseToggle = (): void => {
    audio.unlockOnGesture();
    world = togglePause(world);
    syncCutsceneOverlay();
    syncUi();
  };

  // Overlay UI button bindings
  getRequiredElement('btn-start-title').addEventListener('click', () => {
    audio.unlockOnGesture();
    goToScreen('route_select');
  });
  routeButtons.wei.addEventListener('click', () => launchStage('route_wei', 'wei'));
  routeButtons.wu.addEventListener('click', () => launchStage('route_wu', 'wu'));
  routeButtons.shu.addEventListener('click', () => launchStage('route_shu', 'shu'));
  routeButtons.stage4.addEventListener('click', handleStage4Select);

  getRequiredElement('btn-reset-save').addEventListener('click', () => {
    audio.unlockOnGesture();
    world = {
      ...world,
      saveData: { ...createDefaultSaveData(), muted: world.saveData.muted },
    };
    persistSaveData(world.saveData);
    syncUi();
  });

  getRequiredElement('btn-pick-wei').addEventListener('click', () =>
    launchStage('stage4_luoyang', 'wei'),
  );
  getRequiredElement('btn-pick-wu').addEventListener('click', () =>
    launchStage('stage4_luoyang', 'wu'),
  );
  getRequiredElement('btn-pick-shu').addEventListener('click', () =>
    launchStage('stage4_luoyang', 'shu'),
  );
  getRequiredElement('btn-pick-cancel').addEventListener('click', () =>
    setStage4PickerOpen(false),
  );

  getRequiredElement('btn-resume').addEventListener('click', handlePauseToggle);
  getRequiredElement('btn-pause-routes').addEventListener('click', () => goToScreen('route_select'));
  getRequiredElement('btn-clear-routes').addEventListener('click', () => goToScreen('route_select'));
  getRequiredElement('btn-clear-retry').addEventListener('click', () =>
    launchStage(world.stageId, world.faction),
  );
  getRequiredElement('btn-gameover-retry').addEventListener('click', () =>
    launchStage(world.stageId, world.faction),
  );
  getRequiredElement('btn-gameover-routes').addEventListener('click', () =>
    goToScreen('route_select'),
  );
  getRequiredElement('btn-victory-routes').addEventListener('click', () =>
    goToScreen('route_select'),
  );
  getRequiredElement('btn-true-routes').addEventListener('click', () =>
    goToScreen('route_select'),
  );

  btnPause.addEventListener('click', handlePauseToggle);
  btnMute.addEventListener('click', toggleMute);

  // Unified multi-touch tracking using resolveTouchesToInput
  const handleTouchEvent = (e: TouchEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.utility-bar')) {
      return;
    }
    if (
      e.type === 'touchstart' &&
      activeCutscene !== null &&
      world.screen !== 'paused' &&
      target &&
      target.closest('#game-canvas')
    ) {
      e.preventDefault();
      audio.unlockOnGesture();
      cutsceneSkipQueued = true;
      return;
    }
    if (target && target.closest('.ui-overlay')) {
      return;
    }
    e.preventDefault();
    audio.unlockOnGesture();
    const list: TouchPoint[] = [];
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      list.push({ id: t.identifier, x: t.clientX, y: t.clientY });
    }
    activeTouches = list;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    if (activeCutscene !== null && world.screen !== 'paused') {
      audio.unlockOnGesture();
      cutsceneSkipQueued = true;
    }
  });

  const handheldEl = getRequiredElement('handheld');
  handheldEl.addEventListener('touchstart', handleTouchEvent, { passive: false });
  handheldEl.addEventListener('touchmove', handleTouchEvent, { passive: false });
  handheldEl.addEventListener('touchend', handleTouchEvent, { passive: false });
  handheldEl.addEventListener('touchcancel', handleTouchEvent, { passive: false });

  // Desktop mouse pointer support on retro buttons
  const bindPointerControl = (
    el: HTMLElement | null,
    key: keyof RawButtonState,
  ): void => {
    if (!el) return;
    const set = (down: boolean) => {
      if (down) audio.unlockOnGesture();
      pointerButtonState = { ...pointerButtonState, [key]: down };
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      set(true);
    });
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      set(false);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      set(false);
    });
    el.addEventListener('pointercancel', () => set(false));
  };

  bindPointerControl(btnLeft, 'left');
  bindPointerControl(btnDown, 'down');
  bindPointerControl(btnRight, 'right');
  bindPointerControl(btnB, 'jump');
  bindPointerControl(btnA, 'action');
  bindPointerControl(mirrorLeft, 'left');
  bindPointerControl(mirrorDown, 'down');
  bindPointerControl(mirrorRight, 'right');
  bindPointerControl(mirrorB, 'jump');
  bindPointerControl(mirrorA, 'action');

  // Global audio unlock on gesture events
  window.addEventListener('touchend', () => audio.unlockOnGesture(), { passive: true });
  window.addEventListener('click', () => audio.unlockOnGesture());

  // Keyboard bindings
  window.addEventListener('keydown', (e) => {
    audio.unlockOnGesture();
    if (
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (e.code === 'Escape' && stage4PickerOpen) {
        setStage4PickerOpen(false);
        return;
      }
      if (activeCutscene !== null && world.screen !== 'paused') {
        if (e.code === 'KeyP' || e.code === 'Escape') {
          if (world.screen === 'playing') {
            handlePauseToggle();
          } else {
            cutsceneSkipQueued = true;
          }
          return;
        }
        cutsceneSkipQueued = true;
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        handlePauseToggle();
        return;
      }
      if (e.code === 'Enter') {
        if (world.screen === 'title') {
          goToScreen('route_select');
          return;
        }
        if (world.screen === 'paused') {
          handlePauseToggle();
          return;
        }
        if (
          world.screen === 'stage_clear' ||
          world.screen === 'victory_normal' ||
          world.screen === 'victory_true'
        ) {
          goToScreen('route_select');
          return;
        }
        if (world.screen === 'game_over') {
          launchStage(world.stageId, world.faction);
          return;
        }
      }
      if (world.screen === 'route_select') {
        if (e.code === 'Digit1') {
          launchStage('route_wei', 'wei');
          return;
        }
        if (e.code === 'Digit2') {
          launchStage('route_wu', 'wu');
          return;
        }
        if (e.code === 'Digit3') {
          launchStage('route_shu', 'shu');
          return;
        }
        if (e.code === 'Digit4') {
          handleStage4Select();
          return;
        }
      }
    }

    pressedKeys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    pressedKeys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    pressedKeys.clear();
    activeTouches = [];
    pointerButtonState = { ...EMPTY_RAW };
  });

  // Auto-pause & audio lifecycle when tab/app goes into background on iOS/desktop
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pressedKeys.clear();
      activeTouches = [];
      pointerButtonState = { ...EMPTY_RAW };
      audio.suspendOnHide();
      if (world.screen === 'playing') {
        world = togglePause(world);
        syncCutsceneOverlay();
        syncUi();
      }
    } else {
      audio.resumeOnReturn();
    }
  });

  // Initial UI & Frame render
  syncUi();
  let frameTick = 0;
  let accumulator = 0;
  let lastTimestamp = performance.now();

  const shouldPersistForEvents = (events: readonly WorldEvent[]): boolean =>
    events.includes('secret_found') ||
    events.includes('stage_clear') ||
    events.includes('game_over');

  const loop = (timestamp: number): void => {
    const rawDt = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;
    const clamped = clampDt(rawDt);

    accumulator = Math.min(accumulator + clamped, MAX_ACCUM_DT);

    while (accumulator >= FIXED_DT) {
      const keyboardRaw = readKeyboardRaw();
      const zoneTouchRaw = resolveTouchesToInput(activeTouches, getTouchZones());
      const touchRaw: RawButtonState = {
        left: zoneTouchRaw.left || pointerButtonState.left,
        right: zoneTouchRaw.right || pointerButtonState.right,
        down: Boolean(zoneTouchRaw.down || pointerButtonState.down),
        jump: zoneTouchRaw.jump || pointerButtonState.jump,
        action: zoneTouchRaw.action || pointerButtonState.action,
      };
      const mergedInput = mergeInputs(keyboardRaw, touchRaw, prevMergedRaw);
      prevMergedRaw = {
        left: mergedInput.left,
        right: mergedInput.right,
        down: Boolean(mergedInput.down),
        jump: mergedInput.jumpHeld,
        action: mergedInput.actionHeld,
      };

      // Update tactile button visual feedback
      setPressedClass(btnLeft, touchRaw.left || keyboardRaw.left);
      setPressedClass(mirrorLeft, touchRaw.left || keyboardRaw.left);
      setPressedClass(btnDown, Boolean(touchRaw.down || keyboardRaw.down));
      setPressedClass(mirrorDown, Boolean(touchRaw.down || keyboardRaw.down));
      setPressedClass(btnRight, touchRaw.right || keyboardRaw.right);
      setPressedClass(mirrorRight, touchRaw.right || keyboardRaw.right);
      setPressedClass(btnB, touchRaw.jump || keyboardRaw.jump);
      setPressedClass(mirrorB, touchRaw.jump || keyboardRaw.jump);
      setPressedClass(btnA, touchRaw.action || keyboardRaw.action);
      setPressedClass(mirrorA, touchRaw.action || keyboardRaw.action);

      if (activeCutscene !== null && world.screen !== 'paused') {
        const skipNow = cutsceneSkipQueued || mergedInput.jumpPressed || mergedInput.actionPressed;
        cutsceneSkipQueued = false;
        activeCutscene = stepCutscene(activeCutscene, FIXED_DT, skipNow);
        if (activeCutscene.finished) {
          activeCutscene = null;
          syncCutsceneOverlay();
        }
      } else if (world.screen === 'playing') {
        const prevScreen = world.screen;
        world = stepWorld(world, mergedInput, FIXED_DT);
        if (world.events.length > 0) {
          for (const ev of world.events) {
            audio.playEvent(ev);
          }
          if (shouldPersistForEvents(world.events) || world.screen !== prevScreen) {
            persistSaveData(world.saveData);
          }
        }
        const bossId = shouldTriggerBossCutin(world, shownBossCutinId);
        if (bossId !== null) {
          shownBossCutinId = bossId;
          startCutscene(createBossCutinCutscene(bossId));
        } else if (prevScreen === 'playing' && world.screen === 'stage_clear') {
          startCutscene(
            createStageClearCutscene(
              world.stageId,
              world.faction,
              world.hero.score,
              countSecretsFound(world),
            ),
          );
        } else if (
          prevScreen === 'playing' &&
          (world.screen === 'victory_normal' || world.screen === 'victory_true')
        ) {
          startCutscene(
            createVictoryCutscene(
              world.screen === 'victory_true',
              world.faction,
              world.hero.score,
            ),
          );
        }
        syncUi();
      }

      frameTick += 1;
      accumulator -= FIXED_DT;
    }

    renderWorld(ctx, world, frameTick);
    if (activeCutscene !== null && world.screen !== 'paused') {
      renderMangaCutscene(ctx, activeCutscene, frameTick);
    }
    window.requestAnimationFrame(loop);
  };

  renderWorld(ctx, world, frameTick);
  window.requestAnimationFrame(loop);
}

main();
