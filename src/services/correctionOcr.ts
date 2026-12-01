/**
 * القراءة البصرية المحلية لأوراق الفروض والاختبارات داخل المتصفح:
 * - صور (هاتف/ماسح): تعرف ضوئي عربي/فرنسي بمحرك tesseract محمّل من خادم المنصة (/ocr).
 * - PDF: استخراج طبقة النص بـ pdf.js، وإن كان مصوّرًا تُرسم صفحاته ثم تُقرأ ضوئيًا.
 * لا يُرسل أي ملف إلى مزوّد خارجي، ولا يُخترع نص: ما لا يُقرأ يعود فارغًا.
 * هذه الوحدة لا تُحمَّل إلا في المتصفح وعند الحاجة (استيراد ديناميكي).
 */

export type OcrProgress = (message: string) => void;

const OCR_BASE = '/ocr';
const MAX_OCR_PAGES = 8;

const absolute = (relative: string): string => new URL(relative, window.location.href).href;

type TesseractWorker = {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string; confidence: number } }>;
  terminate: () => Promise<unknown>;
};

let workerPromise: Promise<TesseractWorker> | null = null;
let progressListener: OcrProgress | undefined;

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const Tesseract = await import('tesseract.js');
      const createWorker = (Tesseract as any).createWorker || (Tesseract as any).default?.createWorker;
      const worker = await createWorker(['ara', 'fra'], 1, {
        workerPath: absolute(`${OCR_BASE}/worker.min.js`),
        corePath: absolute(`${OCR_BASE}/core`),
        langPath: absolute(`${OCR_BASE}/lang`),
        gzip: true,
        // عامل من نفس الأصل مباشرة (بدون blob) ليتوافق مع سياسة أمان المحتوى في الإنتاج.
        workerBlobURL: false,
        cacheMethod: 'write',
        logger: (event: { status?: string; progress?: number }) => {
          if (!progressListener || !event?.status) return;
          const percent = Math.round((event.progress || 0) * 100);
          if (event.status === 'recognizing text') progressListener(`التعرف الضوئي على النص… ${percent}%`);
          else if (/load|initializ/i.test(event.status)) progressListener('تحميل محرك القراءة البصرية المحلي…');
        },
      });
      // تقسيم تلقائي للصفحة (preserve_interword_spaces يلصق الكلمات العربية فلا يُستعمل).
      await worker.setParameters?.({ tessedit_pageseg_mode: '3' });
      return worker as TesseractWorker;
    })().catch(error => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/** تهيئة الصورة: تكبير الصور الصغيرة وتحويلها إلى رمادي بتباين أعلى لتحسين قراءة الخط العربي. */
function prepareCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const longest = Math.max(width, height);
  const scale = longest < 1800 ? Math.min(2.5, 1800 / longest) : longest > 3400 ? 3400 / longest : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return canvas;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const gray = 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
    pixels[index] = pixels[index + 1] = pixels[index + 2] = contrasted;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

async function loadImage(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      /* نجرب عنصر الصورة */
    }
  }
  const url = URL.createObjectURL(blob);
  const element = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر فتح الصورة'));
    img.src = url;
  });
  return { source: element, width: element.naturalWidth, height: element.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

const cleanOcrText = (text: string): string =>
  String(text || '')
    .replace(/\r/g, '')
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/[|¦]{2,}/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

async function recognizeCanvas(canvas: HTMLCanvasElement, onProgress?: OcrProgress): Promise<string> {
  progressListener = onProgress;
  try {
    const worker = await getWorker();
    const result = await worker.recognize(canvas);
    return cleanOcrText(result?.data?.text || '');
  } finally {
    progressListener = undefined;
  }
}

/** قراءة صورة واحدة (JPG/PNG/WEBP/BMP/GIF) بالتعرف الضوئي المحلي. */
export async function ocrImageFile(file: Blob, onProgress?: OcrProgress): Promise<string> {
  onProgress?.('تجهيز الصورة للقراءة البصرية…');
  const image = await loadImage(file);
  try {
    const canvas = prepareCanvas(image.source, image.width, image.height);
    return await recognizeCanvas(canvas, onProgress);
  } finally {
    image.close();
  }
}

type PdfDocument = {
  numPages: number;
  getPage: (index: number) => Promise<any>;
  destroy: () => Promise<void>;
};

async function openPdf(data: ArrayBuffer): Promise<PdfDocument> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = absolute(`${OCR_BASE}/pdf.worker.min.mjs`);
  }
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false, useSystemFonts: true }).promise;
}

const ARABIC = /[\u0600-\u06ff]/;

/** ترتيب عناصر نص الصفحة في أسطر: من الأعلى إلى الأسفل، ومن اليمين لليسار للأسطر العربية. */
function pageItemsToText(items: Array<{ str: string; transform: number[]; hasEOL?: boolean }>): string {
  const rows: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
  for (const item of items) {
    if (!item?.str) continue;
    const x = item.transform?.[4] || 0;
    const y = item.transform?.[5] || 0;
    let row = rows.find(candidate => Math.abs(candidate.y - y) < 3);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, str: item.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows
    .map(row => {
      const joined = row.parts.map(part => part.str).join('');
      const rtl = ARABIC.test(joined);
      return row.parts
        .sort((a, b) => (rtl ? b.x - a.x : a.x - b.x))
        .map(part => part.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    })
    .filter(Boolean)
    .join('\n');
}

const looksReadable = (text: string): boolean => {
  const letters = (text.match(/[\u0600-\u06ffA-Za-zÀ-ÿ]/g) || []).length;
  const broken = (text.match(/[\ufffd\u0000-\u0008]/g) || []).length;
  return text.trim().length >= 80 && letters >= 40 && broken < letters * 0.05;
};

/**
 * PDF: طبقة النص أولًا (سريعة ودقيقة)، ثم القراءة البصرية للصفحات المصوّرة.
 * يُرجع النص ومصدره ليعرف الأستاذ أن القراءة ضوئية وتحتاج مراجعة.
 */
export async function readPdfInBrowser(file: Blob, onProgress?: OcrProgress): Promise<{ text: string; method: 'text-layer' | 'ocr' | 'none'; pages: number }> {
  onProgress?.('فتح ملف PDF…');
  const pdf = await openPdf(await file.arrayBuffer());
  try {
    const pageCount = pdf.numPages;
    const layered: string[] = [];
    for (let index = 1; index <= pageCount; index += 1) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      layered.push(pageItemsToText(content.items || []));
    }
    const layerText = layered.join('\n\n').trim();
    if (looksReadable(layerText)) return { text: layerText, method: 'text-layer', pages: pageCount };

    const ocrPages = Math.min(pageCount, MAX_OCR_PAGES);
    const pieces: string[] = [];
    for (let index = 1; index <= ocrPages; index += 1) {
      onProgress?.(`قراءة بصرية للصفحة ${index} من ${ocrPages}…`);
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 2200 / Math.max(viewport.width, viewport.height));
      const scaled = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(scaled.width);
      canvas.height = Math.round(scaled.height);
      const context = canvas.getContext('2d');
      if (!context) continue;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport: scaled, canvas }).promise;
      const prepared = prepareCanvas(canvas, canvas.width, canvas.height);
      pieces.push(await recognizeCanvas(prepared, message => onProgress?.(`الصفحة ${index}/${ocrPages} — ${message}`)));
    }
    const ocrText = pieces.join('\n\n').trim();
    return { text: ocrText, method: ocrText ? 'ocr' : 'none', pages: pageCount };
  } finally {
    await pdf.destroy().catch(() => undefined);
  }
}
