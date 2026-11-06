import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { leaveApi } from '../../api/leaveApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { isCancelledRequest } from '../../utils/apiError';
import { Alert } from '../../components/ui';

const schema = z
  .object({
    leaveType: z.string().min(1, 'Leave type is required'),
    startDate: z.string().min(1, 'Start date is required'),
    endDate: z.string().min(1, 'End date is required'),
    durationType: z.enum(['Full Day', 'First Half', 'Second Half', 'Quarter Day']).optional(),
    reason: z.string().trim().min(3, 'Please provide a short reason').max(500, 'Keep the reason under 500 characters'),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date cannot be before start date',
    path: ['endDate'],
  });

function useLeavePreview(startDate, endDate) {
  const [preview, setPreview] = useState(null);
  const valid = startDate && endDate && endDate >= startDate;

  useEffect(() => {
    if (!valid) {
      setPreview(null);
      return undefined;
    }
    const controller = new AbortController();
    leaveApi
      .preview(startDate, endDate, { signal: controller.signal })
      .then(({ data }) => setPreview(data.data))
      .catch((err) => {
        if (!isCancelledRequest(err)) setPreview(null);
      });
    return () => controller.abort();
  }, [valid, startDate, endDate]);

  return valid ? preview : null;
}

function describePreview(preview) {
  const parts = [];
  if (preview.weekendDays) parts.push(`${preview.weekendDays} weekend day${preview.weekendDays === 1 ? '' : 's'}`);
  if (preview.holidayDays) parts.push(`${preview.holidayDays} holiday${preview.holidayDays === 1 ? '' : 's'} (${preview.holidays.join(', ')})`);
  return parts.length ? ` — ${parts.join(' and ')} not counted` : '';
}

export default function LeaveFormModal({
  open,
  isOpen,
  onClose,
  onSubmit,
  leaveTypes: propLeaveTypes,
  balance: propBalance,
  submitting,
  serverError,
}) {
  const isModalOpen = Boolean(open ?? isOpen);

  const typesQuery = useApiQuery(
    (signal) => leaveApi.leaveTypes({ signal }),
    [],
    { enabled: isModalOpen && !propLeaveTypes }
  );
  const balanceQuery = useApiQuery(
    (signal) => leaveApi.myBalance({ signal }),
    [],
    { enabled: isModalOpen && !propBalance }
  );

  const leaveTypes = propLeaveTypes || typesQuery.data || [];
  const balance = propBalance || balanceQuery.data || [];

  const selectRef = useRef(null);
  const [durationType, setDurationType] = useState('Full Day');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (isModalOpen) {
      reset({
        leaveType: leaveTypes[0]?._id || '',
        startDate: '',
        endDate: '',
        durationType: 'Full Day',
        reason: '',
      });
      setDurationType('Full Day');
      requestAnimationFrame(() => {
        selectRef.current?.focus();
      });
    }
  }, [isModalOpen, leaveTypes, reset]);

  const [leaveType, startDate, endDate] = watch(['leaveType', 'startDate', 'endDate']);
  const preview = useLeavePreview(startDate, endDate);
  const days = preview?.days ?? 0;

  const selectedBalance = useMemo(
    () => balance.find((b) => b.leaveTypeId === leaveType),
    [balance, leaveType]
  );
  const selectedType = useMemo(
    () => leaveTypes.find((t) => t._id === leaveType),
    [leaveTypes, leaveType]
  );

  const exceeds = Boolean(selectedBalance && days > selectedBalance.remaining);
  const noWorkingDays = Boolean(preview && preview.days === 0);

  const handleDurationSelect = (type) => {
    setDurationType(type);
    setValue('durationType', type);
    if (type !== 'Full Day') {
      const currentStart = watch('startDate');
      if (currentStart) {
        setValue('endDate', currentStart);
      }
    }
  };

  const onFormSubmit = (data) => {
    const finalReason =
      data.durationType && data.durationType !== 'Full Day'
        ? `[${data.durationType}] ${data.reason}`
        : data.reason;

    onSubmit({
      leaveType: data.leaveType,
      startDate: data.startDate,
      endDate: data.endDate,
      reason: finalReason,
    });
  };

  const { ref: registeredSelectRef, ...selectProps } = register('leaveType');

  if (!isModalOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-[480px] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 p-7 animate-scale-in"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Request Leave
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Fill in the details below to submit your leave application
          </p>
        </div>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4" noValidate>
          {serverError && <Alert tone="danger">{serverError}</Alert>}

          {/* 1. Leave Type * */}
          <div>
            <label
              htmlFor="leave-type-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Leave Type <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <select
                id="leave-type-select"
                aria-label="Leave Type"
                ref={(el) => {
                  registeredSelectRef(el);
                  selectRef.current = el;
                }}
                {...selectProps}
                className={`w-full appearance-none rounded-xl border bg-white dark:bg-slate-800 py-2.5 px-3.5 pr-10 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 ${
                  errors.leaveType ? 'border-rose-400' : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                {leaveTypes.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                    {t.isPaid === false ? ' (unpaid)' : ''}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>
            {errors.leaveType && (
              <p className="mt-1 text-[11px] text-rose-500">{errors.leaveType.message}</p>
            )}
            {selectedBalance && (
              <p className="mt-1 text-[11px] text-slate-400">
                {selectedBalance.remaining} of {selectedBalance.allocated} days remaining this year
                {selectedType?.isPaid === false ? ' · unpaid leave' : ''}
              </p>
            )}
          </div>

          {/* 2. Start Date * & End Date * */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="start-date-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Start Date <span className="text-rose-500">*</span>
              </label>
              <input
                id="start-date-input"
                aria-label="Start Date"
                type="date"
                placeholder="dd-mm-yyyy"
                className={`w-full rounded-xl border bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 ${
                  errors.startDate ? 'border-rose-400' : 'border-slate-300 dark:border-slate-700'
                }`}
                {...register('startDate')}
              />
              {errors.startDate && (
                <p className="mt-1 text-[11px] text-rose-500">{errors.startDate.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="end-date-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                End Date <span className="text-rose-500">*</span>
              </label>
              <input
                id="end-date-input"
                aria-label="End Date"
                type="date"
                placeholder="dd-mm-yyyy"
                min={startDate || undefined}
                className={`w-full rounded-xl border bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 ${
                  errors.endDate ? 'border-rose-400' : 'border-slate-300 dark:border-slate-700'
                }`}
                {...register('endDate')}
              />
              {errors.endDate && (
                <p className="mt-1 text-[11px] text-rose-500">{errors.endDate.message}</p>
              )}
            </div>
          </div>

          {/* 3. Duration Type (4 Pill Buttons: Full Day, First Half, Second Half, Quarter Day) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Duration Type
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['Full Day', 'First Half', 'Second Half', 'Quarter Day'].map((type) => {
                const isSelected = durationType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleDurationSelect(type)}
                    className={`py-2 px-2 text-[11px] font-medium rounded-xl border transition text-center whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#00a86b] border-[#00a86b] text-white shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Reason * */}
          <div>
            <label
              htmlFor="reason-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Reason <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="reason-input"
              aria-label="Reason"
              rows={4}
              placeholder="Briefly explain the reason for leave..."
              className={`w-full rounded-xl border bg-white dark:bg-slate-800 p-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 ${
                errors.reason ? 'border-rose-400' : 'border-slate-300 dark:border-slate-700'
              }`}
              {...register('reason')}
            />
            {errors.reason && (
              <p className="mt-1 text-[11px] text-rose-500">{errors.reason.message}</p>
            )}
          </div>

          {/* Live Preview Alerts */}
          {preview && (
            <Alert tone={exceeds || noWorkingDays ? 'danger' : 'info'} role="status">
              {noWorkingDays
                ? 'The selected dates contain no working days — weekends and holidays are not counted as leave.'
                : exceeds
                ? `This request needs ${days} working day${days === 1 ? '' : 's'} but only ${selectedBalance.remaining} remain for ${selectedBalance.leaveType}.`
                : `${days} working day${days === 1 ? '' : 's'} will be requested${describePreview(preview)}.`}
            </Alert>
          )}

          {/* 5. Footer Buttons: Cancel + Submit Application */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || exceeds || noWorkingDays}
              aria-label="Submit request"
              className="px-5 py-2 rounded-xl bg-[#00a86b] hover:bg-[#00925c] active:scale-[0.99] text-white text-xs font-bold transition shadow-xs disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
