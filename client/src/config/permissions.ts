import type { PermissionKey, Role } from '../types';

export const ROLE_META: Record<
  Role,
  {
    label: string;
    shortTitle: string;
    description: string;
    badgeClasses: string;
    ringClasses: string;
    avatarBg: string;
    accentHex: string;
  }
> = {
  ADMIN: {
    label: 'ADMIN',
    shortTitle: 'Director / Owner',
    description: 'Full access across costing, settings, GST, quotations, and team roles.',
    badgeClasses: 'bg-violet-100 text-violet-800 border-violet-200',
    ringClasses: 'border-violet-500/40 hover:border-violet-400 bg-violet-500/10',
    avatarBg: 'bg-violet-600 text-white',
    accentHex: '#7C3AED',
  },
  ESTIMATOR: {
    label: 'ESTIMATOR',
    shortTitle: 'Costing & BOM Eng.',
    description: 'Edits BOM, AI extraction, Step 7 process costing, margins, and materials.',
    badgeClasses: 'bg-blue-100 text-blue-800 border-blue-200',
    ringClasses: 'border-blue-500/40 hover:border-blue-400 bg-blue-500/10',
    avatarBg: 'bg-blue-600 text-white',
    accentHex: '#1267D6',
  },
  SALES: {
    label: 'SALES',
    shortTitle: 'CRM & Enquiries',
    description: 'Manages enquiries & final customer quotes. Internal costs & margins masked.',
    badgeClasses: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    ringClasses: 'border-emerald-500/40 hover:border-emerald-400 bg-emerald-500/10',
    avatarBg: 'bg-emerald-600 text-white',
    accentHex: '#059669',
  },
  VIEWER: {
    label: 'VIEWER',
    shortTitle: 'Shopfloor / Read-Only',
    description: 'Read-only access to pipeline, specs & status. Commercial data masked.',
    badgeClasses: 'bg-slate-200 text-slate-700 border-slate-300',
    ringClasses: 'border-slate-400/40 hover:border-slate-300 bg-slate-500/10',
    avatarBg: 'bg-slate-600 text-white',
    accentHex: '#475569',
  },
};

export const ROLE_PERMISSIONS: Record<Role, Record<PermissionKey, boolean>> = {
  ADMIN: {
    'dashboard:view': true,
    'enquiry:create_edit': true,
    'bom:edit': true,
    'costing:view_edit': true,
    'quotation:generate': true,
    'materials:edit': true,
    'settings:manage': true,
    'users:manage': true,
  },
  ESTIMATOR: {
    'dashboard:view': true,
    'enquiry:create_edit': true,
    'bom:edit': true,
    'costing:view_edit': true,
    'quotation:generate': true,
    'materials:edit': true,
    'settings:manage': false,
    'users:manage': false,
  },
  SALES: {
    'dashboard:view': true,
    'enquiry:create_edit': true,
    'bom:edit': false,
    'costing:view_edit': false,
    'quotation:generate': true,
    'materials:edit': false,
    'settings:manage': false,
    'users:manage': false,
  },
  VIEWER: {
    'dashboard:view': true,
    'enquiry:create_edit': false,
    'bom:edit': false,
    'costing:view_edit': false,
    'quotation:generate': false,
    'materials:edit': false,
    'settings:manage': false,
    'users:manage': false,
  },
};

export function roleCan(role: Role | undefined | null, permission: PermissionKey): boolean {
  if (!role) return false;
  return Boolean(ROLE_PERMISSIONS[role]?.[permission]);
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');
}

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  'dashboard:view': 'View Dashboard & Pipeline',
  'enquiry:create_edit': 'Create / Edit Enquiries (Steps 1–4)',
  'bom:edit': 'Edit BOM, Dimensions & AI Extraction (Steps 5–6)',
  'costing:view_edit': 'View & Edit Process Costs, Overheads & Margins (Step 7)',
  'quotation:generate': 'Generate & Export Quotations (Step 8)',
  'materials:edit': 'Edit Materials Master Rates & Scrap %',
  'settings:manage': 'Manage Company Settings, GST & Terms',
  'users:manage': 'Invite / Manage Team Members & Roles',
};
