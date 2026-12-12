import { useCallback, useEffect, useState } from 'react';
import { BellRing, Mail, RefreshCw, Save } from 'lucide-react';
import { notificationApi } from '../../api/notificationApi';
import { Card, PageHeader } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

const TYPES = [
  ['FEES', 'Fee reminders'],
  ['ATTENDANCE', 'Attendance alerts'],
  ['EXAM', 'Examination and result updates'],
  ['FACILITY', 'Transport, library and hostel updates'],
  ['EDUCATION', 'Other academic announcements'],
  ['LEAVE', 'Leave updates'],
  ['PAYROLL', 'Payroll updates'],
  ['EMPLOYEE', 'Employee updates'],
  ['GENERAL', 'General announcements'],
];
const defaults = { emailEnabled: false, emailTypes: ['FEES', 'ATTENDANCE', 'EXAM', 'FACILITY'], feeRemindersEnabled: true, attendanceAlertsEnabled: true, lowAttendanceThreshold: 75 };
function preferenceValues(value = {}) {
  return {
    emailEnabled: Boolean(value.emailEnabled),
    emailTypes: Array.isArray(value.emailTypes) ? value.emailTypes : defaults.emailTypes,
    feeRemindersEnabled: value.feeRemindersEnabled !== false,
    attendanceAlertsEnabled: value.attendanceAlertsEnabled !== false,
    lowAttendanceThreshold: Number(value.lowAttendanceThreshold ?? defaults.lowAttendanceThreshold),
  };
}

export default function NotificationPreferencesPage() {
  const [form, setForm] = useState(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await notificationApi.preferences();
      setForm(preferenceValues(response.data.data));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load notification preferences.'));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggleType = (type, checked) => setForm((current) => ({
    ...current,
    emailTypes: checked ? [...new Set([...current.emailTypes, type])] : current.emailTypes.filter((item) => item !== type),
  }));
  const save = async (event) => {
    event.preventDefault(); setSaving(true);
    try {
      const response = await notificationApi.updatePreferences(form);
      setForm(preferenceValues(response.data.data));
      showToast('Notification preferences saved.', 'success');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to save preferences.'), 'error');
    } finally { setSaving(false); }
  };

  return <div className="max-w-3xl space-y-6">
    <PageHeader title="Notification preferences" description="Choose which education and HR updates you receive by email. In-app notifications remain available in the notification bell." actions={<button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={15}/> Refresh</button>} />
    {error && <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {loading ? <Card><div className="p-6 text-sm text-slate-500">Loading preferences…</div></Card> : <form onSubmit={save} className="space-y-4">
      <Card><div className="space-y-4 p-5">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-primary-50 p-2.5 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300"><Mail size={19}/></span><div><h2 className="font-semibold">Email delivery</h2><p className="text-xs text-slate-500">Email is sent only when institution SMTP delivery is configured.</p></div></div>
        <label className="flex items-center justify-between gap-3"><span className="text-sm font-medium">Enable email notifications</span><input type="checkbox" checked={form.emailEnabled} onChange={(event) => setForm({ ...form, emailEnabled: event.target.checked })} className="h-4 w-4"/></label>
        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
          {TYPES.map(([type, label]) => <label key={type} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.emailTypes.includes(type)} onChange={(event) => toggleType(type, event.target.checked)} disabled={!form.emailEnabled} className="h-4 w-4"/><span>{label}</span></label>)}
        </div>
      </div></Card>
      <Card><div className="space-y-4 p-5">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-primary-50 p-2.5 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300"><BellRing size={19}/></span><div><h2 className="font-semibold">Education alerts</h2><p className="text-xs text-slate-500">Applies to your linked student account or children.</p></div></div>
        <label className="flex items-center justify-between gap-3"><span className="text-sm">Fee due-date and overdue reminders</span><input type="checkbox" checked={form.feeRemindersEnabled} onChange={(event) => setForm({ ...form, feeRemindersEnabled: event.target.checked })} className="h-4 w-4"/></label>
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="flex items-center justify-between gap-3"><span className="text-sm">Low attendance alerts</span><input type="checkbox" checked={form.attendanceAlertsEnabled} onChange={(event) => setForm({ ...form, attendanceAlertsEnabled: event.target.checked })} className="h-4 w-4"/></label>
          <div className="mt-3"><div className="mb-2 flex justify-between text-xs text-slate-500"><span>Alert when attendance falls below</span><strong>{form.lowAttendanceThreshold}%</strong></div><input type="range" min="40" max="95" step="1" value={form.lowAttendanceThreshold} onChange={(event) => setForm({ ...form, lowAttendanceThreshold: Number(event.target.value) })} disabled={!form.attendanceAlertsEnabled} className="w-full"/><div className="flex justify-between text-[11px] text-slate-400"><span>40%</span><span>95%</span></div></div>
        </div>
      </div></Card>
      <div className="flex justify-end"><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Save size={16}/>{saving ? 'Saving…' : 'Save preferences'}</button></div>
    </form>}
  </div>;
}
