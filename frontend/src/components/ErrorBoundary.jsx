import React from 'react';
import { isStaleChunkError, reloadOnceForStaleChunk } from '../utils/staleChunk';

/**
 * Catches render-time errors below it — most importantly a rejected React.lazy
 * import. Routes are code-split, so a session left open across a deploy can ask
 * for a hashed chunk the new release deleted; without this boundary that error
 * unmounted the entire app into a white screen. Chunk-load failures are cured by
 * reloading (the fresh index.html references the new chunks), so we reload once
 * automatically; if that already happened recently, show a "new version" screen.
 * Any other error shows the generic screen plus its message so reports say what broke.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, reloading: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught:', error, info?.componentStack);
    if (isStaleChunkError(error) && reloadOnceForStaleChunk()) {
      this.setState({ reloading: true });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    const msg = String(this.state.error?.message || this.state.error);
    const isStaleChunk = isStaleChunkError(this.state.error);

    if (this.state.reloading) {
      return <p className="p-8 text-center text-sm text-brand-text-dim">Updating to the latest version…</p>;
    }

    return (
      <div className="flex flex-col items-center justify-center min-h-64 gap-3 p-8 text-center">
        <h3 className="text-lg font-bold text-brand-text">
          {isStaleChunk ? 'A new version of the app is available' : 'Something went wrong'}
        </h3>
        <p className="text-sm text-brand-text-dim max-w-md">
          {isStaleChunk
            ? 'The app was updated while this tab was open. Reload to get the latest version.'
            : 'An unexpected error occurred. Reloading usually fixes it.'}
        </p>
        {!isStaleChunk && (
          <p className="text-xs text-brand-text-dim/70 max-w-md break-words">Details: {msg}</p>
        )}
        <button
          onClick={() => window.location.reload()}
          className="bg-brand-primary hover:bg-brand-primary-hover text-white px-5 py-2 rounded-lg font-bold text-sm transition-colors"
        >
          Reload
        </button>
      </div>
    );
  }
}
