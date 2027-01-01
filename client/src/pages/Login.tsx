import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type LoginOption = 'employee' | 'business' | 'oauth';
type OAuthProvider = 'GOOGLE' | 'MICROSOFT' | 'APPLE';

const PROVIDER_META: Record<
  OAuthProvider,
  { label: string; badge: string; classes: string; hint: string }
> = {
  GOOGLE: {
    label: 'Continue with Google',
    badge: 'G',
    classes: 'border-slate-300 bg-white text-slate-800 hover:border-nexora-blue hover:bg-blue-50/40',
    hint: 'Google Workspace or personal Google Admin account',
  },
  MICROSOFT: {
    label: 'Continue with Microsoft',
    badge: 'M',
    classes: 'border-slate-300 bg-white text-slate-800 hover:border-sky-500 hover:bg-sky-50/40',
    hint: 'Microsoft 365 / Entra ID Admin account',
  },
  APPLE: {
    label: 'Continue with Apple',
    badge: 'A',
    classes: 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800',
    hint: 'Apple ID Admin account',
  },
};

export const Login: React.FC = () => {
  const { login, registerBusiness, loginWithProvider } = useAuth();
  const [option, setOption] = useState<LoginOption>('employee');
  const [businessMode, setBusinessMode] = useState<'register' | 'signin'>('register');
  const [selectedProvider, setSelectedProvider] = useState<OAuthProvider | null>(null);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [department, setDepartment] = useState('Executive Management');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchOption = (next: LoginOption) => {
    setOption(next);
    setSelectedProvider(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
  };

  const handleEmployeeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBusinessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (businessMode === 'signin') {
        await login(email, password);
      } else {
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setSubmitting(false);
          return;
        }
        await registerBusiness({ name, companyName, department, email, password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete business email login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;
    setError(null);
    setSubmitting(true);
    try {
      await loginWithProvider({
        provider: selectedProvider,
        email,
        name,
        companyName: companyName || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to continue with provider.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="nexora-hero-bg nexora-grid-pattern min-h-screen w-full flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Industrial Brand Panel */}
        <div className="lg:col-span-5 text-white space-y-6 px-2">
          <div className="inline-flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-nexora-blue to-nexora-violet shadow-xl shadow-nexora-blue/30 ring-1 ring-white/20">
              <Cpu className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-extrabold tracking-tight">NEXORA</span>
                <span className="rounded-md bg-nexora-violet/35 px-2 py-0.5 text-xs font-bold tracking-wider text-violet-200 border border-violet-400/40">
                  AI
                </span>
              </div>
              <p className="text-xs font-medium text-blue-200/80">
                Multi-Tenant Industrial Manufacturing ERP
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl lg:text-4xl font-extrabold leading-tight tracking-tight">
              Isolated Workspaces. Strict Role Security.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Every Admin who starts with a Business Email or Google/SSO account receives a completely
              separate, private ERP workspace. Employees sign in with credentials created by their Admin
              and only see their own company&apos;s data.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            {[
              {
                num: '1',
                title: 'Employee Credentials',
                sub: 'Assigned by your workspace Admin inside Team & Roles.',
              },
              {
                num: '2',
                title: 'Business Email (Admin)',
                sub: 'Creates a fresh isolated workspace owned by you.',
              },
              {
                num: '3',
                title: 'Google & SSO (Admin)',
                sub: 'Each distinct account ID gets its own private data silo.',
              },
            ].map((item) => (
              <div
                key={item.num}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-nexora-blue text-xs font-bold">
                  {item.num}
                </span>
                <div>
                  <p className="text-xs font-bold text-white">{item.title}</p>
                  <p className="text-[11px] text-slate-300/85">{item.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right 3-Option Auth Card */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-white/15 bg-white p-6 sm:p-8 shadow-elevated space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-nexora-navy">Welcome to NEXORA AI</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Choose how you want to sign in or start your workspace.
                </p>
              </div>
              <div className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-nexora-blue border border-blue-100">
                <ShieldCheck className="h-5 w-5" />
              </div>
            </div>

            {/* 3 Option Selector Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => switchOption('employee')}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  option === 'employee'
                    ? 'border-nexora-blue bg-blue-50/70 ring-2 ring-nexora-blue/20'
                    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-navy text-white">
                    <KeyRound className="h-3.5 w-3.5" />
                  </span>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    Option 1
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-nexora-navy">Admin-Issued Login</p>
                <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                  For employees using Admin credentials
                </p>
              </button>

              <button
                type="button"
                onClick={() => switchOption('business')}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  option === 'business'
                    ? 'border-nexora-blue bg-blue-50/70 ring-2 ring-nexora-blue/20'
                    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-blue text-white">
                    <Building2 className="h-3.5 w-3.5" />
                  </span>
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                    Option 2 • Admin
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-nexora-navy">Business Email</p>
                <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                  Start your own private Admin workspace
                </p>
              </button>

              <button
                type="button"
                onClick={() => switchOption('oauth')}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                  option === 'oauth'
                    ? 'border-nexora-violet bg-violet-50/70 ring-2 ring-nexora-violet/20'
                    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-violet text-white">
                    <Globe className="h-3.5 w-3.5" />
                  </span>
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                    Option 3 • Admin
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-nexora-navy">Google &amp; Other</p>
                <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                  Google, Microsoft or Apple SSO workspace
                </p>
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* OPTION 1: Employee Login (Admin-Issued Credentials) */}
            {option === 'employee' && (
              <form onSubmit={handleEmployeeLogin} className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                  Use the email and temporary password issued by your company&apos;s{' '}
                  <strong className="text-slate-900">Administrator</strong>. You will automatically join
                  your company&apos;s isolated workspace.
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Assigned Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="employee@company.com"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-4 py-2.5 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-nexora-blue/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password provided by Admin"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-10 pr-11 py-2.5 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-nexora-blue/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-nexora-navy px-4 py-3 text-sm font-bold text-white shadow-md hover:bg-nexora-navyLight disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing In...
                    </>
                  ) : (
                    <>
                      Sign In with Admin Credentials
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* OPTION 2: Business Email Login (Admin Workspace Owner) */}
            {option === 'business' && (
              <form onSubmit={handleBusinessSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBusinessMode('register');
                        setError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                        businessMode === 'register'
                          ? 'bg-white text-nexora-navy shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      New Admin Workspace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBusinessMode('signin');
                        setError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                        businessMode === 'signin'
                          ? 'bg-white text-nexora-navy shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Existing Admin Sign In
                    </button>
                  </div>
                  <span className="rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 text-[10px] font-bold text-nexora-violet">
                    Role: ADMIN
                  </span>
                </div>

                {businessMode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Your Full Name
                      </label>
                      <div className="relative">
                        <UserIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          required
                          minLength={2}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full name"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Company / Workspace
                      </label>
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          required
                          minLength={2}
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="e.g. Apex Precision Pvt Ltd"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Business Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@yourcompany.com"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-3 py-2.5 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className={businessMode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : ''}>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={businessMode === 'register' ? 6 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={businessMode === 'register' ? 'Min. 6 characters' : 'Your password'}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-10 py-2.5 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  {businessMode === 'register' && (
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        Confirm Password
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2.5 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {businessMode === 'register' && (
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                      Department
                    </label>
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-sm focus:border-nexora-blue focus:bg-white focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-nexora-blue to-nexora-violet px-4 py-3 text-sm font-bold text-white shadow-lg shadow-nexora-blue/25 hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      {businessMode === 'register'
                        ? 'Create Admin Workspace'
                        : 'Sign In to My Admin Workspace'}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* OPTION 3: Google & Other SSO Providers (Admin Workspace Owner) */}
            {option === 'oauth' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-2.5 text-xs text-violet-900">
                  <strong>Admin SSO:</strong> Each distinct Google, Microsoft, or Apple email ID gets its
                  own completely isolated workspace and data.
                </div>

                {!selectedProvider ? (
                  <div className="space-y-2.5">
                    {(['GOOGLE', 'MICROSOFT', 'APPLE'] as OAuthProvider[]).map((provider) => {
                      const meta = PROVIDER_META[provider];
                      return (
                        <button
                          key={provider}
                          type="button"
                          onClick={() => {
                            setSelectedProvider(provider);
                            setError(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold transition ${meta.classes}`}
                        >
                          <span className="flex items-center gap-3">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                                provider === 'APPLE'
                                  ? 'bg-white text-slate-900'
                                  : provider === 'GOOGLE'
                                    ? 'bg-blue-100 text-nexora-blue'
                                    : 'bg-sky-100 text-sky-700'
                              }`}
                            >
                              {meta.badge}
                            </span>
                            {meta.label}
                          </span>
                          <ArrowRight className="h-4 w-4 opacity-70" />
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <form onSubmit={handleOAuthSubmit} className="space-y-3.5">
                    <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-xs">
                      <span className="font-bold text-slate-800">
                        {PROVIDER_META[selectedProvider].label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedProvider(null)}
                        className="font-semibold text-nexora-blue hover:underline"
                      >
                        Change provider
                      </button>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                        {selectedProvider} Account Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={
                          selectedProvider === 'GOOGLE'
                            ? 'director@gmail.com'
                            : 'director@company.com'
                        }
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm focus:border-nexora-violet focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                          Display Name
                        </label>
                        <input
                          required
                          minLength={2}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your name"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm focus:border-nexora-violet focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                          Workspace Name (new IDs)
                        </label>
                        <input
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Optional company name"
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm focus:border-nexora-violet focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-nexora-violet to-nexora-blue px-4 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/25 hover:opacity-95 disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Opening Workspace...
                        </>
                      ) : (
                        <>
                          Open My Isolated Workspace
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
