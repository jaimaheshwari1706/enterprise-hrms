import { FileText, Upload, Folder } from 'lucide-react';

export default function EmployeeDocumentsPage() {
  return (
    <div className="space-y-6 animate-fade-in font-sans pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Employee Documents
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Identity verification, educational degrees, and employment agreements.
          </p>
        </div>
        <button
          type="button"
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
        >
          <Upload size={14} />
          <span>Upload Document</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { name: 'Identification (Govt IDs)', files: 104, size: '42 MB' },
          { name: 'Offer Letters & Contracts', files: 98, size: '86 MB' },
          { name: 'Certifications & Degrees', files: 156, size: '124 MB' },
        ].map((f) => (
          <div key={f.name} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-2">
            <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center">
              <Folder size={18} />
            </div>
            <p className="text-xs font-bold text-slate-800 dark:text-white">{f.name}</p>
            <p className="text-[11px] text-slate-400">{f.files} files · {f.size}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
