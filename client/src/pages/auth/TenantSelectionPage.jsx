import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowRight, Building2, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import {
  clearTenantSelection,
  selectAuthStatus,
  selectTenantSelection,
  selectTenantUser,
} from '../../features/auth/authSlice';

export default function TenantSelectionPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const status = useSelector(selectAuthStatus);
  const selection = useSelector(selectTenantSelection);
  const selectionLoading = useSelector((state) => state.auth.selectionLoading);
  const selectionError = useSelector((state) => state.auth.selectionError);
  const [selectedTenantId, setSelectedTenantId] = useState('');

  useEffect(() => {
    if (!selectedTenantId && selection?.tenants?.length === 1) {
      setSelectedTenantId(String(selection.tenants[0].id));
    }
  }, [selection, selectedTenantId]);

  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  if (!selection?.selectionToken || status !== 'tenant-selection') return <Navigate to="/login" replace />;

  const handleContinue = async (event) => {
    event.preventDefault();
    if (!selectedTenantId || selectionLoading) return;
    const result = await dispatch(selectTenantUser({
      selectionToken: selection.selectionToken,
      tenantId: selectedTenantId,
    }));
    if (selectTenantUser.fulfilled.match(result)) navigate('/dashboard', { replace: true });
  };

  const handleCancel = () => {
    dispatch(clearTenantSelection());
    navigate('/login', { replace: true });
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950 sm:flex sm:items-center sm:justify-center">
      <section className="mx-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300">
          <Building2 size={24} />
        </div>
        <div className="mb-7">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-400">Organization access</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Choose your organization</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
            Your account belongs to more than one organization. Select where you want to continue.
          </p>
        </div>

        <form onSubmit={handleContinue}>
          <div className="space-y-3">
            {selection.tenants?.map((tenant) => {
              const active = String(selectedTenantId) === String(tenant.id);
              return (
                <button
                  key={tenant.id}
                  type="button"
                  onClick={() => setSelectedTenantId(String(tenant.id))}
                  className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition ${active
                    ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-500/15 dark:border-primary-400 dark:bg-primary-500/10'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                  aria-pressed={active}
                >
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-primary-100 text-primary-700 dark:bg-primary-400/15 dark:text-primary-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'}`}>
                    <Building2 size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900 dark:text-white">{tenant.name}</span>
                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{tenant.type} · {tenant.role?.replaceAll('_', ' ')}</span>
                  </span>
                  {active && <ShieldCheck size={20} className="shrink-0 text-primary-600 dark:text-primary-300" />}
                </button>
              );
            })}
          </div>

          {selectionError && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{selectionError}</p>
          )}

          <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut size={16} /> Back to sign in
            </button>
            <button
              type="submit"
              disabled={!selectedTenantId || selectionLoading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {selectionLoading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
              Continue
            </button>
          </div>
          <p className="mt-5 text-center text-xs text-slate-400">This secure selection expires in a few minutes.</p>
        </form>
      </section>
    </main>
  );
}
