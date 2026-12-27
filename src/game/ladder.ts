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

/** Build the engine config for a ladder stage (index 0..2). */
export function createLadderStageConfig(index: number, chooseMs?: number): MatchConfig {
  const def = stageDef(index);
  return {
    mode: 'ladder',
    target: def.target,
    timeCapMs: def.capMs,
    chooseMs: chooseMs ?? TIMING_DEFAULTS.chooseMs,
    lockBeatMs: TIMING_DEFAULTS.lockBeatMs,
    revealMs: TIMING_DEFAULTS.revealMs,
    suddenMaxRounds: TIMING_DEFAULTS.suddenMaxRounds,
    stage: { index, bot: def.bot, label: def.name },
  };
}

export interface StageResult {
  stageIndex: number;
  bot: BotId;
  won: boolean;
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
