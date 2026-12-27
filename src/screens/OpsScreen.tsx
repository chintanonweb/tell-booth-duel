import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useBoothData, type BoothDataApi } from '../hooks/useBoothData';
import { computeOpsStats, formatHour, recentMatches } from '../analytics/leaderboards';
import {
  csvFilename,
  isValidPin,
  matchesToCsv,
  queueAdd,
  queueRemoveAt,
  sanitizePinInput,
} from '../store/booth';
import {
  DEFAULT_SETTINGS,
  dayKey,
  formatDuration,
  formatShortDate,
  sanitizePin,
  sanitizeQueueName,
  type DuelSeconds,
  type MatchRecord,
  type Settings,
} from '../store/types';
import { downloadTextFile, formatSecs, openBoardWindow, screenUrl } from '../lib/misc';
import {
  BackIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  GearIcon,
  LockIcon,
  QueueIcon,
  RefreshIcon,
  ShieldAlertIcon,
  SparkleIcon,
  TrashIcon,
  TrophyIcon,
  UsersIcon,
} from '../components/icons';
import { cn } from '../lib/misc';
import { sfx } from '../audio/sfx';

export function OpsScreen() {
  const api = useBoothData();
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('tell-ops-unlocked') === '1';
    } catch {
      return false;
    }
  });

  if (!api.ready) {
    return (
      <div className="pd-ops relative z-10 flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="kicker">TELL · Ops console</p>
        <h1 className="text-3xl font-bold">Opening the booth controls…</h1>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <PinGate
        expected={api.settings.pin}
        onUnlock={() => {
          try {
            sessionStorage.setItem('tell-ops-unlocked', '1');
          } catch {
            /* sessionStorage may be blocked; unlock still works for this mount */
          }
          setUnlocked(true);
        }}
      />
    );
  }

  return <OpsDashboard api={api} />;
}

/* -------------------------------------------------------------------------- */
/*                                  PIN gate                                  */
/* -------------------------------------------------------------------------- */

function PinGate({ expected, onUnlock }: { expected: string; onUnlock: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = () => {
    if (value === expected) {
      setError(null);
      onUnlock();
      return;
    }
    setError(value.length === 0 ? 'Enter the operator PIN.' : 'Wrong PIN. Try again.');
    setShake((n) => n + 1);
    setValue('');
    inputRef.current?.focus();
  };

  const pressDigit = (digit: string) => {
    setError(null);
    setValue((v) => (v + digit).slice(0, 8));
    inputRef.current?.focus();
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="pd-ops relative z-10 flex min-h-dvh items-center justify-center px-4 py-8">
      <div key={shake} className={cn('panel w-full max-w-sm rounded-[2rem] p-6 sm:p-7', shake > 0 && 'anim-shake')} data-testid="ops-pin-gate">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10 text-gold">
            <LockIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="kicker !text-[10px]">TELL · Staff only</p>
            <h1 className="text-2xl font-bold tracking-tight">Ops console</h1>
          </div>
        </div>
        <p className="mt-3 text-sm text-fog">
          Enter the operator PIN to manage the booth. Default PIN: <strong className="font-mono text-slate-200">9000</strong> (change it inside).
        </p>

        <label className="mt-4 block">
          <span className="mb-1.5 block font-mono text-[11px] font-bold tracking-[0.16em] text-fog uppercase">Operator PIN</span>
          <input
            ref={inputRef}
            className="field !text-center !text-2xl !tracking-[0.5em]"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            value={value}
            onChange={(e) => {
              setError(null);
              setValue(sanitizePinInput(e.target.value));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            maxLength={16}
            aria-label="Operator PIN"
            aria-invalid={error !== null}
            data-testid="ops-pin-input"
          />
        </label>
        {error ? (
          <p className="mt-2 text-center text-sm font-semibold text-rose" role="alert" data-testid="ops-pin-error">
            {error}
          </p>
        ) : null}

        <button type="button" className="btn btn-primary mt-4 w-full !min-h-12" onClick={submit} data-testid="ops-unlock">
          <LockIcon className="h-4 w-4" /> Unlock console
        </button>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {keys.map((k) => (
            <button key={k} type="button" className="keycap !h-12 !rounded-xl !text-lg" onClick={() => pressDigit(k)} aria-label={`Digit ${k}`}>
              {k}
            </button>
          ))}
          <button type="button" className="keycap !h-12 !rounded-xl !text-xs" onClick={() => setValue('')} aria-label="Clear PIN">
            CLEAR
          </button>
          <button type="button" className="keycap !h-12 !rounded-xl !text-lg" onClick={() => pressDigit('0')} aria-label="Digit 0">
            0
          </button>
          <button type="button" className="keycap !h-12 !rounded-xl !text-xs" onClick={() => setValue((v) => v.slice(0, -1))} aria-label="Backspace">
            DEL
          </button>
        </div>

        <a href={screenUrl('play')} className="btn btn-ghost mt-4 w-full !min-h-11">
          <BackIcon className="h-4 w-4" /> Back to the booth
        </a>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-fog/70">
          Local access gate only — all data stays in this browser on this device.
        </p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Dashboard                                   */
/* -------------------------------------------------------------------------- */

type Tone = 'ok' | 'warn' | 'err';
interface Notice {
  text: string;
  tone: Tone;
}

function OpsDashboard({ api }: { api: BoothDataApi }) {
  const { settings, crown, queue, matches, store, backend } = api;
  const [newName, setNewName] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [swActive, setSwActive] = useState(false);
  const noticeTimer = useRef<number | null>(null);

  const stats = useMemo(() => computeOpsStats(matches), [matches]);
  const recent = useMemo(() => recentMatches(matches, 12), [matches]);
  const todayKey = dayKey();

  useEffect(() => {
    try {
      setSwActive(Boolean('serviceWorker' in navigator && navigator.serviceWorker.controller));
    } catch {
      setSwActive(false);
    }
    return () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const flash = useCallback((text: string, tone: Tone = 'ok') => {
    setNotice({ text, tone });
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>, okText?: string) => {
      try {
        const next = await api.updateSettings(patch);
        if (next) {
          sfx.setEnabled(next.sound);
          if (okText) flash(okText);
        } else {
          flash('Settings could not be saved right now.', 'err');
        }
      } catch {
        flash('Settings could not be saved right now.', 'err');
      }
    },
    [api, flash],
  );

  const onAddToQueue = () => {
    const clean = sanitizeQueueName(newName);
    if (!clean) {
      flash('Enter a name using letters and numbers.', 'err');
      return;
    }
    if (queue.includes(clean)) {
      flash(`${clean} is already in the queue.`, 'warn');
      return;
    }
    if (queue.length >= 10) {
      flash('The queue is full (10 names). Remove someone first.', 'warn');
      return;
    }
    const next = queueAdd(queue, clean);
    setNewName('');
    void api.updateQueue(next).then(() => flash(`${clean} added to Next up.`));
  };

  const onRemoveFromQueue = (index: number) => {
    const removed = queue[index];
    void api.updateQueue(queueRemoveAt(queue, index)).then(() => flash(removed ? `${removed} removed from the queue.` : 'Queue updated.'));
  };

  const onExport = () => {
    if (matches.length === 0) {
      flash('Nothing to export yet — no matches saved.', 'warn');
      return;
    }
    try {
      downloadTextFile(csvFilename(), matchesToCsv(matches));
      flash(`Exported ${matches.length} match${matches.length === 1 ? '' : 'es'} as CSV.`);
    } catch {
      flash('The browser blocked the download.', 'err');
    }
  };

  const onClearToday = async () => {
    if (!store) return;
    try {
      await store.clearMatches(todayKey);
      api.bus.post({ type: 'db-changed' });
      await api.refresh();
      flash(`Cleared today's matches (${todayKey}). The Crown is unchanged.`);
    } catch {
      flash('Could not clear today’s matches.', 'err');
    }
  };

  const onClearCrown = async () => {
    try {
      await api.updateCrown(null);
      await api.refresh();
      flash('The Crown is now vacant.');
    } catch {
      flash('Could not clear the Crown.', 'err');
    }
  };

  const onClearAll = async () => {
    if (!store) return;
    try {
      await store.clearMatches();
      await api.updateCrown(null);
      api.bus.post({ type: 'db-changed' });
      await api.refresh();
      flash('All matches, leaderboards and the Crown were cleared.');
    } catch {
      flash('Could not clear all data.', 'err');
    }
  };

  const onSavePin = async () => {
    const clean = sanitizePin(pinDraft);
    if (!clean) {
      flash('PIN must be 4 to 8 digits.', 'err');
      return;
    }
    await updateSettings({ pin: clean }, 'Operator PIN updated.');
    setPinDraft('');
  };

  const soundToggle = () => {
    const next = !settings.sound;
    sfx.unlock();
    void updateSettings({ sound: next }, next ? 'Sound on.' : 'Sound muted.').then(() => {
      if (next) sfx.play('click');
    });
  };

  const restoredDefaults: Settings = { ...DEFAULT_SETTINGS, pin: settings.pin };
  const isDefaultSettings =
    settings.sound === restoredDefaults.sound &&
    settings.boothAutoReset === restoredDefaults.boothAutoReset &&
    settings.duelSeconds === restoredDefaults.duelSeconds &&
    settings.boardRange === restoredDefaults.boardRange;

  return (
    <div className="pd-ops relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 py-4 sm:px-6 lg:px-8" data-testid="ops-dashboard">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="kicker flex items-center gap-2 !text-gold">
            <GearIcon className="h-4 w-4" /> TELL · Ops console
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Booth controls</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-ghost !min-h-10 !rounded-xl !px-3.5 !py-2 !text-sm" onClick={() => void api.refresh().then(() => flash('Data refreshed.'))} data-testid="ops-refresh">
            <RefreshIcon className="h-4 w-4" /> Refresh
          </button>
          <button type="button" className="btn btn-ghost !min-h-10 !rounded-xl !px-3.5 !py-2 !text-sm" onClick={openBoardWindow}>
            <EyeIcon className="h-4 w-4" /> Open board
          </button>
          <a className="btn btn-primary !min-h-10 !rounded-xl !px-4 !py-2 !text-sm" href={screenUrl('play')} data-testid="ops-back">
            <BackIcon className="h-4 w-4" /> Back to game
          </a>
        </div>
      </header>

      {backend === 'memory' ? (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold" role="alert" data-testid="ops-memory-warning">
          <ShieldAlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <strong>Local storage is unavailable in this window.</strong> Scores, settings and the Crown are kept in temporary memory only and will be lost when this window closes.
            Try a normal (non-private) browser window for persistent booth data.
          </span>
        </div>
      ) : null}

      <div className="mt-3 min-h-9" aria-live="polite" data-testid="ops-notice">
        {notice ? (
          <p
            className={cn(
              'anim-fade-up rounded-xl border px-4 py-2 text-sm font-semibold',
              notice.tone === 'ok' && 'border-mint/40 bg-mint/10 text-mint',
              notice.tone === 'warn' && 'border-gold/40 bg-gold/10 text-gold',
              notice.tone === 'err' && 'border-rose/40 bg-rose/10 text-rose',
            )}
          >
            {notice.text}
          </p>
        ) : null}
      </div>

      {/* stats */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" aria-label="Today at a glance">
        <StatCard label="Matches today" value={String(stats.today)} sub={`${stats.duelsToday} duel · ${stats.laddersToday} ladder`} testId="ops-stat-today" icon={<TrophyIcon className="h-4 w-4" />} />
        <StatCard label="Players today" value={String(stats.uniquePlayersToday)} sub="unique initials" testId="ops-stat-players" icon={<UsersIcon className="h-4 w-4" />} />
        <StatCard label="Avg duel time" value={stats.duelsToday > 0 ? formatSecs(stats.avgDuelMsToday) : '—'} sub="saved duel time" testId="ops-stat-avg" icon={<SparkleIcon className="h-4 w-4" />} />
        <StatCard label="Peak hour" value={stats.peakHourToday ? formatHour(stats.peakHourToday.hour) : '—'} sub={stats.peakHourToday ? `${stats.peakHourToday.count} matches` : 'no matches yet'} testId="ops-stat-peak" icon={<EyeIcon className="h-4 w-4" />} />
        <StatCard label="All-time matches" value={String(stats.total)} sub={`${stats.duels} duel · ${stats.ladders} ladder`} testId="ops-stat-total" icon={<GearIcon className="h-4 w-4" />} />
        <div className="panel rounded-2xl p-3.5" data-testid="ops-stat-crown">
          <p className="kicker !text-[10px]">The Crown</p>
          {crown ? (
            <>
              <p className="mt-1 truncate text-2xl font-bold">{crown.name}</p>
              <p className="font-mono text-[11px] text-gold">reign ×{crown.reign} · since {formatShortDate(crown.since)}</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-2xl font-bold text-fog">Vacant</p>
              <p className="text-[11px] text-fog">next duel winner claims it</p>
            </>
          )}
        </div>
      </section>

      <main className="mt-4 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-4">
          {/* next up queue */}
          <section className="panel rounded-3xl p-5" aria-labelledby="ops-queue-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ops-queue-title" className="inline-flex items-center gap-2 text-lg font-bold">
                <QueueIcon className="h-5 w-5 text-p1" /> Next up queue
              </h2>
              <span className="badge">{queue.length}/10</span>
            </div>
            <p className="mt-1 text-sm text-fog">Names appear on the live board so the next players know when to step up. Stored locally.</p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                onAddToQueue();
              }}
            >
              <input
                className="field flex-1"
                value={newName}
                onChange={(e) => setNewName(sanitizeQueueName(e.target.value))}
                placeholder="Add a name (A–Z, 0–9)"
                maxLength={24}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-label="Name for the next-up queue"
                data-testid="ops-queue-input"
              />
              <button type="submit" className="btn btn-primary !min-h-12 !rounded-xl !px-5" data-testid="ops-queue-add" disabled={queue.length >= 10 && !queue.includes(sanitizeQueueName(newName))}>
                Add
              </button>
            </form>
            {queue.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-white/10 px-4 py-4 text-center text-sm text-fog" data-testid="ops-queue-empty">
                Queue is empty. Add challengers as they arrive.
              </p>
            ) : (
              <ol className="mt-3 space-y-2" data-testid="ops-queue-list">
                {queue.map((name, i) => (
                  <li key={name} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-3 py-2">
                    <span className={cn('w-5 font-mono text-sm font-bold', i === 0 ? 'text-gold' : 'text-fog')}>{i + 1}</span>
                    <span className="flex-1 truncate font-mono text-lg font-bold tracking-[0.12em]">{name}</span>
                    {i === 0 ? <span className="badge badge-gold !px-2 !text-[9px]">UP NEXT</span> : null}
                    <button type="button" className="icon-btn !h-8 !w-8 !rounded-lg" onClick={() => onRemoveFromQueue(i)} aria-label={`Remove ${name} from the queue`} data-testid={`ops-queue-remove-${i}`}>
                      <CloseIcon className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
            {queue.length > 0 ? (
              <button type="button" className="btn btn-ghost mt-3 !min-h-9 !rounded-xl !px-3.5 !py-1.5 !text-xs" onClick={() => void api.updateQueue([]).then(() => flash('Queue cleared.'))} data-testid="ops-queue-clear">
                Clear queue
              </button>
            ) : null}
          </section>

          {/* recent matches */}
          <section className="panel rounded-3xl p-5" aria-labelledby="ops-recent-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="ops-recent-title" className="text-lg font-bold">Recent matches</h2>
              <button type="button" className="btn btn-ghost !min-h-9 !rounded-xl !px-3.5 !py-1.5 !text-xs" onClick={onExport} data-testid="ops-export">
                <DownloadIcon className="h-4 w-4" /> Export all as CSV ({matches.length})
              </button>
            </div>
            {recent.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-fog" data-testid="ops-recent-empty">
                No matches saved yet. Play a duel or climb the ladder and results will appear here.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm" data-testid="ops-recent">
                  <thead>
                    <tr className="border-b border-white/10 font-mono text-[10px] tracking-[0.12em] text-fog uppercase">
                      <th className="py-2 pr-3 font-semibold">Time</th>
                      <th className="py-2 pr-3 font-semibold">Mode</th>
                      <th className="py-2 pr-3 font-semibold">Result</th>
                      <th className="py-2 pr-3 font-semibold">Duration</th>
                      <th className="py-2 font-semibold">Stats</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((m, i) => (
                      <tr key={m.id ?? `${m.createdAt}-${i}`} className="border-b border-white/5 last:border-0" data-testid={`ops-recent-row-${i}`}>
                        <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap text-slate-300">{formatShortDate(m.createdAt)}</td>
                        <td className="py-2 pr-3">
                          <span className={cn('badge !px-2 !text-[9px]', m.mode === 'duel' ? 'badge-p1' : 'badge-gold')}>{m.mode === 'duel' ? 'DUEL' : 'LADDER'}</span>
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-100">
                          {m.mode === 'duel' ? describeDuel(m) : `${m.winnerName} · ${m.stagesCleared ?? 0}/3 cleared`}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap text-slate-300">{formatDuration(m.durationMs)}</td>
                        <td className="py-2 font-mono text-[11px] whitespace-nowrap text-fog">
                          {m.mode === 'duel' ? `${m.rounds} rd · ${m.tells} tell · ${m.reads} read` : `${m.rounds} rd`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* danger zone */}
          <section className="rounded-3xl border border-rose/25 bg-rose/[0.045] p-5" aria-labelledby="ops-danger-title">
            <h2 id="ops-danger-title" className="inline-flex items-center gap-2 text-lg font-bold text-rose">
              <TrashIcon className="h-5 w-5" /> Danger zone
            </h2>
            <p className="mt-1 text-sm text-fog">
              Actions run on this device only. Destructive buttons need a second click to confirm.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <ConfirmButton label={`Reset today (${todayKey})`} confirmLabel="Click again to reset today" onConfirm={() => void onClearToday()} testId="ops-clear-day" />
              <ConfirmButton label="Clear Crown" confirmLabel="Click again to clear the Crown" onConfirm={() => void onClearCrown()} testId="ops-clear-crown" />
              <ConfirmButton label="Clear ALL matches + Crown" confirmLabel="Click again to erase everything" onConfirm={() => void onClearAll()} testId="ops-clear-all" />
            </div>
          </section>
        </div>

        {/* right column: settings + info */}
        <div className="flex flex-col gap-4">
          <section className="panel rounded-3xl p-5" aria-labelledby="ops-settings-title">
            <h2 id="ops-settings-title" className="inline-flex items-center gap-2 text-lg font-bold">
              <GearIcon className="h-5 w-5 text-p1" /> Booth settings
            </h2>
            <p className="mt-1 text-sm text-fog">Changes save immediately and apply to the game and board.</p>

            <div className="mt-4 space-y-4">
              <SettingRow label="Duel time cap" hint="The round in progress always finishes.">
                <Segmented
                  ariaLabel="Duel length"
                  value={settings.duelSeconds}
                  options={[
                    { value: 30, label: '30s' },
                    { value: 45, label: '45s' },
                    { value: 60, label: '60s' },
                  ]}
                  onChange={(v) => void updateSettings({ duelSeconds: v as DuelSeconds })}
                  testIdPrefix="ops-setting-duel"
                />
              </SettingRow>

              <SettingRow label="Sound" hint="Synthesized cues. Never plays before a click or tap.">
                <Toggle checked={settings.sound} onChange={soundToggle} label="Sound" testId="ops-toggle-sound" />
              </SettingRow>

              <SettingRow label="Booth auto-reset" hint="After 15 s idle on a result, save and return to attract. Mode select resets after 25 s.">
                <Toggle checked={settings.boothAutoReset} onChange={() => void updateSettings({ boothAutoReset: !settings.boothAutoReset }, 'Auto-reset updated.')} label="Booth auto-reset" testId="ops-toggle-autoreset" />
              </SettingRow>

              <SettingRow label="Board leaderboards" hint="Which window the second-monitor board shows.">
                <Segmented
                  ariaLabel="Board leaderboard range"
                  value={settings.boardRange}
                  options={[
                    { value: 'today', label: 'Today' },
                    { value: 'all', label: 'All-time' },
                  ]}
                  onChange={(v) => void updateSettings({ boardRange: v === 'all' ? 'all' : 'today' })}
                  testIdPrefix="ops-setting-range"
                />
              </SettingRow>

              <div className="rounded-2xl bg-white/[0.035] p-3">
                <p className="text-sm font-semibold">Operator PIN</p>
                <p className="mt-0.5 text-xs text-fog">4–8 digits. A simple local gate, not strong security.</p>
                <div className="mt-2 flex gap-2">
                  <input
                    className="field !min-h-11 flex-1"
                    type="password"
                    inputMode="numeric"
                    value={pinDraft}
                    onChange={(e) => setPinDraft(sanitizePinInput(e.target.value))}
                    placeholder="New PIN"
                    maxLength={16}
                    autoComplete="off"
                    aria-label="New operator PIN"
                    data-testid="ops-pin-new"
                  />
                  <button type="button" className="btn btn-ghost !min-h-11 !rounded-xl !px-4 !py-2 !text-sm" onClick={() => void onSavePin()} disabled={!isValidPin(sanitizePin(pinDraft))} data-testid="ops-pin-save">
                    Save PIN
                  </button>
                </div>
              </div>

              {!isDefaultSettings ? (
                <button
                  type="button"
                  className="btn btn-ghost !min-h-10 w-full !rounded-xl !py-2 !text-sm"
                  onClick={() => {
                    void updateSettings({ ...restoredDefaults }, 'Settings restored to defaults (PIN kept).');
                    sfx.setEnabled(true);
                  }}
                  data-testid="ops-restore-settings"
                >
                  Restore default settings (keep PIN)
                </button>
              ) : null}
            </div>
          </section>

          <section className="panel rounded-3xl p-5" aria-label="Booth info">
            <h2 className="text-lg font-bold">Booth health</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <InfoRow k="Today" v={todayKey} />
              <InfoRow k="Persistence" v={backend === 'indexeddb' ? 'IndexedDB on this device' : 'Memory only (not persistent)'} warn={backend !== 'indexeddb'} />
              <InfoRow k="Offline shell" v={swActive ? 'Service worker active' : 'Cached after the first load'} />
              <InfoRow k="Network at runtime" v="None — fully local" />
              <InfoRow k="Board sync" v="BroadcastChannel + localStorage (same browser profile)" />
              <InfoRow k="Data collected" v="3-character initials, scores, timestamps — stored locally" />
            </dl>
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-white/[0.035] p-3 text-xs leading-relaxed text-fog">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
              <span>
                For the second monitor: connect the display to this laptop, open a second window of this app in the same browser profile, and add{' '}
                <code className="rounded bg-black/30 px-1 font-mono text-slate-200">?screen=board</code>. If the board is on another computer it will only show that computer&rsquo;s local data.
              </span>
            </p>
          </section>
        </div>
      </main>

      <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-fog/70">
        <span>TELL Ops · changes apply immediately · current PIN is {settings.pin.length} digits</span>
        <a href={screenUrl('play')} className="underline decoration-dotted underline-offset-4 hover:text-slate-200">
          Return to booth
        </a>
      </footer>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Sub-parts                                  */
/* -------------------------------------------------------------------------- */

function describeDuel(m: MatchRecord): string {
  if (m.winnerSide === 0) return `Draw · ${m.winnerName} / ${m.loserName} · ${m.scores[0]}–${m.scores[1]}`;
  const high = Math.max(m.scores[0], m.scores[1]);
  const low = Math.min(m.scores[0], m.scores[1]);
  return `${m.winnerName} beat ${m.loserName} · ${high}–${low}`;
}

function StatCard({ label, value, sub, icon, testId }: { label: string; value: string; sub: string; icon: ReactNode; testId: string }) {
  return (
    <div className="panel rounded-2xl p-3.5" data-testid={testId}>
      <p className="kicker flex items-center gap-1.5 !text-[10px]">
        {icon} {label}
      </p>
      <p className="mt-1 text-3xl font-bold tabular" data-testid={`${testId}-value`}>
        {value}
      </p>
      <p className="truncate text-[11px] text-fog">{sub}</p>
    </div>
  );
}

function InfoRow({ k, v, warn = false }: { k: string; v: string; warn?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/5 pb-2 last:border-0 last:pb-0">
      <dt className="shrink-0 font-mono text-[11px] tracking-[0.08em] text-fog uppercase">{k}</dt>
      <dd className={cn('text-right text-slate-200', warn && 'font-semibold text-gold')}>{v}</dd>
    </div>
  );
}

function SettingRow({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/[0.035] p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">{label}</p>
        {children}
      </div>
      <p className="mt-1 text-xs text-fog">{hint}</p>
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  testIdPrefix,
  ariaLabel,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  testIdPrefix: string;
  ariaLabel: string;
}) {
  return (
    <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            className={cn(
              'rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition-colors',
              active ? 'bg-p1/20 text-p1 shadow-[inset_0_0_0_1px_rgba(52,217,242,0.45)]' : 'text-fog hover:text-slate-200',
            )}
            onClick={() => onChange(opt.value)}
            data-testid={`${testIdPrefix}-${opt.value}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: () => void; label: string; testId: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={cn(
        'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors',
        checked ? 'border-mint/50 bg-mint/20' : 'border-white/15 bg-white/[0.06]',
      )}
      data-testid={testId}
    >
      <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-8' : 'translate-x-1.5')} />
    </button>
  );
}

function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  testId,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  testId: string;
}) {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const onClick = () => {
    if (armed) {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setArmed(false), 4000);
  };

  return (
    <button type="button" className={cn('btn !min-h-10 !rounded-xl !px-4 !py-2 !text-sm', armed ? 'btn-danger !border-rose !bg-rose/25' : 'btn-ghost')} onClick={onClick} data-testid={testId} data-armed={armed}>
      {armed ? confirmLabel : label}
    </button>
  );
}
