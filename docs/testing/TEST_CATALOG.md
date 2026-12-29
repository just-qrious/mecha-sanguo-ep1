# Test Catalog — Mecha Three Kingdoms: Episode 1

## Commands
- Full unit test suite: `npm test`
- Single test file: `npx vitest run tests/<file>.test.ts`
- Typecheck + production PWA build: `npm run build`

## Active Test Suites

| Suite File | Coverage Scope | Status |
| :--- | :--- | :--- |
| [tests/physics.test.ts](../../tests/physics.test.ts) | 34 tests — `clampDt`, `aabbOverlap`, `stepPhysicsBody` (purity, horizontal/sprint, X-then-Y collision, solid/non-solid tiles, jump cut, coyote time, jump buffer, moving platforms, ceiling bump, `InvisibleSecretBlock`) | Green (34/34) |
| [tests/input.test.ts](../../tests/input.test.ts) | 8 tests — `resolveTouchesToInput` (single/multi-touch, half-open boundary slide, empty release, non-finite coords), `mergeInputs` (OR merge, rising-edge press, keyboard-touch handoff) | Green (8/8) |
| [tests/storage.test.ts](../../tests/storage.test.ts) | 12 tests — `createDefaultSaveData`, `loadSaveData` (sanitization, malformed/non-object JSON, throwing storage, derived `stage4Unlocked` healing), `persistSaveData` (QuotaExceededError), `recordRouteClear`, `recordSecretFound`, `hasAllSecrets` | Green (12/12) |

## Regression Log

| Date | Issue / Bug | Root Cause | Regression Test Added |
| :--- | :--- | :--- | :--- |
| — | — | — | — |
