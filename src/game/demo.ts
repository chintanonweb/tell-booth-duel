import { createMatch, duelConfig, selectAction, stepMatch } from './engine';
import { createBot, mulberry32, type BotContext, type BotModel } from './bots';
import type { Action, BotId, MatchState } from './types';

/** Idle time on the attract screen before the self-playing demo begins. */
export const ATTRACT_DEMO_IDLE_MS = 8000;
/** How long the demo holds an ended match before starting a fresh one. */
export const DEMO_RESTART_MS = 2200;

/** Demo cast: the Analyst reads a predictable opponent while The House learns the Analyst. */
export const DEMO_BOTS: readonly [BotId, BotId] = ['ANALYST', 'HOUSE'] as const;

function contextForSeat(state: MatchState, seat: 0 | 1): BotContext {
  const last = state.history[state.history.length - 1];
  const other = (1 - seat) as 0 | 1;
  return {
    round: state.history.length + 1,
    playerLast: last ? (other === 0 ? last.p1 : last.p2) : null,
    botLast: last ? (seat === 0 ? last.p1 : last.p2) : null,
    playerArmed: state.armed[other],
    botArmed: state.armed[seat],
  };
}

export interface DemoRuntime {
  /** Current demo match (safe to pass to FightStage). */
  readonly state: MatchState;
  /** Total demo matches started so far. */
  readonly matches: number;
  /** Advance wall-clock milliseconds; bots pick at human-like delays and matches restart automatically. */
  tick(dtMs: number): MatchState;
}

/**
 * Self-playing bot-vs-bot match runtime. Pure in-memory: no store, no bus, no network, nothing is
 * ever saved to leaderboards, the Crown, statistics or CSV. Deterministic for a given seed.
 */
export function createDemoRuntime(options: { seed?: number; p1?: BotId; p2?: BotId } = {}): DemoRuntime {
  const baseSeed = options.seed ?? 7;
  const cast: [BotId, BotId] = [options.p1 ?? DEMO_BOTS[0], options.p2 ?? DEMO_BOTS[1]];
  let matchIndex = 0;
  let state = createMatch(duelConfig(45));
  let bots: [BotModel, BotModel] = [createBot(cast[0], mulberry32(baseSeed + 1)), createBot(cast[1], mulberry32(baseSeed + 2))];
  let plannedRound = -1;
  let plannedWindowMs = 0;
  let deadlines: [number | null, number | null] = [null, null];
  let observedRound = -1;
  let endedFor = 0;

  const planRound = (): void => {
    if (state.phase !== 'choose' || plannedRound === state.round) return;
    plannedRound = state.round;
    const windowMs = state.chooseLeftMs;
    plannedWindowMs = windowMs;
    deadlines = [0, 1].map((seat) => {
      const bot = bots[seat as 0 | 1];
      const delay = Math.max(140, Math.min(bot.delayMs(), Math.max(140, windowMs - 120)));
      return windowMs - delay;
    }) as [number, number];
    for (const seat of [0, 1] as const) {
      const bot = bots[seat];
      const ctx = contextForSeat(state, seat);
      const action = bot.choose(ctx);
      (pending as Array<Action | null>)[seat] = action;
    }
  };

  const pending: [Action | null, Action | null] = [null, null];

  const restart = (): void => {
    matchIndex += 1;
    state = createMatch(duelConfig(45));
    bots = [
      createBot(cast[0], mulberry32(baseSeed + matchIndex * 2 + 1)),
      createBot(cast[1], mulberry32(baseSeed + matchIndex * 2 + 2)),
    ];
    plannedRound = -1;
    deadlines = [null, null];
    pending[0] = null;
    pending[1] = null;
    observedRound = -1;
    endedFor = 0;
  };

  return {
    get state() {
      return state;
    },
    get matches() {
      return matchIndex + 1;
    },
    tick(dtMs: number): MatchState {
      let left = Math.max(0, Number.isFinite(dtMs) ? dtMs : 0);
      // Step in slices no larger than 50 ms so bot decisions land near their scheduled delay.
      while (left > 0) {
        const d = Math.min(50, left);
        left -= d;
        if (state.phase === 'ended') {
          endedFor += d;
          if (endedFor >= DEMO_RESTART_MS) restart();
          continue;
        }
        if (state.phase === 'choose') {
          planRound();
          // Advance the choose window; each bot picks when its human-like delay is reached.
          let next = stepMatch(state, d);
          if (next.phase === 'choose') {
            const elapsedNow = plannedWindowMs - next.chooseLeftMs;
            for (const seat of [0, 1] as const) {
              const deadline = deadlines[seat];
              const action = pending[seat];
              if (deadline === null || action === null) continue;
              if (elapsedNow >= plannedWindowMs - deadline) {
                next = selectAction(next, seat, action);
                pending[seat] = null;
              }
            }
          }
          state = next;
        } else {
          state = stepMatch(state, d);
        }
        // Observe once per revealed round (bots learn only from public history).
        if (state.phase === 'reveal' && state.lastOutcome && state.lastOutcome.round !== observedRound) {
          observedRound = state.lastOutcome.round;
          bots[0].observe(state.lastOutcome);
          bots[1].observe(state.lastOutcome);
        }
      }
      return state;
    },
  };
}
