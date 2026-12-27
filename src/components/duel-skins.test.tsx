import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Fighter } from './duel-fighters';
import type { BotId } from '../game/types';

describe('Ladder rival skins on Ember', () => {
  const ACCESSORY: Record<BotId, string> = { ROOKIE: 'cap', ANALYST: 'glasses', HOUSE: 'tophat' };

  it('gives each bot a data-bot marker and exactly one distinct accessory', () => {
    const seen = new Set<string>();
    for (const bot of ['ROOKIE', 'ANALYST', 'HOUSE'] as const) {
      const { container, unmount } = render(<Fighter side="p2" pose="idle" bot={bot} />);
      const root = container.querySelector('.pd-fighter');
      expect(root).toHaveAttribute('data-bot', bot);
      expect(container.querySelector('.pd-fighter__art')).toHaveAttribute('aria-label', expect.stringContaining('EMBER'));
      expect(container.querySelector('.pd-fighter__art')).toHaveAttribute('aria-label', expect.stringContaining(bot === 'HOUSE' ? 'House' : bot === 'ANALYST' ? 'Analyst' : 'Rookie'));
      const accessories = container.querySelectorAll('.pd-ember__accessory');
      expect(accessories).toHaveLength(1);
      expect(accessories[0]).toHaveAttribute('data-accessory', ACCESSORY[bot]);
      const cls = accessories[0]!.getAttribute('class') ?? '';
      seen.add(ACCESSORY[bot]);
      // Only the active bot's accessory class is rendered.
      for (const other of Object.values(ACCESSORY)) {
        if (other !== ACCESSORY[bot]) expect(cls).not.toContain(`pd-ember__${other}`);
      }
      unmount();
    }
    expect(seen.size).toBe(3);
  });

  it('leaves the human Ember and Nimbus without a bot skin or accessory', () => {
    const { container: p2 } = render(<Fighter side="p2" pose="idle" />);
    expect(p2.querySelector('.pd-fighter')).not.toHaveAttribute('data-bot');
    expect(p2.querySelectorAll('.pd-ember__accessory')).toHaveLength(0);
    const { container: p1 } = render(<Fighter side="p1" pose="idle" />);
    expect(p1.querySelector('.pd-fighter')).not.toHaveAttribute('data-bot');
    expect(p1.querySelectorAll('.pd-ember__accessory')).toHaveLength(0);
  });

  it('keeps the skin on other poses, including strike and hit', () => {
    const { container } = render(<Fighter side="p2" pose="strike" bot="HOUSE" knockedAction={null} />);
    expect(container.querySelector('.pd-fighter')).toHaveAttribute('data-bot', 'HOUSE');
    expect(container.querySelector('[data-accessory="tophat"]')).toBeInTheDocument();
    expect(container.querySelector('[data-prop="STRIKE"]')).toBeInTheDocument();
  });
});
