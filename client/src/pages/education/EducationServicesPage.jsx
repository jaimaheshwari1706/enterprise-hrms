import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { BookOpenCheck, CreditCard, GraduationCap, Link2, RefreshCw, Users } from 'lucide-react';
import { educationServicesApi } from '../../api/educationServicesApi';
import { educationApi } from '../../api/educationApi';
import { Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

const ADMIN_ROLES = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'];
const ACADEMIC_ADMINS = [...ADMIN_ROLES, 'HOD'];
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';
function Field({ label, children }) { return <label className="block"><span className={labelClass}>{label}</span>{children}</label>; }
function money(value) { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0)); }
function nameOf(student) { return [student?.firstName, student?.lastName].filter(Boolean).join(' ') || 'Student'; }

export default function EducationServicesPage() {
  const user = useSelector((state) => state.auth.user);
  const role = user?.role;
  const isParent = role === 'PARENT';
  const isStudent = role === 'STUDENT';
  const isAdmin = ADMIN_ROLES.includes(role);
  const canManageExams = ACADEMIC_ADMINS.includes(role) || role === 'FACULTY';
  const { showToast } = useToast();
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [children, setChildren] = useState([]);
  const [selectedChild, setSelectedChild] = useState('');
  const [performance, setPerformance] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [exams, setExams] = useState([]);
  const [examStudents, setExamStudents] = useState([]);
  const [students, setStudents] = useState([]);
  const [years, setYears] = useState([]);
  const [campuses, setCampuses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [cohorts, setCohorts] = useState([]);
  const [sections, setSections] = useState([]);
  const [invoiceForm, setInvoiceForm] = useState({ invoiceNumber: '', student: '', academicYear: '', campus: '', title: 'Tuition fee', amount: '', dueDate: '', notes: '' });
  const [paymentForm, setPaymentForm] = useState({ invoice: '', amount: '', method: 'UPI', reference: '' });
  const [examForm, setExamForm] = useState({ title: '', examType: 'UNIT_TEST', academicYear: '', campus: '', subject: '', examDate: '', totalMarks: '100', passingMarks: '35', schoolClass: '', section: '', program: '', semester: '1' });
  const [guardianStudentId, setGuardianStudentId] = useState('');
  const [resultForm, setResultForm] = useState({ exam: '', student: '', marksObtained: '', grade: '', remarks: '' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [invoiceResponse, paymentResponse, examResponse] = await Promise.all([
        educationServicesApi.invoices(), educationServicesApi.payments(), educationServicesApi.exams(),
      ]);
      setInvoices(invoiceResponse.data.data || []); setPayments(paymentResponse.data.data || []); setExams(examResponse.data.data || []);
      if (isParent) {
        const childResponse = await educationServicesApi.parentChildren();
        const rows = childResponse.data.data || []; setChildren(rows);
        setSelectedChild((current) => current || rows[0]?._id || '');
      }
      if (isAdmin || canManageExams) {
        const [studentResponse, yearResponse, campusResponse, subjectResponse] = await Promise.all([
          isAdmin ? educationApi.list('/students', { limit: 200 }) : Promise.resolve({ data: { data: [] } }),
          educationApi.list('/academic-years', { limit: 100 }), educationApi.list('/campuses', { limit: 100 }),
          educationApi.list(user?.tenant?.type === 'COLLEGE' ? '/college/subjects' : '/school/subjects', { limit: 200 }),
        ]);
        const studentRows = studentResponse.data.data || []; const yearRows = yearResponse.data.data || []; const campusRows = campusResponse.data.data || []; const subjectRows = subjectResponse.data.data || [];
        setStudents(studentRows); setYears(yearRows); setCampuses(campusRows); setSubjects(subjectRows);
        const currentYear = yearRows.find((x) => x.status === 'CURRENT') || yearRows[0];
        setInvoiceForm((f) => ({ ...f, academicYear: f.academicYear || currentYear?._id || '', campus: f.campus || campusRows[0]?._id || '', student: f.student || studentRows[0]?._id || '' }));
        setExamForm((f) => ({ ...f, academicYear: f.academicYear || currentYear?._id || '', campus: f.campus || campusRows[0]?._id || '', subject: f.subject || subjectRows[0]?._id || '' }));
        if (user?.tenant?.type === 'SCHOOL') {
          const [classResponse, sectionResponse] = await Promise.all([educationApi.list('/school/classes', { limit: 100 }), educationApi.list('/school/sections', { limit: 200 })]);
          setCohorts(classResponse.data.data || []); setSections(sectionResponse.data.data || []);
          setExamForm((f) => ({ ...f, schoolClass: f.schoolClass || classResponse.data.data?.[0]?._id || '', section: f.section || sectionResponse.data.data?.[0]?._id || '' }));
        } else {
          const programResponse = await educationApi.list('/college/programs', { limit: 100 }); setCohorts(programResponse.data.data || []);
          setExamForm((f) => ({ ...f, program: f.program || programResponse.data.data?.[0]?._id || '' }));
        }
      }
    } catch (err) { setError(getApiErrorMessage(err, 'Unable to load education services.')); }
    finally { setLoading(false); }
  }, [isParent, isAdmin, canManageExams, user?.tenant?.type]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!isParent || !selectedChild) { setPerformance(null); return; }
    educationServicesApi.parentPerformance(selectedChild).then((response) => setPerformance(response.data.data)).catch((err) => setError(getApiErrorMessage(err, 'Unable to load student performance.')));
  }, [isParent, selectedChild]);

  useEffect(() => {
    if (!resultForm.exam || !canManageExams) { setExamStudents([]); return; }
    educationServicesApi.examStudents(resultForm.exam).then((response) => {
      const rows = response.data.data || []; setExamStudents(rows);
      setResultForm((current) => ({ ...current, student: rows.some((row) => row._id === current.student) ? current.student : rows[0]?._id || '' }));
    }).catch((err) => { setExamStudents([]); setError(getApiErrorMessage(err, 'Unable to load students for this exam.')); });
  }, [resultForm.exam, canManageExams]);

  const run = async (action, successMessage) => {
    setBusy(true);
    try { await action(); showToast(successMessage, 'success'); await load(); }
    catch (err) { showToast(getApiErrorMessage(err, 'Action failed.'), 'error'); }
    finally { setBusy(false); }
  };

  const createInvoice = (event) => {
    event.preventDefault();
    run(() => educationServicesApi.createInvoice({ invoiceNumber: invoiceForm.invoiceNumber, student: invoiceForm.student, academicYear: invoiceForm.academicYear, campus: invoiceForm.campus, lines: [{ title: invoiceForm.title, amount: Number(invoiceForm.amount) }], dueDate: invoiceForm.dueDate, notes: invoiceForm.notes }), 'Fee invoice created.');
  };
  const recordPayment = (event) => {
    event.preventDefault();
    run(() => educationServicesApi.recordPayment(paymentForm.invoice, { amount: Number(paymentForm.amount), method: paymentForm.method, reference: paymentForm.reference }), 'Payment recorded.');
  };
  const createExam = (event) => {
    event.preventDefault();
    const isSchool = user?.tenant?.type !== 'COLLEGE';
    const payload = { ...examForm, totalMarks: Number(examForm.totalMarks), passingMarks: Number(examForm.passingMarks) };
    if (isSchool) { delete payload.program; delete payload.semester; } else { delete payload.schoolClass; delete payload.section; }
    run(() => educationServicesApi.createExam(payload), 'Exam created.');
  };
  const linkGuardian = (event) => { event.preventDefault(); run(() => educationServicesApi.linkGuardian(guardianStudentId), 'Guardian account linked.'); };
  const saveResult = (event) => { event.preventDefault(); run(() => educationServicesApi.saveExamResult(resultForm.exam, { student: resultForm.student, marksObtained: Number(resultForm.marksObtained), grade: resultForm.grade, remarks: resultForm.remarks }), 'Exam result saved.'); };

  const tabs = [
    { id: 'overview', label: isParent ? 'Children overview' : 'Overview' },
    { id: 'fees', label: 'Fees' },
    { id: 'exams', label: 'Examinations' },
    ...(isAdmin ? [{ id: 'guardian', label: 'Parent access' }] : []),
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Education services" subtitle="Parent access, fee ledger and examination performance." actions={<button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={15} /> Refresh</button>} />
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800">{tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === item.id ? 'border-primary-600 text-primary-600' : 'border-transparent text-slate-500'}`}>{item.label}</button>)}</div>
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {loading ? <Card><div className="p-6 text-sm text-slate-500">Loading education services…</div></Card> : null}

      {!loading && tab === 'overview' && <div className="space-y-4">
        {isParent && <Card><div className="p-4"><div className="mb-3 flex items-center gap-2 font-semibold"><Users size={18} /> Linked children</div>{children.length ? <div className="flex flex-wrap gap-2">{children.map((child) => <button key={child._id} onClick={() => setSelectedChild(child._id)} className={`rounded-lg border px-3 py-2 text-sm ${selectedChild === child._id ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-slate-200 dark:border-slate-700'}`}>{nameOf(child)} · {child.admissionNo}</button>)}</div> : <p className="text-sm text-slate-500">No student profiles are linked to this parent account yet. Contact the institution administrator.</p>}</div></Card>}
        {(isParent || isStudent) && <div className="grid gap-4 md:grid-cols-3">
          <Card><div className="p-4"><p className="text-xs text-slate-500">Attendance</p><p className="mt-2 text-2xl font-semibold">{performance?.attendance?.percentage == null ? '—' : `${performance.attendance.percentage}%`}</p><p className="text-xs text-slate-500">Published sessions</p></div></Card>
          <Card><div className="p-4"><p className="text-xs text-slate-500">Outstanding fees</p><p className="mt-2 text-2xl font-semibold">{money((performance?.invoices || invoices).filter((x) => x.status !== 'PAID').reduce((sum, x) => sum + (x.totalAmount - x.paidAmount), 0))}</p><p className="text-xs text-slate-500">Across visible invoices</p></div></Card>
          <Card><div className="p-4"><p className="text-xs text-slate-500">Published results</p><p className="mt-2 text-2xl font-semibold">{performance?.examResults?.length ?? exams.length}</p><p className="text-xs text-slate-500">Exam records</p></div></Card>
        </div>}
        {!isParent && !isStudent && <div className="grid gap-4 md:grid-cols-3"><Card><div className="p-4"><CreditCard className="mb-2 text-primary-600"/><p className="text-2xl font-semibold">{invoices.length}</p><p className="text-sm text-slate-500">Fee invoices</p></div></Card><Card><div className="p-4"><BookOpenCheck className="mb-2 text-primary-600"/><p className="text-2xl font-semibold">{exams.length}</p><p className="text-sm text-slate-500">Exams</p></div></Card><Card><div className="p-4"><GraduationCap className="mb-2 text-primary-600"/><p className="text-2xl font-semibold">{payments.length}</p><p className="text-sm text-slate-500">Recorded payments</p></div></Card></div>}
        {performance?.examResults?.length > 0 && <Card><div className="p-4"><h3 className="mb-3 font-semibold">Published exam results</h3><div className="space-y-2">{performance.examResults.map((row) => <div key={row._id} className="flex justify-between border-b py-2 text-sm"><span>{row.exam?.title} · {row.exam?.subject?.name}</span><strong>{row.marksObtained}/{row.exam?.totalMarks}</strong></div>)}</div></div></Card>}
      </div>}

      {!loading && tab === 'fees' && <div className="space-y-4">
        {isAdmin && <Card><form onSubmit={createInvoice} className="grid gap-3 p-4 md:grid-cols-3"><h3 className="font-semibold md:col-span-3">Create fee invoice</h3><Field label="Invoice number"><input required className={inputClass} value={invoiceForm.invoiceNumber} onChange={(e) => setInvoiceForm({ ...invoiceForm, invoiceNumber: e.target.value })}/></Field><Field label="Student"><select required className={inputClass} value={invoiceForm.student} onChange={(e) => setInvoiceForm({ ...invoiceForm, student: e.target.value })}>{students.map((x) => <option key={x._id} value={x._id}>{nameOf(x)} · {x.admissionNo}</option>)}</select></Field><Field label="Academic year"><select required className={inputClass} value={invoiceForm.academicYear} onChange={(e) => setInvoiceForm({ ...invoiceForm, academicYear: e.target.value })}>{years.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Campus"><select required className={inputClass} value={invoiceForm.campus} onChange={(e) => setInvoiceForm({ ...invoiceForm, campus: e.target.value })}>{campuses.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Fee description"><input required className={inputClass} value={invoiceForm.title} onChange={(e) => setInvoiceForm({ ...invoiceForm, title: e.target.value })}/></Field><Field label="Amount (INR)"><input required type="number" min="0.01" step="0.01" className={inputClass} value={invoiceForm.amount} onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })}/></Field><Field label="Due date"><input required type="date" className={inputClass} value={invoiceForm.dueDate} onChange={(e) => setInvoiceForm({ ...invoiceForm, dueDate: e.target.value })}/></Field><div className="md:col-span-3"><button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Create invoice</button></div></form></Card>}
        {isAdmin && <Card><form onSubmit={recordPayment} className="grid gap-3 p-4 md:grid-cols-4"><h3 className="font-semibold md:col-span-4">Record offline payment</h3><Field label="Invoice"><select required className={inputClass} value={paymentForm.invoice} onChange={(e) => setPaymentForm({ ...paymentForm, invoice: e.target.value })}><option value="">Select invoice</option>{invoices.filter((x) => !['PAID', 'VOID'].includes(x.status)).map((x) => <option key={x._id} value={x._id}>{x.invoiceNumber} · {nameOf(x.student)} · Balance {money(x.totalAmount - x.paidAmount)}</option>)}</select></Field><Field label="Amount"><input required type="number" min="0.01" step="0.01" className={inputClass} value={paymentForm.amount} onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}/></Field><Field label="Method"><select className={inputClass} value={paymentForm.method} onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}>{['CASH','BANK_TRANSFER','UPI','CHEQUE','CARD','OTHER'].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Reference"><input className={inputClass} value={paymentForm.reference} onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}/></Field><div className="md:col-span-4"><button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Record payment</button></div></form></Card>}
        <Card><div className="p-4"><h3 className="mb-3 font-semibold">Fee invoices</h3>{invoices.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-2">Invoice</th><th>Student</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Due date</th></tr></thead><tbody>{invoices.map((x) => <tr key={x._id} className="border-b last:border-0"><td className="py-3 font-medium">{x.invoiceNumber}</td><td>{nameOf(x.student)}</td><td>{money(x.totalAmount)}</td><td>{money(x.paidAmount)}</td><td>{money(x.totalAmount - x.paidAmount)}</td><td>{x.status}</td><td>{new Date(x.dueDate).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">No fee invoices found.</p>}</div></Card>
      </div>}

      {!loading && tab === 'exams' && <div className="space-y-4">
        {canManageExams && <Card><form onSubmit={createExam} className="grid gap-3 p-4 md:grid-cols-3"><h3 className="font-semibold md:col-span-3">Create examination</h3><Field label="Exam title"><input required className={inputClass} value={examForm.title} onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}/></Field><Field label="Type"><select className={inputClass} value={examForm.examType} onChange={(e) => setExamForm({ ...examForm, examType: e.target.value })}>{['UNIT_TEST','MIDTERM','FINAL','PRACTICAL','ASSIGNMENT','OTHER'].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Subject"><select required className={inputClass} value={examForm.subject} onChange={(e) => setExamForm({ ...examForm, subject: e.target.value })}>{subjects.map((x) => <option key={x._id} value={x._id}>{x.name} · {x.code}</option>)}</select></Field><Field label="Academic year"><select className={inputClass} value={examForm.academicYear} onChange={(e) => setExamForm({ ...examForm, academicYear: e.target.value })}>{years.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Campus"><select className={inputClass} value={examForm.campus} onChange={(e) => setExamForm({ ...examForm, campus: e.target.value })}>{campuses.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Exam date"><input required type="date" className={inputClass} value={examForm.examDate} onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })}/></Field>{user?.tenant?.type === 'COLLEGE' ? <><Field label="Program"><select className={inputClass} value={examForm.program} onChange={(e) => setExamForm({ ...examForm, program: e.target.value })}>{cohorts.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Semester"><input type="number" min="1" max="20" className={inputClass} value={examForm.semester} onChange={(e) => setExamForm({ ...examForm, semester: e.target.value })}/></Field></> : <><Field label="Class"><select className={inputClass} value={examForm.schoolClass} onChange={(e) => setExamForm({ ...examForm, schoolClass: e.target.value })}>{cohorts.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field><Field label="Section"><select className={inputClass} value={examForm.section} onChange={(e) => setExamForm({ ...examForm, section: e.target.value })}>{sections.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></Field></>}<Field label="Total marks"><input type="number" min="1" className={inputClass} value={examForm.totalMarks} onChange={(e) => setExamForm({ ...examForm, totalMarks: e.target.value })}/></Field><Field label="Passing marks"><input type="number" min="0" className={inputClass} value={examForm.passingMarks} onChange={(e) => setExamForm({ ...examForm, passingMarks: e.target.value })}/></Field><div className="md:col-span-3"><button disabled={busy} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Create exam</button></div></form></Card>}
        {canManageExams && <Card><form onSubmit={saveResult} className="grid gap-3 p-4 md:grid-cols-3"><h3 className="font-semibold md:col-span-3">Enter exam result</h3><Field label="Completed exam"><select required className={inputClass} value={resultForm.exam} onChange={(e) => setResultForm({ ...resultForm, exam: e.target.value })}><option value="">Select exam</option>{exams.filter((x) => x.status === 'COMPLETED').map((x) => <option key={x._id} value={x._id}>{x.title} · {x.subject?.name}</option>)}</select></Field><Field label="Student"><select required className={inputClass} value={resultForm.student} onChange={(e) => setResultForm({ ...resultForm, student: e.target.value })}><option value="">Select student</option>{examStudents.map((x) => <option key={x._id} value={x._id}>{nameOf(x)} · {x.admissionNo}</option>)}</select></Field><Field label="Marks obtained"><input required type="number" min="0" step="0.01" className={inputClass} value={resultForm.marksObtained} onChange={(e) => setResultForm({ ...resultForm, marksObtained: e.target.value })}/></Field><Field label="Grade"><input className={inputClass} value={resultForm.grade} onChange={(e) => setResultForm({ ...resultForm, grade: e.target.value })}/></Field><Field label="Remarks"><input className={inputClass} value={resultForm.remarks} onChange={(e) => setResultForm({ ...resultForm, remarks: e.target.value })}/></Field><div className="md:col-span-3"><button disabled={busy || !resultForm.exam} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save result</button></div></form></Card>}
        <Card><div className="p-4"><h3 className="mb-3 font-semibold">Examinations</h3>{exams.length ? <div className="space-y-3">{exams.map((x) => <div key={x._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700"><div><p className="font-medium">{x.title}</p><p className="text-xs text-slate-500">{x.subject?.name || 'Subject'} · {new Date(x.examDate).toLocaleDateString()} · {x.totalMarks} marks · {x.status}</p></div>{canManageExams && <div className="flex gap-2">{x.status === 'SCHEDULED' && <button onClick={() => run(() => educationServicesApi.updateExamStatus(x._id, 'COMPLETED'), 'Exam marked completed.')} className="rounded-lg border px-3 py-1.5 text-xs">Complete</button>}{x.status === 'COMPLETED' && <button onClick={() => run(() => educationServicesApi.updateExamStatus(x._id, 'PUBLISHED'), 'Results published.')} className="rounded-lg border px-3 py-1.5 text-xs">Publish</button>}</div>}</div>)}</div> : <p className="text-sm text-slate-500">No examinations found.</p>}</div></Card>
      </div>}

      {!loading && tab === 'guardian' && isAdmin && <Card><form onSubmit={linkGuardian} className="space-y-3 p-4"><div className="flex items-center gap-2 font-semibold"><Link2 size={18}/> Link existing parent login</div><p className="text-sm text-slate-500">The student's guardian email must match an existing active login. This action does not create a password or invite a new user.</p><Field label="Student"><select required className={inputClass} value={guardianStudentId} onChange={(e) => setGuardianStudentId(e.target.value)}><option value="">Select student</option>{students.map((x) => <option key={x._id} value={x._id}>{nameOf(x)} · {x.admissionNo} · {x.guardian?.email || 'No guardian email'}</option>)}</select></Field><button disabled={busy || !guardianStudentId} className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Link guardian</button></form></Card>}
    </div>
  );
}
