import { env } from '../config/env';
import {
  computePartWeightKg,
  extractSpecsFromText,
  matchMaterialFromText,
  type ExtractedSpecResult,
  type MaterialLookup,
} from './specExtractor';

export async function extractSpecsFromDrawingWithVision(input: {
  title: string;
  drawingName?: string | null;
  description?: string | null;
  drawingText?: string | null;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  enquiryQuantity: number;
  materialsMaster: MaterialLookup[];
}): Promise<ExtractedSpecResult> {
  const hasImage = Boolean(input.imageBase64 && input.imageMimeType);

  // If Gemini Vision API key is missing or no binary image/pdf attached, run strict text parser
  if (!env.geminiApiKey || !hasImage) {
    return extractSpecsFromText({
      title: input.title,
      drawingName: input.drawingName,
      description: input.description,
      drawingText: input.drawingText,
      enquiryQuantity: input.enquiryQuantity,
      materialsMaster: input.materialsMaster,
      hasUnparsedImage: hasImage,
    });
  }

  try {
    const cleanBase64 = input.imageBase64!.replace(/^data:[^;]+;base64,/, '');
    const prompt = [
      'You are an industrial mechanical engineering drawing reader.',
      'Extract ONLY exact specifications explicitly visible in the attached drawing/image OR written in the provided text.',
      'CRITICAL: Do NOT invent, assume, or estimate any dimension, tolerance, material, or quantity that is not explicitly shown. Return null if missing.',
      'Return strict JSON with keys:',
      '{',
      '  "shape": "RECTANGULAR" | "CYLINDRICAL" | "HOLLOW_TUBE",',
      '  "lengthMm": number | null,',
      '  "widthMm": number | null,',
      '  "thicknessMm": number | null,',
      '  "outerDiameterMm": number | null,',
      '  "innerDiameterMm": number | null,',
      '  "toleranceMm": number | null,',
      '  "materialName": string | null,',
      '  "quantity": number | null,',
      '  "processes": string[],',
      '  "notes": string,',
      '  "missingFields": string[]',
      '}',
      `Component title: ${input.title}`,
      `Description: ${input.description ?? ''}`,
      `Additional notes: ${input.drawingText ?? ''}`,
    ].join('\n');

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: input.imageMimeType, data: cleanBase64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Gemini Vision HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(rawText) as {
      shape?: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE';
      lengthMm?: number | null;
      widthMm?: number | null;
      thicknessMm?: number | null;
      outerDiameterMm?: number | null;
      innerDiameterMm?: number | null;
      toleranceMm?: number | null;
      materialName?: string | null;
      quantity?: number | null;
      processes?: string[];
      notes?: string;
      missingFields?: string[];
    };

    const mat = matchMaterialFromText(
      [parsed.materialName ?? '', input.description ?? '', input.drawingText ?? ''].join(' '),
      input.materialsMaster
    );

    const shape = parsed.shape ?? 'RECTANGULAR';
    const weight =
      mat.density !== null
        ? computePartWeightKg({
            shape,
            lengthMm: parsed.lengthMm ?? null,
            widthMm: parsed.widthMm ?? null,
            thicknessMm: parsed.thicknessMm ?? null,
            outerDiameterMm: parsed.outerDiameterMm ?? null,
            innerDiameterMm: parsed.innerDiameterMm ?? null,
            densityGcm3: mat.density,
          })
        : null;

    const warnings: string[] = [];
    if (parsed.quantity && parsed.quantity !== input.enquiryQuantity) {
      warnings.push(
        `Quantity mismatch: drawing shows ${parsed.quantity} pcs, enquiry order quantity is ${input.enquiryQuantity}.`
      );
    }
    if (mat.name && mat.ratePerKg === null) {
      warnings.push(
        `Material "${mat.name}" found in drawing has no ₹/kg rate in Materials Master.`
      );
    }

    const missingFields = Array.isArray(parsed.missingFields) ? parsed.missingFields : [];
    const estimatedMaterialCostPerUnit =
      weight !== null && mat.ratePerKg !== null && mat.scrapPct !== null
        ? Math.round(weight * (1 + mat.scrapPct / 100) * mat.ratePerKg * 100) / 100
        : null;

    return {
      source: 'GEMINI_VISION',
      confidence: missingFields.length === 0 && warnings.length === 0 ? 'COMPLETE' : 'PARTIAL',
      dimensions: {
        shape,
        lengthMm: parsed.lengthMm ?? null,
        widthMm: parsed.widthMm ?? null,
        thicknessMm: parsed.thicknessMm ?? null,
        outerDiameterMm: parsed.outerDiameterMm ?? null,
        innerDiameterMm: parsed.innerDiameterMm ?? null,
        toleranceMm: parsed.toleranceMm ?? null,
      },
      materialName: mat.name ?? parsed.materialName ?? null,
      materialMatchedCode: mat.code,
      densityGcm3: mat.density,
      ratePerKg: mat.ratePerKg,
      scrapPct: mat.scrapPct,
      detectedQuantity: parsed.quantity ?? null,
      detectedProcesses: Array.isArray(parsed.processes) ? parsed.processes : [],
      bomItems: [
        {
          itemCode: 'BOM-01',
          description: input.title,
          material: mat.name ?? parsed.materialName ?? 'UNSPECIFIED (Verify)',
          lengthMm: parsed.lengthMm ?? 0,
          widthMm: shape === 'RECTANGULAR' ? (parsed.widthMm ?? 0) : (parsed.outerDiameterMm ?? 0),
          thicknessMm:
            shape === 'RECTANGULAR' ? (parsed.thicknessMm ?? 0) : (parsed.innerDiameterMm ?? 0),
          qtyPerUnit: 1,
          unitWeightKg: weight ?? 0,
          scrapPct: mat.scrapPct ?? 0,
        },
      ],
      estimatedMaterialCostPerUnit,
      summary: parsed.notes || `Vision extracted specs from ${input.drawingName || 'uploaded image'}.`,
      missingFields,
      warnings,
    };
  } catch (err) {
    const fallback = extractSpecsFromText({
      title: input.title,
      drawingName: input.drawingName,
      description: input.description,
      drawingText: input.drawingText,
      enquiryQuantity: input.enquiryQuantity,
      materialsMaster: input.materialsMaster,
      hasUnparsedImage: true,
    });
    fallback.warnings.unshift(
      `Vision API fallback (${err instanceof Error ? err.message : 'unavailable'}). Used text parser instead.`
    );
    return fallback;
  }
}
