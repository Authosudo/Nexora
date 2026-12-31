import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';
import { recordAuditLog } from '../lib/audit';

const router = Router();
router.use(authenticateToken);

const customerSchema = z.object({
  companyName: z.string().min(2, 'Company name is required.'),
  contactName: z.string().min(2, 'Contact name is required.'),
  email: z.string().email('Valid email is required.'),
  phone: z.string().min(5, 'Phone number is required.'),
  gstNumber: z.string().optional().nullable(),
  city: z.string().min(2, 'City is required.'),
  state: z.string().min(2, 'State is required.'),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const customers = await prisma.customer.findMany({
      where: { workspaceId: req.user!.workspaceId },
      orderBy: { companyName: 'asc' },
      include: {
        _count: { select: { enquiries: true } },
      },
    });
    res.json({
      customers: customers.map(({ _count, ...c }) => ({
        ...c,
        enquiryCount: _count.enquiries,
      })),
    });
  } catch (err) {
    console.error('GET /customers error:', err);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

router.post(
  '/',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const parsed = customerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid customer payload.' });
      return;
    }

    try {
      const customer = await prisma.customer.create({
        data: {
          ...parsed.data,
          workspaceId: req.user!.workspaceId,
          gstNumber: parsed.data.gstNumber || null,
        },
      });
      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'CUSTOMER_CREATED',
        entityType: 'Customer',
        entityId: customer.id,
        summary: `Added customer ${customer.companyName} (${customer.city})`,
      });
      res.status(201).json({ customer: { ...customer, enquiryCount: 0 } });
    } catch (err) {
      console.error('POST /customers error:', err);
      res.status(500).json({ error: 'Failed to create customer.' });
    }
  }
);

router.patch(
  '/:id',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const parsed = customerSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
      return;
    }

    try {
      const existing = await prisma.customer.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      });
      if (!existing) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }

      const customer = await prisma.customer.update({
        where: { id },
        data: parsed.data,
        include: { _count: { select: { enquiries: true } } },
      });
      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'CUSTOMER_UPDATED',
        entityType: 'Customer',
        entityId: customer.id,
        summary: `Updated customer ${customer.companyName}`,
      });
      const { _count, ...safe } = customer;
      res.json({ customer: { ...safe, enquiryCount: _count.enquiries } });
    } catch (err) {
      console.error('PATCH /customers/:id error:', err);
      res.status(500).json({ error: 'Failed to update customer.' });
    }
  }
);

router.delete('/:id', authorizeRoles(Role.ADMIN), async (req: Request, res: Response) => {
  const id = String(req.params.id);
  try {
    const existing = await prisma.customer.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
      include: { _count: { select: { enquiries: true } } },
    });
    if (!existing) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    if (existing._count.enquiries > 0) {
      res.status(400).json({
        error: `Cannot delete ${existing.companyName} while ${existing._count.enquiries} enquiries are linked.`,
      });
      return;
    }
    await prisma.customer.delete({ where: { id } });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_DELETED',
      entityType: 'Customer',
      entityId: id,
      summary: `Deleted customer ${existing.companyName}`,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /customers/:id error:', err);
    res.status(500).json({ error: 'Failed to delete customer.' });
  }
});

export default router;
