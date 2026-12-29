import { describe, expect, it, vi } from 'vitest';
import {
  createCompanionSquad,
  stepCompanionSquad,
  triggerCompanionAttacks,
  tryAbsorbDamageWithCompanion,
} from '../src/game/companions';
import {
  COMPANION_ATTACK_COOLDOWN,
  COMPANION_HITBOX,
  COMPANION_RESPAWN_TIME,
  COMPANION_SIGNATURE_ATTACK,
  FACTION_ROSTERS,
  PROJECTILE_SPECS,
  TRAIL_BUFFER_LENGTH,
  TRAIL_LAG_SLOTS,
  type CompanionSquadState,
} from '../src/game/gameTypes';
import { FIXED_DT, type Facing, type FactionId } from '../src/engine/types';

function createIdGenerator(prefix = 'proj'): () => string {
  let seq = 1;
  return () => `${prefix}-${seq++}`;
}

describe('createCompanionSquad', () => {
  const factionCases: readonly {
    faction: FactionId;
    slot0Id: string;
    slot0Attack: string;
    slot1Id: string;
    slot1Attack: string;
  }[] = [
    {
      faction: 'wei',
      slot0Id: 'xiahoudun',
      slot0Attack: 'arrow_eyeball',
      slot1Id: 'xiahouyuan',
      slot1Attack: 'beam_arrow',
    },
    {
      faction: 'shu',
      slot0Id: 'guanyu',
      slot0Attack: 'crescent_beam',
      slot1Id: 'zhangfei',
      slot1Attack: 'flame_spear',
    },
    {
      faction: 'wu',
      slot0Id: 'chengpu',
      slot0Attack: 'electric_spear',
      slot1Id: 'huanggai',
      slot1Attack: 'steel_whip_wave',
    },
  ];

  for (const tc of factionCases) {
    it(`initializes ${tc.faction} squad with correct roster, signature attacks, trail length 29, and default timers`, () => {
      const squad = createCompanionSquad(tc.faction, 64, 128);

      expect(squad.faction).toBe(tc.faction);
      expect(squad.trail).toHaveLength(TRAIL_BUFFER_LENGTH);
      expect(TRAIL_BUFFER_LENGTH).toBe(29);

      for (const sample of squad.trail) {
        expect(sample).toEqual({ x: 64, y: 128, facing: 1 });
      }

      const [u0, u1] = squad.units;
      expect(u0.id).toBe(tc.slot0Id);
      expect(u0.slot).toBe(0);
      expect(u0.attackKind).toBe(tc.slot0Attack);
      expect(u0.attackKind).toBe(COMPANION_SIGNATURE_ATTACK[u0.id]);
      expect(u0.x).toBe(64);
      expect(u0.y).toBe(128);
      expect(u0.w).toBe(COMPANION_HITBOX.w);
      expect(u0.h).toBe(COMPANION_HITBOX.h);
      expect(u0.facing).toBe(1);
      expect(u0.active).toBe(true);
      expect(u0.respawnTimer).toBe(0);
      expect(u0.attackCooldown).toBe(0);

      expect(u1.id).toBe(tc.slot1Id);
      expect(u1.slot).toBe(1);
      expect(u1.attackKind).toBe(tc.slot1Attack);
      expect(u1.attackKind).toBe(COMPANION_SIGNATURE_ATTACK[u1.id]);
      expect(u1.x).toBe(64);
      expect(u1.y).toBe(128);
      expect(u1.w).toBe(COMPANION_HITBOX.w);
      expect(u1.h).toBe(COMPANION_HITBOX.h);
      expect(u1.facing).toBe(1);
      expect(u1.active).toBe(true);
      expect(u1.respawnTimer).toBe(0);
      expect(u1.attackCooldown).toBe(0);

      expect([u0.id, u1.id]).toEqual([...FACTION_ROSTERS[tc.faction].companions]);
    });
  }
});

describe('stepCompanionSquad', () => {
  it('is pure and does not mutate input squad, trail, units, or leaderPos', () => {
    const initial = createCompanionSquad('shu', 10, 20);
    const frozenTrail = Object.freeze(initial.trail.map((s) => Object.freeze({ ...s })));
    const frozenUnits = Object.freeze([
      Object.freeze({ ...initial.units[0] }),
      Object.freeze({ ...initial.units[1] }),
    ] as const);
    const frozenSquad: Readonly<CompanionSquadState> = Object.freeze({
      faction: initial.faction,
      trail: frozenTrail,
      units: frozenUnits,
    });
    const leaderPos = Object.freeze({ x: 50, y: 60, facing: -1 as Facing });

    const next = stepCompanionSquad(frozenSquad, leaderPos, FIXED_DT);

    expect(next).not.toBe(frozenSquad);
    expect(next.trail).not.toBe(frozenSquad.trail);
    expect(next.units).not.toBe(frozenSquad.units);
    expect(frozenSquad.trail[0]).toEqual({ x: 10, y: 20, facing: 1 });
    expect(frozenSquad.units[0].x).toBe(10);
    expect(leaderPos).toEqual({ x: 50, y: 60, facing: -1 });
  });

  it('guards against dt <= 0 and non-finite dt without advancing trail or timers', () => {
    const base = createCompanionSquad('wei', 30, 40);
    const withTimers: CompanionSquadState = {
      ...base,
      units: [
        { ...base.units[0], attackCooldown: 0.8 },
        { ...base.units[1], active: false, respawnTimer: 5.0 },
      ],
    };

    for (const badDt of [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY]) {
      const next = stepCompanionSquad(withTimers, { x: 99, y: 88, facing: -1 }, badDt);
      expect(next.trail[0]).toEqual({ x: 30, y: 40, facing: 1 });
      expect(next.units[0].x).toBe(30);
      expect(next.units[0].attackCooldown).toBe(0.8);
      expect(next.units[1].active).toBe(false);
      expect(next.units[1].respawnTimer).toBe(5.0);
    }
  });

  it('follows leader with exact 14-frame lag for slot 0 and 28-frame lag for slot 1 including facing', () => {
    let squad = createCompanionSquad('shu', 0, 100);
    const samples: Array<{ x: number; y: number; facing: Facing }> = [];

    // Push 29 distinct samples (step 1..29)
    for (let step = 1; step <= 29; step++) {
      const facing: Facing = step === 1 || step >= 16 ? -1 : 1;
      const sample = { x: step * 4, y: 100 - step, facing };
      samples.push(sample);
      squad = stepCompanionSquad(squad, sample, FIXED_DT);

      expect(squad.trail).toHaveLength(TRAIL_BUFFER_LENGTH);
      expect(squad.trail[0]).toEqual(sample);

      if (step === TRAIL_LAG_SLOTS[0]) {
        // After 14 steps: trail[14] is still initial position (0, 100, 1)
        expect(squad.units[0].x).toBe(0);
        expect(squad.units[0].y).toBe(100);
        expect(squad.units[0].facing).toBe(1);
      }

      if (step === TRAIL_LAG_SLOTS[0] + 1) {
        // Step 15: slot 0 reaches sample #1 (lag 14), slot 1 still at initial (lag 28)
        expect(squad.units[0].x).toBe(samples[0].x);
        expect(squad.units[0].y).toBe(samples[0].y);
        expect(squad.units[0].facing).toBe(-1);

        expect(squad.units[1].x).toBe(0);
        expect(squad.units[1].y).toBe(100);
        expect(squad.units[1].facing).toBe(1);
      }
    }

    // After step 29:
    // trail[0] = sample #29 (index 28)
    // trail[14] = sample #15 (index 14) -> slot 0
    // trail[28] = sample #1 (index 0) -> slot 1
    expect(squad.units[0].x).toBe(samples[14].x);
    expect(squad.units[0].y).toBe(samples[14].y);
    expect(squad.units[0].facing).toBe(samples[14].facing);

    expect(squad.units[1].x).toBe(samples[0].x);
    expect(squad.units[1].y).toBe(samples[0].y);
    expect(squad.units[1].facing).toBe(-1);
  });

  it('decays attackCooldown by clamped dt (<= MAX_DT_CLAMP) and clamps at 0', () => {
    const base = createCompanionSquad('wu', 10, 20);
    let squad: CompanionSquadState = {
      ...base,
      units: [
        { ...base.units[0], attackCooldown: 0.5 },
        { ...base.units[1], attackCooldown: 0.1 },
      ],
    };

    // Per Spec Contract: dt > MAX_DT_CLAMP (0.1) is clamped to 0.1s per step
    squad = stepCompanionSquad(squad, { x: 10, y: 20, facing: 1 }, 0.2);
    expect(squad.units[0].attackCooldown).toBeCloseTo(0.4, 5);
    expect(squad.units[1].attackCooldown).toBe(0);

    // Second 0.1s step brings 0.4 -> 0.3
    squad = stepCompanionSquad(squad, { x: 10, y: 20, facing: 1 }, 0.1);
    expect(squad.units[0].attackCooldown).toBeCloseTo(0.3, 5);
    expect(squad.units[1].attackCooldown).toBe(0);
  });

  it('counts down inactive companion respawnTimer (8.0s) and snaps to lagged trail position on revival', () => {
    let squad = createCompanionSquad('wei', 0, 50);
    // Advance 30 frames so trail[14] and trail[28] have distinct positions
    for (let i = 1; i <= 30; i++) {
      squad = stepCompanionSquad(
        squad,
        { x: i * 10, y: 50 + i, facing: i % 2 === 0 ? 1 : -1 },
        FIXED_DT,
      );
    }

    // Knock out slot 1 (tail companion)
    const absorbed = tryAbsorbDamageWithCompanion(squad);
    expect(absorbed.absorbed).toBe(true);
    squad = absorbed.squad;
    expect(squad.units[1].active).toBe(false);
    expect(squad.units[1].respawnTimer).toBe(COMPANION_RESPAWN_TIME);

    // Step 7.5s in MAX_DT_CLAMP (0.1s) increments (still inactive)
    for (let i = 0; i < 75; i++) {
      squad = stepCompanionSquad(squad, { x: 400 + i * 2, y: 90, facing: -1 }, 0.1);
    }
    expect(squad.units[1].active).toBe(false);
    expect(squad.units[1].respawnTimer).toBeCloseTo(0.5, 4);

    // Final 0.5s (5 x 0.1s) completes the 8.0s respawn countdown -> revives & snaps to trail[28]
    for (let i = 0; i < 5; i++) {
      squad = stepCompanionSquad(squad, { x: 550 + i * 5, y: 95, facing: -1 }, 0.1);
    }
    const expectedTailPos = squad.trail[TRAIL_LAG_SLOTS[1]];

    expect(squad.units[1].active).toBe(true);
    expect(squad.units[1].respawnTimer).toBe(0);
    expect(squad.units[1].x).toBe(expectedTailPos.x);
    expect(squad.units[1].y).toBe(expectedTailPos.y);
    expect(squad.units[1].facing).toBe(expectedTailPos.facing);
  });
});

describe('triggerCompanionAttacks', () => {
  it('fires both active companions in slot order (0 then 1) with signature kinds, facing-based x/vx, and resets cooldown to 1.2s', () => {
    const base = createCompanionSquad('shu', 100, 80);
    const squad: CompanionSquadState = {
      ...base,
      units: [
        { ...base.units[0], x: 100, y: 80, facing: 1 },
        { ...base.units[1], x: 60, y: 80, facing: -1 },
      ],
    };
    const nextId = vi.fn(createIdGenerator('comp'));

    const res = triggerCompanionAttacks(squad, nextId);

    expect(nextId).toHaveBeenCalledTimes(2);
    expect(res.projectiles).toHaveLength(2);

    const [p0, p1] = res.projectiles;
    const spec0 = PROJECTILE_SPECS.crescent_beam;
    const spec1 = PROJECTILE_SPECS.flame_spear;

    // Slot 0: Guan Yu facing right
    expect(p0.id).toBe('comp-1');
    expect(p0.owner).toBe('companion');
    expect(p0.kind).toBe('crescent_beam');
    expect(p0.w).toBe(spec0.w);
    expect(p0.h).toBe(spec0.h);
    expect(p0.vx).toBe(spec0.speed);
    expect(p0.vy).toBe(0);
    expect(p0.damage).toBe(spec0.damage);
    expect(p0.life).toBe(spec0.life);
    expect(p0.active).toBe(true);
    expect(p0.x + p0.w / 2).toBeGreaterThan(squad.units[0].x + squad.units[0].w / 2);

    // Slot 1: Zhang Fei facing left
    expect(p1.id).toBe('comp-2');
    expect(p1.owner).toBe('companion');
    expect(p1.kind).toBe('flame_spear');
    expect(p1.w).toBe(spec1.w);
    expect(p1.h).toBe(spec1.h);
    expect(p1.vx).toBe(-spec1.speed);
    expect(p1.vy).toBe(0);
    expect(p1.damage).toBe(spec1.damage);
    expect(p1.life).toBe(spec1.life);
    expect(p1.active).toBe(true);
    expect(p1.x + p1.w / 2).toBeLessThan(squad.units[1].x + squad.units[1].w / 2);

    // Cooldowns reset on returned squad; input squad unmutated
    expect(res.squad.units[0].attackCooldown).toBe(COMPANION_ATTACK_COOLDOWN);
    expect(res.squad.units[1].attackCooldown).toBe(COMPANION_ATTACK_COOLDOWN);
    expect(squad.units[0].attackCooldown).toBe(0);
    expect(squad.units[1].attackCooldown).toBe(0);
  });

  it('skips companions on cooldown or inactive without invoking nextProjectileId', () => {
    const base = createCompanionSquad('wei', 50, 50);

    // Slot 0 on cooldown, Slot 1 active
    const onlySlot1Ready: CompanionSquadState = {
      ...base,
      units: [
        { ...base.units[0], attackCooldown: 0.4 },
        { ...base.units[1], attackCooldown: 0, active: true },
      ],
    };
    const nextId1 = vi.fn(createIdGenerator('w'));
    const res1 = triggerCompanionAttacks(onlySlot1Ready, nextId1);

    expect(nextId1).toHaveBeenCalledTimes(1);
    expect(res1.projectiles).toHaveLength(1);
    expect(res1.projectiles[0].kind).toBe('beam_arrow');
    expect(res1.squad.units[0].attackCooldown).toBe(0.4);
    expect(res1.squad.units[1].attackCooldown).toBe(COMPANION_ATTACK_COOLDOWN);

    // Both unavailable (Slot 0 inactive, Slot 1 on cooldown)
    const noneReady: CompanionSquadState = {
      ...base,
      units: [
        { ...base.units[0], active: false, respawnTimer: 4.0 },
        { ...base.units[1], attackCooldown: 0.2 },
      ],
    };
    const nextId2 = vi.fn(createIdGenerator('none'));
    const res2 = triggerCompanionAttacks(noneReady, nextId2);

    expect(nextId2).not.toHaveBeenCalled();
    expect(res2.projectiles).toEqual([]);
  });
});

describe('tryAbsorbDamageWithCompanion', () => {
  it('absorbs damage tail-first (units[1] first, then units[0]), setting respawnTimer to 8.0s, then returns false when none active', () => {
    const initial = createCompanionSquad('wu', 40, 60);

    // 1st hit -> absorbed by slot 1 (huanggai)
    const hit1 = tryAbsorbDamageWithCompanion(initial);
    expect(hit1.absorbed).toBe(true);
    expect(hit1.absorbedBy).toBe('huanggai');
    expect(hit1.squad.units[1].active).toBe(false);
    expect(hit1.squad.units[1].respawnTimer).toBe(COMPANION_RESPAWN_TIME);
    expect(hit1.squad.units[0].active).toBe(true);
    expect(hit1.squad.units[0].respawnTimer).toBe(0);
    // Input not mutated
    expect(initial.units[1].active).toBe(true);

    // 2nd hit -> absorbed by slot 0 (chengpu)
    const hit2 = tryAbsorbDamageWithCompanion(hit1.squad);
    expect(hit2.absorbed).toBe(true);
    expect(hit2.absorbedBy).toBe('chengpu');
    expect(hit2.squad.units[0].active).toBe(false);
    expect(hit2.squad.units[0].respawnTimer).toBe(COMPANION_RESPAWN_TIME);
    expect(hit2.squad.units[1].active).toBe(false);

    // 3rd hit -> no active companions left
    const hit3 = tryAbsorbDamageWithCompanion(hit2.squad);
    expect(hit3.absorbed).toBe(false);
    expect(hit3.absorbedBy).toBeNull();
    expect(hit3.squad.units[0].active).toBe(false);
    expect(hit3.squad.units[1].active).toBe(false);
  });
});
