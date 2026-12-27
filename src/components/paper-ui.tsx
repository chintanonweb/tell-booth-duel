import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import type { Action } from '../game/types';
import { verbParts } from '../game/duel-presentation';
import type { FighterPose } from '../game/duel-presentation';
import { ActionIcon } from './icons';
import { MoveChip, PadFace, SkyLayer } from './duel-paper';

export { PadFace };
import { Fighter } from './duel-fighters';
import { cn } from '../lib/misc';

/* -------------------------------------------------------------------------- */
/*                         Paper Sky page building blocks                      */
/* -------------------------------------------------------------------------- */

/** Full-page Paper Sky surface for non-duel screens (Attract, Mode, Ladder report, Board). */
export function PaperSkyPage({
  className,
  children,
  testId,
}: {
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div className={cn('ps-screen', className)} data-testid={testId}>
      <div className="ps-world">
        <SkyLayer />
        <div className="ps-content">{children}</div>
      </div>
    </div>
  );
}

/** Paper-pill TELL wordmark with an optional mono sub-label (e.g. "BOOTH DUEL"). */
export function PaperBrand({ sub, className }: { sub?: string; className?: string }) {
  return (
    <span className={cn('ps-brand', className)}>
      <span className="ps-brand__dot" aria-hidden="true" />
      <span className="ps-brand__word">TELL</span>
      {sub ? <small>{sub}</small> : null}
    </span>
  );
}

/** Round paper icon button (back, sound, fullscreen, close). */
export function PaperIconButton({
  label,
  onClick,
  children,
  testId,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; testId?: string }) {
  return (
    <button
      type="button"
      className={cn('ps-iconbtn', className)}
      onClick={onClick}
      aria-label={label}
      data-testid={testId}
      {...rest}
    >
      {children}
    </button>
  );
}

export type PaperButtonVariant = 'ink' | 'paper' | 'sky' | 'coral' | 'mint';
export type PaperButtonSize = 'sm' | 'md' | 'lg';

/** Chunky paper sticker button. Ink is the primary action, paper is secondary. */
export function PaperButton({
  variant = 'ink',
  size = 'md',
  className,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: PaperButtonVariant; size?: PaperButtonSize }) {
  return (
    <button type={type} className={cn('ps-btn', `ps-btn--${variant}`, `ps-btn--${size}`, className)} {...rest}>
      {children}
    </button>
  );
}

/** Cream paper card with thick ink outline and hard offset shadow. */
export function PaperCard({
  className,
  children,
  tone = 'plain',
  testId,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { tone?: 'plain' | 'sky' | 'coral' | 'mint' | 'rose'; testId?: string }) {
  return (
    <div className={cn('ps-card', tone !== 'plain' && `ps-card--${tone}`, className)} data-testid={testId} {...rest}>
      {children}
    </div>
  );
}

/** Paper pill badge (ink / paper / seat / status tones). */
export function PaperBadge({
  tone = 'ink',
  className,
  children,
  testId,
  title,
}: {
  tone?: 'ink' | 'paper' | 'p1' | 'p2' | 'mint' | 'rose' | 'sky';
  className?: string;
  children: ReactNode;
  testId?: string;
  title?: string;
}) {
  return (
    <span className={cn('ps-badge', `ps-badge--${tone}`, className)} data-testid={testId} title={title}>
      {children}
    </span>
  );
}

/** Small square icon tile used at the start of paper cards. */
export function PaperMedal({
  tone = 'sky',
  className,
  children,
}: {
  tone?: 'sky' | 'coral' | 'mint' | 'rose' | 'strike' | 'charge' | 'guard' | 'ink';
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('ps-medal', `ps-medal--${tone}`, className)} aria-hidden="true">
      {children}
    </span>
  );
}

/** Ink keycap with cream text. */
export function PaperKey({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('ps-key', className)}>{children}</kbd>;
}

/** The three verbs as chips on one row (wraps on narrow widths). */
export function PaperVerbsRow({ className }: { className?: string }) {
  return (
    <div
      className={cn('ps-verbs', className)}
      role="img"
      aria-label="STRIKE interrupts CHARGE. CHARGE breaks GUARD. GUARD blocks STRIKE."
    >
      {verbParts().map(({ first, verb, second }) => (
        <span key={first} className="ps-verb">
          <MoveChip action={first} /> <span className="ps-verb__word">{verb}</span> <MoveChip action={second} />
        </span>
      ))}
    </div>
  );
}

/** Colored move medallion with glyph + label, used on Attract and Mode. */
export function PaperMoveMedallion({ action, className }: { action: Action; className?: string }) {
  return (
    <span className={cn('ps-medallion', `ps-medallion--${action.toLowerCase()}`, className)}>
      <span className="ps-medallion__icon" aria-hidden="true">
        <ActionIcon action={action} className="h-full w-full" />
      </span>
      <span className="ps-medallion__label">{action}</span>
    </span>
  );
}

/** Paper-framed fighter art. P1 NIMBUS faces right, P2 EMBER faces left (toward each other). */
export function PaperFighterArt({
  side,
  pose = 'idle',
  className,
  label,
}: {
  side: 'p1' | 'p2';
  pose?: FighterPose;
  className?: string;
  label?: string;
}) {
  return (
    <div className={cn('ps-art', `ps-art--${side}`, className)}>
      <Fighter side={side} pose={pose} label={label} />
    </div>
  );
}
