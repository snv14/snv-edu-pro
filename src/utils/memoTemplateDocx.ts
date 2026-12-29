import { AlignmentType, BorderStyle, ImageRun, Paragraph, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } from 'docx';
import type { DocxFontAttrs } from './docxFontEmbed';
import { waitForImages } from './exportDom';
import { compactMemoExport } from './compactExportLayout';

type Block = Paragraph | Table;
const TWIPS_PER_PX = 15;
const px = (value: string) => Number.parseFloat(value) || 0;
const ignored = (el: Element) => el.matches('.no-print, [data-html2canvas-ignore="true"], [data-memo-stamp], style, script, input, button')
  || getComputedStyle(el).display === 'none';
const hex = (color: string) => {
  const rgb = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  return rgb?.length === 3 ? rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('') : '000000';
};
const align = (style: CSSStyleDeclaration) => style.textAlign === 'center' ? AlignmentType.CENTER
  : style.textAlign === 'left' || style.textAlign === 'end' ? AlignmentType.LEFT : AlignmentType.RIGHT;
const halfPoints = (style: CSSStyleDeclaration) => Math.max(12, Math.round(px(style.fontSize) * 1.5));

/** Render the same visible memo as editable Word paragraphs and tables.
 * Only illustrations are rasterized. Text and table cells remain native.
 */
export async function renderMemoTemplateChildren(paper: HTMLElement, font: DocxFontAttrs): Promise<Block[]> {
  if (document.fonts?.ready) await document.fonts.ready;
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'absolute', left: '-20000px', top: '0', width: '733px', pointerEvents: 'none' });
  const root = paper.cloneNode(true) as HTMLElement;
  Object.assign(root.style, { width: '733px', maxWidth: 'none', padding: '0', margin: '0', height: 'auto', minHeight: '0' });
  root.querySelectorAll('.no-print, [data-html2canvas-ignore="true"], [data-memo-stamp], script').forEach(n => n.remove());
  root.querySelectorAll('[contenteditable]').forEach(n => n.removeAttribute('contenteditable'));
  host.appendChild(root);
  document.body.appendChild(host);

  const imageRun = async (node: HTMLImageElement | SVGElement, maxWidth: number): Promise<Paragraph> => {
    let url = '', objectUrl: string | undefined;
    try {
      if (node instanceof SVGElement) {
        const copy = node.cloneNode(true) as SVGElement;
        const originals = [node, ...Array.from(node.querySelectorAll<SVGElement>('*'))];
        const copies = [copy, ...Array.from(copy.querySelectorAll<SVGElement>('*'))];
        originals.forEach((el, i) => {
          const css = getComputedStyle(el);
          for (const property of ['fill', 'stroke', 'stroke-width', 'font-family', 'font-size', 'font-weight', 'text-anchor']) {
            const value = css.getPropertyValue(property);
            if (value) copies[i]?.style.setProperty(property, value);
          }
        });
        copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const box = node.getBoundingClientRect();
        if (box.width && box.height) { copy.setAttribute('width', String(box.width)); copy.setAttribute('height', String(box.height)); }
        objectUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
        url = objectUrl;
      } else url = node.currentSrc || node.src;
      const image = new Image();
      if (!url.startsWith('data:') && !url.startsWith('blob:')) image.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('انتهت مهلة تحميل الصورة.')), 12000);
        image.onload = () => { clearTimeout(timer); resolve(); };
        image.onerror = () => { clearTimeout(timer); reject(new Error('تعذر إدراج صورة في Word.')); };
        image.src = url;
      });
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('الصورة فارغة.');
      const bounds = node.getBoundingClientRect();
      const width = Math.max(1, Math.min(maxWidth, bounds.width || image.naturalWidth));
      const height = Math.max(1, width * (bounds.height && bounds.width ? bounds.height / bounds.width : image.naturalHeight / image.naturalWidth));
      const canvas = document.createElement('canvas');
      const scale = Math.min(2, 2000 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذر تجهيز الصورة.');
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const binary = atob(canvas.toDataURL('image/png').split(',')[1]);
      const data = Uint8Array.from(binary, ch => ch.charCodeAt(0));
      return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 40, after: 40 },
        children: [new ImageRun({ type: 'png', data, transformation: { width: Math.round(width), height: Math.round(height) } })] });
    } catch (error) {
      throw new Error('تعذر تصدير إحدى الصور. استبدلها بصورة مرفوعة ثم أعد التصدير.', { cause: error });
    } finally { if (objectUrl) URL.revokeObjectURL(objectUrl); }
  };

  const border = (style: CSSStyleDeclaration, side: 'Top' | 'Bottom' | 'Left' | 'Right') => {
    const width = px(style.getPropertyValue('border-' + side.toLowerCase() + '-width'));
    const kind = style.getPropertyValue('border-' + side.toLowerCase() + '-style');
    return { style: width && kind !== 'none' ? BorderStyle.SINGLE : BorderStyle.NONE,
      size: Math.max(1, Math.round(width * 6)), color: hex(style.getPropertyValue('border-' + side.toLowerCase() + '-color')) };
  };
  const tableBlock = async (table: HTMLTableElement, width: number): Promise<Table> => {
    const rows = Array.from(table.rows);
    const n = Math.max(1, ...rows.map(row => Array.from(row.cells).reduce((sum, c) => sum + c.colSpan, 0)));
    const reference = rows.find(row => row.cells.length === n && Array.from(row.cells).every(c => c.colSpan === 1));
    const measured = reference ? Array.from(reference.cells, c => c.getBoundingClientRect().width) : Array(n).fill(1) as number[];
    const total = measured.reduce((a, b) => a + b, 0) || n;
    const columns = measured.map(w => width * w / total);
    const wordRows: TableRow[] = [];
    for (const row of rows) {
      let column = 0;
      const cells: TableCell[] = [];
      for (const cell of Array.from(row.cells)) {
        const style = getComputedStyle(cell);
        const cellWidth = columns.slice(column, column + cell.colSpan).reduce((a, b) => a + b, 0);
        const padding = { top: px(style.paddingTop) * TWIPS_PER_PX, bottom: px(style.paddingBottom) * TWIPS_PER_PX,
          left: px(style.paddingLeft) * TWIPS_PER_PX, right: px(style.paddingRight) * TWIPS_PER_PX };
        const inner = Math.max(10, cellWidth - px(style.paddingLeft) - px(style.paddingRight));
        const children = await flow(cell, inner);
        if (!children.length || children[children.length - 1] instanceof Table) children.push(new Paragraph({ text: '' }));
        cells.push(new TableCell({ columnSpan: cell.colSpan, rowSpan: cell.rowSpan > 1 ? cell.rowSpan : undefined,
          width: { size: Math.round(cellWidth * TWIPS_PER_PX), type: WidthType.DXA },
          ...(style.backgroundColor !== 'transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(style.backgroundColor)
            ? { shading: { fill: hex(style.backgroundColor) } } : {}),
          verticalAlign: style.verticalAlign === 'middle' ? VerticalAlign.CENTER : VerticalAlign.TOP,
          margins: padding, borders: { top: border(style, 'Top'), bottom: border(style, 'Bottom'),
            left: border(style, 'Left'), right: border(style, 'Right') }, children }));
        column += cell.colSpan;
      }
      wordRows.push(new TableRow({ tableHeader: row.parentElement?.tagName === 'THEAD', cantSplit: false, children: cells }));
    }
    return new Table({ visuallyRightToLeft: true, width: { size: Math.round(width * TWIPS_PER_PX), type: WidthType.DXA },
      columnWidths: columns.map(w => Math.round(w * TWIPS_PER_PX)), rows: wordRows });
  };
  const flow = async (container: HTMLElement, width: number): Promise<Block[]> => {
    const blocks: Block[] = [];
    let runs: TextRun[] = [];
    let paragraphStyle = getComputedStyle(container);
    const flush = () => {
      if (!runs.length) return;
      blocks.push(new Paragraph({ alignment: align(paragraphStyle), bidirectional: true,
        spacing: { before: 0, after: 0, line: 240 }, children: runs }));
      runs = [];
    };
    const visit = async (node: Node, parent: HTMLElement): Promise<void> => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent || '').replace(/\s+/g, ' ');
        if (!text.trim() && !runs.length) return;
        const style = getComputedStyle(parent);
        if (!runs.length) paragraphStyle = style;
        const size = halfPoints(style);
        runs.push(new TextRun({ text, rightToLeft: true, bold: Number(style.fontWeight) >= 600,
          italics: style.fontStyle === 'italic', color: hex(style.color), font, size, sizeComplexScript: size }));
        return;
      }
      if (!(node instanceof Element) || ignored(node)) return;
      if (node instanceof HTMLTableElement) { flush(); blocks.push(await tableBlock(node, width)); return; }
      if (node instanceof HTMLImageElement || node instanceof SVGElement) {
        flush(); blocks.push(await imageRun(node, width)); return;
      }
      if (node.tagName === 'BR') { runs.push(new TextRun({ break: 1 })); return; }
      const el = node as HTMLElement, style = getComputedStyle(el);
      if (style.display === 'grid') {
        const count = style.gridTemplateColumns.split(/\s+/).filter(Boolean).length;
        const items = Array.from(el.children).filter(child => !ignored(child)) as HTMLElement[];
        if (count > 1 && items.length > 1) {
          flush();
          const columns: TableCell[] = [];
          const cellWidth = width / count;
          for (const item of items) {
            const content = await flow(item, cellWidth - 8);
            if (!content.length || content[content.length - 1] instanceof Table) content.push(new Paragraph({ text: '' }));
            columns.push(new TableCell({ width: { size: Math.round(cellWidth * TWIPS_PER_PX), type: WidthType.DXA },
              margins: { top: 30, bottom: 30, left: 40, right: 40 }, children: content }));
          }
          for (let i = 0; i < columns.length; i += count) {
            blocks.push(new Table({ visuallyRightToLeft: true, width: { size: Math.round(width * TWIPS_PER_PX), type: WidthType.DXA },
              columnWidths: Array(count).fill(Math.round(cellWidth * TWIPS_PER_PX)),
              borders: { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
                left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
                insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } },
              rows: [new TableRow({ children: columns.slice(i, i + count) })] }));
          }
          return;
        }
      }
      const block = !['inline', 'inline-block', 'contents'].includes(style.display);
      if (block) flush();
      for (const child of Array.from(el.childNodes)) await visit(child, el);
      if (block) flush();
    };
    for (const node of Array.from(container.childNodes)) await visit(node, container);
    flush();
    return blocks;
  };
  try {
    await waitForImages(root);
    compactMemoExport(root);
    return await flow(root, 733);
  }
  finally { host.remove(); }
}
