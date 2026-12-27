import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useBoothData } from '../hooks/useBoothData';
import { computeDuelists, computeLadder, formatWinRate } from '../analytics/leaderboards';
import { LIVE_STALE_MS, type LiveMatch } from '../live/bus';
import { formatClock, screenUrl } from '../lib/misc';
import { formatDuration, formatShortDate } from '../store/types';
import { ActionChip, ScorePips, TellBadge } from '../components/game-ui';
import { ActionIcon, BackIcon, BotIcon, CrownIcon, QueueIcon, SparkleIcon, TrophyIcon } from '../components/icons';
import { RulesStrip } from '../components/rules';
import { shortOutcomeLabel } from '../game/rules';
import { cn } from '../lib/misc';

/**
 * Second-monitor spectator board (`?screen=board`).
 * Reads local data only: IndexedDB for persistence + BroadcastChannel/localStorage for live state.
 * Works with no network. Must be opened in the same browser profile as the game window on the
 * same machine (e.g. the booth laptop with an HDMI monitor attached).
 */
export function BoardScreen() {
  const api = useBoothData();
  const [live, setLive] = useState<{ payload: LiveMatch | null; at: number }>({ payload: null, at: 0 });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const unsubscribe = api.bus.subscribe((msg) => {
      if (msg.type === 'live') setLive({ payload: msg.payload, at: Date.now() });
    });
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      unsubscribe();
      window.clearInterval(tick);
    };
  }, [api.bus]);

  const liveActive = live.payload !== null && now - live.at < LIVE_STALE_MS;
  const range = api.settings.boardRange;
  const rangeLabel = range === 'all' ? 'ALL-TIME' : 'TODAY';
  const rangeOpts = { range, limit: 5 } as const;

  const duelists = useMemo(() => computeDuelists(api.matches, rangeOpts), [api.matches, range]);
  const ladder = useMemo(() => computeLadder(api.matches, rangeOpts), [api.matches, range]);

  if (!api.ready) {
    return (
      <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="kicker">TELL · Live board</p>
        <h1 className="text-4xl font-bold">Starting the live board…</h1>
        <p className="text-sm text-fog">Reading today&rsquo;s scores from this device.</p>
      </div>
    );
  }

  const clockText = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="relative z-10 flex min-h-dvh flex-col gap-3 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5 lg:px-8" data-testid="board">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-3xl leading-none font-bold tracking-[-0.05em] sm:text-4xl">TELL</span>
          <span className="badge badge-p1">
            <span className={cn('h-2 w-2 rounded-full', liveActive ? 'animate-pulse bg-mint' : 'bg-fog/50')} />
            LIVE BOARD
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="badge">{rangeLabel}</span>
          <span className="font-mono text-lg font-bold tabular text-slate-200 sm:text-xl" data-testid="board-clock">{clockText}</span>
          <a href={screenUrl('play')} className="btn btn-ghost !min-h-9 !rounded-xl !px-3 !py-1.5 !text-xs">
            <BackIcon className="h-4 w-4" /> Booth
          </a>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-[1.65fr_1fr]">
        <div className="flex min-h-0 flex-col gap-3 sm:gap-4">
          {/* ------------------------------ live panel ----------------------------- */}
          <section className="panel relative flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-[1.8rem] p-4 sm:min-h-[340px] sm:p-6" aria-label="Live match" data-testid="board-live">
            {liveActive && live.payload ? (
              <LivePanel live={live.payload} />
            ) : (
              <IdlePanel crownName={api.crown?.name ?? null} />
            )}
          </section>

          {/* ----------------------------- leaderboards ---------------------------- */}
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <section className="panel rounded-[1.6rem] p-4 sm:p-5" aria-label={`${rangeLabel} duelists leaderboard`} data-testid="board-duelists">
              <div className="flex items-center justify-between gap-2">
                <h2 className="kicker inline-flex items-center gap-2 !text-[11px] !text-p1">
                  <TrophyIcon className="h-4 w-4" /> {rangeLabel} duelists
                </h2>
                <span className="font-mono text-[10px] tracking-widest text-fog/70">WINS · MATCHES · WIN%</span>
              </div>
              {duelists.length === 0 ? (
                <EmptyBoardLine>No duels yet {range === 'today' ? 'today' : ''} — be the first name up here.</EmptyBoardLine>
              ) : (
                <ol className="mt-3 space-y-2">
                  {duelists.map((row, i) => (
                    <li key={row.name} className="flex items-center gap-3 rounded-2xl bg-white/[0.035] px-3 py-2" data-testid={`duelist-row-${i}`}>
                      <span className={cn('w-6 shrink-0 font-mono text-sm font-bold', i === 0 ? 'text-gold' : 'text-fog')}>{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-base font-bold tracking-[0.12em] text-white sm:text-lg">{row.name}</span>
                      <span className="font-mono text-sm font-bold text-p1 sm:text-base">{row.wins}W</span>
                      <span className="w-24 text-right font-mono text-xs whitespace-nowrap text-fog">{row.matches}M · {formatWinRate(row.winRate)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="panel rounded-[1.6rem] p-4 sm:p-5" aria-label={`${rangeLabel} ladder leaderboard`} data-testid="board-ladder">
              <div className="flex items-center justify-between gap-2">
                <h2 className="kicker inline-flex items-center gap-2 !text-[11px] !text-gold">
                  <BotIcon bot="HOUSE" className="h-4 w-4" /> {rangeLabel} ladder
                </h2>
                <span className="font-mono text-[10px] tracking-widest text-fog/70">STAGES · TIME</span>
              </div>
              {ladder.length === 0 ? (
                <EmptyBoardLine>No ladder runs {range === 'today' ? 'today' : ''} yet. Beat Rookie to get on the board.</EmptyBoardLine>
              ) : (
                <ol className="mt-3 space-y-2">
                  {ladder.map((row, i) => (
                    <li key={row.name} className="flex items-center gap-3 rounded-2xl bg-white/[0.035] px-3 py-2" data-testid={`ladder-row-${i}`}>
                      <span className={cn('w-6 shrink-0 font-mono text-sm font-bold', i === 0 ? 'text-gold' : 'text-fog')}>{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-base font-bold tracking-[0.12em] text-white sm:text-lg">{row.name}</span>
                      <span className={cn('badge !px-2 !text-[10px]', row.cleared === 3 && 'badge-gold')}>{row.cleared}/3</span>
                      <span className="w-14 text-right font-mono text-sm text-slate-200">{formatDuration(row.timeMs)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>

        {/* ------------------------------- right rail ------------------------------ */}
        <div className="flex min-h-0 flex-col gap-3 sm:gap-4">
          <section className="panel relative overflow-hidden rounded-[1.8rem] p-5 sm:p-6" aria-label="Current champion" data-testid="board-crown">
            <div className="pointer-events-none absolute -top-10 -right-10 h-44 w-44 rounded-full bg-gold/15 blur-3xl" aria-hidden />
            <p className="kicker flex items-center gap-2 !text-gold">
              <CrownIcon className="h-4 w-4" /> The Crown
            </p>
            {api.crown ? (
              <>
                <p className="mt-1 text-[clamp(3rem,7vw,5.6rem)] leading-[0.9] font-bold tracking-[-0.03em] text-white" data-testid="crown-name">
                  {api.crown.name}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="badge badge-gold !text-sm" data-testid="crown-reign">REIGN ×{api.crown.reign}</span>
                  <span className="font-mono text-xs text-fog">since {formatShortDate(api.crown.since)}</span>
                </div>
                <p className="mt-3 text-sm text-slate-300">Defend it or take it. Winner stays on; the next challenger steps up.</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-[clamp(2.4rem,5.5vw,4.4rem)] leading-[0.9] font-bold tracking-[-0.03em] text-white/90" data-testid="crown-name">
                  VACANT
                </p>
                <p className="mt-3 text-base text-slate-300">
                  Win the next duel and your initials go up here. Then every challenger is gunning for you.
                </p>
              </>
            )}
          </section>

          <section className="panel flex flex-1 flex-col rounded-[1.8rem] p-5 sm:p-6" aria-label="Next up queue" data-testid="board-queue">
            <p className="kicker flex items-center gap-2 !text-p1">
              <QueueIcon className="h-4 w-4" /> Next up
            </p>
            {api.queue.length === 0 ? (
              <p className="mt-3 text-base text-slate-300">No challengers queued yet.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {api.queue.slice(0, 7).map((name, i) => (
                  <li key={name} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-3 py-2">
                    <span className={cn('font-mono text-sm font-bold', i === 0 ? 'text-gold' : 'text-fog')}>{i + 1}</span>
                    <span className="truncate font-mono text-lg font-bold tracking-[0.12em] text-white">{name}</span>
                    {i === 0 ? <span className="badge badge-gold ml-auto !px-2 !text-[9px]">UP NEXT</span> : null}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-auto pt-4 text-sm text-fog">Staff add names in Ops. First come, first served.</p>
          </section>

          <section className="panel rounded-[1.6rem] px-5 py-4" aria-label="How to play">
            <p className="kicker !text-[10px]">The 10-second version</p>
            <RulesStrip compact className="mt-2 justify-start" />
            <p className="mt-2 text-sm text-slate-300">
              Winning move becomes a <strong className="text-gold">TELL</strong>. Repeat it: worth <strong>2</strong>. Get read: they get <strong>2</strong>.
            </p>
          </section>
        </div>
      </main>

      <footer className="ticker-mask glass-line overflow-hidden rounded-full py-2" aria-label="Rules ticker">
        <p className="sr-only">Strike interrupts Charge. Charge breaks Guard. Guard blocks Strike. Repeat a winning move for a double-or-nothing Tell.</p>
        <div className="ticker-track" aria-hidden="true">
          {[0, 1].map((k) => (
            <span key={k} className="px-4 font-mono text-[11px] font-bold tracking-[0.16em] text-fog uppercase sm:text-xs">
              STRIKE interrupts CHARGE · CHARGE breaks GUARD · GUARD blocks STRIKE &nbsp;✦&nbsp; REPEAT A WINNING MOVE = TELL ×2 &nbsp;✦&nbsp; CATCH THEIR REPEAT = READ ×2 &nbsp;✦&nbsp; EVERY RIVAL HAS A TELL &nbsp;✦&nbsp;
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}

function EmptyBoardLine({ children }: { children: ReactNode }) {
  return <p className="mt-4 rounded-2xl border border-dashed border-white/10 px-4 py-5 text-center text-sm text-fog">{children}</p>;
}

function LivePanel({ live }: { live: LiveMatch }) {
  const ended = live.phase === 'ended';
  const outcome = live.lastOutcome;
  const decisive = outcome ? outcome.winner === 1 || outcome.winner === 2 : false;

  const modeBadge =
    live.mode === 'ladder'
      ? live.stageLabel ?? 'THE LADDER'
      : `DUEL · FIRST TO ${live.target}`;

  return (
    <div className="flex flex-1 flex-col" data-testid="board-live-active">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-p1">{modeBadge}</span>
          {live.sudden ? <span className="badge badge-gold">SUDDEN DEATH</span> : null}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-bold tracking-[0.18em] text-fog uppercase">Round {live.round}</span>
          <span className="font-mono text-2xl font-bold tabular text-white sm:text-3xl" data-testid="board-timer">
            {live.sudden ? 'SD' : formatClock(live.timeLeftMs)}
          </span>
        </div>
      </div>

      <div className="mt-3 grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        <div className="min-w-0">
          <p className="truncate font-mono text-[11px] font-bold tracking-[0.18em] text-p1 uppercase sm:text-sm">{live.p1Label}</p>
          <p className="font-mono text-[clamp(3.2rem,8vw,6.8rem)] leading-[0.85] font-bold tabular text-p1" data-testid="board-score-p1">
            {live.scores[0]}
          </p>
          <div className="mt-1 origin-left scale-90 sm:scale-110 sm:origin-left">
            <ScorePips score={live.scores[0]} target={live.target} tone="p1" />
          </div>
          <div className="mt-2 min-h-7">{live.armed[0] ? <TellBadge action={live.armed[0]} compact /> : null}</div>
        </div>

        <div className="flex flex-col items-center gap-1 px-1 text-center">
          <span className={cn('badge', live.sudden && 'badge-gold')} data-testid="board-phase">
            {ended ? 'MATCH OVER' : live.phase === 'locked' ? 'LOCKED IN' : live.phase === 'reveal' ? 'REVEAL' : live.sudden ? 'SUDDEN DEATH' : 'CHOOSING'}
          </span>
          <p className="max-w-36 font-mono text-[10px] leading-relaxed tracking-[0.16em] text-fog uppercase sm:max-w-44">
            First to {live.target}
          </p>
        </div>

        <div className="min-w-0 text-right">
          <p className="truncate font-mono text-[11px] font-bold tracking-[0.18em] text-p2 uppercase sm:text-sm">{live.p2Label}</p>
          <p className="font-mono text-[clamp(3.2rem,8vw,6.8rem)] leading-[0.85] font-bold tabular text-p2" data-testid="board-score-p2">
            {live.scores[1]}
          </p>
          <div className="mt-1 flex origin-right scale-90 justify-end sm:scale-110 sm:origin-right">
            <ScorePips score={live.scores[1]} target={live.target} tone="p2" />
          </div>
          <div className="mt-2 flex min-h-7 justify-end">{live.armed[1] ? <TellBadge action={live.armed[1]} compact /> : null}</div>
        </div>
      </div>

      <div className="glass-line mt-3 min-h-[4.2rem] rounded-2xl px-3 py-2.5 text-center" data-testid="board-outcome">
        {ended ? (
          <p className="text-base font-semibold text-slate-200 sm:text-lg">
            {live.scores[0] === live.scores[1] ? 'DRAW' : `${live.scores[0] > live.scores[1] ? live.p1Label : live.p2Label} WINS ${Math.max(live.scores[0], live.scores[1])}–${Math.min(live.scores[0], live.scores[1])}`} · result &amp; initials at the booth
          </p>
        ) : live.phase === 'choose' ? (
          <p className="text-base font-semibold text-slate-200 sm:text-lg">
            <span className="anim-pulse-soft">CHOOSING IN SECRET…</span>
            <span className="mt-0.5 block text-xs font-normal text-fog">No tells on screen until the reveal</span>
          </p>
        ) : live.phase === 'locked' ? (
          <p className="text-base font-semibold text-slate-200 sm:text-lg">
            BOTH LOCKED <span className="anim-pulse-soft">· REVEALING…</span>
          </p>
        ) : outcome ? (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <ActionChip action={outcome.p1} />
            <span className="text-xs font-bold tracking-widest text-fog">VS</span>
            <ActionChip action={outcome.p2} />
            <span
              className={cn(
                'text-base font-bold sm:text-xl',
                outcome.outcome === 'TELL' || outcome.outcome === 'READ' ? 'text-gold' : outcome.outcome === 'CLASH' ? 'text-fog' : decisive ? (outcome.winner === 1 ? 'text-p1' : 'text-p2') : 'text-slate-200',
              )}
              data-testid="board-callout"
            >
              {shortOutcomeLabel(outcome.outcome, outcome.winner, outcome.points[0] + outcome.points[1])}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function IdlePanel({ crownName }: { crownName: string | null }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-2 py-6 text-center" data-testid="board-idle">
      <div className="anim-float flex items-center gap-3" aria-hidden="true">
        {(['STRIKE', 'CHARGE', 'GUARD'] as const).map((action) => (
          <span key={action} className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] sm:h-20 sm:w-20">
            <ActionIcon action={action} className={action === 'STRIKE' ? 'h-9 w-9 text-strike' : action === 'CHARGE' ? 'h-9 w-9 text-charge' : 'h-9 w-9 text-guard'} />
          </span>
        ))}
      </div>
      <p className="kicker mt-5 !text-p1">Live from the Cloud9 booth</p>
      <h1 className="mt-2 text-[clamp(2.1rem,5vw,4.4rem)] leading-[0.95] font-bold tracking-[-0.03em]">
        EVERY RIVAL HAS A TELL.
      </h1>
      <p className="mt-3 max-w-xl text-base text-slate-300 sm:text-lg">
        Two players. One screen. Forty-five seconds. Pick in secret, win the reveal, and repeat your winning move for double &mdash; unless you get read.
      </p>
      <RulesStrip className="mt-4" compact />
      <p className="mt-4 inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.18em] text-gold uppercase">
        <SparkleIcon className="h-4 w-4" />
        {crownName ? `${crownName} holds the Crown — step up and take it` : 'Crown vacant — step up and claim it'}
      </p>
    </div>
  );
}
