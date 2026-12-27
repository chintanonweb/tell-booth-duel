import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ActionChip, actionToneClass } from './game-ui';
import { ActionIcon, ArrowRightIcon, CloseIcon } from './icons';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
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
        className="panel anim-fade-up max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-3xl p-5 sm:p-7"
        data-testid="rules-modal"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-[0.24em] text-p1 uppercase">How to play</p>
            <h2 id="rules-title" className="mt-1 text-3xl font-bold tracking-tight">
              Three moves. One tell.
            </h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close rules">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <ol className="mt-5 space-y-4 text-[15px] leading-relaxed text-slate-200">
          <RuleStep n={1} title="Pick one move in secret">
            Both players choose at the same time. The screen only shows <strong>LOCKED</strong> — never your move — until the reveal.
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {CYCLE.map(({ action, verb }) => (
                <div key={action} className="glass-line flex items-center gap-2.5 rounded-2xl p-2.5">
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5', actionToneClass(action))}>
                    <ActionIcon action={action} className="h-6 w-6" />
                  </span>
                  <span className="text-sm">
                    <strong className={actionToneClass(action)}>{action}</strong>
                    <br />
                    <span className="text-fog">{verb}</span>
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm text-fog">Same move from both players = CLASH. No points, no armed tell.</p>
          </RuleStep>

          <RuleStep n={2} title="Winner banks the points — and arms a TELL">
            A round win is <strong>+1</strong>. The move that won becomes the winner&rsquo;s <strong className="text-gold">TELL</strong> for the next round: if they
            repeat it, that next round is worth <strong>2 points</strong> to whoever wins it.
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-2xl border border-gold/40 bg-gold/10 p-3">
                <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-gold uppercase">TELL · repeat and win</p>
                <p className="mt-1 text-sm text-slate-200">You play the armed move again and it wins: <strong>+2</strong> for you.</p>
              </div>
              <div className="rounded-2xl border border-rose/40 bg-rose/10 p-3">
                <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-rose uppercase">READ · they caught you</p>
                <p className="mt-1 text-sm text-slate-200">You repeat the armed move and lose: your rival gets <strong>+2</strong>.</p>
              </div>
            </div>
            <p className="mt-2 text-sm text-fog">
              Switch to a different move and the round is worth the normal +1. The armed TELL is always visible to both players — and the crowd.
            </p>
          </RuleStep>

          <RuleStep n={3} title="First to 5 takes the booth">
            <strong>Duel:</strong> first to 5 points. <strong>The Ladder:</strong> Rookie (first to 2), Analyst (first to 3), then The House (first to 4) — the House learns your
            habits and plays the counter. If the time cap runs out after the round in progress, the leader wins; a tie goes to sudden-death rounds.
          </RuleStep>

          <RuleStep n={4} title="Controls">
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <div className="glass-line rounded-2xl p-3">
                <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-p1 uppercase">Duel · two players</p>
                <p className="mt-1">
                  P1: <Kbd>A</Kbd> STRIKE <Kbd>S</Kbd> CHARGE <Kbd>D</Kbd> GUARD
                </p>
                <p className="mt-1">
                  P2: <Kbd>J</Kbd> STRIKE <Kbd>K</Kbd> CHARGE <Kbd>L</Kbd> GUARD
                </p>
                <p className="mt-1 text-fog">Or tap the tiles on your half of a tablet.</p>
              </div>
              <div className="glass-line rounded-2xl p-3">
                <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-gold uppercase">The Ladder · solo</p>
                <p className="mt-1">
                  Use <Kbd>A</Kbd> <Kbd>J</Kbd> <Kbd>1</Kbd> for STRIKE, <Kbd>S</Kbd> <Kbd>K</Kbd> <Kbd>2</Kbd> for CHARGE, <Kbd>D</Kbd> <Kbd>L</Kbd> <Kbd>3</Kbd> for GUARD.
                </p>
                <p className="mt-1 text-fog">Or tap the action tiles.</p>
              </div>
            </div>
          </RuleStep>
        </ol>

        <div className="mt-5 flex justify-end">
          <button type="button" className="btn btn-primary !min-h-11" onClick={onClose}>
            Got it <ArrowRightIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function RuleStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-p1/15 font-mono text-sm font-bold text-p1">{n}</span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-white">{title}</h3>
        <div className="mt-1 text-slate-300">{children}</div>
      </div>
    </li>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="keycap mx-0.5 !h-6 !min-w-6 !px-1.5 !text-[11px]">{children}</kbd>;
}
