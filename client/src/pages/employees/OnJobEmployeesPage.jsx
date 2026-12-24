import { useState, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Filter,
  Columns,
  RefreshCw,
  MoreVertical,
  Eye,
  Pencil,
  Power,
  ChevronDown,
} from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { exportApi } from '../../api/exportApi';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { useToast } from '../../hooks/useToast';
import useDebounce from '../../hooks/useDebounce';
import { useApiQuery } from '../../hooks/useApiQuery';
import { fullName } from '../../utils/format';
import { getApiErrorMessage } from '../../utils/apiError';
import { Dropdown, ConfirmDialog } from '../../components/ui';

const date = (d) => {
  if (!d || d === '-') return '';
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? String(d) : dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};
const person = (p) => {
  if (!p || p === '-') return '';
  return typeof p === 'string' ? p : p?.firstName ? `${p.firstName} ${p.lastName || ''}`.trim() : '';
};
const yesNo = (v) => (v === undefined || v === null || v === '-' ? '' : v ? 'Yes' : 'No');
const val = (v) => (v === undefined || v === null || v === '-' ? '' : v);

function EmployeeAvatar({ src, name }) {
  const [failed, setFailed] = useState(false);
  const validSrc = src && src !== '-' && !failed ? src : '';
  return (
    <div className="h-8 w-8 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800 overflow-hidden">
      {validSrc ? (
        <img
          src={validSrc}
          alt={name}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-[11px]">{(name || '?').slice(0, 2).toUpperCase()}</span>
      )}
    </div>
  );
}

/* Add Employee form ke saare fields. Naya column yahan add karein */
const COLUMNS = [
  ['Employee No.', (e) => val(e.employeeCode || e.employeeId)],
  ['Phone', (e) => val(e.mobile || e.phone)],
  ['Email', (e) => val(e.email)],
  ['Date of Birth', (e) => date(e.dob)],
  ['Gender', (e) => val(e.gender)],
  ['Emergency Contact', (e) => val(e.emergencyContactName ?? e.emergencyContact?.name)],
  ['Relationship', (e) => val(e.emergencyContactRelationship ?? e.emergencyContact?.relationship)],
  ['Emergency Phone', (e) => val(e.emergencyContactPhone ?? e.emergencyContact?.phone)],
  ['Joining Date', (e) => date(e.doj || e.joiningDate)],
  ['Confirmation Date', (e) => date(e.doc || e.confirmationDate)],
  ['Department', (e) => val(e.departmentName ?? e.department?.name)],
  ['Designation', (e) => val(e.designationName ?? e.designation?.name)],
  ['Secondary Job Title', (e) => val(e.secondaryJobTitleName ?? e.secondaryJobTitle?.name)],
  ['Employment Type', (e) => val(e.employmentType || e.workerType)],
  ['Time Type', (e) => val(e.timeType)],
  ['Probation Policy', (e) => val(e.probationPolicy)],
  ['Notice Period', (e) => val(e.noticePeriod)],
  ['Legal Entity', (e) => val(e.legalEntity)],
  ['Business Unit', (e) => val(e.businessUnit)],
  ['Location', (e) => val(e.location)],
  ['Cost Center', (e) => val(e.costCenter)],
  ['Reporting Manager', (e) => person(e.reportingTo ?? e.manager)],
  ['Dotted Line Manager', (e) => person(e.dottedLineManager)],
  ['Work Mode', (e) => val(e.workMode)],
  ['Login Role', (e) => val(e.userProfile || e.loginRole)],
  ['Login Invite', (e) => yesNo(e.inviteToLogin)],
  ['Onboarding Flow', (e) => val(e.onboardingFlow)],
  ['Leave Plan', (e) => val(e.leavePlan)],
  ['Shift', (e) => val(e.shiftName || e.shift)],
  ['Weekly Off', (e) => (Array.isArray(e.weeklyOff) ? e.weeklyOff.join(', ') : val(e.weeklyOff))],
  ['Holiday List', (e) => val(e.holidayList)],
  ['Attendance Capture', (e) => val(e.attendanceCaptureScheme)],
  ['Penalisation Policy', (e) => val(e.attendancePenalisationPolicy)],
  ['Attendance Number', (e) => val(e.attendanceNumber)],
  ['Expense Policy', (e) => val(e.expensePolicy)],
  ['Overtime Policy', (e) => val(e.overtimePolicy)],
  ['Pay Group', (e) => val(e.payGroup ?? e.compensation?.payGroup)],
  ['Salary Structure', (e) => val(e.salaryStructure ?? e.compensation?.salaryStructure)],
  ['Annual Salary', (e) => val(e.annualSalary ?? e.compensation?.annualSalary)],
  ['Pay Band', (e) => val(e.payBand ?? e.compensation?.payBand)],
  ['Pay Grade', (e) => val(e.payGrade ?? e.compensation?.payGrade)],
  [
    'Statutory',
    (e) =>
      val(e.statutory) ||
      Object.entries(e.compensation?.statutory || {})
        .filter(([, v]) => v)
        .map(([k]) => k.toUpperCase())
        .join(', '),
  ],
];

// Checkbox + Employee + Action + form columns
const COLUMN_COUNT = COLUMNS.length + 3;

export default function OnJobEmployeesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const canManage = user?.role === 'HR_ADMIN' || user?.role === 'SUPER_ADMIN';

  // Subtabs: 'Active' | 'Inactive' | 'Deleted'
  const [activeTab, setActiveTab] = useState('Active');

  // Search state
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);

  // Selected stage filter dropdown
  const [stageFilter] = useState('All Stages');

  // Action states
  const [exporting, setExporting] = useState(false);
  const [selectedEmployees, setSelectedEmployees] = useState([]);
  const [statusTarget, setStatusTarget] = useState(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  // API Query
  const statusParam = activeTab === 'Active' ? 'active' : activeTab === 'Inactive' ? 'inactive' : undefined;
  const [page, setPage] = useState(1);

  const queryParams = useMemo(
    () => ({ search: debouncedSearch || undefined, status: statusParam, page, limit: 10 }),
    [debouncedSearch, statusParam, page]
  );

  const { data: empData, status: queryStatus, refetch } = useApiQuery(
    (signal) =>
      employeeApi.list(queryParams, { signal }).then((res) => ({
        ...res,
        data: { data: { items: res.data.data, pagination: res.data.pagination } },
      })),
    [JSON.stringify(queryParams)]
  );

  const employees = useMemo(() => empData?.items || [], [empData]);
  const pagination = empData?.pagination;

  const goToPage = (p) => {
    setSelectedEmployees([]);
    setPage(p);
  };

  // const { data: empData, status: queryStatus, refetch } = useApiQuery(
  //   (signal) =>
  //     employeeApi.list(queryParams, { signal })
  //       .then((res) => ({ ...res, data: { data: res.data } })),
  //   [JSON.stringify(queryParams)]
  // );

  // const employees = useMemo(() => (Array.isArray(empData) ? empData : empData?.items || []), [empData]);

  // Handle Export
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportApi.employees({
        search: debouncedSearch || undefined,
        status: statusParam,
      });
      showToast('Employee list export downloaded');
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to export employees.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  // Handle Toggle Status (Active / Inactive)
  const handleToggleStatus = async () => {
    if (!statusTarget) return;
    setTogglingStatus(true);
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    try {
      await employeeApi.updateStatus(statusTarget._id, nextStatus);
      showToast(`${fullName(statusTarget)} marked as ${nextStatus}`);
      setStatusTarget(null);
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update status.'), 'error');
    } finally {
      setTogglingStatus(false);
    }
  };

  // Select all checkboxes
  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedEmployees(employees.map((emp) => emp._id));
    } else {
      setSelectedEmployees([]);
    }
  };

  const handleSelectOne = (id) => {
    setSelectedEmployees((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const iconButton =
    'h-8.5 w-8.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700 transition';

  return (
    <div className="space-y-4 animate-fade-in font-sans pb-10">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Employees</h1>

        <div className="flex items-center gap-3">
          {/* All Stages Dropdown */}
          <div className="relative">
            <button
              type="button"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 transition"
            >
              <span>{stageFilter}</span>
              <ChevronDown size={14} className="text-slate-400" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/employee/add')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs hover:shadow-md transition active:scale-[0.99]"
          >
            <Plus size={15} />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Main Card Container */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
        {/* Subtabs */}
        <div className="flex items-center gap-6 px-6 pt-3 border-b border-slate-100 dark:border-slate-800 text-xs font-bold">
          {['Active', 'Inactive', 'Deleted'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`pb-3 relative transition-colors ${activeTab === tab
                ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
            >
              <span>{tab}</span>
              {activeTab === tab && <span className="absolute bottom-0 inset-x-0 h-0.5 bg-emerald-500 rounded-full" />}
            </button>
          ))}
        </div>

        {/* Search & Actions Toolbar */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Employee"
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={handleExport} disabled={exporting} title="Download Excel / CSV" className={iconButton}>
              <Download size={15} />
            </button>

            <button
              type="button"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              <Filter size={14} />
              <span>Filter</span>
            </button>

            <button type="button" title="Columns view" className={iconButton}>
              <Columns size={15} />
            </button>

            <button type="button" onClick={() => refetch()} title="Refresh table" className={iconButton}>
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {/* Data Table (left-right scroll hoti hai) */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 font-bold select-none">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    onChange={handleSelectAll}
                    checked={employees.length > 0 && selectedEmployees.length === employees.length}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                </th>
                <th className="py-3 px-4">Employee</th>
                {COLUMNS.map(([label]) => (
                  <th key={label} className="py-3 px-4 whitespace-nowrap">
                    {label}
                  </th>
                ))}
                <th className="py-3 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
              {queryStatus === 'loading' ? (
                Array.from({ length: 6 }).map((_, r) => (
                  <tr key={r} className="animate-pulse">
                    {Array.from({ length: COLUMN_COUNT }).map((_, c) => (
                      <td key={c} className="py-3.5 px-4">
                        <div className="h-4 w-16 bg-slate-200 dark:bg-slate-700 rounded" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={COLUMN_COUNT} className="py-12 px-4 text-slate-400">
                    No employees found in this view.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => {
                  const empName = emp.name || fullName(emp);
                  const isSelected = selectedEmployees.includes(emp._id || emp.id);

                  return (
                    <tr
                      key={emp._id || emp.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${isSelected ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                        }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectOne(emp._id || emp.id)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </td>

                      {/* Employee Avatar + Name */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <EmployeeAvatar src={emp.imageName || emp.profileImageUrl} name={empName} />
                          <Link
                            to={`/employees/${emp._id || emp.id}`}
                            className="font-bold text-sky-600 dark:text-sky-400 hover:underline truncate max-w-[150px]"
                          >
                            {empName}
                          </Link>
                        </div>
                      </td>

                      {COLUMNS.map(([label, get]) => (
                        <td key={label} className="py-3 px-4 whitespace-nowrap">
                          {get(emp) || '-'}
                        </td>
                      ))}

                      {/* Action Menu */}
                      <td className="py-3 px-4 text-center">
                        <Dropdown
                          trigger={({ ref, toggle, ...aria }) => (
                            <button
                              ref={ref}
                              type="button"
                              onClick={toggle}
                              {...aria}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            >
                              <MoreVertical size={16} />
                            </button>
                          )}
                          items={[
                            {
                              label: 'View Profile',
                              icon: Eye,
                              onSelect: () => navigate(`/employees/${emp._id}`),
                            },
                            ...(canManage
                              ? [
                                {
                                  label: 'Edit Employee',
                                  icon: Pencil,
                                  onSelect: () => navigate(`/employees/${emp._id}/edit`),
                                },
                                {
                                  label: emp.status === 'active' ? 'Deactivate' : 'Activate',
                                  icon: Power,
                                  tone: emp.status === 'active' ? 'danger' : 'default',
                                  onSelect: () => setStatusTarget(emp),
                                },
                              ]
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pagination && (
          <div className="flex items-center justify-between gap-3 px-5 py-3 text-xs border-t border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <span>Total: {pagination.total}</span>
            <div className="flex items-center gap-3">
              <button type="button" disabled={page <= 1} onClick={() => goToPage(page - 1)} className="px-3 py-1.5 rounded-lg border disabled:opacity-40">
                Previous
              </button>
              <span>Page {page} of {pagination.pages || 1}</span>
              <button type="button" disabled={page >= pagination.pages} onClick={() => goToPage(page + 1)} className="px-3 py-1.5 rounded-lg border disabled:opacity-40">
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Change */}
      {statusTarget && (
        <ConfirmDialog
          open={Boolean(statusTarget)}
          title={`${statusTarget.status === 'active' ? 'Deactivate' : 'Activate'} ${fullName(statusTarget)}`}
          message={`Are you sure you want to mark ${fullName(statusTarget)} as ${statusTarget.status === 'active' ? 'inactive' : 'active'
            }?`}
          confirmLabel={statusTarget.status === 'active' ? 'Deactivate' : 'Activate'}
          tone={statusTarget.status === 'active' ? 'danger' : 'primary'}
          loading={togglingStatus}
          onConfirm={handleToggleStatus}
          onCancel={() => setStatusTarget(null)}
        />
      )}
    </div>
  );
}