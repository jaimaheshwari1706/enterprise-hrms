import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Trash2,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  MapPin,
  Clock,
} from 'lucide-react';
import { organizationApi } from '../../api/organizationApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useToast } from '../../hooks/useToast';
import {
  PageHeader,
  Button,
  Card,
  CardHeader,
  Badge,
  Modal,
  FormField,
  Input,
  Skeleton,
  ErrorState,
} from '../../components/ui';
import { formatDate } from '../../utils/format';

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function HolidayCalendarPage() {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const { data: organization, status, error, refetch } = useApiQuery(
    (signal) => organizationApi.get({ signal }),
    []
  );

  const holidays = useMemo(() => {
    return (organization?.holidays || [])
      .map((h) => ({
        date: h.date ? String(h.date).slice(0, 10) : '',
        name: h.name,
        createdByName: h.createdByName || '',
        createdByRole: h.createdByRole || '',
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [organization]);

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    if (!newDate || !newName.trim()) return;
    if (holidays.some((h) => h.date === newDate)) {
      setErrorMsg('A holiday on this date already exists');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const updatedList = [...holidays, { date: newDate, name: newName.trim() }].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      await organizationApi.update({
        name: organization.name,
        holidays: updatedList,
      });
      showToast(`Holiday "${newName}" added`);
      setModalOpen(false);
      setNewDate('');
      setNewName('');
      refetch();
    } catch (err) {
      setErrorMsg('Failed to save holiday');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async (dateToDelete) => {
    try {
      const updatedList = holidays.filter((h) => h.date !== dateToDelete);
      await organizationApi.update({
        name: organization.name,
        holidays: updatedList,
      });
      showToast('Holiday deleted');
      refetch();
    } catch (err) {
      showToast('Failed to delete holiday');
    }
  };

  if (status === 'loading') {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (status === 'error') {
    return <ErrorState message={error || 'Unable to load holiday calendar.'} onRetry={refetch} />;
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const upcomingHolidays = holidays.filter((h) => h.date >= todayStr);
  const pastHolidays = holidays.filter((h) => h.date < todayStr);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Holiday Calendar"
        description="Official list of national, regional, and company holidays observed by the organization."
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={Plus}
            onClick={() => {
              setNewDate('');
              setNewName('');
              setErrorMsg(null);
              setModalOpen(true);
            }}
            className="bg-[#563dbe] hover:bg-[#4a33ab] text-white"
          >
            Add Holiday
          </Button>
        }
      />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-[#563dbe] flex items-center justify-center shrink-0">
            <Calendar size={20} />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{holidays.length}</p>
            <p className="text-xs text-slate-500">Total Holidays in Year</p>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{upcomingHolidays.length}</p>
            <p className="text-xs text-slate-500">Upcoming Holidays</p>
          </div>
        </Card>

        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 dark:text-white">{pastHolidays.length}</p>
            <p className="text-xs text-slate-500">Completed Holidays</p>
          </div>
        </Card>
      </div>

      {/* Holiday Table Card */}
      <Card>
        <CardHeader
          title="Scheduled Corporate Holidays"
          subtitle="Non-working dates automatically accounted for in attendance & payroll calculations"
        />

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase tracking-wider text-[10px] font-bold border-b border-slate-100 dark:border-slate-800">
              <tr>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Day</th>
                <th className="py-3.5 px-4">Holiday Name</th>
                <th className="py-3.5 px-4">Created By</th>
                <th className="py-3.5 px-4">Type</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {holidays.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No holidays configured. Click "Add Holiday" to create one.
                  </td>
                </tr>
              ) : (
                holidays.map((h) => {
                  const dayOfWeek = WEEKDAY[new Date(h.date).getDay()] || '';
                  const isUpcoming = h.date >= todayStr;

                  return (
                    <tr
                      key={h.date}
                      className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition ${
                        isUpcoming ? '' : 'opacity-60'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {formatDate(h.date)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 font-medium">{dayOfWeek}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-800 dark:text-slate-200">
                        {h.name}
                      </td>
                      <td className="py-3.5 px-4">
                        {h.createdByRole || h.createdByName ? (
                          <div className="flex items-center gap-1.5">
                            {h.createdByRole && (
                              <Badge tone={h.createdByRole === 'Admin' ? 'primary' : 'info'}>
                                {h.createdByRole}
                              </Badge>
                            )}
                            {h.createdByName && (
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
                                {h.createdByName}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Company</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge tone={isUpcoming ? 'primary' : 'neutral'}>
                          {isUpcoming ? 'Mandatory Holiday' : 'Past Holiday'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(h.date)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition"
                          title="Delete holiday"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Holiday Modal */}
      {modalOpen && (
        <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Public / Corporate Holiday">
          <form onSubmit={handleAddHoliday} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <FormField label="Holiday Date" required>
              <Input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Holiday Name" required>
              <Input
                placeholder="e.g. Independence Day, Diwali, Eid al-Fitr"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </FormField>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                className="bg-[#563dbe] hover:bg-[#4a33ab] text-white"
              >
                Add to Calendar
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

