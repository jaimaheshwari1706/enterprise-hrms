import { GitCommit, Award, TrendingUp } from 'lucide-react';

export default function LifecyclePage() {
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Employee Lifecycle
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Promotions, designation revisions, appraisals, and department transfers.
        </p>
      </div>

      <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs text-center space-y-3">
        <div className="h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto">
          <GitCommit size={22} />
        </div>
        <p className="text-sm font-bold text-slate-800 dark:text-white">Career Events & Progressions</p>
        <p className="text-xs text-slate-400 max-w-sm mx-auto">
          Track salary revisions, department changes, and role progressions throughout employment tenure.
        </p>
      </div>
    </div>
  );
}
