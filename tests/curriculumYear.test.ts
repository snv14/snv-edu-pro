import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CURRICULUM_YEARS } from '../src/data/curriculum2016/years';
import { CurriculumYearViewer, filterCurriculumTopics, getCurriculumRecords, filterCurriculumRecords, buildCurriculumExport, getVisibleCurriculumFields } from '../src/components/CurriculumYearViewer';
import { loadOfficialSources } from '../src/services/knowledgeOfficialSources';
import { YEAR_REFERENCE_LABELS } from '../src/services/yearReferences';

const counts = { '1am': 10, '2am': 7, '3am': 5, '4am': 5 } as const;
for (const level of ['1am', '2am', '3am', '4am'] as const) {
  test(`${level}: distinct curriculum topics include competencies, resources, situations, assessment and duration`, async () => {
    const year = CURRICULUM_YEARS[level];
    const topics = year.domains.flatMap(domain => domain.topics);
    assert.equal(year.level, level);
    assert.ok(year.overallCompetency && year.domains.every(domain => domain.finalCompetency && domain.total));
    assert.equal(topics.length, counts[level]);
    for (const topic of topics) {
      for (const field of ['title', 'competencies', 'resources', 'situations', 'assessment', 'duration'] as const) assert.ok(topic[field].trim(), `${level}: ${topic.title} ${field}`);
    }
    const [doc] = await loadOfficialSources(['curriculum2016']);
    assert.ok(year.sourcePages.every(number => doc.pages.some(page => page.page === number)));
    const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level }));
    assert.ok(markup.includes(`data-curriculum-year="${level}"`));
    assert.ok(markup.includes(`المنهاج — ${YEAR_REFERENCE_LABELS[level]}`));
    for (const label of ['الكفاءة الشاملة', 'الكفاءة الختامية', 'مركبات الكفاءة', 'الموارد المعرفية', 'أنماط الوضعيات التعلمية', 'معايير ومؤشرات التقويم', 'الحجم الزمني', 'المصادر والصفحات', 'البحث في المنهاج']) assert.ok(markup.includes(label), label);
    assert.ok(markup.includes('ملخص مقدّم من المستخدم'));
    assert.ok(!markup.includes('download='), 'ministry page is not presented as a PDF download');
  });
}

test('year page ranges stay isolated and totals discrepancies remain visible', () => {
  const years = Object.values(CURRICULUM_YEARS);
  for (let i = 0; i < years.length; i++) for (let j = i + 1; j < years.length; j++) assert.ok(years[i].sourcePages.every(p => !years[j].sourcePages.includes(p)));
  const first = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '1am' }));
  const second = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '2am' }));
  assert.ok(first.includes('29 ساعة'));
  assert.ok(second.includes('62 ساعة') && second.includes('17 ساعة'));
  assert.ok(!first.includes('المجتمع الحيواني'));
  assert.ok(!second.includes('الزغابة المعوية'));
});

test('search handles Arabic normalization and searches all fields without crossing years', () => {
  const first = CURRICULUM_YEARS['1am'].domains.flatMap(d => d.topics);
  const second = CURRICULUM_YEARS['2am'].domains.flatMap(d => d.topics);
  assert.ok(filterCurriculumTopics(first, 'اَلْإِطْرَاح').some(t => t.title.includes('الإطراح')));
  assert.equal(filterCurriculumTopics(second, 'الزغابة المعوية').length, 0);
  assert.ok(filterCurriculumTopics(first, 'الأغذية التوازن').length);
  assert.equal(filterCurriculumTopics(first, 'zz-no-match').length, 0);
});


test('source-style tabs show only their own available field', () => {
  assert.deepEqual(getVisibleCurriculumFields('units'), ['competencies', 'resources', 'situations', 'assessment', 'duration']);
  assert.deepEqual(getVisibleCurriculumFields('assessment'), ['assessment']);
  assert.deepEqual(getVisibleCurriculumFields('resources'), ['resources']);
  assert.deepEqual(getVisibleCurriculumFields('sources'), []);
  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '1am' }));
  for (const title of ['الوحدات الكاملة', 'الكفاءات', 'الموارد المعرفية', 'الوضعيات التعلمية', 'التقويم', 'الأحجام الزمنية', 'المصادر والصفحات', 'تصدير منهاج السنة JSON', 'توسيع الكل', 'طي الكل', 'كل الميادين']) assert.ok(markup.includes(title), title);
  assert.ok(markup.includes('الوحدات الكاملة (10)'));
});

test('search and domain filters are isolated per year and export remains complete', () => {
  const records = getCurriculumRecords('1am');
  const domain = CURRICULUM_YEARS['1am'].domains[0].title;
  assert.ok(filterCurriculumRecords(records, 'الاسناخ', domain).some(record => record.topic.title.includes('التنفس')));
  assert.equal(filterCurriculumRecords(records, '', domain).length, 6);
  assert.equal(filterCurriculumRecords(records, 'الزغابة المعوية', '').length, 0);
  const exported = buildCurriculumExport('1am');
  assert.equal(exported.level, '1am');
  assert.equal(exported.summary.domains.flatMap(item => item.topics).length, 10);
  assert.equal(exported.source?.id, 'curriculum2016');
  assert.deepEqual(exported.source?.yearPages, CURRICULUM_YEARS['1am'].sourcePages);
  assert.match(exported.provenance, /ليس نقلاً حرفياً/);
  assert.equal(buildCurriculumExport('2am').summary.level, '2am');
});
