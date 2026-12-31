# NEXORA AI — Multi-Tenant Industrial Manufacturing ERP

Full-stack **multi-tenant** Industrial Manufacturing ERP with **3 Login Options**, **Workspace Isolation**, and **4-Role RBAC** across React/TypeScript (`/client`) and Node.js + Express + Prisma (`/server`), with seamless workspace-isolated browser `localStorage` fallback when PostgreSQL is offline.

## Quick Start

```powershell
npm run dev
```
- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:4000` (health: `http://localhost:4000/api/health`)

## 3 Login Options & Multi-Tenant Isolation

1. **Admin-Issued Login (Employees)** — Sign in with email & temporary password created by your company's Admin inside **Team & Roles**. You only see your own company's workspace data according to your role (`ESTIMATOR`, `SALES`, `VIEWER`, or `ADMIN`).
2. **Business Email (Admin)** — Creates a **new isolated Workspace** owned by you (`ADMIN`), or signs back into your existing Admin workspace.
3. **Google, Microsoft & Apple (Admin)** — Each distinct SSO email ID gets its own completely separate private workspace (`workspaceId`) for enquiries, customers, materials, settings, team members, and audit logs.

## Connect PostgreSQL (Optional Live API Mode)
Configure `server/.env` with your PostgreSQL `DATABASE_URL` and a strong `JWT_SECRET`, then:
```powershell
npm --prefix server run prisma:generate
npm --prefix server run prisma:push
npm --prefix server run prisma:seed
```

## Verification
```powershell
npm run build
npm run test:rbac
```
