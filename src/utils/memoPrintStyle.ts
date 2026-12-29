/**
 * طباعة المتصفح الاحتياطية للمذكرة (window.print) عندما يتعذر رسم صفحات A4 مسبقًا.
 *
 * - `@page memo-a4 { size: A4 portrait }` بهوامش ثابتة: لا يعتمد الحجم على إعداد الطابعة.
 * - الختم المصغّر ورقم الصفحة يوضعان في «صناديق هامش الصفحة» (@bottom-right / @bottom-center):
 *   يتكرران تلقائيًا في كل صفحة مطبوعة، ويقعان في الهامش السفلي المحجوز فلا يغطيان أي محتوى مهما امتلأت الصفحة.
 *   (مدعوم في Chrome/Edge 131+؛ المتصفحات الأخرى تطبع A4 بالهوامش نفسها دون الختم المتكرر.)
 */
import { MEMO_PAGE_LAYOUT, type MemoPageLayout } from './memoPageLayout';

export const MEMO_PRINT_STYLE_ID = 'memo-print-page-style';

const cssString = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

/** يلفّ الختم (SVG أو صورة data:) في SVG بقطر مضبوط بالمليمتر صالح لـ `content: url(...)`. */
export function stampToDataUrl(stamp: { svg?: string | null; imageDataUrl?: string | null }, sizeMm: number): string | null {
  const size = `${sizeMm}mm`;
  let inner = '';
  if (stamp.imageDataUrl && /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(stamp.imageDataUrl)) {
    inner = `<image href="${stamp.imageDataUrl.replace(/"/g, '%22')}" width="100" height="100" preserveAspectRatio="xMidYMid meet"/>`;
  } else if (stamp.svg && /^<svg[\s>]/i.test(stamp.svg.trim())) {
    // SVG متداخل يملأ المربع؛ نزيل أبعاده الأصلية ونبقي viewBox.
    inner = stamp.svg
      .trim()
      .replace(/^<svg\b([^>]*)>/i, (_match, attrs: string) => {
        const cleaned = attrs.replace(/\s(width|height|class|style)="[^"]*"/gi, '');
        return `<svg${cleaned} x="0" y="0" width="100" height="100" overflow="visible">`;
      });
  } else {
    return null;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 100 100">${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * صناديق هامش الصفحة (@bottom-right…) مدعومة في Chromium 131+ فقط (Chrome/Edge/Opera).
 * في غيرها يبقى الختم الأصلي في كتلة التوقيعات ظاهرًا، حتى لا يختفي الختم كليًا من الورق.
 */
export function supportsPageMarginBoxes(nav: Pick<Navigator, 'userAgent'> & { userAgentData?: { brands?: { brand: string; version: string }[] } } =
  (typeof navigator !== 'undefined' ? navigator : { userAgent: '' }) as Navigator): boolean {
  const brands = nav.userAgentData?.brands;
  if (brands?.length) {
    const chromium = brands.find((entry) => /Chromium|Google Chrome|Microsoft Edge|Opera/i.test(entry.brand));
    if (chromium) return Number.parseInt(chromium.version, 10) >= 131;
  }
  const ua = nav.userAgent || '';
  if (/Firefox|FxiOS/i.test(ua)) return false;
  const match = /(?:Chrome|Chromium|Edg|CriOS)\/(\d+)/.exec(ua);
  return Boolean(match && Number(match[1]) >= 131);
}

/** CSS الطباعة الاحتياطية (نقي، قابل للاختبار). */
export function buildMemoPrintCss(
  stampUrl: string | null,
  layout: MemoPageLayout = MEMO_PAGE_LAYOUT,
  marginBoxes = true,
): string {
  if (!marginBoxes) stampUrl = null;
  const bottom = layout.marginBottomMm + layout.footerMm;
  const stampBox = stampUrl
    ? `
    @bottom-right {
      content: url(${cssString(stampUrl)});
      vertical-align: middle;
      text-align: right;
      width: ${layout.stampMm + 2}mm;
    }`
    : '';
  return `@media print {
  @page memo-a4 {
    size: A4 portrait;
    margin: ${layout.marginTopMm}mm ${layout.marginSideMm}mm ${bottom}mm ${layout.marginSideMm}mm;${stampBox}
    @bottom-center {
      content: "الصفحة " counter(page) " / " counter(pages);
      font: 700 9pt Cairo, Tahoma, sans-serif;
      color: #64748b;
      vertical-align: middle;
    }
  }
  #memo-paper { page: memo-a4; }
  #memo-paper .memo-page-number { visibility: hidden !important; }
  #memo-paper td, #memo-paper th { padding-top: 2px !important; padding-bottom: 2px !important; line-height: 1.3 !important; }
  #memo-paper .memo-diagram-item { break-inside: avoid; page-break-inside: avoid; justify-content: flex-start !important; padding: 3px !important; }
  #memo-paper .memo-diagram-item img, #memo-paper .memo-diagram-item svg { max-height: 190px !important; max-width: min(100%, 420px) !important; width: auto !important; height: auto !important; }
  #memo-paper .memo-diagram-block:has(.memo-diagram-item + .memo-diagram-item) img,
  #memo-paper .memo-diagram-block:has(.memo-diagram-item + .memo-diagram-item) svg { max-height: 145px !important; max-width: min(100%, 235px) !important; }
  ${stampUrl ? '#memo-paper [data-memo-stamp="true"] { display: none !important; }' : ''}
}`;
}

const readStampSource = (paper: HTMLElement | null): { svg?: string | null; imageDataUrl?: string | null } => {
  const holder = paper?.querySelector<HTMLElement>('[data-memo-stamp="true"] [data-teacher-stamp]')
    || paper?.querySelector<HTMLElement>('[data-memo-stamp="true"]');
  if (!holder) return {};
  const img = holder.querySelector('img');
  if (img?.src) {
    if (img.src.startsWith('data:')) return { imageDataUrl: img.src };
    if (!img.complete || !img.naturalWidth) return {};
    try {
      // 400px تكفي لختم 22mm (≈ 460dpi) وتبقي CSS الطباعة خفيفًا.
      const scale = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { imageDataUrl: canvas.toDataURL('image/png') };
    } catch {
      return {}; // صورة من نطاق آخر دون CORS: لا ختم متكرر في الطباعة الاحتياطية.
    }
  }
  const svg = holder.querySelector('svg');
  return svg ? { svg: new XMLSerializer().serializeToString(svg) } : {};
};

const computeStampUrl = (doc: Document): string | null =>
  stampToDataUrl(readStampSource(doc.getElementById('memo-paper')), MEMO_PAGE_LAYOUT.stampMm);

// صور الختم المفكوكة مسبقًا تبقى في الذاكرة: صندوق الهامش يُرسم فورًا عند الطباعة
// (وإلا قد تبدأ الطباعة قبل فك ترميز الصورة فيخرج الختم فارغًا).
const warmedStamps = new Map<string, HTMLImageElement>();

/** تجهيز صورة ختم الطباعة وفك ترميزها مسبقًا (عند عرض المذكرة وقبل window.print). */
export async function warmMemoPrintStamp(doc: Document = document): Promise<void> {
  const url = computeStampUrl(doc);
  if (!url || warmedStamps.has(url) || typeof Image === 'undefined') return;
  const img = new Image();
  img.src = url;
  warmedStamps.clear();
  warmedStamps.set(url, img);
  try {
    await img.decode();
  } catch {
    /* يُعاد المحاولة عند الطباعة */
  }
}

/**
 * يثبّت CSS الطباعة الاحتياطية ويعيد دالة لإزالته بعد الطباعة.
 * متزامنة عمدًا لتعمل داخل حدث `beforeprint` (يشمل Ctrl+P وقائمة المتصفح).
 */
export function installMemoPrintStyle(doc: Document = document): () => void {
  doc.getElementById(MEMO_PRINT_STYLE_ID)?.remove();
  const stampUrl = computeStampUrl(doc);
  const style = doc.createElement('style');
  style.id = MEMO_PRINT_STYLE_ID;
  style.textContent = buildMemoPrintCss(stampUrl, MEMO_PAGE_LAYOUT, supportsPageMarginBoxes());
  doc.head.appendChild(style);
  return () => style.remove();
}
