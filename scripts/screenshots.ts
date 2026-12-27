/**
 * Captures the documentation screenshots from the production preview build.
 *
 *   1. npm run build
 *   2. npm run preview        (serves http://localhost:4173/tell-booth-duel/)
 *   3. npm run shots
 *
 * Uses a fresh browser context (clean IndexedDB) every run. No mock data: every score,
 * name and report shown in the screenshots comes from playing the real app.
 */
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.TELL_URL ?? 'http://localhost:4173/tell-booth-duel/';
const OUT = resolve('docs/screenshots');
mkdirSync(OUT, { recursive: true });

const shot = async (page: Page, name: string, fullPage = false): Promise<void> => {
  await page.screenshot({ path: resolve(OUT, `${name}.png`), fullPage });
  console.log('shot', name);
};

async function openAttract(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.waitForSelector('[data-testid="wordmark"]');
  await page.waitForTimeout(700);
}

async function playLadderRun(page: Page): Promise<number> {
  const COUNTER: Record<string, string> = { STRIKE: 'KeyD', CHARGE: 'KeyA', GUARD: 'KeyS' };
  let nextKey = 'KeyD';
  let rounds = 0;
  const start = Date.now();
  while (Date.now() - start < 90_000) {
    if ((await page.locator('[data-testid="ladder-summary"]').count()) > 0) break;
    if ((await page.locator('[data-testid="arena-choose"]').count()) > 0) {
      await page.keyboard.press(nextKey);
      const revealed = await page
        .waitForSelector('[data-testid="arena-reveal"]', { timeout: 4000 })
        .then(() => true)
        .catch(() => false);
      if (revealed) {
        const bot = (await page.getAttribute('[data-testid="reveal-right"]', 'data-action')) ?? 'GUARD';
        rounds += 1;
        nextKey = COUNTER[bot] ?? 'KeyD';
        await page.waitForTimeout(1750);
      }
    } else {
      await page.waitForTimeout(120);
    }
  }
  if (rounds === 0) throw new Error('Ladder produced no rounds');
  await page.waitForSelector('[data-testid="ladder-summary"]', { timeout: 8000 });
  await page.waitForTimeout(600);
  return Number((await page.getAttribute('[data-testid="ladder-summary"]', 'data-cleared')) ?? '0');
}

async function main(): Promise<void> {
  const browser: Browser = await chromium.launch();
  const context: BrowserContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors: string[] = [];
  const watch = (p: Page, label: string) => {
    p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${label}: ${m.text()}`);
    });
  };

  const game = await context.newPage();
  watch(game, 'game');
  await openAttract(game);
  await shot(game, '01-attract');

  const board = await context.newPage();
  watch(board, 'board');
  await board.setViewportSize({ width: 1440, height: 900 });
  await board.goto(`${BASE}?screen=board`);
  await board.waitForSelector('[data-testid="board"]');

  const ops = await context.newPage();
  watch(ops, 'ops');
  await ops.setViewportSize({ width: 1440, height: 900 });
  await ops.goto(`${BASE}?screen=ops`);
  await ops.waitForSelector('[data-testid="ops-pin-input"]');
  await ops.fill('[data-testid="ops-pin-input"]', '9000');
  await ops.click('[data-testid="ops-unlock"]');
  await ops.waitForSelector('[data-testid="ops-dashboard"]');
  await ops.fill('[data-testid="ops-queue-input"]', 'mika');
  await ops.click('[data-testid="ops-queue-add"]');
  await ops.fill('[data-testid="ops-queue-input"]', 'ren');
  await ops.click('[data-testid="ops-queue-add"]');
  await ops.fill('[data-testid="ops-queue-input"]', 'sora');
  await ops.click('[data-testid="ops-queue-add"]');
  await ops.waitForTimeout(300);
  await shot(ops, '10-ops', true);

  // ---- Duel: mode select, choose, TELL armed, READ reveal, result ----
  await game.bringToFront();
  await game.getByTestId('start-button').click();
  await game.waitForSelector('[data-testid="mode-duel"]');
  await game.waitForTimeout(300);
  await shot(game, '02-mode');

  await game.getByTestId('mode-duel').click();
  await game.waitForSelector('[data-testid="duel-intro"]');
  await game.waitForTimeout(300);
  await shot(game, '03-duel-intro');
  await game.waitForSelector('[data-testid="duel-intro"]', { state: 'detached', timeout: 6000 });
  await game.waitForSelector('[data-testid="arena-choose"]');
  await shot(game, '04-duel-choose');

  // Round 1: P1 STRIKE (A), P2 CHARGE (K) -> P1 +1, STRIKE armed as a TELL.
  await game.keyboard.press('KeyA');
  await game.keyboard.press('KeyK');
  await game.waitForSelector('[data-testid="arena-reveal"]', { timeout: 4000 });
  await game.waitForSelector('[data-testid="arena-choose"]', { timeout: 6000 });
  await shot(game, '05-duel-tell-armed');

  // Round 2: P1 repeats STRIKE, P2 reads with GUARD (L) -> READ! P2 +2.
  await game.keyboard.press('KeyA');
  await game.keyboard.press('KeyL');
  await game.waitForSelector('[data-testid="arena-locked"]', { timeout: 3000 });
  await game.waitForSelector('[data-testid="arena-reveal"]', { timeout: 4000 });
  await game.waitForTimeout(280);
  await shot(game, '06-duel-read-reveal');
  await board.waitForTimeout(320);
  await board.bringToFront();
  await shot(board, '07-board-live');
  await game.bringToFront();

  // Finish with P1 GUARD (D) vs P2 STRIKE (J) each round -> TELLs for P1 -> 6-2.
  for (let i = 0; i < 10; i += 1) {
    await game.waitForSelector('[data-testid="arena-choose"], [data-testid="duel-result"]', { timeout: 8000 });
    if ((await game.locator('[data-testid="duel-result"]').count()) > 0) break;
    await game.keyboard.press('KeyD');
    await game.keyboard.press('KeyJ');
    await game.waitForSelector('[data-testid="arena-reveal"]', { timeout: 4000 });
  }
  await game.waitForSelector('[data-testid="duel-result"]', { timeout: 8000 });
  await game.getByTestId('input-winner').fill('ace');
  await game.getByTestId('input-loser').fill('bob');
  await game.waitForTimeout(400);
  await shot(game, '08-duel-result');
  await game.getByTestId('save-menu').click();
  await game.waitForSelector('[data-testid="mode-duel"]', { timeout: 6000 });

  await board.waitForTimeout(1200);
  await board.bringToFront();
  await board.waitForTimeout(300);
  await shot(board, '09-board-idle');

  // ---- Ladder: intro + run until The House scouting report ----
  await game.bringToFront();
  await game.getByTestId('mode-ladder').click();
  await game.waitForSelector('[data-testid="ladder-intro"]');
  await game.waitForTimeout(350);
  await shot(game, '11-ladder-intro');

  let cleared = await playLadderRun(game);
  for (let attempt = 0; attempt < 3 && cleared < 2; attempt += 1) {
    await game.getByTestId('ladder-again').click();
    await game.waitForSelector('[data-testid="ladder-intro"]', { timeout: 6000 });
    cleared = await playLadderRun(game);
  }
  await game.waitForTimeout(500);
  await shot(game, '12-ladder-summary', true);
  await game.getByTestId('input-ladder-name').fill('kai');
  await game.getByTestId('ladder-menu').click();
  await game.waitForSelector('[data-testid="mode-duel"]', { timeout: 6000 });

  await board.bringToFront();
  await board.waitForTimeout(1500);
  await shot(board, '13-board-with-ladder');

  // ---- Ops after data exists ----
  await ops.bringToFront();
  await ops.waitForTimeout(1500);
  await shot(ops, '10-ops', true);

  // ---- Tablet (touch) layout ----
  const tabletCtx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const tablet = await tabletCtx.newPage();
  await tablet.goto(BASE);
  await tablet.waitForSelector('[data-testid="wordmark"]');
  await tablet.waitForTimeout(500);
  await shot(tablet, '14-tablet-attract');
  await tablet.getByTestId('start-button').tap();
  await tablet.getByTestId('mode-duel').tap();
  await tablet.waitForSelector('[data-testid="duel-intro"]', { state: 'detached', timeout: 6000 });
  await tablet.getByTestId('pick-p1-GUARD').tap();
  await tablet.waitForTimeout(150);
  await shot(tablet, '15-tablet-duel');
  await tabletCtx.close();

  await browser.close();
  console.log('screenshots complete; page errors:', errors.length === 0 ? 'none' : errors);
  if (errors.length > 0) process.exitCode = 1;
}

await main();
