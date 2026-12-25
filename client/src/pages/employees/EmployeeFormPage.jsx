import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, Upload, UserPlus } from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { departmentApi } from '../../api/departmentApi';
import { designationApi } from '../../api/designationApi';
import { shiftApi } from '../../api/shiftApi';
import { useToast } from '../../hooks/useToast';
import { useApiQuery } from '../../hooks/useApiQuery';
import { Avatar, Button, Input, Select, FormField, Card, CardHeader, PageHeader, FormSkeleton, Alert, ErrorState, EmployeePicker } from '../../components/ui';
import { getApiErrorMessage, getApiFieldErrors } from '../../utils/apiError';
import { fullName, todayInputValue } from '../../utils/format';

const schema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().max(30).optional(),
  dob: z.string().optional(),
  gender: z.enum(['Male', 'Female', 'Other']),
  joiningDate: z.string().min(1, 'Joining date is required'),
  confirmationDate: z.string().optional(),
  department: z.string().min(1, 'Department is required'),
  designation: z.string().min(1, 'Designation is required'),
  shift: z.string().trim().max(100).optional(),
  manager: z.string().optional(),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract', 'Intern']),
  status: z.enum(['active', 'notice', 'inactive']).optional(),
  noticePeriod: z.string().trim().max(50).optional(),
  exitDate: z.string().optional(),
  role: z.enum(['EMPLOYEE', 'MANAGER', 'HR_ADMIN']).optional(),
  addressLine1: z.string().trim().max(200).optional(),
  addressCity: z.string().trim().max(100).optional(),
  addressState: z.string().trim().max(100).optional(),
  addressCountry: z.string().trim().max(100).optional(),
  addressZip: z.string().trim().max(20).optional(),
});

const FIELD_MAP = {
  'address.line1': 'addressLine1',
  'address.city': 'addressCity',
  'address.state': 'addressState',
  'address.country': 'addressCountry',
  'address.zip': 'addressZip',
};

export default function EmployeeFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const fileInputRef = useRef(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    setError,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      gender: 'Other',
      employmentType: 'Full-Time',
      status: 'active',
      role: 'EMPLOYEE',
      joiningDate: isEdit ? '' : todayInputValue(),
    },
  });

  const selectedDepartment = watch('department');

  const departments = useApiQuery((signal) => departmentApi.getAllDepartment({ signal }), []);
  const shifts = useApiQuery((signal) => shiftApi.getAllShift({ signal }), []);
  const designations = useApiQuery(
    (signal) => designationApi.getAllDesignation(selectedDepartment ? { department: selectedDepartment } : {}, { signal }),
    [selectedDepartment],
    { enabled: Boolean(selectedDepartment) }
  );
  const employee = useApiQuery((signal) => employeeApi.get(id, { signal }), [id], { enabled: isEdit });

  // Populate the form once the record arrives.
  useEffect(() => {
    if (!isEdit || !employee.data) return;
    const emp = employee.data;
    setPhotoPreview(emp.profileImageUrl || (emp.imageName !== '-' ? emp.imageName : '') || '');
    reset({
      firstName: emp.firstName || '',
      lastName: emp.lastName || '',
      email: emp.email || '',
      phone: emp.phone || '',
      dob: emp.dob ? String(emp.dob).slice(0, 10) : '',
      gender: emp.gender || 'Other',
      joiningDate: emp.joiningDate ? String(emp.joiningDate).slice(0, 10) : '',
      confirmationDate: emp.confirmationDate ? String(emp.confirmationDate).slice(0, 10) : '',
      department: emp.department?._id || emp.department || '',
      designation: emp.designation?._id || emp.designation || '',
      shift: emp.shift && emp.shift !== '-' ? emp.shift : '',
      manager: emp.manager?._id || emp.manager || '',
      employmentType: emp.employmentType || 'Full-Time',
      status: emp.status || 'active',
      noticePeriod: emp.noticePeriod && emp.noticePeriod !== '-' ? emp.noticePeriod : '',
      exitDate: emp.exitDate ? String(emp.exitDate).slice(0, 10) : '',
      addressLine1: emp.address?.line1 || '',
      addressCity: emp.address?.city || '',
      addressState: emp.address?.state || '',
      addressCountry: emp.address?.country || '',
      addressZip: emp.address?.zip || '',
    });
  }, [isEdit, employee.data, reset]);

  // Re-apply designation value once options finish loading (prevents blank select).
  useEffect(() => {
    const desigList = Array.isArray(designations.data) ? designations.data : designations.data?.items || [];
    if (!desigList.length) return;
    const current = watch('designation');
    if (current && desigList.some((d) => d._id === current)) {
      setValue('designation', current, { shouldDirty: false });
    }
  }, [designations.data, setValue, watch]);

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const onSubmit = async (values) => {
    setSubmitting(true);
    setServerError(null);
    const payload = {
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: values.phone || '',
      dob: values.dob || '',
      gender: values.gender,
      joiningDate: values.joiningDate,
      confirmationDate: values.confirmationDate || '',
      department: values.department,
      designation: values.designation,
      shift: values.shift || 'Trial Shift',
      manager: values.manager || null,
      employmentType: values.employmentType,
      noticePeriod: values.noticePeriod || '',
      ...(isEdit ? { status: values.status || 'active', exitDate: values.exitDate || '' } : {}),
      address: {
        line1: values.addressLine1 || '',
        city: values.addressCity || '',
        state: values.addressState || '',
        country: values.addressCountry || '',
        zip: values.addressZip || '',
      },
    };

    try {
      if (isEdit) {
        await employeeApi.update(id, payload);
        if (photoFile) {
          await employeeApi.uploadProfileImage(id, photoFile);
        }
        showToast('Employee updated successfully');
        navigate(`/employees/${id}`);
      } else {
        const res = await employeeApi.create({ ...payload, role: values.role });
        const raw = res.data?.data;
        const created = Array.isArray(raw) ? raw[0] : raw;
        const createdId = created?._id || created?.id;
        if (photoFile && createdId) {
          await employeeApi.uploadProfileImage(createdId, photoFile);
        }
        showToast({ title: 'Employee created', message: 'A login was provisioned and the temporary password has been sent by email.' });
        navigate(`/employees/${createdId}`);
      }
    } catch (err) {
      const fieldErrors = getApiFieldErrors(err);
      let mapped = false;
      for (const [field, message] of Object.entries(fieldErrors)) {
        const name = FIELD_MAP[field] || field;
        if (name in values) {
          setError(name, { type: 'server', message });
          mapped = true;
        }
      }
      setServerError(mapped ? 'Please fix the highlighted fields.' : getApiErrorMessage(err));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const title = isEdit ? (employee.data ? `Edit ${fullName(employee.data)}` : 'Edit employee') : 'Add employee';
  const breadcrumb = [{ label: 'Employees', to: '/employees' }, ...(isEdit && employee.data ? [{ label: fullName(employee.data), to: `/employees/${id}` }] : []), { label: isEdit ? 'Edit' : 'New' }];

  if (isEdit && employee.status === 'loading') {
    return (
      <div className="max-w-3xl">
        <PageHeader title="Edit employee" breadcrumb={breadcrumb} />
        <FormSkeleton />
      </div>
    );
  }
  if (isEdit && employee.status === 'error') {
    return (
      <div className="max-w-3xl">
        <PageHeader title="Edit employee" breadcrumb={breadcrumb} />
        <Card>
          <ErrorState message={employee.error} onRetry={employee.refetch} />
        </Card>
      </div>
    );
  }

  const departmentOptions = Array.isArray(departments.data) ? departments.data : departments.data?.items || [];
  const designationOptions = Array.isArray(designations.data) ? designations.data : designations.data?.items || [];
  const shiftOptions = Array.isArray(shifts.data) ? shifts.data : shifts.data?.items || [];

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={title}
        breadcrumb={breadcrumb}
        description={isEdit ? "Update this employee's information. Changing the email also updates their login." : 'A login is created automatically and the temporary password is emailed to the employee.'}
      />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {serverError && <Alert tone="danger">{serverError}</Alert>}

        <Card>
          <CardHeader title="Personal information" />
          <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center dark:border-slate-800">
            <Avatar src={photoPreview} name={`${watch('firstName') || ''} ${watch('lastName') || ''}`.trim() || 'Employee'} size={64} />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Profile photo</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">JPG, PNG, or WEBP up to 2 MB</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Upload size={13} />
                {photoPreview ? 'Change photo' : 'Upload photo'}
              </button>
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoSelect} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <FormField label="First name" required error={errors.firstName?.message}>
              <Input autoComplete="given-name" autoFocus={!isEdit} {...register('firstName')} />
            </FormField>
            <FormField label="Last name" required error={errors.lastName?.message}>
              <Input autoComplete="family-name" {...register('lastName')} />
            </FormField>
            <FormField label="Work email" required error={errors.email?.message} hint={isEdit ? undefined : 'Used to sign in'}>
              <Input type="email" autoComplete="email" placeholder="name@company.com" {...register('email')} />
            </FormField>
            <FormField label="Phone" error={errors.phone?.message}>
              <Input type="tel" autoComplete="tel" {...register('phone')} />
            </FormField>
            <FormField label="Date of birth" error={errors.dob?.message}>
              <Input type="date" max={todayInputValue()} {...register('dob')} />
            </FormField>
            <FormField label="Gender">
              <Select {...register('gender')}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other / prefer not to say</option>
              </Select>
            </FormField>
          </div>
        </Card>

        <Card>
          <CardHeader title="Job information" />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <FormField label="Joining date" required error={errors.joiningDate?.message}>
              <Input type="date" {...register('joiningDate')} />
            </FormField>
            <FormField label="Confirmation date" error={errors.confirmationDate?.message} hint="Future date marks employee On Probation">
              <Input type="date" {...register('confirmationDate')} />
            </FormField>
            <FormField label="Employment type" required>
              <Select {...register('employmentType')}>
                <option value="Full-Time">Full-time</option>
                <option value="Part-Time">Part-time</option>
                <option value="Contract">Contract</option>
                <option value="Intern">Intern</option>
              </Select>
            </FormField>
            <FormField label="Shift" error={errors.shift?.message}>
              <Select {...register('shift')}>
                <option value="">Select shift</option>
                {shiftOptions.map((s) => (
                  <option key={s._id || s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Department" required error={errors.department?.message}>
              <Select {...register('department')}>
                <option value="">Select department</option>
                {departmentOptions.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField
              label="Designation"
              required
              error={errors.designation?.message}
              hint={selectedDepartment && designations.status === 'ready' && designationOptions.length === 0 ? 'This department has no active designations yet.' : undefined}
            >
              <Select {...register('designation')} disabled={!selectedDepartment || designations.isFetching}>
                <option value="">{!selectedDepartment ? 'Select a department first' : designations.isFetching ? 'Loading…' : 'Select designation'}</option>
                {designationOptions.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Notice period" error={errors.noticePeriod?.message}>
              <Select {...register('noticePeriod')}>
                <option value="">Not set</option>
                <option value="15 Days">15 Days</option>
                <option value="30 Days">30 Days</option>
                <option value="60 Days">60 Days</option>
                <option value="90 Days">90 Days</option>
              </Select>
            </FormField>
            {isEdit && (
              <>
                <FormField label="Employment status" error={errors.status?.message}>
                  <Select {...register('status')}>
                    <option value="active">Active (On Job / Probation)</option>
                    <option value="notice">On Notice Period</option>
                    <option value="inactive">Inactive</option>
                  </Select>
                </FormField>
                <FormField label="Exit / Last working date" error={errors.exitDate?.message} hint="Future date marks employee On Notice Period">
                  <Input type="date" {...register('exitDate')} />
                </FormField>
              </>
            )}
            <FormField label="Reports to" error={errors.manager?.message} hint="Their manager approves leave requests; leave empty and HR approves instead">
              <EmployeePicker
                value={watch('manager') || ''}
                selected={isEdit ? employee.data?.manager : null}
                exclude={id ? [id] : []}
                emptyLabel="No manager"
                onChange={(managerId) => setValue('manager', managerId, { shouldDirty: true, shouldValidate: true })}
              />
            </FormField>
            {!isEdit && (
              <FormField label="Account role" required hint="Controls what they can see and do">
                <Select {...register('role')}>
                  <option value="EMPLOYEE">Employee</option>
                  <option value="MANAGER">Manager</option>
                  <option value="HR_ADMIN">HR Admin</option>
                </Select>
              </FormField>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Address" description="Optional" />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <FormField label="Address line 1" className="sm:col-span-2" error={errors.addressLine1?.message}>
              <Input autoComplete="address-line1" {...register('addressLine1')} />
            </FormField>
            <FormField label="City" error={errors.addressCity?.message}>
              <Input autoComplete="address-level2" {...register('addressCity')} />
            </FormField>
            <FormField label="State" error={errors.addressState?.message}>
              <Input autoComplete="address-level1" {...register('addressState')} />
            </FormField>
            <FormField label="Country" error={errors.addressCountry?.message}>
              <Input autoComplete="country-name" {...register('addressCountry')} />
            </FormField>
            <FormField label="ZIP / Postal code" error={errors.addressZip?.message}>
              <Input autoComplete="postal-code" {...register('addressZip')} />
            </FormField>
          </div>
        </Card>

        <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 dark:border-slate-800 dark:bg-slate-950/95">
          <Button variant="secondary" type="button" onClick={() => navigate(isEdit ? `/employees/${id}` : '/employees')} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting} icon={isEdit ? Save : UserPlus} disabled={isEdit && !isDirty && !photoFile}>
            {isEdit ? 'Save changes' : 'Create employee'}
          </Button>
        </div>
      </form>
    </div>
  );
}
