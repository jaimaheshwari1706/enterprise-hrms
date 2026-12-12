import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { CalendarDays, ChartColumn, ClipboardCheck, Plus, RefreshCw, Check, X, AlertTriangle } from 'lucide-react';
import { educationApi } from '../../api/educationApi';
import { educationAttendanceApi } from '../../api/educationAttendanceApi';
import { educationOperationsApi } from '../../api/educationOperationsApi';
import { Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY'];
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

function Field({ label, children }) { return <label className="block"><span className={labelClass}>{label}</span>{children}</label>; }
function NativeSelect({ value, onChange, options, placeholder = 'Select…' }) {
  return <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{placeholder}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>;
}
function optionsFrom(rows, label) { return (rows || []).map((row) => ({ value: row._id, label: label(row) })); }
function formatTime(minutes) { return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`; }
function formatDate(value) { return value ? new Date(value).toLocaleDateString() : '—'; }
function nameOf(student) { return [student?.firstName, student?.lastName].filter(Boolean).join(' ') || 'Student'; }

export default function EducationOperationsPage() {
  const user = useSelector((state) => state.auth.user);
  const role = user?.role;
  const isSchool = user?.tenant?.type !== 'COLLEGE';
  const isStudent = role === 'STUDENT';
  const isAdmin = ADMIN_ROLES.includes(role);
  const canManageTimetable = isAdmin || role === 'HOD';
  const canReview = isAdmin || role === 'HOD';
  const { showToast } = useToast();
  const [tab, setTab] = useState('timetable');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [timetable, setTimetable] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [report, setReport] = useState(null);
  const [history, setHistory] = useState([]);
  const [years, setYears] = useState([]);
  const [options, setOptions] = useState({ campuses: [], faculty: [], classes: [], sections: [], programs: [], subjects: [] });
  const [reportYear, setReportYear] = useState('');
  const [minimumPercentage, setMinimumPercentage] = useState('75');
  const [form, setForm] = useState({ academicYear: '', campus: '', faculty: user?.faculty?._id || '', subject: '', dayOfWeek: '1', startTime: '09:00', endTime: '10:00', schoolClass: '', section: '', program: '', semester: '1', room: '', effectiveFrom: '', effectiveUntil: '', notes: '' });
  const [requestForm, setRequestForm] = useState({ recordId: '', requestedStatus: 'PRESENT', reason: '' });

  const loadReport = useCallback(async (year = reportYear, threshold = minimumPercentage) => {
    const params = { minimumPercentage: threshold, includeAll: 'true' };
    if (year) params.academicYear = year;
    const response = await educationOperationsApi.attendanceReport(params);
    setReport(response.data.data);
  }, [reportYear, minimumPercentage]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [scheduleResponse, correctionResponse, reportResponse, historyResponse] = await Promise.all([
        educationOperationsApi.timetable(),
        educationOperationsApi.correctionRequests(),
        educationOperationsApi.attendanceReport({ includeAll: 'true' }),
        isStudent ? educationAttendanceApi.myHistory() : Promise.resolve({ data: { data: [] } }),
      ]);
      setTimetable(scheduleResponse.data.data || []);
      setCorrections(correctionResponse.data.data || []);
      setReport(reportResponse.data.data || null);
      setHistory(historyResponse.data.data || []);

      if (!isStudent && !canManageTimetable) {
        const yearResponse = await educationApi.list('/academic-years', { limit: 100 });
        const yearRows = yearResponse.data.data || [];
        const currentYear = yearRows.find((year) => year.status === 'CURRENT') || yearRows[0];
        setYears(yearRows);
        if (!reportYear && currentYear?._id) setReportYear(currentYear._id);
      }

      if (canManageTimetable) {
        const routes = [
          educationApi.list('/academic-years', { limit: 100 }),
          educationApi.list('/campuses', { limit: 100 }),
          educationApi.list('/faculty', { status: 'ACTIVE', limit: 100 }),
          educationApi.list(isSchool ? '/school/classes' : '/college/programs', { limit: 100 }),
          educationApi.list(isSchool ? '/school/subjects' : '/college/subjects', { limit: 100 }),
        ];
        if (isSchool) routes.push(educationApi.list('/school/sections', { limit: 100 }));
        const results = await Promise.all(routes);
        const [yearResult, campusResult, facultyResult, cohortResult, subjectResult, sectionResult] = results;
        const yearRows = yearResult.data.data || [];
        const currentYear = yearRows.find((year) => year.status === 'CURRENT') || yearRows[0];
        const campusRows = campusResult.data.data || [];
        const facultyRows = facultyResult.data.data || [];
        const cohortRows = cohortResult.data.data || [];
        const subjectRows = subjectResult.data.data || [];
        const sectionRows = sectionResult?.data.data || [];
        setYears(yearRows);
        setOptions({ campuses: campusRows, faculty: facultyRows, classes: isSchool ? cohortRows : [], programs: isSchool ? [] : cohortRows, subjects: subjectRows, sections: sectionRows });
        setForm((current) => ({
          ...current,
          academicYear: current.academicYear || currentYear?._id || '',
          campus: current.campus || campusRows[0]?._id || '',
          faculty: current.faculty || facultyRows[0]?._id || '',
          subject: current.subject || subjectRows[0]?._id || '',
          schoolClass: current.schoolClass || (isSchool ? cohortRows[0]?._id || '' : ''),
          section: current.section || (isSchool ? sectionRows[0]?._id || '' : ''),
          program: current.program || (!isSchool ? cohortRows[0]?._id || '' : ''),
          effectiveFrom: current.effectiveFrom || currentYear?.startDate?.slice(0, 10) || '',
          effectiveUntil: current.effectiveUntil || currentYear?.endDate?.slice(0, 10) || '',
        }));
        if (!reportYear && currentYear?._id) setReportYear(currentYear._id);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load education operations.'));
    } finally { setLoading(false); }
  }, [canManageTimetable, isSchool, isStudent]);

  useEffect(() => { load(); }, [load]);

  const correctionEligibleHistory = useMemo(() => history.filter((record) => ['CLOSED', 'PUBLISHED'].includes(record.session?.status)), [history]);
  const selectedCorrectionRecord = correctionEligibleHistory.find((record) => record._id === requestForm.recordId);

  const optionSets = useMemo(() => ({
    years: optionsFrom(years, (x) => x.name),
    campuses: optionsFrom(options.campuses, (x) => `${x.name} (${x.code})`),
    faculty: optionsFrom(options.faculty, (x) => `${x.firstName} ${x.lastName || ''} · ${x.facultyCode}`),
    classes: optionsFrom(options.classes, (x) => `${x.name} (${x.code})`),
    sections: optionsFrom(options.sections, (x) => `${x.name} · ${x.schoolClass?.name || ''}`),
    programs: optionsFrom(options.programs, (x) => `${x.name} (${x.code})`),
    subjects: optionsFrom(options.subjects, (x) => `${x.name} (${x.code})`),
    history: correctionEligibleHistory.map((record) => ({ value: record._id, label: `${formatDate(record.session?.sessionDate)} · ${record.session?.subject?.name || 'Subject'} · ${record.status}` })),
  }), [correctionEligibleHistory, options, years]);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updateAcademicYear = (id) => {
    const year = years.find((item) => item._id === id);
    setForm((current) => ({ ...current, academicYear: id, effectiveFrom: year?.startDate?.slice(0, 10) || current.effectiveFrom, effectiveUntil: year?.endDate?.slice(0, 10) || current.effectiveUntil }));
  };
  const submitTimetable = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const payload = { ...form, dayOfWeek: Number(form.dayOfWeek), semester: Number(form.semester) };
      if (isSchool) { delete payload.program; delete payload.semester; }
      else { delete payload.schoolClass; delete payload.section; }
      await educationOperationsApi.createTimetableEntry(payload);
      showToast('Timetable entry created');
      await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to create timetable entry.'), 'error'); }
    finally { setBusy(false); }
  };

  const changeTimetableStatus = async (entry) => {
    setBusy(true);
    try {
      await educationOperationsApi.updateTimetableStatus(entry._id, entry.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
      showToast('Timetable entry updated'); await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to update timetable entry.'), 'error'); }
    finally { setBusy(false); }
  };

  const submitCorrection = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await educationOperationsApi.requestCorrection(requestForm.recordId, { requestedStatus: requestForm.requestedStatus, reason: requestForm.reason });
      showToast('Correction request submitted');
      setRequestForm({ recordId: '', requestedStatus: 'PRESENT', reason: '' });
      await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to submit correction request.'), 'error'); }
    finally { setBusy(false); }
  };

  const reviewCorrection = async (id, decision) => {
    setBusy(true);
    try {
      await educationOperationsApi.reviewCorrection(id, { decision });
      showToast(decision === 'APPROVE' ? 'Correction approved' : 'Correction rejected');
      await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to review correction request.'), 'error'); }
    finally { setBusy(false); }
  };

  const refreshReport = async (event) => {
    event.preventDefault(); setBusy(true);
    try { await loadReport(reportYear, minimumPercentage); }
    catch (err) { showToast(getApiErrorMessage(err, 'Unable to refresh attendance report.'), 'error'); }
    finally { setBusy(false); }
  };

  const reportRows = report?.rows || [];
  const pendingCorrections = corrections.filter((item) => item.status === 'PENDING');

  return (
    <div className="space-y-6">
      <PageHeader title="Academic operations" description="Manage the weekly timetable, review attendance trends and resolve attendance corrections." actions={<button type="button" onClick={load} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><RefreshCw size={15}/> Refresh</button>} />
      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300" role="alert">{error}</div>}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {[['timetable', CalendarDays, 'Timetable'], ['insights', ChartColumn, 'Attendance insights'], ['corrections', ClipboardCheck, `Corrections${pendingCorrections.length ? ` (${pendingCorrections.length})` : ''}`]].map(([key, Icon, label]) => <button key={key} type="button" onClick={() => setTab(key)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${tab === key ? 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}><Icon size={16}/>{label}</button>)}
      </div>

      {loading ? <Card className="p-8 text-center text-sm text-slate-500">Loading academic operations…</Card> : <>
        {tab === 'timetable' && <div className={canManageTimetable ? 'grid gap-5 xl:grid-cols-[360px_1fr]' : ''}>
          {canManageTimetable && <Card className="p-5"><h2 className="mb-4 font-semibold text-slate-900 dark:text-white">Add timetable entry</h2><form className="space-y-3" onSubmit={submitTimetable}>
            <Field label="Academic year"><NativeSelect value={form.academicYear} onChange={updateAcademicYear} options={optionSets.years}/></Field>
            <Field label="Campus"><NativeSelect value={form.campus} onChange={(v) => updateForm('campus', v)} options={optionSets.campuses}/></Field>
            <Field label="Faculty"><NativeSelect value={form.faculty} onChange={(v) => updateForm('faculty', v)} options={optionSets.faculty}/></Field>
            <Field label="Subject"><NativeSelect value={form.subject} onChange={(v) => updateForm('subject', v)} options={optionSets.subjects}/></Field>
            {isSchool ? <><Field label="Class"><NativeSelect value={form.schoolClass} onChange={(v) => updateForm('schoolClass', v)} options={optionSets.classes}/></Field><Field label="Section"><NativeSelect value={form.section} onChange={(v) => updateForm('section', v)} options={optionSets.sections}/></Field></> : <><Field label="Program"><NativeSelect value={form.program} onChange={(v) => updateForm('program', v)} options={optionSets.programs}/></Field><Field label="Semester"><input className={inputClass} type="number" min="1" max="20" value={form.semester} onChange={(e) => updateForm('semester', e.target.value)}/></Field></>}
            <Field label="Day"><NativeSelect value={form.dayOfWeek} onChange={(v) => updateForm('dayOfWeek', v)} options={DAYS.map((day, index) => ({ value: String(index), label: day }))}/></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Start"><input className={inputClass} type="time" value={form.startTime} onChange={(e) => updateForm('startTime', e.target.value)} required/></Field><Field label="End"><input className={inputClass} type="time" value={form.endTime} onChange={(e) => updateForm('endTime', e.target.value)} required/></Field></div>
            <Field label="Room (optional)"><input className={inputClass} value={form.room} onChange={(e) => updateForm('room', e.target.value)} maxLength={40} placeholder="e.g. Room 204"/></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Effective from"><input className={inputClass} type="date" value={form.effectiveFrom} onChange={(e) => updateForm('effectiveFrom', e.target.value)} required/></Field><Field label="Effective until"><input className={inputClass} type="date" value={form.effectiveUntil} onChange={(e) => updateForm('effectiveUntil', e.target.value)} required/></Field></div>
            <button disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"><Plus size={16}/> Add timetable entry</button>
          </form></Card>}
          <Card className="p-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-900 dark:text-white">Weekly timetable</h2><span className="text-xs text-slate-500">{timetable.length} entries</span></div>
            {timetable.length ? <div className="space-y-4">{DAYS.map((day, dayIndex) => { const rows = timetable.filter((entry) => entry.dayOfWeek === dayIndex); return rows.length ? <section key={day}><h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{day}</h3><div className="space-y-2">{rows.map((entry) => <div key={entry._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"><div className="min-w-0"><p className="font-medium text-slate-900 dark:text-white">{formatTime(entry.startMinute)}–{formatTime(entry.endMinute)} · {entry.subject?.name || 'Subject'}</p><p className="mt-1 text-xs text-slate-500">{entry.level === 'SCHOOL' ? `${entry.schoolClass?.name || 'Class'} · ${entry.section?.name || 'Section'}` : `${entry.program?.name || 'Program'} · Semester ${entry.semester}`} · {entry.faculty?.firstName} {entry.faculty?.lastName || ''}{entry.room ? ` · ${entry.room}` : ''}</p><p className="mt-1 text-xs text-slate-400">{formatDate(entry.effectiveFrom)} – {formatDate(entry.effectiveUntil)}</p></div>{canManageTimetable && <button type="button" disabled={busy} onClick={() => changeTimetableStatus(entry)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">{entry.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</button>}</div>)}</div></section> : null; })}</div> : <p className="text-sm text-slate-500">No active timetable entries were found for the current academic year.</p>}
          </Card>
        </div>}

        {tab === 'insights' && <div className="space-y-4"><Card className="p-5"><form onSubmit={refreshReport} className="flex flex-wrap items-end gap-3">{!isStudent ? <div className="min-w-[220px] flex-1"><Field label="Academic year"><NativeSelect value={reportYear} onChange={setReportYear} options={optionSets.years}/></Field></div> : <p className="flex-1 text-sm text-slate-500">Showing your current or most recent academic year.</p>}<div className="w-36"><Field label="Alert threshold (%)"><input className={inputClass} type="number" min="1" max="100" value={minimumPercentage} onChange={(e) => setMinimumPercentage(e.target.value)}/></Field></div><button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Run report</button></form><p className="mt-3 text-xs text-slate-500">The threshold is a report filter, not an institution-wide attendance policy. Only published sessions are included.</p></Card>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Published sessions', report?.summary?.sessionCount ?? '—'], ['Students in report', report?.summary?.studentCount ?? '—'], ['Below threshold', report?.summary?.lowAttendanceCount ?? '—'], ['Average attendance', report?.summary?.averageAttendance == null ? '—' : `${report.summary.averageAttendance}%`]].map(([label, value]) => <Card key={label} className="p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{value}</p></Card>)}</div>
          <Card className="overflow-hidden"><div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">Attendance watchlist</h2></div>{reportRows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/60"><tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Sessions</th><th className="px-4 py-3">Attended</th><th className="px-4 py-3">Absent</th><th className="px-4 py-3">Excused</th><th className="px-4 py-3">Attendance</th><th className="px-4 py-3">Indicator</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{reportRows.map((row) => <tr key={row.student?._id}><td className="px-4 py-3"><p className="font-medium text-slate-900 dark:text-white">{nameOf(row.student)}</p><p className="text-xs text-slate-500">{row.student?.admissionNo || '—'}</p></td><td className="px-4 py-3">{row.totalSessions}</td><td className="px-4 py-3">{row.attendedSessions}</td><td className="px-4 py-3">{row.absentSessions}</td><td className="px-4 py-3">{row.excusedSessions}</td><td className="px-4 py-3 font-semibold">{row.attendancePercentage == null ? 'N/A' : `${row.attendancePercentage}%`}</td><td className="px-4 py-3">{row.attendancePercentage == null ? <span className="text-slate-500">No eligible sessions</span> : row.belowThreshold ? <span className="inline-flex items-center gap-1 text-amber-600"><AlertTriangle size={14}/> Below {minimumPercentage}%</span> : <span className="text-emerald-600">On track</span>}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-slate-500">No published attendance records are available for this academic year.</p>}</Card>
        </div>}

        {tab === 'corrections' && <div className="space-y-4">
          {isStudent && <Card className="p-5"><h2 className="mb-3 font-semibold text-slate-900 dark:text-white">Request an attendance correction</h2>{correctionEligibleHistory.length ? <form className="grid gap-3 md:grid-cols-2" onSubmit={submitCorrection}><Field label="Attendance record"><NativeSelect value={requestForm.recordId} onChange={(v) => { const selected = correctionEligibleHistory.find((record) => record._id === v); setRequestForm((current) => ({ ...current, recordId: v, requestedStatus: STATUSES.find((status) => status !== selected?.status) || 'PRESENT' })); }} options={optionSets.history}/></Field><Field label="Requested status"><NativeSelect value={requestForm.requestedStatus} onChange={(v) => setRequestForm((current) => ({ ...current, requestedStatus: v }))} options={STATUSES.filter((status) => status !== selectedCorrectionRecord?.status).map((status) => ({ value: status, label: status.replaceAll('_', ' ') }))}/></Field><div className="md:col-span-2"><Field label="Reason"><textarea className={inputClass} rows={3} maxLength={500} value={requestForm.reason} onChange={(e) => setRequestForm((current) => ({ ...current, reason: e.target.value }))} placeholder="Explain why this attendance record needs correction" required/></Field></div><div className="md:col-span-2"><button disabled={busy || !requestForm.recordId || requestForm.reason.trim().length < 5} className="rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Submit correction request</button></div></form> : <p className="text-sm text-slate-500">No closed or published attendance records are available for correction yet.</p>}</Card>}
          <Card className="overflow-hidden"><div className="border-b border-slate-200 p-4 dark:border-slate-800"><h2 className="font-semibold text-slate-900 dark:text-white">{isStudent ? 'Your correction requests' : 'Correction review queue'}</h2></div>{corrections.length ? <div className="divide-y divide-slate-100 dark:divide-slate-800">{corrections.map((item) => <div key={item._id} className="flex flex-wrap items-start justify-between gap-3 p-4"><div className="min-w-0"><p className="font-medium text-slate-900 dark:text-white">{item.student?.admissionNo} · {nameOf(item.student)}</p><p className="mt-1 text-xs text-slate-500">{item.session?.subject?.name || 'Subject'} · {formatDate(item.session?.sessionDate)} · {item.currentStatus} → {item.requestedStatus}</p><p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{item.reason}</p>{item.reviewNote && <p className="mt-1 text-xs text-slate-500">Review note: {item.reviewNote}</p>}<p className="mt-2 text-xs text-slate-400">{item.status} · submitted {formatDate(item.createdAt)}</p></div>{canReview && item.status === 'PENDING' && <div className="flex shrink-0 gap-2"><button type="button" disabled={busy} onClick={() => reviewCorrection(item._id, 'APPROVE')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300"><Check size={14}/> Approve</button><button type="button" disabled={busy} onClick={() => reviewCorrection(item._id, 'REJECT')} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300"><X size={14}/> Reject</button></div>}</div>)}</div> : <p className="p-5 text-sm text-slate-500">No correction requests found.</p>}</Card>
        </div>}
      </>}
    </div>
  );
}
