import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import EducationResourcePanel from '../../components/education/EducationResourcePanel';
import { educationApi } from '../../api/educationApi';
import { getApiErrorMessage } from '../../utils/apiError';
import { PageHeader } from '../../components/ui';
import { Navigate } from 'react-router-dom';

const COMMON_TABS = [
  { key: 'campuses', label: 'Campuses' },
  { key: 'years', label: 'Academic years' },
];
const SCHOOL_TABS = [
  { key: 'classes', label: 'Classes' },
  { key: 'sections', label: 'Sections' },
  { key: 'subjects', label: 'Subjects' },
];
const COLLEGE_TABS = [
  { key: 'departments', label: 'Departments' },
  { key: 'programs', label: 'Programs' },
  { key: 'subjects', label: 'Subjects' },
];

export default function EducationSetupPage() {
  const user = useSelector((state) => state.auth.user);
  const tenant = user?.tenant;
  const role = user?.role;
  const canManageInstitution = ['SUPER_ADMIN', 'INSTITUTION_ADMIN', 'PRINCIPAL'].includes(role);
  const canManageCurriculum = canManageInstitution || (tenant?.type === 'COLLEGE' && role === 'HOD');
  const unauthorizedHod = role === 'HOD' && tenant?.type !== 'COLLEGE';
  const school = tenant?.type === 'SCHOOL';
  const tabs = useMemo(() => [...COMMON_TABS, ...(school ? SCHOOL_TABS : COLLEGE_TABS)], [school]);
  const [active, setActive] = useState('campuses');
  const [options, setOptions] = useState({ campuses: [], years: [], classes: [], faculty: [], departments: [], programs: [] });
  const [optionsError, setOptionsError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!tabs.some((tab) => tab.key === active)) setActive(tabs[0].key);
  }, [tabs, active]);

  useEffect(() => {
    let activeRequest = true;
    const requests = [
      educationApi.list('/campuses', { page: 1, limit: 100 }),
      educationApi.list('/academic-years', { page: 1, limit: 100 }),
      school ? educationApi.list('/school/classes', { page: 1, limit: 100 }) : Promise.resolve({ data: { data: [] } }),
      canManageInstitution ? educationApi.list('/faculty', { page: 1, limit: 100 }) : Promise.resolve({ data: { data: [] } }),
      school ? Promise.resolve({ data: { data: [] } }) : educationApi.list('/college/departments', { page: 1, limit: 100 }),
      school ? Promise.resolve({ data: { data: [] } }) : educationApi.list('/college/programs', { page: 1, limit: 100 }),
    ];
    Promise.all(requests).then((responses) => {
      if (!activeRequest) return;
      const [campuses, years, classes, faculty, departments, programs] = responses.map((response) => response.data.data || []);
      setOptions({
        campuses: campuses.map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
        years: years.map((item) => ({ value: item._id, label: item.name })),
        classes: classes.map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
        faculty: faculty.map((item) => ({ value: item._id, label: `${item.firstName} ${item.lastName || ''} (${item.facultyCode})` })),
        departments: departments.map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
        programs: programs.map((item) => ({ value: item._id, label: `${item.name} (${item.code})` })),
      });
      setOptionsError('');
    }).catch((err) => { if (activeRequest) setOptionsError(getApiErrorMessage(err, 'Unable to load academic setup options.')); });
    return () => { activeRequest = false; };
  }, [school, refreshKey, canManageInstitution]);

  if (unauthorizedHod) return <Navigate to="/dashboard" replace />;

  const refresh = () => setRefreshKey((value) => value + 1);
  const common = {
    campuses: {
      title: 'Campuses', singularLabel: 'Campus', description: 'Configure institution locations and branches.', resource: '/campuses', canCreate: canManageInstitution,
      fields: [
        { name: 'name', label: 'Campus name', required: true }, { name: 'code', label: 'Campus code', required: true },
        { name: 'campusType', label: 'Campus type', type: 'select', options: [{ value: 'MAIN', label: 'Main campus' }, { value: 'BRANCH', label: 'Branch' }] },
        { name: 'email', label: 'Contact email', type: 'email' }, { name: 'phone', label: 'Contact phone' },
        { name: 'address.city', label: 'City' },
      ],
      transform: (values, editingRow) => ({ name: values.name, code: values.code, campusType: values.campusType || 'MAIN', email: values.email, phone: values.phone, address: { ...(editingRow?.address || {}), city: values['address.city'] || '' } }),
      columns: [{ key: 'name', label: 'Campus' }, { key: 'code', label: 'Code' }, { key: 'campusType', label: 'Type' }, { key: 'address.city', label: 'City' }, { key: 'status', label: 'Status', status: true }],
    },
    years: {
      title: 'Academic years', singularLabel: 'Academic year', description: 'Define academic periods and select the current year.', resource: '/academic-years', canCreate: canManageInstitution,
      fields: [
        { name: 'name', label: 'Display name', required: true, placeholder: '2026–27' }, { name: 'code', label: 'Year code', required: true, placeholder: 'AY2026' },
        { name: 'startDate', label: 'Start date', type: 'date', required: true }, { name: 'endDate', label: 'End date', type: 'date', required: true },
        { name: 'description', label: 'Description' },
      ],
      columns: [{ key: 'name', label: 'Academic year' }, { key: 'code', label: 'Code' }, { key: 'startDate', label: 'Start date' }, { key: 'endDate', label: 'End date' }, { key: 'status', label: 'Status', status: true }],
      rowAction: { canShow: () => canManageInstitution, label: (row) => row.status === 'CURRENT' ? 'Current' : 'Set current', disabled: (row) => row.status === 'CURRENT', onClick: async (row) => { await educationApi.setCurrentAcademicYear(row._id); refresh(); } },
    },
  };
  const schoolConfig = {
    classes: {
      title: 'Classes', singularLabel: 'Class', description: 'Create the class or grade structure used by this school.', resource: '/school/classes', canCreate: canManageInstitution,
      fields: [{ name: 'name', label: 'Class name', required: true }, { name: 'code', label: 'Class code', required: true }, { name: 'level', label: 'Level / grade', type: 'number', min: 0, max: 15 }, { name: 'displayOrder', label: 'Display order', type: 'number', min: 0 }],
      columns: [{ key: 'name', label: 'Class' }, { key: 'code', label: 'Code' }, { key: 'level', label: 'Level' }, { key: 'status', label: 'Status', status: true }],
    },
    sections: {
      title: 'Sections', singularLabel: 'Section', description: 'Create campus- and academic-year-specific class sections.', resource: '/school/sections', optionsData: options, canCreate: canManageInstitution,
      fields: [
        { name: 'campus', label: 'Campus', type: 'select', optionsKey: 'campuses', required: true },
        { name: 'academicYear', label: 'Academic year', type: 'select', optionsKey: 'years', required: true },
        { name: 'schoolClass', label: 'Class', type: 'select', optionsKey: 'classes', required: true },
        { name: 'name', label: 'Section name', required: true, placeholder: 'A' },
        { name: 'classTeacher', label: 'Class teacher', type: 'select', optionsKey: 'faculty' },
        { name: 'room', label: 'Room' }, { name: 'capacity', label: 'Capacity', type: 'number', min: 1 },
      ],
      columns: [{ key: 'schoolClass.name', label: 'Class' }, { key: 'name', label: 'Section' }, { key: 'campus.name', label: 'Campus' }, { key: 'academicYear.name', label: 'Year' }, { key: 'classTeacher.firstName', label: 'Teacher' }, { key: 'capacity', label: 'Capacity' }],
    },
    subjects: {
      title: 'Subjects', singularLabel: 'Subject', description: 'Add subjects to school classes and grades.', resource: '/school/subjects', optionsData: options, canCreate: canManageInstitution,
      fields: [
        { name: 'name', label: 'Subject name', required: true },
        { name: 'code', label: 'Subject code', required: true },
        { name: 'schoolClass', label: 'Class', type: 'select', optionsKey: 'classes', required: true },
        { name: 'subjectType', label: 'Subject type', type: 'select', options: [{ value: 'CORE', label: 'Core' }, { value: 'ELECTIVE', label: 'Elective' }, { value: 'OPTIONAL', label: 'Optional' }] },
        { name: 'credits', label: 'Credits', type: 'number', min: 0, max: 30 },
      ],
      columns: [{ key: 'name', label: 'Subject' }, { key: 'code', label: 'Code' }, { key: 'schoolClass.name', label: 'Class' }, { key: 'subjectType', label: 'Type' }, { key: 'credits', label: 'Credits' }, { key: 'status', label: 'Status', status: true }],
    },
  };
  const collegeConfig = {
    departments: {
      title: 'Departments', singularLabel: 'Department', description: 'Create academic departments for college programs.', resource: '/college/departments', optionsData: options, canCreate: canManageInstitution,
      fields: [{ name: 'campus', label: 'Campus', type: 'select', optionsKey: 'campuses', required: true }, { name: 'name', label: 'Department name', required: true }, { name: 'code', label: 'Department code', required: true }, { name: 'description', label: 'Description' }],
      columns: [{ key: 'name', label: 'Department' }, { key: 'code', label: 'Code' }, { key: 'campus.name', label: 'Campus' }, { key: 'status', label: 'Status', status: true }],
    },
    programs: {
      title: 'Programs / Courses', singularLabel: 'Program', description: 'Configure degree programs, awards and semester duration.', resource: '/college/programs', optionsData: options, canCreate: canManageInstitution,
      fields: [{ name: 'campus', label: 'Campus', type: 'select', optionsKey: 'campuses', required: true }, { name: 'department', label: 'Department', type: 'select', optionsKey: 'departments', required: true }, { name: 'name', label: 'Program name', required: true }, { name: 'code', label: 'Program code', required: true }, { name: 'award', label: 'Award / degree', placeholder: 'BCA, B.Tech, MBA…' }, { name: 'durationSemesters', label: 'Semesters', type: 'number', min: 1, max: 20, required: true }],
      columns: [{ key: 'name', label: 'Program' }, { key: 'code', label: 'Code' }, { key: 'department.name', label: 'Department' }, { key: 'durationSemesters', label: 'Semesters' }, { key: 'status', label: 'Status', status: true }],
    },
    subjects: {
      title: 'Subjects', singularLabel: 'Subject', description: 'Add subjects to college programs and semesters.', resource: '/college/subjects', optionsData: options, canCreate: canManageCurriculum,
      fields: [{ name: 'name', label: 'Subject name', required: true }, { name: 'code', label: 'Subject code', required: true }, { name: 'program', label: 'Program', type: 'select', optionsKey: 'programs', required: true }, { name: 'semester', label: 'Semester', type: 'number', min: 1, max: 20, required: true }, { name: 'subjectType', label: 'Subject type', type: 'select', options: [{ value: 'CORE', label: 'Core' }, { value: 'ELECTIVE', label: 'Elective' }, { value: 'OPTIONAL', label: 'Optional' }] }, { name: 'credits', label: 'Credits', type: 'number', min: 0, max: 30 }],
      columns: [{ key: 'name', label: 'Subject' }, { key: 'code', label: 'Code' }, { key: 'program.name', label: 'Program' }, { key: 'semester', label: 'Semester' }, { key: 'credits', label: 'Credits' }, { key: 'status', label: 'Status', status: true }],
    },
  };
  const config = { ...common, ...(school ? schoolConfig : collegeConfig) }[active];

  return (
    <div className="space-y-5">
      <PageHeader title="Academic setup" description="Configure the academic structure used by student records and enrollments." />
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800" role="tablist" aria-label="Academic setup sections">
        {tabs.map((tab) => <button key={tab.key} type="button" role="tab" aria-selected={active === tab.key} onClick={() => setActive(tab.key)} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${active === tab.key ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{tab.label}</button>)}
      </div>
      {optionsError && <p className="text-sm text-rose-600" role="alert">{optionsError}</p>}
      {config && <EducationResourcePanel key={`${active}-${refreshKey}`} {...config} editable={active === 'subjects' && !school ? canManageCurriculum : canManageInstitution} optionsData={config.optionsData || options} onCreated={refresh} />}
    </div>
  );
}
