# AI-Powered Workflow Story — Building TELL with an AI agent and JetBrains WebStorm

This is an honest account of how TELL was researched, built, tested and reviewed for the Cloud9 × JetBrains: Sky's The Limit Hackathon 2026. It is written for the **Best AI-Powered Workflow Story** bonus prize and for any judge checking the JetBrains requirement.

## 1. What was actually used (read this first)

| Tool | Used? | What it did |
|---|---|---|
| **JetBrains WebStorm 2026.3.2** | **Yes** | Real headless inspections through `/Applications/WebStorm.app/Contents/bin/inspect.sh` with the committed profile `.idea/inspectionProfiles/TELL_Strict.xml`; project, module, VCS and npm run configuration files are committed under `.idea/` and `tell-booth-duel.iml`. Full evidence: [`docs/JETBRAINS.md`](docs/JETBRAINS.md). |
| **An AI coding agent** (OpenCode agent harness, DeepSeek V4.1 Flash) | **Yes** | Research synthesis, product strategy, implementation, test writing, browser QA scripts and documentation, working from the user's brief. |
| **Parallel AI research/QA subagents** | **Yes** | Five research agents (VALORANT tools, LoL tools/rules, booth-game research, 2026 competitors, 2025 winners) and one independent reviewer agent (Arena review). |
| **JetBrains Junie, JetBrains Air, Rider, AI Assistant** | **No** | No authenticated JetBrains AI license was available in the build environment. No `.junie/` or `.air/` folders exist and no Junie/Air/Rider screenshots are claimed. The trial codes offered by the hackathon require the registrant's JetBrains account. |

> **Bonus eligibility caveat, stated plainly:** the AI coding agents were not JetBrains AI products. The eligible JetBrains tool actually used is **WebStorm** (inspections + project configuration). The workflow below is genuine; if you need Junie/Air usage specifically, this entry does not claim it. Adding a Junie pass is an easy follow-up for the account holder (see §7).

---

## 2. The workflow in one picture

```
User brief
   │
   ├─► 5 parallel research subagents ──► research/*.md (external tools, rules, 2026 entries, 2025 winners, booth data)
   │        │
   │        ▼
   ├─► Coding agent: synthesize deliverables 01–06, score categories, choose Category 3
   │        │
   │        ▼
   ├─► Concept simulation (Python, then TypeScript) ──► reject first concept, design TELL, tune bots
   │        │
   │        ▼
   ├─► Coding agent: build engine → tests → bots → store/leaderboards/live bus → screens → PWA
   │        │        ▲
   │        │        └── real-browser Playwright screenshots + scripted flows (visual QA loop)
   │        ▼
   ├─► WebStorm headless inspection (run 1) ──► triage 74 findings ──► fix real issues ──► inspect (run 2+) ──► triage
   │        │
   │        ▼
   └─► Independent Arena review subagent ──► fix P0/P1 ──► regression tests ──► final WebStorm inspection ──► ship
```

---

## 3. Real prompts used in this build

**Research subagent (Category 1 external tools) — excerpt:**

> "You are a competitive research analyst for a hackathon team entering the Cloud9 x JetBrains 'Sky's The Limit' Hackathon 2026, Category 1 … Research EXISTING external VALORANT analytics/scouting tools … For EACH tool: record name, URL, what it actually does (only what is verifiable from its site/docs/screenshots/reviews) … Mark anything you could NOT verify as 'unverified'. Use websearch and webfetch … Do not invent features."

**Research subagent (LoL rules) — excerpt:**

> "Using official/publisher sources (LoL Esports, Riot, Leaguepedia, Liquipedia), document as precisely as possible: What Fearless Draft is, when it was adopted in each major region … Exactly which champions become unavailable … Differences between 'Fearless' and 'Hard Fearless' … Cite exact URLs. If a rule detail cannot be verified, say so explicitly."

**Coding-agent instruction (from the user's brief) — excerpt:**

> "Research all three categories, identify the strongest winning opportunity, develop a differentiated product, implement it, independently review it, and prepare a complete Devpost submission … Never invent statistics, test results or competitor weaknesses … Do not claim deployment or submission success until actually verified."

**What the coding agent was asked to do, task by task (summary of the actual work):**

- Convert the researched rules (e.g., LCS 2026 Rulebook V2.2 §9.4, LEC 2026 Rulebook v3.1 §6.9.1) into product decisions, then design a game that fills a verified gap.
- Implement a deterministic engine and prove it with tests before building UI.
- Simulate the game with scripted policies to detect degenerate strategies.
- Build the UI, check it in a real browser via screenshots, fix what looked wrong, repeat.
- Write Playwright tests that drive the production build, including an offline reload.
- Keep every claim traceable to a command output, test name, or source URL.

**Independent reviewer prompt (Arena review) — excerpt:**

> "Act as an independent hackathon judge and senior engineering reviewer. Do not defend the implementation; find weaknesses aggressively. Score Technical Implementation, Design, Potential Impact, Quality of the Idea and Presentation out of 20 each. Check whether the product actually solves the stated problem, whether data/visuals are accurate, whether it is differentiated, whether JetBrains compliance is demonstrable, and whether the demo can be reproduced. List defects by severity P0–P3."

---

## 4. Where AI clearly helped

| Phase | AI contribution | Measured outcome |
|---|---|---|
| **Research** | Five parallel subagents read official pages, vendor sites, GitHub READMEs and Devpost snippets. They produced 5 evidence files with source URLs and explicit "unverified" labels. | Found 50+ current 2026 entrant signals and the 2025 winner breakdown (7 winners, 178/180 gallery entries). Verified Fearless/First Selection rules. Confirmed that the 2026 gallery was not yet published. |
| **Concept testing** | Implemented the first idea (a charge-and-tug duel) as a simulator. | Simulation showed matches were low-scoring, near-ties decided by floating-point noise and no knockouts. A broader competitor search found strong existing 2P and second-screen entries (SKYLINE OVERDRIVE, SKYLIMIT: Duel Dash, booth-rush, FEARLESS: Draft Arcade), so the concept was replaced with TELL before any product code was written. |
| **Bot engineering** | Implemented a context-Markov scouting bot and a balance simulator. | A simulation labeling bug (attributing the wrong opponent action to the context) was caught because a "scout" bot was losing to a naive counter policy; after the fix the bot's strength matched the design. Final simulation: The House wins 99.2% vs a pure counter-last policy but loses 69.8% (player win rate) to mixed play. |
| **Implementation** | Pure engine + bots first, then UI; tests alongside each module. | 113 unit/component tests + 9 Playwright E2E tests passing. Domain coverage 91% statements / 87% branches. |
| **Visual QA** | Scripted Playwright screenshots of every screen in a real Chromium build. | Caught a real invisible-UI bug: JS referenced `--strike` / `--charge` / `--guard` while Tailwind v4 generated `--color-strike` etc., so action tiles rendered with no background or border. Also caught a broken Ops tip layout, and that `vite preview` had base `/` because `command === 'serve'` during preview — the production preview loaded a blank page until `isPreview` was handled. |
| **JetBrains loop** | Ran WebStorm headless inspections after major milestones; triaged every finding. | First run: 74 findings across 15 inspection types. Real issues fixed (see §5). Final run after fixes and docs: see `docs/JETBRAINS.md` for the exact table. |

---

## 5. What WebStorm actually caught

The first WebStorm `inspect.sh` run (strict profile, JSON output) reported **74 problems across 15 inspection types**. Triage separated real defects from false positives. Real issues that were fixed:

| Finding | File | Fix |
|---|---|---|
| Unused assignments / dead initializer in a test | `src/game/engine.test.ts:317` | Removed the dead `big` variable; the test now compares one big step with many small steps directly. |
| Redundant initializer `let coarse = false` | `DuelScreen.tsx:407`, `LadderScreen.tsx:561` | `let coarse: boolean` with explicit try/catch assignment. |
| Redundant local variable `nextResults` | `LadderScreen.tsx:224` | Assigned directly to the ref. |
| Unnecessary `continue` | `engine.ts:292` | Removed. |
| Unused exports/functions: `DUEL_SECONDS_OPTIONS`, `chooseLeftMs`, `counters`, `CYCLE_SHORT`, `CYCLE_COMPACT`, `SOLO_KEYS`, `playerLabel`, `PlayIcon`, `RulesButton`, `InfoIcon`, `OPS_DEFAULTS`, unused `isEnabled` | `rules.ts`, `engine.ts`, `bots.ts`, `icons.tsx`, `rules.tsx`, `sfx.ts`, `OpsScreen.tsx` | Deleted. |
| Deprecated `FormEvent` in React 19.3 types (4 occurrences) | `DuelScreen.tsx`, `LadderScreen.tsx` | Replaced with inline form submit handlers; types inferred. |
| CSS: font stacks without generic fallback (9 places) | `src/index.css` | Added `ui-sans-serif, system-ui, sans-serif` / `ui-monospace, SFMono-Regular, Menlo, monospace` fallbacks. |
| CSS: `1.5px` border | `src/index.css` | Changed to `2px`. |
| CSS: unresolved `--dur` / `--delay` custom properties | `src/index.css` | Defined defaults on `.sky-star`. |
| CSS: unused selectors and keyframes (`panel-soft`, `badge-p2`, `drift`, `draw-card`, `spin-slow`) | `src/index.css` | Removed. |
| **A regression introduced while adding inspection-suppression comments split `.reveal-card.is-loser` into invalid CSS** | `src/index.css` | WebStorm's `CssMissingComma` flagged it immediately; selector restored and verified with tests/screenshots. |
| Tooling: leftover exploratory scripts (`explore*.mjs`, `check-prod.mjs`) polluted inspection with 80+ JS unresolved-reference warnings | `scripts/` | Removed; the icon generator was rewritten as typed TypeScript (`scripts/make-icons.ts`). |
| Grazie style/grammar findings in code comments and UI copy (US spelling: synthesised → synthesized, colour → color, centre → center; wording) | various | Fixed. |

Remaining findings in the final run are triaged as false positives or intentional in `docs/JETBRAINS.md`: generated HTML inside `scripts/make-icons.ts` being parsed as CSS, Tailwind classes applied through JS strings being reported as unused CSS, runtime icon paths under `public/` not resolved by the IDE, and Vite's ambient type references. Raw JSON reports are committed under `docs/jetbrains/reports/`.

---

## 6. Where AI got it wrong (and what caught it)

Honesty is part of the workflow. Examples from this build:

1. **A wrong key mapping in an E2E test.** I wrote `KeyD` for "P2 Guard" in a test; P2's Guard is `KeyL` (`KeyD` is P1's Guard). The failing assertion caught the test error, not an app bug.
2. **A privacy test that asserted the wrong thing.** It checked that the arena text did not contain "GUARD" after a hidden pick, but the arena always shows the cycle "GUARD beats STRIKE". The assertion was replaced with a before/after text comparison, a locked-state privacy check and the correctness check.
3. **A sanitization bug found by an E2E test.** `maxLength={3}` on the initials inputs truncated "a-c-e!" to "a-c" before the sanitizer ran, producing "AC". The inputs now allow more raw characters and the sanitizer enforces A–Z/0–9 and 3 characters.
4. **Preview base misconfiguration.** `vite preview` runs with `command === 'serve'`, so the config set `base` to `/` while the built HTML used `/tell-booth-duel/`. The Playwright run produced a blank page; the fix was to check `isPreview` and use the production base for both build and preview. (A stale preview server had also cached the old asset list — also diagnosed from the blank-page evidence.)
5. **Simulation mistakes.** The first tug-of-war model didn't seed the first re-hold threshold (every match drew at 0–0) and later did not model release reaction time (no burnouts). Both were caught by reading the simulation output rather than trusting the code. The scout bot's count labeling was off by one round and was caught when it lost to a simple policy.
6. **Suppression comments broke CSS.** Adding `/* noinspection */` between `.reveal-card` and `.is-loser` split a compound selector. WebStorm flagged it as `CssMissingComma`; it was fixed and re-tested.

No AI-generated performance claim, user number or event metric was accepted without a command output behind it.

---

## 7. If the account holder wants to add Junie or JetBrains Air

These are optional, honest follow-ups that would strengthen the bonus entry and take very little time:

1. Open the repository in WebStorm with the hackathon's JetBrains AI trial active.
2. Ask **Junie** to review the pure engine (`src/game/engine.ts`, `src/game/bots.ts`) for edge cases and add tests, then commit the real `.junie/` folder and a short transcript/screenshot.
3. Or use **JetBrains Air** in the IDE to run a second-opinion review alongside the existing tests.
4. Append the real session to this file and the repo. Do not fabricate `.junie`/`.air` files.

The current repository deliberately contains no such folder because those tools were not run here.

---

## 8. Reproducing the evidence

```bash
npm install
npm test               # 113 unit + component tests
npm run test:coverage  # domain coverage, thresholds enforced
npm run build          # type-check + production PWA build
npm run test:e2e       # 9 Playwright tests against the production preview (offline included)
npm run sim            # balance simulation used to tune the bots
npm run shots          # regenerates docs/screenshots from the running preview

# JetBrains WebStorm 2026.3.2 headless inspection
/Applications/WebStorm.app/Contents/bin/inspect.sh "$PWD" \
  "$PWD/.idea/inspectionProfiles/TELL_Strict.xml" /tmp/tell-inspect -v2 -format json
```

Direct link to this file in the public repository: `https://github.com/chintanonweb/tell-booth-duel/blob/main/AI_SHOWCASE.md` (same content is in the repository root as `AI_SHOWCASE.md`).
