import type { Action, MatchState } from '../game/types';
import type { RevealPlan } from '../game/duel-presentation';
import { fighterAt, verbParts } from '../game/duel-presentation';
import { MOVE_VERBS } from '../game/rules';
import { ActionIcon, BackIcon, CheckIcon, LockIcon } from './icons';
import { Fighter } from './duel-fighters';
import { cn } from '../lib/misc';

/* -------------------------------------------------------------------------- */
/*                                 Sky layer                                  */
/* -------------------------------------------------------------------------- */

/** Bright Paper Sky backdrop: sun disc, drifting paper clouds, halftone grain and a curved paper floor. */
export function SkyLayer() {
  return (
    <div className="pd-sky" aria-hidden="true">
      <div className="pd-sky__grain" />
      <div className="pd-sky__sun" />
      <svg className="pd-sky__cloud pd-sky__cloud--1" viewBox="0 0 320 130">
        <path d="M34 112c-30 0-36-40-8-50-4-32 36-48 60-28 16-34 68-34 82-2 28-14 62 4 60 32 30 4 34 48 4 48z" />
      </svg>
      <svg className="pd-sky__cloud pd-sky__cloud--2" viewBox="0 0 320 130">
        <path d="M34 112c-30 0-36-40-8-50-4-32 36-48 60-28 16-34 68-34 82-2 28-14 62 4 60 32 30 4 34 48 4 48z" />
      </svg>
      <svg className="pd-sky__cloud pd-sky__cloud--3" viewBox="0 0 320 130">
        <path d="M34 112c-30 0-36-40-8-50-4-32 36-48 60-28 16-34 68-34 82-2 28-14 62 4 60 32 30 4 34 48 4 48z" />
      </svg>
      <div className="pd-sky__floor" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Move chips                                  */
/* -------------------------------------------------------------------------- */

/** Chunky paper-chip with a move name in its own move color (STRIKE amber, CHARGE violet, GUARD green). */
export function MoveChip({ action, className }: { action: Action; className?: string }) {
  return (
    <span className={cn('pd-movechip', `pd-movechip--${action.toLowerCase()}`, className)}>
      <ActionIcon action={action} className="pd-movechip__icon" />
      <span>{action}</span>
    </span>
  );
}

/** "GUARD blocks STRIKE" — winner's move first, joined by the verb that explains the result. */
export function VerbLine({ winnerAction, loserAction }: { winnerAction: Action; loserAction: Action }) {
  return (
    <>
      <MoveChip action={winnerAction} /> <span className="pd-verb">{MOVE_VERBS[winnerAction]}</span> <MoveChip action={loserAction} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Top bar                                   */
/* -------------------------------------------------------------------------- */

export interface DuelTopbarProps {
  phaseLabel: string;
  timerText: string;
  timerAria: string;
  lowTime: boolean;
  round: number;
  target: number;
  onMenu: () => void;
}

export function DuelTopbar({ phaseLabel, timerText, timerAria, lowTime, round, target, onMenu }: DuelTopbarProps) {
  return (
    <header className="pd-topbar">
      <div className="pd-topbar__brand">
        <button type="button" className="pd-back" onClick={onMenu} aria-label="Leave duel and return to mode select" data-testid="duel-exit">
          <BackIcon className="h-5 w-5" />
        </button>
        <span className="pd-brand">
          <span className="pd-brand__dot" aria-hidden="true" />
          TELL <small>DUEL</small>
        </span>
      </div>

      <div className="pd-clock" data-testid="duel-clock">
        <span className="pd-clock__phase" data-testid="phase-pill">
          {phaseLabel}
        </span>
        <span
          className={cn('pd-clock__time', lowTime && 'is-low')}
          data-testid="timer"
          aria-label={timerAria}
        >
          {timerText}
        </span>
      </div>

      <div className="pd-topbar__round">
        <span>ROUND {round}</span>
        <span>FIRST TO {target}</span>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Plaques                                   */
/* -------------------------------------------------------------------------- */

export type PlaqueStatus = 'choose' | 'locked' | 'reveal' | 'waiting';

export function PaperPips({ score, target, tone }: { score: number; target: number; tone: 'p1' | 'p2' }) {
  const count = Math.max(0, Math.round(target));
  return (
    <span className="pd-pips" role="img" aria-label={`${score} of ${target} points`} data-testid={`pips-${tone}`}>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={cn('pd-pips__pip', i < score && 'is-on', `pd-pips__pip--${tone}`)} />
      ))}
    </span>
  );
}

function StatusPill({ status }: { status: PlaqueStatus }) {
  if (status === 'locked') {
    return (
      <span className="pd-status pd-status--locked" data-testid="status-locked">
        <CheckIcon className="h-4 w-4" /> LOCKED
      </span>
    );
  }
  if (status === 'choose') {
    return (
      <span className="pd-status pd-status--choose" data-testid="status-choose">
        <i className="pd-status__dot" aria-hidden="true" /> CHOOSING
      </span>
    );
  }
  if (status === 'reveal') {
    return (
      <span className="pd-status pd-status--reveal" data-testid="status-reveal">
        REVEAL
      </span>
    );
  }
  return (
    <span className="pd-status pd-status--waiting" data-testid="status-waiting">
      READY
    </span>
  );
}

export interface PlaqueProps {
  player: 0 | 1;
  score: number;
  target: number;
  armed: Action | null;
  status: PlaqueStatus;
  /** True when the flying +1/+2 has just landed on this plaque's score. */
  pulse?: boolean;
}

/** One player's cream score card. Shows only public information: score, status and the standing TELL. */
export function Plaque({ player, score, target, armed, status, pulse = false }: PlaqueProps) {
  const fighter = fighterAt(player);
  const tone = fighter.tone;
  return (
    <section
      className={cn('pd-plaque', `pd-plaque--${tone}`)}
      aria-label={`${fighter.name}, ${fighter.player}, score ${score} of ${target}`}
      data-testid={`panel-${tone}`}
      data-pulse={pulse ? 'true' : undefined}
    >
      <div className="pd-plaque__who">
        <span className="pd-plaque__left">
          <span className="pd-plaque__seat">{fighter.player}</span>
          <StatusPill status={status} />
        </span>
        <span className="pd-plaque__name">{fighter.name}</span>
      </div>
      <div className="pd-plaque__row">
        <div className="pd-plaque__score-line">
          <span className="pd-plaque__score">{score}</span>
          <PaperPips score={score} target={target} tone={tone} />
        </div>
        {armed ? (
          <span
            className="pd-armed"
            data-testid="tell-badge"
            aria-label={`Tell armed: repeat ${armed} for double points`}
            title={`TELL armed: repeat ${armed} next round — worth 2 points to whoever wins the round`}
          >
            <span className={cn('pd-armed__icon', `pd-armed__icon--${armed.toLowerCase()}`)}>
              <ActionIcon action={armed} className="h-full w-full" />
            </span>
            <span className="pd-armed__text">
              <small>TELL ARMED</small>
              <strong>{armed} ×2</strong>
            </span>
          </span>
        ) : (
          <span className="pd-noarmed">NO TELL ARMED</span>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Reveal banner                                 */
/* -------------------------------------------------------------------------- */

/**
 * Bottom reveal banner. READ carries two things: the READ! stamp and the verb line (the +2 flies
 * separately from the impact to the winner's score). TELL mirrors it at a smaller scale;
 * a normal win is a compact ribbon; a clash is two lines.
 */
export function RevealBanner({ plan, className }: { plan: RevealPlan; className?: string }) {
  if (!plan.active || !plan.banner) return null;
  const kind = plan.banner;

  if (kind === 'read' || kind === 'tell') {
    return (
      <div
        className={cn('pd-banner', `pd-banner--${kind}`, plan.frozen && 'is-frozen', plan.released && 'is-released', plan.settled && 'is-settled', className)}
        data-testid="reveal-banner"
        data-outcome={kind}
        role="group"
        aria-label={`${plan.headline} ${plan.verbLine}`}
      >
        <span className={cn('pd-banner__stamp', `pd-banner__stamp--${kind}`)} data-testid="banner-headline">
          {plan.headline}
        </span>
        <span className="pd-banner__verb" data-testid="banner-verb">
          {plan.decisive && plan.winnerAction && plan.loserAction ? (
            <VerbLine winnerAction={plan.winnerAction} loserAction={plan.loserAction} />
          ) : (
            plan.verbLine
          )}
        </span>
      </div>
    );
  }

  if (kind === 'clash') {
    return (
      <div
        className={cn('pd-banner', 'pd-banner--clash', plan.frozen && 'is-frozen', className)}
        data-testid="reveal-banner"
        data-outcome="clash"
        role="group"
        aria-label="CLASH! Same move, no points"
      >
        <span className="pd-banner__stamp pd-banner__stamp--clash" data-testid="banner-headline">
          CLASH!
        </span>
        <span className="pd-banner__verb pd-banner__verb--clash" data-testid="banner-verb">
          Same move <span aria-hidden="true">·</span> no points
        </span>
      </div>
    );
  }

  // Normal round win: compact ribbon with the winner's name and +1, then the verb.
  return (
    <div
      className={cn('pd-banner', 'pd-banner--win', className)}
      data-testid="reveal-banner"
      data-outcome="win"
      role="group"
      aria-label={`${plan.headline} ${plan.verbLine}`}
    >
      <span className="pd-banner__win-name" data-testid="banner-headline">
        {plan.headline}
      </span>
      <span className="pd-banner__dot" aria-hidden="true">
        ·
      </span>
      <span className="pd-banner__verb pd-banner__verb--win" data-testid="banner-verb">
        {plan.decisive && plan.winnerAction && plan.loserAction ? (
          <VerbLine winnerAction={plan.winnerAction} loserAction={plan.loserAction} />
        ) : (
          plan.verbLine
        )}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Pads                                     */
/* -------------------------------------------------------------------------- */

export interface DuelPadProps {
  player: 0 | 1;
  onPick: (action: Action) => void;
  disabled: boolean;
}

/** Paper action tiles. A press never highlights or names the move beyond the generic LOCKED plaque state. */
export function DuelPad({ player, onPick, disabled }: DuelPadProps) {
  const fighter = fighterAt(player);
  const prefix = fighter.side;
  const actions: Action[] = ['STRIKE', 'CHARGE', 'GUARD'];
  return (
    <div className={cn('pd-padgroup', `pd-padgroup--${fighter.tone}`)} role="group" aria-label={`${fighter.player} moves`}>
      <p className="pd-padgroup__who">
        <span>{fighter.short}</span> {fighter.name}
      </p>
      <div className="pd-padgroup__tiles">
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            className={cn('pd-pad', `pd-pad--${action.toLowerCase()}`)}
            disabled={disabled}
            onPointerDown={(e) => {
              e.preventDefault();
              if (!disabled) onPick(action);
            }}
            onClick={(e) => {
              // Keyboard activation (Enter/Space) fires click with detail 0; pointer presses are handled on pointerdown.
              if (e.detail === 0 && !disabled) onPick(action);
            }}
            aria-label={`${fighter.short === 'P1' ? 'Player 1' : 'Player 2'}: choose ${action} (${fighter.keys[action]})`}
            data-testid={`pick-${prefix}-${action}`}
          >
            <span className={cn('pd-pad__icon', `pd-pad__icon--${action.toLowerCase()}`)} aria-hidden="true">
              <ActionIcon action={action} className="h-full w-full" />
            </span>
            <span className="pd-pad__label">{action}</span>
            <kbd className="pd-pad__key">{fighter.keys[action]}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The three verbs, always visible while choosing. */
export function VerbCycle() {
  return (
    <div className="pd-rules" role="img" aria-label="STRIKE interrupts CHARGE. CHARGE breaks GUARD. GUARD blocks STRIKE.">
      {verbParts().map(({ first, verb, second }) => (
        <span key={first} className="pd-rule">
          <b className={cn('pd-rule__move', `pd-rule__move--${first.toLowerCase()}`)}>{first}</b> {verb}{' '}
          <b className={cn('pd-rule__move', `pd-rule__move--${second.toLowerCase()}`)}>{second}</b>
        </span>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Bottom band                                */
/* -------------------------------------------------------------------------- */

export interface DuelBandProps {
  started: boolean;
  phase: 'choose' | 'locked' | 'reveal';
  plan: RevealPlan;
  onPick: (player: 0 | 1, action: Action) => void;
}

/** Shared "LOCKED IN" panel shown on the lock beat and kept until impact lands. */
function LockSign() {
  return (
    <div className="pd-lock" role="status" data-testid="lock-sign">
      <span className="pd-lock__icon" aria-hidden="true">
        <LockIcon className="h-7 w-7" />
      </span>
      <span className="pd-lock__text">
        <b>LOCKED IN</b>
        <small>Revealing…</small>
      </span>
    </div>
  );
}

/**
 * The bottom paper dock. It reserves the same rectangle in every phase so characters never jump:
 * choosing shows the pads and verb cycle, the lock beat shows LOCKED IN, the windup keeps the
 * LOCKED IN panel until impact, and from impact onward the reveal shows the banner.
 */
export function DuelBand({ started, phase, plan, onPick }: DuelBandProps) {
  if (phase === 'reveal' && plan.active && plan.impact) {
    return (
      <section
        className={cn('pd-band', 'pd-band--reveal', plan.banner && `pd-band--${plan.banner}`, 'is-armed')}
        data-testid="duel-band"
        data-kind={plan.banner ?? undefined}
        aria-label="Round result"
      >
        <RevealBanner plan={plan} />
      </section>
    );
  }

  const padsDisabled = !started || phase !== 'choose';
  // Locked beat and the short reveal windup both keep the LOCKED IN panel: the band is never empty.
  const showLock = phase === 'locked' || (phase === 'reveal' && plan.active);
  return (
    <section
      className={cn('pd-band', 'pd-band--choose', showLock && 'pd-band--locked')}
      data-testid="duel-band"
      aria-label={showLock ? 'Players locked in' : 'Moves and rules'}
    >
      <DuelPad player={0} onPick={(action) => onPick(0, action)} disabled={padsDisabled} />
      <div className="pd-band__center">{showLock ? <LockSign /> : <VerbCycle />}</div>
      <DuelPad player={1} onPick={(action) => onPick(1, action)} disabled={padsDisabled} />
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Intro                                    */
/* -------------------------------------------------------------------------- */

export function DuelIntro({ target }: { target: number }) {
  return (
    <div className="pd-intro anim-fade-up" data-testid="duel-intro">
      <p className="pd-intro__kicker">DUEL · TWO PLAYERS · ONE KEYBOARD</p>
      <h2 className="pd-intro__title">FIRST TO {target}</h2>
      <p className="pd-intro__match">
        <span className="pd-intro__name pd-intro__name--p1">NIMBUS</span>
        <span className="pd-intro__vs">VS</span>
        <span className="pd-intro__name pd-intro__name--p2">EMBER</span>
      </p>
      <p className="pd-intro__line">
        Pick in secret. Repeat a winning move for <strong>double</strong> — unless your rival reads you.
      </p>
      <p className="pd-intro__ready">Get ready…</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Impact sparks                                */
/* -------------------------------------------------------------------------- */

/** Paper-cut starburst shown at the contact point while the hit-stop is active. */
export function ImpactSpark({ kind }: { kind: 'hit' | 'clash' }) {
  return (
    <div className={cn('pd-impact', kind === 'clash' ? 'pd-impact--clash' : 'pd-impact--hit')} data-testid={kind === 'clash' ? 'clash-spark' : 'impact-spark'} aria-hidden="true">
      <svg viewBox="0 0 140 140">
        <path
          d="M70 4l13 34 30-19-10 35 33 16-33 16 10 35-30-19-13 34-13-34-30 19 10-35L4 70l33-16-10-35 30 19z"
          fill={kind === 'clash' ? '#FFF8E8' : '#FFFDF6'}
          stroke="#10284A"
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <circle cx="70" cy="70" r="19" fill={kind === 'clash' ? '#F0563F' : '#58B8FF'} stroke="#10284A" strokeWidth="7" />
        {kind === 'clash' ? <circle cx="70" cy="70" r="7" fill="#FFF8E8" /> : null}
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Flying score (+1 / +2)                              */
/* -------------------------------------------------------------------------- */

/**
 * Large +1/+2 in the winner's color that starts at the impact point and flies to the winner's
 * plaque score. CSS drives the path (see `.pd-fly`); the DOM only mounts it from impact onward.
 */
export function ScoreFly({ plan }: { plan: RevealPlan }) {
  if (!plan.active || !plan.decisive || !plan.impact || !plan.points) return null;
  const side = plan.winner === 1 ? 'p1' : 'p2';
  return (
    <div
      className={cn('pd-fly', `pd-fly--${side}`)}
      data-testid="score-fly"
      data-points={plan.points}
      data-player={side}
      aria-hidden="true"
    >
      {plan.points}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                           Match-end celebration                            */
/* -------------------------------------------------------------------------- */

/**
 * Shown for ~1.5 s after the final hit (or until any key is pressed): the winner celebrating large
 * with "NIMBUS WINS" / "EMBER WINS" and the loser small with X eyes. Then the initials panel appears.
 */
export function MatchCelebration({ state }: { state: MatchState }) {
  const winnerSide = state.winner;
  // Draws go straight to the initials panel (see MatchEnd); this screen is for a decisive winner only.
  if (winnerSide !== 1 && winnerSide !== 2) return null;
  const winnerIndex = (winnerSide === 2 ? 1 : 0) as 0 | 1;
  const loserIndex = (winnerIndex === 0 ? 1 : 0) as 0 | 1;
  const winner = fighterAt(winnerIndex);
  const loser = fighterAt(loserIndex);
  const wonPoints = state.scores[winnerIndex];
  const lostPoints = state.scores[loserIndex];

  return (
    <div
      className={cn('pd-screen', 'pd-celebrate', `pd-celebrate--${winner.tone}`)}
      data-testid="match-celebration"
      data-winner={winner.tone}
      data-winner-name={winner.name}
    >
      <div className="pd-world">
        <SkyLayer />
        <div className="pd-celebrate__rays" aria-hidden="true" />
        <main className="pd-celebrate__main">
          <p className="pd-celebrate__kicker">
            DUEL COMPLETE · {state.history.length} {state.history.length === 1 ? 'ROUND' : 'ROUNDS'} · {state.scores[0]}–{state.scores[1]}
          </p>
          <h1 className="pd-celebrate__title" data-testid="celebration-title">
            {winner.name} WINS
          </h1>
          <p className="pd-celebrate__score">
            {winner.player} · {wonPoints}–{lostPoints}
          </p>
          <div className="pd-celebrate__cast">
            <div className="pd-celebrate__loser" data-testid="celebration-loser" aria-hidden="true">
              <Fighter side={loser.side} pose="lost" label={`${loser.name} lost the match`} />
            </div>
            <div className="pd-celebrate__winner" data-testid="celebration-winner">
              <Fighter side={winner.side} pose="win" label={`${winner.name} wins the match`} />
            </div>
          </div>
          <p className="pd-celebrate__hint" data-testid="celebration-hint">
            PRESS ANY KEY
          </p>
        </main>
      </div>
    </div>
  );
}

