import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected UI error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[FileBase ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fb-ambient-bg flex h-full items-center justify-center p-6 text-[var(--fb-text)]">
        <div className="fb-glass-modal animate-fb-modal max-w-md rounded-2xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-[17px] font-bold tracking-tight text-[var(--fb-text)]">
            Something went wrong
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--fb-text-secondary)]">
            Your ledger data is safe in your local offline cache. Reload FileBase to continue.
          </p>
          {this.state.message && (
            <p className="mt-3 rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-3 py-2 font-mono text-[11.5px] text-[var(--fb-text-muted)]">
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="fb-btn-primary fb-focus mx-auto mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-[var(--fb-text-inverse)]"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Reload FileBase</span>
          </button>
        </div>
      </div>
    );
  }
}
