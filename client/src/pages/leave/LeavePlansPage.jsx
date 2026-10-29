import { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Calendar,
  MoreVertical,
  Upload,
  X,
  Check,
  Info,
  Trash2,
  Paperclip,
} from 'lucide-react';
import { leaveApi } from '../../api/leaveApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';

/* ─── Initial Plans Seed ─── */
const INITIAL_PLANS = [
  {
    id: 'plan_ghfgh',
    name: 'ghfgh',
    calendarType: 'joining',
    startMonth: null,
    description: '',
    employeesCount: 0,
    showHronePolicy: true,
    uploadCustomDoc: true,
    leaveTypes: [],
  },
];

/* ─── Detail Tabs ─── */
const DETAIL_TABS = ['Configuration', 'Employees', 'Year End Processing'];

export default function LeavePlansPage() {
  const { showToast } = useToast();

  /* ── Local plans state ── */
  const [plans, setPlans] = useState(INITIAL_PLANS);
  const [selectedPlanId, setSelectedPlanId] = useState(INITIAL_PLANS[0]?.id || null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState('Configuration');

  /* ── Menu & Drawers ── */
  const [menuOpen, setMenuOpen] = useState(false);
  const [addPlanOpen, setAddPlanOpen] = useState(false);
  const [assignTypesOpen, setAssignTypesOpen] = useState(false);

  /* ── Add Plan form state ── */
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanDesc, setNewPlanDesc] = useState('');
  const [showDescField, setShowDescField] = useState(false);
  const [calendarType, setCalendarType] = useState('month'); // 'month' | 'joining'
  const [startDate, setStartDate] = useState('');
  const [showHronePolicy, setShowHronePolicy] = useState(true);
  const [uploadCustomDoc, setUploadCustomDoc] = useState(true);

  /* ── Selected Leave Types for Assignment Drawer ── */
  const [selectedTypeIds, setSelectedTypeIds] = useState([]);

  /* ── Fetch available leave types from server ── */
  const { data: typesData } = useApiQuery((signal) => leaveApi.leaveTypes({ signal }), []);
  const availableLeaveTypes = useMemo(() => typesData || [], [typesData]);

  /* ── Filtered plans by search ── */
  const filteredPlans = useMemo(() => {
    if (!sidebarSearch.trim()) return plans;
    return plans.filter((p) => p.name.toLowerCase().includes(sidebarSearch.toLowerCase()));
  }, [plans, sidebarSearch]);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0] || null;

  /* ── Unassigned leave types for current plan ── */
  const unassignedTypes = useMemo(() => {
    if (!selectedPlan) return [];
    const assignedIds = new Set(selectedPlan.leaveTypes.map((t) => t._id));
    return availableLeaveTypes.filter((t) => !assignedIds.has(t._id));
  }, [selectedPlan, availableLeaveTypes]);

  /* ── Handlers ── */
  const handleOpenAddPlan = () => {
    setNewPlanName('');
    setNewPlanDesc('');
    setShowDescField(false);
    setCalendarType('month');
    setStartDate('');
    setShowHronePolicy(true);
    setUploadCustomDoc(true);
    setAddPlanOpen(true);
  };

  const handleSavePlan = (e) => {
    e.preventDefault();
    if (!newPlanName.trim()) return;
    const newPlan = {
      id: `plan_${Date.now()}`,
      name: newPlanName.trim(),
      calendarType,
      startMonth: calendarType === 'month' ? startDate : null,
      description: newPlanDesc,
      employeesCount: 0,
      showHronePolicy,
      uploadCustomDoc,
      leaveTypes: [],
    };
    setPlans((prev) => [...prev, newPlan]);
    setSelectedPlanId(newPlan.id);
    setAddPlanOpen(false);
    showToast('Leave plan created successfully');
  };

  const handleDeletePlan = (planId) => {
    setPlans((prev) => prev.filter((p) => p.id !== planId));
    if (selectedPlanId === planId) {
      const remaining = plans.filter((p) => p.id !== planId);
      setSelectedPlanId(remaining[0]?.id || null);
    }
    setMenuOpen(false);
    showToast('Leave plan deleted');
  };

  const handleOpenAssignDrawer = () => {
    setSelectedTypeIds(unassignedTypes.map((t) => t._id));
    setAssignTypesOpen(true);
  };

  const handleToggleSelectType = (id) => {
    setSelectedTypeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveAssignedTypes = () => {
    if (!selectedPlan) return;
    const typesToAdd = availableLeaveTypes.filter((t) => selectedTypeIds.includes(t._id));
    setPlans((prev) =>
      prev.map((p) =>
        p.id === selectedPlan.id
          ? { ...p, leaveTypes: [...p.leaveTypes, ...typesToAdd] }
          : p
      )
    );
    setAssignTypesOpen(false);
    if (typesToAdd.length > 0) {
      showToast(`${typesToAdd.length} leave type(s) assigned to plan`);
    }
  };

  const handleRemoveLeaveType = (typeId) => {
    if (!selectedPlan) return;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === selectedPlan.id
          ? { ...p, leaveTypes: p.leaveTypes.filter((t) => t._id !== typeId) }
          : p
      )
    );
    showToast('Leave type removed');
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 sm:p-6 transition-colors">
      {/* ═══════════════════════════════════════════════════════════════════
          PAGE HEADER (Exactly matches Image 1)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Leave plans</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configure leave policies/plans for various groups of employees
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Info circle button */}
          <button
            type="button"
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            title="Leave plans info"
          >
            <Info size={17} />
          </button>

          {/* + Add leave plan button */}
          <button
            type="button"
            onClick={handleOpenAddPlan}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40 text-xs sm:text-sm font-semibold transition"
          >
            <Plus size={15} />
            Add leave plan
          </button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          MASTER-DETAIL SPLIT VIEW (Exactly matches Image 1)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col md:flex-row min-h-[580px] pt-4">
        {/* ── Left Column: Sidebar with Search and Plan List ── */}
        <div className="w-full md:w-64 shrink-0 md:pr-6 pb-4 md:pb-0 md:border-r border-slate-200 dark:border-slate-800">
          {/* Search bar */}
          <div className="relative mb-4">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 dark:focus:border-blue-400"
            />
          </div>

          {/* LEAVE PLANS section label */}
          <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase mb-2">
            LEAVE PLANS
          </p>

          {/* Plan items list */}
          <div className="space-y-1">
            {filteredPlans.map((plan) => {
              const isSelected = selectedPlan?.id === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlanId(plan.id);
                    setActiveDetailTab('Configuration');
                  }}
                  className={`w-full text-left px-3 py-2.5 transition rounded-r-lg ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-l-[3px] border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 border-l-[3px] border-transparent'
                  }`}
                >
                  <span className={`block text-sm truncate ${isSelected ? 'text-blue-600 dark:text-blue-400 font-semibold' : 'text-slate-800 dark:text-slate-200'}`}>
                    {plan.name}
                  </span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-normal">
                    {plan.employeesCount} Employees
                  </span>
                </button>
              );
            })}

            {filteredPlans.length === 0 && (
              <p className="text-xs text-slate-400 dark:text-slate-500 px-3 py-4 text-center">No plans found</p>
            )}
          </div>
        </div>

        {/* ── Right Column: Selected Plan Details ── */}
        <div className="flex-1 md:pl-8 pt-4 md:pt-0 min-w-0">
          {selectedPlan ? (
            <div>
              {/* Header: Plan Name + Kebab Menu */}
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{selectedPlan.name}</h2>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen(!menuOpen)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    <MoreVertical size={18} />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 top-full mt-1 w-36 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-20 py-1">
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(selectedPlan.id)}
                        className="w-full text-left px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2"
                      >
                        <Trash2 size={13} />
                        Delete Plan
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Subtitle: Calendar Type (e.g. Joining Date) */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
                <Calendar size={13} className="text-slate-400 dark:text-slate-500" />
                <span>
                  {selectedPlan.calendarType === 'joining'
                    ? 'Joining Date'
                    : selectedPlan.startMonth
                    ? `Starts from ${selectedPlan.startMonth}`
                    : 'Calendar Year'}
                </span>
              </div>

              {/* Sub-tabs: Configuration | Employees | Year End Processing */}
              <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-8 text-sm">
                {DETAIL_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveDetailTab(tab)}
                    className={`pb-2.5 transition font-medium ${
                      activeDetailTab === tab
                        ? 'border-b-2 border-blue-600 dark:border-blue-400 text-blue-600 dark:text-blue-400 font-semibold'
                        : 'border-b-2 border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="pt-5">
                {activeDetailTab === 'Configuration' && (
                  <div>
                    {/* +Add leave type blue button */}
                    <button
                      type="button"
                      onClick={handleOpenAssignDrawer}
                      className="px-4 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition mb-5 flex items-center gap-1 shadow-xs"
                    >
                      +Add leave type
                    </button>

                    {/* Table container */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-3 px-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              LEAVE TYPE
                            </th>
                            <th className="py-3 px-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              QUOTA
                            </th>
                            <th className="py-3 px-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              END OF YEAR PROCESSING
                            </th>
                            <th className="py-3 px-5 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">
                              ACTION
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {selectedPlan.leaveTypes.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-20 text-center">
                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                  No leave types added yet
                                </p>
                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                                  Click "+Add leave type" to get started
                                </p>
                              </td>
                            </tr>
                          ) : (
                            selectedPlan.leaveTypes.map((lt) => (
                              <tr key={lt._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                                <td className="py-3.5 px-5 font-semibold text-slate-800 dark:text-slate-100 text-sm">
                                  {lt.name}
                                </td>
                                <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                                  {lt.defaultDaysPerYear || 0} days/yr
                                </td>
                                <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">Lapse</td>
                                <td className="py-3.5 px-5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLeaveType(lt._id)}
                                    className="text-red-500 hover:text-red-700 dark:hover:text-red-400 p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                                    title="Remove"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeDetailTab === 'Employees' && (
                  <div className="py-20 text-center border border-slate-200 dark:border-slate-800 rounded-xl">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No employees assigned to this plan</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      Employees can be assigned from the employee profile or bulk import
                    </p>
                  </div>
                )}

                {activeDetailTab === 'Year End Processing' && (
                  <div className="py-20 text-center border border-slate-200 dark:border-slate-800 rounded-xl">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Year end processing settings</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      Configure carryover, encashment and lapse rules for the plan's leave types
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-slate-400 dark:text-slate-500 text-sm">
              Select or add a leave plan
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          DRAWER 1: Add Leave Plan? (Slide-over with rock-solid scrolling & dark mode)
          ═══════════════════════════════════════════════════════════════════ */}
      {addPlanOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setAddPlanOpen(false)}
          />

          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200 font-sans">
              {/* Header (shrink-0, stays pinned at top) */}
              <div className="px-6 py-4.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Add Leave Plan?</h2>
                <button
                  type="button"
                  onClick={() => setAddPlanOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Form Body (flex-1, scrolls smoothly) */}
              <form id="add-leave-plan-form" onSubmit={handleSavePlan} className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-white dark:bg-slate-900">
                {/* Leave Plan Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                    Leave Plan Name
                  </label>
                  <input
                    type="text"
                    placeholder="Leave Plan Name"
                    value={newPlanName}
                    onChange={(e) => setNewPlanName(e.target.value)}
                    required
                    autoFocus
                    className="w-full px-3 py-2.5 rounded-lg border border-blue-500 dark:border-blue-400 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* +Add Description link */}
                {!showDescField ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowDescField(true)}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                    >
                      +Add Description
                    </button>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Enter plan description..."
                      value={newPlanDesc}
                      onChange={(e) => setNewPlanDesc(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                {/* Leave calendar year under this plan */}
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                    Leave calendar year under this plan
                  </p>

                  {/* Option 1: Starts from a particular month */}
                  <label className="flex items-start gap-2.5 cursor-pointer mb-3">
                    <input
                      type="radio"
                      name="calendarOption"
                      value="month"
                      checked={calendarType === 'month'}
                      onChange={() => setCalendarType('month')}
                      className="mt-0.5 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="flex-1">
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        Starts from a particular month
                      </span>
                      {calendarType === 'month' && (
                        <div className="mt-2 relative">
                          <input
                            type="date"
                            placeholder="Select Date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      )}
                    </div>
                  </label>

                  {/* Option 2: From employee joining date */}
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="calendarOption"
                      value="joining"
                      checked={calendarType === 'joining'}
                      onChange={() => setCalendarType('joining')}
                      className="mt-0.5 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="flex-1">
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        From employee joining date
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        The calendar year for the employee will start from the date of their joining and end on their work anniversary.
                      </p>
                    </div>
                  </label>
                </div>

                {/* Leave Policy Explanation */}
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                    Leave Policy Explanation
                  </p>

                  {/* Checkbox 1: Show leave policy explanation generated by HRONE */}
                  <label className="flex items-start gap-2.5 cursor-pointer mb-3">
                    <input
                      type="checkbox"
                      checked={showHronePolicy}
                      onChange={(e) => setShowHronePolicy(e.target.checked)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-800 dark:text-slate-200">
                        Show leave policy explanation generated by HRONE
                      </span>
                      <Info size={13} className="text-slate-400 dark:text-slate-500 shrink-0" />
                    </div>
                  </label>

                  {/* Checkbox 2: Upload custom leave policy document */}
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadCustomDoc}
                      onChange={(e) => setUploadCustomDoc(e.target.checked)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <span className="text-xs text-slate-800 dark:text-slate-200">
                        Upload custom leave policy document
                      </span>
                      {uploadCustomDoc && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline">
                          <Paperclip size={13} />
                          <span>Upload Document</span>
                          <Info size={13} className="text-slate-400 dark:text-slate-500 ml-1" />
                        </div>
                      )}
                    </div>
                  </label>
                </div>
              </form>

              {/* Footer (shrink-0, pinned at bottom) */}
              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setAddPlanOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="add-leave-plan-form"
                  className="px-5 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs font-semibold transition"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          DRAWER 2: Assign Leave Types (Slide-over with rock-solid scrolling & dark mode)
          ═══════════════════════════════════════════════════════════════════ */}
      {assignTypesOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setAssignTypesOpen(false)}
          />

          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200 font-sans">
              {/* Header (shrink-0, pinned at top) */}
              <div className="px-6 py-4.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Assign Leave Types</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Select the leave types to add to the plan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAssignTypesOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body (flex-1, scrolls smoothly) */}
              <div className="flex-1 overflow-y-auto px-6 py-5 bg-white dark:bg-slate-900">
                {unassignedTypes.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All available leave types are already assigned to this plan.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {unassignedTypes.map((lt) => {
                      const isChecked = selectedTypeIds.includes(lt._id);
                      return (
                        <label
                          key={lt._id}
                          className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                            isChecked
                              ? 'border-blue-500 dark:border-blue-400 bg-blue-50/40 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectType(lt._id)}
                            className="rounded text-blue-600 focus:ring-blue-500"
                          />
                          <div className="flex-1">
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{lt.name}</p>
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                              {lt.defaultDaysPerYear || 0} days/year
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer (shrink-0, pinned at bottom) */}
              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setAssignTypesOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveAssignedTypes}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs font-semibold transition"
                >
                  <Check size={14} />
                  Save Details
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
