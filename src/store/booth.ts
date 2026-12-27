import type { BoothStore } from './idb';
import {
  DEFAULT_SETTINGS,
  dayKey,
  initialsOr,
  normalizeSettings,
  sanitizeName,
  sanitizePin,
  sanitizeQueueName,
  type Crown,
  type MatchRecord,
  type Settings,
} from './types';
import type { RoundRecord } from '../game/types';
import type { StageResult } from '../game/ladder';

export const KV_KEYS = {
  settings: 'settings',
  crown: 'crown',
  queue: 'queue',
} as const;

export const MAX_QUEUE = 10;

/* --------------------------------- settings -------------------------------- */

export async function loadSettings(store: BoothStore): Promise<Settings> {
  try {
    return normalizeSettings(await store.getKV<unknown>(KV_KEYS.settings, DEFAULT_SETTINGS));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(store: BoothStore, next: Settings): Promise<Settings> {
  const clean = normalizeSettings(next);
  await store.setKV(KV_KEYS.settings, clean);
  return clean;
}

export function isValidPin(pin: string): boolean {
  return sanitizePin(pin) !== '';
}

/* ---------------------------------- crown ---------------------------------- */

export function normalizeCrown(value: unknown): Crown | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<Crown>;
  const name = sanitizeName(typeof raw.name === 'string' ? raw.name : '', 3);
  if (!name) return null;
  const reign = Math.max(1, Math.floor(Number(raw.reign) || 1));
  const since = Number.isFinite(Number(raw.since)) ? Number(raw.since) : Date.now();
  const side = raw.side === 1 || raw.side === 2 ? raw.side : undefined;
  return { name, reign, since, ...(side !== undefined ? { side } : {}) };
}

export async function loadCrown(store: BoothStore): Promise<Crown | null> {
  try {
    return normalizeCrown(await store.getKV<unknown>(KV_KEYS.crown, null));
  } catch {
    return null;
  }
}

/**
 * Same winner keeps the crown and extends the reign (the seat updates to the latest win);
 * a new winner takes it with reign 1 and the seat they won from.
 */
export function nextCrown(current: Crown | null, winnerName: string, now: number, winnerSide: 1 | 2 = 1): Crown {
  const name = sanitizeName(winnerName, 3) || 'P1';
  if (current && current.name === name) {
    return { name, reign: Math.max(1, current.reign) + 1, since: current.since, side: winnerSide };
  }
  return { name, reign: 1, since: now, side: winnerSide };
}

/* ---------------------------------- queue ---------------------------------- */

export function normalizeQueue(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeQueueName(item);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= MAX_QUEUE) break;
  }
  return out;
}

export async function loadQueue(store: BoothStore): Promise<string[]> {
  try {
    return normalizeQueue(await store.getKV<unknown>(KV_KEYS.queue, []));
  } catch {
    return [];
  }
}

export async function saveQueue(store: BoothStore, queue: string[]): Promise<string[]> {
  const clean = normalizeQueue(queue);
  await store.setKV(KV_KEYS.queue, clean);
  return clean;
}

export function queueAdd(queue: string[], rawName: string): string[] {
  const name = sanitizeQueueName(rawName);
  if (!name || queue.includes(name) || queue.length >= MAX_QUEUE) return queue;
  return [...queue, name];
}

export function queueRemoveAt(queue: string[], index: number): string[] {
  if (index < 0 || index >= queue.length) return queue;
  return queue.filter((_, i) => i !== index);
}

/* ------------------------------- match records ----------------------------- */

export function countRoundOutcomes(history: RoundRecord[]): { tells: number; reads: number } {
  let tells = 0;
  let reads = 0;
  for (const r of history) {
    if (r.outcome === 'TELL') tells += 1;
    else if (r.outcome === 'READ') reads += 1;
  }
  return { tells, reads };
}

export interface DuelRecordInput {
  history: RoundRecord[];
  scores: [number, number];
  /** 1 = P1, 2 = P2, 3 = draw. */
  winner: 0 | 1 | 2 | 3;
  winnerName: string;
  loserName: string;
  durationMs: number;
  now?: number;
}

export function buildDuelRecord(input: DuelRecordInput): MatchRecord {
  const now = input.now ?? Date.now();
  const isDraw = input.winner !== 1 && input.winner !== 2;
  const winnerSide: 0 | 1 | 2 = isDraw ? 0 : (input.winner as 1 | 2);
  const fallbackWinner = winnerSide === 2 ? 'P2' : 'P1';
  const fallbackLoser = winnerSide === 2 ? 'P1' : 'P2';
  const { tells, reads } = countRoundOutcomes(input.history);
  return {
    mode: 'duel',
    createdAt: now,
    dayKey: dayKey(now),
    winnerName: isDraw ? 'DRAW' : initialsOr(input.winnerName, fallbackWinner),
    loserName: isDraw ? 'DRAW' : initialsOr(input.loserName, fallbackLoser),
    winnerSide,
    scores: [input.scores[0], input.scores[1]],
    rounds: input.history.length,
    tells,
    reads,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  };
}

export interface LadderRecordInput {
  name: string;
  stageResults: StageResult[];
  cleared: number;
  totalMs: number;
  rounds: number;
  now?: number;
}

/** Ladder runs that cleared at least one stage are recorded; failed 0-stage runs are not. */
export function buildLadderRecord(input: LadderRecordInput): MatchRecord | null {
  if (input.cleared < 1) return null;
  const now = input.now ?? Date.now();
  const stageTells = 0;
  const stageReads = 0;
  return {
    mode: 'ladder',
    createdAt: now,
    dayKey: dayKey(now),
    winnerName: initialsOr(input.name, 'YOU'),
    loserName: 'LADDER',
    winnerSide: 1,
    scores: [input.cleared, 0],
    rounds: Math.max(0, input.rounds),
    tells: stageTells,
    reads: stageReads,
    durationMs: Math.max(0, Math.round(input.totalMs)),
    stagesCleared: input.cleared,
    stageResults: input.stageResults.map((s) => ({ ...s })),
  };
}

export interface RecordDuelResult {
  match: MatchRecord;
  crown: Crown | null;
}

/** Persist a duel, update the Crown (unless a draw), and return both. */
export async function recordDuel(
  store: BoothStore,
  input: DuelRecordInput & { currentCrown: Crown | null },
): Promise<RecordDuelResult> {
  const record = buildDuelRecord(input);
  const saved = await store.addMatch(record);
  if (record.winnerSide === 0) {
    return { match: saved, crown: input.currentCrown };
  }
  const crown = nextCrown(
    input.currentCrown,
    record.winnerName,
    record.createdAt,
    record.winnerSide === 2 ? 2 : 1,
  );
  await store.setKV(KV_KEYS.crown, crown);
  return { match: saved, crown };
}

export async function recordLadder(
  store: BoothStore,
  input: LadderRecordInput,
): Promise<MatchRecord | null> {
  const record = buildLadderRecord(input);
  if (!record) return null;
  return store.addMatch(record);
}

/* ----------------------------------- CSV ----------------------------------- */

/** Prefix cells that a spreadsheet would treat as formulas. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const CSV_HEADER = [
  'id',
  'mode',
  'createdAtISO',
  'dayKey',
  'winnerName',
  'loserName',
  'winnerSide',
  'scoreP1',
  'scoreP2',
  'rounds',
  'tells',
  'reads',
  'durationMs',
  'stagesCleared',
] as const;

export function matchesToCsv(matches: MatchRecord[]): string {
  const lines: string[] = [CSV_HEADER.join(',')];
  for (const m of matches) {
    lines.push(
      [
        m.id ?? '',
        m.mode,
        new Date(m.createdAt).toISOString(),
        m.dayKey,
        m.winnerName,
        m.loserName,
        m.winnerSide,
        m.scores[0],
        m.scores[1],
        m.rounds,
        m.tells,
        m.reads,
        m.durationMs,
        m.stagesCleared ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function csvFilename(now: number = Date.now()): string {
  return `tell-booth-matches-${dayKey(now)}.csv`;
}

/** Digits-only input for PIN fields (does not enforce a minimum length while typing). */
export function sanitizePinInput(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[^0-9]/g, '').slice(0, 8);
}
