import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { MaskedValue } from '../components/MaskedValue';
import { StatusBadge } from '../components/StatusBadge';
import { PERMISSION_LABELS, roleCan, ROLE_META } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { fetchDashboard, fetchEnquiries } from '../services/api';
import type { DashboardSummary, Enquiry, PermissionKey } from '../types';

const ALL_PERMISSIONS: PermissionKey[] = [
  'dashboard:view',
  'enquiry:create_edit',
  'bom:edit',
  'costing:view_edit',
  'quotation:generate',
  'materials:edit',
  'settings:manage',
  'users:manage',
];

function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `₹${value.toLocaleString('en-IN')}`;
}

export const Dashboard: React.FC = () => {
  const { currentUser, token, mode, can } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);

  useEffect(() => {
    if (!currentUser) return;
    fetchDashboard(mode, token, currentUser).then(setSummary).catch(() => {});
    fetchEnquiries(mode, token, currentUser).then(setEnquiries).catch(() => {});
  }, [currentUser, token, mode]);

  if (!currentUser) return null;

  const canSeeCosting = can('costing:view_edit');
  const canSeeQuoteTotal = currentUser.role !== 'VIEWER';
  const roleMeta = ROLE_META[currentUser.role];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="nexora-hero-bg rounded-2xl p-6 text-white shadow-card flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-blue-100 border border-white/15">
              {roleMeta.shortTitle}
            </span>
            {!canSeeCosting && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 border border-amber-300/30">
                <Lock className="h-3 w-3" />
                Internal Margins Masked
              </span>
            )}
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight">Welcome back, {currentUser.name}</h2>
          <p className="text-sm text-slate-300">{roleMeta.description}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/enquiries"
            className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-nexora-blueHover transition"
          >
            Open Pipeline
            <ArrowRight className="h-4 w-4" />
          </Link>
          {can('users:manage') && (
            <Link
              to="/team"
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white border border-white/20 hover:bg-white/15 transition"
            >
              <Users className="h-4 w-4" />
              Manage Team
            </Link>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Enquiries</span>
            <FileSpreadsheet className="h-4 w-4 text-nexora-blue" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-nexora-navy">{summary?.totalEnquiries ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">{summary?.quotedCount ?? 0} quotations issued</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Pipeline Quote Value</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2">
            <MaskedValue
              visible={canSeeQuoteTotal && summary?.pipelineValue !== null}
              value={formatINR(summary?.pipelineValue)}
              className={canSeeQuoteTotal ? 'text-2xl font-extrabold text-nexora-navy' : 'mt-1'}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {canSeeQuoteTotal ? 'Customer-facing totals' : 'Restricted for Viewer role'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Avg Profit Margin</span>
            <ShieldCheck className="h-4 w-4 text-nexora-violet" />
          </div>
          <div className="mt-2">
            <MaskedValue
              visible={canSeeCosting && summary?.avgMarginPct !== null}
              value={summary?.avgMarginPct}
              suffix="%"
              className={canSeeCosting ? 'text-2xl font-extrabold text-nexora-violet' : 'mt-1'}
              tooltip="Only Admin and Estimator can view internal profit margins"
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {canSeeCosting ? 'Across costed enquiries' : 'Confidential — Admin / Estimator'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Materials Master</span>
            <Database className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-nexora-navy">{summary?.materialCount ?? 0}</p>
          <p className="mt-1 text-xs text-slate-500">{summary?.activeUsers ?? 0} active team seats</p>
        </div>
      </div>

      {/* Main Split: Recent Enquiries & Current Role Capabilities */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-bold text-nexora-navy">Recent Manufacturing Enquiries</h3>
            <Link to="/enquiries" className="text-xs font-semibold text-nexora-blue hover:underline">
              View all →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-semibold">Enquiry</th>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Step</th>
                  <th className="px-5 py-3 font-semibold">Margin %</th>
                  <th className="px-5 py-3 font-semibold">Total Price</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enquiries.map((enq) => (
                  <tr key={enq.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/enquiries/${enq.id}`}
                        className="font-semibold text-nexora-blue hover:underline"
                      >
                        {enq.enquiryNo}
                      </Link>
                      <p className="text-xs text-slate-500 truncate max-w-[200px]">{enq.title}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">{enq.customer.companyName}</td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        Step {enq.currentStep}/8
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <MaskedValue
                        visible={canSeeCosting}
                        value={enq.profitMarginPct}
                        suffix="%"
                        className="font-semibold text-nexora-violet"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <MaskedValue
                        visible={canSeeQuoteTotal}
                        value={formatINR(enq.finalTotalPrice)}
                        className="font-semibold text-slate-900"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={enq.status} />
                    </td>
                  </tr>
                ))}
                {enquiries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                      No enquiries yet. Open the Pipeline to create your first enquiry.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Active Role Permission Matrix Summary */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-nexora-navy">Your Access Matrix</h3>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${roleMeta.badgeClasses}`}>
              {currentUser.role}
            </span>
          </div>
          <ul className="space-y-2.5">
            {ALL_PERMISSIONS.map((perm) => {
              const allowed = roleCan(currentUser.role, perm);
              return (
                <li
                  key={perm}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  {allowed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-slate-300 mt-0.5" />
                  )}
                  <span className={allowed ? 'font-medium text-slate-800' : 'text-slate-400'}>
                    {PERMISSION_LABELS[perm]}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
};
