import { useCallback, useEffect, useRef, useState } from 'react';
import { createMatch, duelConfig, selectAction, stepMatch } from '../game/engine';
import { keyToAction } from '../game/rules';
import type { Action, MatchState } from '../game/types';
import { FIGHTERS, getRevealPlan, revealAnnouncement, type FighterPose } from '../game/duel-presentation';
import { buildLiveMatch, LIVE_HEARTBEAT_MS, type LiveBus } from '../live/bus';
import type { BoothStore } from '../store/idb';
import { recordDuel } from '../store/booth';
import { initialsOr, sanitizeName, type Crown, type Settings } from '../store/types';
import { Fighter } from '../components/duel-fighters';
import { DuelIntro, MatchCelebration, SkyLayer, type PlaqueStatus } from '../components/duel-paper';
import { FightStage } from '../components/fight-stage';
import { CheckIcon, CrownIcon, TrophyIcon } from '../components/icons';
import { cn, formatSecs, isTypingTarget } from '../lib/misc';
import { sfx } from '../audio/sfx';
import { useGamepads } from '../hooks/useGamepads';
import { createPadButtonTracker, readNavigatorGamepads } from '../game/gamepad';
import {
  PAD_DPAD,
  RESULT_PAD_BUTTONS,
  clearInitialSlot,
  slotsFromValue,
  stepInitialSlot,
  valueFromSlots,
  type InitialsSlots,
} from '../game/initials';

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
    // No pick-specific sound, highlight or animation: the UI only shows the generic LOCKED state.
    setState((prev) => selectAction(prev, player, action));
  }, []);

  /* --------------------------- controllers (pads) ------------------------- */
  // Two-controller support: P1 is pad 1, P2 is pad 2. Presses only count during the choose phase.
  const gamepad = useGamepads({
    enabled: started && state.phase === 'choose',
    onAction: chooseAction,
  });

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
      <MatchEnd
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
    );
  }

  const phaseLabel = !started
    ? 'GET READY'
    : state.phase === 'locked'
      ? 'LOCKED'
      : state.phase === 'reveal'
        ? 'REVEAL'
        : state.sudden
          ? 'SUDDEN DEATH'
          : 'CHOOSE';

  const statusFor = (player: 0 | 1): PlaqueStatus => {
    if (!started) return 'waiting';
    if (state.phase === 'choose') return state.choices[player] !== null ? 'locked' : 'choose';
    if (state.phase === 'locked') return 'locked';
    if (state.phase === 'reveal') return 'reveal';
    return 'waiting';
  };

  const plan = getRevealPlan(state);
  let announcement = '';
  if (started && state.phase === 'choose' && state.choices[0] !== null && state.choices[1] !== null) {
    announcement = 'Both players locked in.';
  } else if (state.phase === 'locked') {
    announcement = 'Both players locked in. Revealing.';
  } else if (state.phase === 'reveal' && plan.active) {
    announcement = revealAnnouncement(plan, state, [FIGHTERS[0].name, FIGHTERS[1].name]);
  }

  return (
    <FightStage
      state={state}
      sides={[
        { seat: FIGHTERS[0].player, name: FIGHTERS[0].name },
        { seat: FIGHTERS[1].player, name: FIGHTERS[1].name },
      ]}
      statuses={[statusFor(0), statusFor(1)]}
      onPick={chooseAction}
      active={started}
      variant="duel"
      brandSub="DUEL"
      exitLabel="Leave duel and return to mode select"
      exitTestId="duel-exit"
      onMenu={onMenu}
      phaseLabel={phaseLabel}
      overlay={!started ? <DuelIntro target={state.config.target} /> : null}
      announcement={announcement}
      announcerTestId="duel-announcer"
      screenTestId="paper-duel"
      gamepad={gamepad}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*                               Result screen                                */
/* -------------------------------------------------------------------------- */

/** How long the winner's full-screen celebration holds before the initials panel appears. */
export const CELEBRATION_MS = 1500;

/**
 * After the final hit: show the winner celebrating large for ~1.5 s (any key or tap skips it), then
 * hand over to the initials panel. Draws go straight to the result panel.
 */
export function MatchEnd(props: DuelResultProps) {
  const decisive = props.state.winner === 1 || props.state.winner === 2;
  const [celebrating, setCelebrating] = useState(decisive);

  useEffect(() => {
    if (!decisive || !celebrating) return undefined;
    const timer = window.setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    const skip = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).repeat) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      setCelebrating(false);
    };
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skip, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skip, true);
    };
  }, [decisive, celebrating]);

  // Any controller face button (A/B/X) also skips the celebration, just like any key or tap.
  useGamepads({ enabled: celebrating, onAction: () => setCelebrating(false) });

  if (celebrating) return <MatchCelebration state={props.state} />;
  return <DuelResult {...props} />;
}

export interface DuelResultProps {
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

  // Controller initials picker: 6 slots (winner 0-2, rival 3-5) with blank / A-Z / 0-9.
  const [winSlots, setWinSlots] = useState<InitialsSlots>(['', '', '']);
  const [loseSlots, setLoseSlots] = useState<InitialsSlots>(['', '', '']);
  const [pickerSlot, setPickerSlot] = useState(0);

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

  /* Controller support on the initials panel: D-pad edits initials; A saves + rematch; B saves + menu. */
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return undefined;
    const tracker = createPadButtonTracker(RESULT_PAD_BUTTONS);
    let raf = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const events = tracker.poll(readNavigatorGamepads());
      if (events.length === 0 || saving) return;
      for (const { button } of events) {
        if (button === 0) {
          void handleSave('rematch');
          return;
        }
        if (button === 1) {
          void handleSave('menu');
          return;
        }
        if (button === PAD_DPAD.left) {
          setPickerSlot((cur) => (cur + 5) % 6);
        } else if (button === PAD_DPAD.right) {
          setPickerSlot((cur) => (cur + 1) % 6);
        } else if (button === PAD_DPAD.up || button === PAD_DPAD.down) {
          const delta = button === PAD_DPAD.up ? 1 : -1;
          if (pickerSlot < 3) {
            const next = stepInitialSlot(winSlots, pickerSlot, delta);
            setWinSlots(next);
            setWinnerName(valueFromSlots(next));
          } else {
            const next = stepInitialSlot(loseSlots, pickerSlot - 3, delta);
            setLoseSlots(next);
            setLoserName(valueFromSlots(next));
          }
        } else if (button === 2) {
          if (pickerSlot < 3) {
            const next = clearInitialSlot(winSlots, pickerSlot);
            setWinSlots(next);
            setWinnerName(valueFromSlots(next));
          } else {
            const next = clearInitialSlot(loseSlots, pickerSlot - 3);
            setLoseSlots(next);
            setLoserName(valueFromSlots(next));
          }
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [handleSave, loseSlots, pickerSlot, saving, winSlots]);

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
  const winnerFighter = isDraw ? null : FIGHTERS[(winnerSide - 1) as 0 | 1];
  const p1Pose: FighterPose = isDraw ? 'hit' : winnerSide === 1 ? 'win' : 'lost';
  const p2Pose: FighterPose = isDraw ? 'hit' : winnerSide === 2 ? 'win' : 'lost';
  const p1Label = isDraw ? 'Nimbus, dizzy after a drawn duel' : winnerSide === 1 ? 'Nimbus wins the match' : 'Nimbus lost the match';
  const p2Label = isDraw ? 'Ember, dizzy after a drawn duel' : winnerSide === 2 ? 'Ember wins the match' : 'Ember lost the match';
  const tone = isDraw ? 'is-draw' : winnerSide === 1 ? 'is-p1' : 'is-p2';

  return (
    <div
      className="pd-screen pd-result"
      data-outcome={isDraw ? 'DRAW' : winnerSide === 1 ? 'P1' : 'P2'}
      onPointerDown={armIdle}
      onKeyDown={armIdle}
      data-testid="duel-result"
    >
      <div className="pd-world">
        <SkyLayer />
        <div className="pd-result__fighters">
          <div className="pd-result__fighter pd-result__fighter--left">
            <Fighter side="p1" pose={p1Pose} label={p1Label} />
          </div>
          <div className="pd-result__fighter pd-result__fighter--right">
            <Fighter side="p2" pose={p2Pose} label={p2Label} />
          </div>
        </div>

        <main className="pd-result__main">
          <p className="pd-result__kicker">
            Duel complete · {state.history.length} {state.history.length === 1 ? 'round' : 'rounds'} · {formatSecs(state.elapsedMs)}
          </p>
          <section className={cn('pd-result__panel anim-fade-up', tone)}>
            <h1 className={cn('pd-result__title', tone)} data-testid="result-title">
              {title}
            </h1>
            <p className={cn('pd-result__sub', tone)}>
              {isDraw
                ? 'EVEN DUEL · NO CHANGE TO THE CROWN'
                : `${winnerFighter?.name ?? 'WINNER'} · ${winnerFighter?.player ?? ''}`}
            </p>

            <div className="pd-result__scores" aria-label={`Final score: Player 1 ${state.scores[0]}, Player 2 ${state.scores[1]}`}>
              <div className="pd-result__score pd-result__score--p1">
                <span>PLAYER 1 · NIMBUS</span>
                <b data-testid="result-score-p1">{state.scores[0]}</b>
              </div>
              <span className="pd-result__dash" aria-hidden="true">
                —
              </span>
              <div className="pd-result__score pd-result__score--p2">
                <span>PLAYER 2 · EMBER</span>
                <b data-testid="result-score-p2">{state.scores[1]}</b>
              </div>
            </div>

            <div className="pd-result__badges">
              <span className="pd-result__badge pd-result__badge--tell">Tells landed · {tells}</span>
              <span className="pd-result__badge">Reads · {reads}</span>
              <span className="pd-result__badge">Clashes · {clashes}</span>
              {isDraw ? <span className="pd-result__badge">No change to the Crown</span> : null}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSave('rematch');
              }}
              className="pd-result__form"
            >
              <div className="pd-result__fields">
                <label className="pd-field">
                  <span className="pd-field__label">
                    {isDraw ? 'Duelist A initials (optional)' : 'Winner initials (optional)'}
                  </span>
                  <input
                    ref={winnerInputRef}
                    className="pd-input"
                    value={winnerName}
                    onChange={(e) => {
                      const next = sanitizeName(e.target.value, 3);
                      setWinnerName(next);
                      setWinSlots(slotsFromValue(next));
                    }}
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
                <label className="pd-field">
                  <span className="pd-field__label">
                    {isDraw ? 'Duelist B initials (optional)' : 'Rival initials (optional)'}
                  </span>
                  <input
                    className="pd-input"
                    value={loserName}
                    onChange={(e) => {
                      const next = sanitizeName(e.target.value, 3);
                      setLoserName(next);
                      setLoseSlots(slotsFromValue(next));
                    }}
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
              <div className="pd-initials" data-testid="initials-picker">
                <div className="pd-initials__group">
                  <span className="pd-initials__label">{isDraw ? 'DUELIST A' : 'WINNER'}</span>
                  {winSlots.map((char, i) => (
                    <span
                      key={i}
                      className={cn('pd-initials__slot', pickerSlot === i && 'is-active')}
                      data-testid={`picker-win-${i}`}
                    >
                      {char || '·'}
                    </span>
                  ))}
                </div>
                <div className="pd-initials__group">
                  <span className="pd-initials__label">{isDraw ? 'DUELIST B' : 'RIVAL'}</span>
                  {loseSlots.map((char, i) => (
                    <span
                      key={i}
                      className={cn('pd-initials__slot', pickerSlot === 3 + i && 'is-active')}
                      data-testid={`picker-lose-${i}`}
                    >
                      {char || '·'}
                    </span>
                  ))}
                </div>
                <p className="pd-initials__hint">
                  PAD: D-pad ← → slot · ↑ ↓ letter · X clear · A save + rematch · B save + menu
                </p>
              </div>
              <p className="pd-result__hint">
                Initials only — stored on this device. Leave blank to use {isDraw ? 'no names' : `${defaultWinner} / ${defaultLoser}`}.
              </p>

              {error ? (
                <p className="pd-result__error" role="alert" data-testid="result-error">
                  {error}
                </p>
              ) : null}

              <div className="pd-result__actions">
                <button type="submit" className="pd-btn pd-btn--primary" disabled={saving} data-testid="save-rematch">
                  <CheckIcon className="h-5 w-5" /> {saving ? 'SAVING…' : 'SAVE + REMATCH'}{' '}
                  <span className="pd-btn__key">↵</span>
                </button>
                <button
                  type="button"
                  className="pd-btn pd-btn--ghost"
                  disabled={saving}
                  onClick={() => void handleSave('menu')}
                  data-testid="save-menu"
                >
                  SAVE + MENU <span className="pd-btn__key">ESC</span>
                </button>
              </div>
            </form>

            <div className="pd-result__meta">
              <span>
                <CrownIcon className="h-4 w-4" />
                {crown ? (
                  <>
                    Crown: <strong>{crown.name}</strong> · reign ×{crown.reign}
                  </>
                ) : (
                  <>Crown vacant — a win claims it</>
                )}
              </span>
              <span>
                <TrophyIcon className="h-4 w-4" /> Winner enters the daily Duelists board
              </span>
            </div>
          </section>
          <p className="pd-result__note">
            {settings.boothAutoReset
              ? 'Left idle, this result saves itself and returns to the attract screen after 15 seconds.'
              : 'Booth auto-reset is off in Ops.'}
          </p>
        </main>
      </div>
    </div>
  );
}
