export interface MaterialLookup {
  code: string;
  name: string;
  category: string;
  density: number;
  ratePerKg: number;
  scrapPct: number;
}

export interface ExtractedSpecResult {
  source: 'GEMINI_VISION' | 'TEXT_PARSER';
  confidence: 'COMPLETE' | 'PARTIAL' | 'NEEDS_REVIEW';
  dimensions: {
    shape: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE';
    lengthMm: number | null;
    widthMm: number | null;
    thicknessMm: number | null;
    outerDiameterMm: number | null;
    innerDiameterMm: number | null;
    toleranceMm: number | null;
  };
  materialName: string | null;
  materialMatchedCode: string | null;
  densityGcm3: number | null;
  ratePerKg: number | null;
  scrapPct: number | null;
  detectedQuantity: number | null;
  detectedProcesses: string[];
  bomItems: Array<{
    itemCode: string;
    description: string;
    material: string;
    lengthMm: number;
    widthMm: number;
    thicknessMm: number;
    qtyPerUnit: number;
    unitWeightKg: number;
    scrapPct: number;
  }>;
  estimatedMaterialCostPerUnit: number | null;
  summary: string;
  missingFields: string[];
  warnings: string[];
}

const KNOWN_DENSITIES: Array<{ pattern: RegExp; name: string; density: number; defaultScrap: number }> = [
  { pattern: /\bss\s*[-]?\s*316l?\b|\bstainless\s*316/i, name: 'SS 316', density: 8.0, defaultScrap: 8 },
  { pattern: /\bss\s*[-]?\s*304l?\b|\bstainless\s*304|\bstainless\s*steel/i, name: 'SS 304', density: 8.0, defaultScrap: 8 },
  { pattern: /\bal\s*[-]?\s*6061|\baluminium\s*6061|\baluminum\s*6061/i, name: 'Aluminium 6061-T6', density: 2.7, defaultScrap: 12 },
  { pattern: /\bal\s*[-]?\s*7075|\baluminium\s*7075|\baluminum\s*7075/i, name: 'Aluminium 7075-T6', density: 2.81, defaultScrap: 12 },
  { pattern: /\baluminium|\baluminum/i, name: 'Aluminium', density: 2.7, defaultScrap: 12 },
  { pattern: /\ben\s*[-]?\s*8\b/i, name: 'EN8 Alloy Steel', density: 7.85, defaultScrap: 10 },
  { pattern: /\ben\s*[-]?\s*24\b/i, name: 'EN24 Alloy Steel', density: 7.85, defaultScrap: 10 },
  { pattern: /\bis\s*2062|\bmild\s*steel|\bcarbon\s*steel|\be250|\bms\s+(?:plate|sheet|bar|rod|pipe|flat|bracket|steel|angle|channel)\b/i, name: 'IS 2062 Mild Steel', density: 7.85, defaultScrap: 6 },
  { pattern: /\bbrass|\bcuzn/i, name: 'Brass', density: 8.47, defaultScrap: 9 },
  { pattern: /\bcopper|\bcu\b/i, name: 'Copper', density: 8.96, defaultScrap: 8 },
  { pattern: /\bcast\s*iron|\bci\b/i, name: 'Cast Iron', density: 7.2, defaultScrap: 10 },
  { pattern: /\btitanium|\bti-6al-4v/i, name: 'Titanium', density: 4.43, defaultScrap: 15 },
];

const PROCESS_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\blaser(\s*cut(ting)?)?\b/i, label: 'Fiber Laser Cutting' },
  { pattern: /\bplasma\b/i, label: 'Plasma Cutting' },
  { pattern: /\bwaterjet\b/i, label: 'Waterjet Cutting' },
  { pattern: /\bbend(ing)?|\bpress\s*brake\b/i, label: 'CNC Press Brake Bending' },
  { pattern: /\bvmc\b|\b5[-\s]?axis\b|\bmill(ing)?\b/i, label: 'CNC / VMC Milling' },
  { pattern: /\bturn(ing)?|\blathe\b|\bcnc\s*turning\b/i, label: 'CNC Turning' },
  { pattern: /\bdrill(ing)?|\btap(ping)?|\bbor(e|ing)\b/i, label: 'Drilling & Tapping' },
  { pattern: /\bweld(ing)?|\btig\b|\bmig\b/i, label: 'Welding & Fabrication' },
  { pattern: /\bgrind(ing)?\b/i, label: 'Surface Grinding' },
  { pattern: /\bpowder\s*coat(ing)?\b/i, label: 'Powder Coating' },
  { pattern: /\banodiz(e|ing)\b/i, label: 'Anodizing' },
  { pattern: /\bheat\s*treat(ment)?|\bhardening\b/i, label: 'Heat Treatment' },
  { pattern: /\bhydro\s*test|\bpressure\s*test/i, label: 'Pressure / Hydro Testing' },
];

function toMm(val: number, unit?: string): number {
  const u = (unit ?? 'mm').toLowerCase();
  if (u === 'cm') return Number((val * 10).toFixed(3));
  if (u === 'm') return Number((val * 1000).toFixed(3));
  if (u === 'in' || u === 'inch' || u === 'inches' || u === '"') return Number((val * 25.4).toFixed(3));
  return Number(val.toFixed(3));
}

export function roundWeight(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function computePartWeightKg(params: {
  shape: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE';
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  outerDiameterMm: number | null;
  innerDiameterMm: number | null;
  densityGcm3: number;
}): number | null {
  const { shape, lengthMm, widthMm, thicknessMm, outerDiameterMm, innerDiameterMm, densityGcm3 } =
    params;
  if (shape === 'HOLLOW_TUBE' && outerDiameterMm && innerDiameterMm && lengthMm) {
    if (innerDiameterMm >= outerDiameterMm) return null;
    const outerR = outerDiameterMm / 20;
    const innerR = innerDiameterMm / 20;
    const volCm3 = Math.PI * (outerR * outerR - innerR * innerR) * (lengthMm / 10);
    return roundWeight((volCm3 * densityGcm3) / 1000);
  }
  if (shape === 'CYLINDRICAL' && outerDiameterMm && lengthMm) {
    const r = outerDiameterMm / 20;
    const volCm3 = Math.PI * r * r * (lengthMm / 10);
    return roundWeight((volCm3 * densityGcm3) / 1000);
  }
  if (lengthMm && widthMm && thicknessMm) {
    const volCm3 = (lengthMm / 10) * (widthMm / 10) * (thicknessMm / 10);
    return roundWeight((volCm3 * densityGcm3) / 1000);
  }
  return null;
}

export function matchMaterialFromText(
  text: string,
  materialsMaster: MaterialLookup[]
): {
  name: string | null;
  code: string | null;
  density: number | null;
  ratePerKg: number | null;
  scrapPct: number | null;
} {
  const lower = text.toLowerCase();

  // 1. Prefer exact matches from the workspace's Materials Master
  for (const m of materialsMaster) {
    const codeNorm = m.code.toLowerCase();
    const nameNorm = m.name.toLowerCase();
    if (
      (codeNorm.length >= 3 && lower.includes(codeNorm)) ||
      (nameNorm.length >= 3 && lower.includes(nameNorm))
    ) {
      return {
        name: m.name,
        code: m.code,
        density: m.density,
        ratePerKg: m.ratePerKg,
        scrapPct: m.scrapPct,
      };
    }
  }

  // 2. Fallback to known alloy name patterns (ratePerKg stays null so user knows to add it!)
  for (const k of KNOWN_DENSITIES) {
    if (k.pattern.test(text)) {
      const masterMatch = materialsMaster.find((m) => k.pattern.test(`${m.code} ${m.name}`));
      return {
        name: masterMatch?.name ?? k.name,
        code: masterMatch?.code ?? null,
        density: masterMatch?.density ?? k.density,
        ratePerKg: masterMatch?.ratePerKg ?? null,
        scrapPct: masterMatch?.scrapPct ?? k.defaultScrap,
      };
    }
  }

  return { name: null, code: null, density: null, ratePerKg: null, scrapPct: null };
}

export function extractSpecsFromText(input: {
  title: string;
  drawingName?: string | null;
  description?: string | null;
  drawingText?: string | null;
  enquiryQuantity: number;
  materialsMaster: MaterialLookup[];
  hasUnparsedImage?: boolean;
}): ExtractedSpecResult {
  const combined = [input.title, input.drawingName ?? '', input.description ?? '', input.drawingText ?? '']
    .join('\n')
    .trim();

  const missingFields: string[] = [];
  const warnings: string[] = [];

  if (input.hasUnparsedImage && !(input.drawingText ?? '').trim()) {
    warnings.push(
      'An image/drawing file was attached without readable OCR text. Paste title-block notes or configure GEMINI_API_KEY in server/.env for automatic vision extraction. No dimensions were guessed.'
    );
  }

  // 1. Extract Dimensions strictly from text
  let shape: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE' = 'RECTANGULAR';
  let lengthMm: number | null = null;
  let widthMm: number | null = null;
  let thicknessMm: number | null = null;
  let outerDiameterMm: number | null = null;
  let innerDiameterMm: number | null = null;

  // Hollow tube: OD 120 ID 80 L 200
  const odMatch = combined.match(/\bOD\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const idMatch = combined.match(/\bID\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const diaMatch = combined.match(/(?:Ø|⌀|\bdia(?:meter)?\b)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const lLabel = combined.match(/\b(?:L|len(?:gth)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const wLabel = combined.match(/\b(?:W|width)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const tLabel = combined.match(
    /\b(?:T|H|thick(?:ness)?|height)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  // Triple product: 320 x 185 x 5 mm
  const triple = combined.match(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  // Cylinder product: Ø100 x 25 mm
  const cylPair = combined.match(
    /(?:Ø|⌀|\bdia(?:meter)?\b|\bOD\b)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  if (odMatch && idMatch && lLabel) {
    shape = 'HOLLOW_TUBE';
    outerDiameterMm = toMm(Number(odMatch[1]), odMatch[2]);
    innerDiameterMm = toMm(Number(idMatch[1]), idMatch[2]);
    lengthMm = toMm(Number(lLabel[1]), lLabel[2]);
    if (innerDiameterMm >= outerDiameterMm) {
      warnings.push(
        `Invalid tube dimensions: ID (${innerDiameterMm}mm) must be smaller than OD (${outerDiameterMm}mm).`
      );
    }
  } else if (cylPair) {
    shape = 'CYLINDRICAL';
    outerDiameterMm = toMm(Number(cylPair[1]), cylPair[2]);
    lengthMm = toMm(Number(cylPair[3]), cylPair[4]);
  } else if (diaMatch && lLabel) {
    shape = 'CYLINDRICAL';
    outerDiameterMm = toMm(Number(diaMatch[1]), diaMatch[2]);
    lengthMm = toMm(Number(lLabel[1]), lLabel[2]);
  } else if (triple) {
    shape = 'RECTANGULAR';
    const sharedUnit = triple[6] || triple[4] || triple[2] || 'mm';
    lengthMm = toMm(Number(triple[1]), triple[2] || sharedUnit);
    widthMm = toMm(Number(triple[3]), triple[4] || sharedUnit);
    thicknessMm = toMm(Number(triple[5]), triple[6] || sharedUnit);
  } else if (lLabel && wLabel && tLabel) {
    shape = 'RECTANGULAR';
    lengthMm = toMm(Number(lLabel[1]), lLabel[2]);
    widthMm = toMm(Number(wLabel[1]), wLabel[2]);
    thicknessMm = toMm(Number(tLabel[1]), tLabel[2]);
  }

  // Extract tolerance: ±0.05 mm or +/- 0.1mm
  let toleranceMm: number | null = null;
  const tolMatch = combined.match(/(?:±|\+\/-|\btol(?:erance)?\s*[:=]?)\s*(\d+(?:\.\d+)?)\s*(mm)?/i);
  if (tolMatch) {
    toleranceMm = Number(tolMatch[1]);
  }

  // 2. Match material against Materials Master
  const mat = matchMaterialFromText(combined, input.materialsMaster);

  // 3. Extract quantity mentioned in drawing/description & cross-check
  let detectedQuantity: number | null = null;
  const qtyMatch = combined.match(
    /(?:\bqty\b|\bquantity\b)\s*[:=]?\s*(\d+)|(\d+)\s*(?:pcs|nos|units|pieces)\b/i
  );
  if (qtyMatch) {
    detectedQuantity = Number(qtyMatch[1] || qtyMatch[2]);
    if (detectedQuantity > 0 && detectedQuantity !== input.enquiryQuantity) {
      warnings.push(
        `Quantity mismatch: drawing/description states ${detectedQuantity} pcs, but enquiry order quantity is ${input.enquiryQuantity}. Please reconcile before issuing quotation.`
      );
    }
  }

  // 4. Detect manufacturing processes
  const detectedProcesses = PROCESS_KEYWORDS.filter((p) => p.pattern.test(combined)).map(
    (p) => p.label
  );

  // 5. Compute exact physics-based weight & material cost only when real inputs exist
  const hasDims =
    (shape === 'RECTANGULAR' && lengthMm && widthMm && thicknessMm) ||
    (shape === 'CYLINDRICAL' && outerDiameterMm && lengthMm) ||
    (shape === 'HOLLOW_TUBE' && outerDiameterMm && innerDiameterMm && lengthMm);

  if (!hasDims) {
    missingFields.push('Dimensions (e.g. "320 x 185 x 5 mm" or "OD 100 x 45 mm")');
  }
  if (!mat.name) {
    missingFields.push('Material grade (e.g. "SS 304", "AL6061-T6", "MS", "EN8", "Brass")');
  } else if (mat.ratePerKg === null) {
    warnings.push(
      `Detected material "${mat.name}" was not found in Materials Master with a ₹/kg rate. Add its rate in Materials Master to auto-calculate exact material cost.`
    );
  }

  let unitWeightKg: number | null = null;
  let estimatedMaterialCostPerUnit: number | null = null;
  if (hasDims && mat.density !== null) {
    unitWeightKg = computePartWeightKg({
      shape,
      lengthMm,
      widthMm,
      thicknessMm,
      outerDiameterMm,
      innerDiameterMm,
      densityGcm3: mat.density,
    });
    if (unitWeightKg !== null && mat.ratePerKg !== null && mat.scrapPct !== null) {
      const grossWeight = unitWeightKg * (1 + mat.scrapPct / 100);
      estimatedMaterialCostPerUnit = Math.round(grossWeight * mat.ratePerKg * 100) / 100;
    }
  }

  const bomItems =
    hasDims || mat.name
      ? [
          {
            itemCode: 'BOM-01',
            description: input.title,
            material: mat.name ?? 'UNSPECIFIED (Verify)',
            lengthMm: lengthMm ?? 0,
            widthMm: shape === 'RECTANGULAR' ? (widthMm ?? 0) : (outerDiameterMm ?? 0),
            thicknessMm: shape === 'RECTANGULAR' ? (thicknessMm ?? 0) : (innerDiameterMm ?? 0),
            qtyPerUnit: 1,
            unitWeightKg: unitWeightKg ?? 0,
            scrapPct: mat.scrapPct ?? 0,
          },
        ]
      : [];

  const confidence: ExtractedSpecResult['confidence'] =
    missingFields.length === 0 && warnings.length === 0
      ? 'COMPLETE'
      : hasDims || mat.name
        ? 'PARTIAL'
        : 'NEEDS_REVIEW';

  const dimLabel =
    shape === 'HOLLOW_TUBE' && outerDiameterMm && innerDiameterMm && lengthMm
      ? `OD ${outerDiameterMm}mm / ID ${innerDiameterMm}mm × L ${lengthMm}mm`
      : shape === 'CYLINDRICAL' && outerDiameterMm && lengthMm
        ? `Ø${outerDiameterMm}mm × L ${lengthMm}mm`
        : lengthMm && widthMm && thicknessMm
          ? `${lengthMm}×${widthMm}×${thicknessMm}mm`
          : 'dimensions not detected';

  const summaryParts = [
    `Parsed ${input.drawingName || 'description'}: ${dimLabel}`,
    mat.name ? `Material: ${mat.name}${mat.code ? ` (${mat.code})` : ''}` : 'Material: missing',
    unitWeightKg !== null ? `Net weight: ${unitWeightKg} kg/unit` : 'Weight: pending dims/material',
    toleranceMm !== null ? `Tol: ±${toleranceMm}mm` : null,
    detectedProcesses.length > 0 ? `Processes: ${detectedProcesses.join(', ')}` : null,
  ].filter(Boolean);

  return {
    source: 'TEXT_PARSER',
    confidence,
    dimensions: {
      shape,
      lengthMm,
      widthMm,
      thicknessMm,
      outerDiameterMm,
      innerDiameterMm,
      toleranceMm,
    },
    materialName: mat.name,
    materialMatchedCode: mat.code,
    densityGcm3: mat.density,
    ratePerKg: mat.ratePerKg,
    scrapPct: mat.scrapPct,
    detectedQuantity,
    detectedProcesses,
    bomItems,
    estimatedMaterialCostPerUnit,
    summary: summaryParts.join(' • '),
    missingFields,
    warnings,
  };
}

export interface QuotationValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateQuotationData(input: {
  partNumber?: string | null;
  quantity: number;
  finalUnitPrice: number | null;
  finalTotalPrice: number | null;
  gstPct: number;
  customerEmail?: string | null;
  bomCount: number;
  aiExtracted: boolean;
  notesAndDrawingText?: string;
}): QuotationValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    errors.push('Order quantity must be a positive whole number.');
  }
  if (input.finalUnitPrice === null || !Number.isFinite(input.finalUnitPrice) || input.finalUnitPrice <= 0) {
    errors.push(
      'Unit selling price must be greater than ₹0. Complete Step 7 costing before generating a quotation.'
    );
  }
  if (
    input.finalUnitPrice !== null &&
    (input.finalTotalPrice === null ||
      !Number.isFinite(input.finalTotalPrice) ||
      Math.abs(input.finalUnitPrice * input.quantity - input.finalTotalPrice) > 1)
  ) {
    errors.push(
      `Arithmetic mismatch: Unit Price (₹${input.finalUnitPrice}) × Qty (${input.quantity}) does not equal Subtotal (₹${input.finalTotalPrice ?? 0}). Re-save Step 7 costing.`
    );
  }
  if (!Number.isFinite(input.gstPct) || input.gstPct < 0 || input.gstPct > 50) {
    errors.push('Invalid GST percentage configured in Company Settings.');
  }
  if (!input.customerEmail || !input.customerEmail.includes('@')) {
    errors.push('Customer email address is missing or invalid.');
  }

  if (!input.partNumber || !input.partNumber.trim()) {
    warnings.push('Part number is blank — add a drawing/part number for unambiguous quotations.');
  }
  if (!input.aiExtracted && input.bomCount === 0) {
    warnings.push('No drawing/description extraction or BOM line items verified yet.');
  }

  // Cross-check quantity against notes if explicitly written
  const text = input.notesAndDrawingText ?? '';
  const qtyMatch = text.match(/(?:\bqty\b|\bquantity\b)\s*[:=]?\s*(\d+)|(\d+)\s*(?:pcs|nos|units|pieces)\b/i);
  if (qtyMatch) {
    const mentionedQty = Number(qtyMatch[1] || qtyMatch[2]);
    if (mentionedQty > 0 && mentionedQty !== input.quantity) {
      warnings.push(
        `Drawing/description mentions ${mentionedQty} pcs, while enquiry quantity is ${input.quantity}.`
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}
