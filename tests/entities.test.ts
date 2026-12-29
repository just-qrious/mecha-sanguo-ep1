import { describe, expect, it, vi } from 'vitest';
import {
  applyHeroDamage,
  applyHeroPowerUp,
  createHero,
  resolveHeroEnemyCollision,
  stepHeroCharge,
  stepHeroHover,
  stepSlidingShellVsEnemies,
  triggerHeroAttack,
} from '../src/game/entities';
import {
  COMPANION_HITBOX,
  COMPANION_RESPAWN_TIME,
  ENEMY_STATS,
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
  TRAIL_BUFFER_LENGTH,
  type CompanionSquadState,
  type EnemyEntity,
  type EnemyKind,
  type HeroState,
} from '../src/game/gameTypes';
import {
  MAX_DT_CLAMP,
  TILE_SIZE,
  TileType,
  type AABB,
  type FactionId,
  type InputState,
  type TileGridReader,
} from '../src/engine/types';

const IDLE_INPUT: InputState = Object.freeze({
  left: false,
  right: false,
  jumpHeld: false,
  jumpPressed: false,
  actionHeld: false,
  actionPressed: false,
});

function createGrid(
  cols = 20,
  rows = 15,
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

function createSquadFixture(
  unit0Active = true,
  unit1Active = true,
): CompanionSquadState {
  const trail = Array.from({ length: TRAIL_BUFFER_LENGTH }, () => ({
    x: 32,
    y: 120,
    facing: 1 as const,
  }));
  return {
    faction: 'shu',
    trail,
    units: [
      {
        id: 'guanyu',
        slot: 0,
        attackKind: 'crescent_beam',
        x: 32,
        y: 120,
        w: COMPANION_HITBOX.w,
        h: COMPANION_HITBOX.h,
        facing: 1,
        active: unit0Active,
        respawnTimer: unit0Active ? 0 : 4.0,
        attackCooldown: 0,
      },
      {
        id: 'zhangfei',
        slot: 1,
        attackKind: 'flame_spear',
        x: 20,
        y: 120,
        w: COMPANION_HITBOX.w,
        h: COMPANION_HITBOX.h,
        facing: 1,
        active: unit1Active,
        respawnTimer: unit1Active ? 0 : 4.0,
        attackCooldown: 0,
      },
    ],
  };
}

function createEnemy(
  kind: EnemyKind,
  overrides: Partial<EnemyEntity> = {},
): EnemyEntity {
  const stats = ENEMY_STATS[kind];
  return {
    id: `enemy-${kind}`,
    kind,
    state: 'patrol',
    x: 100,
    y: 140,
    w: stats.w,
    h: stats.h,
    vx: -stats.speed,
    vy: 0,
    facing: -1,
    hp: stats.hp,
    alive: true,
    scoreValue: stats.scoreValue,
    ...overrides,
  };
}

function overlapsAnySolidTile(box: AABB, grid: TileGridReader): boolean {
  const eps = 1e-6;
  const minCol = Math.floor((box.x + eps) / TILE_SIZE);
  const maxCol = Math.floor((box.x + box.w - eps) / TILE_SIZE);
  const minRow = Math.floor((box.y + eps) / TILE_SIZE);
  const maxRow = Math.floor((box.y + box.h - eps) / TILE_SIZE);
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const tile = grid.getTile(col, row);
      if (
        tile === TileType.Solid ||
        tile === TileType.CrackedBrick ||
        tile === TileType.SupplyBlock ||
        tile === TileType.UsedBlock
      ) {
        return true;
      }
    }
  }
  return false;
}

describe('createHero', () => {
  const factions: readonly { faction: FactionId; leaderId: string }[] = [
    { faction: 'wei', leaderId: 'caocao' },
    { faction: 'shu', leaderId: 'liubei' },
    { faction: 'wu', leaderId: 'sunjian' },
  ];

  for (const tc of factions) {
    it(`creates a Lv.1 ${tc.faction} hero (${tc.leaderId}) with 12x14 hitbox and 3 starting lives`, () => {
      const hero = createHero(tc.faction, 48, 120);

      expect(hero.faction).toBe(tc.faction);
      expect(hero.leaderId).toBe(tc.leaderId);
      expect(hero.tier).toBe(1);
      expect(hero.body.x).toBe(48);
      expect(hero.body.y).toBe(120);
      expect(hero.body.w).toBe(HERO_HITBOX_LV1.w);
      expect(hero.body.h).toBe(HERO_HITBOX_LV1.h);
      expect(hero.body.vx).toBe(0);
      expect(hero.body.vy).toBe(0);
      expect(hero.body.facing).toBe(1);
      expect(hero.lives).toBe(HERO_STARTING_LIVES);
      expect(hero.energyOrbs).toBe(0);
      expect(hero.score).toBe(0);
      expect(hero.alive).toBe(true);
      expect(hero.invulnTimer).toBe(0);
      expect(hero.attackTimer).toBe(0);
      expect(hero.attackCooldown).toBe(0);
      expect(hero.imperialShield).toBe(false);
      expect(hero.sevenStarBoost).toBe(false);
    });
  }

  it('applies optional imperialShield and sevenStarBoost flags', () => {
    const hero = createHero('shu', 16, 64, {
      imperialShield: true,
      sevenStarBoost: true,
    });

    expect(hero.imperialShield).toBe(true);
    expect(hero.sevenStarBoost).toBe(true);
  });
});

describe('applyHeroPowerUp', () => {
  it('increments energyOrbs and score on energy_orb, and rolls 49 -> 50 over to 0 with +1 life', () => {
    const grid = createGrid();
    const base = createHero('wei', 48, 120);

    const afterOne = applyHeroPowerUp(base, 'energy_orb', grid);
    expect(afterOne.energyOrbs).toBe(1);
    expect(afterOne.score).toBe(POWERUP_SCORES.energy_orb);
    expect(afterOne.lives).toBe(HERO_STARTING_LIVES);
    // Input not mutated
    expect(base.energyOrbs).toBe(0);

    const at49: HeroState = {
      ...base,
      energyOrbs: HERO_ORBS_PER_EXTRA_LIFE - 1,
      score: 4900,
    };
    const rolled = applyHeroPowerUp(at49, 'energy_orb', grid);
    expect(rolled.energyOrbs).toBe(0);
    expect(rolled.lives).toBe(HERO_STARTING_LIVES + 1);
    expect(rolled.score).toBe(4900 + POWERUP_SCORES.energy_orb);
  });

  it('upgrades Lv.1 -> Lv.2 on jade_core, shifting y up by 8px when ceiling clear, and never downgrades Lv.3', () => {
    const grid = createGrid();
    const lv1 = createHero('shu', 48, 120);
    const feetY = lv1.body.y + lv1.body.h;

    const lv2 = applyHeroPowerUp(lv1, 'jade_core', grid);
    expect(lv2.tier).toBe(2);
    expect(lv2.body.w).toBe(HERO_HITBOX_LV2.w);
    expect(lv2.body.h).toBe(HERO_HITBOX_LV2.h);
    expect(lv2.body.y).toBe(lv1.body.y - 8);
    expect(lv2.body.y + lv2.body.h).toBe(feetY);
    expect(lv2.score).toBe(POWERUP_SCORES.jade_core);

    const lv3 = applyHeroPowerUp(lv2, 'beam_core', grid);
    expect(lv3.tier).toBe(3);

    // jade_core must NOT downgrade Lv.3
    const stillLv3 = applyHeroPowerUp(lv3, 'jade_core', grid);
    expect(stillLv3.tier).toBe(3);
    expect(stillLv3.body.h).toBe(HERO_HITBOX_LV2.h);
    expect(stillLv3.score).toBe(lv3.score + POWERUP_SCORES.jade_core);
  });

  it('upgrades Lv.1 and Lv.2 to Lv.3 on beam_core', () => {
    const grid = createGrid();
    const lv1 = createHero('wu', 48, 120);

    const fromLv1 = applyHeroPowerUp(lv1, 'beam_core', grid);
    expect(fromLv1.tier).toBe(3);
    expect(fromLv1.body.w).toBe(HERO_HITBOX_LV2.w);
    expect(fromLv1.body.h).toBe(HERO_HITBOX_LV2.h);
    expect(fromLv1.body.y).toBe(lv1.body.y - 8);
    expect(fromLv1.score).toBe(POWERUP_SCORES.beam_core);

    const lv2 = applyHeroPowerUp(lv1, 'jade_core', grid);
    const fromLv2 = applyHeroPowerUp(lv2, 'beam_core', grid);
    expect(fromLv2.tier).toBe(3);
    expect(fromLv2.body.h).toBe(HERO_HITBOX_LV2.h);
    expect(fromLv2.body.y).toBe(lv2.body.y);
  });

  it('handles low-ceiling Case 2: shifts y to ceilingBottom when space below is clear, with zero tile overlap', () => {
    // Solid ceiling at row 4 (y = 64..80 -> ceilingBottom = 80) across cols 2..5
    // Solid floor at row 7 (y = 112..128) -> gap = 32px (>= 22px)
    const tiles: Record<string, TileType> = {};
    for (let c = 2; c <= 5; c++) {
      tiles[`${c},4`] = TileType.Solid;
      tiles[`${c},7`] = TileType.Solid;
    }
    const grid = createGrid(20, 15, tiles);

    // Hero Lv.1 (12x14) at y = 84 (4px below ceilingBottom 80; naive y - 8 = 76 clips ceiling)
    const hero = createHero('wei', 3 * TILE_SIZE, 84);
    const upgraded = applyHeroPowerUp(hero, 'jade_core', grid);

    expect(upgraded.tier).toBe(2);
    expect(upgraded.body.w).toBe(HERO_HITBOX_LV2.w);
    expect(upgraded.body.h).toBe(HERO_HITBOX_LV2.h);
    expect(upgraded.body.y).toBe(5 * TILE_SIZE); // ceilingBottom = 80
    expect(overlapsAnySolidTile(upgraded.body, grid)).toBe(false);
  });

  it('handles low-ceiling Case 3: upgrades tier in a tight <22px corridor while keeping 12x14 hitbox with zero clipping', () => {
    // Solid ceiling at row 5 (y = 80..96) and solid floor at row 7 (y = 112..128) -> gap = 16px (< 22px)
    const tiles: Record<string, TileType> = {};
    for (let c = 2; c <= 5; c++) {
      tiles[`${c},5`] = TileType.Solid;
      tiles[`${c},7`] = TileType.Solid;
    }
    const grid = createGrid(20, 15, tiles);

    // Hero Lv.1 (12x14) standing on floor at y = 98 (98..112)
    const hero = createHero('shu', 3 * TILE_SIZE, 98);
    const upgraded = applyHeroPowerUp(hero, 'beam_core', grid);

    expect(upgraded.tier).toBe(3);
    expect(upgraded.body.w).toBe(HERO_HITBOX_LV1.w);
    expect(upgraded.body.h).toBe(HERO_HITBOX_LV1.h);
    expect(overlapsAnySolidTile(upgraded.body, grid)).toBe(false);
  });

  it('ignores power-ups when hero is dead', () => {
    const grid = createGrid();
    const deadHero: HeroState = { ...createHero('wei', 32, 100), alive: false };

    for (const kind of ['energy_orb', 'jade_core', 'beam_core'] as const) {
      const next = applyHeroPowerUp(deadHero, kind, grid);
      expect(next).toEqual(deadHero);
    }
  });
});

describe('applyHeroDamage — strict 5-step priority order', () => {
  it('Priority 1: ignores damage when invulnTimer > 0 or hero is already dead', () => {
    const squad = createSquadFixture(true, true);
    const invulnHero: HeroState = {
      ...createHero('shu', 32, 100, { imperialShield: true }),
      invulnTimer: 0.5,
      tier: 2,
    };

    const res1 = applyHeroDamage(invulnHero, squad);
    expect(res1.outcome).toBe('ignored_invuln');
    expect(res1.hero.imperialShield).toBe(true);
    expect(res1.hero.tier).toBe(2);
    expect(res1.squad.units[0].active).toBe(true);
    expect(res1.squad.units[1].active).toBe(true);

    const deadHero: HeroState = { ...createHero('shu', 32, 100), alive: false, lives: 2 };
    const res2 = applyHeroDamage(deadHero, squad);
    expect(res2.outcome).toBe('ignored_invuln');
    expect(res2.hero.lives).toBe(2);
    expect(res2.hero.alive).toBe(false);
  });

  it('Priority 2: consumes imperialShield before companions or tier downgrade and grants 1.5s invuln', () => {
    const squad = createSquadFixture(true, true);
    const hero: HeroState = {
      ...createHero('wei', 32, 100, { imperialShield: true }),
      tier: 3,
      body: { ...createHero('wei', 32, 100).body, h: HERO_HITBOX_LV2.h },
    };

    const res = applyHeroDamage(hero, squad);

    expect(res.outcome).toBe('shield_absorbed');
    expect(res.hero.imperialShield).toBe(false);
    expect(res.hero.invulnTimer).toBe(HERO_INVULN_DURATION);
    expect(res.hero.tier).toBe(3);
    expect(res.squad.units[0].active).toBe(true);
    expect(res.squad.units[1].active).toBe(true);
    // Input not mutated
    expect(hero.imperialShield).toBe(true);
  });

  it('Priority 3: absorbs hit with tail companion when no shield, granting 1.5s invuln and leaving hero tier intact', () => {
    const squad = createSquadFixture(true, true);
    const hero: HeroState = {
      ...createHero('shu', 32, 100),
      tier: 3,
      body: { ...createHero('shu', 32, 100).body, h: HERO_HITBOX_LV2.h },
    };

    const res1 = applyHeroDamage(hero, squad);
    expect(res1.outcome).toBe('companion_absorbed');
    expect(res1.hero.invulnTimer).toBe(HERO_INVULN_DURATION);
    expect(res1.hero.tier).toBe(3);
    expect(res1.squad.units[1].active).toBe(false);
    expect(res1.squad.units[1].respawnTimer).toBe(COMPANION_RESPAWN_TIME);
    expect(res1.squad.units[0].active).toBe(true);

    // Next hit after invuln expires -> slot 0 absorbs
    const heroVulnerable: HeroState = { ...res1.hero, invulnTimer: 0 };
    const res2 = applyHeroDamage(heroVulnerable, res1.squad);
    expect(res2.outcome).toBe('companion_absorbed');
    expect(res2.squad.units[0].active).toBe(false);
    expect(res2.squad.units[0].respawnTimer).toBe(COMPANION_RESPAWN_TIME);
  });

  it('Priority 4: downgrades tier > 1 to tier 1, shrinks hitbox to 12x14 keeping feet pinned, and grants 1.5s invuln', () => {
    const emptySquad = createSquadFixture(false, false);

    for (const startTier of [2, 3] as const) {
      const base = createHero('wu', 40, 100);
      const tallHero: HeroState = {
        ...base,
        tier: startTier,
        body: { ...base.body, y: 92, w: HERO_HITBOX_LV2.w, h: HERO_HITBOX_LV2.h },
      };
      const feetBefore = tallHero.body.y + tallHero.body.h;

      const res = applyHeroDamage(tallHero, emptySquad);

      expect(res.outcome).toBe('downgraded');
      expect(res.hero.tier).toBe(1);
      expect(res.hero.body.w).toBe(HERO_HITBOX_LV1.w);
      expect(res.hero.body.h).toBe(HERO_HITBOX_LV1.h);
      expect(res.hero.body.y + res.hero.body.h).toBe(feetBefore);
      expect(res.hero.invulnTimer).toBe(HERO_INVULN_DURATION);
      expect(res.hero.alive).toBe(true);
      expect(res.hero.lives).toBe(HERO_STARTING_LIVES);
    }
  });

  it('Priority 5: kills Lv.1 hero with no shield/companions and decrements lives (floored at 0)', () => {
    const emptySquad = createSquadFixture(false, false);
    const lv1 = createHero('wei', 40, 100);

    const res1 = applyHeroDamage(lv1, emptySquad);
    expect(res1.outcome).toBe('died');
    expect(res1.hero.alive).toBe(false);
    expect(res1.hero.lives).toBe(HERO_STARTING_LIVES - 1);

    const zeroLivesHero: HeroState = { ...lv1, lives: 0 };
    const res2 = applyHeroDamage(zeroLivesHero, emptySquad);
    expect(res2.outcome).toBe('died');
    expect(res2.hero.alive).toBe(false);
    expect(res2.hero.lives).toBe(0);
  });
});

describe('triggerHeroAttack', () => {
  it('produces earlobe_whip (20x10, facing-aware x) and null projectile for Liu Bei Lv.1 without calling nextProjectileId', () => {
    const nextId = vi.fn(() => 'p-1');
    const liuRight = createHero('shu', 100, 80);

    const resRight = triggerHeroAttack(liuRight, nextId);
    expect(nextId).not.toHaveBeenCalled();
    expect(resRight.projectile).toBeNull();
    expect(resRight.meleeHitbox).not.toBeNull();
    expect(resRight.meleeHitbox!.kind).toBe('earlobe_whip');
    expect(resRight.meleeHitbox!.w).toBe(MELEE_ATTACK_SPECS.earlobe_whip.w);
    expect(resRight.meleeHitbox!.h).toBe(MELEE_ATTACK_SPECS.earlobe_whip.h);
    expect(resRight.meleeHitbox!.facing).toBe(1);
    expect(resRight.meleeHitbox!.x).toBeGreaterThanOrEqual(liuRight.body.x + liuRight.body.w);
    expect(resRight.hero.attackTimer).toBe(HERO_ATTACK_DURATION);
    expect(resRight.hero.attackCooldown).toBe(HERO_ATTACK_COOLDOWN);

    const liuLeft: HeroState = {
      ...liuRight,
      body: { ...liuRight.body, facing: -1 },
    };
    const resLeft = triggerHeroAttack(liuLeft, nextId);
    expect(nextId).not.toHaveBeenCalled();
    expect(resLeft.meleeHitbox!.facing).toBe(-1);
    expect(resLeft.meleeHitbox!.x + resLeft.meleeHitbox!.w).toBeLessThanOrEqual(liuLeft.body.x);
  });

  it('produces sword_slash (14x12) for Cao Cao and Sun Jian Lv.1', () => {
    for (const faction of ['wei', 'wu'] as const) {
      const nextId = vi.fn(() => 'p-1');
      const hero = createHero(faction, 80, 90);
      const res = triggerHeroAttack(hero, nextId);

      expect(nextId).not.toHaveBeenCalled();
      expect(res.projectile).toBeNull();
      expect(res.meleeHitbox).not.toBeNull();
      expect(res.meleeHitbox!.kind).toBe('sword_slash');
      expect(res.meleeHitbox!.w).toBe(MELEE_ATTACK_SPECS.sword_slash.w);
      expect(res.meleeHitbox!.h).toBe(MELEE_ATTACK_SPECS.sword_slash.h);
    }
  });

  it('produces BOTH melee hitbox AND beam_wave projectile (speed 260) at Lv.3, with damage 2 when sevenStarBoost is true vs 1 when false', () => {
    const baseNoBoost = createHero('wei', 100, 80, { sevenStarBoost: false });
    const lv3NoBoost: HeroState = { ...baseNoBoost, tier: 3 };
    const nextId1 = vi.fn(() => 'beam-1');

    const res1 = triggerHeroAttack(lv3NoBoost, nextId1);
    expect(nextId1).toHaveBeenCalledTimes(1);
    expect(res1.meleeHitbox).not.toBeNull();
    expect(res1.meleeHitbox!.damage).toBe(1);
    expect(res1.projectile).not.toBeNull();
    expect(res1.projectile!.id).toBe('beam-1');
    expect(res1.projectile!.owner).toBe('player');
    expect(res1.projectile!.kind).toBe('beam_wave');
    expect(res1.projectile!.w).toBe(PROJECTILE_SPECS.beam_wave.w);
    expect(res1.projectile!.h).toBe(PROJECTILE_SPECS.beam_wave.h);
    expect(res1.projectile!.vx).toBe(PROJECTILE_SPECS.beam_wave.speed);
    expect(res1.projectile!.vy).toBe(0);
    expect(res1.projectile!.damage).toBe(1);
    expect(res1.projectile!.life).toBe(PROJECTILE_SPECS.beam_wave.life);
    expect(res1.projectile!.active).toBe(true);

    // With sevenStarBoost & facing left
    const baseBoost = createHero('shu', 100, 80, { sevenStarBoost: true });
    const lv3BoostLeft: HeroState = {
      ...baseBoost,
      tier: 3,
      body: { ...baseBoost.body, facing: -1 },
    };
    const nextId2 = vi.fn(() => 'beam-2');

    const res2 = triggerHeroAttack(lv3BoostLeft, nextId2);
    expect(nextId2).toHaveBeenCalledTimes(1);
    expect(res2.meleeHitbox).not.toBeNull();
    expect(res2.meleeHitbox!.kind).toBe('earlobe_whip');
    expect(res2.meleeHitbox!.damage).toBe(2);
    expect(res2.projectile).not.toBeNull();
    expect(res2.projectile!.id).toBe('beam-2');
    expect(res2.projectile!.vx).toBe(-PROJECTILE_SPECS.beam_wave.speed);
    expect(res2.projectile!.damage).toBe(2);
  });

  it('respects attackCooldown > 0 and !hero.alive without firing or calling nextProjectileId', () => {
    const nextId = vi.fn(() => 'never');

    const onCooldown: HeroState = {
      ...createHero('wei', 50, 50),
      tier: 3,
      attackCooldown: 0.1,
    };
    const resCd = triggerHeroAttack(onCooldown, nextId);
    expect(resCd.meleeHitbox).toBeNull();
    expect(resCd.projectile).toBeNull();
    expect(resCd.hero.attackCooldown).toBe(0.1);
    expect(nextId).not.toHaveBeenCalled();

    const dead: HeroState = {
      ...createHero('shu', 50, 50),
      tier: 3,
      alive: false,
    };
    const resDead = triggerHeroAttack(dead, nextId);
    expect(resDead.meleeHitbox).toBeNull();
    expect(resDead.projectile).toBeNull();
    expect(nextId).not.toHaveBeenCalled();
  });
});

describe('resolveHeroEnemyCollision', () => {
  it('returns none when separated or when hero or enemy is dead', () => {
    const hero = createHero('wei', 20, 140);
    const farEnemy = createEnemy('yellow_turban', { x: 200, y: 140 });
    expect(resolveHeroEnemyCollision(hero, farEnemy).outcome).toBe('none');

    const overlappingEnemy = createEnemy('yellow_turban', { x: 24, y: 140 });
    const deadHero: HeroState = { ...hero, alive: false };
    expect(resolveHeroEnemyCollision(deadHero, overlappingEnemy).outcome).toBe('none');

    const deadEnemy = createEnemy('yellow_turban', { x: 24, y: 140, alive: false });
    expect(resolveHeroEnemyCollision(hero, deadEnemy).outcome).toBe('none');
  });

  it('stomps yellow_turban and jet_trooper: kills enemy, bounces hero vy to -220, and awards scoreValue', () => {
    for (const kind of ['yellow_turban', 'jet_trooper'] as const) {
      const enemy = createEnemy(kind, { x: 100, y: 140 });
      const base = createHero('shu', 100, enemy.y - HERO_HITBOX_LV1.h + 4);
      const fallingHero: HeroState = {
        ...base,
        body: { ...base.body, vy: 180 },
      };

      const res = resolveHeroEnemyCollision(fallingHero, enemy);

      expect(res.outcome).toBe('stomped_killed');
      expect(res.enemy.alive).toBe(false);
      expect(res.hero.body.vy).toBe(HERO_STOMP_BOUNCE_VY);
      expect(res.hero.score).toBe(ENEMY_STATS[kind].scoreValue);
      // Inputs not mutated
      expect(enemy.alive).toBe(true);
      expect(fallingHero.score).toBe(0);
    }
  });

  it('stomps patrolling xiliang_shield into shell_idle (vx=0, stays alive) and bounces hero', () => {
    const shield = createEnemy('xiliang_shield', { x: 100, y: 140, state: 'patrol', vx: -40 });
    const base = createHero('wei', 100, shield.y - HERO_HITBOX_LV1.h + 4);
    const fallingHero: HeroState = {
      ...base,
      body: { ...base.body, vy: 180 },
    };

    const res = resolveHeroEnemyCollision(fallingHero, shield);

    expect(res.outcome).toBe('stomped_to_shell');
    expect(res.enemy.state).toBe('shell_idle');
    expect(res.enemy.vx).toBe(0);
    expect(res.enemy.alive).toBe(true);
    expect(res.hero.body.vy).toBe(HERO_STOMP_BOUNCE_VY);
  });

  it('kicks shell_idle xiliang_shield on side-touch without hurting hero, setting vx = facing * 220', () => {
    const shell = createEnemy('xiliang_shield', {
      x: 100,
      y: 140,
      state: 'shell_idle',
      vx: 0,
    });

    const heroRight = createHero('wu', shell.x - HERO_HITBOX_LV1.w + 4, shell.y);
    const resRight = resolveHeroEnemyCollision(heroRight, shell);
    expect(resRight.outcome).toBe('kicked_shell');
    expect(resRight.enemy.state).toBe('shell_sliding');
    expect(resRight.enemy.vx).toBe(SHELL_SLIDE_SPEED);
    expect(resRight.hero.alive).toBe(true);

    const baseLeft = createHero('wu', shell.x + shell.w - 4, shell.y);
    const heroLeft: HeroState = {
      ...baseLeft,
      body: { ...baseLeft.body, facing: -1 },
    };
    const resLeft = resolveHeroEnemyCollision(heroLeft, shell);
    expect(resLeft.outcome).toBe('kicked_shell');
    expect(resLeft.enemy.state).toBe('shell_sliding');
    expect(resLeft.enemy.vx).toBe(-SHELL_SLIDE_SPEED);
    expect(resLeft.hero.alive).toBe(true);
  });

  it('returns hero_hurt when side-touching an active patrol or shell_sliding enemy', () => {
    const patrolEnemy = createEnemy('yellow_turban', { x: 100, y: 140, state: 'patrol' });
    const hero = createHero('wei', patrolEnemy.x - HERO_HITBOX_LV1.w + 4, patrolEnemy.y);
    expect(resolveHeroEnemyCollision(hero, patrolEnemy).outcome).toBe('hero_hurt');

    const slidingShell = createEnemy('xiliang_shield', {
      x: 100,
      y: 140,
      state: 'shell_sliding',
      vx: -SHELL_SLIDE_SPEED,
    });
    expect(resolveHeroEnemyCollision(hero, slidingShell).outcome).toBe('hero_hurt');
  });
});

describe('stepSlidingShellVsEnemies', () => {
  it('kills overlapping alive enemies (excluding itself) and ignores dead or non-overlapping enemies', () => {
    const shell = createEnemy('xiliang_shield', {
      id: 'shell-1',
      x: 100,
      y: 140,
      state: 'shell_sliding',
      vx: SHELL_SLIDE_SPEED,
      alive: true,
    });
    const hitA = createEnemy('yellow_turban', { id: 'e-hit-a', x: 105, y: 142, alive: true });
    const hitB = createEnemy('jet_trooper', { id: 'e-hit-b', x: 110, y: 140, alive: true });
    const deadOverlap = createEnemy('yellow_turban', {
      id: 'e-dead',
      x: 104,
      y: 140,
      alive: false,
    });
    const farEnemy = createEnemy('yellow_turban', { id: 'e-far', x: 240, y: 140, alive: true });

    const enemies: readonly EnemyEntity[] = Object.freeze([
      shell,
      hitA,
      hitB,
      deadOverlap,
      farEnemy,
    ]);

    const res = stepSlidingShellVsEnemies(shell, enemies);

    expect(res.killedIds).toEqual(['e-hit-a', 'e-hit-b']);
    expect(res.killedIds).not.toContain('shell-1');
    expect(res.killedIds).not.toContain('e-dead');
    expect(res.killedIds).not.toContain('e-far');
  });

  it('returns empty killedIds if the shell is shell_idle, patrol, or dead', () => {
    const target = createEnemy('yellow_turban', { id: 'e-1', x: 104, y: 140, alive: true });

    const idleShell = createEnemy('xiliang_shield', {
      id: 's-idle',
      x: 100,
      y: 140,
      state: 'shell_idle',
      vx: 0,
      alive: true,
    });
    expect(stepSlidingShellVsEnemies(idleShell, [idleShell, target]).killedIds).toEqual([]);

    const patrolShell = createEnemy('xiliang_shield', {
      id: 's-patrol',
      x: 100,
      y: 140,
      state: 'patrol',
      vx: -40,
      alive: true,
    });
    expect(stepSlidingShellVsEnemies(patrolShell, [patrolShell, target]).killedIds).toEqual([]);

    const deadShell = createEnemy('xiliang_shield', {
      id: 's-dead',
      x: 100,
      y: 140,
      state: 'shell_sliding',
      vx: SHELL_SLIDE_SPEED,
      alive: false,
    });
    expect(stepSlidingShellVsEnemies(deadShell, [deadShell, target]).killedIds).toEqual([]);
  });
});

describe('stepHeroHover (M7)', () => {
  it('prevents Lv.1 and Lv.2 heroes from hovering even when airborne with jumpHeld / jumpPressed', () => {
    for (const tier of [1, 2] as const) {
      const base = createHero('wei', 64, 100);
      const hero: HeroState = {
        ...base,
        tier,
        hoverFuel: HERO_MAX_HOVER_FUEL,
        isHovering: false,
        body: { ...base.body, grounded: false, vy: 40 },
      };

      const next = stepHeroHover(
        hero,
        { ...IDLE_INPUT, jumpHeld: true, jumpPressed: true },
        0.05,
      );

      expect(next.isHovering).toBe(false);
      expect(next.hoverFuel).toBe(HERO_MAX_HOVER_FUEL);
      expect(next.body.vy).toBe(40);
      // Purity check
      expect(hero.isHovering).toBe(false);
      expect(hero.hoverFuel).toBe(HERO_MAX_HOVER_FUEL);
    }
  });

  it('activates hover for Lv.3 airborne hero on jumpHeld (vy >= -20) or mid-air jumpPressed, caps vy <= -55, drains clamped dt until 0, and recharges on landing', () => {
    const base = createHero('shu', 64, 100);

    // Holding jumpHeld when vy >= -20 activates hover and caps vy <= HERO_HOVER_VY (-55)
    const fallingLv3: HeroState = {
      ...base,
      tier: 3,
      hoverFuel: HERO_MAX_HOVER_FUEL,
      isHovering: false,
      body: { ...base.body, grounded: false, vy: -20 },
    };
    const hoveringHold = stepHeroHover(fallingLv3, { ...IDLE_INPUT, jumpHeld: true }, 0.05);
    expect(hoveringHold.isHovering).toBe(true);
    expect(hoveringHold.body.vy).toBeLessThanOrEqual(HERO_HOVER_VY);
    expect(hoveringHold.hoverFuel).toBeCloseTo(HERO_MAX_HOVER_FUEL - 0.05, 5);
    expect(fallingLv3.hoverFuel).toBe(HERO_MAX_HOVER_FUEL);

    // Tapping jumpPressed in mid-air activates hover even while rising (vy < -20)
    const risingLv3: HeroState = {
      ...base,
      tier: 3,
      hoverFuel: HERO_MAX_HOVER_FUEL,
      isHovering: false,
      body: { ...base.body, grounded: false, vy: -120 },
    };
    const hoveringTap = stepHeroHover(
      risingLv3,
      { ...IDLE_INPUT, jumpPressed: true, jumpHeld: true },
      0.05,
    );
    expect(hoveringTap.isHovering).toBe(true);
    expect(hoveringTap.body.vy).toBeLessThanOrEqual(HERO_HOVER_VY);
    expect(hoveringTap.hoverFuel).toBeCloseTo(HERO_MAX_HOVER_FUEL - 0.05, 5);

    // Drains hoverFuel by clamped dt (MAX_DT_CLAMP = 0.1) and stops hovering once fuel hits 0
    const clampedDrain = stepHeroHover(fallingLv3, { ...IDLE_INPUT, jumpHeld: true }, 1.0);
    expect(clampedDrain.hoverFuel).toBeCloseTo(HERO_MAX_HOVER_FUEL - MAX_DT_CLAMP, 5);

    const lowFuel: HeroState = {
      ...fallingLv3,
      hoverFuel: 0.02,
      isHovering: true,
      body: { ...fallingLv3.body, vy: 10 },
    };
    const depleted = stepHeroHover(lowFuel, { ...IDLE_INPUT, jumpHeld: true }, 0.05);
    expect(depleted.hoverFuel).toBe(0);
    expect(depleted.isHovering).toBe(false);

    // Recharges hoverFuel = HERO_MAX_HOVER_FUEL immediately on landing (grounded === true)
    const landed: HeroState = {
      ...depleted,
      hoverFuel: 0.25,
      isHovering: true,
      body: { ...depleted.body, grounded: true, vy: 0 },
    };
    const recharged = stepHeroHover(landed, IDLE_INPUT, 0.016);
    expect(recharged.hoverFuel).toBe(HERO_MAX_HOVER_FUEL);
    expect(recharged.isHovering).toBe(false);
  });
});

describe('stepHeroCharge (M7)', () => {
  it('accumulates chargeTimer up to HERO_CHARGE_TIME (0.9s) while actionHeld without firing', () => {
    const nextId = vi.fn(() => 'super-never');
    let hero: HeroState = {
      ...createHero('wei', 64, 100),
      chargeTimer: 0,
    };

    const first = stepHeroCharge(hero, { ...IDLE_INPUT, actionHeld: true }, 0.05, nextId);
    expect(first.superProjectile).toBeNull();
    expect(first.hero.chargeTimer).toBeCloseTo(0.05, 5);
    expect(hero.chargeTimer).toBe(0);

    // Step past 0.9s while still holding actionHeld — must clamp at HERO_CHARGE_TIME and not fire
    hero = first.hero;
    for (let i = 0; i < 25; i++) {
      const res = stepHeroCharge(hero, { ...IDLE_INPUT, actionHeld: true }, 0.05, nextId);
      expect(res.superProjectile).toBeNull();
      hero = res.hero;
    }
    expect(hero.chargeTimer).toBeCloseTo(HERO_CHARGE_TIME, 5);
    expect(nextId).not.toHaveBeenCalled();
  });

  it('resets chargeTimer to 0 with superProjectile === null when released before 0.9s', () => {
    const nextId = vi.fn(() => 'super-early');
    const hero: HeroState = {
      ...createHero('shu', 64, 100),
      chargeTimer: 0.5,
    };

    const res = stepHeroCharge(hero, IDLE_INPUT, 0.016, nextId);
    expect(res.hero.chargeTimer).toBe(0);
    expect(res.superProjectile).toBeNull();
    expect(nextId).not.toHaveBeenCalled();
  });

  it('resets chargeTimer and fires piercing charged_super_wave (28x18, vx=facing*300, damage 3 or 4 with sevenStarBoost) when released at >= 0.9s', () => {
    const nextId1 = vi.fn(() => 'super-1');
    const readyRight: HeroState = {
      ...createHero('wu', 80, 100, { sevenStarBoost: false }),
      chargeTimer: HERO_CHARGE_TIME,
    };

    const resRight = stepHeroCharge(readyRight, IDLE_INPUT, 0.016, nextId1);
    expect(nextId1).toHaveBeenCalledTimes(1);
    expect(resRight.hero.chargeTimer).toBe(0);
    expect(resRight.superProjectile).not.toBeNull();
    expect(resRight.superProjectile!.id).toBe('super-1');
    expect(resRight.superProjectile!.owner).toBe('player');
    expect(resRight.superProjectile!.kind).toBe('charged_super_wave');
    expect(resRight.superProjectile!.w).toBe(PROJECTILE_SPECS.charged_super_wave.w);
    expect(resRight.superProjectile!.h).toBe(PROJECTILE_SPECS.charged_super_wave.h);
    expect(resRight.superProjectile!.vx).toBe(PROJECTILE_SPECS.charged_super_wave.speed);
    expect(resRight.superProjectile!.vy).toBe(0);
    expect(resRight.superProjectile!.piercing).toBe(true);
    expect(resRight.superProjectile!.damage).toBe(HERO_CHARGE_DAMAGE);
    expect(resRight.superProjectile!.active).toBe(true);

    // With sevenStarBoost === true & facing left
    const nextId2 = vi.fn(() => 'super-2');
    const baseBoost = createHero('wei', 80, 100, { sevenStarBoost: true });
    const readyLeftBoost: HeroState = {
      ...baseBoost,
      chargeTimer: HERO_CHARGE_TIME,
      body: { ...baseBoost.body, facing: -1 },
    };

    const resLeft = stepHeroCharge(readyLeftBoost, IDLE_INPUT, 0.016, nextId2);
    expect(nextId2).toHaveBeenCalledTimes(1);
    expect(resLeft.hero.chargeTimer).toBe(0);
    expect(resLeft.superProjectile).not.toBeNull();
    expect(resLeft.superProjectile!.kind).toBe('charged_super_wave');
    expect(resLeft.superProjectile!.vx).toBe(-PROJECTILE_SPECS.charged_super_wave.speed);
    expect(resLeft.superProjectile!.piercing).toBe(true);
    expect(resLeft.superProjectile!.damage).toBe(4);
  });
});
