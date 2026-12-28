/**
 * Fix-round review captures: changed screens, a Ladder recording that reaches The House, and a
 * real-speed side-by-side recording of the game and the live board.
 *
 *   npm run build && npm run preview
 *   npx tsx scripts/fix-review.ts shots|videos|all
 *
 * Outputs go to ../docs/fix-review/ (outside the repo). Matches saved here use the normal UI
 * with initials ACE / JON / KAI so the Board and Ops screenshots carry real data.
 */
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.env.TELL_URL ?? 'http://localhost:4173/tell-booth-duel/';
const OUT = resolve('..', 'docs', 'fix-review');
const TMP = resolve(OUT, '.tmp');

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
/** counterOf(counterOf(action)): beats the Analyst's predictable "counter your last move". */
const DOUBLE_COUNTER_KEY: Record<string, string> = { STRIKE: 'KeyS', CHARGE: 'KeyD', GUARD: 'KeyA' };

/** P1 / P2 keys for a five-round duel: CLASH, WIN, TELL, READ (Ember), READ (Nimbus, 5-2). */
const DUEL_ROUNDS: Array<[string, string]> = [
  ['KeyD', 'KeyL'],
  ['KeyA', 'KeyK'],
  ['KeyA', 'KeyK'],
  ['KeyA', 'KeyL'],
  ['KeyS', 'KeyL'],
];

async function shot(page: Page, dir: string, name: string, options: { fullPage?: boolean; animations?: 'disabled' | 'allow' } = {}): Promise<void> {
  await page.screenshot({ path: resolve(dir, `${name}.png`), ...options });
  console.log('  shot', name);
}

async function openAttract(page: Page): Promise<void> {
  await page.goto(BASE);
  await page.waitForSelector(T.wordmark, { timeout: 20_000 });
}

async function openMode(page: Page): Promise<void> {
  await page.keyboard.press('Space');
  await page.waitForSelector(T.modeDuel, { timeout: 6000 });
}

function stageKeyFromSeat(seatText: string): 'ROOKIE' | 'ANALYST' | 'HOUSE' {
  const s = seatText.toUpperCase();
  if (s.includes('HOUSE')) return 'HOUSE';
  if (s.includes('ANALYST')) return 'ANALYST';
  return 'ROOKIE';
}

interface LadderOptions {
  /** Called right after a stage intro card appears (before it disappears). */
  onIntro?: (stage: 'ROOKIE' | 'ANALYST' | 'HOUSE', page: Page) => Promise<void>;
  /** Called once per reveal (before it ends) with stage + outcome data. */
  onReveal?: (info: { stage: 'ROOKIE' | 'ANALYST' | 'HOUSE'; round: string }, page: Page) => Promise<void>;
  maxMs?: number;
}

/** Play the Ladder from Mode select to the report using a per-bot adaptive counter policy. */
async function playLadder(page: Page, options: LadderOptions = {}): Promise<{ cleared: number; reachedHouse: boolean }> {
  await page.waitForSelector(T.modeLadder, { timeout: 6000 });
  await page.getByTestId('mode-ladder').click();
  let ourLast: string | null = null;
  let botLast: string | null = null;
  let reachedHouse = false;
  const handledReveal = new Set<string>();
  const start = Date.now();
  const maxMs = options.maxMs ?? 175_000;

  while (Date.now() - start < maxMs) {
    if ((await page.locator(T.ladderSummary).count()) > 0) break;

    // Stage intro card.
    if ((await page.locator(T.ladderIntro).count()) > 0) {
      const title = ((await page.locator(`${T.ladderIntro} .pd-laddercard__title`).innerText().catch(() => '')) || '').toUpperCase();
      const stage = title.includes('HOUSE') ? 'HOUSE' : title.includes('ANALYST') ? 'ANALYST' : 'ROOKIE';
      if (stage === 'HOUSE') reachedHouse = true;
      // Notify once per intro mount (we mark the element itself).
      // Check and mark in one step: the card can unmount between two separate calls.
      const firstSight = await page.locator(T.ladderIntro).evaluateAll((els) => {
        const el = els[0];
        if (!el || el.hasAttribute('data-seen')) return false;
        el.setAttribute('data-seen', '1');
        return true;
      });
      if (firstSight) {
        if (options.onIntro) {
          await page.waitForTimeout(240);
          await options.onIntro(stage, page);
        }
      }
      await page.waitForTimeout(120);
      continue;
    }

    if ((await page.locator(T.arenaChoose).count()) > 0) {
      const seat = (await page.locator('[data-testid="panel-p2"] .pd-plaque__seat').innerText().catch(() => 'ROOKIE')).trim();
      const stage = stageKeyFromSeat(seat);
      if (stage === 'HOUSE') reachedHouse = true;
      let key = 'KeyD';
      if (stage === 'ROOKIE') key = botLast ? COUNTER_KEY[botLast] ?? 'KeyD' : 'KeyD';
      else if (stage === 'ANALYST' && ourLast && ourLast === botLast) key = COUNTER_KEY[ourLast] ?? 'KeyD'; // it replays its move after a clash
      else if (stage === 'ANALYST') key = ourLast ? DOUBLE_COUNTER_KEY[ourLast] ?? 'KeyD' : 'KeyD';
      else key = botLast ? COUNTER_KEY[botLast] ?? 'KeyD' : 'KeyD';
      await page.keyboard.press(key);
      const revealed = await page
        .waitForSelector(T.arenaReveal, { timeout: 4000 })
        .then(() => true)
        .catch(() => false);
      if (revealed) {
        const leftAction = await page.getAttribute('[data-testid="reveal-left"]', 'data-action');
        const rightAction = await page.getAttribute('[data-testid="reveal-right"]', 'data-action');
        if (leftAction) ourLast = leftAction;
        if (rightAction) botLast = rightAction;
        const tag = `${stage}-${leftAction}-${rightAction}-${Date.now()}`;
        if (options.onReveal && !handledReveal.has(tag)) {
          handledReveal.add(tag);
          await page.waitForTimeout(210);
          await options.onReveal({ stage, round: leftAction ?? '' }, page);
        }
        await page.waitForFunction(() => !document.querySelector('[data-testid="arena-reveal"]'), { timeout: 6000 }).catch(() => {});
      }
      continue;
    }
    await page.waitForTimeout(110);
  }
  await page.waitForSelector(T.ladderSummary, { timeout: 10_000 });
  const cleared = Number((await page.getAttribute(T.ladderSummary, 'data-cleared')) ?? '0');
  return { cleared, reachedHouse };
}

async function playDuelFiveRounds(page: Page, opts: { beforeRevealShot?: (round: number, phase: 'choose' | 'reveal') => Promise<void> } = {}): Promise<void> {
  for (let i = 0; i < DUEL_ROUNDS.length; i += 1) {
    if (i > 0) await page.waitForSelector(T.arenaChoose, { timeout: 7000 });
    const [p1, p2] = DUEL_ROUNDS[i]!;
    if (opts.beforeRevealShot) await opts.beforeRevealShot(i, 'choose');
    await page.waitForTimeout(520);
    await page.keyboard.press(p1);
    await page.waitForTimeout(360);
    await page.keyboard.press(p2);
    await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
    if (opts.beforeRevealShot) await opts.beforeRevealShot(i, 'reveal');
    await page.waitForFunction(() => !document.querySelector('[data-testid="arena-reveal"]'), { timeout: 6000 });
  }
  await page.waitForSelector(T.celebration, { timeout: 8000 });
}

/* -------------------------------------------------------------------------- */
/*                              Changed-screen shots                           */
/* -------------------------------------------------------------------------- */

async function captureShots(browser: Browser): Promise<void> {
  // TELL_VIEWPORT=1440x900 captures one size, so both can run at the same time.
  const only = process.env.TELL_VIEWPORT;
  for (const vp of VIEWPORTS.filter((v) => !only || v.name === only)) {
    const dir = resolve(OUT, vp.name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    console.log(vp.name);

    // 1. Attract idle (first paint, before the 8 s demo timer), then the restyled Rules modal.
    await openAttract(page);
    await page.waitForTimeout(500);
    await shot(page, dir, '01-attract-idle');
    await page.getByRole('button', { name: 'Full rules' }).click();
    await page.waitForSelector('[data-testid="rules-modal"]');
    await page.waitForTimeout(250);
    await shot(page, dir, '02-rules-modal');
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.waitForSelector('[data-testid="rules-modal"]', { state: 'detached' });

    // 2. Mode with the moved staff links + controller menu legend.
    await openMode(page);
    await page.waitForTimeout(200);
    await shot(page, dir, '03-mode');

    // 3. Duel: round-1 paused clock chip, READ, initials picker.
    await page.getByTestId('mode-duel').click();
    await page.waitForSelector(T.intro, { timeout: 6000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await page.waitForTimeout(200);
    await shot(page, dir, '04-duel-round1-paused');
    for (let i = 0; i < 5; i += 1) {
      if (i > 0) await page.waitForSelector(T.arenaChoose, { timeout: 7000 });
      const [p1, p2] = DUEL_ROUNDS[i]!;
      await page.keyboard.press(p1);
      await page.keyboard.press(p2);
      await page.waitForSelector(T.arenaReveal, { timeout: 3000 });
      if (i === 3) {
        await page.waitForTimeout(240);
        await shot(page, dir, '05-duel-read');
      }
      await page.waitForFunction(() => !document.querySelector('[data-testid="arena-reveal"]'), { timeout: 6000 });
    }
    await page.waitForSelector(T.celebration, { timeout: 8000 });
    await page.keyboard.press('ShiftLeft');
    await page.waitForSelector(T.result, { timeout: 3000 });
    await page.waitForTimeout(500);
    await shot(page, dir, '06-duel-result-picker');
    await page.getByTestId('input-winner').fill('ace');
    await page.getByTestId('input-loser').fill('jon');
    await page.getByTestId('save-menu').click();
    await page.waitForSelector(T.modeDuel, { timeout: 6000 });

    // 4. Ladder: bot skins (intro cards), reveal, summary — retry until The House is reached.
    const seenIntros = new Set<string>();
    let reachedHouse = false;
    for (let attempt = 0; attempt < 5 && !reachedHouse; attempt += 1) {
      const result = await playLadder(page, {
        onIntro: async (stage, p) => {
          if (!seenIntros.has(stage)) {
            seenIntros.add(stage);
            await shot(p, dir, `07-ladder-intro-${stage.toLowerCase()}`);
          }
        },
        onReveal: async (info, p) => {
          if (info.stage === 'ANALYST' && !seenIntros.has('ANALYST-REVEAL')) {
            seenIntros.add('ANALYST-REVEAL');
            await shot(p, dir, '08-ladder-reveal-analyst');
          } else if (info.stage === 'HOUSE' && !seenIntros.has('HOUSE-REVEAL')) {
            seenIntros.add('HOUSE-REVEAL');
            await shot(p, dir, '09-ladder-reveal-house');
          }
        },
      });
      reachedHouse = reachedHouse || result.reachedHouse;
      if (attempt === 0 || result.cleared >= 2) {
        await page.waitForTimeout(350);
        await shot(page, dir, '10-ladder-summary');
      }
      if (!reachedHouse) {
        await page.getByTestId('ladder-menu').click();
        await page.waitForSelector(T.modeDuel, { timeout: 6000 });
      }
    }
    if (reachedHouse) {
      await page.getByTestId('ladder-menu').click();
      await page.waitForSelector(T.modeDuel, { timeout: 6000 });
    }

    // 5. Board idle with data (Crown champion character) and live FightStage with READ.
    const board = await context.newPage();
    await board.setViewportSize({ width: vp.width, height: vp.height });
    await board.goto(`${BASE}?screen=board`);
    await board.waitForSelector('[data-testid="board"]', { timeout: 15_000 });
    await board.waitForTimeout(700);
    await shot(board, dir, '11-board-idle');
    if (await board.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)) {
      await shot(board, dir, '11-board-idle-full', { fullPage: true });
    }

    await page.getByTestId('mode-duel').click();
    await page.waitForSelector(T.intro, { timeout: 6000 });
    await page.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
    await page.waitForSelector(T.arenaChoose, { timeout: 6000 });
    await playDuelFiveRounds(page, {
      beforeRevealShot: async (round, phase) => {
        if (round === 0 && phase === 'choose') {
          await page.keyboard.press('KeyD');
          await board.waitForFunction(() => document.querySelector('[data-testid="board-phase"]')?.textContent === 'CHOOSING', { timeout: 5000 });
          await board.waitForTimeout(300);
          await shot(board, dir, '12-board-live-choosing');
        } else if (round === 0 && phase === 'reveal') {
          await board.waitForFunction(() => document.querySelector('[data-testid="board-live-stage"]') !== null, { timeout: 4000 });
          await board.waitForTimeout(200);
          await shot(board, dir, '13-board-live-clash');
        } else if (round === 3 && phase === 'reveal') {
          await board.waitForFunction(
            () => document.querySelector('[data-testid="board-live-stage"]')?.getAttribute('data-outcome') === 'READ',
            { timeout: 5000 },
          ).catch(() => {});
          await board.waitForTimeout(170);
          await shot(board, dir, '14-board-live-read');
        }
      },
    });
    await page.waitForTimeout(300);
    await shot(board, dir, '15-board-live-celebration');
    await board.close();

    // 6. Attract with a Crown (champion mascot) and the self-playing demo.
    await page.goto(BASE);
    await page.waitForSelector(T.wordmark);
    await page.waitForTimeout(450);
    await shot(page, dir, '16-attract-with-crown');
    await page.waitForSelector('[data-testid="attract-demo"]', { timeout: 12_000 });
    await page.waitForSelector('[data-testid="attract-demo-stage"] [data-testid="arena-reveal"]', { timeout: 16_000 });
    await page.waitForTimeout(160);
    await shot(page, dir, '17-attract-demo');
    await context.close();
  }
}

/* -------------------------------------------------------------------------- */
/*                                  Recordings                                */
/* -------------------------------------------------------------------------- */

async function recordLadderToHouse(browser: Browser): Promise<void> {
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
  const finalMp4 = resolve(OUT, 'ladder-to-house-1440x900.mp4');
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const attemptDir = resolve(TMP, `attempt-${attempt}`);
    mkdirSync(attemptDir, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: attemptDir, size: { width: 1440, height: 900 } },
    });
    const page = await context.newPage();
    await openAttract(page);
    await page.waitForTimeout(350);
    await openMode(page);
    await page.waitForTimeout(200);
    const result = await playLadder(page);
    await page.waitForTimeout(3000);
    const video = page.video();
    await context.close();
    if (!video) throw new Error('No video for ladder attempt');
    const webm = await video.path();
    console.log(`  ladder attempt ${attempt}: cleared ${result.cleared}, reachedHouse=${result.reachedHouse}`);
    if (result.reachedHouse) {
      execFileSync(
        'ffmpeg',
        ['-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', '-an', finalMp4],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      rmSync(TMP, { recursive: true, force: true });
      console.log('ladder video', finalMp4);
      return;
    }
    rmSync(attemptDir, { recursive: true, force: true });
  }
  throw new Error('Ladder recording never reached The House');
}

async function recordSideBySide(browser: Browser): Promise<void> {
  const dir = resolve(TMP, 'side-by-side');
  mkdirSync(dir, { recursive: true });
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir, size: { width: 1280, height: 800 } },
  });
  const game = await context.newPage();
  const board = await context.newPage();
  await game.goto(BASE);
  await board.goto(`${BASE}?screen=board`);
  await game.waitForSelector(T.wordmark, { timeout: 20_000 });
  await board.waitForSelector('[data-testid="board"]', { timeout: 15_000 });
  await game.bringToFront();
  await game.waitForTimeout(400);
  await game.keyboard.press('Space');
  await game.waitForSelector(T.modeDuel, { timeout: 6000 });
  await game.waitForTimeout(350);
  await game.keyboard.press('Digit1');
  await game.waitForSelector(T.intro, { timeout: 6000 });
  await game.waitForSelector(T.intro, { state: 'detached', timeout: 6000 });
  await game.waitForSelector(T.arenaChoose, { timeout: 6000 });
  await playDuelFiveRounds(game);
  await game.keyboard.press('ShiftLeft');
  await game.waitForSelector(T.result, { timeout: 3000 });
  await game.waitForTimeout(1900);
  const gameVideo = game.video();
  const boardVideo = board.video();
  await context.close();
  if (!gameVideo || !boardVideo) throw new Error('Missing side-by-side videos');
  const gv = await gameVideo.path();
  const bv = await boardVideo.path();
  const out = resolve(OUT, 'game-and-board-side-by-side-2048x640.mp4');
  execFileSync(
    'ffmpeg',
    [
      '-y', '-i', gv, '-i', bv,
      '-filter_complex', '[0:v]scale=1024:640[a];[1:v]scale=1024:640[b];[a][b]hstack=inputs=2:shortest=1[v]',
      '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'medium', '-movflags', '+faststart', '-an', out,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  rmSync(TMP, { recursive: true, force: true });
  console.log('side-by-side video', out);
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'all';
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  try {
    if (mode === 'shots' || mode === 'all') await captureShots(browser);
    if (mode === 'videos' || mode === 'all') {
      await recordLadderToHouse(browser);
      await recordSideBySide(browser);
    }
  } finally {
    await browser.close();
  }
  const entries = existsSync(OUT) ? readdirSync(OUT).filter((f) => !f.startsWith('.')) : [];
  console.log('output', OUT, entries.length, entries.slice(0, 4).map((f) => `${f}:${statSync(resolve(OUT, f)).size}`).join(' '));
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
