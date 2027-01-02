/**
 * Universal client-side engineering file reader.
 * Extracts real geometry, annotations, spreadsheets, docs, archives, PDFs, TIFFs, and OCR text
 * directly in the browser — works on static Vercel deployments with ZERO backend or API key.
 *
 * Supported native readers (all lazy-loaded on demand so initial bundle stays fast):
 *  - AutoCAD DWG (.dwg) via LibreDWG WASM (@mlightcad/libredwg-web)
 *  - PDF (.pdf) via pdfjs-dist (CIDFont/Type0/FlateDecode text + canvas render -> Tesseract OCR)
 *  - Images (.png, .jpg, .jpeg, .webp, .bmp, .gif) via Tesseract.js OCR
 *  - TIFF (.tif, .tiff) via utif2 -> PNG -> Tesseract.js OCR
 *  - ZIP / Office / 3MF / F3D (.zip, .xlsx, .xlsm, .docx, .3mf, .f3d) via fflate
 *  - Embedded PNG/JPEG preview images inside proprietary CAD binaries (.sldprt, .ipt, .catpart, etc.)
 */

import {
  extractDxfAnnotations,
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
  type CadGeometryHint,
  type ExtractionSource,
} from './specExtractor';

function findSubsequence(haystack: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function cleanMtext(raw: string): string {
  return raw
    .replace(/\\[A-Za-z][^;]*;/g, ' ')
    .replace(/\\P/gi, '\n')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[pP]/g, '±')
    .replace(/%%[dD]/g, '°')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPdfStringsFromText(content: string): string[] {
  const chunks: string[] = [];
  let inParen = false;
  let escaped = false;
  let depth = 0;
  let cur = '';
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (!inParen) {
      if (ch === '(') {
        inParen = true;
        depth = 1;
        cur = '';
      }
      continue;
    }
    if (escaped) {
      if (ch === 'n' || ch === 'r') cur += '\n';
      else if (ch === 't') cur += ' ';
      else if (ch >= '0' && ch <= '7') {
        const oct = content.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0] ?? '';
        if (oct) {
          cur += String.fromCharCode(parseInt(oct, 8));
          i += oct.length - 1;
        }
      } else {
        cur += ch;
      }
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
        const cleaned = cur.replace(/[^\x20-\x7E\n°±Ø×]/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleaned.length >= 1 && /[A-Za-z0-9Ø±]/.test(cleaned)) {
          chunks.push(cleaned);
        }
      } else {
        cur += ch;
      }
      continue;
    }
    cur += ch;
  }
  return chunks;
}

async function inflateBytes(compressed: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      void writer.write(copy).then(() => writer.close()).catch(() => {});
      const buf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder('latin1').decode(buf);
    } catch {
      // Try alternate deflate format
    }
  }
  return null;
}

function extractEmbeddedJpegs(bytes: Uint8Array, minBytes = 5000): Blob[] {
  const blobs: Blob[] = [];
  let pos = 0;
  while (pos < bytes.length - 4 && blobs.length < 2) {
    if (bytes[pos] === 0xff && bytes[pos + 1] === 0xd8 && bytes[pos + 2] === 0xff) {
      let end = -1;
      for (let k = pos + 3; k < bytes.length - 1; k++) {
        if (bytes[k] === 0xff && bytes[k + 1] === 0xd9) {
          end = k + 2;
          break;
        }
      }
      if (end > pos && end - pos >= minBytes) {
        const slice = new Uint8Array(end - pos);
        slice.set(bytes.subarray(pos, end));
        blobs.push(new Blob([slice], { type: 'image/jpeg' }));
        pos = end;
        continue;
      }
    }
    pos++;
  }
  return blobs;
}

function extractEmbeddedPngs(bytes: Uint8Array, minBytes = 4000): Blob[] {
  const pngSig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const iendSig = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  const blobs: Blob[] = [];
  let pos = 0;
  while (pos < bytes.length - 24 && blobs.length < 2) {
    const start = findSubsequence(bytes, pngSig, pos);
    if (start === -1) break;
    const endMarker = findSubsequence(bytes, iendSig, start + pngSig.length);
    if (endMarker === -1) break;
    const end = endMarker + iendSig.length;
    if (end - start >= minBytes) {
      const slice = new Uint8Array(end - start);
      slice.set(bytes.subarray(start, end));
      blobs.push(new Blob([slice], { type: 'image/png' }));
    }
    pos = end;
  }
  return blobs;
}

/**
 * Scan proprietary binary CAD files (.sldprt, .slddrw, .ipt, .idw, .catpart, .prt, etc.)
 * for embedded PNG/JPEG preview thumbnails that can be displayed and OCR'd.
 */
export function extractPreviewImageFromBinary(bytes: Uint8Array): Blob | null {
  const scan = bytes.length > 10 * 1024 * 1024 ? bytes.subarray(0, 10 * 1024 * 1024) : bytes;
  const pngs = extractEmbeddedPngs(scan, 4000);
  if (pngs.length > 0) return pngs[0];
  const jpegs = extractEmbeddedJpegs(scan, 4000);
  if (jpegs.length > 0) return jpegs[0];
  return null;
}

export function normalizeOcrText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[×✕✗]/g, ' x ')
    .replace(/(\d)\s*[Xx]\s*(\d)/g, '$1 x $2')
    .replace(/\bO\.\s*D\.?/gi, 'OD')
    .replace(/\bI\.\s*D\.?/gi, 'ID')
    .replace(/\bS\.\s*S\.?\s*/gi, 'SS ')
    .replace(/\bM\.\s*S\.?\s*/gi, 'MS ')
    .replace(/\bTHK\.?/gi, 'THK')
    .replace(/\bDIA\.?/gi, 'DIA')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export async function runBrowserOcr(
  input: File | Blob | string,
  onProgress?: (pct: number, status: string) => void
): Promise<string> {
  onProgress?.(5, 'Loading OCR engine...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100), m.status || 'Recognizing drawing text');
      }
    },
  });
  try {
    const result = await worker.recognize(input);
    return normalizeOcrText(result.data.text || '');
  } finally {
    await worker.terminate();
  }
}

/**
 * Legacy fast FlateDecode fallback if pdfjs-dist worker cannot start.
 */
export async function extractPdfContentAsync(bytes: Uint8Array): Promise<{
  text: string;
  decompressedStreams: number;
  embeddedImages: Blob[];
}> {
  const streamMarker = new TextEncoder().encode('stream');
  const endStreamMarker = new TextEncoder().encode('endstream');
  const collected: string[] = [];
  let decompressedStreams = 0;
  let pos = 0;
  let streamCount = 0;

  while (pos < bytes.length && streamCount < 120) {
    const startIdx = findSubsequence(bytes, streamMarker, pos);
    if (startIdx === -1) break;
    const afterKeyword = startIdx + streamMarker.length;
    let dataStart = afterKeyword;
    if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
    else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) dataStart += 1;
    else {
      pos = afterKeyword;
      continue;
    }
    const endIdx = findSubsequence(bytes, endStreamMarker, dataStart);
    if (endIdx === -1) break;
    let dataEnd = endIdx;
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd--;
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd--;

    const dictText = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, startIdx - 400), startIdx));
    const streamBytes = bytes.subarray(dataStart, dataEnd);
    streamCount++;

    if (/\/FlateDecode/i.test(dictText) && streamBytes.length > 0 && streamBytes.length < 4 * 1024 * 1024) {
      const inflated = await inflateBytes(streamBytes);
      if (inflated) {
        decompressedStreams++;
        const strings = extractPdfStringsFromText(inflated);
        if (strings.length > 0) collected.push(strings.join(' '));
      }
    } else if (!/\/DCTDecode|\/JPXDecode|\/CCITTFaxDecode/i.test(dictText) && streamBytes.length < 512 * 1024) {
      const plain = new TextDecoder('latin1').decode(streamBytes);
      const strings = extractPdfStringsFromText(plain);
      if (strings.length > 0) collected.push(strings.join(' '));
    }

    pos = endIdx + endStreamMarker.length;
  }

  return {
    text: collected.join('\n').replace(/[ \t]+/g, ' ').trim().slice(0, 15000),
    decompressedStreams,
    embeddedImages: extractEmbeddedJpegs(bytes),
  };
}

/**
 * Full pdfjs-dist reader: extracts CIDFont/Type0/FlateDecode vector text across pages,
 * and renders page 1 to canvas -> Tesseract OCR when PDF is scanned or uses outlined SHX text.
 */
export async function extractPdfWithPdfJs(
  bytes: Uint8Array,
  onProgress?: (pct: number, status: string) => void
): Promise<{
  text: string;
  usedOcr: boolean;
  pageCount: number;
  previewDataUrl: string | null;
}> {
  let previewDataUrl: string | null = null;
  try {
    onProgress?.(5, 'Opening PDF with pdf.js engine...');
    const [pdfjsLib, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    const pdf = await loadingTask.promise;
    const pagesToRead = Math.min(pdf.numPages, 5);
    const pageTexts: string[] = [];

    for (let p = 1; p <= pagesToRead; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let lastY: number | null = null;
      let cur = '';
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (cur.trim()) lines.push(cur.trim());
          cur = item.str;
        } else {
          cur += (cur && !cur.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
        }
        lastY = y;
      }
      if (cur.trim()) lines.push(cur.trim());
      if (lines.length > 0) pageTexts.push(lines.join('\n'));
    }

    const joined = normalizeOcrText(pageTexts.join('\n'));

    // Render page 1 to canvas for crisp preview & OCR fallback when text is missing/lacks dimensions
    const needsOcr =
      joined.length < 15 ||
      (!/\d+(?:\.\d+)?\s*[x×*]\s*\d+(?:\.\d+)?/i.test(joined) &&
        !/\b(?:OD|ID|dia|length|width|thick|thk)\b/i.test(joined));

    if (typeof document !== 'undefined') {
      const page1 = await pdf.getPage(1);
      const baseVp = page1.getViewport({ scale: 1 });
      const targetScale = Math.min(2.2, Math.max(1.0, 2000 / Math.max(baseVp.width, baseVp.height, 1)));
      const vp = page1.getViewport({ scale: targetScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page1.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png')
        );
        if (blob) {
          previewDataUrl = canvas.toDataURL('image/png');
          if (needsOcr) {
            onProgress?.(20, 'Scanned / vector-outlined PDF — running OCR on rendered page 1...');
            const ocrText = await runBrowserOcr(blob, (pct, status) => {
              onProgress?.(20 + Math.round(pct * 0.75), `PDF page OCR: ${status}`);
            });
            const merged = [joined, ocrText].filter(Boolean).join('\n').trim();
            return { text: merged.slice(0, 15000), usedOcr: true, pageCount: pdf.numPages, previewDataUrl };
          }
        }
      }
    }

    return { text: joined.slice(0, 15000), usedOcr: false, pageCount: pdf.numPages, previewDataUrl };
  } catch (err) {
    console.warn('pdfjs-dist fallback to stream parser:', err);
    const fallback = await extractPdfContentAsync(bytes);
    if (!fallback.text.trim() && fallback.embeddedImages.length > 0) {
      const ocrText = await runBrowserOcr(fallback.embeddedImages[0], onProgress);
      return { text: ocrText, usedOcr: true, pageCount: 1, previewDataUrl };
    }
    return { text: fallback.text, usedOcr: false, pageCount: 1, previewDataUrl };
  }
}

/**
 * Decode scanned TIFF (.tif/.tiff) drawing into PNG Blob for preview & Tesseract OCR.
 */
export async function decodeTiffToPngBlob(bytes: Uint8Array): Promise<Blob | null> {
  try {
    const UTIF = await import('utif2');
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const ifds = UTIF.decode(ab);
    if (!ifds || ifds.length === 0) return null;
    const first = ifds[0];
    UTIF.decodeImage(ab, first);
    const rgba = UTIF.toRGBA8(first);
    if (!first.width || !first.height || !rgba.length) return null;

    const canvas = document.createElement('canvas');
    canvas.width = first.width;
    canvas.height = first.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imgData = new ImageData(new Uint8ClampedArray(rgba), first.width, first.height);
    ctx.putImageData(imgData, 0, 0);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
  } catch (err) {
    console.warn('TIFF decode failed:', err);
    return null;
  }
}

let cachedLibreDwg: Awaited<ReturnType<typeof import('@mlightcad/libredwg-web')['LibreDwg']['create']>> | null = null;

function dwgInsunitsScaleToMm(insunits?: number): { scale: number; label: string } {
  switch (insunits) {
    case 1: return { scale: 25.4, label: 'inch → mm' };
    case 2: return { scale: 304.8, label: 'ft → mm' };
    case 4: return { scale: 1, label: 'mm' };
    case 5: return { scale: 10, label: 'cm → mm' };
    case 6: return { scale: 1000, label: 'm → mm' };
    case 14: return { scale: 100, label: 'dm → mm' };
    default: return { scale: 1, label: 'drawing units (assumed mm)' };
  }
}

/**
 * Native AutoCAD DWG parser via LibreDWG WebAssembly (@mlightcad/libredwg-web).
 * Extracts exact bounding-box geometry, INSUNITS conversion, TEXT/MTEXT/DIMENSION annotations,
 * and embedded thumbnail preview directly in the browser without DXF conversion!
 */
export async function parseDwgWithWasm(
  arrayBuffer: ArrayBuffer,
  onProgress?: (pct: number, status: string) => void
): Promise<{
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMm: number | null;
  unitLabel: string;
  annotations: string;
  entityCount: number;
  thumbnailBlob: Blob | null;
} | null> {
  try {
    onProgress?.(10, 'Loading AutoCAD DWG engine (WebAssembly)...');
    const mod = await import('@mlightcad/libredwg-web');
    if (!cachedLibreDwg) {
      cachedLibreDwg = await mod.LibreDwg.create('/wasm/');
    }
    const libredwg = cachedLibreDwg;

    onProgress?.(45, 'Parsing native DWG geometry & text annotations...');
    const dwgPtr = libredwg.dwg_read_data(arrayBuffer, mod.Dwg_File_Type.DWG);
    if (!dwgPtr) return null;

    try {
      const db = libredwg.convert(dwgPtr);
      const { scale, label: unitLabel } = dwgInsunitsScaleToMm(db.header?.INSUNITS);

      let minX = Infinity; let maxX = -Infinity;
      let minY = Infinity; let maxY = -Infinity;
      let minZ = Infinity; let maxZ = -Infinity;

      const pushPt = (p?: { x?: number; y?: number; z?: number }) => {
        if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return;
        const z = typeof p.z === 'number' && Number.isFinite(p.z) ? p.z : 0;
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
        if (Math.abs(p.x) > 1e12 || Math.abs(p.y) > 1e12 || Math.abs(z) > 1e12) return;
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      };

      // 1) Check header EXTMIN / EXTMAX
      const extMin = db.header?.EXTMIN;
      const extMax = db.header?.EXTMAX;
      if (
        extMin &&
        extMax &&
        Math.abs(extMin.x) < 1e12 &&
        Math.abs(extMax.x) < 1e12 &&
        Math.abs(extMin.y) < 1e12 &&
        Math.abs(extMax.y) < 1e12
      ) {
        pushPt(extMin);
        pushPt(extMax);
      }

      const entities = Array.isArray(db.entities) ? db.entities : [];
      const texts: string[] = [];

      // 2) Scan entities for annotations & geometry fallback bounds
      for (const rawEnt of entities) {
        const ent = rawEnt as unknown as Record<string, unknown>;
        const t = String(ent.type ?? '').toUpperCase();

        if (['LINE'].includes(t)) {
          pushPt(ent.startPoint as { x?: number; y?: number; z?: number });
          pushPt(ent.endPoint as { x?: number; y?: number; z?: number });
        } else if (['LWPOLYLINE', 'POLYLINE2D', 'POLYLINE3D'].includes(t) && Array.isArray(ent.vertices)) {
          for (const v of ent.vertices) {
            pushPt(v as { x?: number; y?: number; z?: number });
          }
        } else if (['CIRCLE', 'ARC'].includes(t)) {
          const c = ent.center as { x?: number; y?: number; z?: number } | undefined;
          const r = typeof ent.radius === 'number' && ent.radius > 0 ? ent.radius : 0;
          if (c && typeof c.x === 'number' && typeof c.y === 'number') {
            pushPt({ x: c.x - r, y: c.y - r, z: c.z ?? 0 });
            pushPt({ x: c.x + r, y: c.y + r, z: c.z ?? 0 });
          }
        } else if (t === 'POINT') {
          pushPt(ent.position as { x?: number; y?: number; z?: number });
        } else if (['TEXT', 'MTEXT', 'ATTRIB', 'ATTDEF'].includes(t)) {
          const rawTxt = typeof ent.text === 'string' ? ent.text : typeof ent.contents === 'string' ? ent.contents : '';
          const cleaned = cleanMtext(rawTxt);
          if (cleaned && !texts.includes(cleaned) && texts.length < 250) texts.push(cleaned);
        } else if (t === 'DIMENSION') {
          const dimText = typeof ent.text === 'string' ? ent.text : '';
          const measurement = typeof ent.measurement === 'number' && Number.isFinite(ent.measurement) && ent.measurement > 0
            ? `${Number((ent.measurement * scale).toFixed(2))} mm`
            : '';
          const cleaned = cleanMtext(dimText);
          if (cleaned && cleaned !== '<>' && !texts.includes(cleaned)) texts.push(cleaned);
          else if (measurement && !texts.includes(measurement) && texts.length < 250) texts.push(measurement);
        }
      }

      let lengthMm: number | null = null;
      let widthMm: number | null = null;
      let thicknessMm: number | null = null;
      if (Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minY) && Number.isFinite(maxY)) {
        const sorted = [
          Math.abs(maxX - minX) * scale,
          Math.abs(maxY - minY) * scale,
          Number.isFinite(minZ) && Number.isFinite(maxZ) ? Math.abs(maxZ - minZ) * scale : 0,
        ].sort((a, b) => b - a);
        if (sorted[0] > 0 && sorted[1] > 0) {
          lengthMm = Number(sorted[0].toFixed(2));
          widthMm = Number(sorted[1].toFixed(2));
          thicknessMm = sorted[2] > 0.0001 ? Number(sorted[2].toFixed(2)) : null;
        }
      }

      let thumbnailBlob: Blob | null = null;
      if (db.thumbnailImage && db.thumbnailImage.length > 500) {
        const copy = new Uint8Array(db.thumbnailImage.length);
        copy.set(db.thumbnailImage);
        const isPng = copy[0] === 0x89 && copy[1] === 0x50;
        thumbnailBlob = new Blob([copy], { type: isPng ? 'image/png' : 'image/bmp' });
      }

      return {
        lengthMm,
        widthMm,
        thicknessMm,
        unitLabel,
        annotations: texts.join('\n').slice(0, 12000),
        entityCount: entities.length,
        thumbnailBlob,
      };
    } finally {
      libredwg.dwg_free(dwgPtr);
    }
  } catch (err) {
    console.warn('LibreDWG WASM parse failed:', err);
    return null;
  }
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function extractXlsxText(entries: Record<string, Uint8Array>, decoder: TextDecoder): string {
  const sharedStrings: string[] = [];
  if (entries['xl/sharedStrings.xml']) {
    const ssXml = decoder.decode(entries['xl/sharedStrings.xml']);
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
    let m: RegExpExecArray | null;
    while ((m = siRegex.exec(ssXml)) !== null) {
      const textParts = Array.from(m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)).map((t) =>
        decodeXmlEntities(t[1])
      );
      sharedStrings.push(textParts.join(''));
    }
  }

  const sheetKeys = Object.keys(entries)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort()
    .slice(0, 5);

  const outRows: string[] = [];
  for (const key of sheetKeys) {
    const xml = decoder.decode(entries[key]);
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(xml)) !== null && outRows.length < 300) {
      const cells: string[] = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRegex.exec(rm[1])) !== null) {
        const attrs = cm[1];
        const body = cm[2];
        const typeMatch = attrs.match(/\bt=["']([^"']+)["']/i);
        const cType = typeMatch?.[1] ?? '';
        if (cType === 's') {
          const vMatch = body.match(/<v[^>]*>(\d+)<\/v>/i);
          if (vMatch) {
            const str = sharedStrings[Number(vMatch[1])];
            if (str) cells.push(str.trim());
          }
        } else if (cType === 'inlineStr') {
          const tParts = Array.from(body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)).map((t) =>
            decodeXmlEntities(t[1])
          );
          if (tParts.length > 0) cells.push(tParts.join('').trim());
        } else {
          const vMatch = body.match(/<v[^>]*>([^<]+)<\/v>/i);
          if (vMatch) cells.push(vMatch[1].trim());
        }
      }
      if (cells.length > 0) outRows.push(cells.join(' '));
    }
  }
  return outRows.join('\n').slice(0, 15000);
}

function extractDocxText(entries: Record<string, Uint8Array>, decoder: TextDecoder): string {
  const xml = entries['word/document.xml'] ? decoder.decode(entries['word/document.xml']) : '';
  if (!xml) return '';
  const paragraphs: string[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(xml)) !== null && paragraphs.length < 400) {
    const runs = Array.from(pm[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)).map((t) =>
      decodeXmlEntities(t[1])
    );
    const line = runs.join('').replace(/\s+/g, ' ').trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs.join('\n').slice(0, 15000);
}

/**
 * Unpack ZIP-based engineering formats (.3mf, .xlsx, .xlsm, .docx, .f3d, .zip) via fflate.
 */
export async function extractFromZipPackage(
  bytes: Uint8Array,
  ext: string,
  fileName: string,
  onProgress?: (pct: number, status: string) => void
): Promise<{
  source: ExtractionSource;
  text: string;
  geometry: CadGeometryHint | null;
  previewBlob: Blob | null;
  summaryNote: string;
} | null> {
  try {
    onProgress?.(10, `Unpacking ${ext.toUpperCase()} package...`);
    const { unzipSync } = await import('fflate');
    const entries = unzipSync(bytes);
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const entryNames = Object.keys(entries);

    if (ext === '3mf') {
      const modelKey =
        entryNames.find((k) => k.toLowerCase().endsWith('.model')) ?? '';
      if (!modelKey) return null;
      const parsed = parse3mfModelXml(decoder.decode(entries[modelKey]));
      if (!parsed) return null;
      return {
        source: 'THREE_MF_PARSER',
        text: '',
        previewBlob: null,
        geometry: {
          source: 'THREE_MF_PARSER',
          fileName,
          family: '3MF 3D Model',
          lengthMm: parsed.lengthMm,
          widthMm: parsed.widthMm,
          thicknessMm: parsed.thicknessMm,
          unitLabel: parsed.unitLabel,
          fileSizeBytes: bytes.byteLength,
          detailNote: `3MF (${parsed.unitLabel}, ${parsed.vertexCount.toLocaleString()} vertices) bounding box extracted.`,
        },
        summaryNote: `3MF bounding box: ${parsed.lengthMm}×${parsed.widthMm}${parsed.thicknessMm ? `×${parsed.thicknessMm}` : ''} mm.`,
      };
    }

    if (ext === 'xlsx' || ext === 'xlsm') {
      const text = extractXlsxText(entries, decoder);
      return {
        source: 'EXCEL_PARSER',
        text,
        geometry: null,
        previewBlob: null,
        summaryNote: text
          ? `Extracted ${text.split('\n').length} row(s) directly from Excel workbook.`
          : 'Excel workbook contained no readable cell text.',
      };
    }

    if (ext === 'docx') {
      const text = extractDocxText(entries, decoder);
      return {
        source: 'DOCX_PARSER',
        text,
        geometry: null,
        previewBlob: null,
        summaryNote: text
          ? `Extracted ${text.split('\n').length} paragraph(s) directly from Word document.`
          : 'Word document contained no readable text.',
      };
    }

    // Generic .zip / .f3d / unknown ZIP archive: scan inner CAD/doc/image entries automatically
    const texts: string[] = [];
    let bestGeom: CadGeometryHint | null = null;
    let previewBlob: Blob | null = null;
    let scannedCount = 0;

    for (const key of entryNames.slice(0, 40)) {
      if (key.endsWith('/')) continue;
      const lower = key.toLowerCase();
      const inner = entries[key];
      if (!inner || inner.byteLength === 0) continue;

      if (!bestGeom && lower.endsWith('.dxf')) {
        const dxfText = decoder.decode(inner);
        const box = parseDxfBoundingBox(dxfText);
        const ann = extractDxfAnnotations(dxfText);
        if (ann) texts.push(ann);
        if (box) {
          bestGeom = {
            source: 'DXF_PARSER',
            fileName: key,
            family: `DXF inside ${fileName}`,
            lengthMm: box.lengthMm,
            widthMm: box.widthMm,
            thicknessMm: box.thicknessMm,
          };
        }
        scannedCount++;
      } else if (!bestGeom && (lower.endsWith('.step') || lower.endsWith('.stp'))) {
        const p = parseStepContent(decoder.decode(inner));
        if (p?.lengthMm && p?.widthMm) {
          bestGeom = {
            source: 'STEP_PARSER',
            fileName: key,
            family: `STEP inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
            unitLabel: p.unitLabel,
            partNames: p.productNames,
          };
        }
        scannedCount++;
      } else if (!bestGeom && (lower.endsWith('.igs') || lower.endsWith('.iges'))) {
        const p = parseIgesContent(decoder.decode(inner));
        if (p?.lengthMm && p?.widthMm) {
          bestGeom = {
            source: 'IGES_PARSER',
            fileName: key,
            family: `IGES inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
            unitLabel: p.unitLabel,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.stl')) {
        const p = parseStlBuffer(inner);
        if (p) {
          bestGeom = {
            source: 'STL_PARSER',
            fileName: key,
            family: `STL inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.obj')) {
        const p = parseObjContent(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'OBJ_PARSER',
            fileName: key,
            family: `OBJ inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.sat')) {
        const p = parseSatContent(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'SAT_PARSER',
            fileName: key,
            family: `ACIS SAT inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.ply')) {
        const p = parsePlyContent(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'PLY_PARSER',
            fileName: key,
            family: `PLY inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.gltf')) {
        const p = parseGltfJson(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'GLTF_PARSER',
            fileName: key,
            family: `glTF inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
            unitLabel: p.unitLabel,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.glb')) {
        const p = parseGlbBuffer(inner);
        if (p) {
          bestGeom = {
            source: 'GLTF_PARSER',
            fileName: key,
            family: `GLB inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
            unitLabel: p.unitLabel,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.model')) {
        const p = parse3mfModelXml(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'THREE_MF_PARSER',
            fileName: key,
            family: `3MF inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: p.thicknessMm,
            unitLabel: p.unitLabel,
          };
        }
        scannedCount++;
      } else if (!bestGeom && lower.endsWith('.svg')) {
        const p = parseSvgDimensions(decoder.decode(inner));
        if (p) {
          bestGeom = {
            source: 'SVG_PARSER',
            fileName: key,
            family: `SVG inside ${fileName}`,
            lengthMm: p.lengthMm,
            widthMm: p.widthMm,
            thicknessMm: null,
            unitLabel: p.unitLabel,
          };
        }
        scannedCount++;
      } else if (/\.(txt|csv|md|xml)$/i.test(lower) && inner.byteLength < 500_000) {
        const raw = decoder.decode(inner);
        const clean = lower.endsWith('.xml') ? raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : raw;
        if (/\d+(?:\.\d+)?\s*[x×*]\s*\d+/i.test(clean)) {
          texts.push(clean.slice(0, 4000));
        }
        scannedCount++;
      } else if (!previewBlob && /\.(png|jpe?g)$/i.test(lower) && inner.byteLength > 4000) {
        const copy = new Uint8Array(inner.length);
        copy.set(inner);
        previewBlob = new Blob([copy], { type: lower.endsWith('.png') ? 'image/png' : 'image/jpeg' });
      }
    }

    return {
      source: bestGeom?.source ?? 'ZIP_ARCHIVE',
      text: texts.join('\n').slice(0, 12000),
      geometry: bestGeom,
      previewBlob,
      summaryNote: bestGeom
        ? `Extracted ${bestGeom.family}: ${bestGeom.lengthMm}×${bestGeom.widthMm}${bestGeom.thicknessMm ? `×${bestGeom.thicknessMm}` : ''} mm (scanned ${scannedCount} file(s)).`
        : `Unpacked ${entryNames.length} file(s) from ${fileName} (scanned ${scannedCount}).`,
    };
  } catch (err) {
    console.warn('ZIP extraction failed:', err);
    return null;
  }
}
