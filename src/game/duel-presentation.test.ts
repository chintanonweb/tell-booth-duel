import { describe, expect, it } from 'vitest';
import {
  REVEAL_TIMINGS,
  TELL_SHATTER_MS,
  armedForPlaque,
  faceForPose,
  getArmedTokens,
  getDuelPoses,
  getRevealPlan,
  revealAnnouncement,
  verbParts,
  type ArmedTokenView,
  type FighterPose,
} from './duel-presentation';
import { createMatch, duelConfig, forceRound, selectAction, stepMatch, TIMING_DEFAULTS } from './engine';
import { VERB_LINES } from './rules';
import type { Action, MatchState, RoundOutcome } from './types';

const config = duelConfig(45);
const T = REVEAL_TIMINGS;

function fresh(): MatchState {
  return createMatch(config);
}

/** Drive a fresh (or next-round) match through choose -> locked -> reveal using the real engine. */
function revealOf(p1: Action, p2: Action, from: MatchState = fresh()): MatchState {
  let s = selectAction(from, 0, p1);
  s = selectAction(s, 1, p2);
  s = stepMatch(s, s.config.lockBeatMs);
  return s;
}

/** Clone a real reveal state and place it at a precise reveal elapsed time. */
function atElapsed(state: MatchState, elapsed: number): MatchState {
  const clone = structuredClone(state);
  clone.revealLeftMs = clone.config.revealMs - elapsed;
  return clone;
}

function planAt(state: MatchState, elapsed: number) {
  return getRevealPlan(atElapsed(state, elapsed));
}

function requireTellMs(outcome: RoundOutcome): number {
  const tellMs = REVEAL_TIMINGS[outcome].tellMs;
  if (tellMs === null) throw new Error(`${outcome} has no tellMs`);
  return tellMs;
}

/** Round 1: P1 STRIKE interrupts P2 CHARGE. Round 2: P1 repeats STRIKE and P2 CHARGE loses again -> TELL. */
function tellReveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('STRIKE', 'CHARGE', r1);
}

/** Round 1: P1 STRIKE interrupts P2 CHARGE (P1 arms STRIKE). Round 2: P1 repeats STRIKE into P2 GUARD -> READ for P2. */
function readP1Reveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('STRIKE', 'GUARD', r1);
}

/** Round 1: P2 GUARD blocks P1 STRIKE (P2 arms GUARD). Round 2: P2 repeats GUARD into P1 CHARGE -> READ for P1. */
function readP2Reveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'GUARD');
  return revealOf('CHARGE', 'GUARD', r1);
}

/** Round 1: P1 STRIKE interrupts P2 CHARGE (P1 arms STRIKE). Round 2: both GUARD -> CLASH clears the tell. */
function clashAfterArmed(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('GUARD', 'GUARD', r1);
}

/* -------------------------------------------------------------------------- */
/*                                 Animation                                  */
/* -------------------------------------------------------------------------- */

describe('faceForPose', () => {
  it('maps every pose to its documented face', () => {
    expect(faceForPose('idle')).toBe('calm');
    expect(faceForPose('locked')).toBe('focused');
    expect(faceForPose('strike')).toBe('fierce');
    expect(faceForPose('charge')).toBe('fierce');
    expect(faceForPose('guard')).toBe('fierce');
    expect(faceForPose('hit')).toBe('dizzy');
    expect(faceForPose('win')).toBe('happy');
    expect(faceForPose('lost')).toBe('x');
  });

  it('reserves X eyes for the lost pose only', () => {
    const poses: FighterPose[] = ['idle', 'locked', 'strike', 'charge', 'guard', 'hit', 'win', 'lost'];
    expect(poses.filter((pose) => faceForPose(pose) === 'x')).toEqual(['lost']);
    expect(faceForPose('hit')).not.toBe('x');
    expect(faceForPose('hit')).toBe('dizzy');
  });
});

describe('getDuelPoses', () => {
  it('keeps both fighters idle while choosing, regardless of a secret P1 pick', () => {
    const start = fresh();
    expect(start.phase).toBe('choose');
    expect(getDuelPoses(start)).toEqual(['idle', 'idle']);

    const picked = selectAction(start, 0, 'STRIKE');
    expect(picked.phase).toBe('choose');
    expect(getDuelPoses(picked)).toEqual(['idle', 'idle']);

    const p2Only = selectAction(start, 1, 'GUARD');
    expect(p2Only.phase).toBe('choose');
    expect(getDuelPoses(p2Only)).toEqual(['idle', 'idle']);
  });

  it('locks both fighters into the same pose whatever the hidden picks are', () => {
    const a = selectAction(selectAction(fresh(), 0, 'GUARD'), 1, 'STRIKE');
    const b = selectAction(selectAction(fresh(), 0, 'STRIKE'), 1, 'CHARGE');
    expect(a.phase).toBe('locked');
    expect(b.phase).toBe('locked');
    expect(getDuelPoses(a)).toEqual(['locked', 'locked']);
    expect(getDuelPoses(b)).toEqual(['locked', 'locked']);
    expect(getDuelPoses(a)).toEqual(getDuelPoses(b));
  });

  it('reflects the outcome once the reveal resolves', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    expect(win.phase).toBe('reveal');
    expect(getDuelPoses(atElapsed(win, 0))).toEqual(['strike', 'charge']);
    expect(getDuelPoses(atElapsed(win, T.WIN.impactMs - 1))).toEqual(['strike', 'charge']);
    expect(getDuelPoses(atElapsed(win, T.WIN.impactMs))).toEqual(['strike', 'hit']);
    expect(getDuelPoses(atElapsed(win, T.WIN.freezeEndMs))).toEqual(['strike', 'hit']);
    expect(getDuelPoses(atElapsed(win, requireTellMs('WIN') - 1))).toEqual(['strike', 'hit']);
    expect(getDuelPoses(atElapsed(win, requireTellMs('WIN')))).toEqual(['win', 'hit']);

    const clash = revealOf('GUARD', 'GUARD');
    expect(getDuelPoses(atElapsed(clash, 0))).toEqual(['guard', 'guard']);
    expect(getDuelPoses(atElapsed(clash, T.CLASH.impactMs))).toEqual(['hit', 'hit']);

    const read = readP1Reveal();
    expect(getDuelPoses(atElapsed(read, 0))).toEqual(['strike', 'guard']);
    expect(getDuelPoses(atElapsed(read, T.READ.freezeEndMs - 1))).toEqual(['hit', 'guard']);
    expect(getDuelPoses(atElapsed(read, requireTellMs('READ')))).toEqual(['hit', 'win']);

    const readP2 = readP2Reveal();
    expect(getDuelPoses(atElapsed(readP2, 0))).toEqual(['charge', 'guard']);
    expect(getDuelPoses(atElapsed(readP2, T.READ.freezeEndMs - 1))).toEqual(['charge', 'hit']);
    expect(getDuelPoses(atElapsed(readP2, requireTellMs('READ')))).toEqual(['win', 'hit']);
  });

  it('always agrees with the reveal plan while revealing', () => {
    for (const state of [revealOf('STRIKE', 'CHARGE'), tellReveal(), readP1Reveal(), readP2Reveal(), clashAfterArmed()]) {
      for (const elapsed of [0, 159, 160, 559, 560, 999, 1000, 1600]) {
        const s = atElapsed(state, elapsed);
        expect(getDuelPoses(s)).toEqual(getRevealPlan(s).pose);
      }
    }
  });

  it('returns to idle outside the reveal when the match has ended', () => {
    const ended: MatchState = { ...fresh(), phase: 'ended', winner: 1, lastOutcome: null };
    expect(getDuelPoses(ended)).toEqual(['idle', 'idle']);
  });
});

/* -------------------------------------------------------------------------- */
/*                              Timing envelope                               */
/* -------------------------------------------------------------------------- */

describe('reveal timing envelope', () => {
  it('fits every choreography inside the 1600ms reveal window', () => {
    expect(config.revealMs).toBe(TIMING_DEFAULTS.revealMs);
    expect(config.revealMs).toBe(1600);
    for (const outcome of ['READ', 'TELL', 'WIN', 'CLASH'] as const) {
      const timing = T[outcome];
      expect(timing.impactMs).toBeGreaterThan(0);
      expect(timing.freezeEndMs).toBeGreaterThan(timing.impactMs);
      expect(timing.releaseEndMs).toBeGreaterThanOrEqual(timing.freezeEndMs);
      expect(timing.releaseEndMs).toBeLessThanOrEqual(config.revealMs);
      if (timing.tellMs !== null) {
        expect(timing.tellMs).toBeGreaterThan(timing.freezeEndMs);
        expect(timing.tellMs).toBeLessThanOrEqual(config.revealMs);
      }
    }
    expect(T.CLASH.tellMs).toBeNull();
  });

  it('gives READ the longest freeze and the latest token landing', () => {
    const freeze = (outcome: RoundOutcome) => {
      const timing = T[outcome];
      return timing.freezeEndMs - timing.impactMs;
    };
    expect(freeze('READ')).toBeGreaterThan(freeze('TELL'));
    expect(freeze('TELL')).toBeGreaterThan(freeze('WIN'));

    expect(requireTellMs('READ')).toBeGreaterThan(requireTellMs('TELL'));
    expect(requireTellMs('TELL')).toBeGreaterThan(requireTellMs('WIN'));
    expect(TELL_SHATTER_MS).toBeGreaterThan(0);
    expect(TELL_SHATTER_MS).toBeLessThan(config.revealMs);
  });
});

/* -------------------------------------------------------------------------- */
/*                               Inactive plan                                */
/* -------------------------------------------------------------------------- */

describe('getRevealPlan outside the reveal', () => {
  it('returns an inactive idle plan during choose and locked', () => {
    const states = [fresh(), selectAction(selectAction(fresh(), 0, 'STRIKE'), 1, 'CHARGE')];
    for (const state of states) {
      const plan = getRevealPlan(state);
      expect(plan.active).toBe(false);
      expect(plan.banner).toBeNull();
      expect(plan.outcome).toBeNull();
      expect(plan.round).toBe(state.round);
      expect(plan.pose).toEqual(['idle', 'idle']);
      expect(plan.tokens).toEqual([]);
      expect(plan.headline).toBe('');
      expect(plan.verbLine).toBe('');
      expect(plan.points).toBe('');
      expect(plan.impact).toBe(false);
      expect(plan.frozen).toBe(false);
      expect(plan.settled).toBe(false);
      expect(plan.flash).toBe('none');
      expect(plan.shake).toBe(false);
      expect(plan.impactSpark).toBe(false);
    }
  });

  it('returns inactive when a reveal has no recorded outcome', () => {
    const reveal = revealOf('STRIKE', 'CHARGE');
    const orphan: MatchState = { ...reveal, lastOutcome: null };
    const plan = getRevealPlan(orphan);
    expect(plan.active).toBe(false);
    expect(plan.banner).toBeNull();
    expect(plan.tokens).toEqual([]);
    expect(plan.pose).toEqual(['idle', 'idle']);
  });
});

/* -------------------------------------------------------------------------- */
/*                                   CLASH                                    */
/* -------------------------------------------------------------------------- */

describe('CLASH reveal plan (both GUARD, nothing armed)', () => {
  it('describes a clash with no winner, no points and no armed token', () => {
    const clash = revealOf('GUARD', 'GUARD');
    expect(clash.phase).toBe('reveal');
    expect(clash.lastOutcome).toMatchObject({
      round: 1,
      p1: 'GUARD',
      p2: 'GUARD',
      outcome: 'CLASH',
      winner: 0,
      points: [0, 0],
      armedBefore: [null, null],
    });
    expect(clash.armed).toEqual([null, null]);
    expect(clash.scores).toEqual([0, 0]);

    const plan = planAt(clash, 0);
    expect(plan.active).toBe(true);
    expect(plan.outcome).toBe('CLASH');
    expect(plan.banner).toBe('clash');
    expect(plan.headline).toBe('CLASH!');
    expect(plan.verbLine).toBe('Same move · no points');
    expect(plan.relation).toBe('Same move');
    expect(plan.points).toBe('');
    expect(plan.decisive).toBe(false);
    expect(plan.winner).toBe(0);
    expect(plan.winnerAction).toBeNull();
    expect(plan.loserAction).toBeNull();
    expect(plan.tokens).toEqual([]);
  });

  it('acts out the shared move before impact and then both fighters are hit', () => {
    const clash = revealOf('GUARD', 'GUARD');

    const before = planAt(clash, T.CLASH.impactMs - 1);
    expect(before.pose).toEqual(['guard', 'guard']);
    expect(before.stance).toBe('windup');
    expect(before.impact).toBe(false);
    expect(before.frozen).toBe(false);
    expect(before.impactSpark).toBe(false);
    expect(before.clashSpark).toBe(false);
    expect(before.settled).toBe(false);

    const impact = planAt(clash, T.CLASH.impactMs);
    expect(impact.impact).toBe(true);
    expect(impact.pose).toEqual(['hit', 'hit']);
    expect(impact.stance).toBe('impact');
    expect(impact.frozen).toBe(true);
    expect(impact.impactSpark).toBe(false);
    expect(impact.clashSpark).toBe(true);
    expect(impact.flash).toBe('none');
    expect(impact.shake).toBe(false);
    expect(impact.released).toBe(false);
    expect(impact.settled).toBe(false);

    const released = planAt(clash, T.CLASH.freezeEndMs);
    expect(released.frozen).toBe(false);
    expect(released.released).toBe(true);
    expect(released.clashSpark).toBe(false);
    expect(released.pose).toEqual(['hit', 'hit']);

    const settled = planAt(clash, T.CLASH.releaseEndMs);
    expect(settled.settled).toBe(true);
    expect(settled.pose).toEqual(['hit', 'hit']);
    expect(settled.tokens).toEqual([]);
  });

  it('never produces any armed token', () => {
    const clash = revealOf('GUARD', 'GUARD');
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 50) {
      expect(planAt(clash, elapsed).tokens).toEqual([]);
    }
  });
});

describe('CLASH with an old armed token', () => {
  it('shatters the old icon at impact and clears it after the shatter window', () => {
    const clash = clashAfterArmed();
    expect(clash.lastOutcome).toMatchObject({
      round: 2,
      outcome: 'CLASH',
      winner: 0,
      points: [0, 0],
      armedBefore: ['STRIKE', null],
    });
    expect(clash.armed).toEqual([null, null]);
    expect(clash.scores).toEqual([1, 0]);

    expect(planAt(clash, 0).tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' }]);
    expect(planAt(clash, T.CLASH.impactMs - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' },
    ]);

    const atImpact = planAt(clash, T.CLASH.impactMs);
    expect(atImpact.pose).toEqual(['hit', 'hit']);
    expect(atImpact.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' }]);

    expect(planAt(clash, T.CLASH.impactMs + TELL_SHATTER_MS - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' },
    ]);
    expect(planAt(clash, T.CLASH.impactMs + TELL_SHATTER_MS).tokens).toEqual([]);
    expect(planAt(clash, T.CLASH.releaseEndMs).tokens).toEqual([]);
    expect(planAt(clash, config.revealMs).tokens).toEqual([]);
  });

  it('never creates a new token for a clash', () => {
    const clash = clashAfterArmed();
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 20) {
      const tokens = planAt(clash, elapsed).tokens;
      expect(tokens.some((token) => token.phase === 'new' || token.phase === 'landed')).toBe(false);
      const oldVisible = elapsed < T.CLASH.impactMs + TELL_SHATTER_MS;
      expect(tokens).toHaveLength(oldVisible ? 1 : 0);
      for (const token of tokens) {
        expect(token.player).toBe(0);
        expect(token.action).toBe('STRIKE');
        expect(token.phase).toBe(elapsed >= T.CLASH.impactMs ? 'shatter' : 'armed');
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/*                                    WIN                                     */
/* -------------------------------------------------------------------------- */

describe('WIN reveal plan (STRIKE vs CHARGE, no prior armed)', () => {
  it('describes a normal round win for NIMBUS', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    expect(win.lastOutcome).toMatchObject({
      round: 1,
      p1: 'STRIKE',
      p2: 'CHARGE',
      outcome: 'WIN',
      winner: 1,
      points: [1, 0],
      armedBefore: [null, null],
    });
    expect(win.scores).toEqual([1, 0]);
    expect(win.armed).toEqual(['STRIKE', null]);

    const plan = planAt(win, 0);
    expect(plan.active).toBe(true);
    expect(plan.round).toBe(1);
    expect(plan.outcome).toBe('WIN');
    expect(plan.winner).toBe(1);
    expect(plan.decisive).toBe(true);
    expect(plan.winnerAction).toBe('STRIKE');
    expect(plan.loserAction).toBe('CHARGE');
    expect(plan.banner).toBe('win');
    expect(plan.headline).toBe('NIMBUS +1');
    expect(plan.verbLine).toBe('STRIKE interrupts CHARGE');
    expect(plan.relation).toBe('STRIKE interrupts CHARGE');
    expect(plan.points).toBe('+1');
    expect(plan.tokens).toEqual([]);
  });

  it('winds up before impact', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    for (const elapsed of [0, T.WIN.impactMs - 1]) {
      const plan = planAt(win, elapsed);
      expect(plan.pose).toEqual(['strike', 'charge']);
      expect(plan.stance).toBe('windup');
      expect(plan.impact).toBe(false);
      expect(plan.frozen).toBe(false);
      expect(plan.released).toBe(false);
      expect(plan.settled).toBe(false);
      expect(plan.impactSpark).toBe(false);
      expect(plan.flash).toBe('none');
      expect(plan.shake).toBe(false);
      expect(plan.tokens).toEqual([]);
    }
  });

  it('freezes on impact with the winner striking a dizzy loser', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    const impact = T.WIN.impactMs;
    const freezeEnd = T.WIN.freezeEndMs;

    for (const elapsed of [impact, freezeEnd - 1]) {
      const plan = planAt(win, elapsed);
      expect(plan.impact).toBe(true);
      expect(plan.pose).toEqual(['strike', 'hit']);
      expect(plan.stance).toBe('impact');
      expect(plan.frozen).toBe(true);
      expect(plan.impactSpark).toBe(true);
      expect(plan.released).toBe(false);
      expect(plan.settled).toBe(false);
      expect(plan.flash).toBe('none');
      expect(plan.shake).toBe(false);
      expect(plan.tokens).toEqual([]);
    }

    const atFreezeEnd = planAt(win, freezeEnd);
    expect(atFreezeEnd.frozen).toBe(false);
    expect(atFreezeEnd.released).toBe(true);
    expect(atFreezeEnd.impactSpark).toBe(false);
    expect(atFreezeEnd.pose).toEqual(['strike', 'hit']);
    expect(atFreezeEnd.settled).toBe(false);
    expect(atFreezeEnd.tokens).toEqual([]);
  });

  it('lands the new TELL token on NIMBUS exactly at tellMs', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    const writeTell = requireTellMs('WIN');

    const before = planAt(win, writeTell - 1);
    expect(before.pose).toEqual(['strike', 'hit']);
    expect(before.settled).toBe(false);
    expect(before.released).toBe(true);
    expect(before.tokens).toEqual([]);

    const boundary = atElapsed(win, writeTell);
    expect(boundary.config.revealMs - boundary.revealLeftMs).toBe(writeTell);
    const at = getRevealPlan(boundary);
    expect(at.pose).toEqual(['win', 'hit']);
    expect(at.stance).toBe('impact');
    expect(at.settled).toBe(true);
    expect(at.released).toBe(true);
    expect(at.frozen).toBe(false);
    expect(at.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'new', key: 'r1-new' }]);

    const later = planAt(win, config.revealMs);
    expect(later.pose).toEqual(['win', 'hit']);
    expect(later.settled).toBe(true);
    expect(later.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'new', key: 'r1-new' }]);
  });

  it('never flashes or shakes on an ordinary WIN', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 20) {
      const plan = planAt(win, elapsed);
      expect(plan.flash).toBe('none');
      expect(plan.shake).toBe(false);
      expect(plan.settled).toBe(elapsed >= requireTellMs('WIN'));
      expect(plan.frozen).toBe(elapsed >= T.WIN.impactMs && elapsed < T.WIN.freezeEndMs);
    }
  });
});

/* -------------------------------------------------------------------------- */
/*                                   TELL                                     */
/* -------------------------------------------------------------------------- */

describe('TELL reveal plan (armed STRIKE repeated and won)', () => {
  it('describes a TELL for NIMBUS worth two points', () => {
    const tell = tellReveal();
    expect(tell.phase).toBe('reveal');
    expect(tell.lastOutcome).toMatchObject({
      round: 2,
      p1: 'STRIKE',
      p2: 'CHARGE',
      outcome: 'TELL',
      winner: 1,
      points: [2, 0],
      armedBefore: ['STRIKE', null],
    });
    expect(tell.scores).toEqual([3, 0]);
    expect(tell.armed).toEqual(['STRIKE', null]);

    const plan = planAt(tell, 0);
    expect(plan.active).toBe(true);
    expect(plan.round).toBe(2);
    expect(plan.outcome).toBe('TELL');
    expect(plan.winner).toBe(1);
    expect(plan.decisive).toBe(true);
    expect(plan.winnerAction).toBe('STRIKE');
    expect(plan.loserAction).toBe('CHARGE');
    expect(plan.banner).toBe('tell');
    expect(plan.headline).toBe('TELL!');
    expect(plan.verbLine).toBe('STRIKE interrupts CHARGE');
    expect(plan.relation).toBe('STRIKE interrupts CHARGE');
    expect(plan.points).toBe('+2');
    expect(plan.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-tell-armed' }]);
  });

  it('keeps the same armed icon on NIMBUS, switching armed to landed at impact', () => {
    const tell = tellReveal();
    const impact = T.TELL.impactMs;

    expect(planAt(tell, 0).tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-tell-armed' }]);
    expect(planAt(tell, impact - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-tell-armed' },
    ]);
    expect(planAt(tell, impact).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'landed', key: 'r2-tell-landed' },
    ]);
    expect(planAt(tell, T.TELL.freezeEndMs - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'landed', key: 'r2-tell-landed' },
    ]);
    expect(planAt(tell, requireTellMs('TELL')).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'landed', key: 'r2-tell-landed' },
    ]);
    expect(planAt(tell, config.revealMs).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'landed', key: 'r2-tell-landed' },
    ]);
  });

  it('never shatters the repeated icon and never adds a second token', () => {
    const tell = tellReveal();
    const impact = T.TELL.impactMs;
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 10) {
      const tokens = planAt(tell, elapsed).tokens;
      expect(tokens).toHaveLength(1);
      expect(tokens[0]).toMatchObject({ player: 0, action: 'STRIKE' });
      expect(tokens[0]?.phase).toBe(elapsed >= impact ? 'landed' : 'armed');
      expect(tokens.some((token) => token.phase === 'shatter' || token.phase === 'new')).toBe(false);
    }
  });

  it('freezes with the tell flash and a shake, then celebrates after tellMs', () => {
    const tell = tellReveal();
    const impact = T.TELL.impactMs;
    const freezeEnd = T.TELL.freezeEndMs;
    const writeTell = requireTellMs('TELL');

    const beforeImpact = planAt(tell, impact - 1);
    expect(beforeImpact.pose).toEqual(['strike', 'charge']);
    expect(beforeImpact.stance).toBe('windup');
    expect(beforeImpact.impact).toBe(false);
    expect(beforeImpact.frozen).toBe(false);
    expect(beforeImpact.flash).toBe('none');
    expect(beforeImpact.shake).toBe(false);

    for (const elapsed of [impact, freezeEnd - 1]) {
      const plan = planAt(tell, elapsed);
      expect(plan.pose).toEqual(['strike', 'hit']);
      expect(plan.stance).toBe('impact');
      expect(plan.frozen).toBe(true);
      expect(plan.flash).toBe('tell');
      expect(plan.shake).toBe(true);
      expect(plan.impactSpark).toBe(true);
      expect(plan.settled).toBe(false);
      expect(plan.released).toBe(false);
    }

    const atFreezeEnd = planAt(tell, freezeEnd);
    expect(atFreezeEnd.frozen).toBe(false);
    expect(atFreezeEnd.released).toBe(true);
    expect(atFreezeEnd.flash).toBe('none');
    expect(atFreezeEnd.shake).toBe(false);
    expect(atFreezeEnd.impactSpark).toBe(false);
    expect(atFreezeEnd.pose).toEqual(['strike', 'hit']);

    const justBeforeTell = planAt(tell, writeTell - 1);
    expect(justBeforeTell.pose).toEqual(['strike', 'hit']);
    expect(justBeforeTell.settled).toBe(false);
    expect(justBeforeTell.released).toBe(true);

    expect(atElapsed(tell, writeTell).config.revealMs - atElapsed(tell, writeTell).revealLeftMs).toBe(writeTell);
    const atTell = planAt(tell, writeTell);
    expect(atTell.pose).toEqual(['win', 'hit']);
    expect(atTell.settled).toBe(true);
    expect(atTell.frozen).toBe(false);
    expect(atTell.flash).toBe('none');
    expect(atTell.shake).toBe(false);
    expect(planAt(tell, config.revealMs).pose).toEqual(['win', 'hit']);
  });

  it('flashes and shakes only while frozen', () => {
    const tell = tellReveal();
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 10) {
      const plan = planAt(tell, elapsed);
      const expectFrozen = elapsed >= T.TELL.impactMs && elapsed < T.TELL.freezeEndMs;
      expect(plan.frozen).toBe(expectFrozen);
      expect(plan.flash).toBe(expectFrozen ? 'tell' : 'none');
      expect(plan.shake).toBe(expectFrozen);
      expect(plan.impactSpark).toBe(expectFrozen);
    }
  });
});

/* -------------------------------------------------------------------------- */
/*                                   READ                                     */
/* -------------------------------------------------------------------------- */

describe('READ reveal plan (P1 armed STRIKE then repeated into P2 GUARD)', () => {
  it('describes a READ for EMBER worth two points', () => {
    const read = readP1Reveal();
    expect(read.phase).toBe('reveal');
    expect(read.lastOutcome).toMatchObject({
      round: 2,
      p1: 'STRIKE',
      p2: 'GUARD',
      outcome: 'READ',
      winner: 2,
      points: [0, 2],
      armedBefore: ['STRIKE', null],
    });
    expect(read.scores).toEqual([1, 2]);
    expect(read.armed).toEqual([null, 'GUARD']);

    const plan = planAt(read, 0);
    expect(plan.active).toBe(true);
    expect(plan.round).toBe(2);
    expect(plan.outcome).toBe('READ');
    expect(plan.winner).toBe(2);
    expect(plan.decisive).toBe(true);
    expect(plan.winnerAction).toBe('GUARD');
    expect(plan.loserAction).toBe('STRIKE');
    expect(plan.banner).toBe('read');
    expect(plan.headline).toBe('READ!');
    expect(plan.verbLine).toBe('GUARD blocks STRIKE');
    expect(plan.relation).toBe('GUARD blocks STRIKE');
    expect(plan.points).toBe('+2');
    expect(plan.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' }]);
  });

  it('winds up with the repeated armed move before impact', () => {
    const read = readP1Reveal();
    const before = planAt(read, 0);
    expect(before.pose).toEqual(['strike', 'guard']);
    expect(before.stance).toBe('windup');
    expect(before.impact).toBe(false);
    expect(before.frozen).toBe(false);
    expect(before.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' }]);

    expect(planAt(read, T.READ.impactMs - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' },
    ]);
  });

  it('shatters the loser arming token at impact before the winner token lands', () => {
    const read = readP1Reveal();
    const impact = T.READ.impactMs;
    const writeTell = requireTellMs('READ');

    const atImpact = planAt(read, impact);
    expect(atImpact.pose).toEqual(['hit', 'guard']);
    expect(atImpact.stance).toBe('impact');
    expect(atImpact.impactSpark).toBe(true);
    expect(atImpact.tokens).toEqual([{ player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' }]);
    // The token being shattered is the loser's armed action on the loser's seat.
    expect(atImpact.tokens[0]?.action).toBe(atImpact.loserAction);
    expect(atImpact.tokens.some((token) => token.phase === 'new')).toBe(false);

    // Still inside the shatter window: old icon visible, no new icon yet.
    expect(planAt(read, impact + TELL_SHATTER_MS - 1).tokens).toEqual([
      { player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' },
    ]);
    // Shatter finished, but the winner's token has not landed yet.
    expect(planAt(read, impact + TELL_SHATTER_MS).tokens).toEqual([]);
    expect(planAt(read, writeTell - 1).tokens).toEqual([]);
    expect(planAt(read, writeTell - 1).settled).toBe(false);
    expect(planAt(read, writeTell - 1).tokens.some((token) => token.phase === 'new')).toBe(false);
  });

  it('lands the new GUARD token on EMBER exactly at tellMs and removes the old one', () => {
    const read = readP1Reveal();
    const writeTell = requireTellMs('READ');

    const boundary = atElapsed(read, writeTell);
    expect(boundary.config.revealMs - boundary.revealLeftMs).toBe(writeTell);
    const at = getRevealPlan(boundary);
    expect(at.pose).toEqual(['hit', 'win']);
    expect(at.settled).toBe(true);
    expect(at.tokens).toEqual([{ player: 1, action: 'GUARD', phase: 'new', key: 'r2-new' }]);
    expect(at.tokens.some((token) => token.player === 0 || token.phase === 'shatter')).toBe(false);

    for (const elapsed of [writeTell, writeTell + 300, config.revealMs]) {
      const later = planAt(read, elapsed);
      expect(later.pose).toEqual(['hit', 'win']);
      expect(later.settled).toBe(true);
      expect(later.tokens).toEqual([{ player: 1, action: 'GUARD', phase: 'new', key: 'r2-new' }]);
    }
  });

  it('freezes with the READ flash and never lands a token early', () => {
    const read = readP1Reveal();
    const writeTell = requireTellMs('READ');
    let sawNew = false;
    for (let elapsed = 0; elapsed <= config.revealMs; elapsed += 10) {
      const plan = planAt(read, elapsed);
      const expectFrozen = elapsed >= T.READ.impactMs && elapsed < T.READ.freezeEndMs;
      expect(plan.frozen).toBe(expectFrozen);
      expect(plan.flash).toBe(expectFrozen ? 'read' : 'none');
      expect(plan.shake).toBe(expectFrozen);
      expect(plan.impactSpark).toBe(expectFrozen);
      expect(plan.settled).toBe(elapsed >= writeTell);
      if (plan.tokens.some((token) => token.phase === 'new')) {
        expect(elapsed).toBeGreaterThanOrEqual(writeTell);
        sawNew = true;
      } else {
        expect(elapsed).toBeLessThan(writeTell);
      }
    }
    expect(sawNew).toBe(true);
  });

  it('holds hit+guard while frozen and through the aftermath, then EMBER celebrates', () => {
    const read = readP1Reveal();
    const writeTell = requireTellMs('READ');
    for (const elapsed of [T.READ.impactMs, T.READ.freezeEndMs - 1]) {
      expect(planAt(read, elapsed).pose).toEqual(['hit', 'guard']);
    }
    expect(planAt(read, T.READ.freezeEndMs).pose).toEqual(['hit', 'guard']);
    expect(planAt(read, writeTell - 1).pose).toEqual(['hit', 'guard']);
    expect(planAt(read, writeTell).pose).toEqual(['hit', 'win']);
  });
});

describe('READ with the armed player on P2', () => {
  it('describes the mirrored READ and lands the new CHARGE token on NIMBUS', () => {
    const r1 = forceRound(fresh(), 'STRIKE', 'GUARD');
    expect(r1.phase).toBe('choose');
    expect(r1.history[0]).toMatchObject({ outcome: 'WIN', winner: 2, points: [0, 1] });
    expect(r1.scores).toEqual([0, 1]);
    expect(r1.armed).toEqual([null, 'GUARD']);

    const read = readP2Reveal();
    expect(read.lastOutcome).toMatchObject({
      round: 2,
      p1: 'CHARGE',
      p2: 'GUARD',
      outcome: 'READ',
      winner: 1,
      points: [2, 0],
      armedBefore: [null, 'GUARD'],
    });
    expect(read.scores).toEqual([2, 1]);
    expect(read.armed).toEqual(['CHARGE', null]);

    const plan = planAt(read, 0);
    expect(plan.outcome).toBe('READ');
    expect(plan.winner).toBe(1);
    expect(plan.winnerAction).toBe('CHARGE');
    expect(plan.loserAction).toBe('GUARD');
    expect(plan.headline).toBe('READ!');
    expect(plan.points).toBe('+2');
    expect(plan.verbLine).toBe('CHARGE breaks GUARD');
    expect(plan.pose).toEqual(['charge', 'guard']);
    expect(plan.tokens).toEqual([{ player: 1, action: 'GUARD', phase: 'armed', key: 'r2-old' }]);

    const atImpact = planAt(read, T.READ.impactMs);
    // P1 (winner, seat 0) lands CHARGE while P2 (loser, seat 1) is hit.
    expect(atImpact.pose).toEqual(['charge', 'hit']);
    expect(atImpact.tokens).toEqual([{ player: 1, action: 'GUARD', phase: 'shatter', key: 'r2-old' }]);
    expect(atImpact.tokens[0]?.action).toBe(atImpact.loserAction);
    expect(atImpact.tokens[0]?.player).toBe(1);

    const writeTell = requireTellMs('READ');
    expect(planAt(read, writeTell - 1).tokens).toEqual([]);
    const landed = planAt(read, writeTell);
    expect(landed.pose).toEqual(['win', 'hit']);
    expect(landed.settled).toBe(true);
    expect(landed.tokens).toEqual([{ player: 0, action: 'CHARGE', phase: 'new', key: 'r2-new' }]);
    expect(landed.tokens[0]?.action).toBe(landed.winnerAction);
    expect(landed.tokens[0]?.player).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/*                                Armed tokens                                */
/* -------------------------------------------------------------------------- */

describe('getArmedTokens', () => {
  it('returns no tokens when nothing is armed', () => {
    expect(getArmedTokens(fresh())).toEqual([]);
    const locked = selectAction(selectAction(fresh(), 0, 'GUARD'), 1, 'STRIKE');
    expect(locked.phase).toBe('locked');
    expect(getArmedTokens(locked)).toEqual([]);
  });

  it('carries the standing armed token through choose and locked', () => {
    const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
    expect(r1.phase).toBe('choose');
    expect(r1.round).toBe(2);
    expect(r1.armed).toEqual(['STRIKE', null]);
    expect(getArmedTokens(r1)).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'hold-0-STRIKE' }]);

    const locked = selectAction(selectAction(r1, 0, 'GUARD'), 1, 'STRIKE');
    expect(locked.phase).toBe('locked');
    expect(getArmedTokens(locked)).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'hold-0-STRIKE' }]);
  });

  it('tracks a P2 standing token too', () => {
    const r1 = forceRound(fresh(), 'STRIKE', 'GUARD');
    expect(r1.armed).toEqual([null, 'GUARD']);
    expect(getArmedTokens(r1)).toEqual([{ player: 1, action: 'GUARD', phase: 'armed', key: 'hold-1-GUARD' }]);
  });

  it('follows the reveal choreography during reveal', () => {
    // WIN: empty before the new token lands, then the new token.
    const win = revealOf('STRIKE', 'CHARGE');
    expect(getArmedTokens(atElapsed(win, 0))).toEqual([]);
    expect(getArmedTokens(atElapsed(win, requireTellMs('WIN') - 1))).toEqual([]);
    expect(getArmedTokens(atElapsed(win, requireTellMs('WIN')))).toEqual([
      { player: 0, action: 'STRIKE', phase: 'new', key: 'r1-new' },
    ]);

    // TELL: the armed icon stays and lands with the repeated move.
    const tell = tellReveal();
    expect(getArmedTokens(atElapsed(tell, 0))).toEqual([
      { player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-tell-armed' },
    ]);
    expect(getArmedTokens(atElapsed(tell, T.TELL.impactMs))).toEqual([
      { player: 0, action: 'STRIKE', phase: 'landed', key: 'r2-tell-landed' },
    ]);

    // READ: old icon shatters, then the winner's new token appears at tellMs.
    const read = readP1Reveal();
    expect(getArmedTokens(atElapsed(read, 0))).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' }]);
    expect(getArmedTokens(atElapsed(read, T.READ.impactMs))).toEqual([
      { player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' },
    ]);
    expect(getArmedTokens(atElapsed(read, requireTellMs('READ') - 1))).toEqual([]);
    expect(getArmedTokens(atElapsed(read, requireTellMs('READ')))).toEqual([
      { player: 1, action: 'GUARD', phase: 'new', key: 'r2-new' },
    ]);

    // CLASH after an armed round: the old icon shatters and clears.
    const clash = clashAfterArmed();
    expect(getArmedTokens(atElapsed(clash, 0))).toEqual([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'r2-old' }]);
    expect(getArmedTokens(atElapsed(clash, T.CLASH.impactMs))).toEqual([
      { player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' },
    ]);
    expect(getArmedTokens(atElapsed(clash, T.CLASH.impactMs + TELL_SHATTER_MS))).toEqual([]);
  });

  it('equals the reveal plan tokens while revealing', () => {
    const read = readP1Reveal();
    for (const elapsed of [0, 159, 160, 619, 620, 999, 1000, 1600]) {
      const state = atElapsed(read, elapsed);
      expect(getArmedTokens(state)).toEqual(getRevealPlan(state).tokens);
    }
  });
});

describe('armedForPlaque', () => {
  it('returns null when the player has no token', () => {
    expect(armedForPlaque([], 0)).toBeNull();
    expect(armedForPlaque([], 1)).toBeNull();
    expect(armedForPlaque([{ player: 0, action: 'STRIKE', phase: 'armed', key: 'a' }], 1)).toBeNull();
  });

  it('returns the action for persistent and new tokens on both seats', () => {
    const tokens: ArmedTokenView[] = [
      { player: 0, action: 'STRIKE', phase: 'armed', key: 'a' },
      { player: 1, action: 'GUARD', phase: 'new', key: 'b' },
    ];
    expect(armedForPlaque(tokens, 0)).toBe('STRIKE');
    expect(armedForPlaque(tokens, 1)).toBe('GUARD');
    expect(armedForPlaque([{ player: 1, action: 'GUARD', phase: 'landed', key: 'c' }], 1)).toBe('GUARD');
  });

  it('ignores a token that is shattering away', () => {
    expect(armedForPlaque([{ player: 0, action: 'STRIKE', phase: 'shatter', key: 'old' }], 0)).toBeNull();
    expect(armedForPlaque([{ player: 1, action: 'GUARD', phase: 'shatter', key: 'old' }], 1)).toBeNull();
    const mixed: ArmedTokenView[] = [
      { player: 0, action: 'STRIKE', phase: 'shatter', key: 'old' },
      { player: 1, action: 'GUARD', phase: 'new', key: 'new' },
    ];
    expect(armedForPlaque(mixed, 0)).toBeNull();
    expect(armedForPlaque(mixed, 1)).toBe('GUARD');
  });

  it('reflects the real reveal tokens for READ and TELL', () => {
    const read = readP1Reveal();
    expect(armedForPlaque(getRevealPlan(atElapsed(read, 0)).tokens, 0)).toBe('STRIKE');
    expect(armedForPlaque(getRevealPlan(atElapsed(read, T.READ.impactMs)).tokens, 0)).toBeNull();
    expect(armedForPlaque(getRevealPlan(atElapsed(read, requireTellMs('READ') - 1)).tokens, 1)).toBeNull();
    const landed = getRevealPlan(atElapsed(read, requireTellMs('READ'))).tokens;
    expect(armedForPlaque(landed, 0)).toBeNull();
    expect(armedForPlaque(landed, 1)).toBe('GUARD');

    const tell = tellReveal();
    expect(armedForPlaque(getRevealPlan(atElapsed(tell, 0)).tokens, 0)).toBe('STRIKE');
    expect(armedForPlaque(getRevealPlan(atElapsed(tell, T.TELL.impactMs)).tokens, 0)).toBe('STRIKE');

    const clash = clashAfterArmed();
    expect(armedForPlaque(getRevealPlan(atElapsed(clash, 0)).tokens, 0)).toBe('STRIKE');
    expect(armedForPlaque(getRevealPlan(atElapsed(clash, T.CLASH.impactMs)).tokens, 0)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*                         Verb parts and announcements                       */
/* -------------------------------------------------------------------------- */

describe('verbParts', () => {
  it('lists the three verb lines in cycle order', () => {
    expect(verbParts()).toEqual([
      { first: 'STRIKE', verb: 'interrupts', second: 'CHARGE' },
      { first: 'CHARGE', verb: 'breaks', second: 'GUARD' },
      { first: 'GUARD', verb: 'blocks', second: 'STRIKE' },
    ]);
  });

  it('spells out the same three lines as VERB_LINES', () => {
    expect(verbParts().map(({ first, verb, second }) => `${first} ${verb} ${second}`)).toEqual([...VERB_LINES]);
  });
});

describe('revealAnnouncement', () => {
  const names = ['NIMBUS', 'EMBER'] as const;

  it('is empty while no reveal plan is active', () => {
    const choose = fresh();
    expect(revealAnnouncement(getRevealPlan(choose), choose, names)).toBe('');
  });

  it('announces READ with the winner, the caught loser, the verb and the score', () => {
    const read = readP1Reveal();
    expect(read.scores).toEqual([1, 2]);
    const plan = getRevealPlan(atElapsed(read, requireTellMs('READ')));
    const text = revealAnnouncement(plan, read, names);
    expect(text).toBe(
      "Read! EMBER caught NIMBUS's repeat for two. GUARD blocks STRIKE. Score: NIMBUS 1, EMBER 2.",
    );
    expect(text).toMatch(/read!/i);
    expect(text).toContain('Score: NIMBUS 1, EMBER 2.');
  });

  it('announces TELL with the armed winner, the verb and the score', () => {
    const tell = tellReveal();
    expect(tell.scores).toEqual([3, 0]);
    const plan = getRevealPlan(atElapsed(tell, requireTellMs('TELL')));
    const text = revealAnnouncement(plan, tell, names);
    expect(text).toBe('Tell! NIMBUS repeated the armed move and scored two. STRIKE interrupts CHARGE. Score: NIMBUS 3, EMBER 0.');
    expect(text).toMatch(/tell!/i);
    expect(text).toContain('Score: NIMBUS 3, EMBER 0.');
  });

  it('announces a normal WIN with the winner, the verb and the score', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    expect(win.scores).toEqual([1, 0]);
    const plan = getRevealPlan(atElapsed(win, requireTellMs('WIN')));
    const text = revealAnnouncement(plan, win, names);
    expect(text).toBe('NIMBUS takes the round. STRIKE interrupts CHARGE. Score: NIMBUS 1, EMBER 0.');

    const p2Win = revealOf('STRIKE', 'GUARD');
    expect(p2Win.scores).toEqual([0, 1]);
    const p2Text = revealAnnouncement(getRevealPlan(atElapsed(p2Win, requireTellMs('WIN'))), p2Win, ['ALPHA', 'BETA']);
    expect(p2Text).toBe('BETA takes the round. GUARD blocks STRIKE. Score: ALPHA 0, BETA 1.');
  });

  it('announces CLASH with the score and no point change', () => {
    const clash = clashAfterArmed();
    expect(clash.scores).toEqual([1, 0]);
    const plan = getRevealPlan(atElapsed(clash, T.CLASH.releaseEndMs));
    const text = revealAnnouncement(plan, clash, names);
    expect(text).toBe('Clash. Same move, no points. Score: NIMBUS 1, EMBER 0.');
    expect(text).toMatch(/clash/i);
  });
});
