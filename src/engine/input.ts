/**
 * Pure multi-touch zone mapping and keyboard/touch input merging (M1 Contract).
 */

import type {
  InputState,
  RawButtonState,
  Rect,
  TouchInputState,
  TouchPoint,
  TouchZoneRects,
} from './types';

function pointInRect(point: TouchPoint, rect: Rect): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    rect.w > 0 &&
    rect.h > 0 &&
    point.x >= rect.x &&
    point.x < rect.x + rect.w &&
    point.y >= rect.y &&
    point.y < rect.y + rect.h
  );
}

/** Resolve active touch points against half-open control zone rects using logical OR. */
export function resolveTouchesToInput(
  touches: readonly TouchPoint[],
  zones: TouchZoneRects,
): TouchInputState {
  let left = false;
  let right = false;
  let down = false;
  let jump = false;
  let action = false;

  for (let i = 0; i < touches.length; i++) {
    const point = touches[i];
    if (pointInRect(point, zones.left)) left = true;
    if (pointInRect(point, zones.right)) right = true;
    if (zones.down && pointInRect(point, zones.down)) down = true;
    if (pointInRect(point, zones.jump)) jump = true;
    if (pointInRect(point, zones.action)) action = true;
  }

  if (zones.down !== undefined) {
    return { left, right, down, jump, action };
  }
  return { left, right, jump, action };
}

/** Merge keyboard and touch button states with OR and rising-edge detection for jump/action. */
export function mergeInputs(
  keyboard: RawButtonState,
  touch: RawButtonState,
  prevMerged: RawButtonState,
): InputState {
  const left = keyboard.left || touch.left;
  const right = keyboard.right || touch.right;
  const jumpHeld = keyboard.jump || touch.jump;
  const actionHeld = keyboard.action || touch.action;

  const base: InputState = {
    left,
    right,
    jumpHeld,
    jumpPressed: jumpHeld && !prevMerged.jump,
    actionHeld,
    actionPressed: actionHeld && !prevMerged.action,
  };

  if (keyboard.down !== undefined || touch.down !== undefined) {
    return {
      ...base,
      down: Boolean(keyboard.down || touch.down),
    };
  }
  return base;
}
