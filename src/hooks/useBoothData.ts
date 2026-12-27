import { useCallback, useEffect, useRef, useState } from 'react';
import { openBoothStore, type BoothStore } from '../store/idb';
import { loadCrown, loadQueue, loadSettings, saveQueue, saveSettings } from '../store/booth';
import { DEFAULT_SETTINGS, type Crown, type MatchRecord, type Settings } from '../store/types';
import { getLiveBus, type LiveBus } from '../live/bus';

export interface BoothDataApi {
  ready: boolean;
  store: BoothStore | null;
  backend: 'indexeddb' | 'memory' | null;
  bus: LiveBus;
  settings: Settings;
  crown: Crown | null;
  queue: string[];
  matches: MatchRecord[];
  /** Re-read everything from the store and refresh the UI. */
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<Settings | null>;
  updateQueue: (next: string[]) => Promise<string[]>;
  updateCrown: (next: Crown | null) => Promise<void>;
}

const POLL_MS = 2000;

function sameSnapshot(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Shared booth data for the game, board and ops screens. Opens IndexedDB (or the memory fallback
 * when storage is blocked), loads settings/crown/queue/matches, and stays in sync across windows
 * via the live bus, focus/visibility events, and a gentle two-second poll as a safety net.
 */
export function useBoothData(): BoothDataApi {
  const [ready, setReady] = useState(false);
  const [store, setStore] = useState<BoothStore | null>(null);
  const [backend, setBackend] = useState<'indexeddb' | 'memory' | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [crown, setCrown] = useState<Crown | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);

  const mountedRef = useRef(true);
  const storeRef = useRef<BoothStore | null>(null);
  const settingsRef = useRef(settings);
  const queueRef = useRef(queue);
  const refreshSeq = useRef(0);
  settingsRef.current = settings;
  queueRef.current = queue;
  const bus = getLiveBus();

  const applySnapshot = useCallback(async (s: BoothStore): Promise<void> => {
    const token = ++refreshSeq.current;
    try {
      const [nextSettings, nextCrown, nextQueue, nextMatches] = await Promise.all([
        loadSettings(s),
        loadCrown(s),
        loadQueue(s),
        s.listMatches(),
      ]);
      if (!mountedRef.current || token !== refreshSeq.current) return;
      settingsRef.current = nextSettings;
      queueRef.current = nextQueue;
      // Keep previous object identities when nothing changed. Otherwise, the 2 s poll would hand every
      // consumer fresh objects and reset effects/timers that depend on them (e.g. the idle auto-save).
      setSettings((prev) => (sameSnapshot(prev, nextSettings) ? prev : nextSettings));
      setCrown((prev) => (sameSnapshot(prev, nextCrown) ? prev : nextCrown));
      setQueue((prev) => (sameSnapshot(prev, nextQueue) ? prev : nextQueue));
      setMatches((prev) => (sameSnapshot(prev, nextMatches) ? prev : nextMatches));
    } catch {
      /* transient storage errors must never blank the booth UI */
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let disposed = false;

    (async () => {
      const opened = await openBoothStore();
      if (disposed || !mountedRef.current) return;
      storeRef.current = opened;
      setStore(opened);
      setBackend(opened.backend);
      await applySnapshot(opened);
      if (!disposed && mountedRef.current) setReady(true);
    })();

    const unsubscribe = bus.subscribe((msg) => {
      if (msg.type === 'live') return;
      const s = storeRef.current;
      if (s) void applySnapshot(s);
    });

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      const s = storeRef.current;
      if (s) void applySnapshot(s);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const s = storeRef.current;
      if (s) void applySnapshot(s);
    }, POLL_MS);

    return () => {
      disposed = true;
      mountedRef.current = false;
      refreshSeq.current += 1;
      unsubscribe();
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(timer);
    };
  }, [applySnapshot, bus]);

  const refresh = useCallback(async () => {
    const s = storeRef.current;
    if (s) await applySnapshot(s);
  }, [applySnapshot]);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>): Promise<Settings | null> => {
      const s = storeRef.current;
      if (!s) return null;
      const next = await saveSettings(s, { ...settingsRef.current, ...patch });
      settingsRef.current = next;
      if (mountedRef.current) setSettings(next);
      bus.post({ type: 'settings-changed' });
      return next;
    },
    [bus],
  );

  const updateQueue = useCallback(
    async (nextQueue: string[]): Promise<string[]> => {
      const s = storeRef.current;
      if (!s) return queueRef.current;
      const clean = await saveQueue(s, nextQueue);
      queueRef.current = clean;
      if (mountedRef.current) setQueue(clean);
      bus.post({ type: 'queue-changed' });
      return clean;
    },
    [bus],
  );

  const updateCrown = useCallback(
    async (next: Crown | null): Promise<void> => {
      const s = storeRef.current;
      if (!s) return;
      await s.setKV('crown', next);
      if (mountedRef.current) setCrown(next);
      bus.post({ type: 'db-changed' });
    },
    [bus],
  );

  return {
    ready,
    store,
    backend,
    bus,
    settings,
    crown,
    queue,
    matches,
    refresh,
    updateSettings,
    updateQueue,
    updateCrown,
  };
}
