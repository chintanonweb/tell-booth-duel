# TELL — Test & Validation Record

**Last verified:** 27 December 2026 · **Build:** production (`npm run build`) · **Browser for E2E:** Chromium (Playwright 1.66 headless shell)

Run everything yourself:

```bash
npm install
npm test
npm run test:coverage
npm run build
npx playwright install chromium   # first time only
npm run test:e2e
npm run sim
```

---

## 1. Unit and component tests — 113 passing

| File | Tests | What it proves |
|---|---:|---|
| `src/game/rules.test.ts` | 9 | Dominance cycle (every move beats exactly one and loses to one), counter inverse, no self-beat, index helpers, key mappings for P1/P2/solo, outcome copy. |
| `src/game/engine.test.ts` | 30 | Config clamping; selection privacy (one pick keeps `choose` phase, no `locked` until both); changing your mind; lock beat timing; auto-fill with previous action or GUARD; TELL +2, READ +2, CLASH clearing armed, switch-move only +1; early target end; leader at the time cap; tied cap → sudden death; decisive sudden-death round; 3-clash draw; determinism (one big step vs many small steps); ended idempotence; zero/NaN dt safety. |
| `src/game/bots.test.ts` | 20 | Seeded RNG; bot factory; Rookie legality/delay/win-rate bounds; Analyst counters armed/last moves and explores; House prior, no look-ahead, adaptation against counter-last (player win < 15%, call accuracy > 60%), random player 25–55% at first to 4, mixed play > 55% player win; tell analyzer counts and evidence thresholds; no invalid tells from real simulated matches. |
| `src/game/ladder.test.ts` | 8 | Three stages Rookie 2 / Analyst 3 / The House 4, caps, config builder, stage errors, run summary (all clear, stop at first loss, 0 clear, empty, negative duration guard). |
| `src/analytics/leaderboards.test.ts` | 10 | Duelist ranking (wins, win rate, name), both players counted, same-initials edge, draws/ladders/day filters, blank-name defaults; Ladder best-run per player and sorting; Ops stats, unique players, average duel time, peak hour; recent matches order; formatting. |
| `src/store/booth.test.ts` | 16 | Sanitizers (initials, queue names, PIN), settings normalization, date/duration formatting; crown create/extend/change/corruption; queue add/dedupe/cap/remove; duel/ladder record builders; CSV escaping and formula-injection neutralization; memory store CRUD; real IndexedDB CRUD under `fake-indexeddb` (ids, day filter, clear day/all, KV); memory fallback when `indexedDB` is absent. |
| `src/live/bus.test.ts` | 5 | `buildLiveMatch` never includes unrevealed choices (choose, locked), only exposes them after reveal; includes scores/timers/stage data; sudden death timer; message validation/rejection; storage-event fallback delivery, unrelated keys ignored, duplicate message ids dropped, unsubscribe. |
| `src/components/ui.test.tsx` | 15 | Accessible score pips, TELL badge, player panel states; ActionPad pointer + keyboard paths, disabled behavior, no double-fire; Arena choose/locked/reveal/READ/CLASH rendering; RulesStrip a11y label; RulesModal dialog focus, Escape, backdrop click, close; AttractScreen Crown/top-duelist/vacant states and callbacks; ModeScreen callbacks and 25 s idle auto-return with activity reset (fake timers). |

**Coverage (domain modules: `src/game`, `src/analytics`, `src/store`, `src/live`):**

| Statements | Branches | Functions | Lines |
|---:|---:|---:|---:|
| 91.65% | 87.36% | 89.65% | 92.86% |

Thresholds enforced in `vitest.config.ts`: lines ≥ 80, statements ≥ 80, functions ≥ 80, branches ≥ 75.

**Bots test note:** statistical tests use 200–400 seeded matches per pairing, so they are deterministic and run in well under a second. The simulation assertions are tolerance bands around the designed skill ladder, not brittle exact rates.

---

## 2. End-to-end tests — 9 passing against the production build

Command: `npm run test:e2e` (Playwright starts `npm run preview` at `http://localhost:4173/tell-booth-duel/`; `webServer` is `npm run preview`; the suite runs single-worker, fresh browser context per test).

| # | Scenario | Key assertions |
|---:|---|---|
| 1 | Attract → mode → duel, TELL stakes, initials, Crown, persistence | Space/Enter/Escape navigation; `1` shortcut; 4-round scripted duel scoring WIN → READ(P2) → READ(P1) → TELL(P1) → 5–2; armed badges; pip aria labels; sanitizer turns `a-c-e!` into `ACE`; mode screen and attract show `ACE · REIGN ×1`. |
| 2 | Save + rematch via keyboard, reign extension | Enter inside initials submits and rematches; result clears; second win by same initials → `REIGN ×2`; Esc on result saves and returns to menu. |
| 3 | Selection privacy on the game screen | P1 pick shows LOCKED on P1 while P2 still CHOOSING; arena text identical before/after hidden picks; switching picks before lock works; Arena has no reveal cards/callout in locked beat. |
| 4 | Board mirror + persistence | Board shows CHOOSING IN SECRET and zero callouts while picks are hidden; score and outcome appear only at reveal; score hits 5; board shows MATCH OVER; after saving `IVY`/`JON` the board shows Crown `IVY · REIGN ×1`, duelists `IVY 1W` and `JON`; reloading the board keeps the state. |
| 5 | Ops console | Wrong PIN rejected; default PIN 9000 unlocks; queue add/dedupe; board Next-up sync; duel-length/sound/auto-reset/range settings live-sync (board header switches to ALL-TIME); a real match played in another tab appears automatically in Ops; CSV download contains the match row; Crown reset and today reset require two clicks and propagate to the board; settings survive an Ops reload. |
| 6 | Solo Ladder | Rookie intro screenshot; a full run using a counter-last policy until a natural end (passed in ~20 s of game time); summary title, biggest tell, scout report; initials saved; board Ladder row appears only when at least one stage was cleared (`data-cleared`). |
| 7 | Tablet + touch | 1024×768 with touch: no horizontal overflow on attract/mode/duel; tapping P1 GUARD and P2 STRIKE produces a reveal callout; tapping exit; tapping into the Ladder and back. |
| 8 | Offline PWA | Service worker ready and controlling; network disabled; reload still renders the attract screen, starts a Duel, completes a round offline. |
| 9 | Booth auto-reset (including an existing Crown) | First idle result saves with defaults `P1`/`P2` and returns to attract (`P1 · REIGN ×1`); a **second** match with an existing Crown also auto-saves after 15 s (`P1 · REIGN ×2`); idle on mode select for 25 s returns to attract. |

The suite finishes in about 3 minutes on the build machine (the booth auto-reset scenario alone waits through two 15 s idle auto-saves and a 25 s mode idle). Screenshots produced during tests are written under `test-results/shots/` (git-ignored).

**Bugs caught by these tests during development** (fixed): `vite preview` base mismatch causing a blank production page; `maxLength={3}` truncating sanitized initials; stale CSS variable names (`--strike` vs `--color-strike`) making action tiles invisible; a privacy assertion that matched the static rules strip. **Bug caught by the independent Arena review and fixed:** the 2 s booth-data poll replaced the `crown` object with a new identity, which re-created the auto-save callback and reset the 15 s idle timer forever once a Crown existed. Fix: identity-preserving snapshot updates in `useBoothData` plus a `crownRef` in the result screen; scenario #9 now covers the post-Crown case and passes. The solo Ladder test's round-count assertion was also relaxed from `>= 3` to `>= 2` (a 0–2 loss to Rookie is a legitimate two-round run) and the test passes repeatedly (3/3 on repeat).

---

## 3. Balance simulation — measured, not asserted by hand

`npm run sim` runs the actual TypeScript engine and bots for 400 seeded matches per pairing. Full output: [`docs/simulation-output.txt`](simulation-output.txt). Highlights:

- **Rookie** (Ladder stage 1, first to 2): counter-last player wins 77.5%; random 58.0% — a friendlier on-ramp that still punishes nothing unfairly.
- **Analyst** (stage 2, first to 3): always-repeat player wins only 24.5%; mixed player 64.8%; random 43.3%.
- **The House** (stage 3, first to 4): counter-last player wins 0.8%; always-repeat 6.3%; random 39.8%; mixed (never repeat + mix counters) **69.8%**.
- **Duel policy matrix:** always-counter beats always-repeat 96% but loses 26–34% against mixing policies; "safe" beats repeat 97.5% but loses to mixed 29.5% — a cyclic, non-degenerate metagame.
- **Double-point rounds** occur regularly (about 0.6–1.3 TELL/READ rounds per first-to-5 match) whenever at least one side is predictable.

---

## 4. JetBrains WebStorm inspections

Headless inspections run over the whole repository with `.idea/inspectionProfiles/TELL_Strict.xml`. First run: **74 findings**. After triage and fixes: see [`docs/JETBRAINS.md`](JETBRAINS.md) for the final counts and per-finding disposition, and `docs/jetbrains/reports/` for raw JSON. Real issues fixed included dead exports, redundant initializers, deprecated React types, CSS fallbacks, and a compound selector accidentally split while adding a suppression comment (caught by `CssMissingComma`).

---

## 5. Manual / visual verification

- Screenshots of every screen are generated from the real production preview with `npm run shots` → `docs/screenshots/` (15 images: attract, mode, duel intro/choose/TELL-armed/READ-reveal/result, board live/idle/with ladder, ladder intro/summary, Ops, tablet attract/duel). No mock data: names and scores are produced by playing the app in the script.
- Desktop 1440×900 and tablet-landscape 1024×768 were exercised; layout overflow checked at tablet size in the E2E test.
- Fonts, icons, starfield, skyline, reveal cards and sounds were visually checked in Chromium. Console errors were collected during the screenshot run: **0**.

---

## 6. What is not tested / known gaps

- **No real booth trial** and no human-factors study; fun, legibility and throughput are design arguments plus simulation/automation, not measured event outcomes.
- **No Safari/Firefox automated run.** The app relies on standard APIs (IndexedDB, BroadcastChannel with localStorage fallback, service worker, Web Audio with graceful failure) but browser coverage is Chromium only.
- **No screen-reader session** with NVDA/VoiceOver was performed; accessible names, live regions and keyboard paths are covered by Testing Library assertions and visible focus styles, not by a manual AT audit.
- **No long-soak test** of thousands of matches; IndexedDB queries are small-scale (list all + filter), which is fine for a booth day but not benchmarked at extreme volume.
- **Ladder outcome is stochastic by design**, so E2E asserts the flow and report rather than a fixed run result; unit and simulation tests cover the scoring and adaptation deterministically.
- **GRID data:** none is used or bundled; no data-license tests are applicable to this repository.
- **External services:** none at runtime; no API keys or accounts exist to test.

---

## 7. Regression policy

After any change to the engine, bots, store, leaderboards or live bus: `npm test`, `npm run test:coverage`, `npm run build`, `npm run test:e2e`, then a fresh WebStorm inspection. The independent review's findings and their fixes are tracked in the project's `11-ARENA-INDEPENDENT-REVIEW.md` deliverable.
