import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Edit3, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { PermissionGate } from '../components/PermissionGate';
import { useAuth } from '../context/AuthContext';
import { deleteCustomer, fetchCustomers, saveCustomer } from '../services/api';
import type { Customer } from '../types';

export const Customers: React.FC = () => {
  const { currentUser, token, mode, can } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Customer | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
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
    fetchCustomers(mode, token, currentUser.workspaceId)
      .then(setCustomers)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load customers.'));
  };

  useEffect(load, [currentUser?.id, currentUser?.workspaceId, mode, token]);

  if (!currentUser) return null;

  const canEdit = can('enquiry:create_edit');
  const canDelete = can('users:manage');

  const filtered = customers.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.companyName.toLowerCase().includes(q) ||
      c.contactName.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q)
    );
  });

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm({
      companyName: '',
      contactName: '',
      email: '',
      phone: '',
      gstNumber: '',
      city: 'Pune',
      state: 'Maharashtra',
    });
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setCreating(false);
    setForm({
      companyName: c.companyName,
      contactName: c.contactName,
      email: c.email,
      phone: c.phone,
      gstNumber: c.gstNumber ?? '',
      city: c.city,
      state: c.state,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await saveCustomer(
        {
          ...(editing ? { id: editing.id } : {}),
          ...form,
          gstNumber: form.gstNumber || null,
        },
        mode,
        token,
        currentUser
      );
      setEditing(null);
      setCreating(false);
      setNotice(editing ? `Updated ${form.companyName}.` : `Added customer ${form.companyName}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!window.confirm(`Delete customer ${c.companyName}?`)) return;
    setError(null);
    setNotice(null);
    try {
      await deleteCustomer(c.id, mode, token, currentUser);
      setNotice(`Deleted ${c.companyName}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search company, contact, email or city..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-4 py-2.5 text-sm focus:border-nexora-blue focus:outline-none focus:ring-2 focus:ring-nexora-blue/20"
          />
        </div>
        <PermissionGate
          permission="enquiry:create_edit"
          compact
          message="Read-only role: Cannot add customers."
        >
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-nexora-blueHover transition"
          >
            <Plus className="h-4 w-4" />
            Add Customer
          </button>
        </PermissionGate>
      </div>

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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-card flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-nexora-blue border border-blue-100">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 leading-tight">{c.companyName}</h3>
                    <p className="text-xs text-slate-500">
                      {c.city}, {c.state}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                  {c.enquiryCount ?? 0} RFQs
                </span>
              </div>
              <div className="pt-2 text-xs text-slate-600 space-y-1 border-t border-slate-100">
                <p>
                  <strong className="text-slate-800">Contact:</strong> {c.contactName}
                </p>
                <p className="font-mono">{c.email}</p>
                <p>{c.phone}</p>
                <p className="font-mono text-[11px] text-slate-400">
                  GSTIN: {c.gstNumber || 'Pending'}
                </p>
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-nexora-blue hover:bg-blue-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDelete(c)}
                    className="inline-flex items-center rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete customer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No customers matched your search.
          </div>
        )}
      </div>

      {(editing || creating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-elevated overflow-hidden">
            <div className="flex items-center justify-between bg-nexora-navy px-6 py-4 text-white">
              <h3 className="text-base font-bold">{editing ? 'Edit Customer' : 'Add Customer'}</h3>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setCreating(false);
                }}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Company Name</label>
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
                  <label className="text-xs font-semibold text-slate-600">Phone</label>
                  <input
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Email</label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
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
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">GST Number (Optional)</label>
                  <input
                    value={form.gstNumber}
                    onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setCreating(false);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-blue px-4 py-2 text-sm font-semibold text-white hover:bg-nexora-blueHover"
                >
                  <Save className="h-4 w-4" />
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
