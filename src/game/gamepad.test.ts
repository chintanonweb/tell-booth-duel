import { describe, expect, it, vi } from 'vitest';
import {
  GAMEPAD_PRESS_THRESHOLD,
  PAD_BUTTONS,
  buttonDown,
  createGamepadTracker,
  readNavigatorGamepads,
  shortPadName,
  type GamepadLike,
} from './gamepad';

function pad(index: number, held: number[] = [], connected = true, id = `Pad ${index}`): GamepadLike {
  return {
    index,
    id,
    connected,
    mapping: 'standard',
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })),
  };
}

function press(pads: GamepadLike[], index: number, button: number): GamepadLike[] {
  return pads.map((p) =>
    p.index === index
      ? { ...p, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === button, value: i === button ? 1 : 0 })) }
      : p,
  );
}

describe('gamepad mapping', () => {
  it('maps the three face buttons: A (0) STRIKE, B (1) CHARGE, X (2) GUARD', () => {
    expect(PAD_BUTTONS.map((b) => [b.button, b.glyph, b.action])).toEqual([
      [0, 'A', 'STRIKE'],
      [1, 'B', 'CHARGE'],
      [2, 'X', 'GUARD'],
    ]);
  });

  it('treats pressed or value >= threshold as held', () => {
    expect(buttonDown(undefined)).toBe(false);
    expect(buttonDown(null)).toBe(false);
    expect(buttonDown({})).toBe(false);
    expect(buttonDown({ pressed: true, value: 1 })).toBe(true);
    expect(buttonDown({ pressed: false, value: GAMEPAD_PRESS_THRESHOLD })).toBe(true);
    expect(buttonDown({ pressed: false, value: GAMEPAD_PRESS_THRESHOLD - 0.01 })).toBe(false);
  });

  it('shortens controller ids for display', () => {
    expect(shortPadName('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('Xbox Wireless Controller');
    expect(shortPadName(null)).toBe('Controller');
  });
});

describe('controller seats and hot-plug', () => {
  it('assigns the lowest pad to P1 and the next to P2', () => {
    const t = createGamepadTracker();
    const first = t.poll([pad(1), pad(0)]);
    expect(first.assignments).toEqual({ p1: 0, p2: 1 });
    expect(first.connected).toEqual([true, true]);
    expect(first.changed).toBe(true);
    expect(t.poll([pad(1), pad(0)]).changed).toBe(false);
  });

  it('gives a single pad to P1 and adds P2 when a second pad connects mid-match', () => {
    const t = createGamepadTracker();
    let r = t.poll([pad(0)]);
    expect(r.assignments).toEqual({ p1: 0, p2: null });
    expect(r.connected).toEqual([true, false]);
    r = t.poll([pad(0), pad(1)]);
    expect(r.assignments).toEqual({ p1: 0, p2: 1 });
    expect(r.connected).toEqual([true, true]);
    expect(r.changed).toBe(true);
  });

  it('keeps P2 on their pad when P1 disconnects, then restores P1 on reconnect', () => {
    const t = createGamepadTracker();
    t.poll([pad(0), pad(1)]);
    let r = t.poll([pad(1)]);
    expect(r.assignments).toEqual({ p1: null, p2: 1 });
    expect(r.connected).toEqual([false, true]);
    expect(r.changed).toBe(true);
    // A press on P2 still works while P1 is offline.
    r = t.poll(press([pad(1)], 1, 0));
    expect(r.presses).toEqual([{ seat: 1, action: 'STRIKE' }]);
    // P1 reconnects on pad 0, with a button already held: it must be treated as a baseline, not a press.
    r = t.poll([pad(0, [1]), pad(1)]);
    expect(r.assignments).toEqual({ p1: 0, p2: 1 });
    expect(r.connected).toEqual([true, true]);
    expect(r.presses).toEqual([]);
    // Release, then press: now it fires.
    t.poll([pad(0), pad(1)]);
    expect(t.poll(press([pad(0), pad(1)], 0, 1)).presses).toEqual([{ seat: 0, action: 'CHARGE' }]);
  });

  it('handles P2 disconnecting and reconnecting during a match', () => {
    const t = createGamepadTracker();
    t.poll([pad(0), pad(1)]);
    let r = t.poll([pad(0)]);
    expect(r.assignments).toEqual({ p1: 0, p2: null });
    expect(r.connected).toEqual([true, false]);
    r = t.poll([pad(0), pad(1)]);
    expect(r.assignments).toEqual({ p1: 0, p2: 1 });
    expect(r.connected).toEqual([true, true]);
  });

  it('assigns a spare pad to a free seat and never steals a connected seat', () => {
    const t = createGamepadTracker();
    t.poll([pad(0), pad(1)]);
    // P1 drops; a third pad connects and fills P1's free seat.
    let r = t.poll([pad(1), pad(2)]);
    expect(r.assignments).toEqual({ p1: 2, p2: 1 });
    // Pad 0 comes back: both seats are filled, so it stays unassigned.
    r = t.poll([pad(0), pad(1), pad(2)]);
    expect(r.assignments).toEqual({ p1: 2, p2: 1 });
    expect(r.presses).toEqual([]);
  });

  it('ignores disconnected entries, nulls and duplicates', () => {
    const t = createGamepadTracker();
    const r = t.poll([null, undefined, pad(0, [], false), pad(1), pad(1)]);
    expect(r.assignments).toEqual({ p1: 1, p2: null });
  });
});

describe('button press edges', () => {
  it('never fires a press for a button already held on first sight', () => {
    const t = createGamepadTracker();
    const r = t.poll(press([pad(0), pad(1)], 0, 0));
    expect(r.assignments).toEqual({ p1: 0, p2: 1 });
    expect(r.presses).toEqual([]);
    // Still held -> still nothing. Release then press -> fires.
    expect(t.poll(press([pad(0), pad(1)], 0, 0)).presses).toEqual([]);
    t.poll([pad(0), pad(1)]);
    expect(t.poll(press([pad(0), pad(1)], 0, 0)).presses).toEqual([{ seat: 0, action: 'STRIKE' }]);
  });

  it('emits one press per edge for both seats and all three actions', () => {
    const t = createGamepadTracker();
    t.poll([pad(0), pad(1)]);
    expect(t.poll(press([pad(0), pad(1)], 0, 0)).presses).toEqual([{ seat: 0, action: 'STRIKE' }]);
    expect(t.poll(press([pad(0), pad(1)], 1, 1)).presses).toEqual([{ seat: 1, action: 'CHARGE' }]);
    t.poll([pad(0), pad(1)]);
    // Both pads press in the same poll.
    const both = [pad(0, [2]), pad(1, [0])];
    expect(t.poll(both).presses).toEqual([
      { seat: 0, action: 'GUARD' },
      { seat: 1, action: 'STRIKE' },
    ]);
    // Holding both does not repeat.
    expect(t.poll(both).presses).toEqual([]);
    // Release, then press different buttons.
    t.poll([pad(0), pad(1)]);
    expect(t.poll(press([pad(0), pad(1)], 0, 1)).presses).toEqual([{ seat: 0, action: 'CHARGE' }]);
  });

  it('reset clears seats and held-button baselines', () => {
    const t = createGamepadTracker();
    t.poll([pad(0, [0]), pad(1)]);
    t.reset();
    expect(t.assignments).toEqual({ p1: null, p2: null });
    expect(t.poll([pad(0, [0]), pad(1)]).presses).toEqual([]);
  });
});

describe('navigator.getGamepads adapter', () => {
  it('returns connected pads from a navigator-like object and tolerates a missing API', () => {
    const getGamepads = vi.fn(() => [null, pad(1), pad(2, [], false)]);
    expect(readNavigatorGamepads({ getGamepads }).map((p) => p.index)).toEqual([1]);
    expect(readNavigatorGamepads({})).toEqual([]);
    expect(readNavigatorGamepads(null)).toEqual([]);
    expect(readNavigatorGamepads({ getGamepads: () => null })).toEqual([]);
    expect(
      readNavigatorGamepads({
        getGamepads: () => {
          throw new Error('blocked by browser');
        },
      }),
    ).toEqual([]);
  });

  it('reads the global navigator.getGamepads when no argument is passed', () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
    const spy = vi.fn(() => [pad(0)] as unknown as Gamepad[]);
    Object.defineProperty(navigator, 'getGamepads', { value: spy, configurable: true });
    try {
      expect(readNavigatorGamepads().map((p) => p.index)).toEqual([0]);
      expect(spy).toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(navigator, 'getGamepads', original);
      else Reflect.deleteProperty(navigator, 'getGamepads');
    }
  });
});

describe('raw button edge tracker (menus and result picker)', () => {
  it('fires edges for watched face and D-pad buttons on any connected pad', async () => {
    const { createPadButtonTracker } = await import('./gamepad');
    const tracker = createPadButtonTracker([0, 1, 12, 15]);
    // First sight is a baseline: a held button never fires.
    expect(tracker.poll([pad(0, [0]), pad(1)])).toEqual([]);
    expect(tracker.poll([pad(0), pad(1)])).toEqual([]);
    expect(tracker.poll([pad(0, [12]), pad(1)])).toEqual([{ padIndex: 0, button: 12 }]);
    // Held -> no repeat.
    expect(tracker.poll([pad(0, [12]), pad(1)])).toEqual([]);
    // A second pad can drive the same menu; unwatched buttons are ignored.
    expect(tracker.poll([pad(0), pad(1, [15])])).toEqual([{ padIndex: 1, button: 15 }]);
    expect(tracker.poll([pad(0, [2]), pad(1)])).toEqual([]); // button 2 not watched
    // Disconnect and reconnect with a button held: reconnect is a new baseline.
    expect(tracker.poll([pad(0, [1], false), pad(1)])).toEqual([]);
    expect(tracker.poll([pad(0, [1], true), pad(1)])).toEqual([]);
    tracker.poll([pad(0), pad(1)]);
    expect(tracker.poll([pad(0, [1]), pad(1)])).toEqual([{ padIndex: 0, button: 1 }]);
  });
});
