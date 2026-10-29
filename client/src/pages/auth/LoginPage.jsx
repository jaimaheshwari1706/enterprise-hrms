import { useEffect, useState, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  Smartphone,
  ChevronDown,
} from 'lucide-react';
import {
  loginUser,
  selectAuthStatus,
  selectSessionExpired,
  clearAuthError,
} from '../../features/auth/authSlice';
import beachWallpaper from '../../assets/beach-wallpaper.jpg';

/* ─── SVG icon components ─── */

export function GoogleIcon({ className = 'h-5 w-5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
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

// Stylized HRONE floral star logo matching Keka's emblem style
function HroneLogoMark({ className = 'h-6 w-6' }) {
  return (
    <svg className={className} viewBox="0 0 28 28" fill="none">
      <ellipse cx="14" cy="5.5" rx="3" ry="5.5" fill="#563dbe" />
      <ellipse cx="6.5" cy="11.5" rx="3" ry="5.5" transform="rotate(-60 6.5 11.5)" fill="#7861d8" />
      <ellipse cx="8" cy="20.5" rx="3" ry="5.5" transform="rotate(-120 8 20.5)" fill="#563dbe" />
      <ellipse cx="20" cy="20.5" rx="3" ry="5.5" transform="rotate(120 20 20.5)" fill="#937de8" />
      <ellipse cx="21.5" cy="11.5" rx="3" ry="5.5" transform="rotate(60 21.5 11.5)" fill="#563dbe" />
    </svg>
  );
}

function HroneIconSmall({ className = 'h-5 w-5' }) {
  return (
    <div className={`flex items-center justify-center font-bold text-[#563dbe] ${className}`}>
      <span className="text-lg leading-none font-black tracking-tighter">H*</span>
    </div>
  );
}

/* ─── Simple captcha generator ─── */

function generateCaptcha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/* ─── Zod schemas ─── */

const emailSchema = z.object({
  email: z.string().trim().min(1, 'Please enter your email or username'),
});

const emailPasswordSchema = z.object({
  email: z.string().trim().min(1, 'Enter email or username'),
  password: z.string().min(1, 'Password is required'),
});

const usernameLoginSchema = z.object({
  domain: z.string().trim().min(1, 'Company domain name is required'),
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
  captcha: z.string().trim().min(1, 'Enter captcha'),
});

/* ─── Country codes ─── */

const countryCodes = [
  { code: '+91', flag: '🇮🇳', country: 'India' },
  { code: '+1', flag: '🇺🇸', country: 'USA' },
  { code: '+44', flag: '🇬🇧', country: 'UK' },
  { code: '+61', flag: '🇦🇺', country: 'Australia' },
  { code: '+971', flag: '🇦🇪', country: 'UAE' },
  { code: '+65', flag: '🇸🇬', country: 'Singapore' },
];

/* ═══════════════════════════════════════════════════════════════════════════
   LOGIN PAGE — Full Screen 2-Column Split: Scenic Beach Wallpaper (Left)
   + Full Height Seamless Login Panel (Right) with HRONE Branding
   ═══════════════════════════════════════════════════════════════════════════ */

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const status = useSelector(selectAuthStatus);
  const serverError = useSelector((state) => state.auth.error);
  const expired = useSelector(selectSessionExpired);

  // Multi-step view: 'main' | 'mobile' | 'username' | 'emailPassword'
  const [view, setView] = useState('main');

  // Mobile OTP state
  const [selectedCountry, setSelectedCountry] = useState(countryCodes[0]);
  const [showCountryDropdown, setShowCountryDropdown] = useState(false);
  const [mobileNumber, setMobileNumber] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

  // Username login state
  const [captchaText, setCaptchaText] = useState(() => generateCaptcha());
  const refreshCaptcha = useCallback(() => setCaptchaText(generateCaptcha()), []);

  // Messages
  const [actionError, setActionError] = useState(null);

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showEmailPassword, setShowEmailPassword] = useState(false);

  // Stored email for continuation
  const [enteredEmail, setEnteredEmail] = useState('');

  // Main Email form
  const {
    register: registerEmail,
    handleSubmit: handleSubmitEmail,
    formState: { errors: emailErrors },
  } = useForm({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  });

  // Email + Password form
  const {
    register: registerEmailPassword,
    handleSubmit: handleSubmitEmailPassword,
    setValue: setEmailPasswordValue,
    formState: { errors: emailPasswordErrors },
  } = useForm({
    resolver: zodResolver(emailPasswordSchema),
    defaultValues: { email: '', password: '' },
  });

  // Username login form
  const {
    register: registerUsername,
    handleSubmit: handleSubmitUsername,
    formState: { errors: usernameErrors },
    setError: setUsernameError,
  } = useForm({
    resolver: zodResolver(usernameLoginSchema),
    defaultValues: { domain: '', username: '', password: '', captcha: '' },
  });

  // Redirect if already authenticated
  useEffect(() => {
    if (status === 'authenticated') {
      const redirectTo = location.state?.from?.pathname || '/dashboard';
      navigate(redirectTo, { replace: true });
    }
  }, [status, navigate, location.state]);

  // Clear errors on unmount
  useEffect(() => {
    return () => dispatch(clearAuthError());
  }, [dispatch]);

  const isLoggingIn = status === 'loading';

  /* ─── Handlers ─── */

  // Email Continue
  const onEmailContinue = (values) => {
    setActionError(null);
    setEnteredEmail(values.email);
    setEmailPasswordValue('email', values.email);
    setView('emailPassword');
  };

  // Email + Password Submit
  const onEmailPasswordSubmit = async (values) => {
    setActionError(null);
    const result = await dispatch(loginUser({ email: values.email, password: values.password }));
    if (loginUser.fulfilled.match(result)) {
      const redirectTo = location.state?.from?.pathname || '/dashboard';
      navigate(redirectTo, { replace: true });
    }
  };

  // Google OAuth
  const handleGoogleSignIn = () => {
    setActionError(null);
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '239562404174-3kssmhlkk9ft701fv4f59cku6asletk3.apps.googleusercontent.com';
    const redirectUri = import.meta.env.VITE_GOOGLE_REDIRECT_URI || 'http://localhost:5000/auth/google/callback';
    const googleAuthUrl =
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'online',
        prompt: 'select_account',
      }).toString();
    window.location.href = googleAuthUrl;
  };

  // Microsoft OAuth
  const handleMicrosoftSignIn = () => {
    setActionError(null);
    const msClientId = import.meta.env.VITE_MICROSOFT_CLIENT_ID || 'common';
    const redirectUri = `${window.location.origin}/auth/callback`;
    const scope = 'openid email profile';
    const msAuthUrl = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${msClientId}&response_type=token%20id_token&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&prompt=select_account`;
    window.location.href = msAuthUrl;
  };

  // Send OTP (simulated)
  const handleSendOTP = async (e) => {
    e.preventDefault();
    if (!mobileNumber || mobileNumber.length < 7) {
      setActionError('Please enter a valid mobile number');
      return;
    }
    setOtpSending(true);
    setActionError(null);
    setTimeout(() => {
      setOtpSending(false);
      setOtpSent(true);
    }, 1200);
  };

  // Username + Domain login
  const onUsernameLogin = async (values) => {
    setActionError(null);
    if (values.captcha.toUpperCase() !== captchaText) {
      setUsernameError('captcha', { message: 'Captcha does not match' });
      refreshCaptcha();
      return;
    }
    // Form email from username and domain or direct username
    const authIdentifier = values.username.includes('@')
      ? values.username
      : `${values.username}@${values.domain}.hrone.com`;

    const result = await dispatch(loginUser({ email: authIdentifier, password: values.password }));
    if (loginUser.fulfilled.match(result)) {
      const redirectTo = location.state?.from?.pathname || '/dashboard';
      navigate(redirectTo, { replace: true });
    }
  };

  const goBack = () => {
    setView('main');
    setActionError(null);
    setOtpSent(false);
    setMobileNumber('');
  };

  return (
    <div className="min-h-screen min-h-dvh w-full flex flex-col md:flex-row bg-white overflow-x-hidden">
      {/* ═══════════════════════════════════════════════════════════════════
          LEFT COLUMN: FULL-HEIGHT SCENIC WALLPAPER (BEACH / SUNRISE)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="hidden md:block md:w-[58%] lg:w-[65%] xl:w-[68%] relative h-screen sticky top-0 overflow-hidden bg-slate-900 select-none">
        <img
          src={beachWallpaper}
          alt="HRONE Background"
          className="w-full h-full object-cover object-center transform scale-[1.01]"
        />
        {/* Subtle gradient vignette at edges */}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-black/15 pointer-events-none" />
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          RIGHT COLUMN: FULL-HEIGHT SEAMLESS LOGIN PANEL (NOT A MODAL!)
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="w-full md:w-[42%] lg:w-[35%] xl:w-[32%] min-h-screen flex flex-col justify-between bg-white px-8 sm:px-12 lg:px-14 py-10 z-10">
        
        {/* TOP SPACER (keeps center content visually balanced) */}
        <div className="w-full">
          {/* Status / Alert notifications */}
          {expired && !serverError && (
            <div className="mb-4 flex items-center gap-2 rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
              <AlertCircle size={15} className="shrink-0 text-amber-600" />
              <span>Your session has expired. Please sign in again.</span>
            </div>
          )}

          {serverError && (
            <div className="mb-4 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
              <AlertCircle size={15} className="shrink-0 text-rose-500" />
              <span>{serverError}</span>
            </div>
          )}

          {actionError && (
            <div className="mb-4 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
              <AlertCircle size={15} className="shrink-0 text-rose-500" />
              <span>{actionError}</span>
            </div>
          )}
        </div>

        {/* ═════════════════════════════════════════════════════════════════
            MIDDLE FORM AREA (Exact Keka styling with HRONE text)
            ═════════════════════════════════════════════════════════════════ */}
        <div className="w-full my-auto py-4">

          {/* ─────────────────────────────────────────────────────────────
              VIEW 1: MAIN (Email/Username + Continue + 4 Option Buttons)
              ───────────────────────────────────────────────────────────── */}
          {view === 'main' && (
            <div className="w-full">
              <h1 className="text-[22px] font-normal text-[#1e2022] mb-6 tracking-tight">
                Login to HRONE
              </h1>

              <form onSubmit={handleSubmitEmail(onEmailContinue)} className="space-y-4" noValidate>
                <div>
                  <input
                    type="text"
                    placeholder="Email or Username"
                    autoComplete="username"
                    className={`w-full rounded border bg-white py-3 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                      emailErrors.email ? 'border-red-400' : 'border-slate-300'
                    }`}
                    {...registerEmail('email')}
                  />
                  {emailErrors.email && (
                    <p className="mt-1 text-xs text-red-500">{emailErrors.email.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded bg-[#563dbe] hover:bg-[#4a33ab] active:scale-[0.99] text-white font-medium text-sm transition shadow-xs"
                >
                  Continue
                </button>
              </form>

              {/* Divider: "Or" */}
              <div className="relative my-7">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400 font-normal">Or</span>
                </div>
              </div>

              {/* 4 Alternative Login Option Buttons (exact stack) */}
              <div className="space-y-3">
                {/* 1. Continue with Mobile */}
                <button
                  type="button"
                  onClick={() => { setView('mobile'); setActionError(null); }}
                  className="w-full flex items-center justify-center gap-3 rounded border border-slate-200 bg-white hover:bg-slate-50/80 py-2.5 px-4 text-sm font-normal text-slate-700 transition"
                >
                  <Smartphone size={18} className="text-[#3b82f6] shrink-0" />
                  <span>Continue with Mobile</span>
                </button>

                {/* 2. Continue with Microsoft */}
                <button
                  type="button"
                  onClick={handleMicrosoftSignIn}
                  className="w-full flex items-center justify-center gap-3 rounded border border-slate-200 bg-white hover:bg-slate-50/80 py-2.5 px-4 text-sm font-normal text-slate-700 transition"
                >
                  <MicrosoftIcon className="h-4 w-4 shrink-0" />
                  <span>Continue with Microsoft</span>
                </button>

                {/* 3. Continue with Google */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-3 rounded border border-slate-200 bg-white hover:bg-slate-50/80 py-2.5 px-4 text-sm font-normal text-slate-700 transition"
                >
                  <GoogleIcon className="h-4 w-4 shrink-0" />
                  <span>Continue with Google</span>
                </button>

                {/* 4. Continue with Username */}
                <button
                  type="button"
                  onClick={() => { setView('username'); setActionError(null); refreshCaptcha(); }}
                  className="w-full flex items-center justify-center gap-3 rounded border border-slate-200 bg-white hover:bg-slate-50/80 py-2.5 px-4 text-sm font-normal text-slate-700 transition"
                >
                  <HroneIconSmall className="h-4 w-4 shrink-0" />
                  <span>Continue with Username</span>
                </button>
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              VIEW 2: MOBILE (Country code dropdown + mobile + Send OTP)
              ───────────────────────────────────────────────────────────── */}
          {view === 'mobile' && (
            <div className="w-full">
              <h1 className="text-[22px] font-normal text-[#1e2022] mb-6 tracking-tight">
                Login to HRONE
              </h1>

              {otpSent ? (
                <div className="text-center py-6">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 mb-3">
                    <Smartphone size={24} />
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    OTP sent to {selectedCountry.code} {mobileNumber}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Please enter the code to continue</p>
                </div>
              ) : (
                <form onSubmit={handleSendOTP} className="space-y-4" noValidate>
                  <div className="flex rounded border border-slate-300 overflow-visible focus-within:border-[#563dbe] focus-within:ring-1 focus-within:ring-[#563dbe]">
                    {/* Country Code Picker */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowCountryDropdown(!showCountryDropdown)}
                        className="flex items-center gap-1.5 h-full px-3 bg-white text-sm text-slate-700 hover:bg-slate-50 transition border-r border-slate-300"
                      >
                        <span className="text-base">{selectedCountry.flag}</span>
                        <span className="text-xs font-normal text-slate-600">{selectedCountry.code}</span>
                        <ChevronDown size={14} className="text-slate-400" />
                      </button>

                      {showCountryDropdown && (
                        <div className="absolute top-full left-0 mt-1 w-44 bg-white rounded shadow-lg border border-slate-200 z-30 py-1 max-h-48 overflow-auto">
                          {countryCodes.map((c) => (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => { setSelectedCountry(c); setShowCountryDropdown(false); }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 text-left"
                            >
                              <span>{c.flag}</span>
                              <span className="truncate">{c.country}</span>
                              <span className="text-slate-400 ml-auto">{c.code}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Mobile Input */}
                    <input
                      type="tel"
                      placeholder="Enter Mobile Number"
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 py-3 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none bg-white"
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={otpSending}
                    className="w-full py-3 rounded bg-[#563dbe] hover:bg-[#4a33ab] active:scale-[0.99] text-white font-medium text-sm transition shadow-xs disabled:opacity-60"
                  >
                    {otpSending ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 size={16} className="animate-spin" />
                        Sending OTP...
                      </span>
                    ) : (
                      'Send OTP'
                    )}
                  </button>
                </form>
              )}

              {/* Back to other login options */}
              <button
                type="button"
                onClick={goBack}
                className="mt-6 flex items-center gap-1.5 text-xs text-[#563dbe] hover:underline font-normal cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Other login options</span>
              </button>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              VIEW 3: USERNAME (Company Domain + Username + Pwd + Captcha)
              ───────────────────────────────────────────────────────────── */}
          {view === 'username' && (
            <div className="w-full">
              <h1 className="text-[22px] font-normal text-[#1e2022] mb-6 tracking-tight">
                Login to HRONE
              </h1>

              <form onSubmit={handleSubmitUsername(onUsernameLogin)} className="space-y-3.5" noValidate>
                {/* Company Domain */}
                <div>
                  <div className="flex rounded border border-slate-300 overflow-hidden focus-within:border-[#563dbe] focus-within:ring-1 focus-within:ring-[#563dbe]">
                    <input
                      type="text"
                      placeholder="Company domain name"
                      className="flex-1 py-2.5 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none bg-white"
                      {...registerUsername('domain')}
                    />
                    <span className="flex items-center px-3.5 bg-slate-50 border-l border-slate-200 text-xs text-slate-500 font-normal select-none">
                      .hrone.com
                    </span>
                  </div>
                  {usernameErrors.domain && (
                    <p className="mt-1 text-xs text-red-500">{usernameErrors.domain.message}</p>
                  )}
                </div>

                {/* Username */}
                <div>
                  <input
                    type="text"
                    placeholder="Username"
                    className={`w-full rounded border bg-white py-2.5 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                      usernameErrors.username ? 'border-red-400' : 'border-slate-300'
                    }`}
                    {...registerUsername('username')}
                  />
                  {usernameErrors.username && (
                    <p className="mt-1 text-xs text-red-500">{usernameErrors.username.message}</p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Password"
                      className={`w-full rounded border bg-white py-2.5 px-3.5 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                        usernameErrors.password ? 'border-red-400' : 'border-slate-300'
                      }`}
                      {...registerUsername('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {usernameErrors.password && (
                    <p className="mt-1 text-xs text-red-500">{usernameErrors.password.message}</p>
                  )}
                </div>

                {/* Captcha Box */}
                <div>
                  <div className="flex items-center gap-3">
                    {/* Captcha text styled like Keka screenshot */}
                    <div className="flex items-center gap-2 select-none">
                      <span
                        className="text-2xl font-bold tracking-[0.2em] text-[#1b7a43]"
                        style={{
                          fontFamily: 'Courier New, monospace',
                          letterSpacing: '0.25em',
                          transform: 'skewX(-6deg)',
                          display: 'inline-block',
                        }}
                      >
                        {captchaText}
                      </span>
                      <button
                        type="button"
                        onClick={refreshCaptcha}
                        className="p-1 text-[#563dbe] hover:text-[#4a33ab] transition cursor-pointer"
                        title="Refresh captcha"
                      >
                        <RefreshCw size={17} />
                      </button>
                    </div>

                    {/* Captcha input */}
                    <input
                      type="text"
                      placeholder="Enter captcha"
                      className={`flex-1 rounded border bg-white py-2.5 px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                        usernameErrors.captcha ? 'border-red-400' : 'border-slate-300'
                      }`}
                      {...registerUsername('captcha')}
                      autoComplete="off"
                    />
                  </div>
                  {usernameErrors.captcha && (
                    <p className="mt-1 text-xs text-red-500">{usernameErrors.captcha.message}</p>
                  )}
                </div>

                {/* Login Button */}
                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full mt-2 py-3 rounded bg-[#563dbe] hover:bg-[#4a33ab] active:scale-[0.99] text-white font-medium text-sm transition shadow-xs disabled:opacity-60"
                >
                  {isLoggingIn ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin" />
                      Logging in...
                    </span>
                  ) : (
                    'Login'
                  )}
                </button>
              </form>

              {/* Back to other login options */}
              <button
                type="button"
                onClick={goBack}
                className="mt-6 flex items-center gap-1.5 text-xs text-[#563dbe] hover:underline font-normal cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Other login options</span>
              </button>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              VIEW 4: EMAIL + PASSWORD (Continue from View 1)
              ───────────────────────────────────────────────────────────── */}
          {view === 'emailPassword' && (
            <div className="w-full">
              <h1 className="text-[22px] font-normal text-[#1e2022] mb-6 tracking-tight">
                Login to HRONE
              </h1>

              <form onSubmit={handleSubmitEmailPassword(onEmailPasswordSubmit)} className="space-y-4" noValidate>
                {/* Email / Username */}
                <div>
                  <input
                    type="text"
                    placeholder="Email or Username"
                    autoComplete="username"
                    className={`w-full rounded border bg-white py-3 px-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                      emailPasswordErrors.email ? 'border-red-400' : 'border-slate-300'
                    }`}
                    {...registerEmailPassword('email')}
                  />
                  {emailPasswordErrors.email && (
                    <p className="mt-1 text-xs text-red-500">{emailPasswordErrors.email.message}</p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <div className="relative">
                    <input
                      type={showEmailPassword ? 'text' : 'password'}
                      placeholder="Password"
                      autoComplete="current-password"
                      className={`w-full rounded border bg-white py-3 px-3.5 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#563dbe] focus:ring-1 focus:ring-[#563dbe] ${
                        emailPasswordErrors.password ? 'border-red-400' : 'border-slate-300'
                      }`}
                      {...registerEmailPassword('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmailPassword(!showEmailPassword)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
                    >
                      {showEmailPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {emailPasswordErrors.password && (
                    <p className="mt-1 text-xs text-red-500">{emailPasswordErrors.password.message}</p>
                  )}
                </div>

                {/* Forgot password */}
                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => navigate('/forgot-password')}
                    className="text-xs text-[#563dbe] hover:underline font-normal"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* Login button */}
                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full py-3 rounded bg-[#563dbe] hover:bg-[#4a33ab] active:scale-[0.99] text-white font-medium text-sm transition shadow-xs disabled:opacity-60"
                >
                  {isLoggingIn ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin" />
                      Logging in...
                    </span>
                  ) : (
                    'Login'
                  )}
                </button>
              </form>

              {/* Back to other login options */}
              <button
                type="button"
                onClick={goBack}
                className="mt-6 flex items-center gap-1.5 text-xs text-[#563dbe] hover:underline font-normal cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Other login options</span>
              </button>
            </div>
          )}

        </div>

        {/* ═════════════════════════════════════════════════════════════════
            BOTTOM FOOTER AREA: APP STORE BADGES + HRONE BRAND & LEGAL
            (Exact match to Keka screenshot with HRONE text)
            ═════════════════════════════════════════════════════════════════ */}
        <div className="w-full pt-8 space-y-5">
          {/* App Store / Google Play Download Badges */}
          <div className="flex items-center gap-2.5">
            {/* Apple App Store */}
            <a
              href="#"
              onClick={(e) => e.preventDefault()}
              className="inline-flex items-center gap-2 bg-black text-white rounded-[5px] px-2.5 py-1.5 hover:bg-neutral-800 transition"
            >
              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
              </svg>
              <div className="leading-none text-left">
                <div className="text-[7.5px] text-slate-300 font-normal">Download on the</div>
                <div className="text-[10px] font-semibold tracking-tight">App Store</div>
              </div>
            </a>

            {/* Google Play */}
            <a
              href="#"
              onClick={(e) => e.preventDefault()}
              className="inline-flex items-center gap-2 bg-black text-white rounded-[5px] px-2.5 py-1.5 hover:bg-neutral-800 transition"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path fill="#34A853" d="M3.609 1.814L13.79 12 3.61 22.186a2.37 2.37 0 0 1-.61-1.6V3.414a2.37 2.37 0 0 1 .609-1.6z" />
                <path fill="#FBBC05" d="M17.556 8.044L13.79 12l3.766 3.956 4.28-2.436a1.585 1.585 0 0 0 0-3.04l-4.28-2.436z" />
                <path fill="#4285F4" d="M3.609 1.814a2.26 2.26 0 0 1 .87-.38L14.237 11.19 17.556 8.044 3.609 1.814z" />
                <path fill="#EA4335" d="M14.237 12.81L4.479 22.566a2.26 2.26 0 0 1-.87-.38L13.79 12l.447-.19z" />
              </svg>
              <div className="leading-none text-left">
                <div className="text-[7.5px] text-slate-300 font-normal">GET IT ON</div>
                <div className="text-[10px] font-semibold tracking-tight">Google Play</div>
              </div>
            </a>
          </div>

          {/* HRONE Brand mark + Terms / Privacy */}
          <div className="flex items-center gap-2.5 text-[11px] text-slate-500 leading-tight">
            {/* Logo */}
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-extrabold text-base tracking-tight text-[#563dbe]">
                hr<span className="font-black text-[#563dbe]">one</span>
              </span>
              <HroneLogoMark className="h-4 w-4 shrink-0 -mt-0.5" />
            </div>

            <p className="text-slate-500 text-[10.5px]">
              By logging in, you agree to HRONE{' '}
              <a href="#" onClick={(e) => e.preventDefault()} className="text-slate-600 underline hover:text-[#563dbe]">
                Terms of Use
              </a>{' '}
              and{' '}
              <a href="#" onClick={(e) => e.preventDefault()} className="text-slate-600 underline hover:text-[#563dbe]">
                Privacy Policy
              </a>
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
