import { Link } from 'react-router-dom';
import McmLogo from '../components/common/McmLogo';
import { useAuth, homeForRole } from '../context/AuthContext';

// Catch-all for unknown routes — sends signed-in users to their portal, everyone else to login
// Agar koi route nahi milta toh 404 show karne ke liye component
export default function NotFound() {
  const { user } = useAuth();
  return (
    <div className="flex flex-col items-center justify-center h-screen w-full bg-brand-bg px-6">
      <McmLogo className="h-20 w-20 mb-6" />
      <h1 className="text-9xl font-black text-brand-blue mb-4">404</h1>
      <h2 className="text-3xl font-bold text-brand-dark mb-6">Page Not Found</h2>
      <p className="text-ui-text mb-8 text-center max-w-md">
        The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.
      </p>
      <Link
        to={user ? homeForRole(user.role) : '/login'}
        className="bg-brand-blue text-white font-bold py-3 px-8 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.39)] hover:bg-blue-800"
      >
        {user ? 'Return to Dashboard' : 'Go to Sign In'}
      </Link>
    </div>
  );
}
