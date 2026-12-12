import { useEffect, useState, useMemo } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Menu, Moon, Sun, LayoutDashboard, Users, Building2, Briefcase, Boxes, LogOut, Clock, Users2, Bus,
  CalendarDays, CheckSquare, Wallet, UserCircle, ScrollText, X, PanelLeftClose, PanelLeftOpen,
  ChevronDown, Settings2, Search, GraduationCap, BookOpen, UserRoundCheck, BellRing,
} from 'lucide-react';
import clsx from 'clsx';
import { toggleTheme, setColorTheme, COLOR_THEMES, selectColorTheme, selectColorThemeId } from '../features/theme/themeSlice';
import { selectCurrentUser, logoutUser } from '../features/auth/authSlice';
import NotificationBell from '../components/NotificationBell';
import GlobalSearch from '../components/GlobalSearch';
import TenantSwitcher from '../components/TenantSwitcher';
import { Avatar, Dropdown, BrandMark } from '../components/ui';
import { fullName, roleLabel } from '../utils/format';

const HR_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
const LEAD_ROLES = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'];

// Navigation is grouped by job-to-be-done. Items with `roles` are hidden
// for everyone else (the server enforces the same matrix).
const NAV_SECTIONS = [
  {
    title: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    title: 'People',
    items: [
      { to: '/employees', label: 'Employees', icon: Users, end: false },
      { to: '/departments', label: 'Departments', icon: Boxes },
      { to: '/designations', label: 'Designations', icon: Briefcase },
    ],
  },
  {
    title: 'Time & Leave',
    items: [
      { to: '/attendance', label: 'My Attendance', icon: Clock, end: true },
      { to: '/attendance/team', label: 'Team Attendance', icon: Users2, roles: LEAD_ROLES },
      { to: '/leaves', label: 'My Leave', icon: CalendarDays, end: true },
      { to: '/leaves/approvals', label: 'Leave Approvals', icon: CheckSquare, roles: LEAD_ROLES },
    ],
  },
  {
    title: 'Payroll',
    items: [
      { to: '/payroll', label: 'My Payroll', icon: Wallet, end: true },
      { to: '/payroll/manage', label: 'Manage Payroll', icon: Settings2, roles: HR_ROLES },
    ],
  },
  {
    title: 'Administration',
    roles: HR_ROLES,
    items: [
      { to: '/organization', label: 'Organization', icon: Building2, roles: HR_ROLES },
      { to: '/audit-logs', label: 'Audit Logs', icon: ScrollText, roles: HR_ROLES },
    ],
  },
];

const EDUCATION_NAV_SECTIONS = [
  { title: 'Education', items: [{ to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true }] },
  {
    title: 'Academic management',
    items: [
      { to: '/education/students', label: 'Students', icon: GraduationCap, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] },
      { to: '/education/faculty', label: 'Faculty', icon: Users, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] },
      { to: '/education/setup', label: 'Academic setup', icon: BookOpen, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD'] },
      { to: '/education/enrollments', label: 'Enrollments', icon: UserRoundCheck, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] },
      { to: '/education/attendance', label: 'Attendance', icon: CheckSquare, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'] },
      { to: '/education/operations', label: 'Timetable & insights', icon: CalendarDays, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'] },
      { to: '/education/services', label: 'Parent, fees & exams', icon: GraduationCap, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'] },
      { to: '/education/facilities', label: 'Transport, library & hostel', icon: Bus, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'STUDENT', 'PARENT'] },
      { to: '/education/analytics', label: 'Institution analytics', icon: Boxes, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] },
      { to: '/education/finance', label: 'Finance & report cards', icon: Wallet, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'STUDENT', 'PARENT'] },
    ],
  },
  { title: 'Account', items: [{ to: '/profile', label: 'My profile', icon: UserCircle }, { to: '/notification-preferences', label: 'Notification preferences', icon: BellRing }] },
];

const COLLAPSE_KEY = 'hrms-sidebar-collapsed';

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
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
  const isEducationTenant = ['SCHOOL', 'COLLEGE'].includes(user?.tenant?.type);
  const educationSections = EDUCATION_NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.map((item) => item.to === '/education/setup' && user?.tenant?.type !== 'COLLEGE'
      ? { ...item, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'] }
      : item),
  }));
  const sourceSections = isEducationTenant ? educationSections : NAV_SECTIONS;
  const sections = sourceSections.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || item.roles.includes(role)),
  })).filter((section) => section.items.length > 0 && (!section.roles || section.roles.includes(role)));

  const displayName = fullName(user?.employee || user?.faculty || user?.student) || user?.email || 'User';

  const sidebarContent = (
    <>
      <div className={clsx('flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 px-4 dark:border-slate-800', collapsed && 'lg:justify-center lg:px-0')}>
        <BrandMark />
        <span className={clsx('truncate text-[15px] font-semibold text-slate-900 dark:text-white', collapsed && 'lg:hidden')}>Enterprise HRMS</span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:hover:bg-slate-800"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {sections.map((section) => (
          <div key={section.title}>
            <p className={clsx('mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400', collapsed && 'lg:sr-only')}>
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    className={({ isActive }) =>
                      clsx(
                        'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                        collapsed && 'lg:justify-center lg:px-0',
                        isActive
                          ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-200'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-primary-600 dark:bg-primary-400" aria-hidden="true" />}
                        <Icon size={18} className="shrink-0" aria-hidden="true" />
                        <span className={clsx('truncate', collapsed && 'lg:hidden')}>{label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className={clsx('shrink-0 border-t border-slate-200 p-3 dark:border-slate-800', collapsed && 'lg:px-2')}>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          className={clsx(
            'hidden w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
            collapsed && 'lg:justify-center lg:px-0'
          )}
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          <span className={clsx(collapsed && 'lg:hidden')}>Collapse</span>
        </button>
      </div>
    </>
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

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <TenantSwitcher />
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
                    <p className="max-w-[160px] truncate text-xs font-medium leading-tight text-slate-900 dark:text-white">{displayName}</p>
                    <p className="text-[11px] leading-tight text-slate-500 dark:text-slate-400">{roleLabel(user?.role)}</p>
                  </div>
                  <ChevronDown size={14} className="hidden text-slate-400 lg:block" aria-hidden="true" />
                  <span className="sr-only">Account menu</span>
                </button>
              )}
              items={[
                { type: 'label', label: user?.email },
                { label: 'My profile', icon: UserCircle, onSelect: () => navigate('/profile') },
                { label: 'Notification preferences', icon: BellRing, onSelect: () => navigate('/notification-preferences') },
                { label: 'My attendance', icon: Clock, onSelect: () => navigate('/attendance') },
                { type: 'separator' },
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
            <div key={location.pathname} className="mx-auto w-full max-w-[1400px] animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
