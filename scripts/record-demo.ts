/**
 * Records the raw demo clips from the real production build with Playwright video.
 * Requires `npm run preview` on http://localhost:4173 (or set TELL_URL).
 * Output: ../demo/clips/*.webm  (assembled with ffmpeg by demo/assemble.sh)
 */
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.TELL_URL ?? 'http://localhost:4173/tell-booth-duel/';
const CLIPS = resolve('../demo/clips');
const TMP = resolve('../demo/clips/_raw');
rmSync(CLIPS, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const browser: Browser = await chromium.launch({
  args: [
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

async function withRecording<T>(
  name: string,
  fn: (ctx: BrowserContext, recorded: Page) => Promise<T>,
): Promise<T> {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP, size: { width: 1280, height: 720 } },
  });
  const recorded = await ctx.newPage();
  const video = recorded.video();
  const result = await fn(ctx, recorded);
  await ctx.close();
  const src = await video!.path();
  const dest = resolve(CLIPS, `${name}.webm`);
  renameSync(src, dest);
  console.log('clip', name, '->', dest);
  return result;
}

const W = '[data-testid="wordmark"]';
const START = '[data-testid="start-button"]';
const MODE_DUEL = '[data-testid="mode-duel"]';
const MODE_LADDER = '[data-testid="mode-ladder"]';
const CHOOSE = '[data-testid="arena-choose"]';
const REVEAL = '[data-testid="arena-reveal"]';
const RESULT = '[data-testid="duel-result"]';

async function gotoAttract(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.waitForSelector(W);
  await sleep(450);
}

async function beginDuel(page: Page): Promise<void> {
  await page.getByTestId('start-button').click();
  await page.waitForSelector(MODE_DUEL);
  await sleep(300);
  await page.getByTestId('mode-duel').click();
  await page.waitForSelector('[data-testid="duel-intro"]');
  await page.waitForSelector('[data-testid="duel-intro"]', { state: 'detached', timeout: 6000 });
}

async function duelRound(page: Page, p1Key: string, p2Key: string, settleMs = 250): Promise<void> {
  await page.waitForSelector(CHOOSE, { timeout: 8000 });
  await sleep(300);
  await page.keyboard.press(p1Key);
  await page.keyboard.press(p2Key);
  await page.waitForSelector(REVEAL, { timeout: 4000 });
  await sleep(settleMs);
}

/* ------------------------------- 01 intro -------------------------------- */
await withRecording('01-intro', async (ctx, page) => {
  await page.goto(BASE);
  await page.waitForSelector(W);
  await sleep(12_000);
  void ctx;
});

/* ------------------------------- 02 duel --------------------------------- */
await withRecording('02-duel', async (ctx, page) => {
  await gotoAttract(page);
  await beginDuel(page);
  await sleep(300);
  // R1: P1 STRIKE beats P2 CHARGE -> P1 +1, STRIKE armed.
  await duelRound(page, 'KeyA', 'KeyK', 200);
  // R2: P1 repeats STRIKE, P2 guards -> READ! P2 +2, GUARD armed.
  await duelRound(page, 'KeyA', 'KeyL', 250);
  // R3: P1 GUARD beats P2 STRIKE -> P1 +1 (2-2); P2 switched, so normal points.
  await duelRound(page, 'KeyD', 'KeyJ', 200);
  // R4: P1 repeats GUARD, P2 CHARGE beats it -> READ! P2 +2 (2-4), CHARGE armed.
  await duelRound(page, 'KeyD', 'KeyK', 250);
  // R5: P2 repeats CHARGE, P1 GUARD -> TELL! P2 +2 -> 2-6 match over.
  await duelRound(page, 'KeyD', 'KeyK', 200);
  await page.waitForSelector(RESULT, { timeout: 6000 });
  await sleep(2600);
  void ctx;
});

/* --------------------------- 03 result + crown --------------------------- */
await withRecording('03-result-crown', async (ctx, page) => {
  await gotoAttract(page);
  await beginDuel(page);
  for (let i = 0; i < 3; i += 1) {
    await page.waitForSelector(CHOOSE, { timeout: 8000 });
    await sleep(250);
    await page.keyboard.press('KeyD');
    await page.keyboard.press('KeyJ');
    await page.waitForSelector(REVEAL, { timeout: 4000 });
    await sleep(120);
  }
  await page.waitForSelector(RESULT, { timeout: 6000 });
  await sleep(1000);
  await page.getByTestId('input-winner').click();
  await page.getByTestId('input-winner').pressSequentially('ace', { delay: 150 });
  await page.getByTestId('input-loser').click();
  await page.getByTestId('input-loser').pressSequentially('bob', { delay: 150 });
  await sleep(700);
  await page.getByTestId('save-menu').click();
  await page.waitForSelector(MODE_DUEL, { timeout: 6000 });
  await sleep(600);
  await page.getByTestId('mode-back').click();
  await page.waitForSelector(START);
  await sleep(3000);
  void ctx;
});

/* ------------------------------ 04 live board ----------------------------- */
await withRecording('04-board', async (ctx, recordedBoard) => {
  await recordedBoard.goto(`${BASE}?screen=board`);
  await recordedBoard.waitForSelector('[data-testid="board"]');
  await sleep(900);

  // Queue via Ops (third page).
  const ops = await ctx.newPage();
  await ops.goto(`${BASE}?screen=ops`);
  await ops.waitForSelector('[data-testid="ops-pin-input"]');
  await ops.fill('[data-testid="ops-pin-input"]', '9000');
  await ops.click('[data-testid="ops-unlock"]');
  await ops.waitForSelector('[data-testid="ops-dashboard"]');
  for (const name of ['mika', 'ren', 'sora']) {
    await ops.fill('[data-testid="ops-queue-input"]', name);
    await ops.click('[data-testid="ops-queue-add"]');
    await sleep(250);
  }
  await sleep(500);

  // Game page drives the match while the board page is the recorded surface.
  const game = await ctx.newPage();
  await game.goto(BASE);
  await game.waitForSelector(W);
  await sleep(200);
  await beginDuel(game);
  await sleep(250);
  await duelRound(game, 'KeyA', 'KeyK', 200);
  await duelRound(game, 'KeyA', 'KeyL', 250); // READ on the board
  await duelRound(game, 'KeyD', 'KeyJ', 120);
  await duelRound(game, 'KeyD', 'KeyJ', 120); // TELL
  await duelRound(game, 'KeyD', 'KeyJ', 120); // TELL, match over
  await game.waitForSelector(RESULT, { timeout: 6000 });
  await sleep(700);
  await game.getByTestId('input-winner').fill('ace');
  await game.getByTestId('input-loser').fill('bob');
  await game.getByTestId('save-menu').click();
  await game.waitForSelector(MODE_DUEL, { timeout: 6000 });
  await recordedBoard.bringToFront();
  await sleep(3400);
});

/* ------------------------------ 05 ladder --------------------------------- */
async function ladderAttempt(attempt: number): Promise<{ cleared: number; title: string; file: string }> {
  const tempName = `_ladder_try_${attempt}`;
  const info = await withRecording(tempName, async (ctx, page) => {
    await gotoAttract(page);
    await page.getByTestId('start-button').click();
    await page.waitForSelector(MODE_LADDER);
    await sleep(300);
    await page.getByTestId('mode-ladder').click();
    await page.waitForSelector('[data-testid="ladder-intro"]');

    const COUNTER: Record<string, string> = { STRIKE: 'KeyD', CHARGE: 'KeyA', GUARD: 'KeyS' };
    let nextKey = 'KeyD';
    const started = Date.now();
    while (Date.now() - started < 80_000) {
      if ((await page.locator('[data-testid="ladder-summary"]').count()) > 0) break;
      if ((await page.locator(CHOOSE).count()) > 0) {
        await page.keyboard.press(nextKey);
        const revealed = await page
          .waitForSelector(REVEAL, { timeout: 4000 })
          .then(() => true)
          .catch(() => false);
        if (revealed) {
          const bot = (await page.getAttribute('[data-testid="reveal-right"]', 'data-action')) ?? 'GUARD';
          nextKey = COUNTER[bot] ?? 'KeyD';
          await sleep(1750);
        }
      } else {
        await sleep(100);
      }
    }
    await page.waitForSelector('[data-testid="ladder-summary"]', { timeout: 8000 });
    await sleep(4200);
    const cleared = Number((await page.getAttribute('[data-testid="ladder-summary"]', 'data-cleared')) ?? '0');
    const title = (await page.getByTestId('ladder-title').innerText()).trim();
    void ctx;
    return { cleared, title };
  });
  const file = resolve(CLIPS, `${tempName}.webm`);
  return { ...info, file };
}

let ladderDone = false;
let lastLadderFile: string | null = null;
for (let attempt = 1; attempt <= 5 && !ladderDone; attempt += 1) {
  const r = await ladderAttempt(attempt);
  console.log('ladder attempt', attempt, 'cleared', r.cleared, 'title', r.title);
  if (r.cleared >= 2) {
    renameSync(r.file, resolve(CLIPS, '05-ladder.webm'));
    ladderDone = true;
    if (lastLadderFile) rmSync(lastLadderFile, { force: true });
  } else {
    if (lastLadderFile) rmSync(lastLadderFile, { force: true });
    lastLadderFile = r.file;
  }
}
if (!ladderDone) {
  if (lastLadderFile) {
    console.warn('WARNING: no ladder attempt reached The House; keeping the last attempt as 05-ladder.webm');
    renameSync(lastLadderFile, resolve(CLIPS, '05-ladder.webm'));
  } else {
    throw new Error('No ladder clip was recorded');
  }
}
console.log('05-ladder.webm', existsSync(resolve(CLIPS, '05-ladder.webm')) ? 'ok' : 'MISSING');

/* -------------------------------- 06 ops --------------------------------- */
await withRecording('06-ops', async (ctx, page) => {
  await page.goto(`${BASE}?screen=ops`);
  await page.waitForSelector('[data-testid="ops-pin-input"]');
  await sleep(700);
  await page.getByTestId('ops-pin-input').pressSequentially('9000', { delay: 140 });
  await sleep(300);
  await page.getByTestId('ops-unlock').click();
  await page.waitForSelector('[data-testid="ops-dashboard"]');
  await sleep(1000);
  for (const name of ['mika', 'ren']) {
    await page.getByTestId('ops-queue-input').fill(name);
    await sleep(200);
    await page.getByTestId('ops-queue-add').click();
    await sleep(500);
  }
  await sleep(500);
  await page.getByTestId('ops-setting-range-all').click();
  await sleep(1000);
  await page.getByTestId('ops-export').click();
  await sleep(900);
  await page.getByTestId('ops-clear-day').click();
  await sleep(450);
  await page.getByTestId('ops-clear-day').click();
  await sleep(1300);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await sleep(900);
  void ctx;
});

/* ------------------------------- 07 outro -------------------------------- */
await withRecording('07-outro', async (ctx, page) => {
  await page.goto(BASE);
  await page.waitForSelector(W);
  await sleep(23_800);
  void ctx;
});

await browser.close();
console.log('recording complete');
