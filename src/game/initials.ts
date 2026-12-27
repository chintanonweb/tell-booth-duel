/** Controller initials picker helpers: 3 slots per player, blank or A–Z then 0–9. */

export const INITIALS_ALPHABET: readonly string[] = [
  '',
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  ...'0123456789'.split(''),
];

export type InitialsSlots = [string, string, string];

export function slotsFromValue(value: string): InitialsSlots {
  const chars = value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .split('');
  return [chars[0] ?? '', chars[1] ?? '', chars[2] ?? ''];
}

export function valueFromSlots(slots: InitialsSlots): string {
  return slots.join('');
}

/** Cycle one slot by +1 (up) or -1 (down), wrapping through blank, A–Z, 0–9. */
export function stepInitialSlot(slots: InitialsSlots, index: number, delta: 1 | -1): InitialsSlots {
  const current = slots[index] ?? '';
  const position = Math.max(0, INITIALS_ALPHABET.indexOf(current));
  const next = INITIALS_ALPHABET[(position + delta + INITIALS_ALPHABET.length) % INITIALS_ALPHABET.length] ?? '';
  const copy: InitialsSlots = [slots[0], slots[1], slots[2]];
  copy[index] = next;
  return copy;
}

export function clearInitialSlot(slots: InitialsSlots, index: number): InitialsSlots {
  const copy: InitialsSlots = [slots[0], slots[1], slots[2]];
  copy[index] = '';
  return copy;
}

/** Button numbers watched on the result panel: A, B, X plus D-pad up/down/left/right. */
export const RESULT_PAD_BUTTONS = [0, 1, 2, 12, 13, 14, 15] as const;
export const PAD_DPAD = { up: 12, down: 13, left: 14, right: 15 } as const;
