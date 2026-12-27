import { describe, expect, it } from 'vitest';
import {
  beats,
  counterOf,
  preyOf,
  actionAt,
  actionIndex,
  isAction,
  keyToAction,
  roundOutcomeText,
  shortOutcomeLabel,
  ACTIONS,
  ACTION_META,
} from './rules';
import type { Action } from './types';

describe('dominance cycle', () => {
  it('STRIKE beats CHARGE, CHARGE beats GUARD, GUARD beats STRIKE', () => {
    expect(beats('STRIKE', 'CHARGE')).toBe(true);
    expect(beats('CHARGE', 'GUARD')).toBe(true);
    expect(beats('GUARD', 'STRIKE')).toBe(true);
  });

  it('never lets a move beat itself or its predator', () => {
    for (const a of ACTIONS) {
      expect(beats(a, a)).toBe(false);
      expect(beats(a, preyOf(a))).toBe(true);
      expect(beats(a, counterOf(a))).toBe(false);
      expect(beats(counterOf(a), a)).toBe(true);
    }
  });

  it('counterOf is the inverse of preyOf and is an involution-free 3-cycle', () => {
    for (const a of ACTIONS) {
      expect(counterOf(preyOf(a))).toBe(a);
      expect(preyOf(counterOf(a))).toBe(a);
      expect(counterOf(counterOf(counterOf(a)))).toBe(a);
      expect(ACTION_META[a].beats).toBe(preyOf(a));
      expect(ACTION_META[a].losesTo).toBe(counterOf(a));
    }
  });

  it('index helpers are consistent', () => {
    expect(ACTIONS.map(actionIndex)).toEqual([0, 1, 2]);
    expect(actionAt(3)).toBe('STRIKE');
    expect(actionAt(-1)).toBe('GUARD');
    expect(isAction('STRIKE')).toBe(true);
    expect(isAction('strike')).toBe(false);
    expect(isAction(null)).toBe(false);
  });
});

describe('key mapping', () => {
  it('maps P1 A/S/D and P2 J/K/L in action order', () => {
    expect(keyToAction('KeyA', 0)).toBe('STRIKE');
    expect(keyToAction('KeyS', 0)).toBe('CHARGE');
    expect(keyToAction('KeyD', 0)).toBe('GUARD');
    expect(keyToAction('KeyJ', 1)).toBe('STRIKE');
    expect(keyToAction('KeyK', 1)).toBe('CHARGE');
    expect(keyToAction('KeyL', 1)).toBe('GUARD');
  });

  it('does not let one player use the other player keys in duel mode', () => {
    expect(keyToAction('KeyJ', 0)).toBeNull();
    expect(keyToAction('KeyA', 1)).toBeNull();
  });

  it('solo mode accepts both sides plus 1/2/3', () => {
    expect(keyToAction('KeyA', 0, true)).toBe('STRIKE');
    expect(keyToAction('KeyL', 1, true)).toBe('GUARD');
    expect(keyToAction('Digit2', 1, true)).toBe('CHARGE');
    expect(keyToAction('KeyQ', 0, true)).toBeNull();
  });
});

describe('outcome copy', () => {
  it('produces readable callouts for every outcome', () => {
    expect(roundOutcomeText('CLASH', 0)).toContain('CLASH');
    expect(roundOutcomeText('WIN', 1)).toContain('+1');
    expect(roundOutcomeText('TELL', 2)).toContain('TELL');
    expect(roundOutcomeText('READ', 1)).toContain('READ');
    expect(shortOutcomeLabel('READ', 2)).toBe('READ! P2 +2');
    expect(shortOutcomeLabel('TELL', 1)).toBe('TELL! P1 +2');
    expect(shortOutcomeLabel('WIN', 2, 1)).toBe('P2 +1');
  });
});

describe('type-level sanity', () => {
  it('all actions are covered by metadata', () => {
    for (const a of ACTIONS) {
      const meta = ACTION_META[a as Action];
      expect(meta.label).toBe(a);
      expect(meta.blurb.length).toBeGreaterThan(5);
    }
  });
});
