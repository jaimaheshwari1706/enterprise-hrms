import { useEffect, useState, useMemo } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, Moon, Sun, LayoutDashboard, Users, Building2, Briefcase, Boxes, LogOut, Clock, Users2,
  CalendarDays, CheckSquare, Wallet, UserCircle, ScrollText, X, PanelLeftClose, PanelLeftOpen,
  ChevronDown, Settings2, Search, Hexagon, ClipboardList, Tag, Folder, Scale, Settings, Calendar,
} from 'lucide-react';
import clsx from 'clsx';
import { toggleTheme } from '../features/theme/themeSlice';
import { selectCurrentUser, logoutUser } from '../features/auth/authSlice';
import NotificationBell from '../components/NotificationBell';
import GlobalSearch from '../components/GlobalSearch';
import { Avatar, Dropdown } from '../components/ui';
import { fullName, roleLabel } from '../utils/format';

const HR_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
const LEAD_ROLES = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'];

// Top Tabs requested by user:
// self service , employee , attendance , leave , payroll and organization on a top
const MODULE_TABS = [
  { id: 'self_service', label: 'Self Service', defaultPath: '/dashboard' },
  { id: 'employee', label: 'Employee', defaultPath: '/employees' },
  { id: 'attendance', label: 'Attendance', defaultPath: '/attendance' },
  { id: 'leave', label: 'Leave', defaultPath: '/leaves/dashboard' },
  { id: 'payroll', label: 'Payroll', defaultPath: '/payroll' },
  { id: 'organization', label: 'Organization', defaultPath: '/organization', roles: HR_ROLES },
];

// Sidebar navigation sections scoped by the active module tab
// Leave module exactly mirrors Image 2!
const MODULE_SECTIONS = {
  leave: [
    {
      title: 'OVERVIEW',
      items: [
        { to: '/leaves/dashboard', label: 'Dashboard', icon: Hexagon, iconColor: 'text-teal-600 dark:text-teal-400', end: true },
        { to: '/leaves', label: 'My Leaves', icon: ClipboardList, iconColor: 'text-amber-600 dark:text-amber-400', end: true },
        { to: '/leaves/team-calendar', label: 'Team Calendar', icon: CalendarDays, iconColor: 'text-indigo-500 dark:text-indigo-400', end: true },
      ],
    },
    {
      title: 'ADMIN',
      items: [
        { to: '/leaves/types', label: 'Leave Types', icon: Tag, iconColor: 'text-amber-500', roles: HR_ROLES },
        { to: '/leaves/plans', label: 'Leave Plans', icon: Folder, iconColor: 'text-amber-500', roles: HR_ROLES },
        { to: '/leaves/balances', label: 'Leave Balances', icon: Scale, iconColor: 'text-amber-500', roles: LEAD_ROLES },
        {
          to: '/leaves/approvals',
          label: 'Approvals',
          icon: CheckSquare,
          iconColor: 'text-emerald-500',
          badge: '4',
          roles: LEAD_ROLES,
        },
      ],
    },
    {
      title: 'SETTINGS',
      items: [
        { to: '/leaves/accrual-rules', label: 'Accrual Rules', icon: Settings, iconColor: 'text-purple-500', roles: HR_ROLES },
        { to: '/leaves/holidays', label: 'Holiday Calendar', icon: Calendar, iconColor: 'text-sky-500' },
      ],
    },
  ],

  employee: [
    {
      title: 'PEOPLE',
      items: [
        { to: '/employees', label: 'Employees', icon: Users, end: false },
        { to: '/departments', label: 'Departments', icon: Boxes },
        { to: '/designations', label: 'Designations', icon: Briefcase },
      ],
    },
  ],

  attendance: [
    {
      title: 'TIME & ATTENDANCE',
      items: [
        { to: '/attendance', label: 'My Attendance', icon: Clock, end: true },
        { to: '/attendance/team', label: 'Team Attendance', icon: Users2, roles: LEAD_ROLES },
      ],
    },
  ],

  self_service: [
    {
      title: 'SELF SERVICE',
      items: [
        { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/attendance', label: 'My Attendance', icon: Clock, end: true },
        { to: '/leaves', label: 'My Leaves', icon: CalendarDays, end: true },
        { to: '/payroll', label: 'My Payroll', icon: Wallet, end: true },
        { to: '/profile', label: 'My Profile', icon: UserCircle, end: true },
      ],
    },
  ],

  payroll: [
    {
      title: 'PAYROLL',
      items: [
        { to: '/payroll', label: 'My Payroll', icon: Wallet, end: true },
        { to: '/payroll/manage', label: 'Manage Payroll', icon: Settings2, roles: HR_ROLES },
      ],
    },
  ],

  organization: [
    {
      title: 'ADMINISTRATION',
      items: [
        { to: '/organization', label: 'Organization Settings', icon: Building2, roles: HR_ROLES },
        { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: HR_ROLES },
      ],
    },
  ],
};

function detectModuleFromPath(pathname) {
  if (pathname.startsWith('/leaves')) return 'leave';
  if (pathname.startsWith('/employees') || pathname.startsWith('/departments') || pathname.startsWith('/designations')) return 'employee';
  if (pathname.startsWith('/attendance')) return 'attendance';
  if (pathname.startsWith('/payroll')) return 'payroll';
  if (pathname.startsWith('/organization') || pathname.startsWith('/audit-logs')) return 'organization';
  return 'self_service';
}

const COLLAPSE_KEY = 'sidebar_collapsed';

export default function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const mode = useSelector((state) => state.theme.mode);
  const user = useSelector(selectCurrentUser);

  // Sync active module tab with URL
  const currentModule = useMemo(() => detectModuleFromPath(location.pathname), [location.pathname]);
  const [activeTab, setActiveTab] = useState(currentModule);

  useEffect(() => {
    setActiveTab(currentModule);
  }, [currentModule]);

  // Close the mobile drawer automatically whenever the route changes.
  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  // Escape closes the drawer; ⌘K / Ctrl+K focuses global search.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        document.getElementById('global-search-input')?.focus();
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

  // Filter sections by role
  const rawSections = MODULE_SECTIONS[activeTab] || MODULE_SECTIONS.self_service;
  const sections = rawSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.roles || item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0 && (!section.roles || section.roles.includes(role)));

  const displayName = fullName(user?.employee) || user?.email || 'User';

  const handleSelectTab = (tab) => {
    setActiveTab(tab.id);
    navigate(tab.defaultPath);
  };

  const sidebarContent = (
    <>
      {/* Brand logo */}
      <div className={clsx('flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 px-4 dark:border-slate-800', collapsed && 'md:justify-center md:px-0')}>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#563dbe] to-[#7861d8] text-white font-black text-sm shadow-md">
          H
        </div>
        <span className={clsx('flex items-center text-lg font-black tracking-tight text-slate-900 dark:text-white', collapsed && 'md:hidden')}>
          HR
          <span className="ml-0.5 rounded bg-gradient-to-r from-[#563dbe] to-[#7861d8] bg-clip-text text-transparent">
            ONE
          </span>
        </span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 md:hidden dark:hover:bg-slate-800"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Navigation List for current module (Matches Image 2 when in Leave) */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {sections.map((section) => (
          <div key={section.title}>
            <p className={clsx('mb-1.5 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500', collapsed && 'md:sr-only')}>
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map(({ to, label, icon: Icon, iconColor, badge, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      clsx(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                        collapsed && 'md:justify-center md:px-0',
                        isActive
                          ? 'bg-[#563dbe]/10 text-[#563dbe] dark:bg-indigo-950/50 dark:text-indigo-300 font-semibold'
                          : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-[#563dbe] dark:bg-indigo-400" aria-hidden="true" />}
                        <Icon size={18} className={clsx('shrink-0', iconColor || '')} aria-hidden="true" />
                        <span className={clsx('truncate', collapsed && 'md:hidden')}>{label}</span>

                        {/* Optional badge counter (e.g. "4" on Approvals matching Image 2) */}
                        {badge && !collapsed && (
                          <span className="ml-auto flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            {badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Collapse button */}
      <div className={clsx('shrink-0 border-t border-slate-200 p-3 dark:border-slate-800', collapsed && 'md:px-2')}>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          className={clsx(
            'hidden w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800 md:flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
            collapsed && 'md:justify-center md:px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          <span className={clsx(collapsed && 'md:hidden')}>Collapse</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh bg-slate-50 dark:bg-slate-950">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-primary-600 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 animate-fade-in bg-slate-900/50 backdrop-blur-[1px] md:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      {/* Sidebar - visible from md (768px+) upwards */}
      <aside
        aria-label="Sidebar"
        className={clsx(
          'app-chrome fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-slate-900',
          'md:relative md:z-40 md:max-w-none md:translate-x-0 md:transition-[width] md:duration-200',
          'md:shadow-[6px_0_28px_0_rgba(15,23,42,0.06)] dark:md:shadow-[8px_0_32px_0_rgba(0,0,0,0.5)]',
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0',
          collapsed ? 'md:w-17' : 'md:w-64'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header: Search & Profile */}
        <header className="app-chrome relative z-30 flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-4 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
          {/* Left: Mobile hamburger or toggle button */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 768) {
                  setMobileOpen((o) => !o);
                } else {
                  setCollapsed((c) => !c);
                }
              }}
              aria-label="Toggle navigation"
              className={clsx(
                'rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800',
                !collapsed && 'md:hidden'
              )}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Center: Search */}
          <div className="hidden shrink-0 md:block md:w-72 lg:w-88">
            <GlobalSearch />
          </div>

          {/* Right: Actions */}
          <div className="flex flex-1 items-center justify-end gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((o) => !o)}
              aria-label="Search"
              aria-expanded={searchOpen}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <Search size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => dispatch(toggleTheme())}
              aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={mode === 'dark' ? 'Light mode' : 'Dark mode'}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {mode === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            <NotificationBell />
            <Dropdown
              trigger={({ ref, toggle, ...aria }) => (
                <button
                  ref={ref}
                  type="button"
                  onClick={toggle}
                  {...aria}
                  className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Avatar src={user?.employee?.profileImageUrl} name={displayName} size={30} />
                  <div className="hidden text-left lg:block">
                    <p className="max-w-40 truncate text-xs font-medium leading-tight text-slate-900 dark:text-white">{displayName}</p>
                    <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">{roleLabel(user?.role)}</p>
                  </div>
                  <ChevronDown size={14} className="hidden text-slate-400 lg:block" aria-hidden="true" />
                  <span className="sr-only">Account menu</span>
                </button>
              )}
              items={[
                { type: 'label', label: user?.email },
                { label: 'My profile', icon: UserCircle, onSelect: () => navigate('/profile') },
                { label: 'My attendance', icon: Clock, onSelect: () => navigate('/attendance') },
                { type: 'separator' },
                { label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: handleLogout },
              ]}
            />
          </div>
        </header>

        {/* ═══════════════════════════════════════════════════════════════════
            TOP MODULE TABS STRIP
            Tabs: Self Service, Employee, Attendance, Leave, Payroll, Organization
            ═══════════════════════════════════════════════════════════════════ */}
        <div className="app-chrome relative z-20 border-b border-slate-200/80 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <nav className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar py-1">
            {MODULE_TABS.filter((tab) => !tab.roles || tab.roles.includes(role)).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab)}
                  className={clsx(
                    'relative px-3.5 py-2 text-xs sm:text-sm font-semibold transition whitespace-nowrap rounded-lg',
                    isActive
                      ? 'bg-[#563dbe]/10 text-[#563dbe] dark:bg-indigo-950/60 dark:text-indigo-300 font-bold'
                      : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                  )}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-[#563dbe] dark:bg-indigo-400 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {searchOpen && (
          <div className="relative z-30 border-b border-slate-200 bg-white p-3 md:hidden dark:border-slate-800 dark:bg-slate-900">
            <GlobalSearch autoFocus />
          </div>
        )}

        <main id="main-content" className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-8" tabIndex={-1}>
          <div key={location.pathname} className="mx-auto w-full max-w-[1400px] animate-fade-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
