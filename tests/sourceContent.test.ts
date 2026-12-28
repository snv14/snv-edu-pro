import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourceMemoArchiveViewer } from '../src/components/SourceMemoArchiveViewer';
import { getOfficialCurriculumDatabase } from '../src/data/memos/curriculumDb';
import { ARCHIVE_1AM_DB } from '../src/data/archive1am';
import { ARCHIVE_2AM_DB } from '../src/data/archive2am';
import { ARCHIVE_3AM_DB } from '../src/data/archive3am';
import { ARCHIVE_4AM_DB } from '../src/data/archive4am';
import {
  buildCurriculumArchive,
  collectLessonDiagrams,
  recallArchiveBundle,
  searchArchive,
} from '../src/data/memos/archiveBuilder';
import { loadOfficialSources } from '../src/services/knowledgeOfficialSources';
import {
  buildSourceContent, buildSourceContentExport, filterSourceContent, getSourceContentDocuments, getSourceContentLinks,
  normalizeSourceQuery, SOURCE_CONTENT_LEVEL_LABELS, type SourceContentKind,
} from '../src/services/sourceContent';
import type { LessonMemo } from '../src/types';
import type { CurriculumLevel } from '../src/data/memos/archiveSchema';

const lessons = getOfficialCurriculumDatabase();
const kinds: SourceContentKind[] = ['memos', 'activities', 'tables', 'diagrams', 'evaluations'];
const LEVELS: CurriculumLevel[] = ['1am', '2am', '3am', '4am'];
const ARCHIVES = { '1am': ARCHIVE_1AM_DB, '2am': ARCHIVE_2AM_DB, '3am': ARCHIVE_3AM_DB, '4am': ARCHIVE_4AM_DB } as const;

for (const level of ['2am', '3am', '4am'] as const) {
  test(`${level}: source index is derived from current lessons without mixing years or mutating data`, () => {
    const before = JSON.stringify(lessons);
    const records = buildSourceContent(level, lessons);
    const own = lessons.filter(lesson => lesson.level === level);
    assert.ok(own.length > 0);
    assert.deepEqual(records.filter(r => r.kind === 'memos').map(r => r.lesson), own);
    assert.equal(records.filter(r => r.kind === 'activities').length, own.reduce((sum, lesson) => sum + lesson.anshita.length, 0));
    assert.equal(records.filter(r => r.kind === 'evaluations').length, own.filter(l => l.taqwim?.trim() || l.taqwimTables?.length).length);
    assert.equal(new Set(records.map(r => r.id)).size, records.length);
    assert.ok(records.every(r => r.lesson.level === level));
    assert.ok(records.filter(r => r.kind === 'diagrams').every(r => r.diagram?.svg || r.diagram?.imageUrl));
    const exported = JSON.parse(JSON.stringify(buildSourceContentExport(level, lessons)));
    assert.equal(exported.format, 'snv-source-content');
    assert.equal(exported.version, 1);
    assert.deepEqual(exported.lessons, JSON.parse(JSON.stringify(own)), 'export retains all serializable lesson data, not just search results');
    assert.ok(exported.officialDocumentManifest.every(entry => entry.level === level));
    assert.match(exported.provenance, /ليس نصاً حرفياً/);
    assert.equal(JSON.stringify(lessons), before);
    assert.deepEqual(buildSourceContent(level, lessons).map(r => r.id), records.map(r => r.id));
    const sequence = own[0].maqta;
    for (const kind of kinds) {
      assert.ok(filterSourceContent(records, kind, '', sequence).every(r => r.kind === kind && r.lesson.maqta === sequence));
      assert.equal(filterSourceContent(records, kind, 'unmatchable-query-918273').length, 0);
    }
  });
}

for (const level of LEVELS) {
  test(`${level}: official pages keep their source, level, and original page numbers`, async () => {
    const manifest = getSourceContentDocuments(level);
    assert.ok(manifest.length >= 2, `${level} manifest should expose at least 2 official documents`);
    assert.ok(manifest.every(entry => entry.level === level));
    const docs = await loadOfficialSources(manifest.map(entry => entry.id));
    assert.equal(docs.length, manifest.length);
    for (const doc of docs) {
      const entry = manifest.find(entry => doc.id === `kb-official-${entry.id}`)!;
      assert.equal(doc.source, 'official');
      assert.equal(doc.level, level);
      assert.equal(doc.pages.length, entry.pages);
      const pageNumbers = doc.pages.map(page => page.page);
      assert.equal(new Set(pageNumbers).size, pageNumbers.length);
      assert.ok(pageNumbers.every((page, i) => Number.isInteger(page) && page >= 1 && (!i || page > pageNumbers[i - 1])));
      if (entry.id === 'teacherGuide4am') {
        // الصفحات الفارغة لا تُفهرس؛ نحافظ على أرقام PDF ولا نعيد ترقيمها.
        assert.equal(pageNumbers[23], 25);
        assert.equal(pageNumbers.at(-1), 155);
      }
    }
    const links = getSourceContentLinks(level);
    assert.ok(links.some(link => link.url.startsWith('/assets/')), 'an original PDF is available');
    for (const link of links.filter(link => link.url.startsWith('/assets/'))) {
      assert.ok(existsSync(`public${link.url}`), link.url);
    }
    if (level === '3am') {
      assert.ok(links.some(link => link.url.includes('siences3am_gen2-guide_book')));
      assert.ok(links.some(link => link.url.includes('learning-plan-3am-2021-2022')));
    }
    if (level === '1am') {
      assert.ok(links.some(link => link.url.includes('plans_annuels2023-sciences1am')));
      assert.ok(links.some(link => link.url.includes('learning-plan-1am-2021-2022')));
    }
  });
}

for (const level of LEVELS) {
  test(`${level}: unified source viewer exposes the archive template with year-specific honesty labels`, () => {
    const html = renderToStaticMarkup(React.createElement(SourceMemoArchiveViewer, {
      level,
      lessons,
      onOpenMemoUnit: () => {},
      onRecallToLogbook: () => {},
    }));
    assert.ok(html.includes(`المحتوى المصدري — ${SOURCE_CONTENT_LEVEL_LABELS[level]}`), 'unified header');
    for (const label of ['المذكرات الكاملة', 'بنك الأنشطة', 'الجداول الرقمية', 'الرسوم والمخططات', 'التقويمات والحلول', 'المصادر والوثائق']) {
      assert.ok(html.includes(label), label);
    }
    assert.ok(html.includes('تصدير محتوى السنة JSON'));
    assert.ok(html.includes('فتح في محرر المذكرات'));
    assert.ok(html.includes('aria-label="البحث في المحتوى المصدري"'));
    assert.ok(html.includes('aria-label="تصفية حسب المقطع التعلمي"'));
    if (level === '1am') {
      // الأرشيف الحرفي للسنة الأولى يحتفظ بقدرته الكاملة
      assert.ok(html.includes('نقل حرفي 100%'));
      assert.ok(html.includes('التجارب العلمية'));
      assert.ok(html.includes('مكتبة الوسائط الأصلية'));
      assert.ok(html.includes('أوراق العمل والمختبر'));
      assert.ok(html.includes('فهرس 98 صفحة'));
    } else {
      // لا تُختلق عناصر غير متوفرة في بقية السنوات
      assert.ok(html.includes('ليس نقلاً حرفياً من ملف PDF'), 'derived provenance is explicit');
      assert.ok(!html.includes('نقل حرفي 100%'));
      assert.ok(!html.includes('مكتبة الوسائط الأصلية'), 'no fabricated media tab');
      assert.ok(!html.includes('فهرس 98 صفحة'), 'no fabricated page index');
      assert.ok(html.includes('لا تتوفر أرقام صفحات'), 'page numbers are honestly absent');
      if (level === '4am') {
        // تجارب الرابعة مشتقة صراحةً من نصوص المذكرات (ليست نقلاً حرفياً من PDF)
        assert.ok(html.includes('التجارب العلمية'), 'derived 4AM experiments tab');
      } else {
        assert.ok(!html.includes('التجارب العلمية'), 'no fabricated experiments tab');
      }
    }
    assert.ok(!html.includes('<iframe'), 'no eager PDF load');
  });
}

for (const level of LEVELS) {
  test(`${level}: unified archive is internally consistent and never mixes years`, () => {
    const db = ARCHIVES[level];
    const own = lessons.filter(lesson => lesson.level === level);
    assert.equal(db.lessons.length, own.length);
    assert.ok(db.lessons.every(lesson => lesson.level === level));
    assert.equal(db.activities.length, own.reduce((sum, lesson) => sum + lesson.anshita.length, 0));
    assert.equal(db.evaluations.length, own.length);
    // معرفات فريدة داخل كل سنة
    for (const collection of [db.activities, db.evaluations, db.tables, db.experiments, db.media, db.worksheets]) {
      assert.equal(new Set(collection.map(item => item.id)).size, collection.length);
      assert.ok(collection.every(item => item.level === level));
    }
    // كل ارتباط في الأنشطة يحل داخل نفس السنة
    const evaluationIds = new Set(db.evaluations.map(ev => ev.id));
    assert.ok(db.activities.every(activity => activity.evaluationIds.every(id => evaluationIds.has(id))));
    // الأنشطة تُستدعى كحزمة كاملة عبر نفس المحرك للسنوات الأربع
    const first = db.activities[0];
    const bundle = recallArchiveBundle(db, first.id);
    assert.ok(bundle);
    assert.equal(bundle.activity.id, first.id);
    assert.equal(bundle.lesson.level, level);
    assert.ok(bundle.evaluations.length >= 1);
    // البحث الذكي يعمل بنفس الخوارزمية لكل السنوات ولا يتسرب بينها
    const search = searchArchive(db, normalizeSourceQuery(own[0].ta3alom).split(' ')[0]);
    assert.ok(search.lessons.length >= 1);
    assert.ok(search.lessons.every(lesson => lesson.level === level));
    assert.equal(searchArchive(db, 'unmatchable-query-918273').lessons.length, 0);
  });
}

test('derived archives keep honest emptiness: no invented media, worksheets, pages or page numbers', () => {
  for (const level of ['2am', '3am', '4am'] as const) {
    const db = ARCHIVES[level];
    if (level !== '4am') {
      // الثانية والثالثة: لا مصادر تجارب مستخرجة ولا مشتقة — تبقى فارغة بصورة صادقة
      assert.deepEqual(db.experiments, [], `${level} experiments`);
    } else {
      // الرابعة: تجارب مشتقة حصراً من نصوص المذكرات (ليست نقلاً حرفياً من PDF)
      assert.ok(db.experiments.length > 0);
      assert.ok(db.experiments.every(exp => exp.trace.sourcePage === 0));
      assert.ok(db.experiments.every(exp => exp.originalPhotoIds.length === 0));
      assert.ok(db.experiments.every(exp => exp.trace.sourceFile.includes('مشتق من المذكرات')));
    }
    assert.deepEqual(db.media, [], `${level} media`);
    assert.deepEqual(db.worksheets, [], `${level} worksheets`);
    assert.deepEqual(db.pages, [], `${level} pages`);
    assert.equal(db.totalPages, 0, `${level} totalPages unknown`);
    assert.ok(db.activities.every(activity => activity.sourcePage === 0), `${level} activities carry no fabricated page`);
    assert.ok(db.tables.every(table => table.sourcePage === 0), `${level} tables carry no fabricated page`);
  }
  // السنة الأولى وحدها تحمل المصدر الحرفي: 98 صفحة وتجارب ووسائط وأوراق عمل
  assert.equal(ARCHIVE_1AM_DB.totalPages, 98);
  assert.equal(ARCHIVE_1AM_DB.pages.length, 98);
  assert.ok(ARCHIVE_1AM_DB.experiments.length > 0);
  assert.ok(ARCHIVE_1AM_DB.media.length > 0);
  assert.ok(ARCHIVE_1AM_DB.worksheets.length > 0);
  assert.ok(ARCHIVE_1AM_DB.activities.some(activity => activity.sourcePage > 0));
});

test('diagram collection is unique within each lesson and always carries a renderable payload', () => {
  for (const level of LEVELS) {
    const all = ARCHIVES[level].lessons.flatMap(collectLessonDiagrams);
    assert.ok(all.length > 0, `${level} should expose its SVG diagrams`);
    assert.ok(all.every(d => d.svg || d.imageUrl), level);
    for (const lesson of ARCHIVES[level].lessons) {
      const diagrams = collectLessonDiagrams(lesson);
      const keys = diagrams.map(d => d.svg || d.imageUrl);
      assert.equal(new Set(keys).size, keys.length, `${level} – ${lesson.memoNumber}: diagrams are deduplicated within the lesson`);
    }
  }
});

test('source content handles real tables, activity diagram aliases, legacy media and duplicate SVGs', () => {
  const table = { table_title: 'جدول فعلي', headers: ['متغير', 'نتيجة'], rows: [['ضوء', 'نمو']] };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>نبات</text></svg>';
  const lesson: LessonMemo = {
    level: '2am', maqta: 'مقطع تجريبي', mawrid: 'المورد', midan: 'الميدان', ta3alom: 'التعلم', memoNumber: '01',
    anshita: [
      { title: 'نشاط أول', asila: 'الأسئلة', ajwiba: 'استنتاج الأوبار', tables: [table], diagrams: [{ diagram_title: 'رسم النشاط', diagram_svg: svg }] },
      { title: 'نشاط ثان', asila: 'اختبار مستقل', ajwiba: 'إجابة مستقلة' },
    ],
    diagrams: [{ title: 'نسخة للرسم', svg }],
    diagram: { title: 'صورة أخرى', imageUrl: '/assets/example.png' },
    wadiyaTables: [table], irsaeTables: [table], taqwimTables: [table],
  };
  const records = buildSourceContent('2am', [lesson]);
  assert.equal(records.filter(r => r.kind === 'tables').length, 4);
  assert.equal(records.filter(r => r.kind === 'diagrams').length, 2, 'duplicate activity/lesson SVG appears once');
  assert.equal(records.filter(r => r.kind === 'evaluations').length, 1, 'table-only evaluation is retained');
  const matches = filterSourceContent(records, 'activities', 'استنتاج الاوبار');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].title, 'نشاط أول', 'sibling content does not cause a false match');
  assert.equal(filterSourceContent(records, 'tables', 'نمو').length, 4);
  assert.equal(filterSourceContent(records, 'memos', '', 'مقطع آخر').length, 0);
  assert.equal(buildSourceContent('3am', [lesson]).length, 0);

  // نفس قاعدة الرسوم تُجمع بالباني العام
  const collected = collectLessonDiagrams(lesson);
  assert.equal(collected.length, 2, 'duplicate activity/lesson SVG appears once');
  assert.ok(collected.every(d => d.svg || d.imageUrl));
});

test('archive builder is deterministic and handles empty databases without fabrication', () => {
  const meta = { level: '3am' as const, sourceTitle: 'اختبار', sourceFile: 'اختبار', sourcePdfUrl: '', totalPages: 0 };
  const empty = buildCurriculumArchive(meta, []);
  assert.equal(empty.lessons.length, 0);
  assert.equal(empty.activities.length, 0);
  assert.equal(empty.tables.length, 0);
  assert.equal(empty.evaluations.length, 0);
  assert.equal(empty.experiments.length, 0);
  assert.equal(empty.media.length, 0);
  assert.equal(empty.worksheets.length, 0);
  assert.equal(empty.pages.length, 0);
  assert.deepEqual(searchArchive(empty, 'أي شيء').lessons, []);
  assert.equal(recallArchiveBundle(empty, 'anything'), null);

  const rebuilt = buildCurriculumArchive(meta, lessons.filter(l => l.level === '3am'));
  const again = buildCurriculumArchive(meta, lessons.filter(l => l.level === '3am'));
  assert.deepEqual(rebuilt.activities.map(a => a.id), again.activities.map(a => a.id));
  assert.deepEqual(rebuilt.tables.map(t => t.id), again.tables.map(t => t.id));
});

test('Arabic source search ignores diacritics, tatweel, hamza forms and extra whitespace', () => {
  assert.equal(normalizeSourceQuery('  إِرْسَاءُ   المَـوَارِدِ '), 'ارساء الموارد');
  assert.equal(normalizeSourceQuery('أعلى'), 'اعلي');
});

test('empty live database falls back to the immutable official archive, never to fabricated records', () => {
  assert.deepEqual(buildSourceContent('4am', []), []);
  // «المصدر» مرجع رسمي محفوظ: عند إفراغ قاعدة المحرر تُعرض المذكرات الرسمية
  // المحفوظة بدل بيانات مخترعة — وهو نفس سلوك أرشيف السنة الأولى.
  const html = renderToStaticMarkup(React.createElement(SourceMemoArchiveViewer, { level: '4am', lessons: [] }));
  assert.ok(html.includes('26 مذكرة'), 'static official archive remains available as the source of truth');
  assert.ok(html.includes('المحتوى المصدري — السنة الرابعة متوسط'));
});

test('all years share one source entry point with the unified archive viewer', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /<YearSectionTabs activeTab=\{yearSubTab\}/);
  assert.match(app, /<YearSectionTabs mobile activeTab=\{yearSubTab\}/);
  assert.equal(app.match(/<SourceMemoArchiveViewer/g)?.length, 1, 'single unified source viewer for every year');
  assert.match(app, /<SourceMemoArchiveViewer[\s\S]*?level=\{selectedLevel\}/);
  assert.ok(!app.includes('<SourceContentViewer'), 'old split viewer is removed');
  assert.ok(!app.includes('<SourceMemo1AMViewer'), 'old 1AM-only viewer is replaced by the unified one');
  for (const year of ['1', '2', '3', '4']) assert.ok(app.includes(`<SourceGuide${year}AMViewer`));
});
