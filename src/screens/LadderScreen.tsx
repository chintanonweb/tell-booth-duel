import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createMatch, selectAction, stepMatch } from '../game/engine';
import { keyToAction } from '../game/rules';
import type { Action, BotId, MatchState } from '../game/types';
import {
  LADDER_LENGTH,
  LADDER_STAGES,
  INITIAL_LADDER_RETRIES,
  createLadderStageConfig,
  nextLadderStep,
  summarizeLadderRun,
  type LadderRetryKind,
  type LadderStageDef,
  type StageResult,
} from '../game/ladder';
import {
  HouseBot,
  analyzeTells,
  contextFromHistory,
  createBot,
  mulberry32,
  type BotModel,
  type TellReport,
} from '../game/bots';
import { buildLiveMatch, LIVE_HEARTBEAT_MS, type LiveBus } from '../live/bus';
import type { BoothStore } from '../store/idb';
import { recordLadder } from '../store/booth';
import { sanitizeName, type Settings } from '../store/types';
import { FightStage } from '../components/fight-stage';
import {
  PadFace,
  PaperBadge,
  PaperBrand,
  PaperButton,
  PaperCard,
  PaperFighterArt,
  PaperKey,
  PaperSkyPage,
  PaperVerbsRow,
} from '../components/paper-ui';
import type { PlaqueStatus } from '../components/duel-paper';
import {
  ActionIcon,
  BotIcon,
  CheckIcon,
  CrownIcon,
  EyeIcon,
  HouseBotIcon,
  SparkleIcon,
  TrophyIcon,
} from '../components/icons';
import { cn, formatSecs, isTypingTarget } from '../lib/misc';
import { sfx } from '../audio/sfx';
import { useGamepads } from '../hooks/useGamepads';
import type { GamepadSeat } from '../game/gamepad';

export interface LadderScreenProps {
  store: BoothStore;
  bus: LiveBus;
  settings: Settings;
  refreshData: () => Promise<void>;
  onMenu: () => void;
  onExit: () => void;
}

type LadderMode = 'intro' | 'play' | 'stageClear' | 'retry' | 'summary';

const INTRO_MS = 1600;
const STAGE_CLEAR_MS = 1500;
const RETRY_MS = 1900;
const RESULT_IDLE_MS = 15_000;
const SOLO_HINTS: Record<Action, string> = { STRIKE: 'A J 1', CHARGE: 'S K 2', GUARD: 'D L 3' };

export function LadderScreen({ store, bus, settings, refreshData, onMenu, onExit }: LadderScreenProps) {
  const [stageIndex, setStageIndex] = useState(0);
  const [mode, setMode] = useState<LadderMode>('intro');
  const [retryInfo, setRetryInfo] = useState<{ kind: Exclude<LadderRetryKind, null>; stageIndex: number }>({
    kind: 'rookie-loss',
    stageIndex: 0,
  });
  const [state, setState] = useState<MatchState>(() => createMatch(createLadderStageConfig(0)));
  const [, setBotId] = useState<BotId>('ROOKIE');

  const stateRef = useRef(state);
  const modeRef = useRef<LadderMode>(mode);
  const stageIndexRef = useRef(stageIndex);
  stateRef.current = state;
  modeRef.current = mode;
  stageIndexRef.current = stageIndex;

  const botRef = useRef<BotModel | null>(null);
  const introTimerRef = useRef<number | null>(null);
  const stageClearTimerRef = useRef<number | null>(null);
  const botTimerRef = useRef<number | null>(null);
  const plannedRoundRef = useRef<number>(-1);
  const observedRef = useRef<Set<number>>(new Set());
  const stageEndRef = useRef<number>(-1);
  const retriesRef = useRef(INITIAL_LADDER_RETRIES);
  const resultsRef = useRef<StageResult[]>([]);
  const stageHistoriesRef = useRef<MatchState['history'][]>([]);

  const clearTimers = useCallback(() => {
    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    if (stageClearTimerRef.current !== null) window.clearTimeout(stageClearTimerRef.current);
    if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
    introTimerRef.current = null;
    stageClearTimerRef.current = null;
    botTimerRef.current = null;
  }, []);

  const beginStage = useCallback(
    (index: number) => {
      clearTimers();
      const def = LADDER_STAGES[index];
      if (!def) return;
      plannedRoundRef.current = -1;
      observedRef.current = new Set<number>();
      stageEndRef.current = -1;
      const seed = ((Date.now() & 0x7fffffff) ^ Math.imul(index + 1, 2654435761) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
      botRef.current = createBot(def.bot, mulberry32(seed));
      setBotId(def.bot);
      setStageIndex(index);
      setState(createMatch(createLadderStageConfig(index)));
      setMode('intro');
      introTimerRef.current = window.setTimeout(() => {
        setMode('play');
      }, INTRO_MS);
    },
    [clearTimers],
  );

  /* Start the run on mount; clean up on unmount. */
  useEffect(() => {
    retriesRef.current = INITIAL_LADDER_RETRIES;
    beginStage(0);
    return () => {
      clearTimers();
      bus.post({ type: 'live', payload: null });
    };
  }, [beginStage, bus, clearTimers]);

  /* ------------------------------ RAF engine ------------------------------ */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(80, Math.max(0, now - last));
      last = now;
      if (modeRef.current !== 'play') return;
      setState((prev) => (prev.phase === 'ended' ? prev : stepMatch(prev, dt)));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* --------------------------- player selections -------------------------- */
  const choosePlayer = useCallback((action: Action) => {
    const cur = stateRef.current;
    if (modeRef.current !== 'play' || cur.phase !== 'choose') return;
    if (cur.choices[0] === action) return;
    sfx.unlock();
    // No pick-specific feedback: the dock only shows the generic LOCKED state.
    setState((prev) => selectAction(prev, 0, action));
  }, []);

  /* --------------------------- controller (pad 1) ------------------------- */
  const padAction = useCallback(
    (seat: GamepadSeat, action: Action) => {
      if (seat === 0) choosePlayer(action);
    },
    [choosePlayer],
  );
  const gamepad = useGamepads({
    enabled: mode === 'play' && state.phase === 'choose',
    onAction: padAction,
  });

  /* --------------------------- keyboard controls -------------------------- */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (modeRef.current === 'summary') return; // summary owns its keys
      if (e.code === 'Escape') {
        e.preventDefault();
        onMenu();
        return;
      }
      if (modeRef.current !== 'play') return;
      const cur = stateRef.current;
      if (cur.phase !== 'choose') return;
      const action = keyToAction(e.code, 0, true);
      if (action) {
        e.preventDefault();
        choosePlayer(action);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choosePlayer, onMenu]);

  /* ---------------------- bot planning (once per round) ------------------- */
  useEffect(() => {
    if (mode !== 'play' || state.phase !== 'choose') return;
    if (plannedRoundRef.current === state.round) return;
    const bot = botRef.current;
    if (!bot) return;
    plannedRoundRef.current = state.round;
    const ctx = contextFromHistory(state.history, state.armed);
    const action = bot.choose(ctx);
    const rawDelay = bot.delayMs();
    const delay = Math.max(120, Math.min(rawDelay, Math.max(120, state.chooseLeftMs - 60)));
    const roundId = state.round;
    botTimerRef.current = window.setTimeout(() => {
      setState((prev) =>
        prev.round === roundId && prev.phase === 'choose' ? selectAction(prev, 1, action) : prev,
      );
    }, delay);
  }, [mode, state.phase, state.round, state.chooseLeftMs, stageIndex]);

  /* ------------------------- bot observes each result --------------------- */
  useEffect(() => {
    const rec = state.lastOutcome;
    if (state.phase !== 'reveal' || !rec) return;
    if (observedRef.current.has(rec.round)) return;
    observedRef.current.add(rec.round);
    botRef.current?.observe(rec);
    if (rec.outcome === 'TELL') sfx.play('tell');
    else if (rec.outcome === 'READ') sfx.play('read');
    else if (rec.outcome === 'CLASH') sfx.play('clash');
    else sfx.play(rec.winner === 1 ? 'win' : 'lose');
    // Round-specific sound/observe should run once per revealed round.
  }, [state.phase, state.lastOutcome]);

  useEffect(() => {
    if (mode === 'play' && state.phase === 'locked') sfx.play('lock');
  }, [mode, state.phase]);

  /* ------------------------------- stage end ------------------------------ */
  useEffect(() => {
    if (mode !== 'play' || state.phase !== 'ended') return;
    if (stageEndRef.current === stageIndex) return;
    stageEndRef.current = stageIndex;
    if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
    botTimerRef.current = null;

    const def = LADDER_STAGES[stageIndex];
    if (!def) return;
    const outcome = state.winner === 1 ? 'win' : state.winner === 2 ? 'loss' : 'draw';
    const playerWon = outcome === 'win';
    const step = nextLadderStep(stageIndex, outcome, retriesRef.current);

    if (step.action === 'retry') {
      // Keep the rounds for scouting, but not as a stage result: this is a rematch, not an elimination.
      retriesRef.current = step.retries;
      stageHistoriesRef.current = [...stageHistoriesRef.current, state.history];
      sfx.play(outcome === 'draw' ? 'clash' : 'deny');
      setRetryInfo({ kind: step.retryKind ?? 'rookie-loss', stageIndex: step.nextStageIndex });
      setMode('retry');
      stageClearTimerRef.current = window.setTimeout(() => beginStage(step.nextStageIndex), RETRY_MS);
      return;
    }

    const result: StageResult = {
      stageIndex,
      bot: def.bot,
      won: playerWon,
      outcome,
      scores: [state.scores[0], state.scores[1]],
      durationMs: Math.min(state.elapsedMs, state.config.timeCapMs + 12_000),
    };
    stageHistoriesRef.current = [...stageHistoriesRef.current, state.history];
    resultsRef.current = [...resultsRef.current, result];

    if (step.action === 'next') {
      sfx.play('stageWin');
      setMode('stageClear');
      stageClearTimerRef.current = window.setTimeout(() => beginStage(step.nextStageIndex), STAGE_CLEAR_MS);
    } else {
      sfx.play(playerWon ? 'matchWin' : 'lose');
      setMode('summary');
    }
  }, [mode, state, stageIndex, beginStage]);

  /* ------------------------------ live board ------------------------------ */
  useEffect(() => {
    const publish = () => {
      const curMode = modeRef.current;
      const curState = stateRef.current;
      const idx = stageIndexRef.current;
      const def = LADDER_STAGES[idx];
      if (!def || curMode === 'intro' || curMode === 'summary') {
        bus.post({ type: 'live', payload: null });
        return;
      }
      bus.post({
        type: 'live',
        payload: buildLiveMatch(curState, {
          p1: 'YOU',
          p2: def.name.toUpperCase(),
          stageLabel: `STAGE ${idx + 1}/${LADDER_LENGTH} · ${def.name.toUpperCase()}`,
          stageIndex: idx,
        }),
      });
    };
    publish();
    const id = window.setInterval(publish, LIVE_HEARTBEAT_MS);
    return () => {
      window.clearInterval(id);
      bus.post({ type: 'live', payload: null });
    };
  }, [bus]);

  /* -------------------------------- summary ------------------------------- */
  const summary = useMemo(() => {
    if (mode !== 'summary') return null;
    const run = summarizeLadderRun(resultsRef.current);
    const allHistory = stageHistoriesRef.current.flat();
    const bot = botRef.current;
    const calls = bot && 'getCalls' in bot ? (bot as HouseBot).getCalls() : { hit: 0, total: 0 };
    const report = analyzeTells(allHistory, calls);
    return { run, report, rounds: allHistory.length, reachedStage: stageIndex };
  }, [mode, stageIndex]);

  if (mode === 'summary' && summary) {
    return (
      <LadderSummary
        settings={settings}
        results={summary.run.stageResults}
        cleared={summary.run.cleared}
        totalMs={summary.run.totalMs}
        rounds={summary.rounds}
        report={summary.report}
        reachedStage={summary.reachedStage}
        store={store}
        bus={bus}
        refreshData={refreshData}
        onClimbAgain={() => {
          resultsRef.current = [];
          stageHistoriesRef.current = [];
          retriesRef.current = INITIAL_LADDER_RETRIES;
          beginStage(0);
        }}
        onMenu={onMenu}
        onAttract={onExit}
      />
    );
  }

  const def = LADDER_STAGES[stageIndex] ?? LADDER_STAGES[0]!;
  const nextDef = LADDER_STAGES[stageIndex + 1];
  const phaseLabel =
    mode === 'intro'
      ? `STAGE ${stageIndex + 1}`
      : mode === 'stageClear'
        ? 'CLEARED'
        : mode === 'retry'
          ? retryInfo.kind === 'draw'
            ? 'DRAW · REMATCH'
            : 'ONE MORE SHOT'
            : state.phase === 'locked'
            ? 'LOCKED'
            : state.phase === 'reveal'
              ? 'REVEAL'
              : state.phase === 'ended'
                ? 'STAGE OVER'
                : state.sudden
                  ? 'SUDDEN DEATH'
                  : 'CHOOSE';

  const p1Status: PlaqueStatus =
    mode !== 'play'
      ? 'waiting'
      : state.phase === 'choose'
        ? state.choices[0] !== null
          ? 'locked'
          : 'choose'
        : state.phase === 'locked'
          ? 'locked'
          : state.phase === 'reveal'
            ? 'reveal'
            : 'waiting';
  const p2Status: PlaqueStatus =
    mode !== 'play'
      ? 'waiting'
      : state.phase === 'choose'
        ? state.choices[1] !== null
          ? 'locked'
          : 'thinking'
        : state.phase === 'locked'
          ? 'locked'
          : state.phase === 'reveal'
            ? 'reveal'
            : 'waiting';

  const botName = def.name.toUpperCase();

  let announcement = '';
  if (mode === 'play' && state.phase === 'reveal' && state.lastOutcome) {
    const o = state.lastOutcome;
    const headline =
      o.outcome === 'TELL'
        ? `Tell! ${o.winner === 1 ? 'You repeated' : `${def.name} repeated`} and scored two.`
        : o.outcome === 'READ'
          ? `Read! ${o.winner === 1 ? 'You caught the repeat' : `${def.name} caught your repeat`} for two.`
          : o.outcome === 'CLASH'
            ? 'Clash. No points.'
            : o.winner === 1
              ? 'You win the round.'
              : `${def.name} wins the round.`;
    announcement = `${o.p1} versus ${o.p2}. ${headline} You ${state.scores[0]}, ${def.name} ${state.scores[1]}.`;
  }

  return (
    <FightStage
      state={state}
      sides={[
        { seat: 'YOU', name: 'NIMBUS' },
        { seat: botName, name: 'EMBER', bot: def.bot },
      ]}
      statuses={[p1Status, p2Status]}
      onPick={(_, action) => choosePlayer(action)}
      active={mode === 'play'}
      variant="solo"
      soloHints={SOLO_HINTS}
      brandSub="LADDER"
      exitLabel="Leave the ladder and return to mode select"
      exitTestId="ladder-exit"
      onMenu={onMenu}
      phaseLabel={phaseLabel}
      roundText={`STAGE ${stageIndex + 1}/${LADDER_LENGTH}`}
      targetText={`FIRST TO ${def.target}`}
      overlay={
        mode === 'intro' ? (
          <LadderIntroCard stageIndex={stageIndex} def={def} />
        ) : mode === 'stageClear' ? (
          <StageClearCard stageIndex={stageIndex} def={def} nextDef={nextDef} scores={state.scores} />
        ) : mode === 'retry' ? (
          <StageRetryCard def={def} scores={state.scores} kind={retryInfo.kind} />
        ) : null
      }
      announcement={announcement}
      announcerTestId="ladder-announcer"
      screenTestId="paper-ladder"
      gamepad={gamepad}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                            Stage intro / clear cards                       */
/* -------------------------------------------------------------------------- */

function LadderIntroCard({ stageIndex, def }: { stageIndex: number; def: LadderStageDef }) {
  return (
    <div className="pd-laddercard pd-laddercard--intro anim-fade-up" data-testid="ladder-intro">
      <p className="pd-laddercard__kicker">
        STAGE {stageIndex + 1} OF {LADDER_LENGTH} · FIRST TO {def.target}
      </p>
      <span className={cn('pd-laddercard__bot', `pd-laddercard__bot--${def.bot.toLowerCase()}`)} aria-hidden="true">
        <BotIcon bot={def.bot} className="h-11 w-11" />
      </span>
      <h2 className="pd-laddercard__title">{def.name.toUpperCase()}</h2>
      <p className="pd-laddercard__blurb">{def.blurb}</p>
      <div className="pd-laddercard__pips">
        <StagePips current={stageIndex} />
      </div>
      <div className="pd-laddercard__controls">
        <PadFace className="pd-laddercard__pad" />
        <p className="pd-laddercard__keys">
          <b>Keys</b> <PaperKey>A</PaperKey>/<PaperKey>J</PaperKey>/<PaperKey>1</PaperKey> STRIKE ·{' '}
          <PaperKey>S</PaperKey>/<PaperKey>K</PaperKey>/<PaperKey>2</PaperKey> CHARGE · <PaperKey>D</PaperKey>/
          <PaperKey>L</PaperKey>/<PaperKey>3</PaperKey> GUARD
        </p>
      </div>
      <p className="pd-laddercard__ready">Get ready…</p>
    </div>
  );
}

function StageRetryCard({
  def,
  scores,
  kind,
}: {
  def: LadderStageDef;
  scores: readonly [number, number];
  kind: Exclude<LadderRetryKind, null>;
}) {
  const isDraw = kind === 'draw';
  const bot = def.bot;
  return (
    <div
      className={cn('pd-laddercard', 'anim-pop', isDraw ? 'pd-laddercard--retry-draw' : 'pd-laddercard--retry')}
      data-testid="ladder-retry"
      data-reason={kind}
    >
      <span className={cn('pd-laddercard__bot', `pd-laddercard__bot--${bot.toLowerCase()}`)} aria-hidden="true">
        <BotIcon bot={bot} className="h-11 w-11" />
      </span>
      <p className="pd-laddercard__kicker">
        {isDraw ? 'LEVEL STAGE' : 'ROOKIE REMATCH'} · YOU {scores[0]} — {scores[1]} {def.name.toUpperCase()}
      </p>
      <h2 className="pd-laddercard__title">{isDraw ? 'ALL SQUARE' : 'ONE MORE SHOT'}</h2>
      <p className="pd-laddercard__blurb">
        {isDraw
          ? `Nobody took that stage — it ended level. One rematch against ${def.name}, same target; win it and the run continues.`
          : 'Rookie gives you one rematch. Read the pattern, mix your moves — this is your second chance.'}
      </p>
      <p className="pd-laddercard__ready">{isDraw ? 'Rematch starting…' : 'Rematch starting…'}</p>
    </div>
  );
}

function StageClearCard({
  stageIndex,
  def,
  nextDef,
  scores,
}: {
  stageIndex: number;
  def: LadderStageDef;
  nextDef: LadderStageDef | undefined;
  scores: readonly [number, number];
}) {
  return (
    <div className="pd-laddercard pd-laddercard--clear anim-pop" data-testid="stage-clear">
      <span className="pd-laddercard__check" aria-hidden="true">
        <CheckIcon className="h-10 w-10" />
      </span>
      <p className="pd-laddercard__kicker">
        STAGE {stageIndex + 1} CLEARED · YOU {scores[0]} — {scores[1]} {def.name.toUpperCase()}
      </p>
      <h2 className="pd-laddercard__title">{def.name.toUpperCase()} READ.</h2>
      {nextDef ? (
        <p className="pd-laddercard__blurb">
          Next up: <strong>{nextDef.name}</strong> — first to {nextDef.target}. {nextDef.blurb}
        </p>
      ) : null}
      <div className="pd-laddercard__pips">
        <StagePips current={stageIndex + 1} />
      </div>
    </div>
  );
}

function StagePips({ current }: { current: number }) {
  return (
    <div
      className="pd-ladderpips"
      aria-label={`${Math.min(current, LADDER_LENGTH)} of ${LADDER_LENGTH} stages cleared`}
    >
      {LADDER_STAGES.map((stage, i) => (
        <span
          key={stage.bot}
          className={cn('pd-ladderpip', i < current && 'is-done', i === current && 'is-current')}
        >
          {i < current ? <CheckIcon className="h-4 w-4" /> : <BotIcon bot={stage.bot} className="h-4 w-4" />}
          {stage.name}
        </span>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Ladder summary                                */
/* -------------------------------------------------------------------------- */

interface LadderSummaryProps {
  settings: Settings;
  results: StageResult[];
  cleared: number;
  totalMs: number;
  rounds: number;
  report: TellReport;
  reachedStage: number;
  store: BoothStore;
  bus: LiveBus;
  refreshData: () => Promise<void>;
  onClimbAgain: () => void;
  onMenu: () => void;
  onAttract: () => void;
}

type AfterSave = 'climb' | 'menu' | 'attract';

function LadderSummary({
  settings,
  results,
  cleared,
  totalMs,
  rounds,
  report,
  reachedStage,
  store,
  bus,
  refreshData,
  onClimbAgain,
  onMenu,
  onAttract,
}: LadderSummaryProps) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const wonRun = cleared === LADDER_LENGTH;
  const lastBotDef = LADDER_STAGES[Math.min(reachedStage, LADDER_LENGTH - 1)]!;
  const facingHouse = lastBotDef.bot === 'HOUSE';
  const callPct = report.calls.total > 0 ? Math.round((report.calls.hit / report.calls.total) * 100) : 0;

  const handleSave = useCallback(
    async (after: AfterSave) => {
      if (savedRef.current) return;
      savedRef.current = true;
      setSaving(true);
      setError(null);
      try {
        if (cleared >= 1) {
          await recordLadder(store, {
            name,
            stageResults: results,
            cleared,
            totalMs,
            rounds,
          });
          bus.post({ type: 'db-changed' });
          await refreshData();
        }
        if (after === 'climb') onClimbAgain();
        else if (after === 'menu') onMenu();
        else onAttract();
      } catch {
        savedRef.current = false;
        setSaving(false);
        setError('Could not save this run. Try again — your result is still here.');
      }
    },
    [bus, cleared, name, onAttract, onClimbAgain, onMenu, refreshData, results, rounds, store, totalMs],
  );

  const armIdle = useCallback(() => {
    if (!settings.boothAutoReset) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void handleSave('attract');
    }, RESULT_IDLE_MS);
  }, [handleSave, settings.boothAutoReset]);

  useEffect(() => {
    armIdle();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [armIdle]);

  useEffect(() => {
    let coarse: boolean;
    try {
      coarse = window.matchMedia('(pointer: coarse)').matches;
    } catch {
      coarse = false;
    }
    if (coarse) return;
    const id = window.setTimeout(() => nameRef.current?.focus(), 80);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        void handleSave('menu');
        return;
      }
      if (e.key === 'Enter' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        void handleSave('climb');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave]);

  const lastResult = results.find((r) => r.stageIndex === reachedStage) ?? (cleared === 0 ? results[0] : undefined);
  const finalOutcome = wonRun ? 'win' : (lastResult?.outcome ?? (lastResult?.won ? 'win' : 'loss'));
  const drewOut = !wonRun && finalOutcome === 'draw';
  const title = wonRun
    ? 'RUN CLEARED'
    : drewOut
      ? `DRAW WITH ${lastBotDef.name.toUpperCase()}`
      : cleared === 0
        ? `${lastBotDef.name.toUpperCase()} GOT YOU`
        : `${lastBotDef.name.toUpperCase()} READ YOU`;
  const subtitle = wonRun
    ? 'You beat Rookie, Analyst and The House in one run.'
    : drewOut
      ? cleared === 0
        ? `Nobody took a stage — ${lastBotDef.name} held you level in the final round.`
        : `You cleared ${cleared} of ${LADDER_LENGTH} stages before ${lastBotDef.name} held you to a draw.`
      : cleared === 0
        ? 'No stages cleared this time. Watch the bot, hide your habits, climb again.'
        : `You cleared ${cleared} of ${LADDER_LENGTH} stages before ${lastBotDef.name} cracked your pattern.`;

  const strongTells = report.candidates.slice(0, 2);

  return (
    <PaperSkyPage className="ps-summary-page">
      <div
        className="ps-summary"
        onPointerDown={armIdle}
        onKeyDown={armIdle}
        data-testid="ladder-summary"
        data-cleared={cleared}
      >
        <header className="ps-summary__top">
          <div className="ps-summary__brandrow">
            <PaperBrand sub="THE LADDER · REPORT" />
            <PaperBadge tone="paper">
              {rounds} {rounds === 1 ? 'ROUND' : 'ROUNDS'} · {formatSecs(totalMs)}
            </PaperBadge>
          </div>
          <div className="ps-summary__art" aria-hidden="true">
            <PaperFighterArt side="p1" pose={wonRun ? 'win' : 'idle'} />
            <PaperFighterArt side="p2" pose={wonRun ? 'hit' : 'idle'} />
          </div>
        </header>

        <main className="ps-summary__main">
          <PaperCard className={cn('ps-summary__hero', wonRun && 'ps-summary__hero--win')}>
            <p className="ps-kicker">The Ladder · {rounds} rounds · {formatSecs(totalMs)}</p>
            <h1 className={cn('ps-summary__title', wonRun ? 'is-win' : cleared === 0 ? 'is-loss' : 'is-partial')} data-testid="ladder-title">
              {title}
            </h1>
            <p className="ps-summary__sub">{subtitle}</p>
            <div className="ps-summary__stages">
              {LADDER_STAGES.map((stage, i) => {
                const result = results.find((r) => r.stageIndex === i);
                const drew = result?.outcome === 'draw';
                const stateLabel = !result ? 'NOT REACHED' : drew ? 'DRAWN' : result.won ? 'CLEARED' : 'STOPPED HERE';
                return (
                  <div
                    key={stage.bot}
                    className={cn('ps-stagecard', result?.won && 'is-won', result && !result.won && !drew && 'is-lost', drew && 'is-drawn')}
                    data-stage={stage.bot}
                  >
                    <span className="ps-stagecard__head">
                      <BotIcon bot={stage.bot} className="h-4 w-4" />
                      <b>{stage.name}</b>
                      <em>{stateLabel}</em>
                    </span>
                    <span className="ps-stagecard__line">
                      {result
                        ? `${drew ? 'Drawn ' : 'You '}${result.scores[0]} — ${result.scores[1]} bot · ${formatSecs(result.durationMs)}`
                        : `First to ${stage.target}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </PaperCard>

          <div className="ps-summary__grid">
            <PaperCard className="ps-summary__scout" data-testid="scout-report">
              <div className="ps-summary__scouthead">
                <h2 className="ps-summary__scouttitle">
                  {facingHouse ? <HouseBotIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                  {facingHouse ? 'The House scouting report' : 'Your tells so far'}
                </h2>
                {facingHouse && report.calls.total > 0 ? (
                  <PaperBadge tone="ink" testId="house-calls">
                    Called your next move {report.calls.hit}/{report.calls.total} · {callPct}%
                  </PaperBadge>
                ) : null}
              </div>
              <p className="ps-summary__biggest" data-testid="biggest-tell">
                {report.biggestTell
                  ? report.biggestTell.text
                  : facingHouse
                    ? 'Too few rounds for a hard read — The House stayed in the dark.'
                    : 'Too few rounds for a hard read. Keep mixing your moves.'}
              </p>
              <div className="ps-summary__tags">
                {report.signature ? (
                  <PaperBadge tone="paper">
                    Signature: <ActionIcon action={report.signature.action} className="h-4 w-4" /> {report.signature.action}{' '}
                    {report.signature.hit}/{report.signature.total}
                  </PaperBadge>
                ) : null}
                <PaperBadge tone="paper">
                  Repeated after a win: {report.repeat.hit}/{report.repeat.total}
                </PaperBadge>
                <PaperBadge tone="paper">
                  Countered the bot&rsquo;s last move: {report.counterHabit.hit}/{report.counterHabit.total}
                </PaperBadge>
              </div>
              {strongTells.length > 1 ? (
                <ul className="ps-summary__list">
                  {strongTells.slice(1).map((t) => (
                    <li key={t.text}>{t.text}</li>
                  ))}
                </ul>
              ) : null}
              {facingHouse ? (
                <p className="ps-summary__note">
                  The House predicts your next move from your last move, its last move, and whether you just won. It never sees
                  your current pick. Mix your moves to keep it guessing.
                </p>
              ) : null}
              <PaperVerbsRow className="ps-summary__verbs" />
            </PaperCard>

            <PaperCard className="ps-summary__formcard">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSave('climb');
                }}
              >
                <label className="pd-field">
                  <span className="pd-field__label">
                    {cleared >= 1 ? 'Ladder initials (optional)' : 'Initials (nothing to save unless a stage is cleared)'}
                  </span>
                  <input
                    ref={nameRef}
                    className="pd-input"
                    value={name}
                    onChange={(e) => setName(sanitizeName(e.target.value, 3))}
                    placeholder="YOU"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    inputMode="text"
                    aria-label="Ladder initials, up to three characters"
                    data-testid="input-ladder-name"
                    disabled={saving}
                  />
                </label>
                <p className="ps-summary__hint">
                  {cleared >= 1
                    ? 'Your best run per day appears on the board: more stages cleared wins, then faster time.'
                    : 'Clear at least one stage to enter the Ladder board.'}
                </p>

                {error ? (
                  <p className="ps-summary__error" role="alert">
                    {error}
                  </p>
                ) : null}

                <div className="ps-summary__actions">
                  <PaperButton type="submit" variant="ink" size="lg" disabled={saving} data-testid="ladder-again">
                    <TrophyIcon className="h-5 w-5" /> {saving ? 'SAVING…' : cleared >= 1 ? 'SAVE + CLIMB AGAIN' : 'CLIMB AGAIN'}{' '}
                    <span className="ps-btn__key">↵</span>
                  </PaperButton>
                  <PaperButton
                    variant="paper"
                    size="lg"
                    disabled={saving}
                    onClick={() => void handleSave('menu')}
                    data-testid="ladder-menu"
                  >
                    {cleared >= 1 ? 'SAVE + MENU' : 'MENU'} <span className="ps-btn__key">ESC</span>
                  </PaperButton>
                </div>
              </form>

              <div className="ps-summary__meta">
                <span>
                  <SparkleIcon className="h-4 w-4" /> Beat Rookie, Analyst and The House to clear the run
                </span>
                <span>
                  <CrownIcon className="h-4 w-4" /> The Crown is only on the line in Duel
                </span>
              </div>
            </PaperCard>
          </div>
        </main>
        <p className="ps-summary__idlenote">
          {settings.boothAutoReset
            ? 'Left idle, this report saves itself and returns to the attract screen after 15 seconds.'
            : 'Booth auto-reset is off in Ops.'}
        </p>
      </div>
    </PaperSkyPage>
  );
}
