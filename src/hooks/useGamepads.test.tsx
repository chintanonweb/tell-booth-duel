import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GamepadLike } from '../game/gamepad';
import type { Action } from '../game/types';
import { useGamepads } from './useGamepads';
import type { GamepadSeat } from '../game/gamepad';

function makePad(index: number, held: number[] = [], overrides: Partial<GamepadLike> = {}): GamepadLike {
  return {
    index,
    id: `Pad ${index}`,
    connected: true,
    mapping: 'standard',
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })),
    ...overrides,
  };
}

const originalRequestAnimationFrame = window.requestAnimationFrame;
const originalCancelAnimationFrame = window.cancelAnimationFrame;
const originalGetGamepads = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');

let nextFrameId = 0;
let frameQueue = new Map<number, FrameRequestCallback>();
let requestFrame: ReturnType<typeof vi.fn<(callback: FrameRequestCallback) => number>>;
let cancelFrame: ReturnType<typeof vi.fn<(id: number) => void>>;

let pads: GamepadLike[] = [];
let getGamepads: ReturnType<typeof vi.fn<() => Gamepad[]>>;

function flushFrame(): void {
  const pending = [...frameQueue.values()];
  frameQueue.clear();
  const timestamp = performance.now();
  for (const callback of pending) callback(timestamp);
}

function setPads(next: GamepadLike[]): void {
  pads = next;
}

function tick(): void {
  act(() => {
    flushFrame();
  });
}

function hotplug(type: 'gamepadconnected' | 'gamepaddisconnected'): void {
  act(() => {
    window.dispatchEvent(new Event(type));
  });
}

beforeEach(() => {
  nextFrameId = 0;
  frameQueue = new Map();
  requestFrame = vi.fn((callback: FrameRequestCallback) => {
    nextFrameId += 1;
    frameQueue.set(nextFrameId, callback);
    return nextFrameId;
  });
  cancelFrame = vi.fn((id: number) => {
    frameQueue.delete(id);
  });
  window.requestAnimationFrame = requestFrame as unknown as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = cancelFrame as unknown as typeof window.cancelAnimationFrame;

  pads = [];
  getGamepads = vi.fn(() => pads as unknown as Gamepad[]);
  Object.defineProperty(navigator, 'getGamepads', { value: getGamepads, configurable: true, writable: true });
});

afterEach(() => {
  frameQueue.clear();
  window.requestAnimationFrame = originalRequestAnimationFrame;
  window.cancelAnimationFrame = originalCancelAnimationFrame;
  if (originalGetGamepads) Object.defineProperty(navigator, 'getGamepads', originalGetGamepads);
  else Reflect.deleteProperty(navigator, 'getGamepads');
});

describe('useGamepads', () => {
  it('starts offline and reports connected seats and ids as pads appear', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { result } = renderHook(() => useGamepads({ enabled: true, onAction }));

    expect(result.current).toEqual({ p1: false, p2: false, p1Id: null, p2Id: null });
    expect(frameQueue.size).toBe(1);
    expect(getGamepads).not.toHaveBeenCalled();

    setPads([makePad(0)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: false, p1Id: 'Pad 0', p2Id: null });
    expect(getGamepads).toHaveBeenCalledTimes(1);
    expect(frameQueue.size).toBe(1);

    setPads([makePad(0), makePad(1)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: true, p1Id: 'Pad 0', p2Id: 'Pad 1' });
    expect(getGamepads).toHaveBeenCalledTimes(2);

    // Steady state does not needlessly reschedule extra loops.
    expect(frameQueue.size).toBe(1);
  });

  it('calls onAction on press edges for both seats, not while held, and again after release', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { result } = renderHook(() => useGamepads({ enabled: true, onAction }));

    setPads([makePad(0), makePad(1)]);
    tick();
    expect(result.current).toMatchObject({ p1: true, p2: true });

    // P1 presses A (button 0) -> STRIKE.
    setPads([makePad(0, [0]), makePad(1)]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenLastCalledWith(0, 'STRIKE');

    // Holding the button across frames does not repeat.
    tick();
    tick();
    expect(onAction).toHaveBeenCalledTimes(1);

    // P2 presses X (button 2) while P1 still holds A -> only GUARD for seat 1.
    setPads([makePad(0, [0]), makePad(1, [2])]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(2);
    expect(onAction).toHaveBeenLastCalledWith(1, 'GUARD');

    // Hold everything: no repeats.
    tick();
    expect(onAction).toHaveBeenCalledTimes(2);

    // Release both, then P1 presses A again -> fires again.
    setPads([makePad(0), makePad(1)]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(2);

    setPads([makePad(0, [0]), makePad(1)]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(3);
    expect(onAction).toHaveBeenLastCalledWith(0, 'STRIKE');
  });

  it('ignores presses while disabled and does not buffer a button held across enable', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { rerender } = renderHook(
      ({ enabled, handler }: { enabled: boolean; handler: (seat: GamepadSeat, action: Action) => void }) =>
        useGamepads({ enabled, onAction: handler }),
      { initialProps: { enabled: false, handler: onAction } },
    );

    setPads([makePad(0), makePad(1)]);
    tick();

    // Press while disabled: tracker sees the edge, but onAction is not called.
    setPads([makePad(0, [0]), makePad(1)]);
    tick();
    expect(onAction).not.toHaveBeenCalled();

    // Button is still held when the hook becomes enabled: no buffered press.
    rerender({ enabled: true, handler: onAction });
    tick();
    tick();
    expect(onAction).not.toHaveBeenCalled();

    // Release, then press: now it fires.
    setPads([makePad(0), makePad(1)]);
    tick();
    expect(onAction).not.toHaveBeenCalled();

    setPads([makePad(0, [0]), makePad(1)]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenLastCalledWith(0, 'STRIKE');

    // Disabling again suppresses new edges.
    setPads([makePad(0), makePad(1)]);
    tick();
    rerender({ enabled: false, handler: onAction });
    setPads([makePad(0), makePad(1, [1])]);
    tick();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('tracks P2 disconnect and reconnect through subsequent frames', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { result } = renderHook(() => useGamepads({ enabled: true, onAction }));

    setPads([makePad(0), makePad(1)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: true, p1Id: 'Pad 0', p2Id: 'Pad 1' });

    // Pad 1 disconnects (also test an entry marked connected: false).
    setPads([makePad(0), makePad(1, [], { connected: false })]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: false, p1Id: 'Pad 0', p2Id: null });

    // Pad 1 reconnects with connected: true -> P2 is restored.
    setPads([makePad(0), makePad(1)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: true, p1Id: 'Pad 0', p2Id: 'Pad 1' });

    // Disconnect by omission from the snapshot.
    setPads([makePad(0)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: false, p1Id: 'Pad 0', p2Id: null });

    // Reconnect again.
    setPads([makePad(0), makePad(1)]);
    tick();
    expect(result.current).toEqual({ p1: true, p2: true, p1Id: 'Pad 0', p2Id: 'Pad 1' });
  });

  it('samples on gamepadconnected and gamepaddisconnected window events without a rAF tick', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { result } = renderHook(() => useGamepads({ enabled: true, onAction }));

    setPads([makePad(0)]);
    hotplug('gamepadconnected');
    expect(result.current).toEqual({ p1: true, p2: false, p1Id: 'Pad 0', p2Id: null });
    expect(getGamepads).toHaveBeenCalledTimes(1);
    // The event handler sampled immediately; the frame loop is still pending, not duplicated.
    expect(frameQueue.size).toBe(1);

    setPads([makePad(0), makePad(1)]);
    hotplug('gamepadconnected');
    expect(result.current).toEqual({ p1: true, p2: true, p1Id: 'Pad 0', p2Id: 'Pad 1' });

    setPads([makePad(0)]);
    hotplug('gamepaddisconnected');
    expect(result.current).toEqual({ p1: true, p2: false, p1Id: 'Pad 0', p2Id: null });
  });

  it('uses the latest onAction callback without restarting the loop', () => {
    const first = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const second = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { rerender } = renderHook(
      ({ handler }: { handler: (seat: GamepadSeat, action: Action) => void }) =>
        useGamepads({ enabled: true, onAction: handler }),
      { initialProps: { handler: first } },
    );

    setPads([makePad(0)]);
    tick();
    expect(requestFrame).toHaveBeenCalledTimes(2);

    rerender({ handler: second });
    expect(requestFrame).toHaveBeenCalledTimes(2);
    expect(frameQueue.size).toBe(1);

    setPads([makePad(0, [0])]);
    tick();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenLastCalledWith(0, 'STRIKE');
    expect(requestFrame).toHaveBeenCalledTimes(3);
  });

  it('returns offline status without throwing when navigator.getGamepads is missing', () => {
    Reflect.deleteProperty(navigator, 'getGamepads');
    expect('getGamepads' in navigator).toBe(false);

    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    let hook: ReturnType<typeof renderHook<ReturnType<typeof useGamepads>, unknown>> | undefined;
    expect(() => {
      hook = renderHook(() => useGamepads({ enabled: true, onAction }));
    }).not.toThrow();

    expect(hook?.result.current).toEqual({ p1: false, p2: false, p1Id: null, p2Id: null });
    expect(requestFrame).not.toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);
    expect(getGamepads).not.toHaveBeenCalled();

    // Hotplug events are harmless without the API too.
    expect(() => hotplug('gamepadconnected')).not.toThrow();
    expect(() => hotplug('gamepaddisconnected')).not.toThrow();
    expect(hook?.result.current).toEqual({ p1: false, p2: false, p1Id: null, p2Id: null });
    expect(onAction).not.toHaveBeenCalled();
  });

  it('cancels the animation frame and stops sampling after unmount', () => {
    const onAction = vi.fn((_seat: GamepadSeat, _action: Action) => {});
    const { result, unmount } = renderHook(() => useGamepads({ enabled: true, onAction }));

    setPads([makePad(0)]);
    tick();
    expect(result.current.p1).toBe(true);
    expect(frameQueue.size).toBe(1);

    getGamepads.mockClear();
    unmount();

    expect(cancelFrame).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);

    // Nothing queued can run again.
    tick();
    hotplug('gamepadconnected');
    hotplug('gamepaddisconnected');
    expect(getGamepads).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
  });
});
