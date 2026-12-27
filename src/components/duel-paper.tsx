import type { Action, BotId, MatchState } from '../game/types';
import type { RevealPlan } from '../game/duel-presentation';
import { fighterAt, verbParts } from '../game/duel-presentation';
import { MOVE_VERBS } from '../game/rules';
import { shortPadName } from '../game/gamepad';
import { ActionIcon, BackIcon, BotIcon, CheckIcon, LockIcon } from './icons';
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
  /** Optional overrides for the top-right chip (e.g. "STAGE 1/3" on the Ladder). */
  roundLabel?: string;
  targetLabel?: string;
  /** Optional overrides for the Ladder top bar. */
  exitLabel?: string;
  exitTestId?: string;
  brandSub?: string;
  /** True while the match clock is paused (the untimed round-1 choose window). */
  paused?: boolean;
  onMenu: () => void;
}

export function DuelTopbar({
  phaseLabel,
  timerText,
  timerAria,
  lowTime,
  round,
  target,
  roundLabel,
  targetLabel,
  exitLabel = 'Leave duel and return to mode select',
  exitTestId = 'duel-exit',
  brandSub = 'DUEL',
  paused = false,
  onMenu,
}: DuelTopbarProps) {
  return (
    <header className="pd-topbar">
      <div className="pd-topbar__brand">
        <button type="button" className="pd-back" onClick={onMenu} aria-label={exitLabel} data-testid={exitTestId}>
          <BackIcon className="h-5 w-5" />
        </button>
        <span className="pd-brand">
          <span className="pd-brand__dot" aria-hidden="true" />
          TELL <small>{brandSub}</small>
        </span>
      </div>

      <div className="pd-clock" data-testid="duel-clock" data-paused={paused ? 'true' : 'false'}>
        <span className="pd-clock__phase" data-testid="phase-pill">
          {phaseLabel}
        </span>
        {paused ? (
          <span className="pd-clock__paused" data-testid="clock-paused">
            PAUSED
          </span>
        ) : null}
        <span
          className={cn('pd-clock__time', lowTime && 'is-low')}
          data-testid="timer"
          aria-label={paused ? `Clock paused: ${timerAria}` : timerAria}
        >
          {timerText}
        </span>
      </div>

      <div className="pd-topbar__round">
        <span>{roundLabel ?? `ROUND ${round}`}</span>
        <span>{targetLabel ?? `FIRST TO ${target}`}</span>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  Plaques                                   */
/* -------------------------------------------------------------------------- */

export type PlaqueStatus = 'choose' | 'locked' | 'thinking' | 'reveal' | 'waiting';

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
  if (status === 'thinking') {
    return (
      <span className="pd-status pd-status--thinking" data-testid="status-thinking">
        THINKING<i className="pd-status__dots" aria-hidden="true" />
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
  /** Optional seat override (e.g. "YOU" or a Ladder bot name) instead of PLAYER 1 / PLAYER 2. */
  seat?: string;
  /** Optional creature name override (defaults to NIMBUS / EMBER for the seat). */
  name?: string;
  /** Ladder only: show the scouting bot icon beside the rival's name. */
  bot?: BotId | null;
}

/** One player's cream score card. Shows only public information: score, status and the standing TELL. */
export function Plaque({ player, score, target, armed, status, pulse = false, seat, name, bot = null }: PlaqueProps) {
  const fighter = fighterAt(player);
  const tone = fighter.tone;
  const seatLabel = seat ?? fighter.player;
  const displayName = name ?? fighter.name;
  return (
    <section
      className={cn('pd-plaque', `pd-plaque--${tone}`)}
      aria-label={`${displayName}, ${seatLabel}, score ${score} of ${target}`}
      data-testid={`panel-${tone}`}
      data-pulse={pulse ? 'true' : undefined}
    >
      <div className="pd-plaque__who">
        <span className="pd-plaque__left">
          <span className="pd-plaque__seat">{seatLabel}</span>
          <StatusPill status={status} />
        </span>
        <span className="pd-plaque__name">
          {bot ? <BotIcon bot={bot} className="pd-plaque__bot" /> : null}
          {displayName}
        </span>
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

/** Solo pad for the Ladder: same paper tiles, wider key hints and pick-solo test ids. */
export function SoloPad({
  hints,
  onPick,
  disabled,
}: {
  hints: Record<Action, string>;
  onPick: (action: Action) => void;
  disabled: boolean;
}) {
  const actions: Action[] = ['STRIKE', 'CHARGE', 'GUARD'];
  return (
    <div className="pd-padgroup pd-padgroup--solo" role="group" aria-label="Your moves">
      <p className="pd-padgroup__who">
        <span>YOU</span> NIMBUS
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
              if (e.detail === 0 && !disabled) onPick(action);
            }}
            aria-label={`You: choose ${action} (${hints[action]})`}
            data-testid={`pick-solo-${action}`}
          >
            <span className={cn('pd-pad__icon', `pd-pad__icon--${action.toLowerCase()}`)} aria-hidden="true">
              <ActionIcon action={action} className="h-full w-full" />
            </span>
            <span className="pd-pad__label">{action}</span>
            <kbd className="pd-pad__key pd-pad__key--wide">{hints[action]}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface PadConnection {
  p1: boolean;
  p2: boolean;
  p1Id?: string | null;
  p2Id?: string | null;
}

/**
 * Compact controller legend for the choose dock: live seat dots (P1 / P2) plus the three face
 * buttons with their move names. Static layout only — it never reacts to a pick; the dots only
 * report whether a controller is connected, so a disconnect mid-match is visible.
 */
export function PadLegend({
  variant = 'duel',
  className,
  gamepad,
}: {
  variant?: 'duel' | 'solo';
  className?: string;
  gamepad?: PadConnection | null;
}) {
  const p1On = Boolean(gamepad?.p1);
  const p2On = Boolean(gamepad?.p2);
  return (
    <div
      className={cn('pd-padlegend', className)}
      data-testid="pad-legend"
      role="img"
      aria-label="Controller layout: A bottom button is STRIKE, B right button is CHARGE, X left button is GUARD. Pick in secret; the screen only shows LOCKED."
    >
      {variant === 'duel' ? (
        <>
          <span
            className={cn('pd-padlegend__seat', p1On ? 'is-on' : 'is-off')}
            data-testid="pad-status-p1"
            data-connected={p1On ? 'true' : 'false'}
            title={p1On && gamepad?.p1Id ? shortPadName(gamepad.p1Id) : 'P1 controller offline — connect a pad or use the keys'}
          >
            <i aria-hidden="true" />P1
          </span>
          <span
            className={cn('pd-padlegend__seat', p2On ? 'is-on' : 'is-off')}
            data-testid="pad-status-p2"
            data-connected={p2On ? 'true' : 'false'}
            title={p2On && gamepad?.p2Id ? shortPadName(gamepad.p2Id) : 'P2 controller offline — connect a pad or use the keys'}
          >
            <i aria-hidden="true" />P2
          </span>
        </>
      ) : (
        <span
          className={cn('pd-padlegend__seat', p1On ? 'is-on' : 'is-off')}
          data-testid="pad-status-p1"
          data-connected={p1On ? 'true' : 'false'}
          title={p1On && gamepad?.p1Id ? shortPadName(gamepad.p1Id) : 'Controller offline — connect a pad or use the keys'}
        >
          <i aria-hidden="true" />PAD
        </span>
      )}
      <span className="pd-padlegend__sep" aria-hidden="true">
        ·
      </span>
      <span className="pd-padlegend__item">
        <b className="pd-padlegend__btn pd-padlegend__btn--a">A</b> STRIKE
      </span>
      <span className="pd-padlegend__item">
        <b className="pd-padlegend__btn pd-padlegend__btn--b">B</b> CHARGE
      </span>
      <span className="pd-padlegend__item">
        <b className="pd-padlegend__btn pd-padlegend__btn--x">X</b> GUARD
      </span>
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
  /** Duel shows both pads; solo (Ladder) shows one wider pad for the player. */
  variant?: 'duel' | 'solo';
  soloHints?: Record<Action, string>;
  /** Hide the controller legend (e.g. when gamepads are not the focus). */
  showPadLegend?: boolean;
  /** Live connection state for the two controller seats. */
  gamepad?: PadConnection | null;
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
export function DuelBand({
  started,
  phase,
  plan,
  onPick,
  variant = 'duel',
  soloHints = { STRIKE: 'A J 1', CHARGE: 'S K 2', GUARD: 'D L 3' },
  showPadLegend = true,
  gamepad = null,
}: DuelBandProps) {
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
  const center = showLock ? (
    <LockSign />
  ) : (
    <div className="pd-band__guide">
      <VerbCycle />
      {showPadLegend ? <PadLegend variant={variant} gamepad={gamepad} /> : null}
    </div>
  );

  if (variant === 'solo') {
    return (
      <section
        className={cn('pd-band', 'pd-band--choose', 'pd-band--solo', showLock && 'pd-band--locked')}
        data-testid="duel-band"
        aria-label={showLock ? 'Player locked in' : 'Moves and rules'}
      >
        <SoloPad hints={soloHints} onPick={(action) => onPick(0, action)} disabled={padsDisabled} />
        <div className="pd-band__center">{center}</div>
      </section>
    );
  }

  return (
    <section
      className={cn('pd-band', 'pd-band--choose', showLock && 'pd-band--locked')}
      data-testid="duel-band"
      aria-label={showLock ? 'Players locked in' : 'Moves and rules'}
    >
      <DuelPad player={0} onPick={(action) => onPick(0, action)} disabled={padsDisabled} />
      <div className="pd-band__center">{center}</div>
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
      <div className="pd-intro__controls">
        <span className="pd-intro__keys">
          <b>P1</b> A STRIKE · S CHARGE · D GUARD
          <br />
          <b>P2</b> J STRIKE · K CHARGE · L GUARD
        </span>
        <PadFace className="pd-intro__pad" />
      </div>
      <p className="pd-intro__ready">Get ready…</p>
    </div>
  );
}

/**
 * Drawn gamepad face-button layout: Y unused on top, X (left) GUARD, B (right) CHARGE,
 * A (bottom) STRIKE. Colors follow the move palette.
 */
export function PadFace({ className }: { className?: string }) {
  return (
    <div
      className={cn('ps-padface', className)}
      role="img"
      aria-label="Controller face buttons: bottom A is STRIKE, right B is CHARGE, left X is GUARD; top Y is unused."
    >
      <span className="ps-padface__btn ps-padface__btn--y" aria-hidden="true">
        <b>Y</b>
        <small>—</small>
      </span>
      <span className="ps-padface__btn ps-padface__btn--x" aria-hidden="true">
        <b>X</b>
        <small>GUARD</small>
      </span>
      <span className="ps-padface__btn ps-padface__btn--b" aria-hidden="true">
        <b>B</b>
        <small>CHARGE</small>
      </span>
      <span className="ps-padface__btn ps-padface__btn--a" aria-hidden="true">
        <b>A</b>
        <small>STRIKE</small>
      </span>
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

