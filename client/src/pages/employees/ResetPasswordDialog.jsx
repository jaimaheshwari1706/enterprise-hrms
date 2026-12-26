import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw, X } from 'lucide-react';
import { employeeApi } from '../../api/employeeApi';
import { useToast } from '../../hooks/useToast';
import { getApiErrorMessage } from '../../utils/apiError';
import { fullName } from '../../utils/format';

const MODES = [
  ['force', 'Force Reset'],
  ['set', 'Set New'],
  ['auto', 'Auto Generate'],
];

const isStrong = (p) =>
  p.length >= 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

const randomInt = (max) => crypto.getRandomValues(new Uint32Array(1))[0] % max;

function generatePassword() {
  const sets = ['abcdefghjkmnpqrstuvwxyz', 'ABCDEFGHJKMNPQRSTUVWXYZ', '23456789', '@#$%&*!'];
  const all = sets.join('');
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < 12) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export default function ResetPasswordDialog({ employee, onClose }) {
  const { showToast } = useToast();
  const [mode, setMode] = useState('auto');
  const [password, setPassword] = useState('');
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);

  const empId = employee?.id || employee?._id;
  const empName = employee ? employee.name || fullName(employee) : '';

  useEffect(() => {
    setMode('auto');
    setPassword(generatePassword());
    setLink('');
  }, [empId]);

  if (!employee) return null;

  const changeMode = (next) => {
    setMode(next);
    setLink('');
    setPassword(next === 'auto' ? generatePassword() : '');
  };

  const copy = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast('Copied');
    } catch {
      showToast('Unable to copy. Select the text and copy it.', 'error');
    }
  };

  const save = async () => {
    if (mode !== 'force' && !isStrong(password)) {
      showToast('Use 8+ characters with upper, lower, number and symbol', 'error');
      return;
    }
    setSaving(true);
    try {
      const { data } = await employeeApi.resetPassword(empId, {
        mode,
        password: mode === 'force' ? undefined : password,
      });
      if (mode === 'force') {
        setLink(data.data?.link || '');
        showToast('Old password disabled. Copy the reset link.');
      } else {
        showToast(`Password reset for ${empName}`);
        onClose();
      }
    } catch (err) {
      showToast(getApiErrorMessage(err, 'Unable to reset the password.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header matching reference screenshot */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              aria-label="Close"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{empName}</p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-tight">Reset Password</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Left: Radio Mode Selection */}
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Reset Password</p>
              <div role="radiogroup" className="flex items-center gap-5 pt-1">
                {MODES.map(([value, label]) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <input
                      type="radio"
                      name="reset-mode"
                      checked={mode === value}
                      onChange={() => changeMode(value)}
                      className="accent-emerald-500 h-4 w-4 cursor-pointer"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Right: New Password / Force Link */}
            <div className="space-y-2">
              {mode === 'force' ? (
                <>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Reset Link</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Disables current password, signs user out, and generates a one-hour reset link.
                  </p>
                  {link && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Generated Link</span>
                        <button
                          type="button"
                          onClick={() => copy(link)}
                          className="font-semibold text-emerald-500 underline"
                        >
                          copy
                        </button>
                      </div>
                      <input
                        readOnly
                        value={link}
                        onFocus={(e) => e.target.select()}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none font-mono"
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      New Password
                    </label>
                    <button
                      type="button"
                      onClick={() => copy(password)}
                      disabled={!password}
                      className="text-xs font-semibold text-emerald-500 underline disabled:opacity-40"
                    >
                      copy
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      autoComplete="off"
                      value={password}
                      readOnly={mode === 'auto'}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'set' ? 'Enter strong password (8+ chars)' : ''}
                      className="w-full h-10 pl-3.5 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-white outline-none font-mono"
                    />
                    {mode === 'auto' && (
                      <button
                        type="button"
                        onClick={() => setPassword(generatePassword())}
                        title="Generate another password"
                        className="absolute right-3 text-emerald-500 hover:text-emerald-400 transition"
                      >
                        <RefreshCw size={15} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Save / Done button */}
          <div className="pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={link ? onClose : save}
              className="px-6 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
            >
              {saving ? 'Saving...' : link ? 'Done' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
