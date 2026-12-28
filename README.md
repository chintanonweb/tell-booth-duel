# TELL

**Every rival has a tell.**

TELL is a two-player booth duel of reads: pick **STRIKE**, **CHARGE**, or **GUARD** in secret, win the reveal, and repeat your winning move for **double** points — unless your rival reads you first. It was built for the **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026**, Category 3 (Event Mini Game).

- **Live booth app:** https://chintanonweb.github.io/tell-booth-duel/
- **Second-monitor board:** https://chintanonweb.github.io/tell-booth-duel/?screen=board
- **Operator console:** https://chintanonweb.github.io/tell-booth-duel/?screen=ops (default PIN `9000`)
- **License:** MIT (see [LICENSE](LICENSE))

![TELL attract screen](docs/screenshots/01-attract.png)

---

## What it is

A 45-second, two-player mind game for a Cloud9 booth — legible from ten feet away and built to run a real queue with no Wi-Fi.

| | |
|---|---|
| **Players** | Two friends share one screen. **Two controllers are the recommended booth setup** (P1 on pad 1, P2 on pad 2); one keyboard (`A S D` vs `J K L`) and the touch tiles stay as fallbacks. |
| **Cycle** | STRIKE beats CHARGE · CHARGE beats GUARD · GUARD beats STRIKE · same move = CLASH (no points). |
| **The TELL rule** | Your winning move is armed as a **TELL** for the next round. If you repeat it, that round is worth **2 points** to whoever wins it: land the repeat for a **TELL +2**, or catch it for a **READ +2**. Switch moves and it is a normal +1. |
| **Match** | First to 5 points, 45-second cap (30/45/60 in Ops). The round in progress always finishes; a tie at the cap goes to sudden-death rounds. A typical duel ends in about a minute including the final round. |
| **Solo** | **The Ladder:** beat Rookie (first to 2), Analyst (first to 3), then **The House** (first to 4). Rookie, Analyst and The House each have their own look (color + cap, glasses or top hat). Lose to Rookie on the first try or draw any stage and you get one rematch; a second draw ends the run with honest draw wording. The House studies your patterns during the run, plays the counter, and reports the strongest tell the data can support (or says there is not enough yet). |
| **The Crown** | King-of-the-hill champion: the latest duel winner holds the Crown and extends their reign with every consecutive win. |
| **Booth OS** | A second-monitor **live board** (`?screen=board`) that shows the real fight stage during a match, and a PIN-gated **Ops console** (`?screen=ops`). After 8 s idle the attract screen starts a self-playing demo match behind the title (never saved or broadcast); any input takes over. Everything works offline after the first load. |

### Screens

| Attract | Mode select | Duel (TELL armed) |
|---|---|---|
| ![Attract](docs/screenshots/01-attract.png) | ![Mode select](docs/screenshots/02-mode.png) | ![Duel with TELL armed](docs/screenshots/05-duel-tell-armed.png) |

| READ reveal | Result + initials | The Ladder report |
|---|---|---|
| ![READ reveal](docs/screenshots/06-duel-read-reveal.png) | ![Duel result](docs/screenshots/08-duel-result.png) | ![Ladder scouting report](docs/screenshots/12-ladder-summary.png) |

| Live board (second monitor) | Operator console |
|---|---|
| ![Live board](docs/screenshots/09-board-idle.png) | ![Ops console](docs/screenshots/10-ops.png) |

More in [`docs/screenshots/`](docs/screenshots).

---

## How a booth runs it

1. **Main laptop and controllers:** plug in two controllers (any standard-mapping gamepad; USB or Bluetooth) before doors open. Open https://chintanonweb.github.io/tell-booth-duel/ and press `F` for fullscreen (or the fullscreen button). Leave it on the attract screen between visitors. The gamepad layout is drawn on the duel and ladder screens (A STRIKE · B CHARGE · X GUARD); if a pad drops mid-match, the dock dot goes hollow — reconnect it and play on, or use the keys.
2. **Second monitor:** connect it to the same laptop and open https://chintanonweb.github.io/tell-booth-duel/?screen=board in a second window of the **same browser profile**. Move that window to the second screen. The board mirrors live matches, then returns to the Crown, leaderboards and queue.
3. **Staff controls:** open https://chintanonweb.github.io/tell-booth-duel/?screen=ops (or press `B` for the board / `O` for Ops from the attract screen). Default PIN `9000` — change it in Booth settings.
4. **Queue:** in Ops, add the next players' initials; everyone in line can see "Next up" on the big screen.
5. **Run the booth:** for two friends pick **Duel**; for a solo visitor pick **The Ladder**. After a match, the winner types optional initials and either runs it back (`Enter`) or returns to the menu (`Esc`). If nobody touches the result for 15 s, it saves itself with default initials and returns to attract.

> **Offline note:** after the first load the app is cached by a service worker. The board and game share data through the same browser profile on the same machine (BroadcastChannel + localStorage + IndexedDB). A board opened on a *different* computer only shows that computer's local data — an HDMI second display mirrored from the booth laptop is the supported setup. Venue Wi-Fi is never needed at runtime.

### Controls

| Mode | Player 1 / You | Player 2 | Touch |
|---|---|---|---|
| **Duel (recommended)** | Controller 1: `A` Strike (bottom) · `B` Charge (right) · `X` Guard (left) | Controller 2: `A` Strike · `B` Charge · `X` Guard | tap the three tiles on your half |
| **Duel (fallback)** | `A` Strike · `S` Charge · `D` Guard | `J` Strike · `K` Charge · `L` Guard | tap the three tiles on your half |
| **The Ladder** | Controller 1: `A`/`B`/`X` as above, or keys `A`/`J`/`1` Strike · `S`/`K`/`2` Charge · `D`/`L`/`3` Guard | bot picks itself (after a human-like pause) | tap the three tiles |

`Esc` leaves a match and returns to the mode menu. `Space` on the attract screen opens the mode menu. Nothing on screen reveals a pick until both players are locked and the reveal plays: a controller press gives no pick-specific sound, highlight or animation — the plaque only changes to **LOCKED**. Controllers are assigned in plug-in order (P1 takes the lowest-index pad, P2 the next); disconnect and reconnect are handled live during a match.

Controllers also drive the whole loop with no keyboard or touch: any face button on attract opens Mode; in Mode `A` picks Duel, `B` picks Ladder and `X` goes back; any face button skips the winner celebration; on the initials panel the D-pad picks a slot and changes letters (`X` clears), `A` saves + rematches and `B` saves + returns to Mode. Staff links (Board / Ops) live on the Mode screen; the `B` and `O` shortcuts still work from attract and mode.

---

## Rules in detail

- **Round flow:** CHOOSE (8 s window in round 1, 3.5 s in round 2, 2.5 s from round 3 on — these windows live in the engine config; the match clock is **paused** during round 1's choose window and labeled PAUSED, so learning time never costs cap time) → both picks are locked → 0.45 s lock beat → REVEAL (1.6 s). The three verbs stay on screen during the first-round wait. Picking early locks you in only once *both* players have chosen; you can change your mind while the window is open. If the window expires, a player who has not chosen automatically plays their previous move (first round: GUARD).
- **Scoring:** a normal round win is **+1**. Only the previous round's winner can be armed. At most one TELL is active at a time.
  - Armed player repeats and wins → **TELL**, +2 for the armed player. Their repeat becomes the next TELL.
  - Armed player repeats and loses → **READ**, +2 for the opponent. The opponent's winning move becomes the next TELL.
  - Armed player switches moves, or there is no armed player → normal +1 for the round winner, who becomes armed with their winning move.
  - CLASH (same move) → no points, and the armed TELL is cleared.
- **End of match:** first to 5 (Ladder stages: 2 / 3 / 4). When the time cap is reached, the in-progress round finishes; the leader then wins. If tied, rounds continue untimed and the next decisive round wins the match (three consecutive clashes = draw).
- **The Crown:** updated when a saved duel has a winner. Same name wins again → reign +1. New name → reign resets to 1. Draws leave the Crown unchanged.
- **Leaderboards:** *Duelists* ranks by wins, then win rate, over each player's duel matches. *Ladder* keeps each player's best run: stages cleared descending, then time ascending. Both are shown for **today** (device-local day) or **all-time** (Ops setting).
- **Initials only:** names are uppercased A–Z/0–9 and capped at 3 characters. Blank winner/rival fields fall back to `P1` / `P2` (or `YOU` in the Ladder). Nothing leaves the device.

---

## Judge quick start

| Path | Steps |
|---|---|
| **Fastest demo** | Open the live app → **PRESS SPACE** → **DUEL** → P1 presses `D` (Guard) and P2 presses `J` (Strike) each round. P1 wins 5–0 in three rounds (WIN, TELL, TELL). Type initials, save, and watch the Crown appear. |
| **See the unique AI** | Mode select → **THE LADDER**. Counter the bot's last move each round: you will likely clear Rookie and Analyst, then The House will start calling your pattern and hand you a scouting report. |
| **See the Booth OS** | Open `?screen=board` in a second window (same browser profile) and start a duel. The board mirrors the match without leaking unrevealed picks. Add names to the queue in `?screen=ops` (PIN `9000`). |
| **Offline proof** | Load the app once, wait a moment, switch off network / go offline, reload. It still plays and saves matches. |
| **Run locally** | `npm install` → `npm run dev` (http://localhost:5173). Production preview: `npm run build && npm run preview` (http://localhost:4173/tell-booth-duel/). |

---

## Tech stack

- **React 19 + TypeScript 7 (strict) + Vite 8**, Tailwind CSS v4 with CSS variables for the design tokens.
- **Pure deterministic game engine** (`src/game/engine.ts`): `selectAction`, `stepMatch`; no DOM, no timers, fully unit-tested.
- **Bots** (`src/game/bots.ts`): Rookie, Analyst, and The House (a context-Markov scouting model with backoff and a counter-habit prior). They only see public history — never the player's current pick.
- **Persistence:** IndexedDB via `idb` (with an in-memory fallback and warning in Ops). No backend.
- **Live sync:** BroadcastChannel with a localStorage `storage`-event fallback; same-origin, same-profile, offline.
- **Controllers:** Gamepad API polling for two players (`src/game/gamepad.ts` + `src/hooks/useGamepads.ts`), with connect / disconnect / reconnect handling; keyboard and touch remain fallbacks.
- **Audio:** Web Audio synthesizer (`src/audio/sfx.ts`) — original sounds, zero audio assets.
- **PWA:** `vite-plugin-pwa` (Workbox precache, auto-update, manifest, original icons).
- **Fonts:** Space Grotesk Variable + JetBrains Mono Variable, self-hosted through `@fontsource`, OFL licensed.
- **Tests:** Vitest + Testing Library + fake-indexeddb; Playwright end-to-end against the production preview, including offline reload.
- **Hosting:** GitHub Pages (static).

```
src/
├─ game/        engine, rules, bots, ladder        (pure domain, deterministic)
├─ analytics/   leaderboards, ops stats
├─ store/       IndexedDB repository + settings/crown/queue/records/CSV
├─ live/        cross-window bus + public live snapshot
├─ audio/       Web Audio synth
├─ components/  icons, arena, pads, panels, rules modal, sky backdrop
├─ screens/     BoothApp (attract/mode/duel/ladder), BoardScreen, OpsScreen
├─ hooks/       useBoothData (store + cross-window refresh)
└─ lib/         helpers
scripts/        simulate.ts (balance), make-icons.ts, screenshots.ts
tests/e2e/      Playwright specs
docs/           JETBRAINS.md, TESTING.md, screenshots/, jetbrains reports
```

More detail: [METHODOLOGY.md](METHODOLOGY.md).

---

## Testing

```bash
npm test              # 280 unit + component tests
npm run test:coverage # domain coverage report (thresholds enforced)
npm run test:e2e      # 13 Playwright tests against the production preview
npm run sim           # reproducible bot/policy balance simulation
```

Current results are recorded in [docs/TESTING.md](docs/TESTING.md) and the very top of [docs/JETBRAINS.md](docs/JETBRAINS.md). No feature is claimed on the basis of a screenshot alone: the engine, bots, store, leaderboards, bus, UI states, timers and offline shell are covered by executable tests.

---

## JetBrains tooling

- **JetBrains WebStorm 2026.3.2** is installed and used for real: project/module/VCS configuration and npm run configurations are committed under `.idea/` and `tell-booth-duel.iml`, and the codebase is analyzed by WebStorm's headless inspection runner (`inspect.sh`) using the committed profile `.idea/inspectionProfiles/TELL_Strict.xml`.
- Real findings were fixed (redundant assignments, dead exports, deprecated React `FormEvent` usage, CSS fallbacks and a compound-selector bug). Raw JSON reports are in [`docs/jetbrains/reports/`](docs/jetbrains/reports) and the full triage is in [docs/JETBRAINS.md](docs/JETBRAINS.md).
- **Not used, and not claimed:** Junie, JetBrains Air, Rider, WebStorm's GUI editor. No `.junie/` or `.air/` folder exists because those tools were not run. Our AI workflow story is documented honestly in [AI_SHOWCASE.md](AI_SHOWCASE.md).

---

## Data, privacy, and licensing

- **No GRID data is used at runtime or committed to this repository.** Category 3 does not require it; the app ships no raw or derived match data. Research performed for category selection (including GRID schema probes) lives outside this repo and is not redistributed.
- **No accounts, no network calls at runtime, no analytics, no cookies.** The only stored data are optional 3-character initials, scores, timestamps, booth settings, the Crown and the queue — all in the local browser profile.
- **Original IP:** all names, icons, canvas/CSS art and sounds are original. No Riot Games, Cloud9 or JetBrains trademarks or assets are used as game content. "Cloud9" and "JetBrains" are referenced only descriptively for the hackathon.
- **License:** [MIT](LICENSE) for the code. Fonts are OFL 1.1 via `@fontsource`; the license texts are shipped in `public/licenses/` (copied into `dist/licenses/`) and summarized in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

---

## Known limitations & next steps

- The live board is intentionally limited to the same machine and browser profile; a LAN multiscreen server is a future extension.
- Ops PIN is a simple local gate, not security. Initials are not unique identities.
- The House is tuned as a strong final boss for a short booth run; it is beatable by mixing moves, not by a single fixed pattern.
- Tested on Chromium (desktop + tablet viewport). The stack is standard web APIs (IndexedDB, BroadcastChannel, Service Worker, Web Audio) with fallbacks, but Safari/Firefox were not part of the automated run.
- Picks are hidden **on screen**, not physically: two players sharing one keyboard can see each other's hands. That is why **two controllers are the recommended booth setup** (each player holds their own pad) — with keyboard or touch, agree not to watch hands. The pre-match card and the dock draw the controls; the choose window is intentionally quick from round 2 on, with a longer first-round window for new players.
- The House stage lasts 4–8 rounds, so sometimes there is not enough evidence for a strong tell; the report says so rather than inventing one.
- Verified without physical arcade hardware or a live event; throughput and fun claims rest on the game design, simulation and automated runs, not on invented booth metrics.
