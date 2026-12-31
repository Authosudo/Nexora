import { Role } from '@prisma/client';
import { hasPermission } from '../lib/permissions';

export function sanitizeUser<T extends { passwordHash?: string | null }>(
  user: T
): Omit<T, 'passwordHash'> {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

export function sanitizeEnquiryForRole<
  T extends {
    materialCost: number;
    machineCost: number;
    labourCost: number;
    toolingCost: number;
    overheadPct: number;
    profitMarginPct: number;
    finalUnitPrice: number;
    finalTotalPrice: number;
    processCosts?: unknown[];
  },
>(enquiry: T, role: Role) {
  const canViewCosting = hasPermission(role, 'costing:view_edit');
  if (canViewCosting) {
    return {
      ...enquiry,
      costingMasked: false,
    };
  }

  return {
    ...enquiry,
    materialCost: null,
    machineCost: null,
    labourCost: null,
    toolingCost: null,
    overheadPct: null,
    profitMarginPct: null,
    processCosts: [],
    finalUnitPrice: role === Role.SALES ? enquiry.finalUnitPrice : null,
    finalTotalPrice: role === Role.SALES ? enquiry.finalTotalPrice : null,
    costingMasked: true,
  };
}
