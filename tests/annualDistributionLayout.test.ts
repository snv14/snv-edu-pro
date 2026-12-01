import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OfficialAnnualDistribution } from '../src/components/OfficialAnnualDistribution';
import type { MemoConfig } from '../src/types';

const config = { schoolYear: '2025-2026', teacherName: 'الأستاذ', schoolName: 'المتوسطة', directorate: 'المديرية' } as MemoConfig;

test('four levels use the same screen and print headers while retaining their own data', () => {
  const labels = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة'];
  const headers: string[] = [];
  for (const [index, level] of (['1am','2am','3am','4am'] as const).entries()) {
    const html = renderToStaticMarkup(React.createElement(OfficialAnnualDistribution, { level, config, showToast: () => {} }));
    assert.match(html, new RegExp(`السنة ${labels[index]} متوسط`));
    const screen = html.match(/<table class="distribution-screen-table[\s\S]*?<thead>([\s\S]*?)<\/thead>/);
    const print = html.match(/<table class="annual-distribution-print-table[\s\S]*?<thead>([\s\S]*?)<\/thead>/);
    assert.ok(screen); assert.ok(print);
    // Compare structure and headings, excluding the level-specific field title.
    headers.push(screen[1].replace(/الميدان: [\s\S]*?<\/th>/, 'الميدان: </th>'));
    assert.match(print[1], /الحصة الأولى/);
    assert.match(print[1], /الحصة الثانية/);
    assert.match(print[1], /المورد المعرفي/);
    if (level === '4am') assert.match(html, /الكفاءة الشاملة/);
    if (level === '2am') assert.match(html, /تصحيح الاختبار الأول/);
  }
  for (const header of headers) assert.equal(header, headers[0]);
});

test('annual distribution writes every column horizontally and uses fixed A4 page sizes', async () => {
  const { readFileSync } = await import('node:fs');
  for (const level of ['1am', '2am', '3am', '4am'] as const) {
    const html = renderToStaticMarkup(React.createElement(OfficialAnnualDistribution, { level, config, showToast: () => {} }));
    assert.equal(/vertical-rl|rotate\(180deg\)/.test(html), false, `${level}: no vertical text in the progression`);
    assert.match(html, /annual-export-page--portrait w-\[210mm\] min-h-\[297mm\]/, `${level}: pages use A4 portrait size`);
    assert.equal(/annual-export-page[^"]*\bw-full max-w-full\b/.test(html), false, `${level}: pages must not stretch to container width`);
  }
  const docx = readFileSync('src/utils/docxExportDistribution.ts', 'utf8');
  assert.equal(/AlignmentType\.CENTER, true, false, hwContext/.test(docx), false, 'Word export: merged columns must be horizontal');
  const css = readFileSync('src/index.css', 'utf8');
  assert.match(css, /\.annual-export-page--landscape\s*\{\s*width: 281mm !important;/, 'Landscape print uses A4 landscape width');
  const pdf = readFileSync('src/utils/pdfExportDistribution.ts', 'utf8');
  assert.match(pdf, /fitScale/, 'PDF export scales tall pages to fit A4 instead of cutting them');
});
