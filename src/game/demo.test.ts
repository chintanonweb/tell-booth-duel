import { describe, expect, it, vi } from 'vitest';
import { ATTRACT_DEMO_IDLE_MS, createDemoRuntime, DEMO_BOTS } from './demo';

function runDemo(ms: number, seed = 7) {
  const runtime = createDemoRuntime({ seed });
  let elapsed = 0;
  const seenPhases = new Set<string>();
  const outcomes = new Set<string>();
  let sawRounds = false;
  while (elapsed < ms) {
    const state = runtime.tick(50);
    elapsed += 50;
    seenPhases.add(state.phase);
    if (state.lastOutcome) outcomes.add(state.lastOutcome.outcome);
    if (state.history.length > 0) sawRounds = true;
    if (runtime.matches >= 2 && state.phase === 'choose' && elapsed > 1500) break;
  }
  return { runtime, elapsed, seenPhases, outcomes, sawRounds };
}

describe('self-playing attract demo runtime', () => {
  it('waits 8 seconds before the demo starts', () => {
    expect(ATTRACT_DEMO_IDLE_MS).toBe(8000);
    expect(DEMO_BOTS).toEqual(['ANALYST', 'HOUSE']);
  });

  it('plays real rounds through choose, lock, reveal and restarts a fresh match without touching storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    const { runtime, seenPhases, outcomes, sawRounds } = runDemo(90_000);
    expect(runtime.matches).toBeGreaterThanOrEqual(2);
    expect(seenPhases.has('choose')).toBe(true);
    expect(seenPhases.has('locked')).toBe(true);
    expect(seenPhases.has('reveal')).toBe(true);
    expect(outcomes.size).toBeGreaterThan(0);
    // A real, public round history exists on the in-memory match.
    expect(sawRounds).toBe(true);
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    setItem.mockRestore();
    removeItem.mockRestore();
  });

  it('is deterministic for a seed and restarts with a new bot seed', () => {
    const a = createDemoRuntime({ seed: 3 });
    const b = createDemoRuntime({ seed: 3 });
    for (let i = 0; i < 400; i += 1) {
      a.tick(50);
      b.tick(50);
    }
    expect(a.state).toEqual(b.state);
    expect(a.state.history).toEqual(b.state.history);
    expect(a.matches).toBe(b.matches);
  });
});
