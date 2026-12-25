import { useNavigate } from 'react-router-dom';
import { Users, Briefcase, UserCheck, Clock } from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { useApiQuery } from '../../hooks/useApiQuery';
import EmployeeCharts from './EmployeeCharts';

export default function EmployeeDashboardPage() {
  const navigate = useNavigate();
  const { data: stats } = useApiQuery((signal) => employeeApi.stats({ signal }), []);
  const { data: charts } = useApiQuery((signal) => employeeApi.charts({ signal }), []);

  const totalEmployeesCount = stats?.total ?? 0;
  const onJobCount = stats?.onJob ?? 0;
  const onProbationCount = stats?.onProbation ?? 0;
  const onNoticeCount = stats?.onNotice ?? 0;

  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Employee Dashboard
        </h1>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
          {todayFormatted}
        </p>
      </div>

      {/* 4 Summary KPI Cards — click to open matching tab */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Employees */}
        <button
          type="button"
          onClick={() => navigate('/employee/on-job?tab=all')}
          className="text-left relative overflow-hidden rounded-2xl bg-[#f0fdf4] dark:bg-emerald-950/20 border-2 border-[#bbf7d0] dark:border-emerald-800/40 p-5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-3xl font-black text-slate-900 dark:text-white leading-none">
                {totalEmployeesCount}
              </p>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                Total Employees
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
              <Users size={20} />
            </div>
          </div>
        </button>

        {/* 2. On Job */}
        <button
          type="button"
          onClick={() => navigate('/employee/on-job?tab=on-job')}
          className="text-left relative overflow-hidden rounded-2xl bg-[#eff6ff] dark:bg-blue-950/20 border-2 border-[#bfdbfe] dark:border-blue-800/40 p-5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-3xl font-black text-slate-900 dark:text-white leading-none">
                {onJobCount}
              </p>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                On Job
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 flex items-center justify-center">
              <Briefcase size={20} />
            </div>
          </div>
        </button>

        {/* 3. On Probation */}
        <button
          type="button"
          onClick={() => navigate('/employee/on-job?tab=probation')}
          className="text-left relative overflow-hidden rounded-2xl bg-[#fff1f2] dark:bg-rose-950/20 border-2 border-[#fecdd3] dark:border-rose-800/40 p-5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-3xl font-black text-slate-900 dark:text-white leading-none">
                {onProbationCount}
              </p>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                On Probation
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300 flex items-center justify-center">
              <Clock size={20} />
            </div>
          </div>
        </button>

        {/* 4. On Notice Period */}
        <button
          type="button"
          onClick={() => navigate('/employee/on-job?tab=notice')}
          className="text-left relative overflow-hidden rounded-2xl bg-[#fffbeb] dark:bg-amber-950/20 border-2 border-[#fde68a] dark:border-amber-800/40 p-5 shadow-2xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-3xl font-black text-slate-900 dark:text-white leading-none">
                {onNoticeCount}
              </p>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                On Notice Period
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
              <UserCheck size={20} />
            </div>
          </div>
        </button>
      </div>

      {/* Section Title */}
      <div>
        <h2 className="text-base font-bold text-slate-800 dark:text-white">
          Employee Statistics
        </h2>
      </div>

      {/* 3 Charts */}
      <EmployeeCharts charts={charts} />
    </div>
  );
}