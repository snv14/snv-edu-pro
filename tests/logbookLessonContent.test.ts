import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildLogbookLessonContent,
  hasStructuredLogbookContent,
} from '../src/utils/logbookLessonContent';
import { collectPreservedRows, mergeAnnualSynchronizedRows } from '../src/utils/logbookPreservation';
import { DailyLogSheetTemplate } from '../src/components/DailyLogSheetTemplate';
import { TealLogSheetTemplate } from '../src/components/TealLogSheetTemplate';
import { LogbookPrintBook } from '../src/components/LogbookPrintBook';
import type { LogEntry } from '../src/components/DailyLogbook';
import type { MemoConfig } from '../src/types';

const row = (overrides: Partial<LogEntry> = {}): LogEntry => ({
  id: 'row-1', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
  section: '1م1', level: '1م', content: '', note: '', ...overrides,
});

test('free text supplements rather than suppresses structured lesson fields', () => {
  const output = buildLogbookLessonContent(row({
    content: 'نشاط من التدرج', manualContent: 'شرح إضافي من الأستاذ',
    midan: 'الميدان الأول', maqta: 'المقطع الأول', mawrid: 'المورد الأول', ta3alom: 'تعلم المورد',
    activitiesList: ['النشاط الأول'], taqwim: 'تمارين تطبيقية', evaluationItems: ['أسئلة شفوية'],
    homework: 'التمرين 3 ص 45',
  }));
  for (const expected of ['الميدان الأول', 'المقطع الأول', 'المورد الأول', 'تعلم المورد', 'النشاط الأول', 'شرح إضافي من الأستاذ', 'تمارين تطبيقية + أسئلة شفوية', 'التمرين 3 ص 45']) {
    assert.ok(output.includes(expected), `missing ${expected}`);
  }
  assert.equal(output.match(/<u>التقويم:<\/u>/g)?.length, 1, 'evaluation must have one label');
});

test('correction retains elements, free account, result, evaluation and homework', () => {
  const output = buildLogbookLessonContent(row({
    lessonType: 'correction', content: 'نوقشت الأسئلة مع التلاميذ', manualContent: 'نوقشت الأسئلة مع التلاميذ',
    correctionElements: ['توزيع أوراق الفرض', 'مناقشة الإجابات'], evaluationResult: 'نتائج متوسطة.',
    evaluationItems: ['تقويم تكويني'], homework: 'تمرين معالجة',
  }));
  for (const expected of ['عناصر التصحيح', 'توزيع أوراق الفرض + مناقشة الإجابات', 'نوقشت الأسئلة مع التلاميذ', 'نتيجة التقويم', 'نتائج متوسطة.', 'التقويم', 'تقويم تكويني', 'الواجب المنزلي', 'تمرين معالجة']) {
    assert.ok(output.includes(expected), `missing ${expected}`);
  }
});

test('special absence phrase remains exact and optional follow-up is not lost', () => {
  const output = buildLogbookLessonContent(row({
    lessonType: 'health', content: 'لم ينجز بسبب غياب الأستاذ.', manualContent: 'لم ينجز بسبب غياب الأستاذ.', homework: 'متابعة لاحقة',
  }));
  assert.ok(output.startsWith('لم ينجز بسبب غياب الأستاذ.'));
  assert.ok(output.includes('الواجب المنزلي'));
});

test('annual assessment rows with hierarchy keep their curriculum content', () => {
  const output = buildLogbookLessonContent(row({
    lessonType: 'assessment', content: 'فرض الثلاثي الأول', midan: 'الميدان', maqta: 'المقطع', mawrid: 'المورد', ta3alom: 'تعلم المورد',
  }));
  assert.ok(output.includes('الميدان'));
  assert.ok(output.includes('المورد'));
  assert.ok(output.includes('فرض الثلاثي الأول'));
});

test('structured rows are identified so inline editing cannot overwrite them', () => {
  assert.equal(hasStructuredLogbookContent(row({ content: 'نص حر' })), false);
  assert.equal(hasStructuredLogbookContent(row({ mawrid: 'المورد' })), true);
  assert.equal(hasStructuredLogbookContent(row({ lessonType: 'correction' })), true);
});

test('completed and postponed rows survive regeneration and annual synchronization', () => {
  const completed = row({ id: 'annual-1', sourceAnnualRowId: 'annual-plan-1', completionStatus: 'completed' });
  const postponed = row({ id: 'annual-2', sourceAnnualRowId: 'annual-plan-2', completionStatus: 'postponed', time: '09:00 - 10:00' });
  assert.equal(collectPreservedRows([], [completed, postponed]).length, 2);
  const fresh = row({ id: 'fresh', sourceAnnualRowId: 'annual-plan-1', completionStatus: 'scheduled', dateStr: '2026-10-12' });
  const merged = mergeAnnualSynchronizedRows([completed], [fresh]);
  assert.ok(merged.some((entry) => entry.id === completed.id && entry.completionStatus === 'completed'));
});

const templateProps = (Template: typeof DailyLogSheetTemplate | typeof TealLogSheetTemplate, pageIndex: number) => ({
  pageRows: [row()], allRows: [row()], pageIndex, totalPages: 5, pageOffset: 2,
  config: {} as MemoConfig, assignedLevels: ['1م'], pageDimensions: { w: 210, h: 297 },
  buildHierarchicalContent: (entry: LogEntry) => entry.content,
  findPreviousComparableCurriculumRow: () => undefined,
  getSchoolWeekKey: (date: string) => date.slice(0, 10),
  getSchoolWeekNumber: () => 1,
  formatLogbookDateLabel: (date: string) => date,
});

test('lesson templates number pages after the two front sheets in both styles', () => {
  for (const Template of [DailyLogSheetTemplate, TealLogSheetTemplate]) {
    const html = renderToStaticMarkup(React.createElement(Template, templateProps(Template, 0)));
    assert.ok(html.includes('صفحة 3 من 5'), `${Template.name} must start at page 3`);
  }
});

test('booklet uses the same structured content without exposing rich-text tags', () => {
  const entry = row({
    lessonType: 'correction', content: 'نوقشت الأسئلة', correctionElements: ['مناقشة الإجابات'],
    evaluationResult: 'نتائج جيدة.', homework: 'تمرين معالجة',
  });
  const html = renderToStaticMarkup(React.createElement(LogbookPrintBook, {
    entries: [entry], config: {} as MemoConfig, gridRows: [],
  }));
  assert.ok(html.includes('عناصر التصحيح'));
  assert.ok(html.includes('مناقشة الإجابات'));
  assert.ok(html.includes('نتائج جيدة.'));
  assert.ok(html.includes('تمرين معالجة'));
  assert.equal(html.includes('&lt;u&gt;'), false);
});

test('legacy rendered manualContent is not duplicated and missing fields are restored', () => {
  const original = row({
    content: 'النشاط الأصلي', midan: 'الميدان', maqta: 'المقطع', mawrid: 'المورد', ta3alom: 'تعلم المورد',
    activitiesList: ['النشاط الأصلي'], taqwim: 'تمارين', homework: 'الواجب',
  });
  const rendered = buildLogbookLessonContent(original).replace(/<\/?u>/g, '');
  const legacy = buildLogbookLessonContent({ ...original, manualContent: rendered });
  assert.equal(legacy.match(/<u>الميدان:<\/u>/g)?.length, 1);
  assert.equal(legacy.match(/<u>التقويم:<\/u>/g)?.length, 1);
  assert.equal(legacy.match(/<u>الواجب المنزلي:<\/u>/g)?.length, 1);
  const withoutHomework = rendered.split('\n').filter((line) => !line.startsWith('الواجب المنزلي:')).join('\n');
  const restored = buildLogbookLessonContent({ ...original, manualContent: withoutHomework });
  assert.ok(restored.includes('<u>الواجب المنزلي:</u> الواجب'));
});
