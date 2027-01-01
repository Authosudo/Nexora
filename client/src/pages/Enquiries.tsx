import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Sparkles, X } from 'lucide-react';
import { MaskedValue } from '../components/MaskedValue';
import { PermissionGate } from '../components/PermissionGate';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { extractSpecsFromText } from '../lib/specExtractor';
import { createEnquiry, fetchCustomers, fetchEnquiries, fetchMaterials } from '../services/api';
import type { Customer, Enquiry, EnquiryStatus, Material } from '../types';

const FILTER_TABS: Array<'ALL' | EnquiryStatus> = [
  'ALL',
  'DRAFT',
  'IN_PROGRESS',
  'COSTED',
  'QUOTED',
  'WON',
  'LOST',
];

function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `₹${value.toLocaleString('en-IN')}`;
}

export const Enquiries: React.FC = () => {
  const { currentUser, token, mode, can } = useAuth();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [materialsMaster, setMaterialsMaster] = useState<Material[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EnquiryStatus>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [useExistingCustomer, setUseExistingCustomer] = useState(true);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    partNumber: '',
    quantity: 100,
    targetDate: '',
    notes: '',
    companyName: '',
    contactName: '',
    email: '',
    phone: '',
    gstNumber: '',
    city: 'Pune',
    state: 'Maharashtra',
  });

  const load = () => {
    if (!currentUser) return;
    fetchEnquiries(mode, token, currentUser)
      .then(setEnquiries)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load enquiries.'));
    fetchCustomers(mode, token, currentUser.workspaceId)
      .then((list) => {
        setCustomers(list);
        if (list.length === 0) {
          setUseExistingCustomer(false);
          setSelectedCustomerId('');
        } else {
          setSelectedCustomerId((prev) =>
            prev && list.some((c) => c.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch(() => {});
    fetchMaterials(mode, token, currentUser.workspaceId)
      .then(setMaterialsMaster)
      .catch(() => {});
  };

  useEffect(load, [currentUser?.id, currentUser?.workspaceId, currentUser?.role, token, mode]);

  const liveAutoSpec = useMemo(() => {
    if (!showModal) return null;
    if (!form.title.trim() && !form.notes.trim()) return null;
    const spec = extractSpecsFromText({
      title: form.title,
      description: form.notes,
      enquiryQuantity: Number(form.quantity) || 1,
      materialsMaster,
    });
    return spec.bomItems.length > 0 ? spec : null;
  }, [showModal, form.title, form.notes, form.quantity, materialsMaster]);

  if (!currentUser) return null;

  const canSeeCosting = can('costing:view_edit');
  const canSeeQuoteTotal = currentUser.role !== 'VIEWER';

  const filtered = enquiries.filter((e) => {
    if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.enquiryNo.toLowerCase().includes(q) ||
      e.title.toLowerCase().includes(q) ||
      e.partNumber.toLowerCase().includes(q) ||
      e.customer.companyName.toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createEnquiry(
        {
          title: form.title,
          partNumber: form.partNumber,
          quantity: Number(form.quantity),
          targetDate: form.targetDate || undefined,
          notes: form.notes,
          ...(useExistingCustomer && selectedCustomerId
            ? { customerId: selectedCustomerId }
            : {
                customer: {
                  companyName: form.companyName,
                  contactName: form.contactName,
                  email: form.email,
                  phone: form.phone,
                  gstNumber: form.gstNumber || undefined,
                  city: form.city,
                  state: form.state,
                },
              }),
        },
        mode,
        token,
        currentUser
      );
      setShowModal(false);
      setForm({
        title: '',
        partNumber: '',
        quantity: 100,
        targetDate: '',
        notes: '',
        companyName: '',
        contactName: '',
        email: '',
        phone: '',
        gstNumber: '',
        city: 'Pune',
        state: 'Maharashtra',
      });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create enquiry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by enquiry #, part #, title or customer..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-4 py-2.5 text-sm focus:border-nexora-blue focus:outline-none focus:ring-2 focus:ring-nexora-blue/20"
          />
        </div>

        <PermissionGate
          permission="enquiry:create_edit"
          compact
          message="Read-only role: Cannot create enquiries."
        >
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-nexora-blueHover transition"
          >
            <Plus className="h-4 w-4" />
            New Enquiry (Steps 1–4)
          </button>
        </PermissionGate>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {FILTER_TABS.map((tab) => {
          const count =
            tab === 'ALL' ? enquiries.length : enquiries.filter((e) => e.status === tab).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                statusFilter === tab
                  ? 'border-nexora-navy bg-nexora-navy text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.replace('_', ' ')} ({count})
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Enquiry #</th>
                <th className="px-5 py-3.5 font-semibold">Component &amp; Part #</th>
                <th className="px-5 py-3.5 font-semibold">Customer</th>
                <th className="px-5 py-3.5 font-semibold">Qty</th>
                <th className="px-5 py-3.5 font-semibold">Workflow</th>
                <th className="px-5 py-3.5 font-semibold">Margin %</th>
                <th className="px-5 py-3.5 font-semibold">Quote Total</th>
                <th className="px-5 py-3.5 font-semibold">Status</th>
                <th className="px-5 py-3.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((enq) => (
                <tr key={enq.id} className="hover:bg-slate-50/70 transition">
                  <td className="px-5 py-4 font-semibold text-nexora-navy">{enq.enquiryNo}</td>
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-900">{enq.title}</p>
                    <p className="font-mono text-xs text-slate-500">{enq.partNumber}</p>
                  </td>
                  <td className="px-5 py-4">
                    <p className="text-slate-800">{enq.customer.companyName}</p>
                    <p className="text-xs text-slate-500">{enq.customer.city}</p>
                  </td>
                  <td className="px-5 py-4 font-medium text-slate-700">{enq.quantity}</td>
                  <td className="px-5 py-4">
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-nexora-blue border border-blue-100">
                      Step {enq.currentStep}/8
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <MaskedValue
                      visible={canSeeCosting}
                      value={enq.profitMarginPct}
                      suffix="%"
                      className="font-semibold text-nexora-violet"
                    />
                  </td>
                  <td className="px-5 py-4">
                    <MaskedValue
                      visible={canSeeQuoteTotal}
                      value={formatINR(enq.finalTotalPrice)}
                      className="font-semibold text-slate-900"
                    />
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge status={enq.status} />
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Link
                      to={`/enquiries/${enq.id}`}
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-nexora-blue hover:border-nexora-blue hover:bg-blue-50 transition"
                    >
                      Open Steps →
                    </Link>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-sm text-slate-500">
                    No enquiries matched your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Enquiry Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-elevated overflow-hidden">
            <div className="flex items-center justify-between bg-nexora-navy px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-bold">Create New Enquiry (Steps 1–4)</h3>
                <p className="text-xs text-slate-300">Link an existing customer or create a new one</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Enquiry / Component Title</label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. CNC Gear Housing Cover"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Part Number</label>
                  <input
                    required
                    value={form.partNumber}
                    onChange={(e) => setForm({ ...form, partNumber: e.target.value })}
                    placeholder="e.g. GH-204-RevA"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Order Quantity</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                {/* Existing vs New Customer Toggle */}
                <div className="sm:col-span-2 flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setUseExistingCustomer(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                      useExistingCustomer
                        ? 'bg-nexora-blue text-white border-nexora-blue'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    Existing Customer ({customers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseExistingCustomer(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                      !useExistingCustomer
                        ? 'bg-nexora-blue text-white border-nexora-blue'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    + New Customer
                  </button>
                </div>

                {useExistingCustomer && customers.length > 0 ? (
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-slate-600">Select Customer</label>
                    <select
                      required
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} — {c.city} ({c.contactName})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Customer Company</label>
                      <input
                        required
                        value={form.companyName}
                        onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Contact Person</label>
                      <input
                        required
                        value={form.contactName}
                        onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Customer Email</label>
                      <input
                        required
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Phone</label>
                      <input
                        required
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">City</label>
                      <input
                        required
                        value={form.city}
                        onChange={(e) => setForm({ ...form, city: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">State</label>
                      <input
                        required
                        value={form.state}
                        onChange={(e) => setForm({ ...form, state: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-600">Target Delivery Date</label>
                  <input
                    type="date"
                    value={form.targetDate}
                    onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600">
                    Technical Notes &amp; Dimensions (auto-detected on save)
                  </label>
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder={'Optional — type dimensions to auto-build BOM:\nBase Plate: 320 x 185 x 5 mm, SS 304, 1 per unit\nSide Gusset: 140 x 60 x 3 mm, SS 304, 2 per unit'}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  {liveAutoSpec && (
                    <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                        Auto-detected {liveAutoSpec.bomItems.length} BOM item(s) — will populate automatically!
                      </div>
                      <p className="text-[11px] opacity-90">{liveAutoSpec.summary}</p>
                    </div>
                  )}
                </div>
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
                  className="rounded-lg bg-nexora-blue px-4 py-2 text-sm font-semibold text-white hover:bg-nexora-blueHover disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Create Enquiry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
