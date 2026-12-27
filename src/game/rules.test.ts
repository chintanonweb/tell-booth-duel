import { describe, expect, it } from 'vitest';
import {
  winsAgainst,
  counterOf,
  preyOf,
  actionAt,
  actionIndex,
  isAction,
  keyToAction,
  verbSentence,
  outcomeVerbSentence,
  roundOutcomeText,
  shortOutcomeLabel,
  ACTIONS,
  ACTION_META,
  MOVE_VERBS,
  VERB_LINES,
} from './rules';
import type { Action } from './types';

describe('dominance cycle', () => {
  it('STRIKE interrupts CHARGE, CHARGE breaks GUARD, GUARD blocks STRIKE', () => {
    expect(winsAgainst('STRIKE', 'CHARGE')).toBe(true);
    expect(winsAgainst('CHARGE', 'GUARD')).toBe(true);
    expect(winsAgainst('GUARD', 'STRIKE')).toBe(true);
  });

  it('never lets a move beat itself or its predator', () => {
    for (const a of ACTIONS) {
      expect(winsAgainst(a, a)).toBe(false);
      expect(winsAgainst(a, preyOf(a))).toBe(true);
      expect(winsAgainst(a, counterOf(a))).toBe(false);
      expect(winsAgainst(counterOf(a), a)).toBe(true);
    }
  });

  it('counterOf is the inverse of preyOf and is an involution-free 3-cycle', () => {
    for (const a of ACTIONS) {
      expect(counterOf(preyOf(a))).toBe(a);
      expect(preyOf(counterOf(a))).toBe(a);
      expect(counterOf(counterOf(counterOf(a)))).toBe(a);
      expect(ACTION_META[a].overcomes).toBe(preyOf(a));
      expect(ACTION_META[a].overcomeBy).toBe(counterOf(a));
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

describe('move verbs', () => {
  it('MOVE_VERBS is exactly interrupts / breaks / blocks', () => {
    expect(MOVE_VERBS).toEqual({
      STRIKE: 'interrupts',
      CHARGE: 'breaks',
      GUARD: 'blocks',
    });
    expect(Object.keys(MOVE_VERBS).sort()).toEqual([...ACTIONS].sort());
  });

  it('every ACTION_META entry carries its verb, its prey and its counter', () => {
    for (const a of ACTIONS) {
      const meta = ACTION_META[a];
      expect(meta.action).toBe(a);
      expect(meta.label).toBe(a);
      expect(meta.verb).toBe(MOVE_VERBS[a]);
      expect(meta.overcomes).toBe(preyOf(a));
      expect(meta.overcomeBy).toBe(counterOf(a));
      expect(winsAgainst(a, meta.overcomes)).toBe(true);
      expect(winsAgainst(a, meta.overcomeBy)).toBe(false);
    }
  });

  it('never uses the old generic "beats" wording in player-facing copy', () => {
    const copy = [
      ...Object.values(MOVE_VERBS),
      ...VERB_LINES,
      ...ACTIONS.flatMap((a) => [ACTION_META[a].verb, ACTION_META[a].blurb]),
      ...ACTIONS.flatMap((a) => [roundOutcomeText('WIN', a === 'STRIKE' ? 1 : 2), roundOutcomeText('READ', 1), roundOutcomeText('TELL', 2), shortOutcomeLabel('WIN', 1)]),
    ].join(' ');
    expect(copy).not.toMatch(/\bbeats?\b/i);
  });

  it('verbSentence joins the actor, its verb and the target', () => {
    expect(verbSentence('GUARD', 'STRIKE')).toBe('GUARD blocks STRIKE');
    expect(verbSentence('STRIKE', 'CHARGE')).toBe('STRIKE interrupts CHARGE');
    expect(verbSentence('CHARGE', 'GUARD')).toBe('CHARGE breaks GUARD');
  });

  it('VERB_LINES is the three verb lines in cycle order', () => {
    expect(VERB_LINES).toEqual([
      'STRIKE interrupts CHARGE',
      'CHARGE breaks GUARD',
      'GUARD blocks STRIKE',
    ]);
    expect(VERB_LINES).toEqual([
      verbSentence('STRIKE', 'CHARGE'),
      verbSentence('CHARGE', 'GUARD'),
      verbSentence('GUARD', 'STRIKE'),
    ]);
  });

  it('outcomeVerbSentence returns "Same move" for equal moves', () => {
    for (const a of ACTIONS) {
      expect(outcomeVerbSentence(a, a)).toBe('Same move');
    }
  });

  it('outcomeVerbSentence names the winner first regardless of argument order', () => {
    expect(outcomeVerbSentence('CHARGE', 'STRIKE')).toBe('STRIKE interrupts CHARGE');
    expect(outcomeVerbSentence('STRIKE', 'CHARGE')).toBe('STRIKE interrupts CHARGE');
    expect(outcomeVerbSentence('GUARD', 'CHARGE')).toBe('CHARGE breaks GUARD');
    expect(outcomeVerbSentence('CHARGE', 'GUARD')).toBe('CHARGE breaks GUARD');
    expect(outcomeVerbSentence('STRIKE', 'GUARD')).toBe('GUARD blocks STRIKE');
    expect(outcomeVerbSentence('GUARD', 'STRIKE')).toBe('GUARD blocks STRIKE');
  });

  it('outcomeVerbSentence agrees with verbSentence for every winning pair', () => {
    for (const a of ACTIONS) {
      for (const b of ACTIONS) {
        if (a === b) continue;
        const expected = winsAgainst(a, b) ? verbSentence(a, b) : verbSentence(b, a);
        expect(outcomeVerbSentence(a, b)).toBe(expected);
        expect(outcomeVerbSentence(a, b)).toBe(outcomeVerbSentence(b, a));
      }
    }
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
      expect(meta.colorVar).toBe(`--color-${a.toLowerCase()}`);
    }
  });
});
