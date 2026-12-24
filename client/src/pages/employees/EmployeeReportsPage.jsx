import { FileSpreadsheet, Download, Filter } from 'lucide-react';

export default function EmployeeReportsPage() {
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Employee Reports
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Headcount analytics, attrition summaries, and compliance reports.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { title: 'Monthly Headcount Census', desc: 'Active employee distributions across branches and depts.' },
          { title: 'Attrition & Turnover Report', desc: 'Voluntary vs involuntary separation rates over 12 months.' },
          { title: 'Probation Status Audit', desc: 'List of employees due for permanent confirmation.' },
        ].map((r) => (
          <div key={r.title} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex flex-col justify-between space-y-4">
            <div>
              <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mb-3">
                <FileSpreadsheet size={18} />
              </div>
              <p className="text-xs font-bold text-slate-800 dark:text-white">{r.title}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{r.desc}</p>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              <Download size={13} />
              <span>Generate CSV</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
