import { describe, expect, it } from 'vitest';
import {
  AnalystBot,
  HouseBot,
  RookieBot,
  analyzeTells,
  contextFromHistory,
  createBot,
  mulberry32,
} from './bots';
import { counterOf } from './rules';
import type { Action, RoundRecord } from './types';
import { POLICIES, playModelMatch, playPolicyMatch } from '../../scripts/simulate';
import type { BotContext } from './bots';

const always = (value: number) => () => value;

function winRate(botId: 'ROOKIE' | 'ANALYST' | 'HOUSE', policyName: keyof typeof POLICIES, n: number, target: number) {
  let wins = 0;
  let draws = 0;
  for (let i = 1; i <= n; i += 1) {
    const { state } = playModelMatch(botId, POLICIES[policyName]!, { seed: i, target, timeCapMs: 60_000 });
    if (state.winner === 1) wins += 1;
    else if (state.winner === 3) draws += 1;
  }
  return { rate: wins / n, draws };
}

function callsForHouse(n: number, policyName: keyof typeof POLICIES, target: number) {
  let hits = 0;
  let total = 0;
  let playerWins = 0;
  for (let i = 1; i <= n; i += 1) {
    const { state, bot } = playModelMatch('HOUSE', POLICIES[policyName]!, { seed: i, target, timeCapMs: 60_000 });
    const calls = (bot as HouseBot).getCalls();
    hits += calls.hit;
    total += calls.total;
    if (state.winner === 1) playerWins += 1;
  }
  return { accuracy: total > 0 ? hits / total : 0, total, playerWins: playerWins / n };
}

describe('seeded PRNG and context helper', () => {
  it('mulberry32 is deterministic for a seed and in [0,1)', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    for (let i = 0; i < 20; i += 1) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('contextFromHistory exposes only public information', () => {
    const rec: RoundRecord = {
      round: 1,
      p1: 'STRIKE',
      p2: 'CHARGE',
      outcome: 'WIN',
      winner: 1,
      points: [1, 0],
      armedBefore: [null, null],
      auto: [false, false],
      sudden: false,
    };
    expect(contextFromHistory([rec], ['STRIKE', null])).toEqual({
      round: 2,
      playerLast: 'STRIKE',
      botLast: 'CHARGE',
      playerArmed: 'STRIKE',
      botArmed: null,
    });
    expect(contextFromHistory([], [null, null])).toEqual({
      round: 1,
      playerLast: null,
      botLast: null,
      playerArmed: null,
      botArmed: null,
    });
  });

  it('createBot returns the right model per id', () => {
    expect(createBot('ROOKIE', mulberry32(1))).toBeInstanceOf(RookieBot);
    expect(createBot('ANALYST', mulberry32(1))).toBeInstanceOf(AnalystBot);
    expect(createBot('HOUSE', mulberry32(1))).toBeInstanceOf(HouseBot);
  });
});

describe('Rookie bot', () => {
  it('always returns a legal action, with a human-ish delay', () => {
    const bot = new RookieBot(mulberry32(7));
    const ctx: BotContext = { round: 1, playerLast: null, botLast: null, playerArmed: null, botArmed: null };
    for (let i = 0; i < 200; i += 1) {
      expect(['STRIKE', 'CHARGE', 'GUARD']).toContain(bot.choose(ctx));
      const delay = bot.delayMs();
      expect(delay).toBeGreaterThanOrEqual(480);
      expect(delay).toBeLessThan(820);
    }
    expect(bot.id).toBe('ROOKIE');
  });

  it('is beatable at stage 1 (first to 2) and not a pushover', () => {
    const { rate } = winRate('ROOKIE', 'random', 400, 2);
    expect(rate).toBeGreaterThan(0.35);
    expect(rate).toBeLessThan(0.65);
    const counter = winRate('ROOKIE', 'counterLast', 400, 2);
    expect(counter.rate).toBeGreaterThan(0.5);
  });
});

describe('Analyst bot', () => {
  it('counters an armed repeat when it is not exploring', () => {
    const bot = new AnalystBot(always(0.9), 0.22);
    expect(
      bot.choose({ round: 3, playerLast: 'CHARGE', botLast: 'STRIKE', playerArmed: 'CHARGE', botArmed: null }),
    ).toBe(counterOf('CHARGE'));
    expect(
      bot.choose({ round: 3, playerLast: 'STRIKE', botLast: 'CHARGE', playerArmed: null, botArmed: null }),
    ).toBe(counterOf('STRIKE'));
  });

  it('breaks a clash chain by repeating its own last move after a clash', () => {
    // playerLast === botLast means the previous round was a clash with that move.
    for (const move of ['STRIKE', 'CHARGE', 'GUARD'] as const) {
      const bot = new AnalystBot(always(0.9), 0.22);
      const action = bot.choose({ round: 4, playerLast: move, botLast: move, playerArmed: null, botArmed: null });
      expect(action).toBe(move);
      // A counter-last player answers `move` with counterOf(move), which is never `move`,
      // so the next round cannot be another clash.
      expect(counterOf(move)).not.toBe(action);
    }
  });

  it('explores randomly when the roll is under epsilon', () => {
    const bot = new AnalystBot(always(0.1), 0.22);
    const action = bot.choose({ round: 1, playerLast: 'STRIKE', botLast: 'GUARD', playerArmed: 'STRIKE', botArmed: null });
    expect(['STRIKE', 'CHARGE', 'GUARD']).toContain(action);
  });

  it('punishes a player who always repeats their winning move', () => {
    const { rate } = winRate('ANALYST', 'repeatArmed', 400, 3);
    expect(rate).toBeLessThan(0.35);
  });

  it('is vulnerable to mixing (stage 2 stays fair)', () => {
    const random = winRate('ANALYST', 'random', 400, 3);
    expect(random.rate).toBeGreaterThan(0.35);
    expect(random.rate).toBeLessThan(0.6);
    const mixed = winRate('ANALYST', 'mixNoRepeat', 400, 3);
    expect(mixed.rate).toBeGreaterThan(0.5);
  });
});

describe('The House bot', () => {
  it('starts with a prior that punishes countering the last move, then learns', () => {
    const house = new HouseBot(mulberry32(1));
    const before = house.peekCounts({ playerLast: 'STRIKE', botLast: 'CHARGE', playerWon: true, playerWasArmed: true });
    // Prior on "player plays the counter to CHARGE", which is STRIKE (index 0).
    expect(before[0]).toBeGreaterThan(before[1]);
    expect(before[0]).toBeGreaterThan(before[2]);

    const rec: RoundRecord = {
      round: 1,
      p1: 'STRIKE',
      p2: 'STRIKE',
      outcome: 'CLASH',
      winner: 0,
      points: [0, 0],
      armedBefore: [null, null],
      auto: [false, false],
      sudden: false,
    };
    house.observe(rec);
    // The context created by round 1 is used on round 2's choose.
    const chosen = house.choose({ round: 2, playerLast: 'STRIKE', botLast: 'STRIKE', playerArmed: null, botArmed: null });
    expect(['STRIKE', 'CHARGE', 'GUARD']).toContain(chosen);
  });

  it('never uses the player current-round choice (it chooses before seeing it)', () => {
    const bot = new HouseBot(mulberry32(5));
    const ctx: BotContext = { round: 1, playerLast: 'STRIKE', botLast: 'CHARGE', playerArmed: null, botArmed: null };
    const a = bot.choose(ctx);
    const b = new HouseBot(mulberry32(5)).choose(ctx);
    expect(a).toBe(b);
    expect(['STRIKE', 'CHARGE', 'GUARD']).toContain(a);
  });

  it('destroys an opponent who always counters its last move, and calls it', () => {
    const stats = callsForHouse(200, 'counterLast', 4);
    expect(stats.playerWins).toBeLessThan(0.15);
    expect(stats.accuracy).toBeGreaterThan(0.6);
    expect(stats.total).toBeGreaterThan(0);
  });

  it('is a real final boss for random play but clearly beatable by mixing', () => {
    const random = winRate('HOUSE', 'random', 400, 4);
    expect(random.rate).toBeGreaterThan(0.25);
    expect(random.rate).toBeLessThan(0.55);
    const mixed = winRate('HOUSE', 'mixNoRepeat', 400, 4);
    expect(mixed.rate).toBeGreaterThan(0.55);
  });

  it('loses to no single fixed policy every time (mixing can beat it)', () => {
    let anyWin = false;
    for (const policy of ['mixNoRepeat', 'safe'] as const) {
      const { rate } = winRate('HOUSE', policy, 200, 4);
      if (rate > 0.4) anyWin = true;
    }
    expect(anyWin).toBe(true);
  });

  it('reports its call record through the BotModel interface', () => {
    const { state, bot } = playModelMatch('HOUSE', POLICIES.counterLast!, { seed: 3, target: 4, timeCapMs: 60_000 });
    const report = bot.report(state.history);
    expect(report.calls.total).toBeGreaterThan(0);
    expect(report.calls.hit).toBeGreaterThan(0);
    expect(report.calls.hit).toBeLessThanOrEqual(report.calls.total);
  });
});

describe('analyzeTells', () => {
  const rec = (over: Partial<RoundRecord>): RoundRecord => ({
    round: 1,
    p1: 'STRIKE',
    p2: 'CHARGE',
    outcome: 'WIN',
    winner: 1,
    points: [1, 0],
    armedBefore: [null, null],
    auto: [false, false],
    sudden: false,
    ...over,
  });

  it('returns an empty-safe report for no history', () => {
    const report = analyzeTells([]);
    expect(report.candidates).toEqual([]);
    expect(report.biggestTell).toBeNull();
    expect(report.signature).toBeNull();
    expect(report.headline).toContain('Not enough rounds');
  });

  it('detects a repeat-after-win tell with counts', () => {
    const history: RoundRecord[] = [
      rec({ round: 1, p1: 'STRIKE', p2: 'CHARGE', winner: 1, points: [1, 0] }),
      rec({ round: 2, p1: 'STRIKE', p2: 'CHARGE', outcome: 'TELL', winner: 1, points: [2, 0], armedBefore: ['STRIKE', null] }),
      rec({ round: 3, p1: 'STRIKE', p2: 'CHARGE', outcome: 'TELL', winner: 1, points: [2, 0], armedBefore: ['STRIKE', null] }),
      rec({ round: 4, p1: 'STRIKE', p2: 'CHARGE', outcome: 'TELL', winner: 1, points: [2, 0], armedBefore: ['STRIKE', null] }),
    ];
    const report = analyzeTells(history);
    expect(report.repeat).toEqual({ hit: 3, total: 3 });
    expect(report.biggestTell?.text).toMatch(/STRIKE/);
    expect(report.biggestTell?.hit).toBe(3);
    expect(report.signature).toEqual({ action: 'STRIKE', hit: 4, total: 4 });
  });

  it('detects a counter-the-last-move habit', () => {
    const history: RoundRecord[] = [
      rec({ round: 1, p1: 'GUARD', p2: 'STRIKE', outcome: 'WIN', winner: 1, points: [1, 0] }),
      rec({ round: 2, p1: 'GUARD', p2: 'STRIKE', outcome: 'WIN', winner: 1, points: [1, 0], armedBefore: [null, null] }),
      rec({ round: 3, p1: 'GUARD', p2: 'STRIKE', outcome: 'WIN', winner: 1, points: [1, 0], armedBefore: [null, null] }),
      rec({ round: 4, p1: 'GUARD', p2: 'STRIKE', outcome: 'WIN', winner: 1, points: [1, 0], armedBefore: [null, null] }),
    ];
    const report = analyzeTells(history);
    expect(report.counterHabit.total).toBe(3);
    expect(report.counterHabit.hit).toBe(3);
    expect(report.candidates.some((c) => /counter the bot's last move/.test(c.text))).toBe(true);
  });

  it('does not claim a tell from too little data', () => {
    const history: RoundRecord[] = [
      rec({ round: 1, p1: 'STRIKE', p2: 'CHARGE' }),
      rec({ round: 2, p1: 'STRIKE', p2: 'CHARGE', armedBefore: ['STRIKE', null] }),
    ];
    const report = analyzeTells(history);
    expect(report.biggestTell).toBeNull();
    expect(report.headline).toContain('Not enough');
  });

  it('never emits invalid actions from real simulated matches', () => {
    for (let i = 1; i <= 30; i += 1) {
      const { state } = playPolicyMatch(POLICIES.random!, POLICIES.counterLast!, { seed: i, target: 5 });
      const report = analyzeTells(state.history);
      for (const c of report.candidates) {
        expect(c.total).toBeGreaterThanOrEqual(3);
        expect(c.hit).toBeLessThanOrEqual(c.total);
        expect(c.share).toBeGreaterThanOrEqual(0.5);
        expect(c.text.length).toBeGreaterThan(8);
      }
      for (const r of state.history) {
        const actions: Action[] = ['STRIKE', 'CHARGE', 'GUARD'];
        expect(actions).toContain(r.p1);
        expect(actions).toContain(r.p2);
      }
    }
  });
});


describe('clash chains and difficulty order (1,000-seed simulation)', () => {
  const STAGE_TARGET: Record<'ROOKIE' | 'ANALYST' | 'HOUSE', number> = { ROOKIE: 2, ANALYST: 3, HOUSE: 4 };

  function clashChainRate(botId: 'ROOKIE' | 'ANALYST' | 'HOUSE', policyName: 'counterLast' | 'random', seeds = 1000): number {
    let looping = 0;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const { state } = playModelMatch(botId, POLICIES[policyName]!, { seed, target: STAGE_TARGET[botId], timeCapMs: 60_000 });
      let run = 0;
      let maxRun = 0;
      for (const rec of state.history) {
        run = rec.outcome === 'CLASH' ? run + 1 : 0;
        if (run > maxRun) maxRun = run;
      }
      if (maxRun >= 5) looping += 1;
    }
    return looping / seeds;
  }

  it('keeps 5+ clashes in a row under 3% of matches for counter-last and random players against every bot', () => {
    for (const botId of ['ROOKIE', 'ANALYST', 'HOUSE'] as const) {
      for (const policy of ['counterLast', 'random'] as const) {
        const rate = clashChainRate(botId, policy);
        expect(rate, `${botId} vs ${policy}`).toBeLessThan(0.03);
      }
    }
  });

  it('keeps the difficulty order Rookie < Analyst < House for a random player', () => {
    const rates = (['ROOKIE', 'ANALYST', 'HOUSE'] as const).map((botId) => {
      let wins = 0;
      for (let seed = 1; seed <= 1000; seed += 1) {
        const { state } = playModelMatch(botId, POLICIES.random!, { seed, target: STAGE_TARGET[botId], timeCapMs: 60_000 });
        if (state.winner === 1) wins += 1;
      }
      return wins / 1000;
    });
    expect(rates[0]).toBeGreaterThan(rates[1]!);
    expect(rates[1]).toBeGreaterThan(rates[2]!);
  });
});
