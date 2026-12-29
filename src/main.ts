/**
 * Browser Bootstrap, Multi-Touch/Keyboard Loop, Save Persistence & Retro Audio (M4).
 */

import './styles.css';
import { mergeInputs, resolveTouchesToInput } from './engine/input';
import { clampDt } from './engine/physics';
import { loadSaveData, persistSaveData } from './engine/storage';
import {
  FIXED_DT,
  type FactionId,
  type RawButtonState,
  type Rect,
  type TouchPoint,
  type TouchZoneRects,
} from './engine/types';
import { createInitialWorldState, startStage, stepWorld, togglePause } from './game/world';
import type { GameScreen, StageId, WorldEvent, WorldState } from './game/worldTypes';
import { renderWorld } from './render/renderer';

const MAX_ACCUM_DT = FIXED_DT * 6;

const EMPTY_RAW: RawButtonState = {
  left: false,
  right: false,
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

class RetroSfx {
  private ctx: AudioContext | null = null;

  unlock(): void {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) {
        return;
      }
      if (!this.ctx) {
        this.ctx = new AudioCtor();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio is strictly optional.
    }
  }

  private beep(freqStart: number, freqEnd: number, duration: number, type: OscillatorType, gainPeak = 0.08): void {
    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      gain.gain.setValueAtTime(gainPeak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Safely ignore audio failures.
    }
  }

  playEvents(events: readonly WorldEvent[], muted: boolean): void {
    if (muted || events.length === 0) {
      return;
    }
    for (let i = 0; i < events.length; i++) {
      switch (events[i]) {
        case 'jump':
          this.beep(260, 520, 0.09, 'square', 0.06);
          break;
        case 'attack':
          this.beep(480, 180, 0.07, 'sawtooth', 0.05);
          break;
        case 'stomp':
          this.beep(190, 420, 0.08, 'triangle', 0.08);
          break;
        case 'powerup':
          this.beep(440, 880, 0.2, 'square', 0.07);
          break;
        case 'secret_found':
          this.beep(587, 1174, 0.28, 'triangle', 0.09);
          break;
        case 'diaochan_meet':
          this.beep(523, 784, 0.3, 'sine', 0.08);
          break;
        case 'boss_hit':
          this.beep(180, 90, 0.1, 'square', 0.08);
          break;
        case 'boss_defeated':
        case 'bridge_cut':
          this.beep(220, 55, 0.35, 'sawtooth', 0.09);
          break;
        case 'hurt':
          this.beep(240, 80, 0.18, 'sawtooth', 0.08);
          break;
        case 'stage_clear':
          this.beep(523, 1046, 0.32, 'square', 0.08);
          break;
        case 'game_over':
          this.beep(260, 95, 0.4, 'triangle', 0.09);
          break;
      }
    }
  }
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

  const overlay = getRequiredElement<HTMLElement>('ui-overlay');
  const btnPause = getRequiredElement<HTMLButtonElement>('btn-pause');
  const btnMute = getRequiredElement<HTMLButtonElement>('btn-mute');
  const btnLeft = getRequiredElement<HTMLButtonElement>('btn-left');
  const btnRight = getRequiredElement<HTMLButtonElement>('btn-right');
  const btnB = getRequiredElement<HTMLButtonElement>('btn-b');
  const btnA = getRequiredElement<HTMLButtonElement>('btn-a');
  const mirrorLeft = document.querySelector<HTMLButtonElement>('.mirror-left');
  const mirrorRight = document.querySelector<HTMLButtonElement>('.mirror-right');
  const mirrorB = document.querySelector<HTMLButtonElement>('.mirror-b');
  const mirrorA = document.querySelector<HTMLButtonElement>('.mirror-a');

  const routeButtons: Readonly<Record<'wei' | 'wu' | 'shu' | 'stage4', HTMLButtonElement>> = {
    wei: getRequiredElement<HTMLButtonElement>('btn-route-wei'),
    wu: getRequiredElement<HTMLButtonElement>('btn-route-wu'),
    shu: getRequiredElement<HTMLButtonElement>('btn-route-shu'),
    stage4: getRequiredElement<HTMLButtonElement>('btn-route-stage4'),
  };

  const sfx = new RetroSfx();
  let world: WorldState = createInitialWorldState(loadSaveData());
  let selectedStage4Faction: FactionId = 'wei';

  // Input state
  const pressedKeys = new Set<string>();
  let activeTouches: TouchPoint[] = [];
  let pointerButtonState: RawButtonState = { ...EMPTY_RAW };
  let prevMergedRaw: RawButtonState = { ...EMPTY_RAW };
  let lastSyncedScreen: GameScreen | null = null;
  let lastSyncedSaveJson = '';

  const getTouchZones = (): TouchZoneRects => {
    const leftRect = mirrorLeft
      ? mergeRects(elementToRect(btnLeft), elementToRect(mirrorLeft))
      : elementToRect(btnLeft);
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
      right: rightRect,
      jump: jumpRect,
      action: actionRect,
    };
  };

  const readKeyboardRaw = (): RawButtonState => ({
    left: pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA'),
    right: pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD'),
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
    lastSyncedScreen = world.screen;
    lastSyncedSaveJson = saveJson;

    overlay.dataset.screen = world.screen;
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
  };

  const goToScreen = (screen: GameScreen): void => {
    world = { ...world, screen, bannerText: null, bannerTimer: 0 };
    syncUi();
  };

  const launchStage = (stageId: StageId, faction: FactionId): void => {
    sfx.unlock();
    world = startStage(world, stageId, faction);
    prevMergedRaw = { ...EMPTY_RAW };
    syncUi();
  };

  const toggleMute = (): void => {
    sfx.unlock();
    world = {
      ...world,
      saveData: {
        ...world.saveData,
        routesCleared: { ...world.saveData.routesCleared },
        secrets: { ...world.saveData.secrets },
        muted: !world.saveData.muted,
      },
    };
    persistSaveData(world.saveData);
    syncUi();
  };

  const handlePauseToggle = (): void => {
    sfx.unlock();
    world = togglePause(world);
    syncUi();
  };

  // Overlay UI button bindings
  getRequiredElement('btn-start-title').addEventListener('click', () => {
    sfx.unlock();
    goToScreen('route_select');
  });
  routeButtons.wei.addEventListener('click', () => launchStage('route_wei', 'wei'));
  routeButtons.wu.addEventListener('click', () => launchStage('route_wu', 'wu'));
  routeButtons.shu.addEventListener('click', () => launchStage('route_shu', 'shu'));
  routeButtons.stage4.addEventListener('click', () =>
    launchStage('stage4_luoyang', selectedStage4Faction),
  );

  document.querySelectorAll<HTMLButtonElement>('.faction-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const f = pill.dataset.faction as FactionId | undefined;
      if (!f) return;
      selectedStage4Faction = f;
      document.querySelectorAll<HTMLButtonElement>('.faction-pill').forEach((other) => {
        other.classList.toggle('is-selected', other === pill);
      });
    });
  });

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
    if (target && target.closest('.ui-overlay')) {
      return;
    }
    e.preventDefault();
    sfx.unlock();
    const list: TouchPoint[] = [];
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      list.push({ id: t.identifier, x: t.clientX, y: t.clientY });
    }
    activeTouches = list;
  };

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
      if (down) sfx.unlock();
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
  bindPointerControl(btnRight, 'right');
  bindPointerControl(btnB, 'jump');
  bindPointerControl(btnA, 'action');
  bindPointerControl(mirrorLeft, 'left');
  bindPointerControl(mirrorRight, 'right');
  bindPointerControl(mirrorB, 'jump');
  bindPointerControl(mirrorA, 'action');

  // Keyboard bindings
  window.addEventListener('keydown', (e) => {
    sfx.unlock();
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
          launchStage('stage4_luoyang', selectedStage4Faction);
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

  // Auto-pause when tab/app goes into background on iOS/desktop
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.screen === 'playing') {
      world = togglePause(world);
      syncUi();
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
        jump: zoneTouchRaw.jump || pointerButtonState.jump,
        action: zoneTouchRaw.action || pointerButtonState.action,
      };
      const mergedInput = mergeInputs(keyboardRaw, touchRaw, prevMergedRaw);
      prevMergedRaw = {
        left: mergedInput.left,
        right: mergedInput.right,
        jump: mergedInput.jumpHeld,
        action: mergedInput.actionHeld,
      };

      // Update tactile button visual feedback
      setPressedClass(btnLeft, touchRaw.left || keyboardRaw.left);
      setPressedClass(mirrorLeft, touchRaw.left || keyboardRaw.left);
      setPressedClass(btnRight, touchRaw.right || keyboardRaw.right);
      setPressedClass(mirrorRight, touchRaw.right || keyboardRaw.right);
      setPressedClass(btnB, touchRaw.jump || keyboardRaw.jump);
      setPressedClass(mirrorB, touchRaw.jump || keyboardRaw.jump);
      setPressedClass(btnA, touchRaw.action || keyboardRaw.action);
      setPressedClass(mirrorA, touchRaw.action || keyboardRaw.action);

      if (world.screen === 'playing') {
        const prevScreen = world.screen;
        world = stepWorld(world, mergedInput, FIXED_DT);
        if (world.events.length > 0) {
          sfx.playEvents(world.events, world.saveData.muted);
          if (shouldPersistForEvents(world.events) || world.screen !== prevScreen) {
            persistSaveData(world.saveData);
          }
        }
        syncUi();
      }

      frameTick += 1;
      accumulator -= FIXED_DT;
    }

    renderWorld(ctx, world, frameTick);
    window.requestAnimationFrame(loop);
  };

  renderWorld(ctx, world, frameTick);
  window.requestAnimationFrame(loop);
}

main();
