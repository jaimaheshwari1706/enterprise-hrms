import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip,
} from 'recharts';
import { BookOpen, Bus, GraduationCap, RefreshCw, Users, Wallet, Warehouse } from 'lucide-react';
import { educationAnalyticsApi } from '../../api/educationAnalyticsApi';
import { educationApi } from '../../api/educationApi';
import { Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';

const currency = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const compact = (value) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value || 0));
function Metric({ title, value, detail, Icon }) {
  return <Card><div className="flex items-start justify-between gap-3 p-4"><div className="min-w-0"><p className="text-xs font-medium text-slate-500 dark:text-slate-400">{title}</p><p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>{detail && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>}</div><span className="rounded-xl bg-primary-50 p-2.5 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300"><Icon size={19}/></span></div></Card>;
}
function Panel({ title, description, children }) {
  return <Card><div className="border-b border-slate-100 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">{title}</h2>{description && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>}</div><div className="p-4">{children}</div></Card>;
}
export default function EducationAnalyticsPage() {
  const [data, setData] = useState(null);
  const [years, setYears] = useState([]);
  const [academicYear, setAcademicYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (yearId = academicYear) => {
    setLoading(true); setError('');
    try {
      const params = yearId ? { academicYear: yearId } : {};
      const response = await educationAnalyticsApi.summary(params);
      setData(response.data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load institution analytics.'));
    } finally { setLoading(false); }
  }, [academicYear]);

  useEffect(() => {
    educationApi.list('/academic-years', { limit: 100 }).then((response) => {
      const rows = response.data.data || [];
      setYears(rows);
      const current = rows.find((item) => item.status === 'CURRENT') || rows[0];
      if (current) setAcademicYear(current._id);
    }).catch((err) => setError(getApiErrorMessage(err, 'Unable to load academic years.')));
  }, []);
  useEffect(() => { load(academicYear); }, [load, academicYear]);

  const attendanceTrend = useMemo(() => (data?.attendance?.trend || []).filter((row) => row.eligible > 0), [data]);
  const feeTrend = data?.fees?.paymentTrend || [];
  const enrollment = data?.enrollmentDistribution || [];
  const facilities = data?.facilities || {};

  return <div className="space-y-6">
    <PageHeader title="Institution analytics" description="Academic performance, fee collection, attendance and facility utilization." actions={<div className="flex items-center gap-2"><select aria-label="Academic year" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" value={academicYear} onChange={(event) => setAcademicYear(event.target.value)}><option value="">All academic years</option>{years.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}</select><button type="button" onClick={() => load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"><RefreshCw size={15}/> Refresh</button></div>} />
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
    {loading ? <Card><div className="p-8 text-center text-sm text-slate-500">Loading institution analytics…</div></Card> : data && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Active students" value={data.overview.activeStudents.toLocaleString('en-IN')} detail={`${data.overview.enrolledStudents.toLocaleString('en-IN')} enrolled in selected year`} Icon={GraduationCap}/>
        <Metric title="Active faculty" value={data.overview.activeFaculty.toLocaleString('en-IN')} detail="Current active faculty profiles" Icon={Users}/>
        <Metric title="Attendance rate" value={data.overview.attendancePercentage == null ? '—' : `${data.overview.attendancePercentage}%`} detail={`${data.attendance.publishedSessions} published sessions in recent window`} Icon={BookOpen}/>
        <Metric title="Published examinations" value={data.overview.publishedExams.toLocaleString('en-IN')} detail={`${data.examinations.resultCount} marks records · ${data.examinations.averagePercentage == null ? 'No average yet' : `${data.examinations.averagePercentage}% average`} `} Icon={GraduationCap}/>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Fee collection" description="Invoice value for selected academic year; receipts trend across the last six months.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><p className="text-xs text-slate-500">Billed</p><p className="mt-1 font-semibold">{currency(data.fees.billedAmount)}</p></div>
            <div><p className="text-xs text-slate-500">Collected</p><p className="mt-1 font-semibold text-emerald-600">{currency(data.fees.collectedAmount)}</p></div>
            <div><p className="text-xs text-slate-500">Outstanding</p><p className="mt-1 font-semibold text-amber-600">{currency(data.fees.outstandingAmount)}</p></div>
            <div><p className="text-xs text-slate-500">Collection %</p><p className="mt-1 font-semibold">{data.fees.collectionPercentage}%</p></div>
          </div>
          <div className="mt-5 h-56">{feeTrend.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={feeTrend}><CartesianGrid vertical={false} stroke="#e2e8f0"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis tickFormatter={compact} tick={{fontSize:11}}/><Tooltip formatter={(value) => currency(value)}/><Line type="monotone" dataKey="amount" stroke="#0d9488" strokeWidth={2} dot={{r:3}} name="Received"/></LineChart></ResponsiveContainer> : <p className="pt-16 text-center text-sm text-slate-500">No payment history in the last six months.</p>}</div>
        </Panel>
        <Panel title="Enrollment distribution" description="Active enrollments grouped by school or college track for selected year.">
          {enrollment.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={enrollment} layout="vertical" margin={{left:12,right:25}}><CartesianGrid horizontal={false} stroke="#e2e8f0"/><XAxis type="number" allowDecimals={false} tick={{fontSize:11}}/><YAxis type="category" dataKey="_id" width={90} tick={{fontSize:12}}/><Tooltip/><Bar dataKey="students" fill="#6366f1" radius={[0,5,5,0]} name="Students"/></BarChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">No active enrollments found.</p>}
        </Panel>
        <Panel title="Attendance trend" description="Published academic sessions in the last 14 days. Each point represents a session, not a school-wide daily rollup.">
          {attendanceTrend.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={attendanceTrend}><CartesianGrid vertical={false} stroke="#e2e8f0"/><XAxis dataKey="date" tick={{fontSize:10}}/><YAxis domain={[0,100]} tickFormatter={(value)=>`${value}%`} tick={{fontSize:11}}/><Tooltip formatter={(value)=>`${value}%`}/><Line type="monotone" dataKey="percentage" stroke="#2563eb" strokeWidth={2} dot={false} name="Attendance"/></LineChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">No published attendance records in the recent window.</p>}
        </Panel>
        <Panel title="Facility utilization" description="Live counts from active facility records.">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60"><Bus className="mb-2 text-primary-600" size={19}/><p className="text-xs text-slate-500">Transport</p><p className="mt-1 text-xl font-semibold">{facilities.transport?.activeAssignments || 0}</p><p className="text-xs text-slate-500">students · {facilities.transport?.activeRoutes || 0} active routes</p></div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60"><BookOpen className="mb-2 text-primary-600" size={19}/><p className="text-xs text-slate-500">Library</p><p className="mt-1 text-xl font-semibold">{facilities.library?.availableCopies || 0}/{facilities.library?.totalCopies || 0}</p><p className="text-xs text-slate-500">available copies · {facilities.library?.issuedLoans || 0} issued</p></div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60"><Warehouse className="mb-2 text-primary-600" size={19}/><p className="text-xs text-slate-500">Hostel</p><p className="mt-1 text-xl font-semibold">{facilities.hostel?.occupiedBeds || 0}/{facilities.hostel?.capacity || 0}</p><p className="text-xs text-slate-500">occupied beds · {facilities.hostel?.availableBeds || 0} available</p></div>
          </div>
        </Panel>
      </div>
      <p className="text-right text-xs text-slate-400">Updated {new Date(data.generatedAt).toLocaleString()}</p>
    </>}
  </div>;
}
