import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTeacherStampSvg, estimateTextWidth, stampColorForLevel } from '../src/utils/teacherStampSvg';
import { buildMemoPrintCss, stampToDataUrl, supportsPageMarginBoxes } from '../src/utils/memoPrintStyle';

const config = { teacherName: 'أ. محمد بن أحمد', teacherGrade: 'أستاذ رئيسي للتعليم المتوسط', schoolName: 'متوسطة الشهيد بن علي' };

test('ختم SVG: كل الرسم داخل viewBox، معرّفات فريدة، ونصوص مهرّبة', () => {
  const svg = buildTeacherStampSvg({ ...config, teacherName: 'أ. <script>alert(1)</script> & "x"' }, { idPrefix: 'a:b', color: 'purple' });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /viewBox="0 0 200 200"/);
  assert.doesNotMatch(svg, /<script/);
  assert.match(svg, /&lt;script&gt;/);
  assert.match(svg, /id="a_b-top"/);
  assert.match(svg, /href="#a_b-top"/);
  // الدائرة الخارجية + نصف سمك الخط داخل اللوحة (لا اعتماد على overflow: visible)
  const r = Number(/<circle cx="100" cy="100" r="(\d+)"/.exec(svg)![1]);
  assert.ok(r + 3.5 / 2 < 100);
  assert.match(svg, /#7c3aed/);
});

test('ختم SVG: الأسماء الطويلة تُضغط داخل الدائرة بدل أن تُقص', () => {
  const longName = 'الأستاذة فاطمة الزهراء بن عبد الرحمان بوعلام';
  assert.ok(estimateTextWidth(longName, 16) > 120);
  const svg = buildTeacherStampSvg({ ...config, teacherName: longName });
  const nameTag = /<text x="100" y="106"[^>]*>/.exec(svg)![0];
  const textLength = Number(/textLength="([\d.]+)"/.exec(nameTag)![1]);
  assert.ok(textLength <= 2 * 64, `textLength=${textLength}`);
  // الاسم القصير لا يُضغط
  const shortTag = /<text x="100" y="106"[^>]*>/.exec(buildTeacherStampSvg({ ...config, teacherName: 'أ. علي سعيد' }))![0];
  assert.doesNotMatch(shortTag, /textLength/);
});

test('ختم SVG: لون حسب المستوى ومقاس Word بالبكسل', () => {
  assert.equal(stampColorForLevel('1am'), 'blue');
  assert.equal(stampColorForLevel('2am'), 'purple');
  assert.equal(stampColorForLevel('3am'), 'teal');
  assert.equal(stampColorForLevel('4am'), 'red');
  assert.match(buildTeacherStampSvg(config, { width: 420, height: 420 }), /width="420" height="420"/);
});

test('مصدّرات Word تستعمل مولّد الختم الموحد (لا نسخ محلية بنصوص تتجاوز اللوحة)', () => {
  for (const file of ['src/utils/docxExport.ts', 'src/utils/docxExportDistribution.ts', 'src/utils/docxExportLogbook.ts']) {
    const src = readFileSync(file, 'utf8');
    assert.match(src, /from '\.\/teacherStampSvg'/, file);
    assert.doesNotMatch(src, /const buildTeacherStampSvg =/, file);
  }
});

test('صناديق هامش الطباعة: Chromium 131+ فقط؛ في غيره يبقى الختم الأصلي ظاهرًا', () => {
  assert.equal(supportsPageMarginBoxes({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/142.0 Safari/537.36' }), true);
  assert.equal(supportsPageMarginBoxes({ userAgent: 'Mozilla/5.0 Chrome/120.0 Safari/537.36' }), false);
  assert.equal(supportsPageMarginBoxes({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0' }), false);
  assert.equal(supportsPageMarginBoxes({ userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15' }), false);
  assert.equal(supportsPageMarginBoxes({ userAgent: '', userAgentData: { brands: [{ brand: 'Microsoft Edge', version: '133' }] } }), true);
  const url = stampToDataUrl({ svg: buildTeacherStampSvg(config) }, 22)!;
  const firefoxCss = buildMemoPrintCss(url, undefined, false);
  assert.doesNotMatch(firefoxCss, /@bottom-right/);
  assert.doesNotMatch(firefoxCss, /data-memo-stamp="true"\] \{ display: none/);
  const chromeCss = buildMemoPrintCss(url, undefined, true);
  assert.match(chromeCss, /@bottom-right/);
  assert.match(chromeCss, /data-memo-stamp="true"\] \{ display: none/);
});

test('الختم في الطباعة والتصدير: علامات ثابتة، بديل عند فشل الصورة، تضمين base64 قبل html2canvas', () => {
  const comp = readFileSync('src/components/TeacherOfficialStamp.tsx', 'utf8');
  assert.match(comp, /data-teacher-stamp="image"/);
  assert.match(comp, /data-teacher-stamp="vector"/);
  assert.match(comp, /onError=\{\(\) => setFailedSrc\(uploaded\)\}/);
  assert.match(comp, /data-no-fallback="true"/);
  assert.match(readFileSync('src/utils/imageFallback.ts', 'utf8'), /noFallback === 'true'/);
  const pdf = readFileSync('src/utils/pdfExport.ts', 'utf8');
  assert.match(pdf, /await prepareStampsForCapture\(measure\.stage, options\.config\)/);
  assert.match(pdf, /await img\.decode\(\)/);
  const css = readFileSync('src/index.css', 'utf8');
  assert.match(css, /\.teacher-stamp,\s*\.teacher-stamp svg,\s*\.teacher-stamp img \{\s*visibility: visible !important;\s*opacity: 1 !important;/);
});
