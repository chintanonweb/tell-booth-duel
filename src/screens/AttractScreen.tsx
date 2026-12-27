import type { Crown } from '../store/types';
import type { DuelistRow } from '../analytics/leaderboards';
import { ActionIcon, CrownIcon, ExpandIcon, SoundOffIcon, SoundOnIcon, SparkleIcon, TrophyIcon } from '../components/icons';
import { RulesStrip } from '../components/rules';
import { canFullscreen, toggleFullscreen } from '../lib/misc';

export interface AttractScreenProps {
  crown: Crown | null;
  topDuelist: DuelistRow | null;
  onStart: () => void;
  onOpenRules: () => void;
  onOpenBoard: () => void;
  onOpenOps: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}

export function AttractScreen({
  crown,
  topDuelist,
  onStart,
  onOpenRules,
  onOpenBoard,
  onOpenOps,
  soundOn,
  onToggleSound,
}: AttractScreenProps) {
  return (
    <div className="relative z-10 flex min-h-dvh flex-col px-4 py-4 sm:px-6 lg:px-10">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-p1">
            <SparkleIcon className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <p className="kicker !tracking-[0.18em] !text-slate-300">Cloud9 × JetBrains Hackathon 2026</p>
            <p className="text-xs text-fog">Category 3 · Event Mini Game</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="icon-btn" onClick={onToggleSound} aria-label={soundOn ? 'Mute sound' : 'Turn sound on'} data-testid="toggle-sound">
            {soundOn ? <SoundOnIcon className="h-5 w-5" /> : <SoundOffIcon className="h-5 w-5" />}
          </button>
          {canFullscreen() ? (
            <button type="button" className="icon-btn" onClick={() => void toggleFullscreen()} aria-label="Toggle fullscreen">
              <ExpandIcon className="h-5 w-5" />
            </button>
          ) : null}
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center py-4 text-center">
        <p className="kicker anim-fade-up">A booth duel of reads</p>
        <h1 className="wordmark mt-2 select-none" data-testid="wordmark">
          TELL
        </h1>
        <p className="anim-fade-up mt-3 max-w-xl text-lg font-medium text-slate-200 sm:text-2xl" data-testid="tagline">
          Every rival has a <span className="text-gold">tell</span>.
        </p>

        <div className="mt-5 flex items-center justify-center gap-3 sm:gap-5" aria-hidden="true">
          {(['STRIKE', 'CHARGE', 'GUARD'] as const).map((action, i) => (
            <div
              key={action}
              className="anim-float relative flex h-[5.2rem] w-[5.2rem] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] sm:h-28 sm:w-28"
              style={{ animationDelay: `${-i * 1.4}s` }}
            >
              <ActionIcon
                action={action}
                className={action === 'STRIKE' ? 'h-10 w-10 text-strike sm:h-12 sm:w-12' : action === 'CHARGE' ? 'h-10 w-10 text-charge sm:h-12 sm:w-12' : 'h-10 w-10 text-guard sm:h-12 sm:w-12'}
              />
              <span className="mt-1 font-mono text-[10px] font-bold tracking-[0.16em] text-slate-300">{action}</span>
            </div>
          ))}
        </div>

        <RulesStrip className="mt-5 max-w-3xl" />

        <button type="button" className="btn btn-primary anim-glow mt-6 !min-h-14 !rounded-2xl !px-8 !text-lg" onClick={onStart} data-testid="start-button">
          PRESS SPACE OR TAP TO PLAY
        </button>
        <p className="mt-2 text-sm text-fog">
          45 seconds · first to 5 · repeat a winning move and it&rsquo;s worth <strong className="text-gold">double</strong>
        </p>
      </main>

      <footer className="mt-auto flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="panel flex items-center gap-3 rounded-2xl px-4 py-3" data-testid="attract-crown">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
              <CrownIcon className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="kicker !text-[10px]">The Crown</p>
              {crown ? (
                <p className="truncate text-lg font-bold">
                  {crown.name} <span className="font-mono text-xs font-semibold text-gold">REIGN ×{crown.reign}</span>
                </p>
              ) : (
                <p className="truncate text-sm font-semibold text-slate-200">Vacant — win it at the booth</p>
              )}
            </div>
          </div>
          <div className="panel flex items-center gap-3 rounded-2xl px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-p1/15 text-p1">
              <TrophyIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="kicker !text-[10px]">Today&rsquo;s top duelist</p>
              {topDuelist ? (
                <p className="truncate text-lg font-bold">
                  {topDuelist.name} <span className="font-mono text-xs font-semibold text-p1">{topDuelist.wins}W · {topDuelist.matches}M</span>
                </p>
              ) : (
                <p className="truncate text-sm font-semibold text-slate-200">Nobody yet — be first</p>
              )}
            </div>
          </div>
          <div className="panel flex items-center justify-between gap-2 rounded-2xl px-4 py-3">
            <div>
              <p className="kicker !text-[10px]">Staff</p>
              <p className="text-sm font-semibold text-slate-200">
                <kbd className="keycap !h-6 !min-w-6 !px-1.5 !text-[10px]">B</kbd> board · <kbd className="keycap !h-6 !min-w-6 !px-1.5 !text-[10px]">O</kbd> ops
              </p>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className="btn btn-ghost !min-h-9 !rounded-xl !px-3 !py-1.5 !text-xs" onClick={onOpenBoard}>
                Board
              </button>
              <button type="button" className="btn btn-ghost !min-h-9 !rounded-xl !px-3 !py-1.5 !text-xs" onClick={onOpenOps}>
                Ops
              </button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fog/80">
          <span>No Wi-Fi needed · original art &amp; sound · nothing leaves this device</span>
          <button type="button" className="underline decoration-dotted underline-offset-4 hover:text-slate-200" onClick={onOpenRules}>
            Full rules
          </button>
        </div>
      </footer>
    </div>
  );
}
