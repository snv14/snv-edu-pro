import { unzipSync, strFromU8 } from 'fflate';
import type { JournalLevel, ProgramResource, ProgressionWeek, WeekKind } from './model';

const digits = (s: string) => s.replace(/[٠-٩۰-۹]/g, c => String(
  '٠١٢٣٤٥٦٧٨٩'.includes(c) ? '٠١٢٣٤٥٦٧٨٩'.indexOf(c) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
const clean = (s: string) => digits(s).replace(/[\u064B-\u065Fـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
const unescapeXml = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, key: string) => {
  if (key.startsWith('#x')) return String.fromCodePoint(parseInt(key.slice(2), 16));
  if (key.startsWith('#')) return String.fromCodePoint(Number(key.slice(1)));
  return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[key] || '';
});
const cellText = (xml: string) => Array.from(xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:br|tab)\b[^>]*\/>|<\/w:p>/g),
  m => m[1] !== undefined ? unescapeXml(m[1]) : '\n').join('').trim();

/** Read the visible cells of Word tables, preserving paragraph breaks. */
export function wordTablesFromXml(xml: string): string[][][] {
  return Array.from(xml.matchAll(/<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>/g), table =>
    Array.from(table[0].matchAll(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g), row =>
      Array.from(row[0].matchAll(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g), cell => cellText(cell[0]))));
}

export function readWordTables(bytes: Uint8Array): string[][][] {
  const files = unzipSync(bytes, { filter: file => file.name === 'word/document.xml' });
  if (!files['word/document.xml']) throw new Error('ملف Word غير صالح أو لا يحتوي على مستند.');
  return wordTablesFromXml(strFromU8(files['word/document.xml']));
}

const months = ['جانفي', 'فيفري', 'مارس', 'افريل', 'ماي', 'جوان', 'جويلية', 'اوت', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
export function classifyWeek(text: string): WeekKind {
  const value = clean(text);
  if (/عطل[ةه]|عطل/.test(value)) return 'holiday';
  if (/اختبار|امتحان|فروض|فرض محروس/.test(value)) return 'exam';
  return 'teaching';
}
export function parsePercent(text: string): number | null {
  const match = digits(text).replace('٫', '.').replace(',', '.').match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return n >= 0 && n <= 100 ? n : null;
}
const isoDate = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? date.toISOString().slice(0, 10) : '';
};
export function parseWeekDates(text: string, month: string, schoolYear: string): [string, string] | null {
  const value = digits(text);
  const full = value.match(/\d{4}-\d{2}-\d{2}/g);
  if (full?.length) {
    const valid = (s: string) => { const [y, m, d] = s.split('-').map(Number); return isoDate(y, m, d) === s; };
    return full.every(valid) && (full[1] || full[0]) >= full[0] ? [full[0], full[1] || full[0]] : null;
  }
  const year = Number(schoolYear.match(/20\d{2}/)?.[0]);
  const m = months.indexOf(clean(month));
  const range = value.match(/^\s*(\d{1,2})\s*[-–— إلىو]+\s*(\d{1,2})\s*$/);
  if (!year || m < 0 || !range) return null;
  const a = Number(range[1]), b = Number(range[2]);
  const y = m < 7 ? year + 1 : year;
  const next = b < a ? new Date(Date.UTC(y, m + 1, 1)) : new Date(Date.UTC(y, m, 1));
  const from = isoDate(y, m + 1, a), to = isoDate(next.getUTCFullYear(), next.getUTCMonth() + 1, b);
  return from && to && to >= from ? [from, to] : null;
}

const aliases: Record<string, string[]> = {
  month: ['الشهر'], date: ['التاريخ', 'التواريخ'], domaine: ['الميدان'], segment: ['المقطع', 'المقطع التعلمي'],
  resource: ['المورد', 'المورد التعلمي'], session1: ['الحصة الاولى', 'الحصة 1', 'الحصة الاولى 1'],
  session2: ['الحصة الثانية', 'الحصة 2'], percent: ['النسبة', 'النسبة المئوية', 'النسبة التراكمية'],
  week: ['الاسبوع', 'رقم الاسبوع'], sousResource: ['تعلم المورد', 'تعلم مورد'],
  problem: ['المشكلة', 'المشكلة المطروحة'], activities: ['الانشطة', 'النشاط'],
  evaluation: ['التقويم', 'تقويم المورد'],
};
function columns(row: string[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, names] of Object.entries(aliases)) {
    const index = row.findIndex(cell => names.includes(clean(cell)));
    if (index >= 0) result[key] = index;
  }
  return result;
}
export interface ImportResult<T> { records: T[]; warnings: string[] }
export function parseProgressionTables(tables: string[][][], level: JournalLevel, subject: string, schoolYear: string): ImportResult<ProgressionWeek> {
  const records: ProgressionWeek[] = [], warnings: string[] = [];
  for (const table of tables) {
    const header = table.findIndex(row => { const c = columns(row); return c.date !== undefined && c.session1 !== undefined; });
    if (header < 0) continue;
    const col = columns(table[header]);
    for (const row of table.slice(header + 1)) {
      const get = (key: string) => row[col[key]] || '';
      if (!row.some(Boolean)) continue;
      const dates = parseWeekDates(get('date'), get('month'), schoolYear);
      if (!dates) { warnings.push(`تاريخ غير واضح: ${get('date')}`); continue; }
      const label = row.join(' '), kind = classifyWeek(label);
      const week = Number(get('week')) || records.length + 1;
      records.push({ id: `${level}:${schoolYear}:${dates[0]}`, level, subject, schoolYear, week,
        from: dates[0], to: dates[1], domaine: get('domaine'), segment: get('segment'), resource: get('resource'),
        session1: get('session1'), session2: get('session2'), percent: parsePercent(get('percent')), kind,
        label: kind === 'teaching' ? undefined : label });
    }
  }
  return { records, warnings };
}

export function parseProgramTables(tables: string[][][], level: JournalLevel, subject: string): ImportResult<ProgramResource> {
  const records: ProgramResource[] = [];
  for (const table of tables) {
    const header = table.findIndex(row => { const c = columns(row); return c.resource !== undefined && c.domaine !== undefined; });
    if (header < 0) continue;
    const col = columns(table[header]);
    for (const row of table.slice(header + 1)) {
      const get = (key: string) => row[col[key]] || '';
      if (!get('resource')) continue;
      records.push({ id: `${level}:${subject}:${records.length + 1}`, level, subject, domaine: get('domaine'),
        segment: get('segment'), resource: get('resource'), sousResource: get('sousResource'),
        problem: get('problem'), activities: get('activities'), evaluation: get('evaluation') });
    }
  }
  return { records, warnings: records.length ? [] : ['لم يُعثر على جدول برنامج بأعمدة الميدان والمورد.'] };
}
