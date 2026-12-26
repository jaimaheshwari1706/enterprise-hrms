import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useDispatch, useSelector } from 'react-redux';
import { Save, KeyRound, Loader2, Pencil } from 'lucide-react';
import { selectCurrentUser, updateCurrentEmployee, setAccessToken } from '../../features/auth/authSlice';
import { profileApi } from '../../api/profileApi';
import { employeeApi } from '../../api/employeeApi';
import { useToast } from '../../hooks/useToast';
import { useApiQuery } from '../../hooks/useApiQuery';
import { Button, Input, FormField, Alert, FormSkeleton } from '../../components/ui';
import PasswordStrength from '../../components/PasswordStrength';
import { passwordSchema } from '../../utils/validation';
import { getApiErrorMessage } from '../../utils/apiError';
import { formatDate, fullName, roleLabel } from '../../utils/format';
import SessionsCard from './SessionsCard';

const THEME_VARS = {
  '--ae': 'var(--theme-navbar, #542ea7)',
  '--ae-card': 'color-mix(in srgb, var(--ae) 85%, black)',
  '--ae-soft': 'color-mix(in srgb, var(--ae) 18%, white)',
};

const TABS = ['Basic Details', 'Job Details', 'Work Details', 'Compensation', 'Security'];

const text = (max) => z.string().trim().max(max).optional();

const profileSchema = z.object({
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  phone: text(30),
  alternatePhone: text(30),
  personalEmail: z.string().trim().email('Enter a valid email').max(254).optional().or(z.literal('')),
  maritalStatus: text(40),
  bloodGroup: text(15),
  line1: text(200),
  city: text(100),
  state: text(100),
  country: text(100),
  zip: text(20),
  ecName: text(100),
  ecRelationship: text(50),
  ecPhone: text(30),
});

const passwordFormSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: 'New password must be different', path: ['newPassword'] });

const toFormValues = (emp) => ({
  gender: emp?.gender || 'Other',
  phone: emp?.phone || '',
  alternatePhone: emp?.alternatePhone || '',
  personalEmail: emp?.personalEmail || '',
  maritalStatus: emp?.maritalStatus || '',
  bloodGroup: emp?.bloodGroup || '',
  line1: emp?.address?.line1 || '',
  city: emp?.address?.city || '',
  state: emp?.address?.state || '',
  country: emp?.address?.country || '',
  zip: emp?.address?.zip || '',
  ecName: emp?.emergencyContact?.name || '',
  ecRelationship: emp?.emergencyContact?.relationship || '',
  ecPhone: emp?.emergencyContact?.phone || '',
});

const nameOf = (person) => (person?.firstName ? fullName(person) : '');
const dateOf = (value) => (value ? formatDate(value) : '');
const dateInput = (value) => (value ? String(value).slice(0, 10) : '');
const money = (v) => (v !== undefined && v !== null && v !== '' ? `₹ ${Number(v).toLocaleString('en-IN')}` : '');

function Section({ title, hint, children }) {
  return (
    <section className="space-y-4 rounded-2xl bg-white p-6 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
        {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/* Disabled read-only input so all Add Employee fields appear clearly disabled */
function DisabledField({ label, value, type = 'text' }) {
  return (
    <FormField label={label}>
      <input
        type={type}
        disabled
        readOnly
        value={value ?? ''}
        placeholder="—"
        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-sm text-slate-600 dark:text-slate-300 cursor-not-allowed opacity-85"
      />
    </FormField>
  );
}

function DisabledFieldsGrid({ title, hint, fields }) {
  return (
    <Section title={title} hint={hint}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {fields.map(([label, value, type]) => (
          <DisabledField key={label} label={label} value={value || ''} type={type || 'text'} />
        ))}
      </div>
    </Section>
  );
}

function Details({ title, hint, rows }) {
  return (
    <Section title={title} hint={hint}>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="break-words text-sm font-semibold text-slate-800 dark:text-white">
              {value || value === 0 ? value : '—'}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export default function ProfilePage() {
  const user = useSelector(selectCurrentUser);
  const dispatch = useDispatch();
  const { showToast } = useToast();

  const [tab, setTab] = useState('Basic Details');
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [changing, setChanging] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const profile = useApiQuery((signal) => profileApi.get({ signal }), []);
  const ownId = profile.data?.employee?._id;
  const full = useApiQuery((signal) => employeeApi.get(ownId, { signal }), [ownId], { enabled: Boolean(ownId) });

  const emp = ownId ? { ...profile.data.employee, ...(full.data || {}), ...(saved || {}) } : null;

  useEffect(() => {
    if (profile.data?.employee && !user?.employee?._id) {
      dispatch(updateCurrentEmployee(profile.data.employee));
    }
  }, [profile.data, user?.employee?._id, dispatch]);

  const form = useForm({ resolver: zodResolver(profileSchema), defaultValues: toFormValues(null) });
  const password = useForm({ resolver: zodResolver(passwordFormSchema) });
  const newPassword = password.watch('newPassword', '');
  const { errors, isDirty, dirtyFields } = form.formState;

  useEffect(() => {
    if (emp) form.reset(toFormValues(emp), { keepDirtyValues: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.data, full.data, saved]);

  const applyUpdate = (updated) => {
    const { department, designation, manager, secondaryJobTitle, dottedLineManager, compensation, ...rest } = updated;
    setSaved((prev) => ({ ...prev, ...rest }));
    dispatch(updateCurrentEmployee(updated));
  };

  const stopEditing = () => {
    form.reset(toFormValues(emp));
    setEditing(false);
  };

  const changeTab = (next) => {
    if (next === tab) return;
    if (editing && isDirty && !window.confirm('Discard your unsaved changes?')) return;
    if (editing) stopEditing();
    setTab(next);
  };

  const onSave = async (v) => {
    setSaving(true);
    try {
      const payload = {
        gender: v.gender || 'Other',
        phone: v.phone || '',
        alternatePhone: v.alternatePhone || '',
        personalEmail: v.personalEmail || '',
        maritalStatus: v.maritalStatus || '',
        bloodGroup: v.bloodGroup || '',
        address: {
          line1: v.line1 || '',
          city: v.city || '',
          state: v.state || '',
          country: v.country || '',
          zip: v.zip || '',
        },
      };
      if (dirtyFields.ecName || dirtyFields.ecRelationship || dirtyFields.ecPhone) {
        payload.emergencyContact = {
          name: v.ecName || '',
          relationship: v.ecRelationship || '',
          phone: v.ecPhone || '',
        };
      }
      const { data } = await profileApi.update(payload);
      form.reset(v);
      applyUpdate(data.data);
      setEditing(false);
      showToast('Profile updated');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update your profile.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { data } = await profileApi.uploadAvatar(file);
      applyUpdate(data.data);
      showToast('Profile photo updated');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to upload photo.'), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const onPassword = async ({ currentPassword, newPassword: next }) => {
    setChanging(true);
    setPasswordError('');
    try {
      const { data } = await profileApi.changePassword({ currentPassword, newPassword: next });
      if (data.data?.accessToken) dispatch(setAccessToken(data.data.accessToken));
      showToast({ title: 'Password changed', message: 'Other devices have been signed out.' });
      password.reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPasswordError(getApiErrorMessage(err, 'Unable to change your password.'));
    } finally {
      setChanging(false);
    }
  };

  if (profile.status === 'loading') return <FormSkeleton />;
  if (profile.status === 'error') return <Alert tone="danger">Your profile could not be loaded.</Alert>;

  const name = emp ? fullName(emp) : user?.email || '';
  const record = emp || { email: user?.email };
  const comp = emp?.compensation || {};
  const ec = emp?.emergencyContact;
  const pwErrors = password.formState.errors;

  const todayStr = new Date().toISOString().slice(0, 10);
  const isProbation =
    emp &&
    ((emp.joiningDate && String(emp.joiningDate).slice(0, 10) > todayStr) ||
      (emp.confirmationDate && String(emp.confirmationDate).slice(0, 10) > todayStr));
  const probationStatus = emp ? (isProbation ? 'On Probation' : 'Confirmed') : '';

  const completionValues = emp
    ? [emp.firstName, emp.lastName, emp.email, emp.dob, ...Object.values(toFormValues(emp)), emp.profileImageUrl]
    : [];
  const completion = emp ? Math.round((completionValues.filter(Boolean).length / completionValues.length) * 100) : 0;

  const field = (key, label, props) => (
    <FormField label={label} error={errors[key]?.message}>
      <Input {...props} {...form.register(key)} />
    </FormField>
  );
  const passwordField = (key, label, autoComplete) => (
    <FormField label={label} required error={pwErrors[key]?.message}>
      <Input type="password" autoComplete={autoComplete} {...password.register(key)} />
    </FormField>
  );

  return (
    <div className="w-full space-y-5 pb-12" style={THEME_VARS}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">My Profile</h1>
        {tab === 'Basic Details' && !editing && (
          <Button type="button" icon={Pencil} onClick={() => setEditing(true)} disabled={full.status === 'loading'}>
            Edit profile
          </Button>
        )}
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <aside className="w-full shrink-0 space-y-5 rounded-3xl bg-[var(--ae-card)] p-6 text-white lg:sticky lg:top-4 lg:w-72">
          <div className="flex flex-col items-center gap-2 text-center">
            <label className="flex flex-col items-center gap-2 cursor-pointer">
              <span className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-[var(--ae-soft)] text-4xl font-bold text-[var(--ae-card)]">
                {uploading ? (
                  <Loader2 className="animate-spin" />
                ) : emp?.profileImageUrl ? (
                  <img src={emp.profileImageUrl} alt="Profile" className="h-full w-full object-cover" />
                ) : (
                  name.charAt(0).toUpperCase()
                )}
              </span>
              <span className="text-xs font-semibold text-[var(--ae-soft)]">Change photo</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onPhoto} />
            </label>
            <p className="break-all text-xl font-bold">{name}</p>
            <p className="text-sm text-[var(--ae-soft)]">{emp?.designation?.name || roleLabel(user?.role)}</p>
            {emp && <p className="text-xs text-[var(--ae-soft)]">Profile {completion}% complete</p>}
          </div>
          <dl className="space-y-3 border-t border-dashed border-white/25 pt-4 text-xs">
            {[
              ['Work Email', user?.email],
              ['Role', roleLabel(user?.role)],
              ...(emp
                ? [
                    ['Employee ID', emp.employeeId],
                    ['Department', emp.department?.name],
                    ['Manager', nameOf(emp.manager)],
                    ['Work Location', emp.location],
                    ['Status', emp.status === 'notice' ? 'On Notice' : emp.status],
                    ['Shift', emp.shift],
                  ]
                : []),
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-[var(--ae-soft)]">{k}</dt>
                <dd className="break-all text-right font-semibold">{v || '—'}</dd>
              </div>
            ))}
          </dl>
        </aside>

        <div className="w-full min-w-0 flex-1 space-y-4">
          <div role="tablist" className="flex gap-2 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => changeTab(t)}
                className={`h-11 whitespace-nowrap rounded-full border px-5 text-xs font-bold ${
                  tab === t
                    ? 'border-[var(--ae)] bg-[var(--ae)] text-white'
                    : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {full.status === 'error' && <Alert tone="danger">Some details could not be loaded.</Alert>}

          {tab === 'Basic Details' && (
            <>
              {!editing ? (
                <>
                  <Details
                    title="Personal Details"
                    hint="Name, Email, and Date of Birth are controlled by HR."
                    rows={[
                      ['First Name', record.firstName],
                      ['Middle Name', record.middleName],
                      ['Last Name', record.lastName],
                      ['Display Name', record.displayName],
                      ['Work Email', record.email],
                      ['Date of Birth', dateOf(emp?.dob)],
                      ['Gender', record.gender],
                      ['Marital Status', emp?.maritalStatus],
                      ['Blood Group', emp?.bloodGroup],
                    ]}
                  />
                  <Details
                    title="Contact Details"
                    rows={[
                      ['Personal Email', emp?.personalEmail],
                      ['Mobile Number', emp?.phone],
                      ['Alternate Phone', emp?.alternatePhone],
                      ['Address', emp?.address?.line1],
                      ['City', emp?.address?.city],
                      ['State', emp?.address?.state],
                      ['Country', emp?.address?.country],
                      ['ZIP / Postal Code', emp?.address?.zip],
                    ]}
                  />
                  <Details
                    title="Emergency Contact"
                    rows={[
                      ['Contact Name', ec?.name],
                      ['Relationship', ec?.relationship],
                      ['Contact Phone', ec?.phone],
                    ]}
                  />
                </>
              ) : (
                <form onSubmit={form.handleSubmit(onSave)} noValidate className="space-y-4">
                  <Section title="Personal Details" hint="Name, Work Email, and Date of Birth cannot be edited.">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      <DisabledField label="First Name" value={record.firstName} />
                      <DisabledField label="Middle Name" value={record.middleName} />
                      <DisabledField label="Last Name" value={record.lastName} />
                      <DisabledField label="Display Name" value={record.displayName} />
                      <DisabledField label="Work Email" value={record.email} type="email" />
                      <DisabledField label="Date of Birth" value={dateInput(emp?.dob)} type="date" />
                      <FormField label="Gender" error={errors.gender?.message}>
                        <select
                          {...form.register('gender')}
                          className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-800 dark:text-white"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </FormField>
                      {field('maritalStatus', 'Marital Status', {})}
                      {field('bloodGroup', 'Blood Group', {})}
                    </div>
                  </Section>
                  <Section title="Contact Details">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {field('phone', 'Mobile Number', { type: 'tel' })}
                      {field('alternatePhone', 'Alternate Phone', { type: 'tel' })}
                      {field('personalEmail', 'Personal Email', { type: 'email' })}
                      {field('line1', 'Address')}
                      {field('city', 'City')}
                      {field('state', 'State')}
                      {field('country', 'Country')}
                      {field('zip', 'ZIP / Postal Code')}
                    </div>
                  </Section>
                  <Section title="Emergency Contact">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {field('ecName', 'Contact Name')}
                      {field('ecRelationship', 'Relationship')}
                      {field('ecPhone', 'Contact Phone', { type: 'tel' })}
                    </div>
                  </Section>
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={stopEditing}
                      disabled={saving}
                      className="h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                    <Button type="submit" icon={Save} loading={saving} disabled={!isDirty}>
                      Save changes
                    </Button>
                  </div>
                </form>
              )}
            </>
          )}

          {tab === 'Job Details' && (
            <>
              <DisabledFieldsGrid
                title="Job Details"
                hint="Managed by HR (read-only)."
                fields={[
                  ['Employee Number', record.employeeId],
                  ['Joining Date', dateInput(record.joiningDate), 'date'],
                  ['Confirmation Date', dateInput(record.confirmationDate), 'date'],
                  ['Job Title / Designation', record.designation?.name],
                  ['Secondary Job Title', record.secondaryJobTitle?.name],
                  ['Employment Type', record.workerType || record.employmentType],
                  ['Time Type', record.timeType],
                  ['Probation Policy', record.probationPolicy],
                  ['Probation Status', probationStatus],
                  ['Notice Period', record.noticePeriod],
                  ['Employment Status', record.status === 'notice' ? 'On Notice Period' : record.status],
                  ['Exit Date', dateInput(record.exitDate), 'date'],
                ]}
              />
              <DisabledFieldsGrid
                title="Organization"
                hint="Managed by HR (read-only)."
                fields={[
                  ['Legal Entity', record.legalEntity],
                  ['Business Unit', record.businessUnit],
                  ['Department', record.department?.name],
                  ['Location', record.location],
                  ['Cost Center', record.costCenter],
                  ['Reporting Manager', nameOf(record.manager)],
                  ['Dotted Line Manager', nameOf(record.dottedLineManager)],
                ]}
              />
            </>
          )}

          {tab === 'Work Details' && (
            <>
              <DisabledFieldsGrid
                title="Work & Login"
                hint="Managed by HR (read-only)."
                fields={[
                  ['Work Mode', record.workMode],
                  ['Login Role', record.loginRole],
                  ['Login Invite', record.inviteToLogin === undefined ? '' : record.inviteToLogin ? 'Yes' : 'No'],
                  ['Onboarding Flow', record.onboardingFlow],
                ]}
              />
              <DisabledFieldsGrid
                title="Attendance & Leave"
                hint="Managed by HR (read-only)."
                fields={[
                  ['Leave Plan', record.leavePlan],
                  ['Shift', record.shift],
                  ['Holiday List', record.holidayList],
                  ['Attendance Capture', record.attendanceCaptureScheme],
                  ['Penalisation Policy', record.attendancePenalisationPolicy],
                  ['Attendance Number', record.attendanceNumber],
                  ['Weekly Off', Array.isArray(record.weeklyOff) ? record.weeklyOff.join(', ') : record.weeklyOff],
                ]}
              />
              <DisabledFieldsGrid
                title="Policies"
                hint="Managed by HR (read-only)."
                fields={[
                  ['Expense Policy', record.expensePolicy],
                  ['Overtime Policy', record.overtimePolicy],
                ]}
              />
            </>
          )}

          {tab === 'Compensation' && (
            <DisabledFieldsGrid
              title="Compensation Details"
              hint="Managed by HR & Payroll (read-only)."
              fields={[
                ['Pay Group', comp?.payGroup],
                ['Salary Structure', comp?.salaryStructure],
                ['Annual Salary', money(comp?.annualSalary)],
                ['Pay Band', comp?.payBand],
                ['Pay Grade', comp?.payGrade],
                ['Basic Salary', money(comp?.basicSalary)],
                ['HRA', money(comp?.hra)],
                ['Allowances', money(comp?.allowances)],
                ['Gross Salary', money(comp?.grossSalary)],
                [
                  'Statutory',
                  Object.entries(comp?.statutory || {})
                    .filter(([, v]) => v)
                    .map(([k]) => k.toUpperCase())
                    .join(', '),
                ],
              ]}
            />
          )}

          {tab === 'Security' && (
            <>
              <Details
                title="Account Security"
                rows={[
                  ['Login email', profile.data?.email || user?.email],
                  ['Account status', profile.data?.isActive === false ? 'Inactive' : 'Active'],
                  ['Role', roleLabel(user?.role)],
                  ['Last login / activity', dateOf(profile.data?.lastLoginAt)],
                ]}
              />
              <Section title="Change password">
                <form onSubmit={password.handleSubmit(onPassword)} noValidate className="space-y-4">
                  {passwordError && <Alert tone="danger">{passwordError}</Alert>}
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                    {passwordField('currentPassword', 'Current password', 'current-password')}
                    {passwordField('newPassword', 'New password', 'new-password')}
                    {passwordField('confirmPassword', 'Confirm new password', 'new-password')}
                  </div>
                  <PasswordStrength value={newPassword} />
                  <div className="flex justify-end">
                    <Button type="submit" icon={KeyRound} loading={changing}>
                      Change password
                    </Button>
                  </div>
                </form>
              </Section>
              <SessionsCard />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
