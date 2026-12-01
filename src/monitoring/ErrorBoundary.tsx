import { Component, type ReactNode } from 'react';
import { reportError } from './sentry';

interface Props {
  children: ReactNode;
  fallback: (p: { resetError: () => void }) => ReactNode;
}

/**
 * Catches render errors anywhere below it, reports them (when Sentry is on) and shows the fallback. Ours rather than
 * Sentry's, so the crash screen still works when error reporting is off or Sentry's native side isn't in the build.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError(error);
  }

  resetError = () => this.setState({ failed: false });

  render() {
    return this.state.failed ? this.props.fallback({ resetError: this.resetError }) : this.props.children;
  }
}
