export type Role = 'ADMIN' | 'ESTIMATOR' | 'SALES' | 'VIEWER';

export type AuthProviderType = 'CREDENTIALS' | 'BUSINESS_EMAIL' | 'GOOGLE' | 'MICROSOFT' | 'APPLE';

export type PermissionKey =
  | 'dashboard:view'
  | 'enquiry:create_edit'
  | 'bom:edit'
  | 'costing:view_edit'
  | 'quotation:generate'
  | 'materials:edit'
  | 'settings:manage'
  | 'users:manage';

export type EnquiryStatus = 'DRAFT' | 'IN_PROGRESS' | 'COSTED' | 'QUOTED' | 'WON' | 'LOST';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface User {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  authProvider: AuthProviderType;
  role: Role;
  department: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface LocalUserRecord extends User {
  password: string | null;
}

export interface Customer {
  id: string;
  workspaceId?: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  gstNumber?: string | null;
  city: string;
  state: string;
  enquiryCount?: number;
}

export interface BomItem {
  id: string;
  itemCode: string;
  description: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  qtyPerUnit: number;
  unitWeightKg: number;
  scrapPct: number;
}

export interface ProcessCost {
  id: string;
  processName: string;
  machineName: string;
  cycleMin: number;
  machineRate: number;
  labourRate: number;
  setupCost: number;
}

export interface Quotation {
  id: string;
  quoteNo: string;
  enquiryId: string;
  version: number;
  subtotal: number;
  gstPct: number;
  gstAmount: number;
  grandTotal: number;
  validityDays: number;
  paymentTerms: string;
  deliveryWeeks: number;
  status: string;
  createdById?: string | null;
  createdAt: string;
}

export interface Enquiry {
  id: string;
  workspaceId?: string;
  enquiryNo: string;
  title: string;
  partNumber: string;
  quantity: number;
  targetDate?: string | null;
  status: EnquiryStatus;
  currentStep: number;
  notes?: string | null;
  drawingName?: string | null;
  drawingNotes?: string | null;
  aiExtracted: boolean;
  dimensionsJson?: string | null;
  materialCost: number | null;
  machineCost: number | null;
  labourCost: number | null;
  toolingCost: number | null;
  overheadPct: number | null;
  profitMarginPct: number | null;
  finalUnitPrice: number | null;
  finalTotalPrice: number | null;
  costingMasked?: boolean;
  customer: Customer;
  bomItems: BomItem[];
  processCosts: ProcessCost[];
  quotations: Quotation[];
  createdById?: string | null;
  createdBy?: Pick<User, 'id' | 'name' | 'email' | 'role'> | null;
  createdAt: string;
  updatedAt: string;
}

export interface Material {
  id: string;
  workspaceId?: string;
  code: string;
  name: string;
  category: string;
  density: number;
  ratePerKg: number;
  scrapPct: number;
  unit: string;
  supplier?: string | null;
  updatedAt: string;
}

export interface CompanySettings {
  id: string;
  workspaceId?: string;
  companyName: string;
  legalName: string;
  gstNumber: string;
  panNumber: string;
  defaultGstPct: number;
  defaultOverheadPct: number | null;
  defaultMarginPct: number | null;
  currency: string;
  address: string;
  phone: string;
  email: string;
  paymentTerms: string;
  quotationTerms: string;
  updatedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  workspaceId?: string;
  actorId?: string | null;
  actorEmail: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  createdAt: string;
}

export interface DashboardSummary {
  totalEnquiries: number;
  quotedCount: number;
  materialCount: number;
  activeUsers: number;
  pipelineValue: number | null;
  avgMarginPct: number | null;
  statusBreakdown: Record<EnquiryStatus, number>;
}

export type AuthMode = 'api' | 'local';

export type NotificationType = 'INFO' | 'SUCCESS' | 'WARNING' | 'EMAIL' | 'ENQUIRY' | 'QUOTATION';

export interface AppNotification {
  id: string;
  workspaceId?: string;
  recipientId?: string | null;
  recipientRole?: Role | null;
  title: string;
  message: string;
  type: NotificationType;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface GmailConnection {
  id: string;
  workspaceId?: string;
  userId: string;
  gmailAddress: string;
  isConnected: boolean;
  notifyOnEnquiry: boolean;
  notifyOnCosted: boolean;
  notifyOnQuote: boolean;
  notifyOnTeam: boolean;
  updatedAt: string;
}

export interface EmailLogEntry {
  id: string;
  workspaceId?: string;
  senderId?: string | null;
  senderEmail: string;
  toEmail: string;
  subject: string;
  bodyPreview: string;
  status: 'SENT' | 'QUEUED' | 'FAILED';
  provider: 'GMAIL_SMTP' | 'GMAIL_COMPOSE';
  createdAt: string;
}
