import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            maxWidth: '600px',
            margin: '60px auto',
            padding: '32px',
            backgroundColor: 'var(--surface-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.04)',
          }}
        >
          <h2
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '20px',
              color: 'var(--ink-primary)',
              marginBottom: '10px',
            }}
          >
            {this.props.fallbackTitle || 'Unable to display this view'}
          </h2>
          <p
            style={{
              fontSize: '13.5px',
              color: 'var(--ink-secondary)',
              lineHeight: 1.6,
              marginBottom: '20px',
            }}
          >
            An unexpected error occurred while rendering. You can try reloading the component or return to Discover.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={this.handleReset}
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: '#fff',
                padding: '8px 18px',
                borderRadius: '4px',
                fontSize: '13px',
                fontWeight: 500,
              }}
            >
              Try Again
            </button>
            <a
              href="/discover"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-subtle)',
                padding: '8px 16px',
                borderRadius: '4px',
                fontSize: '13px',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Return to Discover
            </a>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
