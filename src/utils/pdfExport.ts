import jsPDF from 'jspdf';
import { safeHtml2Canvas, sanitizeOklchForHtml2Canvas } from './html2canvasSanitizer';
import type { MemoConfig } from '../types';
import {
  applyHandwritingCssVars,
  getEffectiveExportFontFamily,
  isHandwritingActiveFor,
  loadHandwritingSettings,
  type HandwritingStyleSettings,
} from '../services/handwritingStyle';

import { waitForImages } from './exportDom';
import { compactMemoExport } from './compactExportLayout';
import { canSplitMemoRows, fitScale, memoPageGeometry, paginate, type MemoPageGeometry } from './memoPageLayout';
import { buildTeacherStampSvg, stampColorForLevel } from './teacherStampSvg';

const buildSafeFilename = (config: MemoConfig, title: string): string => {
  const raw = `مذكرة_${config.level || 'niveau'}_${config.teacherName || ''}_${title || 'بيداغوجية'}`;
  return raw.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_').replace(/_+/g, '_').slice(0, 100) + '.pdf';
};

const nextFrame = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

/** تطبيق متغيرات الخط اليدوي ولوحة الألوان على عنصر الصفحة. */
const applyExportStyle = (el: HTMLElement, hwStyle: HandwritingStyleSettings): void => {
  const exportFont = getEffectiveExportFontFamily('pdf', hwStyle, 'memos');
  el.style.fontFamily = exportFont;
  el.style.setProperty('--hw-font', exportFont);
  el.style.setProperty('--hw-blue', hwStyle.palette.titleBlue);
  el.style.setProperty('--hw-red', hwStyle.palette.subRed);
  el.style.setProperty('--hw-green', hwStyle.palette.defGreen);
  el.style.setProperty('--hw-black', hwStyle.palette.bodyBlack);
  el.style.setProperty('--hw-purple', hwStyle.palette.termPurple);
  el.style.setProperty('--hw-orange', hwStyle.palette.noteOrange);
  el.classList.toggle('hw-notebook-scope', isHandwritingActiveFor('memos', hwStyle));
  el.style.setProperty('-webkit-print-color-adjust', 'exact');
  el.style.setProperty('print-color-adjust', 'exact');
};

/** حاوية خارج الشاشة/فوقها بعرض A4 ثابت. */
const mountHost = (geometry: MemoPageGeometry, visible: boolean): HTMLElement => {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.dataset.memoExportHost = 'true';
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: visible ? '0' : '-20000px',
    width: `${geometry.widthPx}px`,
    overflow: 'hidden',
    background: '#ffffff',
    direction: 'rtl',
    zIndex: '99999',
    pointerEvents: 'none',
  } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(host);
  return host;
};

/**
 * نسخة القياس: المذكرة كاملة بعرض محتوى A4 الثابت (190mm)، لا بعرض الشاشة.
 * بهذا تتطابق ارتفاعات الكتل المقيسة مع ما سيُرسم فعلًا في كل صفحة (كان القياس يتبع عرض النافذة،
 * فتختلف التفافات الأسطر بين القياس والرسم ويحدث الفيض أو القص).
 */
const createMeasureStage = (paper: HTMLElement, geometry: MemoPageGeometry, hwStyle: HandwritingStyleSettings) => {
  const host = mountHost(geometry, false);
  const stage = paper.cloneNode(true) as HTMLElement;
  stage.removeAttribute('id');
  stage.querySelectorAll('.no-print, [data-html2canvas-ignore="true"], script').forEach((node) => node.remove());
  stage.querySelectorAll('[contenteditable]').forEach((node) => node.removeAttribute('contenteditable'));
  Object.assign(stage.style, {
    width: `${geometry.widthPx}px`,
    maxWidth: 'none',
    minHeight: '0',
    height: 'auto',
    margin: '0',
    padding: `0 ${geometry.marginSidePx}px`,
    boxSizing: 'border-box',
    boxShadow: 'none',
    border: 'none',
    borderRadius: '0',
    transform: 'none',
    backgroundColor: '#ffffff',
    direction: 'rtl',
  } as Partial<CSSStyleDeclaration>);
  stage.style.setProperty('backdrop-filter', 'none');
  stage.style.setProperty('-webkit-backdrop-filter', 'none');
  applyExportStyle(stage, hwStyle);
  host.appendChild(stage);
  compactMemoExport(stage);
  normalizeStageForPaging(stage);
  return { stage, cleanup: () => host.remove() };
};

/**
 * تطبيع النسخة قبل القياس — كل تعديل يغيّر الأبعاد يجب أن يسبق التوزيع على الصفحات،
 * وإلا اختلف ارتفاع الصفحة المرسومة عن المقيس.
 */
const normalizeStageForPaging = (stage: HTMLElement): void => {
  // رقم الصفحة يُكتب في شريط التذييل الموحد، فيُخفى رقم كتلة التوقيعات (مع حفظ مكانه).
  stage.querySelectorAll<HTMLElement>('.memo-page-number').forEach((el) => {
    el.style.visibility = 'hidden';
  });

  // الختم الكبير في كتلة التوقيعات يُعوَّض بالختم المصغّر الموحد أسفل كل صفحة (لا ختمين في الصفحة الأخيرة).
  stage.querySelectorAll<HTMLElement>('[data-memo-stamp="true"]').forEach((el) => {
    el.style.display = 'none';
  });

  // لا تسمح العناصر الكبيرة بالانقسام عشوائياً داخل الصفحة.
  stage.querySelectorAll<HTMLElement>('table, tr, .page-break-inside-avoid, .break-inside-avoid, [data-pdf-keep="true"]').forEach((el) => {
    el.style.breakInside = 'avoid';
    el.style.pageBreakInside = 'avoid';
  });

  // Keep Arabic glyphs clear of cell borders in the captured page.
  stage.querySelectorAll<HTMLElement>('td, th').forEach((cell) => {
    const style = getComputedStyle(cell);
    cell.style.lineHeight = '1.3';
    cell.style.paddingTop = `${Math.min(2, parseFloat(style.paddingTop) || 0)}px`;
    cell.style.paddingBottom = `${Math.min(2, parseFloat(style.paddingBottom) || 0)}px`;
    cell.style.overflow = 'visible';
    cell.style.height = 'auto';
  });

  // تثبيت هندسة الرسومات عند تحويلها إلى صورة.
  stage.querySelectorAll<HTMLElement>('.memo-diagram-block, .memo-diagram-item, .memo-diagram-canvas').forEach((el) => {
    el.style.position = 'relative';
    el.style.top = 'auto';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.left = 'auto';
    el.style.transform = 'none';
    el.style.float = 'none';
    el.style.clear = 'both';
  });
  stage.querySelectorAll<SVGElement>('.memo-diagram-canvas svg').forEach((svg) => {
    svg.style.display = 'block';
    svg.style.position = 'relative';
    svg.style.top = 'auto';
    svg.style.transform = 'none';
    svg.style.marginTop = '0';
    svg.style.marginBottom = '0';
    svg.style.maxWidth = '100%';
    svg.style.height = 'auto';
  });

};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/**
 * تجهيز صورة الختم قبل التصوير:
 * html2canvas يعيد تحميل الصور من روابطها؛ الرابط الخارجي دون CORS (أو المنتهي) يختفي من الصفحة المصدّرة.
 * لذلك تُضمَّن الصورة data: (base64) مسبقًا ويُنتظر فكّ ترميزها، وإن تعذّر ذلك يُستبدل بها الختم الرقمي.
 */
const prepareStampsForCapture = async (root: HTMLElement, config?: MemoConfig): Promise<void> => {
  const holders = Array.from(root.querySelectorAll<HTMLElement>('[data-teacher-stamp="image"]'));
  await Promise.all(holders.map(async (holder, index) => {
    const img = holder.querySelector('img');
    if (!img) return;
    try {
      if (!img.src.startsWith('data:')) {
        const response = await fetch(img.src, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        img.src = await blobToDataUrl(await response.blob());
      }
      await img.decode();
      if (!img.naturalWidth) throw new Error('صورة الختم فارغة');
    } catch (error) {
      console.warn('Teacher stamp image unavailable for export, using the digital stamp:', error);
      if (!config) return;
      holder.innerHTML = buildTeacherStampSvg(config, { color: stampColorForLevel(config.level), idPrefix: `export-stamp-${index}` });
      holder.dataset.teacherStamp = 'vector';
    }
  }));
};

/** ختم الأستاذ المصغّر لتذييل كل صفحة: نسخة من الختم المرسوم في المذكرة نفسها بقطر ثابت. */
const buildMiniStamp = (stage: HTMLElement, geometry: MemoPageGeometry): HTMLElement | null => {
  const source = stage.querySelector<HTMLElement>('[data-memo-stamp="true"]');
  if (!source) return null;
  const stamp = source.cloneNode(true) as HTMLElement;
  stamp.removeAttribute('data-memo-stamp');
  stamp.dataset.memoPageStamp = 'true';
  Object.assign(stamp.style, {
    width: `${geometry.stampPx}px`,
    height: `${geometry.stampPx}px`,
    margin: '0',
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as Partial<CSSStyleDeclaration>);
  stamp.querySelectorAll<HTMLElement>(':scope > *').forEach((el) => {
    el.style.width = '100%';
    el.style.height = '100%';
  });
  stamp.querySelectorAll<SVGElement>('svg').forEach((svg) => {
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.width = '100%';
    svg.style.height = '100%';
  });
  return stamp;
};

interface PlannedPage {
  children: HTMLElement[];
}

/**
 * تثبيت عرض أعمدة الجداول كما تظهر في المذكرة (table-layout: fixed).
 * بدونه يعيد المتصفح حساب عرض الأعمدة لكل جزء من الجدول المقسوم حسب صفوفه،
 * فتتغير التفافات الأسطر ويطول الجزء عن المقيس ⇒ قص في أسفل الصفحة.
 */
const freezeTableColumns = (root: HTMLElement): void => {
  root.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
    const reference = table.tHead?.rows[0] || table.rows[0];
    if (!reference) return;
    const cells = Array.from(reference.cells);
    if (!cells.length || cells.some((cell) => cell.colSpan > 1)) return;
    const widths = cells.map((cell) => cell.getBoundingClientRect().width);
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (!(total > 0)) return;
    table.querySelectorAll(':scope > colgroup').forEach((group) => group.remove());
    const colgroup = document.createElement('colgroup');
    widths.forEach((width) => {
      const col = document.createElement('col');
      col.style.width = `${((width / total) * 100).toFixed(3)}%`;
      colgroup.appendChild(col);
    });
    table.insertBefore(colgroup, table.firstChild);
    table.style.width = `${Math.round(table.getBoundingClientRect().width)}px`;
    table.style.tableLayout = 'fixed';
  });
};

/** نسخة من كتلة الرسومات لا تحوي إلا الرسومات [from, to). */
const cloneWithDiagrams = (block: HTMLElement, from: number, to: number): HTMLElement => {
  const fragment = block.cloneNode(true) as HTMLElement;
  fragment.querySelectorAll('.memo-diagram-item').forEach((node, index) => {
    if (index < from || index >= to) node.remove();
  });
  return fragment;
};

/**
 * الكتلة قابلة للتجزئة إذا احتوت جدولًا خارجيًا واحدًا بصفين أو أكثر
 * (الجداول المتداخلة داخل الخلايا — جداول النشاطات — لا تُحسب ولا تُقسم).
 */
const splittableTable = (block: HTMLElement): HTMLTableElement | null => {
  const tables = block instanceof HTMLTableElement
    ? [block]
    : Array.from(block.querySelectorAll('table')).filter((table) => {
        const outer = table.parentElement?.closest('table');
        return !outer || !block.contains(outer);
      });
  if (tables.length !== 1) return null;
  const table = tables[0];
  return table.tBodies.length === 1 && table.tBodies[0].rows.length >= 2 ? table : null;
};

/**
 * تقسيم المذكرة إلى صفحات A4 بالقياس الحقيقي داخل منطقة محتوى بعرض 190mm:
 * كل صفحة تُبنى في «مسبار» وتُقاس فعلًا، والجداول الطويلة تُجزّأ صفًا بصف مع تكرار رأسها.
 */
const planPages = (stage: HTMLElement, geometry: MemoPageGeometry): PlannedPage[] => {
  const available = geometry.contentHeightPx;
  freezeTableColumns(stage);
  const blocks = (Array.from(stage.children) as HTMLElement[]).filter((child) => child.tagName !== 'STYLE');
  if (!blocks.length) return [];

  const probeHost = stage.cloneNode(false) as HTMLElement;
  probeHost.style.position = 'absolute';
  probeHost.style.top = '0';
  probeHost.style.right = '0';
  const probe = document.createElement('div');
  probe.style.display = 'flow-root'; // يضم هوامش الكتل الأولى والأخيرة في القياس
  probe.style.width = '100%';
  probeHost.appendChild(probe);
  stage.parentElement?.appendChild(probeHost);

  const fits = (items: HTMLElement[]): boolean => {
    probe.replaceChildren(...items.map((item) => item.cloneNode(true)));
    return probe.getBoundingClientRect().height <= available + 0.5;
  };

  const split = (item: HTMLElement, placed: HTMLElement[]): [HTMLElement, HTMLElement] | null => {
    const table = splittableTable(item);
    if (!table) return splitDiagramBlock(item, placed);
    const rows = Array.from(table.tBodies[0].rows);
    let count = 0;
    while (count < rows.length - 1 && fits([...placed, cloneWithRows(item, table, rows.slice(0, count + 1), 0)])) {
      count += 1;
    }
    // A rowspan must stay with all of its covered rows. Splitting it
    // produces overlapping cells and misplaced text in the next fragment.
    const spans = rows.map(row => Array.from(row.cells, cell => cell.rowSpan));
    while (count > 0 && !canSplitMemoRows(spans, count)) count--;
    if (count === 0 && placed.length === 0) {
      count = rows.findIndex((_, i) => i > 0 && canSplitMemoRows(spans, i));
      if (count < 0) count = 0;
    }
    if (count === 0) return null;
    return [
      cloneWithRows(item, table, rows.slice(0, count), 0),
      cloneWithRows(item, table, rows.slice(count), 1),
    ];
  };

  // كتلة الرسومات: تُجزّأ بين الرسومات (لا داخل رسم واحد) مع تكرار عنوان الكتلة.
  const splitDiagramBlock = (item: HTMLElement, placed: HTMLElement[]): [HTMLElement, HTMLElement] | null => {
    const total = item.querySelectorAll('.memo-diagram-item').length;
    if (total < 2) return null;
    let count = 0;
    while (count < total - 1 && fits([...placed, cloneWithDiagrams(item, 0, count + 1)])) count += 1;
    if (count === 0) return null;
    return [cloneWithDiagrams(item, 0, count), cloneWithDiagrams(item, count, total)];
  };

  try {
    return paginate(blocks, fits, split).map((children) => ({ children }));
  } finally {
    probeHost.remove();
  }
};

const prepareExportPage = (
  stage: HTMLElement,
  plan: PlannedPage,
  pageNumber: number,
  totalPages: number,
  geometry: MemoPageGeometry,
  miniStamp: HTMLElement | null,
): { page: HTMLElement; cleanup: () => void } => {
  const host = mountHost(geometry, true);
  host.style.height = `${geometry.heightPx}px`;

  const page = stage.cloneNode(false) as HTMLElement;
  Object.assign(page.style, {
    position: 'relative',
    width: `${geometry.widthPx}px`,
    height: `${geometry.heightPx}px`,
    minHeight: `${geometry.heightPx}px`,
    padding: `${geometry.marginTopPx}px ${geometry.marginSidePx}px 0`,
    overflow: 'hidden',
  } as Partial<CSSStyleDeclaration>);
  page.dataset.memoExportPage = String(pageNumber);

  // منطقة المحتوى: ارتفاع ثابت ينتهي قبل شريط التذييل.
  const content = document.createElement('div');
  content.dataset.memoPageContent = 'true';
  Object.assign(content.style, {
    position: 'relative',
    display: 'flow-root',
    width: '100%',
    transformOrigin: 'top center',
  } as Partial<CSSStyleDeclaration>);
  plan.children.forEach((child) => content.appendChild(child.cloneNode(true)));
  page.appendChild(content);

  // شريط التذييل المحجوز: الختم المصغّر أسفل يمين الصفحة + رقم الصفحة في الوسط.
  const footer = document.createElement('div');
  footer.dataset.memoPageFooter = 'true';
  Object.assign(footer.style, {
    position: 'absolute',
    right: `${geometry.marginSidePx}px`,
    left: `${geometry.marginSidePx}px`,
    bottom: `${geometry.marginBottomPx}px`,
    height: `${geometry.footerPx}px`,
    borderTop: '1px dashed #cbd5e1',
    display: 'flex',
    flexDirection: 'row',
    direction: 'rtl',
    alignItems: 'center',
    justifyContent: 'space-between',
    boxSizing: 'border-box',
    padding: '0 2px',
    background: '#ffffff',
  } as Partial<CSSStyleDeclaration>);
  const stampSlot = document.createElement('div');
  Object.assign(stampSlot.style, { width: `${geometry.stampPx}px`, height: `${geometry.stampPx}px`, flex: '0 0 auto' } as Partial<CSSStyleDeclaration>);
  if (miniStamp) stampSlot.appendChild(miniStamp.cloneNode(true));
  const number = document.createElement('div');
  number.textContent = `الصفحة ${pageNumber} / ${totalPages}`;
  Object.assign(number.style, { font: `700 11px ${page.style.fontFamily || 'Cairo, sans-serif'}`, color: '#64748b', whiteSpace: 'nowrap' } as Partial<CSSStyleDeclaration>);
  const balance = document.createElement('div');
  Object.assign(balance.style, { width: `${geometry.stampPx}px`, flex: '0 0 auto' } as Partial<CSSStyleDeclaration>);
  footer.append(stampSlot, number, balance);
  page.appendChild(footer);

  host.appendChild(page);

  // «Fit to Page»: كتلة واحدة أطول من منطقة المحتوى تُصغَّر لتلائمها بدل أن تُقص.
  const scale = fitScale(content.getBoundingClientRect().height, geometry.contentHeightPx);
  if (scale < 1) {
    content.style.transform = `scale(${scale})`;
    content.dataset.memoFitScale = String(scale);
  }

  return { page, cleanup: () => host.remove() };
};

const cloneWithRows = (
  source: HTMLElement,
  table: HTMLTableElement,
  rows: HTMLTableRowElement[],
  fragmentIndex: number
): HTMLElement => {
  const fragment = source.cloneNode(true) as HTMLElement;
  const targetTable = fragment instanceof HTMLTableElement ? fragment : fragment.querySelector('table');
  if (!targetTable) return fragment;

  const targetBody = targetTable.tBodies[0];
  if (targetBody) {
    targetBody.replaceChildren(...rows.map((row) => row.cloneNode(true)));
  }

  // عند تقسيم جدول كبير نكرر رأس الجدول تلقائياً في كل جزء.
  targetTable.querySelectorAll('thead').forEach((thead) => {
    thead.style.display = 'table-header-group';
  });

  fragment.dataset.pdfTableFragment = String(fragmentIndex + 1);
  fragment.style.breakInside = 'avoid';
  fragment.style.pageBreakInside = 'avoid';
  return fragment;
};

export interface RenderedMemoPages {
  /** صور الصفحات (PNG) بنسبة A4 تمامًا. */
  images: string[];
  geometry: MemoPageGeometry;
}

/**
 * رسم المذكرة صفحات A4 جاهزة: نفس الصور تُستعمل لملف PDF وللطباعة المباشرة،
 * فيتطابق المطبوع مع المصدَّر (الختم في كل صفحة، والهوامش نفسها).
 */
export const renderMemoPages = async (options: { pixelRatio?: number; config?: MemoConfig } = {}): Promise<RenderedMemoPages> => {
  const paper = document.getElementById('memo-paper');
  if (!paper) throw new Error('لم يتم العثور على المذكرة للتصدير');

  const hwStyle = loadHandwritingSettings();
  applyHandwritingCssVars(hwStyle);
  const geometry = memoPageGeometry();

  if (document.fonts?.ready) await document.fonts.ready;
  await waitForImages(paper);
  await nextFrame();

  const measure = createMeasureStage(paper, geometry, hwStyle);
  const images: string[] = [];
  try {
    await prepareStampsForCapture(measure.stage, options.config);
    await waitForImages(measure.stage);
    await nextFrame();
    const plans = planPages(measure.stage, geometry);
    if (!plans.length) throw new Error('تعذر إنشاء صفحات المذكرة');
    const miniStamp = buildMiniStamp(measure.stage, geometry);

    for (let index = 0; index < plans.length; index += 1) {
      const prepared = prepareExportPage(measure.stage, plans[index], index + 1, plans.length, geometry, miniStamp);
      try {
        await waitForImages(prepared.page);
        await nextFrame();
        const canvas = await safeHtml2Canvas(prepared.page, {
          scale: options.pixelRatio ?? 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          logging: false,
          imageTimeout: 10000,
          scrollX: 0,
          scrollY: 0,
          onclone: sanitizeOklchForHtml2Canvas,
          width: geometry.widthPx,
          height: geometry.heightPx,
          // نفس عرض النافذة الذي قيست فيه الصفحات: html2canvas يعيد التخطيط داخل إطار بهذا العرض،
          // وأي اختلاف يغيّر استعلامات الوسائط (sm:/md:) فتطول الصفوف عن المقيس وتُقص.
          windowWidth: document.documentElement.clientWidth || window.innerWidth,
          windowHeight: window.innerHeight,
        });
        images.push(canvas.toDataURL('image/png'));
        // تنظيف ذاكرة الكانفاس لمنع أي تسريب في الذاكرة
        canvas.width = 1;
        canvas.height = 1;
      } finally {
        prepared.cleanup();
      }
    }
  } finally {
    measure.cleanup();
  }
  return { images, geometry };
};

/** ملف PDF بصفحات A4 (210×297mm) تملأ الصفحة تمامًا؛ الهوامش جزء من الصورة نفسها. */
export const buildMemoPdf = async (title = 'مذكرة بيداغوجية', config?: MemoConfig): Promise<jsPDF> => {
  const { images } = await renderMemoPages({ config });
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });
  pdf.setProperties({ title, creator: 'SNV Edu Pro' });
  // الطباعة بالحجم الفعلي: الصفحة مصممة على A4 بهوامشها، فلا داعي لتصغير إضافي من القارئ.
  try {
    pdf.viewerPreferences({ PrintScaling: 'None', PickTrayByPDFSize: true });
  } catch {
    /* إضافة اختيارية في jsPDF */
  }
  images.forEach((image, index) => {
    if (index > 0) pdf.addPage('a4', 'portrait');
    pdf.addImage(image, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });
  return pdf;
};

export const generateMemoPdf = async (
  config: MemoConfig,
  title = 'مذكرة بيداغوجية'
): Promise<void> => {
  const pdf = await buildMemoPdf(title, config);
  pdf.save(buildSafeFilename(config, title));
};

/**
 * طباعة مباشرة مطابقة لملف PDF: صفحات A4 مرسومة مسبقًا داخل إطار مخفي،
 * مع @page { size: A4; margin: 0 } حتى لا يضيف المتصفح هوامش أو يصغّر الصفحات.
 */
export const printMemoPages = async (title = 'مذكرة بيداغوجية', config?: MemoConfig): Promise<void> => {
  const { images } = await renderMemoPages({ config });
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = title;
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', visibility: 'hidden' } as Partial<CSSStyleDeclaration>);
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    throw new Error('تعذر تجهيز الطباعة');
  }
  doc.open();
  doc.write('<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title></title><style>'
    + '@page{size:A4 portrait;margin:0}'
    + 'html,body{margin:0;padding:0;background:#fff}'
    + 'img{display:block;width:210mm;height:297mm;margin:0;break-after:page;page-break-after:always}'
    + 'img:last-child{break-after:auto;page-break-after:auto}'
    + '</style></head><body></body></html>');
  doc.close();
  doc.title = title;
  for (const src of images) {
    const img = doc.createElement('img');
    img.alt = '';
    img.src = src;
    doc.body.appendChild(img);
  }
  await Promise.all(Array.from(doc.images).map((img) => (img.complete ? Promise.resolve() : new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
  }))));
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener('afterprint', cleanup, { once: true });
  win.focus();
  win.print();
  // بعض المتصفحات لا تطلق afterprint داخل الإطارات.
  setTimeout(cleanup, 60_000);
};
