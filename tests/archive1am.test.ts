import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  ARCHIVE_1AM_ACTIVITIES,
  ARCHIVE_1AM_DB,
  ARCHIVE_1AM_EVALUATIONS,
  ARCHIVE_1AM_EXPERIMENTS,
  ARCHIVE_1AM_EXTRA_TABLES,
  ARCHIVE_1AM_LESSONS,
  ARCHIVE_1AM_MEDIA,
  ARCHIVE_1AM_PAGES,
  ARCHIVE_1AM_SOURCE_PDF_URL,
  ARCHIVE_1AM_TABLES,
  ARCHIVE_1AM_WORKSHEETS,
  recallActivityBundle,
  search1AMArchive,
} from '../src/data/archive1am';

const publicRoot = path.resolve('public');

test('1AM archive contains all 27 memos and all 98 contiguous pages', () => {
  assert.equal(ARCHIVE_1AM_LESSONS.length, 27);
  assert.equal(ARCHIVE_1AM_EVALUATIONS.length, 27);
  assert.equal(ARCHIVE_1AM_PAGES.length, 98);
  assert.equal(ARCHIVE_1AM_DB.totalPages, 98);

  const pageNumbers = ARCHIVE_1AM_PAGES.map((p) => p.pageNumber);
  for (let i = 1; i <= 98; i++) {
    assert.equal(pageNumbers[i - 1], i, `Missing or out-of-order page ${i}`);
  }

  assert.ok(ARCHIVE_1AM_ACTIVITIES.length >= 50);
  assert.ok(ARCHIVE_1AM_EXPERIMENTS.length >= 15);
  assert.ok(ARCHIVE_1AM_TABLES.length >= 40);
  assert.ok(ARCHIVE_1AM_WORKSHEETS.length >= 10);
  assert.ok(ARCHIVE_1AM_MEDIA.length >= 100);
});

test('1AM archive PDF and every referenced media image exist on disk and are non-empty', () => {
  const pdfDiskPath = path.join(publicRoot, ARCHIVE_1AM_SOURCE_PDF_URL.replace(/^\//, ''));
  assert.ok(fs.existsSync(pdfDiskPath), `Missing PDF at ${pdfDiskPath}`);
  assert.ok(fs.statSync(pdfDiskPath).size > 0, `Empty PDF at ${pdfDiskPath}`);

  for (const item of ARCHIVE_1AM_MEDIA) {
    assert.ok(item.imageUrl.startsWith('/assets/1am_archive/'), `Unexpected media path: ${item.imageUrl}`);
    const imgPath = path.join(publicRoot, item.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(imgPath), `Missing extracted asset for ${item.id}: ${imgPath}`);
    assert.ok(fs.statSync(imgPath).size > 0, `Empty extracted asset for ${item.id}: ${imgPath}`);
  }
});

test('1AM archive relational lesson IDs are valid across all collections', () => {
  const lessonIds = new Set(ARCHIVE_1AM_LESSONS.map((l) => l.sourceLearningUnitId));
  assert.equal(lessonIds.size, 27);

  for (const item of ARCHIVE_1AM_MEDIA) {
    if (item.relatedLessonId) {
      assert.ok(lessonIds.has(item.relatedLessonId), `Invalid relatedLessonId ${item.relatedLessonId} on media ${item.id}`);
    }
  }
  for (const exp of ARCHIVE_1AM_EXPERIMENTS) {
    assert.ok(lessonIds.has(exp.relatedLessonId), `Invalid relatedLessonId ${exp.relatedLessonId} on exp ${exp.id}`);
  }
  for (const tbl of ARCHIVE_1AM_EXTRA_TABLES) {
    if (tbl.relatedLessonId) {
      assert.ok(lessonIds.has(tbl.relatedLessonId), `Invalid relatedLessonId ${tbl.relatedLessonId} on table ${tbl.id}`);
    }
  }
  for (const ws of ARCHIVE_1AM_WORKSHEETS) {
    if (ws.relatedLessonId) {
      assert.ok(lessonIds.has(ws.relatedLessonId), `Invalid relatedLessonId ${ws.relatedLessonId} on worksheet ${ws.id}`);
    }
  }
});

test('search1AMArchive supports Arabic normalization and page queries', () => {
  const milk = search1AMArchive('الحليب');
  assert.ok(milk.lessons.length > 0 && milk.media.length > 0);

  const knop = search1AMArchive('محلول كنوب');
  assert.ok(knop.experiments.length > 0 || knop.media.length > 0);

  const cell = search1AMArchive('الخلية النباتية');
  assert.ok(cell.lessons.length > 0 && cell.media.length > 0);

  const page97 = search1AMArchive('ص 97');
  assert.ok(page97.media.some((m) => m.sourcePage === 97));
});

test('recallActivityBundle resolves by activity ID, lesson ID, and memo number', () => {
  const firstAct = ARCHIVE_1AM_ACTIVITIES[0];
  const byAct = recallActivityBundle(firstAct.id);
  assert.ok(byAct);
  assert.equal(byAct.activity.id, firstAct.id);

  const byLesson = recallActivityBundle('lu_1am_1_1_2');
  assert.ok(byLesson);
  assert.equal(byLesson.lesson.memoNumber, '02');
  assert.ok(byLesson.media.length > 0);

  const byMemo = recallActivityBundle('27');
  assert.ok(byMemo);
  assert.equal(byMemo.lesson.memoNumber, '27');
  assert.ok(byMemo.media.length > 0);
});

test('SourceMemo1AMViewer defines all 8 tabs, search, filter, RTL, and fulltext asset', () => {
  const viewerSrc = fs.readFileSync('src/components/SourceMemo1AMViewer.tsx', 'utf8');
  const fullTextPath = path.resolve('src/data/sourceMemo1amFullText.md');
  assert.ok(fs.existsSync(fullTextPath), 'Missing sourceMemo1amFullText.md');

  assert.match(viewerSrc, /dir="rtl"/);
  assert.match(viewerSrc, /98 صفحة/);
  assert.match(viewerSrc, /المذكرات الكاملة/);
  assert.match(viewerSrc, /بنك الأنشطة/);
  assert.match(viewerSrc, /التجارب العلمية/);
  assert.match(viewerSrc, /مكتبة الوسائط الأصلية/);
  assert.match(viewerSrc, /الجداول الرقمية/);
  assert.match(viewerSrc, /التقويمات والحلول/);
  assert.match(viewerSrc, /أوراق العمل والمختبر/);
  assert.match(viewerSrc, /فهرس 98 صفحة \+ PDF/);
  assert.match(viewerSrc, /تصفية حسب المقطع التعلمي/);
  assert.match(viewerSrc, /ARCHIVE_1AM_SOURCE_PDF_URL/);
  assert.match(viewerSrc, /act\.experiments/);
  assert.match(viewerSrc, /lesson\.taqwimDiagrams/);
  assert.match(viewerSrc, /diag\.imageUrl/);

  const memoSheetSrc = fs.readFileSync('src/components/MemoSheet.tsx', 'utf8');
  assert.match(memoSheetSrc, /PdfExperimentList/);
  assert.match(memoSheetSrc, /firstActivity\?\.experiments/);
  assert.match(memoSheetSrc, /act\.experiments/);
  assert.match(memoSheetSrc, /lesson\.taqwimDiagrams/);
});

test('1AM lessons hydrate every activity-linked media item, experiment, and table with zero dropped entries', () => {
  const actMap = new Map<string, typeof ARCHIVE_1AM_LESSONS[number]['anshita'][number]>();
  const lessonMap = new Map<string, typeof ARCHIVE_1AM_LESSONS[number]>();

  for (const lesson of ARCHIVE_1AM_LESSONS) {
    assert.ok(lesson.sourceLearningUnitId);
    lessonMap.set(lesson.sourceLearningUnitId, lesson);
    for (const act of lesson.anshita) {
      assert.ok(act.sourceActivityId);
      actMap.set(act.sourceActivityId, act);
    }
  }

  // All activity-linked media must be present inside target act.diagrams
  const activityMedia = ARCHIVE_1AM_MEDIA.filter((m) => m.relatedActivityId);
  assert.ok(activityMedia.length >= 100);
  for (const m of activityMedia) {
    const act = actMap.get(m.relatedActivityId!);
    assert.ok(act, `Missing target activity ${m.relatedActivityId} for media ${m.id}`);
    assert.ok(
      (act.diagrams || []).some((d) => d.imageUrl === m.imageUrl),
      `Media ${m.id} (${m.imageUrl}) not hydrated into ${m.relatedActivityId}.diagrams`
    );
  }

  // Every lesson-linked media item must be in either an activity diagram or lesson.taqwimDiagrams
  const lessonMedia = ARCHIVE_1AM_MEDIA.filter((m) => m.relatedLessonId);
  for (const m of lessonMedia) {
    const lesson = lessonMap.get(m.relatedLessonId!);
    assert.ok(lesson, `Missing target lesson ${m.relatedLessonId} for media ${m.id}`);
    const inActivity = lesson.anshita.some((a) =>
      (a.diagrams || []).some((d) => d.imageUrl === m.imageUrl)
    );
    const inTaqwim = (lesson.taqwimDiagrams || []).some((d) => d.imageUrl === m.imageUrl);
    assert.ok(inActivity || inTaqwim, `Lesson media ${m.id} not attached to any activity or taqwim in ${m.relatedLessonId}`);
  }

  // All experiments must be attached to their exact activity
  for (const exp of ARCHIVE_1AM_EXPERIMENTS) {
    assert.ok(exp.relatedActivityId, `Experiment ${exp.id} lacks relatedActivityId`);
    const act = actMap.get(exp.relatedActivityId!);
    assert.ok(act, `Missing target activity ${exp.relatedActivityId} for experiment ${exp.id}`);
    assert.ok(
      (act.experiments || []).some((e) => e.id === exp.id),
      `Experiment ${exp.id} not hydrated into ${exp.relatedActivityId}.experiments`
    );
  }

  // All activity-linked extra tables must be inside act.tables, and p48 eval table inside lu_1am_4_1_1.taqwimTables
  for (const tblRec of ARCHIVE_1AM_EXTRA_TABLES) {
    if (tblRec.relatedActivityId) {
      const act = actMap.get(tblRec.relatedActivityId);
      assert.ok(act, `Missing target activity ${tblRec.relatedActivityId} for extra table ${tblRec.id}`);
      assert.ok(
        (act.tables || []).some((t) => t.table_id === tblRec.id || t.table_title === tblRec.table.table_title),
        `Extra table ${tblRec.id} not hydrated into ${tblRec.relatedActivityId}.tables`
      );
    }
  }
  const respLesson = lessonMap.get('lu_1am_4_1_1');
  assert.ok(respLesson);
  assert.ok(
    (respLesson.taqwimTables || []).some((t) => t.table_id === 'tbl_ext_p48_resp_ws'),
    'Evaluation worksheet table tbl_ext_p48_resp_ws missing from lu_1am_4_1_1.taqwimTables'
  );

  // ARCHIVE_1AM_TABLES must contain zero duplicate IDs
  const tableIds = ARCHIVE_1AM_TABLES.map((t) => t.id);
  assert.equal(new Set(tableIds).size, tableIds.length, 'Duplicate table IDs found in ARCHIVE_1AM_TABLES');
});

