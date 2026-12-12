import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { BookOpen, Building2, CalendarDays, GraduationCap, Users, UserRoundCheck, RefreshCw, CheckSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import { educationApi } from '../../api/educationApi';
import { Card, PageHeader, StatCard } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';

const LINKS = [
  { to: '/education/students', label: 'Manage students', description: 'Admissions, profiles and student records', icon: GraduationCap, adminOnly: true },
  { to: '/education/faculty', label: 'Manage faculty', description: 'Faculty directory and department mapping', icon: Users, curriculumOnly: true },
  { to: '/education/setup', label: 'Academic setup', description: 'Campuses, academic years and curriculum structure', icon: BookOpen, curriculumOnly: true },
  { to: '/education/enrollments', label: 'Enrollments', description: 'Enroll students into a year, class or program', icon: UserRoundCheck, adminOnly: true },
  { to: '/education/attendance', label: 'Attendance', description: 'Create sessions, scan QR codes and review attendance', icon: CheckSquare, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'] },
  { to: '/education/operations', label: 'Timetable & insights', description: 'View weekly classes, attendance trends and correction requests', icon: CalendarDays, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT'] },
  { to: '/education/services', label: 'Parent, fees & exams', description: 'Manage fee invoices, exam results and parent access', icon: BookOpen, roles: ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'] },
];

export default function EducationDashboardPage() {
  const user = useSelector((state) => state.auth.user);
  const isInstitutionAdmin = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'].includes(user?.role);
  const isCollegeHod = user?.role === 'HOD' && user?.tenant?.type === 'COLLEGE';
  const canManageCurriculum = isInstitutionAdmin || isCollegeHod;
  const visibleLinks = useMemo(() => LINKS.filter((item) => {
    if (item.roles && !item.roles.includes(user?.role)) return false;
    if (item.adminOnly && !isInstitutionAdmin) return false;
    if (item.curriculumOnly && !canManageCurriculum) return false;
    return true;
  }), [isInstitutionAdmin, canManageCurriculum, user?.role]);
  const [overview, setOverview] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const { data } = await educationApi.overview();
      setOverview(data.data);
      setStatus('ready');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load the education overview.'));
      setStatus('error');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const totals = overview?.totals || {};
  const institution = overview?.institution || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={institution.type === 'COLLEGE' ? 'College overview' : 'School overview'}
        description={`${institution.name || 'Your institution'} · Academic and student management`}
        actions={<button type="button" onClick={load} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><RefreshCw size={15}/> Refresh</button>}
      />
      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300" role="alert">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active campuses" value={status === 'ready' ? totals.campuses : '—'} icon={Building2} />
        <StatCard label="Total students" value={status === 'ready' ? totals.totalStudents : '—'} icon={GraduationCap} />
        <StatCard label="Active students" value={status === 'ready' ? totals.activeStudents : '—'} icon={Users} />
        <StatCard label="Active faculty" value={status === 'ready' ? totals.activeFaculty : '—'} icon={UserRoundCheck} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2"><CalendarDays size={18} className="text-primary-600"/><h2 className="font-semibold text-slate-900 dark:text-white">Current academic year</h2></div>
          {overview?.currentAcademicYear ? (
            <div><p className="text-lg font-semibold text-slate-900 dark:text-white">{overview.currentAcademicYear.name}</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{new Date(overview.currentAcademicYear.startDate).toLocaleDateString()} – {new Date(overview.currentAcademicYear.endDate).toLocaleDateString()}</p></div>
          ) : <p className="text-sm text-slate-500 dark:text-slate-400">No current academic year is configured. Open Academic Setup to create one.</p>}
          {canManageCurriculum && <Link to="/education/setup" className="mt-4 inline-flex text-sm font-medium text-primary-600 hover:underline dark:text-primary-400">Open academic setup →</Link>}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900 dark:text-white">Recently added students</h2>
          {overview?.recentStudents?.length ? <ul className="divide-y divide-slate-100 dark:divide-slate-800">{overview.recentStudents.map((student) => <li key={student._id} className="flex items-center justify-between gap-3 py-2.5"><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{student.fullName || `${student.firstName} ${student.lastName || ''}`}</p><p className="text-xs text-slate-500">{student.admissionNo}</p></div><span className="text-xs text-slate-500">{student.campus?.name || '—'}</span></li>)}</ul> : ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'].includes(user?.role) ? <p className="text-sm text-slate-500 dark:text-slate-400">New student records will appear here.</p> : <p className="text-sm text-slate-500 dark:text-slate-400">Student records are visible to authorized institution administrators.</p>}
        </Card>
      </div>
      {['STUDENT', 'PARENT'].includes(user?.role) && <Card className="p-5"><h2 className="font-semibold text-slate-900 dark:text-white">Your education account</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Use Education Services to view fee invoices, examination information and published results. Parent accounts can view only the students explicitly linked by the institution.</p></Card>}
      <div className="grid gap-3 sm:grid-cols-2">
        {visibleLinks.map(({ to, label, description, icon: Icon }) => (
          <Link key={to} to={to} className="group rounded-xl border border-slate-200 bg-white p-4 transition hover:border-primary-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-primary-700">
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300"><Icon size={18}/></div>
            <p className="font-semibold text-slate-900 group-hover:text-primary-700 dark:text-white dark:group-hover:text-primary-300">{label}</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
