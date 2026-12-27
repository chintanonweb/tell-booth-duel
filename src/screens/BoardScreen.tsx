import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useBoothData } from '../hooks/useBoothData';
import { computeDuelists, computeLadder, formatWinRate } from '../analytics/leaderboards';
import { LIVE_STALE_MS, type LiveMatch } from '../live/bus';
import { formatClock, screenUrl } from '../lib/misc';
import { formatDuration, formatShortDate } from '../store/types';
import { BackIcon, BotIcon, CrownIcon, QueueIcon, SparkleIcon, TrophyIcon } from '../components/icons';
import {
  PaperBadge,
  PaperBrand,
  PaperCard,
  PaperFighterArt,
  PaperKey,
  PaperMedal,
  PaperSkyPage,
  PaperVerbsRow,
} from '../components/paper-ui';
import { MoveChip, PaperPips } from '../components/duel-paper';
import { shortOutcomeLabel } from '../game/rules';
import { cn } from '../lib/misc';

/**
 * Second-monitor spectator board (`?screen=board`) in the Paper Sky look.
 * Reads local data only: IndexedDB for persistence + BroadcastChannel/localStorage for live state.
 * Works with no network. Must be opened in the same browser profile as the game window on the
 * same machine (e.g. the booth laptop with an HDMI monitor attached).
 * Nimbus (p1) and Ember (p2) flank the idle panel and the live scoreboard.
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
      <PaperSkyPage className="ps-board-page">
        <div className="ps-board-loading" role="status">
          <p className="ps-board-loading__kicker">TELL · Live board</p>
          <h1 className="ps-board-loading__title">Starting the live board…</h1>
          <p className="ps-board-loading__sub">Reading today&rsquo;s scores from this device.</p>
        </div>
      </PaperSkyPage>
    );
  }

  const clockText = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <PaperSkyPage className="ps-board-page">
      <div className="ps-board" data-testid="board">
        <header className="ps-board__top">
          <div className="ps-board__brandrow">
            <PaperBrand sub="LIVE BOARD" />
            <PaperBadge tone="paper" className="ps-board__livebadge">
              <i className={cn('ps-board__dot', liveActive && 'is-live')} aria-hidden="true" />
              LIVE BOARD
            </PaperBadge>
          </div>
          <div className="ps-board__tools">
            <PaperBadge tone="paper" className="ps-board__range">{rangeLabel}</PaperBadge>
            <span className="ps-board__clock" data-testid="board-clock">{clockText}</span>
            <a href={screenUrl('play')} className="ps-btn ps-btn--paper ps-btn--sm">
              <BackIcon className="h-4 w-4" /> Booth
            </a>
          </div>
        </header>

        <main className="ps-board__grid">
          <div className="ps-board__main">
            {/* ------------------------------ live panel ----------------------------- */}
            <PaperCard className="ps-board__live" data-testid="board-live" role="region" aria-label="Live match">
              {liveActive && live.payload ? (
                <LivePanel live={live.payload} />
              ) : (
                <IdlePanel crownName={api.crown?.name ?? null} />
              )}
            </PaperCard>

            {/* ----------------------------- leaderboards ---------------------------- */}
            <div className="ps-board__lists">
              <PaperCard
                className="ps-board__list"
                data-testid="board-duelists"
                role="region"
                aria-label={`${rangeLabel} duelists leaderboard`}
              >
                <div className="ps-board__listhead">
                  <div className="ps-board__listtitle">
                    <PaperMedal tone="sky" className="ps-board__medal">
                      <TrophyIcon className="h-4 w-4" />
                    </PaperMedal>
                    <h2 className="ps-board__h2">{rangeLabel} duelists</h2>
                  </div>
                  <span className="ps-board__cols">WINS · MATCHES · WIN%</span>
                </div>
                {duelists.length === 0 ? (
                  <EmptyBoardLine>No duels yet {range === 'today' ? 'today' : ''} — be the first name up here.</EmptyBoardLine>
                ) : (
                  <ol className="ps-board__rows">
                    {duelists.map((row, i) => (
                      <li key={row.name} className="ps-board__row" data-testid={`duelist-row-${i}`}>
                        <span className={cn('ps-board__rank', rankAccent(i))}>{i + 1}</span>
                        <span className="ps-board__name">{row.name}</span>
                        <span className="ps-board__wins">{row.wins}W</span>
                        <span className="ps-board__meta">{row.matches}M · {formatWinRate(row.winRate)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </PaperCard>

              <PaperCard
                className="ps-board__list"
                data-testid="board-ladder"
                role="region"
                aria-label={`${rangeLabel} ladder leaderboard`}
              >
                <div className="ps-board__listhead">
                  <div className="ps-board__listtitle">
                    <PaperMedal tone="coral" className="ps-board__medal">
                      <BotIcon bot="HOUSE" className="h-4 w-4" />
                    </PaperMedal>
                    <h2 className="ps-board__h2">{rangeLabel} ladder</h2>
                  </div>
                  <span className="ps-board__cols">STAGES · TIME</span>
                </div>
                {ladder.length === 0 ? (
                  <EmptyBoardLine>No ladder runs {range === 'today' ? 'today' : ''} yet. Beat Rookie to get on the board.</EmptyBoardLine>
                ) : (
                  <ol className="ps-board__rows">
                    {ladder.map((row, i) => (
                      <li key={row.name} className="ps-board__row" data-testid={`ladder-row-${i}`}>
                        <span className={cn('ps-board__rank', rankAccent(i))}>{i + 1}</span>
                        <span className="ps-board__name">{row.name}</span>
                        <span className={cn('ps-board__stages', row.cleared === 3 && 'is-clear')}>{row.cleared}/3</span>
                        <span className="ps-board__time">{formatDuration(row.timeMs)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </PaperCard>
            </div>
          </div>

          {/* ------------------------------- right rail ------------------------------ */}
          <div className="ps-board__rail">
            <PaperCard tone="sky" className="ps-board__crown" data-testid="board-crown" role="region" aria-label="Current champion">
              <PaperFighterArt side="p2" pose="idle" className="ps-board__crownmascot" label="Ember peeking over the Crown card" />
              <p className="ps-board__kicker">
                <CrownIcon className="h-4 w-4" /> The Crown
              </p>
              {api.crown ? (
                <>
                  <p className="ps-board__crownname" data-testid="crown-name">
                    {api.crown.name}
                  </p>
                  <div className="ps-board__reignrow">
                    <PaperBadge tone="ink" className="ps-board__reign" testId="crown-reign">REIGN ×{api.crown.reign}</PaperBadge>
                    <span className="ps-board__since">since {formatShortDate(api.crown.since)}</span>
                  </div>
                  <p className="ps-board__crownline">Defend it or take it. Winner stays on; the next challenger steps up.</p>
                </>
              ) : (
                <>
                  <p className="ps-board__crownname is-vacant" data-testid="crown-name">
                    VACANT
                  </p>
                  <p className="ps-board__crownline">
                    Win the next duel and your initials go up here. Then every challenger is gunning for you.
                  </p>
                </>
              )}
            </PaperCard>

            <PaperCard className="ps-board__queue" data-testid="board-queue" role="region" aria-label="Next up queue">
              <div className="ps-board__cardhead">
                <PaperMedal tone="mint" className="ps-board__medal">
                  <QueueIcon className="h-4 w-4" />
                </PaperMedal>
                <h2 className="ps-board__h2">Next up</h2>
              </div>
              {api.queue.length === 0 ? (
                <p className="ps-board__empty">No challengers queued yet.</p>
              ) : (
                <ol className="ps-board__queuelist">
                  {api.queue.slice(0, 7).map((name, i) => (
                    <li key={name} className={cn('ps-board__queue-row', i === 0 && 'is-next')}>
                      <PaperKey className="ps-board__queuekey">{i + 1}</PaperKey>
                      <span className="ps-board__queuename">{name}</span>
                      {i === 0 ? <PaperBadge tone="mint" className="ps-board__nextbadge">UP NEXT</PaperBadge> : null}
                    </li>
                  ))}
                </ol>
              )}
              <p className="ps-board__queuefoot">Staff add names in Ops. First come, first served.</p>
            </PaperCard>

            <PaperCard className="ps-board__how" role="region" aria-label="How to play">
              <p className="ps-board__kicker">The 10-second version</p>
              <PaperVerbsRow className="ps-board__howverbs" />
              <p className="ps-board__howline">
                Winning move becomes a <strong>TELL</strong>. Repeat it for <strong>TELL ×2</strong>. Get read and they get{' '}
                <strong>READ ×2</strong>.
              </p>
            </PaperCard>
          </div>
        </main>

        <footer className="ps-board__ticker ticker-mask" aria-label="Rules ticker">
          <p className="sr-only">
            Strike interrupts Charge. Charge breaks Guard. Guard blocks Strike. Repeat a winning move for a double-or-nothing Tell.
          </p>
          <div className="ticker-track" aria-hidden="true">
            {[0, 1].map((k) => (
              <span key={k} className="ps-board__tick">
                STRIKE interrupts CHARGE · CHARGE breaks GUARD · GUARD blocks STRIKE &nbsp;✦&nbsp; REPEAT A WINNING MOVE = TELL ×2 &nbsp;✦&nbsp; CATCH THEIR REPEAT = READ ×2 &nbsp;✦&nbsp; EVERY RIVAL HAS A TELL &nbsp;✦&nbsp;
              </span>
            ))}
          </div>
        </footer>
      </div>
    </PaperSkyPage>
  );
}

/** Top-three rank accents: sky for first, coral for second, mint for third. */
function rankAccent(i: number): string | false {
  if (i === 0) return 'is-first';
  if (i === 1) return 'is-second';
  if (i === 2) return 'is-third';
  return false;
}

function EmptyBoardLine({ children }: { children: ReactNode }) {
  return <p className="ps-board__empty">{children}</p>;
}

function LivePanel({ live }: { live: LiveMatch }) {
  const ended = live.phase === 'ended';
  const outcome = live.lastOutcome;
  const decisive = outcome ? outcome.winner === 1 || outcome.winner === 2 : false;

  const modeBadge =
    live.mode === 'ladder'
      ? live.stageLabel ?? 'THE LADDER'
      : `DUEL · FIRST TO ${live.target}`;

  const phaseLabel = ended
    ? 'MATCH OVER'
    : live.phase === 'locked'
      ? 'LOCKED IN'
      : live.phase === 'reveal'
        ? 'REVEAL'
        : live.sudden
          ? 'SUDDEN DEATH'
          : 'CHOOSING';

  const calloutTone =
    outcome === null
      ? false
      : outcome.outcome === 'TELL' || outcome.outcome === 'READ'
        ? 'is-tell'
        : outcome.outcome === 'CLASH'
          ? 'is-clash'
          : decisive
            ? outcome.winner === 1
              ? 'is-p1'
              : 'is-p2'
            : false;

  return (
    <div className="ps-board__livewrap" data-testid="board-live-active">
      <div className="ps-board__livehead">
        <div className="ps-board__livebadges">
          <PaperBadge tone="p1" className="ps-board__mode">{modeBadge}</PaperBadge>
          {live.sudden ? <PaperBadge tone="rose" className="ps-board__sudden">SUDDEN DEATH</PaperBadge> : null}
        </div>
        <div className="ps-board__liveright">
          <span className="ps-board__round">Round {live.round}</span>
          <span className="ps-board__timer" data-testid="board-timer">
            {live.sudden ? 'SD' : formatClock(live.timeLeftMs)}
          </span>
        </div>
      </div>

      <div className="ps-board__scoreboard">
        <div className="ps-board__side ps-board__side--p1">
          <PaperFighterArt side="p1" pose="idle" className="ps-board__mini ps-board__mini--p1" />
          <p className="ps-board__seat ps-board__seat--p1">{live.p1Label}</p>
          <p className="ps-board__score ps-board__score--p1" data-testid="board-score-p1">
            {live.scores[0]}
          </p>
          <div className="ps-board__pips">
            <PaperPips score={live.scores[0]} target={live.target} tone="p1" />
          </div>
          <div className="ps-board__armedrow">
            {live.armed[0] ? (
              <span className="ps-board__armed">
                <MoveChip action={live.armed[0]} /> TELL ×2
              </span>
            ) : null}
          </div>
        </div>

        <div className="ps-board__center">
          <PaperBadge
            tone="ink"
            className={cn('ps-board__phase', live.sudden && 'is-sudden')}
            testId="board-phase"
          >
            {phaseLabel}
          </PaperBadge>
          <p className="ps-board__firstto">First to {live.target}</p>
        </div>

        <div className="ps-board__side ps-board__side--p2">
          <PaperFighterArt side="p2" pose="idle" className="ps-board__mini ps-board__mini--p2" />
          <p className="ps-board__seat ps-board__seat--p2">{live.p2Label}</p>
          <p className="ps-board__score ps-board__score--p2" data-testid="board-score-p2">
            {live.scores[1]}
          </p>
          <div className="ps-board__pips">
            <PaperPips score={live.scores[1]} target={live.target} tone="p2" />
          </div>
          <div className="ps-board__armedrow">
            {live.armed[1] ? (
              <span className="ps-board__armed">
                <MoveChip action={live.armed[1]} /> TELL ×2
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="ps-board__outcome" data-testid="board-outcome">
        {ended ? (
          <p className="ps-board__outcometext">
            {live.scores[0] === live.scores[1]
              ? 'DRAW'
              : `${live.scores[0] > live.scores[1] ? live.p1Label : live.p2Label} WINS ${Math.max(live.scores[0], live.scores[1])}–${Math.min(live.scores[0], live.scores[1])}`}{' '}
            · result &amp; initials at the booth
          </p>
        ) : live.phase === 'choose' ? (
          <p className="ps-board__outcometext ps-board__outcometext--choose">
            <span className="ps-board__pulse anim-pulse-soft">CHOOSING IN SECRET…</span>
            <span className="ps-board__outcomesub">No tells on screen until the reveal</span>
          </p>
        ) : live.phase === 'locked' ? (
          <p className="ps-board__outcometext">
            BOTH LOCKED <span className="ps-board__pulse anim-pulse-soft">· REVEALING…</span>
          </p>
        ) : outcome ? (
          <div className="ps-board__reveal">
            <MoveChip action={outcome.p1} />
            <span className="ps-board__vs">VS</span>
            <MoveChip action={outcome.p2} />
            <span className={cn('ps-board__callout', calloutTone)} data-testid="board-callout">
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
    <div className="ps-board__idle" data-testid="board-idle">
      <div className="ps-board__idlecast">
        <PaperFighterArt side="p1" pose="idle" className="ps-board__idleart" />
        <div className="ps-board__idlecopy">
          <p className="ps-board__kicker">Live from the Cloud9 booth</p>
          <h1 className="ps-board__idleheadline">EVERY RIVAL HAS A TELL.</h1>
          <p className="ps-board__idledesc">
            Two players. One screen. Forty-five seconds. Pick in secret, win the reveal, and repeat your winning move for
            double &mdash; unless you get read.
          </p>
          <PaperVerbsRow className="ps-board__idleverbs" />
          <p className="ps-board__crownnote">
            <SparkleIcon className="h-4 w-4" />
            {crownName ? `${crownName} holds the Crown — step up and take it` : 'Crown vacant — step up and claim it'}
          </p>
        </div>
        <PaperFighterArt side="p2" pose="idle" className="ps-board__idleart" />
      </div>
    </div>
  );
}
