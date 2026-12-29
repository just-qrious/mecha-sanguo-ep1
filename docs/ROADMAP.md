# Episode 1 Resumable Milestone Roadmap

Designed so every milestone completes a full **Layer 2 Multi-Agent TDD** cycle, leaves `npm test` and `npm run build` **100% Green**, and ends with an atomic Git commit on `main`. If a 5-hour or weekly quota limit is reached, any new session can resume immediately by reading:
1. `docs/ROADMAP.md` (this file)
2. `.agents/MINUTES.md` (settled decisions & blockers)
3. `docs/testing/TEST_CATALOG.md` + `git log -n 5 --oneline`

---

## Milestones

- [x] **M0 — Repo, Git & Layer 2 TDD Scaffolding** (`ca4d645`)
  - Vite + TypeScript + Vitest + `vite-plugin-pwa`, `AGENTS.md`, `.agents/skills/multi-agent-tdd/SKILL.md`, `docs/testing/TEST_CATALOG.md`.

- [x] **M1 — Dependencies, Shared Contract, Physics, Input & Save Storage** *(Track: High-Risk / Complex — 54/54 tests Green, Auditor PASS WITH NOTES)*
  - Installed dependencies (`npm install` via `NODE_OPTIONS=--use-system-ca`).
  - Architect produced verbatim Spec Contract (`src/engine/types.ts`).
  - Red → Green → Audit for `physics.ts`, `input.ts`, `storage.ts` (`physics.test.ts` 34, `input.test.ts` 8, `storage.test.ts` 12).
  - Exit Gate: 54/54 tests Green, `tsc --noEmit` 0 errors, Auditor PASS WITH NOTES, committed to `main`.

- [x] **M2 — 3-Faction Heroes, 2-Companion Trail & Enemy Combat** *(Track: High-Risk / Complex — 91/91 tests Green, Auditor PASS)*
  - Red → Green → Audit for `src/game/gameTypes.ts`, `src/game/companions.ts` (14/28-frame Position Trail, 6 signature companion attacks incl. Xiahou Dun arrow+eyeball & Huang Gai rigid steel whip, 8s shield-absorb respawn with `TIMER_EPS = 1e-9`), and `src/game/entities.ts` (Cao Cao / Sun Jian / Liu Bei Lv.1–3 incl. Liu Bei giant earlobe whip, ceiling-safe upgrade, 5-step damage priority, Yellow Turban & Xiliang Shield stomp/kick/sweep).
  - Exit Gate: `companions.test.ts` (11/11) + `entities.test.ts` (26/26) + M1 (54/54) = 91/91 Green, Auditor PASS, committed to `main`.

- [x] **M3 — Bosses, 3 Secret Threads, 4-Stage Campaign & World Loop** *(Track: High-Risk / Complex — 123/123 tests Green, Auditor PASS WITH NOTES)*
  - Red → Green → Audit for `src/game/worldTypes.ts`, `src/game/boss.ts` (Hua Xiong 4HP, Lu Bu 5HP, Diao Chan Chain Stratagem NPC, Dong Zhuo 6HP 2-phase + bridge switch), `src/game/level.ts`, `src/game/levels/campaign.ts` (Route 1 Wei + Seven-Star Blade, Route 2 Wu + Imperial Seal well, Route 3 Shu + Wang Yun Letter, Stage 4 Luoyang + True Ending), and `src/game/world.ts` (`stepWorld()`).
  - Exit Gate: `boss.test.ts` (16/16) + `world.test.ts` (16/16, incl. jump reachability) + M1/M2 (91/91) = 123/123 Green, Auditor PASS WITH NOTES, committed to `main`.

- [x] **M4 — Original Q-Version Pixel Sprites, Renderer & Handheld Mobile Shell** *(Track: Normal Feature — 135/135 tests Green, Vite+PWA build 21.3 kB gzipped)*
  - Implemented `src/render/sprites.ts`, `src/render/renderer.ts`, `index.html`, `src/styles.css` (Portrait handheld + Landscape safe areas, `100dvh`), and `src/main.ts` (multi-touch + keyboard + `visibilitychange` auto-pause + offline save persistence).
  - Exit Gate: `npm test` (135/135) + `npm run build` (0 errors, Workbox SW generated) Green, `git diff tests/` clean, committed to `main`.

- [x] **M5 — 8-bit Chiptune Audio & Offline PWA Assets** *(Track: Normal Feature — 145/145 tests Green, 89.85 KiB offline PWA precache)*
  - Implemented `src/audio/chiptune.ts` (iOS `touchend`/`click` unlock, `AudioContext.currentTime` 64-step pentatonic lookahead BGM, 12 procedural 8-bit SFX, `visibilitychange` suspend/resume), wired into `src/main.ts`, and generated 3 original pixel-art PNG PWA icons (`public/apple-touch-icon-180.png`, `public/icon-192.png`, `public/icon-512.png`).
  - Exit Gate: `npm test` (145/145) + `npm run build` (Workbox SW precaches 11 entries incl. all 3 PNGs) Green, `git diff tests/` clean, committed to `main`.

- [x] **M6 — Final Fresh-Context Audit & Release Verification** *(Track: High-Risk Audit + QA — All Blockers Resolved, 145/145 Green, Tagged `v1.0.0-ep1`)*
  - Fresh read-only `research` Auditor verified 100% offline zero-egress, 145/145 test integrity, and caught 2 real pre-release blockers (`FAMICOM` trademark in header + `preventDefault` blocking `.utility-bar` Mute/Pause clicks on mobile touchscreens) — both resolved and verified with `npm test` + `npm run build`.
  - *(Note: Automated Chrome remote-debugging playtest was skipped because `DevToolsActivePort` is not enabled on the host browser; ready for direct human playtest via `npm run dev` or `npm run preview`.)*
  - Exit Gate: 145/145 tests Green, production PWA build 0 errors, tagged `v1.0.0-ep1` on `main`.

---

## Fast Resume Prompt (Copy-Paste in Any Future Session)
> Read `docs/ROADMAP.md`, `.agents/MINUTES.md`, `AGENTS.md`, and `docs/testing/TEST_CATALOG.md`, check `git log -n 5 --oneline`, and continue from the next unchecked milestone using the Layer 2 Multi-Agent TDD workflow.
