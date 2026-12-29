import { describe, expect, it } from 'vitest';
import {
  aabbOverlap,
  clampDt,
  stepPhysicsBody,
} from '../src/engine/physics';
import {
  FIXED_DT,
  MAX_DT_CLAMP,
  PHYSICS,
  TILE_SIZE,
  TileType,
  type AABB,
  type MovingPlatform,
  type PhysicsBody,
  type PhysicsInput,
  type TileGridReader,
} from '../src/engine/types';

function createGrid(
  cols: number,
  rows: number,
  tiles: Record<string, TileType> = {},
): TileGridReader {
  return {
    cols,
    rows,
    getTile(col: number, row: number): TileType {
      if (col < 0 || row < 0 || col >= cols || row >= rows) {
        return TileType.Empty;
      }
      return tiles[`${col},${row}`] ?? TileType.Empty;
    },
  };
}

function createFloorGrid(
  cols = 20,
  rows = 15,
  floorRow = 10,
  extraTiles: Record<string, TileType> = {},
): TileGridReader {
  const tiles: Record<string, TileType> = { ...extraTiles };
  for (let c = 0; c < cols; c++) {
    tiles[`${c},${floorRow}`] = tiles[`${c},${floorRow}`] ?? TileType.Solid;
  }
  return createGrid(cols, rows, tiles);
}

function createBody(overrides: Partial<PhysicsBody> = {}): PhysicsBody {
  return {
    x: 32,
    y: 10 * TILE_SIZE - 16,
    w: 12,
    h: 16,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    coyoteTimer: PHYSICS.COYOTE_TIME,
    jumpBufferTimer: 0,
    jumpCutApplied: false,
    standingPlatformId: null,
    ...overrides,
  };
}

function createInput(overrides: Partial<PhysicsInput> = {}): PhysicsInput {
  return {
    left: false,
    right: false,
    jumpHeld: false,
    jumpPressed: false,
    actionHeld: false,
    ...overrides,
  };
}

describe('clampDt', () => {
  it('returns finite positive values up to MAX_DT_CLAMP unchanged', () => {
    expect(clampDt(FIXED_DT)).toBeCloseTo(FIXED_DT, 6);
    expect(clampDt(0.05)).toBe(0.05);
    expect(clampDt(MAX_DT_CLAMP)).toBe(MAX_DT_CLAMP);
  });

  it('clamps values greater than MAX_DT_CLAMP to MAX_DT_CLAMP (0.1)', () => {
    expect(clampDt(0.1001)).toBe(MAX_DT_CLAMP);
    expect(clampDt(0.5)).toBe(MAX_DT_CLAMP);
    expect(clampDt(5)).toBe(MAX_DT_CLAMP);
  });

  it('returns 0 for zero and negative values', () => {
    expect(clampDt(0)).toBe(0);
    expect(clampDt(-0.016)).toBe(0);
    expect(clampDt(-100)).toBe(0);
  });

  it('returns 0 for non-finite values (NaN, Infinity, -Infinity)', () => {
    expect(clampDt(Number.NaN)).toBe(0);
    expect(clampDt(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampDt(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe('aabbOverlap', () => {
  it('returns true for overlapping and nested rectangles', () => {
    const a: AABB = { x: 10, y: 10, w: 20, h: 20 };
    const b: AABB = { x: 20, y: 15, w: 20, h: 20 };
    const inner: AABB = { x: 12, y: 12, w: 5, h: 5 };

    expect(aabbOverlap(a, b)).toBe(true);
    expect(aabbOverlap(b, a)).toBe(true);
    expect(aabbOverlap(a, inner)).toBe(true);
  });

  it('returns false for separated rectangles', () => {
    const a: AABB = { x: 0, y: 0, w: 10, h: 10 };
    const b: AABB = { x: 20, y: 20, w: 10, h: 10 };

    expect(aabbOverlap(a, b)).toBe(false);
  });

  it('returns false for strictly touching edges and corners', () => {
    const base: AABB = { x: 10, y: 10, w: 16, h: 16 };
    const touchRight: AABB = { x: 26, y: 10, w: 16, h: 16 };
    const touchLeft: AABB = { x: -6, y: 10, w: 16, h: 16 };
    const touchBottom: AABB = { x: 10, y: 26, w: 16, h: 16 };
    const touchTop: AABB = { x: 10, y: -6, w: 16, h: 16 };
    const touchCorner: AABB = { x: 26, y: 26, w: 16, h: 16 };

    expect(aabbOverlap(base, touchRight)).toBe(false);
    expect(aabbOverlap(base, touchLeft)).toBe(false);
    expect(aabbOverlap(base, touchBottom)).toBe(false);
    expect(aabbOverlap(base, touchTop)).toBe(false);
    expect(aabbOverlap(base, touchCorner)).toBe(false);
  });

  it('returns false when either rectangle has zero or negative width or height', () => {
    const valid: AABB = { x: 0, y: 0, w: 20, h: 20 };

    expect(aabbOverlap(valid, { x: 5, y: 5, w: 0, h: 10 })).toBe(false);
    expect(aabbOverlap(valid, { x: 5, y: 5, w: 10, h: 0 })).toBe(false);
    expect(aabbOverlap(valid, { x: 5, y: 5, w: -4, h: 10 })).toBe(false);
    expect(aabbOverlap(valid, { x: 5, y: 5, w: 10, h: -4 })).toBe(false);
    expect(aabbOverlap({ x: 5, y: 5, w: 0, h: 10 }, valid)).toBe(false);
  });
});

describe('stepPhysicsBody — purity and dt guard', () => {
  it('does not mutate input body, input state, or platforms', () => {
    const grid = createFloorGrid();
    const body = Object.freeze(createBody({ x: 40, y: 10 * TILE_SIZE - 16 }));
    const input = Object.freeze(createInput({ right: true, jumpPressed: true, jumpHeld: true }));
    const platform: MovingPlatform = Object.freeze({
      id: 'p1',
      x: 100,
      y: 120,
      w: 48,
      h: 8,
      dx: 2,
      dy: 0,
    });
    const platforms = Object.freeze([platform]);

    const result = stepPhysicsBody(body, input, grid, platforms, FIXED_DT);

    expect(result.body).not.toBe(body);
    expect(body.x).toBe(40);
    expect(body.vx).toBe(0);
    expect(body.vy).toBe(0);
    expect(platform.x).toBe(100);
  });

  it('returns unchanged body and neutral flags when dt <= 0 or non-finite', () => {
    const grid = createFloorGrid();
    const body = createBody({ x: 48, y: 60, vx: 50, vy: -100, grounded: false });
    const input = createInput({ right: true, jumpPressed: true, jumpHeld: true });

    for (const badDt of [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = stepPhysicsBody(body, input, grid, [], badDt);
      expect(res.body.x).toBe(body.x);
      expect(res.body.y).toBe(body.y);
      expect(res.body.vx).toBe(body.vx);
      expect(res.body.vy).toBe(body.vy);
      expect(res.jumped).toBe(false);
      expect(res.landed).toBe(false);
      expect(res.hitWallLeft).toBe(false);
      expect(res.hitWallRight).toBe(false);
      expect(res.hitCeilingTile).toBeNull();
    }
  });
});

describe('stepPhysicsBody — horizontal movement', () => {
  it('accelerates on ground up to WALK_SPEED (110) and updates facing', () => {
    const grid = createFloorGrid(40, 15, 10);
    let body = createBody({ x: 32, y: 10 * TILE_SIZE - 16, grounded: true });

    for (let i = 0; i < 30; i++) {
      body = stepPhysicsBody(body, createInput({ right: true }), grid, [], FIXED_DT).body;
    }
    expect(body.vx).toBeCloseTo(PHYSICS.WALK_SPEED, 3);
    expect(body.facing).toBe(1);

    for (let i = 0; i < 40; i++) {
      body = stepPhysicsBody(body, createInput({ left: true }), grid, [], FIXED_DT).body;
    }
    expect(body.vx).toBeCloseTo(-PHYSICS.WALK_SPEED, 3);
    expect(body.facing).toBe(-1);
  });

  it('reaches SPRINT_SPEED (165) when actionHeld is true and caps at WALK_SPEED (110) otherwise', () => {
    const grid = createFloorGrid(50, 15, 10);
    let walkBody = createBody({ x: 32, y: 10 * TILE_SIZE - 16, grounded: true });
    let sprintBody = createBody({ x: 32, y: 10 * TILE_SIZE - 16, grounded: true });

    for (let i = 0; i < 30; i++) {
      walkBody = stepPhysicsBody(
        walkBody,
        createInput({ right: true, actionHeld: false }),
        grid,
        [],
        FIXED_DT,
      ).body;
      sprintBody = stepPhysicsBody(
        sprintBody,
        createInput({ right: true, actionHeld: true }),
        grid,
        [],
        FIXED_DT,
      ).body;
    }

    expect(walkBody.vx).toBeCloseTo(PHYSICS.WALK_SPEED, 3);
    expect(sprintBody.vx).toBeCloseTo(PHYSICS.SPRINT_SPEED, 3);
  });

  it('decelerates to 0 on ground when no horizontal input is held', () => {
    const grid = createFloorGrid(30, 15, 10);
    let body = createBody({ x: 32, y: 10 * TILE_SIZE - 16, vx: PHYSICS.WALK_SPEED, grounded: true });

    for (let i = 0; i < 20; i++) {
      body = stepPhysicsBody(body, createInput(), grid, [], FIXED_DT).body;
    }

    expect(body.vx).toBe(0);
  });

  it('treats simultaneous left and right input as zero horizontal acceleration', () => {
    const grid = createFloorGrid(30, 15, 10);
    const startBody = createBody({ x: 64, y: 10 * TILE_SIZE - 16, vx: 0, grounded: true });
    const res = stepPhysicsBody(
      startBody,
      createInput({ left: true, right: true }),
      grid,
      [],
      FIXED_DT,
    );

    expect(res.body.vx).toBe(0);
    expect(res.body.x).toBe(64);
  });

  it('preserves airborne horizontal momentum when no horizontal input is held', () => {
    const grid = createGrid(30, 20);
    const body = createBody({
      x: 40,
      y: 40,
      vx: 95,
      vy: 0,
      grounded: false,
      coyoteTimer: 0,
    });

    const res = stepPhysicsBody(body, createInput(), grid, [], FIXED_DT);

    expect(res.body.vx).toBeCloseTo(95, 5);
    expect(res.body.x).toBeCloseTo(40 + 95 * FIXED_DT, 4);
  });
});

describe('stepPhysicsBody — X-then-Y collision and tile solidity', () => {
  const solidTiles: readonly TileType[] = [
    TileType.Solid,
    TileType.CrackedBrick,
    TileType.SupplyBlock,
    TileType.UsedBlock,
  ];

  for (const tileType of solidTiles) {
    it(`blocks horizontal movement against solid tile type ${TileType[tileType]} and sets wall flags`, () => {
      // Wall at col 5, row 9 (x = 80..96, y = 144..160)
      const grid = createFloorGrid(20, 15, 10, { '5,9': tileType });

      const movingRight = createBody({
        x: 5 * TILE_SIZE - 13,
        y: 10 * TILE_SIZE - 16,
        vx: PHYSICS.WALK_SPEED,
        grounded: true,
      });
      const rightRes = stepPhysicsBody(
        movingRight,
        createInput({ right: true }),
        grid,
        [],
        FIXED_DT,
      );
      expect(rightRes.hitWallRight).toBe(true);
      expect(rightRes.hitWallLeft).toBe(false);
      expect(rightRes.body.vx).toBe(0);
      expect(rightRes.body.x + rightRes.body.w).toBeCloseTo(5 * TILE_SIZE, 4);

      const movingLeft = createBody({
        x: 6 * TILE_SIZE + 1,
        y: 10 * TILE_SIZE - 16,
        vx: -PHYSICS.WALK_SPEED,
        grounded: true,
      });
      const leftRes = stepPhysicsBody(
        movingLeft,
        createInput({ left: true }),
        grid,
        [],
        FIXED_DT,
      );
      expect(leftRes.hitWallLeft).toBe(true);
      expect(leftRes.hitWallRight).toBe(false);
      expect(leftRes.body.vx).toBe(0);
      expect(leftRes.body.x).toBeCloseTo(6 * TILE_SIZE, 4);
    });
  }

  const nonSolidTiles: readonly TileType[] = [
    TileType.Empty,
    TileType.Lava,
    TileType.DryWellPortal,
    TileType.Flagpole,
    TileType.BridgeSwitch,
  ];

  for (const tileType of nonSolidTiles) {
    it(`passes through non-solid tile type ${TileType[tileType]} without collision`, () => {
      const grid = createFloorGrid(20, 15, 10, { '5,9': tileType });
      const body = createBody({
        x: 5 * TILE_SIZE - 10,
        y: 10 * TILE_SIZE - 16,
        vx: PHYSICS.WALK_SPEED,
        grounded: true,
      });

      const res = stepPhysicsBody(body, createInput({ right: true }), grid, [], FIXED_DT);

      expect(res.hitWallRight).toBe(false);
      expect(res.hitWallLeft).toBe(false);
      expect(res.body.x).toBeGreaterThan(body.x);
      expect(res.body.vx).toBeGreaterThan(0);
    });
  }
});

describe('stepPhysicsBody — gravity, jump cut, coyote time, and jump buffer', () => {
  it('caps downward velocity at MAX_FALL_SPEED (360)', () => {
    const grid = createGrid(20, 40);
    let body = createBody({
      x: 32,
      y: 0,
      vx: 0,
      vy: 0,
      grounded: false,
      coyoteTimer: 0,
    });

    for (let i = 0; i < 60; i++) {
      body = stepPhysicsBody(body, createInput(), grid, [], FIXED_DT).body;
    }

    expect(body.vy).toBeCloseTo(PHYSICS.MAX_FALL_SPEED, 4);
  });

  it('applies variable jump cut (vy *= 0.5) as a single-shot when jumpHeld is released while ascending', () => {
    const grid = createGrid(20, 20);
    const ascending = createBody({
      x: 32,
      y: 120,
      vx: 0,
      vy: -240,
      grounded: false,
      coyoteTimer: 0,
      jumpCutApplied: false,
    });

    // Release jump while ascending -> single-shot cut
    const cutStep = stepPhysicsBody(
      ascending,
      createInput({ jumpHeld: false }),
      grid,
      [],
      FIXED_DT,
    );
    expect(cutStep.body.jumpCutApplied).toBe(true);
    // Allow either gravity-before-cut or cut-before-gravity ordering
    expect(cutStep.body.vy).toBeGreaterThan(-140);
    expect(cutStep.body.vy).toBeLessThan(-90);

    // Next frame still ascending with jumpHeld=false -> must NOT halve again
    const prevVy = cutStep.body.vy;
    const nextStep = stepPhysicsBody(
      cutStep.body,
      createInput({ jumpHeld: false }),
      grid,
      [],
      FIXED_DT,
    );
    expect(nextStep.body.jumpCutApplied).toBe(true);
    expect(nextStep.body.vy).toBeCloseTo(prevVy + PHYSICS.GRAVITY * FIXED_DT, 3);
  });

  it('allows jumping within COYOTE_TIME (0.10s) after walking off a ledge, and denies after > 0.10s', () => {
    // Floor only on cols 0..3 at row 10; col 4+ is open drop
    const tiles: Record<string, TileType> = {};
    for (let c = 0; c <= 3; c++) {
      tiles[`${c},10`] = TileType.Solid;
    }
    const grid = createGrid(20, 20, tiles);

    // Start just past the ledge (col 4 = x: 64) as if just walked off with fresh coyoteTimer
    const justOffLedge = createBody({
      x: 4 * TILE_SIZE + 2,
      y: 10 * TILE_SIZE - 16,
      vx: PHYSICS.WALK_SPEED,
      vy: 0,
      grounded: false,
      coyoteTimer: PHYSICS.COYOTE_TIME,
    });

    // Advance 0.05s (< 0.10s) without jumping, then press jump
    let withinBody = justOffLedge;
    for (let i = 0; i < 3; i++) {
      withinBody = stepPhysicsBody(withinBody, createInput(), grid, [], FIXED_DT).body;
    }
    const withinRes = stepPhysicsBody(
      withinBody,
      createInput({ jumpPressed: true, jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(withinRes.jumped).toBe(true);
    expect(withinRes.body.vy).toBeLessThan(-250);

    // Advance 0.12s (> 0.10s) without jumping, then press jump -> must fail
    let expiredBody = justOffLedge;
    for (let i = 0; i < 8; i++) {
      expiredBody = stepPhysicsBody(expiredBody, createInput(), grid, [], FIXED_DT).body;
    }
    const expiredRes = stepPhysicsBody(
      expiredBody,
      createInput({ jumpPressed: true, jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(expiredRes.jumped).toBe(false);
  });

  it('triggers buffered jump immediately upon landing within JUMP_BUFFER_TIME (0.12s)', () => {
    const grid = createFloorGrid(20, 15, 10);
    // Floor top is y = 160. Body height = 16 -> landing y = 144.
    // Start 10px above floor falling fast so it lands in ~3 frames (~0.05s < 0.12s).
    let body = createBody({
      x: 48,
      y: 10 * TILE_SIZE - 16 - 10,
      vx: 0,
      vy: 200,
      grounded: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
    });

    // Frame 1: press jump while still airborne
    let res = stepPhysicsBody(
      body,
      createInput({ jumpPressed: true, jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(res.jumped).toBe(false);
    expect(res.landed).toBe(false);
    body = res.body;

    // Step until landing frame (holding jumpHeld, jumpPressed=false)
    let landedAndJumped = false;
    for (let i = 0; i < 6; i++) {
      res = stepPhysicsBody(
        body,
        createInput({ jumpHeld: true, jumpPressed: false }),
        grid,
        [],
        FIXED_DT,
      );
      body = res.body;
      if (res.landed && res.jumped) {
        landedAndJumped = true;
        break;
      }
    }

    expect(landedAndJumped).toBe(true);
    expect(body.vy).toBeLessThan(-250);
  });
});

describe('stepPhysicsBody — moving platforms', () => {
  it('carries a standing body by platform (dx, dy)', () => {
    const grid = createGrid(30, 20);
    // Per Spec Contract: MovingPlatform (x, y) is post-move; previous top was (y - dy).
    const prevPlatformY = 120;
    const dx = 3;
    const dy = -2;
    const platform: MovingPlatform = {
      id: 'lift-1',
      x: 80 + dx,
      y: prevPlatformY + dy,
      w: 48,
      h: 8,
      dx,
      dy,
    };
    const body = createBody({
      x: 90,
      y: prevPlatformY - 16,
      vx: 0,
      vy: 0,
      grounded: true,
      standingPlatformId: platform.id,
    });

    const res = stepPhysicsBody(body, createInput(), grid, [platform], FIXED_DT);

    expect(res.body.x).toBeCloseTo(90 + dx, 4);
    expect(res.body.y).toBeCloseTo(platform.y - 16, 4);
    expect(res.body.grounded).toBe(true);
    expect(res.body.standingPlatformId).toBe(platform.id);
  });

  it('lands on top of a moving platform from above (one-way top-solid)', () => {
    const grid = createGrid(30, 20);
    const platform: MovingPlatform = {
      id: 'plat-top',
      x: 64,
      y: 120,
      w: 48,
      h: 8,
      dx: 0,
      dy: 0,
    };
    // Body bottom is 2px above platform top and falling
    const body = createBody({
      x: 76,
      y: platform.y - 16 - 2,
      vx: 0,
      vy: 200,
      grounded: false,
      coyoteTimer: 0,
      standingPlatformId: null,
    });

    const res = stepPhysicsBody(body, createInput(), grid, [platform], FIXED_DT);

    expect(res.landed).toBe(true);
    expect(res.body.grounded).toBe(true);
    expect(res.body.standingPlatformId).toBe(platform.id);
    expect(res.body.y + res.body.h).toBeCloseTo(platform.y, 4);
  });

  it('passes upward through a moving platform from below without blocking', () => {
    const grid = createGrid(30, 20);
    const platform: MovingPlatform = {
      id: 'plat-pass',
      x: 64,
      y: 120,
      w: 48,
      h: 8,
      dx: 0,
      dy: 0,
    };
    // Body starts below platform and ascends through it
    const body = createBody({
      x: 76,
      y: platform.y + platform.h + 1,
      vx: 0,
      vy: -300,
      grounded: false,
      coyoteTimer: 0,
      standingPlatformId: null,
    });

    const res = stepPhysicsBody(body, createInput({ jumpHeld: true }), grid, [platform], FIXED_DT);

    expect(res.hitCeilingTile).toBeNull();
    expect(res.body.standingPlatformId).toBeNull();
    expect(res.body.y).toBeLessThan(platform.y + platform.h);
    expect(res.body.vy).toBeLessThan(0);
  });
});

describe('stepPhysicsBody — ceiling bump and InvisibleSecretBlock', () => {
  it('reports hitCeilingTile when ascending into SupplyBlock or CrackedBrick from below', () => {
    for (const tileType of [TileType.SupplyBlock, TileType.CrackedBrick]) {
      // Ceiling block at col 4, row 5 (x = 64..80, y = 80..96)
      const grid = createGrid(20, 15, { '4,5': tileType });
      const body = createBody({
        x: 4 * TILE_SIZE + 2,
        y: 6 * TILE_SIZE + 1, // 1px below tile bottom (96)
        vx: 0,
        vy: -250,
        grounded: false,
        coyoteTimer: 0,
      });

      const res = stepPhysicsBody(body, createInput({ jumpHeld: true }), grid, [], FIXED_DT);

      expect(res.hitCeilingTile).toEqual({ col: 4, row: 5, tileType });
      expect(res.body.y).toBeCloseTo(6 * TILE_SIZE, 4);
      expect(res.body.vy).toBeGreaterThanOrEqual(0);
    }
  });

  it('picks the overlapping ceiling tile closest to body horizontal center', () => {
    // Two adjacent ceiling blocks at col 4 (64..80, center 72) and col 5 (80..96, center 88)
    const grid = createGrid(20, 15, {
      '4,5': TileType.CrackedBrick,
      '5,5': TileType.SupplyBlock,
    });

    // Body w=12 at x=77 => span [77, 89], center = 83 (closer to col 5 center 88 than col 4 center 72)
    const bodyCloserRight = createBody({
      x: 77,
      y: 6 * TILE_SIZE + 1,
      w: 12,
      h: 16,
      vx: 0,
      vy: -250,
      grounded: false,
      coyoteTimer: 0,
    });
    const resRight = stepPhysicsBody(
      bodyCloserRight,
      createInput({ jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(resRight.hitCeilingTile).toEqual({
      col: 5,
      row: 5,
      tileType: TileType.SupplyBlock,
    });

    // Body w=12 at x=71 => span [71, 83], center = 77 (closer to col 4 center 72 than col 5 center 88)
    const bodyCloserLeft = createBody({
      x: 71,
      y: 6 * TILE_SIZE + 1,
      w: 12,
      h: 16,
      vx: 0,
      vy: -250,
      grounded: false,
      coyoteTimer: 0,
    });
    const resLeft = stepPhysicsBody(
      bodyCloserLeft,
      createInput({ jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(resLeft.hitCeilingTile).toEqual({
      col: 4,
      row: 5,
      tileType: TileType.CrackedBrick,
    });
  });

  it('treats InvisibleSecretBlock as pass-through horizontally and from above, blocking ONLY when ascending from below', () => {
    // InvisibleSecretBlock at col 4, row 5 (x = 64..80, y = 80..96)
    const grid = createGrid(20, 15, {
      '4,5': TileType.InvisibleSecretBlock,
    });

    // 1) Horizontal pass-through
    const horizBody = createBody({
      x: 4 * TILE_SIZE - 10,
      y: 5 * TILE_SIZE,
      vx: PHYSICS.WALK_SPEED,
      vy: 0,
      grounded: false,
      coyoteTimer: 0,
    });
    const horizRes = stepPhysicsBody(horizBody, createInput({ right: true }), grid, [], FIXED_DT);
    expect(horizRes.hitWallRight).toBe(false);
    expect(horizRes.body.x).toBeGreaterThan(horizBody.x);

    // 2) Falling from above pass-through
    const fallBody = createBody({
      x: 4 * TILE_SIZE + 2,
      y: 5 * TILE_SIZE - 16 - 2,
      vx: 0,
      vy: 200,
      grounded: false,
      coyoteTimer: 0,
    });
    const fallRes = stepPhysicsBody(fallBody, createInput(), grid, [], FIXED_DT);
    expect(fallRes.landed).toBe(false);
    expect(fallRes.body.grounded).toBe(false);
    expect(fallRes.body.y + fallRes.body.h).toBeGreaterThan(5 * TILE_SIZE);

    // 3) Ascending from below -> blocks and reports hitCeilingTile
    const riseBody = createBody({
      x: 4 * TILE_SIZE + 2,
      y: 6 * TILE_SIZE + 1,
      vx: 0,
      vy: -250,
      grounded: false,
      coyoteTimer: 0,
    });
    const riseRes = stepPhysicsBody(
      riseBody,
      createInput({ jumpHeld: true }),
      grid,
      [],
      FIXED_DT,
    );
    expect(riseRes.hitCeilingTile).toEqual({
      col: 4,
      row: 5,
      tileType: TileType.InvisibleSecretBlock,
    });
    expect(riseRes.body.y).toBeCloseTo(6 * TILE_SIZE, 4);
    expect(riseRes.body.vy).toBeGreaterThanOrEqual(0);
  });
});
