# Episode 1 Resumable Milestone Roadmap

Designed so every milestone completes a full **Layer 2 Multi-Agent TDD** cycle, leaves `npm test` and `npm run build` **100% Green**, and ends with an atomic Git commit on `main`. If a 5-hour or weekly quota limit is reached, any new session can resume immediately by reading:
1. `docs/ROADMAP.md` (this file)
2. `.agents/MINUTES.md` (settled decisions & blockers)
3. `docs/testing/TEST_CATALOG.md` + `git log -n 5 --oneline`

---

## Milestones

- [x] **M0 — Repo, Git & Layer 2 TDD Scaffolding** (`ca4d645`)
  - Vite + TypeScript + Vitest + `vite-plugin-pwa`, `AGENTS.md`, `.agents/skills/multi-agent-tdd/SKILL.md`, `docs/testing/TEST_CATALOG.md`.

- [ ] **M1 — Dependencies, Shared Contract, Physics, Input & Save Storage** *(Track: High-Risk / Complex)*
  - Install dependencies (`npm install`).
  - Architect produces verbatim Spec Contract (`src/engine/types.ts`).
  - Red → Green → Audit for `physics.ts` (60Hz fixed step, X-then-Y AABB, variable jump, coyote time, jump buffer, moving platforms), `input.ts` (bounding-rect multi-touch + `touchcancel` + keyboard), `storage.ts` (3-route progress, 3 secret flags, high score, mute).
  - Exit Gate: `physics.test.ts` + `input.test.ts` Green, `git diff tests/` clean, committed to `main`.

- [ ] **M2 — 3-Faction Heroes, 2-Companion Trail & Enemy Combat** *(Track: High-Risk / Complex)*
  - Red → Green → Audit for `companions.ts` (14/28-frame Position Trail, custom companion attacks incl. Xiahou Dun arrow+eyeball & Huang Gai rigid steel whip, 8s shield-absorb respawn) and `entities.ts` (Cao Cao / Sun Jian / Liu Bei Lv.1–3 incl. Liu Bei giant earlobe whip, ceiling-safe upgrade, Yellow Turban & Xiliang Shield stomp/kick, power-ups).
  - Exit Gate: `companions.test.ts` + `entities.test.ts` Green, committed to `main`.

- [ ] **M3 — Bosses, 3 Secret Threads, 4-Stage Campaign & World Loop** *(Track: High-Risk / Complex)*
  - Red → Green → Audit for `boss.ts` (Hua Xiong 4HP, Lu Bu 5HP, Diao Chan Chain Stratagem NPC, Dong Zhuo 6HP + bridge switch), `level.ts`, `levels/campaign.ts` (Route 1 Wei + Seven-Star Blade, Route 2 Wu + Imperial Seal well, Route 3 Shu + Wang Yun Letter, Stage 4 Luoyang + True Ending), `world.ts` (`stepWorld()`).
  - Exit Gate: `boss.test.ts` + `world.test.ts` (incl. jump reachability) Green, committed to `main`.

- [ ] **M4 — Original Q-Version Pixel Sprites, Renderer & Handheld Mobile Shell** *(Track: Normal Feature)*
  - Implement `sprites.ts` (matching approved `character_design.md` v3), `renderer.ts` (HUD, Title, 3-Route Select, True Ending screens), `index.html`, `styles.css` (Portrait handheld + Landscape safe areas, `100dvh`), `main.ts`.
  - Exit Gate: `npm test` + `npm run build` Green, playable in browser, committed to `main`.

- [ ] **M5 — 8-bit Chiptune Audio & Offline PWA Assets** *(Track: Normal Feature)*
  - Implement `chiptune.ts` (iOS `touchend`/`click` AudioContext unlock, `currentTime` lookahead BGM, retro SFX, `visibilitychange` auto-pause) and generate real PNG PWA icons (`apple-touch-icon-180.png`, `icon-192.png`, `icon-512.png`).
  - Exit Gate: `npm test` + `npm run build` (Workbox SW generated) Green, committed to `main`.

- [ ] **M6 — Final Fresh-Context Audit & Live Mobile Viewport Playtest** *(Track: High-Risk Audit + QA)*
  - Fresh read-only `research` Auditor verifies `tests/` integrity, zero external network calls, and IP safety.
  - Live browser playtest (mobile portrait + desktop keyboard) verifying gameplay & Dong Zhuo showdown.
  - Exit Gate: Tag `v1.0.0-ep1` and hand off to user.

---

## Fast Resume Prompt (Copy-Paste in Any Future Session)
> Read `docs/ROADMAP.md`, `.agents/MINUTES.md`, `AGENTS.md`, and `docs/testing/TEST_CATALOG.md`, check `git log -n 5 --oneline`, and continue from the next unchecked milestone using the Layer 2 Multi-Agent TDD workflow.
