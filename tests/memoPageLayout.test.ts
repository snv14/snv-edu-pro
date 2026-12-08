import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  A4_MM,
  A4_WIDTH_PX,
  MEMO_PAGE_LAYOUT,
  PX_PER_MM,
  fitScale,
  memoPageGeometry,
  paginate,
} from '../src/utils/memoPageLayout';
import { buildMemoPrintCss, stampToDataUrl } from '../src/utils/memoPrintStyle';

test('هندسة A4: النسبة صحيحة والختم داخل شريط التذييل المحجوز لا داخل منطقة المحتوى', () => {
  const g = memoPageGeometry();
  assert.equal(g.widthPx, A4_WIDTH_PX);
  assert.ok(Math.abs(g.heightPx / g.widthPx - A4_MM.height / A4_MM.width) < 0.002);
  // المحتوى + فراغ الأمان + التذييل + الهوامش = ارتفاع الصفحة بالضبط
  assert.equal(g.marginTopPx + g.contentHeightPx + g.footerGapPx + g.footerPx + g.marginBottomPx, g.heightPx);
  // الختم أصغر من التذييل وصغير فعلًا (≤ 25mm)
  assert.ok(g.stampPx < g.footerPx);
  assert.ok(MEMO_PAGE_LAYOUT.stampMm <= 25);
  // منطقة المحتوى 190 × 246mm تقريبًا
  assert.equal(Math.round(g.contentWidthPx / PX_PER_MM), 190);
  assert.ok(g.contentHeightPx / PX_PER_MM > 240);
});

test('هندسة A4: رفض ختم أكبر من شريط التذييل', () => {
  assert.throws(() => memoPageGeometry({ ...MEMO_PAGE_LAYOUT, stampMm: 40 }));
});

test('التوزيع: لا تتجاوز أي صفحة الارتفاع المتاح، والجداول تُجزّأ صفًا بصف', () => {
  type Block = { h: number; rows?: number[] };
  const available = 100;
  const height = (b: Block) => (b.rows ? 10 + b.rows.reduce((a, r) => a + r, 0) : b.h); // 10 = رأس الجدول المكرر
  const fits = (items: Block[]) => items.reduce((sum, b) => sum + height(b), 0) <= available;
  const split = (item: Block, placed: Block[]): [Block, Block] | null => {
    if (!item.rows || item.rows.length < 2) return null;
    let count = 0;
    while (count < item.rows.length - 1 && fits([...placed, { h: 0, rows: item.rows.slice(0, count + 1) }])) count += 1;
    if (count === 0 && placed.length === 0) count = 1;
    if (count === 0) return null;
    return [{ h: 0, rows: item.rows.slice(0, count) }, { h: 0, rows: item.rows.slice(count) }];
  };
  const blocks: Block[] = [{ h: 40 }, { h: 0, rows: [20, 20, 20, 20, 20, 20, 20] }, { h: 30 }, { h: 90 }, { h: 15 }];
  const pages = paginate(blocks, fits, split);
  for (const page of pages) assert.ok(fits(page), `صفحة تتجاوز المتاح: ${JSON.stringify(page)}`);
  // كل الصفوف موجودة مرة واحدة بالترتيب
  const rows = pages.flat().flatMap((b) => b.rows || []);
  assert.equal(rows.length, 7);
  // الجدول بدأ في الصفحة الأولى بعد الكتلة الأولى (استغلال الفراغ)
  assert.equal(pages[0].length, 2);
  assert.deepEqual(pages[0][1].rows, [20, 20]);
});

test('التوزيع: كتلة أطول من صفحة فارغة تأخذ صفحة وحدها ثم تُصغَّر (Fit to Page) بدل القص', () => {
  const pages = paginate([{ h: 30 }, { h: 250 }, { h: 30 }], (items) => items.reduce((s, b) => s + b.h, 0) <= 100);
  assert.deepEqual(pages.map((p) => p.map((b) => b.h)), [[30], [250], [30]]);
  assert.equal(fitScale(250, 100), 0.4);
  assert.equal(fitScale(90, 100), 1);
});

test('الطباعة الاحتياطية: A4 عمودي، ختم ورقم صفحة في الهامش السفلي لكل صفحة', () => {
  const url = stampToDataUrl({ svg: '<svg width="96" height="96" viewBox="0 0 160 160"><circle cx="80" cy="80" r="70"/></svg>' }, 22);
  assert.ok(url?.startsWith('data:image/svg+xml'));
  const svg = decodeURIComponent(url!.split(',')[1]);
  assert.match(svg, /width="22mm" height="22mm"/);
  assert.match(svg, /viewBox="0 0 160 160"/);
  const css = buildMemoPrintCss(url);
  assert.match(css, /size: A4 portrait/);
  assert.match(css, /margin: 10mm 10mm 38mm 10mm/);
  assert.match(css, /@bottom-right/);
  assert.match(css, /counter\(page\) " \/ " counter\(pages\)/);
  assert.match(css, /#memo-paper \{ page: memo-a4; \}/);
  // دون ختم: لا صندوق للختم لكن تبقى A4 والترقيم
  const plain = buildMemoPrintCss(null);
  assert.doesNotMatch(plain, /@bottom-right/);
  assert.match(plain, /size: A4 portrait/);
  // صورة ختم مرفوعة (data:) تُلفّ في SVG بالمقاس نفسه، والروابط الخارجية مرفوضة
  assert.ok(stampToDataUrl({ imageDataUrl: 'data:image/png;base64,AAAA' }, 22));
  assert.equal(stampToDataUrl({ imageDataUrl: 'https://evil.example/x.png' }, 22), null);
});

test('التصدير والطباعة يستعملان صفحات A4 نفسها مع الختم في كل صفحة', () => {
  const src = readFileSync('src/utils/pdfExport.ts', 'utf8');
  assert.match(src, /export const renderMemoPages/);
  assert.match(src, /export const printMemoPages/);
  assert.match(src, /@page\{size:A4 portrait;margin:0\}/);
  assert.match(src, /buildMiniStamp\(/);
  assert.match(src, /format: 'a4'/);
  assert.match(src, /PrintScaling: 'None'/);
  const sheet = readFileSync('src/components/MemoSheet.tsx', 'utf8');
  assert.match(sheet, /data-memo-stamp="true"/);
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /printMemoPages/);
  assert.match(sheet, /addEventListener\('beforeprint'/);
  assert.match(sheet, /installMemoPrintStyle\(\)/);
  // انتظار الخطوط داخل نسخة html2canvas (سبب الفيض والقص المتقطع)
  assert.match(readFileSync('src/utils/html2canvasSanitizer.ts', 'utf8'), /await waitForClonedFonts\(clonedDoc\)/);
});
