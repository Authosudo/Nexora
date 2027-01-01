import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { PermissionGate } from '../components/PermissionGate';
import { useAuth } from '../context/AuthContext';
import { deleteMaterial, fetchMaterials, saveMaterial } from '../services/api';
import type { Material } from '../types';

export const Materials: React.FC = () => {
  const { currentUser, token, mode, can } = useAuth();
  const [materials, setMaterials] = useState<Material[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Material | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    category: 'Stainless Steel',
    density: 7.85,
    ratePerKg: 100,
    scrapPct: 8,
    unit: 'kg',
    supplier: '',
  });

  const load = () => {
    if (!currentUser) return;
    fetchMaterials(mode, token, currentUser.workspaceId)
      .then(setMaterials)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load materials.'));
  };

  useEffect(load, [currentUser?.id, currentUser?.workspaceId, mode, token]);

  if (!currentUser) return null;

  const canEdit = can('materials:edit');

  const filtered = materials.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      m.code.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q) ||
      m.category.toLowerCase().includes(q) ||
      (m.supplier ?? '').toLowerCase().includes(q)
    );
  });

  const openEdit = (m: Material) => {
    setEditing(m);
    setCreating(false);
    setForm({
      code: m.code,
      name: m.name,
      category: m.category,
      density: m.density,
      ratePerKg: m.ratePerKg,
      scrapPct: m.scrapPct,
      unit: m.unit,
      supplier: m.supplier ?? '',
    });
  };

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm({
      code: `MAT-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      category: 'Carbon Steel',
      density: 7.85,
      ratePerKg: 85,
      scrapPct: 7,
      unit: 'kg',
      supplier: '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await saveMaterial(
        {
          ...(editing ? { id: editing.id } : {}),
          ...form,
          density: Number(form.density),
          ratePerKg: Number(form.ratePerKg),
          scrapPct: Number(form.scrapPct),
        },
        mode,
        token,
        currentUser
      );
      setEditing(null);
      setCreating(false);
      setNotice(editing ? `Updated ${form.code} rate & scrap %.` : `Added material ${form.code}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save material.');
    }
  };

  const handleDelete = async (m: Material) => {
    if (!window.confirm(`Delete material ${m.code} (${m.name})?`)) return;
    setError(null);
    try {
      await deleteMaterial(m.id, mode, token, currentUser);
      setNotice(`Deleted ${m.code}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete material.');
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
            placeholder="Search material code, grade, category or supplier..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-4 py-2.5 text-sm focus:border-nexora-blue focus:outline-none focus:ring-2 focus:ring-nexora-blue/20"
          />
        </div>

        <PermissionGate
          permission="materials:edit"
          compact
          message="Restricted: Estimator or Admin access required to edit rates."
        >
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-nexora-blueHover transition"
          >
            <Plus className="h-4 w-4" />
            Add Material
          </button>
        </PermissionGate>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {notice}
        </div>
      )}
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
                <th className="px-5 py-3.5 font-semibold">Code</th>
                <th className="px-5 py-3.5 font-semibold">Material Grade</th>
                <th className="px-5 py-3.5 font-semibold">Category</th>
                <th className="px-5 py-3.5 font-semibold">Density (g/cm³)</th>
                <th className="px-5 py-3.5 font-semibold">Rate (₹/kg)</th>
                <th className="px-5 py-3.5 font-semibold">Scrap %</th>
                <th className="px-5 py-3.5 font-semibold">Supplier</th>
                {canEdit && <th className="px-5 py-3.5 font-semibold text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-mono text-xs font-bold text-nexora-navy">{m.code}</td>
                  <td className="px-5 py-3.5 font-semibold text-slate-900">{m.name}</td>
                  <td className="px-5 py-3.5 text-slate-600">{m.category}</td>
                  <td className="px-5 py-3.5 font-mono text-slate-700">{m.density.toFixed(2)}</td>
                  <td className="px-5 py-3.5 font-bold text-emerald-700">₹{m.ratePerKg}</td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                      {m.scrapPct}%
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">{m.supplier || '—'}</td>
                  {canEdit && (
                    <td className="px-5 py-3.5 text-right space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-nexora-blue hover:border-nexora-blue hover:bg-blue-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="inline-flex items-center rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Delete material"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                    No materials matched your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {(editing || creating) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-elevated overflow-hidden">
            <div className="flex items-center justify-between bg-nexora-navy px-6 py-4 text-white">
              <h3 className="text-base font-bold">
                {editing ? `Edit ${editing.code}` : 'Add Material Grade'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setCreating(false);
                }}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Material Code</label>
                  <input
                    required
                    disabled={Boolean(editing)}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Category</label>
                  <input
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Material Name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Rate (₹/kg)</label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="any"
                    value={form.ratePerKg}
                    onChange={(e) => setForm({ ...form, ratePerKg: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Scrap %</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={95}
                    step="any"
                    value={form.scrapPct}
                    onChange={(e) => setForm({ ...form, scrapPct: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Density (g/cm³)</label>
                  <input
                    required
                    type="number"
                    min={0.1}
                    step="any"
                    value={form.density}
                    onChange={(e) => setForm({ ...form, density: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Supplier</label>
                  <input
                    value={form.supplier}
                    onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                  Save Material
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
