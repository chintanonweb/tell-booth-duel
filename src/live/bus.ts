import type { Action, MatchState, Phase, RoundOutcome } from '../game/types';
import { timeLeftMs } from '../game/engine';

/** Public snapshot of the last resolved round. Contains no unrevealed choices. */
export interface LiveOutcome {
  p1: Action;
  p2: Action;
  outcome: RoundOutcome;
  winner: 0 | 1 | 2;
  points: [number, number];
  round: number;
  /** The armed move(s) standing before this round was played. Public once the round is revealed. */
  armedBefore: [Action | null, Action | null];
}

/** Everything the spectator board may show. Built from an engine state; never includes unrevealed choices. */
export interface LiveMatch {
  active: true;
  mode: 'duel' | 'ladder';
  p1Label: string;
  p2Label: string;
  stageLabel?: string;
  stageIndex?: number;
  target: number;
  scores: [number, number];
  round: number;
  phase: Phase;
  timeLeftMs: number;
  /** Public reveal timing only (ms left in the reveal window); never a choice. */
  revealLeftMs: number;
  sudden: boolean;
  armed: [Action | null, Action | null];
  lastOutcome: LiveOutcome | null;
}

export interface LiveLabels {
  p1: string;
  p2: string;
  stageLabel?: string;
  stageIndex?: number;
}

export type LiveMessage =
  | { type: 'live'; mid: string; ts: number; payload: LiveMatch | null }
  | { type: 'db-changed'; mid: string; ts: number }
  | { type: 'settings-changed'; mid: string; ts: number }
  | { type: 'queue-changed'; mid: string; ts: number };

export type LiveMessageInput =
  | { type: 'live'; payload: LiveMatch | null }
  | { type: 'db-changed' }
  | { type: 'settings-changed' }
  | { type: 'queue-changed' };

export type LiveListener = (message: LiveMessage) => void;

export interface LiveBus {
  post(message: LiveMessageInput): void;
  subscribe(listener: LiveListener): () => void;
  close(): void;
}

export const LIVE_CHANNEL = 'tell-booth-live';
export const LIVE_STORAGE_KEY = 'tell-booth-live-msg';
export const LIVE_HEARTBEAT_MS = 250;
export const LIVE_STALE_MS = 2500;

/** Snapshot the public part of an engine state. Never reads `choices` or `auto`. */
export function buildLiveMatch(state: MatchState, labels: LiveLabels): LiveMatch {
  const rec = state.lastOutcome;
  return {
    active: true,
    mode: state.config.mode,
    p1Label: labels.p1,
    p2Label: labels.p2,
    ...(labels.stageLabel !== undefined ? { stageLabel: labels.stageLabel } : {}),
    ...(labels.stageIndex !== undefined ? { stageIndex: labels.stageIndex } : {}),
    target: state.config.target,
    scores: [state.scores[0], state.scores[1]],
    round: state.round,
    phase: state.phase,
    timeLeftMs: timeLeftMs(state),
    revealLeftMs: state.revealLeftMs,
    sudden: state.sudden,
    armed: [state.armed[0], state.armed[1]],
    lastOutcome: rec
      ? {
          p1: rec.p1,
          p2: rec.p2,
          outcome: rec.outcome,
          winner: rec.winner,
          points: [rec.points[0], rec.points[1]],
          round: rec.round,
          armedBefore: [rec.armedBefore[0], rec.armedBefore[1]],
        }
      : null,
  };
}

let midCounter = 0;
function nextMid(): string {
  midCounter += 1;
  return `${Date.now().toString(36)}-${midCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Validate an untrusted message shape (from BroadcastChannel or storage). */
export function isLiveMessage(value: unknown): value is LiveMessage {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (typeof v.mid !== 'string' || typeof v.ts !== 'number') return false;
  return v.type === 'live' || v.type === 'db-changed' || v.type === 'settings-changed' || v.type === 'queue-changed';
}

export function parseLiveMessage(raw: unknown): LiveMessage | null {
  try {
    const value = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
    return isLiveMessage(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Cross-window bus for the same origin and browser profile.
 * Sends on BroadcastChannel when available and mirrors to localStorage so either
 * transport can deliver the message; subscribers de-duplicate by message id.
 * Works with no network and no server.
 */
export function createLiveBus(): LiveBus {
  const listeners = new Set<LiveListener>();
  const seen: string[] = [];
  const seenSet = new Set<string>();
  let channel: BroadcastChannel | null = null;

  const remember = (mid: string): boolean => {
    if (seenSet.has(mid)) return false;
    seenSet.add(mid);
    seen.push(mid);
    if (seen.length > 200) {
      const old = seen.shift();
      if (old) seenSet.delete(old);
    }
    return true;
  };

  const notify = (raw: unknown) => {
    const msg = parseLiveMessage(raw);
    if (!msg) return;
    if (!remember(msg.mid)) return;
    for (const listener of listeners) {
      try {
        listener(msg);
      } catch {
        /* a broken subscriber must not break the bus */
      }
    }
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key === LIVE_STORAGE_KEY && event.newValue) notify(event.newValue);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(LIVE_CHANNEL);
      channel.onmessage = (event) => notify(event.data);
    } catch {
      channel = null;
    }
  }

  return {
    post(input) {
      const message = { ...input, mid: nextMid(), ts: Date.now() } as LiveMessage;
      // Do not remember our own message: listeners in this tab are not notified by BC or storage events.
      if (channel) {
        try {
          channel.postMessage(message);
        } catch {
          /* fall through to storage */
        }
      }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(message));
        }
      } catch {
        /* storage may be blocked; BroadcastChannel may still work */
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      listeners.clear();
      if (channel) {
        try {
          channel.close();
        } catch {
          /* ignore */
        }
        channel = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    },
  };
}

let sharedBus: LiveBus | null = null;

/** One shared bus per window/tab. Created lazily; never closed by components. */
export function getLiveBus(): LiveBus {
  if (!sharedBus) sharedBus = createLiveBus();
  return sharedBus;
}
