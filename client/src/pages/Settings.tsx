import React, { useEffect, useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { MaskedValue } from '../components/MaskedValue';
import { PermissionGate } from '../components/PermissionGate';
import { useAuth } from '../context/AuthContext';
import { fetchSettings, updateSettings } from '../services/api';
import type { CompanySettings } from '../types';

export const Settings: React.FC = () => {
  const { currentUser, token, mode, can, syncWorkspaceName } = useAuth();
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    fetchSettings(mode, token, currentUser)
      .then(setSettings)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'));
  }, [currentUser, token, mode]);

  if (!currentUser) return null;

  const canManage = can('settings:manage');
  const canSeeMargins = can('costing:view_edit');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const saved = await updateSettings(settings, mode, token, currentUser);
      setSettings(saved);
      if (saved.companyName.trim()) {
        syncWorkspaceName(saved.companyName.trim());
      }
      setNotice('Company settings, GST & commercial terms saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="p-8 text-sm text-slate-500">Loading company settings...</div>;
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <PermissionGate
        permission="settings:manage"
        title="Company Settings Locked"
        message="Restricted: Admin access required to modify GST configuration, default overheads/margins, and legal quotation terms."
      >
        <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-4 py-3 text-xs font-medium text-violet-900">
          Administrator privileges active — changes update company-wide quotation headers and GST defaults.
        </div>
      </PermissionGate>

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

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Company Display Name
            </label>
            <input
              disabled={!canManage}
              value={settings.companyName}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Legal Entity Name
            </label>
            <input
              disabled={!canManage}
              value={settings.legalName}
              onChange={(e) => setSettings({ ...settings, legalName: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              GST Number
            </label>
            <input
              disabled={!canManage}
              value={settings.gstNumber}
              onChange={(e) => setSettings({ ...settings, gstNumber: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              PAN Number
            </label>
            <input
              disabled={!canManage}
              value={settings.panNumber}
              onChange={(e) => setSettings({ ...settings, panNumber: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Default GST (%)
            </label>
            <input
              type="number"
              disabled={!canManage}
              value={settings.defaultGstPct}
              onChange={(e) => setSettings({ ...settings, defaultGstPct: Number(e.target.value) })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Currency
            </label>
            <input
              disabled={!canManage}
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Default Overhead (%)
            </label>
            {canSeeMargins ? (
              <input
                type="number"
                disabled={!canManage}
                value={settings.defaultOverheadPct ?? 0}
                onChange={(e) =>
                  setSettings({ ...settings, defaultOverheadPct: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              />
            ) : (
              <div className="mt-2">
                <MaskedValue visible={false} value={null} />
              </div>
            )}
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Default Profit Margin (%)
            </label>
            {canSeeMargins ? (
              <input
                type="number"
                disabled={!canManage}
                value={settings.defaultMarginPct ?? 0}
                onChange={(e) =>
                  setSettings({ ...settings, defaultMarginPct: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              />
            ) : (
              <div className="mt-2">
                <MaskedValue visible={false} value={null} />
              </div>
            )}
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Factory Address
            </label>
            <input
              disabled={!canManage}
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Default Payment Terms
            </label>
            <textarea
              rows={2}
              disabled={!canManage}
              value={settings.paymentTerms}
              onChange={(e) => setSettings({ ...settings, paymentTerms: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quotation Terms &amp; Conditions
            </label>
            <textarea
              rows={3}
              disabled={!canManage}
              value={settings.quotationTerms}
              onChange={(e) => setSettings({ ...settings, quotationTerms: e.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
        </div>

        <PermissionGate
          permission="settings:manage"
          compact
          message="Read-only: Only ADMIN can save company settings."
        >
          <div className="flex justify-end pt-4 border-t border-slate-200">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-nexora-blueHover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Company Settings'}
            </button>
          </div>
        </PermissionGate>
      </form>
    </div>
  );
};
