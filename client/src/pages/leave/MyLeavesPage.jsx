import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Plus, XCircle, AlertCircle } from 'lucide-react';
import { leaveApi } from '../../api/leaveApi';
import { selectCurrentUser } from '../../features/auth/authSlice';
import { useToast } from '../../hooks/useToast';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useListParams } from '../../hooks/useListParams';
import {
  Card,
  StatusBadge,
  ConfirmDialog,
  Skeleton,
} from '../../components/ui';
import { formatDate } from '../../utils/format';
import { getApiErrorMessage } from '../../utils/apiError';
import LeaveFormModal from './LeaveFormModal';

export default function MyLeavesPage() {
  const user = useSelector(selectCurrentUser);
  const hasProfile = Boolean(user?.employee);
  const { showToast } = useToast();

  const leaveTypes = useApiQuery((signal) => leaveApi.leaveTypes({ signal }), [], { enabled: hasProfile });
  const balance = useApiQuery((signal) => leaveApi.myBalance({ signal }), [], { enabled: hasProfile });
  const list = useListParams({ pageSize: 50, sort: '-createdAt', filters: { status: '' } });
  const leaves = useApiQuery(
    (signal) => leaveApi.myLeaves(list.params, { signal }),
    [JSON.stringify(list.params)],
    { enabled: hasProfile }
  );

  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const handleApply = async (values) => {
    setSubmitting(true);
    setFormError(null);
    try {
      await leaveApi.apply(values);
      showToast({ title: 'Leave request submitted', message: 'Your manager has been notified.' });
      setFormOpen(false);
      leaves.refetch();
      balance.refetch();
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Unable to submit the request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await leaveApi.cancel(cancelTarget._id);
      showToast('Leave request cancelled');
      setCancelTarget(null);
      leaves.refetch();
      balance.refetch();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to cancel the request.'), 'error');
    } finally {
      setCancelling(false);
    }
  };

  const applications = leaves.data || [];
  const balancesList = balance.data || [];

  return (
    <div className="space-y-8 pb-12">
      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 1: LEAVE BALANCES (Matching Screenshot Header & Cards)
          ═══════════════════════════════════════════════════════════════════ */}
      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          LEAVE BALANCES
        </h2>

        {balance.status === 'loading' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-2xl" />
            ))}
          </div>
        ) : balancesList.length === 0 ? (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs text-slate-500">
            No leave balances configured yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {balancesList.map((lb) => {
              const consumed = lb.used + lb.pending;
              const remaining = lb.remaining;
              return (
                <div
                  key={lb.leaveTypeId}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                      {lb.leaveType}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full">
                      {remaining} Available
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {remaining}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">/ {lb.allocated} Days</span>
                  </div>

                  {/* Micro Progress Bar */}
                  <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-3 overflow-hidden">
                    <div
                      className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (consumed / (lb.allocated || 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 2: MY APPLICATIONS (+ Request Leave Button & Table)
          ═══════════════════════════════════════════════════════════════════ */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            MY APPLICATIONS
          </h2>

          {/* Green Request Leave CTA (Exact match to screenshot) */}
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00a86b] hover:bg-[#00925c] active:scale-[0.99] text-white text-xs font-bold shadow-xs transition"
          >
            <Plus size={15} />
            <span>Request Leave</span>
          </button>
        </div>

        {/* Table Container (Rounded border with table matching screenshot) */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 text-[10.5px] uppercase font-bold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-5">LEAVE TYPE</th>
                  <th className="py-3 px-4">DURATION</th>
                  <th className="py-3 px-4">DAYS</th>
                  <th className="py-3 px-4">REASON</th>
                  <th className="py-3 px-4">APPLIED ON</th>
                  <th className="py-3 px-4">STATUS</th>
                  <th className="py-3 px-5">APPROVED BY</th>
                  <th className="py-3 px-3 text-right"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leaves.status === 'loading' ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                      Loading leave applications...
                    </td>
                  </tr>
                ) : applications.length === 0 ? (
                  /* Empty state matching exact screenshot text */
                  <tr>
                    <td colSpan={8} className="py-14 text-center text-slate-400 text-xs font-medium">
                      No leave applications found
                    </td>
                  </tr>
                ) : (
                  applications.map((item) => (
                    <tr
                      key={item._id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition"
                    >
                      <td className="py-3.5 px-5 font-bold text-slate-800 dark:text-slate-100">
                        {item.leaveType?.name || 'General Leave'}
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatDate(item.startDate)} – {formatDate(item.endDate)}
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200">
                        {item.days} {item.days === 1 ? 'day' : 'days'}
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 max-w-xs truncate" title={item.reason}>
                        {item.reason || '—'}
                      </td>

                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>

                      <td className="py-3.5 px-4">
                        <StatusBadge status={item.status} />
                      </td>

                      <td className="py-3.5 px-5 text-slate-500">
                        {item.approvedBy
                          ? `${item.approvedBy.firstName || ''} ${item.approvedBy.lastName || ''}`.trim() || 'HR Admin'
                          : item.status === 'Approved'
                          ? 'Manager / HR'
                          : '—'}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        {item.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(item)}
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Cancel request"
                          >
                            <XCircle size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Request Leave Modal (Matching Image 2) */}
      <LeaveFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={handleApply}
        leaveTypes={leaveTypes.data || []}
        balance={balancesList}
        submitting={submitting}
        serverError={formError}
      />

      {/* Confirm Cancellation Dialog */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        title="Cancel leave request"
        message={
          cancelTarget
            ? `Are you sure you want to cancel your ${cancelTarget.leaveType?.name} request for ${formatDate(cancelTarget.startDate)} – ${formatDate(cancelTarget.endDate)}?`
            : ''
        }
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        loading={cancelling}
      />
    </div>
  );
}
