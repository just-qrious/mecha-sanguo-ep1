/**
 * Pure 2-companion trail buffer, attack emitter, and damage-absorption logic (M2).
 */

import { clampDt } from '../engine/physics';
import type { FactionId } from '../engine/types';
import {
  COMPANION_ATTACK_COOLDOWN,
  COMPANION_HITBOX,
  COMPANION_RESPAWN_TIME,
  COMPANION_SIGNATURE_ATTACK,
  FACTION_ROSTERS,
  PROJECTILE_SPECS,
  TRAIL_BUFFER_LENGTH,
  TRAIL_LAG_SLOTS,
  type CompanionAttackResult,
  type CompanionDamageAbsorbResult,
  type CompanionSquadState,
  type CompanionUnit,
  type Projectile,
  type TrailSample,
} from './gameTypes';

function cloneSample(sample: Readonly<TrailSample>): TrailSample {
  return { x: sample.x, y: sample.y, facing: sample.facing };
}

function cloneUnit(unit: Readonly<CompanionUnit>): CompanionUnit {
  return { ...unit };
}

function cloneSquad(squad: Readonly<CompanionSquadState>): CompanionSquadState {
  return {
    faction: squad.faction,
    trail: squad.trail.map(cloneSample),
    units: [cloneUnit(squad.units[0]), cloneUnit(squad.units[1])],
  };
}

function buildPaddedTrail(
  leaderPos: Readonly<TrailSample>,
  existingTrail: readonly TrailSample[],
): TrailSample[] {
  const next: TrailSample[] = [cloneSample(leaderPos)];
  const copyCount = Math.min(existingTrail.length, TRAIL_BUFFER_LENGTH - 1);
  for (let i = 0; i < copyCount; i++) {
    next.push(cloneSample(existingTrail[i]));
  }
  const fallback = next[next.length - 1];
  while (next.length < TRAIL_BUFFER_LENGTH) {
    next.push(cloneSample(fallback));
  }
  return next;
}

/** Create a faction's 2-companion squad initialized at (startX, startY). */
export function createCompanionSquad(
  faction: FactionId,
  startX: number,
  startY: number,
): CompanionSquadState {
  const [comp0Id, comp1Id] = FACTION_ROSTERS[faction].companions;
  const trail: TrailSample[] = Array.from({ length: TRAIL_BUFFER_LENGTH }, () => ({
    x: startX,
    y: startY,
    facing: 1 as const,
  }));

  const unit0: CompanionUnit = {
    id: comp0Id,
    slot: 0,
    attackKind: COMPANION_SIGNATURE_ATTACK[comp0Id],
    x: startX,
    y: startY,
    w: COMPANION_HITBOX.w,
    h: COMPANION_HITBOX.h,
    facing: 1,
    active: true,
    respawnTimer: 0,
    attackCooldown: 0,
  };

  const unit1: CompanionUnit = {
    id: comp1Id,
    slot: 1,
    attackKind: COMPANION_SIGNATURE_ATTACK[comp1Id],
    x: startX,
    y: startY,
    w: COMPANION_HITBOX.w,
    h: COMPANION_HITBOX.h,
    facing: 1,
    active: true,
    respawnTimer: 0,
    attackCooldown: 0,
  };

  return {
    faction,
    trail,
    units: [unit0, unit1],
  };
}

/** Advance trail history, companion cooldowns, and respawn timers by a clamped dt. */
export function stepCompanionSquad(
  squad: Readonly<CompanionSquadState>,
  leaderPos: Readonly<TrailSample>,
  dt: number,
): CompanionSquadState {
  const stepDt = clampDt(dt);
  if (stepDt === 0) {
    return cloneSquad(squad);
  }

  const nextTrail = buildPaddedTrail(leaderPos, squad.trail);

  const TIMER_EPS = 1e-9;

  const stepUnit = (unit: Readonly<CompanionUnit>, lag: number): CompanionUnit => {
    const rawCooldown = unit.attackCooldown - stepDt;
    const attackCooldown = rawCooldown <= TIMER_EPS ? 0 : rawCooldown;
    const laggedPos = nextTrail[lag];

    if (unit.active) {
      return {
        ...unit,
        x: laggedPos.x,
        y: laggedPos.y,
        facing: laggedPos.facing,
        attackCooldown,
      };
    }

    const rawRespawn = unit.respawnTimer - stepDt;
    const respawnTimer = rawRespawn <= TIMER_EPS ? 0 : rawRespawn;
    if (respawnTimer === 0) {
      return {
        ...unit,
        x: laggedPos.x,
        y: laggedPos.y,
        facing: laggedPos.facing,
        active: true,
        respawnTimer: 0,
        attackCooldown,
      };
    }

    return {
      ...unit,
      respawnTimer,
      attackCooldown,
    };
  };

  return {
    faction: squad.faction,
    trail: nextTrail,
    units: [
      stepUnit(squad.units[0], TRAIL_LAG_SLOTS[0]),
      stepUnit(squad.units[1], TRAIL_LAG_SLOTS[1]),
    ],
  };
}

/** Trigger signature projectiles for ready active companions in slot order (0 then 1). */
export function triggerCompanionAttacks(
  squad: Readonly<CompanionSquadState>,
  nextProjectileId: () => string,
): CompanionAttackResult {
  const nextUnits: [CompanionUnit, CompanionUnit] = [
    cloneUnit(squad.units[0]),
    cloneUnit(squad.units[1]),
  ];
  const projectiles: Projectile[] = [];

  for (let i = 0; i < 2; i++) {
    const unit = nextUnits[i];
    if (!unit.active || unit.attackCooldown > 0) {
      continue;
    }

    const spec = PROJECTILE_SPECS[unit.attackKind];
    const x = unit.facing === 1 ? unit.x + unit.w : unit.x - spec.w;
    const y = unit.y + Math.floor((unit.h - spec.h) / 2);

    projectiles.push({
      id: nextProjectileId(),
      owner: 'companion',
      kind: unit.attackKind,
      x,
      y,
      w: spec.w,
      h: spec.h,
      vx: unit.facing * spec.speed,
      vy: 0,
      damage: spec.damage,
      life: spec.life,
      active: true,
    });

    unit.attackCooldown = COMPANION_ATTACK_COOLDOWN;
  }

  return {
    squad: {
      faction: squad.faction,
      trail: squad.trail.map(cloneSample),
      units: nextUnits,
    },
    projectiles,
  };
}

/** Absorb one hit using the tail-most active companion (slot 1 first, then slot 0). */
export function tryAbsorbDamageWithCompanion(
  squad: Readonly<CompanionSquadState>,
): CompanionDamageAbsorbResult {
  const nextSquad = cloneSquad(squad);
  const [unit0, unit1] = nextSquad.units;

  if (unit1.active) {
    unit1.active = false;
    unit1.respawnTimer = COMPANION_RESPAWN_TIME;
    return { squad: nextSquad, absorbed: true, absorbedBy: unit1.id };
  }

  if (unit0.active) {
    unit0.active = false;
    unit0.respawnTimer = COMPANION_RESPAWN_TIME;
    return { squad: nextSquad, absorbed: true, absorbedBy: unit0.id };
  }

  return { squad: nextSquad, absorbed: false, absorbedBy: null };
}
