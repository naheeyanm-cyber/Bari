import { WarningCircle } from "@phosphor-icons/react";
import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Catches a crash in one screen and shows a recovery message instead of a
 * blank app. Resets when the user moves to another screen (resetKey changes).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Screen crashed:", error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center" role="alert">
        <div className="mb-4 grid size-11 place-items-center rounded-[10px] border border-line bg-red-bg text-red-fg">
          <WarningCircle size={22} />
        </div>
        <p className="font-medium">Something went wrong on this screen</p>
        <p className="mt-1 max-w-[42ch] text-sm text-muted">Your data is safe. Try again, or go back to the home screen.</p>
        <div className="mt-5 flex gap-2">
          <button className="h-10 rounded-[6px] bg-ink px-4 text-sm font-medium text-on-ink" onClick={() => this.setState({ error: null })}>Try again</button>
          <button className="h-10 rounded-[6px] border border-line bg-surface px-4 text-sm font-medium" onClick={() => { window.location.hash = "#/"; this.setState({ error: null }); }}>Home</button>
        </div>
      </div>
    );
  }
}
