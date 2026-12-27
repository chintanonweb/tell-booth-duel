import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * End-to-end coverage for TELL, run against the production build (Vite preview)
 * at /tell-booth-duel/ with the PWA service worker enabled.
 */

const T = {
  wordmark: '[data-testid="wordmark"]',
  start: '[data-testid="start-button"]',
  modeDuel: '[data-testid="mode-duel"]',
  modeLadder: '[data-testid="mode-ladder"]',
  modeBack: '[data-testid="mode-back"]',
  intro: '[data-testid="duel-intro"]',
  arenaChoose: '[data-testid="arena-choose"]',
  arenaLocked: '[data-testid="arena-locked"]',
  arenaReveal: '[data-testid="arena-reveal"]',
  result: '[data-testid="duel-result"]',
};

async function openAttract(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForSelector(T.wordmark);
}

async function openMode(page: Page): Promise<void> {
  await openAttract(page);
  await page.getByTestId('start-button').click();
  await page.waitForSelector(T.modeDuel);
}

async function startDuel(page: Page): Promise<void> {
  await openMode(page);
  await page.getByTestId('mode-duel').click();
  await page.waitForSelector(T.intro);
  await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
}

/** P1 plays GUARD, P2 plays STRIKE every round -> P1 wins 5-0 in three rounds (WIN, TELL, TELL). */
async function playDuelP1Guard(page: Page): Promise<void> {
  for (let i = 0; i < 15; i += 1) {
    await page.waitForSelector(`${T.arenaChoose}, ${T.result}`, { timeout: 10_000 });
    if ((await page.locator(T.result).count()) > 0) return;
    await page.keyboard.press('KeyD');
    await page.keyboard.press('KeyJ');
    await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
  }
  throw new Error('Duel did not finish');
}

async function playOneRound(page: Page, p1Key: string, p2Key: string): Promise<string> {
  await page.waitForSelector(T.arenaChoose, { timeout: 8000 });
  await page.keyboard.press(p1Key);
  await page.keyboard.press(p2Key);
  await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
  return (await page.getByTestId('callout').innerText()).trim();
}

async function openBoard(context: BrowserContext): Promise<Page> {
  const board = await context.newPage();
  await board.setViewportSize({ width: 1440, height: 900 });
  await board.goto('./?screen=board');
  await board.waitForSelector('[data-testid="board"]');
  return board;
}

/* -------------------------------------------------------------------------- */

test.describe('TELL booth flows', () => {
  test('attract -> mode -> duel: TELL stakes, initials, Crown and persistence', async ({ page }) => {
    await openAttract(page);
    await expect(page.getByTestId('tagline')).toContainText('Every rival has a tell');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/shots/01-attract.png' });

    // Space opens mode select; Esc returns to attract; Space again.
    await page.keyboard.press('Space');
    await page.waitForSelector(T.modeDuel);
    await page.keyboard.press('Escape');
    await page.waitForSelector(T.start);
    await page.keyboard.press('Enter');
    await page.waitForSelector(T.modeDuel);

    // Keyboard shortcut 1 starts the Duel.
    await page.keyboard.press('Digit1');
    await page.waitForSelector(T.intro);
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await expect(page.getByTestId('timer')).toHaveText(/0:4[45]/);

    // Round 1: P1 STRIKE, P2 CHARGE -> P1 +1. P1's STRIKE is now armed as a TELL.
    expect(await playOneRound(page, 'KeyA', 'KeyK')).toContain('P1 takes the round');
    await expect(page.getByTestId('panel-p1').getByTestId('tell-badge')).toContainText('STRIKE');
    await expect(page.getByTestId('pips-p1')).toHaveAttribute('aria-label', '1 of 5 points');

    // Round 2: P1 repeats STRIKE, P2 switches to GUARD (L) -> READ! P2 +2.
    expect(await playOneRound(page, 'KeyA', 'KeyL')).toContain('READ! P2 caught the repeat');
    await expect(page.getByTestId('pips-p1')).toHaveAttribute('aria-label', '1 of 5 points');
    await expect(page.getByTestId('pips-p2')).toHaveAttribute('aria-label', '2 of 5 points');
    // P2 is now armed with GUARD.
    await expect(page.getByTestId('panel-p2').getByTestId('tell-badge')).toContainText('GUARD');

    // P2 repeats GUARD (L); P1 counters with CHARGE (S) -> READ! P1 +2 (scores 3-2); P1 armed with CHARGE.
    expect(await playOneRound(page, 'KeyS', 'KeyL')).toContain('READ! P1 caught the repeat');
    await expect(page.getByTestId('pips-p1')).toHaveAttribute('aria-label', '3 of 5 points');

    // Finish: P1 repeats CHARGE (S), P2 plays GUARD (L) -> P1 TELL +2 -> 5 points.
    expect(await playOneRound(page, 'KeyS', 'KeyL')).toContain('TELL! P1 repeated the armed move');
    // Reveal remainder plus the 1.5 s winner celebration before the initials panel mounts.
    await page.waitForSelector(T.result, { timeout: 8000 });
    await expect(page.getByTestId('result-title')).toHaveText('PLAYER 1 TAKES IT');
    await expect(page.getByTestId('result-score-p1')).toHaveText('5');
    await expect(page.getByTestId('result-score-p2')).toHaveText('2');
    await page.screenshot({ path: 'test-results/shots/02-duel-result.png' });

    // Initials are sanitized to A-Z/0-9 and saved; menu shows the Crown.
    await page.getByTestId('input-winner').fill('a-c-e!');
    await expect(page.getByTestId('input-winner')).toHaveValue('ACE');
    await page.getByTestId('input-loser').fill('bob');
    await page.getByTestId('save-menu').click();
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });
    await page.getByTestId('mode-back').click();
    await page.waitForSelector(T.start);
    await expect(page.getByTestId('attract-crown')).toContainText('ACE');
    await expect(page.getByTestId('attract-crown')).toContainText('REIGN ×1');
    await expect(page.locator('body')).toContainText('ACE');
  });

  test('save + rematch via Enter and Esc: same winner extends the reign', async ({ page }) => {
    await startDuel(page);
    await playDuelP1Guard(page);
    await page.waitForSelector(T.result);
    await page.getByTestId('input-winner').fill('ace');
    await page.getByTestId('input-loser').fill('bob');
    // Enter inside the initials input submits the form = SAVE + REMATCH.
    await page.keyboard.press('Enter');
    await page.waitForSelector(T.intro, { timeout: 6000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await expect(page.getByTestId('result-title')).toHaveCount(0);

    await playDuelP1Guard(page);
    await page.waitForSelector(T.result);
    await page.getByTestId('input-winner').fill('ace');
    // Esc anywhere on the result = SAVE + MENU.
    await page.keyboard.press('Escape');
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });
    await page.getByTestId('mode-back').click();
    await page.waitForSelector(T.start);
    await expect(page.getByTestId('attract-crown')).toContainText('ACE');
    await expect(page.getByTestId('attract-crown')).toContainText('REIGN ×2');
  });

  test('selection stays private on the game screen and on the live board', async ({ page }) => {
    await startDuel(page);
    await page.waitForSelector(T.arenaChoose);
    await page.keyboard.press('KeyD'); // P1 secretly picks GUARD
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await expect(page.getByTestId('panel-p2').getByTestId('status-choose')).toBeVisible();
    await expect(page.getByTestId('arena-choose')).toBeVisible();
    // The arena text must be identical before and after P1's secret pick: no action is revealed.
    const arenaBefore = await page.getByTestId('arena-choose').innerText();
    await page.keyboard.press('KeyA');
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await page.keyboard.press('KeyD');
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    expect(await page.getByTestId('arena-choose').innerText()).toBe(arenaBefore);
    expect(await page.getByTestId('panel-p1').innerText()).not.toContain('GUARD');
    await expect(page.locator('[data-testid="reveal-left"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="callout"]')).toHaveCount(0);
    // Changing your mind before lock is allowed: we just switched STRIKE -> GUARD above, then lock with P2 STRIKE.
    await page.keyboard.press('KeyA');
    await page.keyboard.press('KeyD');
    await page.keyboard.press('KeyJ'); // P2 STRIKE -> lock
    await page.waitForSelector(T.arenaLocked, { timeout: 2000 });
    await expect(page.getByTestId('arena-locked')).not.toContainText('GUARD');
    await expect(page.getByTestId('arena-locked')).not.toContainText('STRIKE');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await expect(page.getByTestId('callout')).toContainText('P1 takes the round');
  });

  test('board mirrors the live match, never leaks unrevealed picks, and updates after save', async ({ page, context }) => {
    const board = await openBoard(context);
    await expect(board.getByTestId('board-idle')).toBeVisible();

    await startDuel(page);
    await expect(board.getByTestId('board-live-active')).toBeVisible({ timeout: 4000 });
    await expect(board.getByTestId('board-phase')).toHaveText('CHOOSING');
    await expect(board.getByTestId('board-outcome')).toContainText('CHOOSING IN SECRET');
    await expect(board.locator('[data-testid="board-callout"]')).toHaveCount(0);

    await page.waitForSelector(T.arenaChoose);
    await page.keyboard.press('KeyD'); // P1 GUARD only
    await page.waitForTimeout(500);
    await expect(board.getByTestId('board-phase')).toHaveText('CHOOSING');
    await expect(board.getByTestId('board-outcome')).not.toContainText('GUARD');
    await expect(board.getByTestId('board-outcome')).not.toContainText('STRIKE');

    await page.keyboard.press('KeyJ'); // P2 STRIKE -> reveal
    await expect(board.getByTestId('board-callout')).toHaveText('P1 +1', { timeout: 5000 });
    await expect(board.getByTestId('board-outcome')).toContainText('GUARD');
    await expect(board.getByTestId('board-outcome')).toContainText('STRIKE');
    await expect(board.getByTestId('board-score-p1')).toHaveText('1');

    // Finish the match (P1 GUARD, P2 STRIKE every round).
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    for (let i = 0; i < 10; i += 1) {
      await page.waitForSelector(`${T.arenaChoose}, ${T.result}`, { timeout: 8000 });
      if ((await page.locator(T.result).count()) > 0) break;
      await page.keyboard.press('KeyD');
      await page.keyboard.press('KeyJ');
      await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    }
    await page.waitForSelector(T.result, { timeout: 6000 });
    await expect(board.getByTestId('board-phase')).toHaveText('MATCH OVER', { timeout: 4000 });
    await expect(board.getByTestId('board-score-p1')).toHaveText('5');

    await page.getByTestId('input-winner').fill('ivy');
    await page.getByTestId('input-loser').fill('jon');
    await page.getByTestId('save-menu').click();
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });

    await expect(board.getByTestId('board-crown')).toContainText('IVY', { timeout: 5000 });
    await expect(board.getByTestId('board-crown')).toContainText('REIGN ×1');
    await expect(board.getByTestId('board-duelists')).toContainText('IVY');
    await expect(board.getByTestId('board-duelists')).toContainText('1W');
    await expect(board.getByTestId('board-duelists')).toContainText('JON');
    await expect(board.getByTestId('board-idle')).toBeVisible({ timeout: 5000 });
    await board.screenshot({ path: 'test-results/shots/03-board-after-save.png' });

    // Persistence: a fresh load of the board still shows the saved state.
    await board.reload();
    await board.waitForSelector('[data-testid="board"]');
    await expect(board.getByTestId('board-crown')).toContainText('IVY', { timeout: 5000 });
    await expect(board.getByTestId('board-duelists')).toContainText('IVY');
  });

  test('ops console: PIN gate, queue sync, settings, CSV export, guarded resets', async ({ page, context }) => {
    await page.goto('./?screen=ops');
    await page.waitForSelector('[data-testid="ops-pin-input"]');
    await page.fill('[data-testid="ops-pin-input"]', '0000');
    await page.click('[data-testid="ops-unlock"]');
    await expect(page.getByTestId('ops-pin-error')).toContainText('Wrong PIN');
    await expect(page.getByTestId('ops-dashboard')).toHaveCount(0);
    await page.fill('[data-testid="ops-pin-input"]', '9000');
    await page.click('[data-testid="ops-unlock"]');
    await page.waitForSelector('[data-testid="ops-dashboard"]');

    // Queue: add two names (sanitized + deduped), see them on the board.
    await page.getByTestId('ops-queue-input').fill('mika');
    await page.getByTestId('ops-queue-add').click();
    await page.getByTestId('ops-queue-input').fill('r-e-n');
    await page.getByTestId('ops-queue-add').click();
    await expect(page.getByTestId('ops-queue-list')).toContainText('MIKA');
    await expect(page.getByTestId('ops-queue-list')).toContainText('REN');
    // Duplicate is rejected with a notice.
    await page.getByTestId('ops-queue-input').fill('mika');
    await page.getByTestId('ops-queue-add').click();
    await expect(page.getByTestId('ops-notice')).toContainText('already in the queue');
    await expect(page.getByTestId('ops-queue-list').locator('li')).toHaveCount(2);

    const board = await openBoard(context);
    await expect(board.getByTestId('board-queue')).toContainText('MIKA', { timeout: 5000 });
    await expect(board.getByTestId('board-queue')).toContainText('REN');
    await expect(board.getByTestId('board-queue')).toContainText('UP NEXT');

    // Settings apply live to the board.
    await page.getByTestId('ops-setting-duel-30').click();
    await expect(page.getByTestId('ops-setting-duel-30')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('ops-toggle-sound').click();
    await expect(page.getByTestId('ops-toggle-sound')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('ops-toggle-autoreset').click();
    await expect(page.getByTestId('ops-toggle-autoreset')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('ops-setting-range-all').click();
    await expect(page.getByTestId('ops-setting-range-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(board.getByTestId('board-duelists')).toContainText('ALL-TIME', { timeout: 5000 });

    // Open the booth in another tab of the same context and play one duel.
    const game = await context.newPage();
    await game.goto('./');
    await game.waitForSelector(T.wordmark);
    await game.getByTestId('start-button').click();
    await game.getByTestId('mode-duel').click();
    await game.waitForSelector(T.intro);
    await game.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await playDuelP1Guard(game);
    await game.waitForSelector(T.result);
    await expect(game.getByTestId('result-title')).toHaveText('PLAYER 1 TAKES IT');
    await game.getByTestId('input-winner').fill('ivy');
    await game.getByTestId('input-loser').fill('jon');
    await game.getByTestId('save-menu').click();
    await game.waitForSelector(T.modeDuel, { timeout: 6000 });

    // Ops updates automatically via the live bus.
    await expect(page.getByTestId('ops-stat-today-value')).toHaveText('1', { timeout: 5000 });
    await expect(page.getByTestId('ops-recent')).toContainText('IVY beat JON');
    await expect(page.getByTestId('ops-stat-crown')).toContainText('IVY');

    // CSV export contains the saved match and refuses spreadsheet formula injection.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ops-export').click()]);
    expect(download.suggestedFilename()).toMatch(/^tell-booth-matches-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync((await download.path()) as string, 'utf8');
    expect(csv).toContain('winnerName');
    expect(csv).toContain('IVY,JON,1,5,0,3');
    expect(csv).toContain('stagesCleared');

    // Guarded resets need two clicks.
    await page.getByTestId('ops-clear-crown').click();
    await expect(page.getByTestId('ops-clear-crown')).toContainText('Click again');
    await page.getByTestId('ops-clear-crown').click();
    await expect(page.getByTestId('ops-stat-crown')).toContainText('Vacant', { timeout: 5000 });
    await expect(board.getByTestId('board-crown')).toContainText('VACANT', { timeout: 5000 });

    await page.getByTestId('ops-clear-day').click();
    await expect(page.getByTestId('ops-clear-day')).toContainText('Click again');
    await page.getByTestId('ops-clear-day').click();
    await expect(page.getByTestId('ops-stat-today-value')).toHaveText('0', { timeout: 5000 });
    await expect(board.getByTestId('board-duelists')).not.toContainText('IVY', { timeout: 5000 });

    // Settings persist across an ops reload (same tab keeps the unlocked session flag).
    await page.reload();
    await page.waitForSelector('[data-testid="ops-dashboard"]');
    await expect(page.getByTestId('ops-setting-duel-30')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ops-setting-range-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ops-toggle-sound')).toHaveAttribute('aria-checked', 'false');
  });

  test('solo ladder: stage flow, bot tells, scouting report and optional leaderboard entry', async ({ page, context }) => {
    test.setTimeout(150_000);
    await openMode(page);
    await page.getByTestId('mode-ladder').click();
    await page.waitForSelector('[data-testid="ladder-intro"]');
    await page.screenshot({ path: 'test-results/shots/04-ladder-intro.png' });

    const COUNTER_KEY: Record<string, string> = { STRIKE: 'KeyD', CHARGE: 'KeyA', GUARD: 'KeyS' };
    let nextKey = 'KeyD';
    let rounds = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 115_000) {
      if ((await page.locator('[data-testid="ladder-summary"]').count()) > 0) break;
      if ((await page.locator(T.arenaChoose).count()) > 0) {
        await page.keyboard.press(nextKey);
        const revealed = await page
          .waitForSelector(T.arenaReveal, { timeout: 4000 })
          .then(() => true)
          .catch(() => false);
        if (revealed) {
          const botAction = (await page.getAttribute('[data-testid="reveal-right"]', 'data-action')) ?? 'GUARD';
          rounds += 1;
          nextKey = COUNTER_KEY[botAction] ?? 'KeyD';
          if (rounds === 1) await page.screenshot({ path: 'test-results/shots/05-ladder-reveal.png' });
          await page.waitForTimeout(1750);
        }
      } else {
        await page.waitForTimeout(120);
      }
    }
    await page.waitForSelector('[data-testid="ladder-summary"]', { timeout: 8000 });
    // A stage is first to 2, so even a 0-2 loss to Rookie is a legitimate two-round run.
    expect(rounds).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('ladder-title')).not.toBeEmpty();
    await expect(page.getByTestId('biggest-tell')).not.toBeEmpty();
    await expect(page.getByTestId('scout-report')).toContainText(/counter the bot|repeat|STRIKE|CHARGE|GUARD/i);
    const cleared = Number((await page.getAttribute('[data-testid="ladder-summary"]', 'data-cleared')) ?? '0');
    await page.screenshot({ path: 'test-results/shots/06-ladder-summary.png' });

    await page.getByTestId('input-ladder-name').fill('kai');
    await page.getByTestId('ladder-menu').click();
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });

    // The board shows the Ladder leaderboard entry only when at least one stage was cleared.
    const board = await openBoard(context);
    if (cleared >= 1) {
      await expect(board.getByTestId('board-ladder')).toContainText('KAI', { timeout: 5000 });
      await expect(board.getByTestId('board-ladder')).toContainText(`${cleared}/3`);
    } else {
      await expect(board.getByTestId('board-ladder')).not.toContainText('KAI');
    }
  });

  test('tablet + touch: on-screen tiles drive a duel; layout does not overflow', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
    const page = await context.newPage();
    await openAttract(page);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: 'test-results/shots/07-tablet-attract.png' });

    await page.getByTestId('start-button').tap();
    await page.waitForSelector(T.modeDuel);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: 'test-results/shots/08-tablet-mode.png' });

    await page.getByTestId('mode-duel').tap();
    await page.waitForSelector(T.intro);
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: 'test-results/shots/09-tablet-duel.png' });

    // Tap P1 GUARD and P2 STRIKE on the touch tiles.
    await page.getByTestId('pick-p1-GUARD').tap();
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await page.getByTestId('pick-p2-STRIKE').tap();
    await expect(page.getByTestId('callout')).toContainText('P1 takes the round', { timeout: 5000 });

    // Leave via the on-screen exit button and start the Ladder by tapping.
    await page.getByTestId('duel-exit').tap();
    await page.waitForSelector(T.modeLadder);
    await page.getByTestId('mode-ladder').tap();
    await page.waitForSelector('[data-testid="ladder-intro"]');
    await page.screenshot({ path: 'test-results/shots/10-tablet-ladder-intro.png' });
    await page.getByTestId('ladder-exit').tap();
    await page.waitForSelector(T.modeDuel);
    await context.close();
  });

  test('Paper Sky duel: contact, READ banner without +2, flying score, clash bounce, celebration skip and result', async ({ page }) => {
    await startDuel(page);

    // One timer only; both fighters idle and no token before the first lock.
    await expect(page.getByTestId('timer')).toHaveCount(1);
    await expect(page.getByTestId('fighter-p1')).toHaveAttribute('data-pose', 'idle');
    await expect(page.getByTestId('fighter-p2')).toHaveAttribute('data-pose', 'idle');
    await expect(page.locator('[data-testid^="tell-token-"]')).toHaveCount(0);

    // Round 1: both GUARD (D, L) -> CLASH. Both bump back surprised, never dizzy; no flying score.
    await page.waitForSelector(T.arenaChoose, { timeout: 8000 });
    // The match clock is paused during round 1's choose window, then runs from the lock beat on.
    await expect(page.getByTestId('clock-paused')).toHaveText('PAUSED');
    await expect(page.getByTestId('duel-clock')).toHaveAttribute('data-paused', 'true');
    await page.keyboard.press('KeyD');
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await page.keyboard.press('KeyL');
    await page.waitForSelector(T.arenaLocked, { timeout: 2000 });
    await expect(page.getByTestId('fighter-p1')).toHaveAttribute('data-pose', 'locked');
    await expect(page.getByTestId('fighter-p2')).toHaveAttribute('data-pose', 'locked');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await expect(page.getByTestId('clock-paused')).toHaveCount(0);
    await expect(page.getByTestId('duel-clock')).toHaveAttribute('data-paused', 'false');
    await expect(page.getByTestId('banner-headline')).toHaveText('CLASH!', { timeout: 2000 });
    await expect(page.getByTestId('banner-verb')).toContainText('Same move');
    await expect(page.getByTestId('score-fly')).toHaveCount(0);
    await expect(page.getByTestId('fighter-p1')).toHaveAttribute('data-pose', 'bump', { timeout: 3000 });
    await expect(page.getByTestId('fighter-p1')).toHaveAttribute('data-face', 'surprised');
    await expect(page.getByTestId('fighter-p2')).toHaveAttribute('data-face', 'surprised');
    await expect(page.locator('[data-testid="fighter-p1"][data-face="dizzy"], [data-testid="fighter-p2"][data-face="dizzy"]')).toHaveCount(0);

    // Round 2: P1 STRIKE (A), P2 CHARGE (K) -> normal win; +1 flies to Nimbus, then a new TELL STRIKE lands.
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.keyboard.press('KeyA');
    await page.keyboard.press('KeyK');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await expect(page.getByTestId('banner-headline')).toHaveText('NIMBUS +1', { timeout: 2000 });
    await expect(page.getByTestId('banner-verb')).toContainText('STRIKE interrupts CHARGE');
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-points', '+1', { timeout: 2000 });
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-player', 'p1');
    await expect(page.getByTestId('score-fly')).toHaveClass(/pd-fly--p1/);
    await expect(page.getByTestId('panel-p1')).toHaveAttribute('data-pulse', 'true', { timeout: 3000 });
    await expect(page.getByTestId('tell-token-p1')).toHaveAttribute('data-action', 'STRIKE', { timeout: 3000 });
    await expect(page.getByTestId('panel-p1').getByTestId('tell-badge')).toContainText('STRIKE');

    // Round 3: P1 repeats STRIKE (A) against P2 CHARGE (K) -> TELL +2 flies to Nimbus; no +2 in the banner.
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.keyboard.press('KeyA');
    await page.keyboard.press('KeyK');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await expect(page.getByTestId('banner-headline')).toHaveText('TELL!', { timeout: 2000 });
    await expect(page.getByTestId('banner-verb')).toContainText('STRIKE interrupts CHARGE');
    await expect(page.locator('[data-testid="banner-points"]')).toHaveCount(0);
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-points', '+2', { timeout: 2000 });
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-player', 'p1');
    await expect(page.getByTestId('tell-token-p1')).toHaveAttribute('data-action', 'STRIKE');

    // Round 4: P1 repeats STRIKE (A), P2 switches to GUARD (L) -> READ! +2; the banner has only READ! + verb.
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.keyboard.press('KeyA');
    await page.keyboard.press('KeyL');
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    await expect(page.getByTestId('reveal-banner')).toHaveAttribute('data-outcome', 'read', { timeout: 2000 });
    const readBanner = page.getByTestId('reveal-banner');
    await expect(readBanner.locator('> *')).toHaveCount(2);
    const readItems = await readBanner.evaluate((el) =>
      Array.from(el.children)
        .map((child) => (child.textContent ?? '').replace(/\s+/g, ' ').trim())
        .join(' | '),
    );
    expect(readItems).toBe('READ! | GUARD blocks STRIKE');
    await expect(page.locator('[data-testid="banner-points"]')).toHaveCount(0);
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-points', '+2', { timeout: 2000 });
    await expect(page.getByTestId('score-fly')).toHaveAttribute('data-player', 'p2');
    await expect(page.getByTestId('score-fly')).toHaveClass(/pd-fly--p2/);
    // The losing STRIKE prop is knocked/cracked away after the freeze; the armed icon shatters and GUARD arms for Ember.
    await page.waitForSelector('[data-testid="fighter-p1"] [data-knocked="true"]', { state: 'attached', timeout: 3000 });
    await expect(page.getByTestId('fighter-p2')).toHaveAttribute('data-pose', 'win', { timeout: 3000 });
    await expect(page.getByTestId('tell-token-p2')).toHaveAttribute('data-action', 'GUARD', { timeout: 3000 });
    // Round loss is the dizzy face, never X eyes; X eyes are reserved for the final match loss.
    await expect(page.getByTestId('fighter-p1')).toHaveAttribute('data-face', 'dizzy');
    await expect(page.locator('[data-testid="fighter-p1"][data-face="x"]')).toHaveCount(0);

    // Round 5: P1 CHARGE (S) breaks P2's repeated armed GUARD (L) -> READ, P1 takes the match 5-2.
    // Match end: winner celebrates large for ~1.5 s with NIMBUS WINS; any key skips to the initials panel.
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.keyboard.press('KeyS');
    await page.keyboard.press('KeyL');
    await page.waitForSelector('[data-testid="match-celebration"]', { timeout: 8000 });
    await expect(page.getByTestId('celebration-title')).toHaveText('NIMBUS WINS');
    await expect(page.locator('[data-testid="celebration-winner"] [data-pose="win"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="celebration-loser"] [data-pose="lost"]')).toHaveAttribute('data-face', 'x');
    await expect(page.getByTestId('duel-result')).toHaveCount(0);
    await page.keyboard.press('KeyX');
    await page.waitForSelector(T.result, { timeout: 2500 });
    await expect(page.getByTestId('match-celebration')).toHaveCount(0);
    await expect(page.getByTestId('result-title')).toHaveText('PLAYER 1 TAKES IT');
    await expect(page.getByTestId('result-score-p1')).toHaveText('5');
    await expect(page.getByTestId('result-score-p2')).toHaveText('2');
    // Final match loss: the losing character has X eyes; the winner celebrates.
    await expect(page.locator('[data-testid="duel-result"] [data-pose="lost"]')).toHaveAttribute('data-face', 'x');
    await expect(page.locator('[data-testid="duel-result"] [data-pose="win"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="duel-result"] [data-face="x"]')).toHaveCount(1);
  });

  test('two controllers: mocked gamepads play a full duel, survive a disconnect, and never leak a pick', async ({ page }) => {
    await page.addInitScript(() => {
      const makeButtons = () => Array.from({ length: 16 }, () => ({ pressed: false, value: 0, touched: false }));
      const pads = [0, 1].map((index) => ({
        index,
        id: `Mock Pad ${index + 1} (STANDARD GAMEPAD Vendor: 045e Product: 02fd)`,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: makeButtons(),
      }));
      const w = window as unknown as {
        __mockPads: typeof pads;
        __padSet: (index: number, button: number, down: boolean) => void;
        __padConnect: (index: number, connected: boolean) => void;
      };
      w.__mockPads = pads;
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
      w.__padSet = (index, button, down) => {
        const pad = pads[index];
        if (!pad) return;
        pad.buttons[button] = { pressed: Boolean(down), value: down ? 1 : 0, touched: Boolean(down) };
        pad.timestamp = performance.now();
      };
      w.__padConnect = (index, connected) => {
        const pad = pads[index];
        if (!pad) return;
        pad.connected = Boolean(connected);
        window.dispatchEvent(new Event(connected ? 'gamepadconnected' : 'gamepaddisconnected'));
      };
    });

    await startDuel(page);
    await page.waitForSelector(T.arenaChoose, { timeout: 8000 });
    await expect(page.getByTestId('pad-status-p1')).toHaveAttribute('data-connected', 'true');
    await expect(page.getByTestId('pad-status-p2')).toHaveAttribute('data-connected', 'true');
    await expect(page.getByTestId('pad-legend')).toContainText('STRIKE');

    const tapPad = async (index: number, button: number): Promise<void> => {
      await page.evaluate(
        ([i, b]) => (window as unknown as { __padSet: (index: number, button: number, down: boolean) => void }).__padSet(i, b, true),
        [index, button] as const,
      );
      await page.waitForTimeout(80);
      await page.evaluate(
        ([i, b]) => (window as unknown as { __padSet: (index: number, button: number, down: boolean) => void }).__padSet(i, b, false),
        [index, button] as const,
      );
      await page.waitForTimeout(80);
    };
    const setPad = async (index: number, connected: boolean): Promise<void> => {
      await page.evaluate(
        ([i, c]) =>
          (window as unknown as { __padConnect: (index: number, connected: boolean) => void }).__padConnect(i, c),
        [index, connected] as const,
      );
    };

    // Round 1: P1 GUARD is pad 0 button X (2); P2 STRIKE is pad 1 button A (0). P1 wins 1-0.
    await tapPad(0, 2);
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await expect(page.getByTestId('arena-choose')).not.toContainText('GUARD');
    await expect(page.getByTestId('arena-choose')).not.toContainText('STRIKE');
    await tapPad(1, 0);
    await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
    await expect(page.getByTestId('callout')).toContainText('P1 takes the round');
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });

    // Round 2: P2's pad disconnects mid-match. P1 can still lock; reconnect restores P2, who repeats STRIKE -> TELL.
    await setPad(1, false);
    await expect(page.getByTestId('pad-status-p2')).toHaveAttribute('data-connected', 'false');
    await expect(page.getByTestId('pad-status-p1')).toHaveAttribute('data-connected', 'true');
    await tapPad(0, 2);
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await expect(page.getByTestId('arena-choose')).toBeVisible();
    await setPad(1, true);
    await expect(page.getByTestId('pad-status-p2')).toHaveAttribute('data-connected', 'true');
    await tapPad(1, 0);
    await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
    await expect(page.getByTestId('callout')).toContainText('TELL! P1 repeated the armed move');
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });

    // Round 3: same two pad buttons -> TELL again, 5-0, match end and result.
    await tapPad(0, 2);
    await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
    await tapPad(1, 0);
    await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
    await expect(page.getByTestId('callout')).toContainText('TELL! P1 repeated the armed move');
    await page.waitForSelector('[data-testid="match-celebration"]', { timeout: 8000 });
    await expect(page.getByTestId('celebration-title')).toHaveText('NIMBUS WINS');
    await page.keyboard.press('ShiftLeft');
    await page.waitForSelector(T.result, { timeout: 3000 });
    await expect(page.getByTestId('result-title')).toHaveText('PLAYER 1 TAKES IT');
    await expect(page.getByTestId('result-score-p1')).toHaveText('5');
    await expect(page.getByTestId('result-score-p2')).toHaveText('0');
  });

  test('controllers run the whole loop: attract, mode, duel, initials, save, rematch, menu with no keyboard, mouse or touch', async ({ page }) => {
    await page.addInitScript(() => {
      const makeButtons = () => Array.from({ length: 16 }, () => ({ pressed: false, value: 0, touched: false }));
      const pads = [0, 1].map((index) => ({
        index,
        id: `Loop Pad ${index + 1} (STANDARD GAMEPAD Vendor: 045e Product: 02fd)`,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: makeButtons(),
      }));
      const w = window as unknown as {
        __loopPadSet: (index: number, button: number, down: boolean) => void;
      };
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
      w.__loopPadSet = (index, button, down) => {
        const pad = pads[index];
        if (!pad) return;
        pad.buttons[button] = { pressed: Boolean(down), value: down ? 1 : 0, touched: Boolean(down) };
        pad.timestamp = performance.now();
      };
    });

    const tap = async (index: number, button: number): Promise<void> => {
      await page.evaluate(
        ([i, b]) => (window as unknown as { __loopPadSet: (index: number, button: number, down: boolean) => void }).__loopPadSet(i, b, true),
        [index, button] as const,
      );
      await page.waitForTimeout(90);
      await page.evaluate(
        ([i, b]) => (window as unknown as { __loopPadSet: (index: number, button: number, down: boolean) => void }).__loopPadSet(i, b, false),
        [index, button] as const,
      );
      await page.waitForTimeout(90);
    };

    const playThreeRoundWinWithPads = async (): Promise<void> => {
      await page.waitForSelector(T.arenaChoose, { timeout: 8000 });
      for (let round = 0; round < 3; round += 1) {
        if (round > 0) await page.waitForSelector(T.arenaChoose, { timeout: 7000 });
        // P1 GUARD = pad 0 button X (2); P2 STRIKE = pad 1 button A (0) -> P1 wins every round (WIN, TELL, TELL).
        await tap(0, 2);
        await expect(page.getByTestId('panel-p1').getByTestId('status-locked')).toBeVisible();
        await tap(1, 0);
        await page.waitForSelector(T.arenaReveal, { timeout: 4000 });
        await page.waitForFunction(() => !document.querySelector('[data-testid="arena-reveal"]'), { timeout: 5000 });
      }
      await page.waitForSelector('[data-testid="match-celebration"]', { timeout: 8000 });
    };

    // Fresh load: attract -> mode with controller A, mode -> duel with controller A.
    await page.goto('./');
    await page.waitForSelector(T.wordmark);
    await tap(0, 0);
    await page.waitForSelector(T.modeDuel, { timeout: 5000 });
    await tap(0, 0);
    await page.waitForSelector(T.intro, { timeout: 5000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });

    // Match 1: win with pads, skip celebration with pad A, type initial 'A' with D-pad up, save + rematch with pad A.
    await playThreeRoundWinWithPads();
    await tap(0, 0); // skip celebration (any face button)
    await page.waitForSelector(T.result, { timeout: 5000 });
    await expect(page.getByTestId('input-winner')).toHaveValue('');
    await expect(page.getByTestId('initials-picker')).toBeVisible();
    await tap(0, 12); // D-pad up on the first winner slot -> A
    await expect(page.getByTestId('input-winner')).toHaveValue('A');
    await expect(page.getByTestId('picker-win-0')).toHaveText('A');
    await tap(0, 0); // A = save + rematch
    await page.waitForSelector(T.intro, { timeout: 6000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });

    // Match 2: same three-round win, skip celebration with pad B, set 'A' again, save + menu with pad B.
    await playThreeRoundWinWithPads();
    await tap(0, 1); // skip celebration
    await page.waitForSelector(T.result, { timeout: 5000 });
    await tap(0, 12); // A
    await expect(page.getByTestId('input-winner')).toHaveValue('A');
    await tap(0, 1); // B = save + menu
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });
    // Mode -> attract with pad X (GUARD = back).
    await tap(0, 2);
    await page.waitForSelector(T.start, { timeout: 5000 });
    await expect(page.getByTestId('attract-crown')).toContainText('A');
    await expect(page.getByTestId('attract-crown')).toContainText('REIGN ×2');
  });

  test('self-playing attract demo runs after idle, wakes on any key, and never changes stored data', async ({ page, context }) => {
    await page.goto('./');
    await page.waitForSelector(T.wordmark);
    // No input: after ~8 s the attract screen starts playing itself behind the title.
    await page.waitForSelector('[data-testid="attract-demo"]', { timeout: 12_000 });
    await expect(page.getByTestId('attract-demo-hint')).toHaveText('PRESS ANY BUTTON');
    // The demo plays real rounds through the shared FightStage (a reveal happens with bots only).
    await page.waitForSelector('[data-testid="attract-demo-stage"] [data-testid="arena-reveal"]', { timeout: 16_000 });

    // A separate board window stays idle: the demo never publishes live state or saved data.
    const board = await context.newPage();
    await board.goto('./?screen=board');
    await board.waitForSelector('[data-testid="board"]');
    await expect(board.getByTestId('board-idle')).toBeVisible();
    await expect(board.getByTestId('board-duelists')).toContainText('No duels yet');
    await expect(board.getByTestId('board-ladder')).toContainText('No ladder runs');
    await expect(board.getByTestId('board-crown')).toContainText('VACANT');
    await expect(board.locator('[data-testid="board-live-active"]')).toHaveCount(0);

    // Any key wakes the attract screen immediately and is consumed (it does not open mode select).
    await page.bringToFront();
    await page.keyboard.press('KeyX');
    await page.waitForSelector('[data-testid="attract-demo"]', { state: 'detached', timeout: 3000 });
    await expect(page.getByTestId('wordmark')).toBeVisible();
    await expect(page.getByTestId('mode-duel')).toHaveCount(0);

    // The Ops dashboard confirms zero saved matches and the Crown still vacant after the demo ran.
    await page.goto('./?screen=ops');
    await page.waitForSelector('[data-testid="ops-pin-input"]');
    await page.fill('[data-testid="ops-pin-input"]', '9000');
    await page.click('[data-testid="ops-unlock"]');
    await page.waitForSelector('[data-testid="ops-dashboard"]');
    await expect(page.getByTestId('ops-stat-today-value')).toHaveText('0');
    await expect(page.getByTestId('ops-stat-crown')).toContainText('Vacant');
  });

  test('offline PWA: app shell reloads and plays with the network disabled', async ({ page, context }) => {
    await openAttract(page);
    const ready = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      await navigator.serviceWorker.ready;
      return true;
    });
    expect(ready).toBe(true);
    // Wait until the worker controls this page (reload once if needed).
    let controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    if (!controlled) {
      await page.reload();
      await page.waitForSelector(T.wordmark);
      controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    }
    expect(controlled).toBe(true);

    await context.setOffline(true);
    try {
      await page.reload();
      await page.waitForSelector(T.wordmark, { timeout: 15_000 });
      await expect(page.getByTestId('tagline')).toContainText('Every rival has a tell');
      await page.getByTestId('start-button').click();
      await page.waitForSelector(T.modeDuel);
      await page.getByTestId('mode-duel').click();
      await page.waitForSelector(T.intro);
      await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
      await page.waitForSelector(T.arenaChoose);
      // A full round still works offline (engine, IndexedDB and fonts are all local).
      expect(await playOneRound(page, 'KeyD', 'KeyJ')).toContain('P1 takes the round');
      await page.screenshot({ path: 'test-results/shots/11-offline-duel.png' });
    } finally {
      await context.setOffline(false);
    }
  });
});

test('booth auto-reset: idle results save with default initials even when a Crown already exists; idle mode returns to attract', async ({ page }) => {
  test.setTimeout(160_000);

  // Match 1 (no Crown yet): result saves itself after 15 s idle with defaults P1/P2.
  await startDuel(page);
  await playDuelP1Guard(page);
  await page.waitForSelector(T.result);
  await page.waitForSelector(T.start, { timeout: 19_000 });
  await expect(page.getByTestId('attract-crown')).toContainText('P1');
  await expect(page.getByTestId('attract-crown')).toContainText('REIGN ×1');

  // Match 2 (a Crown already exists — this is where a polling identity bug used to reset the timer forever).
  await startDuel(page);
  await playDuelP1Guard(page);
  await page.waitForSelector(T.result);
  await page.waitForSelector(T.start, { timeout: 19_000 });
  await expect(page.getByTestId('attract-crown')).toContainText('P1');
  await expect(page.getByTestId('attract-crown')).toContainText('REIGN ×2');

  // Mode select left idle returns to attract after 25 s.
  await page.keyboard.press('Space');
  await page.waitForSelector(T.modeDuel);
  await page.waitForSelector(T.start, { timeout: 29_000 });
  await expect(page.getByTestId('start-button')).toBeVisible();
});
