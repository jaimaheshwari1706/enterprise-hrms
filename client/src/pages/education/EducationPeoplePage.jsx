import { useEffect, useState } from 'react';
import EducationResourcePanel from '../../components/education/EducationResourcePanel';
import { educationApi } from '../../api/educationApi';
import { getApiErrorMessage } from '../../utils/apiError';
import { useSelector } from 'react-redux';

export default function EducationPeoplePage({ kind }) {
  const user = useSelector((state) => state.auth.user);
  const tenant = user?.tenant;
  const canManagePeople = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'].includes(user?.role);
  const [optionsData, setOptionsData] = useState({ campuses: [], departments: [] });
  const [optionsError, setOptionsError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      educationApi.list('/campuses', { page: 1, limit: 100, status: 'ACTIVE' }),
      tenant?.type === 'COLLEGE' ? educationApi.list('/college/departments', { page: 1, limit: 100, status: 'ACTIVE' }) : Promise.resolve({ data: { data: [] } }),
    ]).then(([campusResponse, departmentResponse]) => {
      if (!active) return;
      setOptionsData({
        campuses: (campusResponse.data.data || []).map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
        departments: (departmentResponse.data.data || []).map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
      });
    }).catch((err) => { if (active) setOptionsError(getApiErrorMessage(err, 'Unable to load campus options.')); });
    return () => { active = false; };
  }, [tenant?.type]);

  if (kind === 'students') {
    return <div className="space-y-3">
      {optionsError && <p className="text-sm text-rose-600" role="alert">{optionsError}</p>}
      <EducationResourcePanel
        title="Students"
        singularLabel="Student"
        description="Manage admissions, student profiles and guardian contact information."
        resource="/students"
        optionsData={optionsData}
        fields={[
          { name: 'admissionNo', label: 'Admission number', required: true },
          { name: 'firstName', label: 'First name', required: true },
          { name: 'lastName', label: 'Last name' },
          { name: 'email', label: 'Email', type: 'email' },
          { name: 'phone', label: 'Phone' },
          { name: 'gender', label: 'Gender', type: 'select', options: [{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }, { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' }] },
          { name: 'dateOfBirth', label: 'Date of birth', type: 'date' },
          { name: 'admissionDate', label: 'Admission date', type: 'date', required: true },
          { name: 'campus', label: 'Campus', type: 'select', optionsKey: 'campuses', required: true },
          { name: 'guardianName', label: 'Parent / guardian name' },
          { name: 'guardianRelationship', label: 'Relationship', type: 'select', options: [{ value: 'FATHER', label: 'Father' }, { value: 'MOTHER', label: 'Mother' }, { value: 'GUARDIAN', label: 'Guardian' }, { value: 'OTHER', label: 'Other' }] },
          { name: 'guardianPhone', label: 'Guardian phone' },
          { name: 'guardianEmail', label: 'Guardian email', type: 'email' },
        ]}
        transform={(values) => {
          const payload = { ...values, guardian: { name: values.guardianName || '', relationship: values.guardianRelationship || 'GUARDIAN', phone: values.guardianPhone || '', email: values.guardianEmail || '' } };
          delete payload.guardianName; delete payload.guardianRelationship; delete payload.guardianPhone; delete payload.guardianEmail;
          return payload;
        }}
        columns={[{ key: 'admissionNo', label: 'Admission No.' }, { key: 'fullName', label: 'Student' }, { key: 'campus.name', label: 'Campus' }, { key: 'phone', label: 'Phone' }, { key: 'status', label: 'Status', status: true }]}
        emptyMessage="No students found. Add the first student to begin admissions."
        canCreate={canManagePeople}
        editable={canManagePeople}
        prepareEditValues={(row) => ({ ...row, guardianName: row.guardian?.name || '', guardianRelationship: row.guardian?.relationship || 'GUARDIAN', guardianPhone: row.guardian?.phone || '', guardianEmail: row.guardian?.email || '' })}
        rowAction={{
          canShow: (row) => ['ACTIVE', 'INACTIVE'].includes(row.status),
          label: (row) => row.status === 'ACTIVE' ? 'Deactivate' : 'Activate',
          onClick: (row) => educationApi.updateStatus('/students', row._id, row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'),
        }}
      />
    </div>;
  }

  return <div className="space-y-3">
    {optionsError && <p className="text-sm text-rose-600" role="alert">{optionsError}</p>}
    <EducationResourcePanel
      title="Faculty"
      singularLabel="Faculty member"
      description="Manage faculty profiles, campus assignment and academic department mapping."
      resource="/faculty"
      optionsData={optionsData}
      fields={[
        { name: 'facultyCode', label: 'Faculty code', required: true },
        { name: 'firstName', label: 'First name', required: true },
        { name: 'lastName', label: 'Last name' },
        { name: 'email', label: 'Email', type: 'email' },
        { name: 'phone', label: 'Phone' },
        { name: 'designation', label: 'Designation' },
        { name: 'joiningDate', label: 'Joining date', type: 'date', required: true },
        { name: 'campus', label: 'Campus', type: 'select', optionsKey: 'campuses', required: true },
        ...(tenant?.type === 'COLLEGE' ? [{ name: 'department', label: 'Department', type: 'select', optionsKey: 'departments', required: true }] : []),
      ]}
      columns={[{ key: 'facultyCode', label: 'Faculty code' }, { key: 'fullName', label: 'Faculty member' }, { key: 'designation', label: 'Designation' }, { key: 'campus.name', label: 'Campus' }, { key: 'department.name', label: 'Department' }, { key: 'status', label: 'Status', status: true }]}
      emptyMessage="No faculty records found. Add your first faculty member."
      canCreate={canManagePeople}
      editable={canManagePeople}
      rowAction={{
        canShow: (row) => ['ACTIVE', 'INACTIVE'].includes(row.status),
        label: (row) => row.status === 'ACTIVE' ? 'Deactivate' : 'Activate',
        onClick: (row) => educationApi.updateStatus('/faculty', row._id, row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'),
      }}
    />
  </div>;
}
