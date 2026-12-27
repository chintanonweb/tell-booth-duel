import { describe, expect, it } from 'vitest';
import {
  LADDER_LENGTH,
  LADDER_STAGES,
  DRAW_RETRIES_PER_STAGE,
  INITIAL_LADDER_RETRIES,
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


describe('rematch and draw rules', () => {
  it('grants exactly one retry after a loss to Rookie', () => {
    expect(ROOKIE_RETRIES).toBe(1);
    const first = nextLadderStep(0, 'loss', INITIAL_LADDER_RETRIES);
    expect(first.action).toBe('retry');
    expect(first.retryKind).toBe('rookie-loss');
    expect(first.nextStageIndex).toBe(0);
    expect(first.retries.rookieLossUsed).toBe(true);
    const second = nextLadderStep(0, 'loss', first.retries);
    expect(second.action).toBe('summary');
    expect(second.retryKind).toBeNull();
  });

  it('does not grant a Rookie-loss retry for losses to Analyst or The House', () => {
    expect(nextLadderStep(1, 'loss', INITIAL_LADDER_RETRIES).action).toBe('summary');
    expect(nextLadderStep(2, 'loss', INITIAL_LADDER_RETRIES).action).toBe('summary');
    expect(nextLadderStep(2, 'loss', { rookieLossUsed: true, drawUsed: [] }).action).toBe('summary');
  });

  it('grants one rematch after a draw on a stage, then ends on a draw', () => {
    expect(DRAW_RETRIES_PER_STAGE).toBe(1);
    for (const stage of [0, 1, 2]) {
      const first = nextLadderStep(stage, 'draw', INITIAL_LADDER_RETRIES);
      expect(first.action).toBe('retry');
      expect(first.retryKind).toBe('draw');
      expect(first.nextStageIndex).toBe(stage);
      expect(first.retries.drawUsed).toEqual([stage]);
      const second = nextLadderStep(stage, 'draw', first.retries);
      expect(second.action).toBe('summary');
      expect(second.retryKind).toBeNull();
    }
  });

  it('tracks the draw rematch per stage and independently from the Rookie-loss retry', () => {
    const drawn = nextLadderStep(0, 'draw', INITIAL_LADDER_RETRIES);
    expect(drawn.retries.rookieLossUsed).toBe(false);
    const lost = nextLadderStep(0, 'loss', drawn.retries);
    expect(lost.action).toBe('retry');
    expect(lost.retryKind).toBe('rookie-loss');
    expect(lost.retries.drawUsed).toEqual([0]);
    // Stage 1 still has its own draw rematch available after advancing.
    const advanced = nextLadderStep(0, 'win', lost.retries);
    expect(advanced.action).toBe('next');
    expect(advanced.nextStageIndex).toBe(1);
    const analystDraw = nextLadderStep(1, 'draw', advanced.retries);
    expect(analystDraw.action).toBe('retry');
    expect(analystDraw.retries.drawUsed).toEqual([0, 1]);
  });

  it('moves to the next stage on a win and summarises after clearing The House', () => {
    const first = nextLadderStep(0, 'win', INITIAL_LADDER_RETRIES);
    expect(first).toMatchObject({ action: 'next', retryKind: null, nextStageIndex: 1 });
    const second = nextLadderStep(1, 'win', { rookieLossUsed: true, drawUsed: [] });
    expect(second).toMatchObject({ action: 'next', nextStageIndex: 2 });
    expect(nextLadderStep(2, 'win', INITIAL_LADDER_RETRIES)).toMatchObject({ action: 'summary', nextStageIndex: 2 });
  });
});
