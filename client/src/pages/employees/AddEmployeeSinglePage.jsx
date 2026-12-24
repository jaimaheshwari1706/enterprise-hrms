import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Settings, Loader2 } from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { departmentApi } from '../../api/departmentApi';
import { designationApi } from '../../api/designationApi';
import { shiftApi } from '../../api/shiftApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import { getApiErrorMessage } from '../../utils/apiError';
import { todayInputValue } from '../../utils/format';


const STEPS = ['Basic Details', 'Job Details', 'Work Details', 'Compensation', 'Review'];
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];


const OPTIONS = {
  legalEntity: ['Default Legal Entity'],
  businessUnit: ['Default Business Unit'],
  location: ['Head Office', 'Branch Office', 'Remote'],
  workerType: ['Permanent', 'Contract', 'Intern', 'Consultant', 'Trainee'],
  timeType: ['Full Time', 'Part Time'],
  costCenter: ['Default Cost Center'],
  probationPolicy: ['Default Probation Policy', '3 Months', '6 Months', 'No Probation'],
  noticePeriod: ['30 Days', '60 Days', '90 Days'],
  onboardingFlow: ['Default Onboarding Flow', 'No Onboarding'],
  leavePlan: ['Default Leave Plan'],
  holidayList: ['Default Holiday List'],
  attendanceCaptureScheme: ['Web Clock-in', 'Mobile Clock-in', 'Biometric'],
  attendancePenalisationPolicy: ['Default Penalisation Policy', 'No Penalisation'],
  expensePolicy: ['Default Expense Policy'],
  overtimePolicy: ['Default Overtime Policy', 'No Overtime'],
  payGroup: ['Default Pay Group'],
  salaryStructure: ['Default Salary Structure'],
  payBand: ['Band A', 'Band B', 'Band C'],
  payGrade: ['Grade 1', 'Grade 2', 'Grade 3'],
};


const COUNTRIES = [
  { iso: 'IN', flag: '🇮🇳', code: '+91', country: 'India', min: 10, max: 10, start: /^[6-9]/, startMsg: 'must start with 6, 7, 8 or 9' },
  { iso: 'US', flag: '🇺🇸', code: '+1', country: 'USA', min: 10, max: 10, start: /^[2-9]/, startMsg: 'cannot start with 0 or 1' },
  { iso: 'GB', flag: '🇬🇧', code: '+44', country: 'UK', min: 10, max: 10, start: /^[1-9]/, startMsg: 'cannot start with 0' },
  { iso: 'AE', flag: '🇦🇪', code: '+971', country: 'UAE', min: 9, max: 9, start: /^5/, startMsg: 'must start with 5' },
  { iso: 'SG', flag: '🇸🇬', code: '+65', country: 'Singapore', min: 8, max: 8, start: /^[3689]/, startMsg: 'must start with 3, 6, 8 or 9' },
  { iso: 'AU', flag: '🇦🇺', code: '+61', country: 'Australia', min: 9, max: 9, start: /^4/, startMsg: 'must start with 4' },
  { iso: 'CA', flag: '🇨🇦', code: '+1', country: 'Canada', min: 10, max: 10, start: /^[2-9]/, startMsg: 'cannot start with 0 or 1' },
  { iso: 'DE', flag: '🇩🇪', code: '+49', country: 'Germany', min: 10, max: 11, start: /^1/, startMsg: 'must start with 1' },
];

const isAllSameDigit = (s) => /^(\d)\1+$/.test(s);
const isSequential = (s) => '01234567890123456789'.includes(s) || '98765432109876543210'.includes(s);


const validateName = (value, label, required = true) => {
  const v = value.trim();
  if (!v) return required ? `${label} is required` : '';
  if (!/^[A-Za-z ]+$/.test(v)) return 'Only letters are allowed (no numbers or symbols)';
  if (required && v.replace(/ /g, '').length < 2) return `${label} must be at least 2 letters`;
  return '';
};

const validatePhone = (value, country) => {
  if (!value) return 'Phone number is required';
  if (value.length < country.min || value.length > country.max) {
    const len = country.min === country.max ? `${country.min}` : `${country.min}-${country.max}`;
    return `${country.country} number must be ${len} digits`;
  }
  if (!country.start.test(value)) return `${country.country} number ${country.startMsg}`;
  if (isAllSameDigit(value)) return 'Repeated digits are not allowed (e.g. 9999999999)';
  if (isSequential(value)) return 'Sequential numbers are not allowed (e.g. 1234567890)';
  return '';
};

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const validateEmail = (value) => {
  const v = value.trim();
  if (!v) return 'Email is required';
  if (v.length > 254 || v.includes('..') || !EMAIL_REGEX.test(v)) return 'Enter a valid email address';
  return '';
};

const validateSalary = (value) => {
  if (!value) return '';
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return 'Enter a valid amount';
  if (Number(value) <= 0) return 'Amount must be greater than 0';
  return '';
};


const fieldBase =
  'w-full h-11 px-3.5 rounded-xl border text-sm text-slate-900 dark:text-white bg-white dark:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-[var(--ae-soft)] focus:border-[var(--ae)]';
const okBorder = 'border-slate-400 dark:border-slate-600';
const errBorder = 'border-rose-400';

/* Theme colours themeSlice ke CSS variables se aate hain */
const THEME_VARS = {
  '--ae': 'var(--theme-navbar, #542ea7)',
  '--ae-card': 'color-mix(in srgb, var(--ae) 85%, black)',
  '--ae-soft': 'color-mix(in srgb, var(--ae) 18%, white)',
};

const PROBATION_MONTHS = { '3 Months': 3, '6 Months': 6, 'No Probation': 0 };

/* Joining date + probation months (month end safe) */
const confirmationDateFor = (joining, policy) => {
  if (!joining || !(policy in PROBATION_MONTHS)) return '';
  const months = PROBATION_MONTHS[policy];
  const [y, m, d] = joining.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
};

const toOpts = (arr) => arr.map((a) => (typeof a === 'string' ? { value: a, label: a } : a));

function Field({ label, required, error, help, span, children }) {
  return (
    <div className={span ? 'sm:col-span-2 xl:col-span-3' : ''}>
      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] text-rose-500 font-semibold mt-1">{error}</p>
      ) : (
        help && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{help}</p>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4">
      {title && <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{title}</h3>}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-4">{children}</div>
    </section>
  );
}

function Toggle({ checked, onChange, label, help }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-xs font-bold text-slate-700 dark:text-slate-300">{label}</p>
        {help && <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{help}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-9 h-5 rounded-full shrink-0 transition ${checked ? 'bg-[var(--ae)]' : 'bg-slate-300 dark:bg-slate-600'
          }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''
            }`}
        />
      </button>
    </div>
  );
}

function Stepper({ current, onJump, isValid }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {STEPS.map((label, i) => {
        const active = i === current;
        const complete = i < current && isValid(i);
        return (
          <li key={label} className="flex items-center gap-3 flex-auto last:flex-none">
            <button
              type="button"
              onClick={() => onJump(i)}
              aria-current={active ? 'step' : undefined}
              className="flex items-center gap-2 h-11"
            >
              <span
                className={`w-8 h-8 rounded-full border-2 text-xs font-bold flex items-center justify-center shrink-0 ${complete
                  ? 'bg-[var(--ae)] border-[var(--ae)] text-white dark:border-[var(--theme-dark-active-tab)]'
                  : active
                    ? 'border-[var(--ae)] text-[var(--ae)] bg-white dark:bg-slate-900 dark:text-slate-100 dark:border-[var(--theme-dark-active-tab)]'
                    : 'border-slate-400 text-slate-500 bg-white dark:bg-slate-900'
                  }`}
              >
                {complete ? '✓' : i + 1}
              </span>
              <span className={`text-xs whitespace-nowrap text-slate-900 dark:text-white ${active ? 'font-bold' : 'font-medium'}`}>
                {label}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <span className={`flex-1 min-w-4 h-0.5 ${i < current ? 'bg-[var(--ae)] dark:bg-[var(--theme-dark-active-tab)]' : 'bg-slate-300 dark:bg-slate-700'}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function IdCard({ photo, onPhoto, name, initials, roleLine, rows, filled, total }) {
  return (
    <aside aria-label="Employee card preview" className="w-full lg:w-72 shrink-0 lg:sticky lg:top-4 bg-[var(--ae-card)] text-white rounded-3xl p-6 space-y-5">
      <div className="w-16 h-2 rounded-full bg-white/25 mx-auto" />
      <div className="flex flex-col items-center gap-2 text-center">
        <label className="flex flex-col items-center gap-2 cursor-pointer rounded-[32px] focus-within:ring-2 focus-within:ring-[var(--ae-soft)]">
          <span className="w-28 h-28 overflow-hidden rounded-[32px] bg-[var(--ae-soft)] text-[var(--ae-card)] flex items-center justify-center font-display text-4xl font-bold">
            {photo ? <img src={photo} alt="Profile preview" className="w-full h-full object-cover" /> : initials}
          </span>
          <span className="text-xs font-semibold text-[var(--ae-soft)]">{photo ? 'Change photo' : 'Upload photo'}</span>
          <input type="file" accept="image/png,image/jpeg" aria-label="Upload profile photo" onChange={onPhoto} className="sr-only" />
        </label>
        <p className="font-display text-2xl font-bold break-all">{name}</p>
        <p className="text-sm text-[var(--ae-soft)]">{roleLine}</p>
      </div>
      <dl className="space-y-3 border-t border-dashed border-white/25 pt-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 text-xs">
            <dt className="text-[var(--ae-soft)]">{k}</dt>
            <dd className="font-semibold text-right break-all">{v || '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <span>Required fields</span>
          <span className="font-bold text-[var(--ae-soft)]">{filled} / {total}</span>
        </div>
        <div className="h-2 rounded-full bg-white/20 overflow-hidden">
          <div className="h-2 rounded-full bg-[var(--ae-soft)] transition-all" style={{ width: `${(filled / total) * 100}%` }} />
        </div>
      </div>
    </aside>
  );
}

/* Drop empty values before sending */
const compact = (obj) =>
  Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && !v.length))
  );

const INITIAL = {
  // Basic
  firstName: '', middleName: '', lastName: '', displayName: '',
  countryIso: 'IN', phone: '', email: '',
  photo: '', dob: '', gender: '', ecName: '', ecRelation: '', ecPhone: '',
  workMode: '', loginRole: '',
  // Job
  employeeCode: '', legalEntity: '', businessUnit: '', departmentId: '', location: '',
  designationId: '', secondaryJobTitle: '', joiningDate: todayInputValue(),
  reportingManager: '', dottedLineManager: '', workerType: '', timeType: '',
  costCenter: '', probationPolicy: '', noticePeriod: '',
  // Work
  inviteToLogin: true, onboardingFlow: '', leavePlan: '', shift: '', weeklyOff: ['Sun'],
  holidayList: '', attendanceCaptureScheme: '', attendancePenalisationPolicy: '',
  expensePolicy: '', overtimePolicy: '', attendanceNumber: '',
  // Compensation
  payGroup: '', annualSalary: '', salaryStructure: '', payBand: '', payGrade: '',
  pf: false, esi: false, pt: false, lwf: false,
};

/* ================================================================== */
export default function AddEmployeeWizardPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL);
  const [displayEdited, setDisplayEdited] = useState(false);
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [skipPay, setSkipPay] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);

  const upd = useCallback((name, value) => setForm((p) => ({ ...p, [name]: value })), []);
  const touch = (name) => setTouched((p) => ({ ...p, [name]: true }));

  const country = useMemo(() => COUNTRIES.find((c) => c.iso === form.countryIso) || COUNTRIES[0], [form.countryIso]);

  /* ----------------------------- data fetch ---------------------------- */
  const fetchUniqueCode = useCallback(async () => {
    try {
      const res = await employeeApi.getNextCode();
      const code = res.data?.data?.code || res.data?.data?.employeeCode;
      if (code) upd('employeeCode', code);
    } catch {
      upd('employeeCode', `vvv0${Math.floor(1000 + Math.random() * 9000)}`);
    }
  }, [upd]);

  useEffect(() => {

    fetchUniqueCode();
  }, [fetchUniqueCode]);

  const trialFirst = (list) => {
    const trial = list.find((d) => d.name?.toLowerCase().includes('trial'));
    const others = list.filter((d) => !d.name?.toLowerCase().includes('trial'));
    return trial ? [trial, ...others] : list;
  };

  const { data: rawDepartments } = useApiQuery((signal) => departmentApi.getAllDepartment({ signal }), []);
  const departments = useMemo(
    () => trialFirst(Array.isArray(rawDepartments) ? rawDepartments : rawDepartments?.items || []),
    [rawDepartments]
  );

  const { data: rawDesignations } = useApiQuery(
    (signal) =>
      designationApi.getAllDesignation(form.departmentId ? { department: form.departmentId } : {}, { signal }),
    [form.departmentId]
  );
  const designations = useMemo(
    () => trialFirst(Array.isArray(rawDesignations) ? rawDesignations : rawDesignations?.items || []),
    [rawDesignations]
  );

  const { data: rawShifts } = useApiQuery((signal) => shiftApi.getAllShift({ signal }), []);
  const shifts = useMemo(
    () => trialFirst(Array.isArray(rawShifts) ? rawShifts : rawShifts?.items || []),
    [rawShifts]
  );


  const [managers, setManagers] = useState([]);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const fn = employeeApi.getAll || employeeApi.list;
        if (!fn) return;
        const res = await fn.call(employeeApi);
        const d = res?.data?.data;
        const list = Array.isArray(res?.data) ? res.data : [];
        if (off) return;
        setManagers(
          list.map((e) => ({
            value: e._id,
            label: [e.firstName, e.lastName].filter(Boolean).join(' ') + (e.employeeId ? ` (${e.employeeId})` : ''),
          }))
        );
      } catch {
        /* keep empty */
      }
    })();
    return () => {
      off = true;
    };
  }, []);

  /* Defaults once data loads */
  useEffect(() => {
    if (!form.departmentId && departments.length > 0) upd('departmentId', departments[0].id);
  }, [departments, form.departmentId, upd]);

  useEffect(() => {
    if (designations.length > 0 && !designations.some((d) => d.id === form.designationId)) {
      upd('designationId', designations[0].id);
    }
  }, [designations, form.designationId, upd]);

  useEffect(() => {
    if (shifts.length > 0 && !form.shift) upd('shift', shifts[0].name);
  }, [shifts, form.shift, upd]);

  /* Display Name follows First + Last name until the user edits it */
  useEffect(() => {
    if (displayEdited) return;
    upd('displayName', [form.firstName, form.lastName].filter(Boolean).join(' '));
  }, [form.firstName, form.lastName, displayEdited, upd]);

  /* ----------------------------- validation ---------------------------- */
  const errors = useMemo(() => {
    const req = (v, msg) => (String(v ?? '').trim() ? '' : msg);
    return {
      firstName: validateName(form.firstName, 'First Name'),
      middleName: validateName(form.middleName, 'Middle Name', false),
      lastName: validateName(form.lastName, 'Last Name'),
      displayName: validateName(form.displayName, 'Display Name'),
      phone: validatePhone(form.phone, country),
      email: validateEmail(form.email),
      dob: !form.dob ? 'Date of Birth is required' : form.dob >= todayInputValue() ? 'Date of Birth must be in the past' : '',
      gender: req(form.gender, 'Gender is required'),
      ecName: req(form.ecName, 'Contact Name is required'),
      ecRelation: req(form.ecRelation, 'Relationship is required'),
      ecPhone: validatePhone(form.ecPhone, COUNTRIES[0]),
      designationId: req(form.designationId, 'Job Title is required'),
      workerType: req(form.workerType, 'Employment Type is required'),
      probationPolicy: req(form.probationPolicy, 'Probation Policy is required'),
      noticePeriod: req(form.noticePeriod, 'Notice Period is required'),
      workMode: req(form.workMode, 'Work Mode is required'),
      loginRole: req(form.loginRole, 'Login Role is required'),

      employeeCode: req(form.employeeCode, 'Employee Number is required'),
      legalEntity: req(form.legalEntity, 'Legal Entity is required'),
      businessUnit: req(form.businessUnit, 'Business Unit is required'),
      departmentId: req(form.departmentId, 'Department is required'),
      location: req(form.location, 'Location is required'),
      joiningDate: req(form.joiningDate, 'Joining Date is required'),

      shift: req(form.shift, 'Shift is required'),
      weeklyOff: form.weeklyOff.length ? '' : 'Select at least one weekly off',
      attendanceNumber: /^[A-Za-z0-9-]*$/.test(form.attendanceNumber) ? '' : 'Only letters, numbers and - allowed',

      annualSalary: validateSalary(form.annualSalary),
    };
  }, [form, country]);

  const stepFields = [
    ['firstName', 'middleName', 'lastName', 'displayName', 'phone', 'email', 'dob', 'gender', 'ecName', 'ecRelation', 'ecPhone'],
    ['employeeCode', 'legalEntity', 'businessUnit', 'departmentId', 'location', 'designationId', 'joiningDate', 'workerType', 'probationPolicy', 'noticePeriod'],
    ['workMode', 'loginRole', 'shift', 'weeklyOff', 'attendanceNumber'],
    ['annualSalary'],
    [], // Review
  ];
  const stepValid = (i) => stepFields[i].every((k) => !errors[k]);
  const showErr = (k) => (touched[k] && errors[k]) || '';

  const touchStep = (i) =>
    setTouched((p) => ({ ...p, ...Object.fromEntries(stepFields[i].map((k) => [k, true])) }));

  /* ------------------------------ actions ------------------------------ */
  const goNext = () => {
    if (!stepValid(step)) return touchStep(step);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const submit = async (skipCompensation = false) => {
    const bad = (skipCompensation ? [0, 1, 2] : [0, 1, 2, 3]).find((i) => !stepValid(i));
    if (bad !== undefined) {
      setStep(bad);
      return touchStep(bad);
    }

    setSubmitting(true);
    setFormError('');
    try {
      const f = form;
      const compensation = skipCompensation
        ? undefined
        : compact({
          payGroup: f.payGroup,
          annualSalary: f.annualSalary ? Number(f.annualSalary) : '',
          salaryStructure: f.salaryStructure,
          payBand: f.payBand,
          payGrade: f.payGrade,
          statutory: { pf: f.pf, esi: f.esi, pt: f.pt, lwf: f.lwf },
        });

      const payload = compact({
        employeeId: f.employeeCode.trim(),
        firstName: f.firstName.trim(),
        middleName: f.middleName.trim(),
        lastName: f.lastName.trim(),
        displayName: f.displayName.trim(),
        phone: `${country.code} ${f.phone}`,
        email: f.email.trim(),

        legalEntity: f.legalEntity,
        businessUnit: f.businessUnit,
        department: f.departmentId,
        location: f.location,
        designation: f.designationId,
        secondaryJobTitle: f.secondaryJobTitle,
        joiningDate: f.joiningDate,
        confirmationDate: confirmationDateFor(f.joiningDate, f.probationPolicy),
        reportingManager: f.reportingManager,
        dottedLineManager: f.dottedLineManager,
        workerType: f.workerType,
        timeType: f.timeType,
        costCenter: f.costCenter,
        probationPolicy: f.probationPolicy,
        noticePeriod: f.noticePeriod,

        dateOfBirth: f.dob,
        gender: f.gender,
        emergencyContact: { name: f.ecName.trim(), relationship: f.ecRelation, phone: `+91 ${f.ecPhone}` },
        workMode: f.workMode,
        loginRole: f.loginRole,

        inviteToLogin: f.inviteToLogin,
        onboardingFlow: f.onboardingFlow,
        leavePlan: f.leavePlan,
        shift: f.shift,
        weeklyOff: f.weeklyOff,
        holidayList: f.holidayList,
        attendanceCaptureScheme: f.attendanceCaptureScheme,
        attendancePenalisationPolicy: f.attendancePenalisationPolicy,
        expensePolicy: f.expensePolicy,
        overtimePolicy: f.overtimePolicy,
        attendanceNumber: f.attendanceNumber.trim(),

        compensation,
      });

      const createRes = await employeeApi.create(payload);
      const createdEmp = createRes.data?.data;
      const createdId = createdEmp?._id || createdEmp?.id;

      if (photoFile && createdId) {
        try {
          await employeeApi.uploadProfileImage(createdId, photoFile);
        } catch (uploadErr) {
          showToast(
            getApiErrorMessage(uploadErr, 'Employee added, but photo upload failed.'),
            'error'
          );
          navigate('/employee/on-job');
          return;
        }
      }

      showToast(`${f.displayName.trim()} added successfully`);
      navigate('/employee/on-job');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to add employee');
      showToast(msg, 'error');
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  /* --------------------------- field renderers ------------------------- */
  const text = (name, label, o = {}) => (
    <Field label={label} required={o.required} error={showErr(name)} help={o.help} span={o.span}>
      <input
        type={o.type || 'text'}
        inputMode={o.inputMode}
        value={form[name]}
        maxLength={o.maxLength}
        autoComplete={o.autoComplete}
        onChange={(e) => upd(name, o.transform ? o.transform(e.target.value) : e.target.value)}
        onBlur={() => touch(name)}
        className={`${fieldBase} ${o.mono ? 'font-mono' : ''} ${showErr(name) ? errBorder : okBorder}`}
      />
    </Field>
  );

  const select = (name, label, options, o = {}) => (
    <Field label={label} required={o.required} error={showErr(name)} help={o.help} span={o.span}>
      <div className="relative">
        <select
          value={form[name]}
          onChange={(e) => {
            upd(name, e.target.value);
            if (o.onChange) o.onChange(e.target.value);
            touch(name);
          }}
          onBlur={() => touch(name)}
          className={`${fieldBase} appearance-none pr-9 ${showErr(name) ? errBorder : okBorder}`}
        >
          <option value="" className="dark:bg-slate-800">
            {o.placeholder || 'Select'}
          </option>
          {toOpts(options).map((x) => (
            <option key={x.value} value={x.value} className="dark:bg-slate-800">
              {x.label}
            </option>
          ))}
        </select>
        <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
      </div>
    </Field>
  );

  const chips = (name, label, options) => (
    <Field label={label} required error={showErr(name)}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={form[name] === o}
            onClick={() => {
              upd(name, o);
              touch(name);
            }}
            className={`h-11 px-4 rounded-full border text-xs font-semibold ${form[name] === o
              ? 'bg-[var(--ae)] border-[var(--ae)] text-white'
              : 'bg-white dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200'
              }`}
          >
            {o}
          </button>
        ))}
      </div>
    </Field>
  );

  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => upd('photo', reader.result);
    reader.readAsDataURL(file);
  };

  const nameOnly = (v) => v.replace(/[^A-Za-z ]/g, '').replace(/^ +/, '').replace(/ {2,}/g, ' ');
  const wordOnly = (v) => v.replace(/[^A-Za-z]/g, '');

  const deptOpts = departments.map((d) => ({ value: d.id, label: d.name }));
  const desigOpts = designations.map((d) => ({ value: d.id, label: d.name }));
  const secondaryOpts = desigOpts.filter((d) => d.value !== form.designationId);
  const shiftOpts = shifts.map((s) => ({ value: s.name, label: s.name }));

  const monthly = form.annualSalary && !errors.annualSalary ? Number(form.annualSalary) / 12 : null;

  /* -------------------------- card + review ---------------------------- */
  const labelOf = (opts, value) => opts.find((o) => o.value === value)?.label || '';
  const confirmationDate = confirmationDateFor(form.joiningDate, form.probationPolicy);

  const requiredKeys = [
    'firstName', 'lastName', 'displayName', 'phone', 'email', 'employeeCode',
    'legalEntity', 'businessUnit', 'departmentId', 'location', 'joiningDate', 'shift', 'weeklyOff',
    'dob', 'gender', 'ecName', 'ecRelation', 'ecPhone', 'designationId', 'workerType',
    'probationPolicy', 'noticePeriod', 'workMode', 'loginRole',
  ];
  const filled = requiredKeys.filter((k) => !errors[k]).length;

  const departmentName = labelOf(deptOpts, form.departmentId);
  const designationName = labelOf(desigOpts, form.designationId);

  const review = [
    ['Basic Details', [
      ['Name', [form.firstName, form.middleName, form.lastName].filter(Boolean).join(' ')],
      ['Display Name', form.displayName],
      ['Phone', form.phone && `${country.code} ${form.phone}`],
      ['Email', form.email],
      ['Date of Birth', form.dob], ['Gender', form.gender],
      ['Emergency Contact', [form.ecName, form.ecRelation, form.ecPhone].filter(Boolean).join(', ')],
    ]],
    ['Job Details', [
      ['Employee Number', form.employeeCode], ['Joining Date', form.joiningDate],
      ['Job Title', designationName], ['Secondary Job Title', labelOf(desigOpts, form.secondaryJobTitle)],
      ['Employment Type', form.workerType], ['Time Type', form.timeType],
      ['Probation Policy', form.probationPolicy], ['Confirmation Date', confirmationDate],
      ['Notice Period', form.noticePeriod], ['Legal Entity', form.legalEntity],
      ['Business Unit', form.businessUnit], ['Department', departmentName],
      ['Location', form.location], ['Cost Center', form.costCenter],
      ['Reporting Manager', labelOf(managers, form.reportingManager)],
      ['Dotted Line Manager', labelOf(managers, form.dottedLineManager)],
    ]],
    ['Work Details', [
      ['Work Mode', form.workMode], ['Login Role', form.loginRole],
      ['Login Invite', form.inviteToLogin ? 'Yes' : 'No'], ['Onboarding Flow', form.onboardingFlow],
      ['Leave Plan', form.leavePlan], ['Shift', form.shift], ['Holiday List', form.holidayList],
      ['Attendance Capture', form.attendanceCaptureScheme], ['Penalisation Policy', form.attendancePenalisationPolicy],
      ['Attendance Number', form.attendanceNumber], ['Weekly Off', form.weeklyOff.join(', ')],
      ['Expense Policy', form.expensePolicy], ['Overtime Policy', form.overtimePolicy],
    ]],
    ['Compensation', skipPay ? [['Status', 'Skipped']] : [
      ['Pay Group', form.payGroup], ['Salary Structure', form.salaryStructure],
      ['Annual Salary', form.annualSalary && `₹ ${form.annualSalary}`],
      ['Pay Band', form.payBand], ['Pay Grade', form.payGrade],
      ['Statutory', ['pf', 'esi', 'pt', 'lwf'].filter((k) => form[k]).map((k) => k.toUpperCase()).join(', ')],
    ]],
  ];

  /* -------------------------------- UI --------------------------------- */
  return (
    <div className="w-full animate-fade-in font-sans pb-12 space-y-5" style={THEME_VARS}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&display=swap');
        .font-display { font-family: 'Bricolage Grotesque', sans-serif; }
      `}</style>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/employee/on-job')}
          className="w-11 h-11 flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
          aria-label="Back to employee list"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Add Employee</h1>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <IdCard
          photo={form.photo}
          onPhoto={pickPhoto}
          name={form.displayName || 'New employee'}
          initials={((form.firstName[0] || '') + (form.lastName[0] || '')).toUpperCase() || '+'}
          roleLine={[designationName].filter(Boolean).join(' · ') || 'Designation'}
          rows={[
            ['Employee No.', form.employeeCode], ['Joining', form.joiningDate],
            ['Type', form.workerType], ['Location', form.location], ['Shift', form.shift],
          ]}
          filled={filled}
          total={requiredKeys.length}
        />

        <div className="flex-1 min-w-0 w-full space-y-4">
          <Stepper current={step} onJump={setStep} isValid={stepValid} />

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (step === 3) setSkipPay(false);
              if (step < STEPS.length - 1) goNext();
              else submit(skipPay);
            }}
            className="space-y-4"
          >
            {step === 3 && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Optional. You can set this later from Employee Profile &gt; Finances.
              </p>
            )}

            {formError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {formError}
              </div>
            )}

            {/* ============================ STEP 1 ============================ */}
            {step === 0 && (
              <div className="space-y-4">
                <Section title="Personal">
                  {text('firstName', 'First Name', { required: true, transform: wordOnly, maxLength: 30, autoComplete: 'given-name' })}
                  {text('middleName', 'Middle Name', { transform: wordOnly, maxLength: 30, autoComplete: 'additional-name' })}
                  {text('lastName', 'Last Name', { required: true, transform: nameOnly, maxLength: 30, autoComplete: 'family-name' })}

                  <Field label="Display Name" required error={showErr('displayName')} help="Auto-filled from first and last name. You can edit it.">
                    <input
                      type="text"
                      value={form.displayName}
                      maxLength={60}
                      onChange={(e) => {
                        setDisplayEdited(true);
                        upd('displayName', nameOnly(e.target.value));
                      }}
                      onBlur={() => touch('displayName')}
                      className={`${fieldBase} ${showErr('displayName') ? errBorder : okBorder}`}
                    />
                  </Field>

                  <Field label="Phone Number" required error={showErr('phone')}>
                    <div
                      className={`flex items-center h-11 rounded-xl border bg-white dark:bg-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-[var(--ae-soft)] focus-within:border-[var(--ae)] ${showErr('phone') ? errBorder : okBorder
                        }`}
                    >
                      <div className="flex items-center px-3 py-2 border-r border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 shrink-0">
                        <select
                          value={form.countryIso}
                          onChange={(e) => {
                            upd('countryIso', e.target.value);
                            upd('phone', '');
                          }}
                          className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                        >
                          {COUNTRIES.map((c) => (
                            <option key={c.iso} value={c.iso} className="dark:bg-slate-800">
                              {c.flag} {c.code} {c.country}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={form.phone}
                        onChange={(e) => upd('phone', e.target.value.replace(/\D/g, '').slice(0, country.max))}
                        onBlur={() => touch('phone')}
                        autoComplete="tel-national"
                        className="w-full px-3.5 py-2.5 text-xs text-slate-800 dark:text-white bg-transparent outline-none"
                      />
                    </div>
                  </Field>

                  {text('email', 'Email Address', {
                    required: true,
                    type: 'email',
                    autoComplete: 'email',
                    transform: (v) => v.replace(/\s/g, ''),
                  })}
                  {text('dob', 'Date of Birth', { required: true, type: 'date' })}
                  {chips('gender', 'Gender', ['Male', 'Female', 'Other'])}
                </Section>

                <Section title="Emergency Contact">
                  {text('ecName', 'Contact Name', { required: true, maxLength: 60 })}
                  {select('ecRelation', 'Relationship', ['Parent', 'Spouse', 'Sibling', 'Friend', 'Other'], { required: true })}
                  {text('ecPhone', 'Contact Phone', {
                    required: true,
                    type: 'tel',
                    inputMode: 'numeric',
                    transform: (v) => v.replace(/\D/g, '').slice(0, 10),
                  })}
                </Section>
              </div>
            )}

            {/* ============================ STEP 2 ============================ */}
            {step === 1 && (
              <div className="space-y-4">
                <Section title="Job Details">
                  <Field label="Employee Number" required error={showErr('employeeCode')}>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={form.employeeCode}
                        onChange={(e) => upd('employeeCode', e.target.value)}
                        onBlur={() => touch('employeeCode')}
                        className={`${fieldBase} pr-10 font-mono ${showErr('employeeCode') ? errBorder : okBorder}`}
                      />
                      <button
                        type="button"
                        onClick={fetchUniqueCode}
                        title="Generate new unique code"
                        className="absolute right-3 text-slate-500 hover:text-slate-800 dark:hover:text-white transition"
                      >
                        <Settings size={16} />
                      </button>
                    </div>
                  </Field>
                  {text('joiningDate', 'Joining Date', { required: true, type: 'date' })}
                  {select('designationId', 'Job Title', desigOpts, { required: true })}
                  {select('secondaryJobTitle', 'Secondary Job Title', secondaryOpts)}
                  {select('workerType', 'Employment Type', OPTIONS.workerType, { required: true })}
                  {select('timeType', 'Time Type', OPTIONS.timeType)}
                  {select('probationPolicy', 'Probation Policy', OPTIONS.probationPolicy, {
                    required: true,
                    help: confirmationDate ? `Confirmation date: ${confirmationDate}` : undefined,
                  })}
                  {select('noticePeriod', 'Notice Period', OPTIONS.noticePeriod, { required: true })}
                </Section>

                <Section title="Organization">
                  {select('legalEntity', 'Legal Entity', OPTIONS.legalEntity, { required: true })}
                  {select('businessUnit', 'Business Unit', OPTIONS.businessUnit, { required: true })}
                  {select('departmentId', 'Department', deptOpts, {
                    required: true,
                    onChange: () => upd('designationId', ''),
                  })}
                  {select('location', 'Location', OPTIONS.location, { required: true })}
                  {select('costCenter', 'Cost Center', OPTIONS.costCenter)}
                  {select('reportingManager', 'Reporting Manager', managers, {
                    placeholder: managers.length ? 'Select' : 'No employees found',
                  })}
                  {select(
                    'dottedLineManager',
                    'Dotted Line Manager',
                    managers.filter((m) => m.value !== form.reportingManager),
                    { placeholder: managers.length ? 'Select' : 'No employees found' }
                  )}
                </Section>
              </div>
            )}

            {/* ============================ STEP 3 ============================ */}
            {step === 2 && (
              <div className="space-y-4">
                <Section title="Onboarding">
                  <div className="sm:col-span-2 xl:col-span-3">
                    <Toggle
                      checked={form.inviteToLogin}
                      onChange={(v) => upd('inviteToLogin', v)}
                      label="Invite employee to log in"
                      help="A login invitation is sent to the email entered in Basic Details."
                    />
                  </div>
                  {select('onboardingFlow', 'Onboarding Flow', OPTIONS.onboardingFlow)}
                  {select('loginRole', 'Login Role', ['Employee', 'Manager', 'HR Admin'], { required: true })}
                </Section>

                <Section title="Time & Attendance">
                  {chips('workMode', 'Work Mode', ['Office', 'Hybrid', 'Remote'])}
                  {select('leavePlan', 'Leave Plan', OPTIONS.leavePlan)}
                  {select('shift', 'Shift', shiftOpts, { required: true })}
                  {select('holidayList', 'Holiday List', OPTIONS.holidayList)}
                  {select('attendanceCaptureScheme', 'Attendance Capture Scheme', OPTIONS.attendanceCaptureScheme)}
                  {select('attendancePenalisationPolicy', 'Attendance Penalisation Policy', OPTIONS.attendancePenalisationPolicy)}
                  {text('attendanceNumber', 'Attendance Number', { maxLength: 20, mono: true })}

                  <Field label="Weekly Off" required error={showErr('weeklyOff')} span>
                    <div className="flex flex-wrap gap-2">
                      {WEEK_DAYS.map((d) => {
                        const on = form.weeklyOff.includes(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              upd('weeklyOff', on ? form.weeklyOff.filter((x) => x !== d) : [...form.weeklyOff, d]);
                              touch('weeklyOff');
                            }}
                            className={`h-11 min-w-[52px] px-4 rounded-full border text-xs font-semibold transition ${on
                              ? 'bg-[var(--ae)] border-[var(--ae)] text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[var(--ae)]'
                              }`}
                          >
                            {d}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                </Section>

                <Section title="Policies">
                  {select('expensePolicy', 'Expense Policy', OPTIONS.expensePolicy)}
                  {select('overtimePolicy', 'Overtime Policy', OPTIONS.overtimePolicy)}
                </Section>
              </div>
            )}

            {/* ============================ STEP 4 ============================ */}
            {step === 3 && (
              <div className="space-y-4">
                <Section title="Pay Details">
                  {select('payGroup', 'Pay Group', OPTIONS.payGroup)}
                  {select('salaryStructure', 'Salary Structure', OPTIONS.salaryStructure)}

                  <Field
                    label="Annual Salary"
                    error={showErr('annualSalary')}
                    help={monthly ? `Monthly: ₹ ${monthly.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : undefined}
                  >
                    <div
                      className={`flex items-center h-11 rounded-xl border bg-white dark:bg-slate-800 overflow-hidden focus-within:ring-2 focus-within:ring-[var(--ae-soft)] focus-within:border-[var(--ae)] ${showErr('annualSalary') ? errBorder : okBorder
                        }`}
                    >
                      <span className="px-3 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 border-r border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                        ₹
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={form.annualSalary}
                        onChange={(e) => upd('annualSalary', e.target.value.replace(/[^\d.]/g, ''))}
                        onBlur={() => touch('annualSalary')}
                        className="w-full px-3.5 py-2.5 text-xs text-slate-800 dark:text-white bg-transparent outline-none"
                      />
                    </div>
                  </Field>

                  <div className="hidden sm:block xl:hidden" />
                  {select('payBand', 'Pay Band', OPTIONS.payBand)}
                  {select('payGrade', 'Pay Grade', OPTIONS.payGrade)}
                </Section>

                <section className="bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Statutory Settings
                  </h3>
                  <div className="space-y-4">
                    <Toggle checked={form.pf} onChange={(v) => upd('pf', v)} label="Provident Fund (PF)" />
                    <Toggle checked={form.esi} onChange={(v) => upd('esi', v)} label="Employee State Insurance (ESI)" />
                    <Toggle checked={form.pt} onChange={(v) => upd('pt', v)} label="Professional Tax (PT)" />
                    <Toggle checked={form.lwf} onChange={(v) => upd('lwf', v)} label="Labour Welfare Fund (LWF)" />
                  </div>
                </section>
              </div>
            )}

            {step === 4 && review.map(([title, rows], i) => (
              <section key={title} className="bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    className="h-11 px-5 rounded-full border border-[var(--ae)] text-[var(--ae)] dark:text-slate-100 text-xs font-semibold"
                  >
                    Edit
                  </button>
                </div>
                <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {rows.map(([k, v]) => (
                    <div key={k} className="min-w-0">
                      <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
                      <dd className="text-sm font-semibold text-slate-800 dark:text-white break-words">{v || '—'}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}

            {/* ============================ Buttons =========================== */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                disabled={step === 0 || submitting}
                className="h-12 px-6 rounded-full border border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-200 disabled:opacity-40"
              >
                Back
              </button>

              <div className="flex items-center gap-3">
                {step === 3 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSkipPay(true);
                      setStep(4);
                    }}
                    className="h-12 px-3 text-sm font-semibold text-[var(--ae)] dark:text-slate-100"
                  >
                    Skip this step
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-12 px-8 rounded-full bg-[var(--ae)] hover:opacity-90 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-2"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>{step === STEPS.length - 1 ? 'Add Employee' : 'Continue'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}