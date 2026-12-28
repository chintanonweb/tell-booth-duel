# TELL — Test & Validation Record

**Last verified:** 28 December 2026 · **Build:** production (`npm run build`) · **Browser for E2E:** Chromium (Playwright 1.66 headless shell)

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

## 1. Unit and component tests — 280 passing

| File | Tests | What it proves |
|---|---:|---|
| `src/game/rules.test.ts` | 17 | Dominance cycle with the three verbs (`STRIKE interrupts CHARGE`, `CHARGE breaks GUARD`, `GUARD blocks STRIKE`), counter/prey helpers, index helpers, key mappings for P1/P2/solo, outcome copy, no old “beats” wording in player-facing copy. |
| `src/game/engine.test.ts` | 35 | Config clamping; choose windows by round (round 1: 8 s, round 2: 3.5 s, round 3 onward: 2.5 s, custom/repeating schedules, auto-fill at each window); selection privacy; changing your mind; lock beat; auto-fill with previous action or GUARD; TELL +2, READ +2, CLASH clearing armed, switch-move +1; early target end; leader at the time cap; tied cap → sudden death; decisive sudden-death round; 3-clash draw; determinism; ended idempotence; negative/NaN dt safety. |
| `src/game/bots.test.ts` | 23 | Seeded RNG; bot factory; Rookie legality/delay/win-rate bounds; Analyst counters armed/last moves; House prior, no look-ahead, adaptation, call accuracy; tell analyzer thresholds; no invalid tells from simulated matches. |
| `src/game/ladder.test.ts` | 13 | Three stages Rookie 2 / Analyst 3 / The House 4, caps, config builder with the shared choose schedule (8000/3500/2500), stage errors, run summary, and the Rookie rematch rules (`nextLadderStep`: one retry after a first loss to Rookie; none for Analyst/House or a second Rookie loss). |
| `src/game/duel-presentation.test.ts` | 57 | Pure reveal planner: pose/face/stance timeline (windup → contact lunge → hit-stop → knockback/knocked prop → win pose + new TELL), READ/TELL/WIN/CLASH timings, losing move retained through the freeze, clash `bump`/`surprised` (never dizzy), `faceForPose` X-eyes-only-for-`lost`, armed-token shatter/land/new handoff, score-fly and score-pop boundaries, announcements and labels. |
| `src/game/gamepad.test.ts` | 15 | Standard face-button mapping (A=STRIKE, B=CHARGE, X=GUARD), seat assignment (P1 lowest pad, P2 next), connect/disconnect/reconnect mid-match, spare-pad seating, held-button baselines on first sight/reconnect, press edges, `navigator.getGamepads` adapter fallbacks. |
| `src/hooks/useGamepads.test.tsx` | 8 | Frame polling and hot-plug events, connected status + ids, press edges while enabled, no buffered presses across disabled→enabled, callback refresh without restarting the loop, missing API safety, cleanup on unmount. |
| `src/analytics/leaderboards.test.ts` | 10 | Duelist ranking, both players counted, same-initials edge, draws/ladders/day filters, blank names; Ladder best-run sorting; Ops stats, unique players, average duel time, peak hour; recent matches; formatting. |
| `src/store/booth.test.ts` | 20 | Sanitizers, settings normalization, date/duration formatting; crown create/extend/change/corruption; queue add/dedupe/cap/remove; duel/ladder record builders; CSV escaping and formula-injection neutralization; memory store CRUD; real IndexedDB CRUD under `fake-indexeddb`; memory fallback. |
| `src/live/bus.test.ts` | 6 | `buildLiveMatch` never includes unrevealed choices (choose, locked), only after reveal; scores/timers/stage info; sudden death timer; message validation; storage-event fallback; duplicate ids dropped; unsubscribe. |
| `src/components/ui.test.tsx` | 15 | Accessible score pips, TELL badge, old panel states; ActionPad pointer + keyboard paths; legacy Arena choose/locked/reveal/READ/CLASH rendering; RulesStrip a11y name; RulesModal dialog focus/Escape/backdrop; AttractScreen Crown/top-duelist/vacant states and callbacks; ModeScreen callbacks and 25 s idle auto-return with activity reset. |
| `src/game/demo.test.ts` | 3 | Self-playing attract demo: waits 8 s before starting, plays real rounds through choose, lock and reveal, restarts a fresh match without touching storage, deterministic per seed. |
| `src/game/initials.test.ts` | 4 | Controller initials picker: string-to-slot mapping, cycling up and down with wrap, editing or clearing only the selected slot. |
| `src/components/duel-skins.test.tsx` | 3 | Each Ladder bot has its own marker and exactly one accessory, kept across poses; the human Ember and Nimbus have none. |
| `src/components/duel-paper.test.tsx` | 51 | Paper Sky UI: two-part READ/TELL banners (no points, no +2), compact WIN ribbon, CLASH banner; plaques, pulse and status pills; pads and SoloPad pointer/keyboard/disabled behavior; DuelBand pre-impact LOCKED IN panel then banner at impact; rendered freeze/release/settle choreography for both seats; clash surprised bounce; `Fighter` props/knocked props/fx; `ScoreFly`; `Plaque` pulse; `MatchCelebration` (P1/P2/draw null); `MatchEnd` 1500 ms gate with key/pointer/Escape skip, repeat-key ignore, and listener cleanup after the celebration. |

**Coverage (domain modules: `src/game`, `src/analytics`, `src/store`, `src/live`):**

| Statements | Branches | Functions | Lines |
|---:|---:|---:|---:|
| 94.49% | 90.09% | 93.12% | 95.44% |

Thresholds enforced in `vitest.config.ts`: lines ≥ 80, statements ≥ 80, functions ≥ 80, branches ≥ 75.

**Bots test note:** statistical tests use seeded matches, so they are deterministic and run in well under a second. Simulation assertions are tolerance bands around the designed skill ladder, not brittle exact rates.

---

## 2. End-to-end tests — 13 passing against the production build

Command: `npm run test:e2e` (Playwright starts `npm run preview` at `http://localhost:4173/tell-booth-duel/`; fresh browser context per test, single worker).

| # | Scenario | Key assertions |
|---:|---|---|
| 1 | Attract → mode → duel, TELL stakes, initials, Crown, persistence | Space/Enter/Escape navigation; `1` shortcut; 4-round scripted duel scoring WIN → READ(P2) → READ(P1) → TELL(P1) → 5–2; armed badges; pip aria labels; sanitizer turns `a-c-e!` into `ACE`; mode and attract show `ACE · REIGN ×1`. |
| 2 | Save + rematch via keyboard, reign extension | Types initials and presses Enter inside the field after the celebration has handed over to the initials panel; second win by same initials → `REIGN ×2`; Esc on the result saves and returns to menu. |
| 3 | Selection privacy on the game screen | P1 pick shows LOCKED on P1 while P2 still CHOOSING; arena text identical before/after hidden picks; switching picks before lock works; no reveal probes in choose/locked. |
| 4 | Board mirror + persistence | Board shows CHOOSING IN SECRET and zero callouts while picks are hidden; score and outcome appear only at reveal; score hits 5; board shows MATCH OVER; after saving `IVY`/`JON` the board shows Crown `IVY · REIGN ×1`, duelists `IVY 1W` and `JON`; reload keeps state. |
| 5 | Ops console | Wrong PIN rejected; default PIN 9000 unlocks; queue add/dedupe; board Next-up sync; settings live-sync; real match in another tab appears in Ops; CSV download contains the row; Crown reset and today reset need two clicks and propagate; settings survive reload. |
| 6 | Solo Ladder | Rookie intro; a full run with a counter-last policy until a natural end (including the Paper Sky stage cards, locks/reveals and any Rookie rematch); summary title, biggest tell, scout report; initials saved; board Ladder row appears only when at least one stage is cleared. |
| 7 | Tablet + touch | 1024×768 with touch: no horizontal overflow on attract/mode/duel; tapping P1 GUARD and P2 STRIKE produces a reveal callout; tapping exit; tapping into the Ladder and back. |
| 8 | Paper Sky duel polish | Clash bounce uses surprised faces (never dizzy); `NIMBUS +1` / `TELL!` without a `+2` in the banner; `score-fly` (`+1`/`+2` in the winner class); plaque pulse; losing prop knocked after freeze; READ banner has exactly `READ!` + `GUARD blocks STRIKE`; losing round face is dizzy, not X; final celebration `NIMBUS WINS` with key skip to initials panel; X eyes only on the final loser. |
| 9 | Two controllers (mocked `navigator.getGamepads`) | Two mocked pads play a full duel through pad presses only (P1 GUARD, P2 STRIKE ×3 → 5–0); seat dots show connected; a mid-match P2 disconnect flips the P2 dot off while P1 still locks; reconnect restores P2 and the pick reveals; no hidden move appears in the arena before lock. |
| 10 | Controllers run the whole loop | Mocked pads only, with no keyboard, mouse or touch: attract → mode → Duel → initials picker → save → rematch → menu → back to attract (`REIGN ×2`). |
| 11 | Self-playing attract demo | Starts after about 8 s idle and plays a real reveal; the board stays idle and empty; any key wakes attract without opening Mode; Ops shows zero saved matches and a vacant Crown. |
| 12 | Offline PWA | Service worker ready and controlling; network disabled; reload still renders attract, starts a Duel, completes a round offline. |
| 13 | Booth auto-reset | First idle result saves with defaults `P1`/`P2` and returns to attract (`P1 · REIGN ×1`); a second match with an existing Crown also auto-saves after 15 s (`P1 · REIGN ×2`); idle on mode select for 25 s returns to attract. |

The suite takes about 4 minutes on the build machine (auto-reset alone waits through two 15 s saves and a 25 s mode idle). Screenshots written during tests go to `test-results/shots/` (git-ignored).

**Bugs caught by these tests during development** (fixed): preview base mismatch causing a blank production page; `maxLength={3}` truncating sanitized initials; stale CSS variable names making tiles invisible; a privacy assertion that matched the static rules strip; the identity-churn bug that reset the Crown auto-save timer (fixed with identity-preserving snapshot updates plus `crownRef`); and in the polish pass, the celebration's capture-phase skip listeners lingering after the timer and swallowing Enter/Escape/typing on the initials panel (fixed by re-running the effect on `celebrating` and pinned by unit + E2E tests).

---

## 3. Balance simulation — measured, not asserted by hand

`npm run sim` runs the actual TypeScript engine and bots for 400 seeded matches per pairing. Full output: [`docs/simulation-output.txt`](simulation-output.txt). Timings line: `chooseMsByRound: [8000, 3500, 2500], lockBeatMs: 450, revealMs: 1600, suddenMaxRounds: 3`.

- **Rookie** (Ladder stage 1, first to 2): counter-last player wins 77.5% of stage runs (model win 93.8%); random 58.0%; always-repeat 59.0%.
- **Analyst** (stage 2, first to 3): always-repeat wins only 24.8%; counter-last 64.3% (the clash-loop fix lets counter-last progress instead of stalling); safe 68.5%; mixed 62.7%; random 43.3%. Model rates: random 40.3%, counter-last 60.0%, mixed 66.0%.
- **The House** (stage 3, first to 4): counter-last 0.8%; always-repeat 6.3%; random 39.8%; mixed **69.8%**; House calls a counter-last player correctly 100% of the time and gets it right 21.8% against mixed play.
- **Duel policy matrix:** counter-last beats always-repeat 96.0% but wins 29.5% against itself and 26.0% against mixed; safe beats repeat 97.5% but only 29.5% against mixed — a cyclic, non-degenerate metagame.
- **Duel length with the new choose windows:** 3,600 seeded matches where both players pause for 80% of each round's window before picking (wall time includes the paused round-1 clock; the match clock pauses during round-1 choose) → **average 38.5 s, p95 66.0 s, max 66.0 s, 8.2 rounds on average, 20.1% reach the 45 s cap** (the in-progress round always finishes; sudden-death rounds can extend a tied match). A typical duel lands around 40 seconds, about a minute at the slow end.
- **Double-point rounds:** about 0.6–1.6 TELL/READ rounds per first-to-5 match whenever at least one side is predictable; the scouting report and House calls are measured from real histories.

---

## 4. JetBrains WebStorm inspections

Headless inspections run over the whole repository with `.idea/inspectionProfiles/TELL_Strict.xml`. See [`docs/JETBRAINS.md`](JETBRAINS.md) for counts and per-finding disposition, and `docs/jetbrains/reports/` for raw JSON. These reports predate the Task 1–3 upgrade and were not re-run for it; Task 4 and the soak test are reserved for the owner in WebStorm + JetBrains Air.

---

## 5. Manual / visual verification

- Current Paper Sky review captures: [`docs/screen-review/`](../../docs/screen-review/) — Attract, Mode, Duel (intro/choose/READ/celebration/result), Ladder (intro/choose/reveal/summary), Board (idle / live choosing / live reveal), Ops (PIN gate / dashboard) at **1440×900 and 1024×768**, produced from the real production preview by `scripts/screen-review.ts`. Includes `ladder-1440x900.mp4` (one real-speed Ladder run, 53.5 s).
- Duel-focused frozen frames and the full-duel recording live in [`docs/duel-review/`](../../docs/duel-review/) (outside the repo), produced by `scripts/duel-review.ts`.
- `docs/screenshots/` in the repo still holds the earlier dark-build captures; those are refreshed with the other README deliverables at Task 7.
- Attract, Mode, Ladder summary and Board were checked for scroll fit at 1440×900 / 1024×768; Board and Ops scroll vertically on smaller viewports by design. Layout overflow at tablet size is asserted in E2E; review runs reported **0 console/page errors**.
- Fonts, icons, the SVG cast (Nimbus and Ember), reveal choreography, the celebration, and synthesized sounds were visually/audibly checked in Chromium.

---

## 6. What is not tested / known gaps

- **No real booth trial** and no human-factors study; fun, legibility and throughput are design arguments plus simulation/automation, not measured event outcomes.
- **Physical controllers:** two-controller support is covered by mocked `navigator.getGamepads` tests (unit, hook and a full-duel E2E). No physical gamepad hardware was available in this environment; the owner should confirm the booth pads in the playtest.
- **No Safari/Firefox automated run yet** (Task 6): the app relies on standard APIs (IndexedDB, BroadcastChannel with localStorage fallback, service worker, Web Audio, Gamepad API, CSS `:has()` with graceful fallbacks) but browser coverage here is Chromium only.
- **No screen-reader session** with NVDA/VoiceOver; accessible names, live regions and keyboard paths are covered by Testing Library assertions and visible focus styles, not a manual AT audit.
- **No long-soak test** of thousands of matches yet (Task 6, owner + JetBrains Air); IndexedDB queries are small-scale, fine for a booth day but not benchmarked at extreme volume.
- **Ladder outcome is stochastic by design**, so E2E asserts the flow, retry path and report rather than a fixed run result; unit, component and simulation tests cover scoring, the Rookie retry decision and bot adaptation deterministically.
- **GRID data:** none is used or bundled; no data-license tests apply.
- **External services:** none at runtime; no API keys or accounts exist to test.

---

## 7. Regression policy

After any change to the engine, bots, store, leaderboards, live bus or screens: `npm test`, `npm run test:coverage`, `npm run build`, `npm run test:e2e`, `npm run sim`, then a fresh WebStorm inspection when JetBrains tools are available.
