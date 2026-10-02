import { Component } from 'react';

/**
 * Global React Error Boundary.
 * Catches unexpected rendering errors, shows a friendly fallback, and
 * offers recovery — without exposing stack traces to normal users.
 * API errors (4xx/5xx) are NOT caught here; those are handled by toasts.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Log details for developers only (devtools / error reporting).
    if (import.meta?.env?.DEV) {
      console.error('ErrorBoundary caught:', error, errorInfo);
    } else {
      console.error('Unexpected UI error:', error?.message);
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-boundary-card">
            <div className="error-boundary-icon">⚠️</div>
            <h1 className="error-boundary-title">Something went wrong.</h1>
            <p className="error-boundary-text">
              We couldn&apos;t display this page correctly. Please try again.
            </p>
            <div className="error-boundary-actions">
              <button className="btn btn-primary" onClick={this.handleRetry}>
                Try Again
              </button>
              <button className="btn btn-secondary" onClick={this.handleReload}>
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
