/** Core domain types for TELL. No DOM, no I/O: safe to import anywhere. */

export type Action = 'STRIKE' | 'CHARGE' | 'GUARD';
export type PlayerIndex = 0 | 1;

/** choose = picking, locked = both picked, waiting for the reveal beat, reveal = showing the round, ended. */
export type Phase = 'choose' | 'locked' | 'reveal' | 'ended';

/** WIN = normal +1, TELL = armed player repeated and won (+2), READ = opponent caught the repeat (+2), CLASH = tie. */
export type RoundOutcome = 'WIN' | 'TELL' | 'READ' | 'CLASH';

/** 0 = no winner yet, 1 = Player 1, 2 = Player 2, 3 = draw. */
export type Winner = 0 | 1 | 2 | 3;

export type BotId = 'ROOKIE' | 'ANALYST' | 'HOUSE';
export type Mode = 'duel' | 'ladder';

export interface StageInfo {
  /** 0-based stage index in the ladder. */
  index: number;
  bot: BotId;
  label: string;
}

export interface MatchConfig {
  mode: Mode;
  /** Points needed to win (duel: 5, ladder stages: 2 / 3 / 4). */
  target: number;
  /** Overall time cap in milliseconds. Rounds in progress when the cap hits are completed. */
  timeCapMs: number;
  /**
   * Time each round stays open for choosing, in ms: [round 1, round 2, round 3+].
   * The last value repeats for every later round (including sudden death).
   */
  chooseMsByRound: readonly number[];
  /** Anticipation beat after both players are locked, before the reveal. */
  lockBeatMs: number;
  /** Duration of the reveal phase. */
  revealMs: number;
  /** Maximum sudden-death rounds before the match is declared a draw. */
  suddenMaxRounds: number;
  /** Set only for ladder stages. */
  stage?: StageInfo;
}

export interface RoundRecord {
  round: number;
  p1: Action;
  p2: Action;
  outcome: RoundOutcome;
  /** 1 = P1 won the round, 2 = P2 won the round, 0 = clash. In sudden death this is also the match winner. */
  winner: 0 | 1 | 2;
  /** Points awarded to [P1, P2] by this round. */
  points: [number, number];
  /** Armed actions at the start of this round. At most one is non-null. */
  armedBefore: [Action | null, Action | null];
  /** True where a player ran out of time and automatically played their previous action (or GUARD). */
  auto: [boolean, boolean];
  sudden: boolean;
}

export interface MatchState {
  config: MatchConfig;
  phase: Phase;
  /** 1-based round number. */
  round: number;
  /** Total match time consumed across phases. */
  elapsedMs: number;
  chooseLeftMs: number;
  lockLeftMs: number;
  revealLeftMs: number;
  /** Current round's selections. null = not chosen yet. */
  choices: [Action | null, Action | null];
  locked: [boolean, boolean];
  scores: [number, number];
  /** Winning action from the previous decisive round (the armed TELL), or null. */
  armed: [Action | null, Action | null];
  /** Last action each player actually played (used to fill in a missing choice automatically). */
  last: [Action | null, Action | null];
  auto: [boolean, boolean];
  history: RoundRecord[];
  lastOutcome: RoundRecord | null;
  sudden: boolean;
  suddenRounds: number;
  winner: Winner;
}
