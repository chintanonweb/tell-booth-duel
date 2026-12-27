import { TIMING_DEFAULTS } from './engine';
import type { BotId, MatchConfig } from './types';

export interface LadderStageDef {
  bot: BotId;
  /** Display name of the bot. */
  name: string;
  target: number;
  capMs: number;
  blurb: string;
}

export const LADDER_STAGES: readonly LadderStageDef[] = [
  {
    bot: 'ROOKIE',
    name: 'Rookie',
    target: 2,
    capMs: 20_000,
    blurb: 'Plays loose and repeats. Punish the habits.',
  },
  {
    bot: 'ANALYST',
    name: 'Analyst',
    target: 3,
    capMs: 25_000,
    blurb: 'Counters what you just did. Mix it up.',
  },
  {
    bot: 'HOUSE',
    name: 'The House',
    target: 4,
    capMs: 30_000,
    blurb: 'It is learning your tells. Give it nothing.',
  },
] as const;

export const LADDER_LENGTH = LADDER_STAGES.length;

export function stageDef(index: number): LadderStageDef {
  const def = LADDER_STAGES[index];
  if (!def) throw new Error(`No ladder stage at index ${index}`);
  return def;
}

/** Build the engine config for a ladder stage (index 0..2). Uses the same round choose windows as the duel. */
export function createLadderStageConfig(index: number, chooseMsByRound: readonly number[] = TIMING_DEFAULTS.chooseMsByRound): MatchConfig {
  const def = stageDef(index);
  return {
    mode: 'ladder',
    target: def.target,
    timeCapMs: def.capMs,
    chooseMsByRound,
    lockBeatMs: TIMING_DEFAULTS.lockBeatMs,
    revealMs: TIMING_DEFAULTS.revealMs,
    suddenMaxRounds: TIMING_DEFAULTS.suddenMaxRounds,
    stage: { index, bot: def.bot, label: def.name },
  };
}

export type StageOutcome = 'win' | 'loss' | 'draw';

export interface StageResult {
  stageIndex: number;
  bot: BotId;
  won: boolean;
  /** Win, loss, or a tied stage (e.g. three sudden-death clashes). Older records omit this. */
  outcome?: StageOutcome;
  scores: [number, number];
  durationMs: number;
}

/**
 * A ladder run ends at the first loss. `cleared` is the number of consecutive stages won.
 * The recorded time is the total time spent on the stages actually played.
 */
export function summarizeLadderRun(results: StageResult[]): {
  cleared: number;
  totalMs: number;
  wonRun: boolean;
  stageResults: StageResult[];
} {
  let cleared = 0;
  let totalMs = 0;
  for (const r of results) {
    totalMs += Math.max(0, r.durationMs);
    if (r.won) cleared += 1;
    else break;
  }
  return { cleared, totalMs, wonRun: cleared === LADDER_LENGTH, stageResults: results.slice() };
}


/** One rematch after a first loss to Rookie on stage 1. */
export const ROOKIE_RETRIES = 1;
/** One rematch after a drawn stage, per stage index. */
export const DRAW_RETRIES_PER_STAGE = 1;

export type LadderStepAction = 'retry' | 'next' | 'summary';
export type LadderRetryKind = 'rookie-loss' | 'draw' | null;

export interface LadderRetryState {
  /** True once the one Rookie-loss rematch has been used. */
  rookieLossUsed: boolean;
  /** Stage indexes that already used their one draw rematch. */
  drawUsed: readonly number[];
}

export const INITIAL_LADDER_RETRIES: LadderRetryState = { rookieLossUsed: false, drawUsed: [] };

export interface LadderStep {
  action: LadderStepAction;
  /** Why a retry was granted (null for next / summary). */
  retryKind: LadderRetryKind;
  retries: LadderRetryState;
  nextStageIndex: number;
}

/**
 * Decide what happens after a stage ends.
 * - A win advances; clearing The House ends the run cleared.
 * - A draw grants one rematch on that same stage, then the run ends on an honest draw.
 * - A first loss to Rookie on stage 1 grants one rematch, so nobody is out after two rounds;
 *   any other loss ends the run.
 */
export function nextLadderStep(
  stageIndex: number,
  outcome: StageOutcome,
  retries: LadderRetryState = INITIAL_LADDER_RETRIES,
): LadderStep {
  if (outcome === 'win') {
    if (stageIndex < LADDER_LENGTH - 1) {
      return { action: 'next', retryKind: null, retries, nextStageIndex: stageIndex + 1 };
    }
    return { action: 'summary', retryKind: null, retries, nextStageIndex: stageIndex };
  }
  if (outcome === 'draw') {
    if (!retries.drawUsed.includes(stageIndex)) {
      return {
        action: 'retry',
        retryKind: 'draw',
        retries: { ...retries, drawUsed: [...retries.drawUsed, stageIndex] },
        nextStageIndex: stageIndex,
      };
    }
    return { action: 'summary', retryKind: null, retries, nextStageIndex: stageIndex };
  }
  if (stageIndex === 0 && !retries.rookieLossUsed) {
    return {
      action: 'retry',
      retryKind: 'rookie-loss',
      retries: { ...retries, rookieLossUsed: true },
      nextStageIndex: 0,
    };
  }
  return { action: 'summary', retryKind: null, retries, nextStageIndex: stageIndex };
}
