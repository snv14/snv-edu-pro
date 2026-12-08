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

/** CSS الطباعة الاحتياطية (نقي، قابل للاختبار). */
export function buildMemoPrintCss(stampUrl: string | null, layout: MemoPageLayout = MEMO_PAGE_LAYOUT): string {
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
  ${stampUrl ? '#memo-paper [data-memo-stamp="true"] { display: none !important; }' : ''}
}`;
}

const readStampSource = (paper: HTMLElement | null): { svg?: string | null; imageDataUrl?: string | null } => {
  const holder = paper?.querySelector<HTMLElement>('[data-memo-stamp="true"]');
  if (!holder) return {};
  const img = holder.querySelector('img');
  if (img?.src) {
    if (img.src.startsWith('data:')) return { imageDataUrl: img.src };
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 300;
      canvas.height = img.naturalHeight || 300;
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { imageDataUrl: canvas.toDataURL('image/png') };
    } catch {
      return {}; // صورة من نطاق آخر دون CORS: لا ختم متكرر في الطباعة الاحتياطية.
    }
  }
  const svg = holder.querySelector('svg');
  return svg ? { svg: new XMLSerializer().serializeToString(svg) } : {};
};

/**
 * يثبّت CSS الطباعة الاحتياطية ويعيد دالة لإزالته بعد الطباعة.
 * متزامنة عمدًا لتعمل داخل حدث `beforeprint` (يشمل Ctrl+P وقائمة المتصفح).
 */
export function installMemoPrintStyle(doc: Document = document): () => void {
  doc.getElementById(MEMO_PRINT_STYLE_ID)?.remove();
  const stampUrl = stampToDataUrl(readStampSource(doc.getElementById('memo-paper')), MEMO_PAGE_LAYOUT.stampMm);
  const style = doc.createElement('style');
  style.id = MEMO_PRINT_STYLE_ID;
  style.textContent = buildMemoPrintCss(stampUrl);
  doc.head.appendChild(style);
  return () => style.remove();
}
