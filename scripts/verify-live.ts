/** Smoke-tests the deployed GitHub Pages site in a fresh browser context. */
import { chromium } from '@playwright/test';

const LIVE = process.env.TELL_LIVE_URL ?? 'https://chintanonweb.github.io/tell-booth-duel/';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
const badResponses: string[] = [];
page.on('response', (r) => {
  if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`);
});

await page.goto(LIVE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="wordmark"]', { timeout: 20000 });
await page.waitForTimeout(600);
const sw = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  await navigator.serviceWorker.ready;
  return navigator.serviceWorker.controller ? 'controlled' : 'registered-not-controlled';
});
await page.getByTestId('start-button').click();
await page.waitForSelector('[data-testid="mode-duel"]');
await page.getByTestId('mode-duel').click();
await page.waitForSelector('[data-testid="duel-intro"]');
await page.waitForSelector('[data-testid="duel-intro"]', { state: 'detached', timeout: 6000 });
await page.keyboard.press('KeyD');
await page.keyboard.press('KeyJ');
await page.waitForSelector('[data-testid="arena-reveal"]', { timeout: 5000 });
const callout = (await page.getByTestId('callout').innerText()).trim();
await page.getByTestId('duel-exit').click();
await page.waitForSelector('[data-testid="mode-duel"]');

const board = await context.newPage();
await board.goto(`${LIVE}?screen=board`, { waitUntil: 'domcontentloaded' });
await board.waitForSelector('[data-testid="board"]', { timeout: 20000 });
const boardTitle = await board.locator('header').first().innerText();

const ops = await context.newPage();
await ops.goto(`${LIVE}?screen=ops`, { waitUntil: 'domcontentloaded' });
await ops.waitForSelector('[data-testid="ops-pin-input"]', { timeout: 20000 });
await ops.fill('[data-testid="ops-pin-input"]', '9000');
await ops.click('[data-testid="ops-unlock"]');
await ops.waitForSelector('[data-testid="ops-dashboard"]', { timeout: 10000 });

// Offline check on the deployed PWA: reload once so the service worker controls the page, then cut the network.
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid="wordmark"]', { timeout: 20000 });
const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
await context.setOffline(true);
let offlineOk = false;
try {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="wordmark"]', { timeout: 15000 });
  await page.getByTestId('start-button').click();
  await page.waitForSelector('[data-testid="mode-duel"]', { timeout: 8000 });
  offlineOk = true;
} finally {
  await context.setOffline(false);
}

console.log(
  JSON.stringify(
    {
      url: page.url(),
      callout,
      sw,
      controlledAfterReload: controlled,
      offlineOk,
      board: boardTitle.replace(/\s+/g, ' ').slice(0, 60),
      opsUnlocked: true,
      errors,
      badResponses,
    },
    null,
    1,
  ),
);
await browser.close();
if (errors.length || badResponses.length || !callout.includes('P1 takes the round') || !offlineOk || !controlled) process.exitCode = 1;
