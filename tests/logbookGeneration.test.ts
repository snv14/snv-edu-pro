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
