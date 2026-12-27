import { useCallback, useEffect, useRef } from 'react';
import type { Crown, Settings } from '../store/types';
import type { Action } from '../game/types';
import { useGamepads } from '../hooks/useGamepads';
import { LADDER_STAGES } from '../game/ladder';
import { ArrowRightIcon, BackIcon, BotIcon, CrownIcon } from '../components/icons';
import {
  PadFace,
  PaperBadge,
  PaperBrand,
  PaperButton,
  PaperCard,
  PaperFighterArt,
  PaperIconButton,
  PaperKey,
  PaperSkyPage,
  PaperVerbsRow,
} from '../components/paper-ui';

export interface ModeScreenProps {
  crown: Crown | null;
  settings: Settings;
  onDuel: () => void;
  onLadder: () => void;
  onBack: () => void;
  onOpenRules: () => void;
  /** Staff links moved off the main attract screen. */
  onOpenBoard?: () => void;
  onOpenOps?: () => void;
  /** False while the rules modal is open so controller menu presses do not fire behind it. */
  controllerActive?: boolean;
}

const IDLE_MS = 25_000;

const DUEL_BEATS = [
  { name: 'Win a round', text: 'Your winning move becomes your tell.', points: '+1' },
  { name: 'Repeat it', text: 'Win with the same move again.', points: '+2' },
  { name: 'Get read', text: 'They beat your repeat and take the points.', points: '+2 THEM' },
];

export function ModeScreen({ crown, settings, onDuel, onLadder, onBack, onOpenRules, onOpenBoard, onOpenOps, controllerActive = true }: ModeScreenProps) {
  const timerRef = useRef<number | null>(null);

  const onPad = useCallback(
    (_seat: 0 | 1, action: Action) => {
      if (action === 'STRIKE') onDuel();
      else if (action === 'CHARGE') onLadder();
      else onBack();
    },
    [onDuel, onLadder, onBack],
  );
  useGamepads({ enabled: controllerActive, onAction: onPad });

  useEffect(() => {
    if (!settings.boothAutoReset) return;
    const arm = () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => onBack(), IDLE_MS);
    };
    arm();
    const activity = () => arm();
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
    };
  }, [onBack, settings.boothAutoReset]);

  return (
    <PaperSkyPage className="ps-mode">
      <header className="ps-mode__top">
        <div className="ps-mode__left">
          <PaperIconButton label="Back to attract screen" testId="mode-back" onClick={onBack}>
            <BackIcon className="h-5 w-5" />
          </PaperIconButton>
          <PaperBrand sub="PICK YOUR MATCH" />
        </div>
        <div className="ps-mode__right">
          <PaperBadge
            tone="paper"
            className="ps-crownbadge"
            title={crown ? 'Current King-of-the-Hill champion' : undefined}
          >
            <CrownIcon className="h-4 w-4" />{' '}
            {crown ? (
              <>
                {crown.name} · reign ×{crown.reign}
              </>
            ) : (
              'Crown vacant'
            )}
          </PaperBadge>
          <PaperButton variant="paper" size="sm" onClick={onOpenRules}>
            How to play
          </PaperButton>
        </div>
      </header>

      <main className="ps-mode__main">
        <div className="ps-mode__head">
          <p className="ps-kicker">Pick your match</p>
          <h1>Two ways to play</h1>
          <p className="ps-mode__lede">
            Pick in secret. Win the reveal. Repeat your winning move and it&rsquo;s worth{' '}
            <strong>double</strong> &mdash; unless they read you.
          </p>
        </div>

        <div className="ps-mode__grid">
          <button type="button" className="ps-modecard ps-modecard--duel" onClick={onDuel} data-testid="mode-duel">
            <div className="ps-modecard__head">
              <div>
                <p className="ps-kicker">2 players · one keyboard or two controllers</p>
                <h2>DUEL</h2>
              </div>
              <div className="ps-modecard__art ps-modecard__art--duel" aria-hidden="true">
                <PaperFighterArt side="p1" pose="idle" />
                <PaperFighterArt side="p2" pose="idle" />
              </div>
            </div>

            <p className="ps-modecard__text">
              Face a friend on one screen. First to 5 takes the round &mdash; and the Crown is on the line.
            </p>

            <div className="ps-modecard__controls">
              <div className="ps-ctl">
                <p className="ps-ctl__who">P1 · NIMBUS</p>
                <div className="ps-ctl__keys">
                  <span className="ps-ctl__row">
                    <PaperKey>A</PaperKey> STRIKE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>S</PaperKey> CHARGE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>D</PaperKey> GUARD
                  </span>
                </div>
              </div>
              <div className="ps-ctl">
                <p className="ps-ctl__who">P2 · EMBER</p>
                <div className="ps-ctl__keys">
                  <span className="ps-ctl__row">
                    <PaperKey>J</PaperKey> STRIKE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>K</PaperKey> CHARGE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>L</PaperKey> GUARD
                  </span>
                </div>
              </div>
            </div>

            <div className="ps-padrow">
              <PadFace className="ps-modecard__pad" />
              <p className="ps-padrow__text">
                <b>Controllers:</b> P1 on pad 1, P2 on pad 2. Pick in secret &mdash; the screen only shows LOCKED.
              </p>
            </div>

            <div className="ps-modecard__stages">
              {DUEL_BEATS.map((beat, i) => (
                <div key={beat.name} className="ps-stage-row">
                  <span className="ps-stage-row__icon">{i + 1}</span>
                  <span className="ps-stage-row__name">{beat.name}</span>
                  <span className="ps-stage-row__blurb">{beat.text}</span>
                  <span className="ps-stage-row__target">{beat.points}</span>
                </div>
              ))}
            </div>

            <span className="ps-modecard__cta">
              <span className="ps-modecard__num">1</span>
              START DUEL
              <ArrowRightIcon className="h-5 w-5" />
            </span>
          </button>

          <button type="button" className="ps-modecard ps-modecard--ladder" onClick={onLadder} data-testid="mode-ladder">
            <div className="ps-modecard__head">
              <div>
                <p className="ps-kicker">Solo · beat the three scouts</p>
                <h2>THE LADDER</h2>
              </div>
              <div className="ps-modecard__art ps-modecard__art--ladder" aria-hidden="true">
                <PaperFighterArt side="p1" pose="idle" />
                <PaperBadge>3 SCOUTS</PaperBadge>
              </div>
            </div>

            <p className="ps-modecard__text">
              Three bots. Each one reads you differently. The House studies your patterns, plays the counter, and
              reports the strongest tell the data supports.
            </p>

            <div className="ps-modecard__stages">
              {LADDER_STAGES.map((stage) => (
                <div key={stage.bot} className="ps-stage-row" data-stage={stage.bot}>
                  <span className="ps-stage-row__icon">
                    <BotIcon bot={stage.bot} className="h-4 w-4" />
                  </span>
                  <span className="ps-stage-row__name">{stage.name}</span>
                  <span className="ps-stage-row__blurb">{stage.blurb}</span>
                  <span className="ps-stage-row__target">TO {stage.target}</span>
                </div>
              ))}
            </div>

            <div className="ps-modecard__controls ps-modecard__controls--solo">
              <div className="ps-ctl">
                <p className="ps-ctl__who">YOU · NIMBUS</p>
                <div className="ps-ctl__keys">
                  <span className="ps-ctl__row">
                    <PaperKey>A</PaperKey>/<PaperKey>J</PaperKey>/<PaperKey>1</PaperKey> STRIKE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>S</PaperKey>/<PaperKey>K</PaperKey>/<PaperKey>2</PaperKey> CHARGE
                  </span>
                  <span className="ps-ctl__row">
                    <PaperKey>D</PaperKey>/<PaperKey>L</PaperKey>/<PaperKey>3</PaperKey> GUARD
                  </span>
                </div>
              </div>
            </div>

            <div className="ps-padrow">
              <PadFace className="ps-modecard__pad ps-modecard__pad--sm" />
              <p className="ps-padrow__text">Any controller on pad 1 also works.</p>
            </div>

            <span className="ps-modecard__cta">
              <span className="ps-modecard__num">2</span>
              CLIMB THE LADDER
              <ArrowRightIcon className="h-5 w-5" />
            </span>
          </button>
        </div>

        <PaperCard className="ps-mode__rulecard">
          <PaperVerbsRow />
          <p>
            Your winning move is armed as a <strong>TELL</strong>. Repeat it next round: whoever wins that round gets{' '}
            <strong>2 points</strong>.
          </p>
        </PaperCard>
      </main>

      <footer className="ps-mode__foot">
        <span>Tap a mode or press 1 / 2 · Esc returns to attract</span>
        <span className="ps-mode__padlegend">Controller: A Duel · B Ladder · X Back</span>
        <span>Touch screens: tap the tiles on your side</span>
        {onOpenBoard || onOpenOps ? (
          <span className="ps-mode__staff">
            Staff:
            {onOpenBoard ? (
              <PaperButton variant="paper" size="sm" onClick={onOpenBoard}>
                Board
              </PaperButton>
            ) : null}
            {onOpenOps ? (
              <PaperButton variant="paper" size="sm" onClick={onOpenOps}>
                Ops
              </PaperButton>
            ) : null}
          </span>
        ) : null}
      </footer>
    </PaperSkyPage>
  );
}
