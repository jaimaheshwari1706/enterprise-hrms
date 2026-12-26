import { useState, useMemo, useRef, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Filter,
  Columns,
  RefreshCw,
  MoreVertical,
  Pencil,
  Power,
  Trash2,
  RotateCcw,
  KeyRound,
  ChevronDown,
  Printer,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { departmentApi } from '../../api/departmentApi';
import { designationApi } from '../../api/designationApi';
import { shiftApi } from '../../api/shiftApi';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { useToast } from '../../hooks/useToast';
import useDebounce from '../../hooks/useDebounce';
import { useApiQuery } from '../../hooks/useApiQuery';
import { fullName } from '../../utils/format';
import { getApiErrorMessage } from '../../utils/apiError';
import { Dropdown, ConfirmDialog } from '../../components/ui';
import ResetPasswordDialog from './ResetPasswordDialog';

const TABS = [
  { key: 'all', label: 'All Employees' },
  { key: 'on-job', label: 'On Job' },
  { key: 'probation', label: 'On Probation' },
  { key: 'notice', label: 'Notice Period' },
  { key: 'deleted', label: 'Deleted' },
];
const VALID_TAB_KEYS = new Set(TABS.map((t) => t.key));

const THEME_COLOR = 'var(--theme-navbar, #542ea7)';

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
    <div
      className="h-8 w-8 rounded-full font-bold flex items-center justify-center shrink-0 border overflow-hidden"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--theme-navbar, #542ea7) 14%, transparent)',
        borderColor: 'color-mix(in srgb, var(--theme-navbar, #542ea7) 35%, transparent)',
        color: THEME_COLOR,
      }}
    >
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
const ALL_COLUMNS = [
  ['Employee No.', (e) => val(e.employeeCode || e.employeeId)],
  ['Phone', (e) => val(e.mobile || e.phone)],
  ['Email', (e) => val(e.email)],
  ['Status', (e) => val(e.employeeStatus || e.status)],
  ['Date of Birth', (e) => date(e.dob)],
  ['Gender', (e) => val(e.gender)],
  ['Department', (e) => val(e.departmentName ?? e.department?.name)],
  ['Designation', (e) => val(e.designationName ?? e.designation?.name)],
  ['Shift', (e) => val(e.shiftName || e.shift)],
  ['Joining Date', (e) => date(e.doj || e.joiningDate)],
  ['Confirmation Date', (e) => date(e.doc || e.confirmationDate)],
  ['Exit Date', (e) => date(e.dol || e.exitDate)],
  ['Notice Period', (e) => val(e.noticePeriod)],
  ['Employment Type', (e) => val(e.employmentType || e.workerType)],
  ['Secondary Job Title', (e) => val(e.secondaryJobTitleName ?? e.secondaryJobTitle?.name)],
  ['Time Type', (e) => val(e.timeType)],
  ['Probation Policy', (e) => val(e.probationPolicy)],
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
  ['Weekly Off', (e) => (Array.isArray(e.weeklyOff) ? e.weeklyOff.join(', ') : val(e.weeklyOff))],
  ['Holiday List', (e) => val(e.holidayList)],
  ['Attendance Capture', (e) => val(e.attendanceCaptureScheme)],
  ['Penalisation Policy', (e) => val(e.attendancePenalisationPolicy)],
  ['Attendance Number', (e) => val(e.attendanceNumber)],
  ['Expense Policy', (e) => val(e.expensePolicy)],
  ['Overtime Policy', (e) => val(e.overtimePolicy)],
  ['Emergency Contact', (e) => val(e.emergencyContactName ?? e.emergencyContact?.name)],
  ['Relationship', (e) => val(e.emergencyContactRelationship ?? e.emergencyContact?.relationship)],
  ['Emergency Phone', (e) => val(e.emergencyContactPhone ?? e.emergencyContact?.phone)],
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

const DEFAULT_VISIBLE = ALL_COLUMNS.map(([label]) => label);

const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const escapeHtml = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function buildPrintableHtml(headers, rows, title = 'Employees') {
  const ths = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const trs = rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<!doctype html><html><head><title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 16px; color: #0f172a; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: bold; }
    @media print { @page { size: landscape; margin: 10mm; } }
  </style></head><body><h2>${escapeHtml(title)}</h2><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

export default function OnJobEmployeesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const user = useSelector(selectCurrentUser);
  const canManage = user?.role === 'HR_ADMIN' || user?.role === 'SUPER_ADMIN';

  const tabFromUrl = searchParams.get('tab');
  const activeTab = VALID_TAB_KEYS.has(tabFromUrl) ? tabFromUrl : 'all';
  const activeTabLabel = TABS.find((t) => t.key === activeTab)?.label || 'All Employees';

  const setActiveTab = (key) => {
    setPage(1);
    setSelectedEmployees([]);
    setSearchParams(key === 'all' ? {} : { tab: key }, { replace: true });
  };

  // Search & Filter states
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [filterOpen, setFilterOpen] = useState(false);
  const [filterEmployee, setFilterEmployee] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterDesig, setFilterDesig] = useState('');
  const [filterShift, setFilterShift] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    employee: '',
    department: '',
    designation: '',
    shift: '',
  });

  // Column visibility state
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState(DEFAULT_VISIBLE);

  // Action states
  const [selectedEmployees, setSelectedEmployees] = useState([]);
  const [statusTarget, setStatusTarget] = useState(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);

  const filterRef = useRef(null);
  const columnsRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) setFilterOpen(false);
      if (columnsRef.current && !columnsRef.current.contains(e.target)) setColumnsOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Fetch filter dropdown options from API
  const { data: deptRes } = useApiQuery((signal) => departmentApi.getAllDepartment({ signal }), []);
  const { data: desigRes } = useApiQuery((signal) => designationApi.getAllDesignation({}, { signal }), []);
  const { data: shiftRes } = useApiQuery((signal) => shiftApi.getAllShift({ signal }), []);

  const deptOptions = useMemo(() => (Array.isArray(deptRes) ? deptRes : deptRes?.items || []), [deptRes]);
  const desigOptions = useMemo(() => (Array.isArray(desigRes) ? desigRes : desigRes?.items || []), [desigRes]);
  const shiftOptions = useMemo(() => (Array.isArray(shiftRes) ? shiftRes : shiftRes?.items || []), [shiftRes]);

  const activeColumns = useMemo(
    () => ALL_COLUMNS.filter(([label]) => visibleCols.includes(label)),
    [visibleCols]
  );
  const COLUMN_COUNT = activeColumns.length + 3;

  const [page, setPage] = useState(1);

  const effectiveSearch = appliedFilters.employee || debouncedSearch || undefined;
  const queryParams = useMemo(
    () => ({
      search: effectiveSearch,
      department: appliedFilters.department || undefined,
      designation: appliedFilters.designation || undefined,
      shift: appliedFilters.shift || undefined,
      tab: activeTab,
      page,
      limit: 10,
    }),
    [effectiveSearch, appliedFilters, activeTab, page]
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

  const activeFilterCount = Object.values(appliedFilters).filter(Boolean).length;

  const applyFilters = () => {
    setPage(1);
    setAppliedFilters({
      employee: filterEmployee.trim(),
      department: filterDept,
      designation: filterDesig,
      shift: filterShift,
    });
    setFilterOpen(false);
  };

  const clearFilters = () => {
    setFilterEmployee('');
    setFilterDept('');
    setFilterDesig('');
    setFilterShift('');
    setPage(1);
    setAppliedFilters({ employee: '', department: '', designation: '', shift: '' });
    setFilterOpen(false);
  };

  const toggleColumn = (label) => {
    setVisibleCols((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const goToPage = (p) => {
    setSelectedEmployees([]);
    setPage(p);
  };

  const getExportData = () => {
    const headers = ['Employee', ...activeColumns.map(([label]) => label)];
    const rows = employees.map((emp) => [
      emp.name || fullName(emp),
      ...activeColumns.map(([, get]) => get(emp) || '-'),
    ]);
    return { headers, rows };
  };

  const handleExportCsv = () => {
    const { headers, rows } = getExportData();
    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `employees-${activeTab}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exported');
  };

  const handleExportExcel = () => {
    const { headers, rows } = getExportData();
    const html = buildPrintableHtml(headers, rows, `Employees (${activeTabLabel})`);
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `employees-${activeTab}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Excel exported');
  };

  const handlePrintOrPdf = (label) => {
    const { headers, rows } = getExportData();
    const win = window.open('', '_blank', 'width=1100,height=700');
    if (!win) {
      showToast('Please allow popups to print / export PDF.', 'error');
      return;
    }
    win.document.write(buildPrintableHtml(headers, rows, `Employees (${activeTabLabel})`));
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 250);
    showToast(`${label} ready`);
  };

  // Handle Toggle Status (Active / Inactive)
  const handleToggleStatus = async () => {
    if (!statusTarget) return;
    setTogglingStatus(true);
    const targetId = statusTarget.id || statusTarget._id;
    const isCurrentlyInactive = statusTarget.status === 'inactive';
    const nextStatus = isCurrentlyInactive ? 'active' : 'inactive';
    try {
      await employeeApi.updateStatus(targetId, nextStatus);
      showToast(`${statusTarget.name || fullName(statusTarget)} marked as ${nextStatus === 'inactive' ? 'inactive' : 'active'}`);
      setStatusTarget(null);
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update status.'), 'error');
    } finally {
      setTogglingStatus(false);
    }
  };

  // Handle Soft Delete Employee
  const handleDeleteEmployee = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const targetId = deleteTarget.id || deleteTarget._id;
    try {
      await employeeApi.remove(targetId);
      showToast(`${deleteTarget.name || fullName(deleteTarget)} moved to Deleted`);
      setDeleteTarget(null);
      setSelectedEmployees((prev) => prev.filter((id) => id !== targetId));
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to delete employee.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Handle Restore Employee
  const handleRestoreEmployee = async (emp) => {
    const targetId = emp.id || emp._id;
    setRestoringId(targetId);
    try {
      await employeeApi.restore(targetId);
      showToast(`${emp.name || fullName(emp)} restored`);
      refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to restore employee.'), 'error');
    } finally {
      setRestoringId(null);
    }
  };

  // Select all checkboxes
  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedEmployees(employees.map((emp) => emp.id || emp._id));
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
          <button
            type="button"
            onClick={() => navigate('/employee/add')}
            style={{ backgroundColor: THEME_COLOR }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg hover:opacity-90 text-white text-xs font-bold shadow-xs hover:shadow-md transition active:scale-[0.99]"
          >
            <Plus size={15} />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Main Card Container */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden">
        {/* 5 Tabs: All Employees | On Job | On Probation | Notice Period | Deleted */}
        <div className="flex items-center gap-6 px-6 pt-3 border-b border-slate-100 dark:border-slate-800 text-xs font-bold overflow-x-auto no-scrollbar">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                style={isActive ? { color: THEME_COLOR } : undefined}
                className={`pb-3 relative whitespace-nowrap transition-colors ${
                  isActive
                    ? 'font-extrabold'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-0 inset-x-0 h-0.5 rounded-full"
                    style={{ backgroundColor: THEME_COLOR }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Search & Actions Toolbar */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search Employee"
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none transition"
            />
          </div>

          <div className="flex items-center gap-2">
            {/* Export Dropdown (Print, CSV, Excel, PDF) */}
            <Dropdown
              trigger={({ ref, toggle, ...aria }) => (
                <button
                  ref={ref}
                  type="button"
                  onClick={toggle}
                  {...aria}
                  title="Export (Print / CSV / Excel / PDF)"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                >
                  <Download size={14} />
                  <span>Export</span>
                  <ChevronDown size={13} className="text-slate-400" />
                </button>
              )}
              items={[
                { label: 'Print', icon: Printer, onSelect: () => handlePrintOrPdf('Print') },
                { label: 'CSV', icon: FileText, onSelect: handleExportCsv },
                { label: 'Excel (.xls)', icon: FileSpreadsheet, onSelect: handleExportExcel },
                { label: 'PDF', icon: FileText, onSelect: () => handlePrintOrPdf('PDF') },
              ]}
            />

            {/* Filter Popover (Employee, Designation, Department, Shift) */}
            <div className="relative" ref={filterRef}>
              <button
                type="button"
                onClick={() => setFilterOpen((o) => !o)}
                style={
                  activeFilterCount > 0
                    ? {
                        borderColor: THEME_COLOR,
                        color: THEME_COLOR,
                        backgroundColor: 'color-mix(in srgb, var(--theme-navbar, #542ea7) 10%, transparent)',
                      }
                    : undefined
                }
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                  activeFilterCount > 0
                    ? ''
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Filter size={14} />
                <span>Filter</span>
                {activeFilterCount > 0 && (
                  <span
                    className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] text-white"
                    style={{ backgroundColor: THEME_COLOR }}
                  >
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-xl z-40 dark:border-slate-700 dark:bg-slate-900 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-white">Filter Employees</span>
                    <button type="button" onClick={() => setFilterOpen(false)} className="text-slate-400 hover:text-slate-600">
                      <X size={14} />
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Employee</label>
                    <input
                      type="text"
                      value={filterEmployee}
                      onChange={(e) => setFilterEmployee(e.target.value)}
                      placeholder="Name, code or email"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Department</label>
                    <select
                      value={filterDept}
                      onChange={(e) => setFilterDept(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none"
                    >
                      <option value="">All Departments</option>
                      {deptOptions.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Designation</label>
                    <select
                      value={filterDesig}
                      onChange={(e) => setFilterDesig(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none"
                    >
                      <option value="">All Designations</option>
                      {desigOptions.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Shift</label>
                    <select
                      value={filterShift}
                      onChange={(e) => setFilterShift(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none"
                    >
                      <option value="">All Shifts</option>
                      {shiftOptions.map((s) => (
                        <option key={s._id || s.name} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={applyFilters}
                      style={{ backgroundColor: THEME_COLOR }}
                      className="px-3 py-1.5 rounded-lg hover:opacity-90 text-white text-xs font-bold transition"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Columns Toggle Popover */}
            <div className="relative" ref={columnsRef}>
              <button
                type="button"
                onClick={() => setColumnsOpen((o) => !o)}
                title="Columns view"
                className={iconButton}
              >
                <Columns size={15} />
              </button>

              {columnsOpen && (
                <div className="absolute right-0 mt-2 w-64 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl z-40 dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-800 dark:text-white">Columns</span>
                    <button
                      type="button"
                      onClick={() => setVisibleCols(DEFAULT_VISIBLE)}
                      style={{ color: THEME_COLOR }}
                      className="text-[11px] font-semibold hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {ALL_COLUMNS.map(([label]) => (
                      <label
                        key={label}
                        className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 px-1.5 py-1 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols.includes(label)}
                          onChange={() => toggleColumn(label)}
                          style={{ accentColor: THEME_COLOR }}
                          className="rounded border-slate-300"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button type="button" onClick={() => refetch()} title="Refresh table" className={iconButton}>
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 font-bold select-none">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    onChange={handleSelectAll}
                    checked={employees.length > 0 && selectedEmployees.length === employees.length}
                    style={{ accentColor: THEME_COLOR }}
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="py-3 px-4">Employee</th>
                {activeColumns.map(([label]) => (
                  <th key={label} className="py-3 px-4 whitespace-nowrap">
                    {label}
                  </th>
                ))}
                <th className="py-3 px-4 text-center sticky right-0 z-10 bg-slate-50 dark:bg-slate-800 border-l border-slate-100 dark:border-slate-800 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                  Action
                </th>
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
                  <td colSpan={COLUMN_COUNT} className="py-12 px-4 text-center text-slate-400">
                    No employees found in {activeTabLabel}.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => {
                  const empId = emp.id || emp._id;
                  const empName = emp.name || fullName(emp);
                  const isSelected = selectedEmployees.includes(empId);

                  return (
                    <tr
                      key={empId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      style={
                        isSelected
                          ? { backgroundColor: 'color-mix(in srgb, var(--theme-navbar, #542ea7) 8%, transparent)' }
                          : undefined
                      }
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectOne(empId)}
                          style={{ accentColor: THEME_COLOR }}
                          className="rounded border-slate-300"
                        />
                      </td>

                      {/* Employee Avatar + Theme-colored Clickable Name -> View Profile */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <EmployeeAvatar src={emp.imageName || emp.profileImageUrl} name={empName} />
                          <Link
                            to={`/employees/${empId}`}
                            style={{ color: THEME_COLOR }}
                            className="font-bold hover:underline truncate max-w-[160px]"
                          >
                            {empName}
                          </Link>
                        </div>
                      </td>

                      {activeColumns.map(([label, get]) => (
                        <td key={label} className="py-3 px-4 whitespace-nowrap">
                          {get(emp) || '-'}
                        </td>
                      ))}

                      {/* Action Menu: NO View (click name to view). Edit, Reset Password, Inactive/Activate, Delete (or Restore on Deleted tab) */}
                      <td className="py-3 px-4 text-center sticky right-0 z-10 bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                        {canManage ? (
                          <Dropdown
                            trigger={({ ref, toggle, ...aria }) => (
                              <button
                                ref={ref}
                                type="button"
                                onClick={toggle}
                                {...aria}
                                disabled={restoringId === empId}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <MoreVertical size={16} />
                              </button>
                            )}
                            items={
                              activeTab === 'deleted'
                                ? [
                                    {
                                      label: 'Restore',
                                      icon: RotateCcw,
                                      onSelect: () => handleRestoreEmployee(emp),
                                    },
                                  ]
                                : [
                                    {
                                      label: 'Edit',
                                      icon: Pencil,
                                      onSelect: () => navigate(`/employees/${empId}/edit`),
                                    },
                                    {
                                      label: 'Reset Password',
                                      icon: KeyRound,
                                      onSelect: () => setResetTarget(emp),
                                    },
                                    {
                                      label: emp.status === 'inactive' ? 'Activate' : 'Inactive',
                                      icon: Power,
                                      tone: emp.status === 'inactive' ? 'default' : 'danger',
                                      onSelect: () => setStatusTarget(emp),
                                    },
                                    {
                                      label: 'Delete',
                                      icon: Trash2,
                                      tone: 'danger',
                                      onSelect: () => setDeleteTarget(emp),
                                    },
                                  ]
                            }
                          />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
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
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => goToPage(page - 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {page} of {pagination.pages || 1}
              </span>
              <button
                type="button"
                disabled={page >= pagination.pages}
                onClick={() => goToPage(page + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Change (Inactive / Activate) */}
      {statusTarget && (
        <ConfirmDialog
          open={Boolean(statusTarget)}
          title={`${statusTarget.status === 'inactive' ? 'Activate' : 'Deactivate'} ${statusTarget.name || fullName(statusTarget)}`}
          message={`Are you sure you want to mark ${statusTarget.name || fullName(statusTarget)} as ${
            statusTarget.status === 'inactive' ? 'active' : 'inactive'
          }?`}
          confirmLabel={statusTarget.status === 'inactive' ? 'Activate' : 'Inactive'}
          tone={statusTarget.status === 'inactive' ? 'primary' : 'danger'}
          loading={togglingStatus}
          onConfirm={handleToggleStatus}
          onCancel={() => setStatusTarget(null)}
        />
      )}

      {/* Confirmation Dialog for Soft Delete */}
      {deleteTarget && (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={`Delete ${deleteTarget.name || fullName(deleteTarget)}`}
          message={`Move ${deleteTarget.name || fullName(deleteTarget)} to the Deleted tab? You can restore them later.`}
          confirmLabel="Delete"
          tone="danger"
          loading={deleting}
          onConfirm={handleDeleteEmployee}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      {/* Reset Password Dialog */}
      <ResetPasswordDialog employee={resetTarget} onClose={() => setResetTarget(null)} />
    </div>
  );
}
