import { repairExtractedArabic } from './arabicTextRepair';

/**
 * ترتيب عناصر نص صفحة PDF (pdf.js getTextContent) في أسطر مقروءة:
 * - من الأعلى إلى الأسفل، ومن اليمين لليسار للأسطر العربية.
 * - المسافة بين عنصرين تُقرّر من الفجوة الهندسية بينهما، لا بإضافة مسافة بين كل عنصرين
 *   (Word يقسّم الكلمة العربية الواحدة إلى عدة عناصر).
 * - العناصر الفارغة عرضًا (ضمّة «فاصلة» أو تشكيل معزول) تُهمل.
 * وحدة نقية بلا DOM لتُختبر على الخادم.
 */

export interface PdfTextItem {
  str: string;
  transform: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

const ARABIC = /[\u0600-\u06ff]/;
const ONLY_MARKS = /^[\s\u064B-\u065F\u0670\u0640]*$/;

interface Part { x: number; width: number; size: number; str: string }

export function pageItemsToText(items: PdfTextItem[]): string {
  const rows: Array<{ y: number; parts: Part[] }> = [];
  for (const item of items) {
    if (!item?.str) continue;
    const width = Math.abs(Number(item.width) || 0);
    if (ONLY_MARKS.test(item.str) && width < 0.5) continue;
    const t = item.transform || [];
    const x = Number(t[4]) || 0;
    const y = Number(t[5]) || 0;
    const size = Math.hypot(Number(t[2]) || 0, Number(t[3]) || 0) || Number(item.height) || 10;
    let row = rows.find(candidate => Math.abs(candidate.y - y) < Math.max(2, size * 0.3));
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, width, size, str: item.str });
  }
  rows.sort((a, b) => b.y - a.y);
  const lines = rows.map(row => {
    const rtl = ARABIC.test(row.parts.map(part => part.str).join(''));
    const parts = row.parts.sort((a, b) => (rtl ? (b.x + b.width) - (a.x + a.width) : a.x - b.x));
    let line = '';
    let previous: Part | null = null;
    for (const part of parts) {
      if (previous) {
        const gap = rtl ? previous.x - (part.x + part.width) : part.x - (previous.x + previous.width);
        const unknownWidth = !previous.width || !part.width;
        const needsSpace = unknownWidth || gap > Math.min(previous.size, part.size) * 0.15;
        if (needsSpace && !/\s$/.test(line) && !/^\s/.test(part.str)) line += ' ';
      }
      line += part.str;
      previous = part;
    }
    return line.replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
  return repairExtractedArabic(lines.join('\n'));
}
