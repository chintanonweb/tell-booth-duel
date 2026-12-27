import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DuelBand, DuelPad, Plaque, RevealBanner, SkyLayer } from './duel-paper';
import { Fighter } from './duel-fighters';
import {
  REVEAL_TIMINGS,
  faceForPose,
  getArmedTokens,
  getDuelPoses,
  getRevealPlan,
  type ArmedTokenView,
  type FighterPose,
} from '../game/duel-presentation';
import { createMatch, duelConfig, forceRound, selectAction, stepMatch } from '../game/engine';
import { MOVE_VERBS } from '../game/rules';
import type { Action, MatchState } from '../game/types';

afterEach(() => {
  cleanup();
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

function readP1Reveal(): MatchState {
  const r1 = forceRound(fresh(), 'STRIKE', 'CHARGE');
  return revealOf('STRIKE', 'GUARD', r1);
}

function clashReveal(): MatchState {
  return revealOf('GUARD', 'GUARD');
}

const normalize = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();
const compact = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, '');
const childTexts = (element: Element): string[] => Array.from(element.children).map((child) => normalize(child.textContent));

/* -------------------------------------------------------------------------- */
/*                               Reveal banner                                */
/* -------------------------------------------------------------------------- */

describe('RevealBanner', () => {
  it('renders a READ banner as exactly three direct children: READ!, the verb line and +2', () => {
    const plan = getRevealPlan(atElapsed(readP1Reveal(), requireTellMs('READ')));
    const { container } = render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'read');
    expect(banner).toHaveAttribute('role', 'group');
    expect(banner).toHaveAttribute('aria-label', 'READ! GUARD blocks STRIKE +2');
    expect(banner.childElementCount).toBe(3);
    expect(banner.children).toHaveLength(3);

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

    const points = screen.getByTestId('banner-points');
    expect(points).toBe(banner.children[2]);
    expect(normalize(points.textContent)).toBe('+2');

    // No other visible text anywhere in the banner.
    expect(childTexts(banner)).toEqual(['READ!', 'GUARD blocks STRIKE', '+2']);
    expect(childTexts(banner).join(' ')).toBe('READ! GUARD blocks STRIKE +2');
    expect(compact(banner.textContent)).toBe('READ!GUARDblocksSTRIKE+2');
    expect(compact(container.textContent)).toBe('READ!GUARDblocksSTRIKE+2');
  });

  it('renders a TELL banner with TELL!, the verb line and +2', () => {
    const plan = getRevealPlan(atElapsed(tellReveal(), requireTellMs('TELL')));
    render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'tell');
    expect(banner.childElementCount).toBe(3);
    expect(banner).toHaveAttribute('aria-label', 'TELL! STRIKE interrupts CHARGE +2');
    expect(childTexts(banner)).toEqual(['TELL!', 'STRIKE interrupts CHARGE', '+2']);
    expect(childTexts(banner).join(' ')).toBe('TELL! STRIKE interrupts CHARGE +2');
    expect(normalize(screen.getByTestId('banner-headline').textContent)).toBe('TELL!');
    expect(normalize(screen.getByTestId('banner-verb').textContent)).toBe('STRIKE interrupts CHARGE');
    expect(screen.getByTestId('banner-verb').textContent).toContain('interrupts');
    expect(normalize(screen.getByTestId('banner-points').textContent)).toBe('+2');
  });

  it('renders a WIN ribbon with the winner name and verb, and no points badge', () => {
    const plan = getRevealPlan(atElapsed(revealOf('STRIKE', 'CHARGE'), requireTellMs('WIN')));
    render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'win');
    expect(banner).toHaveAttribute('aria-label', 'NIMBUS +1 STRIKE interrupts CHARGE');
    expect(normalize(screen.getByTestId('banner-headline').textContent)).toBe('NIMBUS +1');
    expect(normalize(screen.getByTestId('banner-verb').textContent)).toBe('STRIKE interrupts CHARGE');
    expect(banner.textContent).toContain('STRIKE interrupts CHARGE');
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
  });

  it('renders a CLASH banner with the same-move line and no points badge', () => {
    const plan = getRevealPlan(atElapsed(clashReveal(), T.CLASH.releaseEndMs));
    render(<RevealBanner plan={plan} />);

    const banner = screen.getByTestId('reveal-banner');
    expect(banner).toHaveAttribute('data-outcome', 'clash');
    expect(banner).toHaveAttribute('aria-label', 'CLASH! Same move, no points');
    expect(normalize(screen.getByTestId('banner-headline').textContent)).toBe('CLASH!');
    expect(normalize(screen.getByTestId('banner-verb').textContent)).toBe('Same move · no points');
    expect(childTexts(banner).join(' ')).toBe('CLASH! Same move · no points');
    expect(compact(banner.textContent)).toBe('CLASH!Samemove·nopoints');
    expect(screen.queryByTestId('banner-points')).not.toBeInTheDocument();
  });

  it('renders nothing for an inactive plan', () => {
    const choose = fresh();
    const { container } = render(<RevealBanner plan={getRevealPlan(choose)} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('reveal-banner')).not.toBeInTheDocument();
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

  it('renders the move prop for strike, charge and guard only', () => {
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
        expect(props[0]).toHaveClass(`pd-prop--${action.toLowerCase()}`);
        expect(container.querySelector(`[data-prop="${action}"]`)).not.toBeNull();
        expect(screen.getByRole('img', { name: `${name} plays ${action}` })).toBeInTheDocument();
        unmount();
      }
      for (const pose of ['idle', 'locked', 'hit', 'win', 'lost'] as const) {
        const { container, unmount } = render(<Fighter side={side} pose={pose} />);
        expect(container.querySelector('[data-prop]')).toBeNull();
        expect(container.innerHTML).not.toContain('data-prop');
        unmount();
      }
    }
  });

  it('sets data-face for every pose and only uses X eyes for lost', () => {
    const poses: FighterPose[] = ['idle', 'locked', 'strike', 'charge', 'guard', 'hit', 'win', 'lost'];
    for (const side of ['p1', 'p2'] as const) {
      for (const pose of poses) {
        const { container, unmount } = render(<Fighter side={side} pose={pose} />);
        const root = container.querySelector('.pd-fighter');
        expect(root).toHaveAttribute('data-pose', pose);
        expect(root).toHaveAttribute('data-face', faceForPose(pose));
        const hasX = container.querySelector('[data-face="x"]') !== null;
        expect(hasX).toBe(pose === 'lost');
        unmount();
      }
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

    expect(screen.getByTestId('lock-sign')).toBeInTheDocument();
    expect(screen.getByTestId('duel-band')).toHaveTextContent('LOCKED IN');
    expect(screen.queryByRole('img', { name: /STRIKE interrupts CHARGE/i })).not.toBeInTheDocument();
    for (const testId of [
      'pick-p1-STRIKE',
      'pick-p1-CHARGE',
      'pick-p1-GUARD',
      'pick-p2-STRIKE',
      'pick-p2-CHARGE',
      'pick-p2-GUARD',
    ]) {
      expect(screen.getByTestId(testId)).toBeDisabled();
    }
    fireEvent.pointerDown(screen.getByTestId('pick-p1-GUARD'));
    fireEvent.click(screen.getByTestId('pick-p2-STRIKE'), { detail: 0 });
    expect(onPick).not.toHaveBeenCalled();
  });

  it('shows the reveal banner once the impact lands', () => {
    const win = revealOf('STRIKE', 'CHARGE');

    const before = getRevealPlan(atElapsed(win, T.WIN.impactMs - 1));
    const first = render(<DuelBand started phase="reveal" plan={before} onPick={vi.fn()} />);
    expect(screen.getByTestId('duel-band')).toHaveAttribute('data-kind', 'win');
    expect(screen.queryByTestId('reveal-banner')).not.toBeInTheDocument();
    first.unmount();

    const after = getRevealPlan(atElapsed(win, T.WIN.impactMs));
    render(<DuelBand started phase="reveal" plan={after} onPick={vi.fn()} />);
    expect(screen.getByTestId('reveal-banner')).toHaveAttribute('data-outcome', 'win');
    expect(screen.getByTestId('banner-headline')).toHaveTextContent('NIMBUS +1');
  });
});
