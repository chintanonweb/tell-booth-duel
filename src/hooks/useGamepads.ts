import { useEffect, useRef, useState } from 'react';
import type { Action } from '../game/types';
import { createGamepadTracker, readNavigatorGamepads, type GamepadSeat } from '../game/gamepad';

export interface GamepadStatus {
  /** True while a pad is assigned to P1 / P2. */
  p1: boolean;
  p2: boolean;
  p1Id: string | null;
  p2Id: string | null;
}

const OFFLINE: GamepadStatus = { p1: false, p2: false, p1Id: null, p2Id: null };

/**
 * Polls `navigator.getGamepads()` every animation frame for the whole life of a screen, so
 * connect / disconnect / reconnect is picked up even outside the choose phase.
 * Button presses only fire `onAction` while `enabled` is true (choose phase, live round);
 * the tracker keeps tracking edges while disabled so holding a button never buffers a pick.
 */
export function useGamepads({
  enabled,
  onAction,
}: {
  enabled: boolean;
  onAction: (seat: GamepadSeat, action: Action) => void;
}): GamepadStatus {
  const [status, setStatus] = useState<GamepadStatus>(OFFLINE);
  const statusRef = useRef<GamepadStatus>(OFFLINE);
  const actionRef = useRef(onAction);
  const enabledRef = useRef(enabled);
  actionRef.current = onAction;
  enabledRef.current = enabled;

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return undefined;
    const tracker = createGamepadTracker();
    let raf = 0;
    let stopped = false;

    const sample = () => {
      const pads = readNavigatorGamepads();
      const result = tracker.poll(pads);
      const idOf = (index: number | null): string | null =>
        index === null ? null : (pads.find((p) => p.index === index)?.id ?? null);
      const next: GamepadStatus = {
        p1: result.connected[0],
        p2: result.connected[1],
        p1Id: idOf(result.assignments.p1),
        p2Id: idOf(result.assignments.p2),
      };
      const prev = statusRef.current;
      if (prev.p1 !== next.p1 || prev.p2 !== next.p2 || prev.p1Id !== next.p1Id || prev.p2Id !== next.p2Id) {
        statusRef.current = next;
        setStatus(next);
      }
      if (enabledRef.current) {
        for (const press of result.presses) actionRef.current(press.seat, press.action);
      }
    };

    const loop = () => {
      if (stopped) return;
      sample();
      raf = requestAnimationFrame(loop);
    };

    const onHotplug = () => sample();
    window.addEventListener('gamepadconnected', onHotplug);
    window.addEventListener('gamepaddisconnected', onHotplug);
    raf = requestAnimationFrame(loop);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', onHotplug);
      window.removeEventListener('gamepaddisconnected', onHotplug);
    };
  }, []);

  return status;
}
