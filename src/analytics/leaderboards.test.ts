import { describe, expect, it } from 'vitest';
import {
  computeDuelists,
  computeLadder,
  computeOpsStats,
  formatHour,
  formatWinRate,
  recentMatches,
} from './leaderboards';
import type { MatchRecord } from '../store/types';

const DAY = '2026-12-27';
let nextId = 1;

function duel(winnerName: string, loserName: string, opts: Partial<MatchRecord> = {}): MatchRecord {
  return {
    id: nextId++,
    mode: 'duel',
    createdAt: new Date(2026, 11, 27, 14, 0).getTime(),
    dayKey: DAY,
    winnerName,
    loserName,
    winnerSide: 1,
    scores: [5, 3],
    rounds: 9,
    tells: 1,
    reads: 1,
    durationMs: 30_000,
    ...opts,
  };
}

function ladder(name: string, cleared: number, durationMs: number, opts: Partial<MatchRecord> = {}): MatchRecord {
  return {
    id: nextId++,
    mode: 'ladder',
    createdAt: new Date(2026, 11, 27, 15, 0).getTime(),
    dayKey: DAY,
    winnerName: name,
    loserName: 'LADDER',
    winnerSide: 1,
    scores: [cleared, 0],
    rounds: 12,
    tells: 0,
    reads: 0,
    durationMs,
    stagesCleared: cleared,
    ...opts,
  };
}

describe('computeDuelists', () => {
  it('ranks by wins then win rate then name; counts both players matches', () => {
    const matches = [
      duel('ACE', 'BOB'),
      duel('ACE', 'CAT'),
      duel('ACE', 'BOB'),
      duel('BOB', 'CAT'),
      duel('CAT', 'ACE'),
    ];
    const rows = computeDuelists(matches, { range: 'all' });
    expect(rows[0]).toEqual({ name: 'ACE', wins: 3, matches: 4, winRate: 0.75 });
    // BOB and CAT each have 1 win from 3 matches (33%) and tie-break by name.
    const rest = rows.slice(1).map((r) => r.name);
    expect(rest.sort()).toEqual(['BOB', 'CAT']);
    expect(rows.find((r) => r.name === 'BOB')).toMatchObject({ wins: 1, matches: 3, winRate: 1 / 3 });
    expect(rows.find((r) => r.name === 'CAT')).toMatchObject({ wins: 1, matches: 3, winRate: 1 / 3 });
    expect(rest).toEqual(['BOB', 'CAT']);
  });

  it('ignores draws, ladders, and out-of-range days', () => {
    const matches = [
      duel('DRAW', 'DRAW', { winnerSide: 0 }),
      ladder('ACE', 3, 50_000),
      duel('OLD', 'NEW', { dayKey: '2026-12-26' }),
      duel('ACE', 'BOB'),
    ];
    const today = computeDuelists(matches, { range: 'today', todayKey: DAY });
    expect(today.map((r) => r.name)).toEqual(['ACE', 'BOB']);
    expect(today.find((r) => r.name === 'ACE')).toMatchObject({ wins: 1, matches: 1, winRate: 1 });
    const all = computeDuelists(matches, { range: 'all' });
    expect(all.some((r) => r.name === 'DRAW')).toBe(false);
    expect(all.some((r) => r.name === 'OLD')).toBe(true);
    expect(computeDuelists(matches, { range: 'all', limit: 1 })).toHaveLength(1);
  });

  it('counts a same-initials duel as one match for that name', () => {
    const rows = computeDuelists([duel('ACE', 'ACE')], { range: 'all' });
    expect(rows).toEqual([{ name: 'ACE', wins: 1, matches: 1, winRate: 1 }]);
  });

  it('fills blank names with defaults', () => {
    const rows = computeDuelists([duel('', '', { winnerSide: 2 })], { range: 'all' });
    expect(rows.find((r) => r.name === 'P1')).toMatchObject({ wins: 0, matches: 1 });
    expect(rows.find((r) => r.name === 'P2')).toMatchObject({ wins: 1, matches: 1 });
  });
});

describe('computeLadder', () => {
  it('keeps each player best run and sorts by cleared desc then time asc', () => {
    const matches = [
      ladder('ACE', 1, 20_000),
      ladder('ACE', 3, 60_000),
      ladder('ACE', 3, 55_000),
      ladder('BOB', 3, 50_000),
      ladder('CAT', 2, 30_000),
      ladder('CAT', 2, 35_000),
      ladder('DRAW', 0, 5000),
    ];
    const rows = computeLadder(matches, { range: 'all' });
    expect(rows.map((r) => [r.name, r.cleared, r.timeMs])).toEqual([
      ['BOB', 3, 50_000],
      ['ACE', 3, 55_000],
      ['CAT', 2, 30_000],
    ]);
    expect(computeLadder(matches, { range: 'all', limit: 2 })).toHaveLength(2);
  });

  it('filters by day', () => {
    const matches = [ladder('ACE', 2, 30_000), ladder('BOB', 3, 40_000, { dayKey: '2026-12-26' })];
    expect(computeLadder(matches, { range: 'today', todayKey: DAY }).map((r) => r.name)).toEqual(['ACE']);
    expect(computeLadder(matches, { range: 'all' }).map((r) => r.name)).toEqual(['BOB', 'ACE']);
  });
});

describe('computeOpsStats and helpers', () => {
  const now = new Date(2026, 11, 27, 18, 0).getTime();

  it('aggregates totals, today stats, unique players and peak hour', () => {
    const matches = [
      duel('ACE', 'BOB', { createdAt: new Date(2026, 11, 27, 14, 5).getTime(), durationMs: 30_000 }),
      duel('ACE', 'CAT', { createdAt: new Date(2026, 11, 27, 14, 30).getTime(), durationMs: 40_000 }),
      duel('DRAW', 'DRAW', { winnerSide: 0, createdAt: new Date(2026, 11, 27, 15, 0).getTime(), durationMs: 50_000 }),
      ladder('DEE', 2, 45_000, { createdAt: new Date(2026, 11, 27, 14, 45).getTime() }),
      duel('OLD', 'NEW', { dayKey: '2026-12-26', createdAt: new Date(2026, 11, 26, 14, 0).getTime() }),
    ];
    const stats = computeOpsStats(matches, now);
    expect(stats.total).toBe(5);
    expect(stats.today).toBe(4);
    expect(stats.duels).toBe(4);
    expect(stats.ladders).toBe(1);
    expect(stats.duelsToday).toBe(3);
    expect(stats.laddersToday).toBe(1);
    expect(stats.uniquePlayersToday).toBe(4); // ACE, BOB, CAT, DEE
    expect(stats.avgDuelMsToday).toBe(40_000);
    expect(stats.peakHourToday).toEqual({ hour: 14, count: 3 });
  });

  it('handles empty data', () => {
    const stats = computeOpsStats([], now);
    expect(stats).toMatchObject({ total: 0, today: 0, uniquePlayersToday: 0, avgDuelMsToday: 0, peakHourToday: null });
    expect(recentMatches([], 5)).toEqual([]);
  });

  it('returns recent matches newest first, limited', () => {
    const older = duel('ACE', 'BOB', { createdAt: 1000 });
    const newer = duel('CAT', 'ACE', { createdAt: 2000 });
    const newest = duel('BOB', 'CAT', { createdAt: 3000 });
    expect(recentMatches([older, newest, newer], 2).map((m) => m.createdAt)).toEqual([3000, 2000]);
  });

  it('formats win rates and hours', () => {
    expect(formatWinRate(0.667)).toBe('67%');
    expect(formatWinRate(0)).toBe('0%');
    expect(formatHour(0)).toBe('12 AM');
    expect(formatHour(12)).toBe('12 PM');
    expect(formatHour(14)).toBe('2 PM');
    expect(formatHour(23)).toBe('11 PM');
  });
});
