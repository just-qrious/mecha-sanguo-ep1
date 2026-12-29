/**
 * Pure hero lifecycle, power-ups, damage priority, attacks, and enemy/shell collisions (M2).
 */

import { aabbOverlap, clampDt } from '../engine/physics';
import {
  TILE_SIZE,
  TileType,
  type AABB,
  type FactionId,
  type InputState,
  type TileGridReader,
} from '../engine/types';
import { tryAbsorbDamageWithCompanion } from './companions';
import {
  FACTION_ROSTERS,
  HERO_ATTACK_COOLDOWN,
  HERO_ATTACK_DURATION,
  HERO_CHARGE_DAMAGE,
  HERO_CHARGE_TIME,
  HERO_HITBOX_LV1,
  HERO_HITBOX_LV2,
  HERO_HOVER_VY,
  HERO_INVULN_DURATION,
  HERO_MAX_HOVER_FUEL,
  HERO_ORBS_PER_EXTRA_LIFE,
  HERO_STARTING_LIVES,
  HERO_STOMP_BOUNCE_VY,
  MELEE_ATTACK_SPECS,
  POWERUP_SCORES,
  PROJECTILE_SPECS,
  SHELL_SLIDE_SPEED,
  type CompanionSquadState,
  type CreateHeroOptions,
  type EnemyEntity,
  type HeroAttackResult,
  type HeroChargeResult,
  type HeroDamageResult,
  type HeroEnemyCollisionResult,
  type HeroState,
  type HeroTier,
  type MeleeAttackHitbox,
  type MeleeAttackKind,
  type PowerUpKind,
  type Projectile,
  type ShellSweepResult,
} from './gameTypes';

const EDGE_EPS = 1e-6;
const TIMER_EPS = 1e-9;

function cloneHero(hero: Readonly<HeroState>): HeroState {
  return {
    ...hero,
    body: { ...hero.body },
  };
}

function cloneEnemy(enemy: Readonly<EnemyEntity>): EnemyEntity {
  return { ...enemy };
}

function cloneSquad(squad: Readonly<CompanionSquadState>): CompanionSquadState {
  return {
    faction: squad.faction,
    trail: squad.trail.map((sample) => ({ ...sample })),
    units: [{ ...squad.units[0] }, { ...squad.units[1] }],
  };
}

function isSolidTile(tile: TileType): boolean {
  return (
    tile === TileType.Solid ||
    tile === TileType.CrackedBrick ||
    tile === TileType.SupplyBlock ||
    tile === TileType.UsedBlock
  );
}

function findSolidOverlapCeilingBottom(box: AABB, grid: TileGridReader): number | null {
  const minCol = Math.floor((box.x + EDGE_EPS) / TILE_SIZE);
  const maxCol = Math.floor((box.x + box.w - EDGE_EPS) / TILE_SIZE);
  const minRow = Math.floor((box.y + EDGE_EPS) / TILE_SIZE);
  const maxRow = Math.floor((box.y + box.h - EDGE_EPS) / TILE_SIZE);

  let ceilingBottom: number | null = null;
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      if (isSolidTile(grid.getTile(col, row))) {
        const bottom = (row + 1) * TILE_SIZE;
        if (ceilingBottom === null || bottom > ceilingBottom) {
          ceilingBottom = bottom;
        }
      }
    }
  }
  return ceilingBottom;
}

function overlapsSolidTile(box: AABB, grid: TileGridReader): boolean {
  return findSolidOverlapCeilingBottom(box, grid) !== null;
}

/** Create a Lv.1 HeroState for the given faction at world position (x, y). */
export function createHero(
  faction: FactionId,
  x: number,
  y: number,
  options?: CreateHeroOptions,
): HeroState {
  return {
    faction,
    leaderId: FACTION_ROSTERS[faction].leader,
    tier: 1,
    body: {
      x,
      y,
      w: HERO_HITBOX_LV1.w,
      h: HERO_HITBOX_LV1.h,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpCutApplied: false,
      standingPlatformId: null,
    },
    invulnTimer: 0,
    attackTimer: 0,
    attackCooldown: 0,
    hoverFuel: HERO_MAX_HOVER_FUEL,
    isHovering: false,
    chargeTimer: 0,
    imperialShield: options?.imperialShield ?? false,
    sevenStarBoost: options?.sevenStarBoost ?? false,
    lives: HERO_STARTING_LIVES,
    energyOrbs: 0,
    score: 0,
    alive: true,
  };
}

/** Apply a power-up pickup to the hero with ceiling-safe hitbox growth. */
export function applyHeroPowerUp(
  hero: Readonly<HeroState>,
  kind: PowerUpKind,
  tileGrid: TileGridReader,
): HeroState {
  if (!hero.alive) {
    return cloneHero(hero);
  }

  const next = cloneHero(hero);
  next.score += POWERUP_SCORES[kind];

  if (kind === 'energy_orb') {
    next.energyOrbs += 1;
    if (next.energyOrbs >= HERO_ORBS_PER_EXTRA_LIFE) {
      next.energyOrbs -= HERO_ORBS_PER_EXTRA_LIFE;
      next.lives += 1;
    }
    return next;
  }

  let nextTier: HeroTier = next.tier;
  if (kind === 'jade_core') {
    nextTier = next.tier < 2 ? 2 : next.tier;
  } else {
    nextTier = 3;
  }
  next.tier = nextTier;

  if (next.body.h < HERO_HITBOX_LV2.h && nextTier >= 2) {
    const targetW = HERO_HITBOX_LV2.w;
    const targetH = HERO_HITBOX_LV2.h;
    const idealY = next.body.y - (targetH - next.body.h);
    const idealBox: AABB = { x: next.body.x, y: idealY, w: targetW, h: targetH };
    const ceilingBottom = findSolidOverlapCeilingBottom(idealBox, tileGrid);

    if (ceilingBottom === null) {
      // Case 1: Ceiling clear — grow upward keeping feet pinned
      next.body.y = idealY;
      next.body.w = targetW;
      next.body.h = targetH;
    } else {
      const shiftedBox: AABB = { x: next.body.x, y: ceilingBottom, w: targetW, h: targetH };
      if (!overlapsSolidTile(shiftedBox, tileGrid)) {
        // Case 2: Low ceiling but space below is clear
        next.body.y = ceilingBottom;
        next.body.w = targetW;
        next.body.h = targetH;
      }
      // Case 3: Tight corridor (< 22px) — keep Lv.1 hitbox while keeping upgraded tier
    }
  }

  return next;
}

/**
 * Apply incoming damage using strict 5-step priority:
 * 1. ignored_invuln -> 2. shield_absorbed -> 3. companion_absorbed -> 4. downgraded -> 5. died
 */
export function applyHeroDamage(
  hero: Readonly<HeroState>,
  squad: Readonly<CompanionSquadState>,
): HeroDamageResult {
  if (!hero.alive || hero.invulnTimer > 0) {
    return {
      hero: cloneHero(hero),
      squad: cloneSquad(squad),
      outcome: 'ignored_invuln',
    };
  }

  if (hero.imperialShield) {
    const nextHero = cloneHero(hero);
    nextHero.imperialShield = false;
    nextHero.invulnTimer = HERO_INVULN_DURATION;
    return {
      hero: nextHero,
      squad: cloneSquad(squad),
      outcome: 'shield_absorbed',
    };
  }

  const companionAbsorb = tryAbsorbDamageWithCompanion(squad);
  if (companionAbsorb.absorbed) {
    const nextHero = cloneHero(hero);
    nextHero.invulnTimer = HERO_INVULN_DURATION;
    return {
      hero: nextHero,
      squad: companionAbsorb.squad,
      outcome: 'companion_absorbed',
    };
  }

  if (hero.tier > 1) {
    const nextHero = cloneHero(hero);
    const feetY = nextHero.body.y + nextHero.body.h;
    nextHero.tier = 1;
    nextHero.body.w = HERO_HITBOX_LV1.w;
    nextHero.body.h = HERO_HITBOX_LV1.h;
    nextHero.body.y = feetY - HERO_HITBOX_LV1.h;
    nextHero.invulnTimer = HERO_INVULN_DURATION;
    nextHero.isHovering = false;
    return {
      hero: nextHero,
      squad: companionAbsorb.squad,
      outcome: 'downgraded',
    };
  }

  const nextHero = cloneHero(hero);
  nextHero.alive = false;
  nextHero.isHovering = false;
  nextHero.chargeTimer = 0;
  nextHero.lives = Math.max(0, nextHero.lives - 1);
  return {
    hero: nextHero,
    squad: companionAbsorb.squad,
    outcome: 'died',
  };
}

/** Trigger the hero's melee attack and (at tier 3) beam_wave projectile. */
export function triggerHeroAttack(
  hero: Readonly<HeroState>,
  nextProjectileId: () => string,
): HeroAttackResult {
  if (!hero.alive || hero.attackCooldown > 0) {
    return {
      hero: cloneHero(hero),
      meleeHitbox: null,
      projectile: null,
    };
  }

  const nextHero = cloneHero(hero);
  nextHero.attackTimer = HERO_ATTACK_DURATION;
  nextHero.attackCooldown = HERO_ATTACK_COOLDOWN;

  const damage = nextHero.sevenStarBoost ? 2 : 1;
  const facing = nextHero.body.facing;
  const meleeKind: MeleeAttackKind =
    nextHero.leaderId === 'liubei' ? 'earlobe_whip' : 'sword_slash';
  const meleeSpec = MELEE_ATTACK_SPECS[meleeKind];

  const meleeHitbox: MeleeAttackHitbox = {
    kind: meleeKind,
    facing,
    damage,
    x: facing === 1 ? nextHero.body.x + nextHero.body.w : nextHero.body.x - meleeSpec.w,
    y: nextHero.body.y + Math.floor((nextHero.body.h - meleeSpec.h) / 2),
    w: meleeSpec.w,
    h: meleeSpec.h,
  };

  let projectile: Projectile | null = null;
  if (nextHero.tier === 3) {
    const spec = PROJECTILE_SPECS.beam_wave;
    projectile = {
      id: nextProjectileId(),
      owner: 'player',
      kind: 'beam_wave',
      x: facing === 1 ? nextHero.body.x + nextHero.body.w : nextHero.body.x - spec.w,
      y: nextHero.body.y + Math.floor((nextHero.body.h - spec.h) / 2),
      w: spec.w,
      h: spec.h,
      vx: facing * spec.speed,
      vy: 0,
      damage,
      life: spec.life,
      active: true,
    };
  }

  return {
    hero: nextHero,
    meleeHitbox,
    projectile,
  };
}

/** Advance Lv.3 Beam Wing Mecha thruster hover fuel and vertical thrust (M7). */
export function stepHeroHover(
  hero: Readonly<HeroState>,
  input: Pick<InputState, 'jumpPressed' | 'jumpHeld'>,
  dt: number,
): HeroState {
  const stepDt = clampDt(dt);
  const next = cloneHero(hero);

  if (!next.alive) {
    next.isHovering = false;
    return next;
  }

  if (next.body.grounded) {
    next.hoverFuel = HERO_MAX_HOVER_FUEL;
    next.isHovering = false;
    return next;
  }

  const wantsHover =
    next.tier === 3 &&
    next.hoverFuel > 0 &&
    (input.jumpPressed || (input.jumpHeld && (next.isHovering || next.body.vy >= -20)));

  if (wantsHover) {
    next.isHovering = true;
    next.body.vy = Math.min(next.body.vy, HERO_HOVER_VY);
    const remaining = next.hoverFuel - stepDt;
    next.hoverFuel = remaining <= TIMER_EPS ? 0 : remaining;
    if (next.hoverFuel === 0) {
      next.isHovering = false;
    }
  } else {
    next.isHovering = false;
  }

  return next;
}

/** Advance hero attack charge timer and release piercing charged_super_wave when fully charged (M7). */
export function stepHeroCharge(
  hero: Readonly<HeroState>,
  actionHeldOrInput: boolean | Pick<InputState, 'actionHeld'>,
  dt: number,
  nextProjectileId: () => string,
): HeroChargeResult {
  const actionHeld =
    typeof actionHeldOrInput === 'boolean' ? actionHeldOrInput : actionHeldOrInput.actionHeld;
  const stepDt = clampDt(dt);
  const nextHero = cloneHero(hero);

  if (!nextHero.alive) {
    nextHero.chargeTimer = 0;
    return { hero: nextHero, superProjectile: null };
  }

  if (actionHeld) {
    nextHero.chargeTimer = Math.min(HERO_CHARGE_TIME, nextHero.chargeTimer + stepDt);
    return { hero: nextHero, superProjectile: null };
  }

  if (nextHero.chargeTimer >= HERO_CHARGE_TIME - EDGE_EPS) {
    const spec = PROJECTILE_SPECS.charged_super_wave;
    const facing = nextHero.body.facing;
    const damage = nextHero.sevenStarBoost ? HERO_CHARGE_DAMAGE + 1 : HERO_CHARGE_DAMAGE;
    nextHero.chargeTimer = 0;
    nextHero.attackTimer = HERO_ATTACK_DURATION;

    // Align bottom edge to feet when Lv.1 (h=14 < 18) so the wave doesn't clip the floor tile
    const centeredY = nextHero.body.y + Math.floor((nextHero.body.h - spec.h) / 2);
    const floorSafeY = nextHero.body.y + nextHero.body.h - spec.h;
    const superProjectile: Projectile = {
      id: nextProjectileId(),
      owner: 'player',
      kind: 'charged_super_wave',
      x: facing === 1 ? nextHero.body.x + nextHero.body.w : nextHero.body.x - spec.w,
      y: Math.min(centeredY, floorSafeY),
      w: spec.w,
      h: spec.h,
      vx: facing * spec.speed,
      vy: 0,
      damage,
      life: spec.life,
      piercing: true,
      active: true,
    };

    return { hero: nextHero, superProjectile };
  }

  nextHero.chargeTimer = 0;
  return { hero: nextHero, superProjectile: null };
}

/** Resolve overlap between hero and a single enemy (stomp, shell kick, or hurt). */
export function resolveHeroEnemyCollision(
  hero: Readonly<HeroState>,
  enemy: Readonly<EnemyEntity>,
  prevHeroFeet?: number,
): HeroEnemyCollisionResult {
  const nextHero = cloneHero(hero);
  const nextEnemy = cloneEnemy(enemy);

  if (!hero.alive || !enemy.alive || !aabbOverlap(hero.body, enemy)) {
    return { outcome: 'none', hero: nextHero, enemy: nextEnemy };
  }

  const heroFeet = hero.body.y + hero.body.h;
  const enemyMidY = enemy.y + enemy.h / 2;
  const isStomp =
    hero.body.vy > 0 &&
    (heroFeet <= enemyMidY || (prevHeroFeet !== undefined && prevHeroFeet <= enemyMidY));

  if (enemy.kind === 'xiliang_shield' && enemy.state === 'shell_idle') {
    nextEnemy.state = 'shell_sliding';
    nextEnemy.vx = hero.body.facing * SHELL_SLIDE_SPEED;
    nextEnemy.facing = hero.body.facing;
    if (isStomp) {
      nextHero.body.vy = HERO_STOMP_BOUNCE_VY;
    }
    return { outcome: 'kicked_shell', hero: nextHero, enemy: nextEnemy };
  }

  if (isStomp) {
    nextHero.body.vy = HERO_STOMP_BOUNCE_VY;
    if (enemy.kind === 'xiliang_shield') {
      nextEnemy.state = 'shell_idle';
      nextEnemy.vx = 0;
      nextEnemy.alive = true;
      return { outcome: 'stomped_to_shell', hero: nextHero, enemy: nextEnemy };
    }
    nextEnemy.alive = false;
    nextHero.score += enemy.scoreValue;
    return { outcome: 'stomped_killed', hero: nextHero, enemy: nextEnemy };
  }

  return { outcome: 'hero_hurt', hero: nextHero, enemy: nextEnemy };
}

/** Return IDs of all other alive enemies overlapped by a sliding xiliang_shield shell. */
export function stepSlidingShellVsEnemies(
  shell: Readonly<EnemyEntity>,
  enemies: readonly Readonly<EnemyEntity>[],
): ShellSweepResult {
  if (!shell.alive || shell.kind !== 'xiliang_shield' || shell.state !== 'shell_sliding') {
    return { killedIds: [] };
  }

  const killedIds: string[] = [];
  for (let i = 0; i < enemies.length; i++) {
    const other = enemies[i];
    if (other.id === shell.id || !other.alive) {
      continue;
    }
    if (aabbOverlap(shell, other)) {
      killedIds.push(other.id);
    }
  }

  return { killedIds };
}
