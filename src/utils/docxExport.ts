import { buildTeacherStampSvg, stampColorForLevel } from './teacherStampSvg';
import {  
  Document, 
  Packer, 
  Paragraph, 
  TextRun, 
  Table, 
  TableRow, 
  TableCell, 
  AlignmentType, 
  WidthType, 
  BorderStyle, 
  VerticalAlign,
  ShadingType,
  PageOrientation,
  LineRuleType,
  Footer, PageNumber , ImageRun } from "docx";
import { LessonMemo, MemoConfig, Activity } from "../types";
import {
  buildDocxTextRuns,
  getDocxLineSpacing,
  isHandwritingActiveFor,
  loadHandwritingSettings,
  scaleDocxFontSize,
  type HandwritingStyleSettings,
  type PenRole,
} from "../services/handwritingStyle";
import {
  buildDocxFontAttrs,
  prepareDocxFonts,
  type DocxFontAttrs,
  type PrepareDocxFontsOptions,
} from "./docxFontEmbed";


import { FALLBACK_1X1_PNG, base64ToUint8Array } from './exportDom';
import { resolveKafaaKhitamiya } from './memoKafaa';
import { DEFAULT_MEMO_NOTE, memoStage } from './memoLayout';

const imageDataUrlToPng = async (dataUrl: string): Promise<Uint8Array> => {
  try {
    if (!dataUrl || !dataUrl.startsWith("data:image/")) return FALLBACK_1X1_PNG;
    if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
      return FALLBACK_1X1_PNG;
    }
    const image = new Image();
    image.src = dataUrl;
    await new Promise<void>((resolve) => {
      image.onload = () => resolve();
      image.onerror = () => resolve();
      setTimeout(() => resolve(), 2500);
    });
    if (!image.naturalWidth) return FALLBACK_1X1_PNG;
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || 512;
    canvas.height = image.naturalHeight || 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return FALLBACK_1X1_PNG;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    return base64ToUint8Array(canvas.toDataURL("image/png").split(",")[1]);
  } catch (err) {
    console.warn("imageDataUrlToPng fallback:", err);
    return FALLBACK_1X1_PNG;
  }
};

const svgToPngData = async (svg: string, width = 860, height = 590): Promise<Uint8Array> => {
  if (!svg || !svg.trim()) return FALLBACK_1X1_PNG;
  if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
    return FALLBACK_1X1_PNG;
  }
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve) => {
      image.onload = () => resolve();
      image.onerror = () => resolve();
      setTimeout(() => resolve(), 2500);
    });
    if (!image.naturalWidth && !image.width) return FALLBACK_1X1_PNG;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return FALLBACK_1X1_PNG;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const png = canvas.toDataURL("image/png");
    return base64ToUint8Array(png.split(",")[1]);
  } catch (err) {
    console.warn("svgToPngData fallback:", err);
    return FALLBACK_1X1_PNG;
  } finally {
    URL.revokeObjectURL(url);
  }
};


const THEMES: Record<string, { hex: string, bg: string, text: string, bgSoft: string }> = {
  '1am': { hex: '0284c7', bg: 'e0f2fe', text: '0284c7', bgSoft: 'f0f9ff' },
  '2am': { hex: '7c3aed', bg: 'ede9fe', text: '7c3aed', bgSoft: 'f5f3ff' },
  '3am': { hex: 'ea580c', bg: 'ffedd5', text: 'ea580c', bgSoft: 'fff7ed' },
  '4am': { hex: 'c2185b', bg: 'fce4ec', text: 'c2185b', bgSoft: 'fff5f8' },
};

interface DocxParaOpts {
  semantic?: boolean;
  defaultRole?: PenRole;
  hwStyle?: HandwritingStyleSettings;
  hwActive?: boolean;
  wordFont?: string;
  fontAttrs?: DocxFontAttrs;
  lineSpacing?: number;
  memoFontScale?: number;
}

const stripHash = (hex: string) => hex.replace(/^#/, '').toUpperCase();

// Preserve the source aspect ratio and never silently substitute a transparent
// pixel for a missing lesson illustration.
export function normalizeDiagramSvg(source: string): string {
  // Inline curriculum SVGs may lack the namespace and intrinsic dimensions
  // required by an image decoder.
  return source.replace(/<svg\b([^>]*)>/i, (full, attrs: string) => {
    let next = attrs;
    if (!/\bxmlns\s*=/.test(next)) next += ' xmlns="http://www.w3.org/2000/svg"';
    if (/\bxlink:/.test(source) && !/\bxmlns:xlink\s*=/.test(next)) next += ' xmlns:xlink="http://www.w3.org/1999/xlink"';
    const box = next.match(/\bviewBox\s*=\s*["']\s*([\d.+-]+)[ ,]+([\d.+-]+)[ ,]+([\d.]+)[ ,]+([\d.]+)\s*["']/i);
    const width = box ? Number(box[3]) : 540;
    const height = box ? Number(box[4]) : 280;
    next = next.replace(/\s(?:width|height)\s*=\s*["'][^"']*["']/gi, '');
    return `<svg${next} width="${width || 540}" height="${height || 280}">`;
  });
}

async function diagramImage(source: string, svg: boolean, maxWidth: number): Promise<Paragraph | null> {
  let objectUrl: string | undefined;
  try {
    if (typeof document === 'undefined' || typeof Image === 'undefined') throw new Error('No image renderer');
    const url = svg
      ? (objectUrl = URL.createObjectURL(new Blob([normalizeDiagramSvg(source)], { type: 'image/svg+xml;charset=utf-8' })))
      : source;
    const image = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) image.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Image timeout')), 10000);
      image.onload = () => { clearTimeout(timeout); resolve(); };
      image.onerror = () => { clearTimeout(timeout); reject(new Error('Image load failed')); };
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image');
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.drawImage(image, 0, 0);
    const data = base64ToUint8Array(canvas.toDataURL('image/png').split(',')[1]);
    const scale = Math.min(maxWidth / canvas.width, 260 / canvas.height, 1);
    return new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({
        type: 'png', data,
        transformation: { width: Math.max(1, Math.round(canvas.width * scale)), height: Math.max(1, Math.round(canvas.height * scale)) },
      })],
    });
  } catch (error) {
    console.warn('Unable to export lesson illustration', error);
    return null;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

type ExportDiagram = { title?: string; svg?: string; imageUrl?: string; description?: string; diagram_title?: string; diagram_svg?: string; diagram_description?: string };

async function renderDiagrams(diagrams: ExportDiagram[] | undefined, opts: DocxParaOpts, maxWidth = 400): Promise<Paragraph[]> {
  const result: Paragraph[] = [];
  for (const d of diagrams || []) {
    const title = d.title || d.diagram_title;
    const svg = d.svg || d.diagram_svg;
    const description = d.description || d.diagram_description;
    if (title) result.push(createParagraph(title, true, '000000', 20, AlignmentType.CENTER, opts));
    let image = d.imageUrl ? await diagramImage(d.imageUrl, false, maxWidth) : null;
    if (!image && svg) image = await diagramImage(svg, true, maxWidth);
    if (image) result.push(image);
    else if (d.imageUrl || svg) result.push(createParagraph('تعذر إدراج الصورة في ملف Word', false, '666666', 18, AlignmentType.CENTER, opts));
    if (description) result.push(createParagraph(description, false, '333333', 20, AlignmentType.RIGHT, opts));
  }
  return result;
}

function renderExperiments(experiments: Activity['experiments'], opts: DocxParaOpts): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const add = (text: string, bold = false) =>
    paragraphs.push(createParagraph(text, bold, '000000', 20, AlignmentType.RIGHT, opts));
  for (const exp of experiments || []) {
    add(`تجربة: ${exp.title}`, true);
    if (exp.sourcePage) add(`ص ${exp.sourcePage}`);
    if (exp.goal) add(`الهدف: ${exp.goal}`);
    if (exp.tools?.length) add(`الأدوات: ${exp.tools.join('، ')}`);
    if (exp.materials?.length) add(`المواد: ${exp.materials.join('، ')}`);
    if (exp.steps?.length) {
      add('الخطوات:', true);
      exp.steps.forEach((step, i) => add(`${i + 1}. ${step}`));
    }
    if (exp.observation) add(`الملاحظة: ${exp.observation}`);
    if (exp.conclusion) add(`الاستنتاج: ${exp.conclusion}`);
  }
  return paragraphs;
}

const createParagraph = (
  text?: any,
  bold = false,
  color = "000000",
  size = 22,
  alignment: any = AlignmentType.RIGHT,
  opts: DocxParaOpts = {}
) => {
  const safeText = text === undefined || text === null ? '' : String(text);
  const hwStyle = opts.hwStyle ?? loadHandwritingSettings();
  const hwActive = opts.hwActive ?? isHandwritingActiveFor('memos', hwStyle);
  const wordFont = opts.wordFont ?? 'Playpen Sans Arabic';
  const fontAttrs = opts.fontAttrs ?? buildDocxFontAttrs(wordFont);
  const effectiveSize = Math.max(14, Math.round(size * (opts.memoFontScale ?? 1)));
  const scaledSize = scaleDocxFontSize(effectiveSize, hwStyle, 'memos');
  const lineSpacing = opts.lineSpacing ?? getDocxLineSpacing(hwStyle, 'memos');

  if (opts.semantic && hwActive) {
    return new Paragraph({
      alignment,
      bidirectional: true,
      spacing: { line: lineSpacing, lineRule: LineRuleType.AUTO },
      children: buildDocxTextRuns(safeText, hwStyle, {
        size: effectiveSize,
        bold,
        defaultRole: opts.defaultRole || 'bodyBlack',
        fallbackColorHex: color,
        fontName: wordFont,
        area: 'memos',
      }),
    });
  }

  return new Paragraph({
    alignment: alignment,
    bidirectional: true,
    spacing: { line: lineSpacing, lineRule: LineRuleType.AUTO },
    children: safeText.split('\n').map((line, i, arr) => [
      new TextRun({
        text: line,
        bold: bold,
        boldComplexScript: bold,
        color: color,
        rightToLeft: true,
        size: scaledSize,
        sizeComplexScript: scaledSize,
        font: fontAttrs
      }),
      ...(i < arr.length - 1 ? [new TextRun({ break: 1 })] : [])
    ]).flat()
  });
};

const createCell = (
  text?: any,
  bold = false,
  color = "000000",
  bgColor?: string,
  columnSpan?: number,
  rowSpan?: number,
  size = 22,
  alignment: any = AlignmentType.RIGHT,
  opts: DocxParaOpts = {}
) => {
  return new TableCell({
    columnSpan,
    rowSpan,
    shading: bgColor ? { fill: bgColor, type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 150, bottom: 150, left: 150, right: 150 },
    verticalAlign: VerticalAlign.CENTER,
    children: [createParagraph(text, bold, color, size, alignment, opts)]
  });
};

const renderTables = (tables?: { headers: string[], rows: string[][] }[], opts: DocxParaOpts = {}) => {
  if (!tables || tables.length === 0) return [];
  return tables.map(tbl => new Table({
    visuallyRightToLeft: true,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "cccccc" }
    },
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: false,
        children: tbl.headers.map(h => new TableCell({
          shading: { fill: "f3f4f6", type: ShadingType.CLEAR, color: "auto" },
          children: [createParagraph(h, true, opts.hwActive && opts.hwStyle ? stripHash(opts.hwStyle.palette.titleBlue) : "000000", 20, AlignmentType.CENTER, opts)]
        }))
      }),
      ...tbl.rows.map(row => new TableRow({
        cantSplit: false,
        children: row.map(cell => new TableCell({
          children: [createParagraph(cell, false, "333333", 20, AlignmentType.CENTER, { ...opts, semantic: true })]
        }))
      }))
    ]
  }));
};

export type GenerateMemoDocxOptions = Pick<
  PrepareDocxFontsOptions,
  'allowFallback' | 'fontLoader' | 'settings'
> & { useVisibleTemplate?: boolean };

export const generateDocx = async (
  lesson: LessonMemo,
  config: MemoConfig,
  activeActivities: boolean[],
  isMergedFormat: boolean,
  exportOptions?: GenerateMemoDocxOptions
): Promise<Blob> => {
  const theme = THEMES[config.level] || THEMES['4am'];
  const hwStyle = exportOptions?.settings ?? loadHandwritingSettings();
  const hwActive = isHandwritingActiveFor('memos', hwStyle);
  const embeddedFonts = await prepareDocxFonts({
    settings: hwStyle,
    area: 'memos',
    allowFallback: exportOptions?.allowFallback,
    fontLoader: exportOptions?.fontLoader,
  });
  const wordFont = embeddedFonts.wordFont;
  const wordFontAttrs = embeddedFonts.fontAttrs;
  const memoFontScale = Math.max(0.8, Math.min(1.4, (lesson.memoFontSize ?? 10) / 10));
  const lineSpacing = Math.round(getDocxLineSpacing(hwStyle, 'memos') * 0.9 * memoFontScale);
  const defaultBodySize = scaleDocxFontSize(22, hwStyle, 'memos');
  const hwOpts: DocxParaOpts = {
    hwStyle,
    hwActive,
    wordFont,
    fontAttrs: wordFontAttrs,
    lineSpacing,
    memoFontScale,
  };
  const blueHex = hwActive ? stripHash(hwStyle.palette.titleBlue) : theme.hex;
  const redHex = hwActive ? stripHash(hwStyle.palette.subRed) : theme.hex;
  const greenHex = hwActive ? stripHash(hwStyle.palette.defGreen) : "333333";
  const purpleHex = hwActive ? stripHash(hwStyle.palette.termPurple) : "666666";
  const orangeHex = hwActive ? stripHash(hwStyle.palette.noteOrange) : "666666";
  
  const levelLabel =
    config.level === '4am'
      ? 'السنة الرابعة متوسط'
      : config.level === '3am'
      ? 'السنة الثالثة متوسط'
      : config.level === '2am'
      ? 'السنة الثانية متوسط'
      : 'السنة الأولى متوسط';

  const teacherStampData = config.teacherStamp?.startsWith("data:image/")
    ? await imageDataUrlToPng(config.teacherStamp)
    : await svgToPngData(buildTeacherStampSvg(config, { color: stampColorForLevel(config.level), width: 420, height: 420, idPrefix: 'docx-stamp' }), 420, 420);

  const teacherStampRun = new ImageRun({
    type: "png",
    data: teacherStampData,
    transformation: { width: 72, height: 72 }
  });

  if (exportOptions?.useVisibleTemplate && typeof document !== 'undefined') {
    const paper = document.getElementById('memo-paper');
    if (!paper) throw new Error('قالب المذكرة غير متاح للتصدير.');
    const { renderMemoTemplateChildren } = await import('./memoTemplateDocx');
    const children = await renderMemoTemplateChildren(paper, wordFontAttrs);
    if (!children.length) throw new Error('قالب المذكرة فارغ.');
    const templateDoc = new Document({
      fonts: embeddedFonts.fonts,
      styles: { default: { document: {
        run: { rightToLeft: true, font: wordFontAttrs, size: defaultBodySize, sizeComplexScript: defaultBodySize },
        paragraph: { alignment: AlignmentType.RIGHT, spacing: { line: 260, lineRule: LineRuleType.AUTO } },
      } } },
      sections: [{
        properties: { page: { size: { width: 11906, height: 16838 },
          margin: { top: 454, bottom: 1531, left: 454, right: 454, footer: 283 } } },
        footers: { default: new Footer({ children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new ImageRun({ type: 'png', data: teacherStampData, transformation: { width: 60, height: 60 } }),
            new TextRun({ text: '   الصفحة ', font: wordFontAttrs, rightToLeft: true, size: 18 }),
            new TextRun({ children: [PageNumber.CURRENT], font: wordFontAttrs, size: 18 }),
            new TextRun({ text: ' من ', font: wordFontAttrs, rightToLeft: true, size: 18 }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], font: wordFontAttrs, size: 18 })],
        })] }) },
        children,
      }],
    });
    return Packer.toBlob(templateDoc);
  }

  const diagramKey = (diagram: ExportDiagram) => diagram.imageUrl || diagram.svg || diagram.diagram_svg || diagram.title || diagram.diagram_title;
  const activityDiagramKeys = new Set((lesson.anshita || []).flatMap(a => a.diagrams || []).map(diagramKey).filter(Boolean));
  const lessonDiagrams = lesson.diagrams?.length ? lesson.diagrams : lesson.diagramSvg
    ? [{ title: lesson.diagramTitle || 'المخطط', svg: lesson.diagramSvg, description: lesson.diagramDescription }]
    : typeof lesson.diagram === 'object' && lesson.diagram ? [lesson.diagram] : [];
  const diagramParagraphs = await renderDiagrams(lessonDiagrams.filter(d => !activityDiagramKeys.has(diagramKey(d))), hwOpts);
  const activityMedia = new Map<Activity, Paragraph[]>();
  for (const activity of lesson.anshita || []) {
    activityMedia.set(activity, [
      ...await renderDiagrams(activity.diagrams, hwOpts, 500),
      ...renderExperiments(activity.experiments, hwOpts),
    ]);
  }
  const assessmentDiagrams = await renderDiagrams(lesson.taqwimDiagrams, hwOpts, 500);
  const customSections: (Paragraph | Table)[] = [];
  for (const section of lesson.customSections || []) {
    customSections.push(createParagraph(section.title, true, "000000", 22, AlignmentType.RIGHT, hwOpts));
    customSections.push(createParagraph(section.text, false, "000000", 20, AlignmentType.RIGHT, hwOpts));
    customSections.push(...await renderDiagrams(section.diagrams, hwOpts, 500),
      ...renderTables(section.tables, hwOpts), ...renderExperiments(section.experiments, hwOpts));
  }

  const blackBorder = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const pdfBorders = {
    top: blackBorder,
    bottom: blackBorder,
    left: blackBorder,
    right: blackBorder,
    insideHorizontal: blackBorder,
    insideVertical: blackBorder,
  };
  const pdfCell = (children: (Paragraph | Table)[], opts: { columnSpan?: number; rowSpan?: number; widthPct?: number } = {}) =>
    new TableCell({
      columnSpan: opts.columnSpan,
      rowSpan: opts.rowSpan,
      width: opts.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
      margins: { top: 40, bottom: 40, left: 60, right: 60 },
      verticalAlign: VerticalAlign.TOP,
      children,
    });

  const mediaFor = (activity?: Activity) => activity ? activityMedia.get(activity) || [] : [];
  const visibleActivities = (lesson.anshita || []).filter((_, i) => activeActivities[i] !== false);
  const firstAct = visibleActivities[0];
  const restActs = visibleActivities.slice(1);

  const stage = (key: Parameters<typeof memoStage>[1]) => memoStage(lesson, key);
  const flowRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: false,
      children: [
        pdfCell([createParagraph("المراحل", true, "000000", 20, AlignmentType.CENTER, hwOpts)], { widthPct: 14 }),
        pdfCell([createParagraph("نشاط الأستاذ", true, "000000", 20, AlignmentType.CENTER, hwOpts)], { widthPct: 39 }),
        pdfCell([createParagraph("نشاط المتعلم (التلميذ)", true, "000000", 20, AlignmentType.CENTER, hwOpts)], { widthPct: 39 }),
        pdfCell([createParagraph("المدة الزمنية", true, "000000", 20, AlignmentType.CENTER, hwOpts)], { widthPct: 8 }),
      ],
    }),
    new TableRow({
      cantSplit: false,
      children: [
        pdfCell([createParagraph(stage("intro").label, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
        pdfCell([createParagraph(lesson.wadiya || "", false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
        pdfCell([
          createParagraph(lesson.mutaalimNashat?.inilitaq ?? "يقرأها مرتين وتناقش مناقشة بسيطة للوصول الى المشكل", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          ...renderTables(lesson.wadiyaTables, hwOpts),
        ]),
        pdfCell([createParagraph(stage("intro").duration, true, "000000", 20, AlignmentType.CENTER, hwOpts)], {}),
      ],
    }),
    new TableRow({
      cantSplit: false,
      children: [
        pdfCell([
          createParagraph(stage("problem").label, true, "000000", 20, AlignmentType.CENTER, hwOpts),
          createParagraph("الفرضيات", true, "000000", 20, AlignmentType.CENTER, hwOpts),
        ]),
        pdfCell([
          createParagraph(`المشكل= ${lesson.moshkila ?? "يوجه التلميذ لطرح المشكل على كراس البحث"}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          createParagraph(`الفرضيات= ${lesson.faradiyat ?? "نطلب من التلميذ صياغة الفرضيات على كراس البحث (محاولة تجنيد التصورات على المشكل المطروح)"}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts),
        ]),
        pdfCell([
          createParagraph(`المشكل= ${lesson.studentProblem ?? "يسجل المشكل المطلوب (من طرف التلميذ)"}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          createParagraph(`الفرضيات= ${lesson.studentHypotheses ?? "يصيغها التلميذ ويسجلها على السبورة بعضها لا تتعدى الأربعة"}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts),
        ]),
        pdfCell([createParagraph("", false, "000000", 20, AlignmentType.CENTER, hwOpts)]),
      ],
    }),
    new TableRow({
      cantSplit: false,
      children: [
        pdfCell([
          createParagraph("النشاط الأول= يسجل", true, "000000", 20, AlignmentType.CENTER, hwOpts),
          createParagraph(stage("activities").label, true, "000000", 20, AlignmentType.CENTER, hwOpts),
        ]),
        pdfCell([
          createParagraph(firstAct?.title ?? "النشاط الأول=", true, "000000", 22, AlignmentType.RIGHT, hwOpts),
          createParagraph(firstAct?.asila ?? "", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
        ]),
        pdfCell([
          createParagraph(firstAct?.ajwiba ?? "", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          ...renderTables(firstAct?.tables, hwOpts),
        ]),
        pdfCell([createParagraph(firstAct?.zaman || "", false, "000000", 20, AlignmentType.CENTER, hwOpts)]),
      ],
    }),
    ...(mediaFor(firstAct).length ? [new TableRow({ cantSplit: false, children: [pdfCell(mediaFor(firstAct), { columnSpan: 4 })] })] : []),
    ...(restActs.length > 0
      ? restActs.flatMap((act, idx) => [new TableRow({
          cantSplit: false,
          children: [
            pdfCell([createParagraph(idx === 0 ? "النشاط الثاني=" : `النشاط ${idx + 2}=`, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
            pdfCell([
              createParagraph(act.title || "", true, "000000", 20, AlignmentType.RIGHT, hwOpts),
              createParagraph(act.asila || "", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
            ]),
            pdfCell([
              createParagraph(act.ajwiba || "", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
              ...renderTables(act.tables, hwOpts),
            ]),
            pdfCell([createParagraph(act.zaman || "", false, "000000", 20, AlignmentType.CENTER, hwOpts)]),
          ],
        }), ...(mediaFor(act).length ? [new TableRow({ cantSplit: false, children: [pdfCell(mediaFor(act), { columnSpan: 4 })] })] : [])])
      : [new TableRow({
          cantSplit: false,
          children: [
            pdfCell([createParagraph("النشاط الثاني=", true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
            pdfCell([createParagraph("نفس المراحل في بقية الأنشطة", false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
            pdfCell([createParagraph("نفس المراحل في بقية الأنشطة", false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
            pdfCell([createParagraph("", false, "000000", 20, AlignmentType.CENTER, hwOpts)]),
          ],
        })]),
    new TableRow({
      cantSplit: false,
      children: [
        pdfCell([createParagraph(stage("irsae").label, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
        pdfCell([createParagraph(lesson.ustadhNashat?.irsae ?? "إرساء الموارد المعرفية= تسجل بالتدريج من خلال تعليمات واضحة ومباشرة لأنها تقيس الاستنتاجات المتوصل إليها من الأنشطة (كتابة التعليمات)", false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
        pdfCell([
          createParagraph(lesson.irsae || "", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          ...renderTables(lesson.irsaeTables, hwOpts),
        ]),
        pdfCell([createParagraph(stage("irsae").duration, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
      ],
    }),
    new TableRow({
      cantSplit: false,
      children: [
        pdfCell([createParagraph(stage("assessment").label, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
        pdfCell([createParagraph(lesson.ustadhNashat?.taqwim ?? "التقويم= يكون بسيط يقيس أهم ما تعلمه التلميذ خلال هذه الوضعية التعلمية", false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
        pdfCell([
          createParagraph(lesson.taqwim ?? "التقويم يحل على كراس البحث ويصحح قبل مغادرة القسم", false, "000000", 20, AlignmentType.RIGHT, hwOpts),
          ...renderTables(lesson.taqwimTables, hwOpts),
          ...assessmentDiagrams,
        ]),
        pdfCell([createParagraph(stage("assessment").duration, true, "000000", 20, AlignmentType.CENTER, hwOpts)]),
      ],
    }),
  ];

  const doc = new Document({
    fonts: embeddedFonts.fonts,
    styles: {
      default: {
        document: {
          run: { rightToLeft: true, font: wordFontAttrs, size: defaultBodySize, sizeComplexScript: defaultBodySize },
          paragraph: { alignment: AlignmentType.RIGHT, spacing: { line: lineSpacing, lineRule: LineRuleType.AUTO } },
        },
      },
    },
    sections: [{
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                teacherStampRun,
                new TextRun({ text: "   الصفحة ", font: wordFontAttrs, rightToLeft: true, size: scaleDocxFontSize(18, hwStyle, "memos"), sizeComplexScript: scaleDocxFontSize(18, hwStyle, "memos") }),
                new TextRun({ children: [PageNumber.CURRENT], font: wordFontAttrs, size: scaleDocxFontSize(18, hwStyle, "memos"), sizeComplexScript: scaleDocxFontSize(18, hwStyle, "memos") }),
                new TextRun({ text: " من ", font: wordFontAttrs, rightToLeft: true, size: scaleDocxFontSize(18, hwStyle, "memos"), sizeComplexScript: scaleDocxFontSize(18, hwStyle, "memos") }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], font: wordFontAttrs, size: scaleDocxFontSize(18, hwStyle, "memos"), sizeComplexScript: scaleDocxFontSize(18, hwStyle, "memos") }),
              ],
            }),
          ],
        }),
      },
      properties: { page: { margin: { top: 560, bottom: 1200, right: 560, left: 560 } } },
      children: [
        new Table({
          visuallyRightToLeft: true,
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: pdfBorders,
          rows: [
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`الأستاذ: ${config.teacherName || ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { widthPct: 28 }),
                pdfCell([createParagraph(`المستوى: ${levelLabel}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { widthPct: 26 }),
                pdfCell([createParagraph(`التاريخ: ${lesson.memoDate ?? (config as any).memoDate ?? ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { widthPct: 24 }),
                pdfCell([createParagraph(`مذكرة رقم: ${lesson.memoNumber ?? config.memoNumber ?? ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { widthPct: 22 }),
              ],
            }),
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`الميدان: ${lesson.midan || ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
                pdfCell([createParagraph(`الكفاءة الختامية: ${(lesson.kafaaKhitamiya ?? resolveKafaaKhitamiya(lesson, config.level))}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
              ],
            }),
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`المقطع التعلمي: ${lesson.maqta || ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
                pdfCell([createParagraph(`مدرج الكفاءة: ${(lesson as any).modarajKafaa || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
              ],
            }),
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`وضعية تعلم مورد1: ${lesson.ta3alom ?? lesson.mawrid ?? ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
                pdfCell([createParagraph(`مركبات الكفاءة: ${lesson.markaba || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
              ],
            }),
            new TableRow({
              cantSplit: false,
              children: [pdfCell([createParagraph("أهداف التعلم:", true, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 4 })],
            }),
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`معرفية: ${lesson.ahdafMaarifiya ?? lesson.marifa ?? ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
                pdfCell([createParagraph(`منهجية: ${lesson.ahdafManhajiya ?? lesson.manhaji ?? ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)]),
                pdfCell([createParagraph(`القيم و المواقف: ${(lesson as any).ahdafQiyam || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
              ],
            }),
            new TableRow({
              cantSplit: false,
              children: [pdfCell([createParagraph(`معايير: ${lesson.ma3ayirTaqwim || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 4 })],
            }),
            new TableRow({
              cantSplit: false,
              children: [pdfCell([createParagraph(`مؤشرات التقويم: ${(lesson as any).moashiratTaqwim || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 4 })],
            }),
            new TableRow({
              cantSplit: false,
              children: [
                pdfCell([createParagraph(`المصطلحات: ${lesson.mostalahat || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
                pdfCell([createParagraph(`الوسائل التعليمية: ${lesson.wasail || ""}`, false, "000000", 20, AlignmentType.RIGHT, hwOpts)], { columnSpan: 2 }),
              ],
            }),
          ],
        }),
        new Table({
          visuallyRightToLeft: true,
          width: { size: 100, type: WidthType.PERCENTAGE },
          columnWidths: [1497, 4170, 4170, 855],
          borders: pdfBorders,
          rows: flowRows.filter((_, i) => {
            if (i === 0) return true;
            if (i === 1) return !stage('intro').hidden;
            if (i === 2) return !stage('problem').hidden;
            if (i === flowRows.length - 2) return !stage('irsae').hidden;
            if (i === flowRows.length - 1) return !stage('assessment').hidden;
            return !stage('activities').hidden && visibleActivities.length > 0;
          }),
        }),
        ...(!stage('note').hidden ? [createParagraph(`${stage('note').label} = ${lesson.memoNote ?? DEFAULT_MEMO_NOTE}`, true, "000000", 19, AlignmentType.RIGHT, hwOpts)] : []),
        ...diagramParagraphs,
        ...renderTables(lesson.supplementaryTables, hwOpts),
        ...customSections,
        new Table({
          visuallyRightToLeft: true,
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 6, color: "000000" },
            bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
            insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
          },
          rows: [
            new TableRow({
              cantSplit: false,
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  margins: { top: 120, bottom: 80, left: 80, right: 80 },
                  children: [
                    createParagraph(`الأستاذ(ة): ${config.teacherName || ""}`, true, "000000", 20, AlignmentType.RIGHT, hwOpts),
                    createParagraph("التوقيع:", true, "000000", 19, AlignmentType.RIGHT, hwOpts),
                    new Paragraph({ text: "", spacing: { after: 360 } }),
                  ],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  margins: { top: 120, bottom: 80, left: 80, right: 80 },
                  children: [
                    createParagraph(`المفتش(ة): ${config.inspectorName || ""}`, true, "000000", 20, AlignmentType.LEFT, hwOpts),
                    createParagraph("التوقيع:", true, "000000", 19, AlignmentType.LEFT, hwOpts),
                    new Paragraph({ text: "", spacing: { after: 360 } }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }],
  });

  return Packer.toBlob(doc);
};

