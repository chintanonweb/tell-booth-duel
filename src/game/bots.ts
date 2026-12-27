import { ACTIONS, actionIndex, actionAt, counterOf } from './rules';
import type { Action, BotId, RoundRecord } from './types';

export type Rng = () => number;

/** Small, fast, seedable PRNG (Mulberry32). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BotContext {
  round: number;
  playerLast: Action | null;
  botLast: Action | null;
  playerArmed: Action | null;
  botArmed: Action | null;
}

export interface TellEvidence {
  text: string;
  hit: number;
  total: number;
  share: number;
}

export interface TellReport {
  /** Short headline for the result screen. */
  headline: string;
  /** Best-supported tell, or null when there is not enough evidence. */
  biggestTell: TellEvidence | null;
  /** All tells with at least three samples, strongest first. */
  candidates: TellEvidence[];
  /** The House's prediction record. */
  calls: { hit: number; total: number };
  /** Repeating a winning (armed) move. */
  repeat: { hit: number; total: number };
  /** Playing the move that counters the bot's previous action. */
  counterHabit: { hit: number; total: number };
  /** Most-played action. */
  signature: { action: Action; hit: number; total: number } | null;
}

export interface BotModel {
  readonly id: BotId;
  choose(ctx: BotContext): Action;
  observe(record: RoundRecord): void;
  /** Human-like delay before locking in, in milliseconds. */
  delayMs(): number;
  report(history: RoundRecord[]): TellReport;
}

export function randomAction(rng: Rng): Action {
  return actionAt(Math.floor(rng() * 3));
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/**
 * Turn the player's round history (they are always P1) into evidence-backed tells.
 * Pure function; used by every bot's result screen and by the House itself.
 */
export function analyzeTells(
  history: RoundRecord[],
  calls: { hit: number; total: number } = { hit: 0, total: 0 },
): TellReport {
  const candidates: TellEvidence[] = [];

  // 1. Repeating a winning move: a round where P1 was armed and repeated it.
  let repeatHit = 0;
  let repeatTotal = 0;
  let counterHit = 0;
  let counterTotal = 0;
  const byActionCounts: Record<Action, number> = { STRIKE: 0, CHARGE: 0, GUARD: 0 };
  const contextCounts = new Map<
    string,
    { total: number; actions: Record<Action, number>; prev: Action; bot: Action; result: 'won' | 'lost' | 'clashed' }
  >();

  history.forEach((rec, i) => {
    byActionCounts[rec.p1] += 1;

    if (rec.armedBefore[0] !== null) {
      repeatTotal += 1;
      if (rec.p1 === rec.armedBefore[0]) repeatHit += 1;
    }

    if (i > 0) {
      const prev = history[i - 1] as RoundRecord;
      if (rec.p1 === counterOf(prev.p2)) counterHit += 1;
      counterTotal += 1;

      const result: 'won' | 'lost' | 'clashed' = prev.winner === 1 ? 'won' : prev.winner === 2 ? 'lost' : 'clashed';
      const key = `${prev.p1}|${prev.p2}|${result}`;
      const entry = contextCounts.get(key) ?? {
        total: 0,
        actions: { STRIKE: 0, CHARGE: 0, GUARD: 0 },
        prev: prev.p1,
        bot: prev.p2,
        result,
      };
      entry.total += 1;
      entry.actions[rec.p1] += 1;
      contextCounts.set(key, entry);
    }
  });

  // Specific repeat tell (needs at least 3 armed chances).
  if (repeatTotal >= 3 && repeatHit / repeatTotal >= 0.6) {
    const armedActions = history.map((r) => r.armedBefore[0]).filter((a): a is Action => a !== null);
    const topArmed = mostCommon(armedActions);
    const topArmedHits = history.filter((r) => r.armedBefore[0] === topArmed && r.p1 === topArmed).length;
    const topArmedTotal = history.filter((r) => r.armedBefore[0] === topArmed).length;
    const useAction = topArmedTotal >= 3 && topArmedHits / topArmedTotal >= 0.6;
    candidates.push({
      text: useAction
        ? `After you win with ${topArmed}, you go back to it ${topArmedHits} of ${topArmedTotal} times.`
        : `You repeat your winning move ${repeatHit} of ${repeatTotal} times.`,
      hit: useAction ? topArmedHits : repeatHit,
      total: useAction ? topArmedTotal : repeatTotal,
      share: useAction ? topArmedHits / topArmedTotal : repeatHit / repeatTotal,
    });
  }

  // Counter habit: how often the player simply counters the bot's last action.
  if (counterTotal >= 3 && counterHit / counterTotal >= 0.55) {
    candidates.push({
      text: `You counter the bot's last move ${counterHit} of ${counterTotal} times.`,
      hit: counterHit,
      total: counterTotal,
      share: counterHit / counterTotal,
    });
  }

  // Contextual tells: after (your move, bot move, result), what do you do next?
  for (const entry of contextCounts.values()) {
    if (entry.total < 3) continue;
    const [action, count] = topAction(entry.actions);
    const share = count / entry.total;
    if (share < 0.6) continue;
    const verb = entry.result === 'won' ? 'you won' : entry.result === 'lost' ? 'you lost' : 'it clashed';
    candidates.push({
      text: `After ${entry.prev} vs ${entry.bot} (${verb}), you go ${action} ${count} of ${entry.total} times.`,
      hit: count,
      total: entry.total,
      share,
    });
  }

  // Strongest-supported tells first: sample size first, then share.
  candidates.sort((a, b) => {
    const sa = a.total >= 4 ? 1 : 0;
    const sb = b.total >= 4 ? 1 : 0;
    if (sa !== sb) return sb - sa;
    if (b.share !== a.share) return b.share - a.share;
    return b.total - a.total;
  });

  const biggestTell = candidates[0] ?? null;

  // Signature action (always available once there is at least one round).
  const signatureAction = history.length > 0 ? mostCommon(history.map((r) => r.p1)) : null;
  const signature =
    signatureAction !== null
      ? { action: signatureAction, hit: byActionCounts[signatureAction], total: history.length }
      : null;

  let headline: string;
  if (biggestTell) {
    headline = biggestTell.text;
  } else if (signature && history.length >= 4) {
    headline = `Not enough repeats for a hard read yet — but you lean on ${signature.action} (${signature.hit}/${signature.total}).`;
  } else {
    headline = 'Not enough rounds yet for a reliable read. Keep mixing.';
  }

  return {
    headline,
    biggestTell,
    candidates,
    calls,
    repeat: { hit: repeatHit, total: repeatTotal },
    counterHabit: { hit: counterHit, total: counterTotal },
    signature,
  };
}

function mostCommon(actions: Action[]): Action {
  const counts: Record<Action, number> = { STRIKE: 0, CHARGE: 0, GUARD: 0 };
  for (const a of actions) counts[a] += 1;
  return topAction(counts)[0] ?? 'STRIKE';
}

function topAction(counts: Record<Action, number>): [Action, number] {
  let best: Action = 'STRIKE';
  let bestCount = -1;
  // Fixed order breaks ties deterministically.
  for (const a of ACTIONS) {
    const c = counts[a];
    if (c > bestCount) {
      best = a;
      bestCount = c;
    }
  }
  return [best, Math.max(0, bestCount)];
}

/* -------------------------------------------------------------------------- */
/*                               Rookie bot                                   */
/* -------------------------------------------------------------------------- */

/**
 * Rookie (stage 1): loose, readable, but not free.
 * 55% repeats-ish its own last action (85% repeat / 15% random), 30% uniform noise, 15% counters the player's last action.
 */
export class RookieBot implements BotModel {
  readonly id = 'ROOKIE' as const;
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  choose(ctx: BotContext): Action {
    const roll = this.rng();
    if (roll < 0.55) {
      // Rookie likes its own last move: readable, and easy to punish with a counter.
      return ctx.botLast ? (this.rng() < 0.85 ? ctx.botLast : randomAction(this.rng)) : randomAction(this.rng);
    }
    if (roll < 0.85) return randomAction(this.rng);
    return ctx.playerLast ? (this.rng() < 0.7 ? counterOf(ctx.playerLast) : randomAction(this.rng)) : randomAction(this.rng);
  }

  observe(_record: RoundRecord): void {
    // Rookie does not learn.
  }

  delayMs(): number {
    return 480 + Math.floor(this.rng() * 340);
  }

  report(history: RoundRecord[]): TellReport {
    return analyzeTells(history);
  }
}

/* -------------------------------------------------------------------------- */
/*                               Analyst bot                                  */
/* -------------------------------------------------------------------------- */

/**
 * Analyst (stage 2): punishes patterns.
 * Counters an armed repeat 80% of the time; otherwise counters the player's last action;
 * explores randomly 22% of the time so it can itself be exploited.
 */
export class AnalystBot implements BotModel {
  readonly id = 'ANALYST' as const;
  private readonly rng: Rng;
  private readonly epsilon: number;

  constructor(rng: Rng, epsilon = 0.22) {
    this.rng = rng;
    this.epsilon = epsilon;
  }

  choose(ctx: BotContext): Action {
    // After a clash both sides played the same move. A counter-last player would answer our last
    // move with its counter again, and countering that would repeat the clash forever. Instead,
    // repeat the clamped move: the predictable counter to it loses to it, so the clash chain breaks.
    if (ctx.playerLast && ctx.botLast && ctx.playerLast === ctx.botLast) return ctx.botLast;
    if (this.rng() < this.epsilon) return randomAction(this.rng);
    if (ctx.playerArmed) return counterOf(ctx.playerArmed);
    if (ctx.playerLast) return counterOf(ctx.playerLast);
    return randomAction(this.rng);
  }

  observe(_record: RoundRecord): void {
    // Analyst only uses what is visible in the current context.
  }

  delayMs(): number {
    return 560 + Math.floor(this.rng() * 440);
  }

  report(history: RoundRecord[]): TellReport {
    return analyzeTells(history);
  }
}

/* -------------------------------------------------------------------------- */
/*                               The House                                    */
/* -------------------------------------------------------------------------- */

/**
 * The House (stage 3): a scouting model in miniature.
 *
 * It learns P(player's next action | player's last action, bot's last action,
 * whether the player won, whether the player was armed) with a backoff prior
 * that punishes simple "counter the bot's last move" habits. Each round it
 * predicts the player's next action and either plays the counter (1 - epsilon)
 * or explores randomly (epsilon). It never sees the player's current choice.
 *
 * Full-context keys: 3 * 3 * 2 * 2 = 36. Counts are Laplace-smoothed and start
 * with a prior mass on "the player counters my last action".
 */
export class HouseBot implements BotModel {
  readonly id = 'HOUSE' as const;
  private readonly rng: Rng;
  private readonly epsilon: number;
  private readonly counts = new Map<number, [number, number, number]>();
  private pendingKey: number | null = null;
  private pendingPrediction: Action | null = null;
  private calls = { hit: 0, total: 0 };

  constructor(rng: Rng, epsilon = 0.16) {
    this.rng = rng;
    this.epsilon = clamp01(epsilon);
    for (let key = 0; key < 36; key += 1) {
      const botLast = actionAt(Math.floor(key / 4) % 3);
      const prior: [number, number, number] = [0.35, 0.35, 0.35];
      prior[actionIndex(counterOf(botLast))] += 1.25;
      this.counts.set(key, prior);
    }
  }

  private static key(playerLast: Action, botLast: Action, playerWon: boolean, playerWasArmed: boolean): number {
    return ((actionIndex(playerLast) * 3 + actionIndex(botLast)) * 2 + (playerWon ? 1 : 0)) * 2 + (playerWasArmed ? 1 : 0);
  }

  private predict(key: number): Action {
    const c = this.counts.get(key) ?? [0.35, 0.35, 0.35];
    // Fixed action order breaks ties deterministically.
    let best: Action = 'STRIKE';
    let bestCount = -Infinity;
    for (const action of ACTIONS) {
      const value = c[actionIndex(action)] + (this.rng() - 0.5) * 0.0001;
      if (value > bestCount) {
        best = action;
        bestCount = value;
      }
    }
    return best;
  }

  choose(_ctx: BotContext): Action {
    if (this.pendingKey === null) {
      this.pendingPrediction = null;
      return randomAction(this.rng);
    }
    const predicted = this.predict(this.pendingKey);
    this.pendingPrediction = predicted;
    if (this.rng() < this.epsilon) return randomAction(this.rng);
    return counterOf(predicted);
  }

  observe(record: RoundRecord): void {
    // Score the prediction we made for this round.
    if (this.pendingPrediction !== null) {
      this.calls.total += 1;
      if (this.pendingPrediction === record.p1) this.calls.hit += 1;
      this.pendingPrediction = null;
    }
    // Learn from what the player actually did.
    if (this.pendingKey !== null) {
      const c = this.counts.get(this.pendingKey);
      if (c) c[actionIndex(record.p1)] += 1;
      else {
        const fresh: [number, number, number] = [0, 0, 0];
        fresh[actionIndex(record.p1)] += 1;
        this.counts.set(this.pendingKey, fresh);
      }
    }
    // Context for predicting the player's next action.
    this.pendingKey = HouseBot.key(record.p1, record.p2, record.winner === 1, record.armedBefore[0] !== null);
  }

  delayMs(): number {
    return 640 + Math.floor(this.rng() * 520);
  }

  /** Direct access for tests and diagnostics. */
  getCalls(): { hit: number; total: number } {
    return { ...this.calls };
  }

  /** Counts including priors, for diagnostics only. */
  peekCounts(key: { playerLast: Action; botLast: Action; playerWon: boolean; playerWasArmed: boolean }): [number, number, number] {
    const k = HouseBot.key(key.playerLast, key.botLast, key.playerWon, key.playerWasArmed);
    return [...(this.counts.get(k) ?? [0, 0, 0])] as [number, number, number];
  }

  report(history: RoundRecord[]): TellReport {
    return analyzeTells(history, this.getCalls());
  }
}

export function createBot(id: BotId, rng: Rng): BotModel {
  switch (id) {
    case 'ROOKIE':
      return new RookieBot(rng);
    case 'ANALYST':
      return new AnalystBot(rng);
    case 'HOUSE':
      return new HouseBot(rng);
  }
}

/** Fill a BotContext from the last round record plus current armed state. */
export function contextFromHistory(
  history: RoundRecord[],
  armed: [Action | null, Action | null],
): BotContext {
  const last = history[history.length - 1];
  return {
    round: history.length + 1,
    playerLast: last ? last.p1 : null,
    botLast: last ? last.p2 : null,
    playerArmed: armed[0],
    botArmed: armed[1],
  };
}

