import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ActionChip } from './game-ui';
import { ArrowRightIcon, CloseIcon } from './icons';
import { PadFace, PaperKey } from './paper-ui';
import { MoveChip } from './duel-paper';
import { cn } from '../lib/misc';

const CYCLE: Array<{ action: 'STRIKE' | 'CHARGE' | 'GUARD'; verb: string }> = [
  { action: 'STRIKE', verb: 'interrupts CHARGE' },
  { action: 'CHARGE', verb: 'breaks GUARD' },
  { action: 'GUARD', verb: 'blocks STRIKE' },
];

/** Accessible dominance-cycle strip: STRIKE › CHARGE › GUARD › STRIKE. */
export function RulesStrip({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div
      className={cn('flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1.5', className)}
      role="img"
      aria-label="Strike interrupts Charge. Charge breaks Guard. Guard blocks Strike."
    >
      {CYCLE.map(({ action, verb }) => (
        <span key={action} className="inline-flex items-center gap-1.5">
          <ActionChip action={action} />
          {compact ? (
            <ArrowRightIcon className="h-3.5 w-3.5 text-fog/70" />
          ) : (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold tracking-[0.08em] text-fog uppercase">
              {verb}
            </span>
          )}
        </span>
      ))}
      <ActionChip action="STRIKE" />
    </div>
  );
}

export function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0] as HTMLElement;
        const last = focusables[focusables.length - 1] as HTMLElement;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    const prevFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ps-rules__backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="rules-backdrop"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        className="ps-rules__panel anim-fade-up"
        data-testid="rules-modal"
      >
        <div className="ps-rules__head">
          <div>
            <p className="ps-kicker">How to play</p>
            <h2 id="rules-title" className="ps-rules__title">
              Three moves. One tell.
            </h2>
          </div>
          <button ref={closeRef} type="button" className="ps-iconbtn ps-rules__close" onClick={onClose} aria-label="Close rules">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <ol className="ps-rules__steps">
          <RuleStep n={1} title="Pick one move in secret">
            <p>
              Both players choose at the same time. The screen only shows <strong>LOCKED</strong> — never your move — until the
              reveal.
            </p>
            <div className="ps-rules__moves">
              {CYCLE.map(({ action, verb }) => (
                <div key={action} className={cn('ps-rules__move', `ps-rules__move--${action.toLowerCase()}`)}>
                  <MoveChip action={action} />
                  <span className="ps-rules__verb">{verb}</span>
                </div>
              ))}
            </div>
            <p className="ps-rules__note">
              Same move from both players = <strong>CLASH</strong>. No points, no armed tell.
            </p>
          </RuleStep>

          <RuleStep n={2} title="Winner banks the points — and arms a TELL">
            <p>
              A round win is <strong>+1</strong>. The move that won becomes the winner&rsquo;s <strong>TELL</strong> for the next
              round: if they repeat it, that next round is worth <strong>2 points</strong> to whoever wins it.
            </p>
            <div className="ps-rules__callouts">
              <div className="ps-rules__callout ps-rules__callout--tell">
                <p className="ps-rules__callouttitle">TELL · repeat and win</p>
                <p>You play the armed move again and it wins: <strong>+2</strong> for you.</p>
              </div>
              <div className="ps-rules__callout ps-rules__callout--read">
                <p className="ps-rules__callouttitle">READ · they caught you</p>
                <p>You repeat the armed move and lose: your rival gets <strong>+2</strong>.</p>
              </div>
            </div>
            <p className="ps-rules__note">
              Switch moves and the round is worth the normal +1. Everyone can see the armed TELL.
            </p>
          </RuleStep>

          <RuleStep n={3} title="First to 5 takes the booth">
            <p>
              <strong>Duel:</strong> first to 5 points. The choose window is 8 s in round 1 (the match clock is paused while you
              learn), 3.5 s in round 2 and 2.5 s from round 3 on. <strong>The Ladder:</strong> Rookie (first to 2), Analyst (first
              to 3), then The House (first to 4) — one rematch after a first loss to Rookie or a drawn stage. If the time cap runs
              out after the round in progress, the leader wins; a tie goes to sudden-death rounds.
            </p>
          </RuleStep>

          <RuleStep n={4} title="Controls">
            <div className="ps-rules__controls">
              <div className="ps-rules__control">
                <p className="ps-rules__controltitle">Duel · two players</p>
                <p>
                  P1: <PaperKey>A</PaperKey> STRIKE <PaperKey>S</PaperKey> CHARGE <PaperKey>D</PaperKey> GUARD
                </p>
                <p>
                  P2: <PaperKey>J</PaperKey> STRIKE <PaperKey>K</PaperKey> CHARGE <PaperKey>L</PaperKey> GUARD
                </p>
                <p className="ps-rules__note">Or tap the tiles on your half of a tablet.</p>
              </div>
              <div className="ps-rules__control ps-rules__control--pad">
                <PadFace className="ps-rules__padface" />
                <p className="ps-rules__padtext">
                  <b>A</b> STRIKE · <b>B</b> CHARGE · <b>X</b> GUARD
                  <br />
                  <span>One pad each. Connect any time.</span>
                </p>
              </div>
            </div>
            <div className="ps-rules__control">
              <p className="ps-rules__controltitle">The Ladder · solo</p>
              <p>
                <PaperKey>A</PaperKey>/
                <PaperKey>J</PaperKey>/<PaperKey>1</PaperKey> STRIKE · <PaperKey>S</PaperKey>/<PaperKey>K</PaperKey>/
                <PaperKey>2</PaperKey> CHARGE · <PaperKey>D</PaperKey>/<PaperKey>L</PaperKey>/<PaperKey>3</PaperKey> GUARD.
              </p>
              <p className="ps-rules__note">Controller 1 works too. Esc leaves a match.</p>
            </div>
          </RuleStep>
        </ol>

        <div className="ps-rules__foot">
          <button type="button" className="ps-btn ps-btn--ink ps-btn--md" onClick={onClose}>
            Got it <ArrowRightIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function RuleStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="ps-rules__step">
      <span className="ps-rules__num" aria-hidden="true">
        {n}
      </span>
      <div className="ps-rules__stepbody">
        <h3 className="ps-rules__stephead">{title}</h3>
        <div className="ps-rules__steptext">{children}</div>
      </div>
    </li>
  );
}
