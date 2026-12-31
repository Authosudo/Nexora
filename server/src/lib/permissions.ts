import { Role } from '@prisma/client';

export type PermissionKey =
  | 'dashboard:view'
  | 'enquiry:create_edit'
  | 'bom:edit'
  | 'costing:view_edit'
  | 'quotation:generate'
  | 'materials:edit'
  | 'settings:manage'
  | 'users:manage';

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

export function hasPermission(role: Role, permission: PermissionKey): boolean {
  return Boolean(ROLE_PERMISSIONS[role]?.[permission]);
}
