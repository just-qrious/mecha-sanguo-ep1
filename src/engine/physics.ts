/**
 * Pure fixed-timestep AABB physics and tile collision solver (M1 Contract).
 */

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
  type PhysicsStepResult,
  type TileGridReader,
  type TileHit,
} from './types';

const EDGE_EPS = 1e-6;
const CROSS_EPS = 1e-3;

/** Clamp frame delta time to [0, MAX_DT_CLAMP], returning 0 for non-finite or non-positive values. */
export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) {
    return 0;
  }
  return rawDt > MAX_DT_CLAMP ? MAX_DT_CLAMP : rawDt;
}

/** Strict open-edge AABB overlap test; zero/negative dimensions never overlap. */
export function aabbOverlap(a: AABB, b: AABB): boolean {
  if (a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) {
    return false;
  }
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function isSolidTile(tile: TileType): boolean {
  return (
    tile === TileType.Solid ||
    tile === TileType.CrackedBrick ||
    tile === TileType.SupplyBlock ||
    tile === TileType.UsedBlock
  );
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) {
    return Math.min(current + maxDelta, target);
  }
  if (current > target) {
    return Math.max(current - maxDelta, target);
  }
  return target;
}

/**
 * Advance a PhysicsBody by a single pure fixed-timestep tick (X resolved before Y).
 * Does not mutate body, input, tileGrid, or platforms.
 */
export function stepPhysicsBody(
  body: Readonly<PhysicsBody>,
  input: PhysicsInput,
  tileGrid: TileGridReader,
  platforms: readonly MovingPlatform[],
  dt = FIXED_DT,
): PhysicsStepResult {
  const stepDt = clampDt(dt);
  if (stepDt === 0) {
    return {
      body: { ...body },
      jumped: false,
      landed: false,
      hitWallLeft: false,
      hitWallRight: false,
      hitCeilingTile: null,
    };
  }

  const wasGrounded = body.grounded;
  let {
    x,
    y,
    vx,
    vy,
    facing,
    grounded,
    coyoteTimer,
    jumpBufferTimer,
    jumpCutApplied,
    standingPlatformId,
  } = body;
  const { w, h } = body;

  let jumped = false;
  let hitWallLeft = false;
  let hitWallRight = false;
  let hitCeilingTile: TileHit | null = null;

  // 1. Carry lookup from supporting moving platform
  let carryDx = 0;
  let carryDy = 0;
  if (wasGrounded && standingPlatformId !== null) {
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (p.id === standingPlatformId) {
        carryDx = p.dx;
        carryDy = p.dy;
        break;
      }
    }
  }

  // 2. Coyote and jump-buffer timers
  coyoteTimer = wasGrounded
    ? PHYSICS.COYOTE_TIME
    : Math.max(0, coyoteTimer - stepDt);
  jumpBufferTimer = input.jumpPressed
    ? PHYSICS.JUMP_BUFFER_TIME
    : Math.max(0, jumpBufferTimer - stepDt);

  // 3. Horizontal velocity
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const maxSpeed = input.actionHeld ? PHYSICS.SPRINT_SPEED : PHYSICS.WALK_SPEED;
  if (dir !== 0) {
    facing = dir === 1 ? 1 : -1;
    const accel = wasGrounded ? PHYSICS.GROUND_ACCEL : PHYSICS.AIR_ACCEL;
    vx = moveToward(vx, dir * maxSpeed, accel * stepDt);
  } else if (wasGrounded) {
    vx = moveToward(vx, 0, PHYSICS.GROUND_DECEL * stepDt);
  }

  // 4. Pre-Y jump launch
  if (jumpBufferTimer > 0 && (wasGrounded || coyoteTimer > 0)) {
    vy = PHYSICS.JUMP_VELOCITY;
    grounded = false;
    standingPlatformId = null;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    jumpCutApplied = false;
    jumped = true;
  }

  // 5. Single-shot variable jump cut on release while ascending
  if (!jumped && !input.jumpHeld && vy < 0 && !jumpCutApplied) {
    vy *= PHYSICS.JUMP_CUT_MULTIPLIER;
    jumpCutApplied = true;
  }

  // 6. Gravity
  if (!jumped) {
    vy = Math.min(vy + PHYSICS.GRAVITY * stepDt, PHYSICS.MAX_FALL_SPEED);
  }

  // 7. X-axis movement & solid tile resolution (X before Y)
  const deltaX = vx * stepDt + carryDx;
  x = body.x + deltaX;
  if (w > 0 && h > 0 && deltaX !== 0) {
    const minRowX = Math.floor(body.y / TILE_SIZE);
    const maxRowX = Math.floor((body.y + h - EDGE_EPS) / TILE_SIZE);
    const minColX = Math.floor(x / TILE_SIZE);
    const maxColX = Math.floor((x + w - EDGE_EPS) / TILE_SIZE);

    if (deltaX > 0) {
      let hitCol = -1;
      for (let col = minColX; col <= maxColX; col++) {
        for (let row = minRowX; row <= maxRowX; row++) {
          if (isSolidTile(tileGrid.getTile(col, row))) {
            hitCol = col;
            break;
          }
        }
        if (hitCol !== -1) {
          break;
        }
      }
      if (hitCol !== -1) {
        x = hitCol * TILE_SIZE - w;
        vx = 0;
        hitWallRight = true;
      }
    } else {
      let hitCol = -1;
      for (let col = maxColX; col >= minColX; col--) {
        for (let row = minRowX; row <= maxRowX; row++) {
          if (isSolidTile(tileGrid.getTile(col, row))) {
            hitCol = col;
            break;
          }
        }
        if (hitCol !== -1) {
          break;
        }
      }
      if (hitCol !== -1) {
        x = (hitCol + 1) * TILE_SIZE;
        vx = 0;
        hitWallLeft = true;
      }
    }
  }

  // 8. Y-axis movement & tile/platform resolution
  const rawPrevTop = body.y;
  const rawPrevBottom = body.y + h;
  y = body.y + carryDy + vy * stepDt;
  grounded = false;
  standingPlatformId = null;
  hitCeilingTile = null;

  if (w > 0 && h > 0) {
    const minColY = Math.floor(x / TILE_SIZE);
    const maxColY = Math.floor((x + w - EDGE_EPS) / TILE_SIZE);

    if (vy >= 0) {
      // If lifted upward by a moving platform into a solid ceiling, clamp ceiling first
      if (carryDy < 0 && y < body.y) {
        const minRowC = Math.floor(y / TILE_SIZE);
        const maxRowC = Math.floor((y + h - EDGE_EPS) / TILE_SIZE);
        let hitRow = -1;
        for (let row = maxRowC; row >= minRowC; row--) {
          for (let col = minColY; col <= maxColY; col++) {
            if (isSolidTile(tileGrid.getTile(col, row))) {
              hitRow = row;
              break;
            }
          }
          if (hitRow !== -1) {
            break;
          }
        }
        if (hitRow !== -1) {
          y = (hitRow + 1) * TILE_SIZE;
        }
      }

      // Resolve solid floor tiles (InvisibleSecretBlock is NOT solid from above)
      const minRowF = Math.floor(y / TILE_SIZE);
      const maxRowF = Math.floor((y + h - EDGE_EPS) / TILE_SIZE);
      let floorTop: number | null = null;
      for (let row = minRowF; row <= maxRowF; row++) {
        for (let col = minColY; col <= maxColY; col++) {
          if (isSolidTile(tileGrid.getTile(col, row))) {
            floorTop = row * TILE_SIZE;
            break;
          }
        }
        if (floorTop !== null) {
          break;
        }
      }

      // Resolve one-way top-solid MovingPlatforms (pick highest matching p.y)
      let bestPlatform: MovingPlatform | null = null;
      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];
        const overlapsX = x + w > p.x && x < p.x + p.w;
        const prevTopEdge = p.y - p.dy;
        if (overlapsX && rawPrevBottom <= prevTopEdge + CROSS_EPS && y + h >= p.y) {
          if (bestPlatform === null || p.y < bestPlatform.y) {
            bestPlatform = p;
          }
        }
      }

      if (bestPlatform !== null && (floorTop === null || bestPlatform.y < floorTop)) {
        y = bestPlatform.y - h;
        vy = 0;
        grounded = true;
        standingPlatformId = bestPlatform.id;
      } else if (floorTop !== null) {
        y = floorTop - h;
        vy = 0;
        grounded = true;
        standingPlatformId = null;
      }
    } else {
      // Ascending: solid tiles OR InvisibleSecretBlock crossed upward from strictly below
      const minRowC = Math.floor(y / TILE_SIZE);
      const maxRowC = Math.floor((y + h - EDGE_EPS) / TILE_SIZE);
      let hitRow = -1;
      for (let row = maxRowC; row >= minRowC; row--) {
        const tileBottom = (row + 1) * TILE_SIZE;
        let rowBlocked = false;
        for (let col = minColY; col <= maxColY; col++) {
          const tile = tileGrid.getTile(col, row);
          if (
            isSolidTile(tile) ||
            (tile === TileType.InvisibleSecretBlock && rawPrevTop >= tileBottom - CROSS_EPS)
          ) {
            rowBlocked = true;
            break;
          }
        }
        if (rowBlocked) {
          hitRow = row;
          break;
        }
      }

      if (hitRow !== -1) {
        const tileBottom = (hitRow + 1) * TILE_SIZE;
        y = tileBottom;
        vy = 0;

        const bodyCenterX = x + w / 2;
        let bestCol = -1;
        let bestDist = Number.POSITIVE_INFINITY;
        let bestTileType: TileType = TileType.Empty;

        for (let col = minColY; col <= maxColY; col++) {
          const tile = tileGrid.getTile(col, hitRow);
          const blocks =
            isSolidTile(tile) ||
            (tile === TileType.InvisibleSecretBlock && rawPrevTop >= tileBottom - CROSS_EPS);
          if (!blocks) {
            continue;
          }
          const tileCenterX = (col + 0.5) * TILE_SIZE;
          const dist = Math.abs(tileCenterX - bodyCenterX);
          if (dist < bestDist) {
            bestDist = dist;
            bestCol = col;
            bestTileType = tile;
          }
        }

        if (bestCol !== -1) {
          hitCeilingTile = { col: bestCol, row: hitRow, tileType: bestTileType };
        }
      }
    }
  }

  // 9. Post-Y landing & immediate buffered jump
  const landed = !wasGrounded && grounded;
  if (grounded) {
    coyoteTimer = PHYSICS.COYOTE_TIME;
    jumpCutApplied = false;
    if (jumpBufferTimer > 0) {
      vy = PHYSICS.JUMP_VELOCITY;
      grounded = false;
      standingPlatformId = null;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      jumpCutApplied = false;
      jumped = true;
    }
  }

  return {
    body: {
      x,
      y,
      w,
      h,
      vx,
      vy,
      facing,
      grounded,
      coyoteTimer,
      jumpBufferTimer,
      jumpCutApplied,
      standingPlatformId,
    },
    jumped,
    landed,
    hitWallLeft,
    hitWallRight,
    hitCeilingTile,
  };
}
