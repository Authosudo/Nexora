import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Lock,
  Mail,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MaskedValue } from '../components/MaskedValue';
import { PermissionGate } from '../components/PermissionGate';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import {
  decodeTiffToPngBlob,
  extractFromZipPackage,
  extractPdfWithPdfJs,
  extractPreviewImageFromBinary,
  parseDwgWithWasm,
  runBrowserOcr,
} from '../lib/drawingReader';
import {
  buildMaterialRequirements,
  classifyCadFile,
  detectDwgVersion,
  extractDxfAnnotations,
  extractSpecsFromText,
  extractVerifiedHintsFromBinary,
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
  type CadGeometryHint,
  type ExtractedSpecResult,
  type ExtractionSource,
} from '../lib/specExtractor';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const SOURCE_LABELS: Record<ExtractionSource, string> = {
  GEMINI_VISION: 'Gemini Vision AI',
  LOCAL_OCR: 'In-Browser Drawing OCR (Tesseract)',
  PDF_PARSER: 'PDF.js Document & Vector Parser',
  DWG_PARSER: 'Native AutoCAD DWG Parser (LibreDWG WASM)',
  DXF_PARSER: 'AutoCAD DXF Geometry & Text Parser',
  STEP_PARSER: 'STEP 3D CAD Parser',
  IGES_PARSER: 'IGES 3D CAD Parser',
  STL_PARSER: 'STL 3D Mesh Parser',
  OBJ_PARSER: 'Wavefront OBJ Parser',
  SVG_PARSER: 'SVG Vector & Text Parser',
  THREE_MF_PARSER: '3MF 3D Package Parser',
  GLTF_PARSER: 'glTF / GLB 3D Parser',
  PLY_PARSER: 'PLY 3D Mesh Parser',
  SAT_PARSER: 'ACIS SAT Solid Parser',
  EXCEL_PARSER: 'Excel Workbook (XLSX) Parser',
  DOCX_PARSER: 'Word Document (DOCX) Parser',
  ZIP_ARCHIVE: 'ZIP Drawing Package Scanner',
  CAD_BINARY: 'CAD Binary & Preview Inspector',
  TEXT_PARSER: 'Engineering Spec Parser',
};
import {
  deleteEnquiry,
  fetchEnquiryById,
  fetchMaterials,
  fetchSettings,
  generateQuotation,
  runAiExtraction,
  sendGmailEmail,
  updateEnquiryBom,
  updateEnquiryCosting,
  updateEnquiryDetails,
  updateEnquiryStatus,
} from '../services/api';
import type {
  BomItem,
  CompanySettings,
  Enquiry,
  EnquiryStatus,
  Material,
  ProcessCost,
  Quotation,
} from '../types';

const STATUS_OPTIONS: EnquiryStatus[] = ['DRAFT', 'IN_PROGRESS', 'COSTED', 'QUOTED', 'WON', 'LOST'];

function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `₹${value.toLocaleString('en-IN')}`;
}

export const EnquiryDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser, token, mode, can } = useAuth();
  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [materialsMaster, setMaterialsMaster] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewQuote, setPreviewQuote] = useState<Quotation | null>(null);

  // Steps 1-4 state
  const [metaForm, setMetaForm] = useState({
    title: '',
    partNumber: '',
    quantity: 1,
    targetDate: '',
    notes: '',
  });

  // Steps 5-6 BOM state
  const [bomItems, setBomItems] = useState<BomItem[]>([]);
  const [drawingName, setDrawingName] = useState('');
  const [drawingNotes, setDrawingNotes] = useState('');
  const [drawingText, setDrawingText] = useState('');
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; mimeType: string } | null>(null);
  const [attachedFileMeta, setAttachedFileMeta] = useState<{
    name: string;
    family: string;
    sizeBytes: number;
    status: 'parsed' | 'vision' | 'metadata';
    note: string;
  } | null>(null);
  const [cadGeometry, setCadGeometry] = useState<CadGeometryHint | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [lastExtraction, setLastExtraction] = useState<ExtractedSpecResult | null>(null);

  // Step 7 Costing & Process Costs state
  const [processCosts, setProcessCosts] = useState<ProcessCost[]>([]);
  const [costForm, setCostForm] = useState({
    materialCost: 0,
    machineCost: 0,
    labourCost: 0,
    toolingCost: 0,
    overheadPct: 15,
    profitMarginPct: 20,
  });

  // Step 8 Quote options
  const [quoteOpts, setQuoteOpts] = useState({ validityDays: 30, deliveryWeeks: 4 });

  const hydrateFromEnquiry = (data: Enquiry) => {
    setEnquiry(data);
    setMetaForm({
      title: data.title,
      partNumber: data.partNumber,
      quantity: data.quantity,
      targetDate: data.targetDate ? data.targetDate.slice(0, 10) : '',
      notes: data.notes ?? '',
    });
    setBomItems(data.bomItems);
    setDrawingName(data.drawingName ?? '');
    setDrawingNotes(data.drawingNotes ?? '');
    setProcessCosts(data.processCosts ?? []);
    setCostForm({
      materialCost: data.materialCost ?? 0,
      machineCost: data.machineCost ?? 0,
      labourCost: data.labourCost ?? 0,
      toolingCost: data.toolingCost ?? 0,
      overheadPct: data.overheadPct ?? 15,
      profitMarginPct: data.profitMarginPct ?? 20,
    });
  };

  const load = async () => {
    if (!id || !currentUser) return;
    setLoading(true);
    try {
      const [data, cfg, mats] = await Promise.all([
        fetchEnquiryById(id, mode, token, currentUser),
        fetchSettings(mode, token, currentUser),
        fetchMaterials(mode, token, currentUser.workspaceId),
      ]);
      setSettings(cfg);
      setMaterialsMaster(mats);
      if (data) hydrateFromEnquiry(data);
      else setEnquiry(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load enquiry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDrawingText('');
    setAttachedImage(null);
    setAttachedFileMeta(null);
    setCadGeometry(null);
    setIsDraggingFile(false);
    setOcrStatus(null);
    setLastExtraction(null);
    setPreviewQuote(null);
    setNotice(null);
    setError(null);
    void load();
  }, [id, currentUser?.id, currentUser?.role, token, mode]);

  if (!currentUser) return null;
  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading 8-step manufacturing workflow...</div>;
  }
  if (!enquiry) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-rose-700">Enquiry not found.</p>
        <Link to="/enquiries" className="text-sm font-semibold text-nexora-blue hover:underline">
          ← Back to Enquiries
        </Link>
      </div>
    );
  }

  const canEditEnquiry = can('enquiry:create_edit');
  const canEditBom = can('bom:edit');
  const canViewEditCosting = can('costing:view_edit');
  const canSeeQuoteTotal = currentUser.role !== 'VIEWER';
  const canDeleteEnquiry = can('users:manage');

  const safeNum = (v: number) => (Number.isFinite(v) && v >= 0 ? v : 0);
  const baseCost =
    safeNum(costForm.materialCost) +
    safeNum(costForm.machineCost) +
    safeNum(costForm.labourCost) +
    safeNum(costForm.toolingCost);
  const withOverhead = baseCost * (1 + safeNum(costForm.overheadPct) / 100);
  const computedUnitPrice = Math.round(withOverhead * (1 + safeNum(costForm.profitMarginPct) / 100));
  const computedTotalPrice = computedUnitPrice * enquiry.quantity;

  const flashNotice = (msg: string) => {
    setError(null);
    setNotice(msg);
  };

  const handleSaveMeta = async () => {
    if (!metaForm.title.trim() || !metaForm.partNumber.trim()) {
      setError('Component title and Part Number cannot be empty.');
      return;
    }
    const qty = Number(metaForm.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Order quantity must be a positive whole number.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateEnquiryDetails(
        enquiry.id,
        {
          title: metaForm.title.trim(),
          partNumber: metaForm.partNumber.trim(),
          quantity: Math.floor(qty),
          targetDate: metaForm.targetDate || null,
          notes: metaForm.notes,
        },
        mode,
        token,
        currentUser
      );
      hydrateFromEnquiry(updated);
      if (canEditBom && updated.bomItems.length === 0) {
        const quickCheck = extractSpecsFromText({
          title: metaForm.title.trim(),
          description: metaForm.notes,
          enquiryQuantity: Math.floor(qty),
          materialsMaster,
        });
        if (quickCheck.bomItems.length > 0) {
          await runExtractionWith({
            drawingName: drawingName.trim() || `${metaForm.partNumber.trim()}_specs`,
            drawingText,
            imageBase64: attachedImage?.dataUrl ?? null,
            imageMimeType: attachedImage?.mimeType ?? null,
            cadGeometry,
          });
          return;
        }
      }
      flashNotice('Steps 1–4 enquiry specifications updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update enquiry.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (status: EnquiryStatus) => {
    try {
      const updated = await updateEnquiryStatus(enquiry.id, status, mode, token, currentUser);
      hydrateFromEnquiry(updated);
      flashNotice(`Pipeline status moved to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change status.');
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete ${enquiry.enquiryNo} permanently?`)) return;
    try {
      await deleteEnquiry(enquiry.id, mode, token, currentUser);
      navigate('/enquiries');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete enquiry.');
    }
  };

  const runExtractionWith = async (payload: {
    drawingName: string;
    drawingText: string;
    imageBase64: string | null;
    imageMimeType: string | null;
    cadGeometry?: CadGeometryHint | null;
  }) => {
    setSaving(true);
    setError(null);
    try {
      const { enquiry: updated, extraction } = await runAiExtraction(
        enquiry.id,
        payload,
        mode,
        token,
        currentUser
      );
      hydrateFromEnquiry(updated);
      setLastExtraction(extraction);
      flashNotice(
        `Processed via ${SOURCE_LABELS[extraction.source]}: ${extraction.bomItems.length} BOM item(s) (${extraction.confidence}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spec extraction failed.');
    } finally {
      setSaving(false);
    }
  };

  const processUploadedFile = async (file: File) => {
    setError(null);
    setDrawingName(file.name);
    const info = classifyCadFile(file.name);
    const ext = info.extension;

    try {
      // 1) Open 2D/3D CAD formats parsed directly in-browser (no server size limits)
      if (ext === 'dxf') {
        const text = await file.text();
        const box = parseDxfBoundingBox(text);
        const annotations = extractDxfAnnotations(text);
        const mergedText = annotations
          ? [drawingText.trim(), annotations].filter(Boolean).join('\n')
          : drawingText;
        if (annotations) setDrawingText(mergedText);
        const hint: CadGeometryHint = {
          source: box ? 'DXF_PARSER' : annotations ? 'DXF_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: box?.lengthMm ?? null,
          widthMm: box?.widthMm ?? null,
          thicknessMm: box?.thicknessMm ?? null,
          fileSizeBytes: file.size,
          detailNote: box
            ? null
            : 'DXF file attached, but no readable $EXTMIN/$EXTMAX or entity geometry was found. Paste dimensions below.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: box || annotations ? 'parsed' : 'metadata',
          note: box
            ? `DXF measured ${box.lengthMm}×${box.widthMm}${box.thicknessMm ? `×${box.thicknessMm}` : ''} mm${annotations ? ' + annotations read' : ''}.`
            : annotations
              ? `Read embedded DXF text annotations (${annotations.length} chars).`
              : hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText: mergedText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      if (ext === 'step' || ext === 'stp') {
        const text = await file.text();
        const parsed = parseStepContent(text);
        const hasDims = Boolean(parsed?.lengthMm && parsed?.widthMm);
        const hint: CadGeometryHint = {
          source: hasDims ? 'STEP_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: parsed?.thicknessMm ?? null,
          unitLabel: parsed?.unitLabel ?? null,
          partNames: parsed?.productNames ?? [],
          fileSizeBytes: file.size,
          detailNote: parsed
            ? `STEP (${parsed.unitLabel}, ${parsed.pointCount} points${
                parsed.productNames.length > 0 ? `, parts: ${parsed.productNames.slice(0, 4).join(', ')}` : ''
              }) parsed successfully.`
            : 'STEP file attached, but no readable ISO-10303-21 CARTESIAN_POINT entities were found. Enter dimensions manually.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: hasDims ? 'parsed' : 'metadata',
          note: hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      if (ext === 'iges' || ext === 'igs') {
        const text = await file.text();
        const parsed = parseIgesContent(text);
        const hasDims = Boolean(parsed?.lengthMm && parsed?.widthMm);
        const hint: CadGeometryHint = {
          source: hasDims ? 'IGES_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: parsed?.thicknessMm ?? null,
          unitLabel: parsed?.unitLabel ?? null,
          fileSizeBytes: file.size,
          detailNote: parsed
            ? `IGES (${parsed.unitLabel}, ${parsed.entityCount} geometry entities) bounding box extracted.`
            : 'IGES file attached, but no line/point bounding entities were detected. Paste dimensions below or export STEP/DXF.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: hasDims ? 'parsed' : 'metadata',
          note: hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      if (ext === 'stl') {
        const buf = await file.arrayBuffer();
        const parsed = parseStlBuffer(new Uint8Array(buf));
        const hint: CadGeometryHint = {
          source: parsed ? 'STL_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: `${info.family}${parsed ? ` (${parsed.format})` : ''}`,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: parsed?.thicknessMm ?? null,
          fileSizeBytes: file.size,
          detailNote: parsed
            ? `STL ${parsed.format} mesh (${parsed.triangleCount.toLocaleString()} triangles) bounding box measured: ${parsed.lengthMm}×${parsed.widthMm}${parsed.thicknessMm ? `×${parsed.thicknessMm}` : ''} mm.`
            : 'STL file attached, but no valid triangle vertices were found.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: hint.family,
          sizeBytes: file.size,
          status: parsed ? 'parsed' : 'metadata',
          note: hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      if (ext === 'obj') {
        const text = await file.text();
        const parsed = parseObjContent(text);
        const hint: CadGeometryHint = {
          source: parsed ? 'OBJ_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: parsed?.thicknessMm ?? null,
          fileSizeBytes: file.size,
          detailNote: parsed
            ? `OBJ mesh (${parsed.vertexCount.toLocaleString()} vertices) bounding box measured.`
            : 'OBJ file attached, but no vertex ("v x y z") records were found.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: parsed ? 'parsed' : 'metadata',
          note: hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      if (ext === 'svg') {
        const text = await file.text();
        const parsed = parseSvgDimensions(text);
        const hint: CadGeometryHint = {
          source: parsed ? 'SVG_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: null,
          unitLabel: parsed?.unitLabel ?? null,
          fileSizeBytes: file.size,
          detailNote: parsed
            ? `SVG bounds (${parsed.unitLabel}) detected: ${parsed.lengthMm}×${parsed.widthMm} mm. Add sheet thickness in BOM or notes.`
            : 'SVG attached, but no width/height/viewBox found.',
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: parsed ? 'parsed' : 'metadata',
          note: hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      // 2) Native AutoCAD DWG parser (LibreDWG WebAssembly — NO conversion to DXF needed!)
      if (ext === 'dwg') {
        const arrayBuf = await file.arrayBuffer();
        const fullBuf = new Uint8Array(arrayBuf);
        const dwgVer = detectDwgVersion(fullBuf);
        setOcrStatus('Loading native AutoCAD DWG engine...');
        let wasmResult: Awaited<ReturnType<typeof parseDwgWithWasm>> = null;
        try {
          wasmResult = await parseDwgWithWasm(arrayBuf, (_pct, status) => setOcrStatus(status));
        } finally {
          setOcrStatus(null);
        }

        let extractedText = wasmResult?.annotations ?? '';
        let previewDataUrl: string | null = null;
        if (wasmResult?.thumbnailBlob) {
          previewDataUrl = await new Promise<string | null>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
            r.onerror = () => resolve(null);
            r.readAsDataURL(wasmResult!.thumbnailBlob!);
          });
          if (previewDataUrl) {
            setAttachedImage({ dataUrl: previewDataUrl, mimeType: wasmResult.thumbnailBlob.type });
          }
          // If WASM found neither geometry nor text, OCR the embedded DWG thumbnail preview
          if (!wasmResult.lengthMm && !extractedText.trim()) {
            setOcrStatus('Reading DWG preview thumbnail with OCR...');
            try {
              extractedText = await runBrowserOcr(wasmResult.thumbnailBlob, (pct, st) =>
                setOcrStatus(`DWG thumbnail OCR (${pct}%): ${st}`)
              );
            } catch {
              // ignore thumbnail OCR error
            } finally {
              setOcrStatus(null);
            }
          }
        }

        // Conservative binary scan backup if WASM didn't return annotations
        if (!extractedText.trim()) {
          extractedText = extractVerifiedHintsFromBinary(fullBuf);
        }

        const hasGeom = Boolean(wasmResult?.lengthMm && wasmResult?.widthMm);
        const hasAny = hasGeom || Boolean(extractedText.trim());
        const mergedText = extractedText
          ? [drawingText.trim(), extractedText].filter(Boolean).join('\n')
          : drawingText;
        if (extractedText) setDrawingText(mergedText);

        const hint: CadGeometryHint = {
          source: hasGeom || (wasmResult && extractedText) ? 'DWG_PARSER' : 'CAD_BINARY',
          fileName: file.name,
          family: dwgVer ? `AutoCAD DWG — ${dwgVer}` : info.family,
          lengthMm: wasmResult?.lengthMm ?? null,
          widthMm: wasmResult?.widthMm ?? null,
          thicknessMm: wasmResult?.thicknessMm ?? null,
          unitLabel: wasmResult?.unitLabel ?? null,
          fileSizeBytes: file.size,
          detailNote: hasGeom
            ? null
            : hasAny
              ? null
              : `${dwgVer ?? 'AutoCAD DWG'} parsed (${wasmResult?.entityCount ?? 0} entities), no dimensions detected. Verify or enter manually.`,
        };
        if (!previewDataUrl) setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: hint.family,
          sizeBytes: file.size,
          status: hasAny ? 'parsed' : 'metadata',
          note: hasGeom
            ? `DWG parsed natively (${wasmResult!.entityCount} entities, ${wasmResult!.unitLabel}): ${wasmResult!.lengthMm}×${wasmResult!.widthMm}${wasmResult!.thicknessMm ? `×${wasmResult!.thicknessMm}` : ''} mm${extractedText ? ' + annotations' : ''}.`
            : extractedText
              ? `Read annotations directly from ${dwgVer ?? 'DWG'} (${extractedText.length} chars).`
              : hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText: mergedText,
          imageBase64: previewDataUrl,
          imageMimeType: previewDataUrl ? wasmResult?.thumbnailBlob?.type ?? 'image/png' : null,
          cadGeometry: hint,
        });
        return;
      }

      // 2b) Additional native 3D open formats: ACIS SAT, PLY, glTF, GLB
      if (ext === 'sat' || ext === 'ply' || ext === 'gltf' || ext === 'glb') {
        let parsed: { lengthMm: number; widthMm: number; thicknessMm: number | null; unitLabel?: string } | null = null;
        let src: ExtractionSource = 'CAD_BINARY';
        if (ext === 'sat') {
          parsed = parseSatContent(await file.text());
          src = 'SAT_PARSER';
        } else if (ext === 'ply') {
          parsed = parsePlyContent(await file.text());
          src = 'PLY_PARSER';
        } else if (ext === 'gltf') {
          parsed = parseGltfJson(await file.text());
          src = 'GLTF_PARSER';
        } else if (ext === 'glb') {
          parsed = parseGlbBuffer(new Uint8Array(await file.arrayBuffer()));
          src = 'GLTF_PARSER';
        }
        const hint: CadGeometryHint = {
          source: parsed ? src : 'CAD_BINARY',
          fileName: file.name,
          family: info.family,
          lengthMm: parsed?.lengthMm ?? null,
          widthMm: parsed?.widthMm ?? null,
          thicknessMm: parsed?.thicknessMm ?? null,
          unitLabel: parsed?.unitLabel ?? null,
          fileSizeBytes: file.size,
          detailNote: parsed
            ? null
            : `${info.family} attached, but no readable bounding-box geometry was found.`,
        };
        setAttachedImage(null);
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: parsed ? 'parsed' : 'metadata',
          note: parsed
            ? `${info.family} bounding box: ${parsed.lengthMm}×${parsed.widthMm}${parsed.thicknessMm ? `×${parsed.thicknessMm}` : ''} mm.`
            : hint.detailNote ?? info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: hint,
        });
        return;
      }

      // 2c) ZIP-based CAD, Office & Archive formats (.3mf, .xlsx, .xlsm, .docx, .f3d, .zip)
      if (['3mf', 'xlsx', 'xlsm', 'docx', 'f3d', 'zip'].includes(ext)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setOcrStatus(`Unpacking ${ext.toUpperCase()} package...`);
        let zipResult: Awaited<ReturnType<typeof extractFromZipPackage>> = null;
        try {
          zipResult = await extractFromZipPackage(bytes, ext, file.name, (_pct, st) => setOcrStatus(st));
        } finally {
          setOcrStatus(null);
        }

        if (zipResult) {
          let extractedText = zipResult.text;
          let previewDataUrl: string | null = null;
          if (zipResult.previewBlob) {
            previewDataUrl = await new Promise<string | null>((resolve) => {
              const r = new FileReader();
              r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
              r.onerror = () => resolve(null);
              r.readAsDataURL(zipResult!.previewBlob!);
            });
            if (previewDataUrl) {
              setAttachedImage({ dataUrl: previewDataUrl, mimeType: zipResult.previewBlob.type });
            }
            if (!zipResult.geometry && !extractedText.trim()) {
              setOcrStatus(`Running OCR on embedded preview inside ${ext.toUpperCase()}...`);
              try {
                extractedText = await runBrowserOcr(zipResult.previewBlob, (pct, st) =>
                  setOcrStatus(`Preview OCR (${pct}%): ${st}`)
                );
              } finally {
                setOcrStatus(null);
              }
            }
          }
          const mergedText = extractedText
            ? [drawingText.trim(), extractedText].filter(Boolean).join('\n')
            : drawingText;
          if (extractedText) setDrawingText(mergedText);

          const hint: CadGeometryHint | null =
            zipResult.geometry ??
            (extractedText
              ? {
                  source: zipResult.source,
                  fileName: file.name,
                  family: info.family,
                  lengthMm: null,
                  widthMm: null,
                  thicknessMm: null,
                  fileSizeBytes: file.size,
                  detailNote: null,
                }
              : null);
          setCadGeometry(hint);
          setAttachedFileMeta({
            name: file.name,
            family: info.family,
            sizeBytes: file.size,
            status: zipResult.geometry || extractedText ? 'parsed' : 'metadata',
            note: zipResult.summaryNote,
          });
          await runExtractionWith({
            drawingName: file.name,
            drawingText: mergedText,
            imageBase64: previewDataUrl,
            imageMimeType: previewDataUrl ? zipResult.previewBlob?.type ?? 'image/png' : null,
            cadGeometry: hint,
          });
          return;
        }
      }

      // 3) Plain text / CSV / MD / JSON / XML / RTF specs
      if (
        file.type.startsWith('text/') ||
        ['csv', 'txt', 'md', 'json', 'xml', 'rtf'].includes(ext)
      ) {
        let textContent = (await file.text()).slice(0, 60000);
        if (ext === 'xml') textContent = textContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        setDrawingText(textContent);
        setAttachedImage(null);
        setCadGeometry(null);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: 'parsed',
          note: info.note,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText: textContent,
          imageBase64: null,
          imageMimeType: null,
          cadGeometry: null,
        });
        return;
      }

      // 3b) TIFF scanned drawings (.tif / .tiff) -> utif2 PNG decode -> preview + Tesseract OCR
      if (ext === 'tif' || ext === 'tiff' || file.type === 'image/tiff') {
        setOcrStatus('Decoding TIFF drawing image...');
        const pngBlob = await decodeTiffToPngBlob(new Uint8Array(await file.arrayBuffer()));
        if (pngBlob) {
          const previewUrl = await new Promise<string | null>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
            r.onerror = () => resolve(null);
            r.readAsDataURL(pngBlob);
          });
          if (previewUrl) setAttachedImage({ dataUrl: previewUrl, mimeType: 'image/png' });
          let ocrText = '';
          try {
            ocrText = await runBrowserOcr(pngBlob, (pct, st) =>
              setOcrStatus(`TIFF OCR (${pct}%): ${st}`)
            );
          } finally {
            setOcrStatus(null);
          }
          const mergedText = ocrText
            ? [drawingText.trim(), ocrText].filter(Boolean).join('\n')
            : drawingText;
          if (ocrText) setDrawingText(mergedText);
          const hint: CadGeometryHint | null = ocrText
            ? {
                source: 'LOCAL_OCR',
                fileName: file.name,
                family: info.family,
                lengthMm: null,
                widthMm: null,
                thicknessMm: null,
                fileSizeBytes: file.size,
                detailNote: null,
              }
            : null;
          setCadGeometry(hint);
          setAttachedFileMeta({
            name: file.name,
            family: info.family,
            sizeBytes: file.size,
            status: ocrText ? 'parsed' : 'vision',
            note: ocrText
              ? `Decoded TIFF & read ${ocrText.length} chars via OCR.`
              : 'TIFF decoded for preview, no readable text found.',
          });
          await runExtractionWith({
            drawingName: file.name,
            drawingText: mergedText,
            imageBase64: previewUrl,
            imageMimeType: previewUrl ? 'image/png' : null,
            cadGeometry: hint,
          });
          return;
        }
        setOcrStatus(null);
      }

      // 4) Images & PDF — pdfjs-dist text + canvas render OCR + Tesseract.js OCR
      if (
        (file.type.startsWith('image/') && !file.type.includes('tiff')) ||
        file.type === 'application/pdf' ||
        info.supportsVision
      ) {
        setCadGeometry(null);
        const isPdf = ext === 'pdf' || file.type === 'application/pdf';
        let extractedText = '';
        let detectedSource: ExtractionSource = isPdf ? 'PDF_PARSER' : 'LOCAL_OCR';
        let dataUrl: string | null = null;
        let mimeType =
          file.type ||
          (isPdf
            ? 'application/pdf'
            : ext === 'png'
              ? 'image/png'
              : ext === 'webp'
                ? 'image/webp'
                : ext === 'bmp'
                  ? 'image/bmp'
                  : 'image/jpeg');

        if (!isPdf && file.size <= 8 * 1024 * 1024) {
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Could not read file data.'));
            reader.onerror = () => reject(new Error('File read error.'));
            reader.readAsDataURL(file);
          });
          setAttachedImage({ dataUrl, mimeType });
        }

        if (isPdf) {
          setOcrStatus('Reading PDF with pdf.js engine...');
          try {
            const pdfBytes = new Uint8Array(await file.arrayBuffer());
            const pdfResult = await extractPdfWithPdfJs(pdfBytes, (_pct, status) => {
              setOcrStatus(status);
            });
            extractedText = pdfResult.text;
            detectedSource = pdfResult.usedOcr ? 'LOCAL_OCR' : 'PDF_PARSER';
            if (pdfResult.previewDataUrl) {
              dataUrl = pdfResult.previewDataUrl;
              mimeType = 'image/png';
              setAttachedImage({ dataUrl: pdfResult.previewDataUrl, mimeType: 'image/png' });
            } else if (file.size <= 8 * 1024 * 1024) {
              dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () =>
                  typeof reader.result === 'string'
                    ? resolve(reader.result)
                    : reject(new Error('Could not read PDF.'));
                reader.onerror = () => reject(new Error('File read error.'));
                reader.readAsDataURL(file);
              });
              setAttachedImage({ dataUrl, mimeType: 'application/pdf' });
            }
          } catch (pdfErr) {
            console.warn('PDF/OCR read warning:', pdfErr);
          } finally {
            setOcrStatus(null);
          }
        } else {
          setOcrStatus('Reading drawing image with OCR (0%)...');
          try {
            extractedText = await runBrowserOcr(file, (pct, status) => {
              setOcrStatus(`Drawing OCR (${pct}%): ${status}`);
            });
            detectedSource = 'LOCAL_OCR';
          } catch (ocrErr) {
            console.warn('Browser OCR failed:', ocrErr);
          } finally {
            setOcrStatus(null);
          }
        }

        const mergedText = extractedText
          ? [drawingText.trim(), extractedText].filter(Boolean).join('\n')
          : drawingText;
        if (extractedText) setDrawingText(mergedText);

        const hint: CadGeometryHint | null = extractedText
          ? {
              source: detectedSource,
              fileName: file.name,
              family: info.family,
              lengthMm: null,
              widthMm: null,
              thicknessMm: null,
              fileSizeBytes: file.size,
              detailNote: null,
            }
          : null;
        setCadGeometry(hint);
        setAttachedFileMeta({
          name: file.name,
          family: info.family,
          sizeBytes: file.size,
          status: extractedText ? 'parsed' : 'vision',
          note: extractedText
            ? `Read ${extractedText.length} characters via ${SOURCE_LABELS[detectedSource]}. Verify extracted dimensions below.`
            : isPdf
              ? `PDF rendered but no readable dimension text detected. Verify image clarity or enter dimensions manually.`
              : `No readable text detected by OCR in image. Ensure text is clear or enter dimensions manually.`,
        });
        await runExtractionWith({
          drawingName: file.name,
          drawingText: mergedText,
          imageBase64: dataUrl,
          imageMimeType: dataUrl ? mimeType : null,
          cadGeometry: hint,
        });
        return;
      }

      // 5) Proprietary CAD & any other binary: scan embedded PNG/JPEG preview image (OCR!) + verified dimension hints
      const rawBuf = file.size <= 15 * 1024 * 1024 ? new Uint8Array(await file.arrayBuffer()) : null;
      let embeddedText = rawBuf ? extractVerifiedHintsFromBinary(rawBuf) : '';
      let previewDataUrl: string | null = null;
      let previewMime = 'image/png';
      let usedPreviewOcr = false;

      if (rawBuf) {
        const previewBlob = extractPreviewImageFromBinary(rawBuf);
        if (previewBlob) {
          previewMime = previewBlob.type;
          previewDataUrl = await new Promise<string | null>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
            r.onerror = () => resolve(null);
            r.readAsDataURL(previewBlob);
          });
          if (previewDataUrl) {
            setAttachedImage({ dataUrl: previewDataUrl, mimeType: previewMime });
          }
          if (!embeddedText.trim()) {
            setOcrStatus(`Running OCR on embedded ${info.family} preview...`);
            try {
              const ocrOut = await runBrowserOcr(previewBlob, (pct, st) =>
                setOcrStatus(`CAD preview OCR (${pct}%): ${st}`)
              );
              if (ocrOut.trim()) {
                embeddedText = ocrOut;
                usedPreviewOcr = true;
              }
            } catch {
              // ignore preview OCR error
            } finally {
              setOcrStatus(null);
            }
          }
        } else {
          setAttachedImage(null);
        }
      }

      const mergedText = embeddedText
        ? [drawingText.trim(), embeddedText].filter(Boolean).join('\n')
        : drawingText;
      if (embeddedText) setDrawingText(mergedText);

      const hint: CadGeometryHint = {
        source: usedPreviewOcr ? 'LOCAL_OCR' : 'CAD_BINARY',
        fileName: file.name,
        family: info.family,
        lengthMm: null,
        widthMm: null,
        thicknessMm: null,
        fileSizeBytes: file.size,
        detailNote: embeddedText
          ? null
          : `${info.family} (${formatFileSize(file.size)}) attached. ${info.note}`,
      };
      setCadGeometry(hint);
      setAttachedFileMeta({
        name: file.name,
        family: info.family,
        sizeBytes: file.size,
        status: embeddedText ? 'parsed' : 'metadata',
        note: embeddedText
          ? usedPreviewOcr
            ? `Extracted preview text from ${info.family} via OCR (${embeddedText.length} chars).`
            : `Detected explicit dimension metadata inside ${info.family}.`
          : hint.detailNote ?? info.note,
      });
      await runExtractionWith({
        drawingName: file.name,
        drawingText: mergedText,
        imageBase64: previewDataUrl,
        imageMimeType: previewDataUrl ? previewMime : null,
        cadGeometry: hint,
      });
    } catch (err) {
      setError(`Could not read ${file.name}: ${err instanceof Error ? err.message : 'file read error'}`);
    }
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processUploadedFile(file);
    e.target.value = '';
  };

  const handleAiExtract = async () => {
    const fileLabel = drawingName.trim() || `${enquiry.partNumber || 'spec'}_description`;
    await runExtractionWith({
      drawingName: fileLabel,
      drawingText,
      imageBase64: attachedImage?.dataUrl ?? null,
      imageMimeType: attachedImage?.mimeType ?? null,
      cadGeometry,
    });
  };

  const handleSaveBom = async () => {
    setSaving(true);
    try {
      const updated = await updateEnquiryBom(
        enquiry.id,
        {
          drawingName,
          drawingNotes,
          aiExtracted: enquiry.aiExtracted,
          dimensionsJson: enquiry.dimensionsJson ?? undefined,
          bomItems,
        },
        mode,
        token,
        currentUser
      );
      hydrateFromEnquiry(updated);
      flashNotice('BOM line items & drawing specs saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save BOM.');
    } finally {
      setSaving(false);
    }
  };

  const addBomRow = () => {
    setBomItems((prev) => [
      ...prev,
      {
        id: `bom-new-${Date.now()}`,
        itemCode: `BOM-0${prev.length + 1}`,
        description: 'New Sub-Component',
        material: 'SS 304',
        lengthMm: 100,
        widthMm: 50,
        thicknessMm: 3,
        qtyPerUnit: 1,
        unitWeightKg: 0.25,
        scrapPct: 8,
      },
    ]);
  };

  const addProcessRow = () => {
    setProcessCosts((prev) => [
      ...prev,
      {
        id: `pc-new-${Date.now()}`,
        processName: 'CNC Milling',
        machineName: 'Haas VF-2SS',
        cycleMin: 6,
        machineRate: 1400,
        labourRate: 320,
        setupCost: 1500,
      },
    ]);
  };

  const recalcFromProcesses = () => {
    const qty = Math.max(enquiry.quantity, 1);
    const machineCost = Math.round(
      processCosts.reduce((sum, p) => sum + (p.cycleMin / 60) * p.machineRate + p.setupCost / qty, 0)
    );
    const labourCost = Math.round(
      processCosts.reduce((sum, p) => sum + (p.cycleMin / 60) * p.labourRate, 0)
    );
    setCostForm((prev) => ({ ...prev, machineCost, labourCost }));
    flashNotice(`Auto-calculated Machine (₹${machineCost}/u) and Labour (₹${labourCost}/u) from operations.`);
  };

  const handleSaveCosting = async () => {
    setSaving(true);
    try {
      const updated = await updateEnquiryCosting(
        enquiry.id,
        { ...costForm, processCosts },
        mode,
        token,
        currentUser
      );
      hydrateFromEnquiry(updated);
      flashNotice('Step 7 process operations, overhead & profit margin saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save costing.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateQuotation = async () => {
    setSaving(true);
    try {
      const q = await generateQuotation(enquiry.id, quoteOpts, mode, token, currentUser);
      flashNotice(`Quotation ${q.quoteNo} issued (Grand Total: ${formatINR(q.grandTotal)}).`);
      await load();
      setPreviewQuote(q);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate quotation.');
    } finally {
      setSaving(false);
    }
  };

  const csvCell = (val: string | number | null | undefined) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const exportQuoteCsv = (q: Quotation) => {
    const rows = [
      ['Quote No', q.quoteNo],
      ['Version', `v${q.version}`],
      ['Enquiry No', enquiry.enquiryNo],
      ['Part Number', enquiry.partNumber],
      ['Component', enquiry.title],
      ['Customer', enquiry.customer.companyName],
      ['Quantity', enquiry.quantity],
      ['Unit Price (Ex-GST)', enquiry.finalUnitPrice ?? ''],
      ['Subtotal (INR)', q.subtotal],
      [`GST (${q.gstPct}%)`, q.gstAmount],
      ['Grand Total (INR)', q.grandTotal],
      ['Validity (Days)', q.validityDays],
      ['Delivery (Weeks)', q.deliveryWeeks],
      ['Payment Terms', q.paymentTerms],
    ];
    const csv = rows.map((r) => `${csvCell(r[0])},${csvCell(r[1])}`).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${q.quoteNo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendQuoteGmail = async (q: Quotation) => {
    setError(null);
    const subject = `Quotation ${q.quoteNo} — ${enquiry.title} (${enquiry.partNumber})`;
    // Strictly customer-facing quotation summary (zero internal cost/margin fields)
    const body = [
      `Dear ${enquiry.customer.contactName},`,
      '',
      `Please find our commercial quotation summary below:`,
      `Quotation No: ${q.quoteNo} (v${q.version})`,
      `Enquiry Ref: ${enquiry.enquiryNo}`,
      `Part: ${enquiry.title} (${enquiry.partNumber})`,
      `Quantity: ${enquiry.quantity} units`,
      `Unit Price (Ex-GST): ${formatINR(enquiry.finalUnitPrice)}`,
      `Subtotal: ${formatINR(q.subtotal)}`,
      `GST (${q.gstPct}%): ${formatINR(q.gstAmount)}`,
      `Grand Total: ${formatINR(q.grandTotal)}`,
      `Validity: ${q.validityDays} days | Delivery: ${q.deliveryWeeks} weeks`,
      `Payment Terms: ${q.paymentTerms}`,
      '',
      `Best regards,`,
      `${currentUser.name}`,
      `${settings?.companyName ?? 'NEXORA AI'}`,
    ].join('\n');

    try {
      const res = await sendGmailEmail(
        { toEmail: enquiry.customer.email, subject, body },
        mode,
        token,
        currentUser
      );
      if (res.status === 'SENT') {
        flashNotice(`Quotation ${q.quoteNo} sent via Gmail SMTP to ${enquiry.customer.email}.`);
      } else if (res.status === 'FAILED') {
        setError(`Gmail SMTP failed (${res.error ?? 'delivery error'}). Opening Gmail draft fallback is available in Notifications.`);
      } else {
        window.open(res.composeUrl, '_blank', 'noopener,noreferrer');
        flashNotice(`Opened Gmail draft for ${enquiry.customer.email} and logged in Email History.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send quotation email.');
    }
  };

  let parsedDims: {
    shape?: string;
    lengthMm?: number | null;
    widthMm?: number | null;
    thicknessMm?: number | null;
    heightMm?: number | null;
    outerDiameterMm?: number | null;
    innerDiameterMm?: number | null;
    toleranceMm?: number | null;
  } | null = null;
  if (enquiry.dimensionsJson) {
    try {
      parsedDims = JSON.parse(enquiry.dimensionsJson);
    } catch {
      parsedDims = null;
    }
  }

  const materialReq = buildMaterialRequirements(
    bomItems,
    Number(metaForm.quantity) || enquiry.quantity,
    materialsMaster
  );

  const exportBomCsv = () => {
    const orderQty = Math.max(1, Number(metaForm.quantity) || enquiry.quantity);
    const header = [
      'Item Code',
      'Description',
      'Material',
      'L (mm)',
      'W/OD (mm)',
      'T/ID (mm)',
      'Qty / Unit',
      `Total Pcs (x${orderQty})`,
      'Net Wt / Unit (kg)',
      'Scrap %',
      'Gross Material Required (kg)',
    ];
    const lines = bomItems.map((b) => {
      const totalPcs = (Number(b.qtyPerUnit) || 1) * orderQty;
      const grossKg =
        Math.round(
          (Number(b.unitWeightKg) || 0) * (1 + (Number(b.scrapPct) || 0) / 100) * totalPcs * 1000
        ) / 1000;
      return [
        csvCell(b.itemCode),
        csvCell(b.description),
        csvCell(b.material),
        csvCell(b.lengthMm),
        csvCell(b.widthMm),
        csvCell(b.thicknessMm),
        csvCell(b.qtyPerUnit),
        csvCell(totalPcs),
        csvCell(b.unitWeightKg),
        csvCell(b.scrapPct),
        csvCell(grossKg),
      ].join(',');
    });
    const csv = [header.map(csvCell).join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${enquiry.enquiryNo}_BOM_Qty${orderQty}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quoteValidation = validateQuotationData({
    partNumber: enquiry.partNumber,
    quantity: enquiry.quantity,
    finalUnitPrice: enquiry.finalUnitPrice,
    finalTotalPrice: enquiry.finalTotalPrice,
    gstPct: settings?.defaultGstPct ?? 18,
    customerEmail: enquiry.customer.email,
    bomCount: enquiry.bomItems.length,
    aiExtracted: enquiry.aiExtracted,
    notesAndDrawingText: `${enquiry.title} ${enquiry.notes ?? ''} ${drawingText} ${enquiry.drawingNotes ?? ''}`,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link
            to="/enquiries"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Pipeline
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-extrabold text-nexora-navy">{enquiry.enquiryNo}</h2>
              <StatusBadge status={enquiry.status} />
            </div>
            <p className="text-sm text-slate-500">
              {enquiry.title} • <span className="font-mono">{enquiry.partNumber}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEditEnquiry && (
            <select
              value={enquiry.status}
              onChange={(e) => handleStatusChange(e.target.value as EnquiryStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  Status: {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          )}
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-nexora-blue border border-blue-200">
            Step {enquiry.currentStep} of 8
          </span>
          {canDeleteEnquiry && (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* 8-Step Progress Bar */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 no-print">
        {[
          '1. Lead',
          '2. Specs',
          '3. Customer',
          '4. Review',
          '5. Drawing',
          '6. BOM/AI',
          '7. Costing',
          '8. Quote',
        ].map((label, idx) => {
          const stepNum = idx + 1;
          const active = enquiry.currentStep >= stepNum;
          return (
            <div
              key={label}
              className={`rounded-lg px-2 py-2 text-center text-[11px] font-bold border ${active
                  ? 'bg-nexora-navy text-white border-nexora-navy'
                  : 'bg-white text-slate-400 border-slate-200'
                }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 no-print">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 no-print">
          {error}
        </div>
      )}

      {/* Steps 1–4: Enquiry & Customer Overview / Edit */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-navy text-xs font-bold text-white">
              1–4
            </span>
            <h3 className="text-sm font-bold text-nexora-navy">Enquiry &amp; Customer Specifications</h3>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Editable by Admin, Estimator &amp; Sales
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-100 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Customer</p>
            <p className="font-bold text-slate-900">{enquiry.customer.companyName}</p>
            <p className="text-xs text-slate-600">{enquiry.customer.contactName}</p>
            <p className="text-xs text-slate-500">{enquiry.customer.email}</p>
            <p className="text-xs text-slate-500">
              {enquiry.customer.city}, {enquiry.customer.state}
            </p>
            <p className="text-[11px] font-mono text-slate-400">
              GSTIN: {enquiry.customer.gstNumber || 'Pending'}
            </p>
          </div>

          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Component / Enquiry Title
              </label>
              <input
                disabled={!canEditEnquiry}
                value={metaForm.title}
                onChange={(e) => setMetaForm({ ...metaForm, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Part Number
              </label>
              <input
                disabled={!canEditEnquiry}
                value={metaForm.partNumber}
                onChange={(e) => setMetaForm({ ...metaForm, partNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={!canEditEnquiry}
                  value={metaForm.quantity}
                  onChange={(e) => setMetaForm({ ...metaForm, quantity: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Target Date
                </label>
                <input
                  type="date"
                  disabled={!canEditEnquiry}
                  value={metaForm.targetDate}
                  onChange={(e) => setMetaForm({ ...metaForm, targetDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Technical / Commercial Notes
              </label>
              <textarea
                rows={2}
                disabled={!canEditEnquiry}
                value={metaForm.notes}
                onChange={(e) => setMetaForm({ ...metaForm, notes: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>
          </div>
        </div>

        <PermissionGate
          permission="enquiry:create_edit"
          compact
          message="Read-only role: Cannot edit enquiry specifications."
        >
          <div className="flex justify-end no-print">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveMeta}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-navy px-4 py-2 text-xs font-semibold text-white hover:bg-nexora-navyLight disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              Save Enquiry Specs
            </button>
          </div>
        </PermissionGate>
      </section>

      {/* Steps 5–6: BOM, Dimensions & AI Extraction */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-blue text-xs font-bold text-white">
              5–6
            </span>
            <h3 className="text-sm font-bold text-nexora-navy">BOM, Dimensions &amp; AI Drawing Extraction</h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-nexora-violet border border-violet-200">
            <Sparkles className="h-3 w-3" />
            {enquiry.aiExtracted ? 'AI Extracted' : 'Pending Extraction'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div
            onDragOver={(e) => {
              if (!canEditBom) return;
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              if (!canEditBom) return;
              e.preventDefault();
              setIsDraggingFile(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processUploadedFile(file);
            }}
            className={`rounded-lg border p-3.5 space-y-2 transition-colors ${
              isDraggingFile
                ? 'border-nexora-blue bg-blue-50/70'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              CAD / Drawing / Any Engineering File
            </label>
            <input
              disabled={!canEditBom}
              value={drawingName}
              onChange={(e) => setDrawingName(e.target.value)}
              placeholder="e.g. Assembly.dwg / Bracket.step / Plate.dxf"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            />
            {canEditBom && (
              <div className="space-y-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-nexora-blue/60 bg-white px-2.5 py-1.5 text-xs font-semibold text-nexora-blue hover:bg-blue-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload or Drop Any File
                  <input
                    type="file"
                    className="hidden"
                    onChange={handleFileAttach}
                  />
                </label>
                <p className="text-[10px] leading-snug text-slate-500">
                  Accepts <strong>all formats</strong>: DWG, DXF, STEP/STP, IGES/IGS, STL (ASCII &amp; Binary), OBJ, SVG, SLDPRT/SLDASM, IPT/IAM, CATPart, X_T, SAT, 3MF, F3D, PDF, PNG/JPG, XLSX/CSV, TXT, ZIP &amp; more.
                </p>
              </div>
            )}
            {ocrStatus && (
              <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-[11px] font-semibold text-nexora-blue">
                <Sparkles className="h-3.5 w-3.5 shrink-0 animate-pulse" />
                <span className="truncate">{ocrStatus}</span>
              </div>
            )}
            {attachedFileMeta && (
              <div
                className={`rounded-lg border px-2.5 py-2 text-[11px] space-y-0.5 ${
                  attachedFileMeta.status === 'parsed'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : attachedFileMeta.status === 'vision'
                      ? 'border-violet-200 bg-violet-50 text-violet-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="truncate">{attachedFileMeta.family}</span>
                  <span className="shrink-0 font-mono opacity-80">
                    {formatFileSize(attachedFileMeta.sizeBytes)}
                  </span>
                </div>
                <p className="leading-snug opacity-90">{attachedFileMeta.note}</p>
              </div>
            )}
            {attachedImage && attachedImage.mimeType.startsWith('image/') && (
              <img
                src={attachedImage.dataUrl}
                alt="Uploaded engineering drawing preview"
                className="mt-2 max-h-36 w-full rounded-lg border border-slate-200 object-contain bg-white"
              />
            )}
          </div>
          <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Drawing Title-Block / Description Text (for zero-error extraction)
            </label>
            <textarea
              rows={3}
              disabled={!canEditBom}
              value={drawingText}
              onChange={(e) => setDrawingText(e.target.value)}
              placeholder={'Paste 1 component per line to auto-build multi-item BOM:\nBase Plate: 320 x 185 x 5 mm, AL6061-T6, 1 per unit\nSide Gusset: 140 x 60 x 3 mm, SS 304, 2 per unit\nSpacer Bush: OD 50 ID 30 L 40 mm, EN8, 4 per unit'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-500"
            />
            {canEditBom &&
              drawingText.trim().length > 0 &&
              (() => {
                const live = extractSpecsFromText({
                  title: metaForm.title || enquiry.title,
                  drawingName,
                  description: metaForm.notes || enquiry.notes,
                  drawingText,
                  enquiryQuantity: Number(metaForm.quantity) || enquiry.quantity,
                  materialsMaster,
                  cadGeometry,
                });
                if (live.bomItems.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-2 text-[11px] text-nexora-navy">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-nexora-blue" />
                      <span className="truncate font-semibold">
                        Live auto-detect: {live.bomItems.length} BOM item(s) — {live.summary}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleAiExtract}
                      className="shrink-0 rounded-md bg-nexora-blue px-2.5 py-1 text-[11px] font-bold text-white hover:bg-nexora-blueHover disabled:opacity-60"
                    >
                      Apply to BOM
                    </button>
                  </div>
                );
              })()}
            <input
              disabled={!canEditBom}
              value={drawingNotes}
              onChange={(e) => setDrawingNotes(e.target.value)}
              placeholder="Extracted engineering summary..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs disabled:bg-slate-100 disabled:text-slate-500"
            />
            {parsedDims && (
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono text-slate-600">
                {parsedDims.outerDiameterMm ? (
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    OD: {parsedDims.outerDiameterMm}mm
                  </span>
                ) : null}
                {parsedDims.innerDiameterMm ? (
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    ID: {parsedDims.innerDiameterMm}mm
                  </span>
                ) : null}
                {parsedDims.lengthMm ? (
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    L: {parsedDims.lengthMm}mm
                  </span>
                ) : null}
                {parsedDims.widthMm ? (
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    W: {parsedDims.widthMm}mm
                  </span>
                ) : null}
                {parsedDims.thicknessMm || parsedDims.heightMm ? (
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    T/H: {parsedDims.thicknessMm ?? parsedDims.heightMm}mm
                  </span>
                ) : null}
                {parsedDims.toleranceMm !== null && parsedDims.toleranceMm !== undefined ? (
                  <span className="rounded bg-violet-50 px-2 py-0.5 border border-violet-200 text-nexora-violet font-semibold">
                    Tol: ±{parsedDims.toleranceMm}mm
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Extraction Verification Report */}
        {lastExtraction && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-2 ${lastExtraction.confidence === 'COMPLETE'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-amber-200 bg-amber-50/70 text-amber-900'
              }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="uppercase tracking-wider">
                Extraction Accuracy: {lastExtraction.confidence} ({lastExtraction.source})
              </strong>
              {lastExtraction.estimatedMaterialCostPerUnit !== null && (
                <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-nexora-navy border border-slate-200">
                  Auto Material Cost: ₹{lastExtraction.estimatedMaterialCostPerUnit}/unit
                </span>
              )}
            </div>
            {lastExtraction.missingFields.length > 0 && (
              <div>
                <p className="font-bold">Missing Fields (not guessed — enter manually):</p>
                <ul className="list-disc list-inside mt-0.5 space-y-0.5">
                  {lastExtraction.missingFields.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {lastExtraction.warnings.length > 0 && (
              <div>
                <p className="font-bold">Warnings:</p>
                <ul className="list-disc list-inside mt-0.5 space-y-0.5">
                  {lastExtraction.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-3 py-2.5">Material</th>
                <th className="px-3 py-2.5">L×W×T (mm)</th>
                <th className="px-3 py-2.5">Qty/Unit</th>
                <th className="px-3 py-2.5">Wt (kg)</th>
                <th className="px-3 py-2.5">Scrap %</th>
                {canEditBom && <th className="px-3 py-2.5 text-right">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bomItems.map((item, idx) => (
                <tr key={item.id}>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-700">{item.itemCode}</td>
                  <td className="px-3 py-2">
                    <input
                      disabled={!canEditBom}
                      value={item.description}
                      onChange={(e) => {
                        const copy = [...bomItems];
                        copy[idx] = { ...item, description: e.target.value };
                        setBomItems(copy);
                      }}
                      className="w-full rounded border border-slate-200 px-2 py-1 disabled:border-transparent disabled:bg-transparent"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      disabled={!canEditBom}
                      value={item.material}
                      onChange={(e) => {
                        const copy = [...bomItems];
                        copy[idx] = { ...item, material: e.target.value };
                        setBomItems(copy);
                      }}
                      className="w-full rounded border border-slate-200 px-2 py-1 disabled:border-transparent disabled:bg-transparent"
                    />
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-600">
                    {canEditBom ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={item.lengthMm}
                          onChange={(e) => {
                            const copy = [...bomItems];
                            copy[idx] = { ...item, lengthMm: Number(e.target.value) || 0 };
                            setBomItems(copy);
                          }}
                          className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
                          title="Length (mm)"
                        />
                        ×
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={item.widthMm}
                          onChange={(e) => {
                            const copy = [...bomItems];
                            copy[idx] = { ...item, widthMm: Number(e.target.value) || 0 };
                            setBomItems(copy);
                          }}
                          className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
                          title="Width / OD (mm)"
                        />
                        ×
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={item.thicknessMm}
                          onChange={(e) => {
                            const copy = [...bomItems];
                            copy[idx] = { ...item, thicknessMm: Number(e.target.value) || 0 };
                            setBomItems(copy);
                          }}
                          className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
                          title="Thickness / ID (mm)"
                        />
                      </div>
                    ) : (
                      `${item.lengthMm}×${item.widthMm}×${item.thicknessMm}`
                    )}
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-800">
                    {canEditBom ? (
                      <input
                        type="number"
                        min={1}
                        value={item.qtyPerUnit}
                        onChange={(e) => {
                          const copy = [...bomItems];
                          copy[idx] = { ...item, qtyPerUnit: Math.max(1, Number(e.target.value) || 1) };
                          setBomItems(copy);
                        }}
                        className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
                      />
                    ) : (
                      item.qtyPerUnit
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700">
                    {canEditBom ? (
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={item.unitWeightKg}
                        onChange={(e) => {
                          const copy = [...bomItems];
                          copy[idx] = { ...item, unitWeightKg: Math.max(0, Number(e.target.value) || 0) };
                          setBomItems(copy);
                        }}
                        className="w-14 rounded border border-slate-200 px-1 py-0.5 text-center"
                      />
                    ) : (
                      item.unitWeightKg
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-700">
                    {canEditBom ? (
                      <input
                        type="number"
                        min={0}
                        max={95}
                        step="any"
                        value={item.scrapPct}
                        onChange={(e) => {
                          const copy = [...bomItems];
                          copy[idx] = {
                            ...item,
                            scrapPct: Math.min(95, Math.max(0, Number(e.target.value) || 0)),
                          };
                          setBomItems(copy);
                        }}
                        className="w-12 rounded border border-slate-200 px-1 py-0.5 text-center"
                      />
                    ) : (
                      `${item.scrapPct}%`
                    )}
                  </td>
                  {canEditBom && (
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setBomItems(bomItems.filter((b) => b.id !== item.id))}
                        className="rounded p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {bomItems.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                    No BOM line items configured yet. Run AI Drawing Extraction or add manually.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Quantity-Scaled Raw Material Procurement Rollup */}
        {bomItems.length > 0 && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/45 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-nexora-navy">
                  Required Material Rollup (Order Qty: {Number(metaForm.quantity) || enquiry.quantity} units)
                </h4>
                <p className="text-[11px] text-slate-600">
                  Includes net weight + scrap % allowance grouped by material grade.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 no-print">
                <button
                  type="button"
                  onClick={exportBomCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export BOM CSV
                </button>
                {canViewEditCosting && materialReq.materialCostPerUnit !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setCostForm((prev) => ({
                        ...prev,
                        materialCost: materialReq.materialCostPerUnit!,
                      }));
                      flashNotice(
                        `Synced Step 7 Material Cost to ₹${materialReq.materialCostPerUnit}/unit (Total ₹${materialReq.totalMaterialCost?.toLocaleString('en-IN')}).`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-violet px-3 py-1.5 text-[11px] font-bold text-white hover:bg-nexora-violetSoft"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    Sync ₹{materialReq.materialCostPerUnit}/u to Step 7
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-blue-200/80 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2">Total Pcs</th>
                    <th className="px-3 py-2">Net Wt (kg)</th>
                    <th className="px-3 py-2">Scrap (kg)</th>
                    <th className="px-3 py-2 text-nexora-navy font-bold">Gross Order Wt (kg)</th>
                    {canViewEditCosting && (
                      <>
                        <th className="px-3 py-2">Rate (₹/kg)</th>
                        <th className="px-3 py-2 text-right">Total Material Cost</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materialReq.rows.map((row) => (
                    <tr key={`${row.materialCode ?? row.material}`}>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {row.material}
                        {row.materialCode && (
                          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                            {row.materialCode}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono">{row.totalPieces}</td>
                      <td className="px-3 py-2 font-mono text-slate-600">{row.netWeightKg}</td>
                      <td className="px-3 py-2 font-mono text-amber-700">{row.scrapWeightKg}</td>
                      <td className="px-3 py-2 font-mono font-extrabold text-nexora-blue">
                        {row.grossWeightKg} kg
                      </td>
                      {canViewEditCosting && (
                        <>
                          <td className="px-3 py-2 font-mono">
                            {row.ratePerKg !== null ? `₹${row.ratePerKg}` : 'Missing rate'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">
                            {row.totalCost !== null
                              ? `₹${row.totalCost.toLocaleString('en-IN')}`
                              : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <PermissionGate
          permission="bom:edit"
          title="BOM & AI Extraction Locked"
          message="Restricted: Estimator or Admin access required to modify BOM items, dimensions, or AI extraction parameters."
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 no-print">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addBomRow}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add BOM Row
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleAiExtract}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-nexora-violet to-nexora-blue px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Run AI CAD Extraction
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveBom}
              className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-blue px-4 py-2 text-xs font-semibold text-white hover:bg-nexora-blueHover disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              Save BOM &amp; Specs
            </button>
          </div>
        </PermissionGate>
      </section>

      {/* Step 7: Process Costing, Overheads & Margins (CONFIDENTIAL) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-nexora-violet text-xs font-bold text-white">
              7
            </span>
            <h3 className="text-sm font-bold text-nexora-navy">
              Process Costs, Overheads &amp; Profit Margin
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 border border-rose-200">
            <Lock className="h-3 w-3" />
            Commercial Confidentiality
          </span>
        </div>

        <PermissionGate
          permission="costing:view_edit"
          title="Internal Costing & Margin Breakdown Masked"
          message="Restricted: Estimator or Admin access required to view machine/labour rates, overhead %, and profit margin %."
          fallback={
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <strong>Restricted: Estimator or Admin access required.</strong> Internal machine rates,
                labour costs, overhead percentages, and profit margins are masked for the{' '}
                <strong>{currentUser.role}</strong> role.
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  'Material Cost',
                  'Machine Cost',
                  'Labour Cost',
                  'Tooling Cost',
                  'Overhead %',
                  'Profit Margin %',
                ].map((label) => (
                  <div
                    key={label}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center"
                  >
                    <p className="text-[11px] font-semibold text-slate-500">{label}</p>
                    <div className="mt-1.5 flex justify-center">
                      <MaskedValue visible={false} value={null} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          }
        >
          {/* Process Operations Routing Table */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Process Operations Routing
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={addProcessRow}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3 w-3" />
                  Add Operation
                </button>
                {processCosts.length > 0 && (
                  <button
                    type="button"
                    onClick={recalcFromProcesses}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-nexora-blue border border-blue-200 hover:bg-blue-100"
                  >
                    <Calculator className="h-3 w-3" />
                    Auto-Sum Rates
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Process</th>
                    <th className="px-3 py-2">Machine</th>
                    <th className="px-3 py-2">Cycle (min)</th>
                    <th className="px-3 py-2">Mach ₹/hr</th>
                    <th className="px-3 py-2">Lab ₹/hr</th>
                    <th className="px-3 py-2">Setup ₹</th>
                    <th className="px-3 py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {processCosts.map((pc, idx) => (
                    <tr key={pc.id}>
                      <td className="px-2 py-1.5">
                        <input
                          value={pc.processName}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, processName: e.target.value };
                            setProcessCosts(copy);
                          }}
                          className="w-full rounded border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          value={pc.machineName}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, machineName: e.target.value };
                            setProcessCosts(copy);
                          }}
                          className="w-full rounded border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={pc.cycleMin}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, cycleMin: Number(e.target.value) };
                            setProcessCosts(copy);
                          }}
                          className="w-16 rounded border border-slate-200 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={pc.machineRate}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, machineRate: Number(e.target.value) };
                            setProcessCosts(copy);
                          }}
                          className="w-20 rounded border border-slate-200 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={pc.labourRate}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, labourRate: Number(e.target.value) };
                            setProcessCosts(copy);
                          }}
                          className="w-20 rounded border border-slate-200 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={pc.setupCost}
                          onChange={(e) => {
                            const copy = [...processCosts];
                            copy[idx] = { ...pc, setupCost: Number(e.target.value) };
                            setProcessCosts(copy);
                          }}
                          className="w-20 rounded border border-slate-200 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => setProcessCosts(processCosts.filter((p) => p.id !== pc.id))}
                          className="rounded p-1 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {processCosts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-slate-400">
                        No process operations added yet. Click &quot;Add Operation&quot; to simulate rates.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { key: 'materialCost', label: 'Material (₹/u)' },
              { key: 'machineCost', label: 'Machine (₹/u)' },
              { key: 'labourCost', label: 'Labour (₹/u)' },
              { key: 'toolingCost', label: 'Tooling (₹/u)' },
              { key: 'overheadPct', label: 'Overhead (%)' },
              { key: 'profitMarginPct', label: 'Margin (%)' },
            ].map((field) => (
              <div key={field.key} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={costForm[field.key as keyof typeof costForm]}
                  onChange={(e) =>
                    setCostForm({ ...costForm, [field.key]: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-nexora-navy"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-nexora-navy p-4 text-white">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-300">Base Cost / Unit</p>
                <p className="text-lg font-bold">{formatINR(baseCost)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-300">Quoted Unit Price</p>
                <p className="text-lg font-bold text-blue-300">{formatINR(computedUnitPrice)}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-300">
                  Total ({enquiry.quantity} Units)
                </p>
                <p className="text-lg font-extrabold text-emerald-300">
                  {formatINR(computedTotalPrice)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveCosting}
              className="inline-flex items-center gap-2 rounded-xl bg-nexora-violet px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-nexora-violetSoft disabled:opacity-60"
            >
              <Calculator className="h-4 w-4" />
              Save Step 7 Costing
            </button>
          </div>
        </PermissionGate>
      </section>

      {/* Step 8: Quotations & Export */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white">
              8
            </span>
            <h3 className="text-sm font-bold text-nexora-navy">Quotation Generation &amp; Export</h3>
          </div>
          {canSeeQuoteTotal && !canViewEditCosting && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
              Final Price Only Mode
            </span>
          )}
        </div>

        {/* Strict Pre-Quotation Error & Accuracy Check */}
        {(quoteValidation.errors.length > 0 || quoteValidation.warnings.length > 0) && (
          <div
            className={`rounded-xl border p-4 text-xs space-y-1.5 ${quoteValidation.errors.length > 0
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
          >
            <p className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {quoteValidation.errors.length > 0
                ? 'Quotation Blocked — Fix Data Errors First'
                : 'Pre-Quotation Verification Warnings'}
            </p>
            <ul className="list-disc list-inside space-y-0.5">
              {quoteValidation.errors.map((errMsg) => (
                <li key={errMsg} className="font-semibold">
                  {errMsg}
                </li>
              ))}
              {quoteValidation.warnings.map((wMsg) => (
                <li key={wMsg}>{wMsg}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Unit Selling Price
              </p>
              <div className="mt-1">
                <MaskedValue
                  visible={canSeeQuoteTotal}
                  value={formatINR(enquiry.finalUnitPrice)}
                  className="text-xl font-extrabold text-nexora-navy"
                />
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Customer Total (Ex-GST)
              </p>
              <div className="mt-1">
                <MaskedValue
                  visible={canSeeQuoteTotal}
                  value={formatINR(enquiry.finalTotalPrice)}
                  className="text-xl font-extrabold text-emerald-700"
                />
              </div>
            </div>
          </div>

          <PermissionGate
            permission="quotation:generate"
            compact
            message="Restricted: Viewer role cannot generate or export quotations."
          >
            <div className="flex flex-wrap items-end gap-2 no-print">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500">
                  Validity (d)
                </label>
                <input
                  type="number"
                  min={1}
                  value={quoteOpts.validityDays}
                  onChange={(e) =>
                    setQuoteOpts({ ...quoteOpts, validityDays: Number(e.target.value) })
                  }
                  className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500">
                  Lead (wk)
                </label>
                <input
                  type="number"
                  min={1}
                  value={quoteOpts.deliveryWeeks}
                  onChange={(e) =>
                    setQuoteOpts({ ...quoteOpts, deliveryWeeks: Number(e.target.value) })
                  }
                  className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={saving || !quoteValidation.isValid}
                onClick={handleGenerateQuotation}
                title={
                  quoteValidation.isValid
                    ? 'Generate verified quotation'
                    : quoteValidation.errors[0]
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                Generate Quotation
              </button>
            </div>
          </PermissionGate>
        </div>

        {enquiry.quotations.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Quote #</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Subtotal</th>
                  <th className="px-4 py-2.5">GST</th>
                  <th className="px-4 py-2.5">Grand Total</th>
                  <th className="px-4 py-2.5">Validity / Lead</th>
                  <th className="px-4 py-2.5">Status</th>
                  {can('quotation:generate') && <th className="px-4 py-2.5 text-right">Export</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enquiry.quotations.map((q) => (
                  <tr key={q.id}>
                    <td className="px-4 py-2.5 font-mono font-bold text-nexora-navy">{q.quoteNo}</td>
                    <td className="px-4 py-2.5">v{q.version}</td>
                    <td className="px-4 py-2.5">
                      <MaskedValue visible={canSeeQuoteTotal} value={formatINR(q.subtotal)} />
                    </td>
                    <td className="px-4 py-2.5">
                      <MaskedValue
                        visible={canSeeQuoteTotal}
                        value={`${q.gstPct}% (${formatINR(q.gstAmount)})`}
                      />
                    </td>
                    <td className="px-4 py-2.5 font-bold text-emerald-700">
                      <MaskedValue visible={canSeeQuoteTotal} value={formatINR(q.grandTotal)} />
                    </td>
                    <td className="px-4 py-2.5">
                      {q.validityDays}d / {q.deliveryWeeks}wk
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                        <Layers className="h-3 w-3" />
                        {q.status}
                      </span>
                    </td>
                    {can('quotation:generate') && (
                      <td className="px-4 py-2.5 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewQuote(q)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-nexora-blue hover:bg-blue-50"
                        >
                          <Printer className="h-3 w-3" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendQuoteGmail(q)}
                          className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-nexora-violet hover:bg-violet-100"
                        >
                          <Mail className="h-3 w-3" />
                          Gmail
                        </button>
                        <button
                          type="button"
                          onClick={() => exportQuoteCsv(q)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3" />
                          CSV
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Branded Quotation Preview Modal (Customer-facing, no internal margins!) */}
      {previewQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-elevated overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between bg-nexora-navy px-6 py-4 text-white no-print">
              <h3 className="text-base font-bold">Customer Quotation Preview — {previewQuote.quoteNo}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendQuoteGmail(previewQuote)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-violet px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Send via Gmail
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-nexora-blue px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewQuote(null)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 overflow-y-auto text-sm">
              <div className="flex items-start justify-between border-b border-slate-200 pb-5">
                <div>
                  <h2 className="text-xl font-extrabold text-nexora-navy">
                    {settings?.companyName ?? 'NEXORA AI Precision Works'}
                  </h2>
                  <p className="text-xs text-slate-600">{settings?.legalName}</p>
                  <p className="text-xs text-slate-500 mt-1">{settings?.address}</p>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    GSTIN: {settings?.gstNumber} | PAN: {settings?.panNumber}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold uppercase tracking-wider text-nexora-violet">
                    Commercial Quotation
                  </p>
                  <p className="text-lg font-mono font-extrabold text-nexora-navy mt-1">
                    {previewQuote.quoteNo}
                  </p>
                  <p className="text-xs text-slate-500">
                    Version {previewQuote.version} • Valid {previewQuote.validityDays} Days
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 border border-slate-200 text-xs">
                <div>
                  <p className="font-bold uppercase text-slate-400">Quoted To</p>
                  <p className="mt-1 font-bold text-slate-900">{enquiry.customer.companyName}</p>
                  <p className="text-slate-600">Attn: {enquiry.customer.contactName}</p>
                  <p className="text-slate-500">
                    {enquiry.customer.city}, {enquiry.customer.state}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold uppercase text-slate-400">Reference</p>
                  <p className="mt-1 font-mono font-bold text-slate-900">{enquiry.enquiryNo}</p>
                  <p className="text-slate-600">Part: {enquiry.partNumber}</p>
                  <p className="text-slate-500">Lead Time: {previewQuote.deliveryWeeks} Weeks</p>
                </div>
              </div>

              <table className="w-full text-left text-xs border border-slate-200">
                <thead className="bg-nexora-navy text-white">
                  <tr>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit Price</th>
                    <th className="px-4 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {enquiry.title} ({enquiry.partNumber})
                    </td>
                    <td className="px-4 py-3 text-right">{enquiry.quantity}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatINR(enquiry.finalUnitPrice)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">
                      {formatINR(previewQuote.subtotal)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-72 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal (Ex-GST)</span>
                    <span className="font-mono font-semibold">{formatINR(previewQuote.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST @ {previewQuote.gstPct}%</span>
                    <span className="font-mono font-semibold">{formatINR(previewQuote.gstAmount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-extrabold text-nexora-navy">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatINR(previewQuote.grandTotal)}</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 space-y-1.5">
                <p>
                  <strong>Payment Terms:</strong> {previewQuote.paymentTerms}
                </p>
                <p>
                  <strong>Terms &amp; Conditions:</strong> {settings?.quotationTerms}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
