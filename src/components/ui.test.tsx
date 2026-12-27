import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ActionPad, Arena, PlayerPanel, ScorePips, TellBadge } from './game-ui';
import { RulesModal, RulesStrip } from './rules';
import { AttractScreen } from '../screens/AttractScreen';
import { ModeScreen } from '../screens/ModeScreen';
import { createMatch, duelConfig, selectAction, stepMatch } from '../game/engine';
import { DEFAULT_SETTINGS, type Settings } from '../store/types';

afterEach(() => {
  vi.useRealTimers();
});

describe('ScorePips, TellBadge, PlayerPanel', () => {
  it('exposes score pips with an accessible label', () => {
    render(<ScorePips score={3} target={5} tone="p1" />);
    expect(screen.getByRole('img', { name: '3 of 5 points' })).toBeInTheDocument();
  });

  it('announces an armed TELL clearly', () => {
    render(<TellBadge action="GUARD" />);
    const badge = screen.getByTestId('tell-badge');
    expect(badge).toHaveTextContent('GUARD');
    expect(badge).toHaveAttribute('aria-label', 'Tell armed: repeat GUARD for double points');
  });

  it('shows locked/thinking/choosing states without exposing a move', () => {
    const base = {
      side: 'left' as const,
      label: 'PLAYER 1',
      tone: 'p1' as const,
      score: 2,
      target: 5,
      armed: null,
      lastActions: ['STRIKE', null, null] as Array<'STRIKE' | 'CHARGE' | 'GUARD' | null>,
    };
    const { rerender } = render(<PlayerPanel {...base} status="choose" />);
    expect(screen.getByTestId('status-choose')).toHaveTextContent('CHOOSING');
    rerender(<PlayerPanel {...base} status="locked" />);
    expect(screen.getByTestId('status-locked')).toHaveTextContent('LOCKED');
    rerender(<PlayerPanel {...base} status="thinking" />);
    expect(screen.getByTestId('status-thinking')).toHaveTextContent('THINKING');
    rerender(<PlayerPanel {...base} status="reveal" />);
    expect(screen.queryByTestId('status-locked')).not.toBeInTheDocument();
    rerender(<PlayerPanel {...base} side="right" tone="p2" status="waiting" bot="HOUSE" label="THE HOUSE" armed="STRIKE" score={4} />);
    expect(screen.getByTestId('tell-badge')).toHaveTextContent('STRIKE');
    expect(screen.getByTestId('pips-p2')).toHaveAttribute('aria-label', '4 of 5 points');
  });
});

describe('ActionPad', () => {
  it('fires onPick on pointer down and on keyboard activation, but not when disabled', () => {
    const onPick = vi.fn();
    const hints = { STRIKE: 'A', CHARGE: 'S', GUARD: 'D' } as const;
    const { rerender } = render(<ActionPad ownerLabel="Player 1" tone="p1" hints={hints} onPick={onPick} disabled={false} prefix="p1" />);
    fireEvent.pointerDown(screen.getByTestId('pick-p1-STRIKE'));
    expect(onPick).toHaveBeenCalledWith('STRIKE');
    // A pointer-originated click (detail > 0) must not double-fire.
    fireEvent.click(screen.getByTestId('pick-p1-STRIKE'), { detail: 1 });
    expect(onPick).toHaveBeenCalledTimes(1);
    // Keyboard activation produces a click with detail 0.
    fireEvent.click(screen.getByTestId('pick-p1-CHARGE'), { detail: 0 });
    expect(onPick).toHaveBeenLastCalledWith('CHARGE');
    expect(screen.getByTestId('pick-p1-GUARD')).toHaveAccessibleName('Player 1: choose GUARD (D)');

    rerender(<ActionPad ownerLabel="Player 1" tone="p1" hints={hints} onPick={onPick} disabled prefix="p1" />);
    fireEvent.pointerDown(screen.getByTestId('pick-p1-STRIKE'));
    fireEvent.click(screen.getByTestId('pick-p1-STRIKE'), { detail: 0 });
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('pick-p1-STRIKE')).toBeDisabled();
  });
});

describe('Arena public rendering', () => {
  const cfg = { ...duelConfig(45), target: 5, chooseMsByRound: [2000], lockBeatMs: 100, revealMs: 500 };

  it('renders the choose prompt without any unrevealed pick', () => {
    let s = createMatch(cfg);
    const { container, rerender } = render(<Arena state={s} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    const before = container.textContent;
    s = selectAction(s, 0, 'GUARD'); // only P1 has picked
    rerender(<Arena state={s} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    expect(container.textContent).toBe(before);
    expect(screen.queryByTestId('reveal-left')).not.toBeInTheDocument();
    expect(screen.queryByTestId('callout')).not.toBeInTheDocument();
    expect(screen.getByText('CHOOSE YOUR MOVE')).toBeInTheDocument();
  });

  it('shows only the locked state during the lock beat', () => {
    let s = createMatch(cfg);
    s = selectAction(s, 0, 'GUARD');
    s = selectAction(s, 1, 'STRIKE');
    expect(s.phase).toBe('locked');
    render(<Arena state={s} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    expect(screen.getByTestId('arena-locked')).toBeInTheDocument();
    expect(screen.queryByTestId('reveal-left')).not.toBeInTheDocument();
    expect(screen.queryByTestId('callout')).not.toBeInTheDocument();
  });

  it('reveals both actions, the winner and the callout', () => {
    let s = createMatch(cfg);
    s = selectAction(s, 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    s = stepMatch(s, 100);
    expect(s.phase).toBe('reveal');
    render(<Arena state={s} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    expect(screen.getByTestId('reveal-left')).toHaveAttribute('data-action', 'STRIKE');
    expect(screen.getByTestId('reveal-right')).toHaveAttribute('data-action', 'CHARGE');
    expect(screen.getByTestId('reveal-left')).toHaveAttribute('data-state', 'winner');
    expect(screen.getByTestId('reveal-right')).toHaveAttribute('data-state', 'loser');
    expect(screen.getByTestId('callout')).toHaveTextContent('P1 takes the round');
    expect(screen.getByTestId('reveal-relation')).toHaveTextContent('STRIKE interrupts CHARGE');
  });

  it('labels READ and CLASH outcomes correctly', () => {
    let s = createMatch(cfg);
    s = selectAction(s, 0, 'STRIKE');
    s = selectAction(s, 1, 'CHARGE');
    s = stepMatch(s, 100 + 500); // reveal completes, P1 armed STRIKE, round 2
    s = selectAction(s, 0, 'STRIKE');
    s = selectAction(s, 1, 'GUARD');
    s = stepMatch(s, 100);
    const { unmount } = render(<Arena state={s} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    expect(screen.getByTestId('callout')).toHaveTextContent('READ! P2 caught the repeat');
    expect(screen.getByTestId('reveal-left')).toHaveAttribute('data-state', 'loser');
    expect(screen.getByTestId('reveal-right')).toHaveAttribute('data-state', 'winner');
    unmount();

    let c = createMatch(cfg);
    c = selectAction(c, 0, 'GUARD');
    c = selectAction(c, 1, 'GUARD');
    c = stepMatch(c, 100);
    render(<Arena state={c} p1Label="PLAYER 1" p2Label="PLAYER 2" />);
    expect(screen.getByTestId('callout')).toHaveTextContent('CLASH');
    expect(screen.getByTestId('reveal-left')).toHaveAttribute('data-state', 'tie');
  });
});

describe('RulesStrip and RulesModal', () => {
  it('describes the dominance cycle accessibly', () => {
    render(<RulesStrip />);
    expect(screen.getByRole('img', { name: /Strike interrupts Charge/i })).toBeInTheDocument();
  });

  it('renders a modal dialog, closes on Escape and on backdrop click', () => {
    const onClose = vi.fn();
    const { rerender } = render(<RulesModal open onClose={onClose} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Three moves. One tell.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close rules' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getByTestId('rules-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalledTimes(3);

    rerender(<RulesModal open={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('AttractScreen', () => {
  it('shows the Crown, top duelist and wires its actions', () => {
    const onStart = vi.fn();
    const onRules = vi.fn();
    const onToggleSound = vi.fn();
    render(
      <AttractScreen
        crown={{ name: 'ACE', reign: 3, since: Date.now(), side: 2 }}
        topDuelist={{ name: 'IVY', wins: 4, matches: 5, winRate: 0.8 }}
        onStart={onStart}
        onOpenRules={onRules}
        soundOn
        onToggleSound={onToggleSound}
      />,
    );
    expect(screen.getByTestId('wordmark')).toHaveTextContent('TELL');
    expect(screen.getByTestId('attract-crown')).toHaveTextContent('ACE');
    expect(screen.getByTestId('attract-crown')).toHaveTextContent('REIGN ×3');
    expect(screen.getByText('IVY')).toBeInTheDocument();
    // Staff links moved off the main attract screen (they live on Mode now; B/O shortcuts remain).
    expect(screen.queryByRole('button', { name: 'Board' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ops' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('start-button'));
    fireEvent.click(screen.getByRole('button', { name: 'Full rules' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mute sound' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onRules).toHaveBeenCalledTimes(1);
    expect(onToggleSound).toHaveBeenCalledTimes(1);
  });

  it('shows vacant states when there is no Crown or duelist yet', () => {
    render(
      <AttractScreen
        crown={null}
        topDuelist={null}
        onStart={() => {}}
        onOpenRules={() => {}}
        soundOn={false}
        onToggleSound={() => {}}
      />,
    );
    expect(screen.getByTestId('attract-crown')).toHaveTextContent('Vacant');
    expect(screen.getByText(/Nobody yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn sound on' })).toBeInTheDocument();
  });
});

describe('ModeScreen', () => {
  const settings: Settings = { ...DEFAULT_SETTINGS, boothAutoReset: true };

  it('starts a duel or ladder and goes back on demand', () => {
    const onDuel = vi.fn();
    const onLadder = vi.fn();
    const onBack = vi.fn();
    const onBoard = vi.fn();
    const onOps = vi.fn();
    render(
      <ModeScreen
        crown={null}
        settings={settings}
        onDuel={onDuel}
        onLadder={onLadder}
        onBack={onBack}
        onOpenRules={() => {}}
        onOpenBoard={onBoard}
        onOpenOps={onOps}
      />,
    );
    expect(screen.getByText('Two ways to play')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('mode-duel'));
    fireEvent.click(screen.getByTestId('mode-ladder'));
    fireEvent.click(screen.getByTestId('mode-back'));
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ops' }));
    expect(onDuel).toHaveBeenCalledTimes(1);
    expect(onLadder).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onBoard).toHaveBeenCalledTimes(1);
    expect(onOps).toHaveBeenCalledTimes(1);
  });

  it('auto-returns to attract after 25 s idle in booth mode, and activity resets the timer', () => {
    vi.useFakeTimers();
    const onBack = vi.fn();
    render(<ModeScreen crown={{ name: 'ACE', reign: 2, since: 1 }} settings={settings} onDuel={() => {}} onLadder={() => {}} onBack={onBack} onOpenRules={() => {}} />);
    act(() => vi.advanceTimersByTime(20_000));
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'x' });
    act(() => vi.advanceTimersByTime(20_000));
    expect(onBack).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5_001));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('does not auto-return when booth auto-reset is off', () => {
    vi.useFakeTimers();
    const onBack = vi.fn();
    render(<ModeScreen crown={null} settings={{ ...settings, boothAutoReset: false }} onDuel={() => {}} onLadder={() => {}} onBack={onBack} onOpenRules={() => {}} />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(onBack).not.toHaveBeenCalled();
  });
});
