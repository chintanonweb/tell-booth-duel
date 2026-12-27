import { describe, expect, it } from 'vitest';
import {
  INITIALS_ALPHABET,
  clearInitialSlot,
  slotsFromValue,
  stepInitialSlot,
  valueFromSlots,
  type InitialsSlots,
} from './initials';

describe('controller initials picker', () => {
  it('maps between initials strings and three slots', () => {
    expect(slotsFromValue('')).toEqual(['', '', '']);
    expect(slotsFromValue('a-c-e!')).toEqual(['A', 'C', 'E']);
    expect(slotsFromValue('BOB99')).toEqual(['B', 'O', 'B']);
    expect(valueFromSlots(['J', 'O', 'N'])).toBe('JON');
    expect(valueFromSlots(['A', '', ''])).toBe('A');
    expect(valueFromSlots(['', '', ''])).toBe('');
  });

  it('cycles a slot up: blank, A..Z, 0..9, blank', () => {
    const empty: InitialsSlots = ['', '', ''];
    let slots = stepInitialSlot(empty, 0, 1);
    expect(slots).toEqual(['A', '', '']);
    slots = stepInitialSlot(slots, 0, 1);
    expect(slots[0]).toBe('B');
    slots = stepInitialSlot(['9', '', ''], 0, 1);
    expect(slots[0]).toBe('');
    expect(INITIALS_ALPHABET[0]).toBe('');
    expect(INITIALS_ALPHABET[INITIALS_ALPHABET.length - 1]).toBe('9');
  });

  it('cycles a slot down and wraps from blank to 9', () => {
    expect(stepInitialSlot(['', '', ''], 1, -1)[1]).toBe('9');
    expect(stepInitialSlot(['', 'A', ''], 1, -1)[1]).toBe('');
    expect(stepInitialSlot(['', 'C', ''], 1, -1)[1]).toBe('B');
  });

  it('only changes the selected slot and clears one slot', () => {
    const base: InitialsSlots = ['A', 'C', 'E'];
    const next = stepInitialSlot(base, 1, 1);
    expect(next).toEqual(['A', 'D', 'E']);
    expect(base).toEqual(['A', 'C', 'E']);
    expect(clearInitialSlot(base, 0)).toEqual(['', 'C', 'E']);
  });
});
