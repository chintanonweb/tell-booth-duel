/** Join class names, dropping falsy values. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** True when a keyboard event originated inside a text field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/** Format a countdown in ms as M:SS, rounding up so 0 only shows at true zero. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Seconds with one decimal, e.g. 12.4s. */
export function formatSecs(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

/** Build the URL for another screen of this app, preserving the deployment base. */
export function screenUrl(screen: 'board' | 'ops' | 'play'): string {
  const url = new URL(window.location.href);
  if (screen === 'play') url.search = '';
  else url.search = `?screen=${screen}`;
  url.hash = '';
  return url.toString();
}

export function openBoardWindow(): void {
  const url = screenUrl('board');
  try {
    const w = window.open(url, '_blank', 'noopener,noreferrer');
    if (w) {
      w.opener = null;
      return;
    }
  } catch {
    /* popup blocked */
  }
  window.location.assign(url);
}

/** Trigger a browser download of a text file. Safe no-op if URL APIs are missing. */
export function downloadTextFile(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  try {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch {
    /* download unavailable: ignore */
  }
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    /* fullscreen unavailable or denied */
  }
}

/** True when the browser exposes the Fullscreen API. */
export function canFullscreen(): boolean {
  return typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function';
}
