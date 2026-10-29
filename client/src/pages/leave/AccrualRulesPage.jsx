import { useState } from 'react';
import {
  Settings,
  Calendar,
  Clock,
  ShieldAlert,
  ArrowRight,
  CheckCircle2,
  Save,
  HelpCircle,
} from 'lucide-react';
import { PageHeader, Button, Card, CardHeader } from '../../components/ui';
import { useToast } from '../../hooks/useToast';

export default function AccrualRulesPage() {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  // Accrual rules state
  const [frequency, setFrequency] = useState('monthly');
  const [proration, setProration] = useState(true);
  const [probationLock, setProbationLock] = useState(true);
  const [probationDays, setProbationDays] = useState(90);
  const [allowUnpaidDuringProbation, setAllowUnpaidDuringProbation] = useState(true);
  const [maxCarryover, setMaxCarryover] = useState(5);
  const [encashmentEnabled, setEncashmentEnabled] = useState(true);
  const [maxEncashmentDays, setMaxEncashmentDays] = useState(10);

  const handleSave = () => {
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      showToast('Accrual & Carryover rules updated successfully');
    }, 600);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accrual Rules"
        description="Configure automated periodic leave crediting, probation eligibility, and year-end carryover policies."
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={Save}
            onClick={handleSave}
            loading={saving}
            className="bg-[#563dbe] hover:bg-[#4a33ab] text-white"
          >
            Save Rules
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Section 1: Accrual Frequency */}
        <Card>
          <CardHeader
            title="Accrual Cycle & Frequency"
            subtitle="When and how leaves are credited to employee balance accounts"
          />
          <div className="p-5 space-y-4">
            <div className="space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Credit Frequency
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setFrequency('monthly')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    frequency === 'monthly'
                      ? 'border-[#563dbe] bg-indigo-50/40 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <p className="font-bold text-xs text-slate-900 dark:text-white">Monthly</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Credited on 1st of each month</p>
                </button>

                <button
                  type="button"
                  onClick={() => setFrequency('quarterly')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    frequency === 'quarterly'
                      ? 'border-[#563dbe] bg-indigo-50/40 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <p className="font-bold text-xs text-slate-900 dark:text-white">Quarterly</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Every 3 months in advance</p>
                </button>

                <button
                  type="button"
                  onClick={() => setFrequency('annual')}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    frequency === 'annual'
                      ? 'border-[#563dbe] bg-indigo-50/40 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <p className="font-bold text-xs text-slate-900 dark:text-white">Annually</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Full quota upfront on Jan 1st</p>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id="prorationToggle"
                  checked={proration}
                  onChange={(e) => setProration(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#563dbe] focus:ring-[#563dbe]"
                />
                <div>
                  <label htmlFor="prorationToggle" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Prorate First Month for New Joiners
                  </label>
                  <p className="text-xs text-slate-500">
                    Employees joining mid-month receive proportionate leave based on remaining working days in the month.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Section 2: Probation & Lockout Rules */}
        <Card>
          <CardHeader
            title="Probation Restrictions"
            subtitle="Policies for new employees in their probationary tenure"
          />
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id="probationToggle"
                checked={probationLock}
                onChange={(e) => setProbationLock(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-[#563dbe] focus:ring-[#563dbe]"
              />
              <div>
                <label htmlFor="probationToggle" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Restrict Paid Leave Application During Probation
                </label>
                <p className="text-xs text-slate-500">
                  Prevents probationers from applying for casual or privilege leaves until confirmation.
                </p>
              </div>
            </div>

            {probationLock && (
              <div className="pl-7 space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Standard Probation Duration (Days)
                  </label>
                  <input
                    type="number"
                    value={probationDays}
                    onChange={(e) => setProbationDays(Number(e.target.value))}
                    className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 px-3 text-xs"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="unpaidAllowed"
                    checked={allowUnpaidDuringProbation}
                    onChange={(e) => setAllowUnpaidDuringProbation(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#563dbe]"
                  />
                  <label htmlFor="unpaidAllowed" className="text-xs text-slate-600 dark:text-slate-400">
                    Allow Loss of Pay (LOP) / Unpaid Leaves for emergency medical situations
                  </label>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* Section 3: Year-end Carryover & Encashment */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Year-End Carryover & Encashment Policy"
            subtitle="Rules when moving from current financial year into next year"
          />
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                Maximum Unused Days Eligible for Carryover
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  value={maxCarryover}
                  onChange={(e) => setMaxCarryover(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs font-bold"
                />
                <span className="text-xs text-slate-500">Days carried forward to next fiscal year</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Any unused days exceeding this limit will automatically lapse on March 31st / Dec 31st.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="encashmentToggle"
                  checked={encashmentEnabled}
                  onChange={(e) => setEncashmentEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#563dbe] focus:ring-[#563dbe]"
                />
                <label htmlFor="encashmentToggle" className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Enable Leave Encashment on Exit / Year-End
                </label>
              </div>

              {encashmentEnabled && (
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="number"
                    value={maxEncashmentDays}
                    onChange={(e) => setMaxEncashmentDays(Number(e.target.value))}
                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs font-bold"
                  />
                  <span className="text-xs text-slate-500">Maximum encashable days</span>
                </div>
              )}
              <p className="text-[11px] text-slate-400">
                Calculated at 1/30th of monthly gross pay per eligible day during final settlement.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

