import React, { useState } from 'react';
import { Building2, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { getInitials, ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { changePasswordRequest } from '../services/api';

export const Account: React.FC = () => {
  const { currentUser, currentWorkspace, token, mode } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!currentUser || !currentWorkspace) return null;
  const meta = ROLE_META[currentUser.role];
  const usesSso =
    currentUser.authProvider === 'GOOGLE' ||
    currentUser.authProvider === 'MICROSOFT' ||
    currentUser.authProvider === 'APPLE';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await changePasswordRequest(currentPassword, newPassword, mode, token, currentUser);
      setNotice('Your password has been updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card flex flex-wrap items-center gap-5">
        <div
          className={`flex h-16 w-16 items-center justify-center rounded-full text-xl font-extrabold ring-4 ring-slate-100 ${meta.avatarBg}`}
        >
          {getInitials(currentUser.name)}
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-nexora-navy">{currentUser.name}</h2>
          <p className="text-sm text-slate-500 font-mono">{currentUser.email}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClasses}`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {currentUser.role}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              <Building2 className="h-3 w-3 text-nexora-violet" />
              {currentWorkspace.name}
            </span>
            <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-nexora-blue">
              Auth: {currentUser.authProvider.replace('_', ' ')}
            </span>
          </div>
          <p className="pt-1 text-[11px] font-mono text-slate-400">
            Workspace ID: {currentWorkspace.id}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <KeyRound className="h-4 w-4 text-nexora-blue" />
          <h3 className="text-sm font-bold text-nexora-navy">Account Security &amp; Password</h3>
        </div>

        {usesSso ? (
          <p className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-900">
            Your Admin account signs in through <strong>{currentUser.authProvider}</strong> SSO. Manage
            your password and 2FA directly inside your {currentUser.authProvider} account settings.
          </p>
        ) : (
          <>
            {notice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {notice}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-nexora-blue px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-nexora-blueHover disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
