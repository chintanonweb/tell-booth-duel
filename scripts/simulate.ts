/**
 * Reproducible balance simulation for TELL using the real TypeScript engine and bots.
 * Run: npm run sim
 *
 * All numbers printed here are measured from scripts/simulate.ts on this repo's actual
 * engine code (no mock model). The test suite asserts the key balance invariants.
 */
import {
  createMatch,
  selectAction,
  stepMatch,
  TIMING_DEFAULTS,
} from '../src/game/engine';
import {
  AnalystBot,
  HouseBot,
  RookieBot,
  analyzeTells,
  contextFromHistory,
  mulberry32,
  type BotContext,
  type BotModel,
  type Rng,
} from '../src/game/bots';
import { actionAt, counterOf } from '../src/game/rules';
import type { Action, BotId, MatchConfig, MatchState, RoundRecord } from '../src/game/types';

export type PlayerPolicy = (ctx: BotContext, rng: Rng) => Action;

export const POLICIES: Record<string, PlayerPolicy> = {
  /** Uniform random: the unexploitable baseline in a 3x3 zero-sum cycle. */
  random: (_ctx, rng) => actionAt(Math.floor(rng() * 3)),
  /** Always repeat the winning move after a win (the classic TELL habit). */
  repeatArmed: (ctx, rng) => ctx.playerArmed ?? actionAt(Math.floor(rng() * 3)),
  /** Always play the move that beats the opponent's previous action. */
  counterLast: (ctx, rng) => (ctx.botLast ? counterOf(ctx.botLast) : actionAt(Math.floor(rng() * 3))),
  /** Counter the opponent's armed TELL if present, else counter their last move. */
  counterArmed: (ctx, rng) =>
    ctx.botArmed ? counterOf(ctx.botArmed) : ctx.botLast ? counterOf(ctx.botLast) : actionAt(Math.floor(rng() * 3)),
  /** Never repeat the armed move; otherwise counter the armed move or play random. */
  safe: (ctx, rng) => {
    const r = rng();
    if (ctx.botArmed && r < 0.5) return counterOf(ctx.botArmed);
    if (r < 0.25) return actionAt(Math.floor(rng() * 3));
    return counterOf(ctx.botLast ?? actionAt(Math.floor(rng() * 3)));
  },
  /** Uniform but never repeats the armed move. */
  mixNoRepeat: (ctx, rng) => {
    if (ctx.playerArmed) {
      const options = [0, 1, 2].filter((i) => actionAt(i) !== ctx.playerArmed);
      return actionAt(options[Math.floor(rng() * options.length)] ?? 0);
    }
    return actionAt(Math.floor(rng() * 3));
  },
};

export function makeBot(id: BotId, seed: number): BotModel {
  const rng = mulberry32(seed);
  switch (id) {
    case 'ROOKIE':
      return new RookieBot(rng);
    case 'ANALYST':
      return new AnalystBot(rng);
    case 'HOUSE':
      return new HouseBot(rng);
  }
}

export interface EngineMatchOptions {
  target?: number;
  timeCapMs?: number;
  seed?: number;
}

/** Play a full match where P1 follows a scripted policy and P2 is a BotModel. */
export function playModelMatch(
  botId: BotId,
  policy: PlayerPolicy,
  opts: EngineMatchOptions = {},
): { state: MatchState; bot: BotModel; history: RoundRecord[] } {
  const seed = opts.seed ?? 1;
  const config: MatchConfig = {
    mode: 'ladder',
    target: opts.target ?? 5,
    timeCapMs: opts.timeCapMs ?? 60_000,
    ...TIMING_DEFAULTS,
  };
  const playerRng = mulberry32(seed * 7919 + 17);
  const bot = makeBot(botId, seed * 104729 + 3);
  let state = createMatch(config);

  let guard = 0;
  while (state.phase !== 'ended' && guard < 200) {
    guard += 1;
    const ctx = contextFromHistory(state.history, state.armed);
    const botAction = bot.choose(ctx);
    const playerAction = policy(ctx, playerRng);
    state = selectAction(state, 0, playerAction);
    state = selectAction(state, 1, botAction);
    state = stepMatch(state, state.config.lockBeatMs + state.config.revealMs + 1);
    if (state.lastOutcome) bot.observe(state.lastOutcome);
  }
  return { state, bot, history: state.history };
}

/** Play a Duel where both players follow policies (P1 policy A with rng A, P2 policy B with rng B). */
export function playPolicyMatch(
  policyA: PlayerPolicy,
  policyB: PlayerPolicy,
  opts: EngineMatchOptions = {},
): { state: MatchState; history: RoundRecord[] } {
  const seed = opts.seed ?? 1;
  const config: MatchConfig = {
    mode: 'duel',
    target: opts.target ?? 5,
    timeCapMs: opts.timeCapMs ?? 45_000,
    ...TIMING_DEFAULTS,
  };
  const rngA = mulberry32(seed * 2654435761 + 11);
  const rngB = mulberry32(seed * 40503 + 29);
  let state = createMatch(config);
  let guard = 0;
  while (state.phase !== 'ended' && guard < 200) {
    guard += 1;
    const last = state.history[state.history.length - 1];
    const ctxA: BotContext = {
      round: state.history.length + 1,
      playerLast: last ? last.p1 : null,
      botLast: last ? last.p2 : null,
      playerArmed: state.armed[0],
      botArmed: state.armed[1],
    };
    const ctxB: BotContext = {
      round: state.history.length + 1,
      playerLast: last ? last.p2 : null,
      botLast: last ? last.p1 : null,
      playerArmed: state.armed[1],
      botArmed: state.armed[0],
    };
    const a = policyA(ctxA, rngA);
    const b = policyB(ctxB, rngB);
    state = selectAction(state, 0, a);
    state = selectAction(state, 1, b);
    state = stepMatch(state, state.config.lockBeatMs + state.config.revealMs + 1);
  }
  return { state, history: state.history };
}

/**
 * Same as playPolicyMatch, but both players take a human-like pause inside each round's choose window
 * before picking. The pause is a fixed fraction of that round's window (capped 1 ms before timeout),
 * so the measured duration includes think time plus the lock beat and reveal.
 */
export function playPacedPolicyMatch(
  policyA: PlayerPolicy,
  policyB: PlayerPolicy,
  opts: EngineMatchOptions & { thinkFraction?: number } = {},
): { state: MatchState; history: RoundRecord[]; wallMs: number } {
  const seed = opts.seed ?? 1;
  const config: MatchConfig = {
    mode: 'duel',
    target: opts.target ?? 5,
    timeCapMs: opts.timeCapMs ?? 45_000,
    ...TIMING_DEFAULTS,
  };
  const rngA = mulberry32(seed * 2654435761 + 11);
  const rngB = mulberry32(seed * 40503 + 29);
  const thinkFraction = Math.min(0.95, Math.max(0, opts.thinkFraction ?? 0.8));
  let state = createMatch(config);
  let guard = 0;
  let pausedWaitMs = 0;
  while (state.phase !== 'ended' && guard < 200) {
    guard += 1;
    if (state.phase !== 'choose') break;
    const pause = Math.min(state.chooseLeftMs - 1, Math.round(state.chooseLeftMs * thinkFraction));
    const roundHadPausedClock = state.round === 1;
    if (pause > 0) state = stepMatch(state, pause);
    if (roundHadPausedClock) pausedWaitMs += pause; // round 1's choose time is outside the match clock
    if (state.phase !== 'choose') break;
    const last = state.history[state.history.length - 1];
    const ctxA: BotContext = {
      round: state.history.length + 1,
      playerLast: last ? last.p1 : null,
      botLast: last ? last.p2 : null,
      playerArmed: state.armed[0],
      botArmed: state.armed[1],
    };
    const ctxB: BotContext = {
      round: state.history.length + 1,
      playerLast: last ? last.p2 : null,
      botLast: last ? last.p1 : null,
      playerArmed: state.armed[1],
      botArmed: state.armed[0],
    };
    const a = policyA(ctxA, rngA);
    const b = policyB(ctxB, rngB);
    state = selectAction(state, 0, a);
    state = selectAction(state, 1, b);
    if (state.phase === 'locked') state = stepMatch(state, state.config.lockBeatMs + state.config.revealMs + 1);
  }
  return { state, history: state.history, wallMs: state.elapsedMs + pausedWaitMs };
}

interface Tally {
  wins: number;
  losses: number;
  draws: number;
  matches: number;
  winRate: number;
  avgRounds: number;
  avgPoints: number;
  avgDurationS: number;
  avgTells: number;
  avgReads: number;
  avgClashes: number;
  avgCalls: number;
  callAccuracy: number;
}

function tally(matches: Array<{ state: MatchState; bot?: BotModel }>): Tally {
  const t = { wins: 0, losses: 0, draws: 0, matches: matches.length };
  let rounds = 0;
  let points = 0;
  let dur = 0;
  let tells = 0;
  let reads = 0;
  let clashes = 0;
  let callsTotal = 0;
  let callsHit = 0;
  for (const { state, bot } of matches) {
    if (state.winner === 1) t.wins += 1;
    else if (state.winner === 2) t.losses += 1;
    else t.draws += 1;
    rounds += state.history.length;
    points += state.scores[0] + state.scores[1];
    dur += state.elapsedMs;
    tells += state.history.filter((r) => r.outcome === 'TELL').length;
    reads += state.history.filter((r) => r.outcome === 'READ').length;
    clashes += state.history.filter((r) => r.outcome === 'CLASH').length;
    if (bot && 'getCalls' in bot) {
      const c = (bot as HouseBot).getCalls();
      callsTotal += c.total;
      callsHit += c.hit;
    }
  }
  const m = Math.max(1, matches.length);
  return {
    ...t,
    winRate: t.wins / m,
    avgRounds: rounds / m,
    avgPoints: points / m,
    avgDurationS: dur / m / 1000,
    avgTells: tells / m,
    avgReads: reads / m,
    avgClashes: clashes / m,
    avgCalls: callsTotal / m,
    callAccuracy: callsTotal > 0 ? callsHit / callsTotal : 0,
  };
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function run(): void {
  const N = 400;
  console.log('TELL balance simulation — real engine + bots');
  console.log(`N = ${N} matches per pairing, target 5, cap 45 s, timings ${JSON.stringify(TIMING_DEFAULTS)}`);
  console.log('');

  // 1. Human policies vs each bot model
  for (const botId of ['ROOKIE', 'ANALYST', 'HOUSE'] as const) {
    console.log(`== ${botId} vs player policies (player P1) ==`);
    console.log('policy        | player win% | avg rounds | avg dur | TELLs | READs | House call acc | House calls');
    for (const [name, policy] of Object.entries(POLICIES)) {
      const matches = [] as Array<{ state: MatchState; bot: BotModel }>;
      for (let i = 1; i <= N; i += 1) {
        const { state, bot } = playModelMatch(botId, policy, { seed: i, target: 5, timeCapMs: 45_000 });
        matches.push({ state, bot });
      }
      const t = tally(matches);
      const acc = botId === 'HOUSE' ? fmtPct(t.callAccuracy) : '—';
      const calls = botId === 'HOUSE' ? t.avgCalls.toFixed(1) : '—';
      console.log(
        `${name.padEnd(13)} | ${fmtPct(t.winRate).padStart(11)} | ${t.avgRounds.toFixed(1).padStart(10)} | ${t.avgDurationS.toFixed(1).padStart(7)} | ${t.avgTells.toFixed(2).padStart(5)} | ${t.avgReads.toFixed(2).padStart(5)} | ${acc.padStart(14)} | ${calls.padStart(11)}`,
      );
    }
    console.log('');
  }

  // 2. Duel policies head-to-head
  console.log('== Duel: P1 policy (rows) vs P2 policy (columns), P1 win% (first to 5, 45 s cap) ==');
  const names = Object.keys(POLICIES);
  console.log('                ' + names.map((n) => n.slice(0, 9).padStart(12)).join(''));
  for (const a of names) {
    const cells: string[] = [];
    for (const b of names) {
      let wins = 0;
      for (let i = 1; i <= 200; i += 1) {
        const { state } = playPolicyMatch(POLICIES[a]!, POLICIES[b]!, { seed: i });
        if (state.winner === 1) wins += 1;
      }
      cells.push(fmtPct(wins / 200).padStart(12));
    }
    console.log(a.padEnd(16) + cells.join(''));
  }
  console.log('');

  // 2b. Duel length with the round choose windows (human-like think time inside each window)
  console.log('== Duel length with the new choose windows (both pause for 80% of each window; wall time includes the paused round-1 clock) ==');
  {
    const namesPaced = Object.keys(POLICIES);
    const durations: number[] = [];
    let roundsTotal = 0;
    let capped = 0;
    let matches = 0;
    for (let i = 0; i < namesPaced.length; i += 1) {
      for (let j = 0; j < namesPaced.length; j += 1) {
        for (let seed = 1; seed <= 100; seed += 1) {
          const { state, wallMs } = playPacedPolicyMatch(POLICIES[namesPaced[i]!]!, POLICIES[namesPaced[j]!]!, {
            seed,
            target: 5,
            timeCapMs: 45_000,
            thinkFraction: 0.8,
          });
          durations.push(wallMs / 1000);
          roundsTotal += state.history.length;
          if (state.elapsedMs >= state.config.timeCapMs) capped += 1;
          matches += 1;
        }
      }
    }
    durations.sort((a, b) => a - b);
    const avg = durations.reduce((sum, d) => sum + d, 0) / matches;
    const p95 = durations[Math.min(matches - 1, Math.floor(matches * 0.95))] ?? 0;
    const max = durations[durations.length - 1] ?? 0;
    console.log(
      `matches ${matches} | avg ${avg.toFixed(1)} s | p95 ${p95.toFixed(1)} s | max ${max.toFixed(1)} s | avg rounds ${(roundsTotal / matches).toFixed(1)} | reached 45 s cap ${((capped / matches) * 100).toFixed(1)}%`,
    );
    console.log('Note: the 45 s match clock pauses during round 1 choose and finishes the round in progress at the cap.');
  }
  console.log('');

  // 3. Ladder targets: Rookie first-to-2, Analyst first-to-3, House first-to-4 (as configured)
  console.log('== Ladder stages as configured ==');
  const stages: Array<{ bot: BotId; target: number }> = [
    { bot: 'ROOKIE', target: 2 },
    { bot: 'ANALYST', target: 3 },
    { bot: 'HOUSE', target: 4 },
  ];
  for (const st of stages) {
    console.log(`-- ${st.bot} first to ${st.target}`);
    for (const name of ['random', 'repeatArmed', 'counterLast', 'counterArmed', 'safe', 'mixNoRepeat']) {
      const matches: Array<{ state: MatchState; bot: BotModel }> = [];
      for (let i = 1; i <= N; i += 1) {
        const { state, bot } = playModelMatch(st.bot, POLICIES[name]!, { seed: i, target: st.target, timeCapMs: 60_000 });
        matches.push({ state, bot });
      }
      const t = tally(matches);
      console.log(
        `   ${name.padEnd(13)} player win ${fmtPct(t.winRate).padStart(6)}  avg rounds ${t.avgRounds.toFixed(1)}  TELLs ${t.avgTells.toFixed(2)}  READs ${t.avgReads.toFixed(2)}  call acc ${(t.callAccuracy * 100).toFixed(1)}%`,
      );
    }
  }
  console.log('');

  // 4. Sample House scouting report on a counterLast player
  for (const name of ['random', 'counterLast', 'repeatArmed']) {
    const { state } = playModelMatch('HOUSE', POLICIES[name]!, { seed: 42, target: 4, timeCapMs: 45_000 });
    const rng = mulberry32(42);
    const house = new HouseBot(rng);
    // Replay history through a fresh House only for the report (calls stats omitted here).
    for (const rec of state.history) house.observe(rec);
    const report = analyzeTells(state.history);
    console.log(`Sample report vs ${name}:`);
    console.log(`   headline: ${report.headline}`);
    console.log(`   candidates: ${report.candidates.length}; repeat ${report.repeat.hit}/${report.repeat.total}; counterHabit ${report.counterHabit.hit}/${report.counterHabit.total}`);
  }
}

// Only run when invoked directly.
const isDirectRun = process.argv[1] !== undefined && /simulate\.(ts|js)$/.test(process.argv[1]);
if (isDirectRun) run();
