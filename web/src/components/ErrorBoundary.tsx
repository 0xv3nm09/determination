import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Without a boundary, any render-time throw unmounts the whole tree and a
 * reviewer is left with a blank page and no way back but a reload — which is
 * the worst possible failure for an app whose argument is that it can be
 * checked. This keeps the shell, says what happened, and offers the way out.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Left in the console on purpose: a reviewer who hits this should be able
    // to report exactly what broke.
    console.error('determination: render failed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="card mx-auto mt-10 max-w-2xl px-6 py-6" role="alert">
        <div className="flex items-center gap-2 text-[15px] font-bold text-danger">
          <AlertTriangle size={17} /> This page failed to render
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          The API and the evidence behind it are unaffected — this is a fault in the interface. The message below is the whole of what went
          wrong, and the console carries the component trace.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-danger">
          {error.message}
        </pre>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost !px-3 !py-1.5 text-[12px]" onClick={() => this.setState({ error: null })}>
            try again
          </button>
          <a className="btn-ghost !px-3 !py-1.5 text-[12px]" href="#home" onClick={() => this.setState({ error: null })}>
            back to the home page
          </a>
        </div>
      </div>
    );
  }
}
