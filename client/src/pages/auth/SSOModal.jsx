import { useState } from 'react';
import {
  X,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Star,
  User,
  Plus,
  Lock,
  ChevronDown,
  Loader2,
} from 'lucide-react';

export function GoogleIcon({ className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export function MicrosoftIcon({ className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 21 21">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

export default function SSOModal({ isOpen, provider = 'google', onClose, onSelectAccount, isAuthenticating }) {
  const isGoogle = provider === 'google';
  const [customEmail, setCustomEmail] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [selectedAccEmail, setSelectedAccEmail] = useState(null);

  if (!isOpen) return null;

  // Real accounts matching the user's reference screenshot
  const googleAccounts = [
    {
      name: 'vaishali sharma',
      email: 'vaishaliubitech07@gmail.com',
      avatarInitial: 'V',
      avatarBg: 'bg-[#5f543e]',
      isPrimary: true,
    },
    {
      name: 'Jai Maheshwari (Admin)',
      email: 'admin@hrms.local',
      avatarInitial: 'J',
      avatarBg: 'bg-emerald-700',
      isPrimary: false,
    },
  ];

  const microsoftAccounts = [
    {
      name: 'vaishali sharma',
      email: 'vaishaliubitech07@gmail.com',
      avatarInitial: 'V',
      avatarBg: 'bg-[#0078d4]',
      subtext: 'Connected to Windows',
    },
    {
      name: 'Corporate Tenant Administrator',
      email: 'admin@hrms.local',
      avatarInitial: 'A',
      avatarBg: 'bg-teal-700',
      subtext: 'Signed in',
    },
  ];

  const accounts = isGoogle ? googleAccounts : microsoftAccounts;

  const handleAccountClick = (acc) => {
    setSelectedAccEmail(acc.email);
    onSelectAccount({
      email: acc.email,
      name: acc.name,
      provider,
    });
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    if (!customEmail || !customEmail.includes('@')) return;
    const cleanEmail = customEmail.trim().toLowerCase();
    setSelectedAccEmail(cleanEmail);
    onSelectAccount({
      email: cleanEmail,
      name: cleanEmail.split('@')[0],
      provider,
    });
  };

 const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '239562404174-3kssmhlkk9ft701fv4f59cku6asletk3.apps.googleusercontent.com';
const REDIRECT_URI = import.meta.env.VITE_GOOGLE_REDIRECT_URI || 'http://localhost:5000/auth/google/callback';

const googleUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
  }).toString();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Outer Browser Window Mockup Frame */}
      <div
        className="w-full max-w-[920px] rounded-2xl bg-[#131314] text-white shadow-2xl border border-white/10 overflow-hidden flex flex-col font-sans select-none animate-scale-in"
        role="dialog"
        aria-modal="true"
      >
        {/* =====================================================================
            BROWSER CHROME TITLEBAR & ADDRESS BAR (Matches screenshot pixel-for-pixel)
            ===================================================================== */}
        <div className="bg-[#1e1f20] px-4 py-2.5 border-b border-[#2d2e30] flex items-center gap-3 text-slate-300">
          {/* Navigation Controls */}
          <div className="flex items-center gap-2 text-slate-400">
            <button
              type="button"
              className="p-1 hover:text-white rounded-full hover:bg-white/5 transition"
              aria-label="Back"
            >
              <ArrowLeft size={16} />
            </button>
            <button
              type="button"
              className="p-1 text-slate-600 rounded-full"
              aria-label="Forward"
              disabled
            >
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="p-1 hover:text-white rounded-full hover:bg-white/5 transition"
              aria-label="Reload"
            >
              <RotateCw size={14} />
            </button>
          </div>

          {/* Omnibox / URL Bar */}
          <div className="flex-1 flex items-center justify-between rounded-full bg-[#131314] border border-[#333538] px-3.5 py-1.5 text-xs text-slate-300 font-mono tracking-tight">
            <div className="flex items-center gap-2 truncate">
              <Lock size={12} className="text-emerald-400 shrink-0" />
              <span className="truncate text-slate-300 select-all">
                {isGoogle ? googleUrl : microsoftUrl}
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-400 shrink-0 ml-2">
              <Star size={13} className="hover:text-amber-400 cursor-pointer" />
            </div>
          </div>

          {/* Window & Profile Controls */}
          <div className="flex items-center gap-2.5 text-slate-400">
            <div className="h-6 w-6 rounded-full bg-[#5f543e] text-white text-[11px] font-semibold flex items-center justify-center">
              V
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 hover:text-white hover:bg-red-600/80 rounded-md transition"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* =====================================================================
            VIEWPORT BODY: Google / Microsoft Account Chooser Card
            ===================================================================== */}
        <div className="bg-[#131314] p-4 sm:p-8 flex flex-col items-center justify-center min-h-[480px]">
          {/* Centered Modal Content Card */}
          <div className="w-full max-w-[820px] rounded-[28px] bg-[#1e1f20] border border-[#2d2e30] p-7 sm:p-10 shadow-2xl relative">
            {/* Top Brand Tag inside Card */}
            <div className="flex items-center gap-2.5 mb-8">
              {isGoogle ? <GoogleIcon className="h-5 w-5" /> : <MicrosoftIcon className="h-5 w-5" />}
              <span className="text-sm font-medium text-slate-200">
                {isGoogle ? 'Sign in with Google' : 'Sign in with Microsoft'}
              </span>
            </div>

            {/* Two-Column Layout (Exact match to screenshot) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12">
              {/* Left Column: App Logo & Choose Account Heading */}
              <div className="flex flex-col justify-start">
                {/* Colorful App Logo Box */}
                <div className="h-12 w-12 rounded-xl bg-white p-1.5 shadow-md flex items-center justify-center">
                  <div className="flex h-full w-full items-center justify-center rounded-lg bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold text-xs tracking-wider">
                    HR
                  </div>
                </div>

                <h2 className="mt-6 text-3xl sm:text-[32px] font-normal text-white tracking-tight leading-tight">
                  {isGoogle ? 'Choose an account' : 'Pick an account'}
                </h2>

                <p className="mt-2 text-sm text-slate-300">
                  to continue to <span className="font-semibold text-white">HRONE</span>
                </p>
              </div>

              {/* Right Column: Account List & Options */}
              <div className="flex flex-col justify-center">
                {/* Account Rows */}
                <div className="space-y-1">
                  {accounts.map((acc) => {
                    const isCurrentLoading = isAuthenticating && selectedAccEmail === acc.email;
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        disabled={isAuthenticating}
                        onClick={() => handleAccountClick(acc)}
                        className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-[#282a2c] active:bg-[#323437] transition text-left group disabled:opacity-50"
                      >
                        <div className="flex items-center gap-3.5 truncate">
                          {/* Avatar Circle */}
                          <div
                            className={`h-9 w-9 rounded-full ${acc.avatarBg} text-white font-semibold text-sm flex items-center justify-center shrink-0 border border-white/10`}
                          >
                            {acc.avatarInitial}
                          </div>

                          <div className="truncate">
                            <div className="text-sm font-medium text-white truncate">
                              {acc.name}
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">
                              {acc.email}
                            </div>
                          </div>
                        </div>

                        {isCurrentLoading && (
                          <Loader2 size={16} className="animate-spin text-emerald-400 shrink-0 ml-2" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Divider Line */}
                <div className="my-2 border-t border-[#333538]" />

                {/* Use Another Account Button / Form */}
                {!showCustomInput ? (
                  <button
                    type="button"
                    onClick={() => setShowCustomInput(true)}
                    disabled={isAuthenticating}
                    className="w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-[#282a2c] active:bg-[#323437] transition text-left group"
                  >
                    <div className="h-9 w-9 rounded-full bg-transparent border border-slate-500 text-slate-300 flex items-center justify-center shrink-0">
                      {isGoogle ? <User size={16} /> : <Plus size={16} />}
                    </div>
                    <span className="text-sm font-medium text-white">
                      Use another account
                    </span>
                  </button>
                ) : (
                  <form onSubmit={handleCustomSubmit} className="p-2 space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Enter {isGoogle ? 'Google Workspace' : 'Microsoft'} Email:
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={customEmail}
                        onChange={(e) => setCustomEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="flex-1 rounded-xl border border-[#3e4042] bg-[#131314] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                        autoFocus
                        required
                      />
                      <button
                        type="submit"
                        disabled={isAuthenticating}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition"
                      >
                        Next
                      </button>
                    </div>
                  </form>
                )}

                {/* Privacy & Terms Policy Notice (Exact wording from screenshot) */}
                <p className="mt-8 text-xs text-slate-400 leading-relaxed">
                  Before using this app, you can review HRONE’s{' '}
                  <span className="text-emerald-400 hover:underline cursor-pointer">
                    Privacy Policy
                  </span>{' '}
                  and{' '}
                  <span className="text-emerald-400 hover:underline cursor-pointer">
                    Terms of Service
                  </span>
                  .
                </p>
              </div>
            </div>
          </div>

          {/* Bottom Footer Links (Outside Card - Matches screenshot) */}
          <div className="w-full max-w-[820px] mt-4 flex items-center justify-between text-xs text-slate-400 px-2">
            <div className="flex items-center gap-1 cursor-pointer hover:text-slate-200">
              <span>English (United States)</span>
              <ChevronDown size={14} />
            </div>

            <div className="flex items-center gap-6">
              <span className="hover:text-slate-200 cursor-pointer">Help</span>
              <span className="hover:text-slate-200 cursor-pointer">Privacy</span>
              <span className="hover:text-slate-200 cursor-pointer">Terms</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
