---
name: multi-agent-tdd
description: >-
  Everyday multi-agent TDD execution loop for Mecha Three Kingdoms: Episode 1
  (paired with Elephant-Goldfish for macro design). Classifies the track
  (Bug Fix, Normal Feature, or High-Risk/Complex), assigns model/effort tiers
  per role, enforces Red-Green-Audit TDD with read-only tests for the Developer,
  runs deterministic vitest/tsc/vite checks, and updates docs/testing/TEST_CATALOG.md.
---

# Multi-Agent TDD Execution Loop

Use **Elephant-Goldfish (`egm-*`)** for macro/initial project design or new episodes.
Use **this skill** for all feature builds, enhancements, and bug fixes inside an approved design.

---

## 1. Track Classification (Decided Upfront by Receiver)

Before dispatching any subagent, the **Receiver (main conversation)** classifies the request, states the chosen track and reason to the user, and lets the user override if desired.

| Track | Triggers | Pipeline |
| --- | --- | --- |
| **Bug Fix** | Fixing broken or regressed existing behavior | Reuse existing tests + root-cause regression test (**Red**) → Developer (**Green**, `tests/` read-only) → Deterministic QA (`npm test` + `npm run build`) → `git diff tests/` check → Human playtest |
| **Normal Feature** | Single-module helpers, visual polish, audio tweaks | **Merged Architect & Test Author** (design + failing tests) → Confirm **Red** → Developer (**Green**, `tests/` read-only) → Deterministic QA → `git diff tests/` check → Human playtest |
| **High-Risk / Complex** | Physics/collision math, companion trail system, multi-touch input, boss/secret/true-ending state contracts, offline PWA caching, or changes spanning 3+ core files | **Architect** → **Independent Test Designer** (fresh context, failing tests) → Confirm **Red** → **Developer** (**Green**, `tests/` read-only) → **QA** (`npm test`, `npm run build`, optional browser playtest) → **Auditor** (fresh context, read-only diff review) → Receiver → Human playtest |

---

## 2. Role & Model/Effort Mapping

| Role | Subagent Type | Default `Model` | Bump Up When |
| --- | --- | --- | --- |
| **Receiver / Orchestrator** | Main conversation | `Gemini Neon (Medium)` | `Gemini Neon (High)` for tricky cross-module contracts |
| **Architect** *(or Merged Architect & Test Author)* | `self` (or read-only `research` for pure design) | `Gemini Neon (High)` | `Gemini Neon (XHigh)` for major engine refactors |
| **Independent Test Designer** *(High-Risk Track)* | `self` | `Gemini Neon (Medium)` | `Gemini Neon (High)` for complex physics/collision edge cases |
| **Developer / Implementer** | `self` | `Gemini Helium (Medium)` | `Gemini Helium (High)` for multi-file engine + renderer implementation |
| **QA / Test Runner** | Deterministic shell command (default) or `browser` | No LLM needed for `vitest`/`tsc`; `browser` for live mobile viewport check | — |
| **Auditor** *(High-Risk Track)* | `research` (read-only, fresh context) | `Gemini Neon (High)` | — |

---

## 3. Strict Operating Rules & Handoff Gates

1. **Read Actual Code & Test Catalog First:** Always inspect relevant files in `src/` and `docs/testing/TEST_CATALOG.md` before designing or writing tests.
2. **Single Shared Spec Contract:** Architect outputs a concise, verbatim contract (types/interfaces, physics constants, behavior, edge cases, non-goals) passed verbatim to both Test Designer and Developer.
3. **Strict Red → Green Separation (`tests/` Read-Only for Developer):**
   - Confirm failing tests (**Red**) before Developer handoff.
   - Developer **must not edit or weaken any file under `tests/`**. Verify via `git diff tests/`.
4. **Deterministic Verification Commands:**
   - Targeted suite: `npx vitest run tests/<file>.test.ts`
   - Full suite: `npm test`
   - Typecheck + offline PWA bundle: `npm run build`
5. **Update `docs/testing/TEST_CATALOG.md` Every Time:** Log every new test suite, test count, exact command, and bug-fix root cause.
6. **Offline & IP Hygiene Guardrails:**
   - Zero external runtime network calls (100% offline single-player PWA).
   - Zero copyrighted third-party names/assets; original Mecha Three Kingdoms IP only.
