import { inflateRawSync } from 'node:zlib';

/**
 * استخراج نص المستندات المكتبية دون مكتبات خارجية ودون أي مزوّد:
 * - Word (.docx) و PowerPoint (.pptx) و Excel (.xlsx): حزم ZIP بملفات XML.
 * - OpenDocument (.odt/.odp/.ods): حزمة ZIP بملف content.xml.
 * - Word 97-2003 (.doc): قراءة تقريبية لمقاطع النص الموحّد (UTF-16) داخل الملف الثنائي.
 * تُرجع كل دالة نصاً فارغاً إذا لم يكن الملف صالحاً، ولا تخترع محتوى.
 */
export function extractDocxText(base64: string): string {
  try {
    const buffer = Buffer.from(base64, 'base64');
    const documentXml = readZipEntry(buffer, 'word/document.xml');
    if (!documentXml) return '';
    return wordXmlToText(documentXml);
  } catch {
    return '';
  }
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

/** قراءة الفهرس المركزي لحزمة ZIP. */
export function listZipEntries(buffer: Buffer): ZipEntry[] {
  let eocd = -1;
  for (let index = buffer.length - 22; index >= Math.max(0, buffer.length - 66_000); index -= 1) {
    if (buffer.readUInt32LE(index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) return [];

  const entryCount = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    entries.push({ name, method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** حد ناتج فك ضغط مُدخل ZIP واحد (حماية من قنابل الضغط: ملف 40KB قد يُفك إلى 4GB). */
const MAX_ZIP_ENTRY_BYTES = 16 * 1024 * 1024;
/** حد عدد الشرائح/الأوراق المقروءة من ملف واحد */
const MAX_ZIP_PARTS = 300;

function readEntry(buffer: Buffer, entry: ZipEntry): string | null {
  const { localOffset, compressedSize, method } = entry;
  if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) return null;
  const localNameLength = buffer.readUInt16LE(localOffset + 26);
  const localExtraLength = buffer.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + localNameLength + localExtraLength;
  const data = buffer.subarray(dataStart, dataStart + compressedSize);
  if (method === 0) return data.subarray(0, MAX_ZIP_ENTRY_BYTES).toString('utf8');
  if (method === 8) {
    try {
      return inflateRawSync(data, { maxOutputLength: MAX_ZIP_ENTRY_BYTES }).toString('utf8');
    } catch {
      return null; // تالف أو يتجاوز الحد المسموح
    }
  }
  return null;
}

function readZipEntry(buffer: Buffer, wanted: string): string | null {
  const entry = listZipEntries(buffer).find(item => item.name === wanted);
  return entry ? readEntry(buffer, entry) : null;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
};

const decodeXml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(amp|lt|gt|quot|apos);/g, entity => ENTITIES[entity] || entity);

const tidy = (text: string): string =>
  text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

function wordXmlToText(xml: string): string {
  return tidy(decodeXml(xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:tr\b[^>]*>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<[^>]+>/g, '')));
}

/** OpenDocument (ODT/ODP/ODS): فقرات وعناوين وخلايا content.xml. */
export function extractOpenDocumentText(base64: string): string {
  try {
    const xml = readZipEntry(Buffer.from(base64, 'base64'), 'content.xml');
    if (!xml) return '';
    const body = xml.replace(/<office:automatic-styles>[\s\S]*?<\/office:automatic-styles>/g, '');
    return tidy(decodeXml(body
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/g, (_m, count) => ' '.repeat(Number(count || 1)))
      .replace(/<text:tab\s*\/>/g, '\t')
      .replace(/<text:line-break\s*\/>/g, '\n')
      .replace(/<\/text:(p|h)>/g, '\n')
      .replace(/<table:table-row\b[^>]*>/g, '\n')
      .replace(/<\/table:table-cell>/g, ' | ')
      .replace(/<draw:page\b[^>]*>/g, '\n')
      .replace(/<[^>]+>/g, '')));
  } catch {
    return '';
  }
}

const slideNumber = (name: string): number => Number(/(\d+)\.xml$/.exec(name)?.[1] || 0);

/** PowerPoint (PPTX): نص الشرائح بالترتيب. */
export function extractPptxText(base64: string): string {
  try {
    const buffer = Buffer.from(base64, 'base64');
    const slides = listZipEntries(buffer)
      .filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry.name))
      .sort((a, b) => slideNumber(a.name) - slideNumber(b.name))
      .slice(0, MAX_ZIP_PARTS);
    const parts = slides.map(entry => {
      const xml = readEntry(buffer, entry) || '';
      return decodeXml(xml
        .replace(/<a:br\b[^>]*\/>/g, '\n')
        .replace(/<\/a:p>/g, '\n')
        .replace(/<a:tab\b[^>]*\/>/g, '\t')
        .replace(/<[^>]+>/g, ''));
    });
    return tidy(parts.join('\n\n'));
  } catch {
    return '';
  }
}

/** Excel (XLSX): الخلايا النصية والرقمية صفًا صفًا. */
export function extractXlsxText(base64: string): string {
  try {
    const buffer = Buffer.from(base64, 'base64');
    const entries = listZipEntries(buffer);
    const sharedXml = entries.find(entry => entry.name === 'xl/sharedStrings.xml');
    const shared: string[] = [];
    if (sharedXml) {
      const xml = readEntry(buffer, sharedXml) || '';
      for (const item of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
        shared.push(decodeXml(Array.from(item[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map(t => t[1]).join('')));
      }
    }
    const sheets = entries
      .filter(entry => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name))
      .sort((a, b) => slideNumber(a.name) - slideNumber(b.name))
      .slice(0, MAX_ZIP_PARTS);
    const lines: string[] = [];
    for (const sheet of sheets) {
      const xml = readEntry(buffer, sheet) || '';
      for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const cell of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
          const type = /\bt="([^"]+)"/.exec(cell[1])?.[1] || '';
          if (type === 'inlineStr') {
            cells.push(decodeXml(Array.from(cell[2].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map(t => t[1]).join('')));
            continue;
          }
          const value = /<v>([\s\S]*?)<\/v>/.exec(cell[2])?.[1];
          if (value === undefined) continue;
          cells.push(type === 's' ? shared[Number(value)] || '' : decodeXml(value));
        }
        const line = cells.map(cell => cell.trim()).filter(Boolean).join(' ');
        if (line) lines.push(line);
      }
      lines.push('');
    }
    return tidy(lines.join('\n'));
  } catch {
    return '';
  }
}

const isReadableUnit = (code: number): boolean =>
  (code >= 0x20 && code <= 0x7e)
  || code === 0x0d || code === 0x09 || code === 0x0b || code === 0xa0
  || (code >= 0x0600 && code <= 0x06ff)
  || (code >= 0x0750 && code <= 0x077f)
  || (code >= 0xfb50 && code <= 0xfdff)
  || (code >= 0xfe70 && code <= 0xfeff)
  || (code >= 0x00c0 && code <= 0x017f)
  || code === 0x2013 || code === 0x2014 || code === 0x2026 || code === 0x2022
  || code === 0x00ab || code === 0x00bb || code === 0x061f || code === 0x060c || code === 0x061b;

/**
 * Word 97-2003 (.doc): الملف الثنائي يخزّن نص الوثيقة العربية بترميز UTF-16.
 * نلتقط المقاطع الطويلة المقروءة التي تحتوي حروفًا فعلية، ونستبعد أسماء الخطوط والأنماط القصيرة.
 * القراءة تقريبية ويُنبَّه الأستاذ إلى مراجعتها.
 */
export function extractLegacyDocText(buffer: Buffer): string {
  if (buffer.length < 512 || buffer.readUInt32LE(0) !== 0xe011cfd0) return '';
  const runs: string[] = [];
  const collect = (offsetStart: number) => {
    let current = '';
    for (let index = offsetStart; index + 1 < buffer.length; index += 2) {
      const code = buffer.readUInt16LE(index);
      if (isReadableUnit(code)) {
        current += code === 0x0d || code === 0x0b ? '\n' : String.fromCharCode(code);
        continue;
      }
      if (current) runs.push(current);
      current = '';
    }
    if (current) runs.push(current);
  };
  collect(0);
  const meaningful = runs
    .map(run => run.replace(/[ \t]+/g, ' ').trim())
    .filter(run => {
      const arabic = (run.match(/[\u0600-\u06ff]/g) || []).length;
      const latin = (run.match(/[A-Za-z]/g) || []).length;
      if (arabic >= 3) return run.length >= 4;
      return latin >= 12 && run.length >= 24 && /\s/.test(run);
    });
  // نحذف التكرارات المتطابقة (نسخ النص في جداول داخلية).
  const seen = new Set<string>();
  const unique = meaningful.filter(run => (seen.has(run) ? false : (seen.add(run), true)));
  return tidy(unique.join('\n'));
}
