import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ARCHIVE_2AM_ACTIVITIES,
  ARCHIVE_2AM_DB,
  ARCHIVE_2AM_EVALUATIONS,
  ARCHIVE_2AM_EXPERIMENTS,
  ARCHIVE_2AM_EXTRA_TABLES,
  ARCHIVE_2AM_LESSONS,
  ARCHIVE_2AM_MEDIA,
  ARCHIVE_2AM_PAGES,
  ARCHIVE_2AM_SOURCE_PDF_URL,
  ARCHIVE_2AM_TABLES,
  ARCHIVE_2AM_WORKSHEETS,
  recall2AMActivityBundle,
  search2AMArchive,
} from '../src/data/archive2am';
import { SourceMemo2AMViewer } from '../src/components/SourceMemo2AMViewer';

const publicRoot = path.resolve('public');

test('2AM archive contains all 30 memos and all 107 contiguous pages', () => {
  assert.equal(ARCHIVE_2AM_LESSONS.length, 30);
  assert.equal(ARCHIVE_2AM_EVALUATIONS.length, 30);
  assert.equal(ARCHIVE_2AM_PAGES.length, 107);
  assert.equal(ARCHIVE_2AM_DB.totalPages, 107);

  const pageNumbers = ARCHIVE_2AM_PAGES.map((p) => p.pageNumber);
  for (let i = 1; i <= 107; i++) {
    assert.equal(pageNumbers[i - 1], i, `Missing or out-of-order page ${i}`);
  }

  // Verify section boundaries across all 5 learning sections
  assert.equal(ARCHIVE_2AM_LESSONS[0].sourcePage, 4);
  assert.equal(ARCHIVE_2AM_LESSONS[13].sourcePage, 45);
  assert.equal(ARCHIVE_2AM_LESSONS[19].sourcePage, 68);
  assert.equal(ARCHIVE_2AM_LESSONS[26].sourcePage, 89);
  assert.equal(ARCHIVE_2AM_LESSONS[29].sourcePage, 105);

  assert.ok(ARCHIVE_2AM_ACTIVITIES.length >= 30);
  assert.ok(ARCHIVE_2AM_EXPERIMENTS.length >= 4);
  assert.ok(ARCHIVE_2AM_TABLES.length >= 13);
  assert.ok(ARCHIVE_2AM_WORKSHEETS.length >= 30);
  assert.ok(ARCHIVE_2AM_MEDIA.length >= 60);
});

test('2AM archive PDF and every referenced media image exist on disk', () => {
  const pdfDiskPath = path.join(publicRoot, ARCHIVE_2AM_SOURCE_PDF_URL.replace(/^\//, ''));
  assert.ok(fs.existsSync(pdfDiskPath), `Missing PDF at ${pdfDiskPath}`);

  for (const item of ARCHIVE_2AM_MEDIA) {
    assert.ok(item.imageUrl.startsWith('/assets/2am_archive/'), `Unexpected media path: ${item.imageUrl}`);
    const imgPath = path.join(publicRoot, item.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(imgPath), `Missing extracted asset for ${item.id}: ${imgPath}`);
  }
});

test('2AM archive relational lesson IDs are valid across all collections', () => {
  const lessonIds = new Set(ARCHIVE_2AM_LESSONS.map((l) => l.sourceLearningUnitId));
  assert.equal(lessonIds.size, 30);

  for (const item of ARCHIVE_2AM_MEDIA) {
    if (item.relatedLessonId) {
      assert.ok(lessonIds.has(item.relatedLessonId), `Invalid relatedLessonId ${item.relatedLessonId} on media ${item.id}`);
    }
  }
  for (const exp of ARCHIVE_2AM_EXPERIMENTS) {
    assert.ok(lessonIds.has(exp.relatedLessonId), `Invalid relatedLessonId ${exp.relatedLessonId} on exp ${exp.id}`);
  }
  for (const tbl of ARCHIVE_2AM_EXTRA_TABLES) {
    if (tbl.relatedLessonId) {
      assert.ok(lessonIds.has(tbl.relatedLessonId), `Invalid relatedLessonId ${tbl.relatedLessonId} on table ${tbl.id}`);
    }
  }
  for (const ws of ARCHIVE_2AM_WORKSHEETS) {
    if (ws.relatedLessonId) {
      assert.ok(lessonIds.has(ws.relatedLessonId), `Invalid relatedLessonId ${ws.relatedLessonId} on worksheet ${ws.id}`);
    }
  }
});

test('search2AMArchive supports Arabic normalization and page queries', () => {
  const env = search2AMArchive('الوسط الحي');
  assert.ok(env.lessons.length > 0 && env.media.length > 0);

  const bees = search2AMArchive('مجتمع النحل');
  assert.ok(bees.lessons.length > 0 || bees.tables.length > 0);

  const fossils = search2AMArchive('المستحاثات');
  assert.ok(fossils.lessons.length >= 2);

  const page23 = search2AMArchive('ص 23');
  assert.ok(page23.experiments.length > 0 || page23.media.some((m) => m.sourcePage === 23));
});

test('recall2AMActivityBundle resolves by activity ID, lesson ID, and memo number', () => {
  const firstAct = ARCHIVE_2AM_ACTIVITIES[0];
  const byAct = recall2AMActivityBundle(firstAct.id);
  assert.ok(byAct);
  assert.equal(byAct.activity.id, firstAct.id);

  const byLesson = recall2AMActivityBundle('lu_2am_memo_09');
  assert.ok(byLesson);
  assert.equal(byLesson.lesson.memoNumber, '09');
  assert.ok(byLesson.experiments.length >= 2);

  const byMemo = recall2AMActivityBundle('28');
  assert.ok(byMemo);
  assert.equal(byMemo.lesson.memoNumber, '28');
  assert.ok(byMemo.media.length > 0);
});

test('SourceMemo2AMViewer renders all 8 tabs, search, filter, and PDF link in RTL', () => {
  const html = renderToStaticMarkup(
    React.createElement(SourceMemo2AMViewer, {
      lessons: ARCHIVE_2AM_LESSONS,
    })
  );

  assert.match(html, /dir="rtl"/);
  assert.match(html, /107 صفحات/);
  assert.match(html, /المذكرات الكاملة/);
  assert.match(html, /بنك الأنشطة/);
  assert.match(html, /التجارب العلمية/);
  assert.match(html, /مكتبة الوسائط الأصلية/);
  assert.match(html, /الجداول الرقمية/);
  assert.match(html, /التقويمات والحلول/);
  assert.match(html, /أوراق العمل والمختبر/);
  assert.match(html, /فهرس 107 صفحات \+ PDF/);
  assert.match(html, /تصفية حسب المقطع التعلمي/);
  assert.match(html, new RegExp(ARCHIVE_2AM_SOURCE_PDF_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('App.tsx wires all four archive viewers (1am, 2am, 3am, 4am)', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /SourceMemo1AMViewer/);
  assert.match(appSrc, /SourceMemo2AMViewer/);
  assert.match(appSrc, /selectedLevel === '2am'/);
  assert.match(appSrc, /SourceMemo3AMViewer/);
  assert.match(appSrc, /selectedLevel === '3am'/);
  assert.match(appSrc, /SourceMemo4AMViewer/);
});

test('2AM lessons are hydrated with all activity media, experiments, extra tables, and evaluation diagrams', () => {
  const allActIds = new Set(
    ARCHIVE_2AM_LESSONS.flatMap((l) => l.anshita.map((a) => a.sourceActivityId)).filter(Boolean)
  );

  // Every lesson-linked media item must either belong to a real activity or be tagged as evaluation
  const droppedMedia = ARCHIVE_2AM_MEDIA.filter(
    (m) => m.relatedLessonId && (!m.relatedActivityId || !allActIds.has(m.relatedActivityId)) && !m.tags.includes('تقويم')
  );
  assert.equal(droppedMedia.length, 0, `Dropped lesson media: ${droppedMedia.map((m) => m.id).join(', ')}`);

  // Blank p048 frame must be replaced with the full rendered worksheet
  const p48 = ARCHIVE_2AM_MEDIA.find((m) => m.id === 'med_2am_p048_01');
  assert.ok(p48);
  assert.equal(p48.imageUrl, '/assets/2am_archive/p048_worksheet_page.png');

  // All 16 p060 cards must be attached to 2am:17:activity-1
  const memo17 = ARCHIVE_2AM_LESSONS.find((l) => l.memoNumber === '17');
  assert.ok(memo17);
  const p60Diagrams = (memo17.anshita[0].diagrams || []).filter((d: any) =>
    String(d.imageUrl || '').includes('/p060_')
  );
  assert.equal(p60Diagrams.length, 16);

  // All 4 experiments must be hydrated onto their matching activities
  const attachedExpIds = new Set(
    ARCHIVE_2AM_LESSONS.flatMap((l) =>
      l.anshita.flatMap((a) => (a.experiments || []).map((e) => e.id).filter(Boolean))
    )
  );
  assert.equal(attachedExpIds.size, ARCHIVE_2AM_EXPERIMENTS.length);
  for (const exp of ARCHIVE_2AM_EXPERIMENTS) {
    assert.ok(attachedExpIds.has(exp.id), `Experiment ${exp.id} not hydrated`);
  }

  // All 12 activity-linked extra tables + evaluation table must be hydrated without duplicate table IDs
  const hydratedTableIds = new Set(
    ARCHIVE_2AM_LESSONS.flatMap((l) => [
      ...l.anshita.flatMap((a) => (a.tables || []).map((t) => t.table_id).filter(Boolean)),
      ...(l.taqwimTables || []).map((t) => t.table_id).filter(Boolean),
    ])
  );
  for (const tbl of ARCHIVE_2AM_EXTRA_TABLES) {
    assert.ok(hydratedTableIds.has(tbl.id), `Extra table ${tbl.id} not hydrated`);
  }
  const archiveTableIds = ARCHIVE_2AM_TABLES.map((t) => t.id);
  assert.equal(new Set(archiveTableIds).size, archiveTableIds.length, 'Duplicate IDs in ARCHIVE_2AM_TABLES');

  // SourceMemo2AMViewer renders hydrated image thumbnails and experiments directly
  const html = renderToStaticMarkup(
    React.createElement(SourceMemo2AMViewer, {
      lessons: ARCHIVE_2AM_LESSONS,
    })
  );
  assert.match(html, /p048_worksheet_page\.png/);
  assert.match(html, /تجربة:/);
});

