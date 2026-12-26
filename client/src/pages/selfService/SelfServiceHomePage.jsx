import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Clock, CalendarDays, Wallet, CheckCircle2, Loader2 } from 'lucide-react';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { attendanceApi } from '../../api/attendanceApi';
import { leaveApi } from '../../api/leaveApi';
import { organizationApi } from '../../api/organizationApi';
import { selfServiceApi } from '../../api/selfServiceApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDate, fullName } from '../../utils/format';

const THEME_COLOR = 'var(--theme-navbar, #542ea7)';

export function LeaveBalanceRings({ balances = [] }) {
  if (!balances.length) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        No leave balances assigned yet.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-7 justify-around text-center py-2">
      {balances.map((b, i) => {
        const total = Number(b.total ?? b.allocated ?? b.quota ?? 0);
        const remaining = Number(b.remaining ?? b.available ?? b.balance ?? 0);
        const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((remaining / total) * 100))) : 0;
        const label = b.leaveType?.name || b.name || '—';
        return (
          <div key={b._id || label + i} className="flex flex-col items-center">
            <div
              className="w-24 h-24 rounded-full grid place-items-center mb-2"
              style={{
                background: `conic-gradient(${THEME_COLOR} ${pct}%, rgba(148,163,184,0.25) 0)`,
              }}
            >
              <div className="w-[76px] h-[76px] rounded-full bg-white dark:bg-slate-900 grid place-items-center text-xl font-extrabold text-slate-900 dark:text-white">
                {remaining}
              </div>
            </div>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{label}</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">of {total} days</span>
          </div>
        );
      })}
    </div>
  );
}

export default function SelfServiceHomePage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const emp = user?.employee;
  const firstName = emp?.firstName || user?.email?.split('@')[0] || '';
  const roleLine = [emp?.designation?.name, emp?.department?.name].filter(Boolean).join(', ');
  const [clocking, setClocking] = useState(false);

  const { data: todayAtt, refetch: refetchToday } = useApiQuery(
    (signal) => attendanceApi.today({ signal }),
    [],
    { enabled: Boolean(emp) }
  );
  const { data: balanceData } = useApiQuery(
    (signal) => leaveApi.myBalance({ signal }),
    [],
    { enabled: Boolean(emp) }
  );
  const { data: myLeavesData } = useApiQuery(
    (signal) => leaveApi.myLeaves({ limit: 20 }, { signal }),
    [],
    { enabled: Boolean(emp) }
  );
  const { data: ssRequestsData } = useApiQuery(
    (signal) => selfServiceApi.myRequests(undefined, { signal }),
    []
  );
  const { data: orgData } = useApiQuery((signal) => organizationApi.get({ signal }), []);

  const balances = useMemo(
    () => (Array.isArray(balanceData) ? balanceData : balanceData?.balances || []),
    [balanceData]
  );

  const pendingRequests = useMemo(() => {
    const ss = (Array.isArray(ssRequestsData) ? ssRequestsData : [])
      .filter((r) => r.status === 'Pending')
      .map((r) => ({ id: r._id, text: r.title, type: r.type }));
    const lv = (Array.isArray(myLeavesData) ? myLeavesData : myLeavesData?.items || [])
      .filter((l) => l.status === 'Pending')
      .map((l) => ({
        id: l._id,
        text: `${l.leaveType?.name || '—'}: ${formatDate(l.startDate)} – ${formatDate(l.endDate)}`,
        type: 'Leave',
      }));
    return [...lv, ...ss];
  }, [ssRequestsData, myLeavesData]);

  const holidays = useMemo(() => {
    const list = orgData?.holidays || [];
    return list.slice(0, 8);
  }, [orgData]);

  const checkedIn = Boolean(todayAtt?.checkIn);
  const checkedOut = Boolean(todayAtt?.checkOut);

  const handleClock = async () => {
    if (!emp) {
      showToast('No employee profile linked for attendance clock-in.', 'error');
      return;
    }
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
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update attendance.'), 'error');
    } finally {
      setClocking(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      {/* Hero Banner */}
      <div
        className="rounded-2xl p-6 text-white shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          background: `linear-gradient(120deg, ${THEME_COLOR}, color-mix(in srgb, ${THEME_COLOR} 72%, #1e1b4b))`,
        }}
      >
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome, {emp ? fullName(emp) : firstName}
          </h1>
          <p className="text-xs sm:text-sm text-white/85 mt-1">{roleLine}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {checkedOut ? (
            <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 text-xs font-bold">
              <CheckCircle2 size={15} />
              Attendance marked today
            </span>
          ) : (
            <button
              type="button"
              onClick={handleClock}
              disabled={clocking}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold shadow-xs hover:bg-slate-100 transition disabled:opacity-60"
            >
              {clocking ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />}
              <span>{checkedIn ? 'Clock out' : 'Clock in'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate('/self-service/leaves')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
          >
            <CalendarDays size={14} />
            <span>Apply leave</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/self-service/payslips')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
          >
            <Wallet size={14} />
            <span>View payslip</span>
          </button>
        </div>
      </div>

      {/* Leave Balance Rings */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xs">
        <h2 className="text-sm font-bold text-slate-800 dark:text-white pb-3 mb-4 border-b border-slate-100 dark:border-slate-800">
          Leave Balance
        </h2>
        <LeaveBalanceRings balances={balances} />
      </section>

      {/* Pending Requests & Holidays */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-800 dark:text-white pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
            My Pending Requests
          </h2>
          {pendingRequests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No pending requests.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Request</th>
                    <th className="py-2 font-semibold">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingRequests.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 text-slate-800 dark:text-slate-200">{r.text}</td>
                      <td className="py-2.5 font-semibold" style={{ color: THEME_COLOR }}>
                        {r.type}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-slate-800 dark:text-white pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
            Holidays
          </h2>
          {holidays.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No holidays configured yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 font-semibold">Holiday</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {holidays.map((h, i) => (
                    <tr key={h._id || i}>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatDate(h.date)}
                      </td>
                      <td className="py-2.5 font-medium text-slate-800 dark:text-slate-100">{h.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
