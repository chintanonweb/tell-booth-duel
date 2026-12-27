import type { MatchRecord } from '../store/types';
import { dayKey } from '../store/types';

export interface DuelistRow {
  name: string;
  wins: number;
  /** Duel matches played by this name (win or loss). */
  matches: number;
  /** wins / matches, 0..1. */
  winRate: number;
}

export interface LadderRow {
  name: string;
  /** 1..3 stages cleared. */
  cleared: number;
  /** Best (lowest) duration for that cleared count. */
  timeMs: number;
}

export interface RangeOptions {
  range: 'today' | 'all';
  /** Override for tests; defaults to the local date of Date.now(). */
  todayKey?: string;
  limit?: number;
}

function inRange(m: MatchRecord, opts: RangeOptions): boolean {
  if (opts.range === 'all') return true;
  return m.dayKey === (opts.todayKey ?? dayKey());
}

/** Today's (or all-time) duelists: wins first, then win rate, then name. */
export function computeDuelists(matches: MatchRecord[], opts: RangeOptions): DuelistRow[] {
  const table = new Map<string, { wins: number; matches: number }>();
  const bump = (name: string, wins: number) => {
    const row = table.get(name) ?? { wins: 0, matches: 0 };
    row.wins += wins;
    row.matches += 1;
    table.set(name, row);
  };
  for (const m of matches) {
    if (m.mode !== 'duel' || (m.winnerSide !== 1 && m.winnerSide !== 2)) continue;
    if (!inRange(m, opts)) continue;
    const winner = m.winnerName || (m.winnerSide === 2 ? 'P2' : 'P1');
    const loser = m.loserName || (m.winnerSide === 2 ? 'P1' : 'P2');
    bump(winner, 1);
    // If both players used the same initials, it is still one match, not two.
    if (loser !== winner) bump(loser, 0);
  }
  const rows: DuelistRow[] = [...table.entries()].map(([name, r]) => ({
    name,
    wins: r.wins,
    matches: r.matches,
    winRate: r.matches > 0 ? r.wins / r.matches : 0,
  }));
  rows.sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || a.name.localeCompare(b.name));
  return opts.limit !== undefined ? rows.slice(0, opts.limit) : rows;
}

/** Best ladder run per name: more stages cleared, then faster time. */
export function computeLadder(matches: MatchRecord[], opts: RangeOptions): LadderRow[] {
  const best = new Map<string, LadderRow>();
  for (const m of matches) {
    if (m.mode !== 'ladder') continue;
    const cleared = m.stagesCleared ?? 0;
    if (cleared < 1) continue;
    if (!inRange(m, opts)) continue;
    const name = m.winnerName || 'YOU';
    const candidate: LadderRow = { name, cleared, timeMs: Math.max(0, m.durationMs) };
    const current = best.get(name);
    if (!current || candidate.cleared > current.cleared || (candidate.cleared === current.cleared && candidate.timeMs < current.timeMs)) {
      best.set(name, candidate);
    }
  }
  const rows = [...best.values()];
  rows.sort((a, b) => b.cleared - a.cleared || a.timeMs - b.timeMs || a.name.localeCompare(b.name));
  return opts.limit !== undefined ? rows.slice(0, opts.limit) : rows;
}

export interface OpsStats {
  total: number;
  today: number;
  duels: number;
  ladders: number;
  // today's numbers
  duelsToday: number;
  laddersToday: number;
  uniquePlayersToday: number;
  avgDuelMsToday: number;
  peakHourToday: { hour: number; count: number } | null;
}

const NON_PLAYER_NAMES = new Set(['DRAW', 'LADDER', 'THE HOUSE', 'HOUSE', 'ROOKIE', 'ANALYST', '']);

function playerNames(m: MatchRecord): string[] {
  const names = new Set<string>();
  for (const n of [m.winnerName, m.loserName]) {
    if (!NON_PLAYER_NAMES.has(n)) names.add(n);
  }
  return [...names];
}

/** Aggregate counters for the operator dashboard. */
export function computeOpsStats(matches: MatchRecord[], now: number = Date.now()): OpsStats {
  const today = dayKey(now);
  const stats: OpsStats = {
    total: matches.length,
    today: 0,
    duels: 0,
    ladders: 0,
    duelsToday: 0,
    laddersToday: 0,
    uniquePlayersToday: 0,
    avgDuelMsToday: 0,
    peakHourToday: null,
  };
  const namesToday = new Set<string>();
  const hours = new Array<number>(24).fill(0);
  let duelMsToday = 0;
  for (const m of matches) {
    if (m.mode === 'duel') stats.duels += 1;
    else stats.ladders += 1;
    if (m.dayKey !== today) continue;
    stats.today += 1;
    if (m.mode === 'duel') {
      stats.duelsToday += 1;
      duelMsToday += Math.max(0, m.durationMs);
    } else {
      stats.laddersToday += 1;
    }
    for (const n of playerNames(m)) namesToday.add(n);
    const h = new Date(m.createdAt).getHours();
    hours[h] = (hours[h] ?? 0) + 1;
  }
  stats.uniquePlayersToday = namesToday.size;
  stats.avgDuelMsToday = stats.duelsToday > 0 ? duelMsToday / stats.duelsToday : 0;
  let peak = -1;
  let peakCount = 0;
  hours.forEach((count, hour) => {
    if (count > peakCount) {
      peak = hour;
      peakCount = count;
    }
  });
  stats.peakHourToday = peak >= 0 ? { hour: peak, count: peakCount } : null;
  return stats;
}

/** Most recent N matches, newest first. */
export function recentMatches(matches: MatchRecord[], limit = 12): MatchRecord[] {
  return matches
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt || (b.id ?? 0) - (a.id ?? 0))
    .slice(0, limit);
}

export function formatWinRate(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h < 12 ? 'AM' : 'PM';
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display} ${suffix}`;
}
