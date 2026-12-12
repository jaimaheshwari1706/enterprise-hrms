import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Building2, ChevronDown, Loader2 } from 'lucide-react';
import { authApi } from '../api/authApi';
import { switchTenantUser } from '../features/auth/authSlice';

export default function TenantSwitcher() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const switching = useSelector((state) => state.auth.switchingTenant);
  const [tenants, setTenants] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [switchError, setSwitchError] = useState('');

  useEffect(() => {
    let active = true;
    authApi.tenants()
      .then(({ data }) => {
        if (active) setTenants(Array.isArray(data.data) ? data.data : []);
      })
      .catch((error) => {
        if (active) setLoadError(error.response?.data?.message || 'Unable to load organizations');
      });
    return () => { active = false; };
  }, [user?.id]);

  const handleChange = async (event) => {
    const tenantId = event.target.value;
    if (!tenantId || tenantId === String(user?.tenant?.id || '')) return;
    setSwitchError('');
    const result = await dispatch(switchTenantUser(tenantId));
    if (switchTenantUser.rejected.match(result)) {
      setSwitchError(result.payload || 'Organization switch failed');
    } else {
      // Dashboard pages often contain organization-specific filters/state.
      // A full navigation reload ensures no stale view data remains in memory.
      window.location.assign('/dashboard');
    }
  };

  if (loadError || tenants.length < 2) return null;

  return (
    <label className="relative inline-flex max-w-[190px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" title={switchError || 'Switch organization'}>
      {switching ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Building2 size={16} className="shrink-0 text-slate-500" />}
      <span className="sr-only">Active organization</span>
      <select
        aria-label="Switch organization"
        value={String(user?.tenant?.id || '')}
        onChange={handleChange}
        disabled={switching}
        className="max-w-[135px] appearance-none truncate bg-transparent pr-4 text-xs font-medium outline-none disabled:opacity-60"
      >
        {tenants.map((tenant) => (
          <option key={tenant.id} value={String(tenant.id)}>{tenant.name}</option>
        ))}
      </select>
      <ChevronDown size={13} className="pointer-events-none absolute right-2 text-slate-400" />
      {switchError && <span className="sr-only" role="alert">{switchError}</span>}
    </label>
  );
}
