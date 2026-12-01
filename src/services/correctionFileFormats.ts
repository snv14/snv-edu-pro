/**
 * صيغ ملفات الفروض والاختبارات المقبولة في «مذكرة التصحيح».
 *
 * وحدة مشتركة بين المتصفح والخادم، بلا أي اعتماد على Node أو DOM:
 * - تحدد نوع الملف من الامتداد أو نوع MIME (حتى عندما يرسل المتصفح نوعًا فارغًا).
 * - تحوّل الصيغ النصية (TXT / Markdown / CSV / HTML / RTF) إلى نص محليًا.
 * لا يُرسل أي ملف إلى مزوّد خارجي؛ الصور والـPDF المصوّر تُقرأ بالتعرف الضوئي داخل المتصفح.
 */

export type CorrectionFileKind =
  | 'text'      // TXT, MD, CSV, TSV, JSON
  | 'html'      // HTML / HTM
  | 'rtf'       // Rich Text
  | 'office'    // DOCX, ODT, PPTX, ODP, XLSX, ODS (تُقرأ على خادم المنصة)
  | 'doc'       // Word 97-2003 (.doc) — قراءة تقريبية على خادم المنصة
  | 'pdf'       // PDF نصي على الخادم، أو تعرف ضوئي للـPDF المصوّر
  | 'image';    // صور: تعرف ضوئي (OCR) محلي داخل المتصفح

export interface CorrectionFormat {
  ext: string;
  mime: string;
  kind: CorrectionFileKind;
}

export const CORRECTION_FORMATS: CorrectionFormat[] = [
  { ext: 'pdf', mime: 'application/pdf', kind: 'pdf' },
  { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'office' },
  { ext: 'doc', mime: 'application/msword', kind: 'doc' },
  { ext: 'odt', mime: 'application/vnd.oasis.opendocument.text', kind: 'office' },
  { ext: 'rtf', mime: 'application/rtf', kind: 'rtf' },
  { ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'office' },
  { ext: 'odp', mime: 'application/vnd.oasis.opendocument.presentation', kind: 'office' },
  { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'office' },
  { ext: 'ods', mime: 'application/vnd.oasis.opendocument.spreadsheet', kind: 'office' },
  { ext: 'txt', mime: 'text/plain', kind: 'text' },
  { ext: 'md', mime: 'text/markdown', kind: 'text' },
  { ext: 'csv', mime: 'text/csv', kind: 'text' },
  { ext: 'tsv', mime: 'text/tab-separated-values', kind: 'text' },
  { ext: 'json', mime: 'application/json', kind: 'text' },
  { ext: 'html', mime: 'text/html', kind: 'html' },
  { ext: 'htm', mime: 'text/html', kind: 'html' },
  { ext: 'jpg', mime: 'image/jpeg', kind: 'image' },
  { ext: 'jpeg', mime: 'image/jpeg', kind: 'image' },
  { ext: 'png', mime: 'image/png', kind: 'image' },
  { ext: 'webp', mime: 'image/webp', kind: 'image' },
  { ext: 'gif', mime: 'image/gif', kind: 'image' },
  { ext: 'bmp', mime: 'image/bmp', kind: 'image' },
];

/** أنواع MIME إضافية يرسلها بعض المتصفحات والأنظمة لنفس الصيغ. */
const MIME_ALIASES: Record<string, string> = {
  'text/rtf': 'application/rtf',
  'application/x-rtf': 'application/rtf',
  'text/x-markdown': 'text/markdown',
  'application/csv': 'text/csv',
  'application/vnd.ms-excel.csv': 'text/csv',
  'image/jpg': 'image/jpeg',
  'image/x-ms-bmp': 'image/bmp',
  'application/xhtml+xml': 'text/html',
};

/** قيمة خاصية accept لحقل اختيار الملف. */
export const CORRECTION_ACCEPT = CORRECTION_FORMATS.map(format => `.${format.ext}`).join(',');

/** وصف قصير للأستاذ بالصيغ المقبولة. */
export const CORRECTION_FORMATS_LABEL = 'صورة (JPG/PNG/WEBP/BMP) · PDF نصي أو مصوّر · Word (DOCX/DOC) · ODT · RTF · PowerPoint (PPTX/ODP) · Excel (XLSX/ODS) · HTML · TXT/MD/CSV';

const extensionOf = (name: string): string => {
  const match = /\.([a-z0-9]+)$/i.exec(name || '');
  return match ? match[1].toLowerCase() : '';
};

/** تحديد صيغة الملف: الامتداد أولًا لأنه أوثق من نوع MIME الذي يرسله المتصفح. */
export function detectCorrectionFormat(name: string, mime = ''): CorrectionFormat | null {
  const byExtension = CORRECTION_FORMATS.find(format => format.ext === extensionOf(name));
  if (byExtension) return byExtension;
  const type = MIME_ALIASES[(mime || '').toLowerCase()] || (mime || '').toLowerCase();
  if (!type || type === 'application/octet-stream') return null;
  return CORRECTION_FORMATS.find(format => format.mime === type)
    || (type.startsWith('image/') && ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'].includes(type)
      ? CORRECTION_FORMATS.find(format => format.mime === type) || null
      : null);
}

export const isSupportedCorrectionFormat = (name: string, mime = ''): boolean => detectCorrectionFormat(name, mime) !== null;

/** نوع MIME الموحّد الذي يُرسل للخادم ويُكتب في رأس dataUrl. */
export const correctionMimeOf = (name: string, mime = ''): string =>
  detectCorrectionFormat(name, mime)?.mime || mime || 'application/octet-stream';

/* ───────────────────────── فك ترميز النصوص ───────────────────────── */

/**
 * فك ترميز بايتات ملف نصي: UTF-8 (مع BOM أو بدونه) أو UTF-16،
 * ثم Windows-1256 للملفات العربية القديمة إذا لم يكن الملف UTF-8 صالحًا.
 */
export function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const start = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(start));
  } catch {
    try {
      return new TextDecoder('windows-1256').decode(bytes.subarray(start));
    } catch {
      return new TextDecoder('utf-8').decode(bytes.subarray(start));
    }
  }
}

const HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—',
};

const decodeEntities = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => HTML_ENTITIES[name.toLowerCase()] ?? match);

const tidy = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** HTML ← نص: يحافظ على الفقرات والأسطر وخلايا الجداول. */
export function htmlToText(html: string): string {
  return tidy(decodeEntities(
    String(html || '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|table|section|article|blockquote)>/gi, '\n')
      .replace(/<\/(td|th)>/gi, ' | ')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' '),
  ));
}

/** CSV/TSV ← نص: كل صف سطر، والخلايا مفصولة بمسافة. */
export function delimitedToText(text: string, delimiter = ','): string {
  return tidy(String(text || '').split(/\r?\n/).map(line => line
    .split(delimiter)
    .map(cell => cell.trim().replace(/^"|"$/g, '').replace(/""/g, '"'))
    .filter(Boolean)
    .join(' '))
    .join('\n'));
}

const RTF_SKIP_DESTINATIONS = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr',
  'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'xmlnstbl', 'themedata', 'colorschememapping', 'latentstyles',
  'datastore', 'filetbl', 'revtbl', 'pgdsctbl', 'mmathPr', 'fldinst', 'bkmkstart', 'bkmkend',
]);

/**
 * RTF ← نص: يفك \uN و\'hh (Windows-1256 افتراضيًا للعربية أو حسب \ansicpg)،
 * ويتجاهل جداول الخطوط والألوان والصور والرؤوس.
 */
export function rtfToText(rtf: string): string {
  const source = String(rtf || '');
  if (!source.startsWith('{\\rtf')) return tidy(source);
  const codepage = /\\ansicpg(\d+)/.exec(source)?.[1] || '1256';
  let decoder: TextDecoder;
  try { decoder = new TextDecoder(`windows-${codepage}`); } catch { decoder = new TextDecoder('windows-1256'); }

  const out: string[] = [];
  const pendingBytes: number[] = [];
  const flushBytes = () => {
    if (pendingBytes.length) {
      out.push(decoder.decode(new Uint8Array(pendingBytes)));
      pendingBytes.length = 0;
    }
  };
  const stack: Array<{ skip: boolean; uc: number }> = [];
  let skip = false;
  let uc = 1;
  let skipChars = 0;
  let index = 0;

  while (index < source.length) {
    const char = source[index];
    if (char === '{') {
      flushBytes();
      stack.push({ skip, uc });
      index += 1;
      if (source.startsWith('\\*', index)) skip = true;
      continue;
    }
    if (char === '}') {
      flushBytes();
      const previous = stack.pop();
      skip = previous ? previous.skip : false;
      uc = previous ? previous.uc : 1;
      index += 1;
      continue;
    }
    if (char === '\\') {
      const next = source[index + 1];
      if (next === "'") {
        const byte = parseInt(source.slice(index + 2, index + 4), 16);
        index += 4;
        if (skipChars > 0) { skipChars -= 1; continue; }
        if (!skip && !Number.isNaN(byte)) pendingBytes.push(byte);
        continue;
      }
      if (next === '\\' || next === '{' || next === '}') {
        flushBytes();
        if (skipChars > 0) skipChars -= 1;
        else if (!skip) out.push(next);
        index += 2;
        continue;
      }
      if (next === '~') { flushBytes(); if (!skip) out.push(' '); index += 2; continue; }
      if (next === '\n' || next === '\r') { flushBytes(); if (!skip) out.push('\n'); index += 2; continue; }
      const match = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(source.slice(index, index + 40));
      if (!match) { index += 2; continue; }
      index += match[0].length;
      const word = match[1];
      const param = match[2] !== undefined ? Number(match[2]) : undefined;
      if (word === 'u' && param !== undefined) {
        flushBytes();
        if (!skip) out.push(String.fromCharCode(param < 0 ? param + 65536 : param));
        skipChars = uc;
        continue;
      }
      flushBytes();
      if (word === 'uc' && param !== undefined) { uc = param; continue; }
      if (RTF_SKIP_DESTINATIONS.has(word)) { skip = true; continue; }
      if (skip) continue;
      if (word === 'par' || word === 'line' || word === 'sect' || word === 'page' || word === 'row') out.push('\n');
      else if (word === 'tab' || word === 'cell') out.push(word === 'cell' ? ' | ' : '\t');
      else if (word === 'emdash') out.push('—');
      else if (word === 'endash') out.push('–');
      else if (word === 'bullet') out.push('•');
      else if (word === 'lquote' || word === 'rquote') out.push("'");
      else if (word === 'ldblquote' || word === 'rdblquote') out.push('"');
      continue;
    }
    if (char === '\r' || char === '\n') { index += 1; continue; }
    if (skipChars > 0) { skipChars -= 1; index += 1; continue; }
    flushBytes();
    if (!skip) out.push(char);
    index += 1;
  }
  flushBytes();
  return tidy(out.join(''));
}

/** تحويل بايتات ملف نصي (TXT/MD/CSV/HTML/RTF/JSON) إلى نص قابل للتحليل. */
export function textFromLocalFormat(bytes: Uint8Array, format: CorrectionFormat): string {
  if (format.kind === 'rtf') {
    // RTF مكتوب بأحرف ASCII؛ القراءة كـ latin1 تحفظ الرموز \'hh كما هي.
    let ascii = '';
    for (let i = 0; i < bytes.length; i += 1) ascii += String.fromCharCode(bytes[i]);
    return rtfToText(ascii);
  }
  const raw = decodeTextBytes(bytes);
  if (format.kind === 'html') return htmlToText(raw);
  if (format.ext === 'csv') return delimitedToText(raw, raw.includes(';') && !raw.includes(',') ? ';' : ',');
  if (format.ext === 'tsv') return delimitedToText(raw, '\t');
  if (format.ext === 'json') {
    try {
      const strings: string[] = [];
      const walk = (value: unknown) => {
        if (typeof value === 'string') strings.push(value);
        else if (Array.isArray(value)) value.forEach(walk);
        else if (value && typeof value === 'object') Object.values(value).forEach(walk);
      };
      walk(JSON.parse(raw));
      return tidy(strings.join('\n'));
    } catch {
      return tidy(raw);
    }
  }
  return tidy(raw);
}
