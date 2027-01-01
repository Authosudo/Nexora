import { env } from '../config/env';
import {
  buildMaterialRequirements,
  computePartWeightKg,
  extractSpecsFromText,
  matchMaterialFromText,
  type BomDraftItem,
  type CadGeometryHint,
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
  cadGeometry?: CadGeometryHint | null;
}): Promise<ExtractedSpecResult> {
  const hasImage = Boolean(input.imageBase64 && input.imageMimeType);

  if (!env.geminiApiKey || !hasImage) {
    return extractSpecsFromText({
      title: input.title,
      drawingName: input.drawingName,
      description: input.description,
      drawingText: input.drawingText,
      enquiryQuantity: input.enquiryQuantity,
      materialsMaster: input.materialsMaster,
      hasUnparsedImage: hasImage,
      cadGeometry: input.cadGeometry ?? null,
    });
  }

  try {
    const cleanBase64 = input.imageBase64!.replace(/^data:[^;]+;base64,/, '');
    const prompt = [
      'You are an industrial mechanical engineering drawing reader.',
      'Extract ALL components, dimensions, materials, tolerances, and quantities explicitly visible in the attached drawing/image OR text.',
      'CRITICAL: Do NOT invent or assume any value not explicitly shown. Return null if missing.',
      'Return strict JSON:',
      '{',
      '  "components": [{',
      '    "description": string,',
      '    "shape": "RECTANGULAR" | "CYLINDRICAL" | "HOLLOW_TUBE",',
      '    "lengthMm": number | null,',
      '    "widthMm": number | null,',
      '    "thicknessMm": number | null,',
      '    "outerDiameterMm": number | null,',
      '    "innerDiameterMm": number | null,',
      '    "materialName": string | null,',
      '    "qtyPerUnit": number',
      '  }],',
      '  "toleranceMm": number | null,',
      '  "orderQuantity": number | null,',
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

    if (!res.ok) throw new Error(`Gemini Vision HTTP ${res.status}`);

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const parsed = JSON.parse(payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}') as {
      components?: Array<{
        description?: string;
        shape?: 'RECTANGULAR' | 'CYLINDRICAL' | 'HOLLOW_TUBE';
        lengthMm?: number | null;
        widthMm?: number | null;
        thicknessMm?: number | null;
        outerDiameterMm?: number | null;
        innerDiameterMm?: number | null;
        materialName?: string | null;
        qtyPerUnit?: number;
      }>;
      toleranceMm?: number | null;
      orderQuantity?: number | null;
      processes?: string[];
      notes?: string;
      missingFields?: string[];
    };

    const comps = Array.isArray(parsed.components) ? parsed.components : [];
    const bomItems: BomDraftItem[] = comps.map((c, idx) => {
      const shape = c.shape ?? 'RECTANGULAR';
      const mat = matchMaterialFromText(
        [c.materialName ?? '', input.description ?? ''].join(' '),
        input.materialsMaster
      );
      const wt =
        mat.density !== null
          ? computePartWeightKg({
              shape,
              lengthMm: c.lengthMm ?? null,
              widthMm: c.widthMm ?? null,
              thicknessMm: c.thicknessMm ?? null,
              outerDiameterMm: c.outerDiameterMm ?? null,
              innerDiameterMm: c.innerDiameterMm ?? null,
              densityGcm3: mat.density,
            }) ?? 0
          : 0;
      return {
        itemCode: `BOM-${String(idx + 1).padStart(2, '0')}`,
        description: c.description?.trim() || `${input.title} Part ${idx + 1}`,
        material: mat.name ?? c.materialName ?? 'UNSPECIFIED (Verify)',
        lengthMm: c.lengthMm ?? 0,
        widthMm: shape === 'RECTANGULAR' ? (c.widthMm ?? 0) : (c.outerDiameterMm ?? 0),
        thicknessMm: shape === 'RECTANGULAR' ? (c.thicknessMm ?? 0) : (c.innerDiameterMm ?? 0),
        qtyPerUnit: Math.max(1, Number(c.qtyPerUnit) || 1),
        unitWeightKg: wt,
        scrapPct: mat.scrapPct ?? 0,
      };
    });

    const first = comps[0];
    const primaryMat = matchMaterialFromText(
      [first?.materialName ?? '', input.description ?? ''].join(' '),
      input.materialsMaster
    );

    const { rows: materialSummary, materialCostPerUnit, totalMaterialCost } =
      buildMaterialRequirements(bomItems, input.enquiryQuantity, input.materialsMaster);

    const warnings: string[] = [];
    if (parsed.orderQuantity && parsed.orderQuantity !== input.enquiryQuantity) {
      warnings.push(
        `Quantity mismatch: drawing shows ${parsed.orderQuantity} pcs, enquiry quantity is ${input.enquiryQuantity}.`
      );
    }
    const missingFields = Array.isArray(parsed.missingFields) ? parsed.missingFields : [];

    return {
      source: 'GEMINI_VISION',
      confidence: missingFields.length === 0 && warnings.length === 0 && bomItems.length > 0 ? 'COMPLETE' : 'PARTIAL',
      dimensions: {
        shape: first?.shape ?? 'RECTANGULAR',
        lengthMm: first?.lengthMm ?? null,
        widthMm: first?.widthMm ?? null,
        thicknessMm: first?.thicknessMm ?? null,
        outerDiameterMm: first?.outerDiameterMm ?? null,
        innerDiameterMm: first?.innerDiameterMm ?? null,
        toleranceMm: parsed.toleranceMm ?? null,
      },
      materialName: primaryMat.name ?? first?.materialName ?? null,
      materialMatchedCode: primaryMat.code,
      densityGcm3: primaryMat.density,
      ratePerKg: primaryMat.ratePerKg,
      scrapPct: primaryMat.scrapPct,
      detectedQuantity: parsed.orderQuantity ?? null,
      detectedProcesses: Array.isArray(parsed.processes) ? parsed.processes : [],
      bomItems,
      materialSummary,
      estimatedMaterialCostPerUnit: materialCostPerUnit,
      estimatedTotalMaterialCost: totalMaterialCost,
      summary:
        parsed.notes ||
        `Vision extracted ${bomItems.length} BOM item(s) from ${input.drawingName || 'uploaded image'}.`,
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
      cadGeometry: input.cadGeometry ?? null,
    });
    fallback.warnings.unshift(
      `Vision API fallback (${err instanceof Error ? err.message : 'unavailable'}). Used text parser instead.`
    );
    return fallback;
  }
}
