/**
 * Review captures for the Paper Sky screens, the Ladder and the route from Task 1-3.
 *
 *   1. npm run build
 *   2. npm run preview        (serves http://localhost:4173/tell-booth-duel/)
 *   3. npx tsx scripts/screen-review.ts shots|video|all
 *
 * Playwright drives the real production build with fresh browser contexts (clean IndexedDB).
 * Matches played here are saved through the normal UI with initials ACE / JON / KAI so the Board
 * and Ops screenshots show real data. Outputs are written outside the repo to ../docs/screen-review/.
 */
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.TELL_URL ?? 'http://localhost:4173/tell-booth-duel/';
const OUT = resolve('..', 'docs', 'screen-review');
const VIDEO_TMP = resolve(OUT, '.video-tmp');

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
] as const;

const T = {
  wordmark: '[data-testid="wordmark"]',
  start: '[data-testid="start-button"]',
  modeDuel: '[data-testid="mode-duel"]',
  modeLadder: '[data-testid="mode-ladder"]',
  intro: '[data-testid="duel-intro"]',
  arenaChoose: '[data-testid="arena-choose"]',
  arenaReveal: '[data-testid="arena-reveal"]',
  result: '[data-testid="duel-result"]',
  celebration: '[data-testid="match-celebration"]',
  ladderIntro: '[data-testid="ladder-intro"]',
  ladderSummary: '[data-testid="ladder-summary"]',
} as const;

const COUNTER_KEY: Record<string, string> = { STRIKE: 'KeyD', CHARGE: 'KeyA', GUARD: 'KeyS' };

async function shot(
  page: Page,
  dir: string,
  name: string,
  options: { fullPage?: boolean; animations?: 'disabled' | 'allow' } = {},
): Promise<void> {
  await page.screenshot({ path: resolve(dir, `${name}.png`), ...options });
  console.log('  shot', name);
}

async function openAttract(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.waitForSelector(T.wordmark, { timeout: 20_000 });
  await page.waitForTimeout(550);
}

async function openMode(page: Page): Promise<void> {
  await page.getByTestId('start-button').click();
  await page.waitForSelector(T.modeDuel, { timeout: 8000 });
  await page.waitForTimeout(250);
}

async function waitNextChoose(page: Page): Promise<void> {
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="arena-reveal"]') && !document.querySelector('[data-testid="match-celebration"]'),
    { timeout: 6000 },
  );
  await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
}

/** Five-round narrative duel with a READ capture and celebration; saves as ACE over JON. */
async function playDuelWithShots(page: Page, dir: string): Promise<void> {
  await page.getByTestId('mode-duel').click();
  await page.waitForSelector(T.intro, { timeout: 6000 });
  await page.waitForTimeout(320);
  await shot(page, dir, '03-duel-intro');
  await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
  await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
  await page.waitForTimeout(220);
  await shot(page, dir, '04-duel-choose');

  const rounds: Array<[string, string]> = [
    ['KeyD', 'KeyL'], // CLASH
    ['KeyA', 'KeyK'], // WIN, NIMBUS +1
    ['KeyA', 'KeyK'], // TELL, NIMBUS +2
    ['KeyA', 'KeyL'], // READ, EMBER +2 (captured)
    ['KeyS', 'KeyL'], // READ, NIMBUS +2, match 5-2
  ];
  for (let i = 0; i < rounds.length; i += 1) {
    if (i > 0) await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    const [p1, p2] = rounds[i]!;
    await page.keyboard.press(p1);
    await page.keyboard.press(p2);
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    if (i === 3) {
      await page.waitForTimeout(250);
      await shot(page, dir, '05-duel-read');
      await waitNextChoose(page);
    } else if (i < 4) {
      await waitNextChoose(page);
    }
  }
  await page.waitForSelector(T.celebration, { timeout: 8000 });
  await shot(page, dir, '06-duel-celebration', { animations: 'disabled' });
  await page.keyboard.press('ShiftLeft');
  await page.waitForSelector(T.result, { timeout: 3000 });
  await page.waitForTimeout(600);
  await shot(page, dir, '07-duel-result');
  await page.getByTestId('input-winner').fill('ace');
  await page.getByTestId('input-loser').fill('jon');
  await page.getByTestId('save-menu').click();
  await page.waitForSelector(T.modeDuel, { timeout: 6000 });
}

/** Play the Ladder with a counter-last policy until the scouting report appears. Returns the cleared count. */
async function playLadder(
  page: Page,
  capture?: { dir: string; shot: typeof shot },
): Promise<number> {
  await page.getByTestId('mode-ladder').click();
  await page.waitForSelector(T.ladderIntro, { timeout: 6000 });
  if (capture) {
    await page.waitForTimeout(260);
    await capture.shot(page, capture.dir, '08-ladder-intro');
  }
  await page.waitForSelector(T.ladderIntro, { state: 'detached', timeout: 6000 });
  await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
  if (capture) {
    await page.waitForTimeout(200);
    await capture.shot(page, capture.dir, '09-ladder-choose');
  }

  let nextKey = 'KeyD';
  let capturedReveal = false;
  const start = Date.now();
  while (Date.now() - start < 175_000) {
    if ((await page.locator(T.ladderSummary).count()) > 0) break;
    if ((await page.locator(T.arenaChoose).count()) > 0) {
      await page.keyboard.press(nextKey);
      const revealed = await page
        .waitForSelector(T.arenaReveal, { timeout: 4000 })
        .then(() => true)
        .catch(() => false);
      if (revealed) {
        if (capture && !capturedReveal && (await page.getAttribute('[data-testid="reveal-right"]', 'data-action'))) {
          await page.waitForTimeout(230);
          await capture.shot(page, capture.dir, '10-ladder-reveal');
          capturedReveal = true;
        }
        const botAction = await page.getAttribute('[data-testid="reveal-right"]', 'data-action');
        nextKey = (botAction && COUNTER_KEY[botAction]) || 'KeyD';
        await page
          .waitForFunction(() => !document.querySelector('[data-testid="arena-reveal"]'), { timeout: 5000 })
          .catch(() => {});
      }
    } else {
      await page.waitForTimeout(120);
    }
  }
  await page.waitForSelector(T.ladderSummary, { timeout: 10_000 });
  return Number((await page.getAttribute(T.ladderSummary, 'data-cleared')) ?? '0');
}

async function captureAll(browser: Browser): Promise<void> {
  for (const vp of VIEWPORTS) {
    const dir = resolve(OUT, vp.name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    console.log(vp.name);

    // Attract -> Mode.
    await openAttract(page);
    await shot(page, dir, '01-attract');
    await openMode(page);
    await shot(page, dir, '02-mode');

    // Duel: intro, choose, READ, celebration, result (saved as ACE / JON).
    await playDuelWithShots(page, dir);

    // Ladder: intro, choose, reveal, report (saved as KAI when at least one stage is cleared).
    const cleared = await playLadder(page, { dir, shot });
    await page.waitForTimeout(450);
    await shot(page, dir, '11-ladder-summary');
    await page.getByTestId('input-ladder-name').fill('kai');
    await page.getByTestId('ladder-menu').click();
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });
    console.log('  ladder cleared stages:', cleared);

    // Board idle (after a saved duel + ladder run).
    const board = await context.newPage();
    await board.setViewportSize({ width: vp.width, height: vp.height });
    await board.goto(`${BASE}?screen=board`);
    await board.waitForSelector('[data-testid="board"]', { timeout: 15_000 });
    await board.waitForTimeout(700);
    await shot(board, dir, '12-board-idle');
    const boardScroll = await board.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
    if (boardScroll) await shot(board, dir, '12-board-idle-full', { fullPage: true });

    // Board live: start a duel in the game page, one hidden pick first, then the reveal.
    await page.getByTestId('mode-duel').click();
    await page.waitForSelector(T.intro, { timeout: 6000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.keyboard.press('KeyD');
    await board.waitForFunction(
      () => document.querySelector('[data-testid="board-live-active"]') !== null,
      { timeout: 5000 },
    );
    await board.waitForTimeout(350);
    await shot(board, dir, '13-board-live-choosing');
    await page.keyboard.press('KeyL');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await board.waitForFunction(
      () => document.querySelector('[data-testid="board-phase"]')?.textContent === 'REVEAL',
      { timeout: 3000 },
    );
    await board.waitForTimeout(140);
    await shot(board, dir, '14-board-live-reveal');
    await board.close();

    // Ops: PIN gate, then dashboard (shows the saved match + ladder data).
    const ops = await context.newPage();
    await ops.setViewportSize({ width: vp.width, height: vp.height });
    await ops.goto(`${BASE}?screen=ops`);
    await ops.waitForSelector('[data-testid="ops-pin-input"]', { timeout: 15_000 });
    await ops.waitForTimeout(300);
    await shot(ops, dir, '15-ops-gate');
    await ops.getByTestId('ops-pin-input').fill('9000');
    await ops.getByTestId('ops-unlock').click();
    await ops.waitForSelector('[data-testid="ops-dashboard"]', { timeout: 8000 });
    await ops.waitForTimeout(600);
    await shot(ops, dir, '16-ops-dashboard');
    const opsScroll = await ops.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
    if (opsScroll) await shot(ops, dir, '16-ops-dashboard-full', { fullPage: true });

    await context.close();
  }
}

async function recordLadder(browser: Browser): Promise<void> {
  rmSync(VIDEO_TMP, { recursive: true, force: true });
  mkdirSync(VIDEO_TMP, { recursive: true });
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: VIDEO_TMP, size: { width: 1440, height: 900 } },
  });
  const page = await context.newPage();
  await openAttract(page);
  await page.waitForTimeout(400);
  await openMode(page);
  await page.waitForTimeout(300);
  const cleared = await playLadder(page);
  await page.waitForTimeout(3200);
  const video = page.video();
  await context.close();
  if (!video) throw new Error('Playwright did not expose the Ladder video');
  const webm = await video.path();
  const mp4 = resolve(OUT, 'ladder-1440x900.mp4');
  execFileSync(
    'ffmpeg',
    ['-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', '-an', mp4],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  rmSync(VIDEO_TMP, { recursive: true, force: true });
  console.log('ladder video', mp4, 'cleared stages', cleared);
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'all';
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    if (mode === 'shots' || mode === 'all') await captureAll(browser);
    if (mode === 'video' || mode === 'all') await recordLadder(browser);
  } finally {
    await browser.close();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
