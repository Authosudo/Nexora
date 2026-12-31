import type {
  AppNotification,
  AuditLogEntry,
  CompanySettings,
  Customer,
  EmailLogEntry,
  Enquiry,
  GmailConnection,
  LocalUserRecord,
  Material,
  NotificationType,
  Role,
  User,
  Workspace,
} from '../types';

const LEGACY_KEYS = [
  'nexora_users_v1',
  'nexora_enquiries_v1',
  'nexora_customers_v1',
  'nexora_materials_v1',
  'nexora_settings_v1',
  'nexora_audit_v1',
  'nexora_auth_session_v1',
  'nexora_users_v2',
  'nexora_enquiries_v2',
  'nexora_customers_v2',
  'nexora_materials_v2',
  'nexora_settings_v2',
  'nexora_audit_v2',
  'nexora_auth_session_v2',
] as const;

const GLOBAL_KEYS = {
  workspaces: 'nexora_workspaces_v3',
  users: 'nexora_users_v3',
  session: 'nexora_auth_session_v3',
} as const;

type Bucket =
  | 'enquiries'
  | 'customers'
  | 'materials'
  | 'settings'
  | 'audit'
  | 'notifications'
  | 'gmail_connections'
  | 'email_logs';

function wsKey(workspaceId: string, bucket: Bucket): string {
  return `nexora_ws_${workspaceId}_${bucket}`;
}

export interface StoredSession {
  token: string;
  user: User;
  workspace: Workspace;
  mode: 'api' | 'local';
}

export function defaultSettingsFor(workspaceName: string, email = ''): CompanySettings {
  return {
    id: `cfg-${Date.now()}`,
    companyName: workspaceName,
    legalName: '',
    gstNumber: '',
    panNumber: '',
    defaultGstPct: 18,
    defaultOverheadPct: 0,
    defaultMarginPct: 0,
    currency: 'INR',
    address: '',
    phone: '',
    email,
    paymentTerms: '',
    quotationTerms: '',
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function clearLegacyData(): void {
  for (const key of LEGACY_KEYS) {
    localStorage.removeItem(key);
  }
}

export function ensureInitialized(): void {
  clearLegacyData();
  if (!localStorage.getItem(GLOBAL_KEYS.workspaces)) writeJson(GLOBAL_KEYS.workspaces, []);
  if (!localStorage.getItem(GLOBAL_KEYS.users)) writeJson(GLOBAL_KEYS.users, []);
}

export function ensureWorkspaceBuckets(workspace: Workspace, adminEmail = ''): void {
  ensureInitialized();
  const list = getLocalWorkspaces();
  if (!list.some((w) => w.id === workspace.id)) {
    writeJson(GLOBAL_KEYS.workspaces, [...list, workspace]);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'enquiries'))) {
    writeJson(wsKey(workspace.id, 'enquiries'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'customers'))) {
    writeJson(wsKey(workspace.id, 'customers'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'materials'))) {
    writeJson(wsKey(workspace.id, 'materials'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'settings'))) {
    writeJson(
      wsKey(workspace.id, 'settings'),
      defaultSettingsFor(workspace.name, adminEmail)
    );
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'audit'))) {
    writeJson(wsKey(workspace.id, 'audit'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'notifications'))) {
    writeJson(wsKey(workspace.id, 'notifications'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'gmail_connections'))) {
    writeJson(wsKey(workspace.id, 'gmail_connections'), []);
  }
  if (!localStorage.getItem(wsKey(workspace.id, 'email_logs'))) {
    writeJson(wsKey(workspace.id, 'email_logs'), []);
  }
}

export function getLocalWorkspaces(): Workspace[] {
  ensureInitialized();
  return readJson<Workspace[]>(GLOBAL_KEYS.workspaces, []);
}

export function saveLocalWorkspace(ws: Workspace): void {
  const list = getLocalWorkspaces();
  const idx = list.findIndex((w) => w.id === ws.id);
  if (idx === -1) writeJson(GLOBAL_KEYS.workspaces, [...list, ws]);
  else {
    list[idx] = ws;
    writeJson(GLOBAL_KEYS.workspaces, list);
  }
}

export function getLocalUsers(): LocalUserRecord[] {
  ensureInitialized();
  return readJson<LocalUserRecord[]>(GLOBAL_KEYS.users, []);
}

export function getLocalWorkspaceUsers(workspaceId: string): LocalUserRecord[] {
  return getLocalUsers().filter((u) => u.workspaceId === workspaceId);
}

export function saveLocalUsers(users: LocalUserRecord[]): void {
  writeJson(GLOBAL_KEYS.users, users);
}

export function stripPassword(u: LocalUserRecord): User {
  const { password: _password, ...safe } = u;
  return safe;
}

export function getLocalCustomers(workspaceId: string): Customer[] {
  ensureInitialized();
  return readJson<Customer[]>(wsKey(workspaceId, 'customers'), []);
}

export function saveLocalCustomers(workspaceId: string, customers: Customer[]): void {
  writeJson(wsKey(workspaceId, 'customers'), customers);
}

export function getLocalEnquiries(workspaceId: string): Enquiry[] {
  ensureInitialized();
  return readJson<Enquiry[]>(wsKey(workspaceId, 'enquiries'), []);
}

export function saveLocalEnquiries(workspaceId: string, enquiries: Enquiry[]): void {
  writeJson(wsKey(workspaceId, 'enquiries'), enquiries);
}

export function getLocalMaterials(workspaceId: string): Material[] {
  ensureInitialized();
  return readJson<Material[]>(wsKey(workspaceId, 'materials'), []);
}

export function saveLocalMaterials(workspaceId: string, materials: Material[]): void {
  writeJson(wsKey(workspaceId, 'materials'), materials);
}

export function getLocalSettings(workspaceId: string, fallbackName = 'NEXORA AI'): CompanySettings {
  ensureInitialized();
  return readJson<CompanySettings>(
    wsKey(workspaceId, 'settings'),
    defaultSettingsFor(fallbackName)
  );
}

export function saveLocalSettings(workspaceId: string, settings: CompanySettings): void {
  writeJson(wsKey(workspaceId, 'settings'), settings);
  const workspaces = getLocalWorkspaces();
  const idx = workspaces.findIndex((w) => w.id === workspaceId);
  if (idx !== -1 && settings.companyName.trim()) {
    workspaces[idx] = { ...workspaces[idx], name: settings.companyName.trim() };
    writeJson(GLOBAL_KEYS.workspaces, workspaces);
  }
}

export function getLocalAuditLogs(workspaceId: string): AuditLogEntry[] {
  ensureInitialized();
  return readJson<AuditLogEntry[]>(wsKey(workspaceId, 'audit'), []);
}

export function appendLocalAuditLog(
  workspaceId: string,
  entry: {
    actorId?: string | null;
    actorEmail: string;
    actorRole: Role;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
  }
): void {
  const current = getLocalAuditLogs(workspaceId);
  const next: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    workspaceId,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  writeJson(wsKey(workspaceId, 'audit'), [next, ...current].slice(0, 200));
}

export function getStoredSession(): StoredSession | null {
  ensureInitialized();
  return readJson<StoredSession | null>(GLOBAL_KEYS.session, null);
}

export function saveStoredSession(session: StoredSession | null): void {
  if (!session) {
    localStorage.removeItem(GLOBAL_KEYS.session);
    return;
  }
  writeJson(GLOBAL_KEYS.session, session);
}

export function getLocalNotifications(workspaceId: string): AppNotification[] {
  ensureInitialized();
  return readJson<AppNotification[]>(wsKey(workspaceId, 'notifications'), []);
}

export function saveLocalNotifications(workspaceId: string, list: AppNotification[]): void {
  writeJson(wsKey(workspaceId, 'notifications'), list);
}

export function appendLocalNotification(
  workspaceId: string,
  entry: {
    recipientId?: string | null;
    recipientRole?: Role | null;
    title: string;
    message: string;
    type?: NotificationType;
    link?: string | null;
  }
): AppNotification {
  const list = getLocalNotifications(workspaceId);
  const created: AppNotification = {
    id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    workspaceId,
    recipientId: entry.recipientId ?? null,
    recipientRole: entry.recipientRole ?? null,
    title: entry.title,
    message: entry.message,
    type: entry.type ?? 'INFO',
    link: entry.link ?? null,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  saveLocalNotifications(workspaceId, [created, ...list].slice(0, 150));
  return created;
}

export function getLocalGmailConnections(workspaceId: string): GmailConnection[] {
  ensureInitialized();
  return readJson<GmailConnection[]>(wsKey(workspaceId, 'gmail_connections'), []);
}

export function saveLocalGmailConnections(workspaceId: string, list: GmailConnection[]): void {
  writeJson(wsKey(workspaceId, 'gmail_connections'), list);
}

export function getLocalEmailLogs(workspaceId: string): EmailLogEntry[] {
  ensureInitialized();
  return readJson<EmailLogEntry[]>(wsKey(workspaceId, 'email_logs'), []);
}

export function saveLocalEmailLogs(workspaceId: string, list: EmailLogEntry[]): void {
  writeJson(wsKey(workspaceId, 'email_logs'), list);
}
