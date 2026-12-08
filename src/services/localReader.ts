import { detectCorrectionFormat, textFromLocalFormat } from './correctionFileFormats';
import { apiFetch } from './apiClient';

/**
 * القارئ المحلي الموحّد للمنصة (مذكرة التصحيح، وكيل المستندات، المساعد الذكي، مساحات المعرفة):
 * - النصوص (TXT/MD/CSV/JSON/HTML/RTF): داخل المتصفح.
 * - Word وODT وPowerPoint وExcel: داخل المتصفح أولًا، ثم قارئ خادم المنصة (/api/document/read) احتياطًا.
 * - PDF النصي: قارئ الخادم، وإن كان مشوّشًا أو لا يوجد خادم (استضافة ثابتة) فـpdf.js داخل المتصفح.
 * - الصور وPDF المصوّر: قارئ بصري (OCR) عربي/فرنسي داخل المتصفح.
 * لا يُرسل أي ملف إلى مزوّد خارجي، وما لا يُقرأ يعود نصًا فارغًا مع ملاحظة صريحة.
 */

export type LocalReadMethod = 'text' | 'server' | 'pdf-layer' | 'ocr' | 'none';

export interface LocalReadResult {
  text: string;
  pages?: number;
  method: LocalReadMethod;
  notes: string[];
  /** صحيح إذا كان الملف مصوّرًا ولم يُستخرج منه نص رغم القارئ البصري. */
  needsVision: boolean;
}

export interface LocalReadInput {
  name: string;
  mimeType?: string;
  /** إما ملف/Blob أو dataUrl (مرفقات المحادثة). */
  blob?: Blob;
  dataUrl?: string;
}

const MAX_TEXT = 120_000;

const browserCanReadVisually = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

const dataUrlToBytes = (dataUrl: string): Uint8Array => {
  try {
    const binary = atob(dataUrl.split(',')[1] || '');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return new Uint8Array();
  }
};

const blobToDataUrl = async (blob: Blob, mime: string): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
};

const OCR_NOTE = 'قُرئ الملف بالقارئ البصري المحلي؛ راجع الكلمات قبل الاعتماد.';

async function readOnServer(name: string, mime: string, dataUrl: string): Promise<{ text: string; pages?: number; needsVision: boolean; notes: string[]; quality?: { flags?: string[] } }> {
  const response = await apiFetch('/api/document/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: mime, dataUrl }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload?.error === 'string' ? payload.error : 'تعذر قراءة الملف.');
  return {
    text: String(payload?.text || ''),
    pages: Number(payload?.pages) || undefined,
    needsVision: Boolean(payload?.needsVision),
    notes: Array.isArray(payload?.notes) ? payload.notes.filter((note: unknown) => typeof note === 'string') : [],
    quality: payload?.quality,
  };
}

/** ذاكرة قصيرة للقراءات الثقيلة (القارئ البصري) كي لا يُقرأ نفس المرفق مرتين في الجلسة. */
const recentReads = new WeakMap<Blob, Map<string, Promise<LocalReadResult>>>();

/** قراءة أي ملف محليًا وإرجاع نصه مع طريقة القراءة. */
export async function readWithLocalReader(input: LocalReadInput, onProgress?: (message: string) => void): Promise<LocalReadResult> {
  // الملف نفسه فقط يُعاد استعمال قراءته؛ قد يشترك ملفان مختلفان في الاسم والحجم.
  const cache = input.blob && browserCanReadVisually() ? recentReads.get(input.blob) : undefined;
  const key = `${input.name}|${input.mimeType || ''}`;
  const cached = cache?.get(key);
  if (cached) return cached;
  const pending = readUncached(input, onProgress);
  if (input.blob && browserCanReadVisually()) {
    const entries = cache || new Map<string, Promise<LocalReadResult>>();
    entries.set(key, pending);
    recentReads.set(input.blob, entries);
    pending.catch(() => entries.delete(key));
  }
  return pending;
}

async function readUncached(input: LocalReadInput, onProgress?: (message: string) => void): Promise<LocalReadResult> {
  const format = detectCorrectionFormat(input.name, input.mimeType || input.blob?.type || '');
  const mime = format?.mime || input.mimeType || input.blob?.type || 'application/octet-stream';
  const blob = input.blob || (input.dataUrl ? new Blob([dataUrlToBytes(input.dataUrl) as BlobPart], { type: mime }) : undefined);
  if (!blob) return { text: '', method: 'none', notes: ['لا توجد بيانات في الملف.'], needsVision: false };
  if (!format) return { text: '', method: 'none', notes: ['صيغة الملف غير مدعومة.'], needsVision: false };

  // 1) النصوص داخل المتصفح
  if (format.kind === 'text' || format.kind === 'html' || format.kind === 'rtf') {
    onProgress?.('قراءة نص الملف…');
    const text = textFromLocalFormat(new Uint8Array(await blob.arrayBuffer()), format).slice(0, MAX_TEXT);
    return { text, method: 'text', notes: text ? [] : ['الملف النصي فارغ.'], needsVision: false };
  }

  // 2) الصور: القارئ البصري
  if (format.kind === 'image') {
    if (!browserCanReadVisually()) {
      return { text: '', method: 'none', notes: ['القارئ البصري يعمل داخل المتصفح فقط.'], needsVision: true };
    }
    try {
      const { ocrImageFile } = await import('./correctionOcr');
      const text = (await ocrImageFile(blob, onProgress)).slice(0, MAX_TEXT);
      return text.trim()
        ? { text, method: 'ocr', notes: [OCR_NOTE], needsVision: false }
        : { text: '', method: 'none', notes: ['لم يُقرأ نص من الصورة؛ صوّرها بإضاءة أفضل أو أدخل النص يدويًا.'], needsVision: true };
    } catch {
      return { text: '', method: 'none', notes: ['تعذر تشغيل القارئ البصري في هذا المتصفح.'], needsVision: true };
    }
  }

  // 3) المستندات المكتبية: قراءة داخل المتصفح أولًا (تعمل على الاستضافة الثابتة دون خادم).
  if (format.kind === 'office' || format.kind === 'doc') {
    onProgress?.('قراءة المستند داخل المتصفح…');
    const { readOfficeInBrowser } = await import('./browserOfficeReader');
    const text = (await readOfficeInBrowser(new Uint8Array(await blob.arrayBuffer()), input.name)).slice(0, MAX_TEXT);
    if (text.trim()) {
      return {
        text,
        method: 'text',
        notes: format.kind === 'doc' ? ['قراءة تقريبية لملف Word القديم (.doc)؛ راجع النص قبل الاعتماد.'] : [],
        needsVision: false,
      };
    }
  }

  // 4) PDF والمستندات التي تعذرت قراءتها في المتصفح: قارئ الخادم
  onProgress?.(format.kind === 'pdf' ? 'قراءة طبقة نص PDF…' : 'قراءة المستند…');
  const dataUrl = input.dataUrl
    ? `data:${mime};base64,${input.dataUrl.slice(input.dataUrl.indexOf(',') + 1)}`
    : await blobToDataUrl(blob, mime);
  let server: Awaited<ReturnType<typeof readOnServer>> | null = null;
  let serverError = '';
  try {
    server = await readOnServer(input.name, mime, dataUrl);
  } catch (error) {
    serverError = error instanceof Error ? error.message : 'تعذر قراءة الملف.';
  }
  const serverText = server?.text.trim() || '';
  const { looksFragmentedText } = await import('./arabicTextRepair');
  const pdfNeedsVisual = format.kind === 'pdf' && (!server || server.needsVision || serverText.length < 120 || server.quality?.flags?.includes('garbled') || looksFragmentedText(serverText));

  if (!pdfNeedsVisual && server) {
    return { text: server.text.slice(0, MAX_TEXT), pages: server.pages, method: 'server', notes: server.notes, needsVision: false };
  }
  if (format.kind !== 'pdf') {
    if (serverError) throw new Error(`${serverError} (تعذرت قراءة الملف داخل المتصفح أيضًا؛ احفظه بصيغة DOCX أو PDF ثم أعد المحاولة.)`);
    return { text: '', method: 'none', notes: server?.notes || [], needsVision: false };
  }

  // 5) PDF مصوّر أو مشوّش: pdf.js ثم القارئ البصري للصفحات
  if (!browserCanReadVisually()) {
    return { text: server?.text || '', pages: server?.pages, method: serverText ? 'server' : 'none', notes: server?.notes || [], needsVision: !serverText };
  }
  try {
    const { readPdfInBrowser } = await import('./correctionOcr');
    const pdf = await readPdfInBrowser(blob, onProgress);
    if (pdf.text.trim()) {
      return {
        text: pdf.text.slice(0, MAX_TEXT),
        pages: pdf.pages,
        method: pdf.method === 'ocr' ? 'ocr' : 'pdf-layer',
        notes: [...(pdf.method === 'ocr' ? [OCR_NOTE] : []), ...(pdf.unreadPages.length ? [`لم تُقرأ الصفحات ${pdf.unreadPages.join('، ')} كاملة؛ راجعها أو ارفعها منفصلة.`] : [])],
        needsVision: false,
      };
    }
  } catch {
    /* نعيد ما قرأه الخادم إن وُجد */
  }
  return {
    text: server?.text || '',
    pages: server?.pages,
    method: serverText ? 'server' : 'none',
    notes: serverText ? server!.notes : ['لم يُقرأ نص من ملف PDF؛ أعد مسحه بدقة أعلى أو أدخل النص يدويًا.'],
    needsVision: !serverText,
  };
}
