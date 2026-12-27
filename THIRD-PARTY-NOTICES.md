# Third-Party Notices for TELL

TELL's source code is licensed under the MIT License (see `LICENSE`).
The built site (`dist/`) redistributes the following third-party components:

## Fonts — SIL Open Font License 1.1

The built app self-hosts the following font files from `@fontsource-variable` packages. Their full license texts are copied into `public/licenses/` and therefore shipped at `/licenses/` in the deployed build.

| Font | Package | License text |
|---|---|---|
| **Space Grotesk** (variable) | `@fontsource-variable/space-grotesk` | `public/licenses/space-grotesk-OFL.txt` |
| **JetBrains Mono** (variable) | `@fontsource-variable/jetbrains-mono` | `public/licenses/jetbrains-mono-OFL.txt` |

Both are licensed under the SIL Open Font License, Version 1.1. The OFL permits bundling and redistribution with software provided the copyright notice and license are included and the fonts are not sold by themselves. "JetBrains" is a trademark of JetBrains s.r.o.; the font is used under its own name and license, not as a logo.

## Runtime libraries

The JavaScript bundle includes open-source packages installed via npm (React, React DOM, `idb`, `workbox-window`, `@fontsource-variable/*`). Their license metadata is available in each package under `node_modules/<package>/LICENSE` or `package.json`. They are not vendored into this repository; they are reproduced in the built bundle under their respective licenses (MIT, Apache-2.0, BSD-3-Clause, ISC, 0BSD). Run `npx license-checker --production --summary` (after installing it) if you need a full machine-generated report.

## Original work

All game names, copy, icons, illustrations (SVG icons, skyline, starfield, arena cards), animations, sounds (Web Audio synthesis) and the TELL wordmark were created for this project. No Riot Games, Cloud9 or JetBrains artwork, logos, champions, maps or audio are included. "Cloud9" and "JetBrains" appear only as descriptive references to the hackathon and its sponsors.
