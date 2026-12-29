import { describe, expect, it } from 'vitest';
import {
  applyDiaoChanInteraction,
  createBoss,
  damageBoss,
  stepBoss,
  triggerBridgeSwitchDefeat,
} from '../src/game/boss';
import { createHero } from '../src/game/entities';
import {
  BOSS_PHASE2_COOLDOWN_MULTIPLIER,
  BOSS_SPECS,
  BOSS_TRUE_CHAIN_HP_REDUCTION,
  BOSS_TRUE_CHAIN_STUN_DURATION,
  DIAOCHAN_HITBOX,
  type BossState,
  type DiaoChanNpcState,
} from '../src/game/worldTypes';
import { FIXED_DT, MAX_DT_CLAMP } from '../src/engine/types';

function makeIdGen(prefix = 'p'): () => string {
  let seq = 0;
  return () => `${prefix}-${++seq}`;
}

function makeDiaoChan(x: number, y: number, triggered = false): DiaoChanNpcState {
  return {
    x,
    y,
    w: DIAOCHAN_HITBOX.w,
    h: DIAOCHAN_HITBOX.h,
    triggered,
    trueChainActivated: false,
  };
}

describe('createBoss', () => {
  it('initializes Hua Xiong with 4 HP, 2000 pts, phase 1, and spec dimensions', () => {
    const boss = createBoss('huaxiong', 300, 180, 200, 420);

    expect(boss.id).toBe('huaxiong');
    expect(boss.x).toBe(300);
    expect(boss.y).toBe(180);
    expect(boss.baseY).toBe(180);
    expect(boss.w).toBe(BOSS_SPECS.huaxiong.w);
    expect(boss.h).toBe(BOSS_SPECS.huaxiong.h);
    expect(boss.hp).toBe(4);
    expect(boss.maxHp).toBe(4);
    expect(boss.scoreValue).toBe(2000);
    expect(boss.phase).toBe(1);
    expect(boss.arenaMinX).toBe(200);
    expect(boss.arenaMaxX).toBe(420);
    expect(boss.invulnTimer).toBe(0);
    expect(boss.stunTimer).toBe(0);
    expect(boss.alive).toBe(true);
    expect(boss.defeatedBy).toBeNull();
  });

  it('initializes Lu Bu with 5 HP, 3000 pts, phase 1, and spec dimensions', () => {
    const boss = createBoss('lubu', 320, 180, 200, 420);

    expect(boss.id).toBe('lubu');
    expect(boss.w).toBe(BOSS_SPECS.lubu.w);
    expect(boss.h).toBe(BOSS_SPECS.lubu.h);
    expect(boss.hp).toBe(5);
    expect(boss.maxHp).toBe(5);
    expect(boss.scoreValue).toBe(3000);
    expect(boss.phase).toBe(1);
    expect(boss.alive).toBe(true);
    expect(boss.defeatedBy).toBeNull();
  });

  it('initializes Dong Zhuo with 6 HP, 5000 pts, phase 1, and spec dimensions', () => {
    const boss = createBoss('dongzhuo', 340, 176, 220, 420);

    expect(boss.id).toBe('dongzhuo');
    expect(boss.w).toBe(BOSS_SPECS.dongzhuo.w);
    expect(boss.h).toBe(BOSS_SPECS.dongzhuo.h);
    expect(boss.hp).toBe(6);
    expect(boss.maxHp).toBe(6);
    expect(boss.scoreValue).toBe(5000);
    expect(boss.phase).toBe(1);
    expect(boss.alive).toBe(true);
    expect(boss.defeatedBy).toBeNull();
  });
});

describe('damageBoss', () => {
  it('reduces HP, sets invulnTimer to 0.4, and does not mutate input state', () => {
    const boss = createBoss('huaxiong', 300, 180, 200, 420);
    const snapshot = structuredClone(boss);

    const damaged = damageBoss(boss, 1);

    expect(boss).toEqual(snapshot);
    expect(damaged.hp).toBe(3);
    expect(damaged.invulnTimer).toBe(BOSS_SPECS.huaxiong.invulnDuration);
    expect(damaged.invulnTimer).toBe(0.4);
    expect(damaged.alive).toBe(true);
    expect(damaged.defeatedBy).toBeNull();
  });

  it('ignores damage while invulnTimer > 0, when amount <= 0, or when already dead', () => {
    const boss = createBoss('lubu', 300, 180, 200, 420);

    const invulnBoss: BossState = { ...boss, invulnTimer: 0.25 };
    expect(damageBoss(invulnBoss, 2)).toEqual(invulnBoss);

    expect(damageBoss(boss, 0)).toEqual(boss);
    expect(damageBoss(boss, -3)).toEqual(boss);

    const deadBoss: BossState = { ...boss, hp: 0, alive: false, defeatedBy: 'combat' };
    expect(damageBoss(deadBoss, 2)).toEqual(deadBoss);
  });

  it('transitions Dong Zhuo to phase 2 when HP drops to <= 3', () => {
    const dz = createBoss('dongzhuo', 340, 176, 220, 420);

    const at4 = damageBoss(dz, 2);
    expect(at4.hp).toBe(4);
    expect(at4.phase).toBe(1);

    const readyAt4: BossState = { ...at4, invulnTimer: 0 };
    const at3 = damageBoss(readyAt4, 1);
    expect(at3.hp).toBe(3);
    expect(at3.phase).toBe(2);
    expect(at3.alive).toBe(true);
  });

  it('marks boss defeated by combat and clamps HP at 0 when lethal damage is dealt', () => {
    const boss: BossState = { ...createBoss('huaxiong', 300, 180, 200, 420), hp: 2 };

    const defeated = damageBoss(boss, 5);

    expect(defeated.hp).toBe(0);
    expect(defeated.alive).toBe(false);
    expect(defeated.defeatedBy).toBe('combat');
  });
});

describe('triggerBridgeSwitchDefeat', () => {
  it('defeats Dong Zhuo with defeatedBy = bridge_switch without mutating input', () => {
    const dz = createBoss('dongzhuo', 340, 176, 220, 420);
    const snapshot = structuredClone(dz);

    const defeated = triggerBridgeSwitchDefeat(dz);

    expect(dz).toEqual(snapshot);
    expect(defeated.alive).toBe(false);
    expect(defeated.hp).toBe(0);
    expect(defeated.defeatedBy).toBe('bridge_switch');
  });

  it('leaves Hua Xiong and Lu Bu unchanged', () => {
    const huaxiong = createBoss('huaxiong', 300, 180, 200, 420);
    const lubu = createBoss('lubu', 320, 180, 200, 420);

    const resHua = triggerBridgeSwitchDefeat(huaxiong);
    const resLu = triggerBridgeSwitchDefeat(lubu);

    expect(resHua).toEqual(huaxiong);
    expect(resHua.alive).toBe(true);
    expect(resHua.defeatedBy).toBeNull();

    expect(resLu).toEqual(lubu);
    expect(resLu.alive).toBe(true);
    expect(resLu.defeatedBy).toBeNull();
  });
});

describe('applyDiaoChanInteraction', () => {
  it('is a no-op when hero does not overlap Diao Chan or when already triggered', () => {
    const npc = makeDiaoChan(200, 180, false);
    const farHero = createHero('wei', 50, 180);
    const dz = createBoss('dongzhuo', 340, 176, 220, 420);

    const noOverlap = applyDiaoChanInteraction(npc, farHero, dz, true);
    expect(noOverlap.triggeredNow).toBe(false);
    expect(noOverlap.trueChainActivated).toBe(false);
    expect(noOverlap.npc.triggered).toBe(false);
    expect(noOverlap.hero.tier).toBe(1);
    expect(noOverlap.boss?.hp).toBe(6);

    const alreadyTriggeredNpc = makeDiaoChan(200, 180, true);
    const closeHero = createHero('wei', 202, 180);
    const alreadyDone = applyDiaoChanInteraction(alreadyTriggeredNpc, closeHero, dz, true);
    expect(alreadyDone.triggeredNow).toBe(false);
    expect(alreadyDone.hero.tier).toBe(1);
    expect(alreadyDone.boss?.hp).toBe(6);
  });

  it('grants Lv.3 beam_core on standard overlap (hasChainLetter = false) without weakening Dong Zhuo', () => {
    const npc = makeDiaoChan(200, 180, false);
    const hero = createHero('shu', 202, 180);
    const dz = createBoss('dongzhuo', 340, 176, 220, 420);

    const result = applyDiaoChanInteraction(npc, hero, dz, false);

    expect(result.triggeredNow).toBe(true);
    expect(result.trueChainActivated).toBe(false);
    expect(result.npc.triggered).toBe(true);
    expect(result.npc.trueChainActivated).toBe(false);
    expect(result.hero.tier).toBe(3);
    expect(result.boss?.hp).toBe(6);
    expect(result.boss?.stunTimer).toBe(0);
  });

  it('activates True Chain Stratagem (hasChainLetter = true): Lv.3 hero, Dong Zhuo HP 6 -> 4, stunTimer = 2.5', () => {
    const npc = makeDiaoChan(200, 180, false);
    const hero = createHero('wu', 202, 180);
    const dz = createBoss('dongzhuo', 340, 176, 220, 420);

    const result = applyDiaoChanInteraction(npc, hero, dz, true);

    expect(result.triggeredNow).toBe(true);
    expect(result.trueChainActivated).toBe(true);
    expect(result.npc.triggered).toBe(true);
    expect(result.npc.trueChainActivated).toBe(true);
    expect(result.hero.tier).toBe(3);
    expect(result.boss?.hp).toBe(6 - BOSS_TRUE_CHAIN_HP_REDUCTION);
    expect(result.boss?.hp).toBe(4);
    expect(result.boss?.stunTimer).toBe(BOSS_TRUE_CHAIN_STUN_DURATION);
    expect(result.boss?.stunTimer).toBe(2.5);
  });
});

describe('stepBoss', () => {
  it('is pure, guards zero/negative dt, and clamps dt to MAX_DT_CLAMP (0.1)', () => {
    const boss: BossState = {
      ...createBoss('huaxiong', 300, 180, 200, 420),
      invulnTimer: 0.4,
      attackTimer: 1.0,
    };
    const snapshot = structuredClone(boss);
    const idGen = makeIdGen();

    const zeroRes = stepBoss(boss, { x: 250, y: 180 }, 0, idGen);
    expect(boss).toEqual(snapshot);
    expect(zeroRes.boss).toEqual(snapshot);
    expect(zeroRes.projectile).toBeNull();

    const negRes = stepBoss(boss, { x: 250, y: 180 }, -0.05, idGen);
    expect(negRes.boss).toEqual(snapshot);
    expect(negRes.projectile).toBeNull();

    const hugeDtRes = stepBoss(boss, { x: 250, y: 180 }, 5.0, idGen);
    expect(hugeDtRes.boss.invulnTimer).toBeCloseTo(0.4 - MAX_DT_CLAMP, 5);
    expect(hugeDtRes.boss.attackTimer).toBeCloseTo(1.0 - MAX_DT_CLAMP, 5);
    expect(Math.abs(hugeDtRes.boss.x - boss.x)).toBeLessThanOrEqual(
      BOSS_SPECS.huaxiong.speed * MAX_DT_CLAMP + 1e-6,
    );
  });

  it('decrements stunTimer toward 0 while stunned without patrolling or firing projectiles', () => {
    let boss: BossState = {
      ...createBoss('dongzhuo', 320, 176, 220, 420),
      stunTimer: 0.25,
      attackTimer: 0,
    };
    const startX = boss.x;
    const idGen = makeIdGen();

    const step1 = stepBoss(boss, { x: 250, y: 176 }, 0.1, idGen);
    expect(step1.boss.stunTimer).toBeCloseTo(0.15, 5);
    expect(step1.boss.x).toBe(startX);
    expect(step1.projectile).toBeNull();

    const step2 = stepBoss(step1.boss, { x: 250, y: 176 }, 0.1, idGen);
    expect(step2.boss.stunTimer).toBeCloseTo(0.05, 5);
    expect(step2.boss.x).toBe(startX);
    expect(step2.projectile).toBeNull();

    const step3 = stepBoss(step2.boss, { x: 250, y: 176 }, 0.1, idGen);
    expect(step3.boss.stunTimer).toBe(0);
    expect(step3.boss.x).toBe(startX);
    expect(step3.projectile).toBeNull();

    // Next step after stun expires resumes activity
    const step4 = stepBoss(step3.boss, { x: 250, y: 176 }, 0.1, idGen);
    expect(step4.projectile).not.toBeNull();
  });

  it('patrols within [arenaMinX, arenaMaxX - boss.w], reverses at edges, aims facing toward heroPos.x, and fires enemy_fireball', () => {
    const idGen = makeIdGen('fb');
    let boss: BossState = {
      ...createBoss('lubu', 202, 180, 200, 260),
      vx: -BOSS_SPECS.lubu.speed,
      attackTimer: 0.05,
    };

    // Hero is to the right -> facing should aim right (1), and boss hits left edge (200) and reverses vx > 0
    const res1 = stepBoss(boss, { x: 300, y: 180 }, 0.1, idGen);
    expect(res1.boss.x).toBeGreaterThanOrEqual(boss.arenaMinX);
    expect(res1.boss.vx).toBeGreaterThan(0);
    expect(res1.boss.facing).toBe(1);
    expect(res1.projectile).not.toBeNull();
    expect(res1.projectile?.owner).toBe('enemy');
    expect(res1.projectile?.kind).toBe('enemy_fireball');
    expect(res1.projectile?.vx).toBeGreaterThan(0);
    expect(res1.projectile?.active).toBe(true);

    // Step repeatedly in 0.1s increments until boss reaches right edge (arenaMaxX - boss.w) and reverses
    let cur = res1.boss;
    let reversedAtRight = false;
    for (let i = 0; i < 20; i++) {
      const next = stepBoss(cur, { x: 180, y: 180 }, 0.1, idGen);
      expect(next.boss.x).toBeGreaterThanOrEqual(cur.arenaMinX);
      expect(next.boss.x).toBeLessThanOrEqual(cur.arenaMaxX - cur.w);
      expect(next.boss.facing).toBe(-1);
      if (next.boss.vx < 0) {
        reversedAtRight = true;
        break;
      }
      cur = next.boss;
    }
    expect(reversedAtRight).toBe(true);
  });

  it('uses 0.7x faster attack cooldown (1.12s) in Dong Zhuo Phase 2', () => {
    const idGen = makeIdGen('dz');
    const dzPhase1: BossState = {
      ...createBoss('dongzhuo', 340, 176, 220, 420),
      phase: 1,
      hp: 6,
      attackTimer: FIXED_DT / 2,
    };
    const resPhase1 = stepBoss(dzPhase1, { x: 240, y: 176 }, FIXED_DT, idGen);
    expect(resPhase1.projectile).not.toBeNull();
    expect(resPhase1.boss.attackTimer).toBeCloseTo(BOSS_SPECS.dongzhuo.attackCooldown, 5);

    const dzPhase2: BossState = {
      ...createBoss('dongzhuo', 340, 176, 220, 420),
      phase: 2,
      hp: 3,
      attackTimer: FIXED_DT / 2,
    };
    const resPhase2 = stepBoss(dzPhase2, { x: 240, y: 176 }, FIXED_DT, idGen);
    expect(resPhase2.projectile).not.toBeNull();
    expect(resPhase2.boss.attackTimer).toBeCloseTo(
      BOSS_SPECS.dongzhuo.attackCooldown * BOSS_PHASE2_COOLDOWN_MULTIPLIER,
      5,
    );
    expect(resPhase2.boss.attackTimer).toBeCloseTo(1.12, 5);
  });
});
