import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

// A page that fails to load after a new deployment (its old code file no longer exists)
const isChunkLoadError = (error) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    String(error?.message || error)
  );

/**
 * Catches runtime errors in any page so one broken screen shows a recovery panel instead of
 * blanking the whole app. Resets automatically when the user navigates (resetKey = pathname).
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[MCMS UI] Unhandled error', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const outdated = isChunkLoadError(error);
    return (
      <div role="alert" className="min-h-[60vh] w-full flex flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="h-14 w-14 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
          <AlertTriangle size={26} />
        </div>
        <h2 className="text-lg font-black text-brand-dark">
          {outdated ? 'A new version of MCMS is available' : 'Something went wrong on this page'}
        </h2>
        <p className="text-sm text-ui-text max-w-md">
          {outdated
            ? 'The portal was updated while you were using it. Reload to get the latest version — your data is safe.'
            : 'Your data is safe. Reload the page, or go back to your dashboard. If it keeps happening, contact the municipal help desk.'}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => window.location.reload()} className="bg-brand-blue hover:bg-blue-800 text-white text-xs font-black px-5 py-2.5 rounded-xl">
            Reload
          </button>
          {!outdated && (
            <button type="button" onClick={() => window.location.assign('/')} className="bg-white border border-ui-border/40 text-brand-dark text-xs font-black px-5 py-2.5 rounded-xl">
              Go to dashboard
            </button>
          )}
        </div>
      </div>
    );
  }
}
