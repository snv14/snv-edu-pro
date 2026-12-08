/**
 * قراءة المستندات المكتبية داخل المتصفح نفسه، دون خادم ودون مزوّد خارجي:
 * Word (.docx)، OpenDocument (.odt/.odp/.ods)، PowerPoint (.pptx)، Excel (.xlsx)، وWord القديم (.doc) تقريبيًا.
 *
 * ضرورية عندما تُنشر المنصة استضافة ثابتة (GitHub Pages / Vercel بلا دوال) فلا يتوفر /api/document/read.
 * فك الضغط بـDecompressionStream('deflate-raw') المتاح في المتصفحات الحديثة وفي Node 18+.
 * حدود صارمة ضد قنابل الضغط: عدد المدخلات وحجم ناتج كل مدخل.
 */

const MAX_ENTRIES = 5000;
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_PARTS = 300;

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
}

const u16 = (view: DataView, offset: number) => view.getUint16(offset, true);
const u32 = (view: DataView, offset: number) => view.getUint32(offset, true);

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 66_000); index -= 1) {
    if (u32(view, index) === 0x06054b50) { eocd = index; break; }
  }
  if (eocd < 0) return [];
  const count = Math.min(u16(view, eocd + 10), MAX_ENTRIES);
  let offset = u32(view, eocd + 16);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length || u32(view, offset) !== 0x02014b50) break;
    const nameLength = u16(view, offset + 28);
    const extraLength = u16(view, offset + 30);
    const commentLength = u16(view, offset + 32);
    entries.push({
      method: u16(view, offset + 10),
      compressedSize: u32(view, offset + 20),
      size: u32(view, offset + 24),
      localOffset: u32(view, offset + 42),
      name: decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return null; // يتجاوز الحد: قنبلة ضغط محتملة
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) { out.set(chunk, position); position += chunk.length; }
    return out;
  } catch {
    return null;
  }
}

async function readEntry(bytes: Uint8Array, entry: ZipEntry): Promise<string | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { localOffset, compressedSize, method } = entry;
  if (localOffset + 30 > bytes.length || u32(view, localOffset) !== 0x04034b50) return null;
  const start = localOffset + 30 + u16(view, localOffset + 26) + u16(view, localOffset + 28);
  const data = bytes.subarray(start, start + compressedSize);
  const decoder = new TextDecoder('utf-8');
  if (method === 0) return decoder.decode(data.subarray(0, MAX_ENTRY_BYTES));
  if (method !== 8) return null;
  const inflated = await inflateRaw(data, MAX_ENTRY_BYTES);
  return inflated ? decoder.decode(inflated) : null;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };

const decodeXml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&(amp|lt|gt|quot|apos);/g, entity => ENTITIES[entity] || entity);

const tidy = (text: string): string => text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function wordXmlToText(xml: string): string {
  return tidy(decodeXml(xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:tr\b[^>]*>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<[^>]+>/g, '')));
}

export function openDocumentXmlToText(xml: string): string {
  const body = xml.replace(/<office:automatic-styles>[\s\S]*?<\/office:automatic-styles>/g, '');
  return tidy(decodeXml(body
    .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/g, (_m, count) => ' '.repeat(Math.min(80, Number(count || 1))))
    .replace(/<text:tab\s*\/>/g, '\t')
    .replace(/<text:line-break\s*\/>/g, '\n')
    .replace(/<\/text:(p|h)>/g, '\n')
    .replace(/<table:table-row\b[^>]*>/g, '\n')
    .replace(/<\/table:table-cell>/g, ' | ')
    .replace(/<draw:page\b[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, '')));
}

const partNumber = (name: string): number => Number(/(\d+)\.xml$/.exec(name)?.[1] || 0);

async function zipText(bytes: Uint8Array, ext: string): Promise<string> {
  const entries = listZipEntries(bytes);
  if (!entries.length) return '';
  const find = (name: string) => entries.find(entry => entry.name === name);
  if (ext === 'docx') {
    const main = find('word/document.xml');
    if (!main) return '';
    const parts = [await readEntry(bytes, main) || ''];
    // الحواشي والتذييلات قد تحمل سلم التنقيط أو الجداول.
    for (const extra of entries.filter(entry => /^word\/(?:footnotes|endnotes)\.xml$/.test(entry.name))) {
      parts.push(await readEntry(bytes, extra) || '');
    }
    return tidy(parts.map(wordXmlToText).filter(Boolean).join('\n\n'));
  }
  if (ext === 'odt' || ext === 'odp' || ext === 'ods') {
    const content = find('content.xml');
    return content ? openDocumentXmlToText(await readEntry(bytes, content) || '') : '';
  }
  if (ext === 'pptx') {
    const slides = entries.filter(entry => /^ppt\/slides\/slide\d+\.xml$/.test(entry.name))
      .sort((a, b) => partNumber(a.name) - partNumber(b.name)).slice(0, MAX_PARTS);
    const out: string[] = [];
    for (const slide of slides) {
      const xml = await readEntry(bytes, slide) || '';
      out.push(decodeXml(xml.replace(/<a:br\b[^>]*\/>/g, '\n').replace(/<\/a:p>/g, '\n').replace(/<a:tab\b[^>]*\/>/g, '\t').replace(/<[^>]+>/g, '')));
    }
    return tidy(out.join('\n\n'));
  }
  if (ext === 'xlsx') {
    const shared: string[] = [];
    const sharedEntry = find('xl/sharedStrings.xml');
    if (sharedEntry) {
      const xml = await readEntry(bytes, sharedEntry) || '';
      for (const item of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
        shared.push(decodeXml(Array.from(item[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map(t => t[1]).join('')));
      }
    }
    const sheets = entries.filter(entry => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name))
      .sort((a, b) => partNumber(a.name) - partNumber(b.name)).slice(0, MAX_PARTS);
    const lines: string[] = [];
    for (const sheet of sheets) {
      const xml = await readEntry(bytes, sheet) || '';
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
  }
  return '';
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

/** Word 97-2003 (.doc): مقاطع UTF-16 المقروءة الطويلة (قراءة تقريبية). */
export function legacyDocText(bytes: Uint8Array): string {
  if (bytes.length < 512) return '';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (u32(view, 0) !== 0xe011cfd0) return '';
  const runs: string[] = [];
  let current = '';
  for (let index = 0; index + 1 < bytes.length; index += 2) {
    const code = u16(view, index);
    if (isReadableUnit(code)) {
      current += code === 0x0d || code === 0x0b ? '\n' : String.fromCharCode(code);
      continue;
    }
    if (current) runs.push(current);
    current = '';
  }
  if (current) runs.push(current);
  const seen = new Set<string>();
  return tidy(runs
    .map(run => run.replace(/[ \t]+/g, ' ').trim())
    .filter(run => {
      const arabic = (run.match(/[\u0600-\u06ff]/g) || []).length;
      const latin = (run.match(/[A-Za-z]/g) || []).length;
      if (arabic >= 3) return run.length >= 4;
      return latin >= 12 && run.length >= 24 && /\s/.test(run);
    })
    .filter(run => (seen.has(run) ? false : (seen.add(run), true)))
    .join('\n'));
}

export const BROWSER_OFFICE_EXTENSIONS = ['docx', 'odt', 'odp', 'ods', 'pptx', 'xlsx', 'doc'];

/** استخراج نص مستند مكتبي داخل المتصفح. يعيد نصًا فارغًا إذا تعذر (ولا يرمي). */
export async function readOfficeInBrowser(bytes: Uint8Array, name: string): Promise<string> {
  const ext = (/\.([a-z0-9]+)$/i.exec(name || '')?.[1] || '').toLowerCase();
  try {
    if (ext === 'doc') return legacyDocText(bytes);
    if (!BROWSER_OFFICE_EXTENSIONS.includes(ext)) return '';
    return await zipText(bytes, ext);
  } catch {
    return '';
  }
}
