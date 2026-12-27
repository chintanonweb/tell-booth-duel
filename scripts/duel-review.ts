/**
 * Task 1 review captures for the Paper Sky duel (screenshots + one real-speed full duel).
 *
 *   1. npm run build
 *   2. npm run preview        (serves http://localhost:4173/tell-booth-duel/)
 *   3. npx tsx scripts/duel-review.ts shots|video|all
 *
 * Screenshots use a small virtual animation clock so the reveal freeze frames are reproducible.
 * The recording runs at normal real speed. Both are written outside the repo to ../docs/duel-review/.
 * Matches are never saved here, so no booth data is created by this review tool.
 */
import { chromium, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.TELL_URL ?? 'http://localhost:4173/tell-booth-duel/';
const OUT = resolve('..', 'docs', 'duel-review');
const VIDEO_TMP = resolve(OUT, '.video-tmp');

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
] as const;

/** The same five-round duel is used for screenshots and the recording: CLASH, WIN, TELL, READ, READ (match). */
const DUEL_ROUNDS = [
  ['KeyD', 'KeyL'], // R1: GUARD vs GUARD -> CLASH
  ['KeyA', 'KeyK'], // R2: STRIKE interrupts CHARGE -> NIMBUS +1, STRIKE armed
  ['KeyA', 'KeyK'], // R3: NIMBUS repeats armed STRIKE and wins -> TELL +2
  ['KeyA', 'KeyL'], // R4: GUARD blocks STRIKE -> READ for EMBER +2, GUARD armed
  ['KeyS', 'KeyL'], // R5: CHARGE breaks armed GUARD -> READ for NIMBUS +2, match 5-2
] as const;

interface VClock {
  freeze: () => void;
  resume: () => void;
  step: (ms?: number) => Promise<void>;
}

/**
 * Installed before any page script. Kept as a plain string so no bundler helper (e.g. __name from tsx/esbuild)
 * ends up inside the serialized init script. Lets the review tool freeze or step requestAnimationFrame + performance.now.
 */
const CLOCK_INIT = `
(() => {
  const realRAF = window.requestAnimationFrame.bind(window);
  const realCAF = window.cancelAnimationFrame.bind(window);
  const realNow = performance.now.bind(performance);
  let lastReal = realNow();
  let vbase = 0;
  let manual = 0;
  let frozen = false;
  const pending = new Map();
  let nextId = 0;
  const vnow = () => {
    if (!frozen) {
      const r = realNow();
      vbase += Math.max(0, r - lastReal);
      lastReal = r;
    }
    return vbase + manual;
  };
  window.requestAnimationFrame = (cb) => {
    nextId += 1;
    const id = nextId;
    const real = realRAF(() => {
      pending.delete(id);
      cb(vnow());
    });
    pending.set(id, real);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const real = pending.get(id);
    if (real !== undefined) {
      pending.delete(id);
      realCAF(real);
    } else {
      realCAF(id);
    }
  };
  Object.defineProperty(performance, 'now', { value: () => vnow(), configurable: true });
  window.__vclock = {
    freeze() {
      if (!frozen) {
        frozen = true;
        manual = 0;
        lastReal = realNow();
      }
    },
    resume() {
      if (frozen) {
        frozen = false;
        lastReal = realNow();
        manual = 0;
      }
    },
    async step(ms = 20) {
      let left = ms;
      while (left > 0) {
        const d = Math.min(20, left);
        manual += d;
        left -= d;
        // Two real frames per virtual step: one runs the game loop, one lets React commit.
        await new Promise((done) => realRAF(() => done()));
        await new Promise((done) => realRAF(() => done()));
      }
    },
  };
})();
`;

async function step(page: Page, ms = 20): Promise<void> {
  await page.evaluate((d) => (window as unknown as { __vclock: VClock }).__vclock.step(d), ms);
}

async function freeze(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __vclock: VClock }).__vclock.freeze());
}

async function openDuel(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.waitForSelector('[data-testid="start-button"]', { timeout: 20_000 });
  await page.getByTestId('start-button').click();
  await page.waitForSelector('[data-testid="mode-duel"]');
  await page.getByTestId('mode-duel').click();
  await page.waitForSelector('[data-testid="duel-intro"]', { timeout: 8000 });
  await page.waitForSelector('[data-testid="duel-intro"]', { state: 'detached', timeout: 8000 });
  await page.waitForSelector('[data-testid="arena-choose"]');
}

async function shot(page: Page, dir: string, name: string, options?: { animations?: 'disabled' | 'allow' }): Promise<void> {
  await page.screenshot({ path: resolve(dir, `${name}.png`), ...options });
  console.log('  shot', name);
}

/** Press P1's key, confirm the generic LOCKED state, then P2's key. Leaves the game in the lock beat. */
async function lockRound(page: Page, p1Key: string, p2Key: string): Promise<void> {
  await page.waitForSelector('[data-testid="arena-choose"]', { timeout: 5000 });
  await page.keyboard.press(p1Key);
  await page.waitForSelector('[data-testid="panel-p1"] [data-testid="status-locked"]', { timeout: 2000 });
  await page.keyboard.press(p2Key);
  await page.waitForSelector('[data-testid="arena-locked"]', { timeout: 3000 });
}

async function stepUntilRevealElapsed(page: Page, targetMs: number): Promise<void> {
  for (let i = 0; i < 300; i += 1) {
    if ((await page.locator('[data-testid="arena-reveal"]').count()) > 0) {
      const t = Number((await page.getAttribute('[data-testid="arena-reveal"]', 'data-timeline')) ?? '0');
      if (t >= targetMs) return;
    }
    await step(page, 20);
  }
  throw new Error(`Reveal never reached ${targetMs} ms`);
}

async function finishReveal(page: Page): Promise<void> {
  for (let i = 0; i < 300; i += 1) {
    if ((await page.locator('[data-testid="arena-reveal"]').count()) === 0) return;
    await step(page, 20);
  }
  throw new Error('Reveal never finished');
}

/* -------------------------------------------------------------------------- */
/*                                  Screenshots                               */
/* -------------------------------------------------------------------------- */

async function captureShots(browser: Browser): Promise<void> {
  for (const vp of VIEWPORTS) {
    const dir = resolve(OUT, vp.name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await page.addInitScript(CLOCK_INIT);
    await openDuel(page);
    await freeze(page);
    await page.waitForTimeout(450);
    console.log(vp.name);
    await shot(page, dir, '01-idle');

    // Round 1 (CLASH): both GUARD. The lock beat holds indefinitely while the clock is frozen.
    await lockRound(page, ...DUEL_ROUNDS[0]);
    await page.waitForTimeout(320);
    await shot(page, dir, '02-locked');
    await stepUntilRevealElapsed(page, 240);
    await page.waitForTimeout(520);
    await shot(page, dir, '03-clash');
    await stepUntilRevealElapsed(page, 530);
    await page.waitForTimeout(160);
    await shot(page, dir, '03b-clash-bounce');
    await finishReveal(page);

    // Round 2 (WIN): STRIKE interrupts CHARGE.
    await lockRound(page, ...DUEL_ROUNDS[1]);
    await stepUntilRevealElapsed(page, 360);
    await page.waitForTimeout(520);
    await shot(page, dir, '04-win');
    await stepUntilRevealElapsed(page, 780);
    await page.waitForTimeout(560);
    await shot(page, dir, '04b-win-armed');
    await finishReveal(page);

    // Round 3 (TELL): NIMBUS repeats the armed STRIKE.
    await lockRound(page, ...DUEL_ROUNDS[2]);
    await stepUntilRevealElapsed(page, 260);
    await page.waitForTimeout(600);
    await shot(page, dir, '05-tell');
    await finishReveal(page);

    // Round 4 (READ): EMBER's GUARD blocks the repeated STRIKE.
    await lockRound(page, ...DUEL_ROUNDS[3]);
    await stepUntilRevealElapsed(page, 230);
    await page.waitForTimeout(70);
    await shot(page, dir, '06a-read-shatter');
    await stepUntilRevealElapsed(page, 290);
    await page.waitForTimeout(100);
    await shot(page, dir, '06-read');
    await stepUntilRevealElapsed(page, 440);
    await shot(page, dir, '06b-read-fly');
    await stepUntilRevealElapsed(page, 640);
    await page.waitForTimeout(90);
    await shot(page, dir, '06c-read-aftermath');
    await stepUntilRevealElapsed(page, 1120);
    await page.waitForTimeout(480);
    await shot(page, dir, '06d-read-new-tell');
    await finishReveal(page);

    // Round 5 (READ): NIMBUS's CHARGE breaks EMBER's armed GUARD, 5-2, match end.
    // The winner celebration holds ~1.5 s; any key skips to the initials panel.
    await lockRound(page, ...DUEL_ROUNDS[4]);
    await stepUntilRevealElapsed(page, 300);
    await finishReveal(page);
    await page.waitForSelector('[data-testid="match-celebration"]', { timeout: 6000 });
    // Fast-forward CSS entrances and capture at once: the 1.5 s auto-advance timer is real time.
    await shot(page, dir, '07-winner-celebration', { animations: 'disabled' });
    // A non-character key skips the celebration and is harmless if it already advanced.
    await page.keyboard.press('ShiftLeft');
    await page.waitForSelector('[data-testid="duel-result"]', { timeout: 3000 });
    await page.waitForTimeout(650);
    await shot(page, dir, '08-match-end');

    await context.close();
  }
}

/* -------------------------------------------------------------------------- */
/*                               Real-speed video                             */
/* -------------------------------------------------------------------------- */

async function recordDuel(browser: Browser): Promise<void> {
  rmSync(VIDEO_TMP, { recursive: true, force: true });
  mkdirSync(VIDEO_TMP, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: VIDEO_TMP, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();
  await openDuel(page);
  await page.waitForTimeout(500);
  for (let i = 0; i < DUEL_ROUNDS.length; i += 1) {
    if (i > 0) await page.waitForSelector('[data-testid="arena-choose"]', { timeout: 8000 });
    const [p1Key, p2Key] = DUEL_ROUNDS[i]!;
    await page.waitForTimeout(650);
    await page.keyboard.press(p1Key);
    await page.waitForTimeout(420);
    await page.keyboard.press(p2Key);
  }
  await page.waitForSelector('[data-testid="duel-result"]', { timeout: 15_000 });
  await page.waitForTimeout(2800);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not expose a video');
  const webm = await video.path();
  const mp4 = resolve(OUT, 'duel-full-1440x900.mp4');
  execFileSync(
    'ffmpeg',
    ['-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', '-an', mp4],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  rmSync(VIDEO_TMP, { recursive: true, force: true });
  console.log('video', mp4);
}

/* -------------------------------------------------------------------------- */

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'all';
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    if (mode === 'shots' || mode === 'all') await captureShots(browser);
    if (mode === 'video' || mode === 'all') await recordDuel(browser);
  } finally {
    await browser.close();
  }
  const files = readdirSync(OUT).filter((f) => !f.startsWith('.'));
  console.log('output dir:', OUT, existsSync(OUT) ? `(${files.length} entries)` : '');
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
