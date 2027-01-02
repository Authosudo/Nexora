import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { createApp } from '../src/index';
import { env } from '../src/config/env';
import { hasPermission } from '../src/lib/permissions';
import { sanitizeEnquiryForRole } from '../src/utils/sanitize';
import {
  buildMaterialRequirements,
  classifyCadFile,
  computePartWeightKg,
  detectDwgVersion,
  extractDxfAnnotations,
  extractSpecsFromText,
  extractTextFromPdfBuffer,
  extractVerifiedHintsFromBinary,
  parse3mfModelXml,
  parseDxfBoundingBox,
  parseGlbBuffer,
  parseGltfJson,
  parseIgesContent,
  parseObjContent,
  parsePlyContent,
  parseSatContent,
  parseStepContent,
  parseStlBuffer,
  parseSvgDimensions,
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

    // 5) Multi-part automatic BOM generation scaled to order quantity
    const multiSpec = extractSpecsFromText({
      title: 'Bracket Assembly',
      drawingText: [
        'Base Plate: 200 x 100 x 10 mm, SS 304, 1 per unit',
        'Side Gusset: 100 x 50 x 10 mm, SS 304, 2 per unit',
        'Spacer Bush: OD 100 ID 60 L 100 mm, EN8, 2 per unit',
      ].join('\n'),
      enquiryQuantity: 10,
      materialsMaster: master,
    });
    assert.equal(multiSpec.bomItems.length, 3);
    assert.equal(multiSpec.bomItems[0].itemCode, 'BOM-01');
    assert.equal(multiSpec.bomItems[1].qtyPerUnit, 2);
    assert.equal(multiSpec.bomItems[2].qtyPerUnit, 2);
    // SS304 net per assembly: 1.6 + 2 * 0.4 = 2.4 kg -> x10 units = 24 kg net, 8% scrap = 25.92 kg gross
    const ssRow = multiSpec.materialSummary.find((r) => r.materialCode === 'MAT-SS304');
    assert.ok(ssRow);
    assert.equal(ssRow.totalPieces, 30);
    assert.equal(ssRow.netWeightKg, 24);
    assert.equal(ssRow.grossWeightKg, 25.92);
    // Check rollup helper consistency directly
    const directRollup = buildMaterialRequirements(multiSpec.bomItems, 10, master);
    assert.equal(directRollup.totalMaterialCost, multiSpec.estimatedTotalMaterialCost);

    // 6) ASCII DXF bounding box detection
    const sampleDxf = ['0', 'SECTION', '9', '$EXTMIN', '10', '0', '20', '0', '30', '0', '9', '$EXTMAX', '10', '450', '20', '220', '30', '6', '0', 'ENDSEC'].join('\n');
    const dxfBox = parseDxfBoundingBox(sampleDxf);
    assert.ok(dxfBox);
    assert.equal(dxfBox.lengthMm, 450);
    assert.equal(dxfBox.widthMm, 220);
    assert.equal(dxfBox.thicknessMm, 6);

    // 7) DXF sentinel $EXTMIN/$EXTMAX fallback to ENTITIES section
    const sentinelDxf = [
      '0', 'SECTION', '9', '$EXTMIN', '10', '1E+20', '20', '1E+20', '30', '1E+20',
      '9', '$EXTMAX', '10', '-1E+20', '20', '-1E+20', '30', '-1E+20', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LINE', '10', '0', '20', '0', '11', '300', '21', '120',
      '0', 'CIRCLE', '10', '50', '20', '50', '40', '25',
      '0', 'ENDSEC',
    ].join('\n');
    const fallbackBox = parseDxfBoundingBox(sentinelDxf);
    assert.ok(fallbackBox);
    assert.equal(fallbackBox.lengthMm, 300);
    assert.equal(fallbackBox.widthMm, 120);

    // 8) File classification + AutoCAD DWG binary header version check
    assert.equal(classifyCadFile('housing.dwg').family, 'AutoCAD DWG');
    assert.equal(classifyCadFile('flange.STEP').category, 'OPEN_CAD_3D');
    assert.equal(classifyCadFile('cover.sldprt').category, 'PROPRIETARY_CAD');
    assert.equal(classifyCadFile('model.customext').extension, 'customext');
    const dwgBytes = new Uint8Array(Buffer.from('AC1032\0\0\0\0\0\0', 'ascii'));
    assert.equal(detectDwgVersion(dwgBytes), 'AutoCAD 2018–2026 (AC1032)');
    const dwgSpec = extractSpecsFromText({
      title: 'Mystery DWG Housing',
      drawingName: 'housing.dwg',
      enquiryQuantity: 5,
      materialsMaster: master,
      cadGeometry: {
        source: 'CAD_BINARY',
        fileName: 'housing.dwg',
        family: 'AutoCAD DWG — AutoCAD 2018–2026 (AC1032)',
        lengthMm: null,
        widthMm: null,
        thicknessMm: null,
        detailNote: 'Detected AutoCAD 2018–2026 (AC1032). Export DXF/STEP for auto-dimensioning.',
      },
    });
    assert.equal(dwgSpec.source, 'CAD_BINARY');
    assert.equal(dwgSpec.bomItems.length, 0);
    assert.equal(dwgSpec.confidence, 'NEEDS_REVIEW');

    // 9) STEP (ISO 10303-21) parser with mm bounds + PRODUCT names + inch conversion
    const sampleStep = [
      'ISO-10303-21;',
      "HEADER;",
      "ENDSEC;",
      'DATA;',
      "#1 = PRODUCT('P01','BaseBracket','',(#2));",
      "#2 = PRODUCT('P02','SideRib','',(#2));",
      "#10 = CARTESIAN_POINT('',(0.0,0.0,0.0));",
      "#11 = CARTESIAN_POINT('',(250.0,140.0,12.5));",
      "#20 = ( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) );",
      'ENDSEC;',
      'END-ISO-10303-21;',
    ].join('\n');
    const stepParsed = parseStepContent(sampleStep);
    assert.ok(stepParsed);
    assert.equal(stepParsed.lengthMm, 250);
    assert.equal(stepParsed.widthMm, 140);
    assert.equal(stepParsed.thicknessMm, 12.5);
    assert.deepEqual(stepParsed.productNames, ['BaseBracket', 'SideRib']);
    const stepSpec = extractSpecsFromText({
      title: 'Step Assembly SS 304',
      drawingName: 'asm.step',
      drawingText: sampleStep,
      enquiryQuantity: 4,
      materialsMaster: master,
    });
    assert.equal(stepSpec.source, 'STEP_PARSER');
    assert.equal(stepSpec.dimensions.lengthMm, 250);
    assert.equal(stepSpec.bomItems.length, 1);

    // 10) IGES parser (inch -> mm)
    const pad72 = (s: string, sec: string, num: number) =>
      `${s.padEnd(72, ' ')}${sec}${String(num).padStart(7, ' ')}`;
    const sampleIges = [
      pad72('1H,,1H;,2HIN;', 'G', 1),
      pad72('110,0.0,0.0,0.0,10.0,5.0,1.0;', 'P', 1),
    ].join('\n');
    const igesParsed = parseIgesContent(sampleIges);
    assert.ok(igesParsed);
    assert.equal(igesParsed.lengthMm, 254);
    assert.equal(igesParsed.widthMm, 127);
    assert.equal(igesParsed.thicknessMm, 25.4);

    // 11) Binary STL + ASCII STL mesh bounding-box parsers
    const binStl = new ArrayBuffer(84 + 50);
    const dv = new DataView(binStl);
    dv.setUint32(80, 1, true); // 1 triangle
    // vertex 1: (0, 0, 0)
    dv.setFloat32(96, 0, true); dv.setFloat32(100, 0, true); dv.setFloat32(104, 0, true);
    // vertex 2: (180, 0, 0)
    dv.setFloat32(108, 180, true); dv.setFloat32(112, 0, true); dv.setFloat32(116, 0, true);
    // vertex 3: (0, 95, 18)
    dv.setFloat32(120, 0, true); dv.setFloat32(124, 95, true); dv.setFloat32(128, 18, true);
    const stlBinParsed = parseStlBuffer(new Uint8Array(binStl));
    assert.ok(stlBinParsed);
    assert.equal(stlBinParsed.format, 'BINARY');
    assert.equal(stlBinParsed.triangleCount, 1);
    assert.equal(stlBinParsed.lengthMm, 180);
    assert.equal(stlBinParsed.widthMm, 95);
    assert.equal(stlBinParsed.thicknessMm, 18);

    const asciiStl = Buffer.from(
      'solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 50 0 0\nvertex 0 30 8\nendloop\nendfacet\nendsolid part\n',
      'utf8'
    );
    const stlAsciiParsed = parseStlBuffer(new Uint8Array(asciiStl));
    assert.ok(stlAsciiParsed);
    assert.equal(stlAsciiParsed.format, 'ASCII');
    assert.equal(stlAsciiParsed.lengthMm, 50);
    assert.equal(stlAsciiParsed.widthMm, 30);
    assert.equal(stlAsciiParsed.thicknessMm, 8);

    // 12) OBJ & SVG parsers
    const objParsed = parseObjContent('v 0 0 0\nv 120 80 15\n');
    assert.ok(objParsed);
    assert.equal(objParsed.lengthMm, 120);
    assert.equal(objParsed.widthMm, 80);
    assert.equal(objParsed.thicknessMm, 15);

    const svgParsed = parseSvgDimensions('<svg width="200mm" height="100mm"></svg>');
    assert.ok(svgParsed);
    assert.equal(svgParsed.lengthMm, 200);
    assert.equal(svgParsed.widthMm, 100);

    // 13) PDF embedded title-block text extraction + auto BOM detection
    const miniPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj << /Length 80 >> stream\nBT (Base Plate: 250 x 120 x 8 mm, SS 304) Tj ET\nendstream\nendobj\n',
      'latin1'
    );
    const pdfText = extractTextFromPdfBuffer(new Uint8Array(miniPdf));
    assert.ok(pdfText.includes('250 x 120 x 8 mm'));
    const pdfSpec = extractSpecsFromText({
      title: 'PDF Drawing',
      drawingName: 'plate.pdf',
      drawingText: pdfText,
      enquiryQuantity: 5,
      materialsMaster: master,
    });
    assert.equal(pdfSpec.dimensions.lengthMm, 250);
    assert.equal(pdfSpec.dimensions.widthMm, 120);
    assert.equal(pdfSpec.dimensions.thicknessMm, 8);
    assert.equal(pdfSpec.bomItems.length, 1);

    // 14) Conservative binary CAD hint scanner (ASCII & UTF-16LE explicit unit strings only)
    const binWithDim = Buffer.concat([
      Buffer.from([0x41, 0x43, 0x31, 0x30, 0x33, 0x32, 0x00, 0x01, 0x02, 0x03]),
      Buffer.from('Frame: 320 x 185 x 5 mm', 'utf8'),
      Buffer.from([0x00, 0x00, 0xff, 0xfe]),
      Buffer.from('noise 12 34 56', 'utf8'),
    ]);
    const binHints = extractVerifiedHintsFromBinary(new Uint8Array(binWithDim));
    assert.ok(binHints.includes('320 x 185 x 5 mm'));
    assert.ok(!binHints.includes('noise 12 34 56'));

    // 15) OCR/title-block style notations (S.S. 304, O.D./I.D., 200x100 THK 6mm, 6061-T6)
    const ocrSpec = extractSpecsFromText({
      title: 'Drawing OCR Output',
      drawingName: 'drawing.png',
      drawingText: [
        'Base Plate: 200 x 100 THK 6mm, S.S. 304',
        'Sleeve: O.D. 80 I.D. 50 L 100 mm, 6061-T6',
      ].join('\n'),
      enquiryQuantity: 5,
      materialsMaster: master,
      cadGeometry: {
        source: 'LOCAL_OCR',
        fileName: 'drawing.png',
        family: 'PNG Drawing Image',
        lengthMm: null,
        widthMm: null,
        thicknessMm: null,
        detailNote: null,
      },
    });
    assert.equal(ocrSpec.source, 'LOCAL_OCR');
    assert.equal(ocrSpec.bomItems.length, 2);
    assert.equal(ocrSpec.bomItems[0].thicknessMm, 6);
    assert.equal(ocrSpec.bomItems[0].material, 'SS 304 Sheet');
    assert.equal(ocrSpec.bomItems[1].widthMm, 80);

    // 16) DXF TEXT/MTEXT annotations, ACIS SAT, PLY, glTF, GLB, 3MF
    const dxfWithNotes = [
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'MTEXT', '1', '{\\fArial;Material: SS 304\\PThickness: 5 mm}',
      '0', 'TEXT', '1', '%%c50 Shaft',
      '0', 'ENDSEC',
    ].join('\n');
    const dxfNotes = extractDxfAnnotations(dxfWithNotes);
    assert.ok(dxfNotes.includes('SS 304'));
    assert.ok(dxfNotes.includes('Ø50 Shaft'));

    const satBox = parseSatContent('point $-1 $-1 0 0 0\npoint $-1 $-1 210 115 9\n');
    assert.ok(satBox);
    assert.equal(satBox.lengthMm, 210);
    assert.equal(satBox.widthMm, 115);
    assert.equal(satBox.thicknessMm, 9);

    const plyBox = parsePlyContent('ply\nformat ascii 1.0\nelement vertex 2\nend_header\n0 0 0\n160 75 12\n');
    assert.ok(plyBox);
    assert.equal(plyBox.lengthMm, 160);
    assert.equal(plyBox.widthMm, 75);
    assert.equal(plyBox.thicknessMm, 12);

    const gltfJson = JSON.stringify({
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ min: [0, 0, 0], max: [0.5, 0.25, 0.02] }],
    });
    const gltfBox = parseGltfJson(gltfJson);
    assert.ok(gltfBox);
    assert.equal(gltfBox.lengthMm, 500);
    assert.equal(gltfBox.widthMm, 250);
    assert.equal(gltfBox.thicknessMm, 20);

    const jsonBytes = Buffer.from(gltfJson, 'utf8');
    const glb = new ArrayBuffer(20 + jsonBytes.length);
    const glbDv = new DataView(glb);
    glbDv.setUint32(0, 0x46546c67, true); // magic 'glTF'
    glbDv.setUint32(4, 2, true); // version
    glbDv.setUint32(8, glb.byteLength, true);
    glbDv.setUint32(12, jsonBytes.length, true);
    glbDv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    new Uint8Array(glb, 20).set(jsonBytes);
    const glbBox = parseGlbBuffer(new Uint8Array(glb));
    assert.ok(glbBox);
    assert.equal(glbBox.lengthMm, 500);

    const xml3mf = '<model unit="inch"><resources><object><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="5" z="1"/></vertices></mesh></object></resources></model>';
    const box3mf = parse3mfModelXml(xml3mf);
    assert.ok(box3mf);
    assert.equal(box3mf.lengthMm, 254);
    assert.equal(box3mf.widthMm, 127);
    assert.equal(box3mf.thicknessMm, 25.4);

    console.log('ALL RBAC, MASKING, UNIVERSAL CAD/DWG/PDF/OCR/3MF/GLTF TESTS PASSED!');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('RBAC test failed:', err);
  process.exit(1);
});
