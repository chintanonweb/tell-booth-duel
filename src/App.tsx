import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { BoardScreen } from './screens/BoardScreen';
import { OpsScreen } from './screens/OpsScreen';
import { BoothApp } from './screens/BoothApp';
import { SkyBackdrop } from './components/SkyBackdrop';

type ScreenName = 'board' | 'ops' | 'game';

function readScreen(): ScreenName {
  try {
    const s = new URLSearchParams(window.location.search).get('screen');
    if (s === 'board') return 'board';
    if (s === 'ops') return 'ops';
  } catch {
    /* ignore malformed URLs */
  }
  return 'game';
}

interface BoundaryState {
  hasError: boolean;
}

/** A kiosk must never sit on a blank page. Show a friendly reset if anything throws. */
class ErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep the error visible in the console for staff debugging; nothing is sent anywhere.
    console.error('TELL recovered from an unexpected error:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="relative z-10 flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="kicker">TELL · Booth recovery</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Something glitched.</h1>
          <p className="max-w-md text-fog">Your saved scores are safe. Reload the booth to get back to the action.</p>
          <button type="button" className="btn btn-primary !min-h-12 !rounded-2xl" onClick={() => window.location.reload()}>
            Reload booth
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const screen = readScreen();
  return (
    <ErrorBoundary>
      <SkyBackdrop />
      {screen === 'board' ? <BoardScreen /> : screen === 'ops' ? <OpsScreen /> : <BoothApp />}
    </ErrorBoundary>
  );
}
