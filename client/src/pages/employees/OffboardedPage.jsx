import { UserMinus, FileText, CheckCircle2 } from 'lucide-react';

export default function OffboardedPage() {
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Offboarded Employees
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          History and exit clearance records for relieved and retired personnel.
        </p>
      </div>

      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs text-center space-y-3">
        <div className="h-12 w-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
          <UserMinus size={22} />
        </div>
        <p className="text-sm font-bold text-slate-800 dark:text-white">Exit Management & Clearance</p>
        <p className="text-xs text-slate-400 max-w-sm mx-auto">
          Full exit interviews, asset handover statuses, and final payroll settlements are catalogued here.
        </p>
      </div>
    </div>
  );
}
