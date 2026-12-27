import type { ReactNode } from 'react';
import type { Action, BotId, MatchState } from '../game/types';
import { isClockPaused, timeLeftMs } from '../game/engine';
import { roundOutcomeText } from '../game/rules';
import {
  getArmedTokens,
  armedForPlaque,
  getRevealPlan,
  type FighterPose,
} from '../game/duel-presentation';
import { formatClock } from '../lib/misc';
import { Fighter } from './duel-fighters';
import { DuelBand, DuelTopbar, ImpactSpark, Plaque, ScoreFly, SkyLayer, type PadConnection, type PlaqueStatus } from './duel-paper';

export interface FightSide {
  /** Seat label on the plaque: "PLAYER 1" / "YOU" / "ROOKIE". */
  seat: string;
  /** Creature name on the plaque: usually NIMBUS or EMBER. */
  name: string;
  /** Ladder rival bot icon next to the name. */
  bot?: BotId | null;
}

export interface FightStageProps {
  state: MatchState;
  sides: [FightSide, FightSide];
  statuses: [PlaqueStatus, PlaqueStatus];
  onPick: (player: 0 | 1, action: Action) => void;
  /** True while the round flow is live. False during intro / stage-clear overlays (idle poses, disabled pads). */
  active: boolean;
  variant?: 'duel' | 'solo';
  soloHints?: Record<Action, string>;
  brandSub: string;
  exitLabel: string;
  exitTestId: string;
  onMenu: () => void;
  phaseLabel: string;
  roundText?: string;
  targetText?: string;
  /** Intro or stage card drawn above the arena (the arena keeps its idle cast behind it). */
  overlay?: ReactNode;
  announcement?: string;
  announcerTestId: string;
  screenTestId?: string;
  /** Live controller connection state shown in the dock legend. */
  gamepad?: PadConnection | null;
}

/**
 * The shared Paper Sky fight stage used by both the Duel and the Ladder.
 * It renders the sky, one timer, two plaques, NIMBUS vs EMBER, the full reveal choreography, the
 * flying score, the bottom dock and the reveal banner. Engine stepping and input handling live in
 * the screens, so both modes share exactly the same fight presentation.
 */
export function FightStage({
  state,
  sides,
  statuses,
  onPick,
  active,
  variant = 'duel',
  soloHints,
  brandSub,
  exitLabel,
  exitTestId,
  onMenu,
  phaseLabel,
  roundText,
  targetText,
  overlay,
  announcement,
  announcerTestId,
  screenTestId,
  gamepad = null,
}: FightStageProps) {
  const remaining = timeLeftMs(state);
  const lowTime = !state.sudden && remaining <= 10_000;
  const plan = getRevealPlan(state);
  const tokens = getArmedTokens(state);
  const inReveal = active && state.phase === 'reveal' && plan.active;
  const outcome = inReveal && state.lastOutcome ? state.lastOutcome : null;
  const poses: [FighterPose, FighterPose] = !active
    ? ['idle', 'idle']
    : state.phase === 'locked'
      ? ['locked', 'locked']
      : inReveal
        ? plan.pose
        : ['idle', 'idle'];
  const stances = inReveal ? plan.stances : ([null, null] as [null, null]);
  const knocked = inReveal ? plan.knocked : ([null, null] as [null, null]);
  const pulseP1 = inReveal && plan.scorePop && plan.winner === 1;
  const pulseP2 = inReveal && plan.scorePop && plan.winner === 2;

  const arenaTestId = !active
    ? undefined
    : state.phase === 'choose'
      ? 'arena-choose'
      : state.phase === 'locked'
        ? 'arena-locked'
        : state.phase === 'reveal' && plan.active
          ? 'arena-reveal'
          : undefined;
  const bandPhase = !active || state.phase === 'ended' ? 'choose' : state.phase;
  const timeline = state.phase === 'reveal' ? state.config.revealMs - state.revealLeftMs : 0;

  return (
    <div
      className="pd-screen"
      data-phase={state.phase}
      data-started={active ? 'true' : 'false'}
      data-outcome={inReveal && plan.outcome ? plan.outcome : undefined}
      data-flash={inReveal ? plan.flash : 'none'}
      data-shake={inReveal && plan.shake ? 'true' : 'false'}
      data-variant={variant}
      data-testid={screenTestId}
    >
      <div className="pd-world">
        <SkyLayer />
        <div className="pd-burst pd-burst--read" aria-hidden="true" />
        <div className="pd-burst pd-burst--tell" aria-hidden="true" />

        <DuelTopbar
          phaseLabel={phaseLabel}
          timerText={state.sudden ? 'SD' : formatClock(remaining)}
          timerAria={state.sudden ? 'Sudden death' : `${Math.ceil(remaining / 1000)} seconds left`}
          lowTime={lowTime}
          round={state.round}
          target={state.config.target}
          roundLabel={roundText}
          targetLabel={targetText}
          paused={active && isClockPaused(state)}
          onMenu={onMenu}
          exitLabel={exitLabel}
          exitTestId={exitTestId}
          brandSub={brandSub}
        />

        <div className="pd-hud">
          <Plaque
            player={0}
            score={state.scores[0]}
            target={state.config.target}
            armed={armedForPlaque(tokens, 0)}
            status={statuses[0]}
            pulse={pulseP1}
            seat={sides[0].seat}
            name={sides[0].name}
            bot={sides[0].bot ?? null}
          />
          <Plaque
            player={1}
            score={state.scores[1]}
            target={state.config.target}
            armed={armedForPlaque(tokens, 1)}
            status={statuses[1]}
            pulse={pulseP2}
            seat={sides[1].seat}
            name={sides[1].name}
            bot={sides[1].bot ?? null}
          />
        </div>

        <main className="pd-stage">
          <div
            className="pd-arena"
            data-testid={arenaTestId}
            data-outcome={inReveal && plan.outcome ? plan.outcome : undefined}
            data-timeline={state.phase === 'reveal' ? Math.max(0, Math.round(timeline)) : undefined}
            data-frozen={inReveal && plan.frozen ? 'true' : undefined}
          >
            <Fighter
              side="p1"
              pose={poses[0]}
              stance={stances[0]}
              knockedAction={knocked[0]}
              tokens={tokens.filter((t) => t.player === 0)}
              testId="fighter-p1"
            />
            <Fighter
              side="p2"
              pose={poses[1]}
              stance={stances[1]}
              knockedAction={knocked[1]}
              bot={sides[1].bot ?? null}
              tokens={tokens.filter((t) => t.player === 1)}
              testId="fighter-p2"
            />
            {inReveal && plan.impactSpark ? <ImpactSpark kind="hit" /> : null}
            {inReveal && plan.clashSpark ? <ImpactSpark kind="clash" /> : null}
            {inReveal && outcome ? (
              <>
                <span data-testid="reveal-left" data-action={outcome.p1} hidden />
                <span data-testid="reveal-right" data-action={outcome.p2} hidden />
                <span data-testid="reveal-outcome" data-outcome={outcome.outcome} hidden />
                <p className="sr-only" role="status" aria-live="polite" data-testid="callout">
                  {roundOutcomeText(outcome.outcome, outcome.winner, outcome.points[0] + outcome.points[1])}
                </p>
                <p className="sr-only" data-testid="reveal-relation">
                  {plan.relation}
                </p>
              </>
            ) : null}
          </div>
          {overlay}
        </main>

        <DuelBand
          started={active}
          phase={bandPhase}
          plan={inReveal ? plan : { ...plan, active: false }}
          onPick={onPick}
          variant={variant}
          soloHints={soloHints}
          gamepad={gamepad}
        />
        <ScoreFly plan={inReveal ? plan : { ...plan, active: false }} />

        <p className="sr-only" aria-live="assertive" data-testid={announcerTestId}>
          {announcement ?? ''}
        </p>
      </div>
    </div>
  );
}
