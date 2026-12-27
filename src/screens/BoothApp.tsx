import { useCallback, useEffect, useMemo, useState } from 'react';
import { useBoothData } from '../hooks/useBoothData';
import { computeDuelists } from '../analytics/leaderboards';
import { AttractScreen } from './AttractScreen';
import { ModeScreen } from './ModeScreen';
import { DuelScreen } from './DuelScreen';
import { LadderScreen } from './LadderScreen';
import { RulesModal } from '../components/rules';
import { sfx } from '../audio/sfx';
import { isTypingTarget, openBoardWindow, screenUrl, toggleFullscreen } from '../lib/misc';

type View = 'attract' | 'mode' | 'duel' | 'ladder';

/**
 * The walk-up booth experience: Attract -> Mode select -> Duel or Ladder.
 * Staff shortcuts on Attract: B opens the board window, O opens Ops, M toggles sound.
 */
export function BoothApp() {
  const api = useBoothData();
  const [view, setView] = useState<View>('attract');
  const [rulesOpen, setRulesOpen] = useState(false);

  /* Keep the sound engine in sync with settings. */
  useEffect(() => {
    sfx.setEnabled(api.settings.sound);
  }, [api.settings.sound]);

  /* Browsers only allow audio after a user gesture; unlock on the first interaction and keep trying quietly. */
  useEffect(() => {
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  const toggleSound = useCallback(() => {
    const next = !api.settings.sound;
    sfx.unlock();
    void api.updateSettings({ sound: next }).then(() => {
      if (next) sfx.play('click');
    });
  }, [api]);

  /* F toggles fullscreen from anywhere except while typing initials. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code !== 'KeyF' || isTypingTarget(e.target)) return;
      e.preventDefault();
      void toggleFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* Attract / mode keyboard shortcuts. In-match keys belong to the game screens. */
  useEffect(() => {
    if (!api.ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (rulesOpen) return;
      if (view === 'attract') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          setView('mode');
        } else if (e.code === 'KeyB') {
          e.preventDefault();
          openBoardWindow();
        } else if (e.code === 'KeyO') {
          e.preventDefault();
          window.location.assign(screenUrl('ops'));
        } else if (e.code === 'KeyM') {
          e.preventDefault();
          toggleSound();
        }
        return;
      }
      if (view === 'mode') {
        if (e.code === 'Digit1' || e.code === 'Numpad1') {
          e.preventDefault();
          setView('duel');
        } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
          e.preventDefault();
          setView('ladder');
        } else if (e.code === 'Escape') {
          e.preventDefault();
          setView('attract');
        } else if (e.code === 'KeyB') {
          e.preventDefault();
          openBoardWindow();
        } else if (e.code === 'KeyO') {
          e.preventDefault();
          window.location.assign(screenUrl('ops'));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api.ready, rulesOpen, toggleSound, view]);

  const topDuelist = useMemo(() => computeDuelists(api.matches, { range: 'today', limit: 1 })[0] ?? null, [api.matches]);

  const goAttract = useCallback(() => setView('attract'), []);
  const goMode = useCallback(() => setView('mode'), []);

  if (!api.ready || !api.store) {
    return (
      <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="kicker">Cloud9 × JetBrains Hackathon 2026</p>
        <h1 className="wordmark !text-[clamp(3.4rem,12vw,7rem)]">TELL</h1>
        <p className="anim-pulse-soft font-mono text-xs font-bold tracking-[0.22em] text-fog uppercase">Setting up the booth…</p>
      </div>
    );
  }

  return (
    <>
      {view === 'attract' ? (
        <AttractScreen
          crown={api.crown}
          topDuelist={topDuelist}
          onStart={goMode}
          onOpenRules={() => setRulesOpen(true)}
          soundOn={api.settings.sound}
          onToggleSound={toggleSound}
        />
      ) : null}

      {view === 'mode' ? (
        <ModeScreen
          crown={api.crown}
          settings={api.settings}
          onDuel={() => setView('duel')}
          onLadder={() => setView('ladder')}
          onBack={goAttract}
          onOpenRules={() => setRulesOpen(true)}
          onOpenBoard={openBoardWindow}
          onOpenOps={() => window.location.assign(screenUrl('ops'))}
          controllerActive={!rulesOpen}
        />
      ) : null}

      {view === 'duel' ? (
        <DuelScreen
          store={api.store}
          bus={api.bus}
          settings={api.settings}
          crown={api.crown}
          refreshData={api.refresh}
          onMenu={goMode}
          onExit={goAttract}
        />
      ) : null}

      {view === 'ladder' ? (
        <LadderScreen
          store={api.store}
          bus={api.bus}
          settings={api.settings}
          refreshData={api.refresh}
          onMenu={goMode}
          onExit={goAttract}
        />
      ) : null}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}
