---
description: Project workflow rule pairing Elephant-Goldfish macro design with the Layer 2 Multi-Agent TDD execution loop.
---

# Project Development Workflow

1. **Macro Design:** Use Elephant-Goldfish (`egm-*` agents) for initial project design, major architecture changes, or new episodes.
2. **Everyday Execution (Features & Bug Fixes) — Layer 2 Mandatory Pre-Code Gate:**
   - **STOP & READ FIRST:** Before creating or editing *any* test or source file, you MUST call `read_file` on [multi-agent-tdd/SKILL.md](.agents/skills/multi-agent-tdd/SKILL.md) (never rely on memory).
   - **STOP & ANNOUNCE:** Before dispatching or coding, output a visible **Layer 2 Dispatch Block** stating:
     - **Track:** `Bug Fix`, `Normal Feature`, or `High-Risk / Complex` (with the exact trigger reason — any task touching physics/collision, companion trail logic, multi-touch input, boss/secret state contracts, offline PWA caching, or 3+ core files defaults to `High-Risk / Complex`).
     - **Role → Subagent → Model Mapping:** Exact `invoke_subagent` calls planned per [SKILL.md](.agents/skills/multi-agent-tdd/SKILL.md).
   - **Strict Role Separation (No Shortcuts):** Never write both tests and production implementation in the main conversation. Always dispatch separate subagents via `invoke_subagent` (Architect / Independent Test Designer for **Red** → separate Developer for **Green** with `tests/` strictly **read-only** → fresh-context read-only `research` Auditor on `High-Risk / Complex` tasks).
   - **Deterministic QA:** Confirm **Red** before Developer handoff and **Green** before final handoff (`npm test` + `npm run build`), and verify via `git diff tests/` that the Developer never modified or weakened test assertions.
   - **Catalog & Hygiene:** Always check and update [docs/testing/TEST_CATALOG.md](docs/testing/TEST_CATALOG.md), keep the game 100% offline with zero external network calls or copyrighted assets, and never commit hardcoded personal paths (`C:\Users\...`).
