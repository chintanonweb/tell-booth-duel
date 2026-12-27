import type { Action, MatchState, RoundOutcome } from './types';
import { MOVE_VERBS, verbSentence } from './rules';

/**
 * Pure presentation helpers for the Paper Sky duel.
 * Everything here is deterministic: the same engine state renders the same poses, tokens and copy,
 * so the choreography is seek-safe (any reveal frame can be derived from revealLeftMs alone).
 */

export type FighterPose = 'idle' | 'locked' | 'strike' | 'charge' | 'guard' | 'hit' | 'win' | 'lost';

/** Face variants. X eyes are reserved for `lost` — the final match loss only. */
export type FighterFace = 'calm' | 'focused' | 'fierce' | 'dizzy' | 'happy' | 'x';

export type RevealBannerKind = 'read' | 'tell' | 'win' | 'clash';
export type RevealFlash = 'none' | 'read' | 'tell';
export type ArmedTokenPhase = 'armed' | 'landed' | 'new' | 'shatter';
export type FighterId = 'nimbus' | 'ember';
export type FighterSide = 'p1' | 'p2';

export interface FighterIdentity {
  id: FighterId;
  /** Creature name shown on the plaque and in win banners. */
  name: string;
  /** Seat label shown on the plaque. */
  player: string;
  /** Short seat label for touch pads. */
  short: string;
  side: FighterSide;
  tone: 'p1' | 'p2';
  keys: Record<Action, string>;
}

/** NIMBUS (P1, blue cloud creature) and EMBER (P2, coral sun-fox). */
export const FIGHTERS: readonly [FighterIdentity, FighterIdentity] = [
  {
    id: 'nimbus',
    name: 'NIMBUS',
    player: 'PLAYER 1',
    short: 'P1',
    side: 'p1',
    tone: 'p1',
    keys: { STRIKE: 'A', CHARGE: 'S', GUARD: 'D' },
  },
  {
    id: 'ember',
    name: 'EMBER',
    player: 'PLAYER 2',
    short: 'P2',
    side: 'p2',
    tone: 'p2',
    keys: { STRIKE: 'J', CHARGE: 'K', GUARD: 'L' },
  },
] as const;

export function fighterAt(player: 0 | 1): FighterIdentity {
  return FIGHTERS[player];
}

/** The pose a move is acted out with. */
export function poseForAction(action: Action): FighterPose {
  switch (action) {
    case 'STRIKE':
      return 'strike';
    case 'CHARGE':
      return 'charge';
    case 'GUARD':
      return 'guard';
  }
}

/**
 * Face for a pose. Only `lost` (the final match loss) gets X eyes.
 * A round loss uses the `hit` pose with dizzy spiral eyes.
 */
export function faceForPose(pose: FighterPose): FighterFace {
  switch (pose) {
    case 'idle':
      return 'calm';
    case 'locked':
      return 'focused';
    case 'strike':
    case 'charge':
    case 'guard':
      return 'fierce';
    case 'hit':
      return 'dizzy';
    case 'win':
      return 'happy';
    case 'lost':
      return 'x';
  }
}

/**
 * Poses while nothing is being revealed.
 * Both characters stay idle while picks are secret, and both take the identical locked pose
 * once both players are locked — independent of which moves were picked.
 */
export function getDuelPoses(state: MatchState): [FighterPose, FighterPose] {
  if (state.phase === 'locked') return ['locked', 'locked'];
  if (state.phase === 'reveal' && state.lastOutcome) return getRevealPlan(state).pose;
  return ['idle', 'idle'];
}

export interface RevealTiming {
  /** Impact lands (both moves act out, hit spark, READ/TELL hit-stop starts). */
  impactMs: number;
  /** Hit-stop ends; slow-motion aftermath begins. */
  freezeEndMs: number;
  /** Aftermath ends (clash settles here). */
  releaseEndMs: number;
  /** New armed TELL token lands on the winner. Null for a clash. */
  tellMs: number | null;
}

/**
 * Reveal choreography inside the 1600 ms reveal window.
 * READ is the biggest moment (400 ms freeze + sunburst), TELL is second, normal win is quick.
 */
export const REVEAL_TIMINGS: Record<RoundOutcome, RevealTiming> = {
  READ: { impactMs: 160, freezeEndMs: 560, releaseEndMs: 920, tellMs: 1000 },
  TELL: { impactMs: 150, freezeEndMs: 340, releaseEndMs: 680, tellMs: 760 },
  WIN: { impactMs: 140, freezeEndMs: 240, releaseEndMs: 520, tellMs: 640 },
  CLASH: { impactMs: 150, freezeEndMs: 340, releaseEndMs: 620, tellMs: null },
};

/** How long a cleared armed-token icon stays visible while it shatters. */
export const TELL_SHATTER_MS = 460;

export interface ArmedTokenView {
  player: 0 | 1;
  action: Action;
  phase: ArmedTokenPhase;
  /** Changes when the token should replay its entrance animation. */
  key: string;
}

export interface RevealPlan {
  active: boolean;
  round: number;
  outcome: RoundOutcome | null;
  winner: 0 | 1 | 2;
  decisive: boolean;
  winnerAction: Action | null;
  loserAction: Action | null;
  /** Which banner treatment the bottom band should show. */
  banner: RevealBannerKind | null;
  headline: string;
  verbLine: string;
  points: string;
  relation: string;
  pose: [FighterPose, FighterPose];
  stance: 'windup' | 'impact';
  impact: boolean;
  frozen: boolean;
  released: boolean;
  settled: boolean;
  flash: RevealFlash;
  shake: boolean;
  impactSpark: boolean;
  clashSpark: boolean;
  tokens: ArmedTokenView[];
}

const IDLE_PLAN: RevealPlan = {
  active: false,
  round: 0,
  outcome: null,
  winner: 0,
  decisive: false,
  winnerAction: null,
  loserAction: null,
  banner: null,
  headline: '',
  verbLine: '',
  points: '',
  relation: '',
  pose: ['idle', 'idle'],
  stance: 'windup',
  impact: false,
  frozen: false,
  released: false,
  settled: false,
  flash: 'none',
  shake: false,
  impactSpark: false,
  clashSpark: false,
  tokens: [],
};

const BANNER_FOR: Record<RoundOutcome, RevealBannerKind> = {
  READ: 'read',
  TELL: 'tell',
  WIN: 'win',
  CLASH: 'clash',
};

/**
 * Derive the whole reveal frame from engine state.
 * Outside the reveal phase this returns an inactive plan with the idle pose.
 */
export function getRevealPlan(state: MatchState): RevealPlan {
  const rec = state.lastOutcome;
  if (state.phase !== 'reveal' || !rec) {
    return { ...IDLE_PLAN, round: state.round };
  }

  const outcome = rec.outcome;
  const decisive = rec.winner === 1 || rec.winner === 2;
  const winnerAction: Action | null = rec.winner === 1 ? rec.p1 : rec.winner === 2 ? rec.p2 : null;
  const loserAction: Action | null = rec.winner === 1 ? rec.p2 : rec.winner === 2 ? rec.p1 : null;
  const timing = REVEAL_TIMINGS[outcome];
  const total = Math.max(0, state.config.revealMs);
  const elapsed = Math.min(total, Math.max(0, total - state.revealLeftMs));

  const impact = elapsed >= timing.impactMs;
  const frozen = impact && elapsed < timing.freezeEndMs;
  const released = elapsed >= timing.freezeEndMs;
  const settled = timing.tellMs !== null ? elapsed >= timing.tellMs : elapsed >= timing.releaseEndMs;
  const stance: 'windup' | 'impact' = impact ? 'impact' : 'windup';

  /* ------------------------------ poses ------------------------------- */
  let pose: [FighterPose, FighterPose];
  if (!decisive) {
    if (impact) {
      pose = ['hit', 'hit'];
    } else {
      const movePose = poseForAction(rec.p1);
      pose = [movePose, movePose];
    }
  } else {
    const winnerSeat = (rec.winner - 1) as 0 | 1;
    const winPose = poseForAction(winnerAction as Action);
    const losePose = poseForAction(loserAction as Action);
    const windup: [FighterPose, FighterPose] = winnerSeat === 0 ? [winPose, losePose] : [losePose, winPose];
    const landing: [FighterPose, FighterPose] = winnerSeat === 0 ? [winPose, 'hit'] : ['hit', winPose];
    const finale: [FighterPose, FighterPose] = winnerSeat === 0 ? ['win', 'hit'] : ['hit', 'win'];
    pose = !impact ? windup : timing.tellMs !== null && elapsed >= timing.tellMs ? finale : landing;
  }

  /* ------------------------------- copy ------------------------------- */
  const identity = decisive ? fighterAt((rec.winner - 1) as 0 | 1) : null;
  const verbLine = decisive ? verbSentence(winnerAction as Action, loserAction as Action) : 'Same move · no points';
  const relation = decisive ? verbLine : 'Same move';
  let headline: string;
  let points: string;
  switch (outcome) {
    case 'READ':
      headline = 'READ!';
      points = '+2';
      break;
    case 'TELL':
      headline = 'TELL!';
      points = '+2';
      break;
    case 'WIN':
      headline = `${identity?.name ?? 'WINNER'} +1`;
      points = '+1';
      break;
    case 'CLASH':
      headline = 'CLASH!';
      points = '';
      break;
  }

  /* ------------------------- armed TELL tokens ------------------------ */
  // armedBefore is the old armed move; state.armed is already the winner's next armed move
  // (or null after a clash). READ shatters the loser's icon before the winner's icon lands.
  const tokens: ArmedTokenView[] = [];
  const armedBefore = rec.armedBefore;
  const oldPlayer: 0 | 1 | null = armedBefore[0] !== null ? 0 : armedBefore[1] !== null ? 1 : null;
  const oldAction = oldPlayer !== null ? armedBefore[oldPlayer] : null;
  const newPlayer: 0 | 1 | null = state.armed[0] !== null ? 0 : state.armed[1] !== null ? 1 : null;
  const newAction = newPlayer !== null ? state.armed[newPlayer] : null;

  if (oldPlayer !== null && oldAction !== null) {
    if (outcome === 'TELL') {
      // The armed player repeated the armed move and won: the icon stays and lands with a flash.
      const phase: ArmedTokenPhase = impact ? 'landed' : 'armed';
      tokens.push({ player: oldPlayer, action: oldAction, phase, key: `r${rec.round}-tell-${phase}` });
    } else if (elapsed < timing.impactMs) {
      tokens.push({ player: oldPlayer, action: oldAction, phase: 'armed', key: `r${rec.round}-old` });
    } else if (elapsed < timing.impactMs + TELL_SHATTER_MS) {
      tokens.push({ player: oldPlayer, action: oldAction, phase: 'shatter', key: `r${rec.round}-old` });
    }
  }

  if (
    outcome !== 'TELL' &&
    outcome !== 'CLASH' &&
    newPlayer !== null &&
    newAction !== null &&
    timing.tellMs !== null &&
    elapsed >= timing.tellMs
  ) {
    tokens.push({ player: newPlayer, action: newAction, phase: 'new', key: `r${rec.round}-new` });
  }

  const flash: RevealFlash = outcome === 'READ' && frozen ? 'read' : outcome === 'TELL' && frozen ? 'tell' : 'none';
  const shake = frozen && (outcome === 'READ' || outcome === 'TELL');

  return {
    active: true,
    round: rec.round,
    outcome,
    winner: rec.winner,
    decisive,
    winnerAction,
    loserAction,
    banner: BANNER_FOR[outcome],
    headline,
    verbLine,
    points,
    relation,
    pose,
    stance,
    impact,
    frozen,
    released,
    settled,
    flash,
    shake,
    impactSpark: frozen && decisive,
    clashSpark: frozen && !decisive,
    tokens,
  };
}

/**
 * Armed tokens shown on the characters for the current state.
 * During choose/locked this is the standing TELL from earlier rounds; during reveal it follows
 * the choreography (shatter, land, new).
 */
export function getArmedTokens(state: MatchState): ArmedTokenView[] {
  if (state.phase === 'reveal' && state.lastOutcome) return getRevealPlan(state).tokens;
  const tokens: ArmedTokenView[] = [];
  for (const player of [0, 1] as const) {
    const action = state.armed[player];
    if (action) tokens.push({ player, action, phase: 'armed', key: `hold-${player}-${action}` });
  }
  return tokens;
}

/** Armband/plaque armed action: ignores a token that is currently shattering away. */
export function armedForPlaque(tokens: readonly ArmedTokenView[], player: 0 | 1): Action | null {
  const found = tokens.find((t) => t.player === player && t.phase !== 'shatter');
  return found ? found.action : null;
}

/** The three verb lines, in cycle order, for the choose-phase rule card. */
export function verbParts(): Array<{ first: Action; verb: string; second: Action }> {
  return (['STRIKE', 'CHARGE', 'GUARD'] as const).map((first) => {
    const second = first === 'STRIKE' ? 'CHARGE' : first === 'CHARGE' ? 'GUARD' : 'STRIKE';
    return { first, verb: MOVE_VERBS[first], second };
  });
}

/** Readable announcement for assistive tech during the reveal. */
export function revealAnnouncement(plan: RevealPlan, state: MatchState, names: readonly [string, string]): string {
  if (!plan.active || !plan.outcome) return '';
  const winnerName = plan.decisive ? names[(plan.winner - 1) as 0 | 1] : '';
  const loserName = plan.decisive ? names[(plan.winner === 1 ? 1 : 0) as 0 | 1] : '';
  const score = `Score: ${names[0]} ${state.scores[0]}, ${names[1]} ${state.scores[1]}.`;
  switch (plan.outcome) {
    case 'TELL':
      return `Tell! ${winnerName} repeated the armed move and scored two. ${plan.verbLine}. ${score}`;
    case 'READ':
      return `Read! ${winnerName} caught ${loserName}'s repeat for two. ${plan.verbLine}. ${score}`;
    case 'WIN':
      return `${winnerName} takes the round. ${plan.verbLine}. ${score}`;
    case 'CLASH':
      return `Clash. Same move, no points. ${score}`;
  }
}
