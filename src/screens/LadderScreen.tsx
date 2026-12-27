import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createMatch, selectAction, stepMatch, timeLeftMs } from '../game/engine';
import { keyToAction } from '../game/rules';
import type { Action, BotId, MatchState } from '../game/types';
import {
  LADDER_LENGTH,
  LADDER_STAGES,
  createLadderStageConfig,
  summarizeLadderRun,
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
import { ActionPad, Arena, PlayerPanel, type PanelStatus } from '../components/game-ui';
import {
  ActionIcon,
  BackIcon,
  BotIcon,
  CheckIcon,
  CrownIcon,
  EyeIcon,
  HouseBotIcon,
  SparkleIcon,
  TrophyIcon,
} from '../components/icons';
import { cn, formatClock, formatSecs, isTypingTarget } from '../lib/misc';
import { sfx } from '../audio/sfx';

export interface LadderScreenProps {
  store: BoothStore;
  bus: LiveBus;
  settings: Settings;
  refreshData: () => Promise<void>;
  onMenu: () => void;
  onExit: () => void;
}

type LadderMode = 'intro' | 'play' | 'stageClear' | 'summary';

const INTRO_MS = 1600;
const STAGE_CLEAR_MS = 1500;
const RESULT_IDLE_MS = 15_000;
const SOLO_HINTS: Record<Action, string> = { STRIKE: 'A J 1', CHARGE: 'S K 2', GUARD: 'D L 3' };

export function LadderScreen({ store, bus, settings, refreshData, onMenu, onExit }: LadderScreenProps) {
  const [stageIndex, setStageIndex] = useState(0);
  const [mode, setMode] = useState<LadderMode>('intro');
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
    sfx.play('tick');
    setState((prev) => selectAction(prev, 0, action));
  }, []);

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
  }, [mode, state.phase, state.round, stageIndex]);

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
    const playerWon = state.winner === 1;
    const result: StageResult = {
      stageIndex,
      bot: def.bot,
      won: playerWon,
      scores: [state.scores[0], state.scores[1]],
      durationMs: Math.min(state.elapsedMs, state.config.timeCapMs + 12_000),
    };
    stageHistoriesRef.current = [...stageHistoriesRef.current, state.history];
    resultsRef.current = [...resultsRef.current, result];

    if (playerWon && stageIndex < LADDER_LENGTH - 1) {
      sfx.play('stageWin');
      setMode('stageClear');
      stageClearTimerRef.current = window.setTimeout(() => beginStage(stageIndex + 1), STAGE_CLEAR_MS);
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
          beginStage(0);
        }}
        onMenu={onMenu}
        onAttract={onExit}
      />
    );
  }

  const def = LADDER_STAGES[stageIndex] ?? LADDER_STAGES[0]!;
  const nextDef = LADDER_STAGES[stageIndex + 1];
  const remaining = timeLeftMs(state);
  const lowTime = !state.sudden && remaining <= 7_000;
  const phaseLabel =
    mode === 'intro' ? 'STAGE ' + (stageIndex + 1) : mode === 'stageClear' ? 'CLEARED' : state.phase === 'locked' ? 'LOCKED' : state.phase === 'reveal' ? 'REVEAL' : state.phase === 'ended' ? 'STAGE OVER' : state.sudden ? 'SUDDEN DEATH' : 'CHOOSE';

  const p1Status: PanelStatus =
    mode !== 'play' ? 'waiting' : state.phase === 'choose' ? (state.choices[0] !== null ? 'locked' : 'choose') : state.phase === 'locked' ? 'locked' : state.phase === 'reveal' ? 'reveal' : 'waiting';
  const p2Status: PanelStatus =
    mode !== 'play' ? 'waiting' : state.phase === 'choose' ? (state.choices[1] !== null ? 'locked' : 'thinking') : state.phase === 'locked' ? 'locked' : state.phase === 'reveal' ? 'reveal' : 'waiting';

  const lastActions = (player: 0 | 1): Array<Action | null> => state.history.slice(-3).map((r) => (player === 0 ? r.p1 : r.p2));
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
    <div className="game-shell select-none">
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1300px] flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4 lg:px-8">
        <header className="grid grid-cols-3 items-center gap-2">
          <div className="flex items-center justify-between gap-2 justify-self-start">
            <button type="button" className="icon-btn !h-10 !w-10" onClick={onMenu} aria-label="Leave the ladder and return to mode select" data-testid="ladder-exit">
              <BackIcon className="h-5 w-5" />
            </button>
            <span className="hidden text-sm font-bold tracking-wide sm:inline">
              TELL <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-gold">LADDER</span>
            </span>
          </div>
          <div className="flex items-center justify-center gap-2 justify-self-center" data-testid="ladder-clock">
            <span className={cn('badge', (state.sudden || mode === 'stageClear') && 'badge-gold')} data-testid="phase-pill">
              {phaseLabel}
            </span>
            <span
              className={cn('font-mono text-2xl font-bold tabular sm:text-3xl', lowTime && mode === 'play' ? 'anim-pulse-soft text-rose' : 'text-white')}
              data-testid="timer"
            >
              {mode === 'play' && state.sudden ? 'SD' : formatClock(remaining)}
            </span>
          </div>
          <div className="justify-self-end text-right">
            <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-fog uppercase sm:text-xs">
              Stage {stageIndex + 1}/{LADDER_LENGTH}
            </p>
            <p className="hidden text-[11px] text-fog sm:block">First to {def.target}</p>
          </div>
        </header>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:mt-4 sm:gap-4">
          <PlayerPanel
            side="left"
            label="YOU"
            tagline="A S D · 1 2 3"
            tone="p1"
            score={state.scores[0]}
            target={def.target}
            armed={state.armed[0]}
            status={p1Status}
            lastActions={lastActions(0)}
          />
          <PlayerPanel
            side="right"
            label={botName}
            tagline={def.blurb}
            tone="p2"
            score={state.scores[1]}
            target={def.target}
            armed={state.armed[1]}
            status={p2Status}
            lastActions={lastActions(1)}
            bot={def.bot}
          />
        </div>

        <div className="relative mt-1 flex flex-1 flex-col justify-center sm:mt-2">
          {mode === 'intro' ? (
            <div className="anim-fade-up flex flex-1 flex-col items-center justify-center px-3 py-6 text-center" data-testid="ladder-intro">
              <p className="kicker">Stage {stageIndex + 1} of {LADDER_LENGTH} · first to {def.target}</p>
              <div className={cn('mt-3 flex h-20 w-20 items-center justify-center rounded-3xl border sm:h-24 sm:w-24', def.bot === 'HOUSE' ? 'border-gold/40 bg-gold/10 text-gold' : def.bot === 'ANALYST' ? 'border-guard/40 bg-guard/10 text-guard' : 'border-charge/40 bg-charge/10 text-charge')}>
                <BotIcon bot={def.bot} className="h-11 w-11 sm:h-12 sm:w-12" />
              </div>
              <h2 className="mt-3 text-[clamp(2.4rem,7vw,5rem)] leading-none font-bold tracking-tight">{def.name.toUpperCase()}</h2>
              <p className="mt-3 max-w-lg text-base text-slate-300 sm:text-lg">{def.blurb}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <StagePips current={stageIndex} />
              </div>
              <p className="anim-pulse-soft mt-5 font-mono text-xs font-bold tracking-[0.22em] text-fog uppercase">Get ready…</p>
            </div>
          ) : mode === 'stageClear' ? (
            <div className="anim-pop flex flex-1 flex-col items-center justify-center px-3 py-6 text-center" data-testid="stage-clear">
              <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-mint/50 bg-mint/10 text-mint">
                <CheckIcon className="h-10 w-10" />
              </span>
              <p className="kicker mt-4 !text-mint">Stage {stageIndex + 1} cleared · {state.scores[0]}–{state.scores[1]}</p>
              <h2 className="mt-1 text-[clamp(2rem,5vw,3.6rem)] leading-none font-bold tracking-tight">{def.name.toUpperCase()} READ.</h2>
              {nextDef ? (
                <p className="mt-3 text-base text-slate-300 sm:text-lg">
                  Next up: <strong className="text-white">{nextDef.name}</strong> — first to {nextDef.target}. {nextDef.blurb}
                </p>
              ) : null}
              <div className="mt-5">
                <StagePips current={stageIndex + 1} />
              </div>
            </div>
          ) : (
            <Arena state={state} p1Label="YOU" p2Label={botName} />
          )}
        </div>

        <div className="mx-auto mt-2 w-full max-w-3xl">
          <ActionPad
            ownerLabel="You"
            tone="p1"
            hints={SOLO_HINTS}
            onPick={choosePlayer}
            disabled={mode !== 'play' || state.phase !== 'choose'}
            prefix="solo"
          />
        </div>

        <p className="sr-only" aria-live="assertive" data-testid="ladder-announcer">
          {announcement}
        </p>
      </div>
    </div>
  );
}

function StagePips({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`${Math.min(current, LADDER_LENGTH)} of ${LADDER_LENGTH} stages cleared`}>
      {LADDER_STAGES.map((stage, i) => (
        <span
          key={stage.bot}
          className={cn(
            'flex h-9 items-center gap-1.5 rounded-full border px-3 font-mono text-[10px] font-bold tracking-[0.12em] uppercase',
            i < current
              ? 'border-mint/50 bg-mint/10 text-mint'
              : i === current
                ? 'border-p1/50 bg-p1/10 text-p1'
                : 'border-white/10 bg-white/[0.03] text-fog/60',
          )}
        >
          {i < current ? <CheckIcon className="h-3.5 w-3.5" /> : <BotIcon bot={stage.bot} className="h-3.5 w-3.5" />}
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

  const title = wonRun ? 'RUN CLEARED' : cleared === 0 ? `${lastBotDef.name.toUpperCase()} GOT YOU` : `${lastBotDef.name.toUpperCase()} READ YOU`;
  const subtitle = wonRun
    ? 'You beat Rookie, Analyst and The House in one run.'
    : cleared === 0
      ? 'No stages cleared this time. Watch the bot, hide your habits, climb again.'
      : `You cleared ${cleared} of ${LADDER_LENGTH} stages before ${lastBotDef.name} cracked your pattern.`;

  const strongTells = report.candidates.slice(0, 2);

  return (
    <div className="game-shell">
      <div
        className="relative z-10 mx-auto flex min-h-dvh w-full max-w-4xl flex-col justify-center px-4 py-6 sm:px-6"
        onPointerDown={armIdle}
        onKeyDown={armIdle}
        data-testid="ladder-summary"
        data-cleared={cleared}
      >
        <div className="panel anim-fade-up rounded-[2rem] p-5 sm:p-8">
          <div className="text-center">
            <p className="kicker">The Ladder · {rounds} rounds · {formatSecs(totalMs)}</p>
            <h1 className={cn('mt-2 text-[clamp(2rem,6vw,4rem)] leading-none font-bold tracking-tight', wonRun ? 'text-gold' : 'text-white')} data-testid="ladder-title">
              {title}
            </h1>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-300 sm:text-base">{subtitle}</p>
          </div>

          <div className="mt-5 grid gap-2 sm:grid-cols-3">
            {LADDER_STAGES.map((stage, i) => {
              const result = results.find((r) => r.stageIndex === i);
              const stateLabel = !result ? 'NOT REACHED' : result.won ? 'CLEARED' : 'STOPPED HERE';
              return (
                <div
                  key={stage.bot}
                  className={cn(
                    'glass-line rounded-2xl px-3 py-2.5',
                    result?.won && 'border-mint/40 bg-mint/[0.06]',
                    result && !result.won && 'border-rose/40 bg-rose/[0.06]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                      <BotIcon bot={stage.bot} className={cn('h-4 w-4', stage.bot === 'HOUSE' ? 'text-gold' : stage.bot === 'ANALYST' ? 'text-guard' : 'text-charge')} />
                      {stage.name}
                    </span>
                    <span className={cn('font-mono text-[10px] font-bold tracking-[0.12em]', result?.won ? 'text-mint' : result ? 'text-rose' : 'text-fog/60')}>{stateLabel}</span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-fog">
                    {result ? `You ${result.scores[0]} — ${result.scores[1]} bot · ${formatSecs(result.durationMs)}` : `First to ${stage.target}`}
                  </p>
                </div>
              );
            })}
          </div>

          <section className="mt-5 rounded-3xl border border-gold/30 bg-gold/[0.06] p-4 sm:p-5" aria-labelledby="scout-report-title" data-testid="scout-report">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="scout-report-title" className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.18em] text-gold uppercase">
                {facingHouse ? <HouseBotIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                {facingHouse ? 'The House scouting report' : 'Your tells so far'}
              </h2>
              {facingHouse && report.calls.total > 0 ? (
                <span className="badge badge-gold" data-testid="house-calls">
                  Called your next move {report.calls.hit}/{report.calls.total} · {callPct}%
                </span>
              ) : null}
            </div>
            <p className="mt-3 text-xl leading-snug font-semibold text-white sm:text-2xl" data-testid="biggest-tell">
              {report.biggestTell ? report.biggestTell.text : facingHouse ? 'Too few rounds for a hard read — The House stayed in the dark.' : 'Too few rounds for a hard read. Keep mixing your moves.'}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
              {report.signature ? (
                <span className="badge !normal-case">
                  Signature: <ActionIcon action={report.signature.action} className="h-3.5 w-3.5" /> {report.signature.action} {report.signature.hit}/{report.signature.total}
                </span>
              ) : null}
              <span className="badge !normal-case">
                Repeated after a win: {report.repeat.hit}/{report.repeat.total}
              </span>
              <span className="badge !normal-case">
                Countered the bot&rsquo;s last move: {report.counterHabit.hit}/{report.counterHabit.total}
              </span>
            </div>
            {strongTells.length > 1 ? (
              <ul className="mt-3 space-y-1.5 text-sm text-slate-300">
                {strongTells.slice(1).map((t) => (
                  <li key={t.text} className="flex gap-2">
                    <span className="text-gold">•</span>
                    <span>{t.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {facingHouse ? (
              <p className="mt-3 text-xs text-fog">
                The House predicts your next move from your last move, its last move, and whether you just won. It never sees your current pick. Mix your moves to keep it guessing.
              </p>
            ) : null}
          </section>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave('climb');
            }}
            className="mt-5"
          >
            <label className="block">
              <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-[0.16em] text-gold uppercase">
                {cleared >= 1 ? 'Ladder initials (optional)' : 'Initials (nothing to save unless a stage is cleared)'}
              </span>
              <input
                ref={nameRef}
                className="field !text-2xl !font-bold"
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
            <p className="mt-2 text-xs text-fog">
              {cleared >= 1 ? 'Your best run per day appears on the board: more stages cleared wins, then faster time.' : 'Clear at least one stage to enter the Ladder board.'}
            </p>

            {error ? (
              <p className="mt-3 rounded-xl border border-rose/40 bg-rose/10 px-3 py-2 text-center text-sm text-rose" role="alert">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button type="submit" className="btn btn-gold !min-h-14 flex-1 !rounded-2xl !text-base" disabled={saving} data-testid="ladder-again">
                <TrophyIcon className="h-5 w-5" /> {saving ? 'SAVING…' : cleared >= 1 ? 'SAVE + CLIMB AGAIN' : 'CLIMB AGAIN'} <span className="font-mono text-xs opacity-70">↵</span>
              </button>
              <button type="button" className="btn btn-ghost !min-h-14 !rounded-2xl sm:!px-6" disabled={saving} onClick={() => void handleSave('menu')} data-testid="ladder-menu">
                {cleared >= 1 ? 'SAVE + MENU' : 'MENU'} <span className="font-mono text-xs opacity-70">ESC</span>
              </button>
            </div>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-fog">
            <span className="inline-flex items-center gap-1.5">
              <SparkleIcon className="h-4 w-4 text-gold" /> Beat Rookie, Analyst and The House to clear the run
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CrownIcon className="h-4 w-4 text-p1" /> The Crown is only on the line in Duel
            </span>
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-fog/70">
          {settings.boothAutoReset ? 'Left idle, this report saves itself and returns to the attract screen after 15 seconds.' : 'Booth auto-reset is off in Ops.'}
        </p>
      </div>
    </div>
  );
}
