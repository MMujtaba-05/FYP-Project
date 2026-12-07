import { Link, NavLink } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import mcmLogo from '../../assets/mcm-logo-blue.png';
import { useAuth, homeForRole } from '../../context/AuthContext';

const LINKS = [
  { to: '/support', label: 'Support Center' },
  { to: '/contact', label: 'Contact City Hall' },
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Use' },
];

// Shell for public information pages (reachable signed in or out)
export default function PublicLayout({ title, subtitle, children }) {
  const { user } = useAuth();
  const backTo = user ? homeForRole(user.role) : '/login';

  return (
    <div className="min-h-screen w-full bg-brand-bg flex flex-col">
      <header className="bg-white border-b border-ui-border/20 shadow-sm">
        <div className="max-w-6xl mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <Link to={backTo} className="flex items-center gap-3">
            <img src={mcmLogo} alt="Municipal Corporation Mirpur" className="h-11 w-11 object-contain" />
            <div className="leading-tight">
              <p className="text-base font-extrabold text-brand-blue">MCM Mirpur</p>
              <p className="text-[10px] font-bold text-ui-placeholder uppercase tracking-wider">Azad Jammu &amp; Kashmir</p>
            </div>
          </Link>
          <nav className="flex flex-wrap gap-1">
            {LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                    isActive ? 'bg-brand-lightBlue text-brand-blue' : 'text-ui-text hover:bg-ui-inputBg hover:text-brand-dark'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 bg-brand-blue hover:bg-blue-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl"
          >
            <ArrowLeft size={14} />
            {user ? 'Back to dashboard' : 'Back to sign in'}
          </Link>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-brand-dark tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-ui-text font-medium mt-1 max-w-3xl">{subtitle}</p>}
        </div>
        {children}
      </main>

      <footer className="border-t border-ui-border/20 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 text-[11px] font-semibold text-ui-placeholder flex flex-wrap justify-between gap-2">
          <span>© {new Date().getFullYear()} Municipal Corporation Mirpur, AJK</span>
          <span>Municipal Complaint Management System</span>
        </div>
      </footer>
    </div>
  );
}
