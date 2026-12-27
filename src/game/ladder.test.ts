import { describe, expect, it } from 'vitest';
import {
  LADDER_LENGTH,
  LADDER_STAGES,
  ROOKIE_RETRIES,
  createLadderStageConfig,
  nextLadderStep,
  stageDef,
  summarizeLadderRun,
  type StageResult,
} from './ladder';

describe('ladder configuration', () => {
  it('has three stages with increasing targets Rookie -> Analyst -> The House', () => {
    expect(LADDER_LENGTH).toBe(3);
    expect(LADDER_STAGES.map((s) => s.bot)).toEqual(['ROOKIE', 'ANALYST', 'HOUSE']);
    expect(LADDER_STAGES.map((s) => s.target)).toEqual([2, 3, 4]);
    expect(LADDER_STAGES[2]?.name).toBe('The House');
    for (const s of LADDER_STAGES) {
      expect(s.capMs).toBeGreaterThan(10_000);
      expect(s.blurb.length).toBeGreaterThan(10);
    }
  });

  it('builds stage configs with the right mode, target, cap and stage info', () => {
    for (let i = 0; i < LADDER_LENGTH; i += 1) {
      const cfg = createLadderStageConfig(i);
      expect(cfg.mode).toBe('ladder');
      expect(cfg.target).toBe(LADDER_STAGES[i]!.target);
      expect(cfg.timeCapMs).toBe(LADDER_STAGES[i]!.capMs);
      expect(cfg.stage).toEqual({ index: i, bot: LADDER_STAGES[i]!.bot, label: LADDER_STAGES[i]!.name });
      expect(cfg.chooseMsByRound).toEqual([8000, 3500, 2500]);
      expect(cfg.lockBeatMs).toBe(450);
      expect(cfg.revealMs).toBe(1600);
    }
  });

  it('throws for unknown stage indexes', () => {
    expect(() => stageDef(-1)).toThrow();
    expect(() => stageDef(3)).toThrow();
    expect(() => createLadderStageConfig(9)).toThrow();
  });
});

describe('summarizeLadderRun', () => {
  const stage = (i: number, won: boolean, durationMs = 10_000): StageResult => ({
    stageIndex: i,
    bot: LADDER_STAGES[i]!.bot,
    won,
    scores: won ? [LADDER_STAGES[i]!.target, 0] : [0, LADDER_STAGES[i]!.target],
    durationMs,
  });

  it('clears all three stages and reports the total time', () => {
    const run = summarizeLadderRun([stage(0, true, 8000), stage(1, true, 12000), stage(2, true, 15000)]);
    expect(run.cleared).toBe(3);
    expect(run.wonRun).toBe(true);
    expect(run.totalMs).toBe(35_000);
    expect(run.stageResults).toHaveLength(3);
  });

  it('stops counting at the first loss', () => {
    const run = summarizeLadderRun([stage(0, true, 8000), stage(1, false, 9000), stage(2, true, 15000)]);
    expect(run.cleared).toBe(1);
    expect(run.wonRun).toBe(false);
  });

  it('handles losing on stage 1', () => {
    const run = summarizeLadderRun([stage(0, false, 6000)]);
    expect(run.cleared).toBe(0);
    expect(run.wonRun).toBe(false);
    expect(run.totalMs).toBe(6000);
  });

  it('handles an empty run without crashing', () => {
    const run = summarizeLadderRun([]);
    expect(run.cleared).toBe(0);
    expect(run.totalMs).toBe(0);
    expect(run.wonRun).toBe(false);
  });

  it('ignores negative durations defensively', () => {
    const run = summarizeLadderRun([stage(0, true, -500)]);
    expect(run.totalMs).toBe(0);
  });
});


describe('Rookie rematch', () => {
  it('grants exactly one retry after a loss to Rookie', () => {
    expect(ROOKIE_RETRIES).toBe(1);
    const first = nextLadderStep(0, false, false);
    expect(first).toEqual({ action: 'retry', retryUsed: true, nextStageIndex: 0 });
    const second = nextLadderStep(0, false, true);
    expect(second).toEqual({ action: 'summary', retryUsed: true, nextStageIndex: 0 });
  });

  it('does not grant a retry for losses to Analyst or The House', () => {
    expect(nextLadderStep(1, false, false).action).toBe('summary');
    expect(nextLadderStep(2, false, false).action).toBe('summary');
    expect(nextLadderStep(2, false, true).action).toBe('summary');
  });

  it('moves to the next stage on a win and summarises after clearing The House', () => {
    expect(nextLadderStep(0, true, false)).toEqual({ action: 'next', retryUsed: false, nextStageIndex: 1 });
    expect(nextLadderStep(1, true, true)).toEqual({ action: 'next', retryUsed: true, nextStageIndex: 2 });
    expect(nextLadderStep(2, true, false)).toEqual({ action: 'summary', retryUsed: false, nextStageIndex: 2 });
  });
});
