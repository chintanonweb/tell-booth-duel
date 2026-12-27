import type { CSSProperties } from 'react';
import type { Action, BotId, MatchState, RoundOutcome } from '../game/types';
import { ACTION_META, outcomeVerbSentence, roundOutcomeText, winsAgainst } from '../game/rules';
import { cn } from '../lib/misc';
import { ActionIcon, BotIcon, CheckIcon, CrownIcon, LockIcon, SparkleIcon } from './icons';

export function actionStyle(action: Action): CSSProperties {
  return { '--action': `var(${ACTION_META[action].colorVar})` } as CSSProperties;
}

export function actionToneClass(action: Action): string {
  switch (action) {
    case 'STRIKE':
      return 'text-strike';
    case 'CHARGE':
      return 'text-charge';
    case 'GUARD':
      return 'text-guard';
  }
}

/* ------------------------------- ScorePips -------------------------------- */

export function ScorePips({ score, target, tone }: { score: number; target: number; tone: 'p1' | 'p2' }) {
  const pips = Array.from({ length: target }, (_, i) => i < Math.min(score, target));
  return (
    <div
      className="flex items-center gap-1"
      role="img"
      aria-label={`${score} of ${target} points`}
      data-testid={`pips-${tone}`}
    >
      {pips.map((filled, i) => (
        <span
          key={i}
          className={cn(
            'h-2.5 w-5 rounded-full transition-all duration-300 sm:h-3 sm:w-6',
            filled
              ? tone === 'p1'
                ? 'bg-p1 shadow-[0_0_12px_rgba(52,217,242,0.7)]'
                : 'bg-p2 shadow-[0_0_12px_rgba(255,122,102,0.7)]'
              : 'bg-white/10',
          )}
        />
      ))}
    </div>
  );
}

/* ------------------------------- TellBadge -------------------------------- */

export function TellBadge({ action, compact = false }: { action: Action; compact?: boolean }) {
  return (
    <span
      className="badge badge-gold anim-glow max-w-full"
      data-testid="tell-badge"
      aria-label={`Tell armed: repeat ${action} for double points`}
      title={`TELL armed: repeat ${action} next round — worth 2 points to whoever wins the round`}
    >
      <ActionIcon action={action} className="h-4 w-4" />
      <span className="truncate">
        {compact ? `TELL ${action} ×2` : `TELL ARMED · ${action} ×2`}
      </span>
    </span>
  );
}

/* ------------------------------- ActionChip ------------------------------- */

export function ActionChip({ action, className }: { action: Action; className?: string }) {
  return (
    <span className={cn('action-chip', className)} style={actionStyle(action)}>
      <ActionIcon action={action} className="h-3.5 w-3.5" />
      {ACTION_META[action].label}
    </span>
  );
}

/* ------------------------------ PlayerPanel ------------------------------- */

export type PanelStatus = 'choose' | 'locked' | 'thinking' | 'reveal' | 'waiting';

export interface PlayerPanelProps {
  side: 'left' | 'right';
  label: string;
  tagline?: string;
  tone: 'p1' | 'p2';
  score: number;
  target: number;
  armed: Action | null;
  status: PanelStatus;
  lastActions: Array<Action | null>;
  bot?: BotId | null;
  className?: string;
}

export function PlayerPanel({
  side,
  label,
  tagline,
  tone,
  score,
  target,
  armed,
  status,
  lastActions,
  bot,
  className,
}: PlayerPanelProps) {
  const toneText = tone === 'p1' ? 'text-p1' : 'text-p2';
  const toneBorder = tone === 'p1' ? 'border-p1/30' : 'border-p2/30';
  return (
    <section
      className={cn('panel min-w-0 rounded-3xl border p-3 sm:p-4', toneBorder, className)}
      aria-label={`${label} score ${score} of ${target}`}
      data-testid={`panel-${tone}`}
    >
      <div className={cn('flex items-center gap-2', side === 'right' && 'sm:flex-row-reverse')}>
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5', toneText)}>
          {bot ? <BotIcon bot={bot} className="h-5 w-5" /> : tone === 'p1' ? <SparkleIcon className="h-5 w-5" /> : <CrownIcon className="h-5 w-5" />}
        </span>
        <div className={cn('min-w-0 flex-1', side === 'right' && 'text-right sm:text-right')}>
          <p className={cn('truncate font-mono text-[11px] font-bold tracking-[0.18em] uppercase', toneText)}>{label}</p>
          {tagline ? <p className="truncate text-xs text-fog">{tagline}</p> : null}
        </div>
        <StatusPill status={status} />
      </div>

      <div className={cn('mt-3 flex items-end gap-3', side === 'right' && 'sm:flex-row-reverse')}>
        <span className={cn('score-value', toneText)}>{score}</span>
        <div className="flex flex-col gap-1.5 pb-1">
          <ScorePips score={score} target={target} tone={tone} />
          <div className={cn('flex items-center gap-1', side === 'right' && 'sm:justify-end')} aria-label="Recent moves">
            {[0, 1, 2].map((i) => {
              const a = lastActions[i] ?? null;
              return (
                <span
                  key={i}
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-lg border text-[0px]',
                    a ? 'border-white/10 bg-white/5' : 'border-dashed border-white/10',
                    a ? actionToneClass(a) : 'text-transparent',
                  )}
                >
                  {a ? <ActionIcon action={a} className="h-3.5 w-3.5" /> : '·'}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div className={cn('mt-3 flex min-h-7 flex-wrap items-center gap-2', side === 'right' && 'sm:justify-end')}>
        {armed ? <TellBadge action={armed} compact /> : <span className="font-mono text-[10px] tracking-[0.16em] text-fog/50 uppercase">No armed tell</span>}
      </div>
    </section>
  );
}

function StatusPill({ status }: { status: PanelStatus }) {
  if (status === 'locked') {
    return (
      <span className="locked-pill" data-testid="status-locked">
        <CheckIcon className="h-3.5 w-3.5" /> LOCKED
      </span>
    );
  }
  if (status === 'thinking') {
    return (
      <span className="thinking-pill" data-testid="status-thinking">
        THINKING<span className="thinking-dots" aria-hidden />
      </span>
    );
  }
  if (status === 'choose') {
    return (
      <span className="badge anim-pulse-soft" data-testid="status-choose">
        CHOOSING
      </span>
    );
  }
  if (status === 'reveal') {
    return <span className="badge">REVEAL</span>;
  }
  return <span className="badge opacity-60">READY</span>;
}

/* ------------------------------ ActionPad --------------------------------- */

export interface ActionPadProps {
  ownerLabel: string;
  tone: 'p1' | 'p2';
  hints: Record<Action, string>;
  onPick: (action: Action) => void;
  disabled: boolean;
  prefix: 'p1' | 'p2' | 'solo';
  className?: string;
}

export function ActionPad({ ownerLabel, tone, hints, onPick, disabled, prefix, className }: ActionPadProps) {
  const actions: Action[] = ['STRIKE', 'CHARGE', 'GUARD'];
  return (
    <div className={cn('grid grid-cols-3 gap-2 sm:gap-3', className)} role="group" aria-label={`${ownerLabel} moves`}>
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          className="action-tile"
          style={actionStyle(action)}
          disabled={disabled}
          onPointerDown={(e) => {
            e.preventDefault();
            if (!disabled) onPick(action);
          }}
          onClick={(e) => {
            // Keyboard activation (Enter/Space) fires click with detail 0; pointer clicks are handled on pointerdown.
            if (e.detail === 0 && !disabled) onPick(action);
          }}
          aria-label={`${ownerLabel}: choose ${action} (${hints[action]})`}
          data-testid={`pick-${prefix}-${action}`}
        >
          <ActionIcon action={action} className="tile-icon h-8 w-8 sm:h-9 sm:w-9" />
          <span className="action-label">{action}</span>
          <span className="keycap !h-6 !min-w-0 !px-1.5 !text-[10px]">{hints[action]}</span>
        </button>
      ))}
      <span className="sr-only" style={{ color: tone === 'p1' ? 'var(--color-p1)' : 'var(--color-p2)' }}>
        {ownerLabel}
      </span>
    </div>
  );
}

/* -------------------------- Reveal card + arena --------------------------- */

function RevealCard({ action, state, side, badge }: { action: Action; state: 'winner' | 'loser' | 'tie'; side: 'left' | 'right'; badge?: string }) {
  return (
    <div
      className={cn('reveal-card', side === 'left' ? 'anim-reveal-left' : 'anim-reveal-right')}
      style={actionStyle(action)}
      data-testid={`reveal-${side}`}
      data-action={action}
      data-state={state}
    >
      <ActionIcon action={action} className="h-12 w-12 sm:h-16 sm:w-16" />
      <span className="font-mono text-[11px] font-bold tracking-[0.16em] sm:text-sm">{ACTION_META[action].label}</span>
      {badge ? (
        <span className="badge badge-gold !px-2 !py-0.5 !text-[9px] sm:!text-[10px]">{badge}</span>
      ) : null}
    </div>
  );
}

function SuddenBanner() {
  return (
    <div className="anim-pop mb-2 flex justify-center">
      <span className="badge badge-gold">SUDDEN DEATH · NEXT CLEAR WINNER TAKES IT</span>
    </div>
  );
}

function outcomeTone(outcome: RoundOutcome, winner: 0 | 1 | 2): string {
  if (outcome === 'TELL' || outcome === 'READ') return 'text-gold';
  if (outcome === 'CLASH' || winner === 0) return 'text-fog';
  return winner === 1 ? 'text-p1' : 'text-p2';
}

export interface ArenaProps {
  state: MatchState;
  p1Label: string;
  p2Label: string;
}

/**
 * The center of the arena. Renders only public information: during choose and lock it never
 * shows which actions were picked. Choices become visible in the reveal phase only.
 */
export function Arena({ state, p1Label, p2Label }: ArenaProps) {
  if (state.phase === 'choose') {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-3 py-4 text-center" data-testid="arena-choose">
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.11]" aria-hidden>
          <ActionIcon action="STRIKE" className="anim-float absolute h-40 w-40 -translate-x-[115%] text-strike sm:h-56 sm:w-56" />
          <ActionIcon action="GUARD" className="anim-float absolute h-32 w-32 translate-x-[125%] text-guard [animation-delay:-2s] sm:h-44 sm:w-44" />
          <ActionIcon action="CHARGE" className="anim-float absolute h-24 w-24 text-charge [animation-delay:-1s] sm:h-36 sm:w-36" />
        </div>
        <div className="relative">
          {state.sudden ? <SuddenBanner /> : null}
          <p className="font-mono text-xs font-bold tracking-[0.3em] text-fog uppercase">
            {state.sudden ? `Sudden death · Round ${state.round}` : `Round ${state.round}`}
          </p>
          <h2 className="arena-title mt-1.5">CHOOSE YOUR MOVE</h2>
          <p className="mt-2 text-sm text-fog sm:text-base">
            Pick in secret. When both are locked, the reveal decides.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <ActionChip action="STRIKE" />
            <span className="text-xs font-bold tracking-widest text-fog">INTERRUPTS</span>
            <ActionChip action="CHARGE" />
            <span className="text-xs font-bold tracking-widest text-fog">·</span>
            <ActionChip action="CHARGE" />
            <span className="text-xs font-bold tracking-widest text-fog">BREAKS</span>
            <ActionChip action="GUARD" />
            <span className="text-xs font-bold tracking-widest text-fog">·</span>
            <ActionChip action="GUARD" />
            <span className="text-xs font-bold tracking-widest text-fog">BLOCKS</span>
            <ActionChip action="STRIKE" />
          </div>
        </div>
      </div>
    );
  }

  if (state.phase === 'locked') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-3 py-4 text-center" data-testid="arena-locked">
        {state.sudden ? <SuddenBanner /> : null}
        <div className="anim-pulse-soft mb-3 flex h-16 w-16 items-center justify-center rounded-full border-2 border-p1/50 bg-p1/10 sm:h-20 sm:w-20">
          <LockIcon className="h-8 w-8 text-p1 sm:h-9 sm:w-9" />
        </div>
        <h2 className="arena-title">LOCKED IN</h2>
        <p className="mt-2 text-sm text-fog sm:text-base">Revealing…</p>
        <div className="mt-4 h-1.5 w-48 overflow-hidden rounded-full bg-white/10 sm:w-64">
          <div
            className="h-full origin-left rounded-full bg-gradient-to-r from-p1 to-p2"
            style={{ animation: `bar-grow ${Math.max(120, state.config.lockBeatMs)}ms linear both` }}
          />
        </div>
      </div>
    );
  }

  if (state.phase === 'reveal' && state.lastOutcome) {
    const o = state.lastOutcome;
    const decisive = o.winner === 1 || o.winner === 2;
    const tellBadge = o.outcome === 'TELL' || o.outcome === 'READ' ? '×2' : undefined;
    const totalPoints = o.points[0] + o.points[1];
    const callout = roundOutcomeText(o.outcome, o.winner, totalPoints);
    const relation = !decisive
      ? 'Same move — the armed TELL is cleared.'
      : winsAgainst(o.p1, o.p2)
        ? outcomeVerbSentence(o.p1, o.p2)
        : outcomeVerbSentence(o.p2, o.p1);
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-3 py-2 text-center" data-testid="arena-reveal">
        <div className="flex w-full items-center justify-center gap-3 sm:gap-8">
          <div className="flex flex-col items-center gap-2">
            <RevealCard action={o.p1} side="left" state={!decisive ? 'tie' : o.winner === 1 ? 'winner' : 'loser'} badge={o.outcome === 'TELL' && o.winner === 1 ? tellBadge : undefined} />
            <span className="max-w-28 truncate font-mono text-[10px] font-bold tracking-[0.16em] text-p1 uppercase sm:text-xs">{p1Label}</span>
          </div>
          <div className="flex flex-col items-center gap-1 text-fog">
            <span className="font-mono text-xs font-bold tracking-[0.2em]">VS</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <RevealCard action={o.p2} side="right" state={!decisive ? 'tie' : o.winner === 2 ? 'winner' : 'loser'} badge={o.outcome === 'TELL' && o.winner === 2 ? tellBadge : undefined} />
            <span className="max-w-28 truncate font-mono text-[10px] font-bold tracking-[0.16em] text-p2 uppercase sm:text-xs">{p2Label}</span>
          </div>
        </div>
        <div key={`${o.round}-callout`} className="anim-pop mt-4 text-center" role="status" aria-live="polite">
          {state.sudden && decisive ? (
            <p className="mb-1 font-mono text-[11px] font-bold tracking-[0.2em] text-gold uppercase">Sudden death — {o.winner === 1 ? p1Label : p2Label} takes the match!</p>
          ) : null}
          <p className={cn('callout', outcomeTone(o.outcome, o.winner))} data-testid="callout">
            {callout}
          </p>
          <p className="mt-1 text-xs text-fog sm:text-sm" data-testid="reveal-relation">
            {relation}
            {o.outcome === 'READ' ? ' · the armed player repeated and got punished' : ''}
            {o.outcome === 'TELL' ? ' · the armed player landed the repeat' : ''}
            {o.outcome === 'WIN' ? (o.armedBefore[0] || o.armedBefore[1] ? ' · armed player switched moves' : '') : ''}
          </p>
        </div>
      </div>
    );
  }

  return <div className="flex-1" data-testid="arena-idle" />;
}
