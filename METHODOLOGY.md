# TELL — Methodology

This document explains the problem, the game design and its math, the scouting bot, the booth operations model, and how the implementation was validated. Every number here comes from the repository's own scripts and test runs (`npm run sim`, `npm test`, `npm run test:e2e`, WebStorm inspections), not from estimates.

---

## 1. The problem

At a Cloud9 booth, most minigames are solo hand-eye tests: aim trainers, reflex clickers, timing drills, stackers and runners. Three things get left on the table:

1. **Pairs and groups.** Friends arrive together, but the second person usually just watches.
2. **The esports skill the hackathon is actually about.** Scouting, reading an opponent, adapting and mixing your approach are core to Cloud9's coaching workflow — and almost never playable on a booth floor.
3. **The operator and the crowd.** A local top-10 on the game screen gives bystanders little to follow and gives staff almost nothing to run a queue with. Venue Wi-Fi is unreliable, so cloud leaderboards are a liability.

**TELL's thesis:** a 30–45 second two-player duel of hidden choices, with a double-or-nothing "tell" stake and a bot that scouts your habits, is a better booth experience than another aim trainer — and it can be wrapped in a real offline Booth OS (Crown, live board, queue, operator console).

The competitive scan behind that thesis (2025 winners, 2026 entries, external tools) lives in the project's research deliverables, not in this repository. It found that two-player modes and second-monitor boards already exist in 2026, while simultaneous hidden-choice games and scouting bots were absent from the verified field. TELL was scoped against that gap.

---

## 2. Game design

### 2.1 The cycle

Three actions with a clean dominance cycle:

| Action | Beats | Loses to |
|---|---|---|
| **STRIKE** | CHARGE | GUARD |
| **CHARGE** | GUARD | STRIKE |
| **GUARD** | STRIKE | CHARGE |

Indexed `STRIKE=0, CHARGE=1, GUARD=2`: `a` beats `b` iff `(b − a) mod 3 = 1`; the counter to `b` is `(b − 1) mod 3`. Same action is a **CLASH**.

### 2.2 The TELL stake

A pure cycle is a coin flip once both players mix uniformly. TELL adds a commitment/bluff layer using exactly one piece of state:

- After a decisive round, the winner's played action is **armed** (`armed[winner]`). At most one player is armed at a time.
- On the next round, if the armed player **repeats** that action, the round is worth **2 points** instead of 1 — to whoever wins it.
  - Armed player repeats and wins → **TELL**, +2 for the armed player.
  - Armed player repeats and loses → **READ**, +2 for the opponent.
- If the armed player switches moves, the round is a normal +1 and the new winner's move becomes the next TELL.
- A clash gives no points and clears the armed state.

Why this works:

- It gives the winner a real decision: **cash in** the move again for double, or **switch** and give up the double while denying the opponent a read.
- It gives the opponent a real decision: **cover** the repeat (risking a loss to a switch) or **protect** against the switch (risking a TELL).
- It gives the crowd a visible stake. The armed action is public on both the game screen and the live board, so every round has a story: "they're going back to Guard — is it a tell or a bluff?"
- It keeps the rules small: one cycle plus one double-or-nothing rule, explained in one sentence.

### 2.3 Timing and end conditions

- Duel: first to 5 points, 45 s cap (30/60 selectable in Ops). Ladder stages: first to 2 / 3 / 4, caps 20/25/30 s.
- CHOOSE window 2.2 s, lock beat 0.45 s, reveal 1.6 s.
- A player may change their pick while the window is open; once both are locked, nothing changes. Missing the window plays your previous action (first round: GUARD).
- The round in progress always finishes at the time cap. The leader then wins; a tie triggers sudden-death rounds until a decisive round (3 clashes = draw).

The round-in-progress rule matters at a booth: nobody loses while watching a reveal.

---

## 3. The scouting AI (The House)

The House is a small, explainable opponent model — a scouting engine in miniature.

**What it learns:** after every round it updates counts of the player's next action conditioned on the context visible to any observer:

`(player's last action, bot's last action, whether the player won the last round, whether the player was armed)`

That is 36 contexts. Counts are smoothed and seeded with a prior that assumes a new player will simply **counter the bot's last move**, which is the most common human shortcut. Each round it either plays the counter to the most likely player action (1 − ε) or explores uniformly (ε = 0.16). Before it makes a prediction for a round, it records it; when the round resolves it scores whether the call was right.

**What it never does:** read the player's current choice. Bot decisions are made from public history only, after a human-like delay. In the UI the bot's panel shows "THINKING…" then "LOCKED" without revealing its action.

**The report:** after the run, `analyzeTells` turns the player's round history into evidence-backed tells: repetition after a win, countering the last move, and context-specific habits. A tell is only promoted as "biggest tell" when it has at least 3 samples and a clear majority (at least 60%); otherwise the report says there is not enough data yet. A first-to-4 stage is only 4–8 rounds, so the report is deliberately modest: it shows what it can support and never invents a pattern. It also reports The House's call record (hits / calls) for the rounds it predicted.

### 3.1 Measured behavior

`npm run sim` plays the **real engine and bots** (not a separate toy model) for 400 seeded matches per pairing. Full output is committed in [`docs/simulation-output.txt`](docs/simulation-output.txt). Key results:

| Ladder stage | Player policy | Player win rate |
|---|---|---:|
| **Rookie** (first to 2) | uniform random | 58.0% |
| | always counter the bot's last move | 77.5% |
| **Analyst** (first to 3) | uniform random | 43.3% |
| | always repeat a winning move | 24.5% |
| | never repeat + mix in counters | 64.8% |
| **The House** (first to 4) | uniform random | 39.8% |
| | always repeat a winning move | 6.3% |
| | always counter the bot's last move | 0.8% |
| | counter its last move, never repeat, mix counters | **69.8%** |

Duel policies (first to 5) form a cyclic, non-degenerate metagame: "always counter the last move" beats "always repeat" 96% of the time, but only wins 26% against "counter the last move, never repeat, and mix" — which in turn wins 66% against "counter the last move".

At first to 5, The House's call accuracy was 100% against a pure counter-last player, 53.5% against an always-repeat player, 32.6% against random play, and 21.5% against a mixed player. Average rounds per Duel ≈ 9–11; TELL/READ double-point rounds occur regularly whenever one side is predictable.

These numbers are the design evidence: patterns are punished, mixing is rewarded, and the final boss is a real test rather than a random wall. They are **simulation results**, not claims about measured human win rates.

---

## 4. Booth operations

- **The Crown:** a persistent King-of-the-Hill champion. It gives the queue a story that a high-score table cannot: the current holder stays on until dethroned, and the reign count is visible everywhere.
- **Live board (`?screen=board`):** reads IndexedDB for the Crown, leaderboards, ladder and queue, and listens on a `BroadcastChannel` (with a localStorage fallback) for public match snapshots every 250 milliseconds. Snapshots are built by `buildLiveMatch`, which never includes the unrevealed `choices`. The board treats live state as stale after 2.5 s, so closing the game window returns it to the idle/attract panel.
- **Operator console (`?screen=ops`):** PIN gate (default 9000, changeable), today's stats, unique players, average duel time, peak hour, Crown, queue management, recent matches, CSV export, duel-length/sound/auto-reset/board-range settings, and two-click guarded resets. A memory-only fallback is clearly flagged if IndexedDB is unavailable.
- **Auto-reset:** an idle result saves itself with default initials and returns to attract after 15 s; an idle mode screen returns to attract after 25 s. Staff can turn auto-reset off in Ops.
- **Offline:** a service worker precaches the shell, fonts, icons and web manifest. No request is made at runtime. `npm run test:e2e` includes an offline reload and a real offline round.
- **Throughput considerations:** Duel is one 45 s match plus initials; in practice automated runs finish a 5-point match in about 20–35 s of round flow. Ladder runs end on the first loss, so a novice's failed attempt is short. No throughput numbers are claimed as measured at a real booth.

---

## 5. Engineering and validation

- **Engine:** `selectAction` and `stepMatch` are pure; time flows in one place; the round-in-progress rule, sudden death, filling a missing pick automatically, TELL/READ/CLASH scoring and draw handling are all covered by unit tests (39 engine/rules tests).
- **Bots:** deterministic with seeded RNG for tests; statistical win rates are asserted with tolerant thresholds in `src/game/bots.test.ts`; `npm run sim` is the full reproducible report.
- **Store and analytics:** IndexedDB repository is tested under `fake-indexeddb`, memory fallback is tested, leaderboard ranking rules and CSV formula-injection guards are tested.
- **UI:** component tests cover pads, panels, the arena's phase rendering, the rules modal, the attract screen and the mode-screen idle timer. Playwright covers the real production build: full duel with TELL and READ outcomes, rematch/reign extension, privacy of selections, board mirroring and persistence, Ops queue/settings/export/resets, Ladder run and report, touch input at tablet size, offline reload, and both auto-reset behaviors.
- **Coverage:** the domain modules (`src/game`, `src/analytics`, `src/store`, `src/live`) sit above the enforced coverage thresholds; exact numbers are recorded in [`docs/TESTING.md`](docs/TESTING.md).
- **JetBrains:** WebStorm 2026.3.2's inspection engine is run headlessly with a committed profile; see [`docs/JETBRAINS.md`](docs/JETBRAINS.md).

---

## 6. Evaluation against the hackathon criteria

| Criterion | How TELL addresses it |
|---|---|
| **Technological Implementation** | Deterministic engine, adaptive bot model, offline cross-window sync, IndexedDB, PWA, real WebStorm usage with fixed findings, automated tests across layers. |
| **Design** | One visual language across attract, play, result, board and ops; original icons and sound; touch + keyboard; reduced-motion and accessible labels; complete loading/empty/error/auto-reset states. |
| **Potential Impact** | A booth product rather than a toy: pairs play head-to-head, solo visitors get a short ladder, the crowd gets a visible championship and live board, staff get a queue and console that work with no Wi-Fi. |
| **Quality of the Idea** | A simultaneous hidden-choice game with a double-or-nothing TELL stake and a scouting bot that reports your tells — distinct from the aim/reflex/timing games that dominate the event-game category. |
| **Presentation** | The demo is the product: two people playing, the board mirroring, The House reading a pattern, Ops running the queue. |

---

## 7. Honest limitations

- No physical booth trial was possible; fun and throughput are validated by design reasoning, simulation and automated browser runs, not by claimed event metrics.
- "Hidden" picks are hidden on screen, not physically: players sharing a keyboard can see each other's hands. The tablet/touch layout is recommended for serious booth play, and players can agree not to watch hands.
- The Ladder ends on the first loss. A first-timer can be eliminated by Rookie in two rounds (under 15 seconds), which keeps the queue moving but is a short first experience; the Ladder is optional and Duel is the default two-player mode.
- Automated browsers were Chromium only. The stack uses standard APIs with fallbacks, but Safari/Firefox were not part of the automated run.
- The House is tuned as a hard final boss; the Ladder can end early, which is intentional for queue speed but means some visitors will not see the House report.
- The live board is limited to the same machine and the same browser profile by design. LAN multiscreen would require a small local server and is future work.
- Ops PIN and initials are local conveniences, not identity or security.
- No GRID data is used. Category 3 does not require it, and keeping it out eliminates licensing and offline-weight risk. The GRID analysis performed during category research is documented separately and is not part of this repository.

---

## 8. AI and JetBrains workflow (summary)

The product was built with an AI coding agent (research, implementation and QA agents) alongside a real JetBrains WebStorm inspection loop; the bonus write-up in [`AI_SHOWCASE.md`](AI_SHOWCASE.md) documents the actual workflow, prompts, findings and mistakes, including what the AI did not do (no Junie, JetBrains Air or Rider usage is claimed). WebStorm found genuine defects — dead exports, redundant assignments, a deprecated React type, CSS issues and a compound selector split by a stray comment — which were fixed and re-verified by a second inspection run.
