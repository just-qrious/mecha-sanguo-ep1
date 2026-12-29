import { describe, expect, it } from 'vitest';
import { mergeInputs, resolveTouchesToInput } from '../src/engine/input';
import type {
  RawButtonState,
  TouchPoint,
  TouchZoneRects,
} from '../src/engine/types';

const ZONES: TouchZoneRects = {
  left: { x: 0, y: 180, w: 60, h: 60 },
  right: { x: 60, y: 180, w: 60, h: 60 },
  jump: { x: 306, y: 180, w: 60, h: 60 },
  action: { x: 366, y: 180, w: 60, h: 60 },
};

const ALL_FALSE: RawButtonState = {
  left: false,
  right: false,
  jump: false,
  action: false,
};

describe('resolveTouchesToInput', () => {
  it('activates a single button when one touch falls inside its zone', () => {
    expect(resolveTouchesToInput([{ id: 1, x: 30, y: 210 }], ZONES)).toEqual({
      left: true,
      right: false,
      jump: false,
      action: false,
    });

    expect(resolveTouchesToInput([{ id: 1, x: 330, y: 200 }], ZONES)).toEqual({
      left: false,
      right: false,
      jump: true,
      action: false,
    });
  });

  it('supports multi-touch simultaneous activation (right + jump + action)', () => {
    const touches: TouchPoint[] = [
      { id: 1, x: 90, y: 210 },
      { id: 2, x: 320, y: 210 },
      { id: 3, x: 390, y: 210 },
    ];

    expect(resolveTouchesToInput(touches, ZONES)).toEqual({
      left: false,
      right: true,
      jump: true,
      action: true,
    });
  });

  it('handles thumb sliding across adjacent half-open zones without double-triggering on shared boundary', () => {
    // Just inside left zone
    expect(resolveTouchesToInput([{ id: 1, x: 59.99, y: 200 }], ZONES)).toEqual({
      left: true,
      right: false,
      jump: false,
      action: false,
    });

    // Exactly on shared boundary x = 60 -> belongs ONLY to right zone ([60, 120))
    expect(resolveTouchesToInput([{ id: 1, x: 60, y: 200 }], ZONES)).toEqual({
      left: false,
      right: true,
      jump: false,
      action: false,
    });

    // Exactly on outer right or bottom edge -> excluded by half-open interval
    expect(resolveTouchesToInput([{ id: 1, x: 120, y: 200 }], ZONES)).toEqual(ALL_FALSE);
    expect(resolveTouchesToInput([{ id: 1, x: 90, y: 240 }], ZONES)).toEqual(ALL_FALSE);
  });

  it('releases all buttons when touches array is empty (touchend / touchcancel)', () => {
    expect(resolveTouchesToInput([], ZONES)).toEqual(ALL_FALSE);
  });

  it('ignores non-finite touch coordinates (NaN, Infinity, -Infinity)', () => {
    const touches: TouchPoint[] = [
      { id: 1, x: Number.NaN, y: 200 },
      { id: 2, x: 30, y: Number.POSITIVE_INFINITY },
      { id: 3, x: Number.NEGATIVE_INFINITY, y: 200 },
    ];

    expect(resolveTouchesToInput(touches, ZONES)).toEqual(ALL_FALSE);
  });
});

describe('mergeInputs', () => {
  it('merges keyboard and touch inputs with logical OR', () => {
    const keyboard: RawButtonState = {
      left: false,
      right: true,
      jump: false,
      action: true,
    };
    const touch: RawButtonState = {
      left: false,
      right: false,
      jump: true,
      action: false,
    };

    expect(mergeInputs(keyboard, touch, ALL_FALSE)).toEqual({
      left: false,
      right: true,
      jumpHeld: true,
      jumpPressed: true,
      actionHeld: true,
      actionPressed: true,
    });
  });

  it('sets jumpPressed and actionPressed only on rising edge, not while held across frames', () => {
    const held: RawButtonState = {
      left: false,
      right: false,
      jump: true,
      action: true,
    };

    // Frame 1: rising edge
    const frame1 = mergeInputs(held, ALL_FALSE, ALL_FALSE);
    expect(frame1.jumpHeld).toBe(true);
    expect(frame1.jumpPressed).toBe(true);
    expect(frame1.actionHeld).toBe(true);
    expect(frame1.actionPressed).toBe(true);

    // Frame 2: continued hold
    const frame2 = mergeInputs(held, ALL_FALSE, held);
    expect(frame2.jumpHeld).toBe(true);
    expect(frame2.jumpPressed).toBe(false);
    expect(frame2.actionHeld).toBe(true);
    expect(frame2.actionPressed).toBe(false);

    // Frame 3: released
    const frame3 = mergeInputs(ALL_FALSE, ALL_FALSE, held);
    expect(frame3.jumpHeld).toBe(false);
    expect(frame3.jumpPressed).toBe(false);
    expect(frame3.actionHeld).toBe(false);
    expect(frame3.actionPressed).toBe(false);

    // Frame 4: pressed again -> fresh rising edge
    const frame4 = mergeInputs(held, ALL_FALSE, ALL_FALSE);
    expect(frame4.jumpPressed).toBe(true);
    expect(frame4.actionPressed).toBe(true);
  });

  it('does not double-fire jumpPressed or actionPressed during seamless keyboard-to-touch handoff', () => {
    const kbJumpAction: RawButtonState = {
      left: false,
      right: false,
      jump: true,
      action: true,
    };
    const touchJumpAction: RawButtonState = {
      left: false,
      right: false,
      jump: true,
      action: true,
    };

    // Frame 1: keyboard presses jump & action
    const f1 = mergeInputs(kbJumpAction, ALL_FALSE, ALL_FALSE);
    expect(f1.jumpPressed).toBe(true);
    expect(f1.actionPressed).toBe(true);

    // Frame 2: both keyboard and touch hold jump & action
    const prev1: RawButtonState = {
      left: f1.left,
      right: f1.right,
      jump: f1.jumpHeld,
      action: f1.actionHeld,
    };
    const f2 = mergeInputs(kbJumpAction, touchJumpAction, prev1);
    expect(f2.jumpHeld).toBe(true);
    expect(f2.jumpPressed).toBe(false);
    expect(f2.actionHeld).toBe(true);
    expect(f2.actionPressed).toBe(false);

    // Frame 3: keyboard releases while touch continues holding
    const prev2: RawButtonState = {
      left: f2.left,
      right: f2.right,
      jump: f2.jumpHeld,
      action: f2.actionHeld,
    };
    const f3 = mergeInputs(ALL_FALSE, touchJumpAction, prev2);
    expect(f3.jumpHeld).toBe(true);
    expect(f3.jumpPressed).toBe(false);
    expect(f3.actionHeld).toBe(true);
    expect(f3.actionPressed).toBe(false);
  });

  it('resolveTouchesToInput and mergeInputs support optional down button zone without breaking existing zones', () => {
    const zonesWithDown: TouchZoneRects = {
      ...ZONES,
      down: { x: 120, y: 180, w: 60, h: 60 },
    };

    // Touch inside optional down zone activates down without affecting other buttons
    const touchedDown = resolveTouchesToInput([{ id: 1, x: 150, y: 210 }], zonesWithDown);
    expect(touchedDown.down).toBe(true);
    expect(touchedDown.left).toBe(false);
    expect(touchedDown.right).toBe(false);
    expect(touchedDown.jump).toBe(false);
    expect(touchedDown.action).toBe(false);

    // Empty touches releases down to false
    const emptyWithDown = resolveTouchesToInput([], zonesWithDown);
    expect(emptyWithDown.down).toBe(false);

    // mergeInputs OR-merges keyboard.down || touch.down
    const kbDown: RawButtonState = { ...ALL_FALSE, down: true };
    const touchDown: RawButtonState = { ...ALL_FALSE, down: true };
    const noDown: RawButtonState = { ...ALL_FALSE, down: false };

    expect(mergeInputs(kbDown, noDown, ALL_FALSE).down).toBe(true);
    expect(mergeInputs(noDown, touchDown, ALL_FALSE).down).toBe(true);
    expect(mergeInputs(noDown, noDown, ALL_FALSE).down).toBe(false);

    // Existing zones without down remain backward-compatible
    expect(resolveTouchesToInput([{ id: 2, x: 30, y: 210 }], ZONES)).toEqual({
      left: true,
      right: false,
      jump: false,
      action: false,
    });
  });
});
