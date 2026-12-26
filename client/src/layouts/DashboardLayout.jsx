import { useEffect, useState, useMemo } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Home, UserCheck, Clock, CalendarDays, Wallet, Building2,
  Search, Palette, Menu, CheckSquare, LogOut, Settings, ChevronDown, ChevronRight,
  Layers, User, Sun, Moon, Check, Users, BarChart2, FileText, Calendar as CalendarIcon
} from 'lucide-react';
import clsx from 'clsx';
import { toggleTheme, setColorTheme, COLOR_THEMES, selectColorTheme, selectColorThemeId } from '../features/theme/themeSlice';
import { selectCurrentUser, logoutUser } from '../features/auth/authSlice';
import NotificationBell from '../components/NotificationBell';
import GlobalSearch from '../components/GlobalSearch';
import { Avatar, Dropdown } from '../components/ui';
import { fullName, roleLabel } from '../utils/format';

const HR_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
const LEAD_ROLES = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'];

// HRONE Logo in crisp white with amber accent
function HROneLogo({ className = 'h-7' }) {
  return (
    <div className={clsx('flex items-center gap-1.5 select-none', className)}>
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-white font-black text-sm tracking-tighter backdrop-blur-xs shadow-xs border border-white/30">
        H
      </div>
      <span className="text-lg font-black tracking-tight text-white flex items-center">
        HR<span className="text-amber-300 font-extrabold ml-0.5">ONE</span>
      </span>
    </div>
  );
}

// 7 Main Module Sidebar Items
const SIDEBAR_ITEMS = [
  { id: 'home', to: '/dashboard', label: 'Home', icon: Home, end: true },
  { id: 'self_service', to: '/profile', label: 'Self Service', icon: UserCheck },
  { id: 'employee', to: '/employee/dashboard', label: 'Employees', icon: Users },
  { id: 'attendance', to: '/attendance', label: 'Attendance', icon: Clock },
  { id: 'leave', to: '/leaves/dashboard', label: 'Leave', icon: CalendarDays },
  { id: 'payroll', to: '/payroll', label: 'Payroll', icon: Wallet },
  { id: 'organization', to: '/organization', label: 'Organization', icon: Building2, roles: HR_ROLES },
];

// Sub-nav items shown on the TOP SECOND NAVBAR
const SUB_NAV_SECTIONS = {
  employee: [
    { to: '/employee/dashboard', label: 'Dashboard', end: true },
    { to: '/employee/on-job', label: 'On Job', end: true },
    // { to: '/employee/onboarding', label: 'Onboarding', end: true },
    // { to: '/employee/offboarded', label: 'Offboarded', end: true },
    // { to: '/employee/lifecycle', label: 'Lifecycle', end: true },
    // { to: '/employee/documents', label: 'Documents', end: true },
    // { to: '/employee/reports', label: 'Reports', end: true },
  ],

  leave: [
    { to: '/leaves/dashboard', label: 'Dashboard', end: true },
    { to: '/leaves', label: 'My Leaves', end: true },
    { to: '/leaves/types', label: 'Leave Types', roles: HR_ROLES },
    { to: '/leaves/plans', label: 'Leave Plans', roles: HR_ROLES },
    { to: '/leaves/balances', label: 'Leave Balances', roles: LEAD_ROLES },
    { to: '/leaves/approvals', label: 'Approvals', badge: '2', roles: LEAD_ROLES },
    { to: '/leaves/team-calendar', label: 'Team Calendar' },
    { to: '/leaves/accrual-rules', label: 'Accrual Rules', roles: HR_ROLES },
    { to: '/leaves/holidays', label: 'Holidays' },
  ],

  attendance: [
    { to: '/attendance', label: 'My Attendance', end: true },
    { to: '/attendance/team', label: 'Team Attendance', roles: LEAD_ROLES },
  ],

  self_service: [
    { to: '/profile', label: 'My Profile', end: true },
    { to: '/self-service/attendance', label: 'Attendance', end: true },
    { to: '/self-service/leaves', label: 'Leave', end: true },
    { to: '/self-service/payslips', label: 'Payslips', end: true },
    { to: '/self-service/documents', label: 'Documents', end: true },
    { to: '/self-service/expenses', label: 'Expenses', end: true },
    { to: '/self-service/performance', label: 'Performance', end: true },
    { to: '/self-service/assets-exit', label: 'Assets & Exit', end: true },
    { to: '/self-service/approvals', label: 'Approvals', end: true },
  ],

  payroll: [
    { to: '/payroll', label: 'My Payslips', end: true },
    { to: '/payroll/manage', label: 'Manage Payroll', roles: HR_ROLES },
  ],

  organization: [
    { to: '/organization', label: 'Organization Settings', end: true, roles: HR_ROLES },
    { to: '/employees', label: 'Employees', roles: LEAD_ROLES },
    { to: '/departments', label: 'Departments', roles: HR_ROLES },
    { to: '/designations', label: 'Designations', roles: HR_ROLES },
    { to: '/audit-logs', label: 'Audit Logs', roles: HR_ROLES },
  ],
};

function detectSectionFromPath(pathname) {
  if (pathname.startsWith('/employee') || pathname.startsWith('/employees')) return 'employee';
  if (pathname.startsWith('/leaves')) return 'leave';
  if (pathname.startsWith('/attendance')) return 'attendance';
  if (pathname.startsWith('/payroll')) return 'payroll';
  if (
    pathname.startsWith('/organization') ||
    pathname.startsWith('/departments') ||
    pathname.startsWith('/designations') ||
    pathname.startsWith('/audit-logs')
  ) {
    return 'organization';
  }
  if (pathname.startsWith('/self-service') || pathname.startsWith('/profile')) return 'self_service';
  return 'home';
}

// Theme Picker Dropdown
function ThemePicker() {
  const [open, setOpen] = useState(false);
  const dispatch = useDispatch();
  const currentId = useSelector(selectColorThemeId);
  const mode = useSelector((state) => state.theme.mode);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Change theme"
        className="relative flex h-8.5 w-8.5 items-center justify-center rounded-full hover:bg-white/10 text-white/90 transition"
      >
        <Palette size={18} />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-3 space-y-3 animate-fade-in">
            {/* Color Themes */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Theme Color</p>
              <div className="flex items-center gap-2">
                {Object.values(COLOR_THEMES).map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      dispatch(setColorTheme(theme.id));
                    }}
                    title={theme.label}
                    className={clsx(
                      'relative h-7 w-7 rounded-full transition-all duration-150 ring-offset-2 ring-offset-white dark:ring-offset-slate-900',
                      currentId === theme.id
                        ? 'ring-2 ring-slate-900 dark:ring-white scale-110'
                        : 'hover:scale-110'
                    )}
                    style={{ backgroundColor: theme.swatch }}
                  >
                    {currentId === theme.id && (
                      <Check size={12} className="absolute inset-0 m-auto text-white" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Dark / Light Mode Toggle */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Appearance</p>
              <button
                type="button"
                onClick={() => dispatch(toggleTheme())}
                className="flex items-center gap-2 w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                {mode === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                <span>{mode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const mode = useSelector((state) => state.theme.mode);
  const user = useSelector(selectCurrentUser);
  const colorTheme = useSelector(selectColorTheme);

  const activeSection = useMemo(() => detectSectionFromPath(location.pathname), [location.pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setSearchOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => document.getElementById('global-search-input')?.focus(), 50);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate('/login', { replace: true });
  };

  const role = user?.role;
  const displayName = fullName(user?.employee) || (user?.role === 'SUPER_ADMIN' ? ' VAISHALI KAUSHIK' : user?.email?.split('@')[0] || 'User');

  // Sub-navigation items for current active module
  const subNavItems = (SUB_NAV_SECTIONS[activeSection] || []).filter(
    (item) => !item.roles || item.roles.includes(role)
  );

  return (
    <div className="flex h-dvh flex-col bg-[#f1f3f7] dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-amber-400 focus:px-3 focus:py-2 focus:text-sm focus:text-slate-900 font-bold"
      >
        Skip to content
      </a>

      {/* TOP NAVBAR: Dynamic Theme Color */}
      <header
        className="app-chrome relative z-40 flex h-14 shrink-0 items-center justify-between px-3 sm:px-5 shadow-sm text-white select-none transition-colors duration-200"
        style={{ backgroundColor: colorTheme.navbar }}
      >
        {/* Left: Mobile Toggle + HRONE Logo */}
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white md:hidden transition"
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          {/* HRONE Logo */}
          <NavLink to="/dashboard" className="flex items-center gap-2 group shrink-0" title="HRONE Dashboard">
            <HROneLogo />
          </NavLink>
        </div>

        {/* Center: Search Bar */}
        <div className="hidden md:flex flex-1 max-w-md mx-6">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex items-center justify-between w-full h-8.5 rounded-full bg-white/95 px-3.5 text-xs text-slate-500 hover:bg-white shadow-inner transition focus:outline-none"
          >
            <div className="flex items-center gap-2">
              <Search size={14} className="text-slate-400" />
              <span>Search people, leave, payslips, pages</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-medium text-slate-400 bg-slate-100 rounded border border-slate-200">
              ⌘+K
            </kbd>
          </button>
        </div>

        {/* Right Side: Search Icon (mobile) + Theme Picker + Avatar */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="rounded-full p-2 text-white/80 hover:bg-white/10 md:hidden transition"
          >
            <Search size={18} aria-hidden="true" />
          </button>

          {/* Theme Picker (replaces bell icon) */}
          <ThemePicker />

          {/* User Profile Avatar with Dropdown */}
          <Dropdown
            trigger={({ ref, toggle, ...aria }) => (
              <button
                ref={ref}
                type="button"
                onClick={toggle}
                {...aria}
                className="flex items-center gap-1.5 rounded-full p-0.5 hover:ring-2 hover:ring-white/40 transition"
                title={displayName}
              >
                <div className="relative">
                  <Avatar src={user?.employee?.profileImageUrl} name={displayName} size={32} />
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2"
                    style={{ ringColor: colorTheme.navbar }}
                  />
                </div>
                <ChevronDown size={14} className="text-white/70 hidden sm:block" />
              </button>
            )}
            items={[
              { type: 'label', label: user?.email },
              { label: 'My Profile', icon: User, onSelect: () => navigate('/profile') },
              { label: 'My Attendance', icon: Clock, onSelect: () => navigate('/attendance') },
              { label: 'Leave Requests', icon: CalendarDays, onSelect: () => navigate('/leaves') },
              { label: 'Leave Approvals', icon: CheckSquare, onSelect: () => navigate('/leaves/approvals') },
              { label: 'Leave Plans & Policies', icon: Layers, onSelect: () => navigate('/leaves/plans') },
              { label: 'Organization Settings', icon: Building2, onSelect: () => navigate('/organization') },
              { type: 'separator' },
              { label: mode === 'dark' ? 'Light Mode' : 'Dark Mode', icon: Settings, onSelect: () => dispatch(toggleTheme()) },
              { label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: handleLogout },
            ]}
          />
        </div>
      </header>

      {/* Global Search Dialog Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center pt-16 px-4 bg-slate-900/40 backdrop-blur-md transition-opacity duration-200 animate-fade-in"
          onClick={() => setSearchOpen(false)}
        >
          <div className="w-full max-w-xl animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <GlobalSearch autoFocus />
          </div>
        </div>
      )}

      {/* BODY CONTAINER */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Mobile backdrop */}
        {mobileOpen && (
          <div
            className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs md:hidden"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* LEFT SIDEBAR */}
        <aside
          aria-label="Main sidebar"
          className={clsx(
            'app-chrome z-30 flex flex-col items-center bg-[#10192e] dark:bg-[#0b1120] text-slate-300 py-3 select-none transition-all duration-200 ease-out shrink-0 border-r border-slate-800/60',
            // Mobile: drawer
            'fixed inset-y-0 left-0 top-14 w-20 shadow-2xl md:relative md:top-0 md:shadow-none',
            mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
            'w-19 sm:w-20'
          )}
        >
          <nav className="flex-1 w-full space-y-2 px-1.5 flex flex-col items-center overflow-y-auto no-scrollbar">
            {SIDEBAR_ITEMS.filter((item) => !item.roles || item.roles.includes(role)).map((item) => {
              const Icon = item.icon;
              const isItemActive = activeSection === item.id;

              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  end={item.end}
                  className={clsx(
                    'relative flex flex-col items-center justify-center w-full py-2.5 px-1 rounded-xl text-[10.5px] font-medium tracking-tight transition-all duration-150 group',
                    isItemActive
                      ? 'text-white shadow-xs font-bold'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  )}
                  style={isItemActive ? { backgroundColor: colorTheme.navbar } : undefined}
                >
                  <div className="relative mb-1">
                    <Icon
                      size={20}
                      className={clsx(
                        'transition-transform duration-150 group-hover:scale-110',
                        isItemActive ? 'text-amber-300' : 'text-slate-400 group-hover:text-white'
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="truncate max-w-full leading-tight text-center">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* RIGHT COLUMN */}
        <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
          {/* TOP SECOND NAVBAR */}
          {subNavItems.length > 0 && (
            <div className="app-chrome relative z-20 flex h-11 shrink-0 items-center border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
              <nav className="flex items-center gap-1 sm:gap-2 h-full overflow-x-auto no-scrollbar" aria-label="Module tabs">
                {subNavItems.map((subItem) => (
                  <NavLink
                    key={subItem.to}
                    to={subItem.to}
                    end={subItem.end}
                    className={({ isActive }) =>
                      clsx(
                        'relative flex items-center gap-1.5 h-full px-3 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap',
                        isActive
                          ? 'font-extrabold'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                      )
                    }
                    style={({ isActive }) =>
                      isActive
                        ? { color: colorTheme.navbar }
                        : undefined
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span>{subItem.label}</span>
                        {subItem.badge && (
                          <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                            {subItem.badge}
                          </span>
                        )}
                        {isActive && (
                          <span
                            className="absolute bottom-0 inset-x-2 h-0.5 rounded-full"
                            style={{ backgroundColor: colorTheme.navbar }}
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            </div>
          )}

          {/* MAIN VIEWPORT CONTENT */}
          <main
            id="main-content"
            className="flex-1 min-w-0 overflow-y-auto bg-[#f8fafc] dark:bg-slate-950 p-4 sm:p-6 lg:p-8"
            tabIndex={-1}
          >
            <div key={location.pathname} className="mx-auto w-full  animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
