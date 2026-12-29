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
| [tests/companions.test.ts](../../tests/companions.test.ts) | 11 tests — `createCompanionSquad` (3 factions, 29-frame trail, initial timers), `stepCompanionSquad` (purity, zero-dt guard, 14/28-frame lag & facing, cooldown decay, 8.0s respawn & trail snap), `triggerCompanionAttacks` (slot order, signature projectiles, cooldown/inactive skips), `tryAbsorbDamageWithCompanion` (tail-first absorption) | Green (11/11) |
| [tests/entities.test.ts](../../tests/entities.test.ts) | 26 tests — `createHero` (3 factions, Lv.1 hitbox, options), `applyHeroPowerUp` (orbs & 49→50 rollover, jade/beam cores, low-ceiling Cases 2 & 3, dead guard), `applyHeroDamage` (strict 5-step priority order), `triggerHeroAttack` (earlobe whip, sword slash, Lv.3 beam wave, sevenStarBoost, cooldown/dead guards), `resolveHeroEnemyCollision` (stomp, shell_idle, kick, hero_hurt), `stepSlidingShellVsEnemies` (shell sweep & guards) | Green (26/26) |
| [tests/boss.test.ts](../../tests/boss.test.ts) | 16 tests — `createBoss` (Hua Xiong 4HP/2000pts, Lu Bu 5HP/3000pts, Dong Zhuo 6HP/5000pts), `damageBoss` (purity, 0.4s invuln, guards, Dong Zhuo Phase 2 at ≤3 HP, combat defeat), `triggerBridgeSwitchDefeat` (Dong Zhuo only), `applyDiaoChanInteraction` (no-op guards, standard Lv.3 upgrade, True Chain Stratagem HP 6→4 + 2.5s stun), `stepBoss` (purity, dt clamping, stun freeze, arena patrol & edge reversal, facing aim, fireball, Phase 2 1.12s cooldown) | Green (16/16) |
| [tests/world.test.ts](../../tests/world.test.ts) | 16 tests — `parseLevel` (15-row/uniform/ASCII validation, OOB Empty), `shouldWakeEnemy` (`cameraX + 426 + 32`), `computeCameraX` (smooth follow, clamping, `arenaLockX`), `getMaxJumpReachTiles` (`{3, 6}`), `CAMPAIGN_STAGES` (all 4 stages parse, valid `heroStart`, required landmarks/secrets, unbridged pitfall reachability ≤6), `createInitialWorldState`, `startStage` (Stage 4 lock & unlocked secret perks), `togglePause`, `stepWorld` (purity, non-playing no-op, InvisibleSecretBlock reveal & `sevenStarBlade` pickup, Lava respawn & pitfall `game_over`, `route_wei` Flagpole clear, `stage4_luoyang` BridgeSwitch `victory_normal` & `victory_true`) | Green (16/16) |
| [tests/renderer.test.ts](../../tests/renderer.test.ts) | 12 tests — `getCharacterPalette` (all 13 named characters with distinct valid hex palettes & Guan Yu crimson face), `drawHeroSprite` (Lv.1 Liu Bei earlobe whip arc during attack, Lv.1/Lv.2/Lv.3 beam wings across all 3 leaders & facings, dead hero skip), `drawCompanionSprite` (all 6 active companions, inactive skip), `drawEnemySprite` (all 3 kinds + shell states, dead skip), `drawBossSprite` (all 3 bosses + Dong Zhuo Phase 2 & stunned, dead skip), `drawDiaoChanSprite` (standard & trueChainActivated), `getThemePalette` (all 4 `StageTheme`s), `renderWorld` (`imageSmoothingEnabled = false`, all 8 `GameScreen`s, `'playing'` tiles/entities/HUD score+lives+secrets, Boss HP bar live vs defeated/absent, Stage 4 Diao Chan NPC visibility across ticks) | Green (12/12) |
| [tests/chiptune.test.ts](../../tests/chiptune.test.ts) | 10 tests — `ChiptuneEngine` / `createChiptuneEngine` (safe no-op when `AudioContext` unavailable or throws, lazy `unlockOnGesture` + `suspended`/`interrupted` resume, procedural 8-bit SFX for all 12 `WorldEvent`s, muted silence & `setMuted` BGM/SFX toggle, `suspendOnHide` & `resumeOnReturn` respecting mute, `startBgm` + `tickBgmScheduler` lookahead anchored to `ctx.currentTime` without double-scheduling, 8-bar 64-step pentatonic melody wrap-around, `stopBgm` & `dispose` interval cleanup) | Green (10/10) |

## Regression Log

| Date | Issue / Bug | Root Cause | Regression Test Added |
| :--- | :--- | :--- | :--- |
| — | — | — | — |
