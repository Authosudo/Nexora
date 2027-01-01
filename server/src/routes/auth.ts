import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AuthProvider, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { authenticateToken } from '../middleware/auth';
import { sanitizeUser } from '../utils/sanitize';
import { recordAuditLog } from '../lib/audit';

const router = Router();

const loginSchema = z.object({
  email: z.string().email('Please enter a valid work email.'),
  password: z.string().min(1, 'Password is required.'),
});

const registerBusinessSchema = z.object({
  name: z.string().min(2, 'Full name is required.'),
  companyName: z.string().min(2, 'Company / Workspace name is required.'),
  department: z.string().min(2).default('Executive Management'),
  email: z.string().email('Please enter a valid business email.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

const oauthSchema = z.object({
  provider: z.enum(['GOOGLE', 'MICROSOFT', 'APPLE']),
  email: z.string().email('Valid email address is required.'),
  name: z.string().min(2, 'Full name is required.'),
  companyName: z.string().optional(),
  providerSubject: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.'),
});

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${base || 'workspace'}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function signUserToken(user: { id: string; email: string; role: Role; workspaceId: string }) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, workspaceId: user.workspaceId },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

// Option 1: Login with credentials given by Admin (or Business Email Admin login)
router.post('/login', async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login request.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const { password } = parsed.data;

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { workspace: true },
    });
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ error: 'Your account has been suspended. Contact your Administrator.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        error: `This account uses ${user.authProvider} sign-in. Please continue with Option 3.`,
      });
      return;
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: { workspace: true },
    });

    await recordAuditLog({
      workspaceId: updatedUser.workspaceId,
      actorId: updatedUser.id,
      actorEmail: updatedUser.email,
      actorRole: updatedUser.role,
      action: 'LOGIN',
      entityType: 'User',
      entityId: updatedUser.id,
      summary: `${updatedUser.name} signed in via credentials`,
    });

    const token = signUserToken(updatedUser);
    res.json({
      token,
      user: sanitizeUser(updatedUser),
      workspace: updatedUser.workspace,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(503).json({
      error: 'Database unavailable. Start PostgreSQL to use Live API storage.',
    });
  }
});

// Option 2: Admin Business Email Registration -> Creates a new isolated Workspace
router.post('/register-business', async (req: Request, res: Response) => {
  const parsed = registerBusinessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();

  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const workspaceName = parsed.data.companyName.trim();

    const workspace = await prisma.workspace.create({
      data: {
        name: workspaceName,
        slug: buildSlug(workspaceName),
        settings: {
          create: {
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
          },
        },
        users: {
          create: {
            name: parsed.data.name.trim(),
            email,
            passwordHash,
            authProvider: AuthProvider.BUSINESS_EMAIL,
            role: Role.ADMIN,
            department: parsed.data.department.trim(),
            isActive: true,
            lastLoginAt: new Date(),
          },
        },
      },
      include: { users: true },
    });

    const admin = workspace.users[0];
    await recordAuditLog({
      workspaceId: workspace.id,
      actorId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'WORKSPACE_CREATED',
      entityType: 'Workspace',
      entityId: workspace.id,
      summary: `Created isolated workspace "${workspace.name}" via Business Email`,
    });

    const token = signUserToken(admin);
    const { users: _users, ...safeWorkspace } = workspace;
    res.status(201).json({
      token,
      user: sanitizeUser(admin),
      workspace: safeWorkspace,
    });
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }
    console.error('Business registration error:', err);
    res.status(503).json({ error: 'Database unavailable.' });
  }
});

// Option 3: Admin Google / Microsoft / Apple sign-in -> Existing or brand-new isolated Workspace
router.post('/oauth', async (req: Request, res: Response) => {
  const parsed = oauthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid SSO request.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const provider = parsed.data.provider as AuthProvider;

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      include: { workspace: true },
    });

    if (existing) {
      // Prevent SSO takeover of an employee or business-email password account
      if (existing.authProvider === AuthProvider.CREDENTIALS || existing.authProvider === AuthProvider.BUSINESS_EMAIL) {
        res.status(409).json({
          error: 'This email is already registered with password login. Use Option 1 or Option 2.',
        });
        return;
      }
      if (!existing.isActive) {
        res.status(403).json({ error: 'Your account has been suspended.' });
        return;
      }

      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: { lastLoginAt: new Date() },
        include: { workspace: true },
      });

      await recordAuditLog({
        workspaceId: updated.workspaceId,
        actorId: updated.id,
        actorEmail: updated.email,
        actorRole: updated.role,
        action: 'LOGIN',
        entityType: 'User',
        entityId: updated.id,
        summary: `${updated.name} signed in via ${provider}`,
      });

      const token = signUserToken(updated);
      res.json({ token, user: sanitizeUser(updated), workspace: updated.workspace });
      return;
    }

    // New Admin account via Google / Microsoft / Apple gets their own isolated Workspace
    const workspaceName =
      parsed.data.companyName?.trim() || `${parsed.data.name.trim()}'s Workspace`;

    const workspace = await prisma.workspace.create({
      data: {
        name: workspaceName,
        slug: buildSlug(workspaceName),
        settings: {
          create: {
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
          },
        },
        users: {
          create: {
            name: parsed.data.name.trim(),
            email,
            passwordHash: null,
            authProvider: provider,
            providerSubject: parsed.data.providerSubject ?? `${provider.toLowerCase()}:${email}`,
            role: Role.ADMIN,
            department: 'Executive Management',
            isActive: true,
            lastLoginAt: new Date(),
          },
        },
      },
      include: { users: true },
    });

    const admin = workspace.users[0];
    await recordAuditLog({
      workspaceId: workspace.id,
      actorId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'WORKSPACE_CREATED',
      entityType: 'Workspace',
      entityId: workspace.id,
      summary: `Created isolated workspace "${workspace.name}" via ${provider}`,
    });

    const token = signUserToken(admin);
    const { users: _users, ...safeWorkspace } = workspace;
    res.status(201).json({
      token,
      user: sanitizeUser(admin),
      workspace: safeWorkspace,
    });
  } catch (err) {
    console.error('OAuth login error:', err);
    res.status(503).json({ error: 'Database unavailable.' });
  }
});

router.get('/me', authenticateToken, async (req: Request, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        workspaceId: true,
        name: true,
        email: true,
        authProvider: true,
        role: true,
        department: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        workspace: true,
      },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { workspace, ...safeUser } = user;
    res.json({ user: safeUser, workspace });
  } catch (err) {
    console.error('GET /me error:', err);
    res.status(503).json({ error: 'Database unavailable.' });
  }
});

router.post('/change-password', authenticateToken, async (req: Request, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password payload.' });
    return;
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(400).json({ error: `Password change is not applicable for ${user.authProvider} accounts.` });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

    await recordAuditLog({
      workspaceId: user.workspaceId,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      summary: `${user.name} updated their account password`,
    });

    res.json({ success: true });
  } catch (err) {
    console.error('POST /change-password error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

export default router;
