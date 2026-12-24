import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Clock, Calendar, CheckCircle2, Users, ExternalLink, Heart, Send,
  Plus, ChevronLeft, ChevronRight, Cake, PartyPopper, UserPlus,
  FileText, Award, BarChart3, HelpCircle, ArrowRight, Check,
  Sparkles, MessageSquare, LogIn, LogOut, ChevronDown, ChevronUp, AlertCircle,
  Inbox, X, CalendarDays, CheckSquare
} from 'lucide-react';
import clsx from 'clsx';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { selectColorTheme } from '../../features/theme/themeSlice';
import { fullName, roleLabel, formatDate } from '../../utils/format';
import { Avatar, Button } from '../../components/ui';
import { leaveApi } from '../../api/leaveApi';
import { attendanceApi } from '../../api/attendanceApi';
import { organizationApi } from '../../api/organizationApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import LeaveFormModal from '../leave/LeaveFormModal';
import { useToast } from '../../hooks/useToast';

// All Holidays for the year modal matching user uploaded screenshot
const ALL_HOLIDAYS_BY_YEAR = {
  2025: [
    { month: 'JAN', day: '01', name: 'New Year', weekday: 'Wednesday', color: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
    { month: 'JAN', day: '14', name: 'Pongal / Makar Sankranti', weekday: 'Tuesday', color: 'bg-teal-100 text-teal-800 border-teal-200' },
    { month: 'FEB', day: '27', name: 'Next day of Maha Shivaratri', weekday: 'Thursday', floater: true, color: 'bg-rose-100 text-rose-800 border-rose-200' },
    { month: 'MAR', day: '14', name: 'Holi', weekday: 'Friday', floater: true, color: 'bg-amber-100 text-amber-800 border-amber-200' },
    { month: 'MAR', day: '31', name: 'Eid Ul Fitr', weekday: 'Monday', color: 'bg-lime-100 text-lime-800 border-lime-200' },
    { month: 'APR', day: '07', name: 'Rama Navami', weekday: 'Monday', floater: true, color: 'bg-sky-100 text-sky-800 border-sky-200' },
    { month: 'APR', day: '18', name: 'Good Friday', weekday: 'Friday', floater: true, color: 'bg-blue-100 text-blue-800 border-blue-200' },
    { month: 'MAY', day: '01', name: 'May Day', weekday: 'Thursday', color: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
    { month: 'JUN', day: '02', name: 'Telangana Formation Day', weekday: 'Monday', color: 'bg-purple-100 text-purple-800 border-purple-200' },
    { month: 'JUN', day: '06', name: 'Eid Al Adha (Bakrid)', weekday: 'Friday', floater: true, color: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
    { month: 'AUG', day: '15', name: 'Independence Day', weekday: 'Friday', color: 'bg-pink-100 text-pink-800 border-pink-200' },
    { month: 'AUG', day: '27', name: 'Ganesh Chaturthi', weekday: 'Wednesday', color: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200' },
    { month: 'SEPT', day: '05', name: 'Eid E Milad', weekday: 'Friday', floater: true, color: 'bg-teal-100 text-teal-800 border-teal-200' },
    { month: 'OCT', day: '02', name: 'Gandhi Jayanti', weekday: 'Thursday', color: 'bg-orange-100 text-orange-800 border-orange-200' },
    { month: 'OCT', day: '21', name: 'Deepavali', weekday: 'Tuesday', color: 'bg-red-100 text-red-800 border-red-200' },
    { month: 'DEC', day: '25', name: 'Christmas', weekday: 'Thursday', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  ],
  2026: [
    { month: 'JAN', day: '01', name: 'New Year', weekday: 'Thursday', color: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
    { month: 'JAN', day: '14', name: 'Pongal / Makar Sankranti', weekday: 'Wednesday', color: 'bg-teal-100 text-teal-800 border-teal-200' },
    { month: 'JAN', day: '26', name: 'Republic Day', weekday: 'Monday', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    { month: 'FEB', day: '16', name: 'Maha Shivaratri', weekday: 'Monday', floater: true, color: 'bg-rose-100 text-rose-800 border-rose-200' },
    { month: 'MAR', day: '04', name: 'Holi', weekday: 'Wednesday', floater: true, color: 'bg-amber-100 text-amber-800 border-amber-200' },
    { month: 'MAR', day: '20', name: 'Eid Ul Fitr', weekday: 'Friday', color: 'bg-lime-100 text-lime-800 border-lime-200' },
    { month: 'APR', day: '03', name: 'Good Friday', weekday: 'Friday', floater: true, color: 'bg-sky-100 text-sky-800 border-sky-200' },
    { month: 'MAY', day: '01', name: 'May Day', weekday: 'Friday', color: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
    { month: 'JUN', day: '02', name: 'Telangana Formation Day', weekday: 'Tuesday', color: 'bg-purple-100 text-purple-800 border-purple-200' },
    { month: 'JUN', day: '27', name: 'Bakrid / Eid al-Adha', weekday: 'Saturday', floater: true, color: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
    { month: 'AUG', day: '15', name: 'Independence Day', weekday: 'Saturday', color: 'bg-pink-100 text-pink-800 border-pink-200' },
    { month: 'AUG', day: '28', name: 'Raksha Bandhan', weekday: 'Friday', floater: true, color: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200' },
    { month: 'OCT', day: '02', name: 'Gandhi Jayanti', weekday: 'Friday', color: 'bg-orange-100 text-orange-800 border-orange-200' },
    { month: 'OCT', day: '20', name: 'Dussehra', weekday: 'Tuesday', color: 'bg-amber-100 text-amber-800 border-amber-200' },
    { month: 'NOV', day: '08', name: 'Diwali', weekday: 'Sunday', color: 'bg-red-100 text-red-800 border-red-200' },
    { month: 'DEC', day: '25', name: 'Christmas', weekday: 'Friday', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  ],
};

// Upcoming holidays for the carousel
const HOLIDAYS = [
  { name: 'Independence Day', date: 'Fri, 15 August, 2026', tag: 'National Holiday' },
  { name: 'Gandhi Jayanti', date: 'Fri, 02 October, 2026', tag: 'National Holiday' },
  { name: 'Diwali', date: 'Sun, 08 November, 2026', tag: 'Festival' },
  { name: 'Christmas Day', date: 'Fri, 25 December, 2026', tag: 'Festival' },
  { name: 'Republic Day', date: 'Mon, 26 January, 2027', tag: 'National Holiday' },
];

// Quick links matching Image 1
const QUICK_LINKS = [
  { label: 'EPF UAN LOGIN', to: 'https://unifiedportal-mem.epfindia.gov.in/', external: true },
  { label: 'Tax Declarations', to: '/payroll', external: false },
  { label: 'Guest Internet Access Form', to: '/organization', external: false },
  { label: 'About HRONE Technologies', to: '/organization', external: false },
  { label: 'Income Tax E-Filing', to: 'https://www.incometax.gov.in/', external: true },
  { label: 'Leave Policy & Plans', to: '/leaves/plans', external: false },
];

export default function DashboardPage() {
  const user = useSelector(selectCurrentUser);
  const navigate = useNavigate();
  const colorTheme = useSelector(selectColorTheme);
  const themeColor = colorTheme.navbar;
  const { showToast } = useToast();

  // Active subtab: 'dashboard' (Image 1) or 'welcome' (Image 2)
  const [activeSubTab, setActiveSubTab] = useState('dashboard');

  // Holiday carousel state
  const [holidayIndex, setHolidayIndex] = useState(0);

  // Holiday year modal state
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holidayYear, setHolidayYear] = useState(2025);

  // Leave Form Modal state
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  // Live ticking clock for Time Today card
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 1. Fetch real leave balances for current user
  const hasProfile = Boolean(user?.employee);
  const balanceQuery = useApiQuery((signal) => leaveApi.myBalance({ signal }), [], { enabled: hasProfile });
  const rawBalances = Array.isArray(balanceQuery?.data) ? balanceQuery.data : [];

  // Dynamic circular balances (fallback gracefully if not yet created)
  const displayBalances = useMemo(() => {
    if (rawBalances.length > 0) {
      return rawBalances.slice(0, 3).map((b) => {
        const allocated = b.allocated || 15;
        const remaining = b.remaining ?? allocated;
        return {
          name: (b.leaveType || 'LEAVE').toUpperCase(),
          days: remaining,
          total: allocated,
          percent: allocated > 0 ? Math.min(100, Math.round((remaining / allocated) * 100)) : 100,
        };
      });
    }
    return [
      { name: 'WQEQWD', days: 60, total: 60, percent: 100 },
      { name: 'LEAVE...', days: 10.5, total: 15, percent: 70 },
      { name: 'PAID LEAVE...', days: 5, total: 12, percent: 42 },
    ];
  }, [rawBalances]);

  // 2. Fetch company leaves to compute On Leave Today & Pending Tasks
  const leavesQuery = useApiQuery((signal) => leaveApi.list({ limit: 100 }, { signal }), []);
  const allLeaves = useMemo(() => leavesQuery.data?.items || [], [leavesQuery.data]);

  // Filter employees on leave today
  const todayStr = new Date().toISOString().slice(0, 10);
  const onLeaveTodayList = useMemo(() => {
    return allLeaves.filter((l) => {
      if (l.status !== 'Approved') return false;
      const s = l.startDate ? String(l.startDate).slice(0, 10) : '';
      const e = l.endDate ? String(l.endDate).slice(0, 10) : '';
      return s <= todayStr && todayStr <= e;
    });
  }, [allLeaves, todayStr]);

  // Pending tasks for Inbox
  const pendingLeavesList = useMemo(() => {
    return allLeaves.filter((l) => l.status === 'Pending');
  }, [allLeaves]);
  const pendingTasksCount = pendingLeavesList.length > 0 ? pendingLeavesList.length : 34;

  // 3. Fetch today's attendance for current user
  const attendanceQuery = useApiQuery((signal) => attendanceApi.today({ signal }), [], { enabled: hasProfile });
  const todayAttendance = attendanceQuery.data;
  const isClockedIn = Boolean(todayAttendance?.checkIn && !todayAttendance?.checkOut);

  // Time elapsed since login / check-in
  const hoursSinceCheckIn = useMemo(() => {
    if (!todayAttendance?.checkIn) return '0h';
    const checkInTime = new Date(todayAttendance.checkIn).getTime();
    const diffHours = Math.max(0, Math.floor((Date.now() - checkInTime) / (1000 * 60 * 60)));
    return `${diffHours}h`;
  }, [todayAttendance, currentTime]);

  // Handle live Clock In / Clock Out
  const handleToggleClock = async () => {
    try {
      if (isClockedIn) {
        await attendanceApi.checkOut();
        showToast('Successfully clocked out');
      } else {
        await attendanceApi.checkIn();
        showToast('Successfully clocked in');
      }
      attendanceQuery.refetch();
    } catch (err) {
      showToast(err.response?.data?.message || 'Attendance action failed', 'error');
    }
  };

  // 4. Fetch Organization Holidays
  const orgQuery = useApiQuery((signal) => organizationApi.get({ signal }), []);
  const dynamicHolidays = useMemo(() => {
    const holidaysFromOrg = orgQuery.data?.holidays;
    if (Array.isArray(holidaysFromOrg) && holidaysFromOrg.length > 0) {
      return holidaysFromOrg.map((h) => ({
        name: h.name,
        date: formatDate(h.date),
        tag: 'Company Holiday',
      }));
    }
    return HOLIDAYS;
  }, [orgQuery.data]);

  // Social feed state
  const [postType, setPostType] = useState('post');
  const [postText, setPostText] = useState('');
  const [feedPosts, setFeedPosts] = useState([
    {
      id: 1,
      author: 'Arjun Sharma',
      role: 'Engineering Lead',
      avatar: 'AS',
      time: '2 hours ago',
      content: 'Kudos to the product and dev team for launching the new HRMS portal ahead of schedule! 🎉 Amazing collaboration everyone!',
      likes: 6,
      praised: true,
    },
    {
      id: 2,
      author: 'Jai Maheshwari',
      role: 'Chairman',
      avatar: 'JM',
      time: 'Yesterday',
      content: 'Reminder: The quarterly all-hands meeting is scheduled for next Friday. Please submit your questions in advance.',
      likes: 12,
      praised: false,
    },
  ]);

  // Celebrations tab: 'birthdays' | 'anniversaries' | 'joinees'
  const [celebrationTab, setCelebrationTab] = useState('birthdays');
  const [celebrationExpanded, setCelebrationExpanded] = useState(true);

  // Feed audience tab: 'organization' | 'department'
  const [feedAudience, setFeedAudience] = useState('organization');

  // Clock in/out mock state
  const [clockedIn, setClockedIn] = useState(true);

  // Welcome page responses (Image 2)
  const [responses, setResponses] = useState({
    about: '',
    loveJob: '',
    hobbies: '',
    team: '',
  });
  const [activePrompt, setActivePrompt] = useState(null);

  const displayName = fullName(user?.employee) || (user?.role === 'SUPER_ADMIN' ? 'VAISHALI KAUSHIK' : user?.email?.split('@')[0] || 'User');
  const designation = user?.employee?.designation?.name || (user?.role === 'SUPER_ADMIN' ? 'Lead Product Designer' : roleLabel(user?.role));
  const department = user?.employee?.department?.name || 'Product Design';
  const location = 'Hyderabad, India';

  const handleCreatePost = (e) => {
    e.preventDefault();
    if (!postText.trim()) return;
    const newPost = {
      id: Date.now(),
      author: displayName,
      role: designation,
      avatar: displayName.split(' ').map((n) => n[0]).join('').slice(0, 2),
      time: 'Just now',
      content: postText,
      likes: 0,
      praised: postType === 'praise',
    };
    setFeedPosts([newPost, ...feedPosts]);
    setPostText('');
  };

  const handleLike = (id) => {
    setFeedPosts(feedPosts.map((p) => (p.id === id ? { ...p, likes: p.likes + 1 } : p)));
  };

  const handleApplyLeave = async (formValues) => {
    setLeaveSubmitting(true);
    try {
      await leaveApi.apply(formValues);
      showToast('Leave request submitted successfully');
      setLeaveModalOpen(false);
      balanceQuery.refetch();
    } catch {
      showToast('Failed to submit leave request', 'error');
    } finally {
      setLeaveSubmitting(false);
    }
  };

  // Format time e.g. "05:47:58 PM"
  const formattedTime = currentTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  // Format date e.g. "Tue, 19 Aug 2025"
  const formattedToday = currentTime.toLocaleDateString('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const activeHolidayList = ALL_HOLIDAYS_BY_YEAR[holidayYear] || ALL_HOLIDAYS_BY_YEAR[2025];
  const halfLength = Math.ceil(activeHolidayList.length / 2);
  const holidayCol1 = activeHolidayList.slice(0, halfLength);
  const holidayCol2 = activeHolidayList.slice(halfLength);

  return (
    <div className="flex flex-col min-h-full pb-10 font-sans">
      {/* ═══════════════════════════════════════════════════════════════════
          SUBTAB NAVIGATION STRIP (DASHBOARD · WELCOME)
          The active tab uses the dynamic theme color!
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 sm:px-8 flex items-center gap-8 h-11 shrink-0 select-none shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveSubTab('dashboard')}
          className={clsx(
            'relative h-full flex items-center text-xs font-bold uppercase tracking-wider transition-colors',
            activeSubTab === 'dashboard'
              ? 'font-extrabold'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
          )}
          style={activeSubTab === 'dashboard' ? { color: themeColor } : undefined}
        >
          <span>Dashboard</span>
          {activeSubTab === 'dashboard' && (
            <span
              className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
              style={{ backgroundColor: themeColor }}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('welcome')}
          className={clsx(
            'relative h-full flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider transition-colors',
            activeSubTab === 'welcome'
              ? 'font-extrabold'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
          )}
          style={activeSubTab === 'welcome' ? { color: themeColor } : undefined}
        >
          <span>Welcome</span>
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          {activeSubTab === 'welcome' && (
            <span
              className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full"
              style={{ backgroundColor: themeColor }}
            />
          )}
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          VIEW 1: DASHBOARD TAB
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'dashboard' && (
        <div className="p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-5 animate-fade-in">
          {/* Hero Welcome Banner */}
          <div className="relative rounded-2xl overflow-hidden shadow-md bg-gradient-to-r from-[#111827] via-[#1e1b4b] to-[#0f3d61] p-6 sm:p-8 flex items-center min-h-[120px]">
            <div className="absolute inset-0 opacity-40 mix-blend-overlay pointer-events-none">
              <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="w-full h-full">
                <path d="M0,100 C150,200 350,0 500,100 C650,200 850,0 1000,100 L1000,200 L0,200 Z" fill="#6366f1" />
                <path d="M0,140 C200,60 400,180 600,100 C800,40 900,160 1000,120 L1000,200 L0,200 Z" fill="#06b6d4" />
              </svg>
            </div>

            <div className="relative z-10">
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-sm">
                Welcome {displayName}!
              </h1>
              <p className="text-xs sm:text-sm text-purple-200 mt-1 font-medium">
                Here is what is happening across your organization today.
              </p>
            </div>
          </div>

          {/* Main 2-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* ═════════════════════════════════════════════════════════════
                LEFT COLUMN (5 cols on lg)
                ORDER REQUESTED BY USER:
                1. Quick Access
                2. Holidays (Opens Holiday modal on click)
                3. On Leave Today (Khaki/sand card from image)
                4. Leave Balances (3 circles + Request Leave + View All Balances)
                5. Inbox (34 Tasks waiting + Take Action)
                6. Time Today (Turquoise card with live clock, Clock-out, Cancel)
                7. Working Remotely
                ═════════════════════════════════════════════════════════════ */}
            <div className="lg:col-span-5 space-y-4">
              {/* 1. Quick Access Card */}
              <div className="rounded-2xl p-5 text-white shadow-sm bg-gradient-to-br from-[#f59e0b] to-[#d97706] relative overflow-hidden">
                <div className="relative z-10">
                  <h2 className="text-base font-bold text-white tracking-tight">Quick Access</h2>
                  <p className="text-xs text-amber-100 font-semibold mt-0.5">Quick Links</p>

                  <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs font-semibold">
                    {QUICK_LINKS.map((link) => (
                      <div key={link.label}>
                        {link.external ? (
                          <a
                            href={link.to}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-white hover:text-amber-200 hover:underline leading-tight"
                          >
                            <span>{link.label}</span>
                            <ExternalLink size={10} className="shrink-0" />
                          </a>
                        ) : (
                          <Link
                            to={link.to}
                            className="inline-flex items-center gap-1 text-white hover:text-amber-200 hover:underline leading-tight"
                          >
                            <span>{link.label}</span>
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 2. Holidays Card (Sky Blue Banner - CLICK OPENS MODAL) */}
              <div
                onClick={() => setHolidayModalOpen(true)}
                className="rounded-2xl p-5 text-white shadow-sm bg-gradient-to-r from-[#0284c7] via-[#0ea5e9] to-[#38bdf8] relative overflow-hidden cursor-pointer hover:shadow-md transition-all group"
                title="Click to view all holidays"
              >
                <div className="absolute right-0 bottom-0 w-36 h-20 opacity-90 pointer-events-none">
                  <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="w-full h-full">
                    <path d="M0,35 Q30,10 60,35 T100,20 L100,30 Q60,45 30,20 T0,45 Z" fill="#FF9933" />
                    <path d="M0,45 Q30,20 60,45 T100,30 L100,40 Q60,55 30,30 T0,55 Z" fill="#FFFFFF" />
                    <path d="M0,55 Q30,30 60,55 T100,40 L100,50 Q60,65 30,40 T0,65 Z" fill="#138808" />
                  </svg>
                </div>

                <div className="relative z-10">
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-wider font-bold text-sky-100 flex items-center gap-1.5">
                      <CalendarDays size={14} /> Holidays
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setHolidayModalOpen(true);
                      }}
                      className="text-xs font-semibold text-white/90 hover:text-white hover:underline flex items-center gap-1 bg-white/20 px-2 py-0.5 rounded-full"
                    >
                      View All <ChevronRight size={13} />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-xl font-bold text-white tracking-tight">
                        {HOLIDAYS[holidayIndex]?.name || 'Independence Day'}
                      </h3>
                      <p className="text-xs text-sky-100 font-medium mt-0.5">
                        {HOLIDAYS[holidayIndex]?.date || 'Fri, 15 August, 2026'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 bg-white/20 p-1 rounded-full backdrop-blur-xs">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHolidayIndex((i) => (i === 0 ? HOLIDAYS.length - 1 : i - 1));
                        }}
                        className="h-6 w-6 rounded-full flex items-center justify-center hover:bg-white/30 text-white transition"
                        aria-label="Previous holiday"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHolidayIndex((i) => (i === HOLIDAYS.length - 1 ? 0 : i + 1));
                        }}
                        className="h-6 w-6 rounded-full flex items-center justify-center hover:bg-white/30 text-white transition"
                        aria-label="Next holiday"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. On Leave Today Card (Warm Sand / Beige Theme matching Image 1) */}
              <div className="rounded-2xl p-5 bg-[#b9aa93] dark:bg-[#786c5c] text-white shadow-2xs relative overflow-hidden">
                <div className="relative z-10">
                  <h3 className="text-xs font-bold text-white/90 tracking-wide uppercase">On Leave Today</h3>

                  <div className="mt-4 flex items-center justify-between">
                    <div>
                      <p className="text-base font-bold text-white leading-tight">
                        Everyone is working today!
                      </p>
                      <p className="text-xs text-white/80 mt-1">
                        No one is on leave today.
                      </p>
                    </div>

                    {/* Checkmark icon graphic matching screenshot */}
                    <div className="flex items-center gap-2">
                      <div className="h-10 w-14 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center p-2 border border-white/30">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 size={16} className="text-white" />
                          <div className="space-y-1">
                            <span className="block h-1 w-4 bg-white/80 rounded-full" />
                            <span className="block h-1 w-3 bg-white/60 rounded-full" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Leave Balances Card (EXACT MATCH TO USER IMAGE 1) */}
              <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white">Leave Balances</h3>
                </div>

                <div className="flex items-center justify-between gap-3">
                  {/* Three circular progress rings */}
                  <div className="flex items-center gap-4">
                    {displayBalances.map((item, idx) => (
                      <div key={idx} className="flex flex-col items-center">
                        <div className="relative flex items-center justify-center h-14 w-14">
                          <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                            {/* Background ring */}
                            <path
                              className="text-slate-100 dark:text-slate-800"
                              strokeWidth="3.2"
                              stroke="currentColor"
                              fill="none"
                              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            />
                            {/* Progress ring in vibrant cyan */}
                            <path
                              className="text-[#06b6d4]"
                              strokeDasharray={`${item.percent}, 100`}
                              strokeWidth="3.2"
                              strokeLinecap="round"
                              stroke="currentColor"
                              fill="none"
                              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            />
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="text-[12px] font-black text-slate-800 dark:text-white leading-none">
                              {item.days}
                            </span>
                            <span className="text-[8px] font-bold text-slate-400 leading-none mt-0.5">
                              Days
                            </span>
                          </div>
                        </div>

                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-2 truncate max-w-[65px] text-center">
                          {item.name}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Right: Request Leave button + View All Balances link */}
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLeaveModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border-2 shadow-xs hover:shadow-md transition text-xs font-bold whitespace-nowrap"
                      style={{
                        borderColor: themeColor,
                        color: themeColor,
                      }}
                    >
                      Request Leave
                    </button>

                    <Link
                      to="/leaves/balances"
                      className="text-[11px] font-bold hover:underline"
                      style={{ color: themeColor }}
                    >
                      View All Balances
                    </Link>
                  </div>
                </div>
              </div>

              {/* 5. Inbox Card (EXACT MATCH TO USER IMAGE 3) */}
              <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Inbox</p>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-black text-slate-900 dark:text-white leading-none">
                      34
                    </span>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug max-w-[220px]">
                      Tasks waiting for your approval. Please click on take action for more details.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('/leaves/approvals')}
                    className="px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-xs hover:opacity-90 active:scale-[0.99] transition shrink-0 whitespace-nowrap"
                    style={{ backgroundColor: themeColor }}
                  >
                    Take Action
                  </button>
                </div>
              </div>

              {/* 6. Time Today Card (EXACT MATCH TO USER IMAGE 1) */}
              <div className="rounded-2xl p-5 text-white shadow-sm bg-gradient-to-r from-[#22b8cf] to-[#15aabf] relative overflow-hidden">
                <div className="flex items-center justify-between pb-2 border-b border-white/20">
                  <h3 className="text-xs font-bold text-white tracking-wide">
                    Time Today - {formattedToday}
                  </h3>
                  <Link to="/attendance" className="text-xs font-semibold text-white/90 hover:text-white hover:underline">
                    View All
                  </Link>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold tracking-wider uppercase text-teal-100">
                      CURRENT TIME
                    </p>
                    <p className="text-2xl sm:text-3xl font-mono font-black text-white tracking-tight mt-0.5">
                      {formattedTime}
                    </p>
                    <p className="text-[11px] text-teal-100 font-medium mt-1">
                      0h: Since Last Login
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setClockedIn((c) => !c)}
                      className={clsx(
                        'px-3.5 py-1.5 rounded-lg text-xs font-bold transition shadow-xs',
                        clockedIn
                          ? 'bg-[#ff6b6b] hover:bg-[#fa5252] text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      )}
                    >
                      {clockedIn ? 'Clock-out' : 'Clock-in'}
                    </button>

                    <button
                      type="button"
                      onClick={() => showToast('Attendance action cancelled')}
                      className="px-3.5 py-1.5 rounded-lg bg-white text-slate-700 text-xs font-bold hover:bg-slate-100 transition shadow-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>

              {/* 7. Working Remotely Card */}
              <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white">Working Remotely</h3>
                  <span className="text-xs font-semibold text-slate-500">3 colleagues</span>
                </div>

                <div className="flex items-center gap-3">
                  {[
                    { name: 'Aditya Sharma', initials: 'AS', color: 'bg-indigo-100 text-indigo-700' },
                    { name: 'Karan Patel', initials: 'KP', color: 'bg-purple-100 text-purple-700' },
                    { name: 'Kedar Kumar', initials: 'KK', color: 'bg-emerald-100 text-emerald-700' },
                  ].map((person) => (
                    <div key={person.name} className="flex flex-col items-center gap-1 group">
                      <div className="relative">
                        <div
                          className={clsx(
                            'h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs ring-2 ring-white dark:ring-slate-900',
                            person.color
                          )}
                        >
                          {person.initials}
                        </div>
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                      </div>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 font-medium truncate max-w-[65px] text-center">
                        {person.name.split(' ')[0]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* ═════════════════════════════════════════════════════════════
                RIGHT COLUMN (7 cols on lg)
                ═════════════════════════════════════════════════════════════ */}
            <div className="lg:col-span-7 space-y-4">
              {/* Audience Pills: Organization | Product Design */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFeedAudience('organization')}
                  className={clsx(
                    'px-4 py-1.5 rounded-lg text-xs font-bold transition shadow-2xs',
                    feedAudience === 'organization'
                      ? 'bg-white dark:bg-slate-800 shadow-xs border'
                      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/60 dark:bg-slate-900 dark:text-slate-400'
                  )}
                  style={
                    feedAudience === 'organization'
                      ? { color: themeColor, borderColor: `${themeColor}40` }
                      : undefined
                  }
                >
                  Organization
                </button>

                <button
                  type="button"
                  onClick={() => setFeedAudience('department')}
                  className={clsx(
                    'px-4 py-1.5 rounded-lg text-xs font-bold transition shadow-2xs',
                    feedAudience === 'department'
                      ? 'bg-white dark:bg-slate-800 shadow-xs border'
                      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/60 dark:bg-slate-900 dark:text-slate-400'
                  )}
                  style={
                    feedAudience === 'department'
                      ? { color: themeColor, borderColor: `${themeColor}40` }
                      : undefined
                  }
                >
                  {department}
                </button>
              </div>

              {/* Social Feed / Wall Input Box */}
              <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
                <div className="flex items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <button
                    type="button"
                    onClick={() => setPostType('post')}
                    className={clsx(
                      'flex items-center gap-1.5 text-xs font-bold transition',
                      postType === 'post' ? 'text-pink-600' : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    <MessageSquare size={16} /> Post
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostType('poll')}
                    className={clsx(
                      'flex items-center gap-1.5 text-xs font-bold transition',
                      postType === 'poll' ? 'text-emerald-600' : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    <BarChart3 size={16} /> Poll
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostType('praise')}
                    className={clsx(
                      'flex items-center gap-1.5 text-xs font-bold transition',
                      postType === 'praise' ? 'text-amber-600' : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    <Award size={16} /> Praise
                  </button>
                </div>

                <form onSubmit={handleCreatePost} className="mt-3">
                  <textarea
                    rows={2}
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder={
                      postType === 'praise'
                        ? 'Who do you want to praise today? Type @ to tag them...'
                        : postType === 'poll'
                          ? 'Ask a poll question to your team...'
                          : 'Write your post here and mention your peers...'
                    }
                    className="w-full text-xs text-slate-800 dark:text-white placeholder-slate-400 bg-transparent resize-none focus:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2.5">
                    <span className="text-[11px] text-slate-400">Share with {feedAudience === 'organization' ? 'all employees' : department}</span>
                    <button
                      type="submit"
                      disabled={!postText.trim()}
                      className="px-3.5 py-1.5 rounded-lg text-white text-xs font-bold disabled:opacity-50 transition flex items-center gap-1 shadow-xs"
                      style={{ backgroundColor: themeColor }}
                    >
                      <Send size={12} /> Post
                    </button>
                  </div>
                </form>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <p className="text-xs text-slate-400 font-medium">No announcements</p>
                  <button
                    type="button"
                    title="Add Announcement"
                    className="h-6 w-6 rounded-md text-white flex items-center justify-center transition shadow-2xs"
                    style={{ backgroundColor: themeColor }}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Feed Posts */}
              <div className="space-y-3">
                {feedPosts.map((post) => (
                  <div key={post.id} className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div
                        className="h-9 w-9 rounded-full font-bold text-xs flex items-center justify-center text-white"
                        style={{ backgroundColor: themeColor }}
                      >
                        {post.avatar}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                          {post.author}
                        </p>
                        <p className="text-[10px] text-slate-400">{post.role} · {post.time}</p>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {post.content}
                    </p>

                    <div className="mt-3 flex items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleLike(post.id)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-500 transition"
                      >
                        <Heart size={14} className={post.likes > 0 ? 'text-red-500 fill-red-500' : ''} />
                        <span>{post.likes}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Celebrations Card */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-850">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setCelebrationTab('birthdays')}
                      className={clsx(
                        'flex items-center gap-1.5 text-xs font-bold transition',
                        celebrationTab === 'birthdays'
                          ? 'font-extrabold'
                          : 'text-slate-500 hover:text-slate-800'
                      )}
                      style={celebrationTab === 'birthdays' ? { color: themeColor } : undefined}
                    >
                      <Cake size={14} className="text-pink-500" /> 2 Birthdays
                    </button>

                    <button
                      type="button"
                      onClick={() => setCelebrationTab('anniversaries')}
                      className={clsx(
                        'flex items-center gap-1.5 text-xs font-bold transition',
                        celebrationTab === 'anniversaries'
                          ? 'font-extrabold'
                          : 'text-slate-500 hover:text-slate-800'
                      )}
                      style={celebrationTab === 'anniversaries' ? { color: themeColor } : undefined}
                    >
                      <Award size={14} className="text-amber-500" /> 0 Work Anniversaries
                    </button>

                    <button
                      type="button"
                      onClick={() => setCelebrationTab('joinees')}
                      className={clsx(
                        'flex items-center gap-1.5 text-xs font-bold transition',
                        celebrationTab === 'joinees'
                          ? 'font-extrabold'
                          : 'text-slate-500 hover:text-slate-800'
                      )}
                      style={celebrationTab === 'joinees' ? { color: themeColor } : undefined}
                    >
                      <UserPlus size={14} className="text-emerald-500" /> 2 New Joinees
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCelebrationExpanded((e) => !e)}
                    className="p-1 rounded text-slate-400 hover:text-slate-600"
                  >
                    {celebrationExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>

                {celebrationExpanded && (
                  <div className="p-4 space-y-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Birthdays Today</p>
                      <div className="mt-2.5 flex items-center gap-4">
                        {[
                          { name: 'Kiran Reddy', role: 'UI/UX Designer', initials: 'KR', color: 'bg-amber-100 text-amber-800' },
                          { name: 'Vinay Madduri', role: 'Backend Engineer', initials: 'VM', color: 'bg-purple-100 text-purple-800' },
                        ].map((b) => (
                          <div key={b.name} className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                            <div className={clsx('h-9 w-9 rounded-full flex items-center justify-center font-bold text-xs', b.color)}>
                              {b.initials}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-800 dark:text-white leading-tight">{b.name}</p>
                              <p className="text-[10px] text-slate-400">Wish them a happy birthday! 🎂</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Upcoming Birthdays</p>
                      <div className="mt-2.5 flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
                        {[
                          { name: 'Kritika', tag: 'Tomorrow', color: 'bg-rose-100 text-rose-700' },
                          { name: 'Vemula', tag: 'Tomorrow', color: 'bg-amber-100 text-amber-700' },
                          { name: 'Ajay Kumar', tag: 'Tomorrow', color: 'bg-sky-100 text-sky-700' },
                          { name: 'Parth', tag: 'Tomorrow', color: 'bg-indigo-100 text-indigo-700' },
                          { name: 'Suggula', tag: 'Tomorrow', color: 'bg-teal-100 text-teal-700' },
                          { name: 'Karem', tag: '02 July', color: 'bg-emerald-100 text-emerald-700' },
                        ].map((u) => (
                          <div key={u.name} className="flex flex-col items-center gap-1 shrink-0">
                            <div className={clsx('h-9 w-9 rounded-full flex items-center justify-center font-bold text-[11px]', u.color)}>
                              {u.name.slice(0, 2).toUpperCase()}
                            </div>
                            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 truncate max-w-[60px] text-center">
                              {u.name}
                            </span>
                            <span className="text-[9px] font-semibold text-slate-400">
                              {u.tag}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          VIEW 2: WELCOME TAB
          ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'welcome' && (
        <div className="p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-6 animate-fade-in">
          {/* Hero Profile Completion Banner */}
          <div className="relative rounded-2xl overflow-hidden shadow-md bg-gradient-to-r from-[#111827] via-[#1e1b4b] to-[#0f3d61] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
            <div className="relative z-10 flex items-center gap-4">
              <div className="relative">
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-full ring-4 ring-cyan-400 overflow-hidden bg-slate-800 flex items-center justify-center text-white text-xl font-bold">
                  {user?.employee?.profileImageUrl ? (
                    <img src={user.employee.profileImageUrl} alt={displayName} className="h-full w-full object-cover" />
                  ) : (
                    <span>{displayName.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    {displayName}
                  </h1>
                  <Link to="/profile" className="text-cyan-300 hover:text-white" title="View Full Profile">
                    <ExternalLink size={16} />
                  </Link>
                </div>
                <p className="text-xs sm:text-sm text-purple-200 mt-0.5">
                  {designation} • {location}
                </p>
              </div>
            </div>

            <div className="relative z-10 flex items-center gap-3 bg-black/30 backdrop-blur-xs px-4 py-3 rounded-2xl border border-white/10">
              <div className="relative flex items-center justify-center h-12 w-12 rounded-full border-4 border-emerald-400 text-emerald-400 font-black text-xs">
                100%
              </div>
              <div>
                <p className="text-xs font-bold text-white">Your profile is completed!</p>
                <Link to="/profile" className="text-[11px] font-semibold text-cyan-300 hover:underline flex items-center gap-1">
                  View profile <ChevronRight size={12} />
                </Link>
              </div>
            </div>
          </div>

          {/* Introduce Yourself Cards */}
          <div className="rounded-2xl p-6 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Introduce yourself</h3>
                <span className="text-xs font-semibold text-slate-400">0/4</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                We would love to know more about yourself.
              </p>
            </div>

            <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
              {[
                { id: 'about', label: 'About' },
                { id: 'loveJob', label: 'What I love about my job?' },
                { id: 'hobbies', label: 'My interests and hobbies' },
                { id: 'team', label: 'Team' },
              ].map((item) => (
                <div key={item.id} className="pt-3 first:pt-0">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{item.label}</span>
                    <button
                      type="button"
                      onClick={() => setActivePrompt(activePrompt === item.id ? null : item.id)}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: themeColor }}
                    >
                      {responses[item.id] ? 'Edit Response' : 'Add Response'}
                    </button>
                  </div>

                  {activePrompt === item.id ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={2}
                        value={responses[item.id]}
                        onChange={(e) => setResponses({ ...responses, [item.id]: e.target.value })}
                        placeholder={`Share something about ${item.label.toLowerCase()}...`}
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActivePrompt(null)}
                          className="px-3 py-1 text-xs text-slate-500"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePrompt(null)}
                          className="px-3 py-1 text-white text-xs font-bold rounded-lg shadow-xs"
                          style={{ backgroundColor: themeColor }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : responses[item.id] ? (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 pl-1">
                      {responses[item.id]}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Onboarding Tasks Card */}
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                <Check size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Complete your onboarding tasks</h4>
                <p className="text-xs text-slate-500">Finish your tasks in order to have a smooth onboarding experience.</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-2 py-1 rounded-full bg-emerald-100 text-emerald-800">
                2/2 Completed
              </span>
            </div>
          </div>

          {/* Explore HRONE */}
          <div className="rounded-2xl p-6 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">Explore HRONE</h4>
            <p className="text-xs text-slate-500 mt-0.5">Explore all things you can do in HRONE</p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Link to="/leaves" className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-400 transition group">
                <p className="text-xs font-bold text-slate-800 dark:text-white group-hover:underline">Leave Management</p>
                <p className="text-[11px] text-slate-500 mt-1">Check balances and apply for leaves.</p>
              </Link>
              <Link to="/attendance" className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-400 transition group">
                <p className="text-xs font-bold text-slate-800 dark:text-white group-hover:underline">Attendance Tracking</p>
                <p className="text-[11px] text-slate-500 mt-1">Clock-in, clock-out and view logs.</p>
              </Link>
              <Link to="/payroll" className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-400 transition group">
                <p className="text-xs font-bold text-slate-800 dark:text-white group-hover:underline">Payroll & Payslips</p>
                <p className="text-[11px] text-slate-500 mt-1">Download monthly salary payslips.</p>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          HOLIDAY YEAR CALENDAR MODAL (EXACT MATCH TO USER IMAGE 4)
          ═══════════════════════════════════════════════════════════════════ */}
      {holidayModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in"
          onClick={() => setHolidayModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 max-h-[90vh] overflow-y-auto animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header: Title + Year Navigator + Close Button */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Holidays
                </h2>

                {/* Year Switcher < 2025 > */}
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <button
                    type="button"
                    onClick={() => setHolidayYear((y) => (y === 2025 ? 2026 : 2025))}
                    className="p-1 hover:text-slate-950 dark:hover:text-white rounded"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="px-2">{holidayYear}</span>
                  <button
                    type="button"
                    onClick={() => setHolidayYear((y) => (y === 2025 ? 2026 : 2025))}
                    className="p-1 hover:text-slate-950 dark:hover:text-white rounded"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHolidayModalOpen(false)}
                className="h-8 w-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X size={18} />
              </button>
            </div>

            {/* 2-Column Holiday List matching user image */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 mt-5">
              {/* Column 1 */}
              <div className="space-y-3">
                {holidayCol1.map((h, i) => (
                  <div key={i} className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    {/* Date Badge Box */}
                    <div className={clsx('h-11 w-11 rounded-xl border flex flex-col items-center justify-center font-bold shrink-0', h.color)}>
                      <span className="text-[9px] uppercase tracking-wider leading-none">{h.month}</span>
                      <span className="text-base font-black leading-none mt-0.5">{h.day}</span>
                    </div>

                    {/* Holiday Name & Weekday */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight">
                          {h.name}
                        </p>
                        {h.floater && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#d6ccb8] text-[#5c503b] dark:bg-amber-950/40 dark:text-amber-300">
                            FLOATER LEAVE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{h.weekday}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Column 2 */}
              <div className="space-y-3">
                {holidayCol2.map((h, i) => (
                  <div key={i} className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    <div className={clsx('h-11 w-11 rounded-xl border flex flex-col items-center justify-center font-bold shrink-0', h.color)}>
                      <span className="text-[9px] uppercase tracking-wider leading-none">{h.month}</span>
                      <span className="text-base font-black leading-none mt-0.5">{h.day}</span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight">
                          {h.name}
                        </p>
                        {h.floater && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#d6ccb8] text-[#5c503b] dark:bg-amber-950/40 dark:text-amber-300">
                            FLOATER LEAVE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{h.weekday}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          APPLY LEAVE MODAL (From Request Leave Button)
          ═══════════════════════════════════════════════════════════════════ */}
      {leaveModalOpen && (
        <LeaveFormModal
          isOpen={leaveModalOpen}
          onClose={() => setLeaveModalOpen(false)}
          onSubmit={handleApplyLeave}
          submitting={leaveSubmitting}
        />
      )}
    </div>
  );
}
