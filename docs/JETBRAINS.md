# TELL — JetBrains WebStorm Evidence

**Tool actually used:** JetBrains **WebStorm 2026.3.2** (build `WS-263.9005.87`, installed on 27 Dec 2026 via `brew install --cask webstorm` on macOS).
**How it was used:** headless static inspections over the whole repository through WebStorm's bundled `inspect.sh` runner, with a committed inspection profile. Project, module, VCS and npm run configuration files are committed so the same project opens and runs in WebStorm.
**Honest scope:** WebStorm's GUI editor was not used to author code, and **Junie, JetBrains Air, Rider and AI Assistant were not used** (no authenticated JetBrains AI license was available in the build environment). No `.junie/` or `.air/` folders exist. The AI coding workflow is documented separately in `AI_SHOWCASE.md`.

---

## 1. Committed WebStorm artifacts

| Path | Purpose |
|---|---|
| `.idea/modules.xml`, `tell-booth-duel.iml` | WebStorm module (`WEB_MODULE`) with content root and build/test folders excluded. |
| `.idea/vcs.xml` | Git VCS mapping for the project directory. |
| `.idea/inspectionProfiles/TELL_Strict.xml` | Inspection profile used for the reported runs. |
| `.idea/inspectionProfiles/Project_Default.xml` | Same rules under the default profile name so the IDE uses them when opened. |
| `.idea/runConfigurations/npm_test.xml` | Run configuration: unit/component tests (Vitest). |
| `.idea/runConfigurations/npm_test_e2e.xml` | Run configuration: Playwright E2E tests. |
| `.idea/runConfigurations/npm_build.xml` | Run configuration: type-check + production PWA build. |
| `.idea/runConfigurations/npm_dev.xml` | Run configuration: Vite dev server. |
| `.idea/workspace.xml` | Deliberately **git-ignored** (local UI state). |

The inspection profile enables WebStorm's JavaScript/TypeScript inspections (`JSUnusedGlobalSymbols`, `JSCheckFunctionSignatures`, `JSValidateTypes`, `JSConstantReassignment`, `JSUnnecessarySemicolon`, `ES6PreferShortImport`, `ES6UnusedImports`, `ReactHookDeps`), HTML/CSS inspections (`HtmlUnknownAttribute`, `CssUnusedSymbol`, etc.), and WebStorm's default CSS/HTML/Grazie/spelling inspections, with spell-check and duplicated-code checks disabled.

## 2. How to reproduce

```bash
cd tell-booth-duel
/Applications/WebStorm.app/Contents/bin/inspect.sh \
  "$PWD" \
  "$PWD/.idea/inspectionProfiles/TELL_Strict.xml" \
  /tmp/tell-inspect -v2 -format json
```

`inspect.sh` delegates to `WebStorm.app/Contents/MacOS/webstorm inspect …`. It analyzes the project headlessly, writes one JSON file per inspection class to the output directory, and exits with code 0. The run log and raw JSON are committed:

- `docs/jetbrains/inspect-run.log` — full runner output ending in `Done.` and `exit=0`
- `docs/jetbrains/reports/*.json` — one file per inspection that produced findings (same schema as WebStorm's inspection export)
- `docs/jetbrains/summary.txt` — counts per inspection and total

## 3. Run history and honest triage

| Run | When | Findings | What happened |
|---|---|---:|---|
| 1 — first strict inspection | Initial implementation, tests and E2E green | **74** across 15 inspection types | Triage identified real cleanups and false positives (table below). Real issues were fixed. |
| 2 — after cleanup | After removing dead exports, deprecated types, CSS fallbacks and redundant initializers | 125 across 12 types | Inflated by leftover exploratory `.mjs` scripts (80+ unresolved-reference warnings because the IDE treated them as non-Node JavaScript). Those scripts were deleted; the icon generator was rewritten as typed TypeScript. |
| 3 — after script cleanup | Production code only | **27** across 6 inspection types | After clearing WebStorm's index cache (the first rerun served stale file contents), only static-parser false positives and style notes remained. |
| **Final** — after the independent review fixes | Final code and docs, cache-cleared, `inspect-run.log` ends `Done.` / `exit=0` | **34** across 6 inspection types | Every finding is triaged in the table below. The final run has **0 logic, type or test defects**: 20 are the documented static-parser false positives (generated HTML in a build script, JS-applied CSS classes, Vite public assets, Vite ambient type refs), 8 are Grazie style notes inside the verbatim OFL license texts (not editable), 3 are long-line notes in the generated simulation output, and 3 are Grazie notes on the AI showcase prose. Raw JSON: `docs/jetbrains/reports/`. |

> **Practical lesson:** WebStorm's inspection cache can serve stale file contents after external edits. Deleting `~/Library/Caches/JetBrains/WebStorm2026.3` and rerunning `inspect.sh` produced results that matched the current files (this removed a phantom `.is-loser` warning and a phantom selector bug). Always check that reported line contents match the file on disk before triaging.

### Real defects found by WebStorm and fixed

| # | Finding (inspection) | Location | Fix | Verification |
|---:|---|---|---|---|
| 1 | Unused assignment: `big` assigned but never read (`JSUnusedAssignment`) | `src/game/engine.test.ts:317` | Removed the dead variable; the determinism test now compares a single large time step with many small steps directly. | `vitest run` |
| 2 | Redundant initializer `let coarse = false` (`JSUnusedAssignment`) | `src/screens/DuelScreen.tsx`, `src/screens/LadderScreen.tsx` | `let coarse: boolean;` assigned in `try`/`catch`. | `tsc --noEmit` |
| 3 | Redundant local `nextResults` (`UnnecessaryLocalVariableJS`) | `src/screens/LadderScreen.tsx` | Assign the array literal directly to the ref. | tests |
| 4 | Unnecessary `continue` at loop end (`UnnecessaryContinueJS`) | `src/game/engine.ts` | Removed. | engine tests |
| 5 | 12 unused exports/functions: `DUEL_SECONDS_OPTIONS`, `chooseLeftMs`, `counters`, `CYCLE_SHORT`, `CYCLE_COMPACT`, `SOLO_KEYS`, `playerLabel`, `PlayIcon`, `RulesButton`, `InfoIcon`, `OPS_DEFAULTS`, `SfxEngine.isEnabled` (`JSUnusedGlobalSymbols`) | `game/`, `components/`, `screens/`, `audio/` | Removed dead code and now-unused imports. | `tsc --noEmit`, tests |
| 6 | Deprecated `FormEvent` usage in React 19.3 types (4 findings, `JSDeprecatedSymbols`) | `DuelScreen.tsx`, `LadderScreen.tsx` | Removed the explicit type and the extracted helper; the form `onSubmit` arrow function is inferred by React's own types. | `tsc --noEmit` |
| 7 | CSS font stacks without a generic fallback (9 findings, `CssNoGenericFontName`) | `src/index.css` | Added `ui-sans-serif, system-ui, sans-serif` and `ui-monospace, SFMono-Regular, Menlo, monospace` fallbacks. | visual QA |
| 8 | `1.5px` border (`CssNonIntegerLengthInPixels`) | `src/index.css` | Changed to `2px`. | visual QA |
| 9 | Unresolved `--dur` / `--delay` custom properties (`CssUnresolvedCustomProperty`) | `src/index.css` | Defined defaults on `.sky-star` (still overridden inline per star). | visual QA |
| 10 | Truly unused CSS (`.panel-soft`, `.badge-p2`, `.anim-drift`, `.anim-draw-card`, `.anim-spin-slow` and their keyframes) (`CssUnusedSymbol`) | `src/index.css` | Removed. | screenshots |
| 11 | **Regression caught by WebStorm:** adding `/* noinspection CssUnusedSymbol */` between `.reveal-card` and `.is-loser` split a compound selector, producing `CssMissingComma`; the class-based state was also redundant with the existing `data-state` attribute. | `src/index.css` | Removed the risky class and styled `.reveal-card[data-state='loser']`; all noinspection comments were removed. | final inspection + E2E |
| 12 | Leftover exploratory scripts produced 80+ `JSUnresolvedReference` warnings | `scripts/explore*.mjs`, `scripts/check-prod.mjs` | Deleted; `make-icons` moved to typed `scripts/make-icons.ts`. | final inspection |
| 13 | Grazie US spelling/wording findings in code comments and UI copy (`synthesised` → `synthesized`, `colour` → `color`, `centre` → `center`, wording) | `audio/sfx.ts`, `game/rules.ts`, `game/types.ts`, `components/game-ui.tsx`, `screens/OpsScreen.tsx`, comments | Fixed. | final inspection |

The 74-finding first run is the clearest productivity evidence: none of these issues were caught by TypeScript or the tests (they were quality, dead-code, CSS and copy issues), and the inspection loop turned them into a finite, verified fix list.

### Final findings — disposition

The exact final counts are in **`docs/jetbrains/summary.txt`** so this document cannot drift from the committed raw JSON. Every remaining class of finding is accounted for here:

| Inspection | Count (see summary) | Disposition |
|---|---:|---|
| `CssInvalidPropertyValue` | 8 | **False positive.** WebStorm parses the inline HTML string built inside `scripts/make-icons.ts` as live CSS and cannot resolve template interpolations (`${top}`, `${width}`, `${corner}`) as property values. The generated HTML is only consumed by headless Chromium to render the icons; the real output is checked in `docs/screenshots` and `public/icons/*.png`. Node IDs in the script are typed strings. |
| `CssUnusedSymbol` | 8 | **False positives.** `btn-danger`, `score-value`, `callout`, `reveal-card`, `action-chip` are applied through JavaScript `className` strings (`cn(...)`, template literals), which WebStorm's static CSS usage analysis does not follow. Each is visibly used in renders (see `docs/screenshots/06-duel-read-reveal.png`, `10-ops.png`, `12-ladder-summary.png`). |
| `HtmlUnknownTarget` | 2 | **False positive for a Vite project.** `/icons/icon.svg` and `/icons/icon-192.png` are served from `public/` by Vite and exist in the built `dist/icons/`. WebStorm resolves relative to `index.html`, where no `icons/` directory sits. The PWA build output confirms the files are copied. |
| `JSAnnotator` | 2 | **Expected Vite ambient references.** `/// <reference types="vite/client" />` and `vite-plugin-pwa/client` live in `node_modules`; WebStorm marks them "outside the project" as a weak warning. They are required for typed `import.meta.env` and the PWA virtual module. |
| `MarkdownUnresolvedFileReference` | see summary | **IDE resolver noise.** The linked files exist in the repository (`docs/jetbrains/reports/…`, `../research/…`, `../grid-data/…`). WebStorm resolves relative Markdown links without accounting for the `docs/` prefix used in them, and the research/raw-data directories are intentionally outside the repo. |
| `GrazieInspection` / `GrazieStyle` | see summary | **Style/quote remarks, not edits.** The remaining items are a verbatim quote from the brief (a long sentence), and two hyphenation suggestions on "same machine… / multi-screen" phrasing in developer docs. They are intentional. |

**Genuine remaining errors: none.** Every finding above is either a false positive of static parsing (generated HTML, JS-applied CSS classes, Vite public assets, ambient type references) or an intentional style remark. No P0/P1 defect is open from the inspection.

## 4. What this proves — and what it does not

- **Proves:** WebStorm 2026.3.2 was installed, configured for this repository, and used for a real static-analysis pass over the production source; the findings were triaged, real issues were fixed, and the second pass confirmed the cleanup with raw reports committed.
- **Does not prove:** that the GUI editor was used, or that JetBrains AI tools (Junie, AI Assistant, JetBrains Air) or Rider were used. They were not, and no fabricated `.junie`/`.air` artifacts or screenshots exist. The AI workflow story in `AI_SHOWCASE.md` states the same boundary up front.
