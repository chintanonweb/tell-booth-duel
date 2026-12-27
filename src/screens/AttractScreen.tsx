import { useCallback, useEffect, useRef, useState } from 'react';
import type { Crown } from '../store/types';
import type { DuelistRow } from '../analytics/leaderboards';
import type { MatchState } from '../game/types';
import { createMatch, duelConfig } from '../game/engine';
import { ATTRACT_DEMO_IDLE_MS, createDemoRuntime, DEMO_BOTS, type DemoRuntime } from '../game/demo';
import { CrownIcon, ExpandIcon, SoundOffIcon, SoundOnIcon, SparkleIcon, TrophyIcon } from '../components/icons';
import { FightStage } from '../components/fight-stage';
import type { PlaqueStatus } from '../components/duel-paper';
import {
  PaperBrand,
  PaperButton,
  PaperCard,
  PaperFighterArt,
  PaperIconButton,
  PaperMedal,
  PaperMoveMedallion,
  PaperSkyPage,
  PaperVerbsRow,
} from '../components/paper-ui';
import { useGamepads } from '../hooks/useGamepads';
import { canFullscreen, toggleFullscreen } from '../lib/misc';

export interface AttractScreenProps {
  crown: Crown | null;
  topDuelist: DuelistRow | null;
  onStart: () => void;
  onOpenRules: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}

export function AttractScreen({
  crown,
  topDuelist,
  onStart,
  onOpenRules,
  soundOn,
  onToggleSound,
}: AttractScreenProps) {
  const [demoActive, setDemoActive] = useState(false);
  const demoActiveRef = useRef(false);
  demoActiveRef.current = demoActive;
  const runtimeRef = useRef<DemoRuntime | null>(null);
  const [demoState, setDemoState] = useState<MatchState>(() => createMatch(duelConfig(45)));

  const startDemo = useCallback(() => {
    const runtime = createDemoRuntime({ seed: 7 });
    runtimeRef.current = runtime;
    setDemoState(runtime.state);
    setDemoActive(true);
  }, []);

  const wakeDemo = useCallback(() => {
    setDemoActive(false);
  }, []);

  /* After ~8 s idle, the booth plays itself. Waking restarts the idle countdown. */
  useEffect(() => {
    if (demoActive) return undefined;
    const id = window.setTimeout(startDemo, ATTRACT_DEMO_IDLE_MS);
    return () => window.clearTimeout(id);
  }, [demoActive, startDemo]);

  /* Demo match clock (in memory only — nothing is ever saved). */
  useEffect(() => {
    if (!demoActive) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      const runtime = runtimeRef.current;
      if (runtime) setDemoState(runtime.tick(dt));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [demoActive]);

  /* Any key, tap or touch wakes the attract screen at once and is consumed (it does not open mode select). */
  useEffect(() => {
    if (!demoActive) return undefined;
    const wake = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      setDemoActive(false);
    };
    window.addEventListener('keydown', wake, true);
    window.addEventListener('pointerdown', wake, true);
    window.addEventListener('touchstart', wake, true);
    return () => {
      window.removeEventListener('keydown', wake, true);
      window.removeEventListener('pointerdown', wake, true);
      window.removeEventListener('touchstart', wake, true);
    };
  }, [demoActive]);

  /* Controller: while the demo plays any face button wakes it; otherwise any face button starts. */
  const onPad = useCallback(() => {
    if (demoActiveRef.current) setDemoActive(false);
    else onStart();
  }, [onStart]);
  useGamepads({ enabled: true, onAction: onPad });

  if (demoActive) {
    const demoStatuses: [PlaqueStatus, PlaqueStatus] =
      demoState.phase === 'choose'
        ? ['thinking', 'thinking']
        : demoState.phase === 'locked'
          ? ['locked', 'locked']
          : demoState.phase === 'reveal'
            ? ['reveal', 'reveal']
            : ['waiting', 'waiting'];
    const demoPhaseLabel =
      demoState.phase === 'locked'
        ? 'LOCKED'
        : demoState.phase === 'reveal'
          ? 'REVEAL'
          : demoState.phase === 'ended'
            ? 'MATCH OVER'
            : demoState.sudden
              ? 'SUDDEN DEATH'
              : 'CHOOSE';
    return (
      <div className="ps-attract--demo" data-testid="attract-demo">
        <FightStage
          state={demoState}
          sides={[
            { seat: DEMO_BOTS[0], name: 'NIMBUS' },
            { seat: DEMO_BOTS[1], name: 'EMBER', bot: DEMO_BOTS[1] },
          ]}
          statuses={demoStatuses}
          onPick={wakeDemo}
          active={demoState.phase !== 'ended'}
          variant="duel"
          brandSub="DEMO"
          exitLabel="Take over from the demo"
          exitTestId="attract-demo-exit"
          onMenu={wakeDemo}
          phaseLabel={demoPhaseLabel}
          announcement=""
          announcerTestId="attract-demo-announcer"
          screenTestId="attract-demo-stage"
        />
        <div className="ps-attract__demooverlay">
          <p className="ps-attract__demokicker">LIVE DEMO · ANALYST vs THE HOUSE</p>
          <h1 className="ps-attract__demowordmark">TELL</h1>
          <p className="ps-attract__demotag">
            Every rival has a <em>tell</em>.
          </p>
          <p className="ps-attract__demobutton" data-testid="attract-demo-hint">
            PRESS ANY BUTTON
          </p>
          <p className="ps-attract__demosub">Space · tap · any controller button takes over</p>
        </div>
      </div>
    );
  }

  return (
    <PaperSkyPage className="ps-attract">
      <header className="ps-attract__top">
        <div className="ps-attract__brandrow">
          <PaperBrand sub="BOOTH DUEL" />
          <div className="ps-attract__event">
            <b>Cloud9 × JetBrains Hackathon 2026</b>
            <small>Category 3 · Event Mini Game</small>
          </div>
        </div>
        <div className="ps-attract__tools">
          <PaperIconButton
            label={soundOn ? 'Mute sound' : 'Turn sound on'}
            testId="toggle-sound"
            onClick={onToggleSound}
          >
            {soundOn ? <SoundOnIcon className="h-5 w-5" /> : <SoundOffIcon className="h-5 w-5" />}
          </PaperIconButton>
          {canFullscreen() ? (
            <PaperIconButton label="Toggle fullscreen" onClick={() => void toggleFullscreen()}>
              <ExpandIcon className="h-5 w-5" />
            </PaperIconButton>
          ) : null}
        </div>
      </header>

      <main className="ps-attract__hero">
        <div className="ps-attract__cast">
          <div className="ps-attract__art ps-attract__art--p1">
            <PaperFighterArt side="p1" pose="idle" />
          </div>

          <div className="ps-attract__center">
            <p className="ps-kicker">A booth duel of reads</p>
            <h1 className="ps-attract__wordmark" data-testid="wordmark">
              TELL
            </h1>
            <p className="ps-attract__tagline" data-testid="tagline">
              Every rival has a <em>tell</em>.
            </p>

            <div className="ps-attract__moves">
              {(['STRIKE', 'CHARGE', 'GUARD'] as const).map((action) => (
                <PaperMoveMedallion key={action} action={action} />
              ))}
            </div>

            <PaperVerbsRow />

            <PaperButton
              variant="ink"
              size="lg"
              className="ps-attract__start"
              onClick={onStart}
              data-testid="start-button"
            >
              PRESS SPACE OR TAP TO PLAY
            </PaperButton>

            <p className="ps-attract__sub">
              45 seconds · first to 5 · repeat a winning move and it&rsquo;s worth <strong>double</strong>
            </p>
            <p className="ps-attract__padhint">or press any button on a controller</p>
          </div>

          <div className="ps-attract__art ps-attract__art--p2">
            <PaperFighterArt side="p2" pose="idle" />
          </div>
        </div>
      </main>

      <footer className="ps-attract__bottom">
        <div className="ps-attract__cards">
          <PaperCard className="ps-stat ps-stat--crown" testId="attract-crown">
            <PaperMedal tone="sky">
              <CrownIcon className="h-6 w-6" />
            </PaperMedal>
            <div className="ps-stat__body">
              <p className="ps-kicker">The Crown</p>
              {crown ? (
                <p className="ps-stat__name">
                  {crown.name} <span className="ps-stat__meta">REIGN ×{crown.reign}</span>
                </p>
              ) : (
                <p className="ps-stat__name">Vacant — win it at the booth</p>
              )}
            </div>
            {crown ? (
              <div className="ps-stat__champ" data-champion={crown.side === 2 ? 'ember' : 'nimbus'}>
                <PaperFighterArt side={crown.side === 2 ? 'p2' : 'p1'} pose="idle" />
              </div>
            ) : null}
          </PaperCard>

          <PaperCard className="ps-stat">
            <PaperMedal tone="coral">
              <TrophyIcon className="h-6 w-6" />
            </PaperMedal>
            <div className="ps-stat__body">
              <p className="ps-kicker">Today&rsquo;s top duelist</p>
              {topDuelist ? (
                <p className="ps-stat__name">
                  {topDuelist.name}{' '}
                  <span className="ps-stat__meta">
                    {topDuelist.wins}W · {topDuelist.matches}M
                  </span>
                </p>
              ) : (
                <p className="ps-stat__name">Nobody yet — be first</p>
              )}
            </div>
            <SparkleIcon className="ps-stat__spark" aria-hidden="true" />
          </PaperCard>
        </div>

        <div className="ps-attract__foot">
          <span>No Wi-Fi needed · original art &amp; sound · nothing leaves this device</span>
          <button type="button" className="ps-link" onClick={onOpenRules}>
            Full rules
          </button>
        </div>
      </footer>
    </PaperSkyPage>
  );
}
