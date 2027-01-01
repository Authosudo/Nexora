import React, { useEffect, useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { PermissionGate } from '../components/PermissionGate';
import { ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { fetchAuditLogs } from '../services/api';
import type { AuditLogEntry } from '../types';

export const AuditLog: React.FC = () => {
  const { currentUser, token, mode, can } = useAuth();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [filter, setFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    if (!currentUser || !can('users:manage')) return;
    fetchAuditLogs(mode, token, currentUser)
      .then(setLogs)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load audit log.'));
  };

  useEffect(load, [currentUser?.id, currentUser?.workspaceId, currentUser?.role, token, mode]);

  if (!currentUser) return null;

  const actions = ['ALL', ...Array.from(new Set(logs.map((l) => l.action)))];
  const visible = filter === 'ALL' ? logs : logs.filter((l) => l.action === filter);

  return (
    <PermissionGate
      permission="users:manage"
      title="Security Audit Log Restricted"
      message="Restricted: Administrator (ADMIN) access required to inspect authentication, RBAC, and ERP change logs."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-nexora-navy text-white">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-nexora-navy">Security &amp; ERP Audit Trail</h2>
              <p className="text-xs text-slate-500">
                Tracks logins, role changes, costing updates, and quotation issuances.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a === 'ALL' ? 'All Events' : a}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Timestamp</th>
                  <th className="px-5 py-3.5 font-semibold">Actor</th>
                  <th className="px-5 py-3.5 font-semibold">Action</th>
                  <th className="px-5 py-3.5 font-semibold">Entity</th>
                  <th className="px-5 py-3.5 font-semibold">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${ROLE_META[log.actorRole].badgeClasses}`}
                        >
                          {log.actorRole}
                        </span>
                        <span className="font-mono text-slate-700">{log.actorEmail}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-bold text-nexora-navy border border-slate-200">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{log.entityType}</td>
                    <td className="px-5 py-3 text-slate-800">{log.summary}</td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      No audit events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PermissionGate>
  );
};
