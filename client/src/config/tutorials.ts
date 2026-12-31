import type { Role } from '../types';

export interface TutorialStep {
  id: string;
  title: string;
  route: string;
  targetTourId: string;
  summary: string;
  actionChecklist: string[];
  tip: string;
}

export const ROLE_TUTORIALS: Record<Role, TutorialStep[]> = {
  ADMIN: [
    {
      id: 'admin-dashboard',
      title: 'Executive Pipeline Dashboard',
      route: '/',
      targetTourId: 'nav-dashboard',
      summary:
        'Start here for a live overview of your isolated workspace — active enquiries, total quoted value, average profit margin %, materials count, and your full permission matrix.',
      actionChecklist: [
        'Track quoted value and average profit margin KPIs in real time.',
        'Monitor which team roles are allowed to view sensitive costing data.',
      ],
      tip: 'Every Admin who signs up with a Business Email or Google/SSO ID gets their own completely isolated workspace.',
    },
    {
      id: 'admin-customers',
      title: 'Customers CRM Directory',
      route: '/customers',
      targetTourId: 'nav-customers',
      summary:
        'Maintain your buyer accounts, contact emails, cities, and GST numbers. Linking enquiries to existing customers keeps RFQ counts clean and prevents duplicate records.',
      actionChecklist: [
        'Click "Add Customer" to create your first manufacturing client.',
        'Store accurate buyer emails so Step 8 quotations can be sent via Gmail in 1 click.',
      ],
      tip: 'Only Admins can delete customers — and only when no enquiries are linked to them.',
    },
    {
      id: 'admin-enquiries',
      title: '8-Step Enquiries & Costing Workflow',
      route: '/enquiries',
      targetTourId: 'nav-enquiries',
      summary:
        'Manage every RFQ from lead intake through BOM, AI CAD extraction, confidential Step 7 costing, and branded Step 8 quotations.',
      actionChecklist: [
        'Click "New Enquiry (Steps 1–4)" to register a component RFQ.',
        'Open any enquiry to run AI CAD extraction, edit process rates, and export PDF/CSV quotes.',
      ],
      tip: 'Use the status filter pills to jump between Draft, Costed, Quoted, and Won deals.',
    },
    {
      id: 'admin-materials',
      title: 'Materials Master Rates & Scrap %',
      route: '/materials',
      targetTourId: 'nav-materials',
      summary:
        'Centralize raw material grades (SS 304, MS Plate, AL6061, Brass, etc.), densities, ₹/kg pricing, and default scrap percentages.',
      actionChecklist: [
        'Add your supplier pricing and scrap allowances once.',
        'Estimators can also update rates when metal prices fluctuate.',
      ],
      tip: 'Each workspace maintains its own private material codes and rates.',
    },
    {
      id: 'admin-team',
      title: 'Invite Employees (Option 1 Logins)',
      route: '/team',
      targetTourId: 'nav-team',
      summary:
        'Create Option 1 login accounts for your Estimators, Sales Reps, and Shopfloor Viewers. Everyone you invite joins only your private workspace.',
      actionChecklist: [
        'Click "+ Add Team Member" and choose their role & temporary password.',
        'Share those credentials so employees can sign in via Option 1 ("Admin-Issued Login").',
        'Change roles inline or suspend accounts anytime — the last active Admin is protected.',
      ],
      tip: 'Sales & Viewer accounts automatically have Step 7 margins and machine rates masked (••••).',
    },
    {
      id: 'admin-settings',
      title: 'Company Settings, GST & Terms',
      route: '/settings',
      targetTourId: 'nav-settings',
      summary:
        'Set your legal company name, GSTIN, PAN, factory address, default GST %, payment terms, and quotation footer conditions.',
      actionChecklist: [
        'Fill in your company identity so PDF quotation previews look client-ready.',
        'Updating your Company Name updates the workspace badge in the sidebar automatically.',
      ],
      tip: 'Default overhead % and profit margin % stay hidden from Sales and Viewer roles.',
    },
    {
      id: 'admin-audit',
      title: 'Security & ERP Audit Trail',
      route: '/audit',
      targetTourId: 'nav-audit',
      summary:
        'Every login, workspace creation, role change, costing edit, quotation issue, and Gmail dispatch is logged for full accountability.',
      actionChecklist: [
        'Filter events by action type (LOGIN, COSTING_UPDATED, QUOTATION_GENERATED, etc.).',
        'Audit who changed margins or suspended team seats at a glance.',
      ],
      tip: 'Only Admins can inspect the Audit Log.',
    },
    {
      id: 'admin-notifications',
      title: 'Gmail & Notifications Center',
      route: '/notifications',
      targetTourId: 'nav-notifications',
      summary:
        'Connect your Gmail address to receive alerts for enquiries, completed costing, issued quotes, and team invites — and compose emails straight from NEXORA AI.',
      actionChecklist: [
        'Link your Gmail address under the "Gmail Integration" tab.',
        'Use the top-right notification bell anytime to jump straight to new updates.',
      ],
      tip: 'Every role in your workspace has their own personal Gmail & notification preferences.',
    },
  ],
  ESTIMATOR: [
    {
      id: 'est-dashboard',
      title: 'Costing Engineer Dashboard',
      route: '/',
      targetTourId: 'nav-dashboard',
      summary:
        'Track active enquiries waiting for BOM review, AI CAD extraction, or Step 7 process costing along with average margin visibility.',
      actionChecklist: [
        'Check active RFQs and pipeline quotation totals.',
        'Review your access matrix confirming full costing & material edit rights.',
      ],
      tip: 'You cannot access Company Settings or Team Management — those are Admin-only.',
    },
    {
      id: 'est-enquiries',
      title: 'BOM, AI Extraction & Step 7 Costing',
      route: '/enquiries',
      targetTourId: 'nav-enquiries',
      summary:
        'Your core workspace! Open any RFQ to attach CAD/PDF drawings, trigger AI extraction, configure machining operations, and lock in overheads and profit margins.',
      actionChecklist: [
        'Open an enquiry and attach a drawing under Steps 5–6.',
        'Click "Run AI CAD Extraction" to auto-generate BOM lines and tolerances.',
        'Add CNC/Laser/Bending rows in Step 7 and click "Auto-Sum Rates".',
      ],
      tip: 'Saving Step 7 automatically notifies the Sales team that the customer price is ready.',
    },
    {
      id: 'est-materials',
      title: 'Materials Master Rates & Scrap %',
      route: '/materials',
      targetTourId: 'nav-materials',
      summary:
        'Keep raw material rates per kg, densities, and scrap % current so every quotation reflects real market pricing.',
      actionChecklist: [
        'Search by grade code, category, or supplier.',
        'Click "Edit" to update ₹/kg rates or add a new alloy grade.',
      ],
      tip: 'Accurate scrap % prevents margin erosion on laser-cut and CNC machined parts.',
    },
    {
      id: 'est-customers',
      title: 'Customer Specifications Reference',
      route: '/customers',
      targetTourId: 'nav-customers',
      summary:
        'View or update buyer technical contacts, cities, and GST details linked to your RFQs.',
      actionChecklist: ['Verify contact details before preparing revised quotation versions.'],
      tip: 'Use the RFQ counter badge to prioritize repeat high-volume accounts.',
    },
    {
      id: 'est-notifications',
      title: 'Gmail & Instant RFQ Alerts',
      route: '/notifications',
      targetTourId: 'nav-notifications',
      summary:
        'Connect your Gmail address so you never miss new RFQs created by Sales, and send technical clarification emails directly from the app.',
      actionChecklist: [
        'Open the Gmail Integration tab and save your Gmail address.',
        'Use the top-bar bell icon to jump directly to newly assigned enquiries.',
      ],
      tip: 'You can send clarification emails without leaving NEXORA AI.',
    },
    {
      id: 'est-account',
      title: 'Update Your Temporary Password',
      route: '/account',
      targetTourId: 'nav-account',
      summary:
        'Since your account was created by an Admin with a temporary password, update it here to secure your login.',
      actionChecklist: ['Enter your Admin-issued password and set a new private password.'],
      tip: 'You can replay this tutorial anytime using the Help (?) button in the top header.',
    },
  ],
  SALES: [
    {
      id: 'sales-dashboard',
      title: 'Sales & Pipeline Overview',
      route: '/',
      targetTourId: 'nav-dashboard',
      summary:
        'Track active enquiries, issued quotations, and customer-facing quote totals. Note that internal profit margins are automatically masked (••••) for confidentiality.',
      actionChecklist: [
        'Monitor total customer-facing pipeline value.',
        'Check your role access matrix on the right panel.',
      ],
      tip: 'Internal machine rates, overheads, and margins stay strictly protected.',
    },
    {
      id: 'sales-customers',
      title: 'Manage Buyers in Customers CRM',
      route: '/customers',
      targetTourId: 'nav-customers',
      summary:
        'Add new manufacturing prospects, maintain contact emails, and keep shipping locations and GSTINs accurate.',
      actionChecklist: [
        'Click "Add Customer" to build your buyer directory.',
        'Keep buyer email addresses current for 1-click Gmail quotation dispatch.',
      ],
      tip: 'Existing customers can be selected right inside the New Enquiry modal.',
    },
    {
      id: 'sales-enquiries',
      title: 'Create Enquiries & Issue Final Quotes',
      route: '/enquiries',
      targetTourId: 'nav-enquiries',
      summary:
        'Capture customer RFQs (Steps 1–4) and move deals from Draft to Won/Lost. Once Costing finishes Step 7, generate and export customer quotations in Step 8 (Final Price Only).',
      actionChecklist: [
        'Click "New Enquiry (Steps 1–4)" to log a customer RFQ.',
        'Once costed, open Step 8 to generate the quotation and click "Send via Gmail".',
      ],
      tip: 'Step 7 displays a clean restricted banner so only customer-facing prices are shared.',
    },
    {
      id: 'sales-materials',
      title: 'Materials Reference (Read-Only)',
      route: '/materials',
      targetTourId: 'nav-materials',
      summary:
        'Check which raw material grades your factory supports when answering customer inquiries.',
      actionChecklist: ['Use search to confirm available steel, aluminium, or brass grades.'],
      tip: 'Rate and scrap % changes are handled by Estimators or Admins.',
    },
    {
      id: 'sales-notifications',
      title: 'Gmail Quotation Dispatch & Alerts',
      route: '/notifications',
      targetTourId: 'nav-notifications',
      summary:
        'Connect your Gmail address to receive alerts when Estimators finish Step 7 costing and send professional follow-ups or quotations straight to buyers.',
      actionChecklist: [
        'Connect your Gmail under the "Gmail Integration" tab.',
        'Check the bell icon for "Costing Complete" alerts so you quote fast.',
      ],
      tip: 'Quotation emails automatically exclude internal cost and margin breakdowns.',
    },
    {
      id: 'sales-account',
      title: 'Secure Your Assigned Account',
      route: '/account',
      targetTourId: 'nav-account',
      summary:
        'Replace your Admin-issued temporary password with a private one right after your first sign-in.',
      actionChecklist: ['Update your password and verify your workspace badge.'],
      tip: 'Need to review this guide later? Click the Help (?) button in the top bar.',
    },
  ],
  VIEWER: [
    {
      id: 'viewer-dashboard',
      title: 'Shopfloor Read-Only Dashboard',
      route: '/',
      targetTourId: 'nav-dashboard',
      summary:
        'View active enquiry counts and production status at a glance. All commercial pricing and margin figures are masked (••••) for confidentiality.',
      actionChecklist: ['Check active job counts and material catalog totals.'],
      tip: 'This role is designed for production supervisors and shopfloor visibility.',
    },
    {
      id: 'viewer-enquiries',
      title: 'Check Job Specs & Delivery Dates',
      route: '/enquiries',
      targetTourId: 'nav-enquiries',
      summary:
        'Open any enquiry to review part numbers, quantities, target delivery dates, engineering notes, and BOM dimensions.',
      actionChecklist: [
        'Filter enquiries by status (In Progress, Costed, Quoted, Won).',
        'Inspect part specifications & BOM line items without editing risk.',
      ],
      tip: 'Commercial totals and quotation generation are locked for read-only safety.',
    },
    {
      id: 'viewer-materials',
      title: 'Raw Materials Catalog',
      route: '/materials',
      targetTourId: 'nav-materials',
      summary:
        'Look up material grades, densities, and suppliers to prepare raw stock on the shopfloor.',
      actionChecklist: ['Search by material code or grade name.'],
      tip: 'Contact your Estimator or Admin if a material grade is missing.',
    },
    {
      id: 'viewer-notifications',
      title: 'Job Alerts, Gmail & Account',
      route: '/notifications',
      targetTourId: 'nav-notifications',
      summary:
        'Stay notified when new work orders are created or quoted, connect your Gmail for updates, and change your temporary password inside My Account.',
      actionChecklist: [
        'Connect Gmail in Notifications if you want email job alerts.',
        'Visit My Account to replace your temporary Admin-issued password.',
      ],
      tip: 'Click the Help (?) icon in the header anytime to replay this tour.',
    },
  ],
};
