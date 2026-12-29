import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultSaveData,
  hasAllSecrets,
  loadSaveData,
  persistSaveData,
  recordRouteClear,
  recordSecretFound,
} from '../src/engine/storage';
import { STORAGE_KEY, type SaveData } from '../src/engine/types';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    store,
  };
}

describe('createDefaultSaveData', () => {
  it('returns fresh non-shared object references on each call', () => {
    const a = createDefaultSaveData();
    const b = createDefaultSaveData();

    expect(a).toEqual({
      version: 1,
      routesCleared: { wei: false, shu: false, wu: false },
      stage4Unlocked: false,
      stage4Cleared: false,
      trueEndingUnlocked: false,
      secrets: {
        sevenStarBlade: false,
        imperialSeal: false,
        chainLetter: false,
      },
      highScore: 0,
      muted: false,
    });

    expect(a).not.toBe(b);
    expect(a.routesCleared).not.toBe(b.routesCleared);
    expect(a.secrets).not.toBe(b.secrets);

    a.routesCleared.wei = true;
    a.secrets.sevenStarBlade = true;
    expect(b.routesCleared.wei).toBe(false);
    expect(b.secrets.sevenStarBlade).toBe(false);
  });
});

describe('loadSaveData', () => {
  it('returns default save data when key is missing and reads STORAGE_KEY', () => {
    const storage = createMemoryStorage();
    const loaded = loadSaveData(storage);

    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEY);
    expect(loaded).toEqual(createDefaultSaveData());
  });

  it('returns default save data on malformed JSON', () => {
    const storage = createMemoryStorage({ [STORAGE_KEY]: '{invalid-json' });
    expect(loadSaveData(storage)).toEqual(createDefaultSaveData());
  });

  it('returns default save data on non-object JSON values (null, [], "abc")', () => {
    for (const raw of ['null', '[]', '"abc"', '42', 'true']) {
      const storage = createMemoryStorage({ [STORAGE_KEY]: raw });
      expect(loadSaveData(storage)).toEqual(createDefaultSaveData());
    }
  });

  it('returns default save data without throwing when storage.getItem throws', () => {
    const throwingStorage = {
      getItem: vi.fn(() => {
        throw new Error('SecurityError');
      }),
    };

    expect(() => loadSaveData(throwingStorage)).not.toThrow();
    expect(loadSaveData(throwingStorage)).toEqual(createDefaultSaveData());
  });

  it('sanitizes partial/legacy save objects and falls back on negative or non-finite highScore', () => {
    const partial = {
      routesCleared: { wei: true, shu: 'yes' },
      secrets: { imperialSeal: true },
      highScore: -500,
      muted: true,
    };
    const storageNeg = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(partial),
    });
    const loadedNeg = loadSaveData(storageNeg);

    expect(loadedNeg.version).toBe(1);
    expect(loadedNeg.routesCleared).toEqual({ wei: true, shu: false, wu: false });
    expect(loadedNeg.secrets).toEqual({
      sevenStarBlade: false,
      imperialSeal: true,
      chainLetter: false,
    });
    expect(loadedNeg.highScore).toBe(0);
    expect(loadedNeg.muted).toBe(true);

    const storageNaN = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({ highScore: 'not-a-number' }),
    });
    expect(loadSaveData(storageNaN).highScore).toBe(0);
  });

  it('heals derived stage4Unlocked so it cannot be true unless all 3 routes are cleared', () => {
    // Tampered save: stage4Unlocked=true with only 2 routes cleared -> healed to false
    const tampered = {
      version: 1,
      routesCleared: { wei: true, shu: true, wu: false },
      stage4Unlocked: true,
    };
    const storageTampered = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(tampered),
    });
    expect(loadSaveData(storageTampered).stage4Unlocked).toBe(false);

    // Out-of-sync save: all 3 routes cleared but stage4Unlocked=false -> healed to true
    const allCleared = {
      version: 1,
      routesCleared: { wei: true, shu: true, wu: true },
      stage4Unlocked: false,
    };
    const storageAllCleared = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(allCleared),
    });
    expect(loadSaveData(storageAllCleared).stage4Unlocked).toBe(true);
  });
});

describe('persistSaveData', () => {
  it('writes JSON to STORAGE_KEY', () => {
    const storage = createMemoryStorage();
    const data: SaveData = recordRouteClear(createDefaultSaveData(), 'wei', 1200);

    persistSaveData(data, storage);

    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(data));
    expect(loadSaveData(storage)).toEqual(data);
  });

  it('swallows QuotaExceededError without throwing', () => {
    const quotaError = new Error('QuotaExceededError');
    quotaError.name = 'QuotaExceededError';
    const throwingStorage = {
      setItem: vi.fn(() => {
        throw quotaError;
      }),
    };

    expect(() => persistSaveData(createDefaultSaveData(), throwingStorage)).not.toThrow();
    expect(throwingStorage.setItem).toHaveBeenCalledTimes(1);
  });
});

describe('recordRouteClear', () => {
  it('performs a pure immutable update and unlocks stage4Unlocked ONLY after all 3 routes are cleared', () => {
    const s0 = createDefaultSaveData();
    const s1 = recordRouteClear(s0, 'wei', 500);
    expect(s0.routesCleared.wei).toBe(false);
    expect(s0.highScore).toBe(0);
    expect(s1).not.toBe(s0);
    expect(s1.routesCleared).not.toBe(s0.routesCleared);
    expect(s1.routesCleared).toEqual({ wei: true, shu: false, wu: false });
    expect(s1.stage4Unlocked).toBe(false);

    const s2 = recordRouteClear(s1, 'shu', 800);
    expect(s2.routesCleared).toEqual({ wei: true, shu: true, wu: false });
    expect(s2.stage4Unlocked).toBe(false);

    const s3 = recordRouteClear(s2, 'wu', 1500);
    expect(s3.routesCleared).toEqual({ wei: true, shu: true, wu: true });
    expect(s3.stage4Unlocked).toBe(true);
    expect(s3.highScore).toBe(1500);
  });

  it('updates highScore monotonically and ignores lower, negative, or non-finite scores', () => {
    const s1 = recordRouteClear(createDefaultSaveData(), 'wei', 1000);
    expect(s1.highScore).toBe(1000);

    const s2 = recordRouteClear(s1, 'shu', 400);
    expect(s2.highScore).toBe(1000);

    const s3 = recordRouteClear(s2, 'wu', -250);
    expect(s3.highScore).toBe(1000);

    const s4 = recordRouteClear(s3, 'wei', Number.NaN);
    expect(s4.highScore).toBe(1000);

    const s5 = recordRouteClear(s4, 'wei', 2500);
    expect(s5.highScore).toBe(2500);
  });
});

describe('recordSecretFound & hasAllSecrets', () => {
  it('performs a pure immutable update and returns true for hasAllSecrets iff all 3 secrets are found', () => {
    const s0 = createDefaultSaveData();
    expect(hasAllSecrets(s0)).toBe(false);

    const s1 = recordSecretFound(s0, 'sevenStarBlade');
    expect(s0.secrets.sevenStarBlade).toBe(false);
    expect(s1).not.toBe(s0);
    expect(s1.secrets).not.toBe(s0.secrets);
    expect(s1.secrets.sevenStarBlade).toBe(true);
    expect(hasAllSecrets(s1)).toBe(false);

    const s2 = recordSecretFound(s1, 'imperialSeal');
    expect(hasAllSecrets(s2)).toBe(false);

    const s3 = recordSecretFound(s2, 'chainLetter');
    expect(s3.secrets).toEqual({
      sevenStarBlade: true,
      imperialSeal: true,
      chainLetter: true,
    });
    expect(hasAllSecrets(s3)).toBe(true);
  });
});
