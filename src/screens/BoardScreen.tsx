import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useBoothData } from '../hooks/useBoothData';
import {
  computeDuelists,
  computeLadder,
  formatWinRate,
  type DuelistRow,
  type LadderRow,
} from '../analytics/leaderboards';
import { LIVE_STALE_MS, type LiveMatch } from '../live/bus';
import { formatClock, screenUrl } from '../lib/misc';
import { championSide, formatDuration, formatShortDate, type BoardRange, type Crown } from '../store/types';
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
import { MoveChip, PaperPips, type PlaqueStatus } from '../components/duel-paper';
import { FightStage, type FightSide } from '../components/fight-stage';
import { LADDER_STAGES } from '../game/ladder';
import type { MatchState } from '../game/types';
import { shortOutcomeLabel } from '../game/rules';
import { cn } from '../lib/misc';

/**
 * Second-monitor spectator board (`?screen=board`) in the Paper Sky look.
 * Reads local data only: IndexedDB for persistence + BroadcastChannel/localStorage for live state.
 * Works with no network. Must be opened in the same browser profile as the game window on the
 * same machine (e.g. the booth laptop with an HDMI monitor attached).
 * Nimbus (p1) and Ember (p2) flank the idle panel. During a live match the board mounts the real
 * FightStage (built from public live fields only) next to a compact rail with the Crown, mini
 * leaderboards and the live meta strip. Nothing unrevealed ever reaches this screen.
 */
export function BoardScreen() {
  const api = useBoothData();
  const [live, setLive] = useState<{ payload: LiveMatch | null; at: number }>({ payload: null, at: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [frameNow, setFrameNow] = useState(() => Date.now());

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
  // The board clock only runs a frame loop while a live reveal is on screen.
  const revealRunning = liveActive && live.payload !== null && live.payload.phase === 'reveal';

  useEffect(() => {
    if (!revealRunning) return undefined;
    let raf = 0;
    const tick = () => {
      setFrameNow(Date.now());
      raf = window.requestAnimationFrame(tick);
    };
    setFrameNow(Date.now());
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [revealRunning]);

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

  const liveMatch = liveActive ? live.payload : null;
  // Smooth reveal choreography: interpolate between heartbeats from the arrival timestamp.
  const displayedRevealLeft =
    liveMatch && liveMatch.phase === 'reveal'
      ? Math.max(0, liveMatch.revealLeftMs - Math.max(0, frameNow - live.at))
      : 0;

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

        {liveMatch ? (
          /* ------------------------------- live match ------------------------------ */
          <main className="ps-board__livegrid" data-testid="board-live-active">
            <PaperCard
              className="ps-board__stagecard"
              data-testid="board-live"
              role="region"
              aria-label="Live match"
            >
              <BoardStage live={liveMatch} revealLeftMs={displayedRevealLeft} />
              <BoardLiveMeta live={liveMatch} />
            </PaperCard>

            <aside className="ps-board__rail ps-board__rail--live" aria-label="Live match side rail">
              <CrownCard crown={api.crown} compact />
              <div className="ps-board__minilists">
                <DuelistsCard duelists={duelists} range={range} rangeLabel={rangeLabel} compact />
                <LadderCard ladder={ladder} range={range} rangeLabel={rangeLabel} compact />
              </div>
              <QueueCard queue={api.queue} compact />
            </aside>
          </main>
        ) : (
          /* ------------------------------- idle board ------------------------------ */
          <main className="ps-board__grid">
            <div className="ps-board__main">
              <PaperCard className="ps-board__live" data-testid="board-live" role="region" aria-label="Live match">
                <IdlePanel crownName={api.crown?.name ?? null} />
              </PaperCard>

              {/* ----------------------------- leaderboards ---------------------------- */}
              <div className="ps-board__lists">
                <DuelistsCard duelists={duelists} range={range} rangeLabel={rangeLabel} />
                <LadderCard ladder={ladder} range={range} rangeLabel={rangeLabel} />
              </div>
            </div>

            {/* ------------------------------- right rail ------------------------------ */}
            <div className="ps-board__rail">
              <CrownCard crown={api.crown} />
              <QueueCard queue={api.queue} />
              <HowCard />
            </div>
          </main>
        )}

        {liveMatch ? null : (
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
        )}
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

/* -------------------------------------------------------------------------- */
/*                        Live stage (real FightStage)                        */
/* -------------------------------------------------------------------------- */

const noopPick = () => {};

function openBooth(): void {
  window.location.assign(screenUrl('play'));
}

/** Build the synthetic MatchState FightStage needs, from public LiveMatch fields only. */
function boardStageState(live: LiveMatch, revealLeftMs: number): MatchState {
  const bot = live.mode === 'ladder' && live.stageIndex !== undefined ? LADDER_STAGES[live.stageIndex]?.bot ?? 'ROOKIE' : null;
  const stage =
    live.mode === 'ladder' && live.stageIndex !== undefined
      ? { index: live.stageIndex, bot: bot ?? 'ROOKIE', label: live.stageLabel ?? 'LADDER' }
      : undefined;
  return {
    config: {
      mode: live.mode,
      target: live.target,
      timeCapMs: live.timeLeftMs,
      chooseMsByRound: [0],
      lockBeatMs: 450,
      revealMs: 1600,
      suddenMaxRounds: 3,
      ...(stage ? { stage } : {}),
    },
    // The remembered match result is drawn as the settled final reveal (revealLeftMs 0).
    phase: live.phase === 'ended' ? 'reveal' : live.phase,
    round: live.round,
    elapsedMs: 0,
    chooseLeftMs: 0,
    lockLeftMs: 0,
    revealLeftMs: live.phase === 'reveal' ? revealLeftMs : 0,
    choices: [null, null],
    locked: [live.phase !== 'choose', live.phase !== 'choose'],
    scores: [live.scores[0], live.scores[1]],
    armed: [live.armed[0], live.armed[1]],
    last: [null, null],
    auto: [false, false],
    history: [],
    lastOutcome: live.lastOutcome
      ? {
          round: live.lastOutcome.round,
          p1: live.lastOutcome.p1,
          p2: live.lastOutcome.p2,
          outcome: live.lastOutcome.outcome,
          winner: live.lastOutcome.winner,
          points: live.lastOutcome.points,
          armedBefore: live.lastOutcome.armedBefore,
          auto: [false, false],
          sudden: live.sudden,
        }
      : null,
    sudden: live.sudden,
    suddenRounds: 0,
    winner: 0,
  };
}

function stagePhaseLabel(live: LiveMatch): string {
  if (live.phase === 'ended') return 'MATCH OVER';
  if (live.phase === 'locked') return 'LOCKED';
  if (live.phase === 'reveal') return 'REVEAL';
  return live.sudden ? 'SUDDEN DEATH' : 'CHOOSE';
}

function stageStatuses(live: LiveMatch): [PlaqueStatus, PlaqueStatus] {
  if (live.phase === 'choose') return ['choose', live.mode === 'ladder' ? 'thinking' : 'choose'];
  if (live.phase === 'locked') return ['locked', 'locked'];
  if (live.phase === 'reveal') return ['reveal', 'reveal'];
  return ['waiting', 'waiting'];
}

function BoardStage({ live, revealLeftMs }: { live: LiveMatch; revealLeftMs: number }) {
  const state = boardStageState(live, revealLeftMs);
  const bot =
    live.mode === 'ladder' && live.stageIndex !== undefined ? LADDER_STAGES[live.stageIndex]?.bot ?? null : null;
  const sides: [FightSide, FightSide] = [
    { seat: live.p1Label, name: 'NIMBUS' },
    { seat: live.p2Label, name: 'EMBER', bot },
  ];
  const roundText =
    live.mode === 'ladder' && live.stageLabel ? live.stageLabel : `ROUND ${live.round}`;

  return (
    <div className="ps-board__stagewrap">
      <FightStage
        state={state}
        sides={sides}
        statuses={stageStatuses(live)}
        onPick={noopPick}
        active
        variant={live.mode === 'ladder' ? 'solo' : 'duel'}
        brandSub={live.mode === 'ladder' ? 'LADDER' : 'DUEL'}
        exitTestId="board-stage-exit"
        exitLabel="Open the booth game"
        onMenu={openBooth}
        phaseLabel={stagePhaseLabel(live)}
        roundText={roundText}
        targetText={`FIRST TO ${live.target}`}
        announcerTestId="board-stage-announcer"
        screenTestId="board-live-stage"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                     Live meta strip (board test ids)                       */
/* -------------------------------------------------------------------------- */

/** Compact strip under the live stage that keeps every board-* test id and the old copy. */
function BoardLiveMeta({ live }: { live: LiveMatch }) {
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
    <div className="ps-board__metastrip">
      <div className="ps-board__metabox ps-board__metabox--p1">
        <span className="ps-board__seat ps-board__seat--p1">{live.p1Label}</span>
        <span className="ps-board__score ps-board__score--p1" data-testid="board-score-p1">
          {live.scores[0]}
        </span>
        <span className="ps-board__pips">
          <PaperPips score={live.scores[0]} target={live.target} tone="p1" />
        </span>
      </div>

      <div className="ps-board__metacenter">
        <div className="ps-board__livebadges">
          <PaperBadge tone="p1" className="ps-board__mode">{modeBadge}</PaperBadge>
          <PaperBadge
            tone="ink"
            className={cn('ps-board__phase', live.sudden && 'is-sudden')}
            testId="board-phase"
          >
            {phaseLabel}
          </PaperBadge>
          {live.sudden ? <PaperBadge tone="rose" className="ps-board__sudden">SUDDEN DEATH</PaperBadge> : null}
        </div>
        <div className="ps-board__liveright">
          <span className="ps-board__round">Round {live.round}</span>
          <span className="ps-board__timer" data-testid="board-timer">
            {live.sudden ? 'SD' : formatClock(live.timeLeftMs)}
          </span>
        </div>
      </div>

      <div className="ps-board__metabox ps-board__metabox--p2">
        <span className="ps-board__pips">
          <PaperPips score={live.scores[1]} target={live.target} tone="p2" />
        </span>
        <span className="ps-board__score ps-board__score--p2" data-testid="board-score-p2">
          {live.scores[1]}
        </span>
        <span className="ps-board__seat ps-board__seat--p2">{live.p2Label}</span>
      </div>

      <div className="ps-board__outcome ps-board__metaoutcome" data-testid="board-outcome">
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

/* -------------------------------------------------------------------------- */
/*                            Board cards and lists                           */
/* -------------------------------------------------------------------------- */

/**
 * The Crown card. The mascot matches the seat the champion last won from: side 2 -> Ember,
 * otherwise Nimbus. A vacant throne keeps Ember peeking over the card.
 */
function CrownCard({ crown, compact = false }: { crown: Crown | null; compact?: boolean }) {
  const artSide: 'p1' | 'p2' = crown ? (championSide(crown) === 2 ? 'p2' : 'p1') : 'p2';
  const champion = artSide === 'p2' ? 'ember' : 'nimbus';
  const creature = artSide === 'p2' ? 'EMBER' : 'NIMBUS';
  const label = crown
    ? `Current champion: ${crown.name}, won with ${creature}`
    : 'Current champion (vacant)';

  return (
    <PaperCard
      tone="sky"
      className={cn('ps-board__crown', compact && 'ps-board__crown--compact')}
      data-testid="board-crown"
      data-champion={champion}
      role="region"
      aria-label={label}
      title={crown ? `${crown.name} · won with ${creature}` : undefined}
    >
      <PaperFighterArt
        side={artSide}
        pose="idle"
        className={cn('ps-board__crownmascot', compact && 'ps-board__crownmascot--compact')}
        label={`${artSide === 'p2' ? 'Ember' : 'Nimbus'} peeking over the Crown card`}
      />
      <p className="ps-board__kicker">
        <CrownIcon className="h-4 w-4" /> The Crown
      </p>
      {crown ? (
        <>
          <p className="ps-board__crownname" data-testid="crown-name">
            {crown.name}
          </p>
          <div className="ps-board__reignrow">
            <PaperBadge tone="ink" className="ps-board__reign" testId="crown-reign">REIGN ×{crown.reign}</PaperBadge>
            <span className="ps-board__since">since {formatShortDate(crown.since)}</span>
          </div>
          {compact ? null : (
            <p className="ps-board__crownline">Defend it or take it. Winner stays on; the next challenger steps up.</p>
          )}
        </>
      ) : (
        <>
          <p className="ps-board__crownname is-vacant" data-testid="crown-name">
            VACANT
          </p>
          {compact ? null : (
            <p className="ps-board__crownline">
              Win the next duel and your initials go up here. Then every challenger is gunning for you.
            </p>
          )}
        </>
      )}
    </PaperCard>
  );
}

function DuelistsCard({
  duelists,
  range,
  rangeLabel,
  compact = false,
}: {
  duelists: DuelistRow[];
  range: BoardRange;
  rangeLabel: string;
  compact?: boolean;
}) {
  const rows = compact ? duelists.slice(0, 3) : duelists;
  return (
    <PaperCard
      className={cn('ps-board__list', compact && 'ps-board__list--compact')}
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
      {rows.length === 0 ? (
        <EmptyBoardLine>No duels yet {range === 'today' ? 'today' : ''} — be the first name up here.</EmptyBoardLine>
      ) : (
        <ol className={cn('ps-board__rows', compact && 'ps-board__rows--compact')}>
          {rows.map((row, i) => (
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
  );
}

function LadderCard({
  ladder,
  range,
  rangeLabel,
  compact = false,
}: {
  ladder: LadderRow[];
  range: BoardRange;
  rangeLabel: string;
  compact?: boolean;
}) {
  const rows = compact ? ladder.slice(0, 3) : ladder;
  return (
    <PaperCard
      className={cn('ps-board__list', compact && 'ps-board__list--compact')}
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
      {rows.length === 0 ? (
        <EmptyBoardLine>No ladder runs {range === 'today' ? 'today' : ''} yet. Beat Rookie to get on the board.</EmptyBoardLine>
      ) : (
        <ol className={cn('ps-board__rows', compact && 'ps-board__rows--compact')}>
          {rows.map((row, i) => (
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
  );
}

function QueueCard({ queue, compact = false }: { queue: string[]; compact?: boolean }) {
  const rows = compact ? queue.slice(0, 3) : queue.slice(0, 7);
  return (
    <PaperCard
      className={cn('ps-board__queue', compact && 'ps-board__queue--compact')}
      data-testid="board-queue"
      role="region"
      aria-label="Next up queue"
    >
      <div className="ps-board__cardhead">
        <PaperMedal tone="mint" className="ps-board__medal">
          <QueueIcon className="h-4 w-4" />
        </PaperMedal>
        <h2 className="ps-board__h2">Next up</h2>
      </div>
      {queue.length === 0 ? (
        <p className="ps-board__empty">No challengers queued yet.</p>
      ) : (
        <ol className="ps-board__queuelist">
          {rows.map((name, i) => (
            <li key={name} className={cn('ps-board__queue-row', i === 0 && 'is-next')}>
              <PaperKey className="ps-board__queuekey">{i + 1}</PaperKey>
              <span className="ps-board__queuename">{name}</span>
              {i === 0 ? <PaperBadge tone="mint" className="ps-board__nextbadge">UP NEXT</PaperBadge> : null}
            </li>
          ))}
        </ol>
      )}
      {compact ? null : <p className="ps-board__queuefoot">Staff add names in Ops. First come, first served.</p>}
    </PaperCard>
  );
}

function HowCard() {
  return (
    <PaperCard className="ps-board__how" role="region" aria-label="How to play">
      <p className="ps-board__kicker">The 10-second version</p>
      <PaperVerbsRow className="ps-board__howverbs" />
      <p className="ps-board__howline">
        Winning move becomes a <strong>TELL</strong>. Repeat it for <strong>TELL ×2</strong>. Get read and they get{' '}
        <strong>READ ×2</strong>.
      </p>
    </PaperCard>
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
