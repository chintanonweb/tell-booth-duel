import { describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { openBoothStore, createMemoryStore } from './idb';
import {
  KV_KEYS,
  buildDuelRecord,
  buildLadderRecord,
  countRoundOutcomes,
  csvCell,
  csvFilename,
  isValidPin,
  loadCrown,
  loadQueue,
  loadSettings,
  matchesToCsv,
  nextCrown,
  normalizeCrown,
  normalizeQueue,
  queueAdd,
  queueRemoveAt,
  recordDuel,
  recordLadder,
  saveQueue,
  saveSettings,
} from './booth';
import {
  DEFAULT_SETTINGS,
  championSide,
  clampDuelSeconds,
  dayKey,
  formatDuration,
  formatSeconds,
  initialsOr,
  normalizeSettings,
  sanitizeName,
  sanitizePin,
  sanitizeQueueName,
} from './types';
import type { RoundRecord } from '../game/types';

const rec = (over: Partial<RoundRecord> = {}): RoundRecord => ({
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

describe('sanitizers and formatting', () => {
  it('sanitizes names, initials and queue names', () => {
    expect(sanitizeName(' a-b_c! ')).toBe('ABC');
    expect(sanitizeName('averyverylongname', 3)).toBe('AVE');
    expect(sanitizeName(null)).toBe('');
    expect(initialsOr('', 'P1')).toBe('P1');
    expect(initialsOr('z9', 'P1')).toBe('Z9');
    expect(sanitizeQueueName('  ace   of  base!! ')).toBe('ACE OF BAS');
    expect(sanitizeQueueName('!!!')).toBe('');
    expect(sanitizeQueueName('a'.repeat(50)).length).toBe(10);
  });

  it('validates PINs and settings', () => {
    expect(sanitizePin('90-00')).toBe('9000');
    expect(isValidPin('9000')).toBe(true);
    expect(isValidPin('12')).toBe(false);
    expect(isValidPin('abcd')).toBe(false);
    expect(clampDuelSeconds(30)).toBe(30);
    expect(clampDuelSeconds(45)).toBe(45);
    expect(clampDuelSeconds(60)).toBe(60);
    expect(clampDuelSeconds('x')).toBe(45);
    const settings = normalizeSettings({ pin: 'x', sound: false, duelSeconds: 60, boardRange: 'all', boothAutoReset: false });
    expect(settings).toEqual({ pin: '9000', sound: false, boothAutoReset: false, duelSeconds: 60, boardRange: 'all' });
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ pin: '1234' }).pin).toBe('1234');
  });

  it('formats dates, durations and seconds', () => {
    expect(dayKey(new Date(2026, 11, 27, 15, 30).getTime())).toBe('2026-12-27');
    expect(dayKey(new Date(2027, 0, 2, 0, 5).getTime())).toBe('2027-01-02');
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65_400)).toBe('1:05');
    expect(formatDuration(89_000)).toBe('1:29');
    expect(formatDuration(-10)).toBe('0:00');
    expect(formatSeconds(12_340)).toBe('12.3s');
    expect(formatSeconds(-5)).toBe('0.0s');
  });
});

describe('Crown logic', () => {
  it('creates a first champion and extends the reign on a repeat win', () => {
    const first = nextCrown(null, 'ace', 1000);
    expect(first).toEqual({ name: 'ACE', reign: 1, since: 1000, side: 1 });
    const second = nextCrown(first, 'ACE', 2000);
    expect(second).toEqual({ name: 'ACE', reign: 2, since: 1000, side: 1 });
    const third = nextCrown(second, 'BOB', 3000);
    expect(third).toEqual({ name: 'BOB', reign: 1, since: 3000, side: 1 });
  });

  it('stores the seat the champion won from and updates it on later wins', () => {
    // Winning as Player 2 (EMBER) stores side 2.
    const asP2 = nextCrown(null, 'ace', 1000, 2);
    expect(asP2).toEqual({ name: 'ACE', reign: 1, since: 1000, side: 2 });

    // Same champion winning again as P2 keeps reign/since.
    const againP2 = nextCrown(asP2, 'ACE', 2000, 2);
    expect(againP2).toEqual({ name: 'ACE', reign: 2, since: 1000, side: 2 });

    // Same champion winning later from the other seat updates the side but keeps reign/since.
    const switchedP1 = nextCrown(againP2, 'ACE', 3000, 1);
    expect(switchedP1).toEqual({ name: 'ACE', reign: 3, since: 1000, side: 1 });
    const backP2 = nextCrown(switchedP1, 'ace', 4000, 2);
    expect(backP2).toEqual({ name: 'ACE', reign: 4, since: 1000, side: 2 });

    // A new champion resets reign, since and takes the new winner's side.
    const newP1 = nextCrown(backP2, 'BOB', 5000, 1);
    expect(newP1).toEqual({ name: 'BOB', reign: 1, since: 5000, side: 1 });
    const newP2 = nextCrown(newP1, 'CAT', 6000, 2);
    expect(newP2).toEqual({ name: 'CAT', reign: 1, since: 6000, side: 2 });
  });

  it('normalizes corrupted crown data', () => {
    expect(normalizeCrown(null)).toBeNull();
    expect(normalizeCrown('ACE')).toBeNull();
    expect(normalizeCrown({ name: '!!' })).toBeNull();
    expect(normalizeCrown({ name: 'ace', reign: 0, since: 'x' })).toMatchObject({ name: 'ACE', reign: 1 });
    expect(typeof normalizeCrown({ name: 'ace', reign: 3, since: 5 })?.since).toBe('number');
  });

  it('keeps a valid champion seat and drops invalid or absent ones', () => {
    expect(normalizeCrown({ name: 'ace', side: 1 })).toMatchObject({ name: 'ACE', side: 1 });
    expect(normalizeCrown({ name: 'ace', side: 2 })).toMatchObject({ name: 'ACE', side: 2 });
    expect(normalizeCrown({ name: 'ace' })).not.toHaveProperty('side');
    expect(normalizeCrown({ name: 'ace', side: 0 })).not.toHaveProperty('side');
    expect(normalizeCrown({ name: 'ace', side: 3 })).not.toHaveProperty('side');
    expect(normalizeCrown({ name: 'ace', side: '2' })).not.toHaveProperty('side');
    expect(normalizeCrown({ name: 'ace', side: null })).not.toHaveProperty('side');
    expect(normalizeCrown({ name: 'ace', side: -1 })).not.toHaveProperty('side');
  });

  it('maps a stored crown to the mascot side that represents it', () => {
    expect(championSide(null)).toBe(1);
    expect(championSide({ name: 'ACE', reign: 1, since: 1 })).toBe(1);
    expect(championSide({ name: 'ACE', reign: 1, since: 1, side: 1 })).toBe(1);
    expect(championSide({ name: 'ACE', reign: 1, since: 1, side: 2 })).toBe(2);
  });
});

describe('queue logic', () => {
  it('adds, dedupes, trims and caps the queue', () => {
    let q: string[] = [];
    q = queueAdd(q, 'ace');
    q = queueAdd(q, 'ACE');
    q = queueAdd(q, 'bob');
    expect(q).toEqual(['ACE', 'BOB']);
    q = queueAdd(q, '!!!');
    expect(q).toEqual(['ACE', 'BOB']);
    for (let i = 0; i < 20; i += 1) q = queueAdd(q, `player${i}`);
    expect(q.length).toBe(10);
    expect(q[0]).toBe('ACE');
  });

  it('removes by index safely', () => {
    expect(queueRemoveAt(['A', 'B', 'C'], 1)).toEqual(['A', 'C']);
    expect(queueRemoveAt(['A'], 5)).toEqual(['A']);
    expect(queueRemoveAt(['A'], -1)).toEqual(['A']);
  });

  it('normalizes stored queues', () => {
    expect(normalizeQueue('nope')).toEqual([]);
    expect(normalizeQueue([' ace ', 'ACE', 42, 'bob', '!!!'])).toEqual(['ACE', 'BOB']);
  });
});

describe('match records', () => {
  it('builds a duel record with defaults and stats', () => {
    const history = [rec(), rec({ round: 2, outcome: 'TELL', points: [2, 0], armedBefore: ['STRIKE', null] }), rec({ round: 3, outcome: 'READ', winner: 2, points: [0, 2], armedBefore: ['STRIKE', null], p1: 'STRIKE', p2: 'GUARD' })];
    expect(countRoundOutcomes(history)).toEqual({ tells: 1, reads: 1 });
    const m = buildDuelRecord({ history, scores: [3, 2], winner: 1, winnerName: '', loserName: 'b!b', durationMs: 30_123.6, now: new Date(2026, 11, 27, 12).getTime() });
    expect(m).toMatchObject({ mode: 'duel', winnerName: 'P1', loserName: 'BB', winnerSide: 1, scores: [3, 2], rounds: 3, tells: 1, reads: 1, durationMs: 30_124, dayKey: '2026-12-27' });
  });

  it('handles draws and winner-side defaults', () => {
    const draw = buildDuelRecord({ history: [rec({ outcome: 'CLASH', winner: 0, points: [0, 0] })], scores: [0, 0], winner: 3, winnerName: 'ACE', loserName: 'BOB', durationMs: 1000 });
    expect(draw).toMatchObject({ winnerSide: 0, winnerName: 'DRAW', loserName: 'DRAW' });
    const p2 = buildDuelRecord({ history: [], scores: [1, 5], winner: 2, winnerName: '', loserName: '', durationMs: 0 });
    expect(p2).toMatchObject({ winnerName: 'P2', loserName: 'P1', winnerSide: 2 });
  });

  it('builds ladder records only when at least one stage was cleared', () => {
    const stages = [
      { stageIndex: 0, bot: 'ROOKIE' as const, won: true, scores: [2, 1] as [number, number], durationMs: 9000 },
      { stageIndex: 1, bot: 'ANALYST' as const, won: true, scores: [3, 2] as [number, number], durationMs: 12_000 },
    ];
    expect(buildLadderRecord({ name: 'ace', stageResults: stages, cleared: 0, totalMs: 1000, rounds: 3 })).toBeNull();
    const m = buildLadderRecord({ name: '', stageResults: stages, cleared: 2, totalMs: 21_000, rounds: 9 });
    expect(m).toMatchObject({ mode: 'ladder', winnerName: 'YOU', stagesCleared: 2, durationMs: 21_000, rounds: 9, scores: [2, 0], loserName: 'LADDER' });
    expect(m?.stageResults).toHaveLength(2);
    expect(m?.stageResults).not.toBe(stages);
  });
});

describe('CSV export', () => {
  it('escapes cells and neutralizes formula injection', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('');
  });

  it('writes a header plus one row per match', () => {
    const m = buildDuelRecord({ history: [rec()], scores: [5, 3], winner: 1, winnerName: 'ACE', loserName: 'BOB', durationMs: 31_000, now: new Date(2026, 11, 27, 12).getTime() });
    const csv = matchesToCsv([{ ...m, id: 7 }]);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('winnerName');
    expect(lines[0]).toContain('stagesCleared');
    expect(lines[1]).toContain('ACE');
    expect(lines[1]).toContain('BOB');
    expect(lines[1]?.startsWith('7,duel,')).toBe(true);
    expect(csvFilename(new Date(2026, 11, 27).getTime())).toBe('tell-booth-matches-2026-12-27.csv');
  });
});

describe('memory store and business operations', () => {
  it('persists matches, settings, crown and queue', async () => {
    const store = createMemoryStore();
    expect(store.backend).toBe('memory');
    expect(await loadSettings(store)).toEqual(DEFAULT_SETTINGS);
    await saveSettings(store, { ...DEFAULT_SETTINGS, sound: false, duelSeconds: 60 });
    expect((await loadSettings(store)).sound).toBe(false);
    expect((await loadSettings(store)).duelSeconds).toBe(60);

    expect(await loadCrown(store)).toBeNull();
    const r1 = await recordDuel(store, { history: [rec()], scores: [5, 1], winner: 1, winnerName: 'ace', loserName: 'bob', durationMs: 20_000, now: 1_000, currentCrown: null });
    expect(r1.crown).toEqual({ name: 'ACE', reign: 1, since: 1_000, side: 1 });
    expect(r1.match.id).toBe(1);
    const r2 = await recordDuel(store, { history: [rec()], scores: [5, 2], winner: 1, winnerName: 'ACE', loserName: 'cat', durationMs: 21_000, now: 2_000, currentCrown: r1.crown });
    expect(r2.crown).toEqual({ name: 'ACE', reign: 2, since: 1_000, side: 1 });
    expect(r2.match.id).toBe(2);
    expect(await loadCrown(store)).toEqual({ name: 'ACE', reign: 2, since: 1_000, side: 1 });
    const draw = await recordDuel(store, { history: [], scores: [2, 2], winner: 3, winnerName: 'ace', loserName: 'bob', durationMs: 1000, now: 3_000, currentCrown: r2.crown });
    expect(draw.crown).toEqual(r2.crown);
    expect(draw.match.winnerSide).toBe(0);

    const ladder = await recordLadder(store, { name: 'dee', stageResults: [], cleared: 1, totalMs: 9000, rounds: 4 });
    expect(ladder?.winnerName).toBe('DEE');
    expect(await recordLadder(store, { name: 'dee', stageResults: [], cleared: 0, totalMs: 9000, rounds: 4 })).toBeNull();
    expect((await store.listMatches()).length).toBe(4);

    expect(await loadQueue(store)).toEqual([]);
    await saveQueue(store, ['ace', 'bob']);
    expect(await loadQueue(store)).toEqual(['ACE', 'BOB']);
    await store.setKV(KV_KEYS.queue, 'broken');
    expect(await loadQueue(store)).toEqual([]);
  });

  it('records the winner side on the crown through recordDuel', async () => {
    const store = createMemoryStore();
    // First win as Player 2 -> EMBER holds the Crown.
    const p2Win = await recordDuel(store, {
      history: [rec({ winner: 2, points: [0, 1] })],
      scores: [1, 5],
      winner: 2,
      winnerName: 'bob',
      loserName: 'ace',
      durationMs: 12_000,
      now: 100,
      currentCrown: null,
    });
    expect(p2Win.crown).toEqual({ name: 'BOB', reign: 1, since: 100, side: 2 });
    expect(await loadCrown(store)).toEqual({ name: 'BOB', reign: 1, since: 100, side: 2 });

    // Same champion wins again as Player 2: reign grows, side stays 2.
    const p2Again = await recordDuel(store, {
      history: [rec({ winner: 2, points: [0, 1] })],
      scores: [0, 5],
      winner: 2,
      winnerName: 'BOB',
      loserName: 'CAT',
      durationMs: 10_000,
      now: 200,
      currentCrown: p2Win.crown,
    });
    expect(p2Again.crown).toEqual({ name: 'BOB', reign: 2, since: 100, side: 2 });

    // Same champion wins from Player 1's seat: reign grows, side updates to 1.
    const p1Win = await recordDuel(store, {
      history: [rec()],
      scores: [5, 2],
      winner: 1,
      winnerName: 'BOB',
      loserName: 'DAN',
      durationMs: 11_000,
      now: 300,
      currentCrown: p2Again.crown,
    });
    expect(p1Win.crown).toEqual({ name: 'BOB', reign: 3, since: 100, side: 1 });

    // New champion as Player 2 resets the reign and stores side 2.
    const newChamp = await recordDuel(store, {
      history: [rec({ winner: 2, points: [0, 1] })],
      scores: [1, 5],
      winner: 2,
      winnerName: 'eve',
      loserName: 'bob',
      durationMs: 9_000,
      now: 400,
      currentCrown: p1Win.crown,
    });
    expect(newChamp.crown).toEqual({ name: 'EVE', reign: 1, since: 400, side: 2 });

    // Draws leave the Crown untouched.
    const draw = await recordDuel(store, {
      history: [],
      scores: [3, 3],
      winner: 3,
      winnerName: 'eve',
      loserName: 'bob',
      durationMs: 1_000,
      now: 500,
      currentCrown: newChamp.crown,
    });
    expect(draw.crown).toEqual(newChamp.crown);
    expect(await loadCrown(store)).toEqual({ name: 'EVE', reign: 1, since: 400, side: 2 });
  });
});

describe('IndexedDB store (fake-indexeddb)', () => {
  it('opens and performs add/list/filter/clear/kv operations', async () => {
    const store = await openBoothStore(`tell-booth-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    expect(store.backend).toBe('indexeddb');
    const base = buildDuelRecord({ history: [rec()], scores: [5, 0], winner: 1, winnerName: 'ACE', loserName: 'BOB', durationMs: 1000, now: new Date(2026, 11, 27, 10).getTime() });
    const day2 = buildDuelRecord({ history: [rec()], scores: [5, 1], winner: 2, winnerName: 'CAT', loserName: 'ACE', durationMs: 2000, now: new Date(2026, 11, 28, 10).getTime() });
    const a = await store.addMatch({ ...base, id: 999 } as never);
    const b = (await store.addMatch({ ...base, createdAt: base.createdAt + 1 })) as typeof base;
    const c = await store.addMatch(day2);
    expect(a.id).toBeGreaterThan(0);
    expect(a.id).not.toBe(999);
    expect(b.id).not.toBe(a.id);
    expect(c.id).not.toBe(b.id);
    expect((await store.listMatches()).map((m) => m.id)).toEqual([a.id, b.id, c.id]);
    expect((await store.listMatches('2026-12-27')).length).toBe(2);
    expect((await store.listMatches('2026-12-28')).length).toBe(1);
    await store.setKV('settings', { sound: false });
    expect(await store.getKV('settings', { sound: true })).toEqual({ sound: false });
    expect(await store.getKV('missing', { fallback: 1 })).toEqual({ fallback: 1 });
    await store.clearMatches('2026-12-27');
    expect((await store.listMatches()).map((m) => m.id)).toEqual([c.id]);
    await store.clearMatches();
    expect(await store.listMatches()).toEqual([]);
    expect(await store.getKV('settings', null)).toEqual({ sound: false });
  });

  it('falls back to memory when IndexedDB is unavailable', async () => {
    const original = globalThis.indexedDB;
    vi.stubGlobal('indexedDB', undefined);
    try {
      const store = await openBoothStore('tell-booth-test-fallback');
      expect(store.backend).toBe('memory');
      const m = await store.addMatch(buildDuelRecord({ history: [], scores: [5, 0], winner: 1, winnerName: 'ACE', loserName: 'BOB', durationMs: 1 }));
      expect(m.id).toBe(1);
      expect(await store.listMatches()).toHaveLength(1);
    } finally {
      vi.stubGlobal('indexedDB', original);
    }
  });
});
