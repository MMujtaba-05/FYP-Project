import { useState, useEffect } from 'react';
import { getPublicStats } from '../../api/statsService';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, homeForRole } from '../../context/AuthContext';
import { FullScreenLoader } from '../../components/auth/RoleRoute';
import { getErrorMessage } from '../../api/axios';
import McmLogo from '../../components/common/McmLogo';
import mcmLogo from '../../assets/mcm-logo-blue.png';

// Form input and label classes extracted to avoid repetition
const INPUT_CLASS = 'w-full bg-ui-inputBg border border-transparent focus:border-brand-blue rounded-md px-4 py-3 text-ui-text outline-none transition-colors';
const LABEL_CLASS = 'block text-xs font-bold text-ui-text tracking-wide';

const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

// Left panel headline numbers, filled live from GET /api/stats/public
const buildStats = (s) => [
  { value: s ? compact(s.citizenCount) : '—', label: 'REGISTERED CITIZENS' },
  { value: s ? `${s.resolutionRate}%` : '—', label: 'RESOLUTION RATE' },
  {
    value: s?.avgResponseHours == null ? '—' : s.avgResponseHours < 1 ? `${Math.max(1, Math.round(s.avgResponseHours * 60))}m` : `${s.avgResponseHours}h`,
    label: 'AVG RESPONSE',
  },
];

// Seeded demo accounts (see server/seeds/seedData.js) — picking a role pre-fills its credentials
const DEMO_ACCOUNTS = {
  CITIZEN: { email: 'arsalan.khan@example.com', password: 'citizen123' },
  WORKER: { email: 'ahmed.raza@mcmirpur.gov.pk', password: 'worker123' },
  ADMIN: { email: 'admin@mcmirpur.gov.pk', password: 'admin123' },
};

// User authentication aur role validation handle karne ke liye component
export default function Login() {
  // Kis role se login karna hai uski state
  const [role, setRole] = useState('CITIZEN');
  
  // Login button loading spinner state
  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState(DEMO_ACCOUNTS.CITIZEN.email);
  const [password, setPassword] = useState(DEMO_ACCOUNTS.CITIZEN.password);
  const [error, setError] = useState('');
  const [remember, setRemember] = useState(true);
  const navigate = useNavigate();
  const { user, login, logout, timedOut, loading } = useAuth();
  const [publicStats, setPublicStats] = useState(null);
  useEffect(() => {
    getPublicStats().then(setPublicStats).catch(() => {}); // panel just shows dashes if the API is down
  }, []);
  const stats = buildStats(publicStats);

  // The app always opens on this page. A saved "keep me signed in" session is offered as
  // "Continue as …" instead of skipping the login screen, so another person can still sign in.
  if (loading) return <FullScreenLoader label="Restoring your session…" />;

  // Role badal ne par demo credentials fill ho jate hain
  const handleRoleSelect = (r) => {
    setRole(r);
    setEmail(DEMO_ACCOUNTS[r].email);
    setPassword(DEMO_ACCOUNTS[r].password);
    setError('');
  };

  // Server se login verify karta hai aur role ke portal par redirect karta hai
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const loggedIn = await login(email, password, role.toLowerCase(), remember);
      navigate(homeForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-full bg-brand-bg relative overflow-hidden">
      <div className="hidden lg:flex flex-col w-[65%] bg-brand-blue relative">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-blue via-brand-blue to-[#002254]" />
        <div className="relative z-10 flex flex-col justify-center h-full p-12 xl:p-16 2xl:p-24 text-white">
          <div className="flex items-center gap-6 mb-8">
            <div className="bg-white rounded-3xl p-3 shadow-[0_12px_40px_rgba(0,0,0,0.25)] ring-4 ring-white/15 shrink-0">
              <img
                src={mcmLogo}
                alt="Municipal Corporation Mirpur, Azad Jammu & Kashmir"
                className="w-36 h-36 xl:w-44 xl:h-44 2xl:w-52 2xl:h-52 object-contain"
              />
            </div>
            <div>
              <h1 className="text-2xl xl:text-3xl font-bold text-white tracking-tight">MCM Mirpur</h1>
              <p className="text-sm font-semibold text-brand-midBlue mt-1">Municipal Corporation Mirpur</p>
              <p className="text-xs font-bold text-brand-midBlue/80 tracking-widest uppercase mt-0.5">Azad Jammu &amp; Kashmir</p>
            </div>
          </div>
          <h2 className="text-4xl xl:text-5xl 2xl:text-6xl font-bold leading-tight mb-6 text-brand-lightBlue">
            A Digital Bridge Between<br />Citizens & Governance.
          </h2>
          <p className="text-lg text-brand-midBlue max-w-xl mb-10 2xl:mb-16 leading-relaxed">
            Streamlining municipal operations through transparency and rapid response. Access the unified platform for complaints, tracking, and civic improvements.
          </p>
          <div className="grid grid-cols-3 gap-6 max-w-2xl">
            {stats.map((s, idx) => (
              <div key={idx} className="glass-panel rounded-xl p-6">
                <div className="text-3xl font-bold mb-1 text-white">{s.value}</div>
                <div className="text-xs font-semibold text-brand-midBlue tracking-wider">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="w-full lg:w-[35%] bg-white flex flex-col relative shadow-[-10px_0_30px_rgba(0,49,120,0.1)] z-20">
        <div className="flex-1 flex flex-col justify-center px-5 py-8 sm:px-12 lg:px-16 overflow-y-auto">
          <div className="mb-10">
            <McmLogo className="h-16 w-16 mb-4 lg:hidden" />
            <h3 className="text-3xl font-bold text-brand-dark mb-2">Welcome Back</h3>
            <p className="text-ui-text">Please select your role and enter your credentials.</p>
          </div>
          <div className="mb-8">
            <div className="text-xs font-bold text-ui-text tracking-wider mb-3">CHOOSE YOUR IDENTITY</div>
            <div className="flex gap-3">
              {['CITIZEN', 'WORKER', 'ADMIN'].map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRoleSelect(r)}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all ${
                    role === r 
                      ? 'bg-brand-blue text-white shadow-md' 
                      : 'bg-ui-inputHover text-ui-text hover:bg-ui-inputBg'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={handleLogin} className="space-y-5">
            {user && (
              <div role="status" className="bg-brand-lightBlue/60 border border-brand-blue/20 text-brand-dark text-sm px-4 py-3 rounded-xl space-y-2">
                <p className="font-semibold">
                  You are still signed in as <strong>{user.name}</strong> ({user.role}).
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(homeForRole(user.role), { replace: true })}
                    className="bg-brand-blue hover:bg-blue-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                  >
                    Continue to dashboard
                  </button>
                  <button type="button" onClick={logout} className="bg-white border border-brand-blue/20 text-brand-blue text-xs font-bold px-3 py-1.5 rounded-lg">
                    Sign out
                  </button>
                </div>
                <p className="text-[11px] text-ui-text">Or sign in with a different account below.</p>
              </div>
            )}
            {timedOut && !error && (
              <div role="status" className="bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold px-4 py-3 rounded-xl">
                You were signed out after a period of inactivity. Please sign in again.
              </div>
            )}
            {error && (
              <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-4 py-3 rounded-xl">
                {error}
              </div>
            )}
            <div>
              <label className={LABEL_CLASS}>EMAIL ADDRESS</label>
              <input 
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className={LABEL_CLASS}>PASSWORD</label>
                <Link to="/forgot-password" className="text-sm font-semibold text-brand-blue hover:underline">Forgot?</Link>
              </div>
              <input 
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            {/* "Keep me signed in" — whole card is clickable; native checkbox kept for keyboard/screen readers */}
            <label
              htmlFor="remember"
              className={`group flex items-center gap-3 mt-2 px-4 py-3 rounded-xl border cursor-pointer select-none transition-all ${
                remember
                  ? 'bg-brand-lightBlue/40 border-brand-blue/30 shadow-[0_2px_10px_rgba(0,49,120,0.08)]'
                  : 'bg-ui-inputBg/40 border-ui-border/30 hover:border-brand-blue/30 hover:bg-ui-inputBg/70'
              }`}
            >
              <input
                type="checkbox"
                id="remember"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-brand-blue/40 peer-focus-visible:ring-offset-2 ${
                  remember ? 'bg-brand-blue border-brand-blue' : 'bg-white border-ui-border group-hover:border-brand-blue/60'
                }`}
              >
                <svg
                  viewBox="0 0 12 10"
                  className={`h-3 w-3 text-white transition-transform duration-150 ${remember ? 'scale-100' : 'scale-0'}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M1 5.2 4.2 8.4 11 1.6" />
                </svg>
              </span>
              <span className="flex-1 min-w-0 leading-tight">
                <span className={`block text-sm font-bold ${remember ? 'text-brand-dark' : 'text-ui-text'}`}>Keep me signed in on this device</span>
                <span className="block text-[11px] text-ui-placeholder font-medium mt-0.5">
                  {remember ? 'You will stay signed in after closing the browser.' : 'You will be signed out when the browser is closed.'}
                </span>
              </span>
            </label>
            <button 
              type="submit" 
              disabled={isLoading}
              className="w-full bg-brand-blue hover:bg-blue-800 text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(0,49,120,0.39)] transition-all mt-4 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>
          {/* Sign-up path follows the identity chosen above */}
          <div className="mt-6 text-center">
            {role === 'CITIZEN' && (
              <>
                <span className="text-ui-text">New to Mirpur Municipality? </span>
                <Link to="/register/citizen" className="text-brand-blue font-bold hover:underline">Create Citizen Account</Link>
              </>
            )}
            {role === 'WORKER' && (
              <>
                <span className="text-ui-text">Want to join the MCM field workforce? </span>
                <Link to="/register/worker" className="text-brand-blue font-bold hover:underline">Apply as Field Worker</Link>
                <p className="text-[11px] text-ui-placeholder font-medium mt-1">Applications are reviewed by an administrator before you can sign in.</p>
              </>
            )}
            {role === 'ADMIN' && (
              <span className="text-ui-text text-sm">Administrator accounts are issued by MCM Mirpur and cannot be self-registered.</span>
            )}
          </div>
        </div>
        <div className="border-t border-ui-border/20 p-6 flex justify-between text-xs font-bold text-ui-text tracking-wider">
          <Link to="/privacy" className="hover:text-brand-blue">PRIVACY POLICY</Link>
          <Link to="/support" className="hover:text-brand-blue">SUPPORT CENTER</Link>
          <Link to="/contact" className="hover:text-brand-blue">CONTACT CITY HALL</Link>
        </div>
      </div>
    </div>
  );
}
