import React from 'react';
import { isChunkLoadError } from '../utils/chunkLoad';

/**
 * Catches render-time errors below it, so one broken screen never blanks the whole app.
 * A screen whose code failed to download (routes are code-split) gets a connection message:
 * releases keep their files on the site and the app moves to new releases on navigation
 * (utils/appUpdate.js), so a failed download means the network, and trying again is the fix.
 * Any other error shows the generic screen plus its message so reports say what broke.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const msg = String(this.state.error?.message || this.state.error);
    const network = isChunkLoadError(this.state.error);

    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-3 p-8 text-center">
        <h3 className="text-lg font-bold text-brand-text">
          {network ? "Couldn't load this page" : 'Something went wrong'}
        </h3>
        <p className="text-sm text-brand-text-dim max-w-md">
          {network
            ? 'Check your internet connection, then try again.'
            : 'An unexpected error occurred. Reloading usually fixes it.'}
        </p>
        <p className="text-xs text-brand-text-dim/70 max-w-md break-words">Details: {msg}</p>
        <button
          onClick={() => window.location.reload()}
          className="bg-brand-primary hover:bg-brand-primary-hover text-white px-5 py-2 rounded-lg font-bold text-sm transition-colors"
        >
          {network ? 'Try again' : 'Reload'}
        </button>
      </div>
    );
  }
}
