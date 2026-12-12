import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Camera, Copy, Plus, QrCode, RefreshCw } from 'lucide-react';
import { educationApi } from '../../api/educationApi';
import { educationAttendanceApi as attendanceApi } from '../../api/educationAttendanceApi';
import QrCodeSvg from '../../components/education/QrCodeSvg';
import QrCameraScanner from '../../components/education/QrCameraScanner';
import { Button, Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

function Field({ label, children }) { return <label className="block"><span className={labelClass}>{label}</span>{children}</label>; }
function Select({ value, onChange, options, placeholder = 'Select…' }) {
  return <select className={inputClass} value={value} onChange={(event) => onChange(event.target.value)}><option value="">{placeholder}</option>{options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>;
}
function OptionList({ rows, label }) { return (rows || []).map((item) => ({ value: item._id, label: label(item) })); }
function prettyDate(value) { return value ? new Date(value).toLocaleString() : '—'; }

export default function EducationAttendancePage() {
  const user = useSelector((state) => state.auth.user);
  const tenantType = user?.tenant?.type || 'SCHOOL';
  const isSchool = tenantType === 'SCHOOL';
  const isAdmin = ADMIN_ROLES.includes(user?.role);
  const isStudent = user?.role === 'STUDENT';
  const { showToast } = useToast();
  const [sessions, setSessions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [options, setOptions] = useState({ campuses: [], years: [], classes: [], sections: [], subjects: [], programs: [], faculty: [], students: [] });
  const [selectedSession, setSelectedSession] = useState('');
  const [records, setRecords] = useState(null);
  const [qr, setQr] = useState(null);
  const [issuedQr, setIssuedQr] = useState(null);
  const [scanPayload, setScanPayload] = useState('');
  const [studentId, setStudentId] = useState('');
  const [linkUserId, setLinkUserId] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(isStudent ? 'scan' : 'sessions');
  const [sessionForm, setSessionForm] = useState({ academicYear: '', campus: '', subject: '', faculty: user?.faculty?._id || '', schoolClass: '', section: '', program: '', semester: '1', sessionDate: new Date().toISOString().slice(0, 10), startsAt: '', endsAt: '', method: isSchool ? 'ID_CARD_QR' : 'DYNAMIC_QR' });
  const [assignmentForm, setAssignmentForm] = useState({ faculty: '', academicYear: '', campus: '', subject: '', schoolClass: '', section: '', program: '', semester: '1' });
  const [manualForm, setManualForm] = useState({ studentId: '', status: 'PRESENT', remarks: '' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      if (isStudent) {
        const historyResponse = await attendanceApi.myHistory();
        setHistory(historyResponse.data.data || []);
      } else {
        const [sessionResponse, assignmentResponse] = await Promise.all([attendanceApi.sessions(), attendanceApi.assignments()]);
        setSessions(sessionResponse.data.data || []);
        setAssignments(assignmentResponse.data.data || []);
        const paths = [
          educationApi.list('/campuses', { limit: 100 }), educationApi.list('/academic-years', { limit: 100 }),
          isAdmin ? educationApi.list('/faculty', { limit: 100 }) : Promise.resolve({ data: { data: [] } }),
          isAdmin ? educationApi.list('/students', { limit: 100 }) : Promise.resolve({ data: { data: [] } }),
          educationApi.list(isSchool ? '/school/classes' : '/college/programs', { limit: 100 }),
          educationApi.list(isSchool ? '/school/subjects' : '/college/subjects', { limit: 100 }),
        ];
        if (isSchool) paths.push(educationApi.list('/school/sections', { limit: 100 }));
        const results = await Promise.all(paths);
        const [campuses, years, faculty, students, classesOrPrograms, subjects, sections] = results;
        setOptions({ campuses: campuses.data.data || [], years: years.data.data || [], faculty: faculty.data.data || [], students: students.data.data || [], classes: isSchool ? (classesOrPrograms.data.data || []) : [], programs: isSchool ? [] : (classesOrPrograms.data.data || []), subjects: subjects.data.data || [], sections: sections?.data.data || [] });
      }
    } catch (err) { setError(getApiErrorMessage(err, 'Unable to load attendance data.')); }
    finally { setLoading(false); }
  }, [isSchool, isStudent]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const sessionId = qr?.session?._id;
    if (!sessionId || qr.session.status !== 'OPEN') return undefined;
    const timer = window.setInterval(async () => {
      try {
        const response = await attendanceApi.dynamicQr(sessionId);
        setQr((current) => current?.session?._id === sessionId ? { ...response.data.data, session: current.session } : current);
      } catch {
        setQr((current) => current?.session?._id === sessionId ? null : current);
      }
    }, 25000);
    return () => window.clearInterval(timer);
  }, [qr?.session?._id]);

  const optionSets = useMemo(() => ({
    campuses: OptionList(options.campuses, (x) => `${x.name} (${x.code})`),
    years: OptionList(options.years, (x) => x.name),
    classes: OptionList(options.classes, (x) => `${x.name} (${x.code})`),
    sections: OptionList(options.sections, (x) => `${x.name} · ${x.schoolClass?.name || ''}`),
    subjects: OptionList(options.subjects, (x) => `${x.name} (${x.code})`),
    programs: OptionList(options.programs, (x) => `${x.name} (${x.code})`),
    faculty: OptionList(options.faculty, (x) => `${x.firstName} ${x.lastName || ''} (${x.facultyCode})`),
    students: OptionList(options.students, (x) => `${x.admissionNo} · ${x.firstName} ${x.lastName || ''}`),
  }), [options]);

  const updateForm = (setter, field, value) => setter((current) => ({ ...current, [field]: value }));
  const submitAssignment = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const payload = { ...assignmentForm };
      if (isSchool) { delete payload.program; delete payload.semester; }
      else { delete payload.schoolClass; delete payload.section; }
      await attendanceApi.createAssignment(payload); showToast('Faculty assignment created'); setAssignmentForm({ faculty: '', academicYear: '', campus: '', subject: '', schoolClass: '', section: '', program: '', semester: '1' }); await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to create assignment.'), 'error'); }
    finally { setBusy(false); }
  };
  const submitSession = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const payload = { ...sessionForm, startsAt: new Date(sessionForm.startsAt).toISOString(), endsAt: new Date(sessionForm.endsAt).toISOString() };
      if (isSchool) { delete payload.program; delete payload.semester; }
      else { delete payload.schoolClass; delete payload.section; }
      if (!isAdmin) delete payload.faculty;
      await attendanceApi.createSession(payload); showToast('Attendance session created'); await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Unable to create session.'), 'error'); }
    finally { setBusy(false); }
  };
  const runSessionAction = async (action, session) => {
    setBusy(true);
    try {
      if (action === 'open') await attendanceApi.openSession(session._id);
      if (action === 'close') await attendanceApi.closeSession(session._id);
      if (action === 'publish') await attendanceApi.publishSession(session._id);
      if (action === 'qr') { const response = await attendanceApi.dynamicQr(session._id); setQr({ ...response.data.data, session }); setTab('scan'); }
      if (action === 'records') { const response = await attendanceApi.records(session._id); setRecords(response.data.data); setSelectedSession(session._id); setTab('records'); }
      await load();
    } catch (err) { showToast(getApiErrorMessage(err, 'Attendance action failed.'), 'error'); }
    finally { setBusy(false); }
  };
  const submitManual = async (event) => {
    event.preventDefault(); if (!selectedSession) return;
    setBusy(true);
    try { await attendanceApi.markManual(selectedSession, manualForm); showToast('Attendance saved'); const response = await attendanceApi.records(selectedSession); setRecords(response.data.data); }
    catch (err) { showToast(getApiErrorMessage(err, 'Unable to mark attendance.'), 'error'); }
    finally { setBusy(false); }
  };
  const issueQr = async () => {
    if (!studentId) return;
    setBusy(true);
    try { const response = await attendanceApi.issueStudentQr(studentId); setIssuedQr(response.data.data); showToast('Student ID-card QR issued. Save it securely.'); }
    catch (err) { showToast(getApiErrorMessage(err, 'Unable to issue student QR.'), 'error'); }
    finally { setBusy(false); }
  };
  const scan = async (value) => {
    setBusy(true);
    try {
      if (isStudent) { await attendanceApi.scanDynamic(value); showToast('Attendance marked successfully'); await load(); }
      else { if (!selectedSession) throw new Error('Select an open school attendance session first.'); await attendanceApi.scanIdCard({ sessionId: selectedSession, qrPayload: value }); showToast('Student attendance recorded'); if (selectedSession) { const response = await attendanceApi.records(selectedSession); setRecords(response.data.data); } }
      setScanPayload('');
    } catch (err) { showToast(getApiErrorMessage(err, 'QR scan failed.'), 'error'); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="p-8 text-sm text-slate-500">Loading attendance workspace…</div>;
  return (
    <div className="space-y-5">
      <PageHeader title={isStudent ? 'My attendance' : 'Attendance management'} description={isSchool ? 'School class attendance using student ID-card QR and manual marking.' : 'College lecture attendance using rotating dynamic QR and manual marking.'} actions={<Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>} />
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}

      {isStudent ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2"><QrCode className="text-primary-600"/><h2 className="font-semibold">{isSchool ? 'School attendance' : 'Scan lecture QR'}</h2></div>
            {isSchool ? <p className="text-sm text-slate-500">Your school faculty scans the QR printed on your student ID card. Your own attendance history appears alongside.</p> : <><p className="text-sm text-slate-500">Scan the current QR displayed by your faculty. The code rotates every 30 seconds.</p><QrCameraScanner onDetected={scan} disabled={busy} /><Field label="Or paste QR token"><textarea className={inputClass} rows={3} value={scanPayload} onChange={(e) => setScanPayload(e.target.value)} placeholder="Paste the dynamic QR token" /></Field><Button loading={busy} disabled={!scanPayload.trim()} onClick={() => scan(scanPayload.trim())}>Submit attendance</Button></>}
          </Card>
          <Card className="p-5"><h2 className="mb-3 font-semibold">Recent attendance</h2>{history.length ? <div className="space-y-3">{history.map((item) => <div key={item._id} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 text-sm dark:border-slate-800"><div><p className="font-medium">{item.session?.subject?.name || 'Class session'}</p><p className="text-xs text-slate-500">{prettyDate(item.markedAt)}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">{item.status}</span></div>)}</div> : <p className="text-sm text-slate-500">No attendance records yet.</p>}</Card>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            {[['sessions', 'Sessions'], ['assignments', 'Faculty assignments'], ['scan', isSchool ? 'ID-card scanner' : 'Dynamic QR'], ['records', 'Records'], ...(isAdmin && isSchool ? [['credentials', 'Student ID QR']] : [])].map(([key, label]) => <button key={key} type="button" onClick={() => setTab(key)} className={`rounded-lg px-3 py-2 text-sm font-medium ${tab === key ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</button>)}
          </div>
          {tab === 'sessions' && <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Card className="p-4"><h2 className="mb-3 font-semibold">Attendance sessions</h2>{sessions.length ? <div className="space-y-3">{sessions.map((session) => <div key={session._id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">{session.subject?.name || 'Subject'} · {session.schoolClass?.name || session.program?.name || ''} {session.section?.name || `Sem ${session.semester || ''}`}</p><p className="mt-1 text-xs text-slate-500">{prettyDate(session.sessionDate)} · {session.faculty?.firstName} {session.faculty?.lastName} · {session.method}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">{session.status}</span></div><div className="mt-3 flex flex-wrap gap-2">{session.status === 'DRAFT' && <Button size="sm" loading={busy} onClick={() => runSessionAction('open', session)}>Open session</Button>}{session.status === 'OPEN' && <><Button size="sm" variant="secondary" onClick={() => runSessionAction('records', session)}>View roster</Button>{session.method === 'DYNAMIC_QR' && <Button size="sm" variant="secondary" onClick={() => runSessionAction('qr', session)}>Generate dynamic QR</Button>}<Button size="sm" variant="danger" onClick={() => runSessionAction('close', session)}>Close session</Button></>}{session.status === 'CLOSED' && isAdmin && <Button size="sm" onClick={() => runSessionAction('publish', session)}>Publish attendance</Button>}{session.status !== 'DRAFT' && <Button size="sm" variant="secondary" onClick={() => runSessionAction('records', session)}>Records</Button>}</div></div>)}</div> : <p className="text-sm text-slate-500">No attendance sessions created yet.</p>}</Card>
            <Card className="p-4"><h2 className="mb-3 font-semibold">Create attendance session</h2><form className="space-y-3" onSubmit={submitSession}>
              <Field label="Academic year"><Select value={sessionForm.academicYear} onChange={(v) => updateForm(setSessionForm, 'academicYear', v)} options={optionSets.years}/></Field>
              <Field label="Campus"><Select value={sessionForm.campus} onChange={(v) => updateForm(setSessionForm, 'campus', v)} options={optionSets.campuses}/></Field>
              {isAdmin && <Field label="Faculty"><Select value={sessionForm.faculty} onChange={(v) => updateForm(setSessionForm, 'faculty', v)} options={optionSets.faculty}/></Field>}
              <Field label="Subject"><Select value={sessionForm.subject} onChange={(v) => updateForm(setSessionForm, 'subject', v)} options={optionSets.subjects}/></Field>
              {isSchool ? <><Field label="Class"><Select value={sessionForm.schoolClass} onChange={(v) => updateForm(setSessionForm, 'schoolClass', v)} options={optionSets.classes}/></Field><Field label="Section"><Select value={sessionForm.section} onChange={(v) => updateForm(setSessionForm, 'section', v)} options={optionSets.sections.filter((item) => !sessionForm.schoolClass || options.sections.find((x) => x._id === item.value)?.schoolClass?._id === sessionForm.schoolClass)}/></Field></> : <><Field label="Program"><Select value={sessionForm.program} onChange={(v) => updateForm(setSessionForm, 'program', v)} options={optionSets.programs}/></Field><Field label="Semester"><input className={inputClass} type="number" min="1" max="20" value={sessionForm.semester} onChange={(e) => updateForm(setSessionForm, 'semester', e.target.value)}/></Field></>}
              <Field label="Session date"><input className={inputClass} type="date" value={sessionForm.sessionDate} onChange={(e) => updateForm(setSessionForm, 'sessionDate', e.target.value)} required/></Field>
              <Field label="Starts at"><input className={inputClass} type="datetime-local" value={sessionForm.startsAt} onChange={(e) => updateForm(setSessionForm, 'startsAt', e.target.value)} required/></Field>
              <Field label="Ends at"><input className={inputClass} type="datetime-local" value={sessionForm.endsAt} onChange={(e) => updateForm(setSessionForm, 'endsAt', e.target.value)} required/></Field>
              <Field label="Attendance method"><Select value={sessionForm.method} onChange={(v) => updateForm(setSessionForm, 'method', v)} options={(isSchool ? ['ID_CARD_QR', 'MANUAL'] : ['DYNAMIC_QR', 'MANUAL']).map((x) => ({ value: x, label: x.replaceAll('_', ' ') }))}/></Field>
              <Button type="submit" loading={busy} icon={Plus} className="w-full">Create session</Button>
            </form></Card>
          </div>}
          {tab === 'assignments' && <div className="grid gap-5 lg:grid-cols-[380px_1fr]"><Card className="p-4"><h2 className="mb-3 font-semibold">Assign faculty</h2>{isAdmin ? <form className="space-y-3" onSubmit={submitAssignment}><Field label="Faculty"><Select value={assignmentForm.faculty} onChange={(v) => updateForm(setAssignmentForm, 'faculty', v)} options={optionSets.faculty}/></Field><Field label="Academic year"><Select value={assignmentForm.academicYear} onChange={(v) => updateForm(setAssignmentForm, 'academicYear', v)} options={optionSets.years}/></Field><Field label="Campus"><Select value={assignmentForm.campus} onChange={(v) => updateForm(setAssignmentForm, 'campus', v)} options={optionSets.campuses}/></Field><Field label="Subject"><Select value={assignmentForm.subject} onChange={(v) => updateForm(setAssignmentForm, 'subject', v)} options={optionSets.subjects}/></Field>{isSchool ? <><Field label="Class"><Select value={assignmentForm.schoolClass} onChange={(v) => updateForm(setAssignmentForm, 'schoolClass', v)} options={optionSets.classes}/></Field><Field label="Section (optional)"><Select value={assignmentForm.section} onChange={(v) => updateForm(setAssignmentForm, 'section', v)} options={optionSets.sections}/></Field></> : <><Field label="Program"><Select value={assignmentForm.program} onChange={(v) => updateForm(setAssignmentForm, 'program', v)} options={optionSets.programs}/></Field><Field label="Semester"><input className={inputClass} type="number" min="1" max="20" value={assignmentForm.semester} onChange={(e) => updateForm(setAssignmentForm, 'semester', e.target.value)}/></Field></>}<Button type="submit" block loading={busy}>Create assignment</Button></form> : <p className="text-sm text-slate-500">Only institution administrators can create faculty assignments.</p>}</Card><Card className="p-4"><h2 className="mb-3 font-semibold">Current faculty assignments</h2>{assignments.length ? <div className="space-y-2">{assignments.map((a) => <div key={a._id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800"><p className="font-medium">{a.faculty?.firstName} {a.faculty?.lastName} · {a.subject?.name}</p><p className="text-xs text-slate-500">{a.schoolClass?.name || a.program?.name} {a.section?.name || `Semester ${a.semester || ''}`} · {a.academicYear?.name}</p><span className="text-xs">{a.status}</span></div>)}</div> : <p className="text-sm text-slate-500">No faculty assignments.</p>}</Card></div>}
          {tab === 'scan' && <div className="grid gap-5 lg:grid-cols-2"><Card className="space-y-4 p-5"><div className="flex items-center gap-2"><Camera className="text-primary-600"/><h2 className="font-semibold">{isSchool ? 'Scan student ID card' : 'Dynamic QR session'}</h2></div>{isSchool ? <><Field label="Open session"><Select value={selectedSession} onChange={setSelectedSession} options={sessions.filter((s) => s.status === 'OPEN' && s.method === 'ID_CARD_QR').map((s) => ({ value: s._id, label: `${s.subject?.name} · ${s.schoolClass?.name} ${s.section?.name}` }))}/></Field><QrCameraScanner onDetected={scan} disabled={busy || !selectedSession}/><Field label="Or paste student ID QR payload"><textarea className={inputClass} rows={3} value={scanPayload} onChange={(e) => setScanPayload(e.target.value)}/></Field><Button className="w-full" loading={busy} disabled={!selectedSession || !scanPayload.trim()} onClick={() => scan(scanPayload.trim())}>Record attendance</Button></> : <p className="text-sm text-slate-500">Open a college lecture session and generate its rotating QR from the Sessions tab. Students scan the code using their student account.</p>}</Card><Card className="p-5"><h2 className="mb-2 font-semibold">{isSchool ? 'Student ID QR' : 'Dynamic QR display'}</h2>{qr ? <div className="space-y-3"><QrCodeSvg value={qr.token} size={260}/><p className="text-xs text-slate-500">Expires {prettyDate(qr.expiresAt)}. Generate a fresh code after it expires.</p><Button variant="secondary" icon={RefreshCw} onClick={() => runSessionAction('qr', qr.session)}>Rotate QR</Button></div> : <p className="text-sm text-slate-500">{isSchool ? 'Issue a student ID-card credential from the Student ID QR tab.' : 'Select an open dynamic-QR session and generate the current code.'}</p>}</Card></div>}
          {tab === 'records' && <Card className="p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Attendance records</h2><Select value={selectedSession} onChange={async (id) => { setSelectedSession(id); if (id) { const response = await attendanceApi.records(id); setRecords(response.data.data); } }} options={sessions.map((s) => ({ value: s._id, label: `${s.subject?.name || 'Subject'} · ${new Date(s.sessionDate).toLocaleDateString()}` }))}/></div>{records ? <><div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(records.summary).map(([key, value]) => <div key={key} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><p className="text-xs capitalize text-slate-500">{key}</p><p className="text-xl font-semibold">{value}</p></div>)}</div>{records.records.map((r) => <div key={r._id} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm dark:border-slate-800"><span>{r.student?.admissionNo} · {r.student?.firstName} {r.student?.lastName}</span><span>{r.status} · {r.method}</span></div>)}{records.unmarked?.length > 0 && <p className="mt-3 text-xs text-slate-500">Unmarked before session closure: {records.unmarked.length}</p>}{selectedSession && records.session?.status === 'OPEN' && <form className="mt-5 grid gap-2 sm:grid-cols-4" onSubmit={submitManual}><Select value={manualForm.studentId} onChange={(v) => updateForm(setManualForm, 'studentId', v)} options={(records?.records || []).map((r) => ({ value: r.student?._id, label: `${r.student?.admissionNo || ''} · ${r.student?.firstName || ''} ${r.student?.lastName || ''}` })).concat((records?.unmarked || []).map((s) => ({ value: s._id, label: `${s.admissionNo} · ${s.firstName} ${s.lastName || ''}` })))}/><Select value={manualForm.status} onChange={(v) => updateForm(setManualForm, 'status', v)} options={['PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL', 'ON_DUTY'].map((x) => ({ value: x, label: x }))}/><input className={inputClass} value={manualForm.remarks} onChange={(e) => updateForm(setManualForm, 'remarks', e.target.value)} placeholder="Remarks (optional)"/><Button type="submit" loading={busy}>Save manual mark</Button></form>}</> : <p className="text-sm text-slate-500">Select a session to view its attendance register.</p>}</Card>}
          {tab === 'credentials' && isAdmin && <div className="grid gap-5 lg:grid-cols-[1fr_360px]"><Card className="space-y-3 p-4"><h2 className="font-semibold">Student login and ID-card QR</h2><Field label="Student"><Select value={studentId} onChange={setStudentId} options={optionSets.students}/></Field><Field label="Existing global User ID (for college student login)"><input className={inputClass} value={linkUserId} onChange={(e) => setLinkUserId(e.target.value)} placeholder="MongoDB User ObjectId" /></Field><Button variant="secondary" loading={busy} disabled={!studentId || !linkUserId.trim()} onClick={async () => { setBusy(true); try { await attendanceApi.linkStudentAccount(studentId, linkUserId.trim()); showToast('Student login linked'); } catch (err) { showToast(getApiErrorMessage(err, 'Unable to link student login.'), 'error'); } finally { setBusy(false); } }}>Link existing student login</Button><div className="border-t border-slate-200 pt-3 dark:border-slate-800"><Button icon={QrCode} loading={busy} disabled={!studentId} onClick={issueQr}>Issue / rotate QR credential</Button><p className="mt-2 text-xs text-slate-500">Rotating a credential revokes the previous ID-card QR immediately. College dynamic attendance requires a linked STUDENT membership.</p></div></Card><Card className="p-4">{issuedQr ? <div className="space-y-3"><p className="font-semibold">{issuedQr.student.fullName} · {issuedQr.student.admissionNo}</p><QrCodeSvg value={issuedQr.qrPayload} size={260}/><p className="break-all text-xs text-slate-500">Credential v{issuedQr.version}</p><Button variant="secondary" icon={Copy} onClick={() => navigator.clipboard.writeText(issuedQr.qrPayload)}>Copy QR payload</Button><p className="text-xs text-amber-600">Save or print this code now. The raw credential is only returned once.</p></div> : <p className="text-sm text-slate-500">Select a student to issue their secure ID-card QR credential.</p>}</Card></div>}
        </>
      )}
    </div>
  );
}
