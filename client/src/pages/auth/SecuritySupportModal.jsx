import { X, ShieldCheck, Lock, Globe, Mail } from 'lucide-react';

export default function SecuritySupportModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div
        className="relative w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 overflow-hidden animate-scale-in"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border border-emerald-200/60 dark:border-emerald-800/40">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                HRONE Security & Enterprise Support
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Zero-trust authentication & compliance specifications
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="py-4 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-4">
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-[13px] mb-1">
              <Lock size={15} className="text-emerald-600" />
              Biometric 3D Facial Recognition (ISO 27001)
            </h4>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              Biometric facial signatures are hashed into 512-dimensional vector embeddings with zero storage of raw imagery. All biometric vector exchanges are encrypted at rest using AES-256 and verified through TLS 1.3 transport.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-4">
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-[13px] mb-1">
              <Globe size={15} className="text-emerald-600" />
              Enterprise Single Sign-On (SSO)
            </h4>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              Native integration with Google Workspace, Microsoft Entra ID (Azure AD), Okta, and SAML 2.0 Identity Providers. Session lifecycle is governed by automated cryptographic refresh-token rotation with replay detection.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20 p-4 text-emerald-900 dark:text-emerald-200">
            <h4 className="font-bold text-[13px] flex items-center gap-2 mb-1 text-emerald-950 dark:text-emerald-100">
              <Mail size={15} className="text-emerald-600" />
              Need Sign-in Assistance?
            </h4>
            <p className="text-xs text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
              Contact your designated HR Administrator or email corporate support at{' '}
              <a href="mailto:security@hrone.local" className="underline font-semibold">
                security@hrone.local
              </a>
              . Emergency IT desk hotline: +1 (800) 555-HRONE.
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 font-semibold text-xs transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
