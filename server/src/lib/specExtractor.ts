export interface MaterialLookup {
  code: string;
  name: string;
  category: string;
  density: number;
  ratePerKg: number;
  scrapPct: number;
}

export interface BomDraftItem {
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

export interface MaterialRequirementRow {
  material: string;
  materialCode: string | null;
  lineCount: number;
  totalPieces: number;
  netWeightKg: number;
  scrapWeightKg: number;
  grossWeightKg: number;
  ratePerKg: number | null;
  totalCost: number | null;
}

export type ExtractionSource =
  | 'GEMINI_VISION'
  | 'LOCAL_OCR'
  | 'PDF_PARSER'
  | 'TEXT_PARSER'
  | 'DWG_PARSER'
  | 'DXF_PARSER'
  | 'STEP_PARSER'
  | 'IGES_PARSER'
  | 'STL_PARSER'
  | 'OBJ_PARSER'
  | 'SVG_PARSER'
  | 'THREE_MF_PARSER'
  | 'GLTF_PARSER'
  | 'PLY_PARSER'
  | 'SAT_PARSER'
  | 'EXCEL_PARSER'
  | 'DOCX_PARSER'
  | 'ZIP_ARCHIVE'
  | 'CAD_BINARY';

export interface CadFileInfo {
  extension: string;
  family: string;
  category:
    | 'OPEN_CAD_2D'
    | 'OPEN_CAD_3D'
    | 'MESH_3D'
    | 'PROPRIETARY_CAD'
    | 'VECTOR_DRAWING'
    | 'IMAGE'
    | 'PDF'
    | 'SPREADSHEET_OR_TEXT'
    | 'ARCHIVE'
    | 'OTHER';
  supportsLocalGeometry: boolean;
  supportsVision: boolean;
  note: string;
}

export interface CadGeometryHint {
  source: ExtractionSource;
  fileName: string;
  family: string;
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  unitLabel?: string | null;
  partNames?: string[];
  detailNote?: string | null;
  fileSizeBytes?: number | null;
}

export interface ExtractedSpecResult {
  source: ExtractionSource;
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
  bomItems: BomDraftItem[];
  materialSummary: MaterialRequirementRow[];
  estimatedMaterialCostPerUnit: number | null;
  estimatedTotalMaterialCost: number | null;
  summary: string;
  missingFields: string[];
  warnings: string[];
}

const KNOWN_DENSITIES: Array<{ pattern: RegExp; name: string; density: number; defaultScrap: number }> = [
  { pattern: /\b(?:s\.?\s*s\.?|aisi|sus)\s*[-]?\s*316l?\b|\bstainless\s*(?:steel\s*)?316/i, name: 'SS 316', density: 8.0, defaultScrap: 8 },
  { pattern: /\b(?:s\.?\s*s\.?|aisi|sus)\s*[-]?\s*304l?\b|\bstainless\s*(?:steel\s*)?304|\bstainless\s*steel/i, name: 'SS 304', density: 8.0, defaultScrap: 8 },
  { pattern: /\b(?:al\.?|alum(?:inium|inum)?)\s*[-]?\s*6061|\b6061\s*[-]?\s*t6\b/i, name: 'Aluminium 6061-T6', density: 2.7, defaultScrap: 12 },
  { pattern: /\b(?:al\.?|alum(?:inium|inum)?)\s*[-]?\s*7075|\b7075\s*[-]?\s*t6\b/i, name: 'Aluminium 7075-T6', density: 2.81, defaultScrap: 12 },
  { pattern: /\baluminium|\baluminum|\bal\s+sheet|\bal\s+plate/i, name: 'Aluminium', density: 2.7, defaultScrap: 12 },
  { pattern: /\ben\s*[-]?\s*8\b/i, name: 'EN8 Alloy Steel', density: 7.85, defaultScrap: 10 },
  { pattern: /\ben\s*[-]?\s*24\b/i, name: 'EN24 Alloy Steel', density: 7.85, defaultScrap: 10 },
  {
    pattern:
      /\bis\s*2062|\bmild\s*steel|\bcarbon\s*steel|\be250|\bastm\s*a36|\bm\.?\s*s\.?\s*(?:plate|sheet|bar|rod|pipe|flat|bracket|steel|angle|channel)\b|\bms\s*[-:]?\s*(?:hr|cr)\b/i,
    name: 'IS 2062 Mild Steel',
    density: 7.85,
    defaultScrap: 6,
  },
  { pattern: /\bbrass|\bcuzn/i, name: 'Brass', density: 8.47, defaultScrap: 9 },
  { pattern: /\bcopper|\bcu\b/i, name: 'Copper', density: 8.96, defaultScrap: 8 },
  { pattern: /\bcast\s*iron|\bci\b|\bfg\s*260/i, name: 'Cast Iron', density: 7.2, defaultScrap: 10 },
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

const DWG_VERSIONS: Record<string, string> = {
  AC1032: 'AutoCAD 2018–2026',
  AC1027: 'AutoCAD 2013–2017',
  AC1024: 'AutoCAD 2010–2012',
  AC1021: 'AutoCAD 2007–2009',
  AC1018: 'AutoCAD 2004–2006',
  AC1015: 'AutoCAD 2000–2002',
  AC1014: 'AutoCAD R14',
  AC1012: 'AutoCAD R13',
  AC1009: 'AutoCAD R11/R12',
  AC1006: 'AutoCAD R10',
};

export function classifyCadFile(fileName: string): CadFileInfo {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot + 1) : '';

  const map: Record<string, Omit<CadFileInfo, 'extension'>> = {
    dxf: {
      family: 'AutoCAD DXF',
      category: 'OPEN_CAD_2D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Open ASCII CAD drawing — bounding-box dimensions are extracted automatically.',
    },
    dwg: {
      family: 'AutoCAD DWG',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary binary AutoCAD format — version metadata is detected automatically. For auto-dimensioning, also export as DXF/STEP or PDF/PNG, or paste title-block notes.',
    },
    dwt: {
      family: 'AutoCAD Template (DWT)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Binary AutoCAD template file attached. Export DXF/STEP/PDF or paste dimensions to auto-build BOM.',
    },
    dwf: {
      family: 'Autodesk DWF',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Autodesk Design Web Format attached. Export DXF/STEP/PDF or paste dimensions to auto-build BOM.',
    },
    dwfx: {
      family: 'Autodesk DWFx',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Autodesk DWFx package attached. Export DXF/STEP/PDF or paste dimensions to auto-build BOM.',
    },
    dws: {
      family: 'AutoCAD Standards (DWS)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'AutoCAD Standards file attached.',
    },
    step: {
      family: 'STEP (ISO 10303-21)',
      category: 'OPEN_CAD_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Open 3D CAD format — bounding box, units, and assembly part names are extracted automatically.',
    },
    stp: {
      family: 'STEP (ISO 10303-21)',
      category: 'OPEN_CAD_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Open 3D CAD format — bounding box, units, and assembly part names are extracted automatically.',
    },
    iges: {
      family: 'IGES',
      category: 'OPEN_CAD_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Open 3D CAD format — units and entity coordinate bounds are extracted automatically.',
    },
    igs: {
      family: 'IGES',
      category: 'OPEN_CAD_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Open 3D CAD format — units and entity coordinate bounds are extracted automatically.',
    },
    stl: {
      family: 'STL 3D Mesh',
      category: 'MESH_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'ASCII & Binary STL supported — 3D bounding box is computed directly from triangle vertices.',
    },
    obj: {
      family: 'Wavefront OBJ 3D Mesh',
      category: 'MESH_3D',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: 'Wavefront OBJ — 3D bounding box is computed directly from vertex records.',
    },
    '3mf': {
      family: '3MF Additive Manufacturing Model',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: '3MF archive attached. Export STL/STEP or paste dimensions for automatic BOM calculation.',
    },
    svg: {
      family: 'SVG Vector Drawing',
      category: 'VECTOR_DRAWING',
      supportsLocalGeometry: true,
      supportsVision: false,
      note: '2D vector drawing — width/height bounds are extracted automatically.',
    },
    sldprt: {
      family: 'SolidWorks Part (SLDPRT)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary SolidWorks binary attached. Export STEP/DXF/STL or PDF/PNG to auto-read dimensions.',
    },
    sldasm: {
      family: 'SolidWorks Assembly (SLDASM)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary SolidWorks assembly attached. Export STEP or paste BOM notes for auto-calculation.',
    },
    slddrw: {
      family: 'SolidWorks Drawing (SLDDRW)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary SolidWorks drawing attached. Export PDF/PNG/DXF for automatic spec extraction.',
    },
    ipt: {
      family: 'Autodesk Inventor Part (IPT)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary Inventor part attached. Export STEP/STL/DXF for automatic bounding-box extraction.',
    },
    iam: {
      family: 'Autodesk Inventor Assembly (IAM)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary Inventor assembly attached. Export STEP or paste BOM notes.',
    },
    idw: {
      family: 'Autodesk Inventor Drawing (IDW)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary Inventor drawing attached. Export PDF/DXF/PNG for automatic extraction.',
    },
    catpart: {
      family: 'CATIA Part (CATPart)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary CATIA file attached. Export STEP/IGES/STL for automatic geometry reading.',
    },
    catproduct: {
      family: 'CATIA Assembly (CATProduct)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary CATIA assembly attached. Export STEP/IGES or paste BOM lines.',
    },
    prt: {
      family: 'Siemens NX / Creo Part (PRT)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary CAD part attached. Export STEP/IGES/DXF/STL for automatic geometry reading.',
    },
    asm: {
      family: 'PTC Creo / Solid Edge Assembly (ASM)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Proprietary CAD assembly attached. Export STEP/IGES or paste BOM lines.',
    },
    x_t: {
      family: 'Parasolid Transmit (X_T)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Parasolid file attached. Export STEP/IGES/STL or paste dimensions to auto-build BOM.',
    },
    x_b: {
      family: 'Parasolid Binary (X_B)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Parasolid binary file attached. Export STEP/IGES/STL or paste dimensions.',
    },
    sat: {
      family: 'ACIS Solid (SAT)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'ACIS solid file attached. Export STEP/IGES/STL or paste dimensions.',
    },
    f3d: {
      family: 'Autodesk Fusion 360 (F3D)',
      category: 'PROPRIETARY_CAD',
      supportsLocalGeometry: false,
      supportsVision: false,
      note: 'Fusion 360 archive attached. Export STEP/DXF/STL for automatic dimension detection.',
    },
    pdf: {
      family: 'PDF Engineering Drawing',
      category: 'PDF',
      supportsLocalGeometry: false,
      supportsVision: true,
      note: 'PDF drawing attached for Vision AI extraction (or paste title-block text).',
    },
    png: { family: 'PNG Drawing Image', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: true, note: 'Image attached for Vision AI extraction.' },
    jpg: { family: 'JPEG Drawing Image', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: true, note: 'Image attached for Vision AI extraction.' },
    jpeg: { family: 'JPEG Drawing Image', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: true, note: 'Image attached for Vision AI extraction.' },
    webp: { family: 'WebP Drawing Image', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: true, note: 'Image attached for Vision AI extraction.' },
    tif: { family: 'TIFF Scanned Drawing', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: false, note: 'TIFF drawing attached. Convert to PNG/PDF for Vision AI or paste title-block text.' },
    tiff: { family: 'TIFF Scanned Drawing', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: false, note: 'TIFF drawing attached. Convert to PNG/PDF for Vision AI or paste title-block text.' },
    bmp: { family: 'BMP Drawing Image', category: 'IMAGE', supportsLocalGeometry: false, supportsVision: true, note: 'Image attached for Vision AI extraction.' },
    txt: { family: 'Plain Text Specification', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: true, supportsVision: false, note: 'Text specs parsed line-by-line into BOM items.' },
    csv: { family: 'CSV BOM / Spec Sheet', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: true, supportsVision: false, note: 'CSV rows scanned for component dimensions & materials.' },
    md: { family: 'Markdown Specification', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: true, supportsVision: false, note: 'Markdown notes parsed for dimensions & materials.' },
    json: { family: 'JSON Specification', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: true, supportsVision: false, note: 'JSON content scanned for dimensions & materials.' },
    xlsx: { family: 'Excel Workbook (XLSX)', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: false, supportsVision: false, note: 'Excel file attached. Export as CSV for instant multi-row BOM import, or paste rows below.' },
    xls: { family: 'Excel Spreadsheet (XLS)', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: false, supportsVision: false, note: 'Excel file attached. Export as CSV for instant multi-row BOM import, or paste rows below.' },
    doc: { family: 'Word Document (DOC)', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: false, supportsVision: false, note: 'Word document attached. Paste specification text below to extract dimensions.' },
    docx: { family: 'Word Document (DOCX)', category: 'SPREADSHEET_OR_TEXT', supportsLocalGeometry: false, supportsVision: false, note: 'Word document attached. Paste specification text below to extract dimensions.' },
    zip: { family: 'ZIP Drawing Package', category: 'ARCHIVE', supportsLocalGeometry: false, supportsVision: false, note: 'Archive package attached. Upload individual DXF/STEP/STL/PDF files to auto-extract dimensions.' },
    rar: { family: 'RAR Archive Package', category: 'ARCHIVE', supportsLocalGeometry: false, supportsVision: false, note: 'Archive package attached. Upload individual DXF/STEP/STL/PDF files to auto-extract dimensions.' },
    '7z': { family: '7-Zip Archive Package', category: 'ARCHIVE', supportsLocalGeometry: false, supportsVision: false, note: 'Archive package attached. Upload individual DXF/STEP/STL/PDF files to auto-extract dimensions.' },
  };

  if (map[ext]) return { extension: ext, ...map[ext] };
  return {
    extension: ext || 'file',
    family: ext ? `${ext.toUpperCase()} Engineering File` : 'Attached File',
    category: 'OTHER',
    supportsLocalGeometry: false,
    supportsVision: false,
    note: 'File attached to enquiry. Paste dimensions/material notes or upload DXF/STEP/STL/IGES/OBJ/PDF for automatic extraction.',
  };
}

export function detectDwgVersion(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 6) return null;
  let sig = '';
  for (let i = 0; i < 6; i++) sig += String.fromCharCode(bytes[i]);
  if (!/^AC\d{4}$/.test(sig)) return null;
  return `${DWG_VERSIONS[sig] ?? 'AutoCAD DWG'} (${sig})`;
}

/**
 * Lightweight zero-dependency text extractor for uncompressed CAD/vector PDF title-block strings.
 * Extracts literal PDF strings inside parentheses only — never fabricates missing data.
 */
export function extractTextFromPdfBuffer(bytes: Uint8Array): string {
  const maxBytes = Math.min(bytes.byteLength, 5 * 1024 * 1024);
  let latin = '';
  for (let i = 0; i < maxBytes; i++) {
    latin += String.fromCharCode(bytes[i]);
  }
  const chunks: string[] = [];
  let inParen = false;
  let escaped = false;
  let depth = 0;
  let cur = '';
  for (let i = 0; i < latin.length; i++) {
    const ch = latin[i];
    if (!inParen) {
      if (ch === '(') {
        inParen = true;
        depth = 1;
        cur = '';
      }
      continue;
    }
    if (escaped) {
      if (ch === 'n') cur += '\n';
      else if (ch === 'r') cur += '\n';
      else if (ch === 't') cur += ' ';
      else cur += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '(') {
      depth++;
      cur += ch;
      continue;
    }
    if (ch === ')') {
      depth--;
      if (depth === 0) {
        inParen = false;
        const cleaned = cur.replace(/[^\x20-\x7E\n°±Ø]/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleaned.length >= 2 && /[A-Za-z0-9]/.test(cleaned)) {
          chunks.push(cleaned);
        }
      } else {
        cur += ch;
      }
      continue;
    }
    cur += ch;
  }
  const joined = chunks.join('\n');
  // Only return PDF text if it actually looks like engineering content (avoids metadata noise)
  const hasUsefulHint =
    /\d+(?:\.\d+)?\s*[x×*]\s*\d+(?:\.\d+)?/i.test(joined) ||
    /\b(?:OD|ID|qty|quantity|mm|SS\s*304|SS\s*316|AL\s*6061|MS\s+plate|IS\s*2062|EN8|EN24|brass|copper)\b/i.test(
      joined
    );
  return hasUsefulHint ? joined.slice(0, 12000) : '';
}

/**
 * Conservative scanner for binary CAD files (e.g. DWG, SLDPRT, IPT):
 * returns ONLY unambiguous, explicitly-unit-tagged dimension/material strings embedded in ASCII/UTF-16 metadata.
 */
export function extractVerifiedHintsFromBinary(bytes: Uint8Array): string {
  const maxBytes = Math.min(bytes.byteLength, 2 * 1024 * 1024);
  let asciiRuns = '';
  let run = '';
  for (let i = 0; i < maxBytes; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      run += String.fromCharCode(b);
    } else if (b === 0 && run.length > 0) {
      // Allow UTF-16LE spacing between ASCII chars without breaking the token
      continue;
    } else {
      if (run.length >= 6) asciiRuns += `${run}\n`;
      run = '';
    }
  }
  if (run.length >= 6) asciiRuns += `${run}\n`;

  const matchedLines: string[] = [];
  const strictDimWithUnit =
    /\d+(?:\.\d+)?\s*(?:mm|cm|in|inch)?\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|in|inch)?\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|in|inch)\b/i;
  const strictTubeWithUnit =
    /\bOD\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|in)?\s+ID\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|in)?\s+L\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|in)\b/i;

  for (const line of asciiRuns.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length > 180) continue;
    if (strictDimWithUnit.test(trimmed) || strictTubeWithUnit.test(trimmed)) {
      if (!matchedLines.includes(trimmed)) matchedLines.push(trimmed);
      if (matchedLines.length >= 20) break;
    }
  }
  return matchedLines.join('\n');
}

function finalizeBox(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  scaleToMm = 1
): { lengthMm: number; widthMm: number; thicknessMm: number | null } | null {
  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxY) ||
    !Number.isFinite(minZ) ||
    !Number.isFinite(maxZ)
  ) {
    return null;
  }
  const dims = [
    Math.abs(maxX - minX) * scaleToMm,
    Math.abs(maxY - minY) * scaleToMm,
    Math.abs(maxZ - minZ) * scaleToMm,
  ].sort((a, b) => b - a);
  if (dims[0] <= 0 || dims[1] <= 0) return null;
  return {
    lengthMm: Number(dims[0].toFixed(2)),
    widthMm: Number(dims[1].toFixed(2)),
    thicknessMm: dims[2] > 0.0001 ? Number(dims[2].toFixed(2)) : null,
  };
}

/**
 * Parse bounding-box extents directly from ASCII DXF files ($EXTMIN / $EXTMAX or ENTITIES fallback).
 */
export function parseDxfBoundingBox(dxfContent: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
} | null {
  const lines = dxfContent.split(/\r?\n/).map((l) => l.trim());
  const readPoint = (marker: string): [number, number, number] | null => {
    const idx = lines.indexOf(marker);
    if (idx === -1) return null;
    let x: number | null = null;
    let y: number | null = null;
    let z: number | null = null;
    for (let i = idx + 1; i + 1 < Math.min(idx + 12, lines.length); i += 2) {
      const code = lines[i];
      if (code === '9' || code === '0') break;
      const val = Number(lines[i + 1]);
      if (!Number.isFinite(val)) continue;
      if (code === '10') x = val;
      if (code === '20') y = val;
      if (code === '30') z = val;
    }
    if (x === null || y === null) return null;
    if (Math.abs(x) > 1e12 || Math.abs(y) > 1e12) return null;
    return [x, y, z !== null && Math.abs(z) <= 1e12 ? z : 0];
  };

  const minPt = readPoint('$EXTMIN');
  const maxPt = readPoint('$EXTMAX');
  if (minPt && maxPt) {
    const box = finalizeBox(minPt[0], maxPt[0], minPt[1], maxPt[1], minPt[2], maxPt[2], 1);
    if (box) return box;
  }

  // Fallback: scan ENTITIES section coordinates if $EXTMIN/$EXTMAX are missing or sentinel
  const entStart = lines.findIndex((l) => l === 'ENTITIES');
  if (entStart === -1) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;
  let inGeomEntity = false;
  let lastX = 0;
  let lastY = 0;
  let entityType = '';

  for (let i = entStart + 1; i + 1 < lines.length; i += 2) {
    const code = lines[i];
    const rawVal = lines[i + 1];
    if (code === '0') {
      entityType = rawVal.toUpperCase();
      if (entityType === 'ENDSEC' || entityType === 'EOF') break;
      inGeomEntity = ['LINE', 'LWPOLYLINE', 'POLYLINE', 'VERTEX', 'CIRCLE', 'ARC', 'POINT', '3DFACE'].includes(
        entityType
      );
      continue;
    }
    if (!inGeomEntity) continue;
    const val = Number(rawVal);
    if (!Number.isFinite(val) || Math.abs(val) > 1e12) continue;
    if (code === '10' || code === '11') {
      lastX = val;
      minX = Math.min(minX, val);
      maxX = Math.max(maxX, val);
      count++;
    } else if (code === '20' || code === '21') {
      lastY = val;
      minY = Math.min(minY, val);
      maxY = Math.max(maxY, val);
    } else if (code === '30' || code === '31') {
      minZ = Math.min(minZ, val);
      maxZ = Math.max(maxZ, val);
    } else if (code === '40' && (entityType === 'CIRCLE' || entityType === 'ARC') && val > 0) {
      minX = Math.min(minX, lastX - val);
      maxX = Math.max(maxX, lastX + val);
      minY = Math.min(minY, lastY - val);
      maxY = Math.max(maxY, lastY + val);
    }
  }
  if (count === 0) return null;
  if (!Number.isFinite(minZ)) {
    minZ = 0;
    maxZ = 0;
  }
  return finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
}

/**
 * Parse STEP (ISO 10303-21) ASCII files: extracts CARTESIAN_POINT bounding box, unit scale, and PRODUCT names.
 */
export function parseStepContent(stepContent: string): {
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  unitLabel: string;
  productNames: string[];
  pointCount: number;
} | null {
  if (!stepContent.includes('ISO-10303-21') && !stepContent.includes('CARTESIAN_POINT')) {
    return null;
  }
  let scaleToMm = 1;
  let unitLabel = 'mm';
  if (/CONVERSION_BASED_UNIT\s*\(\s*'INCH'/i.test(stepContent)) {
    scaleToMm = 25.4;
    unitLabel = 'inch → mm';
  } else if (/SI_UNIT\s*\(\s*\.CENTI\.\s*,\s*\.METRE\.\s*\)/i.test(stepContent)) {
    scaleToMm = 10;
    unitLabel = 'cm → mm';
  } else if (
    !/SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)/i.test(stepContent) &&
    /LENGTH_UNIT\s*\(\s*\)\s*SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.\s*\)|SI_UNIT\s*\(\s*\$\s*,\s*\.METRE\.\s*\)\s*LENGTH_UNIT/i.test(
      stepContent
    )
  ) {
    scaleToMm = 1000;
    unitLabel = 'm → mm';
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let pointCount = 0;

  const ptRegex =
    /CARTESIAN_POINT\s*\(\s*'[^']*'\s*,\s*\(\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*\)\s*\)/gi;
  let m: RegExpExecArray | null;
  while ((m = ptRegex.exec(stepContent)) !== null) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    const z = Number(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    pointCount++;
  }

  const productSet = new Set<string>();
  const prodRegex = /PRODUCT\s*\(\s*'([^']*)'\s*,\s*'([^']*)'/gi;
  let pm: RegExpExecArray | null;
  while ((pm = prodRegex.exec(stepContent)) !== null) {
    const name = (pm[2] || pm[1] || '').trim();
    if (name && name.toLowerCase() !== 'none' && productSet.size < 25) {
      productSet.add(name);
    }
  }

  const box = pointCount > 0 ? finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, scaleToMm) : null;
  if (!box && productSet.size === 0) return null;

  return {
    lengthMm: box?.lengthMm ?? null,
    widthMm: box?.widthMm ?? null,
    thicknessMm: box?.thicknessMm ?? null,
    unitLabel,
    productNames: Array.from(productSet),
    pointCount,
  };
}

/**
 * Parse IGES (.igs/.iges) ASCII files: reads unit code from Global section and bounds from line/point records.
 */
export function parseIgesContent(igesContent: string): {
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  unitLabel: string;
  entityCount: number;
} | null {
  const lines = igesContent.split(/\r?\n/);
  const globalText = lines
    .filter((l) => l.length >= 73 && l[72] === 'G')
    .map((l) => l.slice(0, 72))
    .join('');
  const paramLines = lines.filter((l) => l.length >= 73 && l[72] === 'P');
  if (!globalText && paramLines.length === 0) return null;

  let scaleToMm = 1;
  let unitLabel = 'mm';
  if (/,2HIN\b|,4HINCH\b/i.test(globalText)) {
    scaleToMm = 25.4;
    unitLabel = 'inch → mm';
  } else if (/,2HCM\b/i.test(globalText)) {
    scaleToMm = 10;
    unitLabel = 'cm → mm';
  } else if (/,1HM\b/i.test(globalText)) {
    scaleToMm = 1000;
    unitLabel = 'm → mm';
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let entityCount = 0;

  for (const pl of paramLines) {
    const body = pl.slice(0, 64).trim();
    const parts = body.split(/[;,]/).map((p) => Number(p.trim().replace(/[dD]/g, 'e')));
    const etype = parts[0];
    if (etype === 110 && parts.length >= 7) {
      // Line entity: x1,y1,z1,x2,y2,z2
      const coords = parts.slice(1, 7);
      if (coords.every((c) => Number.isFinite(c))) {
        minX = Math.min(minX, coords[0], coords[3]);
        maxX = Math.max(maxX, coords[0], coords[3]);
        minY = Math.min(minY, coords[1], coords[4]);
        maxY = Math.max(maxY, coords[1], coords[4]);
        minZ = Math.min(minZ, coords[2], coords[5]);
        maxZ = Math.max(maxZ, coords[2], coords[5]);
        entityCount++;
      }
    } else if (etype === 116 && parts.length >= 4) {
      // Point entity: x,y,z
      const coords = parts.slice(1, 4);
      if (coords.every((c) => Number.isFinite(c))) {
        minX = Math.min(minX, coords[0]);
        maxX = Math.max(maxX, coords[0]);
        minY = Math.min(minY, coords[1]);
        maxY = Math.max(maxY, coords[1]);
        minZ = Math.min(minZ, coords[2]);
        maxZ = Math.max(maxZ, coords[2]);
        entityCount++;
      }
    }
  }

  const box = entityCount > 0 ? finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, scaleToMm) : null;
  if (!box) return null;
  return { ...box, unitLabel, entityCount };
}

/**
 * Parse ASCII or Binary STL 3D mesh buffers directly to extract bounding-box dimensions.
 */
export function parseStlBuffer(bytes: Uint8Array): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  triangleCount: number;
  format: 'ASCII' | 'BINARY';
} | null {
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = view.getUint32(80, true);
    if (triCount > 0 && bytes.byteLength === 84 + triCount * 50) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let t = 0; t < triCount; t++) {
        const base = 84 + t * 50 + 12; // skip 12-byte normal vector
        for (let v = 0; v < 3; v++) {
          const off = base + v * 12;
          const x = view.getFloat32(off, true);
          const y = view.getFloat32(off + 4, true);
          const z = view.getFloat32(off + 8, true);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          minZ = Math.min(minZ, z);
          maxZ = Math.max(maxZ, z);
        }
      }
      const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
      if (box) return { ...box, triangleCount: triCount, format: 'BINARY' };
      return null;
    }
  }

  // ASCII STL fallback
  let text = '';
  const limit = Math.min(bytes.byteLength, 20 * 1024 * 1024);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  text = decoder.decode(bytes.subarray(0, limit));
  return parseStlAscii(text);
}

export function parseStlAscii(stlText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  triangleCount: number;
  format: 'ASCII';
} | null {
  const vRegex =
    /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/gi;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let vCount = 0;
  let m: RegExpExecArray | null;
  while ((m = vRegex.exec(stlText)) !== null) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    const z = Number(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    vCount++;
  }
  if (vCount < 3) return null;
  const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
  if (!box) return null;
  return { ...box, triangleCount: Math.floor(vCount / 3), format: 'ASCII' };
}

export function parseObjContent(objText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  vertexCount: number;
} | null {
  const vRegex =
    /^v\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/gm;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let vertexCount = 0;
  let m: RegExpExecArray | null;
  while ((m = vRegex.exec(objText)) !== null) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    const z = Number(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    vertexCount++;
  }
  if (vertexCount === 0) return null;
  const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
  if (!box) return null;
  return { ...box, vertexCount };
}

export function parseSvgDimensions(svgText: string): {
  lengthMm: number;
  widthMm: number;
  unitLabel: string;
} | null {
  const wAttr = svgText.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)\s*(mm|cm|m|in|px)?["']/i);
  const hAttr = svgText.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)\s*(mm|cm|m|in|px)?["']/i);
  if (wAttr && hAttr) {
    const u = (wAttr[2] || hAttr[2] || 'px').toLowerCase();
    const wVal = Number(wAttr[1]);
    const hVal = Number(hAttr[1]);
    if (wVal > 0 && hVal > 0) {
      const toSvgMm = (v: number, unit: string) =>
        unit === 'mm' ? v : unit === 'cm' ? v * 10 : unit === 'm' ? v * 1000 : unit === 'in' ? v * 25.4 : v * (25.4 / 96);
      const a = toSvgMm(wVal, u);
      const b = toSvgMm(hVal, (hAttr[2] || u).toLowerCase());
      const [lengthMm, widthMm] = a >= b ? [a, b] : [b, a];
      return {
        lengthMm: Number(lengthMm.toFixed(2)),
        widthMm: Number(widthMm.toFixed(2)),
        unitLabel: u === 'px' ? 'px (96 DPI → mm)' : `${u} → mm`,
      };
    }
  }
  const vb = svgText.match(/\bviewBox\s*=\s*["'][-\d.]+\s+[-\d.]+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)["']/i);
  if (vb) {
    const a = Number(vb[1]);
    const b = Number(vb[2]);
    if (a > 0 && b > 0) {
      const [lengthMm, widthMm] = a >= b ? [a, b] : [b, a];
      return {
        lengthMm: Number(lengthMm.toFixed(2)),
        widthMm: Number(widthMm.toFixed(2)),
        unitLabel: 'viewBox units',
      };
    }
  }
  return null;
}

/**
 * Extract readable TEXT / MTEXT / DIMENSION / ATTRIB strings from ASCII DXF files.
 */
export function extractDxfAnnotations(dxfContent: string): string {
  const lines = dxfContent.split(/\r?\n/).map((l) => l.trim());
  const entStart = lines.findIndex((l) => l === 'ENTITIES');
  if (entStart === -1) return '';
  const notes: string[] = [];
  let entityType = '';
  for (let i = entStart + 1; i + 1 < lines.length; i += 2) {
    const code = lines[i];
    const val = lines[i + 1];
    if (code === '0') {
      entityType = val.toUpperCase();
      if (entityType === 'ENDSEC' || entityType === 'EOF') break;
      continue;
    }
    if ((code === '1' || code === '3') && ['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF', 'DIMENSION'].includes(entityType)) {
      const cleaned = val
        .replace(/\\[A-Za-z][^;]*;/g, ' ')
        .replace(/\\P/gi, '\n')
        .replace(/%%[cC]/g, 'Ø')
        .replace(/%%[pP]/g, '±')
        .replace(/[{}]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned && cleaned !== '<>' && !notes.includes(cleaned)) {
        notes.push(cleaned);
        if (notes.length >= 200) break;
      }
    }
  }
  return notes.join('\n').slice(0, 8000);
}

/**
 * Parse ACIS Solid (.sat) ASCII coordinates.
 */
export function parseSatContent(satText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  pointCount: number;
} | null {
  const ptRegex = /\bpoint\s+\$\S+\s+\$\S+\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/gi;
  let minX = Infinity; let maxX = -Infinity;
  let minY = Infinity; let maxY = -Infinity;
  let minZ = Infinity; let maxZ = -Infinity;
  let pointCount = 0;
  let m: RegExpExecArray | null;
  while ((m = ptRegex.exec(satText)) !== null) {
    const x = Number(m[1]); const y = Number(m[2]); const z = Number(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    pointCount++;
  }
  if (pointCount < 2) return null;
  const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
  return box ? { ...box, pointCount } : null;
}

/**
 * Parse ASCII PLY mesh vertex bounds.
 */
export function parsePlyContent(plyText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  vertexCount: number;
} | null {
  if (!/^ply\b/i.test(plyText.trim())) return null;
  if (!/format\s+ascii/i.test(plyText)) return null;
  const vMatch = plyText.match(/element\s+vertex\s+(\d+)/i);
  const endHeaderIdx = plyText.indexOf('end_header');
  if (!vMatch || endHeaderIdx === -1) return null;
  const vTotal = Number(vMatch[1]);
  const lines = plyText.slice(endHeaderIdx + 'end_header'.length).trim().split(/\r?\n/);
  let minX = Infinity; let maxX = -Infinity;
  let minY = Infinity; let maxY = -Infinity;
  let minZ = Infinity; let maxZ = -Infinity;
  let vertexCount = 0;
  for (let i = 0; i < Math.min(lines.length, vTotal); i++) {
    const cols = lines[i].trim().split(/\s+/);
    if (cols.length < 3) continue;
    const x = Number(cols[0]); const y = Number(cols[1]); const z = Number(cols[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    vertexCount++;
  }
  if (vertexCount < 2) return null;
  const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1);
  return box ? { ...box, vertexCount } : null;
}

/**
 * Parse glTF (.gltf JSON) POSITION accessor min/max bounds.
 */
export function parseGltfJson(jsonText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  unitLabel: string;
} | null {
  try {
    const doc = JSON.parse(jsonText) as {
      meshes?: Array<{ primitives?: Array<{ attributes?: { POSITION?: number } }> }>;
      accessors?: Array<{ min?: number[]; max?: number[] }>;
    };
    const accessors = doc.accessors ?? [];
    let minX = Infinity; let maxX = -Infinity;
    let minY = Infinity; let maxY = -Infinity;
    let minZ = Infinity; let maxZ = -Infinity;
    let found = 0;
    for (const mesh of doc.meshes ?? []) {
      for (const prim of mesh.primitives ?? []) {
        const idx = prim.attributes?.POSITION;
        if (typeof idx !== 'number') continue;
        const acc = accessors[idx];
        if (!acc?.min || !acc?.max || acc.min.length < 3 || acc.max.length < 3) continue;
        minX = Math.min(minX, acc.min[0]); maxX = Math.max(maxX, acc.max[0]);
        minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
        minZ = Math.min(minZ, acc.min[2]); maxZ = Math.max(maxZ, acc.max[2]);
        found++;
      }
    }
    if (found === 0) return null;
    // glTF standard unit is meters -> convert to mm
    const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, 1000);
    return box ? { ...box, unitLabel: 'm (glTF) → mm' } : null;
  } catch {
    return null;
  }
}

/**
 * Parse binary GLB (.glb) container by extracting its JSON chunk and reading POSITION min/max.
 */
export function parseGlbBuffer(bytes: Uint8Array): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  unitLabel: string;
} | null {
  if (bytes.byteLength < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) return null; // 'glTF'
  const jsonLen = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > bytes.byteLength) return null; // 'JSON'
  const jsonText = new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen));
  return parseGltfJson(jsonText);
}

/**
 * Parse 3MF XML model file (3D/3dmodel.model inside .3mf ZIP package).
 */
export function parse3mfModelXml(xmlText: string): {
  lengthMm: number;
  widthMm: number;
  thicknessMm: number | null;
  unitLabel: string;
  vertexCount: number;
} | null {
  const unitMatch = xmlText.match(/\bunit\s*=\s*["']([a-zA-Z]+)["']/i);
  const unit = (unitMatch?.[1] ?? 'millimeter').toLowerCase();
  const scaleToMm =
    unit === 'inch'
      ? 25.4
      : unit === 'centimeter'
        ? 10
        : unit === 'meter'
          ? 1000
          : unit === 'foot'
            ? 304.8
            : unit === 'micron'
              ? 0.001
              : 1;
  const unitLabel = scaleToMm === 1 ? 'mm' : `${unit} → mm`;

  const vRegex = /<vertex\b[^>]*\bx=["']([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)["'][^>]*\by=["']([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)["'][^>]*\bz=["']([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)["']/gi;
  let minX = Infinity; let maxX = -Infinity;
  let minY = Infinity; let maxY = -Infinity;
  let minZ = Infinity; let maxZ = -Infinity;
  let vertexCount = 0;
  let m: RegExpExecArray | null;
  while ((m = vRegex.exec(xmlText)) !== null) {
    const x = Number(m[1]); const y = Number(m[2]); const z = Number(m[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    vertexCount++;
  }
  if (vertexCount < 2) return null;
  const box = finalizeBox(minX, maxX, minY, maxY, minZ, maxZ, scaleToMm);
  return box ? { ...box, unitLabel, vertexCount } : null;
}

interface ParsedDimensionBlock {
  shape: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE';
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  outerDiameterMm: number | null;
  innerDiameterMm: number | null;
  toleranceMm: number | null;
}

function parseDimensionsFromSegment(segment: string): ParsedDimensionBlock {
  let shape: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE' = 'RECTANGULAR';
  let lengthMm: number | null = null;
  let widthMm: number | null = null;
  let thicknessMm: number | null = null;
  let outerDiameterMm: number | null = null;
  let innerDiameterMm: number | null = null;

  // Normalize common CAD/OCR notations: O.D. -> OD, I.D. -> ID, THK. -> THK
  const norm = segment
    .replace(/\bO\.\s*D\.?/gi, 'OD')
    .replace(/\bI\.\s*D\.?/gi, 'ID')
    .replace(/\bDIA\.?/gi, 'DIA');

  const odMatch = norm.match(/\bOD\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const idMatch = norm.match(/\bID\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const diaMatch = norm.match(/(?:Ø|⌀|\bdia(?:meter)?\b)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const lLabel = norm.match(/\b(?:L|len(?:gth)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const wLabel = norm.match(/\b(?:W|width|breadth)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i);
  const tLabel = norm.match(
    /\b(?:T|H|thk|thick(?:ness)?|height|depth)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  const triple = norm.match(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  const cylPair = norm.match(
    /(?:Ø|⌀|\bdia(?:meter)?\b|\bOD\b)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  const rectPair = norm.match(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
  );

  if (odMatch && idMatch && lLabel) {
    shape = 'HOLLOW_TUBE';
    outerDiameterMm = toMm(Number(odMatch[1]), odMatch[2]);
    innerDiameterMm = toMm(Number(idMatch[1]), idMatch[2]);
    lengthMm = toMm(Number(lLabel[1]), lLabel[2]);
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
  } else if (rectPair && tLabel) {
    shape = 'RECTANGULAR';
    const sharedUnit = rectPair[4] || rectPair[2] || tLabel[2] || 'mm';
    lengthMm = toMm(Number(rectPair[1]), rectPair[2] || sharedUnit);
    widthMm = toMm(Number(rectPair[3]), rectPair[4] || sharedUnit);
    thicknessMm = toMm(Number(tLabel[1]), tLabel[2] || sharedUnit);
  }

  let toleranceMm: number | null = null;
  const tolMatch = norm.match(/(?:±|\+\/-|\btol(?:erance)?\s*[:=]?)\s*(\d+(?:\.\d+)?)\s*(mm)?/i);
  if (tolMatch) toleranceMm = Number(tolMatch[1]);

  return { shape, lengthMm, widthMm, thicknessMm, outerDiameterMm, innerDiameterMm, toleranceMm };
}

function hasValidDimensions(d: ParsedDimensionBlock): boolean {
  return Boolean(
    (d.shape === 'RECTANGULAR' && d.lengthMm && d.widthMm && d.thicknessMm) ||
      (d.shape === 'CYLINDRICAL' && d.outerDiameterMm && d.lengthMm) ||
      (d.shape === 'HOLLOW_TUBE' && d.outerDiameterMm && d.innerDiameterMm && d.lengthMm)
  );
}

/**
 * Compute full quantity-scaled material procurement rollup from any BOM list.
 */
export function buildMaterialRequirements(
  bomItems: BomDraftItem[],
  enquiryQuantity: number,
  materialsMaster: MaterialLookup[]
): {
  rows: MaterialRequirementRow[];
  materialCostPerUnit: number | null;
  totalMaterialCost: number | null;
} {
  const safeOrderQty = Math.max(1, Number.isFinite(enquiryQuantity) ? Math.floor(enquiryQuantity) : 1);
  const map = new Map<string, MaterialRequirementRow>();
  let unitCostSum = 0;
  let allPriced = bomItems.length > 0;

  for (const item of bomItems) {
    const qtyPerUnit = Math.max(1, Number(item.qtyPerUnit) || 1);
    const totalPieces = qtyPerUnit * safeOrderQty;
    const netUnitWt = Math.max(0, Number(item.unitWeightKg) || 0);
    const scrapPct = Math.max(0, Number(item.scrapPct) || 0);
    const scrapUnitWt = netUnitWt * (scrapPct / 100);
    const grossUnitWt = netUnitWt + scrapUnitWt;

    const matMatch = matchMaterialFromText(item.material, materialsMaster);
    const key = (matMatch.code ?? item.material.trim()).toLowerCase() || 'unspecified';
    const rate = matMatch.ratePerKg;

    if (rate === null || netUnitWt <= 0) {
      allPriced = false;
    } else {
      unitCostSum += grossUnitWt * qtyPerUnit * rate;
    }

    const existing = map.get(key) ?? {
      material: matMatch.name ?? item.material,
      materialCode: matMatch.code,
      lineCount: 0,
      totalPieces: 0,
      netWeightKg: 0,
      scrapWeightKg: 0,
      grossWeightKg: 0,
      ratePerKg: rate,
      totalCost: rate !== null ? 0 : null,
    };

    existing.lineCount += 1;
    existing.totalPieces += totalPieces;
    existing.netWeightKg = roundWeight(existing.netWeightKg + netUnitWt * totalPieces);
    existing.scrapWeightKg = roundWeight(existing.scrapWeightKg + scrapUnitWt * totalPieces);
    existing.grossWeightKg = roundWeight(existing.grossWeightKg + grossUnitWt * totalPieces);
    if (existing.ratePerKg !== null) {
      existing.totalCost = Math.round(existing.grossWeightKg * existing.ratePerKg * 100) / 100;
    }

    map.set(key, existing);
  }

  const rows = Array.from(map.values());
  const materialCostPerUnit = allPriced ? Math.round(unitCostSum * 100) / 100 : null;
  const totalMaterialCost =
    materialCostPerUnit !== null ? Math.round(materialCostPerUnit * safeOrderQty * 100) / 100 : null;

  return { rows, materialCostPerUnit, totalMaterialCost };
}

function extractLineDescription(line: string, fallback: string): string {
  const beforeColon = line.match(/^([^:]{2,48}):/);
  if (beforeColon) return beforeColon[1].trim();
  const stripped = line
    .replace(/\bOD\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?/gi, '')
    .replace(/\bID\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?/gi, '')
    .replace(/\b(?:L|W|T|H)\s*[:=]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?/gi, '')
    .replace(/\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?(?:\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|inches|inch|in)?)?/gi, '')
    .replace(/[,;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, 48) || fallback;
}

export function extractSpecsFromText(input: {
  title: string;
  drawingName?: string | null;
  description?: string | null;
  drawingText?: string | null;
  enquiryQuantity: number;
  materialsMaster: MaterialLookup[];
  hasUnparsedImage?: boolean;
  cadGeometry?: CadGeometryHint | null;
}): ExtractedSpecResult {
  const rawDrawingText = input.drawingText ?? '';
  const combined = [input.title, input.drawingName ?? '', input.description ?? '', rawDrawingText]
    .join('\n')
    .trim();

  const missingFields: string[] = [];
  const warnings: string[] = [];
  let detectedSource: ExtractionSource = 'TEXT_PARSER';
  let cadBox: { lengthMm: number; widthMm: number; thicknessMm: number | null; unitLabel?: string | null; partNames?: string[] } | null = null;

  if (input.hasUnparsedImage && !rawDrawingText.trim()) {
    warnings.push(
      'An image/drawing file was attached without readable OCR text. Paste title-block notes or configure GEMINI_API_KEY in server/.env for automatic vision extraction. No dimensions were guessed.'
    );
  }

  // 1) Pre-parsed CAD geometry hint (from client-side DWG WASM, binary STL, 3MF, PDF, OCR, etc.)
  if (input.cadGeometry) {
    detectedSource = input.cadGeometry.source;
    if (input.cadGeometry.lengthMm && input.cadGeometry.widthMm) {
      cadBox = {
        lengthMm: input.cadGeometry.lengthMm,
        widthMm: input.cadGeometry.widthMm,
        thicknessMm: input.cadGeometry.thicknessMm ?? null,
        unitLabel: input.cadGeometry.unitLabel ?? null,
        partNames: input.cadGeometry.partNames,
      };
    } else if (input.cadGeometry.detailNote) {
      warnings.push(input.cadGeometry.detailNote);
    }
  } else {
    // 2) Native server/text auto-detection for raw ASCII CAD formats pasted or uploaded
    if (rawDrawingText.includes('$EXTMIN') || rawDrawingText.includes('ENTITIES')) {
      const dxf = parseDxfBoundingBox(rawDrawingText);
      if (dxf) {
        detectedSource = 'DXF_PARSER';
        cadBox = dxf;
      }
    }
    if (!cadBox && (rawDrawingText.includes('ISO-10303-21') || rawDrawingText.includes('CARTESIAN_POINT'))) {
      const step = parseStepContent(rawDrawingText);
      if (step && step.lengthMm && step.widthMm) {
        detectedSource = 'STEP_PARSER';
        cadBox = {
          lengthMm: step.lengthMm,
          widthMm: step.widthMm,
          thicknessMm: step.thicknessMm,
          unitLabel: step.unitLabel,
          partNames: step.productNames,
        };
      }
    }
    if (!cadBox && /\nP\s*\d+\s*$/.test(rawDrawingText)) {
      const iges = parseIgesContent(rawDrawingText);
      if (iges && iges.lengthMm && iges.widthMm) {
        detectedSource = 'IGES_PARSER';
        cadBox = {
          lengthMm: iges.lengthMm,
          widthMm: iges.widthMm,
          thicknessMm: iges.thicknessMm,
          unitLabel: iges.unitLabel,
        };
      }
    }
    if (!cadBox && /\bvertex\s+[-+]?\d/i.test(rawDrawingText)) {
      const stl = parseStlAscii(rawDrawingText);
      if (stl) {
        detectedSource = 'STL_PARSER';
        cadBox = stl;
      }
    }
    if (!cadBox && /^v\s+[-+]?\d/m.test(rawDrawingText)) {
      const obj = parseObjContent(rawDrawingText);
      if (obj) {
        detectedSource = 'OBJ_PARSER';
        cadBox = obj;
      }
    }
    if (!cadBox && /<svg[\s>]/i.test(rawDrawingText)) {
      const svg = parseSvgDimensions(rawDrawingText);
      if (svg) {
        detectedSource = 'SVG_PARSER';
        cadBox = { lengthMm: svg.lengthMm, widthMm: svg.widthMm, thicknessMm: null, unitLabel: svg.unitLabel };
      }
    }
  }

  // Try multi-component line/semicolon parsing first for automatic multi-item BOM generation
  const isRawCadDump = detectedSource !== 'TEXT_PARSER' && !input.cadGeometry;
  const candidateLines = [isRawCadDump ? '' : rawDrawingText, input.description ?? '']
    .join('\n')
    .split(/[\r\n;]+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('$'));

  const fallbackGlobalMat = matchMaterialFromText(combined, input.materialsMaster);
  const multiBom: BomDraftItem[] = [];
  let primaryDims: ParsedDimensionBlock | null = null;

  for (const line of candidateLines) {
    const dims = parseDimensionsFromSegment(line);
    if (!hasValidDimensions(dims)) continue;

    if (dims.shape === 'HOLLOW_TUBE' && dims.innerDiameterMm! >= dims.outerDiameterMm!) {
      warnings.push(
        `Invalid tube dimensions on "${line.slice(0, 40)}": ID (${dims.innerDiameterMm}mm) must be smaller than OD (${dims.outerDiameterMm}mm).`
      );
      continue;
    }

    const lineMat = matchMaterialFromText(line, input.materialsMaster);
    const mat = lineMat.name ? lineMat : fallbackGlobalMat;

    // Only treat "qty N per unit" or "N pcs per unit" or "N nos" on a multi-part line as qtyPerUnit
    const perUnitMatch = line.match(
      /(?:\bqty\b\s*[:=]?\s*(\d+)(?:\s*(?:\/|\bper\b)\s*(?:unit|set|assy|assembly))?)|(\d+)\s*(?:(?:pcs|nos|units|pieces|x)\s*)?(?:\/|\bper\b)\s*(?:unit|set|assy|assembly)/i
    );
    const lineHasPerUnit = Boolean(perUnitMatch && /per|\/|assy|set/i.test(perUnitMatch[0]));
    const qtyPerUnit = lineHasPerUnit
      ? Math.max(1, Number(perUnitMatch![1] || perUnitMatch![2]) || 1)
      : candidateLines.filter((cl) => hasValidDimensions(parseDimensionsFromSegment(cl))).length > 1 &&
          perUnitMatch
        ? Math.max(1, Number(perUnitMatch[1] || perUnitMatch[2]) || 1)
        : 1;

    const unitWeightKg =
      mat.density !== null
        ? computePartWeightKg({
            shape: dims.shape,
            lengthMm: dims.lengthMm,
            widthMm: dims.widthMm,
            thicknessMm: dims.thicknessMm,
            outerDiameterMm: dims.outerDiameterMm,
            innerDiameterMm: dims.innerDiameterMm,
            densityGcm3: mat.density,
          }) ?? 0
        : 0;

    if (!primaryDims) primaryDims = dims;

    multiBom.push({
      itemCode: `BOM-${String(multiBom.length + 1).padStart(2, '0')}`,
      description: extractLineDescription(line, input.title),
      material: mat.name ?? 'UNSPECIFIED (Verify)',
      lengthMm: dims.lengthMm ?? 0,
      widthMm: dims.shape === 'RECTANGULAR' ? (dims.widthMm ?? 0) : (dims.outerDiameterMm ?? 0),
      thicknessMm:
        dims.shape === 'RECTANGULAR' ? (dims.thicknessMm ?? 0) : (dims.innerDiameterMm ?? 0),
      qtyPerUnit,
      unitWeightKg,
      scrapPct: mat.scrapPct ?? 0,
    });
  }

  // Fallback to single combined parse (or CAD bounding box from DXF/STEP/IGES/STL/OBJ/SVG)
  let dims = primaryDims ?? parseDimensionsFromSegment(isRawCadDump ? (input.description ?? '') : combined);
  if (!hasValidDimensions(dims) && cadBox) {
    // Allow explicit thickness hint from title/notes when a 2D DXF/SVG lacks Z-height
    const tOnlyMatch = `${input.title} ${input.description ?? ''}`.match(
      /\b(?:t|thick(?:ness)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in)?/i
    );
    const resolvedThickness =
      cadBox.thicknessMm ?? (tOnlyMatch ? toMm(Number(tOnlyMatch[1]), tOnlyMatch[2]) : null);

    dims = {
      shape: 'RECTANGULAR',
      lengthMm: cadBox.lengthMm,
      widthMm: cadBox.widthMm,
      thicknessMm: resolvedThickness,
      outerDiameterMm: null,
      innerDiameterMm: null,
      toleranceMm: dims.toleranceMm,
    };
    if (resolvedThickness === null) {
      warnings.push(
        `${detectedSource.replace('_PARSER', '')} 2D bounding box detected (${cadBox.lengthMm}×${cadBox.widthMm}mm), but Z-thickness is missing. Enter thickness in BOM to compute exact weight.`
      );
    }
    if (cadBox.partNames && cadBox.partNames.length > 1) {
      warnings.push(
        `STEP assembly contains ${cadBox.partNames.length} named parts (${cadBox.partNames.slice(0, 6).join(', ')}${cadBox.partNames.length > 6 ? '…' : ''}). Bounding box covers the overall envelope — verify per-part dimensions in BOM.`
      );
    }
  }

  const mat = fallbackGlobalMat;
  let detectedQuantity: number | null = null;
  // Only check total order quantity mismatch on single-part specs (multi-part lines may hold per-unit counts)
  if (multiBom.length <= 1) {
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
  }

  const detectedProcesses = PROCESS_KEYWORDS.filter((p) => p.pattern.test(combined)).map(
    (p) => p.label
  );

  const hasDims = hasValidDimensions(dims);
  if (!hasDims && multiBom.length === 0) {
    missingFields.push('Dimensions (e.g. "320 x 185 x 5 mm" or "OD 100 x 45 mm")');
  }
  if (!mat.name && multiBom.every((b) => b.material.includes('UNSPECIFIED'))) {
    missingFields.push('Material grade (e.g. "SS 304", "AL6061-T6", "MS plate", "EN8", "Brass")');
  } else if (mat.name && mat.ratePerKg === null) {
    warnings.push(
      `Detected material "${mat.name}" was not found in Materials Master with a ₹/kg rate. Add its rate in Materials Master to auto-calculate exact material cost.`
    );
  }

  const finalBomItems: BomDraftItem[] =
    multiBom.length > 0
      ? multiBom
      : hasDims || mat.name
        ? [
            {
              itemCode: 'BOM-01',
              description: input.title,
              material: mat.name ?? 'UNSPECIFIED (Verify)',
              lengthMm: dims.lengthMm ?? 0,
              widthMm: dims.shape === 'RECTANGULAR' ? (dims.widthMm ?? 0) : (dims.outerDiameterMm ?? 0),
              thicknessMm:
                dims.shape === 'RECTANGULAR' ? (dims.thicknessMm ?? 0) : (dims.innerDiameterMm ?? 0),
              qtyPerUnit: 1,
              unitWeightKg:
                hasDims && mat.density !== null
                  ? computePartWeightKg({
                      shape: dims.shape,
                      lengthMm: dims.lengthMm,
                      widthMm: dims.widthMm,
                      thicknessMm: dims.thicknessMm,
                      outerDiameterMm: dims.outerDiameterMm,
                      innerDiameterMm: dims.innerDiameterMm,
                      densityGcm3: mat.density,
                    }) ?? 0
                  : 0,
              scrapPct: mat.scrapPct ?? 0,
            },
          ]
        : [];

  const { rows: materialSummary, materialCostPerUnit, totalMaterialCost } = buildMaterialRequirements(
    finalBomItems,
    input.enquiryQuantity,
    input.materialsMaster
  );

  const confidence: ExtractedSpecResult['confidence'] =
    missingFields.length === 0 && warnings.length === 0
      ? 'COMPLETE'
      : finalBomItems.length > 0
        ? 'PARTIAL'
        : 'NEEDS_REVIEW';

  const dimLabel =
    dims.shape === 'HOLLOW_TUBE' && dims.outerDiameterMm && dims.innerDiameterMm && dims.lengthMm
      ? `OD ${dims.outerDiameterMm}mm / ID ${dims.innerDiameterMm}mm × L ${dims.lengthMm}mm`
      : dims.shape === 'CYLINDRICAL' && dims.outerDiameterMm && dims.lengthMm
        ? `Ø${dims.outerDiameterMm}mm × L ${dims.lengthMm}mm`
        : dims.lengthMm && dims.widthMm && dims.thicknessMm
          ? `${dims.lengthMm}×${dims.widthMm}×${dims.thicknessMm}mm`
          : cadBox
            ? `${cadBox.lengthMm}×${cadBox.widthMm}mm (${detectedSource.replace('_PARSER', '')} 2D)`
            : 'dimensions not detected';

  const summary = [
    `Parsed ${input.drawingName || 'description'}: ${finalBomItems.length} BOM item${finalBomItems.length === 1 ? '' : 's'} (${dimLabel})`,
    mat.name ? `Primary material: ${mat.name}${mat.code ? ` (${mat.code})` : ''}` : 'Material: missing',
    `Order Qty: ${input.enquiryQuantity}`,
    dims.toleranceMm !== null ? `Tol: ±${dims.toleranceMm}mm` : null,
    detectedProcesses.length > 0 ? `Processes: ${detectedProcesses.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  return {
    source: detectedSource,
    confidence,
    dimensions: dims,
    materialName: mat.name,
    materialMatchedCode: mat.code,
    densityGcm3: mat.density,
    ratePerKg: mat.ratePerKg,
    scrapPct: mat.scrapPct,
    detectedQuantity,
    detectedProcesses,
    bomItems: finalBomItems,
    materialSummary,
    estimatedMaterialCostPerUnit: materialCostPerUnit,
    estimatedTotalMaterialCost: totalMaterialCost,
    summary,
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

  const text = input.notesAndDrawingText ?? '';
  const qtyMatch = text.match(/(?:\bqty\b|\bquantity\b)\s*[:=]?\s*(\d+)|(\d+)\s*(?:pcs|nos|units|pieces)\b/i);
  if (qtyMatch && !/per\s+unit/i.test(text)) {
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
