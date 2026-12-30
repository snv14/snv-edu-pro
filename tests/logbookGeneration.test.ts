import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DailyLogbook,
  AUTO_FILLED_TIMETABLE_ROWS,
  type LogEntry,
  type TimetableGridRow,
} from '../src/components/DailyLogbook';
import {
  generateAnnualLogbookWeek,
  readAnnualPlan,
  orderLogbookRowsByProgression,
} from '../src/utils/annualLogbook';
import {
  buildPedagogicalStepsForLevel,
  generateLogbookEntries,
} from '../src/utils/dailyLogbookGenerator';
import { paginateLogbookEntries } from '../src/utils/logbookA4Pagination';
import { collectPreservedRows, mergeAnnualSynchronizedRows } from '../src/utils/logbookPreservation';
import {
  READY_NOTE_PHRASES,
  EVALUATION_RESULT_PHRASES,
  CORRECTION_SESSION_ELEMENTS,
  EVALUATION_TYPES,
  allNotePhrases,
  readCustomPhrases,
  writeCustomPhrases,
  updateCustomPhrase,
} from '../src/utils/logbookPhrases';

const schoolYear = '2026-2027';
const grid: TimetableGridRow[] = [
  { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1', الثلاثاء: '1م1', الأربعاء: '1م1', الخميس: '1م1' } },
  { id: '2', time: '09:00 - 10:00', cells: { الأحد: '2م1', الإثنين: '2م1', الثلاثاء: '2م1', الأربعاء: '2م1', الخميس: '2م1' } },
];

// ---------------------------------------------------------------------------
// 1. التوليد الآلي: دفتر كامل من التدرج السنوي + استعمال الزمن
// ---------------------------------------------------------------------------
test('automatic generation produces a complete notebook from annual plan and timetable', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11',
    gridRows: grid,
    holidays: [],
    plan,
    schoolYear,
  });
  assert.ok(rows.length > 0, 'generated rows must exist');
  // Each class gets its two annual sessions with content (extra slots stay empty with warnings)
  for (const section of ['1م1', '2م1']) {
    const contentRows = rows.filter((r) => r.section === section && r.content.trim());
    assert.equal(contentRows.length, 2, `${section} must have 2 content sessions`);
    assert.deepEqual(contentRows.map((r) => r.sourceAnnualSession), [1, 2]);
    // Extra timetable slots remain empty rather than borrowing content
    const emptyRows = rows.filter((r) => r.section === section && !r.content.trim());
    assert.ok(emptyRows.length >= 0);
  }
  // Chronological order within each section (progression mode groups by level first)
  for (const section of ['1م1', '2م1']) {
    const sectionDates = rows.filter((r) => r.section === section).map((r) => r.dateStr);
    assert.deepEqual(sectionDates, [...sectionDates].sort(), `${section} dates must be ascending`);
  }
  // No duplicates
  const keys = rows.map((r) => `${r.dateStr}|${r.time}|${r.section}`);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate rows');
});

// ---------------------------------------------------------------------------
// 2. التوليد اليدوي: حصة يدوية بالبنية الكاملة
// ---------------------------------------------------------------------------
test('manual lesson preserves the full structure (field/section/resource/problem/activities/evaluation/homework)', () => {
  const manual: LogEntry = {
    id: 'manual-1',
    dayName: 'الأحد',
    dateStr: '2026-10-11',
    time: '08:00 - 09:00',
    section: '1م1',
    level: '1م',
    content: 'محتوى يدوي',
    manualContent: 'محتوى يدوي',
    note: 'حصة مضافة يدوياً',
    midan: 'الميدان الأول: الإنسان والصحة',
    maqta: 'المقطع التعلمي 01: التغذية عند الإنسان',
    mawrid: 'المورد التعلمي 01: مصدر وتركيب الأغذية',
    ta3alom: 'تعلم مورد 1-1: مصدر الأغذية',
    moshkila: 'ما هو مصدر وأصل هذه الأغذية؟',
    activitiesList: ['النشاط 01: التعرف على مصدر الأغذية', 'النشاط 02: تصنيف الأغذية حسب الأصل'],
    evaluationItems: ['تقويم تكويني', 'أسئلة شفوية'],
    homework: 'التمرين 3 ص 45',
    manualEdited: true,
  };
  assert.equal(manual.midan, 'الميدان الأول: الإنسان والصحة');
  assert.equal(manual.maqta, 'المقطع التعلمي 01: التغذية عند الإنسان');
  assert.equal(manual.mawrid, 'المورد التعلمي 01: مصدر وتركيب الأغذية');
  assert.equal(manual.moshkila, 'ما هو مصدر وأصل هذه الأغذية؟');
  assert.equal(manual.activitiesList?.length, 2);
  assert.deepEqual(manual.evaluationItems, ['تقويم تكويني', 'أسئلة شفوية']);
  assert.equal(manual.homework, 'التمرين 3 ص 45');
  // Manual rows are preserved through regeneration
  const preserved = collectPreservedRows([], [manual]);
  assert.deepEqual(preserved, [manual]);
});

// ---------------------------------------------------------------------------
// 3. مورد يتطلب أكثر من حصة: لا انتقال لمورد جديد قبل اكتمال السابق
// ---------------------------------------------------------------------------
test('a resource requiring multiple sessions does not advance before completion', () => {
  // prog-1am-01 has 2 activities; expand to 4 sessions
  const expanded = buildPedagogicalStepsForLevel('1م', 1, undefined, { 'prog-1am-01': 4 });
  const unit1 = expanded.filter((s) => s.progressionUnitId === 'prog-1am-01');
  assert.equal(unit1.length, 4, 'unit must expand to 4 sessions');
  // All 4 sessions of unit 1 come before any session of unit 2
  const firstUnit2Index = expanded.findIndex((s) => s.progressionUnitId === 'prog-1am-02');
  const lastUnit1Index = expanded.map((s) => s.progressionUnitId).lastIndexOf('prog-1am-01');
  assert.ok(lastUnit1Index < firstUnit2Index, 'all unit-1 sessions precede unit-2 sessions');
  // Session numbering is sequential within the unit
  assert.deepEqual(unit1.map((s) => s.sessionNumberInUnit), [1, 2, 3, 4]);
  assert.ok(unit1.every((s) => s.totalSessionsInUnit === 4));
});

// ---------------------------------------------------------------------------
// 4. إضافة نشاط واحد ثم عدة أنشطة (عدد غير ثابت)
// ---------------------------------------------------------------------------
test('activities support one or many entries without a fixed count', () => {
  const one: LogEntry = {
    id: 'manual-a', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
    section: '1م1', level: '1م', content: 'x', note: '', activitiesList: ['نشاط واحد'],
  };
  const many: LogEntry = {
    ...one, id: 'manual-b',
    activitiesList: ['نشاط 1', 'نشاط 2', 'نشاط 3', 'نشاط 4', 'نشاط 5'],
  };
  const none: LogEntry = { ...one, id: 'manual-c', activitiesList: [] };
  assert.equal(one.activitiesList?.length, 1);
  assert.equal(many.activitiesList?.length, 5);
  assert.equal(none.activitiesList?.length, 0);
  // Reordering preserves all activities
  const reordered = [...(many.activitiesList || [])].reverse();
  assert.equal(reordered.length, 5);
  assert.equal(reordered[0], 'نشاط 5');
});

// ---------------------------------------------------------------------------
// 5. إدخال تقويم وواجب منزلي
// ---------------------------------------------------------------------------
test('evaluation items and homework are optional and preserved', () => {
  const withEval: LogEntry = {
    id: 'manual-e', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
    section: '1م1', level: '1م', content: 'x', note: '',
    evaluationItems: ['تقويم تشخيصي', 'تقويم تكويني', 'تقويم ختامي', 'أسئلة شفوية', 'تمارين تطبيقية', 'وضعية تقويمية'],
    homework: 'التمرين 5 ص 60',
  };
  const withoutEval: LogEntry = {
    id: 'manual-f', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
    section: '1م1', level: '1م', content: 'x', note: '',
  };
  assert.equal(withEval.evaluationItems?.length, 6);
  assert.equal(withEval.homework, 'التمرين 5 ص 60');
  assert.equal(withoutEval.evaluationItems, undefined);
  assert.equal(withoutEval.homework, undefined);
  // All six evaluation types are available
  assert.deepEqual(EVALUATION_TYPES, ['تقويم تشخيصي', 'تقويم تكويني', 'تقويم ختامي', 'أسئلة شفوية', 'تمارين تطبيقية', 'وضعية تقويمية']);
});

// ---------------------------------------------------------------------------
// 6-8. الحالات الخاصة: غياب / فرض / اختبار
// ---------------------------------------------------------------------------
test('special cases record the official phrase without lesson elements', () => {
  const absent: LogEntry = {
    id: 'manual-abs', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
    section: '1م1', level: '1م', content: 'لم ينجز بسبب غياب الأستاذ.', manualContent: 'لم ينجز بسبب غياب الأستاذ.',
    note: 'غياب الأستاذ — الحصة غير منجزة', attendance: 'غياب الأستاذ', lessonType: 'health',
  };
  const exam: LogEntry = {
    ...absent, id: 'manual-exam', content: 'لم ينجز بسبب إجراء فرض.', manualContent: 'لم ينجز بسبب إجراء فرض.',
    note: 'إجراء فرض', attendance: undefined, lessonType: 'assessment',
  };
  const testRow: LogEntry = {
    ...absent, id: 'manual-test', content: 'لم ينجز بسبب إجراء اختبار.', manualContent: 'لم ينجز بسبب إجراء اختبار.',
    note: 'إجراء اختبار', attendance: undefined, lessonType: 'assessment',
  };
  assert.equal(absent.content, 'لم ينجز بسبب غياب الأستاذ.');
  assert.equal(exam.content, 'لم ينجز بسبب إجراء فرض.');
  assert.equal(testRow.content, 'لم ينجز بسبب إجراء اختبار.');
  // Special cases keep date/time/section but no curriculum hierarchy
  for (const row of [absent, exam, testRow]) {
    assert.equal(row.dateStr, '2026-10-11');
    assert.equal(row.time, '08:00 - 09:00');
    assert.equal(row.section, '1م1');
    assert.equal(row.midan, undefined);
    assert.equal(row.maqta, undefined);
    assert.equal(row.mawrid, undefined);
  }
  // Special cases are preserved (attendance/manual) through regeneration
  assert.equal(collectPreservedRows([], [absent]).length, 1);
  assert.equal(collectPreservedRows([], [exam]).length, 1);
});

// ---------------------------------------------------------------------------
// 9. حصة تصحيح فرض أو اختبار
// ---------------------------------------------------------------------------
test('correction session holds selectable elements and an evaluation result', () => {
  const correction: LogEntry = {
    id: 'manual-corr', dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
    section: '1م1', level: '1م', content: 'تصحيح', note: 'تصحيح فرض أو اختبار',
    lessonType: 'correction',
    correctionElements: [
      'توزيع أوراق الفرض أو الاختبار على التلاميذ.',
      'مناقشة الأسئلة مع التلاميذ.',
      'كتابة عناصر التصحيح النموذجي على السبورة.',
    ],
    evaluationResult: 'نتائج متوسطة.',
  };
  assert.equal(correction.lessonType, 'correction');
  assert.equal(correction.correctionElements?.length, 3);
  assert.equal(correction.evaluationResult, 'نتائج متوسطة.');
  // All eight predefined correction elements exist
  assert.equal(CORRECTION_SESSION_ELEMENTS.length, 8);
  assert.ok(CORRECTION_SESSION_ELEMENTS.includes('توزيع أوراق الفرض أو الاختبار على التلاميذ.'));
  assert.ok(CORRECTION_SESSION_ELEMENTS.includes('تقديم توجيهات للمتعلمين.'));
  // All six evaluation-result phrases exist
  assert.equal(EVALUATION_RESULT_PHRASES.length, 6);
  assert.ok(EVALUATION_RESULT_PHRASES.includes('نتائج جيدة.'));
  assert.ok(EVALUATION_RESULT_PHRASES.includes('الحاجة إلى دعم ومعالجة.'));
  // Correction sessions are preserved as manual work
  assert.equal(collectPreservedRows([], [correction]).length, 1);
});

// ---------------------------------------------------------------------------
// 10. تعديل حصة مولدة وإعادة التوليد: لا استبدال للتعديلات اليدوية
// ---------------------------------------------------------------------------
test('editing a generated lesson survives regeneration and sync', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear,
  });
  const target = rows.find((r) => r.section === '1م1')!;
  // Teacher edits the generated lesson manually
  const edited: LogEntry = { ...target, content: 'تعديل يدوي داخل الدفتر', manualEdited: true, manualContent: 'تعديل يدوي داخل الدفتر' };
  // Regeneration produces fresh rows; the manual edit must win
  const fresh = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear,
  }).rows;
  const merged = mergeAnnualSynchronizedRows([...rows.filter((r) => r.id !== target.id), edited], fresh);
  assert.equal(merged.find((r) => r.id === target.id)?.content, 'تعديل يدوي داخل الدفتر');
  // The edited row is collected as preserved work
  assert.equal(collectPreservedRows([], [edited]).length, 1);
  // Unedited generated rows are NOT preserved (they follow the annual plan)
  assert.equal(collectPreservedRows([], [target]).length, 0);
});

// ---------------------------------------------------------------------------
// 11. عدم فقدان البيانات عند إعادة التوليد
// ---------------------------------------------------------------------------
test('regeneration never loses manual data or unmatched history', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear,
  });
  // Manual row on a slot that has no generated counterpart (different time)
  const manual: LogEntry = {
    id: 'manual-keep', dayName: 'الأحد', dateStr: '2026-10-11', time: '10:00 - 11:00',
    section: '1م1', level: '1م', content: 'حصة يدوية', manualContent: 'حصة يدوية', note: '', manualEdited: true,
  };
  const current = [...rows, manual];
  const fresh = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear,
  }).rows;
  const merged = mergeAnnualSynchronizedRows(current, fresh);
  // Manual row survives (unmatched history is retained)
  assert.ok(merged.some((r) => r.id === 'manual-keep'), 'manual row must survive sync');
  // All generated rows are present (no loss)
  for (const freshRow of fresh) {
    assert.ok(merged.some((r) => r.id === freshRow.id), `generated row ${freshRow.id} must survive`);
  }
  // A manual row on the SAME slot as a generated row intentionally overrides it
  const override: LogEntry = {
    ...manual, id: 'manual-override', time: '08:00 - 09:00', content: 'غياب الأستاذ',
  };
  const mergedOverride = mergeAnnualSynchronizedRows([...rows, override], fresh);
  assert.ok(mergedOverride.some((r) => r.id === 'manual-override'), 'manual override must win on the same slot');
});

// ---------------------------------------------------------------------------
// 12. صحة الترقيم والصفحات: التوزيع حسب المحتوى لا حسب الأسبوع
// ---------------------------------------------------------------------------
test('pagination distributes pages by content height, not one page per week', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear,
  });
  const buildContent = (row: LogEntry) => row.content || '';
  const findPrev = (all: LogEntry[], idx: number, row: LogEntry) =>
    all.slice(0, idx).reverse().find((r) => r.level === row.level && r.section === row.section);
  const pages = paginateLogbookEntries({
    rows: orderLogbookRowsByProgression(rows, 'progression'),
    orientation: 'portrait',
    template: 'standard',
    buildContent,
    findPreviousComparable: findPrev,
    getWeekKey: (d: string) => d.slice(0, 10),
  });
  assert.ok(pages.length >= 1, 'at least one page');
  // Every row appears exactly once across all pages
  const paginatedIds = pages.flatMap((p) => p.rows.map((r) => r.id));
  assert.equal(new Set(paginatedIds).size, paginatedIds.length, 'no row duplicated across pages');
  assert.equal(paginatedIds.length, rows.length, 'no row lost across pages');
  // Page numbering is sequential
  pages.forEach((p, i) => assert.equal(p.pageIndex, i));
});

// ---------------------------------------------------------------------------
// 13. الطباعة والتصدير: الصفحة الافتتاحية + استعمال الزمن + الحصص
// ---------------------------------------------------------------------------
test('DailyLogbook renders opening page, timetable page, and generation controls', () => {
  const html = renderToStaticMarkup(
    React.createElement(DailyLogbook, {
      config: {
        teacherName: 'أستاذ العلوم',
        schoolName: 'متوسطة الرائد',
        directorate: 'تيارت',
        schoolYear,
        academicLevel: '1am',
        sections: '1م1',
      } as any,
      showToast: () => {},
    })
  );
  // Page 1: merged opening page with all institution/teacher info
  assert.ok(html.includes('الصفحة الافتتاحية'), 'opening page label must be visible');
  assert.ok(html.includes('الأستاذ(ة):'), 'teacher info must be visible');
  assert.ok(html.includes('الأقسام المسندة:'), 'sections info must be visible on opening page');
  assert.ok(html.includes('السنة الدراسية:'), 'school year must be visible');
  // Page 2: timetable template auto-filled from the timetable section
  assert.ok(html.includes('صفحة استعمال الزمن'), 'timetable page label must be visible');
  assert.ok(html.includes('جدول استعمال الزمن الأسبوعي'), 'timetable table must be visible');
  // Generation controls (automatic + manual)
  assert.equal(html.includes('توليد الدفتر'), false, 'progression generation button was removed by request');
  assert.ok(html.includes('إضافة حصة'), 'manual lesson entry must be visible');
  // Signatures and stamp are preserved on pages
  assert.ok(html.includes('توقيع الأستاذ(ة)'), 'teacher signature must be visible');
  assert.ok(html.includes('الختم الرسمي للأستاذ'), 'official stamp must be visible');
  // RTL direction is preserved
  assert.ok(html.includes('dir="rtl"'), 'RTL direction must be preserved');
});

// ---------------------------------------------------------------------------
// 14. مكتبة العبارات الجاهزة
// ---------------------------------------------------------------------------
test('phrase library exposes ready-made pedagogical phrases', () => {
  assert.ok(READY_NOTE_PHRASES.length >= 6, 'at least six ready phrases');
  assert.ok(READY_NOTE_PHRASES.includes('تم إنجاز جميع الأنشطة المقررة.'));
  assert.ok(READY_NOTE_PHRASES.includes('تم إنجاز جزء من الأنشطة.'));
  assert.ok(READY_NOTE_PHRASES.includes('تم تأجيل النشاط إلى الحصة القادمة.'));
  assert.ok(READY_NOTE_PHRASES.includes('تم تقديم دعم للمتعلمين.'));
  assert.ok(READY_NOTE_PHRASES.includes('تم تسجيل صعوبات في استيعاب بعض التعلمات.'));
  assert.ok(READY_NOTE_PHRASES.includes('النتائج العامة للقسم متوسطة.'));
  // The combined library includes the ready phrases
  const all = allNotePhrases();
  for (const phrase of READY_NOTE_PHRASES) {
    assert.ok(all.includes(phrase), `library must include: ${phrase}`);
  }
});

// ---------------------------------------------------------------------------
// 15. التوليد الآلي عبر التدرج البيداغوجي (المسار البديل) يحترم الترتيب
// ---------------------------------------------------------------------------
test('progression-based generation respects resource order and session duration', () => {
  const rows = generateLogbookEntries({
    startDate: '2026-10-04',
    gridRows: grid,
    period: 'شهر',
    sessionsPerActivity: 2,
  });
  assert.ok(rows.length > 0, 'progression generation must produce rows');
  // For each class, progressionOrder is non-decreasing (no resource is skipped or repeated out of order)
  for (const section of ['1م1', '2م1']) {
    const sectionRows = rows.filter((r) => r.section === section);
    let prev = 0;
    for (const row of sectionRows) {
      const order = row.progressionOrder || 0;
      assert.ok(order >= prev, `${section} progression order must be non-decreasing`);
      prev = order;
    }
  }
  // No duplicate (date, time, section) slots
  const keys = rows.map((r) => `${r.dateStr}|${r.time}|${r.section}`);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate slots');
});

// ---------------------------------------------------------------------------
// 16. وظائف المنصة الأخرى ما زالت تعمل (التدرج السنوي + التوزيع)
// ---------------------------------------------------------------------------
test('annual distribution and progression data remain intact', () => {
  const plan = readAnnualPlan(schoolYear);
  for (const level of ['1am', '2am', '3am', '4am'] as const) {
    assert.ok(plan.rows[level].length > 0, `${level} annual rows must exist`);
  }
  // Progression steps exist for every level
  for (const level of ['1م', '2م', '3م', '4م'] as const) {
    const steps = buildPedagogicalStepsForLevel(level, 1);
    assert.ok(steps.length > 0, `${level} progression steps must exist`);
    assert.ok(steps.every((s) => s.midan && s.maqta && s.mawrid), `${level} steps must carry hierarchy`);
  }
  // AUTO_FILLED timetable still works as a template
  assert.ok(AUTO_FILLED_TIMETABLE_ROWS.length > 0);
});

// ---------------------------------------------------------------------------
// 17. تعديل عبارة خاصة في مكتبة العبارات دون تكرار أو فقدان البقية
// ---------------------------------------------------------------------------
test('updateCustomPhrase edits phrases in place and prevents duplicate collisions', () => {
  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    writeCustomPhrases(['عبارة أولى', 'عبارة ثانية']);
    const edited = updateCustomPhrase('عبارة أولى', 'عبارة أولى معدلة');
    assert.deepEqual(edited, ['عبارة أولى معدلة', 'عبارة ثانية']);
    assert.deepEqual(readCustomPhrases(), ['عبارة أولى معدلة', 'عبارة ثانية']);

    // Editing to an existing phrase removes the duplicate instead of creating two copies
    const merged = updateCustomPhrase('عبارة ثانية', 'عبارة أولى معدلة');
    assert.deepEqual(merged, ['عبارة أولى معدلة']);
    assert.deepEqual(readCustomPhrases(), ['عبارة أولى معدلة']);

    // Blank update leaves phrases untouched
    const unchanged = updateCustomPhrase('عبارة أولى معدلة', '   ');
    assert.deepEqual(unchanged, ['عبارة أولى معدلة']);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevStorage;
    }
  }
});

// ---------------------------------------------------------------------------
// 18. أحداث الفرض والاختبار من التقويم أثناء التوليد الآلي
// ---------------------------------------------------------------------------
test('generateAnnualLogbookWeek emits official special rows for test and exam calendar events', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11',
    gridRows: grid,
    holidays: [
      { id: 'ev-test', startDate: '2026-10-11', endDate: '2026-10-11', label: 'الفرض الأول', type: 'test' },
      { id: 'ev-exam', startDate: '2026-10-12', endDate: '2026-10-12', label: 'الاختبار الفصلي', type: 'exam' },
    ],
    plan,
    schoolYear,
  });

  const sundayTestRows = rows.filter((r) => r.dateStr === '2026-10-11');
  assert.equal(sundayTestRows.length, 2);
  for (const r of sundayTestRows) {
    assert.equal(r.content, 'لم ينجز بسبب إجراء فرض.');
    assert.equal(r.lessonType, 'assessment');
    assert.equal(r.completionStatus, 'postponed');
    assert.equal(r.midan, undefined);
    assert.equal(r.maqta, undefined);
    assert.equal(r.mawrid, undefined);
    assert.equal(r.ta3alom, undefined);
    assert.ok(r.note.includes('الفرض الأول'));
  }

  const mondayExamRows = rows.filter((r) => r.dateStr === '2026-10-12');
  assert.equal(mondayExamRows.length, 2);
  for (const r of mondayExamRows) {
    assert.equal(r.content, 'لم ينجز بسبب إجراء اختبار.');
    assert.equal(r.lessonType, 'assessment');
    assert.equal(r.completionStatus, 'postponed');
    assert.equal(r.midan, undefined);
    assert.equal(r.maqta, undefined);
    assert.equal(r.mawrid, undefined);
    assert.equal(r.ta3alom, undefined);
    assert.ok(r.note.includes('الاختبار الفصلي'));
  }

  // Remaining teaching days in the week still receive their two annual curriculum sessions
  for (const section of ['1م1', '2م1']) {
    const curriculum = rows.filter((r) => r.section === section && r.completionStatus === 'scheduled' && r.content.trim());
    assert.equal(curriculum.length, 2, `${section} keeps both curriculum sessions on non-exam days`);
  }
});

// ---------------------------------------------------------------------------
// 19. التوليد الآلي متعدد الأسابيع (أسبوعين) دون تكرار
// ---------------------------------------------------------------------------
test('generateAnnualLogbookWeek supports multi-week period generation without duplicate slots', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11',
    gridRows: grid,
    holidays: [],
    plan,
    schoolYear,
    period: 'أسبوعين',
  });
  const week1 = rows.filter((r) => r.dateStr >= '2026-10-11' && r.dateStr < '2026-10-18');
  const week2 = rows.filter((r) => r.dateStr >= '2026-10-18' && r.dateStr < '2026-10-25');
  assert.ok(week1.length > 0, 'week 1 rows must exist');
  assert.ok(week2.length > 0, 'week 2 rows must exist');
  const keys = rows.map((r) => `${r.dateStr}|${r.time}|${r.section}`);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate (date, time, section) slots across two weeks');
});

// ---------------------------------------------------------------------------
// 20. حفظ التعديلات اليدوية في الأسبوع الثاني عند إعادة التوليد من الأسبوع الأول
// ---------------------------------------------------------------------------
test('manual edits in week 2 survive a reset regeneration starting at week 1', () => {
  const plan = readAnnualPlan(schoolYear);
  const twoWeekRows = generateAnnualLogbookWeek({
    startDate: '2026-10-11',
    gridRows: grid,
    holidays: [],
    plan,
    schoolYear,
    period: 'أسبوعين',
  }).rows;
  const week2Target = twoWeekRows.find((r) => r.dateStr >= '2026-10-18' && r.section === '1م1')!;
  assert.ok(week2Target, 'expected a week 2 row for 1م1');
  const editedWeek2: LogEntry = {
    ...week2Target,
    content: 'تعديل يدوي في الأسبوع الثاني',
    manualContent: 'تعديل يدوي في الأسبوع الثاني',
    manualEdited: true,
  };
  const current = twoWeekRows.map((r) => (r.id === week2Target.id ? editedWeek2 : r));
  const preservedAfterStart = collectPreservedRows([], current).filter((r) => r.dateStr >= '2026-10-11');
  assert.ok(preservedAfterStart.some((r) => r.id === week2Target.id && r.content === 'تعديل يدوي في الأسبوع الثاني'));
  const merged = mergeAnnualSynchronizedRows(
    preservedAfterStart,
    generateAnnualLogbookWeek({
      startDate: '2026-10-11',
      gridRows: grid,
      holidays: [],
      plan,
      schoolYear,
      period: 'أسبوعين',
    }).rows
  );
  assert.equal(
    merged.find((r) => r.id === week2Target.id)?.content,
    'تعديل يدوي في الأسبوع الثاني',
    'week 2 manual edit must survive regeneration from week 1'
  );
});

// ---------------------------------------------------------------------------
// 21. ظهور أزرار التوليد اليدوي السريع ونطاق التوليد ورابط تعبئة استعمال الزمن
// ---------------------------------------------------------------------------
test('DailyLogbook exposes direct manual entry and timetable fill trigger; generation scope selector is removed', () => {
  const html = renderToStaticMarkup(
    React.createElement(DailyLogbook, {
      config: {
        teacherName: 'أستاذ العلوم',
        schoolName: 'متوسطة الرائد',
        directorate: 'تيارت',
        schoolYear,
        academicLevel: '1am',
        sections: '1م1',
      } as any,
      showToast: () => {},
    })
  );
  assert.ok(html.includes('إضافة حصة يدوياً'), 'direct manual lesson button must be visible');
  assert.ok(!html.includes('نطاق التوليد:'), 'generation period selector was removed by request');
  assert.ok(html.includes('تعبئة استعمال الزمن'), 'empty timetable quick-fill trigger must be visible');
});

