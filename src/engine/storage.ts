/**
 * Safe persistence, sanitization, and pure progression updates (M1 Contract).
 */

import {
  STORAGE_KEY,
  type FactionId,
  type SaveData,
  type SecretId,
} from './types';

export interface StorageReader {
  getItem(key: string): string | null;
}

export interface StorageWriter {
  setItem(key: string, value: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDefaultStorage(): Storage | undefined {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : undefined;
  } catch {
    return undefined;
  }
}

/** Return a fresh SaveData object with default values and no shared nested references. */
export function createDefaultSaveData(): SaveData {
  return {
    version: 1,
    routesCleared: {
      wei: false,
      shu: false,
      wu: false,
    },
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
  };
}

/** Load and sanitize SaveData from storage; falls back to defaults on any error or corruption. */
export function loadSaveData(storage?: StorageReader | null): SaveData {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return createDefaultSaveData();
  }

  let raw: string | null;
  try {
    raw = target.getItem(STORAGE_KEY);
  } catch {
    return createDefaultSaveData();
  }

  if (typeof raw !== 'string') {
    return createDefaultSaveData();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createDefaultSaveData();
  }

  if (!isRecord(parsed)) {
    return createDefaultSaveData();
  }

  const rawRoutes = isRecord(parsed.routesCleared) ? parsed.routesCleared : {};
  const routesCleared = {
    wei: rawRoutes.wei === true,
    shu: rawRoutes.shu === true,
    wu: rawRoutes.wu === true,
  };

  const rawSecrets = isRecord(parsed.secrets) ? parsed.secrets : {};
  const secrets = {
    sevenStarBlade: rawSecrets.sevenStarBlade === true,
    imperialSeal: rawSecrets.imperialSeal === true,
    chainLetter: rawSecrets.chainLetter === true,
  };

  const highScore =
    typeof parsed.highScore === 'number' &&
    Number.isFinite(parsed.highScore) &&
    parsed.highScore >= 0
      ? parsed.highScore
      : 0;

  return {
    version: 1,
    routesCleared,
    stage4Unlocked: routesCleared.wei && routesCleared.shu && routesCleared.wu,
    stage4Cleared: parsed.stage4Cleared === true,
    trueEndingUnlocked: parsed.trueEndingUnlocked === true,
    secrets,
    highScore,
    muted: parsed.muted === true,
  };
}

/** Persist SaveData as JSON to STORAGE_KEY, swallowing storage errors (e.g. QuotaExceededError). */
export function persistSaveData(
  data: SaveData,
  storage?: StorageWriter | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Intentionally swallowed to keep gameplay safe when storage is unavailable or full.
  }
}

/** Return a new SaveData with the route marked cleared, derived stage4Unlocked, and monotonic highScore. */
export function recordRouteClear(
  data: SaveData,
  route: FactionId,
  score: number,
): SaveData {
  const routesCleared = {
    ...data.routesCleared,
    [route]: true,
  };
  const stage4Unlocked =
    routesCleared.wei && routesCleared.shu && routesCleared.wu;
  const highScore =
    typeof score === 'number' && Number.isFinite(score) && score > data.highScore
      ? score
      : data.highScore;

  return {
    ...data,
    routesCleared,
    stage4Unlocked,
    secrets: { ...data.secrets },
    highScore,
  };
}

/** Return a new SaveData with the specified secret marked found. */
export function recordSecretFound(data: SaveData, secret: SecretId): SaveData {
  return {
    ...data,
    routesCleared: { ...data.routesCleared },
    secrets: {
      ...data.secrets,
      [secret]: true,
    },
  };
}

/** Return true iff all three secrets have been collected. */
export function hasAllSecrets(data: SaveData): boolean {
  return (
    data.secrets.sevenStarBlade &&
    data.secrets.imperialSeal &&
    data.secrets.chainLetter
  );
}
