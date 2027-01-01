import { roleCan } from '../config/permissions';
import {
  extractSpecsFromText,
  validateQuotationData,
  type CadGeometryHint,
  type ExtractedSpecResult,
} from '../lib/specExtractor';
import type {
  AppNotification,
  AuditLogEntry,
  AuthMode,
  AuthProviderType,
  BomItem,
  CompanySettings,
  Customer,
  DashboardSummary,
  EmailLogEntry,
  Enquiry,
  EnquiryStatus,
  GmailConnection,
  Material,
  NotificationType,
  ProcessCost,
  Quotation,
  Role,
  User,
  Workspace,
} from '../types';
import {
  appendLocalAuditLog,
  appendLocalNotification,
  ensureWorkspaceBuckets,
  getLocalAuditLogs,
  getLocalCustomers,
  getLocalEmailLogs,
  getLocalEnquiries,
  getLocalGmailConnections,
  getLocalMaterials,
  getLocalNotifications,
  getLocalSettings,
  getLocalUsers,
  getLocalWorkspaces,
  getLocalWorkspaceUsers,
  saveLocalCustomers,
  saveLocalEmailLogs,
  saveLocalEnquiries,
  saveLocalGmailConnections,
  saveLocalMaterials,
  saveLocalNotifications,
  saveLocalSettings,
  saveLocalUsers,
  stripPassword,
} from './storage';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/$/, '') || '/api';

async function apiRequest<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error ?? `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  if (!isJson || data === null) {
    throw new Error('API endpoint did not return JSON.');
  }

  return data as T;
}

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return `${base || 'workspace'}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function makeLocalToken(user: { id: string; email: string; role: Role; workspaceId: string }): string {
  const bytes = new TextEncoder().encode(JSON.stringify(user));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `local.${btoa(binary)}.session`;
}

function notifyBellRefresh(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nexora:notifications-updated'));
  }
}

export function maskEnquiryForRole(enquiry: Enquiry, role: Role): Enquiry {
  if (roleCan(role, 'costing:view_edit')) {
    return { ...enquiry, costingMasked: false };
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
    finalUnitPrice: role === 'SALES' ? enquiry.finalUnitPrice : null,
    finalTotalPrice: role === 'SALES' ? enquiry.finalTotalPrice : null,
    costingMasked: true,
  };
}

export function buildLocalDashboardSummary(workspaceId: string, role: Role): DashboardSummary {
  const enquiries = getLocalEnquiries(workspaceId);
  const materials = getLocalMaterials(workspaceId);
  const users = getLocalWorkspaceUsers(workspaceId);
  const canSeeMargins = roleCan(role, 'costing:view_edit');
  const canSeeValue = role !== 'VIEWER';

  return {
    totalEnquiries: enquiries.length,
    quotedCount: enquiries.reduce((sum, e) => sum + e.quotations.length, 0),
    materialCount: materials.length,
    activeUsers: users.filter((u) => u.isActive).length,
    pipelineValue: canSeeValue ? enquiries.reduce((sum, e) => sum + (e.finalTotalPrice ?? 0), 0) : null,
    avgMarginPct:
      canSeeMargins && enquiries.length > 0
        ? Math.round(
            (enquiries.reduce((sum, e) => sum + (e.profitMarginPct ?? 0), 0) / enquiries.length) * 10
          ) / 10
        : null,
    statusBreakdown: {
      DRAFT: enquiries.filter((e) => e.status === 'DRAFT').length,
      IN_PROGRESS: enquiries.filter((e) => e.status === 'IN_PROGRESS').length,
      COSTED: enquiries.filter((e) => e.status === 'COSTED').length,
      QUOTED: enquiries.filter((e) => e.status === 'QUOTED').length,
      WON: enquiries.filter((e) => e.status === 'WON').length,
      LOST: enquiries.filter((e) => e.status === 'LOST').length,
    },
  };
}

// ---------- AUTH FLOWS (OPTIONS 1, 2, 3) ----------

// Option 1: Login with credentials given by Admin (or Business Email Admin login)
export async function loginRequest(
  email: string,
  password: string
): Promise<{ token: string; user: User; workspace: Workspace; mode: AuthMode }> {
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const data = await apiRequest<{ token: string; user: User; workspace: Workspace }>(
      '/auth/login',
      null,
      {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail, password }),
      }
    );
    return { ...data, mode: 'api' };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 401 || status === 403) {
      throw err;
    }
  }

  const users = getLocalUsers();
  const idx = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
  if (idx === -1) throw new Error('Invalid email or password.');
  const found = users[idx];
  if (!found.isActive) throw new Error('Your account has been suspended. Contact your Administrator.');
  if (!found.password) {
    throw new Error(`This account uses ${found.authProvider} sign-in. Please use Option 3.`);
  }
  if (found.password !== password) throw new Error('Invalid email or password.');

  const updated = { ...found, lastLoginAt: new Date().toISOString() };
  users[idx] = updated;
  saveLocalUsers(users);

  const workspaces = getLocalWorkspaces();
  const workspace =
    workspaces.find((w) => w.id === updated.workspaceId) ?? {
      id: updated.workspaceId,
      name: 'Workspace',
      slug: updated.workspaceId,
      createdAt: updated.createdAt,
    };
  ensureWorkspaceBuckets(workspace, updated.email);

  appendLocalAuditLog(workspace.id, {
    actorId: updated.id,
    actorEmail: updated.email,
    actorRole: updated.role,
    action: 'LOGIN',
    entityType: 'User',
    entityId: updated.id,
    summary: `${updated.name} signed in via credentials`,
  });

  return {
    token: makeLocalToken({
      id: updated.id,
      email: updated.email,
      role: updated.role,
      workspaceId: updated.workspaceId,
    }),
    user: stripPassword(updated),
    workspace,
    mode: 'local',
  };
}

// Option 2: Admin Business Email sign-up -> Brand-new isolated Workspace
export async function registerBusinessRequest(payload: {
  name: string;
  companyName: string;
  department: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: User; workspace: Workspace; mode: AuthMode }> {
  const normalizedEmail = payload.email.trim().toLowerCase();

  try {
    const data = await apiRequest<{ token: string; user: User; workspace: Workspace }>(
      '/auth/register-business',
      null,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, email: normalizedEmail }),
      }
    );
    return { ...data, mode: 'api' };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 409) {
      throw err;
    }
  }

  const users = getLocalUsers();
  if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const now = new Date().toISOString();
  const workspace: Workspace = {
    id: `ws-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    name: payload.companyName.trim(),
    slug: buildSlug(payload.companyName.trim()),
    createdAt: now,
  };
  ensureWorkspaceBuckets(workspace, normalizedEmail);

  const admin = {
    id: `usr-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    workspaceId: workspace.id,
    name: payload.name.trim(),
    email: normalizedEmail,
    department: payload.department.trim() || 'Executive Management',
    authProvider: 'BUSINESS_EMAIL' as AuthProviderType,
    role: 'ADMIN' as Role,
    password: payload.password,
    isActive: true,
    lastLoginAt: now,
    createdAt: now,
  };
  saveLocalUsers([...users, admin]);

  appendLocalAuditLog(workspace.id, {
    actorId: admin.id,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'WORKSPACE_CREATED',
    entityType: 'Workspace',
    entityId: workspace.id,
    summary: `Created isolated workspace "${workspace.name}" via Business Email`,
  });

  return {
    token: makeLocalToken({
      id: admin.id,
      email: admin.email,
      role: admin.role,
      workspaceId: workspace.id,
    }),
    user: stripPassword(admin),
    workspace,
    mode: 'local',
  };
}

// Option 3: Admin Google / Microsoft / Apple SSO -> Existing or brand-new isolated Workspace
export async function oauthLoginRequest(payload: {
  provider: 'GOOGLE' | 'MICROSOFT' | 'APPLE';
  email: string;
  name: string;
  companyName?: string;
}): Promise<{ token: string; user: User; workspace: Workspace; mode: AuthMode }> {
  const normalizedEmail = payload.email.trim().toLowerCase();

  try {
    const data = await apiRequest<{ token: string; user: User; workspace: Workspace }>(
      '/auth/oauth',
      null,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, email: normalizedEmail }),
      }
    );
    return { ...data, mode: 'api' };
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 400 || status === 403 || status === 409) {
      throw err;
    }
  }

  const users = getLocalUsers();
  const idx = users.findIndex((u) => u.email.toLowerCase() === normalizedEmail);
  const now = new Date().toISOString();

  if (idx !== -1) {
    const existing = users[idx];
    if (existing.authProvider === 'CREDENTIALS' || existing.authProvider === 'BUSINESS_EMAIL') {
      throw new Error('This email is already registered with password login. Use Option 1 or Option 2.');
    }
    if (!existing.isActive) {
      throw new Error('Your account has been suspended.');
    }
    const updated = { ...existing, lastLoginAt: now };
    users[idx] = updated;
    saveLocalUsers(users);

    const workspace = getLocalWorkspaces().find((w) => w.id === updated.workspaceId) ?? {
      id: updated.workspaceId,
      name: `${updated.name}'s Workspace`,
      slug: updated.workspaceId,
      createdAt: updated.createdAt,
    };
    ensureWorkspaceBuckets(workspace, updated.email);

    appendLocalAuditLog(workspace.id, {
      actorId: updated.id,
      actorEmail: updated.email,
      actorRole: updated.role,
      action: 'LOGIN',
      entityType: 'User',
      entityId: updated.id,
      summary: `${updated.name} signed in via ${payload.provider}`,
    });

    return {
      token: makeLocalToken({
        id: updated.id,
        email: updated.email,
        role: updated.role,
        workspaceId: workspace.id,
      }),
      user: stripPassword(updated),
      workspace,
      mode: 'local',
    };
  }

  const workspaceName = payload.companyName?.trim() || `${payload.name.trim()}'s Workspace`;
  const workspace: Workspace = {
    id: `ws-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    name: workspaceName,
    slug: buildSlug(workspaceName),
    createdAt: now,
  };
  ensureWorkspaceBuckets(workspace, normalizedEmail);

  const admin = {
    id: `usr-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    workspaceId: workspace.id,
    name: payload.name.trim(),
    email: normalizedEmail,
    department: 'Executive Management',
    authProvider: payload.provider as AuthProviderType,
    role: 'ADMIN' as Role,
    password: null,
    isActive: true,
    lastLoginAt: now,
    createdAt: now,
  };
  saveLocalUsers([...users, admin]);

  appendLocalAuditLog(workspace.id, {
    actorId: admin.id,
    actorEmail: admin.email,
    actorRole: admin.role,
    action: 'WORKSPACE_CREATED',
    entityType: 'Workspace',
    entityId: workspace.id,
    summary: `Created isolated workspace "${workspace.name}" via ${payload.provider}`,
  });

  return {
    token: makeLocalToken({
      id: admin.id,
      email: admin.email,
      role: admin.role,
      workspaceId: workspace.id,
    }),
    user: stripPassword(admin),
    workspace,
    mode: 'local',
  };
}

export async function changePasswordRequest(
  currentPassword: string,
  newPassword: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  if (mode === 'api' && token) {
    await apiRequest('/auth/change-password', token, {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return;
  }
  const users = getLocalUsers();
  const idx = users.findIndex((u) => u.id === user.id);
  if (idx === -1) throw new Error('User not found.');
  if (!users[idx].password) {
    throw new Error(`Password change is not applicable for ${user.authProvider} accounts.`);
  }
  if (users[idx].password !== currentPassword) throw new Error('Current password is incorrect.');
  users[idx] = { ...users[idx], password: newPassword };
  saveLocalUsers(users);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user.id,
    summary: `${user.name} updated their account password`,
  });
}

export async function fetchDashboard(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<DashboardSummary> {
  if (mode === 'api' && token) {
    return apiRequest<DashboardSummary>('/dashboard/summary', token);
  }
  return buildLocalDashboardSummary(user.workspaceId, user.role);
}

// ---------- CUSTOMERS ----------
export async function fetchCustomers(
  mode: AuthMode,
  token: string | null,
  workspaceId: string
): Promise<Customer[]> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ customers: Customer[] }>('/customers', token);
    return data.customers;
  }
  const customers = getLocalCustomers(workspaceId);
  const enquiries = getLocalEnquiries(workspaceId);
  return customers.map((c) => ({
    ...c,
    enquiryCount: enquiries.filter((e) => e.customer.id === c.id).length,
  }));
}

export async function saveCustomer(
  customer: Omit<Customer, 'id' | 'enquiryCount'> & { id?: string },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Customer> {
  if (!roleCan(user.role, 'enquiry:create_edit')) {
    throw new Error('Forbidden: Sales, Estimator, or Admin access required.');
  }
  if (mode === 'api' && token) {
    if (customer.id) {
      const data = await apiRequest<{ customer: Customer }>(`/customers/${customer.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(customer),
      });
      return data.customer;
    }
    const data = await apiRequest<{ customer: Customer }>('/customers', token, {
      method: 'POST',
      body: JSON.stringify(customer),
    });
    return data.customer;
  }
  const list = getLocalCustomers(user.workspaceId);
  if (customer.id) {
    const idx = list.findIndex((c) => c.id === customer.id);
    if (idx === -1) throw new Error('Customer not found.');
    const updated: Customer = { ...list[idx], ...customer, workspaceId: user.workspaceId };
    list[idx] = updated;
    saveLocalCustomers(user.workspaceId, list);
    const enquiries = getLocalEnquiries(user.workspaceId).map((e) =>
      e.customer.id === updated.id ? { ...e, customer: { ...e.customer, ...updated } } : e
    );
    saveLocalEnquiries(user.workspaceId, enquiries);
    appendLocalAuditLog(user.workspaceId, {
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      summary: `Updated customer ${updated.companyName}`,
    });
    return updated;
  }
  const created: Customer = { ...customer, id: `cust-${Date.now()}`, workspaceId: user.workspaceId };
  saveLocalCustomers(user.workspaceId, [...list, created]);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'CUSTOMER_CREATED',
    entityType: 'Customer',
    entityId: created.id,
    summary: `Added customer ${created.companyName} (${created.city})`,
  });
  return { ...created, enquiryCount: 0 };
}

export async function deleteCustomer(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (!roleCan(user.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    await apiRequest(`/customers/${id}`, token, { method: 'DELETE' });
    return;
  }
  const enquiries = getLocalEnquiries(user.workspaceId);
  const linked = enquiries.filter((e) => e.customer.id === id).length;
  if (linked > 0) {
    throw new Error(`Cannot delete customer while ${linked} enquiries are linked.`);
  }
  const list = getLocalCustomers(user.workspaceId);
  const target = list.find((c) => c.id === id);
  saveLocalCustomers(
    user.workspaceId,
    list.filter((c) => c.id !== id)
  );
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'CUSTOMER_DELETED',
    entityType: 'Customer',
    entityId: id,
    summary: `Deleted customer ${target?.companyName ?? id}`,
  });
}

// ---------- ENQUIRIES ----------
export async function fetchEnquiries(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry[]> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiries: Enquiry[] }>('/enquiries', token);
    return data.enquiries;
  }
  return getLocalEnquiries(user.workspaceId).map((e) => maskEnquiryForRole(e, user.role));
}

export async function fetchEnquiryById(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry | null> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>(`/enquiries/${id}`, token);
    return data.enquiry;
  }
  const found = getLocalEnquiries(user.workspaceId).find((e) => e.id === id);
  return found ? maskEnquiryForRole(found, user.role) : null;
}

export interface CreateEnquiryInput {
  title: string;
  partNumber: string;
  quantity: number;
  targetDate?: string;
  notes?: string;
  customerId?: string;
  customer?: {
    companyName: string;
    contactName: string;
    email: string;
    phone: string;
    gstNumber?: string;
    city: string;
    state: string;
  };
}

export async function createEnquiry(
  input: CreateEnquiryInput,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry> {
  if (!roleCan(user.role, 'enquiry:create_edit')) {
    throw new Error('Forbidden: Sales, Estimator, or Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>('/enquiries', token, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.enquiry;
  }
  const customers = getLocalCustomers(user.workspaceId);
  let customerObj: Customer | undefined;
  if (input.customerId) {
    customerObj = customers.find((c) => c.id === input.customerId);
  }
  if (!customerObj && input.customer) {
    customerObj = { id: `cust-${Date.now()}`, workspaceId: user.workspaceId, ...input.customer };
    saveLocalCustomers(user.workspaceId, [...customers, customerObj]);
  }
  if (!customerObj) throw new Error('Customer information is required.');

  const list = getLocalEnquiries(user.workspaceId);
  const materialsMaster = getLocalMaterials(user.workspaceId);
  const autoSpec = extractSpecsFromText({
    title: input.title,
    description: input.notes ?? null,
    enquiryQuantity: input.quantity,
    materialsMaster,
  });
  const hasAutoBom = autoSpec.bomItems.length > 0;
  const now = new Date().toISOString();
  const newEnq: Enquiry = {
    id: `enq-${Date.now()}`,
    workspaceId: user.workspaceId,
    enquiryNo: `ENQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    title: input.title,
    partNumber: input.partNumber,
    quantity: input.quantity,
    targetDate: input.targetDate || null,
    status: hasAutoBom ? 'IN_PROGRESS' : 'DRAFT',
    currentStep: hasAutoBom ? 6 : 4,
    notes: input.notes || '',
    drawingNotes: hasAutoBom ? autoSpec.summary : undefined,
    aiExtracted: hasAutoBom ? autoSpec.confidence !== 'NEEDS_REVIEW' : false,
    dimensionsJson: hasAutoBom ? JSON.stringify(autoSpec.dimensions) : undefined,
    materialCost:
      hasAutoBom && autoSpec.estimatedMaterialCostPerUnit !== null
        ? autoSpec.estimatedMaterialCostPerUnit
        : 0,
    machineCost: 0,
    labourCost: 0,
    toolingCost: 0,
    overheadPct: 15,
    profitMarginPct: 20,
    finalUnitPrice: 0,
    finalTotalPrice: 0,
    customer: customerObj,
    bomItems: hasAutoBom ? autoSpec.bomItems : [],
    processCosts: [],
    quotations: [],
    createdById: user.id,
    createdBy: { id: user.id, name: user.name, email: user.email, role: user.role },
    createdAt: now,
    updatedAt: now,
  };
  saveLocalEnquiries(user.workspaceId, [newEnq, ...list]);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'ENQUIRY_CREATED',
    entityType: 'Enquiry',
    entityId: newEnq.id,
    summary: `Created ${newEnq.enquiryNo}: ${newEnq.title} (Qty ${newEnq.quantity})`,
  });
  appendLocalNotification(user.workspaceId, {
    title: `New Enquiry: ${newEnq.enquiryNo}`,
    message: `${newEnq.title} (Qty ${newEnq.quantity}) is ready for BOM & costing.`,
    type: 'ENQUIRY',
    link: `/enquiries/${newEnq.id}`,
  });
  notifyBellRefresh();
  return maskEnquiryForRole(newEnq, user.role);
}

export async function updateEnquiryDetails(
  id: string,
  payload: {
    title?: string;
    partNumber?: string;
    quantity?: number;
    targetDate?: string | null;
    notes?: string | null;
    status?: EnquiryStatus;
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry> {
  if (!roleCan(user.role, 'enquiry:create_edit')) {
    throw new Error('Forbidden: Sales, Estimator, or Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>(`/enquiries/${id}`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data.enquiry;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Enquiry not found.');
  const existing = list[idx];
  const nextQty = payload.quantity ?? existing.quantity;
  if (!Number.isFinite(nextQty) || nextQty <= 0) {
    throw new Error('Order quantity must be a positive whole number.');
  }
  const updated: Enquiry = {
    ...existing,
    ...payload,
    quantity: Math.floor(nextQty),
    finalTotalPrice:
      existing.finalUnitPrice !== null
        ? existing.finalUnitPrice * Math.floor(nextQty)
        : existing.finalTotalPrice,
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'ENQUIRY_UPDATED',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Updated ${updated.enquiryNo} specifications`,
  });
  return maskEnquiryForRole(updated, user.role);
}

export async function updateEnquiryStatus(
  id: string,
  status: EnquiryStatus,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry> {
  if (!roleCan(user.role, 'enquiry:create_edit')) {
    throw new Error('Forbidden: Sales, Estimator, or Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>(`/enquiries/${id}/status`, token, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return data.enquiry;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Enquiry not found.');
  list[idx] = { ...list[idx], status, updatedAt: new Date().toISOString() };
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'ENQUIRY_STATUS_CHANGED',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Moved ${list[idx].enquiryNo} to status ${status}`,
  });
  return maskEnquiryForRole(list[idx], user.role);
}

export async function deleteEnquiry(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (!roleCan(user.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    await apiRequest(`/enquiries/${id}`, token, { method: 'DELETE' });
    return;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const target = list.find((e) => e.id === id);
  saveLocalEnquiries(
    user.workspaceId,
    list.filter((e) => e.id !== id)
  );
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'ENQUIRY_DELETED',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Deleted enquiry ${target?.enquiryNo ?? id}`,
  });
}

export async function runAiExtraction(
  id: string,
  payload: {
    drawingName: string;
    drawingText?: string;
    imageBase64?: string | null;
    imageMimeType?: string | null;
    cadGeometry?: CadGeometryHint | null;
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<{ enquiry: Enquiry; extraction: ExtractedSpecResult }> {
  if (!roleCan(user.role, 'bom:edit')) {
    throw new Error('Forbidden: Estimator or Admin access required.');
  }
  if (mode === 'api' && token) {
    return apiRequest<{ enquiry: Enquiry; extraction: ExtractedSpecResult }>(
      `/enquiries/${id}/ai-extract`,
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Enquiry not found.');
  const existing = list[idx];
  const materialsMaster = getLocalMaterials(user.workspaceId);

  const extraction = extractSpecsFromText({
    title: existing.title,
    drawingName: payload.drawingName,
    description: existing.notes,
    drawingText: payload.drawingText,
    enquiryQuantity: existing.quantity,
    materialsMaster,
    hasUnparsedImage: Boolean(payload.imageBase64 && payload.imageMimeType),
    cadGeometry: payload.cadGeometry ?? null,
  });

  const updated: Enquiry = {
    ...existing,
    drawingName: payload.drawingName || existing.drawingName || 'drawing_description',
    drawingNotes: extraction.summary,
    aiExtracted: extraction.confidence !== 'NEEDS_REVIEW',
    dimensionsJson: JSON.stringify(extraction.dimensions),
    bomItems: extraction.bomItems,
    ...(extraction.estimatedMaterialCostPerUnit !== null
      ? { materialCost: extraction.estimatedMaterialCostPerUnit }
      : {}),
    currentStep: Math.max(existing.currentStep, 6),
    status: existing.status === 'DRAFT' ? 'IN_PROGRESS' : existing.status,
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'AI_EXTRACTION_RUN',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Extracted specs (${extraction.source}, ${extraction.confidence}) for ${updated.enquiryNo}`,
  });
  return { enquiry: maskEnquiryForRole(updated, user.role), extraction };
}

export async function updateEnquiryBom(
  id: string,
  payload: {
    drawingName?: string;
    drawingNotes?: string;
    aiExtracted: boolean;
    dimensionsJson?: string;
    bomItems: BomItem[];
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry> {
  if (!roleCan(user.role, 'bom:edit')) {
    throw new Error('Forbidden: Estimator or Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>(`/enquiries/${id}/bom`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data.enquiry;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Enquiry not found.');
  const updated: Enquiry = {
    ...list[idx],
    ...payload,
    currentStep: Math.max(list[idx].currentStep, 6),
    status: list[idx].status === 'DRAFT' ? 'IN_PROGRESS' : list[idx].status,
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'BOM_UPDATED',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Updated BOM (${payload.bomItems.length} items) on ${updated.enquiryNo}`,
  });
  return maskEnquiryForRole(updated, user.role);
}

export async function updateEnquiryCosting(
  id: string,
  payload: {
    materialCost: number;
    machineCost: number;
    labourCost: number;
    toolingCost: number;
    overheadPct: number;
    profitMarginPct: number;
    processCosts?: ProcessCost[];
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Enquiry> {
  if (!roleCan(user.role, 'costing:view_edit')) {
    throw new Error('Forbidden: Estimator or Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ enquiry: Enquiry }>(`/enquiries/${id}/costing`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data.enquiry;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Enquiry not found.');
  const base = payload.materialCost + payload.machineCost + payload.labourCost + payload.toolingCost;
  const withOverhead = base * (1 + payload.overheadPct / 100);
  const finalUnitPrice = Math.round(withOverhead * (1 + payload.profitMarginPct / 100));
  const finalTotalPrice = finalUnitPrice * list[idx].quantity;
  const updated: Enquiry = {
    ...list[idx],
    ...payload,
    processCosts: payload.processCosts ?? list[idx].processCosts,
    finalUnitPrice,
    finalTotalPrice,
    currentStep: Math.max(list[idx].currentStep, 7),
    status: list[idx].status === 'QUOTED' || list[idx].status === 'WON' ? list[idx].status : 'COSTED',
    updatedAt: new Date().toISOString(),
  };
  list[idx] = updated;
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'COSTING_UPDATED',
    entityType: 'Enquiry',
    entityId: id,
    summary: `Updated Step 7 costing on ${updated.enquiryNo} (Margin ${payload.profitMarginPct}%, Unit ₹${finalUnitPrice})`,
  });
  appendLocalNotification(user.workspaceId, {
    title: `Costing Complete: ${updated.enquiryNo}`,
    message: `Step 7 pricing is finalized for ${updated.title}. Ready for Step 8 quotation.`,
    type: 'SUCCESS',
    link: `/enquiries/${updated.id}`,
  });
  notifyBellRefresh();
  return maskEnquiryForRole(updated, user.role);
}

export async function generateQuotation(
  enquiryId: string,
  options: { validityDays?: number; deliveryWeeks?: number },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Quotation> {
  if (!roleCan(user.role, 'quotation:generate')) {
    throw new Error('Forbidden: Viewer accounts cannot generate quotations.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ quotation: Quotation }>(`/enquiries/${enquiryId}/quotations`, token, {
      method: 'POST',
      body: JSON.stringify(options),
    });
    return data.quotation;
  }
  const list = getLocalEnquiries(user.workspaceId);
  const idx = list.findIndex((e) => e.id === enquiryId);
  if (idx === -1) throw new Error('Enquiry not found.');
  const settings = getLocalSettings(user.workspaceId);
  const enq = list[idx];
  const gstPct = settings.defaultGstPct;

  const validation = validateQuotationData({
    partNumber: enq.partNumber,
    quantity: enq.quantity,
    finalUnitPrice: enq.finalUnitPrice,
    finalTotalPrice: enq.finalTotalPrice,
    gstPct,
    customerEmail: enq.customer.email,
    bomCount: enq.bomItems.length,
    aiExtracted: enq.aiExtracted,
    notesAndDrawingText: `${enq.notes ?? ''} ${enq.drawingNotes ?? ''}`,
  });
  if (!validation.isValid) {
    throw new Error(validation.errors[0]);
  }

  const subtotal = (enq.finalUnitPrice ?? 0) * enq.quantity;
  const gstAmount = Math.round((subtotal * gstPct) / 100);
  const grandTotal = subtotal + gstAmount;
  const quotation: Quotation = {
    id: `qtn-${Date.now()}`,
    quoteNo: `QTN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    enquiryId,
    version: list[idx].quotations.length + 1,
    subtotal,
    gstPct,
    gstAmount,
    grandTotal,
    validityDays: options.validityDays ?? 30,
    paymentTerms: settings.paymentTerms,
    deliveryWeeks: options.deliveryWeeks ?? 4,
    status: 'ISSUED',
    createdById: user.id,
    createdAt: new Date().toISOString(),
  };
  list[idx] = {
    ...list[idx],
    status: 'QUOTED',
    currentStep: 8,
    quotations: [quotation, ...list[idx].quotations],
    updatedAt: new Date().toISOString(),
  };
  saveLocalEnquiries(user.workspaceId, list);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'QUOTATION_GENERATED',
    entityType: 'Quotation',
    entityId: quotation.id,
    summary: `Issued ${quotation.quoteNo} (v${quotation.version}) for ${list[idx].enquiryNo} — ₹${grandTotal}`,
  });
  appendLocalNotification(user.workspaceId, {
    title: `Quotation Issued: ${quotation.quoteNo}`,
    message: `Generated for ${list[idx].enquiryNo} (${list[idx].title}).`,
    type: 'QUOTATION',
    link: `/enquiries/${enquiryId}`,
  });
  notifyBellRefresh();
  return quotation;
}

// ---------- MATERIALS ----------
export async function fetchMaterials(
  mode: AuthMode,
  token: string | null,
  workspaceId: string
): Promise<Material[]> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ materials: Material[] }>('/materials', token);
    return data.materials;
  }
  return getLocalMaterials(workspaceId);
}

export async function saveMaterial(
  material: Omit<Material, 'id' | 'updatedAt'> & { id?: string },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<Material> {
  if (!roleCan(user.role, 'materials:edit')) {
    throw new Error('Forbidden: Estimator or Admin access required.');
  }
  if (mode === 'api' && token) {
    if (material.id) {
      const data = await apiRequest<{ material: Material }>(`/materials/${material.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify(material),
      });
      return data.material;
    }
    const data = await apiRequest<{ material: Material }>('/materials', token, {
      method: 'POST',
      body: JSON.stringify(material),
    });
    return data.material;
  }
  const list = getLocalMaterials(user.workspaceId);
  const now = new Date().toISOString();
  if (material.id) {
    const idx = list.findIndex((m) => m.id === material.id);
    if (idx === -1) throw new Error('Material not found.');
    const updated: Material = { ...list[idx], ...material, workspaceId: user.workspaceId, updatedAt: now };
    list[idx] = updated;
    saveLocalMaterials(user.workspaceId, list);
    appendLocalAuditLog(user.workspaceId, {
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'MATERIAL_UPDATED',
      entityType: 'Material',
      entityId: updated.id,
      summary: `Updated ${updated.code}: ₹${updated.ratePerKg}/kg, scrap ${updated.scrapPct}%`,
    });
    return updated;
  }
  const codeNorm = material.code.trim().toLowerCase();
  if (list.some((m) => m.code.trim().toLowerCase() === codeNorm)) {
    throw new Error(`Material code "${material.code}" already exists in your workspace.`);
  }
  const created: Material = {
    ...material,
    id: `mat-${Date.now()}`,
    workspaceId: user.workspaceId,
    updatedAt: now,
  };
  saveLocalMaterials(user.workspaceId, [...list, created]);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'MATERIAL_CREATED',
    entityType: 'Material',
    entityId: created.id,
    summary: `Created material ${created.code} (${created.name}) at ₹${created.ratePerKg}/kg`,
  });
  return created;
}

export async function deleteMaterial(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (!roleCan(user.role, 'materials:edit')) {
    throw new Error('Forbidden: Estimator or Admin access required.');
  }
  if (mode === 'api' && token) {
    await apiRequest(`/materials/${id}`, token, { method: 'DELETE' });
    return;
  }
  const list = getLocalMaterials(user.workspaceId);
  const target = list.find((m) => m.id === id);
  saveLocalMaterials(
    user.workspaceId,
    list.filter((m) => m.id !== id)
  );
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'MATERIAL_DELETED',
    entityType: 'Material',
    entityId: id,
    summary: `Deleted material ${target?.code ?? id}`,
  });
}

// ---------- SETTINGS ----------
export async function fetchSettings(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<CompanySettings> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ settings: CompanySettings }>('/settings', token);
    return data.settings;
  }
  const settings = getLocalSettings(user.workspaceId);
  if (!roleCan(user.role, 'costing:view_edit')) {
    return { ...settings, defaultOverheadPct: null, defaultMarginPct: null };
  }
  return settings;
}

export async function updateSettings(
  settings: CompanySettings,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<CompanySettings> {
  if (!roleCan(user.role, 'settings:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ settings: CompanySettings }>('/settings', token, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    return data.settings;
  }
  const saved = { ...settings, workspaceId: user.workspaceId, updatedAt: new Date().toISOString() };
  saveLocalSettings(user.workspaceId, saved);
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'SETTINGS_UPDATED',
    entityType: 'CompanySetting',
    entityId: saved.id,
    summary: `Updated company settings (GST ${saved.defaultGstPct}%, Overhead ${saved.defaultOverheadPct}%, Margin ${saved.defaultMarginPct}%)`,
  });
  return saved;
}

// ---------- TEAM & AUDIT (WORKSPACE-SCOPED) ----------
export async function fetchUsers(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<User[]> {
  if (!roleCan(user.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ users: User[] }>('/users', token);
    return data.users;
  }
  return getLocalWorkspaceUsers(user.workspaceId).map(stripPassword);
}

export async function createTeamMember(
  payload: {
    name: string;
    email: string;
    department: string;
    role: Role;
    temporaryPassword: string;
  },
  mode: AuthMode,
  token: string | null,
  actor: User
): Promise<User> {
  if (!roleCan(actor.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ user: User }>('/users', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.user;
  }
  const allUsers = getLocalUsers();
  const email = payload.email.trim().toLowerCase();
  if (allUsers.some((u) => u.email.toLowerCase() === email)) {
    throw new Error('An account with this email already exists.');
  }
  const newUser = {
    id: `usr-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    workspaceId: actor.workspaceId,
    name: payload.name.trim(),
    email,
    department: payload.department.trim(),
    role: payload.role,
    authProvider: 'CREDENTIALS' as AuthProviderType,
    password: payload.temporaryPassword,
    isActive: true,
    lastLoginAt: null,
    createdAt: new Date().toISOString(),
  };
  saveLocalUsers([...allUsers, newUser]);
  appendLocalAuditLog(actor.workspaceId, {
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'USER_INVITED',
    entityType: 'User',
    entityId: newUser.id,
    summary: `Created employee login for ${newUser.name} (${newUser.email}) with role ${newUser.role}`,
  });
  return stripPassword(newUser);
}

export async function updateTeamMemberRole(
  id: string,
  patch: { role?: Role; isActive?: boolean },
  mode: AuthMode,
  token: string | null,
  actor: User
): Promise<User> {
  if (!roleCan(actor.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ user: User }>(`/users/${id}/role`, token, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.user;
  }
  const allUsers = getLocalUsers();
  const idx = allUsers.findIndex((u) => u.id === id && u.workspaceId === actor.workspaceId);
  if (idx === -1) throw new Error('Team member not found in your workspace.');
  const target = allUsers[idx];
  const wouldLoseAdmin =
    target.role === 'ADMIN' &&
    target.isActive &&
    (patch.isActive === false || (patch.role !== undefined && patch.role !== 'ADMIN'));
  if (wouldLoseAdmin) {
    const activeAdmins = allUsers.filter(
      (u) => u.workspaceId === actor.workspaceId && u.role === 'ADMIN' && u.isActive
    ).length;
    if (activeAdmins <= 1) {
      throw new Error('Cannot deactivate or demote the last active ADMIN account in this workspace.');
    }
  }
  const updated = {
    ...target,
    ...(patch.role !== undefined ? { role: patch.role } : {}),
    ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
  };
  allUsers[idx] = updated;
  saveLocalUsers(allUsers);
  appendLocalAuditLog(actor.workspaceId, {
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: patch.isActive === false ? 'USER_SUSPENDED' : 'USER_UPDATED',
    entityType: 'User',
    entityId: id,
    summary: `Updated ${updated.name} (${updated.role}, ${updated.isActive ? 'Active' : 'Suspended'})`,
  });
  return stripPassword(updated);
}

export async function deleteTeamMember(
  id: string,
  mode: AuthMode,
  token: string | null,
  actor: User
): Promise<void> {
  if (!roleCan(actor.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (id === actor.id) {
    throw new Error('You cannot delete your own active account.');
  }
  if (mode === 'api' && token) {
    await apiRequest(`/users/${id}`, token, { method: 'DELETE' });
    return;
  }
  const allUsers = getLocalUsers();
  const target = allUsers.find((u) => u.id === id && u.workspaceId === actor.workspaceId);
  if (!target) throw new Error('Team member not found in your workspace.');
  if (target.role === 'ADMIN' && target.isActive) {
    const activeAdmins = allUsers.filter(
      (u) => u.workspaceId === actor.workspaceId && u.role === 'ADMIN' && u.isActive
    ).length;
    if (activeAdmins <= 1) {
      throw new Error('Cannot delete the last active ADMIN account.');
    }
  }
  saveLocalUsers(allUsers.filter((u) => u.id !== id));
  appendLocalAuditLog(actor.workspaceId, {
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'USER_DELETED',
    entityType: 'User',
    entityId: id,
    summary: `Removed team member ${target.name} (${target.email})`,
  });
}

export async function fetchAuditLogs(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<AuditLogEntry[]> {
  if (!roleCan(user.role, 'users:manage')) {
    throw new Error('Forbidden: Admin access required.');
  }
  if (mode === 'api' && token) {
    const data = await apiRequest<{ logs: AuditLogEntry[] }>('/audit', token);
    return data.logs;
  }
  return getLocalAuditLogs(user.workspaceId);
}

// ---------- NOTIFICATIONS & GMAIL INTEGRATION (ALL ROLES) ----------
export function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to,
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export async function fetchNotifications(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
  if (mode === 'api' && token) {
    return apiRequest<{ notifications: AppNotification[]; unreadCount: number }>(
      '/notifications',
      token
    );
  }
  const all = getLocalNotifications(user.workspaceId).filter(
    (n) =>
      n.recipientId === user.id ||
      (!n.recipientId && n.recipientRole === user.role) ||
      (!n.recipientId && !n.recipientRole)
  );
  return {
    notifications: all,
    unreadCount: all.filter((n) => !n.isRead).length,
  };
}

export async function createNotification(
  payload: {
    title: string;
    message: string;
    type?: NotificationType;
    link?: string | null;
    recipientRole?: Role | null;
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<AppNotification> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ notification: AppNotification }>('/notifications', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.notification;
  }
  return appendLocalNotification(user.workspaceId, payload);
}

export async function markNotificationRead(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (mode === 'api' && token) {
    await apiRequest(`/notifications/${id}/read`, token, { method: 'PATCH' });
    return;
  }
  const list = getLocalNotifications(user.workspaceId).map((n) =>
    n.id === id ? { ...n, isRead: true } : n
  );
  saveLocalNotifications(user.workspaceId, list);
}

export async function markAllNotificationsRead(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (mode === 'api' && token) {
    await apiRequest('/notifications/read-all', token, { method: 'POST' });
    return;
  }
  const list = getLocalNotifications(user.workspaceId).map((n) =>
    n.recipientId === user.id ||
    (!n.recipientId && n.recipientRole === user.role) ||
    (!n.recipientId && !n.recipientRole)
      ? { ...n, isRead: true }
      : n
  );
  saveLocalNotifications(user.workspaceId, list);
}

export async function deleteNotification(
  id: string,
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (mode === 'api' && token) {
    await apiRequest(`/notifications/${id}`, token, { method: 'DELETE' });
    return;
  }
  saveLocalNotifications(
    user.workspaceId,
    getLocalNotifications(user.workspaceId).filter((n) => n.id !== id)
  );
}

export async function fetchGmailStatus(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<{ connection: GmailConnection | null; smtpConfigured: boolean; logs: EmailLogEntry[] }> {
  if (mode === 'api' && token) {
    return apiRequest<{
      connection: GmailConnection | null;
      smtpConfigured: boolean;
      logs: EmailLogEntry[];
    }>('/gmail/status', token);
  }
  const connection =
    getLocalGmailConnections(user.workspaceId).find((c) => c.userId === user.id) ?? null;
  const allLogs = getLocalEmailLogs(user.workspaceId);
  const logs =
    user.role === 'ADMIN' ? allLogs : allLogs.filter((l) => l.senderId === user.id);
  return { connection, smtpConfigured: false, logs };
}

export async function saveGmailSettings(
  payload: {
    gmailAddress: string;
    notifyOnEnquiry: boolean;
    notifyOnCosted: boolean;
    notifyOnQuote: boolean;
    notifyOnTeam: boolean;
  },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<GmailConnection> {
  if (mode === 'api' && token) {
    const data = await apiRequest<{ connection: GmailConnection }>('/gmail/settings', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data.connection;
  }
  const list = getLocalGmailConnections(user.workspaceId);
  const idx = list.findIndex((c) => c.userId === user.id);
  const connection: GmailConnection = {
    id: idx !== -1 ? list[idx].id : `gm-${Date.now()}`,
    workspaceId: user.workspaceId,
    userId: user.id,
    ...payload,
    isConnected: true,
    updatedAt: new Date().toISOString(),
  };
  if (idx !== -1) list[idx] = connection;
  else list.push(connection);
  saveLocalGmailConnections(user.workspaceId, list);
  appendLocalNotification(user.workspaceId, {
    recipientId: user.id,
    title: 'Gmail Connected',
    message: `Email notifications linked to ${connection.gmailAddress}.`,
    type: 'EMAIL',
    link: '/notifications',
  });
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'GMAIL_CONNECTED',
    entityType: 'GmailConnection',
    entityId: connection.id,
    summary: `Connected Gmail notifications (${connection.gmailAddress})`,
  });
  return connection;
}

export async function disconnectGmail(
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<void> {
  if (mode === 'api' && token) {
    await apiRequest('/gmail/disconnect', token, { method: 'POST' });
    return;
  }
  saveLocalGmailConnections(
    user.workspaceId,
    getLocalGmailConnections(user.workspaceId).filter((c) => c.userId !== user.id)
  );
}

export async function sendGmailEmail(
  payload: { toEmail: string; subject: string; body: string },
  mode: AuthMode,
  token: string | null,
  user: User
): Promise<{
  log: EmailLogEntry;
  status: 'SENT' | 'QUEUED' | 'FAILED';
  provider: 'GMAIL_SMTP' | 'GMAIL_COMPOSE';
  composeUrl: string;
  error?: string;
}> {
  if (mode === 'api' && token) {
    return apiRequest('/gmail/send', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  const connection = getLocalGmailConnections(user.workspaceId).find((c) => c.userId === user.id);
  const composeUrl = buildGmailComposeUrl(payload.toEmail, payload.subject, payload.body);
  const log: EmailLogEntry = {
    id: `eml-${Date.now()}`,
    workspaceId: user.workspaceId,
    senderId: user.id,
    senderEmail: connection?.gmailAddress ?? user.email,
    toEmail: payload.toEmail,
    subject: payload.subject,
    bodyPreview: payload.body.slice(0, 180),
    status: 'QUEUED',
    provider: 'GMAIL_COMPOSE',
    createdAt: new Date().toISOString(),
  };
  saveLocalEmailLogs(user.workspaceId, [log, ...getLocalEmailLogs(user.workspaceId)].slice(0, 100));
  appendLocalNotification(user.workspaceId, {
    recipientId: user.id,
    title: 'Gmail Draft Ready',
    message: `To ${payload.toEmail}: ${payload.subject}`,
    type: 'EMAIL',
    link: '/notifications',
  });
  notifyBellRefresh();
  appendLocalAuditLog(user.workspaceId, {
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'EMAIL_DISPATCHED',
    entityType: 'EmailLog',
    entityId: log.id,
    summary: `GMAIL_COMPOSE (QUEUED) → ${payload.toEmail}: ${payload.subject}`,
  });
  return { log, status: 'QUEUED', provider: 'GMAIL_COMPOSE', composeUrl };
}
