import { winsAgainst } from './rules';
import type {
  Action,
  MatchConfig,
  MatchState,
  PlayerIndex,
  RoundOutcome,
  RoundRecord,
  Winner,
} from './types';

/** Choose windows by round: 8 s for round 1, 3.5 s for round 2, then 2.5 s for every later round. */
export const TIMING_DEFAULTS = {
  chooseMsByRound: [8000, 3500, 2500] as readonly number[],
  lockBeatMs: 450,
  revealMs: 1600,
  suddenMaxRounds: 3,
} as const;

/**
 * The choose window for a 1-based round. Round 1 uses the first entry, round 2 the second, and
 * round 3 onward (including sudden-death rounds) the last entry. A single-entry list repeats.
 */
export function chooseWindowMs(config: Pick<MatchConfig, 'chooseMsByRound'>, round: number): number {
  const list = config.chooseMsByRound;
  if (!list || list.length === 0) return 0;
  const index = Math.min(Math.max(1, Math.floor(round)), list.length) - 1;
  const value = list[index] ?? list[list.length - 1] ?? 0;
  return Math.max(0, Number.isFinite(value) ? value : 0);
}

export const DUEL_TARGET = 5;

/** Standard two-player duel configuration. `seconds` is clamped to 15..120. */
export function duelConfig(seconds: number = 45): MatchConfig {
  const safeSeconds = Math.min(120, Math.max(15, Math.round(seconds)));
  return {
    mode: 'duel',
    target: DUEL_TARGET,
    timeCapMs: safeSeconds * 1000,
    ...TIMING_DEFAULTS,
  };
}

/** True while the match clock is deliberately paused (the untimed round-1 choose window). */
export function isClockPaused(state: Pick<MatchState, 'phase' | 'round'>): boolean {
  return state.phase === 'choose' && state.round === 1;
}

export function createMatch(config: MatchConfig): MatchState {
  const rawSchedule = config.chooseMsByRound && config.chooseMsByRound.length > 0 ? config.chooseMsByRound : [0];
  const chooseMsByRound = rawSchedule.map((value) => Math.max(0, Number.isFinite(value) ? value : 0));
  const normalized: MatchConfig = {
    ...config,
    chooseMsByRound,
    lockBeatMs: Math.max(0, config.lockBeatMs),
    revealMs: Math.max(0, config.revealMs),
    suddenMaxRounds: Math.max(1, config.suddenMaxRounds),
    target: Math.max(1, config.target),
  };
  return {
    config: normalized,
    phase: 'choose',
    round: 1,
    elapsedMs: 0,
    chooseLeftMs: chooseWindowMs(normalized, 1),
    lockLeftMs: 0,
    revealLeftMs: 0,
    choices: [null, null],
    locked: [false, false],
    scores: [0, 0],
    armed: [null, null],
    last: [null, null],
    auto: [false, false],
    history: [],
    lastOutcome: null,
    sudden: false,
    suddenRounds: 0,
    winner: 0,
  };
}

function cloneState(s: MatchState): MatchState {
  return {
    ...s,
    choices: [s.choices[0], s.choices[1]],
    locked: [s.locked[0], s.locked[1]],
    scores: [s.scores[0], s.scores[1]],
    armed: [s.armed[0], s.armed[1]],
    last: [s.last[0], s.last[1]],
    auto: [s.auto[0], s.auto[1]],
    history: s.history.slice(),
  };
}

function enterLocked(s: MatchState): void {
  s.phase = 'locked';
  s.locked = [true, true];
  s.lockLeftMs = s.config.lockBeatMs;
}

function autoFill(s: MatchState): void {
  for (const i of [0, 1] as const) {
    if (s.choices[i] === null) {
      s.choices[i] = s.last[i] ?? 'GUARD';
      s.auto[i] = true;
    }
  }
}

/**
 * Score one resolved round from s.choices. Mutates s.
 * Exported for tests and for the reveal UI to reason about outcomes.
 */
export function scoreRound(
  p1: Action,
  p2: Action,
  armed: [Action | null, Action | null],
): { outcome: RoundOutcome; winner: 0 | 1 | 2; points: [number, number]; nextArmed: [Action | null, Action | null] } {
  if (p1 === p2) {
    return { outcome: 'CLASH', winner: 0, points: [0, 0], nextArmed: [null, null] };
  }
  const winner: 1 | 2 = winsAgainst(p1, p2) ? 1 : 2;
  // Only the previous round's winner can be armed. At most one side is non-null.
  const armedPlayer: 1 | 2 | 0 = armed[0] !== null ? 1 : armed[1] !== null ? 2 : 0;
  const armedPlayerRepeated =
    armedPlayer !== 0 &&
    (armedPlayer === 1 ? p1 === armed[0] : p2 === armed[1]);

  let outcome: RoundOutcome = 'WIN';
  let points = 1;
  if (armedPlayerRepeated) {
    points = 2;
    outcome = winner === armedPlayer ? 'TELL' : 'READ';
  }
  const awarded: [number, number] = winner === 1 ? [points, 0] : [0, points];
  const nextArmed: [Action | null, Action | null] = winner === 1 ? [p1, null] : [null, p2];
  return { outcome, winner, points: awarded, nextArmed };
}

function resolveRound(s: MatchState): void {
  const p1 = s.choices[0] ?? 'GUARD';
  const p2 = s.choices[1] ?? 'GUARD';
  const armedBefore: [Action | null, Action | null] = [s.armed[0], s.armed[1]];
  const scored = scoreRound(p1, p2, armedBefore);

  const record: RoundRecord = {
    round: s.round,
    p1,
    p2,
    outcome: scored.outcome,
    winner: scored.winner,
    points: scored.points,
    armedBefore,
    auto: [s.auto[0], s.auto[1]],
    sudden: s.sudden,
  };

  s.scores = [s.scores[0] + scored.points[0], s.scores[1] + scored.points[1]];
  s.armed = [scored.nextArmed[0], scored.nextArmed[1]];
  s.last = [p1, p2];
  s.history.push(record);
  s.lastOutcome = record;
  s.phase = 'reveal';
  s.revealLeftMs = s.config.revealMs;
}

function startNextRound(s: MatchState, sudden: boolean): void {
  s.round += 1;
  s.phase = 'choose';
  s.chooseLeftMs = chooseWindowMs(s.config, s.round);
  s.lockLeftMs = 0;
  s.revealLeftMs = 0;
  s.choices = [null, null];
  s.locked = [false, false];
  s.auto = [false, false];
  s.sudden = sudden;
}

function endMatch(s: MatchState, winner: Winner): void {
  s.phase = 'ended';
  s.winner = winner;
  s.chooseLeftMs = 0;
  s.lockLeftMs = 0;
  s.revealLeftMs = 0;
  s.locked = [true, true];
}

/** Called when the reveal phase has fully played. Mutates s. */
function completeReveal(s: MatchState): void {
  const rec = s.lastOutcome;
  if (!rec) {
    endMatch(s, 3);
    return;
  }

  // Target reached ends the match immediately, including during sudden death.
  if (rec.winner === 1 && s.scores[0] >= s.config.target) {
    endMatch(s, 1);
    return;
  }
  if (rec.winner === 2 && s.scores[1] >= s.config.target) {
    endMatch(s, 2);
    return;
  }

  if (s.sudden) {
    s.suddenRounds += 1;
    if (rec.winner === 1 || rec.winner === 2) {
      endMatch(s, rec.winner);
      return;
    }
    if (s.suddenRounds >= s.config.suddenMaxRounds) {
      endMatch(s, 3);
      return;
    }
    startNextRound(s, true);
    return;
  }

  if (s.elapsedMs >= s.config.timeCapMs) {
    if (s.scores[0] > s.scores[1]) {
      endMatch(s, 1);
      return;
    }
    if (s.scores[1] > s.scores[0]) {
      endMatch(s, 2);
      return;
    }
    // Tied at the cap (or the cap was reached before the first round completed): sudden death.
    s.sudden = true;
    s.suddenRounds = 0;
    startNextRound(s, true);
    return;
  }

  startNextRound(s, false);
}

/** Secretly select an action during the choose phase. Changing your mind is allowed until the lock. */
export function selectAction(prev: MatchState, player: PlayerIndex, action: Action): MatchState {
  if (prev.phase !== 'choose') return prev;
  if (prev.choices[player] === action) return prev;
  const s = cloneState(prev);
  s.choices[player] = action;
  if (s.choices[0] !== null && s.choices[1] !== null) {
    enterLocked(s);
  }
  return s;
}

/**
 * Advance the deterministic state machine by dtMs. Time flows continuously through choose,
 * the lock beat and the reveal; the round in progress is always completed at the time cap.
 */
export function stepMatch(prev: MatchState, dtMs: number): MatchState {
  if (prev.phase === 'ended') return prev;
  const s = cloneState(prev);
  let remaining = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
  let iterations = 0;

  while (s.phase !== 'ended' && iterations < 2000) {
    iterations += 1;

    if (s.phase === 'choose') {
      if (s.choices[0] !== null && s.choices[1] !== null) {
        enterLocked(s);
        continue;
      }
      if (s.chooseLeftMs <= 0) {
        autoFill(s);
        enterLocked(s);
        continue;
      }
      if (remaining <= 0) break;
      const use = Math.min(remaining, s.chooseLeftMs);
      s.chooseLeftMs -= use;
      // Round 1 is the learning round: its choose time never counts against the match clock.
      if (s.round !== 1) s.elapsedMs += use;
      remaining -= use;
      if (s.chooseLeftMs <= 0) {
        autoFill(s);
        enterLocked(s);
      }
      continue;
    }

    if (s.phase === 'locked') {
      if (s.lockLeftMs <= 0) {
        resolveRound(s);
        continue;
      }
      if (remaining <= 0) break;
      const use = Math.min(remaining, s.lockLeftMs);
      s.lockLeftMs -= use;
      s.elapsedMs += use;
      remaining -= use;
      if (s.lockLeftMs <= 0) resolveRound(s);
      continue;
    }

    if (s.phase === 'reveal') {
      if (s.revealLeftMs <= 0) {
        completeReveal(s);
        continue;
      }
      if (remaining <= 0) break;
      const use = Math.min(remaining, s.revealLeftMs);
      s.revealLeftMs -= use;
      s.elapsedMs += use;
      remaining -= use;
      if (s.revealLeftMs <= 0) completeReveal(s);
    }
  }

  return s;
}

/** Milliseconds until the overall time cap (0 once reached, including during sudden death). */
export function timeLeftMs(s: MatchState): number {
  if (s.sudden) return 0;
  return Math.max(0, s.config.timeCapMs - s.elapsedMs);
}

/** Round win points already banked by a player (for stats/UI). */
export function roundWins(s: MatchState, player: 1 | 2): number {
  return s.history.filter((r) => r.winner === player).length;
}

/** Convenience helper for tests: apply one complete round with the given choices, zero time. */
export function forceRound(state: MatchState, p1: Action, p2: Action): MatchState {
  let s = selectAction(state, 0, p1);
  s = selectAction(s, 1, p2);
  return stepMatch(s, s.config.lockBeatMs + s.config.revealMs + 1);
}
