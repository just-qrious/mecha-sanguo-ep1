/**
 * Pure boss state machine, combat damage, bridge switch defeat, and Diao Chan NPC logic (M3).
 */

import { aabbOverlap, clampDt } from '../engine/physics';
import { PHYSICS, type Facing } from '../engine/types';
import { HERO_HITBOX_LV2, POWERUP_SCORES, PROJECTILE_SPECS, type HeroState, type Projectile } from './gameTypes';
import {
  BOSS_PHASE2_COOLDOWN_MULTIPLIER,
  BOSS_SPECS,
  BOSS_TRUE_CHAIN_HP_REDUCTION,
  BOSS_TRUE_CHAIN_MIN_HP,
  BOSS_TRUE_CHAIN_STUN_DURATION,
  type BossId,
  type BossState,
  type BossStepResult,
  type DiaoChanInteractionResult,
  type DiaoChanNpcState,
} from './worldTypes';

const TIMER_EPS = 1e-9;

function tickTimer(timer: number, stepDt: number): number {
  const next = timer - stepDt;
  return next <= TIMER_EPS ? 0 : next;
}

function cloneHero(hero: Readonly<HeroState>): HeroState {
  return {
    ...hero,
    body: { ...hero.body },
  };
}

/** Create a new BossState at (x, y) bounded horizontally by [arenaMinX, arenaMaxX]. */
export function createBoss(
  id: BossId,
  x: number,
  y: number,
  arenaMinX: number,
  arenaMaxX: number,
): BossState {
  const spec = BOSS_SPECS[id];
  return {
    id,
    x,
    y,
    w: spec.w,
    h: spec.h,
    vx: -spec.speed,
    vy: 0,
    facing: -1,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    phase: 1,
    arenaMinX,
    arenaMaxX,
    baseY: y,
    invulnTimer: 0,
    stunTimer: 0,
    attackTimer: spec.attackCooldown,
    jumpTimer: spec.jumpCooldown,
    alive: true,
    defeatedBy: null,
    scoreValue: spec.scoreValue,
  };
}

/** Apply combat damage to a boss if alive, not invulnerable, and amount > 0. */
export function damageBoss(boss: Readonly<BossState>, amount: number): BossState {
  if (!boss.alive || boss.invulnTimer > 0 || !Number.isFinite(amount) || amount <= 0) {
    return { ...boss };
  }

  const spec = BOSS_SPECS[boss.id];
  const nextHp = Math.max(0, boss.hp - amount);
  const nextPhase =
    spec.phase2HpThreshold !== null && nextHp <= spec.phase2HpThreshold ? 2 : boss.phase;

  if (nextHp === 0) {
    return {
      ...boss,
      hp: 0,
      phase: nextPhase,
      invulnTimer: spec.invulnDuration,
      alive: false,
      defeatedBy: 'combat',
    };
  }

  return {
    ...boss,
    hp: nextHp,
    phase: nextPhase,
    invulnTimer: spec.invulnDuration,
    alive: true,
    defeatedBy: null,
  };
}

/** Defeat Dong Zhuo via the Stage 4 bridge switch; leaves other bosses unchanged. */
export function triggerBridgeSwitchDefeat(boss: Readonly<BossState>): BossState {
  if (boss.id !== 'dongzhuo' || !boss.alive) {
    return { ...boss };
  }

  return {
    ...boss,
    hp: 0,
    vx: 0,
    vy: 0,
    alive: false,
    defeatedBy: 'bridge_switch',
  };
}

/** Resolve one-shot overlap between hero and Diao Chan NPC, activating Chain Stratagem if held. */
export function applyDiaoChanInteraction(
  npc: Readonly<DiaoChanNpcState>,
  hero: Readonly<HeroState>,
  boss: Readonly<BossState> | null,
  hasChainLetter: boolean,
): DiaoChanInteractionResult {
  const nextNpc: DiaoChanNpcState = { ...npc };
  const nextHero = cloneHero(hero);
  const nextBoss: BossState | null = boss ? { ...boss } : null;

  if (npc.triggered || !hero.alive || !aabbOverlap(npc, hero.body)) {
    return {
      npc: nextNpc,
      hero: nextHero,
      boss: nextBoss,
      triggeredNow: false,
      trueChainActivated: false,
    };
  }

  nextNpc.triggered = true;
  nextNpc.trueChainActivated = hasChainLetter;

  // Upgrade hero to Lv.3 Beam Wing Mecha (beam_core effect without tile grid dependency)
  nextHero.tier = 3;
  nextHero.score += POWERUP_SCORES.beam_core;
  if (nextHero.body.h < HERO_HITBOX_LV2.h) {
    const feetY = nextHero.body.y + nextHero.body.h;
    nextHero.body.w = HERO_HITBOX_LV2.w;
    nextHero.body.h = HERO_HITBOX_LV2.h;
    nextHero.body.y = feetY - HERO_HITBOX_LV2.h;
  }

  if (hasChainLetter && nextBoss !== null && nextBoss.alive && nextBoss.id === 'dongzhuo') {
    const reducedHp = Math.max(
      BOSS_TRUE_CHAIN_MIN_HP,
      nextBoss.hp - BOSS_TRUE_CHAIN_HP_REDUCTION,
    );
    nextBoss.hp = reducedHp;
    const spec = BOSS_SPECS[nextBoss.id];
    if (spec.phase2HpThreshold !== null && nextBoss.hp <= spec.phase2HpThreshold) {
      nextBoss.phase = 2;
    }
    nextBoss.stunTimer = BOSS_TRUE_CHAIN_STUN_DURATION;
  }

  return {
    npc: nextNpc,
    hero: nextHero,
    boss: nextBoss,
    triggeredNow: true,
    trueChainActivated: hasChainLetter,
  };
}

/** Advance boss AI, timers, arena patrol, jump arc, and projectile emission by a clamped dt. */
export function stepBoss(
  boss: Readonly<BossState>,
  heroPos: Readonly<{ x: number; y: number }>,
  dt: number,
  nextProjectileId: () => string,
): BossStepResult {
  const stepDt = clampDt(dt);
  if (stepDt === 0 || !boss.alive) {
    return {
      boss: { ...boss },
      projectile: null,
    };
  }

  const next: BossState = { ...boss };
  const spec = BOSS_SPECS[next.id];

  next.invulnTimer = tickTimer(next.invulnTimer, stepDt);

  if (next.stunTimer > 0) {
    next.stunTimer = tickTimer(next.stunTimer, stepDt);
    return { boss: next, projectile: null };
  }

  // Aim facing toward hero center X
  const bossCenterX = next.x + next.w / 2;
  const facing: Facing = heroPos.x >= bossCenterX ? 1 : -1;
  next.facing = facing;

  // Horizontal patrol clamped inside [arenaMinX, arenaMaxX - w]
  if (next.vx === 0) {
    next.vx = facing * spec.speed;
  }
  next.x += next.vx * stepDt;
  const minX = next.arenaMinX;
  const maxX = Math.max(minX, next.arenaMaxX - next.w);
  if (next.x <= minX) {
    next.x = minX;
    next.vx = Math.abs(spec.speed);
  } else if (next.x >= maxX) {
    next.x = maxX;
    next.vx = -Math.abs(spec.speed);
  }

  // Deterministic leap arc anchored to baseY
  next.jumpTimer = tickTimer(next.jumpTimer, stepDt);
  if (next.y >= next.baseY && next.vy >= 0) {
    next.y = next.baseY;
    next.vy = 0;
    if (next.jumpTimer === 0) {
      next.vy = spec.jumpVelocity;
      next.jumpTimer = spec.jumpCooldown;
    }
  } else {
    next.vy = Math.min(next.vy + PHYSICS.GRAVITY * stepDt, PHYSICS.MAX_FALL_SPEED);
    next.y += next.vy * stepDt;
    if (next.y >= next.baseY) {
      next.y = next.baseY;
      next.vy = 0;
    }
  }

  // Attack timer and enemy fireball emission
  next.attackTimer = tickTimer(next.attackTimer, stepDt);
  let projectile: Projectile | null = null;
  if (next.attackTimer === 0) {
    const fbSpec = PROJECTILE_SPECS.enemy_fireball;
    projectile = {
      id: nextProjectileId(),
      owner: 'enemy',
      kind: 'enemy_fireball',
      x: facing === 1 ? next.x + next.w : next.x - fbSpec.w,
      y: next.y + Math.floor((next.h - fbSpec.h) / 2),
      w: fbSpec.w,
      h: fbSpec.h,
      vx: facing * spec.projectileSpeed,
      vy: 0,
      damage: fbSpec.damage,
      life: fbSpec.life,
      active: true,
    };

    next.attackTimer =
      next.phase === 2
        ? spec.attackCooldown * BOSS_PHASE2_COOLDOWN_MULTIPLIER
        : spec.attackCooldown;
  }

  return { boss: next, projectile };
}
