import type { Crown } from '../store/types';
import type { DuelistRow } from '../analytics/leaderboards';
import { CrownIcon, ExpandIcon, SoundOffIcon, SoundOnIcon, SparkleIcon, TrophyIcon } from '../components/icons';
import {
  PaperBrand,
  PaperButton,
  PaperCard,
  PaperFighterArt,
  PaperIconButton,
  PaperKey,
  PaperMedal,
  PaperMoveMedallion,
  PaperSkyPage,
  PaperVerbsRow,
} from '../components/paper-ui';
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
          </div>

          <div className="ps-attract__art ps-attract__art--p2">
            <PaperFighterArt side="p2" pose="idle" />
          </div>
        </div>
      </main>

      <footer className="ps-attract__bottom">
        <div className="ps-attract__cards">
          <PaperCard className="ps-stat" testId="attract-crown">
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
          </PaperCard>

          <PaperCard className="ps-stat ps-stat--staff">
            <PaperMedal tone="mint">
              <SparkleIcon className="h-6 w-6" />
            </PaperMedal>
            <div className="ps-stat__body">
              <p className="ps-kicker">Staff</p>
              <p className="ps-stat__line">
                <PaperKey>B</PaperKey> board · <PaperKey>O</PaperKey> ops
              </p>
            </div>
            <div className="ps-stat__actions">
              <PaperButton variant="paper" size="sm" onClick={onOpenBoard}>
                Board
              </PaperButton>
              <PaperButton variant="paper" size="sm" onClick={onOpenOps}>
                Ops
              </PaperButton>
            </div>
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
