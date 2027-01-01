/**
 * Client-side PDF stream decompressor (/FlateDecode via native DecompressionStream),
 * embedded raster JPEG extractor, and lazy-loaded Tesseract.js OCR runner.
 * Works 100% in the browser — including static Vercel deployments with no backend or API key.
 */

function findSubsequence(haystack: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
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
        // Octal escape sequence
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

function extractEmbeddedJpegs(bytes: Uint8Array): Blob[] {
  const blobs: Blob[] = [];
  let pos = 0;
  while (pos < bytes.length - 4 && blobs.length < 2) {
    // Look for JPEG SOI (FF D8 FF)
    if (bytes[pos] === 0xff && bytes[pos + 1] === 0xd8 && bytes[pos + 2] === 0xff) {
      let end = -1;
      for (let k = pos + 3; k < bytes.length - 1; k++) {
        if (bytes[k] === 0xff && bytes[k + 1] === 0xd9) {
          end = k + 2;
          break;
        }
      }
      if (end > pos && end - pos >= 5000) {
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

    // Check preceding object dictionary for /FlateDecode
    const dictSlice = bytes.subarray(Math.max(0, startIdx - 400), startIdx);
    const dictText = new TextDecoder('latin1').decode(dictSlice);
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

  const joined = collected
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

  const embeddedImages = extractEmbeddedJpegs(bytes);
  return {
    text: joined.slice(0, 15000),
    decompressedStreams,
    embeddedImages,
  };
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
