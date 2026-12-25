import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BadgeCheck,
  Database,
  Eye,
  EyeOff,
  FileScan,
  Loader2,
  Lock,
  LogIn,
  Monitor,
  Download,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { apiFetch } from '../lib/api';
import { Modal } from '../components/ui';

export function LoginPage() {
  const { user, login, notify } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { branding } = useTheme();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberWorkstation, setRememberWorkstation] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [healthOk, setHealthOk] = useState(true);

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetMessage, setResetMessage] = useState('');

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => setHealthOk(r.ok))
      .catch(() => setHealthOk(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(username, password, rememberWorkstation);
      notify('success', 'Signed in to Nikaweriya Cooperative ERP.');
      navigate('/dashboard', { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/request-password-reset', {
        method: 'POST',
        body: JSON.stringify({ usernameOrEmail: resetIdentifier }),
      });
      setResetMessage(res.message);
    } catch (err: unknown) {
      setResetMessage(err instanceof Error ? err.message : 'Unable to process reset request.');
    }
  };

  const langOptions: Array<{ code: 'en' | 'si' | 'ta'; label: string }> = [
    { code: 'en', label: 'English' },
    { code: 'si', label: 'සිංහල' },
    { code: 'ta', label: 'தமிழ்' },
  ];

  const highlights = [
    {
      icon: Users,
      title: 'Centralized Member Registry',
      desc: 'Unified records across GN & Polling Divisions',
    },
    {
      icon: FileScan,
      title: 'QR Cards & OCR Scanning',
      desc: 'Fast document verification & ID issuance',
    },
    {
      icon: ShieldCheck,
      title: 'Device Auth & Audit Trail',
      desc: 'Role-based LAN access with complete logging',
    },
  ];

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-slate-100 flex flex-col items-center justify-center gap-6 p-4 sm:p-6 lg:p-10">
      {/* Main Split-Screen Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white rounded-3xl shadow-[0_24px_70px_-20px_rgba(15,23,42,0.18)] border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Showcase Panel (Single Clean Color from Active Theme) */}
        <aside
          className="lg:col-span-5 relative p-7 sm:p-10 text-white flex flex-col justify-between overflow-hidden"
          style={{
            backgroundColor: 'var(--theme-primary, #1DBF73)',
          }}
        >
          {/* Decorative Subtle Dot Overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
              backgroundSize: '22px 22px',
            }}
          />

          {/* Top Status Pills */}
          <div className="relative z-10 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold backdrop-blur-md border ${
                healthOk
                  ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                  : 'bg-red-950/40 border-red-300/40 text-red-100'
              }`}
            >
              {healthOk ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>LAN Server: {healthOk ? 'Online' : 'Offline'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/20 text-white/90 backdrop-blur-md">
              <Database className="w-3.5 h-3.5" />
              <span>DB {healthOk ? 'Connected' : 'Error'}</span>
            </span>
          </div>

          {/* Center Emblem & Institutional Title */}
          <div className="relative z-10 my-8 lg:my-10 flex flex-col items-start gap-5">
            <div className="w-20 h-20 rounded-2xl bg-white p-2 shadow-xl ring-4 ring-white/30 flex items-center justify-center">
              <img
                src={branding.logoUrl}
                alt="Nikaweriya Cooperative Society Official Emblem"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="space-y-2">
              <span className="inline-block text-[11px] font-bold uppercase tracking-[0.18em] text-white/90">
                {t('erpSubtitle')}
              </span>
              <h1 className="font-headline text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight text-white">
                {t('societyName')}
              </h1>
              <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                නිකවැරටිය විවිධ සේවා සමූපකාර සමිතිය
                <span className="block text-white/75 mt-0.5">நிக்கவெரட்டிய கூட்டுறவுச் சங்கம்</span>
              </p>
            </div>

            <div className="w-16 h-1 rounded-full bg-white/50" />

            {/* Institutional Capabilities */}
            <ul className="hidden lg:flex flex-col gap-3.5 w-full pt-1">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex items-start gap-3">
                    <span className="w-8 h-8 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-white" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white leading-snug">{item.title}</div>
                      <div className="text-xs text-white/75">{item.desc}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Left Footer Metadata */}
          <div className="relative z-10 flex items-center justify-between text-[11px] text-white/70 border-t border-white/15 pt-4">
            <span>Institutional LAN Edition</span>
            <span className="font-mono">v4.2</span>
          </div>
        </aside>

        {/* Right Sign-In Form Panel */}
        <main className="lg:col-span-7 p-7 sm:p-10 lg:p-12 flex flex-col justify-between bg-white">
          {/* Top Bar: Language Switcher */}
          <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Authorized Access
            </span>
            <div
              className="inline-flex items-center p-1 rounded-full bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Language Selector"
            >
              {langOptions.map((opt) => {
                const active = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLang(opt.code)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Form Container */}
          <div className="my-8 max-w-md w-full mx-auto flex flex-col gap-6">
            <div className="space-y-1.5">
              <h2 className="font-headline text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
                Welcome Back
              </h2>
              <p className="text-sm text-slate-500">
                Sign in with your Officer ID and password to access the cooperative management portal.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-red-800 text-sm"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                  Officer ID or Username
                </span>
                <div className="relative flex items-center">
                  <BadgeCheck className="w-4 h-4 absolute left-3.5 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. OFF-NKW-001"
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[var(--theme-primary,#CC0000)] focus:ring-2 focus:ring-[var(--theme-primary,#CC0000)]/20 outline-none transition-all font-mono"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                    Password
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMessage('');
                      setForgotOpen(true);
                    }}
                    className="text-xs font-semibold text-[var(--theme-primary,#CC0000)] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 absolute left-3.5 text-slate-400 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-11 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[var(--theme-primary,#CC0000)] focus:ring-2 focus:ring-[var(--theme-primary,#CC0000)]/20 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 p-1 rounded-md text-slate-400 hover:text-slate-700 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberWorkstation}
                    onChange={(e) => setRememberWorkstation(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-[var(--theme-primary,#CC0000)]"
                  />
                  <span className="text-sm text-slate-600">Remember this workstation</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl text-white text-sm font-bold shadow-md hover:opacity-95 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:translate-y-0 transition-all"
                style={{
                  backgroundColor: 'var(--theme-primary, #1DBF73)',
                }}
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{submitting ? 'Authenticating...' : t('signIn')}</span>
              </button>
            </form>

            {/* Security Notice */}
            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-4 py-3 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-900/90 leading-relaxed">
                Authorized cooperative personnel only. All sign-in attempts and member record queries are recorded in the Audit Log.
              </p>
            </div>
          </div>

          {/* Right Panel Footer */}
          <footer className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>© 2026 Nikaweriya Cooperative Society</span>
            <span>Powered by Upwise Digital Solutions</span>
          </footer>
        </main>
      </div>

      {/* Official Windows Desktop Application Download Section */}
      {!(window as unknown as { coopDesktop?: unknown }).coopDesktop && (
        <section className="relative z-10 w-full max-w-5xl bg-white rounded-2xl border border-slate-200/90 shadow-sm px-6 py-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
              style={{ backgroundColor: 'var(--theme-primary, #CC0000)' }}
            >
              <Monitor className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Nikaweratiya Coop Desktop Application
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-mono font-semibold">
                  v4.2.1 • Windows 64-bit
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600">
                Manage cooperative members and operations in a dedicated Windows application connected directly to the central Supabase database.
              </p>
              <p className="text-[11px] text-slate-500">
                Windows 10 / Windows 11 – 64-bit • Desktop Shortcut • Auto-Update Ready
              </p>
            </div>
          </div>

          <a
            href="https://github.com/nikaweratiyacoop-system/members-erp/releases/download/v4.2.1/Nikaweratiya-Coop-Setup.exe"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold shadow-sm transition-colors shrink-0 w-full md:w-auto"
          >
            <Download className="w-4 h-4" />
            <span>DOWNLOAD FOR WINDOWS</span>
          </a>
        </section>
      )}

      <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="Password Reset Request">
        <form onSubmit={handleForgotSubmit} className="flex flex-col gap-4">
          <p className="text-sm text-slate-600">
            Enter your Officer ID (e.g. <span className="font-mono font-semibold">OFF-NKW-001</span>) or institutional email. Your request will be logged for Administrator verification.
          </p>
          <input
            type="text"
            required
            value={resetIdentifier}
            onChange={(e) => setResetIdentifier(e.target.value)}
            placeholder="Officer ID or Email"
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-[var(--theme-primary,#CC0000)] outline-none"
          />
          {resetMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
              {resetMessage}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-white text-sm font-semibold"
              style={{ background: 'var(--theme-primary, #CC0000)' }}
            >
              Submit Request
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
