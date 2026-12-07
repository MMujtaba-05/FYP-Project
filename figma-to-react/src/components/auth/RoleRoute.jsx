import { Navigate } from 'react-router-dom';
import { useAuth, homeForRole } from '../../context/AuthContext';
import McmLogo from '../common/McmLogo';

export function FullScreenLoader({ label = 'Loading MCMS…' }) {
  return (
    <div className="h-screen w-full flex flex-col items-center justify-center gap-3 bg-brand-bg">
      <McmLogo className="h-16 w-16 mb-2" />
      <div className="w-8 h-8 border-[3px] border-brand-blue border-t-transparent rounded-full animate-spin" />
      <p className="text-xs font-bold text-ui-text tracking-wide">{label}</p>
    </div>
  );
}

// Saved session couldn't be checked because the API was unreachable — retry instead of signing out
function ConnectionErrorScreen({ onRetry, onSignOut }) {
  return (
    <div className="h-screen w-full flex flex-col items-center justify-center gap-4 bg-brand-bg p-8 text-center" role="alert">
      <McmLogo className="h-16 w-16 mb-2" />
      <h1 className="text-lg font-black text-brand-dark">Can&apos;t reach the MCMS server</h1>
      <p className="text-sm text-ui-text max-w-sm">
        Check your internet connection and try again. You are still signed in.
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={onRetry} className="bg-brand-blue hover:bg-blue-800 text-white text-xs font-black px-5 py-2.5 rounded-xl">
          Try again
        </button>
        <button type="button" onClick={onSignOut} className="bg-white border border-ui-border/40 text-brand-dark text-xs font-black px-5 py-2.5 rounded-xl">
          Sign out
        </button>
      </div>
    </div>
  );
}

/** Requires a valid server session; redirects to the user's own portal on role mismatch. */
export default function RoleRoute({ allowedRole, children }) {
  const { user, loading, connectionError, retryConnection, logout } = useAuth();

  if (loading) return <FullScreenLoader />;
  if (!user && connectionError) return <ConnectionErrorScreen onRetry={retryConnection} onSignOut={logout} />;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRole && user.role !== allowedRole) return <Navigate to={homeForRole(user.role)} replace />;

  return children;
}
