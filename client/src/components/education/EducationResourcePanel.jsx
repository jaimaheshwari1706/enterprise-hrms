import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import { educationApi } from '../../api/educationApi';
import { Button, Card, PageHeader, StatusBadge } from '../ui';
import { getApiErrorMessage } from '../../utils/apiError';
import { useToast } from '../../hooks/useToast';

function readPath(object, path) {
  return String(path || '').split('.').reduce((value, key) => value?.[key], object) ?? '—';
}

function Field({ field, value, onChange, options }) {
  const common = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">{field.label}{field.required ? ' *' : ''}</span>
      {field.type === 'select' ? (
        <select className={common} value={value ?? ''} required={field.required} onChange={(event) => onChange(field.name, event.target.value)}>
          <option value="">{field.placeholder || 'Select…'}</option>
          {(options || field.options || []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      ) : (
        <input
          className={common}
          type={field.type || 'text'}
          min={field.min}
          max={field.max}
          step={field.step}
          maxLength={field.maxLength}
          required={field.required}
          value={value ?? ''}
          placeholder={field.placeholder || ''}
          onChange={(event) => onChange(field.name, event.target.value)}
        />
      )}
    </label>
  );
}

export default function EducationResourcePanel({
  title, description, resource, fields, columns, optionsData = {},
  transform = (values) => values, onCreated, emptyMessage = 'No records have been added yet.', rowAction = null,
  canCreate = true, editable = false, prepareEditValues = null, singularLabel = null,
}) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [values, setValues] = useState({});
  const [editingRow, setEditingRow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [rowActionLoading, setRowActionLoading] = useState('');
  const singular = singularLabel || title.replace(/s$/, '');
  const { showToast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await educationApi.list(resource, { page: 1, limit: 100, search: search || undefined });
      setRows(data.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load records.'));
    } finally {
      setLoading(false);
    }
  }, [resource, search]);

  useEffect(() => { load(); }, [load]);

  const changeValue = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  const startEdit = (row) => {
    const source = prepareEditValues ? prepareEditValues(row) : row;
    const next = {};
    for (const field of fields) {
      const value = String(field.name).split('.').reduce((current, key) => current?.[key], source);
      const scalar = value && typeof value === 'object' && value._id ? String(value._id) : value;
      next[field.name] = field.type === 'date' && scalar
        ? new Date(scalar).toISOString().slice(0, 10)
        : (scalar ?? '');
    }
    setEditingRow(row);
    setValues(next);
    setFormOpen(true);
  };

  const closeForm = () => { setFormOpen(false); setEditingRow(null); setValues({}); };

  const runRowAction = async (row) => {
    if (!rowAction?.onClick) return;
    setRowActionLoading(row._id);
    try {
      await rowAction.onClick(row);
      await load();
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to update this record.'), 'error');
    } finally {
      setRowActionLoading('');
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = transform(values, editingRow);
      if (editingRow) {
        await educationApi.update(resource, editingRow._id, payload);
        showToast(`${singular} updated successfully`);
      } else {
        await educationApi.create(resource, payload);
        showToast(`${singular} created successfully`);
      }
      setValues({});
      setEditingRow(null);
      setFormOpen(false);
      await load();
      onCreated?.();
    } catch (err) {
      showToast(getApiErrorMessage(err, `Unable to create ${title.toLowerCase()}.`), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        actions={canCreate ? <Button icon={Plus} onClick={() => { if (formOpen) closeForm(); else { setEditingRow(null); setValues({}); setFormOpen(true); } }}>{formOpen ? 'Close form' : `Add ${singular.toLowerCase()}`}</Button> : null}
      />

      {canCreate && formOpen && (
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900 dark:text-white">{editingRow ? `Edit ${singular}` : `New ${singular}`}</h2>
            <button type="button" onClick={closeForm} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close form"><X size={18} /></button>
          </div>
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map((field) => (
              <Field key={field.name} field={field} value={values[field.name]} options={field.optionsKey ? optionsData[field.optionsKey] : undefined} onChange={changeValue} />
            ))}
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="submit" loading={saving}>{editingRow ? 'Update' : 'Save'}</Button>
              <Button type="button" variant="secondary" onClick={closeForm}>Cancel</Button>
            </div>
          </form>
        </Card>
      )}

      <Card padding={false}>
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">All {title}</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{rows.length} record(s) loaded</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="relative block w-full sm:w-64">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records…" className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white" />
            </label>
            <button type="button" onClick={load} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Refresh"><RefreshCw size={16} /></button>
          </div>
        </div>
        {error ? <div className="p-6 text-sm text-rose-600" role="alert">{error}</div> : loading ? <div className="p-8 text-center text-sm text-slate-500">Loading…</div> : rows.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">{emptyMessage}</div> : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900/70 dark:text-slate-400"><tr>{columns.map((column) => <th key={column.key} className="whitespace-nowrap px-4 py-3 font-semibold">{column.label}</th>)}{(editable || rowAction) && <th className="px-4 py-3">Actions</th>}</tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row) => <tr key={row._id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">{columns.map((column) => <td key={column.key} className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">{column.status ? <StatusBadge status={readPath(row, column.key)} /> : readPath(row, column.key)}</td>)}{(editable || rowAction) && <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-3">
                    {editable && <button type="button" onClick={() => startEdit(row)} className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">Edit</button>}
                    {rowAction && (rowAction.canShow?.(row) === false ? null : <button type="button" onClick={() => runRowAction(row)} disabled={rowAction.disabled?.(row) || rowActionLoading === row._id} className="text-xs font-semibold text-primary-600 hover:underline disabled:opacity-40 dark:text-primary-400">{rowAction.label(row)}</button>)}
                  </div>
                </td>}</tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
