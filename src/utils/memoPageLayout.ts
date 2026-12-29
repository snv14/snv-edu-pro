/**
 * هندسة صفحة A4 لتصدير المذكرة البيداغوجية وطباعتها.
 *
 * وحدة نقية (بلا DOM) حتى تُختبر: كل الأبعاد بالمليمتر ثم تُحوَّل إلى بكسل CSS
 * على أساس عرض A4 = 794px (96dpi)، وهو العرض الثابت الذي تُرسم به الصفحات مهما كان عرض الشاشة.
 *
 *  ┌──────────────────────── 210mm ────────────────────────┐
 *  │ هامش علوي 10mm                                        │
 *  │ ┌──────────── منطقة المحتوى (190 × 246mm) ─────────┐ │
 *  │ │ الترويسة، الجداول، الرسومات…                      │ │
 *  │ └────────────────────────────────────────────────────┘ │
 *  │ ─ ─ ─ ─ ─ ─ ─ ─ خط فاصل ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ │
 *  │ [ختم 22mm]          الصفحة 2 / 4                       │ ← شريط التذييل 31mm (محجوز، لا محتوى فيه)
 *  │ هامش سفلي 7mm                                         │
 *  └────────────────────────────────────────────────────────┘
 */

export const A4_MM = { width: 210, height: 297 } as const;

/** عرض A4 بالبكسل عند 96dpi — العرض الثابت للتصدير (لا يتبع عرض الشاشة). */
export const A4_WIDTH_PX = 794;
export const PX_PER_MM = A4_WIDTH_PX / A4_MM.width;

export interface MemoPageLayout {
  marginTopMm: number;
  marginSideMm: number;
  marginBottomMm: number;
  /** شريط التذييل المحجوز أسفل كل صفحة للختم ورقم الصفحة. */
  footerMm: number;
  /** قطر الختم المصغّر داخل شريط التذييل. */
  stampMm: number;
  /** فراغ أمان بين آخر سطر من المحتوى وخط التذييل. */
  footerGapMm: number;
}

export const MEMO_PAGE_LAYOUT: MemoPageLayout = {
  marginTopMm: 8,
  marginSideMm: 8,
  marginBottomMm: 5,
  footerMm: 22,
  stampMm: 16,
  footerGapMm: 2,
};

export interface MemoPageGeometry {
  widthPx: number;
  heightPx: number;
  marginTopPx: number;
  marginSidePx: number;
  marginBottomPx: number;
  footerPx: number;
  stampPx: number;
  footerGapPx: number;
  contentWidthPx: number;
  /** الارتفاع المتاح للمحتوى في كل صفحة (بعد الهوامش وشريط التذييل وفراغ الأمان). */
  contentHeightPx: number;
}

const px = (mm: number): number => Math.round(mm * PX_PER_MM);

export function memoPageGeometry(layout: MemoPageLayout = MEMO_PAGE_LAYOUT): MemoPageGeometry {
  if (layout.stampMm > layout.footerMm - 4) throw new Error('الختم أكبر من شريط التذييل المحجوز');
  const heightPx = Math.round(A4_WIDTH_PX * (A4_MM.height / A4_MM.width));
  const marginTopPx = px(layout.marginTopMm);
  const marginSidePx = px(layout.marginSideMm);
  const marginBottomPx = px(layout.marginBottomMm);
  const footerPx = px(layout.footerMm);
  const footerGapPx = px(layout.footerGapMm);
  return {
    widthPx: A4_WIDTH_PX,
    heightPx,
    marginTopPx,
    marginSidePx,
    marginBottomPx,
    footerPx,
    stampPx: px(layout.stampMm),
    footerGapPx,
    contentWidthPx: A4_WIDTH_PX - 2 * marginSidePx,
    contentHeightPx: heightPx - marginTopPx - marginBottomPx - footerPx - footerGapPx,
  };
}

/**
 * توزيع الكتل على صفحات A4 بالقياس الفعلي (خوارزمية نقية؛ القياس يُمرَّر من الخارج).
 *
 * - `fits(items)`: هل تتسع هذه الكتل معًا في منطقة محتوى صفحة واحدة؟
 * - `split(item, placed)`: تقسيم كتلة قابلة للتجزئة (جدول) إلى جزء يتسع بعد `placed` وباقٍ،
 *   أو `null` إذا لم يتسع أي جزء منها.
 *
 * الكتلة التي لا تتسع ولا تتجزأ تنتقل كاملة إلى صفحة جديدة؛ وإذا كانت أطول من صفحة فارغة
 * تأخذ صفحة وحدها وتُصغَّر عند الرسم («Fit to Page») بدل أن تُقص.
 */
export function paginate<T>(
  items: readonly T[],
  fits: (pageItems: T[]) => boolean,
  split: (item: T, placed: T[]) => [T, T] | null = () => null,
): T[][] {
  const pages: T[][] = [];
  let current: T[] = [];
  const queue = [...items];
  const flush = () => {
    if (current.length) pages.push(current);
    current = [];
  };
  let guard = 0;
  while (queue.length) {
    if (++guard > 10_000) throw new Error('تعذر توزيع المذكرة على الصفحات');
    const item = queue.shift() as T;
    if (fits([...current, item])) {
      current.push(item);
      continue;
    }
    const parts = split(item, current);
    if (parts) {
      current.push(parts[0]);
      flush();
      queue.unshift(parts[1]);
      continue;
    }
    if (current.length) {
      flush();
      queue.unshift(item);
      continue;
    }
    current.push(item);
    flush();
  }
  flush();
  return pages;
}

/** معامل التصغير اللازم ليلائم المحتوى الصفحة («Fit to Page»): 1 إذا كان يتسع أصلًا. */
export function fitScale(contentHeight: number, availableHeight: number): number {
  if (!(contentHeight > availableHeight) || availableHeight <= 0) return 1;
  return Math.max(0.2, Math.floor((availableHeight / contentHeight) * 1000) / 1000);
}

/** A page break cannot cut through a vertically merged table cell. */
export function canSplitMemoRows(rowSpans: readonly (readonly number[])[], boundary: number): boolean {
  if (boundary <= 0 || boundary >= rowSpans.length) return false;
  for (let i = 0; i < boundary; i++) {
    if (rowSpans[i].some(span => span === 0 || i + span > boundary)) return false;
  }
  return true;
}
