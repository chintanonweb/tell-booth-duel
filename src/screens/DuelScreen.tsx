import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createMatch, duelConfig, selectAction, stepMatch, timeLeftMs } from '../game/engine';
import { keyToAction } from '../game/rules';
import type { Action, MatchState } from '../game/types';
import { buildLiveMatch, LIVE_HEARTBEAT_MS, type LiveBus } from '../live/bus';
import type { BoothStore } from '../store/idb';
import { recordDuel } from '../store/booth';
import { initialsOr, sanitizeName, type Crown, type Settings } from '../store/types';
import { ActionPad, Arena, PlayerPanel, type PanelStatus } from '../components/game-ui';
import { ActionIcon, BackIcon, CheckIcon, CrownIcon, TrophyIcon } from '../components/icons';
import { cn, formatClock, formatSecs, isTypingTarget } from '../lib/misc';
import { sfx } from '../audio/sfx';

export interface DuelScreenProps {
  store: BoothStore;
  bus: LiveBus;
  settings: Settings;
  crown: Crown | null;
  refreshData: () => Promise<void>;
  /** Abandon / finish and go back to mode select. */
  onMenu: () => void;
  /** Auto-reset after the result screen was left idle. */
  onExit: () => void;
}

const INTRO_MS = 1400;
const P1_HINTS: Record<Action, string> = { STRIKE: 'A', CHARGE: 'S', GUARD: 'D' };
const P2_HINTS: Record<Action, string> = { STRIKE: 'J', CHARGE: 'K', GUARD: 'L' };

export function DuelScreen({ store, bus, settings, crown, refreshData, onMenu, onExit }: DuelScreenProps) {
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [state, setState] = useState<MatchState>(() => createMatch(duelConfig(settings.duelSeconds)));
  const [started, setStarted] = useState(false);
  /** Increments for every new match (initial or rematch) and resets the intro, inputs and announcements. */
  const [nonce, setNonce] = useState(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const startedRef = useRef(started);
  startedRef.current = started;

  /* ------------------------------ intro gate ------------------------------ */
  useEffect(() => {
    setStarted(false);
    const id = window.setTimeout(() => setStarted(true), INTRO_MS);
    return () => window.clearTimeout(id);
  }, [nonce]);

  /* ------------------------- requestAnimationFrame ------------------------ */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(80, Math.max(0, now - last));
      last = now;
      if (!startedRef.current) return;
      setState((prev) => (prev.phase === 'ended' ? prev : stepMatch(prev, dt)));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* ------------------------------- choices -------------------------------- */
  const chooseAction = useCallback((player: 0 | 1, action: Action) => {
    const cur = stateRef.current;
    if (!startedRef.current || cur.phase !== 'choose') return;
    if (cur.choices[player] === action) return;
    sfx.unlock();
    sfx.play('tick');
    setState((prev) => selectAction(prev, player, action));
  }, []);

  /* --------------------------- keyboard controls -------------------------- */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const cur = stateRef.current;
      // The result screen owns its own keyboard handling once the match is over.
      if (cur.phase === 'ended') return;

      if (e.code === 'Escape') {
        e.preventDefault();
        onMenu();
        return;
      }
      if (!startedRef.current || cur.phase !== 'choose') return;

      const p1 = keyToAction(e.code, 0, false);
      if (p1) {
        e.preventDefault();
        chooseAction(0, p1);
        return;
      }
      const p2 = keyToAction(e.code, 1, false);
      if (p2) {
        e.preventDefault();
        chooseAction(1, p2);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chooseAction, onMenu]);

  /* --------------------------- sounds on transitions ---------------------- */
  const prevPhaseRef = useRef<MatchState['phase']>('choose');
  useEffect(() => {
    const prev = prevPhaseRef.current;
    const phase = state.phase;
    if (phase === 'locked' && prev === 'choose' && startedRef.current) sfx.play('lock');
    if (phase === 'reveal' && prev === 'locked') {
      const o = state.lastOutcome;
      if (o) {
        if (o.outcome === 'TELL') sfx.play('tell');
        else if (o.outcome === 'READ') sfx.play('read');
        else if (o.outcome === 'CLASH') sfx.play('clash');
        else sfx.play(o.winner === 1 ? 'win' : 'lose');
      }
    }
    if (phase === 'ended' && prev !== 'ended') sfx.play('matchWin');
    prevPhaseRef.current = phase;
  }, [state.phase, state.lastOutcome]);

  /* ------------------------------ live board ------------------------------ */
  useEffect(() => {
    const publish = () => {
      const s = stateRef.current;
      const payload = startedRef.current
        ? buildLiveMatch(s, { p1: 'PLAYER 1', p2: 'PLAYER 2' })
        : null;
      bus.post({ type: 'live', payload });
    };
    publish();
    const id = window.setInterval(publish, LIVE_HEARTBEAT_MS);
    return () => {
      window.clearInterval(id);
      bus.post({ type: 'live', payload: null });
    };
  }, [bus]);

  /* ------------------------------- rematch -------------------------------- */
  const startRematch = useCallback(() => {
    setState(createMatch(duelConfig(settingsRef.current.duelSeconds)));
    setNonce((n) => n + 1);
  }, []);

  /* --------------------------------- view --------------------------------- */
  if (state.phase === 'ended') {
    return (
      <div className="game-shell">
        <DuelResult
          key={nonce}
          state={state}
          store={store}
          bus={bus}
          crown={crown}
          settings={settings}
          refreshData={refreshData}
          onRematch={startRematch}
          onMenu={onMenu}
          onAttract={onExit}
        />
      </div>
    );
  }

  const remaining = timeLeftMs(state);
  const lowTime = !state.sudden && remaining <= 10_000;
  const phaseLabel =
    state.phase === 'locked' ? 'LOCKED' : state.phase === 'reveal' ? 'REVEAL' : state.sudden ? 'SUDDEN DEATH' : 'CHOOSE';

  const statusFor = (player: 0 | 1): PanelStatus => {
    if (!started) return 'waiting';
    if (state.phase === 'choose') return state.choices[player] !== null ? 'locked' : 'choose';
    if (state.phase === 'locked') return 'locked';
    if (state.phase === 'reveal') return 'reveal';
    return 'waiting';
  };

  const lastActions = (player: 0 | 1): Array<Action | null> =>
    state.history.slice(-3).map((r) => (player === 0 ? r.p1 : r.p2));

  let announcement = '';
  if (started && state.phase === 'choose' && state.choices[0] !== null && state.choices[1] !== null) {
    announcement = 'Both players locked in.';
  } else if (state.phase === 'locked') {
    announcement = 'Both players locked in. Revealing.';
  } else if (state.phase === 'reveal' && state.lastOutcome) {
    const o = state.lastOutcome;
    announcement = `${o.p1} versus ${o.p2}. ${o.outcome === 'WIN' ? (o.winner === 1 ? 'Player 1 wins the round.' : 'Player 2 wins the round.') : o.outcome === 'TELL' ? (o.winner === 1 ? 'Tell! Player 1 repeated and scored two.' : 'Tell! Player 2 repeated and scored two.') : o.outcome === 'READ' ? (o.winner === 1 ? 'Read! Player 1 caught the repeat for two.' : 'Read! Player 2 caught the repeat for two.') : 'Clash. No points.'} Score: Player 1 ${state.scores[0]}, Player 2 ${state.scores[1]}.`;
  }

  return (
    <div className="game-shell select-none">
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[1500px] flex-1 flex-col px-3 py-3 sm:px-5 sm:py-4 lg:px-8">
        {/* top bar */}
        <header className="grid grid-cols-3 items-center gap-2">
          <div className="flex items-center gap-2 justify-self-start">
            <button type="button" className="icon-btn !h-10 !w-10" onClick={onMenu} aria-label="Leave duel and return to mode select" data-testid="duel-exit">
              <BackIcon className="h-5 w-5" />
            </button>
            <span className="hidden text-sm font-bold tracking-wide sm:inline">
              TELL <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-fog">DUEL</span>
            </span>
          </div>
          <div className="flex items-center justify-center gap-2 justify-self-center" data-testid="duel-clock">
            <span className={cn('badge', state.sudden && 'badge-gold')} data-testid="phase-pill">
              {phaseLabel}
            </span>
            <span
              className={cn('font-mono text-2xl font-bold tabular sm:text-3xl', lowTime ? 'anim-pulse-soft text-rose' : 'text-white')}
              data-testid="timer"
              aria-label={state.sudden ? 'Sudden death' : `${Math.ceil(remaining / 1000)} seconds left`}
            >
              {state.sudden ? 'SD' : formatClock(remaining)}
            </span>
          </div>
          <div className="justify-self-end text-right">
            <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-fog uppercase sm:text-xs">Round {state.round}</p>
            <p className="hidden text-[11px] text-fog sm:block">First to {state.config.target}</p>
          </div>
        </header>

        {/* score panels */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:mt-4 sm:gap-4">
          <PlayerPanel
            side="left"
            label="PLAYER 1"
            tagline="A · S · D"
            tone="p1"
            score={state.scores[0]}
            target={state.config.target}
            armed={state.armed[0]}
            status={statusFor(0)}
            lastActions={lastActions(0)}
          />
          <PlayerPanel
            side="right"
            label="PLAYER 2"
            tagline="J · K · L"
            tone="p2"
            score={state.scores[1]}
            target={state.config.target}
            armed={state.armed[1]}
            status={statusFor(1)}
            lastActions={lastActions(1)}
          />
        </div>

        {/* arena */}
        <div className="relative mt-1 flex flex-1 flex-col justify-center sm:mt-2">
          {!started ? (
            <div className="anim-fade-up flex flex-1 flex-col items-center justify-center px-3 py-6 text-center" data-testid="duel-intro">
              <p className="kicker">Duel · two players · one keyboard</p>
              <h2 className="mt-2 text-[clamp(2.2rem,6vw,4.6rem)] leading-none font-bold tracking-tight">FIRST TO {state.config.target}</h2>
              <p className="mt-3 max-w-xl text-base text-slate-300 sm:text-lg">
                Pick in secret. Win the reveal. Repeat your winning move and it&rsquo;s worth <strong className="text-gold">double</strong> — unless your rival reads you.
              </p>
              <div className="mt-6 grid w-full max-w-xl grid-cols-2 gap-3 text-left">
                <div className="glass-line rounded-2xl px-4 py-3">
                  <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-p1 uppercase">Player 1</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-200">
                    <span className="inline-flex items-center gap-1"><ActionIcon action="STRIKE" className="h-4 w-4 text-strike" /><Key>A</Key></span>
                    <span className="inline-flex items-center gap-1"><ActionIcon action="CHARGE" className="h-4 w-4 text-charge" /><Key>S</Key></span>
                    <span className="inline-flex items-center gap-1"><ActionIcon action="GUARD" className="h-4 w-4 text-guard" /><Key>D</Key></span>
                  </div>
                </div>
                <div className="glass-line rounded-2xl px-4 py-3">
                  <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-p2 uppercase">Player 2</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-200">
                    <span className="inline-flex items-center gap-1"><ActionIcon action="STRIKE" className="h-4 w-4 text-strike" /><Key>J</Key></span>
                    <span className="inline-flex items-center gap-1"><ActionIcon action="CHARGE" className="h-4 w-4 text-charge" /><Key>K</Key></span>
                    <span className="inline-flex items-center gap-1"><ActionIcon action="GUARD" className="h-4 w-4 text-guard" /><Key>L</Key></span>
                  </div>
                </div>
              </div>
              <p className="anim-pulse-soft mt-5 font-mono text-xs font-bold tracking-[0.22em] text-fog uppercase">Get ready…</p>
            </div>
          ) : (
            <Arena state={state} p1Label="PLAYER 1" p2Label="PLAYER 2" />
          )}
        </div>

        {/* touch / click pads */}
        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:gap-6">
          <ActionPad
            ownerLabel="Player 1"
            tone="p1"
            hints={P1_HINTS}
            onPick={(a) => chooseAction(0, a)}
            disabled={!started || state.phase !== 'choose'}
            prefix="p1"
          />
          <ActionPad
            ownerLabel="Player 2"
            tone="p2"
            hints={P2_HINTS}
            onPick={(a) => chooseAction(1, a)}
            disabled={!started || state.phase !== 'choose'}
            prefix="p2"
          />
        </div>

        <p className="sr-only" aria-live="assertive" data-testid="duel-announcer">
          {announcement}
        </p>
      </div>
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="keycap !h-6 !min-w-6 !px-1.5 !text-[11px]">{children}</kbd>;
}

/* -------------------------------------------------------------------------- */
/*                               Result screen                                */
/* -------------------------------------------------------------------------- */

interface DuelResultProps {
  state: MatchState;
  store: BoothStore;
  bus: LiveBus;
  crown: Crown | null;
  settings: Settings;
  refreshData: () => Promise<void>;
  onRematch: () => void;
  onMenu: () => void;
  onAttract: () => void;
}

type AfterSave = 'rematch' | 'menu' | 'attract';
const RESULT_IDLE_MS = 15_000;

function DuelResult({ state, store, bus, crown, settings, refreshData, onRematch, onMenu, onAttract }: DuelResultProps) {
  const winnerSide = state.winner; // 1 | 2 | 3 (ended)
  const isDraw = winnerSide !== 1 && winnerSide !== 2;
  const defaultWinner = winnerSide === 2 ? 'P2' : 'P1';
  const defaultLoser = winnerSide === 2 ? 'P1' : 'P2';

  const [winnerName, setWinnerName] = useState('');
  const [loserName, setLoserName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const winnerInputRef = useRef<HTMLInputElement>(null);
  const crownRef = useRef(crown);
  crownRef.current = crown;

  const tells = state.history.filter((r) => r.outcome === 'TELL').length;
  const reads = state.history.filter((r) => r.outcome === 'READ').length;
  const clashes = state.history.filter((r) => r.outcome === 'CLASH').length;

  const handleSave = useCallback(
    async (after: AfterSave) => {
      if (savedRef.current) return;
      savedRef.current = true;
      setSaving(true);
      setError(null);
      try {
        const wName = isDraw ? 'DRAW' : initialsOr(winnerName, defaultWinner);
        const lName = isDraw ? 'DRAW' : initialsOr(loserName, defaultLoser);
        await recordDuel(store, {
          history: state.history,
          scores: state.scores,
          winner: state.winner,
          winnerName: wName,
          loserName: lName,
          durationMs: state.elapsedMs,
          currentCrown: crownRef.current,
        });
        bus.post({ type: 'db-changed' });
        await refreshData();
        if (after === 'rematch') onRematch();
        else if (after === 'menu') onMenu();
        else onAttract();
      } catch {
        savedRef.current = false;
        setSaving(false);
        setError('Could not save this match. Try again — your result is still here.');
      }
    },
    [bus, defaultLoser, defaultWinner, isDraw, loserName, onAttract, onMenu, onRematch, refreshData, state, store, winnerName],
  );

  /* Auto-save and return to attract if the result screen is left alone (booth mode). */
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

  /* Focus the winner initials field on keyboard/desktop; skip it on touch so the result stays visible. */
  useEffect(() => {
    let coarse: boolean;
    try {
      coarse = window.matchMedia('(pointer: coarse)').matches;
    } catch {
      coarse = false;
    }
    if (coarse) return;
    const id = window.setTimeout(() => winnerInputRef.current?.focus(), 80);
    return () => window.clearTimeout(id);
  }, []);

  /* Enter (outside inputs) = save + rematch; Escape = save + menu. */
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
        void handleSave('rematch');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave]);

  const title = isDraw ? 'DRAW' : winnerSide === 1 ? 'PLAYER 1 TAKES IT' : 'PLAYER 2 TAKES IT';
  const toneText = isDraw ? 'text-gold' : winnerSide === 1 ? 'text-p1' : 'text-p2';

  return (
    <div
      className="relative z-10 mx-auto flex min-h-dvh w-full max-w-4xl flex-col justify-center px-4 py-6 sm:px-6"
      onPointerDown={armIdle}
      onKeyDown={armIdle}
      data-testid="duel-result"
    >
      <div className="panel anim-fade-up rounded-[2rem] p-5 sm:p-8">
        <div className="text-center">
          <p className="kicker">Duel complete · {state.history.length} rounds · {formatSecs(state.elapsedMs)}</p>
          <h1 className={cn('mt-2 text-[clamp(2rem,6vw,4rem)] leading-none font-bold tracking-tight', toneText)} data-testid="result-title">
            {title}
          </h1>
          <div className="mt-4 flex items-center justify-center gap-4 font-mono">
            <span className="text-right">
              <span className="block text-[10px] font-bold tracking-[0.2em] text-p1 uppercase">Player 1</span>
              <span className="text-5xl font-bold tabular text-p1 sm:text-6xl" data-testid="result-score-p1">{state.scores[0]}</span>
            </span>
            <span className="pt-4 text-2xl text-fog">—</span>
            <span className="text-left">
              <span className="block text-[10px] font-bold tracking-[0.2em] text-p2 uppercase">Player 2</span>
              <span className="text-5xl font-bold tabular text-p2 sm:text-6xl" data-testid="result-score-p2">{state.scores[1]}</span>
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="badge badge-gold">Tells landed · {tells}</span>
            <span className="badge">Reads · {reads}</span>
            <span className="badge">Clashes · {clashes}</span>
            {isDraw ? <span className="badge">No change to the Crown</span> : null}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave('rematch');
          }}
          className="mt-6"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-[0.16em] text-gold uppercase">
                {isDraw ? 'Duelist A initials (optional)' : 'Winner initials (optional)'}
              </span>
              <input
                ref={winnerInputRef}
                className="field !text-2xl !font-bold"
                value={winnerName}
                onChange={(e) => setWinnerName(sanitizeName(e.target.value, 3))}
                placeholder={isDraw ? 'YOU' : defaultWinner}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                aria-label="Winner initials, up to three characters"
                data-testid="input-winner"
                disabled={saving}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-[0.16em] text-fog uppercase">
                {isDraw ? 'Duelist B initials (optional)' : 'Rival initials (optional)'}
              </span>
              <input
                className="field !text-2xl !font-bold"
                value={loserName}
                onChange={(e) => setLoserName(sanitizeName(e.target.value, 3))}
                placeholder={isDraw ? 'RIVAL' : defaultLoser}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                aria-label="Rival initials, up to three characters"
                data-testid="input-loser"
                disabled={saving}
              />
            </label>
          </div>
          <p className="mt-2 text-center text-xs text-fog">
            Initials only — stored on this device. Leave blank to use {isDraw ? 'no names' : `${defaultWinner} / ${defaultLoser}`}.
          </p>

          {error ? (
            <p className="mt-3 rounded-xl border border-rose/40 bg-rose/10 px-3 py-2 text-center text-sm text-rose" role="alert" data-testid="result-error">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button type="submit" className="btn btn-gold !min-h-14 flex-1 !rounded-2xl !text-base" disabled={saving} data-testid="save-rematch">
              <CheckIcon className="h-5 w-5" /> {saving ? 'SAVING…' : 'SAVE + REMATCH'} <span className="font-mono text-xs opacity-70">↵</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost !min-h-14 !rounded-2xl sm:!px-6"
              disabled={saving}
              onClick={() => void handleSave('menu')}
              data-testid="save-menu"
            >
              SAVE + MENU <span className="font-mono text-xs opacity-70">ESC</span>
            </button>
          </div>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-fog">
          <span className="inline-flex items-center gap-1.5">
            <CrownIcon className="h-4 w-4 text-gold" />
            {crown ? (
              <>
                Crown: <strong className="text-slate-200">{crown.name}</strong> · reign ×{crown.reign}
              </>
            ) : (
              <>Crown vacant — a win claims it</>
            )}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <TrophyIcon className="h-4 w-4 text-p1" /> Winner enters the daily Duelists board
          </span>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-fog/70">
        {settings.boothAutoReset ? 'Left idle, this result saves itself and returns to the attract screen after 15 seconds.' : 'Booth auto-reset is off in Ops.'}
      </p>
    </div>
  );
}
