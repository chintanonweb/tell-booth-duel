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

describe('buildLiveMatch (public snapshot)', () => {
  it('never contains unrevealed choices, armed is public, and lastOutcome appears only after reveal', () => {
    const cfg = { ...duelConfig(45), chooseMsByRound: [2000], lockBeatMs: 400, revealMs: 1000, target: 5 };
    let s = createMatch(cfg);

    // P1 has secretly picked GUARD. The board snapshot must not expose it.
    s = selectAction(s, 0, 'GUARD');
    let live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('choose');
    expect(live.lastOutcome).toBeNull();
    expect(JSON.stringify(live)).not.toContain('GUARD');
    expect('choices' in live).toBe(false);

    // Both have picked; still in the lock beat -> still hidden.
    s = selectAction(s, 1, 'STRIKE');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.phase).toBe('locked');
    expect(live.lastOutcome).toBeNull();
    expect(JSON.stringify(live)).not.toContain('GUARD');
    expect(JSON.stringify(live)).not.toContain('STRIKE');

    // Reveal phase -> choices are public in the outcome.
    s = stepMatch(s, 400);
    expect(s.phase).toBe('reveal');
    live = buildLiveMatch(s, { p1: 'P1', p2: 'P2' });
    expect(live.lastOutcome).toEqual({ p1: 'GUARD', p2: 'STRIKE', outcome: 'WIN', winner: 1, points: [1, 0], round: 1 });
    expect(live.armed).toEqual(['GUARD', null]);
    expect(JSON.stringify(live)).toContain('GUARD');
  });

  it('carries scores, target, timer, sudden flag and optional stage info', () => {
    let s = createMatch({ ...duelConfig(30), target: 5 });
    s = forceRound(s, 'STRIKE', 'CHARGE');
    const live = buildLiveMatch(s, { p1: 'P1', p2: 'P2', stageLabel: 'Rookie', stageIndex: 0 });
    expect(live).toMatchObject({ mode: 'duel', target: 5, scores: [1, 0], round: 2, stageLabel: 'Rookie', stageIndex: 0, sudden: false });
    expect(live.timeLeftMs).toBeGreaterThan(0);
    expect(live.timeLeftMs).toBeLessThanOrEqual(30_000);
    expect(live.armed).toEqual(['STRIKE', null]);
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
