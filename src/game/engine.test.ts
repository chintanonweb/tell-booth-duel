import { describe, expect, it } from 'vitest';
import {
  createMatch,
  duelConfig,
  forceRound,
  scoreRound,
  selectAction,
  stepMatch,
  timeLeftMs,
  roundWins,
  TIMING_DEFAULTS,
} from './engine';
import type { Action, MatchConfig, MatchState } from './types';

const fastConfig = (over: Partial<MatchConfig> = {}): MatchConfig => ({
  mode: 'duel',
  target: 3,
  timeCapMs: 60_000,
  chooseMs: 2000,
  lockBeatMs: 400,
  revealMs: 1000,
  suddenMaxRounds: 3,
  ...over,
});

function withFast(over: Partial<MatchConfig> = {}): MatchState {
  return createMatch(fastConfig(over));
}

describe('duelConfig', () => {
  it('builds the standard duel with target 5 and configurable cap', () => {
    const c = duelConfig(45);
    expect(c.mode).toBe('duel');
    expect(c.target).toBe(5);
    expect(c.timeCapMs).toBe(45_000);
    expect(c.chooseMs).toBe(TIMING_DEFAULTS.chooseMs);
    expect(c.lockBeatMs).toBe(TIMING_DEFAULTS.lockBeatMs);
    expect(c.revealMs).toBe(TIMING_DEFAULTS.revealMs);
  });

  it('clamps the cap to a sensible range', () => {
    expect(duelConfig(5).timeCapMs).toBe(15_000);
    expect(duelConfig(999).timeCapMs).toBe(120_000);
  });
});

describe('round scoring rules', () => {
  it('awards 1 point for a normal win', () => {
    const r = scoreRound('STRIKE', 'CHARGE', [null, null]);
    expect(r).toMatchObject({ outcome: 'WIN', winner: 1, points: [1, 0], nextArmed: ['STRIKE', null] });
    const r2 = scoreRound('STRIKE', 'CHARGE', [null, null]);
    expect(r2.winner).toBe(1);
    const r3 = scoreRound('CHARGE', 'STRIKE', [null, null]);
    expect(r3.winner).toBe(2);
  });

  it('awards 2 for a TELL when the armed player repeats and wins', () => {
    const r = scoreRound('GUARD', 'STRIKE', ['GUARD', null]);
    expect(r).toMatchObject({ outcome: 'TELL', winner: 1, points: [2, 0], nextArmed: ['GUARD', null] });
  });

  it('awards 2 for a READ when the armed player repeats and gets countered', () => {
    const r = scoreRound('CHARGE', 'GUARD', [null, 'GUARD']);
    expect(r).toMatchObject({ outcome: 'READ', winner: 1, points: [2, 0], nextArmed: ['CHARGE', null] });
    const r2 = scoreRound('CHARGE', 'GUARD', [null, 'GUARD']);
    expect(r2.winner).toBe(1);
  });

  it('does not double the points when the armed player switches moves', () => {
    // P2 was armed with STRIKE, switches to CHARGE; P1 plays STRIKE and wins 1 point (not 2).
    const r = scoreRound('STRIKE', 'CHARGE', [null, 'STRIKE']);
    expect(r).toMatchObject({ outcome: 'WIN', winner: 1, points: [1, 0], nextArmed: ['STRIKE', null] });
  });

  it('awards nothing on a clash and clears the armed TELL', () => {
    const r = scoreRound('STRIKE', 'STRIKE', ['STRIKE', null]);
    expect(r).toMatchObject({ outcome: 'CLASH', winner: 0, points: [0, 0], nextArmed: [null, null] });
  });
});

describe('selection and lock privacy', () => {
  it('stays in choose when only one player has chosen, and does not mark locked', () => {
    const s = selectAction(withFast(), 0, 'STRIKE');
    expect(s.phase).toBe('choose');
    expect(s.choices).toEqual(['STRIKE', null]);
    expect(s.locked).toEqual([false, false]);
  });

  it('allows changing your own choice before lock', () => {
    let s = selectAction(withFast(), 0, 'STRIKE');
    s = selectAction(s, 0, 'GUARD');
    expect(s.choices).toEqual(['GUARD', null]);
    expect(s.phase).toBe('choose');
  });

  it('locks as soon as both have chosen and ignores further selections', () => {
    let s = selectAction(withFast(), 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    expect(s.phase).toBe('locked');
    expect(s.locked).toEqual([true, true]);
    expect(s.lockLeftMs).toBe(400);
    expect(s.choices).toEqual(['STRIKE', 'CHARGE']);
    const after = selectAction(s, 0, 'GUARD');
    expect(after).toBe(s);
  });

  it('does not resolve the round until the lock beat finishes', () => {
    let s = selectAction(withFast(), 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    s = stepMatch(s, 399);
    expect(s.phase).toBe('locked');
    expect(s.scores).toEqual([0, 0]);
    s = stepMatch(s, 1);
    expect(s.phase).toBe('reveal');
    expect(s.scores).toEqual([1, 0]);
    expect(s.lastOutcome?.outcome).toBe('WIN');
    expect(s.lastOutcome?.p1).toBe('STRIKE');
  });

  it('does not allow selections during locked or reveal', () => {
    let s = selectAction(withFast(), 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    const lockedState = s;
    expect(selectAction(lockedState, 0, 'GUARD')).toBe(lockedState);
    s = stepMatch(s, 400 + 500);
    expect(s.phase).toBe('reveal');
    expect(selectAction(s, 0, 'GUARD')).toBe(s);
  });

  it('starts the next round fresh after the reveal completes', () => {
    let s = selectAction(withFast(), 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    s = stepMatch(s, 400 + 1000);
    expect(s.phase).toBe('choose');
    expect(s.round).toBe(2);
    expect(s.choices).toEqual([null, null]);
    expect(s.locked).toEqual([false, false]);
    expect(s.chooseLeftMs).toBe(2000);
    expect(s.armed).toEqual(['STRIKE', null]);
    expect(s.last).toEqual(['STRIKE', 'CHARGE']);
  });
});

describe('auto-fill at the end of the choose window', () => {
  it('auto-plays GUARD for a first-round timeout', () => {
    // Nobody chooses; P1 auto=GUARD, P2 auto=GUARD -> clash.
    let s = stepMatch(withFast(), 2000);
    expect(s.phase).toBe('locked');
    expect(s.choices).toEqual(['GUARD', 'GUARD']);
    expect(s.auto).toEqual([true, true]);
    s = stepMatch(s, 400);
    expect(s.lastOutcome?.outcome).toBe('CLASH');
    expect(s.lastOutcome?.auto).toEqual([true, true]);
  });

  it('auto-plays the previous action for a player who does not choose', () => {
    let s = withFast();
    s = forceRound(s, 'STRIKE', 'CHARGE'); // P1 +1, P1 armed STRIKE, last = STRIKE/CHARGE
    s = stepMatch(s, s.chooseLeftMs); // P2 never chooses -> auto CHARGE; P1 also did not choose -> auto STRIKE
    expect(s.phase).toBe('locked');
    expect(s.choices).toEqual(['STRIKE', 'CHARGE']);
    s = stepMatch(s, s.lockLeftMs);
    expect(s.phase).toBe('reveal');
    expect(s.lastOutcome?.outcome).toBe('TELL');
    expect(s.scores).toEqual([3, 0]);
    s = stepMatch(s, s.revealLeftMs);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(1);
  });

  it('keeps a real choice made before the timeout and only auto-fills the other player', () => {
    let s = withFast();
    s = forceRound(s, 'STRIKE', 'CHARGE'); // last P1 STRIKE, P2 CHARGE
    s = selectAction(s, 0, 'GUARD');
    s = stepMatch(s, 2000); // P2 auto = CHARGE; GUARD beats CHARGE? no: CHARGE beats GUARD -> P2 wins
    expect(s.choices).toEqual(['GUARD', 'CHARGE']);
    expect(s.auto).toEqual([false, true]);
    s = stepMatch(s, 400);
    expect(s.lastOutcome?.winner).toBe(2);
    expect(s.scores).toEqual([1, 1]);
  });
});

describe('TELL / READ across rounds', () => {
  it('P1 wins round 1 and repeats, P2 reads with the counter for 2', () => {
    let s = withFast({ target: 5 });
    s = forceRound(s, 'STRIKE', 'CHARGE'); // P1 +1, armed P1 STRIKE
    expect(s.scores).toEqual([1, 0]);
    expect(s.armed).toEqual(['STRIKE', null]);
    s = forceRound(s, 'STRIKE', 'GUARD'); // GUARD beats STRIKE -> P2 READ +2
    expect(s.scores).toEqual([1, 2]);
    expect(s.lastOutcome).toMatchObject({ outcome: 'READ', winner: 2, points: [0, 2] });
    expect(s.armed).toEqual([null, 'GUARD']);
    expect(s.phase).toBe('choose');
  });

  it('P1 lands a TELL for 2 and keeps the armed move', () => {
    let s = withFast({ target: 5 });
    s = forceRound(s, 'STRIKE', 'CHARGE');
    s = forceRound(s, 'STRIKE', 'CHARGE'); // repeat STRIKE vs CHARGE -> TELL +2
    expect(s.scores).toEqual([3, 0]);
    expect(s.lastOutcome).toMatchObject({ outcome: 'TELL', winner: 1, points: [2, 0] });
    expect(s.armed).toEqual(['STRIKE', null]);
  });

  it('clears the armed TELL after a clash', () => {
    let s = withFast();
    s = forceRound(s, 'STRIKE', 'CHARGE');
    s = forceRound(s, 'GUARD', 'GUARD'); // clash
    expect(s.lastOutcome?.outcome).toBe('CLASH');
    expect(s.armed).toEqual([null, null]);
    s = forceRound(s, 'STRIKE', 'CHARGE'); // normal win +1 again
    expect(s.scores).toEqual([2, 0]);
  });

  it('an armed player who switches moves only gets 1, even if they win', () => {
    let s = withFast({ target: 5 });
    s = forceRound(s, 'STRIKE', 'CHARGE'); // armed STRIKE
    s = forceRound(s, 'CHARGE', 'GUARD'); // P1 switches to CHARGE, beats GUARD -> +1
    expect(s.scores).toEqual([2, 0]);
    expect(s.lastOutcome).toMatchObject({ outcome: 'WIN', winner: 1, points: [1, 0] });
    expect(s.armed).toEqual(['CHARGE', null]);
  });
});

describe('match end conditions', () => {
  it('ends immediately when the target is reached', () => {
    let s = withFast({ target: 3 });
    s = forceRound(s, 'STRIKE', 'CHARGE');
    s = forceRound(s, 'STRIKE', 'CHARGE'); // +2 -> 3
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(1);
    expect(s.scores).toEqual([3, 0]);
    expect(roundWins(s, 1)).toBe(2);
  });

  it('lets the leading player win at the time cap after the in-progress round completes', () => {
    let s = withFast({ target: 99, timeCapMs: 3000 });
    s = forceRound(s, 'STRIKE', 'CHARGE'); // 1-0, elapsed 1401
    s = stepMatch(s, 1600); // choose window still open (400ms left), elapsed 3001
    s = stepMatch(s, 400); // auto-fill -> locked
    expect(s.phase).toBe('locked');
    s = stepMatch(s, 400); // resolve TELL -> 3-0, reveal starts
    expect(s.phase).toBe('reveal');
    expect(s.scores).toEqual([3, 0]);
    s = stepMatch(s, 1000); // round completes; cap was reached, leader P1 wins
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(1);
  });

  it('declares sudden death when tied at the cap and the next decisive round wins it', () => {
    let s = withFast({ target: 99, timeCapMs: 3000 });
    s = forceRound(s, 'STRIKE', 'STRIKE'); // clash, 0-0, elapsed 1401
    s = stepMatch(s, 1600); // elapsed 3001
    s = stepMatch(s, 400); // auto-fill -> locked
    s = stepMatch(s, 400); // clash, elapsed 3401, reveal starts
    s = stepMatch(s, 1000); // tied at the cap -> sudden death
    expect(s.sudden).toBe(true);
    expect(s.phase).toBe('choose');
    expect(s.round).toBe(3);
    expect(timeLeftMs(s)).toBe(0);
    s = forceRound(s, 'STRIKE', 'STRIKE'); // sudden clash 1
    expect(s.phase).toBe('choose');
    expect(s.sudden).toBe(true);
    s = forceRound(s, 'STRIKE', 'GUARD'); // GUARD beats STRIKE -> P2 wins decisively and takes the match
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(2);
  });

  it('ties at the cap go to sudden death even after a double-point round', () => {
    let s = withFast({ target: 99, timeCapMs: 5000 });
    s = forceRound(s, 'STRIKE', 'CHARGE'); // P1 +1 -> 1-0, P1 armed STRIKE
    s = forceRound(s, 'STRIKE', 'GUARD'); // P2 READ +2 -> 1-2, P2 armed GUARD
    s = forceRound(s, 'GUARD', 'CHARGE'); // P2 switches to CHARGE and wins +1 -> 1-3, P2 armed CHARGE
    expect(s.phase).toBe('choose');
    expect(s.scores).toEqual([1, 3]);
    s = forceRound(s, 'STRIKE', 'CHARGE'); // P2 repeats CHARGE, P1 reads with STRIKE -> P1 READ +2 -> 3-3, elapsed 5604 >= cap
    expect(s.scores).toEqual([3, 3]);
    expect(s.sudden).toBe(true);
    expect(s.phase).toBe('choose');
  });

  it('declares a draw after the configured number of sudden-death clashes', () => {
    let s = withFast({ target: 99, timeCapMs: 1000, suddenMaxRounds: 2 });
    s = forceRound(s, 'STRIKE', 'STRIKE'); // enters sudden (round 1 clash)
    expect(s.sudden).toBe(true);
    s = forceRound(s, 'STRIKE', 'STRIKE'); // sudden round 1 clash
    expect(s.phase).toBe('choose');
    s = forceRound(s, 'GUARD', 'GUARD'); // sudden round 2 clash -> draw
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe(3);
  });

});

describe('time accounting and determinism', () => {
  it('keeps elapsed time and remaining time consistent', () => {
    let s = withFast({ timeCapMs: 10_000 });
    s = stepMatch(s, 1000);
    expect(s.elapsedMs).toBe(1000);
    expect(s.chooseLeftMs).toBe(1000);
    expect(timeLeftMs(s)).toBe(9000);
    s = stepMatch(s, 1000); // auto lock
    expect(s.phase).toBe('locked');
    expect(s.elapsedMs).toBe(2000);
    s = stepMatch(s, 200); // mid-lock beat
    expect(s.lockLeftMs).toBe(200);
    s = stepMatch(s, 200); // resolves round, enters reveal
    expect(s.phase).toBe('reveal');
    expect(s.elapsedMs).toBe(2400);
    expect(s.revealLeftMs).toBe(1000);
  });

  it('produces the same state for one big step as many small steps', () => {
    // Compare one big time step with many small steps on identical, input-free timelines.
    const cfg2 = fastConfig({ target: 5 });
    let a = createMatch(cfg2);
    let b = createMatch(cfg2);
    for (let i = 0; i < 313; i++) a = stepMatch(a, 16);
    b = stepMatch(b, 313 * 16);
    expect(a).toEqual(b);
  });

  it('is idempotent once ended', () => {
    let s = withFast({ target: 1 });
    s = forceRound(s, 'STRIKE', 'CHARGE');
    expect(s.phase).toBe('ended');
    const again = stepMatch(s, 10_000);
    expect(again).toBe(s);
  });

  it('handles zero or negative dt safely', () => {
    const s = withFast();
    expect(stepMatch(s, 0)).toEqual(s);
    expect(stepMatch(s, -50)).toEqual(s);
    expect(stepMatch(s, Number.NaN)).toEqual(s);
  });
});

describe('forced round helper sanity', () => {
  it('completes exactly one round regardless of earlier options', () => {
    let s = withFast({ target: 9 });
    for (const [a, b] of [
      ['STRIKE', 'CHARGE'],
      ['CHARGE', 'STRIKE'],
      ['GUARD', 'STRIKE'],
      ['STRIKE', 'STRIKE'],
    ] as [Action, Action][]) {
      const before = s.history.length;
      s = forceRound(s, a, b);
      expect(s.history.length).toBe(before + 1);
    }
  });
});
