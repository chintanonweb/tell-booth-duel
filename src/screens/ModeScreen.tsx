import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Crown, Settings } from '../store/types';
import { LADDER_STAGES } from '../game/ladder';
import { ActionIcon, ArrowRightIcon, BackIcon, BotIcon, CrownIcon, SparkleIcon, UsersIcon } from '../components/icons';
import { RulesStrip } from '../components/rules';
import { cn } from '../lib/misc';

export interface ModeScreenProps {
  crown: Crown | null;
  settings: Settings;
  onDuel: () => void;
  onLadder: () => void;
  onBack: () => void;
  onOpenRules: () => void;
}

const IDLE_MS = 25_000;

export function ModeScreen({ crown, settings, onDuel, onLadder, onBack, onOpenRules }: ModeScreenProps) {
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!settings.boothAutoReset) return;
    const arm = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => onBack(), IDLE_MS);
    };
    arm();
    const activity = () => arm();
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
    };
  }, [onBack, settings.boothAutoReset]);

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 py-4 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to attract screen" data-testid="mode-back">
            <BackIcon className="h-5 w-5" />
          </button>
          <div>
            <p className="text-2xl leading-none font-bold tracking-tight">TELL</p>
            <p className="kicker !text-[10px]">Pick your match</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {crown ? (
            <span className="badge badge-gold !normal-case" title="Current King-of-the-Hill champion">
              <CrownIcon className="h-4 w-4" /> {crown.name} · reign ×{crown.reign}
            </span>
          ) : (
            <span className="badge">
              <CrownIcon className="h-4 w-4" /> Crown vacant
            </span>
          )}
          <button type="button" className="btn btn-ghost !min-h-10 !rounded-xl !px-3.5 !py-2 text-sm" onClick={onOpenRules}>
            How to play
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center py-6">
        <h1 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">Two ways to play</h1>
        <p className="mx-auto mt-2 max-w-2xl text-center text-fog">
          Pick in secret. Win the reveal. Repeat your winning move and it&rsquo;s worth <strong className="text-gold">double</strong> &mdash; unless they read you.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <button type="button" className="mode-card mode-card-duel" onClick={onDuel} data-testid="mode-duel">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="kicker !text-p1">2 players · one keyboard</p>
                <h2 className="mt-1 text-4xl font-bold tracking-tight sm:text-5xl">DUEL</h2>
              </div>
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-p1/30 bg-p1/10 text-p1">
                <UsersIcon className="h-8 w-8" />
              </span>
            </div>
            <p className="max-w-md text-base text-slate-200">
              Face a friend on one screen. First to 5 takes the round &mdash; and the Crown is on the line.
            </p>

            <div className="mt-auto grid gap-2 sm:grid-cols-2">
              <div className="glass-line rounded-2xl px-3 py-2.5">
                <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-p1 uppercase">Player 1</p>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-200">
                  <Key> A </Key> Strike <Key> S </Key> Charge <Key> D </Key> Guard
                </div>
              </div>
              <div className="glass-line rounded-2xl px-3 py-2.5">
                <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-p2 uppercase">Player 2</p>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-200">
                  <Key> J </Key> Strike <Key> K </Key> Charge <Key> L </Key> Guard
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.16em] text-p1 uppercase">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-p1/40 bg-p1/10">1</span>
                Start duel
              </span>
              <ArrowRightIcon className="h-5 w-5 text-p1" />
            </div>
          </button>

          <button type="button" className="mode-card mode-card-ladder" onClick={onLadder} data-testid="mode-ladder">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="kicker !text-gold">Solo · beat the scouts</p>
                <h2 className="mt-1 text-4xl font-bold tracking-tight sm:text-5xl">THE LADDER</h2>
              </div>
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10 text-gold">
                <BotIcon bot="HOUSE" className="h-8 w-8" />
              </span>
            </div>
            <p className="max-w-md text-base text-slate-200">
              Three bots. Each one reads you differently. The House studies your patterns, plays the counter, and reports the strongest tell the data supports.
            </p>

            <div className="mt-auto space-y-2">
              {LADDER_STAGES.map((stage, i) => (
                <div key={stage.bot} className="glass-line flex items-center gap-2.5 rounded-2xl px-3 py-2">
                  <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5', i === 2 ? 'text-gold' : i === 1 ? 'text-guard' : 'text-charge')}>
                    <BotIcon bot={stage.bot} className="h-4 w-4" />
                  </span>
                  <span className="w-24 shrink-0 text-sm font-semibold">{stage.name}</span>
                  <span className="truncate text-xs text-fog">{stage.blurb}</span>
                  <span className="ml-auto shrink-0 font-mono text-[10px] font-bold tracking-widest text-fog">TO {stage.target}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ActionIcon action="STRIKE" className="h-4 w-4 text-strike" /> <Key>A</Key>/<Key>J</Key>/<Key>1</Key>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ActionIcon action="CHARGE" className="h-4 w-4 text-charge" /> <Key>S</Key>/<Key>K</Key>/<Key>2</Key>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ActionIcon action="GUARD" className="h-4 w-4 text-guard" /> <Key>D</Key>/<Key>L</Key>/<Key>3</Key>
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.16em] text-gold uppercase">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-gold/40 bg-gold/10">2</span>
                Climb the ladder
              </span>
              <ArrowRightIcon className="h-5 w-5 text-gold" />
            </div>
          </button>
        </div>

        <div className="panel mt-5 rounded-3xl px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <SparkleIcon className="h-4 w-4 text-gold" />
              The cycle &mdash; and the TELL rule in one line
            </p>
            <RulesStrip compact />
          </div>
          <p className="mt-2 text-center text-sm text-fog sm:text-left">
            Your winning move is armed as a <strong className="text-gold">TELL</strong>. Repeat it next round: whoever wins that round gets <strong>2 points</strong>.
          </p>
        </div>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-fog/80">
        <span>Tap a mode or press 1 / 2 · Esc returns to attract</span>
        <span>Touch screens: tap the tiles on your side</span>
      </footer>
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="keycap !h-6 !min-w-6 !px-1.5 !text-[11px]">{children}</kbd>;
}
