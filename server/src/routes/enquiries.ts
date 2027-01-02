import { Router, Request, Response } from 'express';
import { EnquiryStatus, Role } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticateToken, authorizeRoles } from '../middleware/auth';
import { sanitizeEnquiryForRole } from '../utils/sanitize';
import { recordAuditLog } from '../lib/audit';
import { createNotificationSafe } from '../lib/notify';
import { extractSpecsFromDrawingWithVision } from '../lib/visionExtractor';
import { extractSpecsFromText, validateQuotationData, type CadGeometryHint } from '../lib/specExtractor';

const cadGeometrySchema = z
  .object({
    source: z.enum([
      'GEMINI_VISION',
      'LOCAL_OCR',
      'PDF_PARSER',
      'TEXT_PARSER',
      'DWG_PARSER',
      'DXF_PARSER',
      'STEP_PARSER',
      'IGES_PARSER',
      'STL_PARSER',
      'OBJ_PARSER',
      'SVG_PARSER',
      'THREE_MF_PARSER',
      'GLTF_PARSER',
      'PLY_PARSER',
      'SAT_PARSER',
      'EXCEL_PARSER',
      'DOCX_PARSER',
      'ZIP_ARCHIVE',
      'CAD_BINARY',
    ]),
    fileName: z.string().min(1).max(260),
    family: z.string().min(1).max(120),
    lengthMm: z.number().positive().finite().nullable(),
    widthMm: z.number().positive().finite().nullable(),
    thicknessMm: z.number().positive().finite().nullable(),
    unitLabel: z.string().max(60).nullable().optional(),
    partNames: z.array(z.string().max(120)).max(30).optional(),
    detailNote: z.string().max(600).nullable().optional(),
    fileSizeBytes: z.number().nonnegative().finite().nullable().optional(),
  })
  .optional()
  .nullable();

const router = Router();
router.use(authenticateToken);

const customerInputSchema = z.object({
  companyName: z.string().min(2),
  contactName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(5),
  gstNumber: z.string().optional().nullable(),
  city: z.string().min(2),
  state: z.string().min(2),
});

const createEnquirySchema = z.object({
  title: z.string().min(3),
  partNumber: z.string().min(2),
  quantity: z.number().int().positive(),
  targetDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  customerId: z.string().optional(),
  customer: customerInputSchema.optional(),
});

const updateEnquirySchema = z.object({
  title: z.string().min(3).optional(),
  partNumber: z.string().min(2).optional(),
  quantity: z.number().int().positive().optional(),
  targetDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  status: z.nativeEnum(EnquiryStatus).optional(),
  customer: customerInputSchema.partial().optional(),
});

const bomItemSchema = z.object({
  itemCode: z.string().min(1),
  description: z.string().min(2),
  material: z.string().min(1),
  lengthMm: z.number().nonnegative(),
  widthMm: z.number().nonnegative(),
  thicknessMm: z.number().nonnegative(),
  qtyPerUnit: z.number().int().positive(),
  unitWeightKg: z.number().nonnegative(),
  scrapPct: z.number().min(0).max(95),
});

const processCostSchema = z.object({
  processName: z.string().min(2),
  machineName: z.string().min(2),
  cycleMin: z.number().nonnegative(),
  machineRate: z.number().nonnegative(),
  labourRate: z.number().nonnegative(),
  setupCost: z.number().nonnegative().default(0),
});

const costingSchema = z.object({
  materialCost: z.number().nonnegative(),
  machineCost: z.number().nonnegative(),
  labourCost: z.number().nonnegative(),
  toolingCost: z.number().nonnegative(),
  overheadPct: z.number().min(0).max(200),
  profitMarginPct: z.number().min(0).max(200),
  processCosts: z.array(processCostSchema).optional(),
});

const INCLUDE_FULL = {
  customer: true,
  bomItems: { orderBy: { itemCode: 'asc' as const } },
  processCosts: { orderBy: { createdAt: 'asc' as const } },
  quotations: { orderBy: { version: 'desc' as const } },
  createdBy: { select: { id: true, name: true, email: true, role: true } },
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const enquiries = await prisma.enquiry.findMany({
      where: { workspaceId: req.user!.workspaceId },
      orderBy: { createdAt: 'desc' },
      include: INCLUDE_FULL,
    });
    res.json({
      enquiries: enquiries.map((e) => sanitizeEnquiryForRole(e, req.user!.role)),
    });
  } catch (err) {
    console.error('GET /enquiries error:', err);
    res.status(500).json({ error: 'Failed to load enquiries.' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  try {
    const enquiry = await prisma.enquiry.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
      include: INCLUDE_FULL,
    });
    if (!enquiry) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }
    res.json({ enquiry: sanitizeEnquiryForRole(enquiry, req.user!.role) });
  } catch (err) {
    console.error('GET /enquiries/:id error:', err);
    res.status(500).json({ error: 'Failed to load enquiry.' });
  }
});

router.post(
  '/',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const parsed = createEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid enquiry payload.' });
      return;
    }

    if (!parsed.data.customerId && !parsed.data.customer) {
      res.status(400).json({ error: 'Select an existing customer or provide new customer details.' });
      return;
    }

    try {
      let customerId = parsed.data.customerId;
      if (customerId) {
        const ownedCustomer = await prisma.customer.findFirst({
          where: { id: customerId, workspaceId: req.user!.workspaceId },
        });
        if (!ownedCustomer) {
          res.status(404).json({ error: 'Customer not found in your workspace.' });
          return;
        }
      } else if (parsed.data.customer) {
        const customer = await prisma.customer.create({
          data: {
            ...parsed.data.customer,
            workspaceId: req.user!.workspaceId,
            gstNumber: parsed.data.customer.gstNumber || null,
          },
        });
        customerId = customer.id;
      }

      const materialsMaster = await prisma.material.findMany({
        where: { workspaceId: req.user!.workspaceId },
        select: {
          code: true,
          name: true,
          category: true,
          density: true,
          ratePerKg: true,
          scrapPct: true,
        },
      });
      const autoSpec = extractSpecsFromText({
        title: parsed.data.title,
        description: parsed.data.notes ?? null,
        enquiryQuantity: parsed.data.quantity,
        materialsMaster,
      });
      const hasAutoBom = autoSpec.bomItems.length > 0;

      const enquiryNo = `ENQ-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const enquiry = await prisma.enquiry.create({
        data: {
          workspaceId: req.user!.workspaceId,
          enquiryNo,
          title: parsed.data.title,
          partNumber: parsed.data.partNumber,
          quantity: parsed.data.quantity,
          targetDate: parsed.data.targetDate ? new Date(parsed.data.targetDate) : null,
          notes: parsed.data.notes ?? null,
          currentStep: hasAutoBom ? 6 : 4,
          status: hasAutoBom ? 'IN_PROGRESS' : 'DRAFT',
          ...(hasAutoBom
            ? {
                drawingNotes: autoSpec.summary,
                aiExtracted: autoSpec.confidence !== 'NEEDS_REVIEW',
                dimensionsJson: JSON.stringify(autoSpec.dimensions),
                ...(autoSpec.estimatedMaterialCostPerUnit !== null
                  ? { materialCost: autoSpec.estimatedMaterialCostPerUnit }
                  : {}),
                bomItems: { create: autoSpec.bomItems },
              }
            : {}),
          customerId: customerId!,
          createdById: req.user!.id,
        },
        include: INCLUDE_FULL,
      });

      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'ENQUIRY_CREATED',
        entityType: 'Enquiry',
        entityId: enquiry.id,
        summary: `Created ${enquiry.enquiryNo}: ${enquiry.title} (Qty ${enquiry.quantity})`,
      });

      await createNotificationSafe({
        workspaceId: req.user!.workspaceId,
        title: `New Enquiry: ${enquiry.enquiryNo}`,
        message: `${enquiry.title} (Qty ${enquiry.quantity}) is ready for BOM & costing.`,
        type: 'ENQUIRY',
        link: `/enquiries/${enquiry.id}`,
      });

      res.status(201).json({ enquiry: sanitizeEnquiryForRole(enquiry, req.user!.role) });
    } catch (err) {
      console.error('POST /enquiries error:', err);
      res.status(500).json({ error: 'Failed to create enquiry.' });
    }
  }
);

router.put(
  '/:id',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const parsed = updateEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
      return;
    }

    try {
      const existing = await prisma.enquiry.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      });
      if (!existing) {
        res.status(404).json({ error: 'Enquiry not found.' });
        return;
      }

      if (parsed.data.customer) {
        await prisma.customer.update({
          where: { id: existing.customerId },
          data: parsed.data.customer,
        });
      }

      const nextQty = parsed.data.quantity ?? existing.quantity;
      const updated = await prisma.enquiry.update({
        where: { id },
        data: {
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.partNumber !== undefined ? { partNumber: parsed.data.partNumber } : {}),
          ...(parsed.data.quantity !== undefined ? { quantity: nextQty } : {}),
          ...(parsed.data.targetDate !== undefined
            ? { targetDate: parsed.data.targetDate ? new Date(parsed.data.targetDate) : null }
            : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.quantity !== undefined
            ? { finalTotalPrice: existing.finalUnitPrice * nextQty }
            : {}),
        },
        include: INCLUDE_FULL,
      });

      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'ENQUIRY_UPDATED',
        entityType: 'Enquiry',
        entityId: updated.id,
        summary: `Updated ${updated.enquiryNo} specifications`,
      });

      res.json({ enquiry: sanitizeEnquiryForRole(updated, req.user!.role) });
    } catch (err) {
      console.error('PUT /enquiries/:id error:', err);
      res.status(500).json({ error: 'Failed to update enquiry.' });
    }
  }
);

router.patch(
  '/:id/status',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const parsed = z.object({ status: z.nativeEnum(EnquiryStatus) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    try {
      const existing = await prisma.enquiry.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      });
      if (!existing) {
        res.status(404).json({ error: 'Enquiry not found.' });
        return;
      }

      const updated = await prisma.enquiry.update({
        where: { id },
        data: { status: parsed.data.status },
        include: INCLUDE_FULL,
      });
      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'ENQUIRY_STATUS_CHANGED',
        entityType: 'Enquiry',
        entityId: id,
        summary: `Moved ${updated.enquiryNo} to status ${parsed.data.status}`,
      });
      res.json({ enquiry: sanitizeEnquiryForRole(updated, req.user!.role) });
    } catch (err) {
      console.error('PATCH /enquiries/:id/status error:', err);
      res.status(500).json({ error: 'Failed to update enquiry status.' });
    }
  }
);

router.post(
  '/:id/ai-extract',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const drawingName =
      typeof req.body?.drawingName === 'string' && req.body.drawingName.trim()
        ? req.body.drawingName.trim()
        : 'drawing_description';
    const drawingText =
      typeof req.body?.drawingText === 'string' ? req.body.drawingText : '';
    const imageBase64 =
      typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : null;
    const imageMimeType =
      typeof req.body?.imageMimeType === 'string' ? req.body.imageMimeType : null;
    const cadParsed = cadGeometrySchema.safeParse(req.body?.cadGeometry);
    const cadGeometry: CadGeometryHint | null =
      cadParsed.success && cadParsed.data ? (cadParsed.data as CadGeometryHint) : null;

    try {
      const existing = await prisma.enquiry.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      });
      if (!existing) {
        res.status(404).json({ error: 'Enquiry not found.' });
        return;
      }

      const materialsMaster = await prisma.material.findMany({
        where: { workspaceId: req.user!.workspaceId },
        select: {
          code: true,
          name: true,
          category: true,
          density: true,
          ratePerKg: true,
          scrapPct: true,
        },
      });

      const extraction = await extractSpecsFromDrawingWithVision({
        title: existing.title,
        drawingName,
        description: existing.notes,
        drawingText,
        imageBase64,
        imageMimeType,
        enquiryQuantity: existing.quantity,
        materialsMaster,
        cadGeometry,
      });

      const updated = await prisma.$transaction(async (tx) => {
        await tx.bomItem.deleteMany({ where: { enquiryId: id } });
        return tx.enquiry.update({
          where: { id },
          data: {
            drawingName,
            drawingNotes: extraction.summary,
            aiExtracted: extraction.confidence !== 'NEEDS_REVIEW',
            dimensionsJson: JSON.stringify(extraction.dimensions),
            ...(extraction.estimatedMaterialCostPerUnit !== null
              ? { materialCost: extraction.estimatedMaterialCostPerUnit }
              : {}),
            currentStep: Math.max(existing.currentStep, 6),
            status: existing.status === 'DRAFT' ? 'IN_PROGRESS' : existing.status,
            ...(extraction.bomItems.length > 0 ? { bomItems: { create: extraction.bomItems } } : {}),
          },
          include: INCLUDE_FULL,
        });
      });

      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'AI_EXTRACTION_RUN',
        entityType: 'Enquiry',
        entityId: id,
        summary: `Extracted specs (${extraction.source}, ${extraction.confidence}) for ${updated.enquiryNo}`,
      });

      res.json({
        enquiry: sanitizeEnquiryForRole(updated, req.user!.role),
        extraction,
      });
    } catch (err) {
      console.error('POST /enquiries/:id/ai-extract error:', err);
      res.status(500).json({ error: 'Failed to extract drawing specs.' });
    }
  }
);

router.put('/:id/bom', authorizeRoles(Role.ADMIN, Role.ESTIMATOR), async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const bodySchema = z.object({
    drawingName: z.string().optional(),
    drawingNotes: z.string().optional(),
    aiExtracted: z.boolean().optional(),
    dimensionsJson: z.string().optional(),
    bomItems: z.array(bomItemSchema),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid BOM data.' });
    return;
  }

  try {
    const existing = await prisma.enquiry.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.bomItem.deleteMany({ where: { enquiryId: id } });
      return tx.enquiry.update({
        where: { id },
        data: {
          drawingName: parsed.data.drawingName,
          drawingNotes: parsed.data.drawingNotes,
          aiExtracted: parsed.data.aiExtracted ?? false,
          dimensionsJson: parsed.data.dimensionsJson,
          currentStep: Math.max(existing.currentStep, 6),
          status: existing.status === 'DRAFT' ? 'IN_PROGRESS' : existing.status,
          bomItems: {
            create: parsed.data.bomItems,
          },
        },
        include: INCLUDE_FULL,
      });
    });

    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'BOM_UPDATED',
      entityType: 'Enquiry',
      entityId: id,
      summary: `Updated BOM (${parsed.data.bomItems.length} items) on ${updated.enquiryNo}`,
    });

    res.json({ enquiry: sanitizeEnquiryForRole(updated, req.user!.role) });
  } catch (err) {
    console.error('PUT /enquiries/:id/bom error:', err);
    res.status(500).json({ error: 'Failed to update BOM.' });
  }
});

router.put(
  '/:id/costing',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const parsed = costingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid costing payload.' });
      return;
    }

    try {
      const existing = await prisma.enquiry.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
      });
      if (!existing) {
        res.status(404).json({ error: 'Enquiry not found.' });
        return;
      }

      const { processCosts, ...costNumbers } = parsed.data;
      const baseCost =
        costNumbers.materialCost +
        costNumbers.machineCost +
        costNumbers.labourCost +
        costNumbers.toolingCost;
      const withOverhead = baseCost * (1 + costNumbers.overheadPct / 100);
      const finalUnitPrice = Math.round(withOverhead * (1 + costNumbers.profitMarginPct / 100));
      const finalTotalPrice = finalUnitPrice * existing.quantity;

      const updated = await prisma.$transaction(async (tx) => {
        if (processCosts) {
          await tx.processCost.deleteMany({ where: { enquiryId: id } });
        }
        return tx.enquiry.update({
          where: { id },
          data: {
            ...costNumbers,
            finalUnitPrice,
            finalTotalPrice,
            currentStep: Math.max(existing.currentStep, 7),
            status: existing.status === 'QUOTED' || existing.status === 'WON' ? existing.status : 'COSTED',
            ...(processCosts ? { processCosts: { create: processCosts } } : {}),
          },
          include: INCLUDE_FULL,
        });
      });

      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'COSTING_UPDATED',
        entityType: 'Enquiry',
        entityId: id,
        summary: `Updated Step 7 costing on ${updated.enquiryNo} (Margin ${costNumbers.profitMarginPct}%, Unit ₹${finalUnitPrice})`,
      });

      await createNotificationSafe({
        workspaceId: req.user!.workspaceId,
        title: `Costing Complete: ${updated.enquiryNo}`,
        message: `Step 7 pricing is finalized for ${updated.title}. Ready for Step 8 quotation.`,
        type: 'SUCCESS',
        link: `/enquiries/${updated.id}`,
      });

      res.json({ enquiry: sanitizeEnquiryForRole(updated, req.user!.role) });
    } catch (err) {
      console.error('PUT /enquiries/:id/costing error:', err);
      res.status(500).json({ error: 'Failed to save costing.' });
    }
  }
);

router.post(
  '/:id/quotations',
  authorizeRoles(Role.ADMIN, Role.ESTIMATOR, Role.SALES),
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const validityDays = Number(req.body?.validityDays ?? 30);
    const deliveryWeeks = Number(req.body?.deliveryWeeks ?? 4);

    try {
      const enquiry = await prisma.enquiry.findFirst({
        where: { id, workspaceId: req.user!.workspaceId },
        include: { quotations: true, customer: true, bomItems: true },
      });
      if (!enquiry) {
        res.status(404).json({ error: 'Enquiry not found.' });
        return;
      }

      const settings = await prisma.companySetting.findUnique({
        where: { workspaceId: req.user!.workspaceId },
      });
      const gstPct = settings?.defaultGstPct ?? 18;

      // Strict Quotation Data Accuracy Validation Gate
      const validation = validateQuotationData({
        partNumber: enquiry.partNumber,
        quantity: enquiry.quantity,
        finalUnitPrice: enquiry.finalUnitPrice,
        finalTotalPrice: enquiry.finalTotalPrice,
        gstPct,
        customerEmail: enquiry.customer.email,
        bomCount: enquiry.bomItems.length,
        aiExtracted: enquiry.aiExtracted,
        notesAndDrawingText: `${enquiry.notes ?? ''} ${enquiry.drawingNotes ?? ''}`,
      });
      if (!validation.isValid) {
        res.status(400).json({
          error: validation.errors[0],
          validationErrors: validation.errors,
          validationWarnings: validation.warnings,
        });
        return;
      }

      const subtotal = enquiry.finalUnitPrice * enquiry.quantity;
      const gstAmount = Math.round((subtotal * gstPct) / 100);
      const grandTotal = subtotal + gstAmount;
      const version = enquiry.quotations.length + 1;
      const quoteNo = `QTN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

      const quotation = await prisma.quotation.create({
        data: {
          quoteNo,
          enquiryId: id,
          version,
          subtotal,
          gstPct,
          gstAmount,
          grandTotal,
          validityDays: Number.isFinite(validityDays) && validityDays > 0 ? validityDays : 30,
          paymentTerms: settings?.paymentTerms ?? '',
          deliveryWeeks: Number.isFinite(deliveryWeeks) && deliveryWeeks > 0 ? deliveryWeeks : 4,
          status: 'ISSUED',
          createdById: req.user!.id,
        },
      });

      await prisma.enquiry.update({
        where: { id },
        data: { status: 'QUOTED', currentStep: 8 },
      });

      await recordAuditLog({
        workspaceId: req.user!.workspaceId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'QUOTATION_GENERATED',
        entityType: 'Quotation',
        entityId: quotation.id,
        summary: `Issued ${quotation.quoteNo} (v${version}) for ${enquiry.enquiryNo} — ₹${grandTotal}`,
      });

      await createNotificationSafe({
        workspaceId: req.user!.workspaceId,
        title: `Quotation Issued: ${quotation.quoteNo}`,
        message: `Generated for ${enquiry.enquiryNo} (${enquiry.title}).`,
        type: 'QUOTATION',
        link: `/enquiries/${id}`,
      });

      res.status(201).json({ quotation });
    } catch (err) {
      console.error('POST /enquiries/:id/quotations error:', err);
      res.status(500).json({ error: 'Failed to generate quotation.' });
    }
  }
);

router.delete('/:id', authorizeRoles(Role.ADMIN), async (req: Request, res: Response) => {
  const id = String(req.params.id);
  try {
    const existing = await prisma.enquiry.findFirst({
      where: { id, workspaceId: req.user!.workspaceId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }
    await prisma.enquiry.delete({ where: { id } });
    await recordAuditLog({
      workspaceId: req.user!.workspaceId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ENQUIRY_DELETED',
      entityType: 'Enquiry',
      entityId: id,
      summary: `Deleted enquiry ${existing.enquiryNo}`,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /enquiries/:id error:', err);
    res.status(500).json({ error: 'Failed to delete enquiry.' });
  }
});

export default router;
