import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Tag,
  CheckCircle2,
  DollarSign,
  FileText,
  Search,
  Plus,
  X,
  Pencil,
  Trash2,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  PlusCircle,
  MinusCircle,
  MoreVertical,
} from 'lucide-react';
import { leaveApi } from '../../api/leaveApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import { Badge, StatusBadge, Skeleton, ErrorState } from '../../components/ui';
import { getApiErrorMessage } from '../../utils/apiError';

// Helper to deduce or assign standard short codes & categories based on type names
function getShortCode(name) {
  if (!name) return 'LV';
  const clean = name.trim().toUpperCase();
  if (clean.includes('CASUAL')) return 'CL';
  if (clean.includes('SICK')) return 'SL';
  if (clean.includes('PAID') || clean.includes('EARNED')) return 'PL';
  if (clean.includes('LOSS') || clean.includes('UNPAID')) return 'LOP';
  if (clean.includes('MATERNITY')) return 'ML';
  if (clean.includes('PATERNITY')) return 'PTL';
  const words = clean.split(/\s+/);
  if (words.length > 1) return words.map((w) => w[0]).join('').slice(0, 4);
  return clean.slice(0, 3);
}

function getCategory(name) {
  const clean = (name || '').toLowerCase();
  if (clean.includes('sick') || clean.includes('medical')) return 'Sick/Medical';
  if (clean.includes('maternity') || clean.includes('paternity')) return 'Statutory';
  if (clean.includes('paid') || clean.includes('earned')) return 'Privilege';
  return 'Regular';
}

export default function LeaveTypesPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  // Active sub-navigation tab
  const [activeSubTab, setActiveSubTab] = useState('types'); // 'types' | 'plans' | 'balances'

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Drawer / Modal State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingType, setEditingType] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  // Form Fields matching Image 2
  const [typeCategorySelect, setTypeCategorySelect] = useState('Regular');
  const [leaveName, setLeaveName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [description, setDescription] = useState('');
  const [isMedical, setIsMedical] = useState(false);
  const [isPaid, setIsPaid] = useState(true);
  const [quotaPerYear, setQuotaPerYear] = useState(12);

  // More options accordion
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(true);
  const [limitGender, setLimitGender] = useState(false);
  const [selectedGender, setSelectedGender] = useState('All');
  const [restrictMarital, setRestrictMarital] = useState(false);
  const [selectedMarital, setSelectedMarital] = useState('All');
  const [requireReasons, setRequireReasons] = useState(false);
  const [reasonsList, setReasonsList] = useState(['Personal / Family emergency']);

  // Fetch Leave Types
  const { data: typesData, status, error, refetch, isFetching } = useApiQuery(
    (signal) => leaveApi.leaveTypes({ signal }),
    []
  );

  const leaveTypes = useMemo(() => typesData || [], [typesData]);

  // Derived KPI metrics
  const totalTypesCount = leaveTypes.length;
  const activeCount = leaveTypes.length;
  const paidCount = leaveTypes.filter((t) => t.isPaid !== false).length;
  const plansLinkedCount = 3;

  // Filtered rows
  const filteredTypes = useMemo(() => {
    return leaveTypes.filter((t) => {
      const matchSearch =
        t.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        getShortCode(t.name).toLowerCase().includes(searchTerm.toLowerCase());
      const cat = getCategory(t.name);
      const matchCat = selectedCategory === 'ALL' || cat.toLowerCase() === selectedCategory.toLowerCase();
      return matchSearch && matchCat;
    });
  }, [leaveTypes, searchTerm, selectedCategory]);

  const openAddDrawer = () => {
    setEditingType(null);
    setTypeCategorySelect('Regular');
    setLeaveName('');
    setShortCode('');
    setDescription('');
    setIsMedical(false);
    setIsPaid(true);
    setQuotaPerYear(12);
    setLimitGender(false);
    setSelectedGender('All');
    setRestrictMarital(false);
    setSelectedMarital('All');
    setRequireReasons(false);
    setReasonsList(['Personal reason']);
    setFormError(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (item) => {
    setEditingType(item);
    setTypeCategorySelect(getCategory(item.name));
    setLeaveName(item.name || '');
    setShortCode(getShortCode(item.name));
    setDescription(item.description || '');
    setIsMedical(getCategory(item.name) === 'Sick/Medical');
    setIsPaid(item.isPaid !== false);
    setQuotaPerYear(item.defaultDaysPerYear ?? 12);
    setLimitGender(false);
    setSelectedGender('All');
    setRestrictMarital(false);
    setSelectedMarital('All');
    setRequireReasons(false);
    setReasonsList(['General leave reason']);
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleAddReason = () => {
    setReasonsList([...reasonsList, '']);
  };

  const handleRemoveReason = (index) => {
    if (reasonsList.length <= 1) return;
    setReasonsList(reasonsList.filter((_, i) => i !== index));
  };

  const handleReasonChange = (index, val) => {
    const updated = [...reasonsList];
    updated[index] = val;
    setReasonsList(updated);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!leaveName.trim()) {
      setFormError('Please enter a leave name');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: leaveName.trim(),
        defaultDaysPerYear: Number(quotaPerYear) || 12,
        description: description.trim(),
        isPaid: Boolean(isPaid),
      };

      if (editingType) {
        await leaveApi.updateLeaveType(editingType._id, payload);
        showToast('Leave type updated successfully');
      } else {
        await leaveApi.createLeaveType(payload);
        showToast('New leave type created successfully');
      }
      setDrawerOpen(false);
      refetch();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save leave type'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* ═══════════════════════════════════════════════════════════════════
          PAGE HEADER (Matches Image 1)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Leave Types</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Admin · Configuration</p>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          TOP 4 METRIC TILES (Matches Image 1)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Tile 1: Total Types */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-500 flex items-center justify-center shrink-0">
            <Tag size={20} />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
              {totalTypesCount}
            </span>
            <p className="text-xs text-slate-400 font-medium mt-1">Total Types</p>
          </div>
        </div>

        {/* Tile 2: Active */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
              {activeCount}
            </span>
            <p className="text-xs text-slate-400 font-medium mt-1">Active</p>
          </div>
        </div>

        {/* Tile 3: Paid Leaves */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-500 flex items-center justify-center shrink-0">
            <DollarSign size={20} />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
              {paidCount}
            </span>
            <p className="text-xs text-slate-400 font-medium mt-1">Paid Leaves</p>
          </div>
        </div>

        {/* Tile 4: Plans Linked */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-500 flex items-center justify-center shrink-0">
            <FileText size={20} />
          </div>
          <div>
            <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
              {plansLinkedCount}
            </span>
            <p className="text-xs text-slate-400 font-medium mt-1">Plans Linked</p>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          MAIN CARD CONTAINER: SUB-TABS + FILTER BAR + TABLE
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        
        {/* Sub-Navigation Tabs inside the card (Image 1) */}
        <div className="border-b border-slate-200/80 dark:border-slate-800 px-5 pt-3 flex items-center gap-6 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveSubTab('types')}
            className={`pb-3 border-b-2 transition ${
              activeSubTab === 'types'
                ? 'border-[#00a86b] text-[#00a86b] font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
            }`}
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
            onClick={() => navigate('/leaves/balances')}
            className="pb-3 border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white transition"
          >
            Leave Balances
          </button>
        </div>

        {/* Filter bar: Search + Category Select + Green + Add Leave Type Button */}
        <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-64">
              <input
                type="text"
                placeholder="Search leave type..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-9 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-[#00a86b]"
              />
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            </div>

            {/* Category Dropdown */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#00a86b]"
            >
              <option value="ALL">All Categories</option>
              <option value="Regular">Regular</option>
              <option value="Sick/Medical">Sick / Medical</option>
              <option value="Privilege">Privilege / Paid</option>
              <option value="Statutory">Statutory</option>
            </select>
          </div>

          {/* Green CTA: + Add Leave Type (Matches Image 1) */}
          <button
            type="button"
            onClick={openAddDrawer}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#00a86b] hover:bg-[#00925c] active:scale-[0.99] text-white text-xs font-bold transition shadow-xs"
          >
            <Plus size={15} />
            <span>Add Leave Type</span>
          </button>
        </div>

        {/* ═════════════════════════════════════════════════════════════════
            TABLE OF LEAVE TYPES (Headers matching Image 1)
            ═════════════════════════════════════════════════════════════════ */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">LEAVE NAME</th>
                <th className="py-3 px-3">CODE</th>
                <th className="py-3 px-3">CATEGORY</th>
                <th className="py-3 px-3">TYPE</th>
                <th className="py-3 px-3">QUOTA / YR</th>
                <th className="py-3 px-3">ACCRUAL</th>
                <th className="py-3 px-3">SANDWICH</th>
                <th className="py-3 px-3">APPROVAL</th>
                <th className="py-3 px-3">STATUS</th>
                <th className="py-3 px-4 text-right">ACTIONS</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {status === 'loading' ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 text-xs">
                    Loading leave types...
                  </td>
                </tr>
              ) : filteredTypes.length === 0 ? (
                /* Empty state matching Image 1 */
                <tr>
                  <td colSpan={10} className="py-14 text-center">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-2">
                      <FileText size={24} />
                    </div>
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      No leave types found
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Try adjusting your search or filters
                    </p>
                  </td>
                </tr>
              ) : (
                filteredTypes.map((item) => {
                  const code = getShortCode(item.name);
                  const category = getCategory(item.name);
                  const isPaidType = item.isPaid !== false;

                  return (
                    <tr
                      key={item._id}
                      onClick={() => openEditDrawer(item)}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition cursor-pointer"
                    >
                      {/* LEAVE NAME */}
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                        {item.name}
                      </td>

                      {/* CODE */}
                      <td className="py-3.5 px-3">
                        <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                          {code}
                        </span>
                      </td>

                      {/* CATEGORY */}
                      <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300">
                        {category}
                      </td>

                      {/* TYPE (Paid / Unpaid) */}
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isPaidType
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {isPaidType ? 'Paid' : 'Unpaid'}
                        </span>
                      </td>

                      {/* QUOTA / YR */}
                      <td className="py-3.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                        {item.defaultDaysPerYear ?? 12} Days
                      </td>

                      {/* ACCRUAL */}
                      <td className="py-3.5 px-3 text-slate-500">Monthly</td>

                      {/* SANDWICH */}
                      <td className="py-3.5 px-3 text-slate-500">No</td>

                      {/* APPROVAL */}
                      <td className="py-3.5 px-3 text-slate-500">Manager / HR</td>

                      {/* STATUS */}
                      <td className="py-3.5 px-3">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Active
                        </span>
                      </td>

                      {/* ACTIONS */}
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditDrawer(item)}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
                          title="Edit leave type"
                        >
                          <Pencil size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer (Image 1) */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            Showing {filteredTypes.length} of {leaveTypes.length} leave types
          </span>
          <span className="text-[11px]">Click a row to configure details</span>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          DRAWER / SLIDE-IN MODAL: ADD LEAVE TYPE (Matches Image 2 Exactly)
          ═══════════════════════════════════════════════════════════════════ */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setDrawerOpen(false);
          }}
        >
          <div
            className="w-full max-w-[460px] h-full bg-white dark:bg-slate-900 shadow-2xl flex flex-col justify-between overflow-y-auto animate-slide-left"
            role="dialog"
            aria-modal="true"
          >
            {/* Drawer Header */}
            <div>
              <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {editingType ? 'Edit Leave Type' : 'Add Leave Type'}
                </h2>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Drawer Form Body */}
              <form id="add-leave-type-form" onSubmit={handleSave} className="p-6 space-y-4 text-xs">
                {formError && (
                  <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* 1. Select leave type to add */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Select leave type to add
                  </label>
                  <div className="relative">
                    <select
                      value={typeCategorySelect}
                      onChange={(e) => setTypeCategorySelect(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 px-3 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                    >
                      <option value="Regular">Regular</option>
                      <option value="Restricted">Restricted</option>
                      <option value="Compensatory Off">Compensatory Off</option>
                      <option value="Maternity">Maternity</option>
                      <option value="Paternity">Paternity</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Ex. Paid/Sick leave, etc</p>
                </div>

                {/* 2. Leave name & Short Code (Side by side) */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Leave name
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: Jury Duty, Privileged leave etc."
                      value={leaveName}
                      onChange={(e) => setLeaveName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                      required
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Short Code
                      </label>
                      <HelpCircle size={12} className="text-slate-400" />
                    </div>
                    <input
                      type="text"
                      placeholder="EX: PTO"
                      value={shortCode}
                      onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 uppercase"
                    />
                  </div>
                </div>

                {/* Annual Quota Days */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Annual Quota (Days per year)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={quotaPerYear}
                    onChange={(e) => setQuotaPerYear(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* 3. Description textarea */}
                <div>
                  <textarea
                    rows={3}
                    placeholder="Describe when employees should use this leave..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* 4. Classify as Sick/Medical */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="sickMedical"
                    checked={isMedical}
                    onChange={(e) => setIsMedical(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="sickMedical" className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    Classify as Sick/Medical <HelpCircle size={12} className="text-slate-400" />
                  </label>
                </div>

                {/* Paid Leave Checkbox */}
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="paidCheckbox"
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="paidCheckbox" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Paid Leave (credited with full salary entitlement)
                  </label>
                </div>

                {/* 5. More options Accordion */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMoreOptionsOpen(!moreOptionsOpen)}
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 py-1"
                  >
                    {moreOptionsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    <span>More options</span>
                  </button>

                  {moreOptionsOpen && (
                    <div className="space-y-3.5 pl-2 pt-2">
                      {/* Limit to gender */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            id="limitGender"
                            checked={limitGender}
                            onChange={(e) => setLimitGender(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <label htmlFor="limitGender" className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                            Limit to gender
                          </label>

                          <select
                            value={selectedGender}
                            onChange={(e) => setSelectedGender(e.target.value)}
                            disabled={!limitGender}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 px-2.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-50"
                          >
                            <option value="All">Select</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                        {limitGender && selectedGender === 'All' && (
                          <p className="text-[10.5px] text-rose-500 pl-6">Gender is required</p>
                        )}
                      </div>

                      {/* Restrict to employees having marital status */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            id="restrictMarital"
                            checked={restrictMarital}
                            onChange={(e) => setRestrictMarital(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <label htmlFor="restrictMarital" className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                            Restrict to employees having
                          </label>

                          <select
                            value={selectedMarital}
                            onChange={(e) => setSelectedMarital(e.target.value)}
                            disabled={!restrictMarital}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1 px-2.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-50"
                          >
                            <option value="All">Select</option>
                            <option value="Married">Married</option>
                            <option value="Single">Single</option>
                          </select>
                          <span className="text-slate-500 text-xs">marital status</span>
                        </div>
                        {restrictMarital && selectedMarital === 'All' && (
                          <p className="text-[10.5px] text-rose-500 pl-6">Marital status is required</p>
                        )}
                      </div>

                      {/* List of reasons */}
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="requireReasons"
                            checked={requireReasons}
                            onChange={(e) => setRequireReasons(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <label htmlFor="requireReasons" className="text-xs text-slate-700 dark:text-slate-300 font-medium flex items-center gap-1">
                            List of reasons <HelpCircle size={12} className="text-slate-400" />
                          </label>
                        </div>

                        {requireReasons && (
                          <div className="pl-6 space-y-2">
                            <p className="text-[10.5px] text-rose-500">At least one reason is required</p>
                            {reasonsList.map((reason, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Reason for leave"
                                  value={reason}
                                  onChange={(e) => handleReasonChange(idx, e.target.value)}
                                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 px-3 text-xs text-slate-800 dark:text-slate-200"
                                />
                                <button
                                  type="button"
                                  onClick={handleAddReason}
                                  className="text-slate-400 hover:text-blue-600"
                                >
                                  <PlusCircle size={16} />
                                </button>
                                {reasonsList.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveReason(idx)}
                                    className="text-slate-400 hover:text-rose-600"
                                  >
                                    <MinusCircle size={16} />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </form>
            </div>

            {/* Drawer Footer Actions (Matches Image 2) */}
            <div className="p-4 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                disabled={saving}
                className="px-5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="add-leave-type-form"
                disabled={saving}
                className="px-6 py-2 rounded-xl bg-[#60a5fa] hover:bg-blue-600 active:scale-[0.99] text-white text-xs font-bold transition shadow-xs disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
