import { Component, type ReactNode } from 'react';

/** Keeps one broken view from blanking the whole app. `quiet` is for decoration, which just disappears. */
export class ErrorBoundary extends Component<{ children: ReactNode; quiet?: boolean; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: unknown) { console.error('[view failed]', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.quiet) return this.props.fallback ?? null;
    return (
      <div role="alert" className="m-auto max-w-md p-10 text-center">
        <h1 className="text-3xl font-semibold">This page could not be shown</h1>
        <p className="mt-3 text-muted">The rest of FleetGuard is still running. Reload to try again.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-xl bg-accent px-5 py-2.5 font-semibold text-on-accent">Reload</button>
      </div>
    );
  }
}
