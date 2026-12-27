import { describe, expect, it } from 'vitest';
import { createMatch, duelConfig, selectAction, stepMatch, forceRound } from '../game/engine';
import {
  LIVE_STORAGE_KEY,
  buildLiveMatch,
  createLiveBus,
  isLiveMessage,
  parseLiveMessage,
  type LiveMessage,
} from './bus';

/** Top-level keys present in a serialized snapshot (omits undefined values, like the wire format). */
function jsonKeys(value: unknown): string[] {
  return Object.keys(JSON.parse(JSON.stringify(value)) as Record<string, unknown>);
}

describe('buildLiveMatch (public snapshot)', () => {
  it('never contains unrevealed choices, armed is public, and lastOutcome appears only after reveal', () => {
    const cfg = { ...duelConfig(45), chooseMsByRound: [2000], lockBeatMs: 400, revealMs: 1000, target: 5 };
    let s = createMatch(cfg);

    // P1 has secretly picked GUARD. The board snapshot must not expose it.
    s = selectAction(s, 0, 'GUARD');
    let live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('choose');
    expect(live.lastOutcome).toBeNull();
    expect(live.revealLeftMs).toBe(0);
    expect(JSON.stringify(live)).not.toContain('GUARD');
    expect(JSON.stringify(live)).not.toContain('STRIKE');
    expect(live).not.toHaveProperty('choices');
    expect(live).not.toHaveProperty('locked');
    expect(JSON.stringify(live)).not.toContain('"choices"');

    // Both have picked; still in the lock beat -> still hidden.
    s = selectAction(s, 1, 'STRIKE');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('locked');
    expect(live.lastOutcome).toBeNull();
    expect(live.revealLeftMs).toBe(0);
    expect(JSON.stringify(live)).not.toContain('GUARD');
    expect(JSON.stringify(live)).not.toContain('STRIKE');
    expect(jsonKeys(live)).not.toContain('choices');

    // Reveal phase -> choices are public in the outcome, and reveal timing is public.
    s = stepMatch(s, 400);
    expect(s.phase).toBe('reveal');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.revealLeftMs).toBe(1000);
    expect(live.lastOutcome).toEqual({
      p1: 'GUARD',
      p2: 'STRIKE',
      outcome: 'WIN',
      winner: 1,
      points: [1, 0],
      round: 1,
      armedBefore: [null, null],
    });
    expect(live.armed).toEqual(['GUARD', null]);
    expect(JSON.stringify(live)).toContain('GUARD');
    expect(JSON.stringify(live)).toContain('STRIKE');

    // Mid-reveal snapshot carries the remaining reveal time only.
    s = stepMatch(s, 250);
    expect(s.phase).toBe('reveal');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.revealLeftMs).toBe(750);
  });

  it('exposes prior armed moves only through lastOutcome.armedBefore once the round is revealed', () => {
    const cfg = { ...duelConfig(45), chooseMsByRound: [2000], lockBeatMs: 400, revealMs: 1000, target: 5 };
    let s = createMatch(cfg);

    // Round 1: P1 CHARGE vs P2 STRIKE -> P2 wins and arms STRIKE for next round.
    s = selectAction(s, 0, 'CHARGE');
    s = selectAction(s, 1, 'STRIKE');
    s = stepMatch(s, 400);
    expect(s.phase).toBe('reveal');
    let live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.lastOutcome?.armedBefore).toEqual([null, null]);
    s = stepMatch(s, 1000);
    expect(s.phase).toBe('choose');
    expect(s.round).toBe(2);

    // Round 2 choose: the standing armed STRIKE is public; lastOutcome is still round 1's public record.
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.armed).toEqual([null, 'STRIKE']);
    expect(live.lastOutcome).toMatchObject({ round: 1, armedBefore: [null, null] });

    // Round 2: P1 secretly picks GUARD; P2 repeats the armed STRIKE. The new GUARD pick must not
    // leak during choose/locked (STRIKE is already public from round 1's armed TELL).
    s = selectAction(s, 0, 'GUARD');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('choose');
    expect(JSON.stringify(live)).not.toContain('GUARD');

    s = selectAction(s, 1, 'STRIKE');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('locked');
    expect(live.lastOutcome?.armedBefore).toEqual([null, null]);
    expect(JSON.stringify(live)).not.toContain('GUARD');

    // Reveal: round 2's record now carries the prior armed move (P2's STRIKE). GUARD blocks the
    // repeated STRIKE, so P1 catches a READ; armedBefore appears exactly once in the payload.
    s = stepMatch(s, 400);
    expect(s.phase).toBe('reveal');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.lastOutcome).toEqual({
      p1: 'GUARD',
      p2: 'STRIKE',
      outcome: 'READ',
      winner: 1,
      points: [2, 0],
      round: 2,
      armedBefore: [null, 'STRIKE'],
    });
    expect(live.armed).toEqual(['GUARD', null]);
    const payload = JSON.stringify(live);
    expect(payload.split('armedBefore')).toHaveLength(2);
    expect(live).not.toHaveProperty('armedBefore');
    expect(live).not.toHaveProperty('history');
  });

  it('carries scores, target, timer, sudden flag and optional stage info', () => {
    let s = createMatch({ ...duelConfig(30), target: 5 });
    s = forceRound(s, 'STRIKE', 'CHARGE');
    const live = buildLiveMatch(s, { p1: 'P1', p2: 'P2', stageLabel: 'Rookie', stageIndex: 0 });
    expect(live).toMatchObject({
      mode: 'duel',
      target: 5,
      scores: [1, 0],
      round: 2,
      stageLabel: 'Rookie',
      stageIndex: 0,
      sudden: false,
      revealLeftMs: 0,
    });
    expect(live.timeLeftMs).toBeGreaterThan(0);
    expect(live.timeLeftMs).toBeLessThanOrEqual(30_000);
    expect(live.armed).toEqual(['STRIKE', null]);
    expect(live.lastOutcome).toMatchObject({ round: 1, p1: 'STRIKE', p2: 'CHARGE', armedBefore: [null, null] });
  });

  it('shows 0 time left during sudden death', () => {
    let s = createMatch({ ...duelConfig(15), timeCapMs: 1000, target: 99 });
    s = forceRound(s, 'STRIKE', 'STRIKE');
    expect(s.sudden).toBe(true);
    const live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.timeLeftMs).toBe(0);
    expect(live.sudden).toBe(true);
  });
});

describe('message validation', () => {
  it('accepts valid messages and rejects junk', () => {
    const valid: LiveMessage = { type: 'live', mid: 'm1', ts: 1, payload: null };
    expect(isLiveMessage(valid)).toBe(true);
    expect(isLiveMessage({ type: 'db-changed', mid: 'm2', ts: 2 })).toBe(true);
    expect(parseLiveMessage(JSON.stringify(valid))?.type).toBe('live');
    expect(parseLiveMessage(valid)).toEqual(valid);
    expect(parseLiveMessage('not json')).toBeNull();
    expect(parseLiveMessage({ type: 'live' })).toBeNull();
    expect(parseLiveMessage({ type: 'other', mid: 'x', ts: 1 })).toBeNull();
    expect(parseLiveMessage(null)).toBeNull();
    expect(parseLiveMessage('{"type":"live","mid":"m","ts":1,"payload":null}')?.mid).toBe('m');
  });
});

describe('storage-event fallback transport', () => {
  it('delivers messages, ignores unrelated keys, and de-duplicates by message id', () => {
    const bus = createLiveBus();
    const received: LiveMessage[] = [];
    const unsubscribe = bus.subscribe((m) => received.push(m));

    const msg: LiveMessage = { type: 'db-changed', mid: 'same-id', ts: 123 };
    localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(msg));
    window.dispatchEvent(new StorageEvent('storage', { key: LIVE_STORAGE_KEY, newValue: JSON.stringify(msg) }));
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(msg);

    // A duplicate id arriving from the second transport is dropped.
    window.dispatchEvent(new StorageEvent('storage', { key: LIVE_STORAGE_KEY, newValue: JSON.stringify(msg) }));
    expect(received).toHaveLength(1);

    // Unrelated key and junk values are ignored.
    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: JSON.stringify({ ...msg, mid: 'n' }) }));
    window.dispatchEvent(new StorageEvent('storage', { key: LIVE_STORAGE_KEY, newValue: '{broken' }));
    expect(received).toHaveLength(1);

    // A new id is delivered.
    const next: LiveMessage = { type: 'live', mid: 'new-id', ts: 124, payload: null };
    window.dispatchEvent(new StorageEvent('storage', { key: LIVE_STORAGE_KEY, newValue: JSON.stringify(next) }));
    expect(received).toHaveLength(2);

    unsubscribe();
    window.dispatchEvent(new StorageEvent('storage', { key: LIVE_STORAGE_KEY, newValue: JSON.stringify({ ...next, mid: 'after-unsub' }) }));
    expect(received).toHaveLength(2);
    bus.close();
  });
});
