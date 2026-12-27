import type { StageResult } from '../game/ladder';

export type GameMode = 'duel' | 'ladder';

export interface MatchRecord {
  /** Assigned by IndexedDB; absent before save. */
  id?: number;
  mode: GameMode;
  /** Epoch milliseconds when saved. */
  createdAt: number;
  /** Local date YYYY-MM-DD used for daily leaderboards. */
  dayKey: string;
  /** Display name of the winner (sanitized initials); 'DRAW' for a drawn duel. */
  winnerName: string;
  /** Display name of the rival (duel) or 'THE HOUSE' style bot label (ladder). */
  loserName: string;
  /** 1 = P1 won, 2 = P2 won, 0 = draw. */
  winnerSide: 0 | 1 | 2;
  scores: [number, number];
  rounds: number;
  tells: number;
  reads: number;
  durationMs: number;
  /** Ladder only: 0..3 stages cleared. */
  stagesCleared?: number;
  /** Ladder only: result of each stage played. */
  stageResults?: StageResult[];
}

export interface Crown {
  name: string;
  /** Consecutive duel wins by this champion. */
  reign: number;
  /** Epoch ms of the first win of the current reign. */
  since: number;
  /** Seat the champion last won from: 1 = Player 1 / NIMBUS, 2 = Player 2 / EMBER. Absent on older stored crowns. */
  side?: 1 | 2;
}

/** Seat whose character represents the champion: 2 when the last win came as Player 2 (EMBER), else 1 (NIMBUS). */
export function championSide(crown: Crown | null): 1 | 2 {
  return crown?.side === 2 ? 2 : 1;
}

export type DuelSeconds = 30 | 45 | 60;
export type BoardRange = 'today' | 'all';

export interface Settings {
  /** Operator PIN for ?screen=ops. Local gate only, not cryptographic security. */
  pin: string;
  sound: boolean;
  /** Auto-save + return to attract when a result screen is left idle. */
  boothAutoReset: boolean;
  duelSeconds: DuelSeconds;
  boardRange: BoardRange;
}

export const DEFAULT_SETTINGS: Settings = {
  pin: '9000',
  sound: true,
  boothAutoReset: true,
  duelSeconds: 45,
  boardRange: 'today',
};

/** Local date key, e.g. 2026-12-27. Uses the device timezone (event-local day). */
export function dayKey(ts: number = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Keep A-Z and 0-9 only, uppercase, max `max` chars. Never throws. */
export function sanitizeName(input: string | null | undefined, max = 3): string {
  return (input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, max);
}

/** Initials for a leaderboard. Falls back when empty. */
export function initialsOr(input: string | null | undefined, fallback: string): string {
  return sanitizeName(input, 3) || fallback;
}

/** Queue names allow a single space between words, uppercase, max 10 chars. */
export function sanitizeQueueName(input: string | null | undefined): string {
  return (input ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 10);
}

export function sanitizePin(input: string | null | undefined): string {
  const digits = (input ?? '').replace(/[^0-9]/g, '').slice(0, 8);
  return digits.length >= 4 ? digits : '';
}

export function clampDuelSeconds(value: unknown): DuelSeconds {
  return value === 30 || value === 60 ? value : value === 45 ? 45 : 45;
}

export function normalizeSettings(value: unknown): Settings {
  const raw = (value ?? {}) as Partial<Settings>;
  return {
    pin: sanitizePin(raw.pin) || DEFAULT_SETTINGS.pin,
    sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULT_SETTINGS.sound,
    boothAutoReset:
      typeof raw.boothAutoReset === 'boolean' ? raw.boothAutoReset : DEFAULT_SETTINGS.boothAutoReset,
    duelSeconds: clampDuelSeconds(raw.duelSeconds),
    boardRange: raw.boardRange === 'all' ? 'all' : 'today',
  };
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

export function formatShortDate(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
