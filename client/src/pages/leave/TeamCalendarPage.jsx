import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Filter,
  CheckCircle2,
  Calendar,
  Clock,
  Sparkles,
} from 'lucide-react';
import { leaveApi } from '../../api/leaveApi';
import { organizationApi } from '../../api/organizationApi';
import { departmentApi } from '../../api/departmentApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { PageHeader, Button, Card, CardHeader, Badge, Avatar, Select } from '../../components/ui';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function TeamCalendarPage() {
  const today = new Date();
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDept, setSelectedDept] = useState('ALL');

  // Load all leaves
  const { data: leavesData } = useApiQuery(
    (signal) => leaveApi.list({ limit: 100 }, { signal }),
    []
  );

  // Load holidays from organization
  const { data: orgData } = useApiQuery((signal) => organizationApi.get({ signal }), []);

  // Load departments
  const { data: deptsData } = useApiQuery((signal) => departmentApi.list({ signal }), []);

  const leaves = useMemo(() => leavesData?.items || [], [leavesData]);
  const holidays = useMemo(() => orgData?.holidays || [], [orgData]);
  const departments = useMemo(() => deptsData || [], [deptsData]);

  // Navigate months
  const prevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  };

  // Month metadata
  const monthName = new Date(currentYear, currentMonth).toLocaleString('default', { month: 'long' });
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  // Filter leaves: must be Approved and match department if selected
  const approvedLeaves = useMemo(() => {
    return leaves.filter((l) => {
      if (l.status !== 'Approved') return false;
      if (selectedDept !== 'ALL' && l.employee?.department !== selectedDept && l.employee?.department?._id !== selectedDept) {
        return false;
      }
      return true;
    });
  }, [leaves, selectedDept]);

  // Build calendar matrix (padded with previous month end)
  const calendarDays = useMemo(() => {
    const list = [];
    const prevMonthDays = new Date(currentYear, currentMonth, 0).getDate();

    // Leading days from previous month
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      list.push({
        dayNumber: prevMonthDays - i,
        isCurrentMonth: false,
        dateKey: `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(prevMonthDays - i).padStart(2, '0')}`,
      });
    }

    // Days in current month
    for (let i = 1; i <= daysInMonth; i++) {
      const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      list.push({
        dayNumber: i,
        isCurrentMonth: true,
        dateKey,
        isToday:
          today.getFullYear() === currentYear &&
          today.getMonth() === currentMonth &&
          today.getDate() === i,
      });
    }

    // Trailing days
    const totalCells = Math.ceil(list.length / 7) * 7;
    const remaining = totalCells - list.length;
    for (let i = 1; i <= remaining; i++) {
      list.push({
        dayNumber: i,
        isCurrentMonth: false,
        dateKey: `${currentYear}-${String(currentMonth + 2).padStart(2, '0')}-${String(i).padStart(2, '0')}`,
      });
    }

    return list;
  }, [currentYear, currentMonth, firstDayIndex, daysInMonth, today]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Leave Calendar"
        description="Consolidated calendar showing employee leaves, scheduled off-days, and corporate holidays."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 px-3 text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" onClick={goToToday}>
              Today
            </Button>
          </div>
        }
      />

      {/* Month Navigation Card */}
      <Card>
        <div className="p-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {monthName} {currentYear}
            </h2>
            <span className="text-xs bg-indigo-50 dark:bg-indigo-950/40 text-[#563dbe] dark:text-indigo-300 px-2.5 py-0.5 rounded-full font-semibold">
              {approvedLeaves.length} Approved Requests
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={prevMonth}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white transition"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white transition"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* 7-column calendar grid */}
        <div className="p-4">
          <div className="grid grid-cols-7 gap-2 mb-2">
            {WEEKDAYS.map((wd, i) => (
              <div
                key={wd}
                className={`text-center py-1.5 text-xs font-bold uppercase tracking-wider ${
                  i === 0 || i === 6 ? 'text-rose-500/80 dark:text-rose-400/80' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((cell, idx) => {
              // Find holiday on this day
              const holiday = holidays.find((h) => {
                const hDate = h.date ? String(h.date).slice(0, 10) : '';
                return hDate === cell.dateKey;
              });

              // Find leaves active on this day
              const dayLeaves = approvedLeaves.filter((l) => {
                const s = l.startDate ? String(l.startDate).slice(0, 10) : '';
                const e = l.endDate ? String(l.endDate).slice(0, 10) : '';
                return s <= cell.dateKey && cell.dateKey <= e;
              });

              return (
                <div
                  key={idx}
                  className={`min-h-[105px] p-2 rounded-xl border flex flex-col justify-between transition ${
                    !cell.isCurrentMonth
                      ? 'border-slate-100 bg-slate-50/40 text-slate-300 dark:border-slate-800/40 dark:bg-slate-900/30 dark:text-slate-600'
                      : cell.isToday
                      ? 'border-[#563dbe]/50 bg-indigo-50/30 dark:bg-indigo-950/20 text-slate-900 dark:text-white shadow-xs'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-bold ${
                        cell.isToday
                          ? 'h-6 w-6 rounded-full bg-[#563dbe] text-white flex items-center justify-center'
                          : ''
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {holiday && (
                      <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded truncate max-w-[80px]">
                        {holiday.name}
                      </span>
                    )}
                  </div>

                  {/* Badges for leaves */}
                  <div className="space-y-1 mt-1.5">
                    {dayLeaves.slice(0, 2).map((l) => (
                      <div
                        key={l._id}
                        className="flex items-center gap-1 rounded bg-[#563dbe]/10 dark:bg-[#563dbe]/20 text-[#563dbe] dark:text-indigo-300 px-1.5 py-0.5 text-[10px] font-medium truncate"
                        title={`${l.employee?.firstName} ${l.employee?.lastName} (${l.leaveType?.name})`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#563dbe] shrink-0" />
                        <span className="truncate">
                          {l.employee?.firstName} ({l.leaveType?.name?.slice(0, 4) || 'Off'})
                        </span>
                      </div>
                    ))}
                    {dayLeaves.length > 2 && (
                      <span className="text-[9px] text-slate-400 font-semibold pl-1">
                        +{dayLeaves.length - 2} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </div>
  );
}

