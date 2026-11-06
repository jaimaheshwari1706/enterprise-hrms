import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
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
  ArrowLeft,
  CalendarDays,
  BarChart2,
  Zap,
  Scale,
  Clock,
  ChevronDown,
} from 'lucide-react';
import { leaveApi } from '../../api/leaveApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';

/* ─── Initial Seed Plans & Leave Types matching Image 1 ─── */
const INITIAL_PLANS = [
  {
    id: 'plan_default',
    name: 'Default Leave Plan',
    calendarType: 'month',
    calendarLabel: 'Jan - Dec',
    startMonth: 'Jan',
    description: 'Default organization-wide leave policy',
    employeesCount: 0,
    showHronePolicy: true,
    uploadCustomDoc: true,
    leaveTypes: [
      {
        _id: 'lt_gdfg',
        name: 'gdfg',
        isSetup: false,
        quota: 'Not Setup',
        endOfYear: 'Not Setup',
        config: {
          quotaType: 'limited',
          annualEntitlement: 12,
          accrualRateType: 'periodically', // 'periodically' | 'attendance' | 'immediate'
          accrualFrequency: 'Once every month',
          onDay: 1,
          variesEachMonth: false,
          attendanceDaysWorked: 20,
          attendanceDaysEarned: 1,
          leaveExpires: false,
          leaveExpiresUnit: 'Day',
          restrictAttendance: false,
          noAccrualIfOnLeave: false,
          noAccrualIfBalanceExceeds: false,
          noLeaveIfJoinAfter: false,
          allowManagersMoreLeave: true,
          employeeOverdraft: false,
          overdraftDays: 0,
          accrueByTenure: false,
          yearEndAction: 'Carry Forward All',
          maxCarryForwardDays: 18,
          encashmentFormula: 'Gross Salary',
          processMonth: 'December',
          roundBalances: false,
          mandatoryComment: true,
          priorNoticeNeeded: false,
        },
      },
      {
        _id: 'lt_casual',
        name: 'casual leave',
        isSetup: false,
        quota: 'Not Setup',
        endOfYear: 'Not Setup',
        config: {
          quotaType: 'limited',
          annualEntitlement: 12,
          accrualRateType: 'periodically',
          accrualFrequency: 'Once every month',
          onDay: 1,
          variesEachMonth: false,
          attendanceDaysWorked: 20,
          attendanceDaysEarned: 1,
          leaveExpires: false,
          leaveExpiresUnit: 'Day',
          restrictAttendance: false,
          noAccrualIfOnLeave: false,
          noAccrualIfBalanceExceeds: false,
          noLeaveIfJoinAfter: false,
          allowManagersMoreLeave: true,
          employeeOverdraft: false,
          overdraftDays: 0,
          accrueByTenure: false,
          yearEndAction: 'Carry Forward All',
          maxCarryForwardDays: 18,
          encashmentFormula: 'Gross Salary',
          processMonth: 'December',
          roundBalances: false,
          mandatoryComment: true,
          priorNoticeNeeded: false,
        },
      },
      {
        _id: 'lt_hghgf',
        name: 'hghgf',
        isSetup: true,
        quota: '0.00 days',
        endOfYear: 'Carry Forward First Pay',
        config: {
          quotaType: 'limited',
          annualEntitlement: 0,
          accrualRateType: 'periodically',
          accrualFrequency: 'Once every month',
          onDay: 1,
          variesEachMonth: false,
          attendanceDaysWorked: 20,
          attendanceDaysEarned: 1,
          leaveExpires: false,
          leaveExpiresUnit: 'Day',
          restrictAttendance: false,
          noAccrualIfOnLeave: false,
          noAccrualIfBalanceExceeds: false,
          noLeaveIfJoinAfter: false,
          allowManagersMoreLeave: true,
          employeeOverdraft: false,
          overdraftDays: 0,
          accrueByTenure: false,
          yearEndAction: 'Carry Forward First Pay',
          maxCarryForwardDays: 18,
          encashmentFormula: 'Gross Salary',
          processMonth: 'December',
          roundBalances: false,
          mandatoryComment: true,
          priorNoticeNeeded: false,
        },
      },
    ],
  },
  {
    id: 'plan_april',
    name: 'leave plan april',
    calendarType: 'month',
    calendarLabel: 'Apr - Mar',
    startMonth: 'Apr',
    description: 'Fiscal year leave plan starting April',
    employeesCount: 0,
    showHronePolicy: true,
    uploadCustomDoc: false,
    leaveTypes: [],
  },
];

/* ─── Detail Tabs on Plans Page ─── */
const DETAIL_TABS = ['Configuration', 'Employees', 'Year End Processing'];

/* ─── Setup Wizard Sidebar Steps ─── */
const SETUP_STEPS = [
  { key: 'accrual', label: 'Accrual' },
  { key: 'application', label: 'Leave Application' },
  { key: 'applicability', label: 'Employee Applicability' },
  { key: 'review', label: 'Review & Create' },
];

export default function LeavePlansPage() {
  const { showToast } = useToast();

  /* ── Plans state ── */
  const [plans, setPlans] = useState(INITIAL_PLANS);
  const [selectedPlanId, setSelectedPlanId] = useState(INITIAL_PLANS[0]?.id || null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState('Configuration');

  /* ── Setup Mode (Images 2, 3, 4) ── */
  const [settingUpType, setSettingUpType] = useState(null); // LeaveType object or null
  const [activeSetupStep, setActiveSetupStep] = useState('accrual');
  const [setupForm, setSetupForm] = useState(null);

  /* ── Drawers & Menus ── */
  const [menuOpen, setMenuOpen] = useState(false);
  const [rowMenuOpenId, setRowMenuOpenId] = useState(null);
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
    const assignedNames = new Set(selectedPlan.leaveTypes.map((t) => t.name.toLowerCase()));
    return availableLeaveTypes.filter((t) => !assignedNames.has(t.name.toLowerCase()));
  }, [selectedPlan, availableLeaveTypes]);

  /* ── Open Setup Wizard for a Leave Type (Images 2, 3, 4) ── */
  const handleOpenSetup = (lt) => {
    setSettingUpType(lt);
    setActiveSetupStep('accrual');
    setSetupForm({
      quotaType: lt.config?.quotaType || 'limited',
      annualEntitlement: lt.config?.annualEntitlement ?? 12,
      accrualRateType: lt.config?.accrualRateType || 'periodically',
      accrualFrequency: lt.config?.accrualFrequency || 'Once every month',
      onDay: lt.config?.onDay ?? 1,
      variesEachMonth: lt.config?.variesEachMonth ?? false,
      attendanceDaysWorked: lt.config?.attendanceDaysWorked ?? 20,
      attendanceDaysEarned: lt.config?.attendanceDaysEarned ?? 1,
      leaveExpires: lt.config?.leaveExpires ?? false,
      leaveExpiresUnit: lt.config?.leaveExpiresUnit || 'Day',
      restrictAttendance: lt.config?.restrictAttendance ?? false,
      noAccrualIfOnLeave: lt.config?.noAccrualIfOnLeave ?? false,
      noAccrualIfBalanceExceeds: lt.config?.noAccrualIfBalanceExceeds ?? false,
      noLeaveIfJoinAfter: lt.config?.noLeaveIfJoinAfter ?? false,
      allowManagersMoreLeave: lt.config?.allowManagersMoreLeave ?? true,
      employeeOverdraft: lt.config?.employeeOverdraft ?? false,
      overdraftDays: lt.config?.overdraftDays ?? 0,
      accrueByTenure: lt.config?.accrueByTenure ?? false,
      yearEndAction: lt.config?.yearEndAction || 'Carry Forward All',
      maxCarryForwardDays: lt.config?.maxCarryForwardDays ?? 18,
      encashmentFormula: lt.config?.encashmentFormula || 'Gross Salary',
      processMonth: lt.config?.processMonth || 'December',
      roundBalances: lt.config?.roundBalances ?? false,
      mandatoryComment: lt.config?.mandatoryComment ?? true,
      priorNoticeNeeded: lt.config?.priorNoticeNeeded ?? false,
    });
  };

  /* ── Save Setup Wizard Changes ── */
  const handleSaveSetup = () => {
    if (!selectedPlan || !settingUpType) return;
    const isLimited = setupForm.quotaType === 'limited';
    const quotaDisplay = isLimited ? `${Number(setupForm.annualEntitlement).toFixed(2)} days` : 'Unlimited';

    setPlans((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPlan.id) return p;
        return {
          ...p,
          leaveTypes: p.leaveTypes.map((t) => {
            if (t._id !== settingUpType._id) return t;
            return {
              ...t,
              isSetup: true,
              quota: quotaDisplay,
              endOfYear: setupForm.yearEndAction,
              config: { ...setupForm },
            };
          }),
        };
      })
    );

    showToast(`Leave policy for "${settingUpType.name}" updated successfully`);
    setSettingUpType(null);
  };

  /* ── Create New Plan ── */
  const handleSavePlan = (e) => {
    e.preventDefault();
    if (!newPlanName.trim()) return;
    const newPlan = {
      id: `plan_${Date.now()}`,
      name: newPlanName.trim(),
      calendarType,
      calendarLabel: calendarType === 'joining' ? 'Joining Date' : 'Jan - Dec',
      startMonth: calendarType === 'month' ? startDate || 'Jan' : null,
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

  /* ── Delete Plan ── */
  const handleDeletePlan = (planId) => {
    setPlans((prev) => prev.filter((p) => p.id !== planId));
    if (selectedPlanId === planId) {
      const remaining = plans.filter((p) => p.id !== planId);
      setSelectedPlanId(remaining[0]?.id || null);
    }
    setMenuOpen(false);
    showToast('Leave plan deleted');
  };

  /* ── Assign Leave Types to Plan ── */
  const handleSaveAssignedTypes = (typesToAdd) => {
    if (!selectedPlan) return;
    const newEntries = typesToAdd.map((lt) => ({
      _id: lt._id,
      name: lt.name,
      isSetup: false,
      quota: 'Not Setup',
      endOfYear: 'Not Setup',
      config: {
        quotaType: 'limited',
        annualEntitlement: lt.defaultDaysPerYear || 12,
        accrualRateType: 'periodically',
        accrualFrequency: 'Once every month',
        onDay: 1,
        variesEachMonth: false,
        attendanceDaysWorked: 20,
        attendanceDaysEarned: 1,
        leaveExpires: false,
        leaveExpiresUnit: 'Day',
        restrictAttendance: false,
        noAccrualIfOnLeave: false,
        noAccrualIfBalanceExceeds: false,
        noLeaveIfJoinAfter: false,
        allowManagersMoreLeave: true,
        employeeOverdraft: false,
        overdraftDays: 0,
        accrueByTenure: false,
        yearEndAction: 'Carry Forward All',
        maxCarryForwardDays: 18,
        encashmentFormula: 'Gross Salary',
        processMonth: 'December',
        roundBalances: false,
        mandatoryComment: true,
        priorNoticeNeeded: false,
      },
    }));

    setPlans((prev) =>
      prev.map((p) =>
        p.id === selectedPlan.id ? { ...p, leaveTypes: [...p.leaveTypes, ...newEntries] } : p
      )
    );
    setAssignTypesOpen(false);
    showToast(`${newEntries.length} leave type(s) assigned to ${selectedPlan.name}`);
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
    setRowMenuOpenId(null);
    showToast('Leave type removed');
  };

  /* ═══════════════════════════════════════════════════════════════════
     VIEW B: ENTITLE & ACCRUAL SETUP WIZARD (Images 2, 3, 4)
     ═══════════════════════════════════════════════════════════════════ */
  if (settingUpType && setupForm) {
    return (
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden font-sans transition-colors">
        {/* Top Header / Breadcrumbs */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSettingUpType(null)}
            className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
          >
            <ArrowLeft size={16} />
            Back to Leave Plans
          </button>

          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {settingUpType.name}
          </h2>

          <span className="px-3 py-1 text-xs font-semibold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            Editing
          </span>
        </div>

        {/* Wizard Layout: Left Step Navigation + Right Form Area */}
        <div className="flex min-h-[640px]">
          {/* Left Step Sidebar */}
          <div className="w-56 shrink-0 border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between bg-slate-50/50 dark:bg-slate-900/50">
            <nav className="space-y-1">
              {SETUP_STEPS.map((step) => {
                const isActive = activeSetupStep === step.key;
                return (
                  <button
                    key={step.key}
                    type="button"
                    onClick={() => setActiveSetupStep(step.key)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                      isActive
                        ? 'border-l-[3px] border-blue-600 bg-blue-50/60 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border-l-[3px] border-transparent'
                    }`}
                  >
                    {step.label}
                  </button>
                );
              })}
            </nav>

            {/* Bottom Save Changes Button */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleSaveSetup}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#00a86b] hover:bg-[#00925d] text-white text-xs font-bold shadow-xs transition"
              >
                <Check size={16} />
                Save Changes
              </button>
            </div>
          </div>

          {/* Right Content Area: Entitlement & Accrual Form (Images 2, 3, 4) */}
          <div className="flex-1 p-6 md:p-8 overflow-y-auto space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Entitlement & Accrual
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Configure how leave credits are earned and allocated
              </p>
            </div>

            {/* ── CARD 1: Yearly Quota ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Yearly Quota
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    Quota Type
                  </label>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setSetupForm({ ...setupForm, quotaType: 'limited' })}
                      className={`px-6 py-1.5 text-xs font-bold rounded-md transition ${
                        setupForm.quotaType === 'limited'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                      }`}
                    >
                      Limited
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetupForm({ ...setupForm, quotaType: 'unlimited' })}
                      className={`px-6 py-1.5 text-xs font-bold rounded-md transition ${
                        setupForm.quotaType === 'unlimited'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                      }`}
                    >
                      Unlimited
                    </button>
                  </div>
                </div>

                {setupForm.quotaType === 'limited' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                      Annual Entitlement
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={setupForm.annualEntitlement}
                      onChange={(e) =>
                        setSetupForm({ ...setupForm, annualEntitlement: Number(e.target.value) })
                      }
                      className="w-full sm:w-64 px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* ── CARD 2: Allocation & Accrual Rate (Periodically, Attendance Based, Grant Immediately) ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Allocation & Accrual Rate
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  How are leave credits allocated to employees?
                </p>
              </div>

              {/* 3 Selectable Tiles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {/* Tile 1: Periodically (Image 2) */}
                <button
                  type="button"
                  onClick={() => setSetupForm({ ...setupForm, accrualRateType: 'periodically' })}
                  className={`p-4 rounded-xl border text-left transition flex flex-col justify-between ${
                    setupForm.accrualRateType === 'periodically'
                      ? 'border-[#00a86b] bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 mb-3">
                    <CalendarDays size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Periodically</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      Credits accrue on a regular schedule (monthly, quarterly, etc.)
                    </p>
                  </div>
                </button>

                {/* Tile 2: Attendance Based (Image 3) */}
                <button
                  type="button"
                  onClick={() => setSetupForm({ ...setupForm, accrualRateType: 'attendance' })}
                  className={`p-4 rounded-xl border text-left transition flex flex-col justify-between ${
                    setupForm.accrualRateType === 'attendance'
                      ? 'border-[#00a86b] bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 mb-3">
                    <BarChart2 size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Attendance Based</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      Credits earned based on days worked
                    </p>
                  </div>
                </button>

                {/* Tile 3: Grant Immediately (Image 4) */}
                <button
                  type="button"
                  onClick={() => setSetupForm({ ...setupForm, accrualRateType: 'immediate' })}
                  className={`p-4 rounded-xl border text-left transition flex flex-col justify-between ${
                    setupForm.accrualRateType === 'immediate'
                      ? 'border-[#00a86b] bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-500 mb-3">
                    <Zap size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">Grant Immediately</h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      Full quota granted at start of period
                    </p>
                  </div>
                </button>
              </div>

              {/* Dynamic Sub-Settings for Rate Type */}
              {setupForm.accrualRateType === 'periodically' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 bg-slate-50/50 dark:bg-slate-800/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Accrual Frequency
                      </label>
                      <select
                        value={setupForm.accrualFrequency}
                        onChange={(e) =>
                          setSetupForm({ ...setupForm, accrualFrequency: e.target.value })
                        }
                        className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                      >
                        <option value="Once every month">Once every month</option>
                        <option value="Quarterly">Quarterly</option>
                        <option value="Half-yearly">Half-yearly</option>
                        <option value="Yearly">Yearly</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        On Day
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          max="31"
                          value={setupForm.onDay}
                          onChange={(e) =>
                            setSetupForm({ ...setupForm, onDay: Number(e.target.value) })
                          }
                          className="w-20 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          day of every month
                        </span>
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setupForm.variesEachMonth}
                      onChange={(e) =>
                        setSetupForm({ ...setupForm, variesEachMonth: e.target.checked })
                      }
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      Leave accrual varies each month
                    </span>
                  </label>
                </div>
              )}

              {setupForm.accrualRateType === 'attendance' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-800/40">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        For every
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          value={setupForm.attendanceDaysWorked}
                          onChange={(e) =>
                            setSetupForm({
                              ...setupForm,
                              attendanceDaysWorked: Number(e.target.value),
                            })
                          }
                          className="w-24 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">days worked</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Employee earns
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          value={setupForm.attendanceDaysEarned}
                          onChange={(e) =>
                            setSetupForm({
                              ...setupForm,
                              attendanceDaysEarned: Number(e.target.value),
                            })
                          }
                          className="w-24 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                        />
                        <span className="text-xs text-slate-500 dark:text-slate-400">days of leave</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ── CARD 3: Accrual Restrictions (Images 3 & 4) ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Accrual Restrictions
              </h3>

              <div className="space-y-3">
                {/* 1. Leave expires */}
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setupForm.leaveExpires}
                      onChange={(e) =>
                        setSetupForm({ ...setupForm, leaveExpires: e.target.checked })
                      }
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">Leave expires</span>
                  </label>
                  <select
                    value={setupForm.leaveExpiresUnit}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, leaveExpiresUnit: e.target.value })
                    }
                    className="text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 px-2.5 text-slate-700 dark:text-slate-300 focus:outline-none"
                  >
                    <option value="Day">Day</option>
                    <option value="Month">Month</option>
                    <option value="Year">Year</option>
                  </select>
                </div>

                {/* 2. Restrict accrual based on attendance */}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.restrictAttendance}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, restrictAttendance: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Restrict accrual based on attendance
                  </span>
                </label>

                {/* 3. No leave are accrued if on leave */}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.noAccrualIfOnLeave}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, noAccrualIfOnLeave: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    No leave are accrued if an employee is on leave for more than
                  </span>
                </label>

                {/* 4. No leave are accrued when total balance exceeds */}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.noAccrualIfBalanceExceeds}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, noAccrualIfBalanceExceeds: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    No leave are accrued when the total leave balance exceeds
                  </span>
                </label>

                {/* 5. No leave is awarded if joining date after */}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.noLeaveIfJoinAfter}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, noLeaveIfJoinAfter: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    No leave is awarded to employees if the joining date is after
                  </span>
                </label>
              </div>
            </div>

            {/* ── CARD 4: Extra Leave (Images 3 & 4) ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Extra Leave</h3>

              <div className="space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.allowManagersMoreLeave}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, allowManagersMoreLeave: e.target.checked })
                    }
                    className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Allow Reporting Managers to grant more leave than accrued balance
                    </span>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Global admins, HR managers, etc., retain the authority to do so regardless.
                    </p>
                  </div>
                </label>

                <div className="flex items-center gap-2 pl-6">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Employee can take</span>
                  <input
                    type="number"
                    min="0"
                    value={setupForm.overdraftDays}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, overdraftDays: Number(e.target.value) })
                    }
                    className="w-16 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 px-2 text-center text-slate-800 dark:text-slate-200"
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    leave more than their balance
                  </span>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.accrueByTenure}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, accrueByTenure: e.target.checked })
                    }
                    className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Accrue leave based on employee tenure
                    </span>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Calculated from employee joining date
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* ── CARD 5: Year-End Processing (Images 3 & 4) ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Year-End Processing
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  What happens to remaining leave balance at the end of the year?
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Year-End Action
                  </label>
                  <select
                    value={setupForm.yearEndAction}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, yearEndAction: e.target.value })
                    }
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="Carry Forward All">Carry Forward All</option>
                    <option value="Carry Forward First Pay">Carry Forward First Pay</option>
                    <option value="Pay First Carry Forward">Pay First Carry Forward</option>
                    <option value="Lapse All">Lapse All</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Max Carry Forward Days
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={setupForm.maxCarryForwardDays}
                    onChange={(e) =>
                      setSetupForm({
                        ...setupForm,
                        maxCarryForwardDays: Number(e.target.value),
                      })
                    }
                    className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Encashment Formula Based On
                    </label>
                    <select
                      value={setupForm.encashmentFormula}
                      onChange={(e) =>
                        setSetupForm({ ...setupForm, encashmentFormula: e.target.value })
                      }
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                    >
                      <option value="Gross Salary">Gross Salary</option>
                      <option value="Basic Salary">Basic Salary</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Process Month
                    </label>
                    <select
                      value={setupForm.processMonth}
                      onChange={(e) =>
                        setSetupForm({ ...setupForm, processMonth: e.target.value })
                      }
                      className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                    >
                      <option value="December">December</option>
                      <option value="January">January</option>
                      <option value="March">March</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* ── CARD 6: Rounding & Balance Rules ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Scale size={16} className="text-amber-500" />
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Rounding & Balance Rules
                </h3>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.roundBalances}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, roundBalances: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Round leave balances
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setupForm.mandatoryComment}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, mandatoryComment: e.target.checked })
                    }
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    Comment is mandatory while applying
                  </span>
                </label>
              </div>
            </div>

            {/* ── CARD 7: Prior Notice Settings ── */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-purple-500" />
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Prior Notice Settings
                </h3>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={setupForm.priorNoticeNeeded}
                  onChange={(e) =>
                    setSetupForm({ ...setupForm, priorNoticeNeeded: e.target.checked })
                  }
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Prior notice needed
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════
     VIEW A: MAIN LEAVE PLANS & TYPES LIST (Matches Image 1)
     ═══════════════════════════════════════════════════════════════════ */
  return (
    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 sm:p-6 transition-colors font-sans">
      {/* ── Page Header (Image 1) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Leave plans
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configure leave policies/plans for various groups of employees
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            title="Leave plans info"
          >
            <Info size={17} />
          </button>

          <button
            type="button"
            onClick={() => {
              setNewPlanName('');
              setNewPlanDesc('');
              setShowDescField(false);
              setCalendarType('month');
              setStartDate('');
              setAddPlanOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-blue-600 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-950/40 text-xs sm:text-sm font-semibold transition"
          >
            <Plus size={15} />
            Add leave plan
          </button>
        </div>
      </div>

      {/* ── Master-Detail Layout ── */}
      <div className="flex flex-col md:flex-row min-h-[580px] pt-4">
        {/* Left Column: Plans List */}
        <div className="w-full md:w-64 shrink-0 md:pr-6 pb-4 md:pb-0 md:border-r border-slate-200 dark:border-slate-800">
          <div className="relative mb-4">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 tracking-wider uppercase mb-2">
            LEAVE PLANS
          </p>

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
                  <span
                    className={`block text-sm truncate ${
                      isSelected
                        ? 'text-blue-600 dark:text-blue-400 font-semibold'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {plan.name}
                  </span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-normal">
                    {plan.employeesCount} Employees
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Selected Plan Details */}
        <div className="flex-1 md:pl-8 pt-4 md:pt-0 min-w-0">
          {selectedPlan ? (
            <div>
              {/* Header: Plan Name & Actions */}
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {selectedPlan.name}
                </h2>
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

              {/* Subtitle: Calendar Info (e.g., Jan - Dec) */}
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
                <Calendar size={13} className="text-slate-400 dark:text-slate-500" />
                <span>{selectedPlan.calendarLabel || 'Jan - Dec'}</span>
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
                      onClick={() => setAssignTypesOpen(true)}
                      className="px-4 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition mb-5 flex items-center gap-1 shadow-xs"
                    >
                      +Add leave type
                    </button>

                    {/* Table (Exactly matches Image 1) */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              LEAVE TYPE
                            </th>
                            <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              QUOTA
                            </th>
                            <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                              END OF YEAR PROCESSING
                            </th>
                            <th className="py-3.5 px-6 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">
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
                            selectedPlan.leaveTypes.map((lt) => {
                              const isRedQuota = lt.quota === 'Not Setup';
                              const isRedEndOfYear = lt.endOfYear === 'Not Setup';
                              const isMenuOpen = rowMenuOpenId === lt._id;

                              return (
                                <tr
                                  key={lt._id}
                                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition"
                                >
                                  {/* LEAVE TYPE */}
                                  <td className="py-3.5 px-6 font-semibold text-slate-800 dark:text-slate-100 text-xs">
                                    {lt.name}
                                  </td>

                                  {/* QUOTA */}
                                  <td className="py-3.5 px-6">
                                    <span
                                      className={`text-xs ${
                                        isRedQuota
                                          ? 'text-rose-500 font-semibold'
                                          : 'text-slate-600 dark:text-slate-300 font-medium'
                                      }`}
                                    >
                                      {lt.quota}
                                    </span>
                                  </td>

                                  {/* END OF YEAR PROCESSING */}
                                  <td className="py-3.5 px-6">
                                    <span
                                      className={`text-xs ${
                                        isRedEndOfYear
                                          ? 'text-rose-500 font-semibold'
                                          : 'text-slate-600 dark:text-slate-300 font-medium'
                                      }`}
                                    >
                                      {lt.endOfYear}
                                    </span>
                                  </td>

                                  {/* ACTION: [Setup] button + kebab */}
                                  <td className="py-3.5 px-6 text-right">
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenSetup(lt)}
                                        className="px-3.5 py-1 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                                      >
                                        Setup
                                      </button>

                                      <div className="relative">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setRowMenuOpenId(isMenuOpen ? null : lt._id)
                                          }
                                          className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                                        >
                                          <MoreVertical size={16} />
                                        </button>

                                        {isMenuOpen && (
                                          <div className="absolute right-0 top-full mt-1 w-32 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-20 py-1">
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveLeaveType(lt._id)}
                                              className="w-full text-left px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
                                            >
                                              <Trash2 size={13} />
                                              Remove
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeDetailTab === 'Employees' && (
                  <div className="py-20 text-center border border-slate-200 dark:border-slate-800 rounded-xl">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      No employees assigned to this plan
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      Employees can be assigned from the employee profile or bulk import
                    </p>
                  </div>
                )}

                {activeDetailTab === 'Year End Processing' && (
                  <div className="py-20 text-center border border-slate-200 dark:border-slate-800 rounded-xl">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Year end processing settings
                    </p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                      Configure carryover, encashment and lapse rules for the plan's leave types
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm">
              Select or add a leave plan
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          DRAWER 1: Add Leave Plan?
          ═══════════════════════════════════════════════════════════════════ */}
      {addPlanOpen && createPortal(
        <div className="fixed inset-0 z-[70] overflow-hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-md transition-opacity duration-200"
            onClick={() => setAddPlanOpen(false)}
          />

          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200">
              <div className="px-6 py-4.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Add Leave Plan?
                </h2>
                <button
                  type="button"
                  onClick={() => setAddPlanOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X size={18} />
                </button>
              </div>

              <form
                id="add-leave-plan-form"
                onSubmit={handleSavePlan}
                className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-white dark:bg-slate-900"
              >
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
                    className="w-full px-3 py-2.5 rounded-lg border border-blue-500 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>

                {!showDescField ? (
                  <button
                    type="button"
                    onClick={() => setShowDescField(true)}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                  >
                    +Add Description
                  </button>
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
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                    Leave calendar year under this plan
                  </p>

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
                        <div className="mt-2">
                          <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>
                  </label>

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
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        The calendar year for the employee will start from the date of their joining
                        and end on their work anniversary.
                      </p>
                    </div>
                  </label>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                    Leave Policy Explanation
                  </p>

                  <label className="flex items-start gap-2.5 cursor-pointer mb-3">
                    <input
                      type="checkbox"
                      checked={showHronePolicy}
                      onChange={(e) => setShowHronePolicy(e.target.checked)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-800 dark:text-slate-200">
                      Show leave policy explanation generated by HRONE
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadCustomDoc}
                      onChange={(e) => setUploadCustomDoc(e.target.checked)}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-800 dark:text-slate-200">
                      Upload custom leave policy document
                    </span>
                  </label>
                </div>
              </form>

              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setAddPlanOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="add-leave-plan-form"
                  className="px-5 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          DRAWER 2: Assign Leave Types
          ═══════════════════════════════════════════════════════════════════ */}
      {assignTypesOpen && (
        <AssignLeaveTypesDrawer
          onClose={() => setAssignTypesOpen(false)}
          availableTypes={unassignedTypes}
          onAssign={handleSaveAssignedTypes}
        />
      )}
    </div>
  );
}

/* ─── Drawer Component for Assigning Leave Types ─── */
function AssignLeaveTypesDrawer({ onClose, availableTypes, onAssign }) {
  const [selectedIds, setSelectedIds] = useState(availableTypes.map((t) => t._id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSave = () => {
    const toAdd = availableTypes.filter((t) => selectedIds.includes(t._id));
    onAssign(toAdd);
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-hidden" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-md transition-opacity duration-200"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200 font-sans">
          <div className="px-6 py-4.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Assign Leave Types
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Select the leave types to add to the plan
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {availableTypes.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All available leave types are already assigned to this plan.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {availableTypes.map((lt) => {
                  const isChecked = selectedIds.includes(lt._id);
                  return (
                    <label
                      key={lt._id}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        isChecked
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelect(lt._id)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <div className="flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {lt.name}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                          {lt.defaultDaysPerYear || 12} days/year
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1b64f2] hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Check size={14} />
              Save Details
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
