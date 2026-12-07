import { useState, useEffect, Suspense } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Bell, Map, LayoutDashboard, FileText, Settings, Users, ClipboardCheck, LogOut, Menu, X, LifeBuoy, UserCheck } from 'lucide-react';
import { resolveImageUrl } from '../../api/axios';
import { getUnreadNotificationCount, NOTIFICATIONS_UPDATED_EVENT } from '../../utils/ticketState';
import { useAuth } from '../../context/AuthContext';
import McmLogo from '../common/McmLogo';
import ErrorBoundary from '../common/ErrorBoundary';

// Shown inside the layout while a code-split page downloads (sidebar/header stay visible)
function PageLoader() {
  return (
    <div className="flex-1 flex items-center justify-center py-24" role="status" aria-label="Loading page">
      <div className="w-8 h-8 border-[3px] border-brand-blue border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// Profile photo when uploaded, otherwise initials
function Avatar({ user, className }) {
  if (user?.avatarUrl) {
    return <img src={resolveImageUrl(user.avatarUrl)} alt={user.name} className={`${className} object-cover`} />;
  }
  return <div className={`${className} flex items-center justify-center font-extrabold text-xs`}>{user?.initials}</div>;
}

// Header search: ticket IDs open tracking directly, anything else searches the list page
function HeaderSearch({ role, className, inputClassName, placeholder }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    if (role === 'citizen' && /^(MCM|MIR)-[\d-]+$/i.test(query)) {
      navigate('/citizen/track', { state: { trackingId: query.toUpperCase() } });
    } else {
      navigate(`${role === 'worker' ? '/worker/tasks' : '/citizen/reports'}?q=${encodeURIComponent(query)}`);
    }
    setQ('');
  };
  return (
    <form onSubmit={submit} role="search" className={className}>
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ui-placeholder pointer-events-none" size={15} />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={inputClassName}
      />
    </form>
  );
}

// Sidebar navigation component for Admin/Worker
function Sidebar({ isMobileMenuOpen, setIsMobileMenuOpen, currentRole, navItems, location, onLogout }) {
  const subtitle = currentRole === 'admin' ? 'ADMINISTRATIVE PORTAL' : 'FIELD PERSONNEL';
  const title = currentRole === 'admin' ? 'MCM Mirpur' : 'MCM MIRPUR';
  
  return (
    <aside className={`w-64 bg-[#00173b] text-white flex flex-col justify-between p-6 shrink-0 border-r border-white/5 fixed lg:static top-0 bottom-0 left-0 z-40 transform transition-transform duration-300 ${
      isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
    }`}>
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <Link to={currentRole === 'admin' ? '/admin' : '/worker'} className="flex items-center gap-3 min-w-0">
            <McmLogo framed className="h-10 w-10" />
            <div className="space-y-1 min-w-0">
              <h1 className="text-xl font-extrabold tracking-wider text-white">{title}</h1>
              <p className="text-[10px] font-black text-brand-midBlue tracking-widest uppercase">{subtitle}</p>
            </div>
          </Link>
          <button 
            onClick={() => setIsMobileMenuOpen(false)}
            className="lg:hidden p-1.5 hover:bg-white/10 rounded-lg text-white"
          >
            <X size={18} />
          </button>
        </div>
        <nav className="space-y-1">
          {navItems.map((navLink) => {
            const isActive = location.pathname === navLink.path;
            return (
              <Link
                key={navLink.name}
                to={navLink.path}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-xs font-bold tracking-wider ${
                  isActive 
                    ? 'bg-brand-blue text-white shadow-md shadow-brand-blue/30 border border-white/10' 
                    : 'text-brand-lightBlue/70 hover:bg-white/5 hover:text-white'
                }`}
              >
                <navLink.icon size={16} className={isActive ? 'text-white' : 'text-brand-midBlue'} />
                {navLink.name.toUpperCase()}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="space-y-1 pt-6 border-t border-white/10">
        <Link
          to="/settings"
          onClick={() => setIsMobileMenuOpen(false)}
          className="flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-xs font-bold tracking-wider text-brand-lightBlue/70 hover:bg-white/5 hover:text-white"
        >
          <Settings size={16} className="text-brand-midBlue" />
          SYSTEM SETTINGS
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-xs font-bold tracking-wider text-red-400 hover:bg-red-500/10 hover:text-red-300"
        >
          <LogOut size={16} />
          LOGOUT
        </button>
      </div>
    </aside>
  );
}

// Layout wrapping container for Admin and Worker dashboards
function SidebarLayout({ currentRole, user, isMobileMenuOpen, setIsMobileMenuOpen, unreadNotifications, navItems, location, onLogout }) {
  const getHeaderTitle = () => {
    if (currentRole === 'admin') {
      return location.pathname === '/admin' ? 'Dashboard Overview' : 
             location.pathname === '/admin/audit' ? 'Audit Console' :
             location.pathname === '/admin/map' ? 'Live Map View' :
             location.pathname === '/admin/workers' ? 'Worker Management' :
             location.pathname === '/admin/approvals' ? 'Worker Approval Queue' :
             location.pathname === '/admin/assignments' ? 'Admin Assignment Console' :
             location.pathname === '/admin/support' ? 'Support Inbox' :
             location.pathname === '/settings' ? 'System Settings' : 'Admin Portal';
    }
    if (location.pathname === '/settings') return 'System Settings';
    return location.pathname === '/worker' ? 'Worker Dashboard' :
           location.pathname.includes('/worker/tasks') ? 'Field Operations' :
           location.pathname.includes('/worker/map') ? 'Live Map View' : 'Worker Action View';
  };

  return (
    <div className="flex h-screen w-full bg-brand-bg font-sans overflow-hidden relative">
      {isMobileMenuOpen && (
        <div 
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-30 lg:hidden"
        />
      )}
      <Sidebar 
        isMobileMenuOpen={isMobileMenuOpen} 
        setIsMobileMenuOpen={setIsMobileMenuOpen} 
        currentRole={currentRole} 
        navItems={navItems} 
        location={location}
        onLogout={onLogout}
      />
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-ui-border/20 flex items-center justify-between gap-3 px-3 sm:px-6 lg:px-8 shrink-0 z-10">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button 
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2.5 rounded-xl bg-ui-inputBg/40 text-brand-blue hover:bg-ui-inputBg transition-colors"
              title="Toggle Menu"
            >
              <Menu size={18} />
            </button>
            <h2 className="text-sm sm:text-base lg:text-lg font-black text-brand-dark truncate">
              {getHeaderTitle()}
            </h2>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 lg:gap-6 shrink-0">
            {currentRole === 'worker' && (
              <HeaderSearch
                role="worker"
                placeholder="Search tasks..."
                className="relative hidden md:block"
                inputClassName="bg-ui-inputBg/40 border border-transparent focus:border-brand-blue/30 focus:bg-white text-brand-dark pl-10 pr-4 py-2 rounded-xl text-xs outline-none transition-all placeholder:text-ui-placeholder font-medium w-52"
              />
            )}

            <Link
              to="/settings"
              state={{ tab: 'notifications' }}
              className="relative p-2 rounded-xl hover:bg-ui-inputBg transition-colors text-brand-dark"
              title="Notifications"
            >
              <Bell size={20} />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-ui-danger rounded-full text-[9px] font-black text-white flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>

            {currentRole === 'admin' ? (
              <>
                <div className="text-right hidden md:block leading-none">
                  <p className="text-xs font-extrabold text-brand-dark">Welcome back, {user?.name || 'Administrator'}</p>
                  <p className="text-[10px] text-ui-placeholder font-bold">MCM Mirpur Division</p>
                </div>
                <Link to="/settings" title="Account settings">
                  <Avatar user={user} className="h-9 w-9 rounded-xl bg-brand-blue/10 border border-brand-blue/20 text-brand-blue shadow-sm" />
                </Link>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <div className="text-right hidden md:block leading-none">
                  <p className="text-xs font-extrabold text-brand-dark">{user?.name}</p>
                  <p className="text-[10px] text-ui-placeholder font-bold">{user?.title || 'Field Technician'}</p>
                </div>
                <Link to="/settings" title="Account settings">
                  <Avatar user={user} className="h-9 w-9 rounded-xl bg-brand-lightBlue/60 border border-brand-blue/20 text-brand-blue shadow-sm" />
                </Link>
              </div>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-auto relative flex flex-col bg-brand-bg">
          <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

// Shell layout component that renders the appropriate navbar/sidebar structure depending on active user role
export default function DashboardLayout({ role }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const currentRole = role || user?.role || 'citizen';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false); // Mobile menu open state
  const [unreadNotifications, setUnreadNotifications] = useState(0); // Unread notification badge count

  // Notification badge count
  useEffect(() => {
    // Store polls the API and fires NOTIFICATIONS_UPDATED_EVENT on changes
    const refresh = () => setUnreadNotifications(getUnreadNotificationCount());
    refresh();
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, refresh);
  }, [currentRole]);

  const citizenNav = [
    { name: 'Dashboard', path: '/citizen', icon: LayoutDashboard },
    { name: 'Map View', path: '/citizen/map', icon: Map },
    { name: 'My Reports', path: '/citizen/reports', icon: FileText },
    { name: 'New Report', path: '/citizen/report', icon: ClipboardCheck },
    { name: 'Track Report', path: '/citizen/track', icon: Search },
  ];

  const workerNav = [
    { name: 'Overview', path: '/worker', icon: LayoutDashboard },
    { name: 'Task List', path: '/worker/tasks', icon: FileText },
    { name: 'Live Map', path: '/worker/map', icon: Map },
  ];

  // Order requested by MCM administration
  const adminNav = [
    { name: 'Dashboard', path: '/admin', icon: LayoutDashboard },
    { name: 'Live Map', path: '/admin/map', icon: Map },
    { name: 'Workers', path: '/admin/workers', icon: Users },
    { name: 'Approvals', path: '/admin/approvals', icon: UserCheck },
    { name: 'Assignment', path: '/admin/assignments', icon: ClipboardCheck },
    { name: 'Audit', path: '/admin/audit', icon: FileText },
    { name: 'Support Inbox', path: '/admin/support', icon: LifeBuoy },
  ];

  const navItems = currentRole === 'admin' ? adminNav : currentRole === 'worker' ? workerNav : citizenNav;

  // Render Sidebar Layout for Admin / Worker roles
  if (currentRole === 'admin' || currentRole === 'worker') {
    if (currentRole === 'worker' && location.pathname === '/worker/action') {
      return (
        <div className="h-screen w-full bg-brand-bg font-sans overflow-y-auto">
          <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
          </ErrorBoundary>
        </div>
      );
    }
    return (
      <SidebarLayout
        currentRole={currentRole}
        user={user}
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        unreadNotifications={unreadNotifications}
        navItems={navItems}
        location={location}
        onLogout={handleLogout}
      />
    );
  }

  // Default return renders Citizen layout (horizontal header)
  return (
    <div className="flex flex-col h-screen w-full bg-brand-bg font-sans">
      <header className="h-16 bg-brand-blue text-white flex items-center justify-between gap-2 px-3 sm:px-6 shadow-md z-20 shrink-0">
        <div className="flex items-center gap-2 sm:gap-4 lg:gap-6 xl:gap-12 min-w-0">
          <button 
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label="Open menu"
            className="lg:hidden p-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition-colors"
          >
            {isMobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          <Link to={`/${currentRole}`} className="flex items-center gap-2.5 text-lg md:text-xl font-bold tracking-tight">
            <McmLogo framed className="h-8 w-8" frameClassName="rounded-lg p-0.5" />
            <span>MCM Mirpur</span>
          </Link>
          
          <nav className="hidden lg:flex space-x-1">
            {navItems.map((navLink) => {
              const isActive = location.pathname === navLink.path || (location.pathname.startsWith(navLink.path) && navLink.path !== `/${currentRole}`);
              return (
                <Link
                  key={navLink.name}
                  to={navLink.path}
                  className={`px-3 xl:px-4 py-2 flex items-center gap-2 rounded-md transition-colors text-sm font-medium whitespace-nowrap ${
                    isActive ? 'bg-white/10 text-white' : 'text-brand-lightBlue hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <navLink.icon size={16} />
                  {navLink.name}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 xl:gap-5">
          <HeaderSearch
            role="citizen"
            placeholder="Search incidents or ticket ID..."
            className="relative hidden xl:block"
            inputClassName="bg-ui-inputHover text-brand-dark pl-10 pr-4 py-2 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue w-64"
          />
          <Link
            to="/settings"
            state={{ tab: 'notifications' }}
            className="relative p-2 rounded-full hover:bg-white/10 transition-colors"
            title="Notifications"
          >
            <Bell size={20} />
            {unreadNotifications > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-ui-danger rounded-full border-2 border-brand-blue text-[9px] font-black text-white flex items-center justify-center">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </Link>
          <Link to="/settings" className="hidden xl:inline-flex items-center gap-1.5 text-xs font-bold text-brand-lightBlue hover:text-white" title="Account settings">
            <Settings size={16} />
            <span className="hidden xl:inline">Account Settings</span>
          </Link>
          <Link to="/settings" className="h-9 w-9 rounded-xl bg-white/20 border-2 border-white overflow-hidden shadow-lg cursor-pointer hover:bg-white/30 transition-colors" title="Account settings">
            <Avatar user={user} className="h-full w-full text-white" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="hidden lg:inline-flex items-center gap-1.5 text-xs font-bold text-red-200 hover:text-white bg-white/10 hover:bg-red-500/80 border border-white/15 px-3 py-2 rounded-xl transition-colors"
          >
            <LogOut size={15} />
            <span>Logout</span>
          </button>
        </div>
      </header>

      {isMobileMenuOpen && (
        <div className="lg:hidden bg-[#00275e] p-3 flex flex-col gap-1 z-30 shadow-lg border-b border-white/10 animate-in slide-in-from-top duration-200">
          {navItems.map((navLink) => {
            const isActive = location.pathname === navLink.path || (location.pathname.startsWith(navLink.path) && navLink.path !== `/${currentRole}`);
            return (
              <Link
                key={navLink.name}
                to={navLink.path}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`px-4 py-3 flex items-center gap-3 rounded-xl transition-all text-xs font-bold ${
                  isActive ? 'bg-white/15 text-white' : 'text-brand-lightBlue/80 hover:bg-white/5 hover:text-white'
                }`}
              >
                <navLink.icon size={16} />
                {navLink.name.toUpperCase()}
              </Link>
            );
          })}
          <Link
            to="/settings"
            onClick={() => setIsMobileMenuOpen(false)}
            className="px-4 py-3 flex items-center gap-3 rounded-xl transition-all text-xs font-bold text-brand-lightBlue/80 hover:bg-white/5 hover:text-white border-t border-white/5 mt-1"
          >
            <Settings size={16} />
            ACCOUNT SETTINGS
          </Link>
          <button
            type="button"
            onClick={() => {
              handleLogout();
              setIsMobileMenuOpen(false);
            }}
            className="w-full px-4 py-3 flex items-center gap-3 rounded-xl transition-all text-xs font-bold text-red-300 hover:bg-red-500/10"
          >
            <LogOut size={16} />
            LOGOUT
          </button>
        </div>
      )}

      <main className="flex-1 overflow-auto relative flex flex-col">
        <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
