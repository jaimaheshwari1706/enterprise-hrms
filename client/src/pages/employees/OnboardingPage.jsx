import { UserPlus, Clock, CheckCircle2 } from 'lucide-react';

export default function OnboardingPage() {
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Employee Onboarding
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Track candidates and new employees through onboarding pipelines.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Invited Candidates', count: 8, icon: UserPlus, color: 'text-sky-600 bg-sky-50' },
          { title: 'In Verification', count: 3, icon: Clock, color: 'text-amber-600 bg-amber-50' },
          { title: 'Completed Onboarding', count: 24, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-2xl font-black text-slate-800 dark:text-white">{card.count}</p>
                <p className="text-xs font-semibold text-slate-500 mt-1">{card.title}</p>
              </div>
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${card.color}`}>
                <Icon size={20} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
