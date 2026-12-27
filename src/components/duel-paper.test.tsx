import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DuelBand, DuelPad, MatchCelebration, Plaque, RevealBanner, ScoreFly, SkyLayer } from './duel-paper';
import { Fighter } from './duel-fighters';
import {
  CONTACT_LEAD_MS,
  REVEAL_TIMINGS,
  SCORE_POP_DELAY_MS,
  faceForPose,
  getArmedTokens,
  getDuelPoses,
  getRevealPlan,
  type ArmedTokenView,
  type FighterPose,
  type FighterStance,
  type RevealPlan,
} from '../game/duel-presentation';
import { createMatch, duelConfig, forceRound, selectAction, stepMatch } from '../game/engine';
import { MOVE_VERBS } from '../game/rules';
import { CELEBRATION_MS, MatchEnd, type DuelResultProps } from '../screens/DuelScreen';
import { DEFAULT_SETTINGS } from '../store/types';
import type { Action, MatchState } from '../game/types';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const config = duelConfig(45);
const T = REVEAL_TIMINGS;

function fresh(): MatchState {
  return createMatch(config);
}

/** Drive a fresh (or next-round) match through choose -> locked -> reveal using the real engine. */
function revealOf(p1: Action, p2: Action, from: MatchState = fresh()): MatchState {
  let s = selectAction(from, 0, p1);
  s = selectAction(s, 1, p2);
  s = stepMatch(s, s.config.lockBeatMs);
  return s;
}

/** Clone a real reveal state and place it at a precise reveal elapsed time. */
function atElapsed(state: MatchState, elapsed: number): MatchState {
  const clone = structuredClone(state);
  clone.revealLeftMs = clone.config.revealMs - elapsed;
  return clone;
}

function requireTellMs(outcome: 'READ' | 'TELL' | 'WIN'): number {
  const tellMs = REVEAL_TIMINGS[outcome].tellMs;
  if (tellMs === null) throw new Error(`${outcome} has no tellMs`);
  return tellMs;
}

function tellReveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('STRIKE', 'CHARGE', r1);
}

/** P1 armed STRIKE then repeated into P2 GUARD -> READ for EMBER (P2). */
function readP1Reveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('STRIKE', 'GUARD', r1);
}

/** P2 armed GUARD then repeated into P1 CHARGE -> READ for NIMBUS (P1). */
function readP2Reveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'GUARD');
  return revealOf('CHARGE', 'GUARD', r1);
}

function clashReveal(): MatchState {
  return revealOf('GUARD', 'GUARD');
}

const normalize = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();
const compact = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, '');
const childTexts = (element: Element): string[] => Array.from(element.children).map((child) => normalize(child.textContent));

const ALL_PAD_IDS = [
  'pick-p1-STRIKE',
  'pick-p1-CHARGE',
  'pick-p1-GUARD',
  'pick-p2-STRIKE',
  'pick-p2-CHARGE',
  'pick-p2-GUARD',
] as const;

function expectStance(element: Element, stance: FighterStance | null) {
  if (stance === null) expect(element).not.toHaveAttribute('data-stance');
  else expect(element).toHaveAttribute('data-stance', stance);
}

/** Render the two fighters exactly the way DuelScreen does: pose, stance, knocked prop and token per seat. */
function PlanStage({ plan }: { plan: RevealPlan }) {
  return (
    <div>
      <Fighter
        side="p1"
        pose={plan.pose[0]}
        stance={plan.stances[0]}
        knockedAction={plan.knocked[0]}
        tokens={plan.tokens.filter((token) => token.player === 0)}
        testId="stage-p1"
      />
      <Fighter
        side="p2"
        pose={plan.pose[1]}
        stance={plan.stances[1]}
        knockedAction={plan.knocked[1]}
        tokens={plan.tokens.filter((token) => token.player === 1)}
        testId="stage-p2"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Reveal banner                                */
/* -------------------------------------------------------------------------- */

describe('RevealBanner', () => {
  it('renders a READ banner as exactly two direct children: READ! and the verb line', () => {
    const plan = getRevealPlan(atElapsed(readP1Reveal(), requireTellMs('READ')));
    const { container } = render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'read');
    expect(banner).toHaveAttribute('role', 'group');
    expect(banner).toHaveAttribute('aria-label', 'READ! GUARD blocks STRIKE');
    expect(banner.childElementCount).toBe(2);
    expect(banner.children).toHaveLength(2);

    const headline = screen.getByTestId('banner-headline');
    expect(normalize(headline.textContent)).toBe('READ!');
    expect(headline).toBe(banner.children[0]);

    const verb = screen.getByTestId('banner-verb');
    expect(verb).toBe(banner.children[1]);
    expect(normalize(verb.textContent)).toBe('GUARD blocks STRIKE');
    expect(verb.textContent).toContain('GUARD');
    expect(verb.textContent).toContain('STRIKE');
    expect(verb.textContent).toContain('blocks');
    expect(verb.textContent).toContain(MOVE_VERBS.GUARD);
    expect(Array.from(verb.querySelectorAll('.pd-movechip')).map((chip) => normalize(chip.textContent))).toEqual([
      'GUARD',
      'STRIKE',
    ]);

    // The +2 flies separately: no points badge and no +2 text anywhere in the banner.
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
    expect(banner.textContent).not.toContain('+2');
    expect(container.textContent).not.toContain('+2');

    // No other visible text anywhere in the banner.
    expect(childTexts(banner)).toEqual(['READ!', 'GUARD blocks STRIKE']);
    expect(childTexts(banner).join(' ')).toBe('READ! GUARD blocks STRIKE');
    expect(normalize(banner.textContent)).toBe('READ!GUARD blocks STRIKE');
    expect(compact(banner.textContent)).toBe('READ!GUARDblocksSTRIKE');
    expect(compact(container.textContent)).toBe('READ!GUARDblocksSTRIKE');
  });

  it('renders a TELL banner with exactly two direct children: TELL! and the verb line, with no +2', () => {
    const plan = getRevealPlan(atElapsed(tellReveal(), requireTellMs('TELL')));
    const { container } = render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'tell');
    expect(banner).toHaveAttribute('aria-label', 'TELL! STRIKE interrupts CHARGE');
    expect(banner.childElementCount).toBe(2);
    expect(banner.children).toHaveLength(2);
    expect(childTexts(banner)).toEqual(['TELL!', 'STRIKE interrupts CHARGE']);
    expect(childTexts(banner).join(' ')).toBe('TELL! STRIKE interrupts CHARGE');
    expect(normalize(banner.textContent)).toBe('TELL!STRIKE interrupts CHARGE');
    expect(compact(banner.textContent)).toBe('TELL!STRIKEinterruptsCHARGE');
    expect(normalize(screen.getByTestId('banner-headline').textContent)).toBe('TELL!');
    expect(normalize(screen.getByTestId('banner-verb').textContent)).toBe('STRIKE interrupts CHARGE');
    expect(screen.getByTestId('banner-verb').textContent).toContain('interrupts');
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
    expect(banner.textContent).not.toContain('+2');
    expect(container.textContent).not.toContain('+2');
  });

  it('renders a WIN ribbon with three children: winner name +1, dot and verb, and no points badge', () => {
    const plan = getRevealPlan(atElapsed(revealOf('STRIKE', 'CHARGE'), requireTellMs('WIN')));
    const { container } = render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'win');
    expect(banner).toHaveAttribute('aria-label', 'NIMBUS +1 STRIKE interrupts CHARGE');
    expect(banner.childElementCount).toBe(3);
    expect(banner.children).toHaveLength(3);
    expect(childTexts(banner)).toEqual(['NIMBUS +1', '·', 'STRIKE interrupts CHARGE']);
    expect(childTexts(banner).join(' ')).toBe('NIMBUS +1 · STRIKE interrupts CHARGE');
    expect(normalize(screen.getByTestId('banner-headline').textContent)).toBe('NIMBUS +1');
    expect(normalize(screen.getByTestId('banner-verb').textContent)).toBe('STRIKE interrupts CHARGE');
    expect(banner.textContent).toContain('STRIKE interrupts CHARGE');
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('+2');
  });

  it('renders a CLASH banner with two children: CLASH! and Same move · no points', () => {
    const plan = getRevealPlan(atElapsed(clashReveal(), T.CLASH.releaseEndMs));
    const { container } = render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'clash');
    expect(banner).toHaveAttribute('aria-label', 'CLASH! Same move, no points');
    expect(banner.childElementCount).toBe(2);
    expect(banner.children).toHaveLength(2);
    expect(childTexts(banner)).toEqual(['CLASH!', 'Same move · no points']);
    expect(childTexts(banner).join(' ')).toBe('CLASH! Same move · no points');
    expect(normalize(banner.textContent)).toBe('CLASH!Same move · no points');
    expect(compact(banner.textContent)).toBe('CLASH!Samemove·nopoints');
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('+1');
    expect(container.textContent).not.toContain('+2');
  });

  it('renders nothing for an inactive plan or a plan without a banner', () => {
    const choose = fresh();
    const first = render(<RevealBanner plan={getRevealPlan(choose)} />);
    expect(first.container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('reveal-banner')).not.toBeInTheDocument();
    first.unmount();

    const active = getRevealPlan(atElapsed(revealOf('STRIKE', 'CHARGE'), T.WIN.impactMs));
    expect(active.active).toBe(true);
    const noBanner: RevealPlan = { ...active, banner: null };
    const second = render(<RevealBanner plan={noBanner} />);
    expect(second.container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('reveal-banner')).not.toBeInTheDocument();
    second.unmount();
  });
});

/* -------------------------------------------------------------------------- */
/*                                   Plaque                                   */
/* -------------------------------------------------------------------------- */

describe('Plaque', () => {
  it('shows player 1 score pips, armed tell and choosing status', () => {
    const { rerender } = render(<Plaque player={0} score={3} target={5} armed="GUARD" status="choose" />);

    expect(screen.getByTestId('panel-p1')).toBeInTheDocument();
    const pips = screen.getByTestId('pips-p1');
    expect(pips).toHaveAttribute('aria-label', '3 of 5 points');
    expect(pips.querySelectorAll('i')).toHaveLength(5);
    expect(pips.querySelectorAll('i.is-on')).toHaveLength(3);

    const badge = screen.getByTestId('tell-badge');
    expect(badge).toHaveTextContent('GUARD');
    expect(badge).toHaveTextContent('×2');
    expect(badge).toHaveAttribute('aria-label', 'Tell armed: repeat GUARD for double points');
    expect(screen.queryByText('NO TELL ARMED')).toBeNull();

    expect(normalize(screen.getByTestId('status-choose').textContent)).toBe('CHOOSING');
    expect(screen.queryByTestId('status-locked')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-reveal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-waiting')).not.toBeInTheDocument();

    rerender(<Plaque player={0} score={3} target={5} armed="GUARD" status="locked" />);
    expect(normalize(screen.getByTestId('status-locked').textContent)).toBe('LOCKED');
    expect(screen.queryByTestId('status-choose')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-reveal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-waiting')).not.toBeInTheDocument();

    rerender(<Plaque player={0} score={3} target={5} armed="GUARD" status="reveal" />);
    expect(normalize(screen.getByTestId('status-reveal').textContent)).toBe('REVEAL');
    expect(screen.queryByTestId('status-locked')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-choose')).not.toBeInTheDocument();

    rerender(<Plaque player={0} score={3} target={5} armed="GUARD" status="waiting" />);
    expect(normalize(screen.getByTestId('status-waiting').textContent)).toBe('READY');
    expect(screen.queryByTestId('status-reveal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('status-locked')).not.toBeInTheDocument();
  });

  it('shows player 2 plaque with its own pips and NO TELL ARMED when none is armed', () => {
    render(<Plaque player={1} score={4} target={5} armed={null} status="waiting" />);

    expect(screen.getByTestId('panel-p2')).toBeInTheDocument();
    expect(screen.getByTestId('pips-p2')).toHaveAttribute('aria-label', '4 of 5 points');
    expect(screen.getByText('NO TELL ARMED')).toBeInTheDocument();
    expect(screen.queryByTestId('tell-badge')).not.toBeInTheDocument();
    expect(normalize(screen.getByTestId('status-waiting').textContent)).toBe('READY');
    expect(screen.getByText('EMBER')).toBeInTheDocument();
    expect(screen.getByText('PLAYER 2')).toBeInTheDocument();
  });

  it('shows an armed tell on player 2', () => {
    render(<Plaque player={1} score={1} target={5} armed="STRIKE" status="choose" />);

    const badge = screen.getByTestId('tell-badge');
    expect(badge).toHaveTextContent('STRIKE');
    expect(badge).toHaveAttribute('aria-label', 'Tell armed: repeat STRIKE for double points');
    expect(screen.queryByText('NO TELL ARMED')).toBeNull();
    expect(normalize(screen.getByTestId('status-choose').textContent)).toBe('CHOOSING');
  });

  it('sets data-pulse="true" only when pulse is true', () => {
    const { rerender } = render(<Plaque player={0} score={2} target={5} armed={null} status="reveal" />);
    expect(screen.getByTestId('panel-p1')).not.toHaveAttribute('data-pulse');

    rerender(<Plaque player={0} score={2} target={5} armed={null} status="reveal" pulse={false} />);
    expect(screen.getByTestId('panel-p1')).not.toHaveAttribute('data-pulse');

    rerender(<Plaque player={0} score={2} target={5} armed={null} status="reveal" pulse />);
    expect(screen.getByTestId('panel-p1')).toHaveAttribute('data-pulse', 'true');

    rerender(<Plaque player={1} score={3} target={5} armed="GUARD" status="reveal" pulse />);
    expect(screen.getByTestId('panel-p2')).toHaveAttribute('data-pulse', 'true');
    expect(screen.queryByTestId('panel-p1')).not.toBeInTheDocument();
  });
});

/* -------------------------------------------------------------------------- */
/*                                  Duel pads                                 */
/* -------------------------------------------------------------------------- */

describe('DuelPad', () => {
  function PadPair({ onPick, disabled = false }: { onPick: (player: 0 | 1, action: Action) => void; disabled?: boolean }) {
    return (
      <>
        <DuelPad player={0} onPick={(action) => onPick(0, action)} disabled={disabled} />
        <DuelPad player={1} onPick={(action) => onPick(1, action)} disabled={disabled} />
      </>
    );
  }

  it('exposes test ids and accessible names for both players', () => {
    render(<PadPair onPick={vi.fn()} />);
    for (const action of ['STRIKE', 'CHARGE', 'GUARD'] as const) {
      expect(screen.getByTestId(`pick-p1-${action}`)).toBeInTheDocument();
      expect(screen.getByTestId(`pick-p2-${action}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('pick-p1-STRIKE')).toHaveAccessibleName('Player 1: choose STRIKE (A)');
    expect(screen.getByTestId('pick-p1-CHARGE')).toHaveAccessibleName('Player 1: choose CHARGE (S)');
    expect(screen.getByTestId('pick-p1-GUARD')).toHaveAccessibleName('Player 1: choose GUARD (D)');
    expect(screen.getByTestId('pick-p2-STRIKE')).toHaveAccessibleName('Player 2: choose STRIKE (J)');
    expect(screen.getByTestId('pick-p2-CHARGE')).toHaveAccessibleName('Player 2: choose CHARGE (K)');
    expect(screen.getByTestId('pick-p2-GUARD')).toHaveAccessibleName('Player 2: choose GUARD (L)');
  });

  it('fires once on pointerdown and does not double-fire on the following pointer click', () => {
    const onPick = vi.fn();
    render(<PadPair onPick={onPick} />);

    const strike = screen.getByTestId('pick-p1-STRIKE');
    fireEvent.pointerDown(strike);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(0, 'STRIKE');

    // A pointer-originated click has detail > 0 and must not call onPick again.
    fireEvent.click(strike, { detail: 1 });
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(0, 'STRIKE');

    const guard = screen.getByTestId('pick-p2-GUARD');
    fireEvent.pointerDown(guard);
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenLastCalledWith(1, 'GUARD');
    fireEvent.click(guard, { detail: 1 });
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it('fires on keyboard activation (click with detail 0)', () => {
    const onPick = vi.fn();
    render(<PadPair onPick={onPick} />);

    fireEvent.click(screen.getByTestId('pick-p1-CHARGE'), { detail: 0 });
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(0, 'CHARGE');

    fireEvent.click(screen.getByTestId('pick-p2-STRIKE'), { detail: 0 });
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenLastCalledWith(1, 'STRIKE');
  });

  it('does not fire when disabled', () => {
    const onPick = vi.fn();
    const { rerender } = render(<PadPair onPick={onPick} disabled />);

    for (const testId of ['pick-p1-STRIKE', 'pick-p1-GUARD', 'pick-p2-STRIKE', 'pick-p2-GUARD']) {
      const pad = screen.getByTestId(testId);
      expect(pad).toBeDisabled();
      fireEvent.pointerDown(pad);
      fireEvent.click(pad, { detail: 0 });
      fireEvent.click(pad, { detail: 1 });
    }
    expect(onPick).not.toHaveBeenCalled();

    rerender(<PadPair onPick={onPick} disabled={false} />);
    expect(screen.getByTestId('pick-p1-STRIKE')).toBeEnabled();
    fireEvent.pointerDown(screen.getByTestId('pick-p1-STRIKE'));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(0, 'STRIKE');
  });
});

/* -------------------------------------------------------------------------- */
/*                              Locked privacy                                */
/* -------------------------------------------------------------------------- */

function FighterStage({ poses, tokens }: { poses: [FighterPose, FighterPose]; tokens?: [ArmedTokenView[], ArmedTokenView[]] }) {
  return (
    <div>
      <Fighter side="p1" pose={poses[0]} tokens={tokens?.[0]} testId="fighter-p1" />
      <Fighter side="p2" pose={poses[1]} tokens={tokens?.[1]} testId="fighter-p2" />
    </div>
  );
}

describe('locked-screen privacy', () => {
  it('renders identical Fighter DOM for different hidden picks once locked', () => {
    const hiddenA = selectAction(selectAction(fresh(), 0, 'GUARD'), 1, 'STRIKE'); // P1 GUARD, P2 STRIKE
    const hiddenB = selectAction(selectAction(fresh(), 0, 'STRIKE'), 1, 'CHARGE'); // P1 STRIKE, P2 CHARGE
    expect(hiddenA.phase).toBe('locked');
    expect(hiddenB.phase).toBe('locked');

    const posesA = getDuelPoses(hiddenA);
    const posesB = getDuelPoses(hiddenB);
    expect(posesA).toEqual(['locked', 'locked']);
    expect(posesB).toEqual(['locked', 'locked']);

    const tokensA = getArmedTokens(hiddenA);
    const tokensB = getArmedTokens(hiddenB);
    expect(tokensA).toEqual([]);
    expect(tokensB).toEqual([]);

    const first = render(<FighterStage poses={posesA} tokens={[tokensA, tokensA]} />);
    const htmlA = first.container.innerHTML;
    first.unmount();

    const second = render(<FighterStage poses={posesB} tokens={[tokensB, tokensB]} />);
    const htmlB = second.container.innerHTML;
    second.unmount();

    expect(htmlA).toBe(htmlB);
    expect(htmlA).not.toMatch(/STRIKE|CHARGE|GUARD/);
    expect(htmlA).not.toContain('data-prop');
    expect(htmlA).not.toContain('pd-prop');
    expect(htmlA).not.toContain('tell-token');
    expect(htmlA).not.toContain('data-action');
  });

  it('renders no move names, props or token in a locked Fighter', () => {
    for (const side of ['p1', 'p2'] as const) {
      const { container, unmount } = render(<Fighter side={side} pose="locked" />);
      const html = container.innerHTML;
      expect(html).not.toMatch(/STRIKE|CHARGE|GUARD/);
      expect(html).not.toContain('data-prop');
      expect(html).not.toContain('tell-token');
      const root = container.querySelector('.pd-fighter');
      expect(root).toHaveAttribute('data-pose', 'locked');
      expect(root).toHaveAttribute('data-face', 'focused');
      unmount();
    }
  });

  it('uses dizzy (never X) eyes for a round-loss hit and X eyes only for lost', () => {
    for (const side of ['p1', 'p2'] as const) {
      const hit = render(<Fighter side={side} pose="hit" testId={`hit-${side}`} />);
      const hitRoot = screen.getByTestId(`hit-${side}`);
      expect(hitRoot).toHaveAttribute('data-pose', 'hit');
      expect(hitRoot).toHaveAttribute('data-face', 'dizzy');
      expect(hit.container.querySelector('[data-face="x"]')).toBeNull();
      expect(hit.container.innerHTML).not.toContain('data-face="x"');
      // Dizzy eyes are drawn as spirals, never as X eyes.
      expect(hit.container.querySelector('.pd-face')).not.toBeNull();
      hit.unmount();

      const lost = render(<Fighter side={side} pose="lost" testId={`lost-${side}`} />);
      const lostRoot = screen.getByTestId(`lost-${side}`);
      expect(lostRoot).toHaveAttribute('data-pose', 'lost');
      expect(lostRoot).toHaveAttribute('data-face', 'x');
      expect(lost.container.querySelector('[data-face="x"]')).not.toBeNull();
      expect(lost.container.innerHTML).toContain('data-face="x"');
      expect(lost.container.querySelectorAll('.pd-face')).toHaveLength(1);
      lost.unmount();
    }
  });

  it('renders a shattering old token with six shards and a new token without shards', () => {
    const shatter: ArmedTokenView = { player: 0, action: 'STRIKE', phase: 'shatter', key: 'r2-old' };
    const first = render(<Fighter side="p1" pose="hit" tokens={[shatter]} testId="fighter-shatter" />);
    const oldToken = screen.getByTestId('tell-token-p1');
    expect(oldToken).toHaveAttribute('data-phase', 'shatter');
    expect(oldToken).toHaveAttribute('data-action', 'STRIKE');
    expect(oldToken).toHaveAttribute('role', 'img');
    expect(oldToken).toHaveAccessibleName('Tell armed: repeat STRIKE for double points');
    expect(oldToken.querySelectorAll('.pd-tell__shards i')).toHaveLength(6);
    expect(oldToken.querySelectorAll('i')).toHaveLength(6);
    expect(oldToken).toHaveTextContent('TELL STRIKE ×2');
    first.unmount();

    const freshToken: ArmedTokenView = { player: 1, action: 'GUARD', phase: 'new', key: 'r2-new' };
    const second = render(<Fighter side="p2" pose="guard" tokens={[freshToken]} testId="fighter-new" />);
    const token = screen.getByTestId('tell-token-p2');
    expect(token).toHaveAttribute('data-phase', 'new');
    expect(token).toHaveAttribute('data-action', 'GUARD');
    expect(token.querySelectorAll('i')).toHaveLength(0);
    expect(token.querySelector('.pd-tell__shards')).toBeNull();
    expect(token).toHaveTextContent('TELL GUARD ×2');
    second.unmount();
  });

  it('renders the real READ shatter and new tokens from the reveal plan', () => {
    const read = readP1Reveal();

    const shatterPlan = getRevealPlan(atElapsed(read, T.READ.impactMs));
    expect(shatterPlan.tokens).toHaveLength(1);
    const first = render(<Fighter side="p1" pose="hit" tokens={shatterPlan.tokens.filter((t) => t.player === 0)} />);
    const oldToken = screen.getByTestId('tell-token-p1');
    expect(oldToken).toHaveAttribute('data-phase', 'shatter');
    expect(oldToken).toHaveAttribute('data-action', 'STRIKE');
    expect(oldToken.querySelectorAll('.pd-tell__shards i')).toHaveLength(6);
    first.unmount();

    const landingPlan = getRevealPlan(atElapsed(read, requireTellMs('READ')));
    expect(landingPlan.tokens).toHaveLength(1);
    const second = render(<Fighter side="p2" pose="win" tokens={landingPlan.tokens.filter((t) => t.player === 1)} />);
    const newToken = screen.getByTestId('tell-token-p2');
    expect(newToken).toHaveAttribute('data-phase', 'new');
    expect(newToken).toHaveAttribute('data-action', 'GUARD');
    expect(newToken.querySelectorAll('.pd-tell__shards i')).toHaveLength(0);
    second.unmount();
  });
});

/* -------------------------------------------------------------------------- */
/*                         Reveal choreography on Fighters                    */
/* -------------------------------------------------------------------------- */

describe('reveal choreography rendered by Fighter', () => {
  const readCases = [
    {
      name: 'READ for EMBER (P1 repeated STRIKE into P2 GUARD)',
      state: () => readP1Reveal(),
      winnerSeat: 1 as const,
      loserSeat: 0 as const,
      winnerAction: 'GUARD' as const,
      loserAction: 'STRIKE' as const,
      winnerPose: 'guard' as const,
      loserPose: 'strike' as const,
      winnerSide: 'p2' as const,
      loserSide: 'p1' as const,
    },
    {
      name: 'READ for NIMBUS (P2 repeated GUARD into P1 CHARGE)',
      state: () => readP2Reveal(),
      winnerSeat: 0 as const,
      loserSeat: 1 as const,
      winnerAction: 'CHARGE' as const,
      loserAction: 'GUARD' as const,
      winnerPose: 'charge' as const,
      loserPose: 'guard' as const,
      winnerSide: 'p1' as const,
      loserSide: 'p2' as const,
    },
  ];

  for (const c of readCases) {
    it(`keeps both normal props visible through the READ freeze (${c.name})`, () => {
      const state = c.state();
      const impact = T.READ.impactMs;
      const freezeEnd = T.READ.freezeEndMs;

      for (const elapsed of [impact, Math.floor((impact + freezeEnd) / 2), freezeEnd - 1]) {
        const plan = getRevealPlan(atElapsed(state, elapsed));
        expect(plan.pose[c.winnerSeat]).toBe(c.winnerPose);
        expect(plan.pose[c.loserSeat]).toBe(c.loserPose);
        expect(plan.pose).not.toContain('hit');
        expect(plan.stances).toEqual(c.winnerSeat === 0 ? ['lunge', 'brace'] : ['brace', 'lunge']);
        expect(plan.knocked).toEqual([null, null]);

        const { container, unmount } = render(<PlanStage plan={plan} />);
        const p1 = screen.getByTestId('stage-p1');
        const p2 = screen.getByTestId('stage-p2');
        const winner = c.winnerSeat === 0 ? p1 : p2;
        const loser = c.loserSeat === 0 ? p1 : p2;

        expect(p1).toHaveAttribute('data-pose', plan.pose[0]);
        expect(p2).toHaveAttribute('data-pose', plan.pose[1]);
        expectStance(p1, plan.stances[0]);
        expectStance(p2, plan.stances[1]);
        expect(winner).toHaveAttribute('data-stance', 'lunge');
        expect(loser).toHaveAttribute('data-stance', 'brace');
        expect(winner).toHaveAttribute('data-face', 'fierce');
        expect(loser).toHaveAttribute('data-face', 'fierce');
        // The losing move is still on the fighter through the freeze; nobody is dizzy yet.
        expect(loser).toHaveAttribute('data-pose', c.loserPose);
        expect(container.querySelector('.pd-fighter[data-face="dizzy"]')).toBeNull();

        expect(container.querySelectorAll('[data-prop]')).toHaveLength(2);
        expect(container.querySelectorAll('[data-knocked]')).toHaveLength(0);
        expect(container.querySelector('.pd-prop--knocked')).toBeNull();
        expect(container.querySelector('.pd-prop__crack')).toBeNull();

        const winnerProp = winner.querySelector(`[data-prop="${c.winnerAction}"]`);
        const loserProp = loser.querySelector(`[data-prop="${c.loserAction}"]`);
        expect(winnerProp).not.toBeNull();
        expect(loserProp).not.toBeNull();
        expect(winnerProp).not.toHaveAttribute('data-knocked');
        expect(loserProp).not.toHaveAttribute('data-knocked');
        expect(winnerProp).toHaveClass('pd-prop', `pd-prop--${c.winnerAction.toLowerCase()}`);
        expect(loserProp).toHaveClass('pd-prop', `pd-prop--${c.loserAction.toLowerCase()}`);
        unmount();
      }
    });

    it(`cracks the loser prop away after the READ freeze and settles on win/hit (${c.name})`, () => {
      const state = c.state();
      const freezeEnd = T.READ.freezeEndMs;
      const tellMs = requireTellMs('READ');

      // Release: the loser is hit with a cracked knocked prop; the winner keeps the normal move prop.
      for (const elapsed of [freezeEnd, Math.floor((freezeEnd + tellMs) / 2), tellMs - 1]) {
        const plan = getRevealPlan(atElapsed(state, elapsed));
        expect(plan.pose).toEqual(c.loserSeat === 0 ? ['hit', c.winnerPose] : [c.winnerPose, 'hit']);
        expect(plan.stances).toEqual(c.winnerSeat === 0 ? ['lunge', null] : [null, 'lunge']);
        expect(plan.knocked).toEqual(c.loserSeat === 0 ? [c.loserAction, null] : [null, c.loserAction]);

        const { container, unmount } = render(<PlanStage plan={plan} />);
        const p1 = screen.getByTestId('stage-p1');
        const p2 = screen.getByTestId('stage-p2');
        const winner = c.winnerSeat === 0 ? p1 : p2;
        const loser = c.loserSeat === 0 ? p1 : p2;

        expect(loser).toHaveAttribute('data-pose', 'hit');
        expect(loser).toHaveAttribute('data-face', 'dizzy');
        expect(loser).not.toHaveAttribute('data-stance');
        expect(winner).toHaveAttribute('data-pose', c.winnerPose);
        expect(winner).toHaveAttribute('data-face', 'fierce');
        expect(winner).toHaveAttribute('data-stance', 'lunge');

        const knocked = container.querySelectorAll('[data-knocked="true"]');
        expect(knocked).toHaveLength(1);
        const knockedProp = knocked[0];
        expect(loser.contains(knockedProp ?? null)).toBe(true);
        expect(winner.contains(knockedProp ?? null)).toBe(false);
        expect(knockedProp).toHaveAttribute('data-prop', c.loserAction);
        expect(knockedProp).toHaveClass('pd-prop', 'pd-prop--knocked', `pd-prop--${c.loserAction.toLowerCase()}`);
        expect(knockedProp?.querySelector('.pd-prop__crack')).not.toBeNull();
        // The loser has only the knocked prop (no normal move prop left).
        expect(loser.querySelectorAll('[data-prop]')).toHaveLength(1);
        expect(loser.querySelector('[data-knocked="true"]')).toBe(knockedProp);
        // The winner still shows the normal, uncracked move prop.
        const winnerProps = winner.querySelectorAll('[data-prop]');
        expect(winnerProps).toHaveLength(1);
        expect(winnerProps[0]).toHaveAttribute('data-prop', c.winnerAction);
        expect(winnerProps[0]).not.toHaveAttribute('data-knocked');
        expect(winnerProps[0]).toHaveClass('pd-prop', `pd-prop--${c.winnerAction.toLowerCase()}`);
        expect(winner.querySelector('.pd-prop__crack')).toBeNull();
        expect(winner.querySelectorAll('[data-knocked]')).toHaveLength(0);
        expect(container.querySelectorAll('[data-prop]')).toHaveLength(2);
        unmount();
      }

      // Settle at tellMs: winner pose 'win' (no prop), loser pose 'hit' with the knocked prop, new token on the winner.
      for (const elapsed of [tellMs, config.revealMs]) {
        const plan = getRevealPlan(atElapsed(state, elapsed));
        expect(plan.pose).toEqual(c.loserSeat === 0 ? ['hit', 'win'] : ['win', 'hit']);
        expect(plan.stances).toEqual([null, null]);
        expect(plan.knocked).toEqual(c.loserSeat === 0 ? [c.loserAction, null] : [null, c.loserAction]);

        const { container, unmount } = render(<PlanStage plan={plan} />);
        const p1 = screen.getByTestId('stage-p1');
        const p2 = screen.getByTestId('stage-p2');
        const winner = c.winnerSeat === 0 ? p1 : p2;
        const loser = c.loserSeat === 0 ? p1 : p2;

        expect(winner).toHaveAttribute('data-pose', 'win');
        expect(winner).toHaveAttribute('data-face', 'happy');
        expect(winner).not.toHaveAttribute('data-stance');
        expect(winner.querySelector('[data-prop]')).toBeNull();
        expect(winner.querySelector('[data-knocked]')).toBeNull();

        expect(loser).toHaveAttribute('data-pose', 'hit');
        expect(loser).toHaveAttribute('data-face', 'dizzy');
        expect(loser).not.toHaveAttribute('data-stance');
        const knocked = container.querySelectorAll('[data-knocked="true"]');
        expect(knocked).toHaveLength(1);
        expect(loser.contains(knocked[0] ?? null)).toBe(true);
        expect(knocked[0]).toHaveAttribute('data-prop', c.loserAction);
        expect(knocked[0]).toHaveClass('pd-prop--knocked', `pd-prop--${c.loserAction.toLowerCase()}`);
        expect(knocked[0]?.querySelector('.pd-prop__crack')).not.toBeNull();
        expect(container.querySelector('[data-prop]:not([data-knocked="true"])')).toBeNull();

        // The winner's new armed token has landed; the loser carries none.
        const winnerToken = screen.getByTestId(`tell-token-${c.winnerSide}`);
        expect(winnerToken).toHaveAttribute('data-phase', 'new');
        expect(winnerToken).toHaveAttribute('data-action', c.winnerAction);
        expect(winner.querySelector('.pd-tell')).not.toBeNull();
        expect(loser.querySelector('[data-testid^="tell-token-"]')).toBeNull();
        unmount();
      }
    });
  }

  it('bounces both clash fighters with surprised faces and knocked props after the clash freeze', () => {
    const clash = clashReveal();
    const impact = T.CLASH.impactMs;
    const freezeEnd = T.CLASH.freezeEndMs;

    const frozenPlan = getRevealPlan(atElapsed(clash, impact));
    expect(frozenPlan.pose).toEqual(['guard', 'guard']);
    expect(frozenPlan.stances).toEqual(['press', 'press']);
    expect(frozenPlan.knocked).toEqual([null, null]);
    const frozen = render(<PlanStage plan={frozenPlan} />);
    const frozenP1 = screen.getByTestId('stage-p1');
    const frozenP2 = screen.getByTestId('stage-p2');
    expect(frozenP1).toHaveAttribute('data-stance', 'press');
    expect(frozenP2).toHaveAttribute('data-stance', 'press');
    expect(frozenP1).toHaveAttribute('data-face', 'fierce');
    expect(frozenP2).toHaveAttribute('data-face', 'fierce');
    expect(frozenP1).toHaveAttribute('data-pose', 'guard');
    expect(frozenP2).toHaveAttribute('data-pose', 'guard');
    expect(frozen.container.querySelectorAll('[data-prop]')).toHaveLength(2);
    expect(frozen.container.querySelectorAll('[data-knocked]')).toHaveLength(0);
    expect(frozen.container.querySelector('.pd-prop__crack')).toBeNull();
    frozen.unmount();

    const bouncePlan = getRevealPlan(atElapsed(clash, freezeEnd));
    expect(bouncePlan.pose).toEqual(['bump', 'bump']);
    expect(bouncePlan.knocked).toEqual(['GUARD', 'GUARD']);
    const bounce = render(<PlanStage plan={bouncePlan} />);
    for (const testId of ['stage-p1', 'stage-p2']) {
      const root = screen.getByTestId(testId);
      expect(root).toHaveAttribute('data-pose', 'bump');
      expect(root).toHaveAttribute('data-face', 'surprised');
      expect(root).not.toHaveAttribute('data-stance');
      expect(root).not.toHaveAttribute('data-face', 'dizzy');
      expect(root.querySelector('[data-face="x"]')).toBeNull();
      const knocked = root.querySelectorAll('[data-knocked="true"]');
      expect(knocked).toHaveLength(1);
      expect(knocked[0]).toHaveAttribute('data-prop', 'GUARD');
      expect(knocked[0]).toHaveClass('pd-prop', 'pd-prop--knocked', 'pd-prop--guard');
      expect(knocked[0]?.querySelector('.pd-prop__crack')).not.toBeNull();
      expect(root.querySelector('[data-prop]:not([data-knocked="true"])')).toBeNull();
    }
    expect(bounce.container.querySelectorAll('[data-face="x"]')).toHaveLength(0);
    expect(bounce.container.querySelector('.pd-fighter[data-face="dizzy"]')).toBeNull();
    bounce.unmount();
  });
});

/* -------------------------------------------------------------------------- */
/*                                  Fighter                                   */
/* -------------------------------------------------------------------------- */

describe('Fighter', () => {
  it('shows an idle NIMBUS ready with the passed test id', () => {
    render(<Fighter side="p1" pose="idle" testId="fighter-p1" />);
    const root = screen.getByTestId('fighter-p1');
    expect(root).toHaveAttribute('data-pose', 'idle');
    expect(root).toHaveAttribute('data-face', 'calm');
    expect(root).toHaveClass('pd-fighter', 'pd-fighter--p1', 'pd-fighter--nimbus');
    expect(screen.getByRole('img', { name: 'NIMBUS, ready' })).toBeInTheDocument();
    expect(root.querySelector('[data-prop]')).toBeNull();
    expect(root.querySelector('.pd-tell')).toBeNull();
  });

  it('shows an idle EMBER ready', () => {
    render(<Fighter side="p2" pose="idle" testId="fighter-p2" />);
    expect(screen.getByTestId('fighter-p2')).toHaveAttribute('data-face', 'calm');
    expect(screen.getByTestId('fighter-p2')).toHaveClass('pd-fighter--p2', 'pd-fighter--ember');
    expect(screen.getByRole('img', { name: 'EMBER, ready' })).toBeInTheDocument();
  });

  it('renders the normal move prop for strike, charge and guard only', () => {
    const cases: Array<[FighterPose, Action]> = [
      ['strike', 'STRIKE'],
      ['charge', 'CHARGE'],
      ['guard', 'GUARD'],
    ];
    for (const side of ['p1', 'p2'] as const) {
      const name = side === 'p1' ? 'NIMBUS' : 'EMBER';
      for (const [pose, action] of cases) {
        const { container, unmount } = render(<Fighter side={side} pose={pose} />);
        const props = container.querySelectorAll('[data-prop]');
        expect(props).toHaveLength(1);
        expect(props[0]).toHaveAttribute('data-prop', action);
        expect(props[0]).toHaveClass('pd-prop', `pd-prop--${action.toLowerCase()}`);
        expect(props[0]).not.toHaveAttribute('data-knocked');
        expect(container.querySelector(`[data-prop="${action}"]`)).not.toBeNull();
        expect(container.querySelector('.pd-prop__crack')).toBeNull();
        expect(screen.getByRole('img', { name: `${name} plays ${action}` })).toBeInTheDocument();
        unmount();
      }
      for (const pose of ['idle', 'locked', 'hit', 'bump', 'win', 'lost'] as const) {
        const { container, unmount } = render(<Fighter side={side} pose={pose} />);
        expect(container.querySelector('[data-prop]')).toBeNull();
        expect(container.innerHTML).not.toContain('data-prop');
        unmount();
      }
    }
  });

  it('sets data-face for every pose and only uses X eyes for lost', () => {
    const poses: FighterPose[] = ['idle', 'locked', 'strike', 'charge', 'guard', 'hit', 'bump', 'win', 'lost'];
    for (const side of ['p1', 'p2'] as const) {
      for (const pose of poses) {
        const { container, unmount } = render(<Fighter side={side} pose={pose} />);
        const root = container.querySelector('.pd-fighter');
        expect(root).toHaveAttribute('data-pose', pose);
        expect(root).toHaveAttribute('data-face', faceForPose(pose));
        const hasX = container.querySelector('[data-face="x"]') !== null;
        expect(hasX).toBe(pose === 'lost');
        const hasDizzy = container.innerHTML.includes('dizzy');
        expect(hasDizzy).toBe(pose === 'hit');
        if (pose === 'bump') {
          expect(root).toHaveAttribute('data-face', 'surprised');
          expect(container.innerHTML).not.toContain('dizzy');
        }
        unmount();
      }
    }
  });

  it('gives bump a surprised face (never X or dizzy) and renders a knocked prop only when knockedAction is set', () => {
    for (const side of ['p1', 'p2'] as const) {
      const name = side === 'p1' ? 'NIMBUS' : 'EMBER';

      const plain = render(<Fighter side={side} pose="bump" testId={`bump-plain-${side}`} />);
      const plainRoot = screen.getByTestId(`bump-plain-${side}`);
      expect(plainRoot).toHaveAttribute('data-pose', 'bump');
      expect(plainRoot).toHaveAttribute('data-face', 'surprised');
      expect(plain.container.querySelector('[data-face="x"]')).toBeNull();
      expect(plain.container.querySelector('[data-prop]')).toBeNull();
      expect(plain.container.querySelector('[data-knocked]')).toBeNull();
      expect(screen.getByRole('img', { name: `${name} bounces back, surprised` })).toBeInTheDocument();
      plain.unmount();

      const knocked = render(<Fighter side={side} pose="bump" knockedAction="GUARD" testId={`bump-knocked-${side}`} />);
      const knockedRoot = screen.getByTestId(`bump-knocked-${side}`);
      expect(knockedRoot).toHaveAttribute('data-pose', 'bump');
      expect(knockedRoot).toHaveAttribute('data-face', 'surprised');
      expect(knocked.container.querySelector('[data-face="x"]')).toBeNull();
      expect(knocked.container.innerHTML).not.toContain('data-face="x"');
      const props = knocked.container.querySelectorAll('[data-knocked="true"]');
      expect(props).toHaveLength(1);
      expect(props[0]).toHaveAttribute('data-prop', 'GUARD');
      expect(props[0]).toHaveClass('pd-prop', 'pd-prop--knocked', 'pd-prop--guard');
      expect(props[0]?.querySelector('.pd-prop__crack')).not.toBeNull();
      expect(knocked.container.querySelector('[data-prop]:not([data-knocked="true"])')).toBeNull();
      knocked.unmount();
    }

    // hit still uses dizzy eyes and carries the cracked losing prop for every move.
    for (const action of ['STRIKE', 'CHARGE', 'GUARD'] as const) {
      const hit = render(<Fighter side="p1" pose="hit" knockedAction={action} testId={`hit-${action}`} />);
      const root = screen.getByTestId(`hit-${action}`);
      expect(root).toHaveAttribute('data-pose', 'hit');
      expect(root).toHaveAttribute('data-face', 'dizzy');
      expect(hit.container.querySelector('[data-face="x"]')).toBeNull();
      const knocked = hit.container.querySelector('[data-knocked="true"]');
      expect(knocked).toHaveAttribute('data-prop', action);
      expect(knocked).toHaveClass('pd-prop--knocked', `pd-prop--${action.toLowerCase()}`);
      expect(knocked?.querySelector('.pd-prop__crack')).not.toBeNull();
      expect(hit.container.querySelector('[data-prop]:not([data-knocked="true"])')).toBeNull();
      hit.unmount();
    }

    // A move pose always wins over knockedAction: normal prop, no crack, even if knockedAction is set.
    for (const [pose, action] of [
      ['strike', 'STRIKE'],
      ['charge', 'CHARGE'],
      ['guard', 'GUARD'],
    ] as const) {
      const moving = render(<Fighter side="p2" pose={pose} knockedAction="GUARD" testId={`moving-${pose}`} />);
      const root = screen.getByTestId(`moving-${pose}`);
      const props = root.querySelectorAll('[data-prop]');
      expect(props).toHaveLength(1);
      expect(props[0]).toHaveAttribute('data-prop', action);
      expect(props[0]).not.toHaveAttribute('data-knocked');
      expect(root.querySelector('[data-knocked]')).toBeNull();
      expect(root.querySelector('.pd-prop__crack')).toBeNull();
      moving.unmount();
    }
  });
});

/* -------------------------------------------------------------------------- */
/*                             Sky layer and band                             */
/* -------------------------------------------------------------------------- */

describe('SkyLayer', () => {
  it('renders the decorative paper sky hidden from assistive tech', () => {
    const { container } = render(<SkyLayer />);
    const sky = container.querySelector('.pd-sky');
    expect(sky).not.toBeNull();
    expect(sky).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.pd-sky__cloud')).toHaveLength(3);
    expect(container.querySelector('.pd-sky__sun')).not.toBeNull();
    expect(container.querySelector('.pd-sky__floor')).not.toBeNull();
  });
});

describe('DuelBand', () => {
  it('shows enabled pads and the verb cycle while choosing', () => {
    const onPick = vi.fn();
    const state = fresh();
    render(<DuelBand started phase="choose" plan={getRevealPlan(state)} onPick={onPick} />);

    expect(screen.getByTestId('duel-band')).toHaveAttribute('aria-label', 'Moves and rules');
    expect(screen.getByTestId('pick-p1-STRIKE')).toBeEnabled();
    expect(screen.getByTestId('pick-p2-GUARD')).toBeEnabled();
    expect(screen.queryByTestId('lock-sign')).not.toBeInTheDocument();

    const cycle = screen.getByRole('img', { name: /STRIKE interrupts CHARGE/i });
    expect(cycle).toHaveTextContent('CHARGE breaks GUARD');
    expect(cycle).toHaveTextContent('GUARD blocks STRIKE');

    fireEvent.pointerDown(screen.getByTestId('pick-p1-STRIKE'));
    expect(onPick).toHaveBeenLastCalledWith(0, 'STRIKE');
    fireEvent.click(screen.getByTestId('pick-p2-GUARD'), { detail: 0 });
    expect(onPick).toHaveBeenLastCalledWith(1, 'GUARD');
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it('shows LOCKED IN and disables both pads during the lock beat', () => {
    const onPick = vi.fn();
    const state = selectAction(selectAction(fresh(), 0, 'GUARD'), 1, 'STRIKE');
    expect(state.phase).toBe('locked');
    render(<DuelBand started phase="locked" plan={getRevealPlan(state)} onPick={onPick} />);

    expect(screen.getByTestId('duel-band')).toHaveAttribute('aria-label', 'Players locked in');
    expect(screen.getByTestId('duel-band')).toHaveClass('pd-band--locked');
    expect(screen.getByTestId('lock-sign')).toBeInTheDocument();
    expect(screen.getByTestId('duel-band')).toHaveTextContent('LOCKED IN');
    expect(screen.queryByRole('img', { name: /STRIKE interrupts CHARGE/i })).not.toBeInTheDocument();
    for (const testId of ALL_PAD_IDS) {
      expect(screen.getByTestId(testId)).toBeDisabled();
    }
    fireEvent.pointerDown(screen.getByTestId('pick-p1-GUARD'));
    fireEvent.click(screen.getByTestId('pick-p2-STRIKE'), { detail: 0 });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('keeps LOCKED IN (pads disabled, no banner) during the reveal windup before impact', () => {
    const onPick = vi.fn();
    const win = revealOf('STRIKE', 'CHARGE');
    const beforeTimes = [0, 40, T.WIN.impactMs - CONTACT_LEAD_MS, T.WIN.impactMs - 1];

    for (const elapsed of beforeTimes) {
      const plan = getRevealPlan(atElapsed(win, elapsed));
      expect(plan.active).toBe(true);
      expect(plan.impact).toBe(false);

      const { unmount } = render(<DuelBand started phase="reveal" plan={plan} onPick={onPick} />);
      const band = screen.getByTestId('duel-band');
      expect(band).toHaveAttribute('aria-label', 'Players locked in');
      expect(band).toHaveClass('pd-band--choose', 'pd-band--locked');
      expect(band).not.toHaveAttribute('data-kind');
      expect(screen.getByTestId('lock-sign')).toBeInTheDocument();
      expect(band).toHaveTextContent('LOCKED IN');
      expect(band).toHaveTextContent('Revealing…');
      // The band is never empty during the windup.
      expect(normalize(band.textContent).length).toBeGreaterThan(0);
      expect(screen.queryByTestId('reveal-banner')).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /STRIKE interrupts CHARGE/i })).not.toBeInTheDocument();
      for (const testId of ALL_PAD_IDS) {
        expect(screen.getByTestId(testId)).toBeDisabled();
      }
      fireEvent.pointerDown(screen.getByTestId('pick-p1-STRIKE'));
      fireEvent.click(screen.getByTestId('pick-p2-GUARD'), { detail: 0 });
      expect(onPick).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('shows the reveal banner from impact onward and removes the lock sign', () => {
    const cases = [
      { state: revealOf('STRIKE', 'CHARGE'), outcome: 'WIN' as const, impact: T.WIN.impactMs, kind: 'win' },
      { state: tellReveal(), outcome: 'TELL' as const, impact: T.TELL.impactMs, kind: 'tell' },
      { state: readP1Reveal(), outcome: 'READ' as const, impact: T.READ.impactMs, kind: 'read' },
      { state: clashReveal(), outcome: 'CLASH' as const, impact: T.CLASH.impactMs, kind: 'clash' },
    ];

    for (const c of cases) {
      for (const elapsed of [c.impact, c.impact + 40]) {
        const plan = getRevealPlan(atElapsed(c.state, elapsed));
        expect(plan.outcome).toBe(c.outcome);
        expect(plan.impact).toBe(true);

        const { unmount } = render(<DuelBand started phase="reveal" plan={plan} onPick={vi.fn()} />);
        const band = screen.getByTestId('duel-band');
        expect(band).toHaveAttribute('aria-label', 'Round result');
        expect(band).toHaveAttribute('data-kind', c.kind);
        expect(band).toHaveClass('pd-band--reveal');
        expect(screen.getByTestId('reveal-banner')).toHaveAttribute('data-outcome', c.kind);
        expect(screen.queryByTestId('lock-sign')).not.toBeInTheDocument();
        expect(screen.queryByTestId('pick-p1-STRIKE')).not.toBeInTheDocument();
        expect(screen.queryByTestId('pick-p2-GUARD')).not.toBeInTheDocument();
        unmount();
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/*                                  ScoreFly                                  */
/* -------------------------------------------------------------------------- */

describe('ScoreFly', () => {
  it('renders the flying +2 on player 1 for a READ freeze', () => {
    const plan = getRevealPlan(atElapsed(readP2Reveal(), T.READ.impactMs));
    expect(plan.outcome).toBe('READ');
    expect(plan.winner).toBe(1);
    expect(plan.points).toBe('+2');
    expect(plan.frozen).toBe(true);
    expect(plan.impact).toBe(true);

    render(<ScoreFly plan={plan} />);
    const fly = screen.getByTestId('score-fly');
    expect(fly).toHaveAttribute('data-points', '+2');
    expect(fly).toHaveAttribute('data-player', 'p1');
    expect(fly).toHaveAttribute('aria-hidden', 'true');
    expect(fly).toHaveClass('pd-fly', 'pd-fly--p1');
    expect(normalize(fly.textContent)).toBe('+2');
  });

  it('renders the flying +2 on player 2 for a READ where EMBER wins', () => {
    const plan = getRevealPlan(atElapsed(readP1Reveal(), T.READ.impactMs));
    expect(plan.winner).toBe(2);
    expect(plan.points).toBe('+2');

    render(<ScoreFly plan={plan} />);
    const fly = screen.getByTestId('score-fly');
    expect(fly).toHaveAttribute('data-points', '+2');
    expect(fly).toHaveAttribute('data-player', 'p2');
    expect(fly).toHaveClass('pd-fly', 'pd-fly--p2');
    expect(normalize(fly.textContent)).toBe('+2');
  });

  it('renders +1 on player 2 for a WIN where EMBER wins', () => {
    const state = revealOf('CHARGE', 'STRIKE');
    expect(state.lastOutcome).toMatchObject({ outcome: 'WIN', winner: 2, points: [0, 1] });
    const plan = getRevealPlan(atElapsed(state, T.WIN.impactMs));
    expect(plan.winner).toBe(2);
    expect(plan.points).toBe('+1');

    render(<ScoreFly plan={plan} />);
    const fly = screen.getByTestId('score-fly');
    expect(fly).toHaveAttribute('data-points', '+1');
    expect(fly).toHaveAttribute('data-player', 'p2');
    expect(fly).toHaveClass('pd-fly', 'pd-fly--p2');
    expect(normalize(fly.textContent)).toBe('+1');
  });

  it('renders +2 on player 1 for a TELL freeze', () => {
    const plan = getRevealPlan(atElapsed(tellReveal(), T.TELL.impactMs));
    expect(plan.outcome).toBe('TELL');
    expect(plan.frozen).toBe(true);
    expect(plan.points).toBe('+2');

    render(<ScoreFly plan={plan} />);
    const fly = screen.getByTestId('score-fly');
    expect(fly).toHaveAttribute('data-points', '+2');
    expect(fly).toHaveAttribute('data-player', 'p1');
    expect(fly).toHaveClass('pd-fly--p1');
  });

  it('renders +1 on player 1 for a WIN where NIMBUS wins and stays mounted through the reveal', () => {
    const win = revealOf('STRIKE', 'CHARGE');

    const first = render(<ScoreFly plan={getRevealPlan(atElapsed(win, T.WIN.impactMs))} />);
    const fly = screen.getByTestId('score-fly');
    expect(fly).toHaveAttribute('data-points', '+1');
    expect(fly).toHaveAttribute('data-player', 'p1');
    expect(fly).toHaveClass('pd-fly--p1');
    first.unmount();

    for (const elapsed of [T.WIN.impactMs + SCORE_POP_DELAY_MS, requireTellMs('WIN'), config.revealMs]) {
      const later = render(<ScoreFly plan={getRevealPlan(atElapsed(win, elapsed))} />);
      expect(screen.getByTestId('score-fly')).toHaveAttribute('data-points', '+1');
      expect(screen.getByTestId('score-fly')).toHaveAttribute('data-player', 'p1');
      later.unmount();
    }
  });

  it('returns null before impact, for a clash, and for an inactive plan', () => {
    const win = revealOf('STRIKE', 'CHARGE');
    for (const elapsed of [0, T.WIN.impactMs - 1]) {
      const { container, unmount } = render(<ScoreFly plan={getRevealPlan(atElapsed(win, elapsed))} />);
      expect(container).toBeEmptyDOMElement();
      expect(screen.queryByTestId('score-fly')).not.toBeInTheDocument();
      unmount();
    }

    const beforeImpact = [
      [tellReveal(), T.TELL.impactMs - 1],
      [readP1Reveal(), T.READ.impactMs - 1],
      [readP2Reveal(), T.READ.impactMs - 1],
    ] as const;
    for (const [state, elapsed] of beforeImpact) {
      const { container, unmount } = render(<ScoreFly plan={getRevealPlan(atElapsed(state, elapsed))} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }

    const clash = clashReveal();
    for (const elapsed of [0, T.CLASH.impactMs, T.CLASH.freezeEndMs, T.CLASH.releaseEndMs, config.revealMs]) {
      const { container, unmount } = render(<ScoreFly plan={getRevealPlan(atElapsed(clash, elapsed))} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }

    for (const state of [fresh(), selectAction(selectAction(fresh(), 0, 'STRIKE'), 1, 'CHARGE')]) {
      const { container, unmount } = render(<ScoreFly plan={getRevealPlan(state)} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }

    // Defensive: a decisive impact plan without a points string still renders nothing.
    const noPoints: RevealPlan = { ...getRevealPlan(atElapsed(win, T.WIN.impactMs)), points: '' };
    const empty = render(<ScoreFly plan={noPoints} />);
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();
  });
});

/* -------------------------------------------------------------------------- */
/*                           Match celebration / end                          */
/* -------------------------------------------------------------------------- */

function p1WonState(): MatchState {
  let s = fresh();
  for (let i = 0; i < 3; i += 1) s = forceRound(s, 'GUARD', 'STRIKE');
  return s;
}

function p2WonState(): MatchState {
  let s = fresh();
  for (let i = 0; i < 3; i += 1) s = forceRound(s, 'CHARGE', 'STRIKE');
  return s;
}

/** Four clashes with a 1 ms time cap: round 1 forces sudden death, then 3 sudden rounds draw the match. */
function drawState(): MatchState {
  let s = createMatch({ ...config, timeCapMs: 1 });
  for (let i = 0; i < 4; i += 1) s = forceRound(s, 'GUARD', 'GUARD');
  return s;
}

function matchEndProps(state: MatchState, overrides: Partial<DuelResultProps> = {}): DuelResultProps {
  return {
    state,
    store: {} as never,
    bus: {
      post() {},
      subscribe() {
        return () => {};
      },
      close() {},
    },
    crown: null,
    settings: DEFAULT_SETTINGS,
    refreshData: async () => {},
    onRematch() {},
    onMenu() {},
    onAttract() {},
    ...overrides,
  };
}

describe('MatchCelebration', () => {
  it('celebrates a NIMBUS match win with a happy winner and an X-eyed loser', () => {
    const state = p1WonState();
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe(1);
    expect(state.scores).toEqual([5, 0]);
    expect(state.history.map((round) => round.outcome)).toEqual(['WIN', 'TELL', 'TELL']);

    render(<MatchCelebration state={state} />);
    const root = screen.getByTestId('match-celebration');
    expect(root).toHaveAttribute('data-winner', 'p1');
    expect(root).toHaveAttribute('data-winner-name', 'NIMBUS');
    expect(root).toHaveClass('pd-celebrate--p1');
    expect(normalize(screen.getByTestId('celebration-title').textContent)).toBe('NIMBUS WINS');
    expect(normalize(screen.getByTestId('celebration-hint').textContent)).toBe('PRESS ANY KEY');
    expect(normalize(root.textContent)).toContain('DUEL COMPLETE \u00b7 3 ROUNDS \u00b7 5\u20130');
    expect(normalize(root.textContent)).toContain('PLAYER 1 \u00b7 5\u20130');

    const winner = screen.getByTestId('celebration-winner');
    const winnerFighter = winner.querySelector('.pd-fighter');
    expect(winnerFighter).not.toBeNull();
    expect(winnerFighter).toHaveAttribute('data-pose', 'win');
    expect(winnerFighter).toHaveAttribute('data-face', 'happy');
    expect(winnerFighter).toHaveClass('pd-fighter--p1', 'pd-fighter--nimbus');
    expect(winner.querySelector('.pd-fighter__art')).toHaveAttribute('aria-label', 'NIMBUS wins the match');
    expect(winner.querySelector('[data-face="x"]')).toBeNull();
    expect(winner.querySelector('[data-prop]')).toBeNull();
    expect(winner.querySelector('.pd-tell')).toBeNull();

    const loser = screen.getByTestId('celebration-loser');
    const loserFighter = loser.querySelector('.pd-fighter');
    expect(loserFighter).not.toBeNull();
    expect(loserFighter).toHaveAttribute('data-pose', 'lost');
    expect(loserFighter).toHaveAttribute('data-face', 'x');
    expect(loserFighter).toHaveClass('pd-fighter--p2', 'pd-fighter--ember');
    expect(loser.querySelector('.pd-fighter__art')).toHaveAttribute('aria-label', 'EMBER lost the match');
    expect(loser).toHaveAttribute('aria-hidden', 'true');
    expect(loser.querySelector('[data-prop]')).toBeNull();
    expect(loser.querySelector('.pd-tell')).toBeNull();
  });

  it('celebrates an EMBER match win with an X-eyed NIMBUS', () => {
    const state = p2WonState();
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe(2);
    expect(state.scores).toEqual([0, 5]);
    expect(state.history.map((round) => round.outcome)).toEqual(['WIN', 'TELL', 'TELL']);

    render(<MatchCelebration state={state} />);
    const root = screen.getByTestId('match-celebration');
    expect(root).toHaveAttribute('data-winner', 'p2');
    expect(root).toHaveAttribute('data-winner-name', 'EMBER');
    expect(root).toHaveClass('pd-celebrate--p2');
    expect(normalize(screen.getByTestId('celebration-title').textContent)).toBe('EMBER WINS');
    expect(normalize(screen.getByTestId('celebration-hint').textContent)).toBe('PRESS ANY KEY');
    expect(normalize(root.textContent)).toContain('DUEL COMPLETE \u00b7 3 ROUNDS \u00b7 0\u20135');
    expect(normalize(root.textContent)).toContain('PLAYER 2 \u00b7 5\u20130');

    const winnerFighter = screen.getByTestId('celebration-winner').querySelector('.pd-fighter');
    expect(winnerFighter).not.toBeNull();
    expect(winnerFighter).toHaveAttribute('data-pose', 'win');
    expect(winnerFighter).toHaveAttribute('data-face', 'happy');
    expect(winnerFighter).toHaveClass('pd-fighter--p2', 'pd-fighter--ember');
    expect(screen.getByTestId('celebration-winner').querySelector('.pd-fighter__art')).toHaveAttribute(
      'aria-label',
      'EMBER wins the match',
    );

    const loserFighter = screen.getByTestId('celebration-loser').querySelector('.pd-fighter');
    expect(loserFighter).not.toBeNull();
    expect(loserFighter).toHaveAttribute('data-pose', 'lost');
    expect(loserFighter).toHaveAttribute('data-face', 'x');
    expect(loserFighter).toHaveClass('pd-fighter--p1', 'pd-fighter--nimbus');
    expect(screen.getByTestId('celebration-loser').querySelector('.pd-fighter__art')).toHaveAttribute(
      'aria-label',
      'NIMBUS lost the match',
    );
  });

  it('renders nothing for a drawn match (draws go straight to the result panel)', () => {
    const state = drawState();
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe(3);

    const { container } = render(<MatchCelebration state={state} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();
  });
});

describe('MatchEnd', () => {
  it('holds the P1 celebration for CELEBRATION_MS, then shows the result panel', () => {
    vi.useFakeTimers();
    expect(CELEBRATION_MS).toBe(1500);

    render(<MatchEnd {...matchEndProps(p1WonState())} />);
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();
    expect(screen.getByTestId('celebration-title')).toHaveTextContent('NIMBUS WINS');
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS - 1);
    });
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    const result = screen.getByTestId('duel-result');
    expect(result).toHaveAttribute('data-outcome', 'P1');
    expect(normalize(screen.getByTestId('result-title').textContent)).toBe('PLAYER 1 TAKES IT');
    expect(normalize(screen.getByTestId('result-score-p1').textContent)).toBe('5');
    expect(normalize(screen.getByTestId('result-score-p2').textContent)).toBe('0');
  });

  it('holds the P2 celebration for CELEBRATION_MS, then shows PLAYER 2 TAKES IT', () => {
    vi.useFakeTimers();

    render(<MatchEnd {...matchEndProps(p2WonState())} />);
    expect(screen.getByTestId('match-celebration')).toHaveAttribute('data-winner', 'p2');
    expect(screen.getByTestId('celebration-title')).toHaveTextContent('EMBER WINS');
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS - 1);
    });
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    const result = screen.getByTestId('duel-result');
    expect(result).toHaveAttribute('data-outcome', 'P2');
    expect(normalize(screen.getByTestId('result-title').textContent)).toBe('PLAYER 2 TAKES IT');
    expect(normalize(screen.getByTestId('result-score-p1').textContent)).toBe('0');
    expect(normalize(screen.getByTestId('result-score-p2').textContent)).toBe('5');
  });

  it('skips the celebration on any non-repeat keydown and goes straight to the result', () => {
    vi.useFakeTimers();
    const onMenu = vi.fn();
    const onAttract = vi.fn();

    render(<MatchEnd {...matchEndProps(p1WonState(), { onMenu, onAttract })} />);
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    const notPrevented = fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(notPrevented).toBe(false);
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
    expect(normalize(screen.getByTestId('result-title').textContent)).toBe('PLAYER 1 TAKES IT');
    expect(onMenu).not.toHaveBeenCalled();
    expect(onAttract).not.toHaveBeenCalled();
  });

  it('ignores repeated keydown events so a held key does not skip the celebration', () => {
    vi.useFakeTimers();

    render(<MatchEnd {...matchEndProps(p1WonState())} />);
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX', repeat: true });
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();
    expect(screen.queryByTestId('duel-result')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
  });

  it('treats Escape during the celebration as skip, not as leaving the screen', () => {
    vi.useFakeTimers();
    const onMenu = vi.fn();
    const onAttract = vi.fn();

    render(<MatchEnd {...matchEndProps(p1WonState(), { onMenu, onAttract })} />);
    const notPrevented = fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(notPrevented).toBe(false);
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
    expect(screen.getByTestId('result-title')).toHaveTextContent('PLAYER 1 TAKES IT');
    expect(onMenu).not.toHaveBeenCalled();
    expect(onAttract).not.toHaveBeenCalled();
  });

  it('skips the celebration on pointerdown', () => {
    vi.useFakeTimers();

    render(<MatchEnd {...matchEndProps(p1WonState())} />);
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();

    fireEvent.pointerDown(window);
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
    expect(normalize(screen.getByTestId('result-title').textContent)).toBe('PLAYER 1 TAKES IT');
  });

  it('skips the celebration entirely for a drawn match and shows DRAW right away', () => {
    vi.useFakeTimers();
    const state = drawState();
    expect(state.phase).toBe('ended');
    expect(state.winner).toBe(3);
    expect(state.scores).toEqual([0, 0]);
    expect(state.sudden).toBe(true);
    expect(state.history).toHaveLength(4);
    expect(state.history.every((round) => round.outcome === 'CLASH')).toBe(true);

    render(<MatchEnd {...matchEndProps(state)} />);
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toHaveAttribute('data-outcome', 'DRAW');
    expect(normalize(screen.getByTestId('result-title').textContent)).toBe('DRAW');
    expect(normalize(screen.getByTestId('result-score-p1').textContent)).toBe('0');
    expect(normalize(screen.getByTestId('result-score-p2').textContent)).toBe('0');

    // No celebration timer ever mounts it later.
    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS);
    });
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
  });

  it('removes the skip listeners once the celebration timer hands over to the result', () => {
    vi.useFakeTimers();

    render(<MatchEnd {...matchEndProps(p1WonState())} />);
    expect(screen.getByTestId('match-celebration')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(CELEBRATION_MS);
    });
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();

    // The capture-phase skip handlers are gone: keys and taps on the initials panel are not swallowed.
    const seen: string[] = [];
    const onKey = (event: KeyboardEvent) => {
      seen.push(event.key);
    };
    const onPointer = (event: Event) => {
      seen.push(event.type);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    try {
      expect(fireEvent.keyDown(window, { key: 'x', code: 'KeyX' })).toBe(true);
      expect(fireEvent.pointerDown(window)).toBe(true);

      const keyEvent = new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true, cancelable: true });
      act(() => {
        window.dispatchEvent(keyEvent);
      });
      expect(keyEvent.defaultPrevented).toBe(false);
    } finally {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    }
    expect(seen).toEqual(['x', 'pointerdown', 'a']);
  });

  it('also removes the skip listeners after a key skips the celebration early', () => {
    vi.useFakeTimers();

    render(<MatchEnd {...matchEndProps(p1WonState())} />);
    // The first non-repeat key is consumed to skip the celebration.
    expect(fireEvent.keyDown(window, { key: 'x', code: 'KeyX' })).toBe(false);
    expect(screen.queryByTestId('match-celebration')).not.toBeInTheDocument();
    expect(screen.getByTestId('duel-result')).toBeInTheDocument();

    // A following key and tap reach the result untouched (no lingering skip capture handlers).
    const seen: string[] = [];
    const onKey = (event: KeyboardEvent) => {
      seen.push(event.key);
    };
    const onPointer = (event: Event) => {
      seen.push(event.type);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    try {
      expect(fireEvent.keyDown(window, { key: 'y', code: 'KeyY' })).toBe(true);
      expect(fireEvent.pointerDown(window)).toBe(true);
    } finally {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    }
    expect(seen).toEqual(['y', 'pointerdown']);
  });
});
