import type { Action, PlayerIndex, RoundOutcome } from './types';

/** Index order is the dominance cycle order: 0 STRIKE, 1 CHARGE, 2 GUARD. */
export const ACTIONS: readonly Action[] = ['STRIKE', 'CHARGE', 'GUARD'] as const;

/**
 * The three verbs that explain why a move wins.
 * STRIKE interrupts CHARGE, CHARGE breaks GUARD, GUARD blocks STRIKE.
 * These replace the generic word "beats" everywhere the player can see or hear it.
 */
export const MOVE_VERBS: Record<Action, string> = {
  STRIKE: 'interrupts',
  CHARGE: 'breaks',
  GUARD: 'blocks',
};

export function actionIndex(action: Action): 0 | 1 | 2 {
  switch (action) {
    case 'STRIKE':
      return 0;
    case 'CHARGE':
      return 1;
    case 'GUARD':
      return 2;
  }
}

export function actionAt(index: number): Action {
  return ACTIONS[((index % 3) + 3) % 3] as Action;
}

export function isAction(value: unknown): value is Action {
  return value === 'STRIKE' || value === 'CHARGE' || value === 'GUARD';
}

/**
 * STRIKE interrupts CHARGE, CHARGE breaks GUARD, GUARD blocks STRIKE.
 * With a=STRIKE(0), b=CHARGE(1): (1-0)%3 === 1 -> true.
 */
export function winsAgainst(a: Action, b: Action): boolean {
  return (actionIndex(b) - actionIndex(a) + 3) % 3 === 1;
}

/** The action that counters `action`: counterOf(STRIKE)=GUARD, counterOf(CHARGE)=STRIKE, counterOf(GUARD)=CHARGE. */
export function counterOf(action: Action): Action {
  return actionAt(actionIndex(action) + 2);
}

/** The action that `action` overcomes: preyOf(STRIKE)=CHARGE, preyOf(CHARGE)=GUARD, preyOf(GUARD)=STRIKE. */
export function preyOf(action: Action): Action {
  return actionAt(actionIndex(action) + 1);
}

export interface ActionMeta {
  action: Action;
  label: string;
  /** The verb this move performs on the move it defeats. */
  verb: string;
  blurb: string;
  /** The move this action defeats. */
  overcomes: Action;
  /** The move that defeats this action. */
  overcomeBy: Action;
  /** Tailwind-independent CSS variable name for the move color. */
  colorVar: string;
}

export const ACTION_META: Record<Action, ActionMeta> = {
  STRIKE: {
    action: 'STRIKE',
    label: 'STRIKE',
    verb: 'interrupts',
    blurb: 'Interrupts a CHARGE before it lands.',
    overcomes: 'CHARGE',
    overcomeBy: 'GUARD',
    colorVar: '--color-strike',
  },
  CHARGE: {
    action: 'CHARGE',
    label: 'CHARGE',
    verb: 'breaks',
    blurb: 'Breaks through a GUARD.',
    overcomes: 'GUARD',
    overcomeBy: 'STRIKE',
    colorVar: '--color-charge',
  },
  GUARD: {
    action: 'GUARD',
    label: 'GUARD',
    verb: 'blocks',
    blurb: 'Blocks a STRIKE.',
    overcomes: 'STRIKE',
    overcomeBy: 'CHARGE',
    colorVar: '--color-guard',
  },
};

/** Sentence fragment for the move that wins: e.g. "GUARD blocks STRIKE". */
export function verbSentence(actor: Action, target: Action): string {
  return `${actor} ${MOVE_VERBS[actor]} ${target}`;
}

/** Verb sentence for any two different moves, naming the winner first. Equal moves return a clash phrase. */
export function outcomeVerbSentence(a: Action, b: Action): string {
  if (a === b) return 'Same move';
  return winsAgainst(a, b) ? verbSentence(a, b) : verbSentence(b, a);
}

/** All three verb lines in cycle order. */
export const VERB_LINES: readonly string[] = [
  verbSentence('STRIKE', 'CHARGE'),
  verbSentence('CHARGE', 'GUARD'),
  verbSentence('GUARD', 'STRIKE'),
] as const;

export function roundOutcomeText(outcome: RoundOutcome, winner: 0 | 1 | 2, points?: number): string {
  if (outcome === 'CLASH' || winner === 0) return 'CLASH — no points';
  const who = winner === 1 ? 'P1' : 'P2';
  switch (outcome) {
    case 'TELL':
      return `TELL! ${who} repeated the armed move — +2`;
    case 'READ':
      return `READ! ${who} caught the repeat — +2`;
    case 'WIN':
      return `${who} takes the round — +${points ?? 1}`;
  }
}

export function shortOutcomeLabel(outcome: RoundOutcome, winner: 0 | 1 | 2, points = 1): string {
  if (outcome === 'CLASH' || winner === 0) return 'CLASH';
  const who = winner === 1 ? 'P1' : 'P2';
  if (outcome === 'TELL') return `TELL! ${who} +2`;
  if (outcome === 'READ') return `READ! ${who} +2`;
  return `${who} +${points}`;
}

export interface KeyHint {
  key: string;
  code: string;
  action: Action;
}

/** P1: A/S/D, P2: J/K/L in action order STRIKE, CHARGE, GUARD. */
export const P1_KEYS: readonly KeyHint[] = [
  { key: 'A', code: 'KeyA', action: 'STRIKE' },
  { key: 'S', code: 'KeyS', action: 'CHARGE' },
  { key: 'D', code: 'KeyD', action: 'GUARD' },
];

export const P2_KEYS: readonly KeyHint[] = [
  { key: 'J', code: 'KeyJ', action: 'STRIKE' },
  { key: 'K', code: 'KeyK', action: 'CHARGE' },
  { key: 'L', code: 'KeyL', action: 'GUARD' },
];

export function keyToAction(code: string, player: PlayerIndex, solo = false): Action | null {
  for (const hint of P1_KEYS) if (hint.code === code && (player === 0 || solo)) return hint.action;
  for (const hint of P2_KEYS) if (hint.code === code && (player === 1 || solo)) return hint.action;
  if (solo) {
    if (code === 'Digit1') return 'STRIKE';
    if (code === 'Digit2') return 'CHARGE';
    if (code === 'Digit3') return 'GUARD';
  }
  return null;
}
