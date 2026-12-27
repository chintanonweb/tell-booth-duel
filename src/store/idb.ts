import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { MatchRecord } from './types';

/**
 * Persistence contract for the booth. Two implementations exist:
 * IndexedDB (preferred) and an in-memory fallback when storage is unavailable
 * (private windows / locked-down kiosks). The ops console shows which is active.
 */
export interface BoothStore {
  readonly backend: 'indexeddb' | 'memory';
  addMatch(input: Omit<MatchRecord, 'id'>): Promise<MatchRecord>;
  /** All matches, oldest first. Filter by local day key when provided. */
  listMatches(dayKey?: string): Promise<MatchRecord[]>;
  /** Remove matches for one day, or everything when dayKey is undefined. */
  clearMatches(dayKey?: string): Promise<void>;
  getKV<T>(key: string, fallback: T): Promise<T>;
  setKV(key: string, value: unknown): Promise<void>;
}

interface BoothDB extends DBSchema {
  matches: {
    key: number;
    value: MatchRecord;
    indexes: { dayKey: string };
  };
  kv: {
    key: string;
    value: { key: string; value: unknown };
  };
}

export const DB_NAME = 'tell-booth';
export const DB_VERSION = 1;

function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      /* fall through to JSON copy */
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/* ------------------------------ memory store ------------------------------ */

export function createMemoryStore(initial?: Omit<MatchRecord, 'id'>[]): BoothStore {
  let nextId = 1;
  let matches: MatchRecord[] = (initial ?? []).map((m) => ({ ...clone(m), id: nextId++ }));
  const kv = new Map<string, unknown>();
  return {
    backend: 'memory',
    async addMatch(input) {
      const record: MatchRecord = { ...clone(input), id: nextId++ };
      matches.push(record);
      return clone(record);
    },
    async listMatches(dayKey) {
      const filtered = dayKey ? matches.filter((m) => m.dayKey === dayKey) : matches;
      return clone(filtered);
    },
    async clearMatches(dayKey) {
      matches = dayKey ? matches.filter((m) => m.dayKey !== dayKey) : [];
    },
    async getKV<T>(key: string, fallback: T): Promise<T> {
      return kv.has(key) ? (clone(kv.get(key)) as T) : clone(fallback);
    },
    async setKV(key, value) {
      kv.set(key, clone(value));
    },
  };
}

/* ----------------------------- indexeddb store ---------------------------- */

class IdbStore implements BoothStore {
  readonly backend = 'indexeddb' as const;
  private readonly dbp: Promise<IDBPDatabase<BoothDB>>;

  constructor(dbName: string) {
    this.dbp = openDB<BoothDB>(dbName, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('matches')) {
          const store = db.createObjectStore('matches', { keyPath: 'id', autoIncrement: true });
          store.createIndex('dayKey', 'dayKey');
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' });
        }
      },
    });
  }

  async addMatch(input: Omit<MatchRecord, 'id'>): Promise<MatchRecord> {
    const db = await this.dbp;
    const record = { ...clone(input) } as MatchRecord;
    // Never let a caller-provided id override IndexedDB's autoIncrement key.
    delete record.id;
    const key = await db.add('matches', record);
    return { ...clone(record), id: Number(key) };
  }

  async listMatches(dayKey?: string): Promise<MatchRecord[]> {
    const db = await this.dbp;
    const all = dayKey
      ? await db.getAllFromIndex('matches', 'dayKey', dayKey)
      : await db.getAll('matches');
    return all
      .slice()
      .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || (a.id ?? 0) - (b.id ?? 0))
      .map((m) => clone(m));
  }

  async clearMatches(dayKey?: string): Promise<void> {
    const db = await this.dbp;
    if (dayKey === undefined) {
      await db.clear('matches');
      return;
    }
    const tx = db.transaction('matches', 'readwrite');
    const store = tx.objectStore('matches');
    let cursor = await store.openCursor();
    while (cursor) {
      if (cursor.value.dayKey === dayKey) await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
  }

  async getKV<T>(key: string, fallback: T): Promise<T> {
    const db = await this.dbp;
    const row = await db.get('kv', key);
    return row === undefined ? clone(fallback) : (clone(row.value) as T);
  }

  async setKV(key: string, value: unknown): Promise<void> {
    const db = await this.dbp;
    await db.put('kv', { key, value: clone(value) });
  }
}

/**
 * Open the IndexedDB store, falling back to an in-memory store if IndexedDB is missing,
 * blocked, or fails to open. Never rejects.
 */
export async function openBoothStore(dbName: string = DB_NAME): Promise<BoothStore> {
  try {
    if (typeof indexedDB === 'undefined') return createMemoryStore();
    const store = new IdbStore(dbName);
    // Probe the open so a failure surfaces here, not on first save.
    const db = await Promise.race([
      store['dbp'],
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('IndexedDB open timeout')), 2500)),
    ]);
    if (!db) return createMemoryStore();
    return store;
  } catch {
    return createMemoryStore();
  }
}
