import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  MoreVertical,
  Calendar,
  Layers,
  ArrowUpDown,
  Filter,
  Eye,
  SlidersHorizontal,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { leaveApi } from '../../api/leaveApi';
import { departmentApi } from '../../api/departmentApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import { Avatar, Skeleton, ErrorState } from '../../components/ui';

/* ─── Sub-tabs shared across Leave Types / Plans / Balances ─── */
const SUB_TABS = [
  { key: 'types', label: 'Leave Types', path: '/leaves/types' },
  { key: 'plans', label: 'Leave Plans', path: '/leaves/plans' },
  { key: 'balances', label: 'Leave Balances', path: '/leaves/balances' },
];

export default function LeaveBalancesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedLocation, setSelectedLocation] = useState('ALL');

  // Modal / Drawer state for viewing or adjusting balance
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustType, setAdjustType] = useState('Casual Leave');
  const [adjustDays, setAdjustDays] = useState(1);
  const [adjustReason, setAdjustReason] = useState('');

  // Fetch employees
  const { data: employeesData, status: empStatus, error: empError } = useApiQuery(
    (signal) => employeeApi.list({ limit: 100 }, { signal }),
    []
  );

  // Fetch departments
  const { data: deptsData } = useApiQuery((signal) => departmentApi.list({ signal }), []);

  // Fetch leave types
  const { data: typesData } = useApiQuery((signal) => leaveApi.leaveTypes({ signal }), []);

  const employees = useMemo(() => employeesData?.items || [], [employeesData]);
  const departments = useMemo(() => deptsData || [], [deptsData]);
  const leaveTypes = useMemo(() => typesData || [], [typesData]);

  // Unique locations from employees
  const locations = useMemo(() => {
    const locSet = new Set();
    employees.forEach((emp) => {
      const loc = emp.workLocation || emp.location || 'Headquarters';
      if (loc) locSet.add(loc);
    });
    return Array.from(locSet);
  }, [employees]);

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
      const code = (emp.employeeId || '').toLowerCase();
      const query = searchTerm.toLowerCase().trim();
      const matchSearch = !query || fullName.includes(query) || code.includes(query);

      const deptId = emp.department?._id || emp.department;
      const matchDept = selectedDept === 'ALL' || deptId === selectedDept;

      const loc = emp.workLocation || emp.location || 'Headquarters';
      const matchLoc = selectedLocation === 'ALL' || loc === selectedLocation;

      return matchSearch && matchDept && matchLoc;
    });
  }, [employees, searchTerm, selectedDept, selectedLocation]);

  const handleOpenAdjust = (emp) => {
    setSelectedEmployee(emp);
    setAdjustType(leaveTypes[0]?.name || 'Casual Leave');
    setAdjustDays(1);
    setAdjustReason('');
    setAdjustModalOpen(true);
  };

  const handleSaveAdjustment = (e) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    showToast(`Adjusted ${adjustDays} day(s) for ${selectedEmployee.firstName} ${selectedEmployee.lastName || ''}`);
    setAdjustModalOpen(false);
  };

  if (empStatus === 'loading') {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  if (empStatus === 'error') {
    return <ErrorState message={empError || 'Unable to load employee balances.'} />;
  }

  return (
    <div className="space-y-6 pb-12">
      {/* ═══════════════════════════════════════════════════════════════════
          PAGE HEADER (Matches Image 4)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Leave Balances</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Admin · Balances</p>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          MAIN CARD CONTAINER WITH SUB-TABS & FILTERS & TABLE (Matches Image 4)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        {/* Sub-Navigation Tabs */}
        <div className="border-b border-slate-200/80 dark:border-slate-800 px-6 pt-3 flex items-center gap-6 text-xs font-semibold">
          <button
            type="button"
            onClick={() => navigate('/leaves/types')}
            className="pb-3 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white transition"
          >
            Leave Types
          </button>

          <button
            type="button"
            onClick={() => navigate('/leaves/plans')}
            className="pb-3 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white transition"
          >
            Leave Plans
          </button>

          <button
            type="button"
            className="pb-3 border-b-2 border-[#00a86b] text-[#00a86b] font-bold transition"
          >
            Leave Balances
          </button>
        </div>

        {/* Filter bar: Search employee name or code... | All Departments | All Locations | Kebab */}
        <div className="p-4 flex flex-col md:flex-row items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="relative w-full md:w-96">
            <input
              type="text"
              placeholder="Search employee name or code..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 pl-9 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-[#00a86b]"
            />
            <Search size={15} className="absolute left-3 top-3 text-slate-400" />
          </div>

          <div className="flex items-center gap-2.5 w-full md:w-auto">
            {/* Department Dropdown */}
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>

            {/* Location Dropdown */}
            <select
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
            >
              <option value="ALL">All Locations</option>
              {locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            {/* Kebab button */}
            <button
              type="button"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              title="More actions"
            >
              <MoreVertical size={16} />
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto min-h-[340px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/60 text-slate-400 uppercase tracking-wider text-[10px] font-bold border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th className="py-3.5 px-6">EMPLOYEE NAME</th>
                <th className="py-3.5 px-6">EMPLOYEE NUMBER</th>
                <th className="py-3.5 px-6">DEPARTMENT</th>
                <th className="py-3.5 px-6">LOCATION</th>
                <th className="py-3.5 px-6 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-24 text-center">
                    <div className="flex flex-col items-center justify-center">
                      <div className="text-2xl text-slate-400 mb-2">🔍</div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No employees found matching your filters
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || 'Employee';
                  const empDept = emp.department?.name || 'General';
                  const empLoc = emp.workLocation || emp.location || 'Headquarters';

                  return (
                    <tr
                      key={emp._id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition"
                    >
                      {/* EMPLOYEE NAME */}
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={emp.profileImageUrl}
                            name={empName}
                            size={32}
                          />
                          <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-100">
                              {empName}
                            </p>
                            <p className="text-[11px] text-slate-400">{emp.email || ''}</p>
                          </div>
                        </div>
                      </td>

                      {/* EMPLOYEE NUMBER */}
                      <td className="py-3.5 px-6 font-mono text-slate-600 dark:text-slate-300">
                        {emp.employeeId || '—'}
                      </td>

                      {/* DEPARTMENT */}
                      <td className="py-3.5 px-6 text-slate-600 dark:text-slate-300">
                        {empDept}
                      </td>

                      {/* LOCATION */}
                      <td className="py-3.5 px-6 text-slate-600 dark:text-slate-300">
                        {empLoc}
                      </td>

                      {/* ACTIONS */}
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenAdjust(emp)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#563dbe] hover:bg-purple-50 dark:hover:bg-purple-950/30 transition"
                        >
                          Adjust Balance
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ═══════════════ Adjust Balance Drawer / Modal ═══════════════ */}
      {adjustModalOpen && selectedEmployee && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setAdjustModalOpen(false)}
          />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Adjust Leave Balance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedEmployee.firstName} {selectedEmployee.lastName || ''} ({selectedEmployee.employeeId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Leave Type
                </label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
                >
                  {leaveTypes.map((t) => (
                    <option key={t._id} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Adjustment Days (+ to add, - to deduct)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={adjustDays}
                  onChange={(e) => setAdjustDays(Number(e.target.value))}
                  required
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for Adjustment
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Compensatory credit, manual override, probation adjustment"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  required
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#00a86b] hover:bg-[#00925d] text-white"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
