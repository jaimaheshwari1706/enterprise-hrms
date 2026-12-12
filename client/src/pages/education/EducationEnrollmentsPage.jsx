import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Plus, RefreshCw, X } from 'lucide-react';
import { educationApi } from '../../api/educationApi';
import { Button, Card, PageHeader, StatusBadge } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

function SelectField({ label, name, value, onChange, options, required = true }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">{label}{required ? ' *' : ''}</span><select required={required} value={value || ''} onChange={(event) => onChange(name, event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"><option value="">Select {label.toLowerCase()}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}

export default function EducationEnrollmentsPage() {
  const tenant = useSelector((state) => state.auth.user?.tenant);
  const isSchool = tenant?.type === 'SCHOOL';
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({ students: [], years: [], campuses: [], classes: [], sections: [], departments: [], programs: [] });
  const [form, setForm] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusChangingId, setStatusChangingId] = useState('');
  const [error, setError] = useState('');
  const { showToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [enrollmentResponse, studentResponse, yearResponse, campusResponse, classResponse, sectionResponse, departmentResponse, programResponse] = await Promise.all([
        educationApi.list('/enrollments', { page: 1, limit: 100 }),
        educationApi.list('/students', { page: 1, limit: 100, status: 'ACTIVE' }),
        educationApi.list('/academic-years', { page: 1, limit: 100 }),
        educationApi.list('/campuses', { page: 1, limit: 100, status: 'ACTIVE' }),
        isSchool ? educationApi.list('/school/classes', { page: 1, limit: 100, status: 'ACTIVE' }) : Promise.resolve({ data: { data: [] } }),
        isSchool ? educationApi.list('/school/sections', { page: 1, limit: 100, status: 'ACTIVE' }) : Promise.resolve({ data: { data: [] } }),
        isSchool ? Promise.resolve({ data: { data: [] } }) : educationApi.list('/college/departments', { page: 1, limit: 100, status: 'ACTIVE' }),
        isSchool ? Promise.resolve({ data: { data: [] } }) : educationApi.list('/college/programs', { page: 1, limit: 100, status: 'ACTIVE' }),
      ]);
      setRows(enrollmentResponse.data.data || []);
      const toOptions = (items, label) => (items || []).map((item) => ({ value: item._id, label: label(item) }));
      setOptions({
        students: toOptions(studentResponse.data.data, (item) => `${item.admissionNo} · ${item.firstName} ${item.lastName || ''}`),
        years: toOptions((yearResponse.data.data || []).filter((item) => ['PLANNED', 'CURRENT'].includes(item.status)), (item) => item.name),
        campuses: toOptions(campusResponse.data.data, (item) => `${item.name} (${item.code})`),
        classes: toOptions(classResponse.data.data, (item) => `${item.name} (${item.code})`),
        sections: (sectionResponse.data.data || []).map((item) => ({ value: item._id, label: `${item.schoolClass?.name || 'Class'} · ${item.name} · ${item.academicYear?.name || ''}`, classId: String(item.schoolClass?._id || item.schoolClass || ''), yearId: String(item.academicYear?._id || item.academicYear || ''), campusId: String(item.campus?._id || item.campus || '') })),
        departments: toOptions(departmentResponse.data.data, (item) => item.name),
        programs: (programResponse.data.data || []).map((item) => ({ value: item._id, label: `${item.name} (${item.code})`, departmentId: String(item.department?._id || item.department || ''), campusId: String(item.campus?._id || item.campus || '') })),
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load enrollments.'));
    } finally {
      setLoading(false);
    }
  }, [isSchool]);

  useEffect(() => { load(); }, [load]);
  const change = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const changeEnrollmentStatus = async (row, status) => {
    setStatusChangingId(row._id);
    try {
      await educationApi.updateStatus('/enrollments', row._id, status);
      showToast(status === 'COMPLETED' ? 'Enrollment completed' : 'Enrollment withdrawn');
      await load();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update enrollment.'), 'error');
    } finally {
      setStatusChangingId('');
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form };
      if (!isSchool) {
        payload.semester = Number(payload.semester);
        delete payload.class; delete payload.section;
      } else {
        delete payload.department; delete payload.program; delete payload.semester;
      }
      await educationApi.create('/enrollments', payload);
      showToast('Student enrolled successfully');
      setForm({}); setShowForm(false); await load();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to create enrollment.'), 'error');
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Enrollments" description={isSchool ? 'Assign students to an academic year, class and section.' : 'Assign students to an academic year, degree program and semester.'} actions={<Button icon={Plus} onClick={() => setShowForm((value) => !value)}>{showForm ? 'Close form' : 'New enrollment'}</Button>} />
      {showForm && <Card className="p-5">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold text-slate-900 dark:text-white">Create enrollment</h2><button type="button" aria-label="Close" onClick={() => setShowForm(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18}/></button></div>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Student" name="student" value={form.student} onChange={change} options={options.students}/>
          <SelectField label="Academic year" name="academicYear" value={form.academicYear} onChange={change} options={options.years}/>
          <SelectField label="Campus" name="campus" value={form.campus} onChange={change} options={options.campuses}/>
          {isSchool ? <>
            <SelectField label="Class" name="class" value={form.class} onChange={(name, value) => { change(name, value); change('section', ''); }} options={options.classes}/>
            <SelectField label="Section" name="section" value={form.section} onChange={change} options={options.sections.filter((option) => (!form.class || option.classId === form.class) && (!form.academicYear || option.yearId === form.academicYear) && (!form.campus || option.campusId === form.campus))}/>
          </> : <>
            <SelectField label="Department" name="department" value={form.department} onChange={change} options={options.departments}/>
            <SelectField label="Program" name="program" value={form.program} onChange={change} options={options.programs.filter((option) => (!form.department || option.departmentId === form.department) && (!form.campus || option.campusId === form.campus))}/>
            <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Semester *</span><input required type="number" min="1" max="20" value={form.semester || ''} onChange={(event) => change('semester', event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white" /></label>
          </>}
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Roll number</span><input value={form.rollNumber || ''} onChange={(event) => change('rollNumber', event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Enrollment date</span><input type="date" value={form.enrolledOn || ''} onChange={(event) => change('enrolledOn', event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white" /></label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3"><Button type="submit" loading={saving}>Enroll student</Button><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button></div>
        </form>
      </Card>}
      <Card className="p-0">
        <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800"><div><h2 className="font-semibold text-slate-900 dark:text-white">Enrollment register</h2><p className="text-xs text-slate-500">{rows.length} record(s)</p></div><button type="button" onClick={load} aria-label="Refresh enrollments" className="rounded-lg border border-slate-200 p-2 text-slate-500 dark:border-slate-700"><RefreshCw size={16}/></button></div>
        {error ? <p className="p-5 text-sm text-rose-600" role="alert">{error}</p> : loading ? <p className="p-8 text-center text-sm text-slate-500">Loading…</p> : rows.length === 0 ? <p className="p-10 text-center text-sm text-slate-500">No enrollments yet.</p> : <div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900"><tr>{['Student','Admission No.','Academic year',isSchool ? 'Class / Section' : 'Program / Semester','Roll No.','Status','Actions'].map((heading) => <th key={heading} className="whitespace-nowrap px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row) => <tr key={row._id}><td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{row.student ? `${row.student.firstName} ${row.student.lastName || ''}` : '—'}</td><td className="px-4 py-3">{row.student?.admissionNo || '—'}</td><td className="px-4 py-3">{row.academicYear?.name || '—'}</td><td className="px-4 py-3">{isSchool ? `${row.class?.name || '—'} / ${row.section?.name || '—'}` : `${row.program?.name || '—'} / Sem ${row.semester || '—'}`}</td><td className="px-4 py-3">{row.rollNumber || '—'}</td><td className="px-4 py-3"><StatusBadge status={row.status}/></td><td className="whitespace-nowrap px-4 py-3"><div className="flex gap-3">{row.status === 'ENROLLED' ? <><button type="button" disabled={statusChangingId === row._id} onClick={() => changeEnrollmentStatus(row, 'COMPLETED')} className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-40 dark:text-emerald-400">Complete</button><button type="button" disabled={statusChangingId === row._id} onClick={() => changeEnrollmentStatus(row, 'WITHDRAWN')} className="text-xs font-semibold text-rose-600 hover:underline disabled:opacity-40 dark:text-rose-400">Withdraw</button></> : <span className="text-xs text-slate-400">—</span>}</div></td></tr>)}</tbody></table></div>}
      </Card>
    </div>
  );
}
