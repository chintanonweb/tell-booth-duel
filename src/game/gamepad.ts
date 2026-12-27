import type { Action } from './types';

/**
 * Two-controller support for the booth build. Pure and testable: the browser's
 * `navigator.getGamepads()` snapshot is passed in, seat assignments and press edges come out.
 *
 * Face-button layout (standard gamepad mapping, Xbox letters shown on screen):
 *   A (bottom, button 0) = STRIKE
 *   B (right,  button 1) = CHARGE
 *   X (left,   button 2) = GUARD
 *   Y (top)              = unused
 * P1 uses the lowest-index connected pad (pad 1), P2 the next one (pad 2).
 */

export type GamepadSeat = 0 | 1;

export interface GamepadButtonLike {
  pressed?: boolean;
  value?: number;
}

export interface GamepadLike {
  index: number;
  id?: string;
  connected?: boolean;
  mapping?: string;
  buttons?: ArrayLike<GamepadButtonLike | null | undefined>;
}

export interface PadAssignments {
  p1: number | null;
  p2: number | null;
}

export interface GamepadPress {
  seat: GamepadSeat;
  action: Action;
}

export interface GamepadPollResult {
  assignments: PadAssignments;
  presses: GamepadPress[];
  connected: [boolean, boolean];
  /** True when a seat gained or lost its pad on this poll. */
  changed: boolean;
}

export const GAMEPAD_PRESS_THRESHOLD = 0.5;

/** The three mapped face buttons, in standard gamepad button-index order. */
export const PAD_BUTTONS: ReadonlyArray<{ button: number; action: Action; glyph: 'A' | 'B' | 'X'; where: string }> = [
  { button: 0, action: 'STRIKE', glyph: 'A', where: 'bottom face button' },
  { button: 1, action: 'CHARGE', glyph: 'B', where: 'right face button' },
  { button: 2, action: 'GUARD', glyph: 'X', where: 'left face button' },
];

export function buttonDown(button: GamepadButtonLike | null | undefined): boolean {
  if (!button) return false;
  return Boolean(button.pressed) || (typeof button.value === 'number' && button.value >= GAMEPAD_PRESS_THRESHOLD);
}

export interface GamepadTracker {
  readonly assignments: PadAssignments;
  poll(pads: ReadonlyArray<GamepadLike | null | undefined>): GamepadPollResult;
  reset(): void;
}

/**
 * Stateful-but-pure tracker: feed it `navigator.getGamepads()` snapshots, get seat assignments
 * and button press edges. Handles connect, disconnect and reconnect mid-match:
 * - an existing seat keeps its pad while that pad stays connected;
 * - a free seat takes the lowest-index unassigned connected pad (so P1 is pad 1, P2 pad 2);
 * - a reconnecting pad fills a free seat again;
 * - a newly seen pad never fires a press for a button that was already held on first sight.
 */
export function createGamepadTracker(): GamepadTracker {
  let assignments: PadAssignments = { p1: null, p2: null };
  let previous = new Map<number, boolean[]>();

  const poll = (pads: ReadonlyArray<GamepadLike | null | undefined>): GamepadPollResult => {
    const byIndex = new Map<number, GamepadLike>();
    for (const pad of pads ?? []) {
      if (!pad || pad.connected === false || typeof pad.index !== 'number') continue;
      if (!byIndex.has(pad.index)) byIndex.set(pad.index, pad);
    }

    const next: PadAssignments = {
      p1: assignments.p1 !== null && byIndex.has(assignments.p1) ? assignments.p1 : null,
      p2: assignments.p2 !== null && byIndex.has(assignments.p2) ? assignments.p2 : null,
    };
    const used = new Set<number>();
    if (next.p1 !== null) used.add(next.p1);
    if (next.p2 !== null) used.add(next.p2);
    const free = [...byIndex.keys()].sort((a, b) => a - b).filter((index) => !used.has(index));
    if (next.p1 === null && free.length > 0) next.p1 = free.shift() ?? null;
    if (next.p2 === null && free.length > 0) next.p2 = free.shift() ?? null;

    const changed = next.p1 !== assignments.p1 || next.p2 !== assignments.p2;
    assignments = next;

    const presses: GamepadPress[] = [];
    const nextPrevious = new Map<number, boolean[]>();
    for (const seat of [0, 1] as const) {
      const index = seat === 0 ? assignments.p1 : assignments.p2;
      if (index === null) continue;
      const pad = byIndex.get(index);
      if (!pad) continue;
      const states = PAD_BUTTONS.map(({ button }) => buttonDown(pad.buttons?.[button]));
      const before = previous.get(index);
      nextPrevious.set(index, states);
      if (!before) continue; // first sight of this pad: record a baseline, never fire a press
      for (let i = 0; i < PAD_BUTTONS.length; i += 1) {
        if (states[i] && !before[i]) presses.push({ seat, action: PAD_BUTTONS[i]!.action });
      }
    }
    previous = nextPrevious;

    return {
      assignments: { ...assignments },
      presses,
      connected: [assignments.p1 !== null, assignments.p2 !== null],
      changed,
    };
  };

  return {
    get assignments() {
      return { ...assignments };
    },
    poll,
    reset() {
      assignments = { p1: null, p2: null };
      previous = new Map();
    },
  };
}

export interface NavigatorPadsLike {
  getGamepads?: () => ArrayLike<GamepadLike | null> | null;
}

/** Read the connected pads from a navigator-like object. Never throws (missing API → empty list). */
export function readNavigatorGamepads(nav?: NavigatorPadsLike | null): GamepadLike[] {
  try {
    const source =
      nav ??
      (typeof navigator !== 'undefined'
        ? (navigator as unknown as NavigatorPadsLike)
        : null);
    const list = source?.getGamepads?.();
    if (!list) return [];
    const out: GamepadLike[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const pad = list[i];
      if (pad && pad.connected !== false) out.push(pad);
    }
    return out;
  } catch {
    return [];
  }
}

/** Friendly label for a connected pad, e.g. "Xbox Wireless Controller". */
export function shortPadName(id: string | null | undefined): string {
  if (!id) return 'Controller';
  const cleaned = id.replace(/\(.*?\)/g, '').replace(/vendor:\s*[0-9a-f]+/gi, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 32) : 'Controller';
}

export interface PadButtonPress {
  padIndex: number;
  button: number;
}

/**
 * Edge tracker for arbitrary face/D-pad buttons on any connected pad (used by menu screens and
 * the result-panel initials picker). Independent from seat assignment; any pad can drive it.
 */
export function createPadButtonTracker(watch: readonly number[]): { poll(pads: ReadonlyArray<GamepadLike | null | undefined>): PadButtonPress[] } {
  const watched = [...new Set(watch)];
  let previous = new Map<number, boolean[]>();
  return {
    poll(pads) {
      const byIndex = new Map<number, GamepadLike>();
      for (const pad of pads ?? []) {
        if (!pad || pad.connected === false || typeof pad.index !== 'number') continue;
        if (!byIndex.has(pad.index)) byIndex.set(pad.index, pad);
      }
      const events: PadButtonPress[] = [];
      const next = new Map<number, boolean[]>();
      for (const [index, pad] of byIndex) {
        const states = watched.map((button) => buttonDown(pad.buttons?.[button]));
        const before = previous.get(index);
        next.set(index, states);
        if (!before) continue;
        for (let i = 0; i < watched.length; i += 1) {
          if (states[i] && !before[i]) events.push({ padIndex: index, button: watched[i] as number });
        }
      }
      previous = next;
      return events;
    },
  };
}
