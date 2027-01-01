import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { createApp } from '../src/index';
import { env } from '../src/config/env';
import { hasPermission } from '../src/lib/permissions';
import { sanitizeEnquiryForRole } from '../src/utils/sanitize';
import {
  computePartWeightKg,
  extractSpecsFromText,
  validateQuotationData,
} from '../src/lib/specExtractor';

async function request(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: unknown
): Promise<{ status: number; json: Record<string, unknown> }> {
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const payload = body !== undefined ? JSON.stringify(body) : undefined;

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: addr.port,
        method,
        path,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload).toString() } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve({
              status: res.statusCode ?? 0,
              json: data ? (JSON.parse(data) as Record<string, unknown>) : {},
            });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function makeToken(role: Role, workspaceId = 'ws-test-a'): string {
  return jwt.sign(
    { id: `test-${role.toLowerCase()}`, email: `${role.toLowerCase()}@nexora.ai`, role, workspaceId },
    env.jwtSecret,
    { expiresIn: '1h' }
  );
}

async function run() {
  // 1. Permission Matrix assertions
  assert.equal(hasPermission(Role.ADMIN, 'users:manage'), true);
  assert.equal(hasPermission(Role.ADMIN, 'settings:manage'), true);
  assert.equal(hasPermission(Role.ESTIMATOR, 'costing:view_edit'), true);
  assert.equal(hasPermission(Role.ESTIMATOR, 'materials:edit'), true);
  assert.equal(hasPermission(Role.ESTIMATOR, 'settings:manage'), false);
  assert.equal(hasPermission(Role.ESTIMATOR, 'users:manage'), false);
  assert.equal(hasPermission(Role.SALES, 'enquiry:create_edit'), true);
  assert.equal(hasPermission(Role.SALES, 'quotation:generate'), true);
  assert.equal(hasPermission(Role.SALES, 'bom:edit'), false);
  assert.equal(hasPermission(Role.SALES, 'costing:view_edit'), false);
  assert.equal(hasPermission(Role.VIEWER, 'dashboard:view'), true);
  assert.equal(hasPermission(Role.VIEWER, 'enquiry:create_edit'), false);
  assert.equal(hasPermission(Role.VIEWER, 'quotation:generate'), false);

  // 2. Commercial confidentiality masking assertions
  const sample = {
    materialCost: 410,
    machineCost: 285,
    labourCost: 135,
    toolingCost: 45,
    overheadPct: 15,
    profitMarginPct: 22,
    finalUnitPrice: 1228,
    finalTotalPrice: 307000,
    processCosts: [{ id: 'pc-1' }],
  };
  const adminView = sanitizeEnquiryForRole(sample, Role.ADMIN);
  assert.equal(adminView.profitMarginPct, 22);
  assert.equal(adminView.costingMasked, false);

  const salesView = sanitizeEnquiryForRole(sample, Role.SALES);
  assert.equal(salesView.materialCost, null);
  assert.equal(salesView.machineCost, null);
  assert.equal(salesView.labourCost, null);
  assert.equal(salesView.overheadPct, null);
  assert.equal(salesView.profitMarginPct, null);
  assert.deepEqual(salesView.processCosts, []);
  assert.equal(salesView.finalUnitPrice, 1228);
  assert.equal(salesView.finalTotalPrice, 307000);
  assert.equal(salesView.costingMasked, true);

  const viewerView = sanitizeEnquiryForRole(sample, Role.VIEWER);
  assert.equal(viewerView.profitMarginPct, null);
  assert.equal(viewerView.finalUnitPrice, null);
  assert.equal(viewerView.finalTotalPrice, null);
  assert.equal(viewerView.costingMasked, true);

  // 3. HTTP middleware & route RBAC checks (ephemeral port)
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((r) => server.once('listening', r));

  try {
    const health = await request(server, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.service, 'nexora-ai-server');

    // Missing token -> 401
    const unauth = await request(server, 'GET', '/api/users');
    assert.equal(unauth.status, 401);
    assert.equal((await request(server, 'GET', '/api/notifications')).status, 401);
    assert.equal((await request(server, 'GET', '/api/gmail/status')).status, 401);

    // Invalid token -> 401
    const badToken = await request(server, 'GET', '/api/enquiries', {
      Authorization: 'Bearer invalid.jwt.token',
    });
    assert.equal(badToken.status, 401);

    // Token missing workspaceId -> 401
    const noWsToken = jwt.sign(
      { id: 'test-no-ws', email: 'nows@nexora.ai', role: Role.ADMIN },
      env.jwtSecret,
      { expiresIn: '1h' }
    );
    assert.equal(
      (await request(server, 'GET', '/api/enquiries', { Authorization: `Bearer ${noWsToken}` })).status,
      401
    );

    // Forged/invalid role in JWT -> 401
    const forgedRoleToken = jwt.sign(
      { id: 'test-bad-role', email: 'bad@nexora.ai', role: 'SUPERADMIN', workspaceId: 'ws-a' },
      env.jwtSecret,
      { expiresIn: '1h' }
    );
    assert.equal(
      (await request(server, 'GET', '/api/enquiries', { Authorization: `Bearer ${forgedRoleToken}` })).status,
      401
    );

    const estAuth = { Authorization: `Bearer ${makeToken(Role.ESTIMATOR)}` };
    const salesAuth = { Authorization: `Bearer ${makeToken(Role.SALES)}` };
    const viewerAuth = { Authorization: `Bearer ${makeToken(Role.VIEWER)}` };

    // ADMIN-only endpoints -> 403 for Estimator/Sales/Viewer
    assert.equal((await request(server, 'GET', '/api/users', estAuth)).status, 403);
    assert.equal((await request(server, 'GET', '/api/audit', salesAuth)).status, 403);
    assert.equal((await request(server, 'PUT', '/api/settings', estAuth, {})).status, 403);
    assert.equal((await request(server, 'DELETE', '/api/enquiries/enq-1', salesAuth)).status, 403);

    // Estimator/Admin-only endpoints -> 403 for Sales/Viewer
    assert.equal((await request(server, 'PUT', '/api/enquiries/enq-1/bom', salesAuth, {})).status, 403);
    assert.equal(
      (await request(server, 'POST', '/api/enquiries/enq-1/ai-extract', salesAuth, {})).status,
      403
    );
    assert.equal(
      (await request(server, 'PUT', '/api/enquiries/enq-1/costing', salesAuth, {})).status,
      403
    );
    assert.equal((await request(server, 'POST', '/api/materials', salesAuth, {})).status, 403);

    // Viewer write endpoints -> 403
    assert.equal((await request(server, 'POST', '/api/enquiries', viewerAuth, {})).status, 403);
    assert.equal(
      (await request(server, 'POST', '/api/enquiries/enq-1/quotations', viewerAuth, {})).status,
      403
    );
    assert.equal((await request(server, 'POST', '/api/customers', viewerAuth, {})).status, 403);

    // Unknown endpoint -> 404
    assert.equal((await request(server, 'GET', '/api/nonexistent')).status, 404);

    // 4. Deterministic Spec Extractor & Physics Weight tests
    const master = [
      { code: 'MAT-SS304', name: 'SS 304 Sheet', category: 'Stainless', density: 8.0, ratePerKg: 265, scrapPct: 8 },
      { code: 'MAT-EN8', name: 'EN8 Round Bar', category: 'Alloy', density: 7.85, ratePerKg: 112, scrapPct: 10 },
    ];
    // Rectangular plate: 200x100x10 mm SS304 = 200 cm3 * 8.0 / 1000 = 1.6 kg
    const rectRes = extractSpecsFromText({
      title: 'Base Plate',
      drawingText: '200 x 100 x 10 mm, SS 304, tolerance ±0.1 mm, qty 50 pcs, laser cutting & bending',
      enquiryQuantity: 50,
      materialsMaster: master,
    });
    assert.equal(rectRes.confidence, 'COMPLETE');
    assert.equal(rectRes.dimensions.lengthMm, 200);
    assert.equal(rectRes.dimensions.widthMm, 100);
    assert.equal(rectRes.dimensions.thicknessMm, 10);
    assert.equal(rectRes.dimensions.toleranceMm, 0.1);
    assert.equal(rectRes.bomItems[0]?.unitWeightKg, 1.6);
    assert.equal(rectRes.estimatedMaterialCostPerUnit, Math.round(1.6 * 1.08 * 265 * 100) / 100);
    assert.ok(rectRes.detectedProcesses.includes('Fiber Laser Cutting'));

    // Cylinder: OD 100 mm x L 100 mm EN8
    const cylWeight = computePartWeightKg({
      shape: 'CYLINDRICAL',
      lengthMm: 100,
      widthMm: null,
      thicknessMm: null,
      outerDiameterMm: 100,
      innerDiameterMm: null,
      densityGcm3: 7.85,
    });
    assert.ok(cylWeight !== null && Math.abs(cylWeight - 6.165) < 0.01);

    // Quantity mismatch warning & missing fields never fabricated
    const incomplete = extractSpecsFromText({
      title: 'Unknown Part',
      drawingText: 'qty 80 pcs',
      enquiryQuantity: 100,
      materialsMaster: master,
      hasUnparsedImage: true,
    });
    assert.equal(incomplete.confidence, 'NEEDS_REVIEW');
    assert.equal(incomplete.dimensions.lengthMm, null);
    assert.equal(incomplete.materialName, null);
    assert.ok(incomplete.missingFields.length >= 2);
    assert.ok(incomplete.warnings.some((w) => w.includes('Quantity mismatch')));

    // 5. Strict Quotation Validation Gate tests
    const badZero = validateQuotationData({
      partNumber: 'P-1',
      quantity: 10,
      finalUnitPrice: 0,
      finalTotalPrice: 0,
      gstPct: 18,
      customerEmail: 'buyer@co.com',
      bomCount: 1,
      aiExtracted: true,
    });
    assert.equal(badZero.isValid, false);

    const badMath = validateQuotationData({
      partNumber: 'P-1',
      quantity: 10,
      finalUnitPrice: 500,
      finalTotalPrice: 4000,
      gstPct: 18,
      customerEmail: 'buyer@co.com',
      bomCount: 1,
      aiExtracted: true,
    });
    assert.equal(badMath.isValid, false);
    assert.ok(badMath.errors[0].includes('Arithmetic mismatch'));

    const goodQuote = validateQuotationData({
      partNumber: 'P-1',
      quantity: 10,
      finalUnitPrice: 500,
      finalTotalPrice: 5000,
      gstPct: 18,
      customerEmail: 'buyer@co.com',
      bomCount: 1,
      aiExtracted: true,
    });
    assert.equal(goodQuote.isValid, true);

    // Regression tests for specExtractor regex fixes:
    // 1) "inch" unit must convert correctly (x25.4mm), not stop at "in"
    const inchRes = extractSpecsFromText({
      title: 'Inch Plate',
      drawingText: '10 inch x 5 inch x 0.5 inch, SS 304',
      enquiryQuantity: 1,
      materialsMaster: master,
    });
    assert.equal(inchRes.dimensions.lengthMm, 254);
    assert.equal(inchRes.dimensions.widthMm, 127);
    assert.equal(inchRes.dimensions.thicknessMm, 12.7);

    // 2) Hollow tube without "=" or ":" separators (OD 120 ID 80 L 200)
    const tubeRes = extractSpecsFromText({
      title: 'Spacer Bush',
      drawingText: 'OD 120 ID 80 L 200, EN8',
      enquiryQuantity: 10,
      materialsMaster: master,
    });
    assert.equal(tubeRes.dimensions.shape, 'HOLLOW_TUBE');
    assert.equal(tubeRes.dimensions.outerDiameterMm, 120);
    assert.equal(tubeRes.dimensions.innerDiameterMm, 80);
    assert.equal(tubeRes.dimensions.lengthMm, 200);

    // 3) "Ms. Priya" / "20 ms" must NOT falsely match Mild Steel
    const falseMs = extractSpecsFromText({
      title: 'Relay Cover',
      drawingText: 'Contact Ms. Priya, response time 20 ms',
      enquiryQuantity: 5,
      materialsMaster: master,
    });
    assert.equal(falseMs.materialName, null);

    // 4) validateQuotationData rejects null subtotal when unit price > 0
    const nullSubtotal = validateQuotationData({
      partNumber: 'P-1',
      quantity: 10,
      finalUnitPrice: 500,
      finalTotalPrice: null,
      gstPct: 18,
      customerEmail: 'buyer@co.com',
      bomCount: 1,
      aiExtracted: true,
    });
    assert.equal(nullSubtotal.isValid, false);

    console.log('ALL RBAC, MASKING, SPEC EXTRACTION & QUOTATION VALIDATION TESTS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('RBAC test failed:', err);
  process.exit(1);
});
