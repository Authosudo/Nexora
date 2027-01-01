import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PermissionGate } from '../components/PermissionGate';
import { getInitials, ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import {
  createTeamMember,
  deleteTeamMember,
  fetchUsers,
  updateTeamMemberRole,
} from '../services/api';
import type { Role, User } from '../types';

const ROLES: Role[] = ['ADMIN', 'ESTIMATOR', 'SALES', 'VIEWER'];

function formatLastLogin(value: string | null): string {
  if (!value) return 'Never signed in';
  const d = new Date(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const TeamManagement: React.FC = () => {
  const { currentUser, token, mode, can, syncCurrentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    email: '',
    department: '',
    role: 'ESTIMATOR' as Role,
    temporaryPassword: '',
  });

  const load = () => {
    if (!currentUser || !can('users:manage')) return;
    fetchUsers(mode, token, currentUser)
      .then(setUsers)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load team members.'));
  };

  useEffect(load, [currentUser?.id, currentUser?.workspaceId, currentUser?.role, token, mode]);

  if (!currentUser) return null;

  const activeByRole = (role: Role) =>
    users.filter((u) => u.role === role && u.isActive).length;

  const handleRoleChange = async (userId: string, role: Role) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await updateTeamMemberRole(userId, { role }, mode, token, currentUser);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (updated.id === currentUser.id) {
        syncCurrentUser(updated);
      }
      setNotice(`Updated ${updated.name}'s role to ${updated.role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleToggleActive = async (target: User) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await updateTeamMemberRole(
        target.id,
        { isActive: !target.isActive },
        mode,
        token,
        currentUser
      );
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setNotice(`${updated.name} is now ${updated.isActive ? 'Active' : 'Suspended'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle user status.');
    }
  };

  const handleDelete = async (target: User) => {
    if (!window.confirm(`Remove ${target.name} (${target.email}) from the team?`)) return;
    setError(null);
    setNotice(null);
    try {
      await deleteTeamMember(target.id, mode, token, currentUser);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setNotice(`Removed ${target.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove team member.');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const created = await createTeamMember(form, mode, token, currentUser);
      setUsers((prev) => [...prev, created]);
      setShowModal(false);
      setForm({ name: '', email: '', department: '', role: 'ESTIMATOR', temporaryPassword: '' });
      setNotice(`Invited ${created.name} (${created.role}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite team member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PermissionGate
      permission="users:manage"
      title="Team & Role Management Restricted"
      message="Restricted: Administrator (ADMIN) access required to view team seats, invite users, or modify RBAC permissions."
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-nexora-navy">Active Team Seats &amp; Access Control</h2>
            <p className="text-sm text-slate-500">
              Manage employee logins, role assignments, and account suspension status.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-nexora-blue to-nexora-violet px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95 transition"
          >
            <UserPlus className="h-4 w-4" />
            + Add Team Member
          </button>
        </div>

        {/* KPI summary of active seats by role */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {ROLES.map((role) => {
            const meta = ROLE_META[role];
            const count = activeByRole(role);
            return (
              <div
                key={role}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-card flex items-start justify-between"
              >
                <div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${meta.badgeClasses}`}
                  >
                    {role}
                  </span>
                  <p className="mt-2.5 text-2xl font-extrabold text-nexora-navy">{count}</p>
                  <p className="text-xs text-slate-500">Active seats • {meta.shortTitle}</p>
                </div>
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${meta.avatarBg}`}>
                  {role === 'ADMIN' ? <ShieldCheck className="h-4 w-4" /> : <Users className="h-4 w-4" />}
                </div>
              </div>
            );
          })}
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Team Members Table */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Team Member</th>
                  <th className="px-5 py-3.5 font-semibold">Department</th>
                  <th className="px-5 py-3.5 font-semibold">Assigned Role</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold">Last Login</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const meta = ROLE_META[u.role];
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${meta.avatarBg}`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">
                              {u.name}
                              {u.id === currentUser.id && (
                                <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-nexora-blue border border-blue-200">
                                  You
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-xs text-slate-500">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-700">{u.department}</td>
                      <td className="px-5 py-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as Role)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-nexora-blue/25 ${meta.badgeClasses}`}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r} className="bg-white text-slate-900">
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            u.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-rose-200 bg-rose-50 text-rose-700'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {formatLastLogin(u.lastLoginAt)}
                      </td>
                      <td className="px-5 py-4 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                            u.isActive
                              ? 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                              : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {u.isActive ? 'Suspend' : 'Reactivate'}
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => handleDelete(u)}
                            className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                            title="Remove user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add Team Member Modal */}
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-white shadow-elevated overflow-hidden">
              <div className="flex items-center justify-between bg-nexora-navy px-6 py-4 text-white">
                <div>
                  <h3 className="text-base font-bold">Add Team Member</h3>
                  <p className="text-xs text-slate-300">Assign role &amp; temporary login password</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleInvite} className="p-6 space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Full Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Priya Deshpande"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Work Email</label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="employee@company.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder="e.g. Tooling & Costing"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Assigned Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r} — {ROLE_META[r].shortTitle}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Temporary Password</label>
                  <input
                    required
                    type="text"
                    minLength={6}
                    value={form.temporaryPassword}
                    onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })}
                    placeholder="Min. 6 characters"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-nexora-blue px-4 py-2 text-sm font-bold text-white hover:bg-nexora-blueHover disabled:opacity-60"
                  >
                    {saving ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PermissionGate>
  );
};
