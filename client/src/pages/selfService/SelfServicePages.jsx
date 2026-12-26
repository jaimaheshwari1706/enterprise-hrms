import { useState, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  Clock,
  CheckCircle2,
  Loader2,
  CalendarDays,
  Plus,
  X,
  Eye,
  Award,
  Target,
  MessageSquare,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { attendanceApi } from '../../api/attendanceApi';
import { leaveApi } from '../../api/leaveApi';
import { payrollApi } from '../../api/payrollApi';
import { selfServiceApi } from '../../api/selfServiceApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDate, formatTime, formatCurrency, formatMonth } from '../../utils/format';

const THEME_COLOR = 'var(--theme-navbar, #542ea7)';

const cardCls =
  'rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xs';
const titleCls =
  'text-sm font-bold text-slate-800 dark:text-white pb-3 mb-4 border-b border-slate-100 dark:border-slate-800';
const inputCls =
  'w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none';
const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1';

function PrimaryButton({ children, loading, type = 'submit', onClick, className = '' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={loading}
      style={{ backgroundColor: THEME_COLOR }}
      className={`inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 transition ${className}`}
    >
      {loading && <Loader2 size={14} className="animate-spin" />}
      <span>{children}</span>
    </button>
  );
}

function StatusPill({ status }) {
  const map = {
    Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    Present: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    Rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    Absent: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    Cancelled: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
    HalfDay: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    Pending: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  };
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${map[status] || map.Pending}`}>
      {status}
    </span>
  );
}

/* Small circular ring stat matching user's reference image */
function CircleStat({ label, value, unit = '', percent = 100, sub, accent }) {
  const pct = Math.min(100, Math.max(0, Number(percent) || 0));
  const ringColor = accent || '#06b6d4';
  return (
    <div className="flex flex-col items-center text-center min-w-[92px] shrink-0">
      <div
        className="w-[78px] h-[78px] rounded-full grid place-items-center mb-2"
        style={{
          background: `conic-gradient(${ringColor} ${pct}%, rgba(148,163,184,0.22) 0)`,
        }}
      >
        <div className="w-[62px] h-[62px] rounded-full bg-white dark:bg-slate-900 flex flex-col items-center justify-center leading-tight">
          <span className="text-base font-extrabold text-slate-800 dark:text-white tabular-nums">
            {value}
          </span>
          {unit && <span className="text-[10px] font-semibold text-slate-400">{unit}</span>}
        </div>
      </div>
      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-200 uppercase tracking-tight leading-tight max-w-[100px]">
        {label}
      </span>
      {sub && <span className="text-[10px] text-slate-400 mt-0.5">{sub}</span>}
    </div>
  );
}

function NoProfileNotice() {
  return (
    <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-900/40 dark:bg-sky-950/20 dark:text-sky-200 flex items-center gap-2.5">
      <ShieldAlert size={16} className="shrink-0" />
      <span>No employee record is linked to this login yet. Link one in <b>My Profile</b> to view personal attendance, leave, and performance records.</span>
    </div>
  );
}

function MyRequestsCard({ type, title = 'My Requests', refreshKey, allowCancel = false }) {
  const { showToast } = useToast();
  const { data, refetch } = useApiQuery(
    (signal) => selfServiceApi.myRequests(type, { signal }),
    [type, refreshKey]
  );
  const rows = Array.isArray(data) ? data : [];

  const handleCancel = async (id) => {
    try {
      await selfServiceApi.cancelRequest(id);
      showToast('Request cancelled');
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to cancel request'), 'error');
    }
  };

  return (
    <section className={cardCls}>
      <h2 className={titleCls}>{title}</h2>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">Nothing here yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-3 font-semibold">Request</th>
                <th className="py-2 pr-3 font-semibold">Submitted</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                {allowCancel && <th className="py-2 font-semibold text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r._id}>
                  <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">{r.title}</td>
                  <td className="py-2.5 pr-3 text-slate-500">{formatDate(r.createdAt)}</td>
                  <td className="py-2.5 pr-3">
                    <StatusPill status={r.status} />
                    {r.reviewNote && (
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {r.reviewNote}
                      </span>
                    )}
                  </td>
                  {allowCancel && (
                    <td className="py-2.5 text-right">
                      {r.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => handleCancel(r._id)}
                          className="text-rose-600 hover:underline font-semibold"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* =========================== ATTENDANCE TAB =========================== */
export function SelfServiceAttendancePage() {
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const emp = user?.employee;

  const [range, setRange] = useState('month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Regularization form
  const [regDate, setRegDate] = useState('');
  const [corrType, setCorrType] = useState('Missed Check-in');
  const [regIn, setRegIn] = useState('');
  const [regOut, setRegOut] = useState('');
  const [reason, setReason] = useState('');
  const [clocking, setClocking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const queryParams = useMemo(() => {
    if (range === 'custom' && fromDate && toDate) return { range, from: fromDate, to: toDate };
    return { range };
  }, [range, fromDate, toDate]);

  const { data: todayAtt, refetch: refetchToday } = useApiQuery(
    (signal) => attendanceApi.today({ signal }),
    [],
    { enabled: Boolean(emp) }
  );

  const { data: dashData, status: dashStatus, refetch: refetchDash } = useApiQuery(
    (signal) => selfServiceApi.attendanceDashboard(queryParams, { signal }),
    [JSON.stringify(queryParams)]
  );

  const checkedIn = Boolean(todayAtt?.checkIn);
  const checkedOut = Boolean(todayAtt?.checkOut);

  const summary = dashData?.summary;
  const records = dashData?.records || [];
  const shiftInfo = dashData?.shiftInfo;
  const weeklyOffHolidayWork = dashData?.weeklyOffHolidayWork || [];

  const handleClock = async () => {
    if (!emp) return showToast('No employee profile linked.', 'error');
    setClocking(true);
    try {
      if (!checkedIn) {
        await attendanceApi.checkIn();
        showToast('Clocked in successfully');
      } else if (!checkedOut) {
        await attendanceApi.checkOut();
        showToast('Clocked out successfully');
      }
      refetchToday();
      refetchDash();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Attendance update failed'), 'error');
    } finally {
      setClocking(false);
    }
  };

  const handleCorrection = async (e) => {
    e.preventDefault();
    if (!regDate || !reason.trim()) return;
    setSubmitting(true);
    try {
      const timeSummary = [regIn && `In: ${regIn}`, regOut && `Out: ${regOut}`].filter(Boolean).join(', ');
      await selfServiceApi.createRequest({
        type: 'Attendance',
        title: `${regDate} (${corrType}${timeSummary ? ` · ${timeSummary}` : ''}) — ${reason.trim()}`,
        details: { date: regDate, correctionType: corrType, checkIn: regIn, checkOut: regOut, reason: reason.trim() },
      });
      showToast('Attendance regularization submitted');
      setRegDate('');
      setRegIn('');
      setRegOut('');
      setReason('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to submit regularization'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Attendance</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Personal attendance summary, logs, shift details & regularization</p>
        </div>

        {/* Range Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            ['today', 'Today'],
            ['week', 'This Week'],
            ['month', 'This Month'],
            ['custom', 'Custom Range'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRange(k)}
              style={range === k ? { backgroundColor: THEME_COLOR, borderColor: THEME_COLOR } : undefined}
              className={`h-9 px-3.5 rounded-xl border text-xs font-bold transition ${
                range === k
                  ? 'text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div>
            <label className={labelCls}>From Date</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>To Date</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputCls} />
          </div>
        </div>
      )}

      {!emp && <NoProfileNotice />}

      {/* Summary Circular Rings in one row */}
      {summary && (
        <section className={cardCls}>
          <h2 className={titleCls}>Attendance Summary</h2>
          <div className="flex items-start justify-between gap-5 overflow-x-auto py-2 no-scrollbar">
            <CircleStat label="Working Days" value={summary.totalWorkingDays} unit="Days" percent={100} accent="#6366f1" />
            <CircleStat label="Present" value={summary.presentDays} unit="Days" percent={summary.totalWorkingDays ? (summary.presentDays / summary.totalWorkingDays) * 100 : 0} accent="#10b981" />
            <CircleStat label="Absent" value={summary.absentDays} unit="Days" percent={summary.totalWorkingDays ? (summary.absentDays / summary.totalWorkingDays) * 100 : 0} accent="#ef4444" />
            <CircleStat label="Half Days" value={summary.halfDays} unit="Days" percent={summary.totalWorkingDays ? (summary.halfDays / summary.totalWorkingDays) * 100 : 0} accent="#f59e0b" />
            <CircleStat label="Late" value={summary.lateArrivals} unit="Days" percent={summary.lateArrivals ? 100 : 0} accent="#f97316" />
            <CircleStat label="Early Out" value={summary.earlyDepartures} unit="Days" percent={summary.earlyDepartures ? 100 : 0} accent="#ec4899" />
            <CircleStat label="Weekly Offs" value={summary.weeklyOffs} unit="Days" percent={100} accent="#64748b" />
            <CircleStat label="Holidays" value={summary.holidays} unit="Days" percent={100} accent="#06b6d4" />
            <CircleStat label="Overtime" value={summary.overtimeHours} unit="Hrs" percent={summary.overtimeHours ? 100 : 0} accent="#22c55e" />
            <CircleStat label="Undertime" value={summary.undertimeHours} unit="Hrs" percent={summary.undertimeHours ? 100 : 0} accent="#eab308" />
          </div>
        </section>
      )}

      {/* Today Clock-In + Shift Info + Regularization */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className={cardCls}>
          <h2 className={titleCls}>Today&apos;s Punch</h2>
          <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 mb-4">
            <p>Check-in: <span className="font-bold">{todayAtt?.checkIn ? formatTime(todayAtt.checkIn) : 'Not marked'}</span></p>
            <p>Check-out: <span className="font-bold">{todayAtt?.checkOut ? formatTime(todayAtt.checkOut) : 'Not marked'}</span></p>
            <p>Working Hours: <span className="font-bold">{todayAtt?.workingHours ? `${todayAtt.workingHours} hrs` : '—'}</span></p>
          </div>
          {emp && (checkedOut ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600">
              <CheckCircle2 size={15} /> Attendance marked for today
            </span>
          ) : (
            <PrimaryButton type="button" loading={clocking} onClick={handleClock}>
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} /> {checkedIn ? 'Clock out' : 'Clock in'}
              </span>
            </PrimaryButton>
          ))}
        </section>

        <section className={cardCls}>
          <h2 className={titleCls}>Shift Information</h2>
          {shiftInfo ? (
            <dl className="space-y-2 text-xs">
              {[
                ['Assigned Shift', shiftInfo.shiftName],
                ['Shift Start Time', shiftInfo.startTime],
                ['Shift End Time', shiftInfo.endTime],
                ['Break Time', shiftInfo.breakTime],
                ['Weekly Off', shiftInfo.weeklyOff],
                ['Effective Date', shiftInfo.effectiveDate ? formatDate(shiftInfo.effectiveDate) : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                  <dd className="font-semibold text-slate-800 dark:text-white text-right">{v || '—'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-xs text-slate-500">No shift assigned.</p>
          )}
        </section>

        <section className={cardCls}>
          <h2 className={titleCls}>Attendance Regularization</h2>
          <form onSubmit={handleCorrection} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Date</label>
                <input type="date" required value={regDate} onChange={(e) => setRegDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Correction Type</label>
                <select value={corrType} onChange={(e) => setCorrType(e.target.value)} className={inputCls}>
                  <option>Missed Check-in</option>
                  <option>Missed Check-out</option>
                  <option>Both Punches</option>
                  <option>Shift Correction</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Check-in Time</label>
                <input type="time" value={regIn} onChange={(e) => setRegIn(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Check-out Time</label>
                <input type="time" value={regOut} onChange={(e) => setRegOut(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Reason</label>
              <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Missed biometric punch" className={inputCls} />
            </div>
            <PrimaryButton loading={submitting} className="w-full">Submit Regularization</PrimaryButton>
          </form>
        </section>
      </div>

      {/* Detailed Attendance Records Table */}
      <section className={cardCls}>
        <h2 className={titleCls}>Attendance Records</h2>
        {dashStatus === 'loading' ? (
          <p className="text-xs text-slate-500 py-4">Loading attendance records…</p>
        ) : records.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No attendance records found for this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  {['Date', 'Day', 'Shift', 'Start', 'End', 'Check-in', 'Check-out', 'Hours', 'Break', 'OT', 'UT', 'Status', 'Source', 'Remarks'].map((h) => (
                    <th key={h} className="py-2.5 pr-4 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-800 dark:text-slate-100">{r.date}</td>
                    <td className="py-2.5 pr-4">{r.day}</td>
                    <td className="py-2.5 pr-4">{r.shiftName}</td>
                    <td className="py-2.5 pr-4">{r.shiftStartTime}</td>
                    <td className="py-2.5 pr-4">{r.shiftEndTime}</td>
                    <td className="py-2.5 pr-4">{r.checkIn ? formatTime(r.checkIn) : '—'}</td>
                    <td className="py-2.5 pr-4">{r.checkOut ? formatTime(r.checkOut) : '—'}</td>
                    <td className="py-2.5 pr-4 font-semibold">{r.workingHours ? `${r.workingHours}h` : '—'}</td>
                    <td className="py-2.5 pr-4">{r.breakDuration}</td>
                    <td className="py-2.5 pr-4 text-emerald-600 font-semibold">{r.overtime ? `${r.overtime}h` : '—'}</td>
                    <td className="py-2.5 pr-4 text-amber-600 font-semibold">{r.undertime ? `${r.undertime}h` : '—'}</td>
                    <td className="py-2.5 pr-4"><StatusPill status={r.status} /></td>
                    <td className="py-2.5 pr-4">{r.source}</td>
                    <td className="py-2.5 pr-4 text-slate-500">{r.remarks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Weekly Off & Holiday Working */}
      <section className={cardCls}>
        <h2 className={titleCls}>Weekly Off & Holiday Working</h2>
        {weeklyOffHolidayWork.length === 0 ? (
          <p className="text-xs text-slate-500">No weekly-off or holiday work recorded in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Date</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Working Hours</th>
                  <th className="py-2 pr-4 font-semibold">Source</th>
                  <th className="py-2 pr-4 font-semibold">Overtime</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {weeklyOffHolidayWork.map((w) => (
                  <tr key={w._id}>
                    <td className="py-2.5 pr-4 font-semibold">{w.date} ({w.day})</td>
                    <td className="py-2.5 pr-4">{w.kind}</td>
                    <td className="py-2.5 pr-4">{w.workingHours}h</td>
                    <td className="py-2.5 pr-4">{w.source}</td>
                    <td className="py-2.5 pr-4">{w.overtimeHours}h</td>
                    <td className="py-2.5"><StatusPill status={w.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <MyRequestsCard type="Attendance" title="My Regularization Requests" refreshKey={refreshKey} allowCancel />
    </div>
  );
}

/* ============================= LEAVES TAB ============================= */
export function SelfServiceLeavesPage() {
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const emp = user?.employee;

  const [applyOpen, setApplyOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dayType, setDayType] = useState('Full Day');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [timelineTarget, setTimelineTarget] = useState(null);

  const { data: leaveDash, status: dashStatus, refetch } = useApiQuery(
    (signal) => selfServiceApi.leaveDashboard({ signal }),
    []
  );
  const { data: typesData } = useApiQuery((signal) => leaveApi.leaveTypes({ signal }), []);

  const balances = leaveDash?.balances || [];
  const requests = leaveDash?.requests || [];
  const leaveTypes = useMemo(() => (Array.isArray(typesData) ? typesData : typesData?.items || []), [typesData]);

  const { data: preview } = useApiQuery(
    (signal) => leaveApi.preview(startDate, endDate, { signal }),
    [startDate, endDate],
    { enabled: Boolean(startDate && endDate && endDate >= startDate) }
  );

  const handleApply = async (e) => {
    e.preventDefault();
    if (!emp) return showToast('No employee profile linked to apply leave.', 'error');
    const chosenType = leaveTypeId || leaveTypes[0]?._id;
    if (!chosenType || !startDate || !endDate || !reason.trim()) return;
    if (endDate < startDate) return showToast('"To" date must be on or after "From"', 'error');

    setSubmitting(true);
    try {
      await leaveApi.apply({
        leaveType: chosenType,
        startDate,
        endDate,
        reason: dayType === 'Half Day' ? `[Half Day] ${reason.trim()}` : reason.trim(),
      });
      showToast('Leave applied successfully');
      setStartDate('');
      setEndDate('');
      setReason('');
      setApplyOpen(false);
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to apply leave'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelLeave = async (id) => {
    try {
      await leaveApi.cancel(id);
      showToast('Leave request cancelled');
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to cancel leave'), 'error');
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Leave Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Personal leave balances, applications & approval timeline</p>
        </div>
        {emp && (
          <PrimaryButton type="button" onClick={() => setApplyOpen(true)}>
            <Plus size={15} /> Apply Leave
          </PrimaryButton>
        )}
      </div>

      {!emp && <NoProfileNotice />}

      {/* Leave Balance Summary (Small Circular Rings in one row) */}
      <section className={cardCls}>
        <h2 className={titleCls}>Leave Balances</h2>
        {balances.length === 0 ? (
          <p className="text-xs text-slate-500">No leave types configured yet.</p>
        ) : (
          <div className="flex items-start justify-around gap-6 overflow-x-auto py-2 no-scrollbar">
            {balances.map((b) => {
              const pct = b.allocated ? Math.min(100, Math.round((b.available / b.allocated) * 100)) : 0;
              return (
                <CircleStat
                  key={b._id}
                  label={b.name}
                  value={b.available}
                  unit="Days"
                  percent={pct}
                  sub={`Used ${b.used} · Pend ${b.pending} · Alloc ${b.allocated}`}
                  accent="#06b6d4"
                />
              );
            })}
          </div>
        )}
      </section>

      {/* My Leave Requests Table */}
      <section className={cardCls}>
        <h2 className={titleCls}>My Leave Requests</h2>
        {dashStatus === 'loading' ? (
          <p className="text-xs text-slate-500">Loading leave requests…</p>
        ) : requests.length === 0 ? (
          <p className="text-xs text-slate-500">No leave requests submitted yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  {['Request ID', 'Leave Type', 'Start Date', 'End Date', 'Total Days', 'Applied Date', 'Current Approver', 'Status', 'Action'].map((h) => (
                    <th key={h} className="py-2.5 pr-4 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {requests.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">LV-{r._id.slice(-6).toUpperCase()}</td>
                    <td className="py-2.5 pr-4 font-semibold text-slate-800 dark:text-slate-100">{r.leaveType?.name || 'Leave'}</td>
                    <td className="py-2.5 pr-4">{formatDate(r.startDate)}</td>
                    <td className="py-2.5 pr-4">{formatDate(r.endDate)}</td>
                    <td className="py-2.5 pr-4 font-bold">{r.days}</td>
                    <td className="py-2.5 pr-4 text-slate-500">{formatDate(r.createdAt)}</td>
                    <td className="py-2.5 pr-4">
                      {r.approver ? `${r.approver.firstName} ${r.approver.lastName}` : 'HR / Manager'}
                    </td>
                    <td className="py-2.5 pr-4"><StatusPill status={r.status} /></td>
                    <td className="py-2.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setTimelineTarget(r)}
                        style={{ color: THEME_COLOR }}
                        className="inline-flex items-center gap-1 font-semibold hover:underline"
                      >
                        <Eye size={13} /> Timeline
                      </button>
                      {r.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => handleCancelLeave(r._id)}
                          className="text-rose-600 font-semibold hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Apply Leave Modal */}
      {applyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CalendarDays size={16} /> Apply for Leave
              </h3>
              <button type="button" onClick={() => setApplyOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleApply} className="space-y-3">
              <div>
                <label className={labelCls}>Leave Type</label>
                <select value={leaveTypeId || leaveTypes[0]?._id || ''} onChange={(e) => setLeaveTypeId(e.target.value)} className={inputCls}>
                  {leaveTypes.map((t) => (
                    <option key={t._id} value={t._id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Start Date</label>
                  <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>End Date</label>
                  <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Duration Type</label>
                <select value={dayType} onChange={(e) => setDayType(e.target.value)} className={inputCls}>
                  <option>Full Day</option>
                  <option>Half Day</option>
                </select>
              </div>
              {preview && (
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Working days charged: <span style={{ color: THEME_COLOR }}>{preview.days ?? preview.workingDays ?? 0} day(s)</span>
                </p>
              )}
              <div>
                <label className={labelCls}>Reason</label>
                <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for leave" className={inputCls} />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setApplyOpen(false)} className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                  Cancel
                </button>
                <PrimaryButton loading={submitting}>Submit Leave</PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Approval Timeline Modal */}
      {timelineTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Leave Approval History — LV-{timelineTarget._id.slice(-6).toUpperCase()}
              </h3>
              <button type="button" onClick={() => setTimelineTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 border-l-2 border-slate-200 dark:border-slate-700 pl-4 ml-2">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-white">Submitted by Employee</p>
                <p className="text-[11px] text-slate-500">{formatDate(timelineTarget.createdAt)} · {timelineTarget.reason}</p>
              </div>
              {(timelineTarget.timeline || []).length === 0 ? (
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-white">Awaiting Approver Action</p>
                  <StatusPill status={timelineTarget.status} />
                </div>
              ) : (
                timelineTarget.timeline.map((step) => (
                  <div key={step._id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-800 dark:text-white">
                        Level {step.level}: {step.approverName} ({step.approverDesignation} · {step.approverRole})
                      </p>
                      <StatusPill status={step.actionTaken} />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {step.actionDate ? formatDate(step.actionDate) : 'Pending'}
                      {step.comments ? ` — "${step.comments}"` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================ PAYSLIPS TAB ============================ */
export function SelfServicePayslipsPage() {
  const user = useSelector(selectCurrentUser);
  const emp = user?.employee;
  const [selectedSlip, setSelectedSlip] = useState(null);

  const { data: payrollData } = useApiQuery(
    (signal) => payrollApi.myPayroll({ limit: 24 }, { signal }),
    [],
    { enabled: Boolean(emp) }
  );
  const slips = useMemo(() => (Array.isArray(payrollData) ? payrollData : payrollData?.items || []), [payrollData]);

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Payslips</h1>
      {!emp && <NoProfileNotice />}

      <section className={cardCls}>
        <h2 className={titleCls}>My Payslips</h2>
        {slips.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No payslips generated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Month</th>
                  <th className="py-2 pr-3 font-semibold">Net Pay</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {slips.map((s) => (
                  <tr key={s._id}>
                    <td className="py-2.5 pr-3 font-medium text-slate-800 dark:text-slate-100">{formatMonth(s.month)}</td>
                    <td className="py-2.5 pr-3 font-semibold">{formatCurrency(s.netSalary)}</td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedSlip(s)}
                        className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedSlip && (
        <section className={cardCls}>
          <h2 className={titleCls}>Salary Breakup — {formatMonth(selectedSlip.month)}</h2>
          <table className="w-full text-left text-xs">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              <tr><td className="py-2 text-slate-500">Gross Salary</td><td className="py-2 font-bold">{formatCurrency(selectedSlip.grossSalary)}</td></tr>
              <tr><td className="py-2 text-slate-500">Deductions</td><td className="py-2 font-bold">{formatCurrency(selectedSlip.deductions)}</td></tr>
              <tr><td className="py-2 text-slate-500">Net Pay</td><td className="py-2 font-bold" style={{ color: THEME_COLOR }}>{formatCurrency(selectedSlip.netSalary)}</td></tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/* =========================== DOCUMENTS TAB ============================ */
export function SelfServiceDocumentsPage() {
  const { showToast } = useToast();
  const [docType, setDocType] = useState('ID proof');
  const [fileName, setFileName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await selfServiceApi.createRequest({
        type: 'Document',
        title: `${docType}, ${fileName || 'Document'}`,
        details: { docType, fileName },
      });
      showToast('Document sent for verification');
      setFileName('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to submit document'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Documents</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={cardCls}>
          <h2 className={titleCls}>Upload a Document</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className={labelCls}>Document Type</label>
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className={inputCls}>
                <option>ID proof</option>
                <option>Address proof</option>
                <option>Certificate</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>File</label>
              <input
                type="file"
                required
                onChange={(e) => setFileName(e.target.files?.[0]?.name || '')}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:text-xs file:font-semibold"
              />
            </div>
            <PrimaryButton loading={submitting}>Send for Verification</PrimaryButton>
          </form>
        </section>

        <MyRequestsCard type="Document" refreshKey={refreshKey} allowCancel />
      </div>
    </div>
  );
}

/* ============================ EXPENSES TAB ============================ */
export function SelfServiceExpensesPage() {
  const { showToast } = useToast();
  const [category, setCategory] = useState('Travel');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!(Number(amount) > 0)) return showToast('Amount must be more than 0', 'error');
    setSubmitting(true);
    try {
      await selfServiceApi.createRequest({
        type: 'Expense',
        title: `${category}, ₹${amount}${date ? ` (${date})` : ''}`,
        details: { category, amount: Number(amount), date },
      });
      showToast('Expense claim submitted');
      setAmount('');
      setDate('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to submit claim'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Expenses</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={cardCls}>
          <h2 className={titleCls}>New Claim</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className={labelCls}>Expense Type</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                <option>Travel</option>
                <option>Food</option>
                <option>Internet</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Amount (₹)</label>
              <input type="number" required min="1" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </div>
            <PrimaryButton loading={submitting}>Submit Claim</PrimaryButton>
          </form>
        </section>

        <MyRequestsCard type="Expense" refreshKey={refreshKey} allowCancel />
      </div>
    </div>
  );
}

/* =========================== PERFORMANCE TAB ========================== */
export function SelfServicePerformancePage() {
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const emp = user?.employee;

  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: perf, status, refetch } = useApiQuery(
    (signal) => selfServiceApi.performance({ signal }),
    []
  );

  const current = perf?.current;
  const history = perf?.history || [];
  const goals = current?.goals || [];
  const feedbacks = current?.feedbacks || [];

  const avgCompletion = goals.length
    ? Math.round(goals.reduce((s, g) => s + Number(g.completionPercent || 0), 0) / goals.length)
    : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setSubmitting(true);
    try {
      await selfServiceApi.createRequest({
        type: 'Review',
        title: summary.trim(),
        details: { summary: summary.trim() },
      });
      showToast('Self review submitted');
      setSummary('');
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to submit review'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Performance</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">Personal performance overview, goals, reviewer feedback & history</p>
      </div>

      {!emp && <NoProfileNotice />}

      {/* Overview Circular Rings in one row */}
      <section className={cardCls}>
        <h2 className={titleCls}>Performance Overview</h2>
        <div className="flex items-start justify-around gap-6 overflow-x-auto py-2 no-scrollbar">
          <CircleStat
            label="Current Rating"
            value={current?.overallRating ?? '—'}
            unit={current?.overallRating ? '/ 5' : ''}
            percent={current?.overallRating ? (Number(current.overallRating) / 5) * 100 : 0}
            sub={current?.reviewCycle || 'No active cycle'}
            accent="#6366f1"
          />
          <CircleStat
            label="Overall Score"
            value={current?.overallScore ?? '—'}
            unit={current?.overallScore ? '%' : ''}
            percent={current?.overallScore || 0}
            accent="#10b981"
          />
          <CircleStat
            label="Goals / KPIs"
            value={goals.length}
            unit="Goals"
            percent={goals.length ? 100 : 0}
            accent="#06b6d4"
          />
          <CircleStat
            label="Completion"
            value={avgCompletion}
            unit="%"
            percent={avgCompletion}
            accent="#f59e0b"
          />
        </div>
      </section>

      {current && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <section className={cardCls}>
            <h3 className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1.5 mb-2"><Award size={14} /> Achievements</h3>
            <p className="text-xs text-slate-800 dark:text-slate-200">{current.achievements || 'No achievements recorded yet.'}</p>
          </section>
          <section className={cardCls}>
            <h3 className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1.5 mb-2"><Sparkles size={14} /> Strengths</h3>
            <p className="text-xs text-slate-800 dark:text-slate-200">{current.strengths || 'No strengths recorded yet.'}</p>
          </section>
          <section className={cardCls}>
            <h3 className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1.5 mb-2"><Target size={14} /> Areas of Improvement</h3>
            <p className="text-xs text-slate-800 dark:text-slate-200">{current.areasOfImprovement || 'None noted yet.'}</p>
          </section>
        </div>
      )}

      {/* Goals & Objectives */}
      <section className={cardCls}>
        <h2 className={titleCls}>Goals & Objectives</h2>
        {status === 'loading' ? (
          <p className="text-xs text-slate-500">Loading goals…</p>
        ) : goals.length === 0 ? (
          <p className="text-xs text-slate-500">No goals assigned for this review cycle yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  {['Goal Name', 'Description', 'Assigned', 'Due Date', 'Target', 'Achievement', 'Completion', 'Status'].map((h) => (
                    <th key={h} className="py-2 pr-4 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {goals.map((g) => (
                  <tr key={g._id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-800 dark:text-slate-100">{g.name}</td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">{g.description || '—'}</td>
                    <td className="py-2.5 pr-4">{g.assignedDate ? formatDate(g.assignedDate) : '—'}</td>
                    <td className="py-2.5 pr-4">{g.dueDate ? formatDate(g.dueDate) : '—'}</td>
                    <td className="py-2.5 pr-4">{g.target || '—'}</td>
                    <td className="py-2.5 pr-4">{g.achievement || '—'}</td>
                    <td className="py-2.5 pr-4 font-bold">{g.completionPercent ?? 0}%</td>
                    <td className="py-2.5"><StatusPill status={g.status === 'Completed' ? 'Completed' : 'Pending'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Performance Feedback */}
      <section className={cardCls}>
        <h2 className={titleCls}>Reviewer Feedback</h2>
        {feedbacks.length === 0 ? (
          <p className="text-xs text-slate-500">No official reviewer feedback recorded yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {feedbacks.map((f) => (
              <div key={f._id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <MessageSquare size={13} /> {f.reviewerName || (f.reviewer ? `${f.reviewer.firstName} ${f.reviewer.lastName}` : 'Reviewer')}
                    </p>
                    <p className="text-[11px] text-slate-500">{f.reviewerRole} · {f.reviewPeriod}</p>
                  </div>
                  {f.rating !== null && (
                    <span className="px-2.5 py-1 rounded-lg font-extrabold text-white text-xs" style={{ backgroundColor: THEME_COLOR }}>
                      {f.rating} / 5
                    </span>
                  )}
                </div>
                <p className="text-slate-700 dark:text-slate-200">{f.feedback}</p>
                {f.strengths && <p className="text-[11px] text-emerald-700 dark:text-emerald-400"><b>Strengths:</b> {f.strengths}</p>}
                {f.areasOfImprovement && <p className="text-[11px] text-amber-700 dark:text-amber-400"><b>Improvements:</b> {f.areasOfImprovement}</p>}
                <p className="text-[10px] text-slate-400">{f.reviewDate ? formatDate(f.reviewDate) : ''}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Self Review + History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={cardCls}>
          <h2 className={titleCls}>Submit Self Review</h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className={labelCls}>What went well this cycle</label>
              <input type="text" required value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Key achievements this cycle" className={inputCls} />
            </div>
            <PrimaryButton loading={submitting}>Send Review</PrimaryButton>
          </form>
        </section>

        <section className={cardCls}>
          <h2 className={titleCls}>Performance History</h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">No previous review cycles found.</p>
          ) : (
            <div className="space-y-2">
              {history.map((h) => (
                <div key={h._id} className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2 text-xs">
                  <span className="font-bold">{h.reviewCycle}</span>
                  <span>Rating: <b>{h.overallRating ?? '—'}</b> · Score: <b>{h.overallScore ? `${h.overallScore}%` : '—'}</b></span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ========================= ASSETS & EXIT TAB ========================== */
export function SelfServiceAssetsExitPage() {
  const { showToast } = useToast();
  const [asset, setAsset] = useState('Monitor');
  const [lastDay, setLastDay] = useState('');
  const [reason, setReason] = useState('');
  const [submittingAsset, setSubmittingAsset] = useState(false);
  const [submittingExit, setSubmittingExit] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleAsset = async (e) => {
    e.preventDefault();
    setSubmittingAsset(true);
    try {
      await selfServiceApi.createRequest({
        type: 'Asset',
        title: asset,
        details: { asset },
      });
      showToast('Asset request submitted');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to request asset'), 'error');
    } finally {
      setSubmittingAsset(false);
    }
  };

  const handleResign = async (e) => {
    e.preventDefault();
    if (!lastDay || !reason.trim()) return;
    setSubmittingExit(true);
    try {
      await selfServiceApi.createRequest({
        type: 'Resignation',
        title: `Last day ${lastDay}, ${reason.trim()}`,
        details: { lastWorkingDay: lastDay, reason: reason.trim() },
      });
      showToast('Resignation submitted for approval');
      setLastDay('');
      setReason('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Failed to submit resignation'), 'error');
    } finally {
      setSubmittingExit(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Assets and Exit</h1>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={cardCls}>
          <h2 className={titleCls}>Request an Asset</h2>
          <form onSubmit={handleAsset} className="space-y-3">
            <div>
              <label className={labelCls}>Asset</label>
              <select value={asset} onChange={(e) => setAsset(e.target.value)} className={inputCls}>
                <option>Monitor</option>
                <option>Laptop</option>
                <option>Headset</option>
                <option>Mouse</option>
              </select>
            </div>
            <PrimaryButton loading={submittingAsset}>Request Asset</PrimaryButton>
          </form>
        </section>

        <section className={cardCls}>
          <h2 className={titleCls}>Submit Resignation</h2>
          <form onSubmit={handleResign} className="space-y-3">
            <div>
              <label className={labelCls}>Last Working Day</label>
              <input type="date" required value={lastDay} onChange={(e) => setLastDay(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Reason</label>
              <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for resignation" className={inputCls} />
            </div>
            <PrimaryButton loading={submittingExit}>Submit Resignation</PrimaryButton>
          </form>
        </section>
      </div>

      <MyRequestsCard type="Asset" title="My Asset Requests" refreshKey={refreshKey} allowCancel />
      <MyRequestsCard type="Resignation" title="My Resignation Requests" refreshKey={refreshKey} allowCancel />
    </div>
  );
}

/* ==================== PERSONAL APPROVAL HISTORY TAB ==================== */
export function SelfServiceApprovalsPage() {
  const [statusFilter, setStatusFilter] = useState('All');
  const [selected, setSelected] = useState(null);

  const { data, status } = useApiQuery((signal) => selfServiceApi.myApprovals({ signal }), []);
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return rows;
    return rows.filter((r) => r.finalStatus === statusFilter);
  }, [rows, statusFilter]);

  const counts = useMemo(() => ({
    total: rows.length,
    pending: rows.filter((r) => r.finalStatus === 'Pending').length,
    approved: rows.filter((r) => r.finalStatus === 'Approved').length,
    rejected: rows.filter((r) => r.finalStatus === 'Rejected').length,
  }), [rows]);

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Approval History</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Approval status & workflow timeline for your own submitted requests</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              style={statusFilter === s ? { backgroundColor: THEME_COLOR, borderColor: THEME_COLOR } : undefined}
              className={`h-9 px-3.5 rounded-xl border text-xs font-bold transition ${
                statusFilter === s
                  ? 'text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <section className={cardCls}>
        <h2 className={titleCls}>Approval Summary</h2>
        <div className="flex items-start justify-around gap-6 overflow-x-auto py-2 no-scrollbar">
          <CircleStat label="Total Requests" value={counts.total} unit="Total" percent={100} accent="#6366f1" />
          <CircleStat label="Pending" value={counts.pending} unit="Req" percent={counts.total ? (counts.pending / counts.total) * 100 : 0} accent="#f59e0b" />
          <CircleStat label="Approved" value={counts.approved} unit="Req" percent={counts.total ? (counts.approved / counts.total) * 100 : 0} accent="#10b981" />
          <CircleStat label="Rejected" value={counts.rejected} unit="Req" percent={counts.total ? (counts.rejected / counts.total) * 100 : 0} accent="#ef4444" />
        </div>
      </section>

      <section className={cardCls}>
        <h2 className={titleCls}>Request Approval History ({filtered.length})</h2>
        {status === 'loading' ? (
          <p className="text-xs text-slate-500">Loading your approval history…</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-500">No requests found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                  {['Request Type', 'Request ID', 'Submitted Date', 'Approver', 'Role', 'Level', 'Action Taken', 'Action Date', 'Comments', 'Final Status', 'Timeline'].map((h) => (
                    <th key={h} className="py-2.5 pr-4 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr key={r._id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-800 dark:text-slate-100">{r.requestType}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">{r.requestId}</td>
                    <td className="py-2.5 pr-4">{formatDate(r.submittedDate)}</td>
                    <td className="py-2.5 pr-4">{r.approverName}</td>
                    <td className="py-2.5 pr-4">{r.approverRole}</td>
                    <td className="py-2.5 pr-4">Level {r.approvalLevel}</td>
                    <td className="py-2.5 pr-4">{r.actionTaken}</td>
                    <td className="py-2.5 pr-4">{r.actionDate ? formatDate(r.actionDate) : '—'}</td>
                    <td className="py-2.5 pr-4 max-w-[180px] truncate text-slate-500">{r.comments || '—'}</td>
                    <td className="py-2.5 pr-4"><StatusPill status={r.finalStatus} /></td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelected(r)}
                        style={{ color: THEME_COLOR }}
                        className="inline-flex items-center gap-1 font-semibold hover:underline"
                      >
                        <Eye size={13} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selected.requestType} ({selected.requestId})</h3>
                <p className="text-xs text-slate-500">{selected.summary}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 border-l-2 border-slate-200 dark:border-slate-700 pl-4 ml-2">
              {(selected.timeline || []).map((t, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-white">{t.step}</p>
                    <StatusPill status={t.status} />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {t.date ? formatDate(t.date) : 'Pending'}
                    {t.note ? ` — "${t.note}"` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
